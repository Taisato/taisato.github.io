import {buildBank,fieldstone,randomSource,spruce} from './pine-verge.js';
import {box,plate,tube} from './pine-facilities.js';
import {createSceneryHalos} from './outpost-tower.js';

// Keep the trees in loose groups with clear windows over the seating and
// through the two corners. Their trunks remain reachable from the concourse.
const pines=[
  [-55,-17,6.8,.22],[-62,-23,8.4,.21],[-54,-30,4.7,.23],
  [-59,-37,10.6,.24],[-63.5,-41,6.2,.23],[-57,-56,8.1,.23],
  [-57,-64,4.9,.25],[-49,-74,9.3,.23],[-44.5,-78,5.1,.20],
  [-32,-72.8,7.3,.23],[-29,-79,4.5,.22],[-16,-78,9.9,.23],
  [-7,-73,5.1,.22],[1.8,-81,7.8,.20],[15,-76,8.9,.24],
  [24,-80,5.8,.22],[33,-72,9.5,.24],[43.5,-72,6.1,.22],
  [51,-63,8.8,.24],[52,-54,4.4,.24],[56,-49,7.3,.23],
  [49,-37,7.9,.24],[58,-30,6.0,.22],[47,-19,5.2,.23]
];
const erratics=[
  [-54.4,-22.1,1.30],[-55.5,-24.3,.54],[-52.6,-40.0,1.08],
  [-59.4,-51.8,1.82],[-58.8,-54.1,.56],[-48.2,-67.8,1.05],
  [-39.9,-71.4,1.82],[-38.2,-72.3,.65],[-25.2,-72.4,.95],
  [-19.8,-73.6,.57],[1.6,-73.4,1.55],[4.0,-73.6,.74],
  [25.6,-71.8,1.18],[41.8,-66.8,.82],[45.3,-57.2,1.39],
  [45.7,-55.4,.51],[46.9,-41,1.08],[47.6,-30.7,.64]
];
const foliage=[
  [0x2a4234,0x3c5943,0x4d694d],
  [0x294138,0x395648,0x48664e],
  [0x2c4537,0x405b45,0x506b50]
];
const granite=[0x5c6a63,0x626e65,0x5a6764,0x6a7267];
const unit=x=>Math.max(0,Math.min(1,x));

function vergePoint(x,z,d){
  // The inside twelve metres are level, including the routes behind the
  // stands. The outer slope returns below the plane where the world fades.
  const arch=Math.sin(Math.PI*unit((d-12)/20));
  const crest=2.40+.58*Math.cos(x*.113+z*.073)+.46*Math.sin(z*.123-x*.036);
  const y=-.13+crest*arch**1.25*unit((-z-10)/11);
  return [x,y,z,1-.65*unit(d/32)];
}

function wiryGrass(builder,x,y,z,size,random){
  // Open fan of grasses between stones; a triangular fold catches light from
  // either side. Each blade is broad enough to read when walking the bank.
  const turn=random()*Math.PI*2;
  for(let i=0;i<5;i++){
    const a=turn+i*2.39,c=Math.cos(a),s=Math.sin(a);
    const spread=(.26+.54*random())*size,h=(.48+.65*random())*size;
    const bx=x+.23*size*c,bz=z+.23*size*s,w=(.042+.027*random())*size;
    const base=[bx,y-.04,bz,.73],left=[bx+s*w,y+.05,bz-c*w,.85];
    const right=[bx-s*w,y+.05,bz+c*w,.84];
    const tip=[bx+c*spread,y+h,bz+s*spread,1.0];
    builder.triangle(base,left,tip,0x536147);
    builder.triangle(right,base,tip,0x5d694e);
    builder.triangle(left,right,tip,0x43583d);
  }
}

export function buildTerraceVerge(builder){
  builder.surface('earth');
  const ground=buildBank(builder,pines,erratics,vergePoint);
  const random=randomSource(0xa1416);
  for(const [x,z,height,spread] of pines)spruce(builder,x,ground(x,z),z,height,spread,random,foliage);
  for(const [x,z,r] of erratics)fieldstone(builder,x,ground(x,z),z,r,random,granite);
  builder.surface('foliage');builder.finish('grass');
  for(const [x,z,r] of erratics){
    if(r<.70)continue;
    for(let i=0;i<2;i++){
      const a=random()*Math.PI*2;
      const tx=x+Math.cos(a)*(r*1.1+.44),tz=z+Math.sin(a)*(r+.48);
      wiryGrass(builder,tx,ground(tx,tz),tz,.36+.17*random(),random);
    }
  }
}

const mastX=-49,mastZ=-47,lampY=9.76;
const scaled=(v,f)=>v.map(n=>n*f);
function mastHeads(emit){
  for(const sign of [-1,1]){
    const yaw=sign*.21,tilt=.40;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const right=[s,0,-c],up=[c*Math.sin(tilt),Math.cos(tilt),s*Math.sin(tilt)];
    const facing=[c*Math.cos(tilt),-Math.sin(tilt),s*Math.cos(tilt)];
    emit([mastX+.18,lampY,mastZ+sign*.64],right,up,facing);
  }
}

export function buildTerraceMast(builder){
  const steel=0x768582,bracket=0x4c5d5e,frame=0x526160;
  builder.surface('structure');builder.finish('concrete');
  plate(builder,mastX,.080,mastZ,.73,.32,.71,0x73796c);
  builder.surface('metal');
  plate(builder,mastX,.27,mastZ,.45,.070,.44,0x58645f);
  const ring=(y,r)=>Array.from({length:8},(_,i)=>{
    const a=(i+.5)*Math.PI/4;
    return [mastX+r*Math.cos(a),y,mastZ+r*Math.sin(a)];
  });
  const base=ring(.30,.14),top=ring(lampY-.19,.078);
  for(let i=0;i<8;i++){const j=(i+1)%8;builder.quad(base[i],top[i],top[j],base[j],steel);}
  // Access hatch, cross-arm and diagonal stays remain visible from behind.
  plate(builder,mastX-.133,1.06,mastZ,.065,.51,.19,bracket);
  plate(builder,mastX-.168,1.07,mastZ,.013,.43,.14,steel);
  plate(builder,mastX,lampY-.29,mastZ,.156,.13,2.18,bracket);
  for(const sign of [-1,1]){
    tube(builder,[mastX,lampY-.97,mastZ],[mastX,lampY-.26,mastZ+sign*.83],.063,steel);
    plate(builder,mastX+.02,lampY-.13,mastZ+sign*.64,.21,.23,.15,frame);
  }
  mastHeads((centre,right,up,facing)=>{
    const first=builder.beginFixture?.();
    const part=(offset,width,height,depth,colour,glow=0)=>{
      const c=centre.map((v,i)=>v+offset*facing[i]);
      box(builder,c,scaled(right,width/2),scaled(up,height/2),scaled(facing,depth/2),colour,glow);
    };
    builder.finish('metal');
    part(0,1.04,.59,.22,frame);
    part(.116,.97,.52,.034,0x909a88);
    builder.finish('none');
    part(.142,.896,.438,.024,0xffecc5,.99);
    builder.finish('metal');
    // Narrow brow casts a hard silhouette along the luminous panel.
    const brow=centre.map((v,i)=>v+.30*up[i]+.028*facing[i]);
    box(builder,brow,scaled(right,.545),scaled(up,.025),scaled(facing,.168),0x52625f);
    builder.endFixture?.(first,'metal','lamp',{halo:centre.map((v,i)=>v+facing[i]*.16),pitchShare:.5});
  });
}

// Any additional fixtures share this one batch with the twin floodlights.
// Each has a world-space position and a unit direction pointing out of its lens.
export function createTerraceHalos(lamps=[]){
  return createSceneryHalos('Terrace lamp haloes',halo=>{
    mastHeads((centre,right,up,facing)=>{
      const lens=centre.map((v,i)=>v+facing[i]*.16);
      halo(lens,2.28,0xffe6ae,.22,facing);
    });
    for(const {position,direction,width} of lamps)
      halo(position,Math.max(.7,width*.94),0xffe3a9,.12,direction);
  });
}
