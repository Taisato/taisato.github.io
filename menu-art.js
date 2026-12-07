import {UI,shape,label} from './theme.js';

// The launcher already loads the dotted pitch before entry into VR.
// Bake the artwork at panel resolution so pointing at a control only blits it.
const backgrounds = new Map();
let grain, titleShape;
const menuGraphics={noise:true,chromatic:true};

function setMenuGraphics({noise,chromatic}) {
  if(menuGraphics.noise===noise && menuGraphics.chromatic===chromatic)return false;
  if(menuGraphics.noise!==noise)backgrounds.clear();
  menuGraphics.noise=noise; menuGraphics.chromatic=chromatic;
  return true;
}

function grainTile(doc) {
  if (grain) return grain;
  grain = doc.createElement('canvas');
  grain.width = grain.height = 96;
  const c = grain.getContext('2d'), pixels = c.createImageData(96, 96);
  let state = 17;
  for (let i = 0; i < pixels.data.length; i += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const level = state & 256 ? 255 : 0;
    pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = level;
    pixels.data[i+3] = (state >>> 28) + 1;
  }
  c.putImageData(pixels, 0, 0);
  return grain;
}

function paintPitch(c, wave, x, y, w, h) {
  c.save();
  c.translate(x, y); c.scale(w, h);
  // The far bank follows the crest in wave.webp (its image coordinates).
  c.beginPath(); c.moveTo(0,.032);
  c.bezierCurveTo(.12,.03,.20,.23,.37,.38);
  c.bezierCurveTo(.58,.58,.77,.57,1,.25);
  c.lineTo(1,1); c.lineTo(0,1); c.closePath();
  const field = c.createLinearGradient(0,0,1,.9);
  field.addColorStop(0,'#192a38'); field.addColorStop(.64,'#132231'); field.addColorStop(1,UI.panel);
  c.fillStyle = field; c.fill();
  if (wave) {
    c.globalCompositeOperation = 'screen';
    c.drawImage(wave, 0, 0, 1, 1);
  }
  c.restore();
}

function paintBackdrop(c, w, h, wave, doc) {
  const sky = c.createRadialGradient(w*.88,0,0,w*.88,0,w*.8);
  sky.addColorStop(0,'#283052');
  sky.addColorStop(1,UI.ink);
  c.fillStyle = sky; c.fillRect(0,0,w,h);
  c.fillStyle='rgba(190,201,230,.34)';
  for(let i=1;i<=38;i++)c.fillRect((i*73%101)*w/101,(i*i*31%97)*h*.29/97,1,1);
  const artHeight = h * .58;
  paintPitch(c, wave, 0, 0, w, artHeight);
  const shade = c.createLinearGradient(0,0,w*.68,0);
  shade.addColorStop(0,'rgba(8,13,29,.68)'); shade.addColorStop(.73,'rgba(8,13,29,.25)'); shade.addColorStop(1,'rgba(8,13,29,0)');
  c.fillStyle=shade; c.fillRect(0,0,w,artHeight);
  const bottom = c.createLinearGradient(0, artHeight * .68, 0, artHeight);
  bottom.addColorStop(0,'rgba(8,13,29,0)'); bottom.addColorStop(1,UI.ink);
  c.fillStyle = bottom; c.fillRect(0,0,w,h);
  if(menuGraphics.noise){
    c.globalAlpha=.72;
    c.fillStyle = c.createPattern(grainTile(doc), 'repeat'); c.fillRect(0,0,w,h);
    c.globalAlpha=1;
  }
}

function menuBackdrop(c, w, h) {
  const doc = c.canvas?.ownerDocument;
  if (!doc?.defaultView) {
    c.fillStyle = UI.ink; c.fillRect(0,0,w,h);
    return;
  }
  const source = doc.getElementById('title-sculpture');
  const wave = source?.complete && source.naturalWidth ? source : null;
  const key = w+'x'+h;
  let entry = backgrounds.get(key);
  if (!entry || entry.wave !== wave) {
    const art = doc.createElement('canvas'); art.width=w; art.height=h;
    paintBackdrop(art.getContext('2d'),w,h,wave,doc);
    entry = {art,wave}; backgrounds.set(key,entry);
  }
  c.drawImage(entry.art,0,0);
}

function homePanel(c,w,h) {
  c.clearRect(0,0,w,h); c.save();
  shape(c,1,1,w-2,h-2,12); c.clip();
  menuBackdrop(c,w,h); c.restore();
  shape(c,1,1,w-2,h-2,12); c.strokeStyle=UI.line; c.lineWidth=2; c.stroke();
}

function homeButton(c,b,primary,hover) {
  const {x,y,w,h}=b;
  if (!primary) {
    shape(c,x,y,w,h,5); c.fillStyle=hover?UI.raised:UI.panel; c.fill();
    c.strokeStyle=hover?UI.muted:UI.line; c.lineWidth=1.5; c.stroke();
    label(c,b.label,x+w/2,y+h/2,26,UI.white,'center',600);
    return;
  }
  if (menuGraphics.chromatic) {
    c.fillStyle='#df5268'; c.fillRect(x-2,y+2,w,h);
    c.fillStyle='#4bced3'; c.fillRect(x+2,y-2,w,h);
  }
  c.fillStyle=hover?'#c6ffe9':UI.mint; c.fillRect(x,y,w,h);
  label(c,b.label,x+22,y+h/2,31,UI.ink,'left',750);
  const end=x+w-24,cy=y+h/2;
  c.strokeStyle=UI.ink; c.lineWidth=2.6; c.beginPath(); c.moveTo(end-22,cy); c.lineTo(end,cy);
  c.moveTo(end-8,cy-8); c.lineTo(end,cy); c.lineTo(end-8,cy+8); c.stroke();
}

// Read the actual launcher glyphs, including its slant and letter spacing.
function titlePath(doc) {
  if (titleShape) return titleShape;
  const rows = doc?.getElementById('title-letters');
  if (!rows || typeof Path2D === 'undefined') return null;
  const outline = new Path2D();
  for (const row of rows.children) {
    const transform = row.transform.baseVal.consolidate().matrix;
    const matrix = new DOMMatrix([transform.a,transform.b,transform.c,transform.d,transform.e,transform.f]);
    for (const letter of row.children) {
      const glyph = doc.getElementById(letter.getAttribute('href').slice(1));
      outline.addPath(new Path2D(glyph.getAttribute('d')),matrix.translate(letter.x.baseVal.value,0));
    }
  }
  titleShape=outline; return outline;
}

function pitchWordmark(c,x,y,width) {
  const mark=titlePath(c.canvas?.ownerDocument);
  c.save(); c.translate(x,y);
  if (mark) {
    c.scale(width/427,width/427);
    if(menuGraphics.chromatic){
      for(const [color,dx,dy] of [['#ff4162',-3,1.7],['#26e9ed',3,-1.7]]) {
        c.save(); c.translate(dx,dy); c.fillStyle=color; c.fill(mark,'evenodd'); c.restore();
      }
    }
    c.fillStyle='#eeefdc'; c.fill(mark,'evenodd');
  } else {
    c.fillStyle='#eeefdc'; c.font='italic 900 '+width*.23+'px Arial';
    c.textAlign='left'; c.textBaseline='top';
    c.fillText('THIRD',0,0); c.fillText('TOUCH',0,width*.21);
  }
  c.restore();
}

export {homePanel,homeButton,pitchWordmark,setMenuGraphics};
