import { FT } from '../../vendor/three.js';
import { StartupConsole, smoothstep } from './startup-console.js';

// One scene render and one optical pass, including in stereo.
// The scene can render below native resolution. The final pass always draws to
// the XR compositor's own eye rectangles using the same poses and projections.
const OPTICS = Object.freeze({
  fadeSeconds: .60,
  skyRevealSeconds: .36,
  xrEntrySeconds: 3.15,
  playSplitPixels: 1.7,
  menuSplitPixels: 4.1,
  motionSplitPixels: 8.0,
  playGrain: 8 / 255,
  menuGrain: 12 / 255,
  playVignette: .025,
  menuVignette: .095,
  uiSplitPixels: 1.4,
  maxMotionSources: 8
});

const MIN_MOTION_SPEED = .65;
function opticalPixelScale(viewport) {
  return Math.max(.7, Math.min(2.5, Math.min(viewport.z, viewport.w) / 1000));
}

function supportsAtlasMSAA(gl) {
  if(!gl?.getInternalformatParameter) return false;
  // WebGL rounds a requested count up to the nearest supported count. The
  // colour and 24-bit depth renderbuffers have to round to the same value.
  const samplesFor = format => {
    const counts = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES);
    return counts && Array.from(counts).reverse().find(count => count >= 2);
  };
  const colour = samplesFor(gl.SRGB8_ALPHA8);
  return !!colour && colour === samplesFor(gl.DEPTH_COMPONENT24);
}

function motionSplitSpeed(source) {
  if(!source?.enabled || !(source.radius > 0) || !source.position || !source.velocity) return 0;
  const {x,y,z} = source.velocity;
  const speed = Math.hypot(x,y,z);
  return Number.isFinite(speed) && speed > MIN_MOTION_SPEED ? speed : 0;
}

const OPTICS_VERTEX = `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const OPTICS_FRAGMENT = `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform float uCopyDepth;
uniform vec2 uResolution;
uniform vec4 uViewport;
uniform vec4 uSceneViewport;
uniform vec2 uCentre;
uniform vec4 uProjection;
uniform vec2 uDepthProjection;
uniform vec4 uWorldHeight;
uniform vec4 uHUDRect;
uniform float uHUDVisible;
uniform float uPixelScale;
uniform int uMotionCount;
uniform vec4 uMotionBounds[8];
uniform vec4 uMotionSphere[8];
uniform vec2 uMotionShift[8];
uniform float uSplit;
uniform float uMenuExtraSplit;
uniform float uGrain;
uniform float uVignette;
uniform float uNoiseFrame;
uniform float uSkyCover;
uniform vec2 uEntry; // Display brightness and remaining colour separation.

float sensorGrain(vec2 p, uint frameSeed) {
  // Integer avalanche avoids the diagonal pattern of the old linear hash when
  // the stronger noise becomes visible in near-black regions.
  uint value = uint(p.x) * 1664525u + uint(p.y) * 1013904223u + frameSeed;
  value = (value ^ (value >> 16u)) * 2246822519u;
  value = (value ^ (value >> 13u)) * 3266489917u;
  value = value ^ (value >> 16u);
  return float(value & 16777215u) / 16777216.0 - .5;
}
float viewDepth(float depth) {
  return uDepthProjection.y / (2.0 * depth - 1.0 + uDepthProjection.x);
}
float belongsToSphere(vec2 eyeUV, float depth, vec4 sphere) {
  float distance = viewDepth(depth);
  vec2 ray = (eyeUV * 2.0 - 1.0 + uProjection.zw) / uProjection.xy;
  vec3 position = vec3(ray * distance, -distance);
  float worldHeight = dot(uWorldHeight, vec4(position, 1.0));
  // Turf is at 0 m and paint at .009 m. They cannot inherit motion from a
  // boot's bounding sphere when that boot is allowed to pass below the pitch.
  if(worldHeight >= -.008 && worldHeight <= .018) return 0.0;
  // A tight world-space gate rejects unrelated foreground and background even
  // when they share the source's projected bounding ellipse.
  float padding = max(.003, sphere.w * .025);
  return 1.0 - smoothstep(sphere.w, sphere.w + padding, length(position - sphere.xyz));
}
void main() {
  vec2 localUV = (gl_FragCoord.xy - uViewport.xy) / uViewport.zw;
  vec2 ray = (localUV - uCentre) * 2.0;
  float radius = length(ray);
  float edge = smoothstep(.08, 1.28, radius);
  vec2 hudPadding = vec2(2.0 * uPixelScale) / uViewport.zw;
  vec2 hudIn = smoothstep(uHUDRect.xy - hudPadding, uHUDRect.xy, localUV);
  vec2 hudOut = 1.0 - smoothstep(uHUDRect.zw, uHUDRect.zw + hudPadding, localUV);
  float hudZone = hudIn.x * hudIn.y * hudOut.x * hudOut.y * uHUDVisible;
  vec2 sourceScale = uSceneViewport.zw / uViewport.zw;
  vec2 sourcePixel = uSceneViewport.xy + (gl_FragCoord.xy - uViewport.xy) * sourceScale;
  vec2 low = uSceneViewport.xy + vec2(.5);
  vec2 high = uSceneViewport.xy + uSceneViewport.zw - vec2(.5);
  vec2 uv = clamp(sourcePixel, low, high) / uResolution;
  #ifdef NO_CHROMATIC
  vec3 colour = texture2D(tScene, uv).rgb;
  float sceneDepth = uCopyDepth > .5 ? texture2D(tDepth, uv).r : 1.0;
  #else
  float clarity = 1.0 - .94 * hudZone;
  vec2 direction = ray / max(radius, .00001);
  vec2 radialStep = direction * uPixelScale * (.22 + .78 * edge) * smoothstep(0.0, .035, radius);
  vec2 shift = radialStep * uSplit;
  float sceneDepth = 1.0;
  if(uCopyDepth > .5 || uMotionCount > 0) sceneDepth = texture2D(tDepth, uv).r;
  float pixelDepth = viewDepth(sceneDepth);
  vec2 pixelRay = (localUV * 2.0 - 1.0 + uProjection.zw) / uProjection.xy;
  float pixelHeight = dot(uWorldHeight, vec4(pixelRay * pixelDepth, -pixelDepth, 1.0));
  vec2 motion = vec2(0.0);
  float motionWeight = 0.0;
  for(int i = 0; i < 8; i++) {
    if(i >= uMotionCount) break;
    if(pixelHeight >= -.008 && pixelHeight <= .018) break;
    vec4 bound = uMotionBounds[i];
    vec2 offset = (localUV - bound.xy) / bound.zw;
    float ellipse = dot(offset, offset);
    if(ellipse >= 1.0) continue;
    vec4 sphere = uMotionSphere[i];
    // Silhouette expansion is allowed onto the background, never across a
    // closer occluder merely because a shifted tap can see past its edge.
    if(pixelDepth < -sphere.z - sphere.w - max(.004, sphere.w * .03)) continue;
    vec2 displacement = uMotionShift[i];
    float belongs = belongsToSphere(localUV, sceneDepth, sphere);
    // Shifted depth taps extend the coloured silhouette itself, while a source
    // hidden behind foreground depth still cannot tint that foreground.
    vec2 redPixel = clamp(sourcePixel + displacement * sourceScale, low, high);
    vec2 bluePixel = clamp(sourcePixel - displacement * sourceScale, low, high);
    float redDepth = texture2D(tDepth, redPixel / uResolution).r;
    float blueDepth = texture2D(tDepth, bluePixel / uResolution).r;
    belongs = max(belongs, belongsToSphere((redPixel - uSceneViewport.xy) / uSceneViewport.zw, redDepth, sphere));
    belongs = max(belongs, belongsToSphere((bluePixel - uSceneViewport.xy) / uSceneViewport.zw, blueDepth, sphere));
    float weight = belongs * (1.0 - smoothstep(.82, 1.0, ellipse));
    if(weight > motionWeight) { motion = displacement * weight; motionWeight = weight; }
  }
  // Motion has no central dead zone: a hard shot through the aiming axis still
  // separates. Paused sources and camera rotation alone do not generate it.
  float separation = length(shift) + length(motion);
  vec2 combined = shift + motion;
  // Near cancellation, normalizing a tiny vector flips the red/blue edges
  // across a moving boot or ball. Let them meet continuously in that range.
  shift = combined / max(length(combined), max(.00001, .35 * separation)) * separation * clarity;
  // Every tap stays in its own eye, even at an asymmetric atlas seam.
  vec2 redUV = clamp(sourcePixel + shift * sourceScale, low, high) / uResolution;
  vec2 blueUV = clamp(sourcePixel - shift * sourceScale, low, high) / uResolution;
  vec2 greenUV = uv;
  if(uEntry.y > 0.0) {
    // The plates slide in from three directions. Eye-relative offsets give both
    // eyes the same motion at every render scale. Taper gently at the boundary
    // so the edge of one eye never stretches into a stripe or samples its neighbour.
    vec2 aperture = smoothstep(vec2(0.0), vec2(.16), min(localUV, 1.0 - localUV));
    vec2 travel = uEntry.y * min(uViewport.z, uViewport.w) * sourceScale * aperture;
    redUV = clamp(redUV * uResolution + vec2(-.112, -.024) * travel, low, high) / uResolution;
    greenUV = clamp(sourcePixel + vec2(.008, .053) * travel, low, high) / uResolution;
    blueUV = clamp(blueUV * uResolution + vec2(.104, -.029) * travel, low, high) / uResolution;
  }
  vec4 centre = texture2D(tScene, greenUV);
  vec4 red = texture2D(tScene, redUV), blue = texture2D(tScene, blueUV);
  if(uMenuExtraSplit > 0.0 && min(centre.a, min(red.a, blue.a)) > .998) {
    // Keep the original footprint of lettering, panel edges and controller rays.
    // Reject a longer tap if it would pull UI colour out into the pitch.
    vec2 extra = radialStep * uMenuExtraSplit * sourceScale;
    vec4 farRed = texture2D(tScene, clamp(redUV * uResolution + extra, low, high) / uResolution);
    vec4 farBlue = texture2D(tScene, clamp(blueUV * uResolution - extra, low, high) / uResolution);
    if(min(farRed.a, farBlue.a) > .998) { red = farRed; blue = farBlue; }
  }
  vec3 colour = vec3(red.r, centre.g, blue.b);
  #endif
  // Projection layers that consume depth receive the unshifted scene depth.
  gl_FragDepth = uCopyDepth > .5 ? sceneDepth : 1.0;
  float luminance = dot(colour, vec3(.2126, .7152, .0722));
  // Restrained sensor response: cooler shadows, neutral highlights, no bloom.
  colour = mix(vec3(luminance), colour, .97);
  float shadow = 1.0 - smoothstep(.06, .42, luminance);
  colour *= mix(vec3(1.0), vec3(.985, 1.004, 1.025), shadow);
  colour *= 1.0 - uVignette * edge * edge * (1.0 - .65 * hudZone);
  colour = mix(colour, vec3(.003, .005, .012), uSkyCover);
  gl_FragColor = vec4(max(colour, vec3(0.0)), 1.0);
  #include <colorspace_fragment>
  #ifdef NO_GRAIN
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 1.0);
  #else
  // Monochrome sensor texture is deliberately strongest in dark areas. Unlike
  // V32, near-black pixels retain grain instead of multiplying it away.
  vec2 grainPixel = (gl_FragCoord.xy - uViewport.xy) / max(1.0, uPixelScale);
  // Fold the shared frame offset into the same integer hash for both grain sizes.
  uint frameSeed = 374761393u + uint(uNoiseFrame) * (13u * 1664525u + 7u * 1013904223u);
  float grain = mix(sensorGrain(floor(grainPixel), frameSeed), sensorGrain(floor(grainPixel / 2.3), frameSeed), .25);
  float outputLight = dot(gl_FragColor.rgb, vec3(.2126, .7152, .0722));
  float darkGrain = 1.0 - smoothstep(.06, .46, outputLight);
  float grainAmount = uGrain * mix(.35, 1.0, darkGrain) * (1.0 - .70 * hudZone);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb + grain * grainAmount * (1.0 - .7 * uSkyCover), 0.0, 1.0);
  #endif
  // Fade the completed display image so even bright highlights and grain begin black.
  if(uEntry.x < 1.0) gl_FragColor = mix(vec4(0.0, 0.0, 0.0, 1.0), gl_FragColor, uEntry.x);
}`;

const UI_MAP_FRAGMENT = `
#ifdef USE_MAP
  if(uOpticalStrength == 0.0) {
    diffuseColor *= texture2D(map, vMapUv);
  } else {
  vec2 opticalRay = vMapUv - .5;
  float opticalEdge = smoothstep(.08, .58, length(opticalRay));
  vec2 opticalShift = normalize(opticalRay + vec2(.00001)) * uOpticalTexel * uOpticalStrength * opticalEdge;
  vec4 opticalCentre = texture2D(map, vMapUv);
  vec4 opticalRed = texture2D(map, clamp(vMapUv + opticalShift, uOpticalTexel * .5, vec2(1.0) - uOpticalTexel * .5));
  vec4 opticalBlue = texture2D(map, clamp(vMapUv - opticalShift, uOpticalTexel * .5, vec2(1.0) - uOpticalTexel * .5));
  diffuseColor *= vec4(opticalRed.r, opticalCentre.g, opticalBlue.b, opticalCentre.a);
  }
#endif
`;

// Only the HUD opts into these measured text bounds. Padding includes the old
// fringe outside each glyph, while icons, panel edges and other UI stay intact.
const UI_TEXT_MAP_FRAGMENT = UI_MAP_FRAGMENT.replace(
  '  vec4 opticalCentre =',
  `  float opticalText = 0.0;
  for(int i = 0; i < 5; i++) {
    vec2 insideLow = step(uOpticalTextRegions[i].xy, vMapUv);
    vec2 insideHigh = step(vMapUv, uOpticalTextRegions[i].zw);
    opticalText = max(opticalText, insideLow.x * insideLow.y * insideHigh.x * insideHigh.y);
  }
  opticalShift *= 1.0 - .25 * opticalText;
  vec4 opticalCentre =`
);

// A normal Three material: existing colour management, alpha and UI ordering stay
// intact. CanvasTexture updates remain driven by UI state, never by this effect.
const opticalMaterials = new WeakMap();
function createInterfaceMaterial(parameters) {
  // The pitch and sky form an opaque frame. Store the uncovered fraction in
  // its spare alpha channel while compositing interface RGB exactly as usual.
  return new FT.MeshBasicMaterial({...parameters, transparent:true, depthTest:false, depthWrite:false,
    blending:FT.CustomBlending, blendSrc:FT.SrcAlphaFactor, blendDst:FT.OneMinusSrcAlphaFactor,
    blendSrcAlpha:FT.ZeroFactor, blendDstAlpha:FT.OneMinusSrcAlphaFactor});
}

function createOpticalMaterial(texture, {strength = .5, textRegions = null} = {}) {
  const width = Math.max(1, texture.image?.width || 1);
  const height = Math.max(1, texture.image?.height || 1);
  const material = createInterfaceMaterial({map:texture});
  const texel = {value:new FT.Vector2(1 / width, 1 / height)};
  const amount = {value:OPTICS.uiSplitPixels * Math.max(0, Math.min(1, strength))};
  opticalMaterials.set(material, {amount, strength:amount.value});
  material.name = 'Optical interface';
  material.userData.footballOpticsUI = true;
  material.onBeforeCompile = shader => {
    shader.uniforms.uOpticalTexel = texel;
    shader.uniforms.uOpticalStrength = amount;
    if(textRegions) shader.uniforms.uOpticalTextRegions = {value:textRegions};
    shader.fragmentShader = 'uniform vec2 uOpticalTexel;\nuniform float uOpticalStrength;\n' +
      (textRegions ? 'uniform vec4 uOpticalTextRegions[5];\n' : '') +
      shader.fragmentShader.replace('#include <map_fragment>', textRegions ? UI_TEXT_MAP_FRAGMENT : UI_MAP_FRAGMENT);
  };
  material.customProgramCacheKey = textRegions ? () => 'football-optical-interface-text-v35' : () => 'football-optical-interface-v33';
  return material;
}

function setOpticalEffects(material, {chromatic} = {}) {
  const optical = opticalMaterials.get(material);
  if(optical && typeof chromatic === 'boolean')
    optical.amount.value = chromatic ? optical.strength : 0;
  return material;
}

class FootballOptics {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.menuAmount = 0;
    this.skyReveal = 0;
    this.xrEntryDuration = OPTICS.xrEntrySeconds;
    this.xrEntryRevealAt = 0;
    this.xrEntryElapsed = OPTICS.xrEntrySeconds;
    this.startupConsole = null;
    this.bootBackdrop = null;
    this.xrEntry = new FT.Vector2(1, 0);
    this.time = 0;
    this.disposed = false;
    this.target = null;
    this.targetSize = new FT.Vector2();
    this.vrResolution = 1;
    this.xrEyeFloor = null;
    const gl = renderer.getContext?.();
    this.maxAtlasSize = Math.min(renderer.capabilities?.maxTextureSize || Infinity,
      gl?.getParameter?.(gl.MAX_RENDERBUFFER_SIZE) || Infinity);
    // SRGB8_ALPHA8 is a core WebGL2 colour attachment. Some implementations
    // support fewer sample counts for it than their global maximum.
    this.atlasMSAA = supportsAtlasMSAA(gl);
    this.sceneViewports = new WeakMap();
    this.outputViewports = [];
    this.eyeSize = new FT.Vector2();
    this.rightEyeSize = new FT.Vector2();
    this.motionSources = [];
    this.motionEnabled = true;
    this.chromaticEnabled = true;
    this.noiseEnabled = true;
    this.hud = null;
    this._viewPosition = new FT.Vector3();
    this._corner = new FT.Vector3();
    this.uniforms = {
      tScene:{value:null}, tDepth:{value:null}, uCopyDepth:{value:0}, uResolution:{value:new FT.Vector2(1, 1)},
      uViewport:{value:new FT.Vector4(0, 0, 1, 1)}, uSceneViewport:{value:new FT.Vector4(0, 0, 1, 1)},
      uCentre:{value:new FT.Vector2(.5, .5)},
      uProjection:{value:new FT.Vector4(1, 1, 0, 0)}, uDepthProjection:{value:new FT.Vector2(-1, -.07)},
      uWorldHeight:{value:new FT.Vector4(0, 1, 0, 0)},
      uHUDRect:{value:new FT.Vector4(0, 0, 0, 0)}, uHUDVisible:{value:0}, uPixelScale:{value:1},
      uMotionCount:{value:0},
      uMotionBounds:{value:Array.from({length:OPTICS.maxMotionSources}, () => new FT.Vector4())},
      uMotionSphere:{value:Array.from({length:OPTICS.maxMotionSources}, () => new FT.Vector4())},
      uMotionShift:{value:Array.from({length:OPTICS.maxMotionSources}, () => new FT.Vector2())},
      uSplit:{value:OPTICS.playSplitPixels}, uMenuExtraSplit:{value:0},
      uEntry:{value:new FT.Vector2(1, 0)},
      uGrain:{value:OPTICS.playGrain}, uVignette:{value:OPTICS.playVignette}, uNoiseFrame:{value:0}, uSkyCover:{value:0}
    };
    this.material = new FT.ShaderMaterial({
      name:'Football optical response', uniforms:this.uniforms,
      vertexShader:OPTICS_VERTEX, fragmentShader:OPTICS_FRAGMENT,
      depthTest:true, depthWrite:true, depthFunc:FT.AlwaysDepth, toneMapped:false
    });
    this.geometry = new FT.BufferGeometry();
    this.geometry.setAttribute('position', new FT.BufferAttribute(new Float32Array([-1,-1,0, 3,-1,0, -1,3,0]), 3));
    this.quad = new FT.Mesh(this.geometry, this.material);
    this.quad.name = 'Stereo optical composite';
    this.quad.frustumCulled = false;
    this.quad.onBeforeRender = (_renderer, _scene, eye) => {
      if(this.quad.material === this.material)this._eye(eye);
    };
    this.outputScene = new FT.Scene();
    this.outputScene.add(this.quad);
    // The native unit harness has no render targets. Production Three has these.
    this.enabled = !!(renderer.setRenderTarget && renderer.getRenderTarget && renderer.getDrawingBufferSize);
  }

  update(dt, {menu = false, active = true} = {}) {
    if(this.disposed) return;
    const elapsed = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) : 0;
    const goal = menu || !active ? 1 : 0;
    this.motionEnabled = active && !menu;
    const step = elapsed / OPTICS.fadeSeconds;
    this.menuAmount += Math.max(-step, Math.min(step, goal - this.menuAmount));
    const t = this.menuAmount * this.menuAmount * (3 - 2 * this.menuAmount);
    this.time = (this.time + elapsed) % 4096;
    this.skyReveal = Math.max(0, this.skyReveal - elapsed);
    const reveal = this.skyReveal / OPTICS.skyRevealSeconds;
    this.uniforms.uSkyCover.value = .82 * reveal * reveal * (3 - 2 * reveal);
    this._effects(t);
    this.uniforms.uVignette.value = OPTICS.playVignette + (OPTICS.menuVignette - OPTICS.playVignette) * t;
    this.uniforms.uNoiseFrame.value = Math.floor(this.time * 24);
  }

  setEffects({chromatic, noise, vrResolution} = {}) {
    if(Number.isFinite(vrResolution) && vrResolution > 0 && vrResolution <= 1) this.vrResolution = vrResolution;
    if(typeof chromatic === 'boolean' && chromatic !== this.chromaticEnabled) {
      this.chromaticEnabled = chromatic;
      if(chromatic) delete this.material.defines.NO_CHROMATIC;
      else this.material.defines.NO_CHROMATIC = 1;
      this.material.needsUpdate = true;
    }
    if(typeof noise === 'boolean' && noise !== this.noiseEnabled) {
      this.noiseEnabled = noise;
      if(noise) delete this.material.defines.NO_GRAIN;
      else this.material.defines.NO_GRAIN = 1;
      this.material.needsUpdate = true;
    }
    if(this.xrEntryActive) this.setXREntryTime(this.xrEntryElapsed);
    this._effects(this.menuAmount * this.menuAmount * (3 - 2 * this.menuAmount));
    if(!this.chromaticEnabled) this.uniforms.uMotionCount.value = 0;
    return this;
  }

  _effects(t) {
    const menuIncrease = this.chromaticEnabled ? (OPTICS.menuSplitPixels - OPTICS.playSplitPixels) * t : 0;
    this.uniforms.uSplit.value = this.chromaticEnabled ? OPTICS.playSplitPixels + menuIncrease : 0;
    this.uniforms.uMenuExtraSplit.value = menuIncrease;
    this.uniforms.uGrain.value = this.noiseEnabled ? OPTICS.playGrain + (OPTICS.menuGrain - OPTICS.playGrain) * t : 0;
  }

  revealSky(show = true) {
    this.skyReveal = show ? OPTICS.skyRevealSeconds : 0;
    this.uniforms.uSkyCover.value = show ? .82 : 0;
  }

  beginXREntry({firstRun = false, duration = OPTICS.xrEntrySeconds, revealAt = duration * .5} = {}) {
    this.xrEntryDuration = Number.isFinite(duration) && duration > 0 ? duration : OPTICS.xrEntrySeconds;
    this.xrEntryRevealAt = firstRun && Number.isFinite(revealAt) ?
      Math.max(0, Math.min(this.xrEntryDuration * .85, revealAt)) : 0;
    this.xrEntryElapsed = 0;
    this.setXREntryTime(0);
  }

  get xrEntryActive() { return this.xrEntryElapsed < this.xrEntryDuration; }
  get xrEntryObscured() { return this.xrEntry.x < .44; }

  updateXREntry(dt) {
    if(this.xrEntryActive && Number.isFinite(dt) && dt > 0) this.setXREntryTime(this.xrEntryElapsed + dt);
  }

  setXREntryTime(seconds) {
    if(!this.xrEntryActive || !Number.isFinite(seconds)) return;
    if(seconds >= this.xrEntryDuration) {
      this.endXREntry();
      return;
    }
    this.xrEntryElapsed = Math.max(0, seconds);
    const reveal = Math.max(0, (this.xrEntryElapsed - this.xrEntryRevealAt) /
      (this.xrEntryDuration - this.xrEntryRevealAt));
    // All three plates pick up together at low opacity. The second accent drives
    // their approach; the final tail eases the last fringe into registration.
    const opacity = .085 * smoothstep(0, .10, reveal) + .62 * smoothstep(.045, .65, reveal) +
      .295 * smoothstep(.38, 1, reveal);
    const travel = 1 - .24 * smoothstep(.065, .39, reveal) - .70 * smoothstep(.25, .78, reveal) -
      .06 * smoothstep(.66, 1, reveal);
    this.xrEntry.set(opacity, this.chromaticEnabled ? Math.max(0, travel) : 0);
  }

  endXREntry() {
    this.xrEntryElapsed = this.xrEntryDuration;
    this.xrEntry.set(1, 0);
    this.startupConsole?.dispose();
    this.startupConsole = null;
    this.bootBackdrop?.dispose();
    this.bootBackdrop = null;
  }

  setMotionSources(sources) { this.motionSources = sources || []; }
  setHUD(mesh) { this.hud = mesh || null; }

  _hud(camera) {
    const u = this.uniforms, mesh = this.hud;
    u.uHUDVisible.value = mesh?.visible ? 1 : 0;
    if(!u.uHUDVisible.value) return;
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    const {width=.9,height=.25} = mesh.geometry.parameters || {};
    // Use the current UI plane so the reward text stays readable in slow motion.
    for(let i = 0; i < 4; i++) {
      this._corner.set((i & 1 ? .5 : -.5) * width, (i & 2 ? .5 : -.5) * height, 0)
        .applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      if(this._corner.z>=-camera.near){u.uHUDVisible.value=0;return;}
      this._corner.applyMatrix4(camera.projectionMatrix);
      const x = this._corner.x * .5 + .5, y = this._corner.y * .5 + .5;
      left = Math.min(left, x); right = Math.max(right, x);
      bottom = Math.min(bottom, y); top = Math.max(top, y);
    }
    if(!Number.isFinite(left + bottom + right + top)) { u.uHUDVisible.value = 0; return; }
    u.uHUDRect.value.set(left, bottom, right, top);
  }

  _motions(camera, viewport = this.uniforms.uViewport.value, testOnly = false) {
    const u = this.uniforms, p = camera.projectionMatrix.elements;
    const m = camera.matrixWorldInverse.elements, pixelScale = opticalPixelScale(viewport);
    let count = 0;
    if(this.motionEnabled && this.chromaticEnabled) for(let i = 0; i < this.motionSources.length && count < OPTICS.maxMotionSources; i++) {
      const source = this.motionSources[i], speed = motionSplitSpeed(source);
      if(!speed) continue;
      const {position, velocity, radius} = source;
      if(!Number.isFinite(position.x + position.y + position.z + radius)) continue;
      this._viewPosition.copy(position).applyMatrix4(camera.matrixWorldInverse);
      const x = this._viewPosition.x, y = this._viewPosition.y, z = this._viewPosition.z, depth = -z;
      if(depth <= Math.max(.001, camera.near || .001)) continue;
      const cx = .5 + .5 * (p[0] * x / depth - p[8]);
      const cy = .5 + .5 * (p[5] * y / depth - p[9]);
      const denominator = Math.max(.02, depth - radius);
      const rx = .5 * Math.abs(p[0]) * radius * (1 + Math.abs(x) / depth) / denominator;
      const ry = .5 * Math.abs(p[5]) * radius * (1 + Math.abs(y) / depth) / denominator;
      const vx = m[0] * velocity.x + m[4] * velocity.y + m[8] * velocity.z;
      const vy = m[1] * velocity.x + m[5] * velocity.y + m[9] * velocity.z;
      const vz = m[2] * velocity.x + m[6] * velocity.y + m[10] * velocity.z;
      let dx = .5 * viewport.z * p[0] * (vx * depth + x * vz) / (depth * depth);
      let dy = .5 * viewport.w * p[5] * (vy * depth + y * vz) / (depth * depth);
      let length = Math.hypot(dx, dy);
      // A fast axial approach can have zero centre displacement but still
      // rapidly expand/contract; retain its chromatic response consistently.
      const axial = Math.hypot(vx, vy) < speed * .05 && Math.hypot(cx - (.5 - .5 * p[8]), cy - (.5 - .5 * p[9])) < .04;
      if(length < .001 || axial) { dx = .92387953; dy = .38268343; length = 1; }
      const t = Math.max(0, Math.min(1, (speed - MIN_MOTION_SPEED) / (13 - MIN_MOTION_SPEED)));
      const response = t * t * (3 - 2 * t);
      const projectedRadius = Math.max(.5, Math.min(rx * viewport.z, ry * viewport.w));
      // Apply the strength after both limits so small, distant objects get the same reduction.
      const amount = .75 * Math.min(OPTICS.motionSplitPixels * pixelScale * response, projectedRadius * .65);
      dx = dx / length * amount; dy = dy / length * amount;
      const padX = (Math.abs(dx) + 2 * pixelScale) / viewport.z;
      const padY = (Math.abs(dy) + 2 * pixelScale) / viewport.w;
      if(cx + rx + padX < 0 || cx - rx - padX > 1 || cy + ry + padY < 0 || cy - ry - padY > 1) continue;
      if(testOnly) return true;
      u.uMotionBounds.value[count].set(cx, cy, rx + padX, ry + padY);
      u.uMotionSphere.value[count].set(x, y, z, radius);
      u.uMotionShift.value[count].set(dx, dy);
      count++;
    }
    if(!testOnly) u.uMotionCount.value = count;
    return count > 0;
  }

  _eye(camera) {
    const viewport = camera.viewport;
    if(viewport) this.uniforms.uViewport.value.copy(viewport);
    else this.uniforms.uViewport.value.set(0, 0, this.target.width, this.target.height);
    this.uniforms.uSceneViewport.value.copy((this.eyeSize.x && this.sceneViewports.get(camera)) || this.uniforms.uViewport.value);
    const p = camera.projectionMatrix.elements;
    // The optical axis is not necessarily the centre of an XR eye's viewport.
    this.uniforms.uCentre.value.set(.5 - .5 * p[8], .5 - .5 * p[9]);
    this.uniforms.uProjection.value.set(p[0], p[5], p[8], p[9]);
    this.uniforms.uDepthProjection.value.set(p[10], p[14]);
    const world = camera.matrixWorld.elements;
    this.uniforms.uWorldHeight.value.set(world[1], world[5], world[9], world[13]);
    this.uniforms.uPixelScale.value = opticalPixelScale(this.uniforms.uViewport.value);
    this._hud(camera);
    this._motions(camera);
    // The same material is drawn twice. Explicitly upload changed per-eye data.
    this.material.uniformsNeedUpdate = true;
  }

  _size(destination, eyes) {
    if(destination) this.targetSize.set(destination.width, destination.height);
    else this.renderer.getDrawingBufferSize(this.targetSize);
    let fullScale = 1;
    if(this.xrEyeFloor && eyes?.length){
      // Some compositors accept the request but return their smaller default.
      // Render the full eye target, then resolve it to that real output.
      for(let i=0;i<Math.min(2,eyes.length);i++){
        const v=eyes[i].viewport;
        if(v.z>0&&v.w>0)fullScale=Math.max(fullScale,this.xrEyeFloor.width/v.z,this.xrEyeFloor.height/v.w);
      }
    }
    fullScale=Math.min(fullScale,this.maxAtlasSize/Math.max(this.targetSize.x,this.targetSize.y));
    const scale=fullScale*(eyes?.length?this.vrResolution:1);
    let w = Math.max(1, Math.round(this.targetSize.x * scale));
    let h = Math.max(1, Math.round(this.targetSize.y * scale));
    if(fullScale>1 && eyes?.length===2){
      const a=eyes[0].viewport,b=eyes[1].viewport;
      if(a.z===b.z && 2*a.z===this.targetSize.x)w=2*Math.round(a.z*scale);
      if(a.w===b.w && 2*a.w===this.targetSize.y)h=2*Math.round(a.w*scale);
    }
    const copyDepth = !!(destination?.isXRRenderTarget && destination.resolveDepthBuffer);
    // Keep the high-resolution atlas single-sampled, including on a clamped XR layer.
    const samples = this.atlasMSAA && this.targetSize.x * this.targetSize.y * fullScale * fullScale <= 7000000 ?
      Math.min(2, this.renderer.capabilities?.maxSamples || 0) : 0;
    if(!this.target) {
      // sRGB gives near-black colours finer steps and decodes to linear on
      // sampling. Keep the independent alpha channel used by the UI mask.
      this.target = new FT.WebGLRenderTarget(w, h, {
        type:FT.UnsignedByteType, colorSpace:FT.SRGBColorSpace,
        minFilter:FT.LinearFilter, magFilter:FT.LinearFilter,
        depthBuffer:true, stencilBuffer:false, samples,
        depthTexture:new FT.DepthTexture(w, h),
        generateMipmaps:false, resolveDepthBuffer:true, resolveStencilBuffer:false,
        storeMultisampledDepthBuffer:true, storeMultisampledStencilBuffer:false
      });
      this.target.texture.name = 'Football optical scene';
      this.uniforms.tScene.value = this.target.texture;
    } else if(this.target.width !== w || this.target.height !== h) {
      this.target.samples = samples;
      this.target.setSize(w, h);
    } else if(this.target.samples !== samples) {
      this.target.dispose();
      this.target.samples = samples;
    }
    // Keep scene depth testing for the stands and net. On an MSAA atlas,
    // only resolve depth to a sampleable texture if this pass can read it.
    this._setDepthNeeded(!samples || copyDepth ||
      (this.chromaticEnabled && this.motionEnabled && this.motionSources.some(motionSplitSpeed)));
    this.uniforms.tDepth.value = this.target.depthTexture;
    this.uniforms.uCopyDepth.value = copyDepth ? 1 : 0;
    // When the compositor ignores depth, this pass outputs 1.0 everywhere.
    // The ordinary far-depth clear already supplied that value to both eyes.
    const clearedFarDepth = this.renderer.autoClear && this.renderer.autoClearDepth &&
      !this.renderer.capabilities?.reversedDepthBuffer;
    const writeDepth = copyDepth || !clearedFarDepth;
    this.material.depthTest = writeDepth;
    this.material.depthWrite = writeDepth;
    this.uniforms.uResolution.value.set(w, h);
  }

  _setDepthNeeded(needed) {
    this.target.resolveDepthBuffer = needed;
    // Quest can resolve MSAA implicitly on a tiled framebuffer. Three also
    // needs this store flag to discard unused depth on that path.
    this.target.storeMultisampledDepthBuffer = needed || !this.renderer.autoClearDepth;
  }

  _renderScene(scene, camera, eyes) {
    this.eyeSize.set(0, 0);
    this.rightEyeSize.set(0, 0);
    const originalBeforeRender = scene.onBeforeRender;
    const sx = this.target.width / this.targetSize.x, sy = this.target.height / this.targetSize.y;
    this.outputViewports.length = 0;
    try {
      for(let i = 0; i < (eyes?.length || 0); i++) {
        const eye = eyes[i];
        const full = eye.viewport;
        let sub = this.sceneViewports.get(eye);
        if(!sub) { sub = new FT.Vector4(); this.sceneViewports.set(eye, sub); }
        // Round the edges, so adjacent eyes still share an exact boundary.
        const x = Math.round(full.x * sx), y = Math.round(full.y * sy);
        sub.set(x, y, Math.max(1, Math.round((full.x + full.z) * sx) - x),
          Math.max(1, Math.round((full.y + full.w) * sy) - y));
        this.outputViewports.push(full);
        eye.viewport = sub;
        if(i === 0) this.eyeSize.set(sub.z, sub.w);
        if(i === 1) this.rightEyeSize.set(sub.z, sub.w);
      }
      if(this.target.samples && this.target.resolveDepthBuffer && !this.uniforms.uCopyDepth.value) {
        // Three has now installed this frame's eye poses when onBeforeRender
        // runs. Use output eye rectangles, including the optical fringe.
        const optics = this;
        scene.onBeforeRender = function(renderer, world, renderCamera, renderTarget) {
          originalBeforeRender.call(this, renderer, world, renderCamera, renderTarget);
          const visible = eyes?.length ?
            eyes.some((eye, i) => optics._motions(eye, optics.outputViewports[i], true)) :
            optics._motions(renderCamera, renderCamera.viewport || optics.target.viewport, true);
          optics._setDepthNeeded(visible);
        };
      }
      this.renderer.render(scene, camera);
    } finally {
      scene.onBeforeRender = originalBeforeRender;
      for(let i = 0; i < this.outputViewports.length; i++) eyes[i].viewport = this.outputViewports[i];
    }
  }

  render(scene = this.scene, camera = this.camera) {
    if(this.disposed) return;
    const renderer = this.renderer;
    if(!this.enabled) { renderer.render(scene, camera); return; }
    const destination = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace?.() || 0;
    const level = renderer.getActiveMipmapLevel?.() || 0;
    const autoClear = renderer.autoClear;
    try {
      const eyes = destination?.isXRRenderTarget ?
        (renderer.xr.isPresenting ? renderer.xr.getCamera() : camera).cameras : null;
      if(destination?.isXRRenderTarget) this.uniforms.uEntry.value.copy(this.xrEntry);
      else this.uniforms.uEntry.value.set(1, 0);
      this._size(destination, eyes);
      renderer.autoClear = true;
      const showingConsole = this.xrEntryElapsed < this.xrEntryRevealAt && eyes?.length;
      // Warm the actual world and optics on the first frame. During the
      // fully black BIOS hold, only the console can contribute colour. XR
      // layers that consume scene depth still receive the complete render.
      if(showingConsole && this.startupConsole && this.xrEntry.x === 0 && !this.uniforms.uCopyDepth.value) {
        if(scene.matrixWorldAutoUpdate)scene.updateMatrixWorld();
        if(renderer.xr.isPresenting && renderer.xr.cameraAutoUpdate)renderer.xr.updateCamera(camera);
        this.bootBackdrop ??= new FT.ShaderMaterial({
          vertexShader:OPTICS_VERTEX, depthFunc:FT.AlwaysDepth, toneMapped:false,
          fragmentShader:'void main(){gl_FragColor=vec4(0.,0.,0.,1.);gl_FragDepth=1.;}'
        });
        this.quad.material = this.bootBackdrop;
        this.quad.material.depthTest = this.material.depthTest;
        this.quad.material.depthWrite = this.material.depthWrite;
      } else {
        renderer.setRenderTarget(this.target);
        this._renderScene(scene, camera, eyes);
        renderer.setRenderTarget(destination, face, level);
      }
      if(showingConsole) {
        if(!this.startupConsole) {
          this.startupConsole = new StartupConsole();
          this.outputScene.add(this.startupConsole.mesh);
        }
        this.startupConsole.mesh.visible = true;
        this.startupConsole.setTime(this.xrEntryElapsed / this.xrEntryRevealAt);
        this.startupConsole.place(eyes);
      } else if(this.startupConsole) this.startupConsole.mesh.visible = false;
      renderer.render(this.outputScene, camera);
      // Only a composite into drawable compositor views counts toward VR entry.
      if(this.xrEntryActive) return !!eyes?.length && eyes.every(eye => eye.viewport.z > 0 && eye.viewport.w > 0);
    } finally {
      this.quad.material = this.material;
      renderer.autoClear = autoClear;
      // Restore the destination-defined viewport/scissor. The game does not
      // override active rectangles after binding a target. Global rectangles,
      // XR flags, and camera matrices are untouched, including on draw failure.
      renderer.setRenderTarget(destination, face, level);
    }
  }

  dispose() {
    if(this.disposed) return;
    this.disposed = true;
    this.endXREntry();
    this.target?.dispose();
    this.target?.depthTexture?.dispose();
    this.target = null;
    this.geometry.dispose();
    this.material.dispose();
    this.quad.removeFromParent();
  }
}

export {FootballOptics, createInterfaceMaterial, createOpticalMaterial, setOpticalEffects, OPTICS, OPTICS_VERTEX, OPTICS_FRAGMENT, UI_MAP_FRAGMENT};
