import { FT } from '../../vendor/three.js';
import { FB, footballClamp } from '../config.js';

const smooth = t => t * t * (3 - 2 * t);
const RETURN_DELAY = 1.35, PUSH_START = RETURN_DELAY-.24;

class KeeperPossession {
  constructor(keeper) {
    this.keeper = keeper;
    this.offset = new FT.Vector3();
    this.midpoint = new FT.Vector3();
    this.clear();
  }

  clear() {
    this.active = false;
    this.returningBall = false;
    this.unclaimedTime = 0;
    this.returnYaw = null;
    this.followUntil = -Infinity;
    this.heldSince = -Infinity;
    this.blockUntil = this.releaseUntil = -Infinity;
    this.gathering = false;
    const state = this.keeper.state;
    state.gather = state.scoop = state.carry = 0;
  }

  catchSpeed(ball) {
    const keeper = this.keeper;
    // The lightest direct ball bruise starts at 10 m/s of unassisted normal
    // speed. Even the final keeper leaves a margin below it, at any range.
    const pace = 3.5 + 6 * keeper._skill + 1.15 * keeper._finale;
    return Math.min(pace, 9.5 * Math.min(1, ball.curvePace || 1));
  }

  get returnDue() {
    return this.active && this.keeper.time-this.heldSince >= RETURN_DELAY;
  }

  track(ball, dt, attacker) {
    const keeper = this.keeper, state = keeper.state;
    if (this.returningBall && ball) {
      const depth = FB.halfLength - ball.position.z * keeper.goalEnd;
      const abandoned = !attacker || Math.hypot(attacker.x-ball.position.x,attacker.z-ball.position.z) > 2.85;
      this.unclaimedTime = abandoned && ball.velocity.lengthSq() < .50**2 && ball.position.y < ball.radius+.08
        ? this.unclaimedTime+dt : 0;
      if (this.unclaimedTime > .72 || depth > FB.goalAreaDepth || depth < 0 || Math.abs(ball.position.x) > FB.goalWidth * .5 + FB.goalAreaDepth)
        this.returningBall = false;
    }
    // Secure a low ball for a beat, draw it in, then straighten the legs.
    const carry = this.active ? smooth(footballClamp((keeper.time - this.heldSince - .065*this.caughtScoop) / (.58+.12*this.caughtScoop), 0, 1)) :
      (state.carry > .001 ? state.carry * Math.exp(-10 * dt) : 0);
    state.carry = carry;
    let reach = 0, crouch = 0, looseScoop = false;
    if (this.active) {
      reach = 1;
      crouch = this.caughtScoop * (1 - footballClamp((carry-.14)/.86,0,1));
      if (this.returnYaw !== null && keeper.time > this.heldSince + PUSH_START) {
        state.gatherTarget.set(keeper.position.x-.72*Math.sin(this.returnYaw),1.27,keeper.position.z-.72*Math.cos(this.returnYaw));
      }
    } else if (keeper.time < this.followUntil) {
      // The palms travel through the ball and briefly stay out as it leaves.
      reach = smooth(footballClamp((this.followUntil-keeper.time)/.20,0,1));
    } else if (ball && !this.returningBall && state.phase === 'ready' && !keeper.incapacitated && keeper.time >= this.blockUntil) {
      const p = ball.position, v = ball.velocity, dx = p.x - keeper.position.x, dz = p.z - keeper.position.z;
      if (Math.abs(dx) < 6 && Math.abs(dz) < 6 && Math.abs(p.y) < 3 && v.lengthSq() <= this.catchSpeed(ball) ** 2) {
        const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
        const forward = dx * fx + dz * fz, closing = -(v.x * fx + v.z * fz);
        const loose = keeper._readyTarget.loose && p.y < ball.radius+.16 && Math.abs(v.y) < 1.15;
        const approach = loose ? Math.max(0,closing+keeper.velocity.x*fx+keeper.velocity.z*fz) : closing;
        // Meet the ball in front of the chest. Predict where it will reach
        // the gloves so a slow pass doesn't get a full-extension dive.
        const lead = approach > .4 ? Math.max(0, (forward - .43) / approach) : 0;
        const handLead = loose ? Math.min(.12,lead) : lead;
        const x = dx + v.x * handLead, z = dz + v.z * handLead;
        const lateral = x * -fz + z * fx;
        const start = loose ? 1.10 + Math.min(.54,.18*approach) : .94 + Math.max(0, closing) * .44;
        if (forward > -.10 && forward < start && (loose || lead < .58) &&
            Math.abs(lateral) < .64 && (loose || closing > -1.6)) {
          const height = Math.max(ball.radius, p.y + v.y * lead - .5 * FB.gravity * lead * lead);
          if (height < 1.83) {
            const depth = footballClamp(loose ? x*fx+z*fz : forward, .24, loose ? .51 : .45);
            state.gatherTarget.set(keeper.position.x + fx * depth - fz * lateral, height,
              keeper.position.z + fz * depth + fx * lateral);
            looseScoop = loose;
            reach = loose ? smooth(footballClamp((start-forward)/(start-.65),0,1)) : 1;
            crouch = reach * footballClamp((.73 - height) / .51, 0, 1);
          }
        }
      }
    }
    if (this.returnYaw !== null && keeper.time > this.heldSince+PUSH_START) {
      // The release falls inside the stroke, while the palms still have
      // forward velocity and another hand's width of reach to follow through.
      const stroke = footballClamp((keeper.time-this.heldSince-PUSH_START)/.34,0,1);
      state.carry = 1-smooth(stroke*stroke);
      if (!this.active && keeper.time >= this.followUntil) this.returnYaw = null;
    }
    this.gathering = reach > 0;
    const response = 1 - Math.exp(-(reach ? 10 + 5 * keeper._skill : 8) * dt);
    const gloves = (reach - state.gather) * response, knees = (crouch - state.scoop) * response;
    state.gather += looseScoop ? Math.min(4.5*dt,gloves) : gloves;
    state.scoop += looseScoop ? Math.min(3.6*dt,knees) : knees;
    if (!reach && state.gather < .001) state.gather = state.scoop = 0;
  }

  canCatch(ball, alpha, incoming, gloveIndex) {
    const keeper = this.keeper;
    if (this.active || this.returningBall || keeper.time < this.blockUntil || keeper.incapacitated || keeper.ragdoll.active ||
        ball.position.z * keeper.goalEnd >= FB.halfLength + ball.radius ||
        ball.velocity.lengthSq() > this.catchSpeed(ball) ** 2) return false;
    const other = keeper.colliders[gloveIndex === 0 ? 1 : 0];
    this.midpoint.lerpVectors(other.previousA, other.a, alpha);
    // A fingertip at full stretch can parry. A catch needs the second glove
    // close enough to secure it, and an incoming ball or deliberate scoop.
    if (this.midpoint.distanceToSquared(ball.position) > .43 ** 2) return false;
    if (incoming <= 0 && !(this.gathering && ball.velocity.lengthSq() < 1.5 ** 2)) return false;
    const dx = ball.position.x - keeper.position.x, dz = ball.position.z - keeper.position.z;
    return -(dx * Math.sin(keeper.state.yaw) + dz * Math.cos(keeper.state.yaw)) > -.08;
  }

  catch(physics, incoming) {
    const keeper = this.keeper, ball = physics.ball;
    this.active = true;
    this.heldSince = keeper.time;
    this.caughtScoop = keeper.state.scoop;
    if (!this.gathering) keeper.state.gatherTarget.copy(ball.position);
    this.gloveMidpoint();
    this.offset.subVectors(ball.position, this.midpoint);
    const pickup = ball.position.y < ball.radius + .12 && ball.velocity.lengthSq() < 2 ** 2;
    physics.redirectPlayerShot('keeper');
    ball.fromPlayerShot = false;
    if (physics.techniques.reboundEnabled) physics.techniques.recordRebound(physics.time, false);
    physics.events.push({type:'save', caught:true, pickup, parry:false, forcedParry:false, surface:'glove',
      speed:Math.max(0,incoming), time:physics.time, position:ball.position.clone()});
    this.placeBall(ball);
    keeper._lastImpact = physics.time;
    keeper.saves++;
  }

  gloveMidpoint() {
    const hands = this.keeper.colliders;
    return this.midpoint.addVectors(hands[0].a, hands[1].a).multiplyScalar(.5);
  }

  placeBall(ball) {
    if (!this.active) return false;
    const settle = footballClamp((this.keeper.time - this.heldSince) / .24, 0, 1);
    ball.position.copy(this.gloveMidpoint()).addScaledVector(this.offset, 1 - smooth(settle));
    ball.position.y = Math.max(ball.radius, ball.position.y);
    ball.velocity.set(0, 0, 0);
    ball.spin.set(0, 0, 0);
    return true;
  }

  passAngle(from, target) {
    const forward = -this.keeper.goalEnd;
    const dx = (target?.x ?? from.x)-from.x;
    const dz = target ? (target.z-from.z)*forward : 3;
    return footballClamp(Math.atan2(dx,Math.max(dz,.4)),-1.03,1.03);
  }

  prepareReturn(target) {
    const keeper = this.keeper, age = keeper.time-this.heldSince;
    if (!this.active || age < .48 || (age >= PUSH_START+.05 && this.returnYaw !== null)) return;
    // Let him find the receiver with his feet while securing the ball. Commit
    // to the pass direction when the hands start coming away from his chest.
    const angle = this.passAngle(this.gloveMidpoint(),target);
    this.returnYaw = Math.atan2(-Math.sin(angle),keeper.goalEnd*Math.cos(angle));
  }

  releaseForReturn(ball, target) {
    if (!this.placeBall(ball)) return false;
    const keeper = this.keeper, forward = -keeper.goalEnd;
    const dx = (target?.x ?? keeper.position.x) - ball.position.x;
    const dz = ((target?.z ?? (ball.position.z + forward * 3)) - ball.position.z) * forward;
    const distance = Math.hypot(dx, dz);
    const prepared = this.returnYaw !== null;
    const angle = prepared ? Math.atan2(-Math.sin(this.returnYaw),-forward*Math.cos(this.returnYaw)) : this.passAngle(ball.position,target);
    const speed = footballClamp(1.7 + .30 * distance, 2.0, 6);
    ball.velocity.set(Math.sin(angle) * speed, .55, forward * Math.cos(angle) * speed);
    if (!prepared) keeper.state.gatherTarget.copy(ball.position).addScaledVector(ball.velocity, .075);
    this.active = false;
    this.returningBall = true;
    this.unclaimedTime = 0;
    this.followUntil = prepared ? keeper.time+.26 : -Infinity;
    this.blockUntil = keeper.time + .8;
    this.releaseUntil = keeper.time + .18;
    return true;
  }
}

export { KeeperPossession };
