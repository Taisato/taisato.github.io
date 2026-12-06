// The launcher already loads the dotted pitch before entry into VR.
// Bake the artwork at panel resolution so pointing at a control only blits it.
const backgrounds = new Map();
let grain, titleShape;
const menuGraphics={noise:true,chromatic:true,revision:0};

function setMenuGraphics({noise,chromatic}) {
  if(menuGraphics.noise===noise && menuGraphics.chromatic===chromatic)return false;
  if(menuGraphics.noise!==noise)backgrounds.clear();
  menuGraphics.noise=noise; menuGraphics.chromatic=chromatic; menuGraphics.revision++;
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
  field.addColorStop(0,'#1c362f'); field.addColorStop(.64,'#152c27'); field.addColorStop(1,'#0e201c');
  c.fillStyle = field; c.fill();
  if (wave) {
    c.globalCompositeOperation = 'screen';
    c.drawImage(wave, 0, 0, 1, 1);
  }
  c.restore();
}

function paintBackdrop(c, w, h, home, wave, doc) {
  const sky = c.createLinearGradient(0, 0, w * .85, h);
  sky.addColorStop(0,home?'#20364a':'#162936');
  sky.addColorStop(.61,home?'#152b3a':'#112229');
  sky.addColorStop(1,'#0c191d');
  c.fillStyle = sky; c.fillRect(0,0,w,h);
  if(home){
    c.fillStyle='rgba(200,225,230,.34)';
    for(let i=1;i<=38;i++)c.fillRect((i*73%101)*w/101,(i*i*31%97)*h*.29/97,1,1);
  }
  const artHeight = h * (home ? .58 : .29);
  if (home) {
    paintPitch(c, wave, 0, 0, w, artHeight);
    const shade = c.createLinearGradient(0,0,w*.68,0);
    shade.addColorStop(0,'rgba(8,19,23,.68)'); shade.addColorStop(.73,'rgba(8,19,23,.25)'); shade.addColorStop(1,'rgba(8,19,23,0)');
    c.fillStyle=shade; c.fillRect(0,0,w,artHeight);
  } else {
    c.save(); c.globalAlpha = .32;
    paintPitch(c, wave, w*.11, -artHeight*.08, w*.89, artHeight);
    c.restore();
    const left = c.createLinearGradient(w*.11,0,w*.68,0);
    left.addColorStop(0,'#152733'); left.addColorStop(1,'rgba(21,39,51,0)');
    c.fillStyle=left; c.fillRect(0,0,w,artHeight);
  }
  const bottom = c.createLinearGradient(0, artHeight * (home ? .68 : .16), 0, artHeight);
  bottom.addColorStop(0,'rgba(11,23,27,0)'); bottom.addColorStop(1,'#0b171b');
  c.fillStyle = bottom; c.fillRect(0,0,w,h);
  if(menuGraphics.noise){
    c.globalAlpha=home?.72:.32;
    c.fillStyle = c.createPattern(grainTile(doc), 'repeat'); c.fillRect(0,0,w,h);
    c.globalAlpha=1;
  }
}

function menuBackdrop(c, w, h, home) {
  const doc = c.canvas?.ownerDocument;
  if (!doc?.defaultView) {
    c.fillStyle = '#12242c'; c.fillRect(0,0,w,h);
    return;
  }
  const source = doc.getElementById('title-sculpture');
  const wave = source?.complete && source.naturalWidth ? source : null;
  const key = w+'x'+h+(home?'-home':'');
  let entry = backgrounds.get(key);
  if (!entry || entry.wave !== wave) {
    const art = doc.createElement('canvas'); art.width=w; art.height=h;
    paintBackdrop(art.getContext('2d'),w,h,home,wave,doc);
    entry = {art,wave}; backgrounds.set(key,entry);
  }
  c.drawImage(entry.art,0,0);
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

export {menuBackdrop, pitchWordmark, menuGraphics, setMenuGraphics};
