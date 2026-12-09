import {FT} from '../../vendor/three.js';
import {loadAsset} from '../assets.js';

// Each channel is an independent, seamless grey detail map. Hardware can
// filter every mip independently without sampling neighbouring materials.
const SIZE=128, TAU=2*Math.PI;
const tileBytes=SIZE*SIZE*4;
// This module is first imported after Open VR. Keep the generator for a
// missing or stale asset and for authoring the lossless two-map bake.
const bakedTiles=typeof document==='undefined'?null:await (async()=>{
  try{
    const response=await loadAsset('assets/grounds/materials.rgba');
    if(!response.ok)return null;
    const bytes=new Uint8Array(await response.arrayBuffer());
    return bytes.length===2*tileBytes?[bytes.subarray(0,tileBytes),bytes.subarray(tileBytes)]:null;
  }catch{return null;}
})();
const wrap=v=>v-Math.floor(v);
const smooth=t=>t*t*(3-2*t);
function lattice(cols,rows,random){
  const cells=Float32Array.from({length:cols*rows},()=>random()*2-1);
  return (u,v)=>{
    const x=wrap(u)*cols,y=wrap(v)*rows,ix=Math.floor(x),iy=Math.floor(y);
    const j=(ix+1)%cols,k=(iy+1)%rows,s=smooth(x-ix),t=smooth(y-iy);
    const a=cells[iy*cols+ix],b=cells[iy*cols+j],c=cells[k*cols+ix],d=cells[k*cols+j];
    return (a+(b-a)*s)*(1-t)+(c+(d-c)*s)*t;
  };
}

// A pointed leaf and a grass blade use the same tapered footprint. Draw
// across the tile edges so clusters continue into the neighbour at any mip.
function plantMarks(random,leaves){
  const marks=new Float32Array(SIZE*SIZE),mask=SIZE-1,clumps=leaves?115:380;
  for(let i=0;i<clumps;i++){
    const cx=random()*SIZE,cy=random()*SIZE,bearing=random()*TAU;
    for(let j=0,count=2+Math.floor(random()*4);j<count;j++){
      const a=bearing+(j%2?1:-1)*(.18+.86*random());
      const cosine=Math.cos(a),sine=Math.sin(a);
      const halfLength=leaves?2.3+3.1*random():1.0+1.65*random();
      const halfWidth=leaves?halfLength*(.27+.11*random()):.36+.19*random();
      const x0=cx+(random()-.5)*(leaves?8:4)+halfLength*cosine;
      const y0=cy+(random()-.5)*(leaves?8:4)+halfLength*sine;
      const value=leaves?random()*.48-.31:random()*.64-.30;
      const extent=Math.ceil(halfLength+halfWidth+1);
      for(let y=Math.floor(y0)-extent;y<=y0+extent;y++)for(let x=Math.floor(x0)-extent;x<=x0+extent;x++){
        const dx=x+.5-x0,dy=y+.5-y0,t=(dx*cosine+dy*sine)/halfLength;
        if(Math.abs(t)>1)continue;
        const side=dy*cosine-dx*sine,width=halfWidth*(1-t*t);
        const coverage=Math.max(0,Math.min(1,width-Math.abs(side)+.5));
        if(!coverage)continue;
        const fold=leaves?(side>0?.09:-.07)+.13*Math.max(0,1-2*Math.abs(side)):0;
        const pos=(y&mask)*SIZE+(x&mask);
        marks[pos]+=coverage*(value+fold-marks[pos]);
      }
    }
  }
  return marks;
}

function makeTiles(){
  let seed=0x5f23d9af;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  const broad=lattice(4,4,random),medium=lattice(12,12,random),grit=lattice(56,56,random);
  const streak=lattice(5,48,random),split=lattice(12,25,random);
  const cells=8, sites=Array.from({length:cells*cells},()=>[.1+.8*random(),.1+.8*random(),random()*2-1]);
  const broadleaves=plantMarks(random,true),blades=plantMarks(random,false);
  const planes=[new Uint8Array(SIZE*SIZE*4),new Uint8Array(SIZE*SIZE*4)];
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    const u=(x+.5)/SIZE,v=(y+.5)/SIZE;
    const w=broad(u,v),m=medium(u,v),g=grit(u,v),s=streak(u,v),r=split(u,v);
    // The local crystal/leaf centre is found on a torus, including at the seam.
    const cx=Math.floor(u*cells),cy=Math.floor(v*cells);
    let best=Infinity,second=Infinity,cell=0,lx=0,ly=0;
    for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++){
      const site=sites[((cy+oy+cells)%cells)*cells+(cx+ox+cells)%cells];
      const dx=u*cells-(cx+ox+site[0]),dy=v*cells-(cy+oy+site[1]),d=dx*dx+dy*dy;
      if(d<best){second=best;best=d;cell=site[2];lx=dx;ly=dy;}
      else if(d<second)second=d;
    }
    const rim=Math.max(0,1-(second-best)*8);
    const du=wrap(u-.22+.5)-.5,dv=wrap(v-.57+.5)-.5;
    const knot=Math.exp(-du*du*53-dv*dv*245);
    const wave=TAU*(v*8+.57*w+.42*knot+.16*Math.sin(TAU*u));
    const growth=Math.pow(.5+.5*Math.cos(wave),4);
    const wood=.24*w+.29*s-.64*growth-.45*knot+.11*g;
    const groove=Math.pow(.5+.5*Math.cos(TAU*(v*9+.61*w+.26*r)),5);
    const bark=.29*r+.19*g+.21*w-.91*groove*(.77+.23*s);
    const steel=.24*cell+.25*s+.07*g+.045*rim;
    const fleck=Math.max(0,Math.abs(g)-.44);
    const stone=.27*w+.30*m+.32*g+.32*fleck+.13*cell;
    const leaf=.19*w+.21*cell-.22*rim+.17*(lx-ly)+1.4*broadleaves[y*SIZE+x]+.12*g;
    const needleLine=.5+.5*Math.cos(TAU*(u*16+v*22+.74*m+.12*w));
    const needles=.31*m+.21*w+.53*(needleLine-.5)*(.72+.28*r)+.18*g;
    const blade=.5+.5*Math.cos(TAU*(u*35+v*17+.9*m+.42*r));
    const grass=.31*m+.12*w+.27*(blade-.5)*(.68+.32*r)+.22*g+.95*blades[y*SIZE+x];
    const soil=.29*w+.27*m+.33*g+.20*cell+.23*fleck;
    const i=4*(y*SIZE+x);
    const encode=n=>Math.max(0,Math.min(255,Math.round(128+118*n)));
    planes[0][i]=encode(wood);planes[0][i+1]=encode(bark);
    planes[0][i+2]=encode(steel);planes[0][i+3]=encode(stone);
    planes[1][i]=encode(leaf);planes[1][i+1]=encode(needles);
    planes[1][i+2]=encode(grass);planes[1][i+3]=encode(soil);
  }
  for(const data of planes){
    // At a distance each material resolves to its authored albedo.
    for(let c=0;c<4;c++){
      let sum=0;
      for(let i=c;i<data.length;i+=4)sum+=data[i];
      const shift=Math.round(127.5-sum/(SIZE*SIZE));
      for(let i=c;i<data.length;i+=4)data[i]=Math.max(0,Math.min(255,data[i]+shift));
    }
  }
  return planes;
}

function makeTexture(data,index){
  const texture=new FT.DataTexture(data,SIZE,SIZE);
  texture.name=index?'Leaf, needles, grass and soil':'Timber, bark, zinc and stone';
  texture.wrapS=texture.wrapT=1000; // RepeatWrapping in the bundled Three.js.
  texture.magFilter=FT.LinearFilter;texture.minFilter=1008; // LinearMipmapLinearFilter
  texture.generateMipmaps=true;texture.anisotropy=4;texture.needsUpdate=true;
  return texture;
}

export function getSceneryMaps(field){
  if(!field.sceneryMaps){
    field.sceneryMaps=(bakedTiles??makeTiles()).map(makeTexture);
    for(const map of field.sceneryMaps)field.textures?.add(map);
  }
  return field.sceneryMaps;
}

// Grain runs along the longest edge of dimensional lumber, poles and steel.
// Other materials have a continuous world projection across adjoining facets.
function finish(channel,length,width,contrast,grain=false){
  return {channel,uScale:1/length,vScale:1/width,gain:Math.round(contrast*255),grain};
}
export const finishes={
  wood:finish(0,2.4,.64,.62,true),bark:finish(1,1.9,.92,.89,true),
  metal:finish(2,.16,.13,.33,true),stone:finish(3,1.32,1.32,.68),
  leaf:finish(4,1.42,1.42,.77),needles:finish(5,1.35,1.35,.76),
  grass:finish(6,.94,.94,.58),earth:finish(7,1.43,1.43,.68),
  concrete:finish(3,.78,.78,.38),paint:finish(2,.47,.47,.20,true),
  none:finish(0,1,1,0)
};
