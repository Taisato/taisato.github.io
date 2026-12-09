import {FT} from '../../vendor/three.js';

// Keep one authoritative canvas for full refreshes, context restoration and
// desktop access. Between refreshes, send only the changed texels to its map.
export function panelUpdates(mesh, texture) {
  const source = new FT.CanvasTexture(texture.image);
  const rect = {min:new FT.Vector2(), max:new FT.Vector2()};
  let pending = false, renderedVersion = -1;
  mesh.onBeforeRender = renderer => {
    if (pending && renderedVersion === texture.version) {
      renderer.copyTextureToTexture(source, texture, rect, rect.min);
    }
    // A changed version goes through Three's ordinary full upload on this draw.
    renderedVersion = texture.version;
    pending = false;
  };
  texture.addEventListener('dispose', () => source.dispose());
  return (x, y, width, height) => {
    const bottom = texture.image.height - y - height, top = bottom + height;
    if (pending) {
      rect.min.set(Math.min(rect.min.x,x), Math.min(rect.min.y,bottom));
      rect.max.set(Math.max(rect.max.x,x+width), Math.max(rect.max.y,top));
    } else {
      rect.min.set(x,bottom);
      rect.max.set(x+width,top);
      pending = true;
    }
  };
}
