import { FB } from '../config.js';

const FIRM_GROUND_SPEED = 5.5;
const LOW_SHOT_CLEARANCE = .22;

function outsidePenaltyArea(position) {
  return Boolean(position && Number.isFinite(position.x) && Number.isFinite(position.z) &&
    (position.z > -FB.halfLength + FB.penaltyDepth || Math.abs(position.x) > FB.goalWidth * .5 + FB.penaltyDepth));
}

function firmGroundShot(velocity, clearance, config) {
  // Classify the original strike, so equipping more power cannot make a
  // control touch qualify or push an otherwise qualifying shot over the limit.
  const rise=Math.max(velocity.y,-velocity.y*config.restitution);
  return clearance<=.045 && velocity.x*velocity.x+velocity.z*velocity.z>=FIRM_GROUND_SPEED**2 &&
    rise*rise<=2*config.gravity*(LOW_SHOT_CLEARANCE-clearance);
}

export { firmGroundShot, outsidePenaltyArea };
