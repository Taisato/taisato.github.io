import { FT } from '../../vendor/three.js';
import { FB, OPEN_OAK } from '../config.js';

const PITCH_PAINT = Object.freeze({lineWidth:.115, minimumPixels:.45, centreRadius:9.15,
  penaltyDepth:FB.penaltyDepth, goalAreaDepth:FB.goalAreaDepth, penaltySpot:11, cornerRadius:1});

// The first seven metres past the touchlines and the attacking goal stay fully lit.
function perimeterFloodlight(x, z) {
  const outside = Math.max(Math.abs(x) - FB.halfWidth, Math.abs(z) - FB.halfLength);
  return outside <= 7 ? 1 : Math.exp(-Math.pow((outside - 7) / 11, 1.55));
}

function pitchFloodlight(x, z, perimeter = perimeterFloodlight(x, z)) {
  if (z >= 0) return 0;
  if (z <= -FB.halfwayFadeMetres) return perimeter;
  const t = -z / FB.halfwayFadeMetres;
  return perimeter * t * t * (3 - 2 * t);
}

// The ball shades with the turf across the whole gradient. Its silhouette
// dissolves between the nearest Freeroam spawn and the out-of-play plane.
function runoffOpacity(perimeter, z) {
  const side = Math.max(0, Math.min(1, (perimeter - .025) / (.4 - .025)));
  const rear = Math.max(0, Math.min(1, (FB.voidEdgeZ - z) / (FB.voidEdgeZ + FB.freeroamSpawnInset)));
  return side * side * (3 - 2 * side) * rear * rear * (3 - 2 * rear);
}

// Paint is part of the opaque turf draw. Filtering the covered interval keeps
// a line present even when no raster sample lands inside its physical width.
// Only subpixel paint gets a restrained .45-pixel readability floor; nearby
// strokes retain their actual 0.115 m width and circular/square geometry.
const PITCH_PAINT_FRAGMENT = `
varying vec2 vPitchPoint;
uniform vec3 uPitchPaint;
uniform vec3 uPitchFlood;
uniform vec3 uPitchAmbient;
uniform vec3 uPitchHorizon;
uniform vec2 uPitchExtent;
uniform float uPitchGoalHalf;
uniform float uTrainingLamp;
uniform float uGroundPresent;
uniform bool uUseRunoffGrass;
const float pitchHalfWidth = .0575;
const float pitchMinimumPixels = .45;

float pitchInterval(float value, float low, float high, float footprint) {
  float width = max(footprint, .00001);
  float overlap = min(value + width * .5, high) - max(value - width * .5, low);
  return clamp(overlap / width, 0.0, 1.0);
}
float pitchBand(float distance, float footprint) {
  float halfWidth = max(pitchHalfWidth, pitchMinimumPixels * footprint * .5);
  return pitchInterval(distance, -halfWidth, halfWidth, footprint);
}
float pitchSpan(float value, float low, float high, float footprint) {
  return pitchInterval(value, low - pitchHalfWidth, high + pitchHalfWidth, footprint);
}
float pitchBelow(float value, float limit, float footprint) {
  return clamp(.5 + (limit - value) / max(footprint, .00001), 0.0, 1.0);
}
float pitchCircleFootprint(vec2 point, float radius, vec2 signs, vec2 dx, vec2 dy) {
  vec2 normal = radius > .00001 ? point / radius * signs : vec2(1.0, 0.0);
  return max(.00001, abs(dot(normal, dx)) + abs(dot(normal, dy)));
}
float pitchSpot(vec2 point, float distance, float radius, float radialFootprint, vec2 footprint, float pixelArea) {
  float edge = pitchBelow(distance, radius, radialFootprint);
  float support = pitchInterval(point.x, -radius, radius, footprint.x) * pitchInterval(point.y, -radius, radius, footprint.y);
  // Bound by area and by actual axis support: a grazing footprint must not
  // spread a small spot sideways into a halo which cannot overlap the paint.
  return min(support, min(edge, min(1.0, 3.14159265359 * radius * radius / max(pixelArea, .00000001))));
}
float pitchPaintCoverage(vec2 point) {
  // Differentiate the original coordinates, before abs/min or shape unions.
  // fwidth(abs(distance)) can cancel on a line centre and recreate the gaps.
  vec2 dx = dFdx(point), dy = dFdy(point);
  vec2 footprint = max(abs(dx) + abs(dy), vec2(.00001));
  vec2 p = abs(point), signs = sign(point);
  float halfX = uPitchExtent.x, halfZ = uPitchExtent.y;
  float coverage = 0.0;
  float penaltyFront = halfZ - ${PITCH_PAINT.penaltyDepth.toFixed(1)}, penaltyHalf = uPitchGoalHalf + ${PITCH_PAINT.penaltyDepth.toFixed(1)};
  float smallFront = halfZ - ${PITCH_PAINT.goalAreaDepth.toFixed(1)}, smallHalf = uPitchGoalHalf + ${PITCH_PAINT.goalAreaDepth.toFixed(1)};
  // A pixel wholly between the straight markings needs none of their interval filters.
  vec2 nearest = min(abs(p - uPitchExtent), abs(p - vec2(penaltyHalf, penaltyFront)));
  nearest = min(nearest, abs(p - vec2(smallHalf, smallFront)));
  nearest.y = min(nearest.y, p.y);
  if (any(lessThanEqual(nearest, footprint + pitchHalfWidth))) {
    float across = pitchBelow(p.x, halfX + pitchHalfWidth, footprint.x);
    float along = pitchBelow(p.y, halfZ + pitchHalfWidth, footprint.y);
    coverage = max(coverage, pitchBand(p.x - halfX, footprint.x) * along);
    coverage = max(coverage, pitchBand(p.y - halfZ, footprint.y) * across);
    coverage = max(coverage, pitchBand(point.y, footprint.y) * across);
    coverage = max(coverage, pitchBand(p.y - penaltyFront, footprint.y) * pitchBelow(p.x, penaltyHalf + pitchHalfWidth, footprint.x));
    coverage = max(coverage, pitchBand(p.x - penaltyHalf, footprint.x) * pitchSpan(p.y, penaltyFront, halfZ, footprint.y));
    coverage = max(coverage, pitchBand(p.y - smallFront, footprint.y) * pitchBelow(p.x, smallHalf + pitchHalfWidth, footprint.x));
    coverage = max(coverage, pitchBand(p.x - smallHalf, footprint.x) * pitchSpan(p.y, smallFront, halfZ, footprint.y));
  }

  float pixelArea = abs(dx.x * dy.y - dx.y * dy.x);
  // A radial footprint is no larger than the sum of its axis footprints.
  // Include the entire antialiasing filter before skipping a distant arc.
  float padding = pitchHalfWidth + footprint.x + footprint.y;
  if (max(p.x, p.y) <= 9.15 + padding) {
    float centreDistance = length(p);
    float centreFootprint = pitchCircleFootprint(p, centreDistance, signs, dx, dy);
    coverage = max(coverage, pitchBand(centreDistance - 9.15, centreFootprint));
    coverage = max(coverage, pitchSpot(p, centreDistance, .12, centreFootprint, footprint, pixelArea));
  }

  vec2 penaltyPoint = p - vec2(0.0, halfZ - 11.0);
  if (max(p.x, abs(penaltyPoint.y)) <= 9.15 + padding) {
    float penaltyDistance = length(penaltyPoint);
    float penaltyFootprint = pitchCircleFootprint(penaltyPoint, penaltyDistance, signs, dx, dy);
    float penaltyArc = pitchBand(penaltyDistance - 9.15, penaltyFootprint);
    penaltyArc *= pitchBelow(p.y, penaltyFront + pitchHalfWidth, footprint.y);
    coverage = max(coverage, penaltyArc);
    coverage = max(coverage, pitchSpot(penaltyPoint, penaltyDistance, .105, penaltyFootprint, footprint, pixelArea));
  }

  vec2 cornerPoint = p - uPitchExtent;
  if (max(abs(cornerPoint.x), abs(cornerPoint.y)) <= 1.0 + padding) {
    float cornerDistance = length(cornerPoint);
    float cornerFootprint = pitchCircleFootprint(cornerPoint, cornerDistance, signs, dx, dy);
    float cornerArc = pitchBand(cornerDistance - 1.0, cornerFootprint);
    cornerArc *= pitchBelow(p.x, halfX + pitchHalfWidth, footprint.x) * pitchBelow(p.y, halfZ + pitchHalfWidth, footprint.y);
    coverage = max(coverage, cornerArc);
  }
  return coverage;
}

// Resolve line coverage before taking either lighting path so derivatives
// across chalk edges use the same neighbouring fragments.
vec3 lightTurf(vec3 turf, float bakedLight, float paint) {
  if (bakedLight >= .86 && vPitchPoint.y <= -${FB.halfwayFadeMetres.toFixed(1)} &&
      all(lessThanEqual(abs(vPitchPoint), uPitchExtent)) && uTrainingLamp == 0.0) {
    return mix(turf * uPitchFlood, uPitchPaint * uPitchFlood, paint);
  }
  vec2 runoff = abs(vPitchPoint) - uPitchExtent;
  float distanceOutside = max(runoff.x, runoff.y);
  float skyLight = (1.0 - smoothstep(.04, .86, bakedLight)) * (1.0 - smoothstep(26.0, 82.0, distanceOutside));
  vec3 grass = turf / bakedLight;
  vec3 reflection = mix(grass, vec3(dot(grass, vec3(.2126, .7152, .0722))), .78);
  vec3 litGrass = turf * uPitchFlood + reflection * uPitchAmbient * skyLight;
  // Extend the same soft sky fill beneath traversable scenery, then let
  // the far field recede into its usual horizon.
  litGrass += uGroundPresent * grass * (.12 + .5*uPitchAmbient) * skyLight;
  if (uGroundPresent < .5 && abs(vPitchPoint.x - (${OPEN_OAK.x.toFixed(1)})) < 5.0) {
    // A soft offset crown and a tighter contact shadow keep the roots
    // seated in the same turf, without another draw or a shadow map.
    vec2 root = vPitchPoint - vec2(${OPEN_OAK.x.toFixed(1)}, ${OPEN_OAK.z.toFixed(1)});
    vec2 crown = (root - vec2(0.65,0.8)) * vec2(.26,.177);
    float shade = max(0.0,1.0-dot(crown,crown));
    float contact = max(0.0,1.0-dot(root,root)*.36);
    litGrass *= 1.0 - .29*shade*shade - .20*contact*contact;
  }
  if (uTrainingLamp > 0.0) {
    // The west-side mast throws a warm pool towards the touchline.
    // Keep the mowing stripes and grass grain visible through the pool.
    vec2 beam = (vPitchPoint - vec2(-35.6, -47.0)) * vec2(0.10, 0.13);
    float spill = max(0.0, 1.0 - dot(beam, beam));
    litGrass += (turf + vec3(0.014,0.008,0.002)) * vec3(0.95,0.43,0.10) * (spill * spill * uTrainingLamp);
  }
  litGrass = mix(litGrass, uPitchHorizon, smoothstep(18.0, 62.0, distanceOutside));
  vec3 painted = mix(litGrass, uPitchPaint * uPitchFlood, paint);
  // Apply after the paint so the centre circle and touchlines fade with the grass.
  float halfLight = 1.0 - smoothstep(-${FB.halfwayFadeMetres.toFixed(1)}, 0.0, vPitchPoint.y);
  return mix(uPitchHorizon, painted, halfLight);
}
`;

function applyPitchPaint(material,runoffMap) {
  const paint={value:new FT.Color(0xeaefd7)};
  const flood={value:new FT.Color(0xffffff)};
  const ambient={value:new FT.Color(0x000000)};
  const horizon={value:new FT.Color(0x000000)};
  const extent={value:new FT.Vector2(FB.halfWidth, FB.halfLength)};
  const goalHalf={value:FB.goalWidth*.5};
  // The ground anchors of each side net run through the centre of its post.
  const goalTurfExtent={value:new FT.Vector2(FB.goalWidth*.5+FB.postRadius,
    FB.halfLength+FB.goalDepth)};
  const trainingLamp={value:0};
  const groundPresent={value:0};
  const useRunoffGrass={value:false};
  material.onBeforeCompile=shader=>{
    shader.uniforms.uRunoffMap={value:runoffMap};
    shader.uniforms.uRunoffRepeat={value:runoffMap.repeat};
    shader.uniforms.uGoalTurfExtent=goalTurfExtent;
    shader.uniforms.uPitchPaint=paint;
    shader.uniforms.uPitchFlood=flood;
    shader.uniforms.uPitchAmbient=ambient;
    shader.uniforms.uPitchHorizon=horizon;
    shader.uniforms.uPitchExtent=extent;
    shader.uniforms.uPitchGoalHalf=goalHalf;
    shader.uniforms.uTrainingLamp=trainingLamp;
    shader.uniforms.uGroundPresent=groundPresent;
    shader.uniforms.uUseRunoffGrass=useRunoffGrass;
    shader.vertexShader='varying vec2 vPitchPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvPitchPoint = position.xz;');
    shader.fragmentShader='uniform sampler2D uRunoffMap;\nuniform vec2 uRunoffRepeat, uGoalTurfExtent;\n'+PITCH_PAINT_FRAGMENT+shader.fragmentShader.replace('#include <map_fragment>', `
      // Continuous, world-aligned UVs keep the original cut running under
      // the net. Differentiate before the branch for stable mip selection.
      vec2 turfDx=dFdx(vMapUv),turfDy=dFdy(vMapUv);
      vec2 fieldPoint=abs(vPitchPoint);
      if(!uUseRunoffGrass || all(lessThanEqual(fieldPoint,uPitchExtent)) ||
         all(lessThanEqual(fieldPoint,uGoalTurfExtent)))
        diffuseColor *= textureGrad(map,vMapUv,turfDx,turfDy);
      else
        diffuseColor *= textureGrad(uRunoffMap,vMapUv*uRunoffRepeat,turfDx*uRunoffRepeat,turfDy*uRunoffRepeat);
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
        float bakedLight = max(.004, vColor.r);
      #else
        float bakedLight = 1.0;
      #endif
      diffuseColor.rgb = lightTurf(diffuseColor.rgb, bakedLight, pitchPaintCoverage(vPitchPoint));
    `);
  };
  material.customProgramCacheKey=()=> 'football-half-pitch-paint-lighting';
  material.userData.pitchPaint=PITCH_PAINT;
  material.userData.pitchLighting={flood,ambient,horizon,trainingLamp,groundPresent,useRunoffGrass};
  return material;
}

export {PITCH_PAINT, PITCH_PAINT_FRAGMENT, applyPitchPaint, perimeterFloodlight, pitchFloodlight, runoffOpacity};
