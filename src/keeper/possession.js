import { FT } from '../../vendor/three.js';
import { FB, footballClamp } from '../config.js';

const smooth = t => t * t * (3 - 2 * t);

class KeeperPossession {
  constructor(keeper) {
    this.keeper = keeper;
    this.offset = new FT.Vector3();
    this.midpoint = new FT.Vector3();
    this.clear();
  }

  clear() {
    this.active = false;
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

  track(ball, dt) {
    const keeper = this.keeper, state = keeper.state;
    const carry = this.active ? smooth(footballClamp((keeper.time - this.heldSince) / .58, 0, 1)) :
      (state.carry > .001 ? state.carry * Math.exp(-10 * dt) : 0);
    state.carry = carry;
    let reach = false, crouch = 0;
    if (this.active) {
      reach = true;
      crouch = this.caughtScoop * (1 - carry);
    } else if (ball && state.phase === 'ready' && !keeper.incapacitated && keeper.time >= this.blockUntil) {
      const p = ball.position, v = ball.velocity, dx = p.x - keeper.position.x, dz = p.z - keeper.position.z;
      if (Math.abs(dx) < 6 && Math.abs(dz) < 6 && Math.abs(p.y) < 3 && v.lengthSq() <= this.catchSpeed(ball) ** 2) {
        const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
        const forward = dx * fx + dz * fz, closing = -(v.x * fx + v.z * fz);
        // Meet the ball in front of the chest. Predict where it will reach
        // the gloves so a slow pass doesn't get a full-extension dive.
        const lead = closing > .4 ? Math.max(0, (forward - .43) / closing) : 0;
        const x = dx + v.x * lead, z = dz + v.z * lead;
        const lateral = x * -fz + z * fx;
        if (forward > -.10 && forward < .94 + Math.max(0, closing) * .44 && lead < .58 &&
            Math.abs(lateral) < .64 && closing > -1.6) {
          const height = Math.max(ball.radius, p.y + v.y * lead - .5 * FB.gravity * lead * lead);
          if (height < 1.83) {
            const depth = footballClamp(forward, .24, .45);
            state.gatherTarget.set(keeper.position.x + fx * depth - fz * lateral, height,
              keeper.position.z + fz * depth + fx * lateral);
            crouch = footballClamp((.73 - height) / .51, 0, 1);
            reach = true;
          }
        }
      }
    }
    this.gathering = reach;
    const response = 1 - Math.exp(-(reach ? 10 + 5 * keeper._skill : 8) * dt);
    state.gather += ((reach ? 1 : 0) - state.gather) * response;
    state.scoop += (crouch - state.scoop) * response;
    if (!reach && state.gather < .001) state.gather = state.scoop = 0;
  }

  canCatch(ball, alpha, incoming, gloveIndex) {
    const keeper = this.keeper;
    if (this.active || keeper.time < this.blockUntil || keeper.incapacitated || keeper.ragdoll.active ||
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

  releaseForReturn(ball, target) {
    if (!this.placeBall(ball)) return false;
    const keeper = this.keeper, forward = -keeper.goalEnd;
    const dx = (target?.x ?? keeper.position.x) - ball.position.x;
    const dz = ((target?.z ?? (ball.position.z + forward * 3)) - ball.position.z) * forward;
    const distance = Math.hypot(dx, dz);
    const angle = footballClamp(Math.atan2(dx, Math.max(dz, .4)), -1.03, 1.03);
    const speed = footballClamp(1.7 + .30 * distance, 2.0, 6);
    ball.velocity.set(Math.sin(angle) * speed, .55, forward * Math.cos(angle) * speed);
    keeper.state.gatherTarget.copy(ball.position).addScaledVector(ball.velocity, .075);
    this.active = false;
    this.blockUntil = keeper.time + .8;
    this.releaseUntil = keeper.time + .18;
    return true;
  }
}

export { KeeperPossession };
