// The open patch behind the goal and the clearing along the terraced side
// keep the uprights, floodlights and touchline seating readable from the pitch.
const conifers = [
  [-46,-19,5.1,.22], [-54,-26,8.0,.23], [-51,-56,9.3,.24],
  [-44,-64,5.6,.24], [-34,-73,8.1,.22], [-30,-76,4.0,.25],
  [-19,-68,6.1,.23], [-15,-78,5.7,.21],
  [12.5,-73,6.1,.25], [17,-68,7.2,.23], [33,-72,9.0,.24],
  [44,-62,4.7,.23], [46,-51,6.1,.24], [52,-44,7.4,.22],
  [45,-29,5.5,.25], [50,-18,4.2,.21]
];

const stones = [
  [-43.9,-28.5,1.22], [-46.2,-28.9,.56], [-45.6,-53.8,.87],
  [-28.6,-63.9,1.31], [-26.6,-63.6,.47], [-13.1,-66.7,.79],
  [1.4,-65.1,.62], [22.7,-63.0,.99], [24.3,-63.9,.48],
  [42.7,-53.6,1.34], [44.8,-52.7,.65], [43.4,-36.6,.82]
];

const needles = [
  [0x263e34,0x354e40,0x3e5947],
  [0x253d35,0x334f44,0x3b584b],
  [0x2d4233,0x3a5240,0x445c48]
];
const rockFaces = [0x54605b,0x59625e,0x505c5b,0x61685f];
const tau = Math.PI*2;

function randomSource(seed) {
  return () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

function unit(value) {
  return Math.max(0,Math.min(1,value));
}

function bankPoint(x,z,d) {
  const hill=2.35+.53*Math.cos(x*.113-z*.045)+.37*Math.sin(x*.063+z*.135);
  const rise=Math.sin(Math.PI*unit(d/32))**1.25;
  // Flat gravel apron shared by the mast and seating. The rise starts past
  // their back feet and blends into the bank again on both sides.
  const clearance=unit(Math.max(-47-x,x+37,-49-z,z+30)/5);
  const height=-.12+hill*rise*clearance*clearance*(3-2*clearance)*unit((-z-10)/13);
  return [x,height,z,1-.61*unit(d/32)];
}

function bankRing(d,pointAt) {
  const points=[];
  const point=(x,z)=>points.push(pointAt(x,z,d));
  const radius=4+d;
  for(const z of [-10,-18,-24,-30,-33,-38,-43,-46,-49,-53]) point(-35-radius,z);
  for(let i=0;i<=3;i++){
    const a=Math.PI+i*Math.PI/6;
    point(-35+radius*Math.cos(a),-56+radius*Math.sin(a));
  }
  for(const x of [-29,-22,-15,-9,0,9,16,23,29]) point(x,-60-d);
  for(let i=0;i<=3;i++){
    const a=Math.PI*1.5+i*Math.PI/6;
    point(35+radius*Math.cos(a),-56+radius*Math.sin(a));
  }
  for(const z of [-53,-49,-46,-43,-38,-33,-30,-24,-18,-10]) point(35+radius,z);
  return points;
}

function facetWeights(a,b,c,x,z) {
  const bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2];
  const dx=x-a[0],dz=z-a[2],det=bx*cz-bz*cx;
  return [(dx*cz-dz*cx)/det,(dz*bx-dx*bz)/det];
}

function contactPatches(trees,rocks) {
  return [
    ...trees.map(([x,z,h,spread])=>{
      const r=h*spread;
      return {x:x+.18,z:z-.09,rx:r*1.55,rz:r*1.22,depth:.66,step:Math.max(2.1,r*1.45)};
    }),
    ...rocks.map(([x,z,r])=>({x:x+.12,z:z-.08,rx:r*2.15,rz:r*1.53,depth:.70,step:Math.max(1.85,r*1.65)}))
  ];
}

// Subdivide only facets that hold a contact patch. The new vertices stay on
// the original plane and carry the shade directly in the grass vertex colour.
function paintContact(builder,a,b,c,patches) {
  const minX=Math.min(a[0],b[0],c[0]),maxX=Math.max(a[0],b[0],c[0]);
  const minZ=Math.min(a[2],b[2],c[2]),maxZ=Math.max(a[2],b[2],c[2]);
  const nearby=patches.filter(p=>{
    const dx=Math.max(0,minX-p.x,p.x-maxX)/p.rx,dz=Math.max(0,minZ-p.z,p.z-maxZ)/p.rz;
    return dx*dx+dz*dz<1;
  });
  if(nearby.length){
    const lengthSq=(p,q)=>(p[0]-q[0])**2+(p[2]-q[2])**2;
    const ab=lengthSq(a,b),bc=lengthSq(b,c),ca=lengthSq(c,a),longest=Math.max(ab,bc,ca);
    if(nearby.some(p=>longest>p.step*p.step)){
      if(longest===bc)[a,b,c]=[b,c,a];
      else if(longest===ca)[a,b,c]=[c,a,b];
      const mid=a.map((v,i)=>(v+b[i])*.5);
      paintContact(builder,a,mid,c,nearby);
      paintContact(builder,mid,b,c,nearby);
      return;
    }
  }
  const shade=([x,y,z,light])=>{
    for(const p of nearby){
      const d=((x-p.x)/p.rx)**2+((z-p.z)/p.rz)**2;
      light*=1-p.depth*Math.max(0,1-d)**1.35;
    }
    return [x,y,z,light];
  };
  const pa=shade(a),pb=shade(b),pc=shade(c);
  for(const p of nearby){
    const [u,v]=facetWeights(a,b,c,p.x,p.z);
    if(Math.min(u,v,1-u-v)<=.001)continue;
    const mid=shade(a.map((value,i)=>value+u*(b[i]-value)+v*(c[i]-value)));
    builder.triangle(pa,pb,mid,0x345337);
    builder.triangle(pb,pc,mid,0x345337);
    builder.triangle(pc,pa,mid,0x345337);
    return;
  }
  builder.triangle(pa,pb,pc,0x345337);
}

function buildBank(builder,trees,rocks,pointAt=bankPoint) {
  const rings=[0,3.8,6,8,12,17,24,32].map(d=>bankRing(d,pointAt));
  const facets=[],patches=contactPatches(trees,rocks);
  for(let row=1;row<rings.length;row++){
    const near=rings[row-1],far=rings[row];
    for(let i=0;i<near.length-1;i++){
      const a=near[i],b=near[i+1],c=far[i+1],d=far[i];
      paintContact(builder,a,b,c,patches);
      paintContact(builder,a,c,d,patches);
      facets.push([a,b,c],[a,c,d]);
    }
  }
  // Sample the rendered facets so that even stones on shoulders are bedded
  // into the ground in the same place from both eyes.
  return (x,z)=>{
    for(const [a,b,c] of facets){
      const [u,v]=facetWeights(a,b,c,x,z);
      if(u>=0 && v>=0 && u+v<=1) return Math.max(0,a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]));
    }
    return 0;
  };
}

function spruce(builder,x,y,z,h,spread,random,palettes=needles) {
  builder.surface?.('wood');
  builder.finish?.('bark');
  const radius=h*spread,rotation=tau*random(),lean=(random()-.5)*.045*h;
  const palette=palettes[Math.floor(palettes.length*random())];
  const top=[x+lean,y+h,z],trunk=[],stump=[];
  for(let i=0;i<5;i++){
    const a=rotation+tau*i/5,dx=Math.cos(a),dz=Math.sin(a);
    stump.push([x+h*.022*dx,y-.19,z+h*.022*dz]);
    trunk.push([x+h*.012*dx,y+h*.54,z+h*.012*dz]);
  }
  for(let i=0;i<5;i++) builder.quad(stump[i],trunk[i],trunk[(i+1)%5],stump[(i+1)%5],0x4a4438);

  // Each layered whorl has a drooping outer hem, an offset shoulder, and
  // a shaded underside. A slight twist stops the tiers stacking in columns.
  const whorls=[[.19,1,.48],[.35,.86,.65],[.50,.69,.79],[.66,.47,1]];
  builder.surface?.('foliage');
  builder.finish?.('needles');
  for(let tier=0;tier<whorls.length;tier++){
    const [foot,width,peak]=whorls[tier],angle=rotation+.36*tier;
    const r=radius*width*(.95+.10*random()),sides=tier===3?6:7;
    const rootX=x+lean*foot,hem=[],shoulder=[];
    const base=[rootX,y+h*(foot+.037),z],tip=tier===3?top:[x+lean*peak,y+h*peak,z];
    for(let i=0;i<sides;i++){
      const a=angle+tau*(i+(random()-.5)*.13)/sides,irregular=.91+.16*random();
      const shading=.91+.09*random();
      hem.push([rootX+r*irregular*Math.cos(a),y+h*(foot+.026*(random()-.5)),z+r*irregular*Math.sin(a),shading]);
      shoulder.push([rootX+r*.54*Math.cos(a+.13),y+h*(foot+(peak-foot)*.43),z+r*.54*Math.sin(a+.13),shading]);
    }
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides;
      builder.triangle(base,hem[i],hem[j],palette[0]);
      builder.quad(hem[i],shoulder[i],shoulder[j],hem[j],palette[1]);
      builder.triangle(shoulder[i],tip,shoulder[j],palette[2]);
    }
  }
}

function fieldstone(builder,x,y,z,size,random,palette=rockFaces) {
  builder.surface?.('stone');
  const angle=tau*random(),sides=6,rx=size*(1.15+.38*random()),rz=size*(.72+.21*random());
  const h=size*(.77+.28*random()),lower=[],upper=[],cap=[x+.14*rx,y+h,z-.08*rz];
  const color=palette[Math.floor(palette.length*random())];
  for(let i=0;i<sides;i++){
    const a=angle+tau*(i+(random()-.5)*.23)/sides;
    const scale=.86+.23*random(),c=Math.cos(a),s=Math.sin(a);
    lower.push([x+rx*c*scale,y-size*.34,z+rz*s*scale,.72]);
    upper.push([x+rx*(c*scale*.72+.05),y+h*(.48+.38*random()),z+rz*(s*scale*.72-.07),.97]);
  }
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides;
    builder.quad(lower[i],upper[i],upper[j],lower[j],color);
    builder.triangle(upper[i],cap,upper[j],color);
  }
}

export function buildPineVerge(builder) {
  const ground=buildBank(builder,conifers,stones),random=randomSource(0xf1a519);
  for(const [x,z,height,spread] of conifers) spruce(builder,x,ground(x,z),z,height,spread,random);
  for(const [x,z,radius] of stones) fieldstone(builder,x,ground(x,z),z,radius,random);
}

export {buildBank,fieldstone,randomSource,spruce};
