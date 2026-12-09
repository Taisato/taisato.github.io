import { FT } from "../../vendor/three.js";
import { FB } from "../config.js";
import { firmGroundShot, outsidePenaltyArea } from './shot-surface.js';
import { ShotTechniques } from './shot-techniques.js';
import { BootDrag } from './dragshot.js';
import { SEAT_STRENGTH } from './seat-material.js';
import { continuesTouchWindow } from '../game/abilities.js';

const SHOT_FOLLOW_THROUGH_SECONDS = .22;
const PLAYER_SHOT_POWER = .85;
const MAX_CURL_PACE_BONUS = .08;
const CURVE_GOAL_TURN = .35 * Math.PI / 180;
const MAX_HIGH_SHOT_PACE_BONUS = .12;
const MAX_CROSSWIND_SPEED = 17; // metres per second at full exposure
const SCENERY_RESPONSE={
  earth:{restitution:.38,friction:.48,rolling:.48},
  foliage:{restitution:.12,friction:.53,rolling:.48},
  wood:{restitution:.48,friction:.25,rolling:.34},
  wire:{restitution:.32,friction:.25,rolling:.34},
  rigid:{restitution:.58,friction:.25,rolling:.34}
};

function challengeWindStrength(score = 0) {
  const early = Math.max(0, Math.min(1, (score - 9) / 41));
  const late = Math.max(0, Math.min(1, (score - 50) / 50));
  const swell = late * late * (3 - 2 * late);
  return .18 * early + .82 * (.25 * late + .75 * swell);
}

function shotStrengthScale(strength, speed, impulse, drive, approach) {
  if(strength<=1||speed<=0||approach<=0)return 1;
  const active=Math.min(speed,impulse*Math.max(0,Math.min(1,drive/approach)));
  return 1+(strength-1)*active/speed;
}

/* Football rigid sphere simulation; metres, seconds, kilograms.
   The moving boot and visible shin supply contact velocity, lift and spin. Low-speed
   contacts settle; firm strikes use the same material in every instep pose. */
class FootballPhysics {
  constructor(config = {}) {
    this.config = Object.assign({
      radius: FB.ballRadius, mass: FB.ballMass, gravity: FB.gravity,
      maxSpeed: 38, maxSpin: 190, maxFootSurfaceSpeed: 44, maxInstepAngularSpeed: 8, restitution: .57, rollingResistance: .38,
      slowRollingResistance: .08,
      controlRollingResistance: .18,
      puntRollingResistance: .6,
      dribbleRollingResistance: .28,
      groundFriction: .53, footRadius: .075, footHalfLength: .095,
      footRestitution: .6, footFriction: .4, contactSkin: .002,
      footSoftImpactSpeed: .25, footFirmImpactSpeed: 4.5,
      footPowerCompressionSpeed: 24, footReceiveRestitution: .45,
      footControlRestitutionScale: .06, footControlFrictionScale: .10,
      footStrikeBlendStart: 4.4, footStrikeBlendEnd: 6.4,
      footLiftRestoration: .35,
      instepLaunchStartSpeed: 4.4, instepLaunchFullSpeed: 6,
      instepLaunchAngle: Math.PI/15,
      airSpinDecay: .13, magnus: .0032, sideCurveMultiplier: 1.12, maxCurveAcceleration: 7.5
    }, config);
    const V = FT.Vector3;
    this.ball = {
      position: new V(0, this.config.radius, 0), velocity: new V(), spin: new V(),
      orientation: new FT.Quaternion(), radius: this.config.radius,
      mass: this.config.mass, curveMultiplier: 1, curvePace: 1, windX: 0
    };
    this.events = [];
    this.time = 0;
    this.footStates = new Map();
    this.footData = [];
    this.frames = [];
    const x = FB.goalWidth * .5 + FB.postRadius;
    const y = FB.goalHeight + FB.postRadius;
    for (const sign of [-1, 1]) {
      const z = sign * FB.halfLength;
      this.frames.push(
        {a: new V(-x, 0, z), b: new V(-x, y, z)},
        {a: new V(x, 0, z), b: new V(x, y, z)},
        {a: new V(-x, y, z), b: new V(x, y, z)}
      );
    }
    this._previous = new V(); this._axis = new V(); this._normal = new V();
    this.surroundings=null;
    this._sceneryStart=new V();this._sceneryEnd=new V();
    this._fragmentSurface=new V();
    this._releasedFragments=new WeakMap();
    this._ignoreReleasedFragment=body=>{
      const release=this._releasedFragments.get(body);
      return release?.serial===body.serial && this.time<release.until;
    };
    this._groundNormal=new V();
    this._sceneryEventTime=-10;
    this._point = new V(); this._segment = new V(); this._relative = new V();
    this._tangent = new V(); this._impulse = new V(); this._cross = new V();
    this._surface = new V(); this._footCenter = new V(); this._a = new V(); this._b = new V();
    this._strikeNormal = new V();
    this._ankleCenter = new V(); this._shoePoint = new V(); this._shoeNormal = new V();
    this._spinAxis = new V(); this._rotation = new FT.Quaternion();
    this._footLocal = new V(); this._footLocalNormal = new V(); this._contactArm = new V();
    this._frameEventTime = -10;
    this._shotSpeedLimit = 0;
    this._launchedFoot = null;
    this._followThroughUntil = 0;
    this._launchDirection = new V();
    this._regularRunBall = {velocity:new V(), spin:new V(), radius:this.ball.radius};
    this._regularRunSurface = new V(); this._regularRunMotion = new V();
    this._heldRunVelocity = new V(); this._heldRunSpin = new V();
    this.techniques = new ShotTechniques();
    this.drag = new BootDrag();
    this.setPlayerAbilities(null);
    this.resetShotHistory();
  }

  setWind(strength, loudness) {
    this.ball.windX = Number.isFinite(strength) && Number.isFinite(loudness)
      ? MAX_CROSSWIND_SPEED * Math.max(0, Math.min(1, strength)) * Math.max(0, Math.min(1, loudness)) : 0;
  }

  setPlayerAbilities(effects) {
    const multiplier = value => Number.isFinite(value) && value >= 1 ? value : 1;
    const bonus = value => Number.isFinite(value) && value > 0 ? value : 0;
    this.shotStrength = multiplier(effects?.shotStrength);
    this.flatShotPower = Math.min(this.shotStrength-1,bonus(effects?.flatShotPower));
    this.airShotStrength = multiplier(effects?.airShotStrength);
    this.instepShotStrength = bonus(effects?.instepShotStrength);
    this.instepVolleyPace = bonus(effects?.instepVolleyPace);
    this.touchWindowStrength = bonus(effects?.touchWindowStrength);
    this.dragshotPace = bonus(effects?.dragshotPace);
    this.runUpLimit = effects?.uncappedRunUp ? Infinity : 1.10 + bonus(effects?.runUpCapBonus);
    this.touchWindowEffects = effects;
    if (!this.touchWindowStrength) this._lastWindowContact = -Infinity;
    this.leftFootShotPace = bonus(effects?.leftFootShotPace);
    this.leftFootCurve = bonus(effects?.leftFootCurve);
    this.firstTouchStrength = bonus(effects?.firstTouchStrength);
    this.outsideShotStrength = bonus(effects?.outsideShotStrength);
    this.groundShotStrength = bonus(effects?.groundShotStrength);
    this.groundShotCurve = bonus(effects?.groundShotCurve);
    this.shotLiftReduction = Math.min(1,bonus(effects?.shotLiftReduction));
    this.volleyBounceGrace = bonus(effects?.volleyBounceGrace);
    this.baseCurve = multiplier(effects?.curve);
    this.shotCurveBonus = bonus(effects?.shotCurveBonus);
    this.curveGoal = effects?.curveGoal > 0;
    if (!this.curveGoal) this._curveShot = null;
    this.techniques.configure(effects);
    this.setShotFoot(this.shotFoot, this.switchShot, this.farPostShot, this.groundStrike);
    if (this.shotStrength === 1 && this.airShotStrength === 1 && !this.leftFootShotPace &&
        !this.instepShotStrength && !this.instepVolleyPace && !this.touchWindowStrength && !this.dragshotPace &&
        !this.firstTouchStrength && !this.outsideShotStrength && !this.groundShotStrength &&
        !(effects?.switchPace || effects?.boxPace || effects?.reboundPace || effects?.farPace || effects?.halfVolleyStrength)) {
      this._shotSpeedLimit = 0; this._launchedFoot = null;
    }
  }

  setShotFoot(footId, switchShot = false, farPostShot = false, groundStrike = false) {
    this.shotFoot = footId;
    this.switchShot = switchShot;
    this.farPostShot = farPostShot;
    this.groundStrike = groundStrike;
    const effects = this.techniques.effects;
    this.ball.shotCurveScale = footId == null ? 1 : 1 + this.shotCurveBonus + (groundStrike ? this.groundShotCurve : 0) +
      (switchShot ? effects?.switchCurve || 0 : 0) + (farPostShot ? effects?.farCurve || 0 : 0);
    this.ball.curveMultiplier = this.baseCurve + (footId === 'left' ? this.leftFootCurve : 0);
  }

  resetShotHistory() {
    this._curveShot = null;
    this.drag.reset();
    this.heldDrag=null;
    this.setShotFoot(null);
    this._curlBoot = null;
    this.ball.curvePace = 1;
    this.ball.fromPlayerShot = false;
    this.ball.shotOrigin = null;
    this._untouched = true;
    this._lastWindowContact = -Infinity;
    this._windowContactCount = 0;
    this._lastWindowGentle = false;
    this.ball.offWoodwork = false;
    this._sawFlight = false;
    this._lastBounceTime = -Infinity;
    this.techniques.reset();
  }

  recordWindowContact(gentle, continuedContact=false) {
    if (!this.touchWindowStrength) return 0;
    const gap = this.time - this._lastWindowContact;
    let prior = continuesTouchWindow(gap, this.touchWindowEffects, gentle, this._lastWindowGentle)
      ? this._windowContactCount : 0;
    if(continuedContact)prior=Math.max(0,prior-1);
    this._windowContactCount = prior + 1;
    this._lastWindowContact = this.time;
    this._lastWindowGentle = gentle;
    return prior;
  }

  redirectPlayerShot(surface) {
    this._curveShot = null;
    this._curlBoot = null;
    this.ball.curvePace = 1;
    // A foot contact is classified after resolving its impulse. A continuing
    // follow-through retains the shot's curve until a fresh touch or deflection.
    if (surface !== 'foot') {
      this.heldDrag=null;
      this.drag.reset();
      this.ball.shotOrigin = null;
      this.setShotFoot(null);
      if (this.techniques.active) this.techniques.redirect(surface);
    }
    // Contact sounds are debounced. Even a quiet graze can send the ball in.
    this.ball.offWoodwork = surface === 'frame' && this.ball.position.z < 0;
  }

  reset(position, velocity) {
    const b = this.ball;
    b.position.copy(position);
    b.position.y = Math.max(b.radius, b.position.y);
    velocity ? b.velocity.copy(velocity) : b.velocity.set(0, 0, 0);
    b.spin.set(0, 0, 0); b.orientation.identity();
    this.resetShotHistory();
    this._sawFlight = this.heightAboveGround() > b.radius + .032;
    this.events.length = 0;
    this.footStates.clear();
    this._frameEventTime = -10;
    this._sceneryEventTime=-10;
    this._releasedFragments=new WeakMap();
    this._shotSpeedLimit = 0;
    this._launchedFoot = null;
  }

  clearContacts() {
    this.drag.reset();
    this.heldDrag=null;
    if (this._curlBoot) this._curlBoot.contact = false;
    this.footStates.clear(); this._launchedFoot = null;
  }

  prepareFeet(feet, dt) {
    if (this.time >= this._followThroughUntil) this._launchedFoot = null;
    let count = 0;
    const swingBlend=feet.length?1-Math.exp(-dt/.045):0;
    for (const state of this.footStates.values()) state.present = false;
    for (let i = 0; i < feet.length; i++) {
      const foot = feet[i];
      if (foot.enabled === false || !foot.position || !foot.previous) continue;
      const distance = foot.position.distanceTo(foot.previous);
      // A lost tracking pose or placement must never become a huge kick.
      if (!Number.isFinite(distance) || distance > Math.max(.7, dt * 25)) continue;
      let f = this.footData[count];
      if (!f) {
        f = {axis:new FT.Vector3(),velocity:new FT.Vector3(),ankleVelocity:new FT.Vector3(),angularVelocity:new FT.Vector3(),bootDriveAngularVelocity:new FT.Vector3(),shinDriveAngularVelocity:new FT.Vector3(),orientation:new FT.Quaternion(),previousOrientation:new FT.Quaternion(),targetOrientation:new FT.Quaternion(),inverse:new FT.Quaternion(),previousAnkle:new FT.Vector3(),targetAnkle:new FT.Vector3(),shinOrientation:new FT.Quaternion(),previousShinOrientation:new FT.Quaternion(),targetShinOrientation:new FT.Quaternion(),shinInverse:new FT.Quaternion(),shinAngularVelocity:new FT.Vector3(),contactPart:'boot',foot:null};
        this.footData[count] = f;
      }
      f.foot = foot; f.id = foot.id == null ? i : foot.id;
      if(foot.orientation)f.targetOrientation.copy(foot.orientation).normalize();else f.targetOrientation.identity();
      f.previousOrientation.copy(foot.previousOrientation||f.targetOrientation).normalize();
      f.orientation.copy(f.targetOrientation);f.inverse.copy(f.orientation).invert();
      f.axis.set(0,0,1).applyQuaternion(f.orientation).normalize();
      f.previousAnkle.copy(foot.previous);f.targetAnkle.copy(foot.position);
      if(foot.contactShape&&foot.contactOffset){
        f.previousAnkle.sub(this._axis.copy(foot.contactOffset).applyQuaternion(f.previousOrientation));
        f.targetAnkle.sub(this._axis.copy(foot.contactOffset).applyQuaternion(f.targetOrientation));
      }
      f.angularVelocity.copy(foot.angularVelocity||this._axis.set(0,0,0));if(!Number.isFinite(f.angularVelocity.lengthSq()))f.angularVelocity.set(0,0,0);
      f.targetShinOrientation.copy(foot.shinOrientation||f.targetOrientation).normalize();
      f.previousShinOrientation.copy(foot.previousShinOrientation||f.targetShinOrientation).normalize();
      f.shinOrientation.copy(f.targetShinOrientation);f.shinInverse.copy(f.shinOrientation).invert();
      f.shinAngularVelocity.copy(foot.shinAngularVelocity||this._axis.set(0,0,0));
      if(!Number.isFinite(f.shinAngularVelocity.lengthSq()))f.shinAngularVelocity.set(0,0,0);
      f.bootDriveAngularVelocity.copy(f.angularVelocity);f.shinDriveAngularVelocity.copy(f.shinAngularVelocity);
      const controllerAngular=foot.controlAngularVelocity||foot.shinAngularVelocity;
      if(controllerAngular&&Number.isFinite(controllerAngular.lengthSq())){
        // Instep remains visually immediate. Its pose change is an ankle
        // adjustment, not an unbounded powered kick from the trigger button.
        f.bootDriveAngularVelocity.sub(controllerAngular).clampLength(0,this.config.maxInstepAngularSpeed).add(controllerAngular);
        f.shinDriveAngularVelocity.copy(controllerAngular);
      }
      f.contactPart='boot';
      if (foot.velocity) f.velocity.copy(foot.velocity);
      else f.velocity.subVectors(foot.position, foot.previous).multiplyScalar(1 / dt);
      if (!Number.isFinite(f.velocity.lengthSq())) f.velocity.set(0, 0, 0);
      f.useAnkleVelocity=!!(foot.driveVelocity||foot.ankleVelocity||(foot.contactShape&&foot.contactOffset&&foot.previousOrientation));
      // Real controller/locomotion motion drives the impact; the visual floor
      // limit must not add energy when changing instep raises the displayed shoe.
      f.ankleVelocity.copy(foot.driveVelocity||foot.ankleVelocity||f.velocity);
      if(!Number.isFinite(f.ankleVelocity.lengthSq()))f.ankleVelocity.set(0,0,0);
      if(foot.driveVelocity&&foot.ankleVelocity&&Number.isFinite(foot.ankleVelocity.y)){
        const driveY=f.ankleVelocity.y,actualY=foot.ankleVelocity.y;
        // At the turf penetration limit, raw controller motion can continue
        // while the collision ankle is pinned. Block only that unavailable
        // vertical drive; a clearance/instep pose adjustment must not supply
        // power either. Unconstrained motion keeps its exact existing value.
        if(Math.abs(driveY-actualY)>1e-7)
          f.ankleVelocity.y=driveY>0?Math.min(driveY,Math.max(0,actualY)):
            Math.max(driveY,Math.min(0,actualY));
      }
      if(f.useAnkleVelocity&&!foot.driveVelocity&&!foot.ankleVelocity){
        // foot.velocity remains the supplied contact-centre average. Remove only
        // its rotating-offset chord; the contact lever below is then ankle-based.
        this._axis.subVectors(f.targetAnkle,f.previousAnkle).sub(foot.position).add(foot.previous);
        f.ankleVelocity.addScaledVector(this._axis,1/dt);
      }
      f.radius = Math.max(.04, Math.min(.11, foot.radius || this.config.footRadius));
      f.halfLength = foot.halfLength == null ? this.config.footHalfLength : Math.max(0, Math.min(.15, foot.halfLength));
      // Angular sweeps count too: a toe can cross the ball while the ankle barely moves.
      const bounds=foot.contactShape?.bounds;
      const sweepRadius=bounds?Math.hypot(Math.max(Math.abs(bounds.min[0]),Math.abs(bounds.max[0])),Math.max(Math.abs(bounds.min[1]),Math.abs(bounds.max[1])),Math.max(Math.abs(bounds.min[2]),Math.abs(bounds.max[2]))):f.halfLength+f.radius;
      const shinBounds=foot.shinContactShape?.bounds;
      const shinRadius=shinBounds?Math.hypot(Math.max(Math.abs(shinBounds.min[0]),Math.abs(shinBounds.max[0])),Math.max(Math.abs(shinBounds.min[1]),Math.abs(shinBounds.max[1])),Math.max(Math.abs(shinBounds.min[2]),Math.abs(shinBounds.max[2]))):0;
      f.distance=f.previousAnkle.distanceTo(f.targetAnkle)+Math.max(f.previousOrientation.angleTo(f.targetOrientation)*sweepRadius,f.previousShinOrientation.angleTo(f.targetShinOrientation)*shinRadius);
      // Include the whole swept boot and shin, at any intermediate rotation.
      const bounded=(!foot.contactShape||bounds)&&(!foot.shinContactShape||shinBounds);
      f.contactReach=bounded?Math.max(sweepRadius,shinRadius)+f.distance+this.ball.radius+this.config.contactSkin:Infinity;
      let state = this.footStates.get(f.id);
      if (!state) {
        state = {contact: false, seen: false, present: true, strikeUntil: 0, releaseUntil: 0,
          strikeSpeed:0,strikeNormalY:0,strikeSurfaceY:0,correctDirection:false,releaseDirection:new FT.Vector3(),
          swingX:0,swingZ:0,wrapSpin:0,wrapRim:0};
        this.footStates.set(f.id, state);
      }
      state.seen = false; state.present = true; f.state = state;
      // Remember the incoming local swing through the last few tracking samples.
      // Stick travel is already present in the measured ankle velocity.
      const localX=f.ankleVelocity.x-(foot.locomotionVelocity?.x??0);
      const localZ=f.ankleVelocity.z-(foot.locomotionVelocity?.z??0);
      state.swingX+=(localX-state.swingX)*swingBlend;
      state.swingZ+=(localZ-state.swingZ)*swingBlend;
      if (state === this._launchedFoot && f.ankleVelocity.dot(this._launchDirection) < -1) {
        this._launchedFoot = null;
        state.strikeUntil = state.releaseUntil = 0;
      }
      count++;
    }
    for (const state of this.footStates.values()) if (!state.present) {
      state.contact = false; state.strikeUntil = state.releaseUntil = 0;
      state.swingX=state.swingZ=0;
    }
    if(this.heldDrag&&!this.heldDrag.state.present)this.releaseHeldDrag();
    if(this.drag.foot!==null&&!this.footStates.get(this.drag.foot)?.present)this.drag.reset();
    return count;
  }

  step(dt, feet = [], goalkeeper = null, nets = null, observeMotion = null, obstacles = null) {
    this.events.length = 0;
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    dt = Math.min(dt, .05);
    this.time += dt;
    const b = this.ball, cfg = this.config;
    if (!Number.isFinite(b.position.lengthSq() + b.velocity.lengthSq() + b.spin.lengthSq())) {
      this.reset(new FT.Vector3(0, b.radius, 0)); return;
    }
    b.velocity.clampLength(0, (this._shotSpeedLimit || cfg.maxSpeed) * b.curvePace);
    const footCount = this.prepareFeet(feet, dt);
    if (nets) nets.beginStep(dt, this, this.footData, footCount);
    const possession = goalkeeper?.possession;
    let travel = b.velocity.length() * dt;
    for (let i = 0; i < footCount; i++) travel = Math.max(travel, this.footData[i].distance);
    if (goalkeeper && goalkeeper.isNear(b, travel)) travel = Math.max(travel, goalkeeper.maxTravel || 0);
    const steps = Math.max(1, Math.min(24, Math.ceil(travel / .042)));
    const h = dt / steps;
    for (let step = 0; step < steps && !possession?.active; step++) {
      const alpha = (step + 1) / steps;
      this._previous.copy(b.position);
      this.integrate(h);
      for (let i = 0; i < footCount; i++) this.collideFoot(this.footData[i], alpha, h);
      if(this.heldDrag && (Math.abs(b.position.z)>FB.halfLength-b.radius-FB.postRadius ||
        goalkeeper?.isNear(b,b.radius)))this.releaseHeldDrag();
      if(obstacles?.props.length)obstacles.collideBall(this,this._previous,step/steps,alpha,h);
      for (let i = 0; i < this.frames.length; i++) this.collideFrame(this.frames[i]);
      if (goalkeeper) goalkeeper.collide(this, alpha, h);
      if (possession?.active) break;
      if (nets) nets.substep(this, alpha, h);
      const onScenery=this.surroundings && this.collideSurroundings(h);
      if(!onScenery || b.position.y<=b.radius+.00015)this.collideGround(h);
      // Rules observe the resolved path, including crossings within a fixed
      // step. The optional observer never changes the contact simulation.
      if(observeMotion)observeMotion(this._previous,b.position,b.radius,this.events,b.offWoodwork);
      b.velocity.clampLength(0, (this._shotSpeedLimit || cfg.maxSpeed) * b.curvePace);
      if(this._shotSpeedLimit && b.velocity.lengthSq() <= (cfg.maxSpeed * b.curvePace) ** 2) this._shotSpeedLimit = 0;
      b.spin.clampLength(0, cfg.maxSpin * b.curvePace);
      const spinSpeed = b.spin.length();
      if (spinSpeed > .001) {
        this._spinAxis.copy(b.spin).multiplyScalar(1 / spinSpeed);
        this._rotation.setFromAxisAngle(this._spinAxis, spinSpeed * h);
        b.orientation.premultiply(this._rotation).normalize();
      }
    }
    if (possession?.active) {
      possession.placeBall(b);
      // The gloves now carry the ball. Boots and the cloth still complete their step.
      if (nets) nets.substep(this, 1, dt, false);
    }
    if (nets) nets.endStep();
    for (let i = 0; i < footCount; i++) {
      const f = this.footData[i];
      if (!f.state.seen && (f.state.contact || f.state===this._launchedFoot || f.state.strikeUntil>this.time)) {
        f.orientation.copy(f.targetOrientation);f.inverse.copy(f.orientation).invert();f.axis.set(0,0,1).applyQuaternion(f.orientation);
        f.shinOrientation.copy(f.targetShinOrientation);f.shinInverse.copy(f.shinOrientation).invert();
        this._footCenter.copy(f.foot.position);
        this._ankleCenter.copy(f.targetAnkle);
        let separated;
        if(f.foot.contactShape)separated=this.contactDistance(f,b.radius+.025)>b.radius+.025;
        else{
          this._a.copy(this._footCenter).addScaledVector(f.axis, -f.halfLength);
          this._b.copy(this._footCenter).addScaledVector(f.axis, f.halfLength);
          this.closestPoint(b.position, this._a, this._b, this._point);
          separated=b.position.distanceToSquared(this._point)>(b.radius+f.radius+.025)**2;
        }
        if(separated){
          f.state.contact=false;
          if(this.heldDrag?.state===f.state)this.releaseHeldDrag();
          if(f.state===this._launchedFoot&&f.ankleVelocity.lengthSq()<.25**2&&f.bootDriveAngularVelocity.lengthSq()<1){
            this._launchedFoot=null;
            f.state.strikeUntil=f.state.releaseUntil=0;
          }
          if(f.state.strikeUntil>this.time&&f.foot.contactShape&&
            this.contactDistance(f,b.radius+.08)>b.radius+.08)f.state.strikeUntil=f.state.releaseUntil=0;
        }
      }
    }
    if (this._curlBoot && !this._curlBoot.contact) {
      const {wrapSpin,wrapRim}=this._curlBoot;
      if(wrapSpin){
        const side=Math.sign(wrapSpin);
        b.spin.y+=side*Math.min(Math.abs(wrapSpin),Math.max(0,wrapRim-side*b.spin.y));
        b.spin.clampLength(0,cfg.maxSpin);
      }
      // Wait for the boot to leave: it must produce the original launch angle,
      // sidespin and follow-through before we shorten the shot's travel time.
      const bend = this.smoothContactBlend((Math.abs(b.spin.y) - 4) / 17);
      // A strike aimed high gets there sooner along the same arc. Estimate
      // its height from the released ball, after lift and contact have settled.
      const rise = Math.max(0, b.velocity.y);
      const apex = this.heightAboveGround() + rise * rise / (2 * Math.max(.001, this.config.gravity));
      const height = this.smoothContactBlend((apex - .9) / 1.2);
      const drive = this.smoothContactBlend((Math.hypot(b.velocity.x, b.velocity.z) - 3) / 4);
      b.curvePace = (1 + MAX_CURL_PACE_BONUS * bend) * (1 + MAX_HIGH_SHOT_PACE_BONUS * height * drive);
      b.velocity.multiplyScalar(b.curvePace);
      b.spin.multiplyScalar(b.curvePace);
      this._curlBoot = null;
    }
  }

  heightAboveGround() {
    const p=this.ball.position;
    if(!this.surroundings || (Math.abs(p.x)<=FB.halfWidth && p.z>=-FB.halfLength))return p.y;
    // Measure against the supporting plane. On a slope, a resting sphere's
    // vertical gap is larger than its radius even though its contact gap is zero.
    const floor=this.surroundings.floorHeight(p.x,p.z,p.y+.02,this._groundNormal);
    return (p.y-floor)*this._groundNormal.y;
  }

  integrate(dt) {
    const b = this.ball;
    let flow = b.velocity, windX = 0;
    if (b.windX) {
      // The turf shelters low finishes and stationary balls. Higher shots
      // meet the full crosswind and spend longer exposed to it.
      const clearance = Math.max(0, Math.min(1, (this.heightAboveGround() - b.radius) / .70));
      const turf = .12 * Math.min(1, (b.velocity.x*b.velocity.x + b.velocity.z*b.velocity.z) / 36);
      windX = b.windX * (turf + (1 - turf) * clearance);
      flow = this._relative.copy(b.velocity);
      flow.x -= windX;
    }
    const speed = flow.length();
    // Replaying a path k times faster scales velocity and spin by k, and
    // acceleration by k². Use the original path speed for the drag coefficient.
    const pace = b.curvePace, accelerationScale = pace * pace;
    // Smooth drag crisis approximation; the aerodynamic coefficient is bounded.
    const drag = .0108 + .0075 / (1 + Math.exp((speed / pace - 16) * .45));
    this._cross.crossVectors(b.spin, flow).multiplyScalar(this.config.magnus);
    // A little more yaw-spin bend without increasing topspin/backspin lift.
    const cfg = this.config;
    const sideCurve=cfg.magnus*(cfg.sideCurveMultiplier-1)*b.spin.y;
    this._cross.x+=sideCurve*flow.z;
    this._cross.z-=sideCurve*flow.x;
    const curve = b.curveMultiplier;
    const curveMagnitude = curve > 1 ? this._cross.length() : 0;
    const maxCurve = cfg.maxCurveAcceleration * accelerationScale;
    this._cross.clampLength(0, maxCurve);
    if (curveMagnitude > 0) {
      // Boost the existing yaw-spin component after the base cap so even high-spin
      // strikes gain bend without changing the lift generated by topspin/backspin.
      const limited = Math.min(1, maxCurve / curveMagnitude);
      const boost = cfg.magnus * cfg.sideCurveMultiplier * b.spin.y * (curve - 1) * limited;
      this._cross.x += boost * flow.z;
      this._cross.z -= boost * flow.x;
    }
    if (b.shotCurveScale > 1 || this._curveShot) {
      // Isolate the signed Magnus force across the shot's horizontal heading.
      // A tilted spin axis can bend a climbing or dipping shot even with no yaw spin.
      const {x,z} = b.velocity;
      const planarSpeedSq = x*x + z*z;
      const extra = b.shotCurveScale - 1;
      if (planarSpeedSq > 1e-12) {
        const turnRate = (this._cross.x*z - this._cross.z*x) / planarSpeedSq;
        const side = extra * turnRate;
        this._cross.x += side*z;
        this._cross.z -= side*x;
        // Only spin-driven horizontal turn belongs to this strike. Wind drift
        // and a ricochet can both move a straight ball sideways.
        if (this._curveShot && planarSpeedSq > .25) {
          this._shotTurn += turnRate * b.shotCurveScale * dt;
          if (Math.abs(this._shotTurn) >= CURVE_GOAL_TURN) {
            this.events.push({type:'shot-curve', shot:this._curveShot});
            this._curveShot = null;
          }
        }
      } else {
        // For a vertical strike any horizontal Magnus force is sideways.
        this._cross.x *= b.shotCurveScale;
        this._cross.z *= b.shotCurveScale;
      }
    }
    b.velocity.addScaledVector(this._cross, dt);
    const retention = 1 / (1 + drag * speed * dt);
    b.velocity.multiplyScalar(retention);
    if (windX) b.velocity.x += windX * (1 - retention);
    b.velocity.y -= this.config.gravity * accelerationScale * dt;
    b.position.addScaledVector(b.velocity, dt);
    b.spin.multiplyScalar(Math.exp(-this.config.airSpinDecay * dt * pace));
  }

  copyFlight(source) {
    this._curveShot = null;
    const b = this.ball;
    b.position.copy(source.position);
    b.velocity.copy(source.velocity);
    b.spin.copy(source.spin);
    b.curveMultiplier = source.curveMultiplier ?? 1;
    b.shotCurveScale = source.shotCurveScale ?? 1;
    b.curvePace = source.curvePace ?? 1;
    b.windX = source.windX ?? 0;
    b.fromPlayerShot = source.fromPlayerShot === true;
    b.shotOrigin = source.shotOrigin ?? null;
  }

  closestPoint(point, a, c, target) {
    this._segment.subVectors(c, a);
    const length = this._segment.lengthSq();
    const along = length > 1e-12 ? Math.max(0, Math.min(1,
      this._relative.subVectors(point, a).dot(this._segment) / length)) : 0;
    target.copy(a).addScaledVector(this._segment, along);
    return target;
  }

  shoeDistance(f,maxDistance){
    const foot=f.foot;
    this._footLocal.copy(this.ball.position).sub(this._footCenter).applyQuaternion(f.inverse).add(foot.contactOffset);
    const distance=foot.contactShape.query(this._footLocal,this._point,this._footLocalNormal,maxDistance);
    if(Number.isFinite(distance)){
      this._point.sub(foot.contactOffset).applyQuaternion(f.orientation).add(this._footCenter);
      this._normal.copy(this._footLocalNormal).applyQuaternion(f.orientation).normalize();
      if(!Number.isFinite(this._normal.lengthSq())||this._normal.lengthSq()<.5)this._normal.set(0,1,0);
    }
    return distance;
  }

  shinDistance(f,maxDistance){
    this._footLocal.copy(this.ball.position).sub(this._ankleCenter).applyQuaternion(f.shinInverse);
    const distance=f.foot.shinContactShape.query(this._footLocal,this._point,this._footLocalNormal,maxDistance);
    if(Number.isFinite(distance)){
      this._point.applyQuaternion(f.shinOrientation).add(this._ankleCenter);
      this._normal.copy(this._footLocalNormal).applyQuaternion(f.shinOrientation).normalize();
    }
    return distance;
  }

  contactDistance(f,maxDistance){
    const shoe=this.shoeDistance(f,maxDistance);f.contactPart='boot';
    if(!f.foot.shinContactShape)return shoe;
    this._shoePoint.copy(this._point);this._shoeNormal.copy(this._normal);
    const shin=this.shinDistance(f,maxDistance);
    // These are two visible surfaces of one foot, with one contact/release state.
    // The shin must catch an ankle-height sweep before the ball reaches the laces.
    if(shin<shoe){f.contactPart='shin';return shin;}
    this._point.copy(this._shoePoint);this._normal.copy(this._shoeNormal);return shoe;
  }

  footSurfaceVelocity(f,point,target,subtractRun=null){
    target.copy(f.useAnkleVelocity?f.ankleVelocity:f.velocity);
    if(subtractRun)target.sub(subtractRun);
    if(f.contactPart==='shin'){
      this._contactArm.subVectors(point,this._ankleCenter);
      this._cross.crossVectors(f.shinDriveAngularVelocity,this._contactArm);
      return target.add(this._cross).clampLength(0,this.config.maxFootSurfaceSpeed);
    }
    if(f.foot.contactShape){
      this._contactArm.subVectors(point,this._footCenter);
      if(f.useAnkleVelocity)this._contactArm.add(this._axis.copy(f.foot.contactOffset).applyQuaternion(f.orientation));
      this._cross.crossVectors(f.bootDriveAngularVelocity,this._contactArm);target.add(this._cross);
    }
    // Limit only the assembled velocity at the contact point. Clipping the
    // rotating boot-centre chord first corrupts the recovered ankle motion.
    return target.clampLength(0,this.config.maxFootSurfaceSpeed);
  }

  recordWrap(f) {
    if(f.contactPart!=='boot')return;
    const state=f.state,b=this.ball,motion=f.foot.locomotionVelocity;
    const x=this._surface.x-(motion?.x??0),z=this._surface.z-(motion?.z??0);
    const speed=Math.hypot(x,z);
    const sweep=this._normal.x*z-this._normal.z*x;
    if(speed<3||Math.abs(sweep)<1.5)return;
    // The lateral ball surface must be brushed in the same sense that the
    // boot turns. A square impact or straight offset strike keeps its normal grip.
    const side=Math.sign(sweep),prior=Math.hypot(state.swingX,state.swingZ);
    const bending=prior>.8&&state.swingX*x+state.swingZ*z>0
      ?side*(state.swingZ*x-state.swingX*z)/(prior*speed):0;
    const turning=Math.max(bending,side*f.bootDriveAngularVelocity.y*.035);
    const grip=this.smoothContactBlend((turning-.055)/.24)*
      this.smoothContactBlend((Math.abs(sweep)/speed-.18)/.42);
    if(grip===0)return;
    // Beyond the initial point impulse, a wrapping boot bears across a wider
    // patch. Limit its torque by the measured rim speed and apply it once at
    // release, even if the shoe touches the surface for several solver steps.
    const rim=Math.min(this.config.maxSpin,Math.abs(sweep)/b.radius);
    const spin=side*grip*Math.max(0,Math.min(rim*.48,rim-side*b.spin.y));
    if(Math.abs(spin)>Math.abs(state.wrapSpin)){
      state.wrapSpin=spin;
      state.wrapRim=rim;
    }
  }

  contactFirmness(speed){
    const cfg=this.config;
    const speedBlend=Math.max(0,Math.min(1,(speed-cfg.footSoftImpactSpeed)/(cfg.footFirmImpactSpeed-cfg.footSoftImpactSpeed)));
    const nudgeBlend=Math.max(0,Math.min(1,(speed-.25)/1.15));
    const controlBlend=Math.max(0,Math.min(1,(speed-.40)/.50));
    const nudge=nudgeBlend*nudgeBlend*(3-2*nudgeBlend),firmness=speedBlend*speedBlend*(3-2*speedBlend);
    return nudge+(firmness-nudge)*controlBlend*controlBlend*(3-2*controlBlend);
  }

  contactCompliance(speed, minimum, strikeSpeed=speed) {
    // Keep tiny touches unchanged, absorb the excess bounce of a moving
    // receiving foot, then restore the established deliberate-strike response.
    // This changes a contact impulse only; a separated ball remains entirely free.
    const control=Math.max(0,Math.min(1,speed-1));
    const strike=Math.max(0,Math.min(1,(strikeSpeed-this.config.footStrikeBlendStart)/
      (this.config.footStrikeBlendEnd-this.config.footStrikeBlendStart)));
    return 1-(1-minimum)*control*control*(3-2*control)*(1-strike*strike*(3-2*strike));
  }

  smoothContactBlend(value) {
    const t=Math.max(0,Math.min(1,value));
    return t*t*(3-2*t);
  }

  controlledPunt(f,surface=this._surface,motion=f.foot.locomotionVelocity,clearance=this.heightAboveGround()-this.ball.radius) {
    if(!motion||!Number.isFinite(motion.x+motion.y+motion.z))return 0;
    const bodyDrive=this._normal.dot(motion);
    if(bodyDrive<=.1)return 0;
    // The collider keeps its true world-space surface velocity. Separate the
    // controller's effort only when choosing impact compliance: walking into a
    // short touch must not unlock the material response of a deliberate strike.
    const localSpeed=Math.hypot(surface.x-motion.x,surface.y-motion.y,surface.z-motion.z);
    const deliberate=this.smoothContactBlend((localSpeed-this.config.footStrikeBlendStart)/
      (this.config.footStrikeBlendEnd-this.config.footStrikeBlendStart));
    const moving=this.smoothContactBlend((bodyDrive-.1)/.9);
    // Fade through the low toe/shin follow-through, so its second contact does
    // not suddenly regain firm-shot response. Rising lifts remain unrestricted.
    const low=1-this.smoothContactBlend((clearance-.03)/.42);
    const rising=this.smoothContactBlend((surface.y-.15)/.50);
    return low*moving*(1-deliberate)*(1-rising);
  }

  liftRestoration(clearance=this.heightAboveGround()-this.ball.radius) {
    // A rising boot under the ball, or a genuinely airborne descending ball,
    // needs some rebound for keep-ups. Sample before penetration correction:
    // a rolling side contact must not manufacture its own airborne condition.
    if(this._normal.y<=.35)return 0;
    const b=this.ball,below=this.smoothContactBlend((this._normal.y-.35)/.5);
    const rising=this.smoothContactBlend((this._surface.y-.15)/1.1);
    const descending=this.smoothContactBlend((clearance-.03)/.10)*
      this.smoothContactBlend((-b.velocity.y-.35)/1.65);
    return this.config.footLiftRestoration*below*(1-(1-rising)*(1-descending));
  }

  strikeContactNormal(surface, movement, approach, ballVelocity, foot) {
    const n=this._normal;
    if(approach<=0||n.y<-.65)return n;
    const dx=surface.x-(movement?.x??0),dz=surface.z-(movement?.z??0);
    const speed=Math.hypot(dx,dz);
    if(speed<=3.8)return n;
    const incidence=(dx*n.x+dz*n.z)/speed;
    if(n.y>.65){
      // When the boot sweeps under the ball the laces compress a patch that
      // rolls towards the toe. The initial geometric normal alone points
      // almost straight up and transfers very little of that forward stroke.
      const top=this._axis.set(0,1,0).applyQuaternion(foot.orientation).dot(n);
      if(top<=.55||incidence<=-.20)return n;
      const rise=surface.y-(movement?.y??0);
      const closure=dx*n.x+dz*n.z+rise*n.y;
      const relative=((surface.x-ballVelocity.x)*dx+(surface.z-ballVelocity.z)*dz)/speed;
      const loaded=this.smoothContactBlend((closure-.15)/1.8);
      const drive=this.smoothContactBlend((speed-3.8)/3)*this.smoothContactBlend((relative-1)/3);
      const forward=this.smoothContactBlend((speed/Math.max(1,Math.abs(rise))-.65)/.95);
      const face=this.smoothContactBlend((n.y-.65)/.28)*this.smoothContactBlend((top-.55)/.30);
      const roll=.75*loaded*drive*forward*face*this.smoothContactBlend((incidence+.20)/.20);
      if(roll===0)return n;
      return this._strikeNormal.set(n.x+roll*dx/speed,n.y,n.z+roll*dz/speed).normalize();
    }
    if(incidence<=.045||incidence>=.86)return n;
    const sideSlip=Math.abs(dx*n.z-dz*n.x)/speed;
    if(sideSlip<=.15)return n;
    const drive=surface.dot(n);
    if(drive<=0)return n;
    // A firm instep or toe edge compresses a patch of the ball. Its force
    // points a little farther into the stroke than the first geometric point.
    // A tangential skim, a square hit and a passive reception keep their normals.
    const blend=this.smoothContactBlend((speed-3.8)/3)*
      (1-this.smoothContactBlend((Math.abs(n.y)-.45)/.20))*this.smoothContactBlend((sideSlip-.15)/.30)*
      this.smoothContactBlend((incidence-.045)/.20)*(1-this.smoothContactBlend((incidence-.48)/.38))*
      this.smoothContactBlend((drive/approach-.52)/.40);
    if(blend<=0)return n;
    const tilt=.39*blend/speed;
    const x=n.x+dx*tilt,z=n.z+dz*tilt;
    const scale=Math.hypot(n.x,n.z)/Math.hypot(x,z);
    const patch=this._strikeNormal.set(x*scale,n.y,z*scale);
    // A ball already travelling abreast of the boot must remain free to slide
    // past it. Keep the geometric collision if tilting would reduce closure.
    return surface.dot(patch)-ballVelocity.dot(patch)>approach ? patch : n;
  }

  liftGroundLaunch(instep,grounded,approach,surfaceSpeed,b,surface) {
    const cfg=this.config,n=this._normal;
    const active=Math.max(0,surface.dot(n));
    const effort=this.smoothContactBlend((surfaceSpeed-cfg.instepLaunchStartSpeed)/
      (cfg.instepLaunchFullSpeed-cfg.instepLaunchStartSpeed));
    const drive=this.smoothContactBlend((active-.5)/1.5)*
      this.smoothContactBlend((Math.min(1,active/Math.max(approach,.0001))-.35)/.4);
    const shallow=this.smoothContactBlend((n.y+.10)/.10)*
      (1-this.smoothContactBlend((n.y-.20)/.35));
    const planarBoot=Math.hypot(surface.x,surface.z);
    const rise=this.smoothContactBlend((surface.y-.35)/1.60)*
      this.smoothContactBlend((surface.y/Math.max(1,planarBoot)-.035)/.20);
    const scoop=rise*this.smoothContactBlend((n.y+.22)/.18)*
      this.smoothContactBlend((surfaceSpeed-2.25)/2.25);
    // A rising sweep through the equator can lift the ball even with a level
    // instep pose. Use existing launch speed so a chip trades pace for height.
    const angle=Math.max(cfg.instepLaunchAngle*instep*grounded*effort*drive*shallow,
      (.29+.07*instep)*scoop*grounded*drive);
    if(angle<=0)return;
    const speed=b.velocity.length(),planar=Math.hypot(b.velocity.x,b.velocity.z);
    const vertical=speed*Math.sin(angle);
    if(planar<1e-6||b.velocity.y>=vertical)return;
    // Redistribute launch velocity without changing its magnitude or spin.
    const scale=Math.sqrt(Math.max(0,speed*speed-vertical*vertical))/planar;
    b.velocity.x*=scale;b.velocity.z*=scale;b.velocity.y=vertical;
  }

  moderateShotLift(foot, clearance, velocity=this.ball.velocity, subtractRun=null) {
    const naturalLift = 3.25;
    // Driven shots keep their horizontal pace and spin. Allow a little more
    // height for a genuinely rising boot or when striking an airborne ball.
    if (velocity.y <= naturalLift || Math.hypot(velocity.x, velocity.z) < this.config.footStrikeBlendStart) return;
    const swing = foot.ankleVelocity;
    const upward = swing.y / Math.max(1, Math.hypot(swing.x-(subtractRun?.x??0), swing.z-(subtractRun?.z??0)));
    const chip = this.smoothContactBlend((upward - .22) / .56);
    const volley = this.smoothContactBlend((clearance - .045) / .30);
    const knee = naturalLift + .75 * chip + 1.25 * volley;
    const excess = velocity.y - knee;
    if (excess <= 0) return;
    const range = 2.45 + 2.9 * chip + 2.2 * volley;
    const reduced = excess * range / (range + excess);
    velocity.y = knee + reduced;
  }

  releaseFootStrike(f, penetration) {
    const state=f.state,b=this.ball,cfg=this.config;
    state.correctDirection=false;
    if (state === this._launchedFoot) {
      const outgoing = b.velocity.dot(this._launchDirection);
      const drive = this._surface.dot(this._launchDirection);
      if (outgoing > Math.max(1.8, b.velocity.length() * .45) && drive >= -1) {
        // The same boot can sweep through again after a boosted or moderated
        // launch. Let the ball fly without a second impulse or positional shove.
        state.contact = true;
        return true;
      }
      this._launchedFoot = null;
    }
    if(state.strikeUntil<=this.time)return false;
    const direction=state.releaseDirection,outgoing=b.velocity.dot(direction);
    const drive=this._surface.dot(direction),alignment=this._normal.dot(direction);
    if(outgoing<6||drive< -1){state.strikeUntil=state.releaseUntil=0;return false;}
    // A stroke that accelerates after contact can scoop a released ball before
    // either reaches the ceiling. Preserve the established direction only for
    // this fast, upward-turning continuation of an initially level strike.
    const surfaceSpeedSq=this._surface.lengthSq();
    state.correctDirection=alignment>.35&&drive>Math.max(16,state.strikeSpeed*.65)&&
      surfaceSpeedSq>400&&(surfaceSpeedSq>state.strikeSpeed*state.strikeSpeed*1.3225||
        this._surface.y-state.strikeSurfaceY>Math.max(8,state.strikeSpeed*.25))&&
      this._normal.y>state.strikeNormalY+.08&&
      state.strikeSurfaceY<=Math.max(1.5,state.strikeSpeed*.15);
    if(state.releaseUntil<=this.time||outgoing<cfg.maxSpeed*.5)return false;
    if(drive<cfg.maxSpeed*.5||alignment<.35)return false;
    // The tracked shoe can outrun a ball at its speed ceiling. Its continuing
    // sweep belongs to the strike already resolved, not another powered kick.
    // Separate along that launch direction so the rotating boot cannot scoop
    // the ball upward through either impulses or position corrections.
    state.contact=true;
    if(penetration>0)b.position.addScaledVector(direction,(penetration+.0001)/alignment);
    return true;
  }

  footImpact(b,surface,approach,surfaceSpeed,controlPunt,liftRestore,instep,grounded,dt,normal=this._normal){
    const cfg=this.config;
    let impulse=0;
    // Use the complete physical surface velocity, including the player's
    // motion once. A fast grazing swing must keep its tangential grip and curve
    // even when only a small part of that speed points into the ball.
    if (approach > 0) {
      // Contact velocity already includes running once. High-energy impacts
      // compress the boot/ball instead of reaching a low artificial speed cap.
      const activeSpeed=Math.max(0,surface.dot(normal)),share=Math.min(1,activeSpeed/approach);
      const compression=Math.max(0,Math.min(1,(activeSpeed-cfg.footFirmImpactSpeed)/(cfg.footPowerCompressionSpeed-cfg.footFirmImpactSpeed)));
      const receiveBlend=Math.max(0,Math.min(1,(approach-.40)/(cfg.footFirmImpactSpeed-.40)));
      const firmness=this.contactFirmness(approach);
      const activeFull=this.contactCompliance(surfaceSpeed,cfg.footControlRestitutionScale);
      const activeCompliance=activeFull+(this.contactCompliance(surfaceSpeed,
        cfg.footControlRestitutionScale,0)-activeFull)*controlPunt;
      const active=(activeCompliance+(1-activeCompliance)*liftRestore)*cfg.footRestitution*Math.min(firmness,this.contactFirmness(activeSpeed))*(1-compression*compression*(3-2*compression));
      // Incoming ball energy cannot unlock active shot power. A passive boot
      // absorbs more of a hard rebound while tiny receiving touches stay soft.
      const incomingSpeed=Math.max(0,approach-activeSpeed);
      const receivingCompliance=this.contactCompliance(incomingSpeed,cfg.footControlRestitutionScale,Math.max(surfaceSpeed,incomingSpeed));
      const receiving=(receivingCompliance+(1-receivingCompliance)*liftRestore)*(cfg.footRestitution+(cfg.footReceiveRestitution-cfg.footRestitution)*receiveBlend*receiveBlend*(3-2*receiveBlend))*firmness;
      const restitution=share>=1?active:receiving+(active-receiving)*share;
      impulse = (1 + restitution) * approach;
      b.velocity.addScaledVector(normal, impulse);
    }
    // Gravity supplies a normal load while a ball is supported on a sole/toe.
    // This permits physical balancing and rolling without snapping to the boot.
    const support=Math.max(0,this._normal.y)*cfg.gravity*dt;
    // Allow tangential slip on controlled touches so a reversing boot does not
    // transfer as much rolling spin into an accidental hop.
    // Scale the single friction impulse; its linear and angular effects remain
    // coupled in surfaceFriction. Ground friction and free rolling are unchanged.
    if(impulse>0||support>0){
      const frictionFull=this.contactCompliance(surfaceSpeed,cfg.footControlFrictionScale);
      const friction=frictionFull+(this.contactCompliance(surfaceSpeed,
        cfg.footControlFrictionScale,0)-frictionFull)*controlPunt;
      this.surfaceFriction(normal,surface,Math.max(impulse,support)*cfg.footFriction*friction,b);
    }
    if(approach>.045&&impulse>0&&grounded>0&&(instep>0||surface.y>.35))
      this.liftGroundLaunch(instep,grounded,approach,surfaceSpeed,b,surface);
    return impulse;
  }

  shapeLaunch(velocity,strengthScale,paceScale,flatPower,foot,clearance,subtractRun=null) {
    velocity.multiplyScalar(strengthScale);
    if(foot)this.moderateShotLift(foot,clearance,velocity,subtractRun);
    // Power Strike adds its share to the launch after loft shaping. Stacked
    // copies add equal increments while the original kick keeps its angle.
    if(flatPower)velocity.multiplyScalar(1+flatPower/strengthScale);
    velocity.x*=paceScale;velocity.z*=paceScale;
  }

  finishLaunch(state,ceiling,scale,regular=null) {
    const b=this.ball;
    b.velocity.clampLength(0,ceiling);
    if(regular){
      regular.clampLength(0,ceiling);
      const maxPace=Math.hypot(regular.x,regular.z)*this.runUpLimit;
      const pace=Math.hypot(b.velocity.x,b.velocity.z);
      if(pace>maxPace){const factor=maxPace/pace;b.velocity.x*=factor;b.velocity.z*=factor;}
      const maxSpeed=regular.length()*this.runUpLimit;
      if(b.velocity.lengthSq()>maxSpeed*maxSpeed)b.velocity.clampLength(0,maxSpeed);
    }
    b.velocity.multiplyScalar(scale);
    b.velocity.y*=1-this.shotLiftReduction;
    this._shotSpeedLimit=b.velocity.lengthSq()>this.config.maxSpeed**2?ceiling*scale:0;
    this._launchedFoot=state;
    this._followThroughUntil=this.time+SHOT_FOLLOW_THROUGH_SECONDS;
    this._launchDirection.copy(b.velocity).normalize();
    this._curlBoot=state;
  }

  releaseHeldDrag() {
    const held=this.heldDrag,b=this.ball;
    if(!held)return;
    this.heldDrag=null;
    let regular=null;
    if(held.compareRun){
      regular=this._regularRunBall.velocity.subVectors(b.velocity,this._heldRunVelocity);
      this.shapeLaunch(regular,held.regularStrength,held.paceScale,held.flatPower);
    }
    this.shapeLaunch(b.velocity,held.strengthScale,held.paceScale,held.flatPower);
    this.finishLaunch(held.state,held.ceiling,held.scale,regular);
  }

  collideFoot(f, alpha, dt) {
    const b = this.ball, foot = f.foot, state = f.state, cfg = this.config;
    if(b.position.distanceToSquared(f.targetAnkle)>f.contactReach*f.contactReach)return;
    const instep=Number.isFinite(foot.instepAmount)?Math.max(0,Math.min(1,foot.instepAmount)):Number(!!foot.instep);
    f.orientation.slerpQuaternions(f.previousOrientation,f.targetOrientation,alpha);
    f.inverse.copy(f.orientation).invert();f.axis.set(0,0,1).applyQuaternion(f.orientation);
    f.shinOrientation.slerpQuaternions(f.previousShinOrientation,f.targetShinOrientation,alpha);
    f.shinInverse.copy(f.shinOrientation).invert();
    this._ankleCenter.lerpVectors(f.previousAnkle,f.targetAnkle,alpha);
    if(foot.contactShape&&foot.contactOffset){
      this._footCenter.copy(this._ankleCenter);
      this._footCenter.add(this._axis.copy(foot.contactOffset).applyQuaternion(f.orientation));
    }else this._footCenter.lerpVectors(foot.previous,foot.position,alpha);
    let distance,radius;
    if(foot.contactShape){
      radius=b.radius+cfg.contactSkin;distance=this.contactDistance(f,radius);
      if(!Number.isFinite(distance)||distance>radius)return;
    }else{
      this._a.copy(this._footCenter).addScaledVector(f.axis, -f.halfLength);
      this._b.copy(this._footCenter).addScaledVector(f.axis, f.halfLength);
      this.closestPoint(b.position,this._a,this._b,this._point);
      this._normal.subVectors(b.position,this._point);radius=b.radius+f.radius+cfg.contactSkin;
      const distSq=this._normal.lengthSq();if(distSq>radius*radius)return;distance=Math.sqrt(distSq);
      if(distance>1e-6)this._normal.multiplyScalar(1/distance);
      else{this._normal.copy(f.velocity);this._normal.y=Math.max(0,this._normal.y);if(this._normal.lengthSq()<.0001)this._normal.set(0,0,-1);this._normal.normalize();}
    }
    state.seen = true;
    this.footSurfaceVelocity(f,this._point,this._surface);
    // Let this leg's shin finish its physical follow-through after an eligible boot launch.
    // A shin can never charge or start a drag itself.
    if(this.heldDrag&&this.heldDrag.state!==state)this.releaseHeldDrag();
    if(this.drag.foot!==null&&(this.drag.foot!==f.id||f.contactPart!=='boot'))this.drag.reset();
    if(this.releaseFootStrike(f,radius-distance)){
      if(this._curlBoot===state||this.heldDrag?.state===state)this.recordWrap(f);
      return;
    }
    this._relative.subVectors(b.velocity, this._surface);
    let approach = -this._relative.dot(this._normal);
    const penetration = radius - distance;
    const height=this.heightAboveGround(),clearance=height-b.radius;
    const liftRestore=this.liftRestoration(clearance);
    const airborne = height > b.radius + .05;
    const controlPunt=this.controlledPunt(f,this._surface,foot.locomotionVelocity,clearance);
    const newTouch=!state.contact&&(approach>.045||(penetration>.008&&f.velocity.lengthSq()>.003));
    const firstContact=newTouch&&this._untouched;
    const movement=foot.locomotionVelocity;
    let drive=this._surface.dot(this._normal);
    let localDrive=drive-(movement?Math.max(0,this._normal.dot(movement)):0);
    const dragLaunch=this.drag.canLaunch(f.id,this.time,localDrive,approach);
    const strikeContact=newTouch||dragLaunch;
    let event;
    if (newTouch) {
      this._untouched = false;
      this._launchedFoot = null;
      this.redirectPlayerShot('foot');
      event = {
        type: 'touch', footId: f.id, time: this.time, speed: Math.max(0, approach),
        instep: instep>.5, instepAmount: instep, surface: f.contactPart, position: b.position.clone(), airborne
      };
      state.contact = true;
      this.events.push(event);
    }
    // The two-millimetre skin bridges numerical gaps, not a hidden oversized foot.
    // A resting boot may support or trap a ball without repeated bounce impulses.
    if (penetration > 0) {
      if(state.correctDirection)b.position.addScaledVector(state.releaseDirection,
        (penetration+.0001)/this._normal.dot(state.releaseDirection));
      else b.position.addScaledVector(this._normal, penetration + .0001);
    }
    const surfaceSpeed=this._surface.length();
    const bootStrike=strikeContact&&f.contactPart==='boot';
    const grounded=bootStrike?1-this.smoothContactBlend((clearance-.004)/.03):0;
    const runBonus=foot.runBonusVelocity;
    const held=this.heldDrag;
    const continuing=state.strikeUntil>this.time;
    const activeBoot=newTouch&&bootStrike&&!continuing;
    const normal=activeBoot?this.strikeContactNormal(this._surface,movement,approach,b.velocity,f):this._normal;
    if(normal!==this._normal){
      drive=this._surface.dot(normal);
      localDrive=drive-(movement?Math.max(0,normal.dot(movement)):0);
      approach=drive-b.velocity.dot(normal);
    }
    const strikeAttempt=strikeContact&&!continuing&&f.contactPart==='boot'&&drive>2.2&&drive>approach*.65&&localDrive>2.2;
    const sampleRun=(held||strikeAttempt)&&this.runUpLimit!==Infinity&&movement&&runBonus&&
      (runBonus.lengthSq()>1e-10||held?.compareRun);
    if(sampleRun){
      this._regularRunBall.velocity.copy(b.velocity);this._regularRunBall.spin.copy(b.spin);
      if(held?.compareRun){this._regularRunBall.velocity.sub(this._heldRunVelocity);this._regularRunBall.spin.sub(this._heldRunSpin);}
    }
    const impulse=this.footImpact(b,this._surface,approach,surfaceSpeed,controlPunt,liftRestore,instep,grounded,dt,normal);
    if(state.correctDirection&&impulse>0){
      const speed=b.velocity.length();b.velocity.copy(state.releaseDirection).multiplyScalar(speed);
    }
    const strike=strikeAttempt&&impulse>0&&b.velocity.lengthSq()>=cfg.footStrikeBlendStart**2;
    const compareRun=sampleRun&&(held||strike);
    let regularImpulse=0,regularDrive=0,regularApproach=0;
    if(compareRun){
      // Repeat the same physical contact without this perk's extra stick travel.
      // A held drag keeps the difference through its accelerating follow-through.
      const regular=this._regularRunBall,surface=this.footSurfaceVelocity(f,this._point,this._regularRunSurface,runBonus);
      const run=this._regularRunMotion.subVectors(movement,runBonus);
      const geometricApproach=surface.dot(this._normal)-regular.velocity.dot(this._normal);
      const regularNormal=activeBoot?this.strikeContactNormal(surface,run,geometricApproach,regular.velocity,f):this._normal;
      regularDrive=surface.dot(regularNormal);regularApproach=regularDrive-regular.velocity.dot(regularNormal);
      const punt=this.controlledPunt(f,surface,run,clearance);
      regularImpulse=this.footImpact(regular,surface,regularApproach,surface.length(),punt,liftRestore,instep,grounded,dt,regularNormal);
      if(state.correctDirection&&regularImpulse>0){
        const speed=regular.velocity.length();regular.velocity.copy(state.releaseDirection).multiplyScalar(speed);
      }
      if(held||dragLaunch){
        this._heldRunVelocity.subVectors(b.velocity,regular.velocity);this._heldRunSpin.subVectors(b.spin,regular.spin);
        if(held)held.compareRun=true;
      }
    }
    // Remember a firm stroke's launch, but leave ordinary steady contacts unchanged.
    // An accelerating follow-through can outrun the ceiling after its first
    // impact; it must not gain a new upward direction at that later overlap.
    if (strike) {
      const launchSpeed = b.velocity.length();
      state.wrapSpin=0;
      this.recordWrap(f);
      if(!event){
        this.redirectPlayerShot('foot');
        event={type:'touch',footId:f.id,time:this.time,speed:Math.max(0,approach),continuedContact:true,
          instep:instep>.5,instepAmount:instep,surface:f.contactPart,position:b.position.clone(),airborne};
        this.events.push(event);
      }
      if(dragLaunch)event.dragshot=true;
      this.drag.reset();
      event.shot = true;
      this._curveShot = this.curveGoal ? event : null;
      this._shotTurn = 0;
      event.openingStrike = firstContact && !dragLaunch;
      event.volley = airborne || (this.volleyBounceGrace>0 && this.time-this._lastBounceTime<=this.volleyBounceGrace+1e-9);
      event.groundShot = firmGroundShot(b.velocity,clearance,cfg);
      const priorWindowTouches = this.recordWindowContact(false,event.continuedContact);
      if (this.techniques.active) this.techniques.recordStrike(event, b.velocity);
      const strength = this.shotStrength + (event.volley ? this.airShotStrength - 1 : 0) +
        (event.groundShot ? this.groundShotStrength : 0) + (outsidePenaltyArea(event.position) ? this.outsideShotStrength : 0) +
        (f.id === 'left' ? this.leftFootShotPace : 0) + (event.instep ? this.instepShotStrength : 0) +
        (event.openingStrike ? this.firstTouchStrength : 0) +
        priorWindowTouches * this.touchWindowStrength +
        (event.halfVolley ? this.techniques.effects.halfVolleyStrength || 0 : 0);
      const paceScale = 1 + (event.instep && airborne ? this.instepVolleyPace : 0) +
        (this.techniques.active ? this.techniques.paceBonus(event) : 0);
      const activeStrength=strength-this.flatShotPower;
      const strengthScale=shotStrengthScale(activeStrength,launchSpeed,impulse,drive,approach);
      const regular=compareRun?this._regularRunBall.velocity:null;
      const regularStrength=regular?shotStrengthScale(activeStrength,regular.length(),regularImpulse,regularDrive,regularApproach):strengthScale;
      const ceiling=cfg.maxSpeed*strength*paceScale;
      const dragScale=dragLaunch?1+this.dragshotPace:1;
      if(event.continuedContact){
        // A held ball can still be accelerating with the boot. Tag the shot
        // now for scoring, but let the solver finish that physical sweep.
        this.heldDrag={state,strengthScale,paceScale,flatPower:this.flatShotPower,regularStrength,compareRun:!!compareRun,
          ceiling:ceiling*PLAYER_SHOT_POWER,scale:dragScale};
      }else{
        if(regular)this.shapeLaunch(regular,regularStrength,paceScale,this.flatShotPower,f,clearance,runBonus);
        this.shapeLaunch(b.velocity,strengthScale,paceScale,this.flatShotPower,f,clearance);
        this.finishLaunch(state,ceiling,PLAYER_SHOT_POWER*dragScale,regular);
      }
    }
    if(!strike&&held?.state===state)this.recordWrap(f);
    const speedSq=b.velocity.lengthSq();
    if(!this.heldDrag && state.contact && !event?.shot && !continuing && f.contactPart==='boot' && clearance<.24 && speedSq<8**2){
      this.drag.observe(f.id,this.time,b.position,this._footCenter,
        Math.hypot(this._surface.x-(movement?.x??0),this._surface.z-(movement?.z??0)));
    }
    // A follow-through, a bounce or a save can slow the same shot into the
    // dribbling range. Only a distinct player touch starts a new roll.
    if (event && !continuing) {
      b.fromPlayerShot = event.shot === true;
      b.shotOrigin = event.shot ? event.position : null;
      this.setShotFoot(b.fromPlayerShot ? f.id : null, !!event.switchShot, !!event.farSide, !!event.groundShot);
    }
    if (event && !event.shot) {
      event.control = speedSq <= 3.2 ** 2 || drive <= 2.2 || controlPunt > .60;
      this.recordWindowContact(event.control);
      if (this.techniques.active && !continuing) this.techniques.recordControl(event);
    }
    if(!continuing&&f.contactPart==='boot'&&approach>cfg.footFirmImpactSpeed&&
      drive>cfg.footStrikeBlendEnd&&drive>surfaceSpeed*.5&&drive/approach>.65&&
      speedSq>cfg.footStrikeBlendEnd**2&&controlPunt<.1){
      state.releaseDirection.copy(b.velocity).normalize();state.strikeUntil=this.time+.09;
      state.strikeSpeed=surfaceSpeed;state.strikeNormalY=this._normal.y;state.strikeSurfaceY=this._surface.y;
    }
    if(state.strikeUntil>this.time&&impulse>0&&drive>cfg.maxSpeed*.8&&
      this._normal.dot(state.releaseDirection)>.35&&
      (speedSq>=cfg.maxSpeed*cfg.maxSpeed||surfaceSpeed>=cfg.maxSpeed)&&controlPunt<.1){
      if(continuing)b.velocity.copy(state.releaseDirection).multiplyScalar(Math.sqrt(speedSq));
      state.releaseUntil=state.strikeUntil;
    }
  }

  surfaceFriction(normal, surfaceVelocity, limit, b=this.ball) {
    const r = b.radius;
    this._cross.copy(normal).multiplyScalar(-r);
    this._tangent.crossVectors(b.spin, this._cross).add(b.velocity).sub(surfaceVelocity);
    this._tangent.addScaledVector(normal, -this._tangent.dot(normal));
    // Solid-sphere translational plus rotational effective inverse mass = 3.5/m.
    this._impulse.copy(this._tangent).multiplyScalar(-1 / 3.5);
    this._impulse.clampLength(0, limit);
    b.velocity.add(this._impulse);
    this._tangent.crossVectors(this._cross, this._impulse).multiplyScalar(2.5 / (r * r));
    b.spin.add(this._tangent);
  }

  strikeLooseFragment(solver,hit){
    const b=this.ball,{point,normal,body}=hit;
    const arm=this._cross.copy(normal).multiplyScalar(-b.radius);
    const relative=this._relative;
    const updateRelative=()=>{
      solver.pointVelocity(body,point,this._fragmentSurface);
      relative.crossVectors(b.spin,arm).add(b.velocity).sub(this._fragmentSurface);
    };
    updateRelative();
    const incoming=-relative.dot(normal);
    if(incoming<=0)return;
    const bounce=incoming<.65?0:body.kind==='metal'?.48:body.kind==='wood'?.38:.30;
    const impulse=incoming*(1+bounce)/(1/b.mass+solver.impulseDenominator(body,point,normal));
    b.velocity.addScaledVector(normal,impulse/b.mass);
    solver.push(body,point,this._impulse.copy(normal).multiplyScalar(-impulse));
    // Account for rotation at the point of contact on both bodies after the
    // normal impulse. An edge hit can spin the shard as well as the football.
    updateRelative();
    const tangent=this._tangent.copy(relative).addScaledVector(normal,-relative.dot(normal));
    const slide=tangent.length();
    if(slide>1e-6){
      tangent.multiplyScalar(1/slide);
      const friction=Math.min(.33*impulse,slide/(3.5/b.mass+solver.impulseDenominator(body,point,tangent)));
      const drag=this._impulse.copy(tangent).multiplyScalar(-friction);
      b.velocity.addScaledVector(drag,1/b.mass);
      b.spin.addScaledVector(this._surface.crossVectors(arm,drag),2.5/(b.mass*b.radius*b.radius));
      solver.push(body,point,drag.negate());
    }
    if(incoming>.5||this.heldDrag)this.redirectPlayerShot('scenery');
    if(incoming>1.35 && this.time-this._sceneryEventTime>.075){
      this.events.push({type:'seatImpact',material:body.kind,stage:'tap',speed:incoming,time:this.time,position:point.clone()});
      this._sceneryEventTime=this.time;
    }
  }

  collideSurroundings(dt) {
    const b=this.ball,collider=this.surroundings;
    const damage=collider.seatDamage,solver=damage?.fragments;
    let start=this._previous,end=b.position,remaining=dt,supported=false;
    // Resolve a second face when an unusually fast shot reaches a wall and
    // its footing in one substep. Keep the last safe contact in a tight corner.
    for(let i=0;i<3;i++){
      const hit=collider.sweepSphere(start,end,b.radius);
      const loose=damage?.debris?.length && solver?.sweepSphere(start,end,b.radius,this._ignoreReleasedFragment);
      if(loose && (!hit||loose.t<hit.t-1e-7)){
        b.position.lerpVectors(start,end,loose.t).addScaledVector(loose.normal,loose.depth+.000025);
        this.strikeLooseFragment(solver,loose);
        remaining*=1-loose.t;
        if(remaining<=1e-8)break;
        start=this._sceneryStart.copy(b.position);
        end=this._sceneryEnd.copy(start).addScaledVector(b.velocity,remaining);
        continue;
      }
      if(!hit){if(i)b.position.copy(end);break;}
      const {normal,material,t,depth}=hit;
      b.position.lerpVectors(start,end,t).addScaledVector(normal,depth+.000025);
      const incoming=Math.max(0,-b.velocity.dot(normal));
      let seat=null;
      if(damage && incoming>=1.35){
        const contact=this._point.copy(b.position).addScaledVector(normal,-b.radius-.000025);
        const serial=damage.serial;
        seat=collider.strikeSeat(hit,contact,b.velocity,incoming);
        if(seat && (seat.stage!=='tap' || this.time-this._sceneryEventTime>.075)){
          this.events.push({type:'seatImpact',...seat,speed:incoming,time:this.time,position:contact.clone()});
          this._sceneryEventTime=this.time;
        }
        if(seat?.stage==='break'||seat?.stage==='detach'){
          this.redirectPlayerShot('scenery');
          // The ball has already paid for tearing these particular fragments.
          // Give it time to leave their starting positions before recontact.
          if(solver)for(const body of damage.debris)if(body.serial>serial){
            this._releasedFragments.set(body,{serial:body.serial,until:this.time+Math.min(.035,2*b.radius/incoming)});
          }
          // Tearing a shell consumes a finite amount of energy. Sweep again
          // from this contact so surviving plastic, bolts or the next row can
          // still stop the ball, even in the same fixed step.
          const resistance=seat.resistance??9*SEAT_STRENGTH[seat.material];
          const lost=incoming-Math.sqrt(Math.max(0,incoming*incoming-resistance*resistance));
          b.velocity.addScaledVector(normal,lost);
          remaining*=1-t;
          if(remaining<=1e-8)break;
          start=this._sceneryStart.copy(b.position);
          end=this._sceneryEnd.copy(start).addScaledVector(b.velocity,remaining);
          continue;
        }
      }
      const upwards=normal.y>=.70,pace=b.curvePace;
      const response=SCENERY_RESPONSE[material]??SCENERY_RESPONSE.rigid;
      const restitution=incoming<.65*pace?0:response.restitution;
      if(incoming>0){
        if(material!=='earth' && (incoming>.5||this.heldDrag))this.redirectPlayerShot('scenery');
        const impulse=incoming*(1+restitution);
        b.velocity.addScaledVector(normal,impulse);
        this._surface.set(0,0,0);
        this.surfaceFriction(normal,this._surface,response.friction*impulse);
        if(!seat&&incoming>1.1&&this.time-this._sceneryEventTime>.075){
          this.events.push({type:'scenery',material,soundMaterial:hit.soundMaterial??material,speed:incoming,time:this.time,position:b.position.clone()});
          this._sceneryEventTime=this.time;
        }
      }
      if(upwards){
        supported=true;
        this._sawFlight=false;
        if(incoming>.65*pace)this._lastBounceTime=this.time;
        if(!restitution){
          const speed=b.velocity.length();
          if(speed>0){
            const damping=Math.max(0,1-response.rolling*dt*pace/speed);
            b.velocity.multiplyScalar(damping);b.spin.multiplyScalar(damping);
          }
        }
      }
      remaining*=1-t;
      if(remaining<=1e-8||b.velocity.lengthSq()<1e-12)break;
      start=this._sceneryStart.copy(b.position);
      end=this._sceneryEnd.copy(start).addScaledVector(b.velocity,remaining);
    }
    return supported;
  }

  collideGround(dt, trackImpact = true) {
    const b = this.ball, r = b.radius;
    if (b.position.y > r + .00015) {
      if (trackImpact && this.heightAboveGround() - r > .032) this._sawFlight = true;
      return;
    }
    b.position.y = r;
    const pace = b.curvePace;
    const incoming = Math.max(0, -b.velocity.y);
    if (trackImpact && this._sawFlight) {
      this._sawFlight = false;
      if (incoming > .105 * pace) this.events.push({type: 'bounce', time: this.time, speed: incoming, position: b.position.clone()});
      if (incoming > .65 * pace) {
        this._lastBounceTime = this.time;
        if (this.techniques.halfEnabled) this.techniques.bounceAt = this.time;
      }
    }
    let normalImpulse = this.config.gravity * pace * pace * dt;
    if (b.velocity.y < 0) {
      if (incoming > .65 * pace) {
        b.velocity.y = incoming * this.config.restitution;
        normalImpulse += incoming * (1 + this.config.restitution);
      } else {
        normalImpulse += incoming; b.velocity.y = 0;
      }
    }
    this._normal.set(0, 1, 0); this._surface.set(0, 0, 0);
    this.surfaceFriction(this._normal, this._surface, this.config.groundFriction * normalImpulse);
    if (b.velocity.y > .15 * pace) return;
    const planarSpeed = Math.hypot(b.velocity.x, b.velocity.z) / pace;
    if (planarSpeed > 0) {
      // The final slow roll sheds slightly more energy. Smooth entry/exit keep
      // tiny nudges and the fast part of a pass free of a braking threshold.
      const rise=Math.max(0,Math.min(1,(planarSpeed-.30)/.70));
      const fall=Math.max(0,Math.min(1,(6-planarSpeed)/2));
      const slowBand=rise*rise*(3-2*rise)*fall*fall*(3-2*fall);
      // Short controlled taps settle sooner, with no threshold at either end.
      // The same loss acts on translation and rolling spin. A wider smooth
      // band also settles ordinary punts without changing feather touches,
      // airborne flight or the fast part of a driven ground shot.
      const controlBand=this.smoothContactBlend((planarSpeed-.10)/.40)*
        this.smoothContactBlend((3-planarSpeed)/1.5);
      const puntBand=this.smoothContactBlend((planarSpeed-1.5)/1.5)*
        (1-this.smoothContactBlend((planarSpeed-6)/3));
      // A tap can shed speed as its first skid turns into a roll. Ease into
      // the extra drag just below walking pace, then fade out above a sprint.
      const dribbleBand=b.fromPlayerShot?0:this.smoothContactBlend((planarSpeed-2.25)/1.5)*
        this.smoothContactBlend((8-planarSpeed)/(8-FB.sprintSpeed));
      const resistance=this.config.rollingResistance+this.config.slowRollingResistance*slowBand+
        this.config.controlRollingResistance*controlBand+this.config.puntRollingResistance*puntBand+
        this.config.dribbleRollingResistance*dribbleBand;
      const factor = Math.max(0, 1 - resistance * (dt * pace) / planarSpeed);
      b.velocity.x *= factor; b.velocity.z *= factor;
      // Rolling resistance removes both translational and rolling energy.
      b.spin.x *= factor; b.spin.z *= factor;
    }
    b.spin.y *= Math.exp(-1.7 * dt * pace);
    if (Math.hypot(b.velocity.x, b.velocity.z) < .025 * pace && Math.hypot(b.spin.x, b.spin.z) < .3 * pace) {
      b.velocity.x = 0; b.velocity.z = 0; b.spin.x = 0; b.spin.z = 0;
    }
  }

  collideFrame(frame) {
    const b = this.ball;
    const total=b.radius+FB.postRadius;
    if(b.position.z<Math.min(frame.a.z,frame.b.z)-total||b.position.z>Math.max(frame.a.z,frame.b.z)+total)return;
    this.closestPoint(b.position, frame.a, frame.b, this._point);
    this._normal.subVectors(b.position, this._point);
    const sq = this._normal.lengthSq();
    if (sq >= total * total) return;
    const distance = Math.sqrt(sq);
    if (distance > 1e-7) this._normal.multiplyScalar(1 / distance);
    else this._normal.copy(b.velocity).negate().normalize();
    const speed = -b.velocity.dot(this._normal);
    b.position.addScaledVector(this._normal, total - distance + .0001);
    if (speed > 0) {
      const newAttackingHit=frame.a.z<0&&!b.offWoodwork;
      this.redirectPlayerShot('frame');
      b.velocity.addScaledVector(this._normal, speed * 1.72);
      this._surface.set(0, 0, 0);
      this.surfaceFriction(this._normal, this._surface, speed * .16);
      const audible=this.time-this._frameEventTime>.06&&speed>.15;
      if (audible) {
        this.events.push({type: 'frame', time: this.time, speed, position: b.position.clone()});
        this._frameEventTime = this.time;
      }else if(newAttackingHit&&this.techniques.effects?.woodworkCredit){
        this.events.push({type:'frame-graze',time:this.time,position:b.position.clone()});
      }
      if(this.techniques.reboundEnabled&&(newAttackingHit||audible))this.techniques.recordRebound(this.time,frame.a.z<0);
    }
  }

}

export { FootballPhysics, challengeWindStrength };
