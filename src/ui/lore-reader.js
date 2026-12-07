import { FT } from '../../vendor/three.js';
import { createInterfaceMaterial } from '../render/optics.js';
import { UI, shape } from './theme.js';

const PIXELS = 1024, WIDTH = 1.06, DEPTH = 1.45;
const INSET = 46, FONT = '500 37px Arial, "Liberation Sans", sans-serif', LEADING = 51;
const TOP = -.09;

function linesFor(context, text) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    const words = paragraph.trim().split(/\s+/);
    for (let i = 0; i < words.length; i++) {
      let phrase = words[i];
      // Keep short openings such as "I knew" together after a pause.
      if (i + 1 < words.length && phrase.length <= 4 && /[.,!?]$/.test(words[i - 1])) {
        phrase += ' ' + words[++i];
      }
      const next = line ? line + ' ' + phrase : phrase;
      if (line && context.measureText(next).width > PIXELS - 2 * INSET) {
        lines.push(line);
        line = phrase;
      } else {
        line = next;
      }
    }
    lines.push(line);
  }
  return lines;
}

export class LoreReader {
  constructor(camera) {
    this.camera = camera;
    this.canvas = document.createElement('canvas');
    this.canvas.width = PIXELS;
    this.canvas.height = 1;
    this.context = this.canvas.getContext('2d');
    this.texture = new FT.CanvasTexture(this.canvas);
    this.texture.colorSpace = FT.SRGBColorSpace;
    this.mesh = new FT.Mesh(new FT.PlaneGeometry(1,1),
      createInterfaceMaterial({map:this.texture, toneMapped:false}));
    this.mesh.name = 'Lore reader';
    this.mesh.position.z = -DEPTH;
    this.mesh.renderOrder = 169;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.text = null;
    camera.add(this.mesh);
  }

  show(text) {
    if (this.text !== text) {
      const c = this.context;
      c.font = FONT;
      const lines = linesFor(c, text);
      const height = 48 + LEADING * lines.length;
      if (this.canvas.height !== height) {
        this.texture.dispose();
        this.canvas.height = height;
      } else {
        c.clearRect(0,0,PIXELS,height);
      }
      shape(c,2,2,PIXELS-4,height-4,14);
      c.fillStyle = 'rgba(8,13,29,.95)';
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = UI.line;
      c.stroke();
      c.font = FONT;
      c.textBaseline = 'middle';
      c.fillStyle = UI.white;
      lines.forEach((line,i) => c.fillText(line,INSET,24 + LEADING * (i + .5)));
      this.texture.needsUpdate = true;
      this.text = text;
      this.fitToCamera(this.camera);
    }
    this.mesh.visible = true;
  }

  fitToCamera(view = this.camera) {
    // Keep the entire page inside the shared stereo view with room for eye separation.
    let halfWidth = WIDTH / 2, roomBelow = DEPTH;
    const eyes = view.isArrayCamera ? view.cameras : null;
    for (let i = 0; i < (eyes?.length || 1); i++) {
      const p = (eyes?.[i] || view).projectionMatrix.elements;
      if (p[0] > 0) halfWidth = Math.min(halfWidth, DEPTH * (1 - Math.abs(p[8])) / p[0] - .07);
      if (p[5] > 0) roomBelow = Math.min(roomBelow, DEPTH * (1 - p[9]) / p[5] + TOP - .06);
    }
    const ratio = this.canvas.height / PIXELS;
    const width = Math.max(.01,Math.min(2 * halfWidth, roomBelow / ratio));
    const height = width * ratio;
    this.mesh.scale.set(width,height,1);
    this.mesh.position.y = TOP - height/2;
  }

  hide() { this.mesh.visible = false; }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
