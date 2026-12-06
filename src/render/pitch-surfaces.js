import {FT} from '../../vendor/three.js';

// field.js is imported after entering VR. Decode the two small repeating maps
// together, before the first frame; the title screen never requests them.
async function decodeSurface(file) {
  if (typeof Image === 'undefined') return null;
  const url = new URL('../../assets/training/' + file, import.meta.url);
  url.search = new URL(import.meta.url).search;
  const image = new Image();
  image.src = url.href;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

const [blades, enamel] = await Promise.all([
  decodeSurface('cut-turf.webp'), decodeSurface('goal-enamel.png')
]);

function repeatingMap(image, colour, name) {
  const map = image ? new FT.CanvasTexture(image) :
    new FT.DataTexture(new Uint8Array([...colour, 255]), 1, 1);
  map.name = name;
  map.colorSpace = FT.SRGBColorSpace;
  map.wrapS = map.wrapT = 1000; // RepeatWrapping
  map.magFilter = FT.LinearFilter;
  map.minFilter = 1008; // LinearMipmapLinearFilter
  map.anisotropy = 8;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

export function makeTurfMap() {
  return repeatingMap(blades, [50,111,31], 'Short-cut ryegrass');
}

export function makeGoalMap() {
  const map = repeatingMap(enamel, [249,249,248], 'White powder-coated frame');
  map.repeat.y = 3;
  return map;
}

export const TURF_TILE_METRES = 4.5;
