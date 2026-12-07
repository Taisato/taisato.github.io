import {buildBank,fieldstone,randomSource,spruce} from './pine-verge.js';

// The front rank has full boughs and trunks. The second rank is farther
// uphill, with muted colour and a simpler crown silhouette between the gaps.
const trees=[
  [-46,-17,9.7,.25],[-48,-23,6.6,.24],[-50,-29,13.6,.25],
  [-50,-36,8.2,.23],[-53,-41.8,11.7,.26],[-47,-51.8,6.2,.26],
  [-52,-58.7,12.1,.24],[-43,-62.2,8.3,.24],[-37.1,-67.9,12.8,.24],
  [-31.2,-65.7,7.3,.25],[-23,-73,10.2,.26],[-18.6,-85.7,12.1,.24],
  [-9.7,-86.5,9.3,.24],[5.3,-71.8,14.4,.258],[11.3,-67.4,8.7,.24],
  [23,-71,10.7,.26],[32.5,-68,12.9,.26],[44.2,-63.6,6.7,.24],
  [46.1,-54.4,11.1,.25],[43.5,-48.3,6.4,.22],[48.9,-41,10.8,.24],
  [44.5,-32.6,8.2,.24],[47.6,-20.4,10.3,.26]
];
const backTrees=[
  [-62,-15,12],[-59,-23,9.4],[-66,-29.4,13],[-58,-31.2,8.6],
  [-62,-38,11.2],[-61,-46.8,8.2],[-57,-53,12],[-64,-59.2,10.6],
  [-51.8,-68.8,9.6],[-46.6,-78.2,12.2],[-39.7,-75.5,8],[-34,-85,11.1],
  [-27.1,-80.1,9.6],[-22.3,-88.3,8.2],[-14,-90,10.3],[-.2,-88.5,8.2],
  [7.6,-85,11.4],[15,-81.6,10.2],[19.4,-87.5,8.6],[29,-80.5,11.7],
  [37.6,-78,9.4],[49.1,-73.7,11.5],[56.7,-65.2,8.8],[60.1,-56.5,12.3],
  [55.6,-47.6,8.6],[62.5,-40.3,10.6],[57.1,-32.9,8.5],[59.8,-24.2,11],
  [55.4,-15,8.1]
];

const rocks=[
  [-44,-18.6,1.3],[-45.7,-22,.64],[-43.8,-28,1.7],[-46,-28.5,.55],
  [-44.6,-54,1.9],[-46.9,-54.3,.71],[-39.6,-62,.92],[-35,-64,1.4],
  [-30,-63.1,.53],[-26.1,-64.8,1.6],[-24.4,-64.4,.66],[-18.9,-64,.77],
  [-6.4,-66.8,1.43],[-4.7,-66.4,.61],[2.5,-66.5,1.85],
  [4.3,-66.1,.72],[11.9,-62.9,.85],[20.6,-65.3,1.4],[22.4,-65,.67],
  [31.3,-63.3,1.24],[43.4,-55.3,1.5],[42.6,-45.9,.64],[44.8,-39,1.3],[43.5,-26.2,.85]
];
const thickets=[
  [-42.8,-20,.8],[-44.8,-30.1,.65],[-44.9,-49.7,.61],[-46,-56.4,1.1],
  [-35.8,-63,.75],[-31,-64,1.1],[-28.8,-64,.65],[-21.3,-64.8,.83],
  [-17.2,-62.3,.52],[-5.9,-64,.54],[.7,-65,.82],[4.4,-66.6,.58],
  [12.4,-63.7,.9],[18.8,-65.8,.6],[26.5,-62.7,1.07],[33,-64,.82],
  [41.8,-57.5,1.04],[43.5,-48.3,.78],[42.2,-39,.54],[44,-29.5,.65]
];
const saplings=[
  [-46.1,-14.5,4.2,.36],[-54.9,-22,5.5,.32],[-46.5,-26.4,3.8,.33],
  [-55.7,-34.2,5.8,.34],[-50.7,-45.9,4.7,.35],[-47.7,-57,4.4,.33],
  [-46.7,-64.7,5.1,.35]
];
// Three small patches of rough beside the fence. Their bases sit in the
// existing flat run-off; the playing surface and the gate entrance stay clear.
const fenceStones=[[6.1,-58.67,.43],[12.35,-58.53,.81],[13.2,-58.73,.29],[24.6,-58.47,.56]];
const fenceGrass=[
  [5.02,-58.45,.37],[6.55,-58.93,.48],[6.96,-58.74,.39],
  [10.71,-58.50,.68],[11.03,-58.72,.47],[13.58,-58.59,.66],[14.13,-58.83,.41],
  [23.67,-58.13,.37],[25.11,-58.64,.53]
];
const palettes=[
  [0x1d342b,0x294935,0x34563b],
  [0x19352c,0x264536,0x30503b],
  [0x20382b,0x314b34,0x3c563b]
];
const tau=Math.PI*2;
const unit=x=>Math.max(0,Math.min(1,x));

function bankPoint(x,z,d) {
  // The workshop, tower and dugout have level pads in the existing turf.
  const service=unit(Math.max(-24-x,x-6,-90-z,z+60)/5);
  const sideline=unit(Math.max(-48-x,x+37,-52-z,z+28)/5);
  const clearance=Math.min(service,sideline);
  const hill=2.3+.64*Math.cos(x*.083-z*.049)+.52*Math.sin(x*.126+z*.13);
  const profile=Math.sin(Math.PI*unit(d/32))**1.25;
  const y=-.12+hill*profile*clearance*clearance*(3-2*clearance)*unit((-z-10)/10);
  return [x,y,z,1-.65*unit(d/32)];
}

function distantSpruce(builder,x,y,z,height,random) {
  builder.surface?.('foliage');
  builder.finish?.('needles');
  const radius=height*(.21+.055*random()),rotation=tau*random(),lean=(random()-.5)*height*.045;
  const colour=random()>.5?0x233d35:0x263e39;
  for(let tier=0;tier<3;tier++){
    const foot=[.12,.36,.59][tier],top=[.56,.80,1][tier],width=[1,.77,.50][tier];
    const hem=[],tip=[x+lean*top,y+height*top,z],under=[x+lean*foot,y+height*(foot+.045),z,.65];
    for(let i=0;i<6;i++){
      const a=rotation+tier*.34+i*tau/6,p=radius*width*(.92+.14*random());
      hem.push([x+lean*foot+p*Math.cos(a),y+height*(foot+.024*(random()-.5)),z+p*Math.sin(a),.89+.10*random()]);
    }
    for(let i=0;i<6;i++){
      const j=(i+1)%6;
      builder.triangle(hem[i],tip,hem[j],colour);
      builder.triangle(under,hem[i],hem[j],colour);
    }
  }
  // Even the distant trees have a trunk where the canopy lifts off the bank.
  builder.surface?.('wood');
  builder.finish?.('bark');
  const base=[],neck=[];
  for(let i=0;i<4;i++){
    const a=rotation+i*tau/4,dx=height*.022*Math.cos(a),dz=height*.022*Math.sin(a);
    base.push([x+dx,y-.12,z+dz]);neck.push([x+dx*.75,y+height*.31,z+dz*.75]);
  }
  for(let i=0;i<4;i++)builder.quad(base[i],neck[i],neck[(i+1)%4],base[(i+1)%4],0x383c32);
}

function bush(builder,x,y,z,size,random) {
  builder.surface?.('foliage');
  const colour=random()>.48?0x3b4e31:0x314a34,rotation=tau*random();
  for(let clump=0;clump<3;clump++){
    const a=rotation+clump*tau/3,radius=size*(clump?.62:1),spread=clump?size*.73:0;
    const cx=x+Math.cos(a)*spread,cz=z+Math.sin(a)*spread;
    const tip=[cx+.13*radius,y+radius,cz-.08*radius,1],base=[],crown=[];
    for(let i=0;i<5;i++){
      const t=a+tau*i/5,r=radius*(.86+.25*random());
      base.push([cx+r*Math.cos(t),y-.09*size,cz+r*Math.sin(t),.67]);
      crown.push([cx+r*.75*Math.cos(t+.14),y+radius*(.49+.18*random()),cz+r*.75*Math.sin(t+.14),.94]);
    }
    for(let i=0;i<5;i++){
      const j=(i+1)%5;
      builder.quad(base[i],crown[i],crown[j],base[j],colour);
      builder.triangle(crown[i],tip,crown[j],colour);
    }
  }
}

// Folded blades keep a readable silhouette at player height, including from
// the back. A handful of blades describes a tussock without cutout textures.
function tussock(builder,x,y,z,size,random) {
  builder.surface?.('foliage');
  builder.finish?.('grass');
  const rotation=tau*random(),colour=random()>.5?0x485a32:0x365633;
  for(let i=0;i<5;i++){
    const a=rotation+(i+random()*.27)*tau/5,dx=Math.cos(a),dz=Math.sin(a);
    const reach=size*(.35+.35*random()),width=size*(.095+.035*random());
    const bx=x+dx*size*.14,bz=z+dz*size*.14;
    const left=[bx-dz*width,y-.026,bz+dx*width,.68],right=[bx+dz*width,y-.026,bz-dx*width,.68];
    const ridge=[bx+dx*.35*reach,y+.26*size,bz+dz*.35*reach,.88];
    const tip=[bx+dx*reach,y+size*(.6+.4*random()),bz+dz*reach,1];
    builder.triangle(left,ridge,tip,colour);builder.triangle(ridge,right,tip,colour);
    builder.triangle(right,left,tip,colour);
  }
}

export function buildOutpostForest(builder) {
  const ground=buildBank(builder,[...trees,...saplings],rocks,bankPoint),random=randomSource(0xfa7391);
  for(const [x,z,h] of backTrees)distantSpruce(builder,x,ground(x,z),z,h,random);
  for(const [x,z,h,spread] of trees)spruce(builder,x,ground(x,z),z,h,spread,random,palettes);
  for(const [x,z,r] of rocks)fieldstone(builder,x,ground(x,z),z,r,random);
  for(const [x,z,r] of thickets)bush(builder,x,ground(x,z),z,r,random);
  for(const [x,z,r] of rocks){
    for(let i=0;i<2;i++){
      const a=random()*tau,dx=Math.cos(a)*(r+1.1+i*.7),dz=Math.sin(a)*(r+.85+i*.5);
      tussock(builder,x+dx,ground(x+dx,z+dz),z+dz,.36+.45*random(),random);
    }
  }
  for(const [x,z,h,spread] of saplings)spruce(builder,x,ground(x,z),z,h,spread,random,palettes);
  for(const [x,z,r] of fenceStones)fieldstone(builder,x,-.075*r,z,r,random);
  for(const [x,z,r] of fenceGrass)tussock(builder,x,0,z,r,random);
}
