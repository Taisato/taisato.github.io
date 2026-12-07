import { FT } from "../../vendor/three.js";
import { FB, footballClamp, KEEPER_FREEROAM_LEVEL, FINALE_START_GOALS, BASE_GAME_GOALS } from "../config.js";
import { FootballPhysics } from "../physics/ball.js";
import { FootballGoalkeeperVisual } from "./visuals.js";
import { FootballKeeperRagdoll } from "./ragdoll.js";
import { FootballKeeperPlayerContact } from "./player-contact.js";
import { KeeperInjuries, collisionPart, EXTREME_SHOT_SPEED } from "./injuries.js";
import { KeeperImpactWounds } from "./impact-wounds.js";
import { KeeperPossession } from "./possession.js";

const BALL_IMPACT = {strength: .40};
// Leave room for the planted foot, reaching glove, and the forward part of a dive.
const MAX_SET_DEPTH = FB.goalAreaDepth - 1.1;
const MAX_SET_WIDTH = FB.goalWidth * .5 + FB.goalAreaDepth - 1.35;
// A two-handed ground pickup has a shorter reach than a spread or a dive.
const MAX_SCOOP_DEPTH = FB.goalAreaDepth - .46;
const MAX_SCOOP_WIDTH = FB.goalWidth * .5 + FB.goalAreaDepth - .43;

function smoothstep(start, end, value) {
  const t = footballClamp((value - start) / (end - start), 0, 1);
  return t * t * (3 - 2 * t);
}

// Read the visible boot approaching the ball. Subtract the player's travel
// so that carrying the ball at a sprint does not look like a wind-up.
function approachingBoot(ball, feet, goalZ) {
  if (!feet) return false;
  const p = ball.position, v = ball.velocity;
  for (const foot of feet) {
    if (!foot?.enabled) continue;
    const dx = p.x - foot.position.x, dy = p.y - foot.position.y, dz = p.z - foot.position.z;
    const distanceSq = dx*dx + dy*dy + dz*dz;
    if (distanceSq > .85*.85 || distanceSq < .06*.06) continue;
    const swingX = foot.velocity.x - foot.locomotionVelocity.x;
    const swingY = foot.velocity.y - foot.locomotionVelocity.y;
    const swingZ = foot.velocity.z - foot.locomotionVelocity.z;
    if (dx*swingX + dy*swingY + dz*swingZ < 1.45*Math.sqrt(distanceSq) ||
        -p.x*swingX + (goalZ-p.z)*swingZ < .55*Math.hypot(p.x,goalZ-p.z)) continue;
    const vx = foot.velocity.x - v.x, vy = foot.velocity.y - v.y, vz = foot.velocity.z - v.z;
    const speedSq = vx*vx + vy*vy + vz*vz;
    if (speedSq < 1) continue;
    const nearTime = (dx*vx + dy*vy + dz*vz) / speedSq;
    if (nearTime > 0 && nearTime < .18 && distanceSq - nearTime*nearTime*speedSq < .22*.22) return true;
  }
  return false;
}

function setKeeperTuning(profile, skill, finale) {
  profile.reaction = .38 - .305 * skill;
  profile.predictionInterval = .09 - .055 * skill;
  profile.trackingSpeed = 2.05 + 2.5 * skill;
  profile.idleSpeed = 1.05 + .8 * skill;
  profile.rushSpeed = 1.65 + 2.9 * skill + .7 * finale;
  profile.rushAcceleration = 7 + 7 * skill + 2 * finale;
  profile.acceleration = 7 + 9 * skill;
  profile.diveLead = .31 + .18 * skill;
  profile.diveTravel = 1.15 + 1.25 * skill;
  profile.pushDuration = .14 - .08 * skill;
  profile.diveDuration = .80 - .24 * skill;
  profile.landDuration = .32 - .10 * skill;
  profile.recoveryDuration = 1.35 - .53 * skill;
  if (finale > 0) {
    profile.reaction *= 1 - .52 * finale;
    profile.predictionInterval *= 1 - .28 * finale;
    profile.trackingSpeed *= 1 + .55 * finale;
    profile.acceleration *= 1 + .9 * finale;
    profile.diveTravel += .88 * finale;
    profile.pushDuration *= 1 - .37 * finale;
    profile.diveDuration *= 1 - .26 * finale;
    // Reach full extension at contact; an early dive lands under a high shot.
    profile.diveLead += (profile.pushDuration + .63 * profile.diveDuration - profile.diveLead) * finale;
    profile.recoveryDuration *= 1 - .23 * finale;
  }
}

/* One keeper, one real body. Shot prediction only chooses the animation;
   the ball is saved exclusively by contact with its moving gloves and limbs. */
class FootballGoalkeeper {
  constructor(field, goalEnd = -1) {
    const V = FT.Vector3;
    this.field = field;
    this.goalEnd = goalEnd < 0 ? -1 : 1;
    this.homeZ = this.goalEnd * (FB.halfLength - .88);
    this.homeYaw = this.goalEnd < 0 ? Math.PI : 0;
    this.enabled = true;
    this.graphicViolence = true;
    this.time = 0;
    this.position = new V(0, 0, this.homeZ);
    this.velocity = new V();
    this.visual = new FootballGoalkeeperVisual(field);
    this.injuries = new KeeperInjuries(this.visual);
    this.wounds = new KeeperImpactWounds(this.visual,this.injuries);
    this.ragdoll = new FootballKeeperRagdoll(this.goalEnd);
    this.playerContact = new FootballKeeperPlayerContact();
    this.state = {
      position: this.position, yaw: this.homeYaw,
      phase: 'ready', phaseProgress: 0, side: 1, targetHeight: 1,
      lateralSpeed: 0, longitudinalSpeed: 0, takeoffSpeed: 0, time: 0,
      reachTarget: new V(0, 1, this.homeZ - this.goalEnd * .36),
      gather: 0, scoop: 0, carry: 0, gatherTarget: new V(), block: 0, blockSide: 1
    };
    this.possession = new KeeperPossession(this);
    this.previousState = this._newState();
    this.renderState = this._newState();
    this.getupState = this._newState();
    this._phaseTime = 0;
    this._predictTimer = 0;
    this._threatAge = 0;
    this._lastImpact = -10;
    this._diveStart = new V();
    this._diveEnd = new V();
    this._prediction = new FootballPhysics();
    this._tuning = {};
    this._readTuning = {};
    this._committedTuning = {};
    this._closeRange = 0;
    this._readyTarget = {x:0, z:this.homeZ, yaw:this.homeYaw, control:0, loose:false};
    this.threat = {valid: false, x: 0, y: 1, time: 9};
    this.maxTravel = 0;
    this.saves = 0;
    this.dives = 0;
    this.colliders = [];
    this._a = new V(); this._b = new V(); this._axis = new V();
    this._point = new V(); this._normal = new V(); this._surface = new V();
    this._velocityA = new V(); this._velocityB = new V(); this._relative = new V();
    this._impactPoint = new V(); this._impactVelocity = new V();
    this._predictPrevious = new V();
    this._fixedDt = FB.fixedStep;
    this.setPlayerAbilities(null);
    this.setDifficulty(null);
    this.reset();
  }

  setDifficulty(level = null) {
    this.difficultyLevel = level == null ? null : Math.max(0,Math.floor(Number.isFinite(level) ? level : 0));
    const effective = this.difficultyLevel ?? Math.max(0,KEEPER_FREEROAM_LEVEL-this.keeperLevelOffset);
    // The final twenty goals add a quicker read and stronger first push to the
    // ordinary curve. A player's Keeper Setback also delays this ramp.
    const portion = Math.min(1,effective / KEEPER_FREEROAM_LEVEL);
    const progress = 8*portion / (3+5*portion);
    const extraLevels = Math.max(0,effective-KEEPER_FREEROAM_LEVEL);
    const lateGain = .07*(extraLevels/(150+extraLevels));
    this._skill = .29 + .47*progress + lateGain;
    this._lowSkill = .33 + .49*(1-(1-progress)**1.55) + lateGain;
    this._finale = smoothstep(FINALE_START_GOALS-1, BASE_GAME_GOALS-1, effective);
    setKeeperTuning(this._tuning, this._skill, this._finale);
    Object.assign(this._readTuning, this._tuning);
    return this;
  }

  setPlayerAbilities(effects) {
    this.keeperLevelOffset = Number.isFinite(effects?.keeperLevelOffset) ? Math.max(0, effects.keeperLevelOffset) : 0;
    this.keeperReverseDelay = Number.isFinite(effects?.keeperReverseDelay) ? Math.max(0, effects.keeperReverseDelay) : 0;
    this.keeperWrongFootParry = effects?.keeperWrongFootParry > 0;
    if (this.difficultyLevel === null) this.setDifficulty(null);
  }

  resetAbilityChance() {
    this._wrongFooted = false;
    this._reverseDelayArmed = false;
    this._wrongFootParryUsed = false;
  }

  get tuning() { return this._tuning; }
  get incapacitated() { return this.injuries.active || this.wounds.torsoOpen; }

  setGraphicViolence(enabled) {
    if (this.graphicViolence === enabled) return;
    this.graphicViolence = enabled;
    if (!enabled) {
      this.clearInjuries();
      this.ragdoll.restoreParts();
    }
  }

  clearInjuries() {
    this.wounds.reset();
    this.injuries.reset();
    this._lastDamage = -Infinity;
    for (const capsule of this.visual.capsules) capsule.detached = false;
    for (const capsule of this.colliders) capsule.detached = false;
  }

  _newState() {
    return {position: new FT.Vector3(), yaw: 0, phase: 'ready', phaseProgress: 0,
      side: 1, targetHeight: 1, lateralSpeed: 0, longitudinalSpeed: 0, takeoffSpeed: 0, time: 0, reachTarget: new FT.Vector3(),
      gather: 0, scoop: 0, carry: 0, gatherTarget: new FT.Vector3(), block: 0, blockSide: 1};
  }

  _copyState(target, source) {
    target.position.copy(source.position); target.reachTarget.copy(source.reachTarget);
    target.yaw = source.yaw; target.phase = source.phase; target.phaseProgress = source.phaseProgress;
    target.side = source.side; target.targetHeight = source.targetHeight;
    target.lateralSpeed = source.lateralSpeed; target.takeoffSpeed = source.takeoffSpeed; target.time = source.time;
    target.longitudinalSpeed = source.longitudinalSpeed;
    target.gather = source.gather; target.scoop = source.scoop; target.carry = source.carry;
    target.gatherTarget.copy(source.gatherTarget);
    target.block = source.block; target.blockSide = source.blockSide;
  }

  reset() {
    this.resetAbilityChance();
    this.clearInjuries();
    this.ragdoll.reset(); this._ragdollHandoff = false; this._lastRagdollImpact = -Infinity;
    this.position.set(0, 0, this.homeZ); this.velocity.set(0, 0, 0);
    this.state.phase = 'ready'; this.state.phaseProgress = 0;
    this.state.side = 1; this.state.targetHeight = 1; this.state.lateralSpeed = this.state.longitudinalSpeed = this.state.takeoffSpeed = 0;
    this.state.yaw = this.homeYaw;
    this.state.reachTarget.set(0, 1, this.homeZ - this.goalEnd * .36);
    this.time = 0; this.state.time = 0; this._phaseTime = 0;
    this.saves = 0; this.dives = 0; this.clearContacts();
    this._copyState(this.previousState, this.state);
    this._copyState(this.renderState, this.state);
    this.visual.footwork.reset(this.state);
    this.visual.updatePose(this.state);
    this.ragdoll.sampleAnimated(this.visual.landmarks, 0);
    this._capture(true);
    this.maxTravel = 0;
  }

  clearContacts() {
    this.possession.clear();
    this._readyTarget.loose = false;
    this.state.block = 0; this.state.blockSide = 1;
    this._blockUntil = this._nextBlock = -Infinity;
    this.playerContact.reset();
    this.injuries.clearContacts();
    this._lastImpact = -10;
    this.noticeStrike();
  }

  noticeStrike(position) {
    // A follow-up earns a new read even if the previous ball was still goalbound.
    this._shotRange = position ? Math.hypot(position.x, position.z - this.goalEnd * FB.halfLength) : null;
    this._threatAge = 0; this._predictTimer = 0;
    this.threat.valid = false; this.threat.time = 9;
  }

  _capture(initial = false) {
    const capsules = this.visual.capsules;
    let maxTravelSquared = 0;
    for (let i = 0; i < capsules.length; i++) {
      const source = capsules[i];
      let capsule = this.colliders[i];
      if (!capsule) {
        capsule = {a: new FT.Vector3(), b: new FT.Vector3(), previousA: new FT.Vector3(),
          previousB: new FT.Vector3(), aName: source.aName, bName: source.bName, radius: source.radius, kind: source.kind,
          part:collisionPart(source),detached:false};
        this.colliders[i] = capsule; initial = true;
      }
      capsule.previousA.copy(capsule.a); capsule.previousB.copy(capsule.b);
      capsule.a.copy(source.a); capsule.b.copy(source.b);
      capsule.radius = source.radius; capsule.kind = source.kind;
      if(initial)capsule.detached=false;
      if (initial) {capsule.previousA.copy(capsule.a); capsule.previousB.copy(capsule.b);}
      if(!capsule.detached)maxTravelSquared = Math.max(maxTravelSquared, capsule.a.distanceToSquared(capsule.previousA), capsule.b.distanceToSquared(capsule.previousB));
    }
    this.maxTravel = Math.max(Math.sqrt(maxTravelSquared),this.injuries.maxTravel);
  }

  _predict(ball) {
    const threat = this.threat, end = this.goalEnd;
    const wasValid = threat.valid;
    threat.valid = false; threat.time = 9;
    if (!ball || !Number.isFinite(ball.position.lengthSq() + ball.velocity.lengthSq() + ball.spin.lengthSq()) ||
      ball.velocity.z * end < 1.25 || ball.position.z * end < FB.halfLength - 30 ||
      ball.position.z * end > this.position.z * end + .5) return;
    const simulator = this._prediction, predicted = simulator.ball;
    simulator.copyFlight(ball);
    const plane = this.position.z - end * .36, h = 1 / 90;
    // Reuse the released ball integrator: drag, Magnus and the actual turf
    // friction/bounce all participate. There is no invisible save target force.
    for (let step = 0; step < 198; step++) {
      this._predictPrevious.copy(predicted.position);
      simulator.integrate(h); simulator.collideGround(h, false);
      if (predicted.position.z * end >= plane * end) {
        const dz = predicted.position.z - this._predictPrevious.z;
        const part = dz === 0 ? 1 : footballClamp((plane - this._predictPrevious.z) / dz, 0, 1);
        threat.x = this._predictPrevious.x + (predicted.position.x - this._predictPrevious.x) * part;
        threat.y = this._predictPrevious.y + (predicted.position.y - this._predictPrevious.y) * part;
        threat.time = (step + part) * h;
        const steppedOut = Math.max(0,(this.homeZ-this.position.z)*end);
        threat.valid = Math.abs(threat.x) < FB.goalWidth * .5 + .75 + steppedOut * .55 && threat.y < FB.goalHeight + .45;
        if (threat.valid) {
          if (!wasValid) {
            const range = this._shotRange ?? Math.hypot(ball.position.x, ball.position.z - end * FB.halfLength);
            this._closeRange = 1 - smoothstep(2, 14, range);
            const speed = this.velocity.z;
            this._setDepth = footballClamp(FB.halfLength - end * (this.position.z + speed * Math.abs(speed) / (2 * this._tuning.rushAcceleration)),
              FB.halfLength - end * this.homeZ, MAX_SET_DEPTH);
          }
          const profile = this._readTuning;
          const low = 1 - smoothstep(.55, 1.85, threat.y);
          setKeeperTuning(profile, this._skill + (this._lowSkill - this._skill) * low, this._finale);
          // A close shooter gets a quicker set and first push. The keeper still
          // has to cover the distance using the visible body before the ball arrives.
          const close = this._closeRange;
          const firstStep = .044 - .014 * this._finale;
          profile.reaction = Math.max(firstStep, profile.reaction * (1 - .49 * close) - .06 * close);
          profile.pushDuration = Math.max(firstStep, profile.pushDuration * (1 - .26 * close) - .022 * close);
          profile.diveDuration *= 1 - .22 * close;
          // Springing high leaves less sideways travel during a full-stretch dive.
          profile.diveTravel -= .45 * smoothstep(1.4, 2.4, threat.y) * (1 - .7 * close);
        }
        return;
      }
      if (predicted.velocity.z * end < .12) return;
    }
  }

  _phase(phase) {this.state.phase = phase; this.state.phaseProgress = 0; this._phaseTime = 0;}

  _beginSave() {
    const s = this.state, t = this.threat, dx = t.x - this.position.x;
    // Once the keeper has pushed off, the cadence and extent of this dive are committed.
    Object.assign(this._committedTuning, this._readTuning);
    if (this._finale > 0) {
      const read = this._committedTuning;
      const quickDive = footballClamp((t.time - read.pushDuration) / .60, .21, read.diveDuration);
      read.diveDuration += (quickDive - read.diveDuration) * this._finale;
    }
    this._reverseDelayArmed = false;
    s.takeoffSpeed = s.lateralSpeed;
    s.side = dx < 0 ? -1 : 1;
    s.targetHeight = footballClamp(t.y, .16, 2.75);
    s.reachTarget.set(t.x, s.targetHeight, this.position.z - this.goalEnd * .36);
    this._diveStart.copy(this.position);
    // The body covers part of the distance; the remaining reach is the visible
    // bent arm. Both are bounded, so hard shots into the corner can beat him.
    const lateral = footballClamp(Math.abs(dx) - .86, .32, this._committedTuning.diveTravel);
    this._diveEnd.copy(this.position);
    const steppedOut = Math.max(0,(this.homeZ-this.position.z)*this.goalEnd);
    const diveWidth = Math.min(MAX_SET_WIDTH, Math.max(Math.abs(this.position.x), 3.28 + steppedOut * .8));
    this._diveEnd.x = footballClamp(this.position.x + s.side * lateral, -diveWidth, diveWidth);
    this._diveEnd.z -= this.goalEnd * .12;
    this.velocity.set(0, 0, 0); s.longitudinalSpeed = 0; this._phase('push'); this.dives++;
  }

  preparePlayerContact(head, dt, blocked) {
    this.playerContact.prepareBody(head, dt, blocked || !this.enabled);
  }

  collidePlayer(feet, alpha, rate) {
    if(!this.enabled)return null;
    const loose=this.injuries.active?this.injuries.collideFeet(feet):null;
    return this.playerContact.step(this,feet,alpha,rate)||loose;
  }

  receiveImpact(velocity, point, capsule, options) {
    if (!this.enabled || this.time - this._lastRagdollImpact < .07) return false;
    if (!this.ragdoll.hit(this.visual.landmarks, velocity, point, capsule, this._fixedDt, options)) return false;
    this.possession.clear();
    this.visual.captureRagdollPose();
    this.state.block = 0;
    this._blockUntil = this._nextBlock = -Infinity;
    this._ragdollHandoff = false;
    this._lastRagdollImpact = this.time;
    this.velocity.set(0, 0, 0); this.state.lateralSpeed = this.state.longitudinalSpeed = this.state.takeoffSpeed = 0;
    this._phase('ragdoll');
    this._threatAge = 0; this._predictTimer = 0;
    this.threat.valid = false; this.threat.time = 9;
    return true;
  }

  woundPosition(part,target,detached=false) {
    if(part.startsWith('impact-'))return !detached&&this.wounds.position(part,target);
    return this.injuries.woundPosition(part,target,detached);
  }

  _updateRagdoll(dt) {
    const ragdoll = this.ragdoll, s = this.state;
    let readyLandmarks;
    if (ragdoll.needsReadyPose(dt)) {
      const ready = this.getupState;
      this._copyState(ready, s);
      ready.position.copy(ragdoll.recoveryPosition); ready.yaw = ragdoll.recoveryYaw;
      ready.phase = 'ready'; ready.phaseProgress = 0; ready.targetHeight = .92;
      ready.reachTarget.set(ready.position.x, ready.targetHeight, ready.position.z - this.goalEnd * .36);
      this.visual.updatePose(ready,null);
      this.visual.captureRagdollRecoveryPose();
      readyLandmarks = this.visual.landmarks;
    }
    if (ragdoll.step(dt, readyLandmarks, !this.incapacitated)) {
      this._copyState(s, this.getupState);
      this.visual.footwork.reset(s);
      this._ragdollHandoff = true;
      this.ragdoll.sampleAnimated(readyLandmarks, 0);
    } else {
      const pose = ragdoll.sample(1);
      this.position.set(pose.pelvis.x, 0, pose.pelvis.z);
      s.phase = ragdoll.phase === 'getup' ? 'getup' : 'ragdoll';
      this.visual.updateRagdollPose(pose);
    }
    this._capture();
  }

  _markLooseBall(ball, attacker) {
    if (!ball || this.incapacitated || this.possession.returningBall || this.state.block > .32) return false;
    const p = ball.position, v = ball.velocity, end = this.goalEnd, line = end*FB.halfLength;
    const depth = (line-p.z)*end;
    if (depth <= -ball.radius || depth > FB.goalAreaDepth+3.5 || Math.abs(p.x) > MAX_SCOOP_WIDTH+3 ||
        p.y > .48 || v.y > 1.35 || v.lengthSq() > Math.min(5.5,this.possession.catchSpeed(ball))**2) return false;
    const gap = Math.hypot(p.x-this.position.x,p.z-this.position.z);
    // Meet a roller where the gloves can get there. Re-read its actual roll
    // every tick and shorten the lead as the keeper comes into reach.
    const lead = Math.min(.72,Math.max(0,gap-.42)/this._tuning.rushSpeed)*.86;
    const aimX = p.x + v.x*lead, aimZ = p.z + v.z*lead;
    const aimDepth = (line-aimZ)*end;
    if (aimDepth <= -ball.radius || aimDepth > FB.goalAreaDepth ||
        Math.abs(aimX) > FB.goalWidth*.5+FB.goalAreaDepth) return false;
    if (attacker) {
      const dx = p.x-attacker.x, dz = p.z-attacker.z;
      const distance = Math.hypot(dx,dz), body = this.playerContact.body;
      const pursuer = body.valid ? (body.velocity.x*dx+body.velocity.z*dz)/Math.max(.01,distance) : 0;
      // Respect the next touch of a player in control. A runner who can reach
      // the ball first gets a little more room than someone backing away.
      if (distance < (this._readyTarget.loose ? 1.13 : 1.48) ||
          (pursuer > 1 && (distance-.9)/pursuer+.20 < (gap-.44)/this._tuning.rushSpeed)) return false;
    }
    const dx = aimX-this.position.x, dz = aimZ-this.position.z;
    const distance = Math.hypot(dx,dz);
    const fx = distance > .03 ? dx/distance : -Math.sin(this.state.yaw);
    const fz = distance > .03 ? dz/distance : -Math.cos(this.state.yaw);
    const mark = this._readyTarget;
    // At the outer corners the two chalk lines meet. Let him plant diagonally
    // inside them and reach the ball on the paint with both gloves.
    const corner = smoothstep(MAX_SCOOP_WIDTH-.10,MAX_SCOOP_WIDTH+.24,Math.abs(aimX));
    const width = MAX_SCOOP_WIDTH-.25*(1-corner);
    const goalLine = .58-.13*corner-.09*(1-smoothstep(0,.15,aimDepth));
    mark.x = footballClamp(aimX-.44*fx,-width,width);
    mark.z = line-end*footballClamp(aimDepth+.44*fz*end,goalLine,MAX_SCOOP_DEPTH-.12*(1-corner));
    mark.yaw = Math.atan2(-fx,-fz);
    mark.control = 1;
    return true;
  }

  _markCarrier(ball, attacker) {
    const end = this.goalEnd, line = end * FB.halfLength;
    const depthNow = (line - this.position.z) * end, homeDepth = (line - this.homeZ) * end;
    let engage = 0, groundTargetX = ball ? ball.position.x * .13 : 0;
    let targetDepth = homeDepth, facing = this.homeYaw;
    if (ball && attacker) {
      const p = ball.position, depth = (line - p.z) * end;
      if (depth > 0 && depth < 16 && p.y < 1.35) {
        const speed = ball.velocity.length(), ballToPlayer = Math.hypot(p.x-attacker.x,p.z-attacker.z);
        const playerRange = Math.hypot(attacker.x,line-attacker.z);
        const gx = -attacker.x/Math.max(.01,playerRange), gz = (line-attacker.z)/Math.max(.01,playerRange);
        const inward = ball.velocity.x*gx + ball.velocity.z*gz;
        const body = this.playerContact.body;
        const run = body.valid ? body.velocity.x*gx + body.velocity.z*gz : 0;
        const ahead = (p.x-attacker.x)*gx + (p.z-attacker.z)*gz;
        // Take the first stride while the attacker travels to the next touch.
        // A ball pushed clear of the feet buys a little more closing time.
        const touch = smoothstep(.5,2.4,ahead)*smoothstep(.7,3.4,inward);
        const lead = Math.min(1.65,.44*Math.max(0,inward,run))*(1-smoothstep(.15,1.3,-ahead));
        engage = (1-smoothstep(10,12.35,playerRange-lead)) * (1-smoothstep(1.5+touch,3.8+.65*touch,ballToPlayer)) *
          (1-smoothstep(.55,1.35,p.y)) * (1-smoothstep(5.5,9,speed));
        // Close along the angle bisector. Keep the ball a glove's reach in front
        // when there is room, or set on that same angle at the six-yard limit.
        const post = FB.goalWidth * .5;
        const left = Math.hypot(p.x + post, depth), right = Math.hypot(p.x - post, depth);
        const bisector = post * (left - right) / (left + right);
        const span = Math.hypot(p.x-bisector,depth);
        const distanceToKeeper = Math.hypot(p.x-this.position.x,depth-depthNow);
        const collect = Math.max(1-smoothstep(1.55,3.55,distanceToKeeper),smoothstep(1.4,2.7,ballToPlayer));
        const acute = smoothstep(.25,.70,Math.abs(p.x)/depth);
        const coveringFraction = .73 - .21*this._skill - (.17-.13*acute)*this._finale;
        const gloveFraction = Math.max(0,1-.50/span);
        const fraction = Math.min(MAX_SET_DEPTH/depth,coveringFraction+(gloveFraction-coveringFraction)*collect);
        const angleX = bisector + (p.x-bisector)*fraction;
        // Bring the near post into cover before advancing across an acute
        // angle. Running diagonally at the ball from goal centre exposes it.
        const linedUp = 1-smoothstep(.35,2.5,Math.abs(this.position.x-(bisector+(p.x-bisector)*depthNow/depth)));
        targetDepth += (Math.max(homeDepth,depth*fraction)-homeDepth)*engage*(.35+.65*linedUp);
        groundTargetX += (angleX - groundTargetX) * engage;
      }
      const stance = Math.max(engage,smoothstep(.1,1.1,depthNow-homeDepth));
      const angle = this.threat.valid && engage < .2
        ? Math.atan2(-ball.velocity.x,end*ball.velocity.z)
        : Math.atan2(p.x-this.position.x,Math.max(.05,depth-depthNow));
      facing -= end * footballClamp(angle,-1.45,1.45) * stance;
    }
    // Set at the depth already earned once the ball is in flight. Retreat
    // when the attack recedes or a lofted ball has gone over the keeper.
    if (this.threat.valid && engage < .015) targetDepth = this._setDepth;
    const mark = this._readyTarget;
    mark.x = groundTargetX; mark.z = line - end * targetDepth;
    mark.yaw = facing; mark.control = engage;
    return mark;
  }

  _updateBlock(dt, ball, attacker, feet) {
    const s = this.state;
    const free = s.phase === 'ready' && !this.possession.gathering && !this.incapacitated;
    if (!free || !attacker || !ball) this._blockUntil = -Infinity;
    else if (this.time >= this._nextBlock && s.block === 0) {
      const p = ball.position, dx = p.x-this.position.x, dz = p.z-this.position.z;
      const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
      const forward = -dx*sin-dz*cos, lateral = dx*cos-dz*sin;
      // The final keeper stays on his feet longer: selling out for a block a
      // stride too early leaves an experienced shooter two open corners.
      const radius = 3.25 + .85*this._skill - 1.65*this._finale;
      if (forward > .12 && forward < radius && Math.abs(lateral) < .70 + .52*forward && p.y < 1.50 &&
          Math.hypot(attacker.x-this.position.x,attacker.z-this.position.z) < radius+.7) {
        const speedSq = ball.velocity.lengthSq();
        const swing = speedSq < 7*7 && Math.hypot(attacker.x-p.x,attacker.z-p.z) < 1.65 &&
          approachingBoot(ball,feet,this.goalEnd*FB.halfLength);
        // A fast, close central release can also be met with the spread. A
        // high chip or a shot outside the body still calls for a regular save.
        const t = this.threat;
        const release = t.valid && t.time > 0 && t.time < .11+.05*this._skill &&
          this._threatAge >= .045-.019*this._skill && Math.abs(t.x-this.position.x) < 1.02-.47*this._finale && t.y < 1.28 &&
          speedSq > this.possession.catchSpeed(ball)**2;
        if (swing || release) {
          const side = release ? (t.x-this.position.x)*cos+.36*this.goalEnd*sin : lateral;
          s.blockSide = Math.abs(side) > .035 ? Math.sign(side) : (lateral < 0 ? -1 : 1);
          this._blockUntil = this.time+.30;
          this._nextBlock = this.time+.69;
        }
      }
    }
    const opening = this.time < this._blockUntil;
    s.block = footballClamp(s.block + dt*(opening ? 6.5+2*this._skill : -4.8),0,1);
    return opening || s.block > .32;
  }

  update(dt, ball, attacker, feet, allowLooseClaim = true) {
    if (!this.enabled || !(dt > 0) || !Number.isFinite(dt)) return;
    dt = Math.min(dt, .05); this._fixedDt = dt;
    if(this.injuries.active)this.injuries.step(dt);
    this._copyState(this.previousState, this.state);
    this.time += dt; this.state.time = this.time;
    this._ragdollHandoff = false;
    if (this.ragdoll.active) {
      this._updateRagdoll(dt);
      if(this.wounds.active)this.wounds.step(dt);
      return;
    }
    const mark = this._readyTarget;
    mark.loose = allowLooseClaim && this.state.phase === 'ready' && !this.possession.active && this._markLooseBall(ball, attacker);
    this.possession.track(ball, dt, attacker);
    this._predictTimer -= dt;
    if (this._predictTimer <= 0) {
      this._predict(this.possession.active ? null : ball);
      this._predictTimer = (this.threat.valid ? this._readTuning : this._tuning).predictionInterval;
    }
    else this.threat.time = Math.max(0, this.threat.time - dt);
    this._threatAge = this.threat.valid ? this._threatAge + dt : 0;
    const s = this.state;
    const blocking = this._updateBlock(dt,ball,attacker,feet);
    const tuning = s.phase === 'ready' ? (this.threat.valid && !mark.loose ? this._readTuning : this._tuning) : this._committedTuning;
    this._wrongFooted = s.phase !== 'ready' && this.threat.valid &&
      (this.threat.x - this._diveStart.x) * s.side < -.35;
    if (this._wrongFooted) this._reverseDelayArmed = true;
    if (s.phase === 'ready' && this.possession.active) {
      if (Number.isFinite(this.possession.returnYaw)) {
        const turn = this.possession.returnYaw - s.yaw;
        const shortest = Math.atan2(Math.sin(turn),Math.cos(turn));
        s.yaw += footballClamp(shortest*(1-Math.exp(-7*dt)),-2.5*dt,2.5*dt);
      }
      // The final planted step finishes under the body after the gloves close.
      // Keep that braking distance inside the same collection bounds.
      const speed = this.velocity.length();
      if (this.possession.caughtScoop > .2 && speed > .001) {
        this.velocity.multiplyScalar(Math.max(0,1-dt*tuning.rushAcceleration/speed));
        this.position.x = footballClamp(this.position.x+this.velocity.x*dt,-MAX_SCOOP_WIDTH,MAX_SCOOP_WIDTH);
        const depth = FB.halfLength-this.goalEnd*(this.position.z+this.velocity.z*dt);
        this.position.z = this.goalEnd*(FB.halfLength-footballClamp(depth,.36,MAX_SCOOP_DEPTH));
      } else this.velocity.set(0,0,0);
      s.lateralSpeed = this.velocity.x; s.longitudinalSpeed = this.velocity.z;
    } else if (s.phase === 'ready') {
      if (!mark.loose) this._markCarrier(ball, attacker);
      const yawDelta = Math.atan2(Math.sin(mark.yaw - s.yaw), Math.cos(mark.yaw - s.yaw));
      const turn = Math.abs(yawDelta) < .001 ? yawDelta : yawDelta * (1 - Math.exp(-7 * dt));
      s.yaw += mark.loose ? footballClamp(turn,-4.4*dt,4.4*dt) : turn;
      const solidHits = Math.min(3, this.wounds.solidHits);
      const mobility = 1 - .018 * solidHits;
      const incoming = !mark.loose && this.threat.valid && this._threatAge >= tuning.reaction + .008 * solidHits &&
        (mark.control < .35 || this.threat.time < .40);
      const target = incoming ? this.threat.x : mark.x;
      const setWidth = 2.68 + Math.max(0,(this.homeZ-this.position.z)*this.goalEnd) * .8;
      const lateralLimit = mark.loose ? MAX_SCOOP_WIDTH : setWidth + (MAX_SET_WIDTH-setWidth)*mark.control;
      const targetX = footballClamp(target, -lateralLimit, lateralLimit);
      const delta = targetX - this.position.x;
      const chipped = this.wounds.chippedLegs;
      const rushSpeed = tuning.rushSpeed * mobility * (chipped[0] || chipped[1] ? .80 : 1);
      const shuffle = Math.min(rushSpeed,(tuning.idleSpeed+.65)*mobility);
      const closingX = shuffle+(rushSpeed-shuffle)*Math.abs(Math.sin(s.yaw));
      const maximum = incoming ? tuning.trackingSpeed*mobility : tuning.idleSpeed*mobility+(closingX-tuning.idleSpeed*mobility)*mark.control;
      let desired = Math.sign(delta) * Math.min(maximum, Math.sqrt(Math.abs(delta) * 17));
      const targetZ = mark.z;
      const depth = targetZ - this.position.z;
      const depthAcceleration = tuning.rushAcceleration * mobility;
      const depthLimit = depth*this.goalEnd < 0 ? rushSpeed : 1.85*mobility;
      let depthSpeed = Math.sign(depth) * Math.min(depthLimit, Math.sqrt(2 * depthAcceleration * Math.abs(depth)));
      if (mark.loose) {
        // Turn into the approach, then shorten the last two steps so that the
        // gloves take the ball in front of a balanced, nearly stationary body.
        const remaining = Math.hypot(delta,depth);
        const arrival = Math.min(3.9,rushSpeed/Math.max(.01,remaining));
        const turnPace = 1-.70*smoothstep(.45,1.9,Math.abs(yawDelta));
        desired = delta*arrival*turnPace;
        depthSpeed = depth*arrival*turnPace;
      }
      // Brake into the block, then regain balance before running again.
      if (blocking) {desired = 0; depthSpeed = 0;}
      if (mark.control > 0 && !incoming) {
        const pace = Math.hypot(desired,depthSpeed);
        if (pace > rushSpeed) {desired *= rushSpeed/pace; depthSpeed *= rushSpeed/pace;}
      }
      const acceleration = tuning.acceleration * mobility * dt;
      this.velocity.x += footballClamp(desired - this.velocity.x, -acceleration, acceleration);
      this.position.x += this.velocity.x * dt;
      this.velocity.z += footballClamp(depthSpeed - this.velocity.z, -depthAcceleration * dt, depthAcceleration * dt);
      const depthStep = this.velocity.z * dt;
      if (depthStep * depth > 0 && Math.abs(depthStep) >= Math.abs(depth)) {
        this.position.z = targetZ; this.velocity.z = 0;
      } else this.position.z += depthStep;
      this.position.y = 0;
      s.lateralSpeed = this.velocity.x;
      s.longitudinalSpeed = this.velocity.z;
      s.targetHeight += ((incoming ? footballClamp(this.threat.y, .18, 2.55) : .92) - s.targetHeight) * Math.min(1, dt * 10);
      s.reachTarget.set(this.position.x, s.targetHeight, this.position.z - this.goalEnd * .36);
      // Set first, then push off. A central ball is blocked by the ready body;
      // lateral and low balls prompt the actual sideways save animation.
      const dx = this.threat.x - this.position.x;
      if (incoming && !blocking && !this.possession.gathering && Math.abs(yawDelta) < .34 + .14 * this._finale && this.threat.time < tuning.diveLead && this.threat.time > .055 &&
          (Math.abs(dx) > .48 || this.threat.y < .55 || this.threat.y > 1.82 - .19 * this._finale)) this._beginSave();
    } else {
      this._phaseTime += dt;
      if (s.phase === 'push') {
        s.phaseProgress = footballClamp(this._phaseTime / tuning.pushDuration, 0, 1);
        s.lateralSpeed = 0;
        if (this._phaseTime >= tuning.pushDuration) this._phase('dive');
      } else if (s.phase === 'dive') {
        const p = footballClamp(this._phaseTime / tuning.diveDuration, 0, 1);
        s.phaseProgress = p;
        // A fast takeoff followed by drag at landing; no snapping to the ball.
        const travel = 1 - Math.pow(1 - p, 2.5);
        const previousX = this.position.x;
        this.position.lerpVectors(this._diveStart, this._diveEnd, travel);
        s.lateralSpeed = (this.position.x - previousX) / dt;
        if (this._phaseTime >= tuning.diveDuration) {this.position.copy(this._diveEnd); this._phase('land');}
      } else if (s.phase === 'land') {
        s.phaseProgress = footballClamp(this._phaseTime / tuning.landDuration, 0, 1); s.lateralSpeed = 0;
        if (this._phaseTime >= tuning.landDuration) this._phase('recover');
      } else if (s.phase === 'recover') {
        s.phaseProgress = footballClamp(this._phaseTime / tuning.recoveryDuration, 0, 1); s.lateralSpeed = 0;
        const reverseDelay = this._reverseDelayArmed ? this.keeperReverseDelay : 0;
        if (this._phaseTime >= tuning.recoveryDuration + reverseDelay) {this._phase('ready'); this._threatAge = 0;}
      }
    }
    this.visual.footwork.step(s,dt,this.wounds.chippedLegs);
    this.visual.updatePose(s);
    this.ragdoll.sampleAnimated(this.visual.landmarks, dt);
    this._capture();
    if(this.wounds.active)this.wounds.step(dt);
  }

  render(alpha) {
    if (!this.enabled) return;
    const s = this.renderState, a = this.previousState, b = this.state;
    alpha = footballClamp(alpha, 0, 1);
    if(this.injuries.active)this.injuries.render(alpha);
    if (this.ragdoll.active || this._ragdollHandoff) {
      this.visual.updateRagdollPose(this.ragdoll.sample(alpha));
      if(this.wounds.active)this.wounds.render(alpha);
      return;
    }
    this._copyState(s, b);
    s.position.lerpVectors(a.position, b.position, alpha);
    s.yaw = a.yaw + (b.yaw - a.yaw) * alpha;
    s.time = a.time + (b.time - a.time) * alpha;
    s.lateralSpeed = a.lateralSpeed + (b.lateralSpeed - a.lateralSpeed) * alpha;
    s.longitudinalSpeed = a.longitudinalSpeed + (b.longitudinalSpeed - a.longitudinalSpeed) * alpha;
    s.targetHeight = a.targetHeight + (b.targetHeight - a.targetHeight) * alpha;
    s.reachTarget.lerpVectors(a.reachTarget, b.reachTarget, alpha);
    if (a.gather > 0) s.gatherTarget.lerpVectors(a.gatherTarget, b.gatherTarget, alpha);
    s.gather = a.gather + (b.gather - a.gather) * alpha;
    s.scoop = a.scoop + (b.scoop - a.scoop) * alpha;
    s.carry = a.carry + (b.carry - a.carry) * alpha;
    s.block = a.block + (b.block - a.block) * alpha;
    if (a.phase === b.phase) s.phaseProgress = a.phaseProgress + (b.phaseProgress - a.phaseProgress) * alpha;
    this.visual.updatePose(s,alpha);
    if(this.wounds.active)this.wounds.render(alpha);
  }

  bodyClearance(ball) {
    return Math.max(Math.abs(ball.position.z-this.position.z)-2.4,
      Math.abs(ball.position.x-this.position.x)-3.4,ball.position.y-3.7);
  }

  contactClearance(ball) {
    if(!this.enabled)return Infinity;
    const distance=this.bodyClearance(ball);
    return this.injuries.active?Math.min(distance,this.injuries.contactClearance(ball)):distance;
  }

  isNear(ball,padding=0){return this.contactClearance(ball)<=padding;}

  shotDamage(physics,capsule,incoming) {
    const ball=physics.ball;
    if(!this.graphicViolence||!ball.fromPlayerShot||physics.time-this._lastDamage<=.10)return null;
    const speedSq=ball.velocity.lengthSq();
    this._impactPoint.copy(this._point).addScaledVector(this._normal,capsule.radius);
    if(capsule.part&&speedSq>=EXTREME_SHOT_SPEED**2&&incoming*incoming>=.22*speedSq){
      const cut=this.injuries.detach(capsule.part,ball.velocity,this._impactPoint);
      if(!cut)return null;
      this.wounds.onDetach(capsule.part);
      for(let j=0;j<this.colliders.length;j++)if(this.colliders[j].part===capsule.part){
        this.colliders[j].detached=true;this.visual.capsules[j].detached=true;
      }
      this.ragdoll.detach(capsule.part);
      this._lastDamage=physics.time;
      const event={type:'keeper-sever',part:capsule.part,speed:Math.sqrt(speedSq),time:physics.time,...cut};
      physics.events.push(event);
      return event;
    }
    const wound=this.wounds.hit(capsule,this._impactPoint,this._normal,ball.velocity,incoming,ball.position,ball.curvePace,ball.shotOrigin);
    if(!wound)return null;
    this._lastDamage=physics.time;
    const event={type:'keeper-wound',...wound,normal:this._normal.clone(),speed:Math.sqrt(speedSq),time:physics.time};
    physics.events.push(event);
    return event;
  }

  collide(physics, alpha, h) {
    const ball = physics.ball;
    if(!this.enabled || this.possession.active ||
       (this.time < this.possession.releaseUntil && !ball.fromPlayerShot))return;
    if(this.injuries.active)this.injuries.collideBall(physics,alpha,h);
    if(this.bodyClearance(ball)>0)return;
    const dt = this._fixedDt;
    for (let i = 0; i < this.colliders.length; i++) {
      const capsule = this.colliders[i];
      if(capsule.detached)continue;
      if(capsule.aName==='pelvis'&&this.wounds.torsoOpen&&this.wounds.apertureContains(ball.position,ball.velocity,ball.radius))continue;
      this._a.lerpVectors(capsule.previousA, capsule.a, alpha);
      this._b.lerpVectors(capsule.previousB, capsule.b, alpha);
      this._axis.subVectors(this._b, this._a);
      const lengthSq = this._axis.lengthSq();
      const along = lengthSq > 1e-12 ? footballClamp(this._relative.subVectors(ball.position, this._a).dot(this._axis) / lengthSq, 0, 1) : 0;
      this._point.copy(this._a).addScaledVector(this._axis, along);
      this._normal.subVectors(ball.position, this._point);
      const sum = ball.radius + capsule.radius, distanceSq = this._normal.lengthSq();
      if (distanceSq >= sum * sum) continue;
      const distance = Math.sqrt(distanceSq);
      this._velocityA.subVectors(capsule.a, capsule.previousA).multiplyScalar(1 / dt);
      this._velocityB.subVectors(capsule.b, capsule.previousB).multiplyScalar(1 / dt);
      this._surface.lerpVectors(this._velocityA, this._velocityB, along).clampLength(0, 12);
      if (distance > 1e-7) this._normal.multiplyScalar(1 / distance);
      else {
        this._normal.copy(this._surface).sub(ball.velocity);
        if (this._normal.lengthSq() > 1e-9) this._normal.normalize(); else this._normal.set(0, 0, -this.goalEnd);
      }
      const incoming = -this._relative.copy(ball.velocity).sub(this._surface).dot(this._normal);
      const catchable = capsule.kind === 'glove' && this.possession.canCatch(ball, alpha, incoming, i);
      const wrongFootParry = this._wrongFooted && this.keeperWrongFootParry && !this._wrongFootParryUsed;
      if (catchable && !wrongFootParry) {
        this.possession.catch(physics, incoming);
        return;
      }
      // Assess the incident shot once. A ball slowed by this contact must
      // separate before a second glove can gather the rebound.
      if (incoming > .4) this.possession.blockUntil = Math.max(this.possession.blockUntil, this.time + .22);
      const damage=incoming>0?this.shotDamage(physics,capsule,incoming):null;
      const through=damage?.kind==='hole'&&this.wounds.apertureContains(ball.position,ball.velocity,ball.radius);
      if(!through)ball.position.addScaledVector(this._normal,sum-distance+.00015);
      if(incoming<=0)continue;
      const centerHit = capsule.aName === 'pelvis' || capsule.aName === 'head';
      if (damage?.type==='keeper-sever' || damage?.kind==='hole' || (this.ragdoll.active && incoming > 5.5) || (!this.ragdoll.active && centerHit && incoming > 24)) {
        this._impactPoint.copy(this._point).addScaledVector(this._normal, capsule.radius);
        this._impactVelocity.copy(this._normal).multiplyScalar(-Math.min(incoming, 18));
        this.receiveImpact(this._impactVelocity, this._impactPoint, capsule, BALL_IMPACT);
      }
      if(through){
        damage.through=true;
        ball.velocity.multiplyScalar(.77);
        continue;
      }
      physics.redirectPlayerShot('keeper');
      const restitution = capsule.kind === 'glove' ? .23 : capsule.kind === 'leg' ? .40 : .32;
      ball.velocity.addScaledVector(this._normal, incoming * (1 + restitution));
      physics.surfaceFriction(this._normal, this._surface, incoming * .28);
      if (incoming > .4 && physics.time - this._lastImpact > .09) {
        const canGather = catchable || (capsule.kind === 'glove' && ball.velocity.lengthSq() < 3.2 ** 2);
        const forcedParry = canGather && wrongFootParry;
        if (forcedParry) {
          const away = Math.sign(ball.position.x - this.position.x) || -this.state.side;
          ball.velocity.x = away * Math.max(1.48, Math.abs(ball.velocity.x));
          ball.velocity.y = Math.max(.85, ball.velocity.y);
          ball.velocity.z = -this.goalEnd * Math.max(2.4, Math.abs(ball.velocity.z));
          this._wrongFootParryUsed = true;
        }
        const parry = forcedParry || ball.velocity.lengthSq() >= 3.2 ** 2;
        if (physics.techniques.reboundEnabled) physics.techniques.recordRebound(physics.time, parry && this.goalEnd < 0);
        physics.events.push({type: 'save', time: physics.time, speed: incoming, position: ball.position.clone(),
          surface: capsule.kind, parry, forcedParry});
        this._lastImpact = physics.time; this.saves++;
      }
    }
  }

  dispose() {
    this.wounds.dispose();this.injuries.dispose();
    if (this.visual.dispose) this.visual.dispose();
    else if (this.visual.group) this.visual.group.removeFromParent();
    this.colliders.length = 0;
  }
}

export { FootballGoalkeeper };
