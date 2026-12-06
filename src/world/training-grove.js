// Metres beyond the back and sides of the pitch. The planting opens up behind
// the centre of the goal; the larger trees frame the two ends of the bank.
const trees = [
  [-45,-23,4.7,.32],[-49,-33,8.1,.44],[-45,-36,3.8,.26],
  [-47,-51,6.5,.38],[-53,-59,5.1,.31],[-42,-65,8.7,.46],
  [-33,-70,5.0,.38],[-29,-75,6.2,.29],[-23,-79,4.5,.47],
  [-12.4,-70,6.4,.40],[-8.3,-77,4.1,.28],
  [7.6,-75,7.4,.42],[11,-72,3.7,.27],[22.4,-68,8.2,.46],
  [31.9,-77,5.7,.33],[39.3,-67.5,6.2,.40],
  [47,-58,5.1,.30],[46,-48,6.7,.44],[52,-46,4.3,.31],
  [45,-33,5.2,.39],[48,-25,3.7,.28]
];

const tau = 2 * Math.PI;
const bark = [0x403931,0x423e32,0x353931,0x4b4337];
const leaves = [
  [0x304a36,0x39553a,0x425e40],
  [0x2d493c,0x355344,0x3e5a48],
  [0x324a34,0x3c5637,0x48603c],
  [0x2f473b,0x35523f,0x405c45]
];
const stone = [0x484e50,0x465152,0x42494b,0x515750];

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function bankHeight(x,z) {
  const d = Math.hypot(Math.max(0,Math.abs(x)-36),Math.max(0,-z-56))-4;
  const hill = 2.45 + .62*Math.sin(x*.113+z*.051) + .43*Math.cos(x*.177-z*.096);
  const end = Math.min(1,Math.max(0,(-z-11)/13));
  const profile = Math.max(0,Math.sin(Math.PI * Math.min(1,Math.max(0,d/35))));
  const shelterClearance=Math.max(0,Math.abs(x+18)-5,-z-66);
  const shelf=Math.min(1,shelterClearance/4);
  return -.13 + hill * profile**1.25 * end * shelf*shelf*(3-2*shelf);
}

function bankRing(d) {
  const points=[];
  const point=(x,z)=>points.push([x,bankHeight(x,z),z]);
  const radius=4+d;
  for(const z of [-11,-18,-26,-33,-41,-49])point(-40-d,z);
  for(let i=0;i<=3;i++){
    const angle=Math.PI+i*Math.PI/6;
    point(-36+radius*Math.cos(angle),-56+radius*Math.sin(angle));
  }
  for(const x of [-27,-23,-18,-13,-9,0,9,18,27])point(x,-60-d);
  for(let i=0;i<=3;i++){
    const angle=1.5*Math.PI+i*Math.PI/6;
    point(36+radius*Math.cos(angle),-56+radius*Math.sin(angle));
  }
  for(const z of [-49,-41,-33,-26,-18,-11])point(40+d,z);
  return points;
}

function groundShadows() {
  const patches=[];
  for(const [x,z,h,spread] of trees){
    patches.push({x:x+.48,z:z-.20,rx:h*spread*1.35,rz:h*spread*.98,amount:.35,step:4.15});
    patches.push({x,z,rx:h*.25,rz:h*.18,amount:.39,step:2.40,contact:true});
  }
  for(const [x,z,s] of outcrops)
    patches.push({x:x+.12,z,rx:s*1.90,rz:s*1.12,amount:.47,step:2.45,contact:true});
  return patches;
}

function shadedPoint(p,patches) {
  const [x,y,z]=p;
  const d=Math.hypot(Math.max(0,Math.abs(x)-36),Math.max(0,-z-56))-4;
  let light=1-.65*Math.min(1,Math.max(0,d/32));
  for(const patch of patches){
    const dx=(x-patch.x)/patch.rx,dz=(z-patch.z)/patch.rz;
    const t=Math.max(0,1-dx*dx-dz*dz);
    light*=1-patch.amount*t*t;
  }
  return [x,y,z,light];
}

// Refine only small patches of ground that catch a tree or boulder's shadow.
// The midpoints lie on the source facet: shadows shade the bank itself.
function paintFacet(builder,a,b,c,patches) {
  const loX=Math.min(a[0],b[0],c[0]),hiX=Math.max(a[0],b[0],c[0]);
  const loZ=Math.min(a[2],b[2],c[2]),hiZ=Math.max(a[2],b[2],c[2]);
  const nearby=patches.filter(p=>{
    const dx=Math.max(0,loX-p.x,p.x-hiX)/p.rx,dz=Math.max(0,loZ-p.z,p.z-hiZ)/p.rz;
    return dx*dx+dz*dz<1.04;
  });
  if(nearby.length){
    const d=(p,q)=>(p[0]-q[0])**2+(p[2]-q[2])**2;
    const ab=d(a,b),bc=d(b,c),ca=d(c,a),longest=Math.max(ab,bc,ca);
    if(nearby.some(p=>longest>p.step*p.step)){
      if(bc===longest)[a,b,c]=[b,c,a];
      else if(ca===longest)[a,b,c]=[c,a,b];
      const m=[(a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5];
      paintFacet(builder,a,m,c,nearby);
      paintFacet(builder,m,b,c,nearby);
      return;
    }
  }
  const [pa,pb,pc]=[a,b,c].map(p=>shadedPoint(p,nearby));
  for(const p of nearby){
    if(!p.contact)continue;
    const weights=insideFacet(a,b,c,p.x,p.z,.002);
    if(!weights)continue;
    const [u,v]=weights;
    const centre=shadedPoint([p.x,a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]),p.z],nearby);
    builder.triangle(pa,pb,centre,0x35552e);
    builder.triangle(pb,pc,centre,0x35552e);
    builder.triangle(pc,pa,centre,0x35552e);
    return;
  }
  builder.triangle(pa,pb,pc,0x35552e);
}

function insideFacet(a,b,c,x,z,margin=0) {
  const x1=b[0]-a[0],z1=b[2]-a[2],x2=c[0]-a[0],z2=c[2]-a[2];
  const dx=x-a[0],dz=z-a[2],det=x1*z2-z1*x2;
  const u=(dx*z2-dz*x2)/det,v=(dz*x1-dx*z1)/det;
  return u>=margin&&v>=margin&&u+v<=1-margin?[u,v]:null;
}

function sculptBank(builder) {
  // The toe and the far slope sink into the existing ground, so the bank has
  // no vertical lip. The sides flatten out before the pitch fades at halfway.
  const rings=[0,3.6,6,8,15,22,29,35].map(bankRing);
  const facets=[],patches=groundShadows();
  for(let row=1;row<rings.length;row++){
    const front=rings[row-1],back=rings[row];
    for(let i=0;i<front.length-1;i++){
      const a=front[i],b=front[i+1],c=back[i+1],d=back[i];
      paintFacet(builder,a,b,c,patches);
      paintFacet(builder,a,c,d,patches);
      facets.push([a,b,c],[a,c,d]);
    }
  }
  // Plant objects on the actual triangular surface, including at the edges
  // of the flat apron. This sampler is discarded after the mesh is built.
  return (x,z)=>{
    for(const [a,b,c] of facets){
      const weights=insideFacet(a,b,c,x,z);
      if(weights){
        const [u,v]=weights;
        return Math.max(0,a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]));
      }
    }
    return 0;
  };
}

// Two offset belts give each crown a broad shoulder and a broken outline.
// The same construction, flatter and more angular, forms the fieldstones.
function lobedSolid(builder,x,y,z,rx,ry,rz,angle,sides,colors,random,round=false) {
  const low=[],high=[],cap=[];
  const bottom=[x-rx*.13,y-ry*(round?.79:1),z+rz*.12],top=[x+rx*.16,y+ry,z-rz*.18];
  for(let i=0;i<sides;i++){
    const theta=angle+tau*(i+(random()-.5)*.24)/sides;
    const next=theta+.24;
    const r=.83+random()*.23,s=.83+random()*.22;
    low.push([x+rx*r*Math.cos(theta),y-ry*(.23+random()*.26),z+rz*r*Math.sin(theta)]);
    high.push([x+rx*s*Math.cos(next),y+ry*(.41+random()*.28),z+rz*s*Math.sin(next)]);
    if(round){
      const shoulder=.44+r*.15;
      cap.push([x+rx*(.07+shoulder*Math.cos(next+.18)),y+ry*(.79+.1*s),z+rz*(shoulder*Math.sin(next+.18)-.08)]);
    }
  }
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides;
    builder.triangle(bottom,low[i],low[j],colors[0]);
    builder.triangle(low[i],high[i],low[j],colors[1]);
    builder.triangle(high[i],high[j],low[j],colors[1]);
    if(round){
      builder.quad(high[i],cap[i],cap[j],high[j],colors[2]);
      builder.triangle(cap[i],top,cap[j],colors[2]);
    }else builder.triangle(high[i],top,high[j],colors[2]);
  }
}

function limb(builder,from,to,base,tip,angle,color) {
  builder.surface?.('wood');
  builder.finish?.('bark');
  const a=[],b=[];
  for(let i=0;i<5;i++){
    const t=angle+tau*i/5,cos=Math.cos(t),sin=Math.sin(t);
    a.push([from[0]+base*cos,from[1],from[2]+base*sin]);
    b.push([to[0]+tip*cos,to[1],to[2]+tip*sin]);
  }
  for(let i=0;i<5;i++){
    const j=(i+1)%5;
    builder.quad(a[i],b[i],b[j],a[j],color);
  }
}

function broadleaf(builder,x,z,h,spread,random,surfaceHeight) {
  const y=surfaceHeight(x,z)-.16,angle=tau*random(),radius=h*spread;
  const dx=Math.cos(angle),dz=Math.sin(angle);
  const wood=bark[Math.floor(random()*bark.length)];
  const crown=leaves[Math.floor(random()*leaves.length)];
  const fork=[x+dx*h*.042,y+h*.35,z+dz*h*.042];
  const lead=[x-dx*h*.075,y+h*.69,z-dz*h*.075];
  limb(builder,[x,y,z],fork,h*.052,h*.030,angle,wood);
  limb(builder,fork,lead,h*.030,h*.015,angle,wood);
  builder.surface?.('foliage');
  lobedSolid(builder,lead[0],y+h*.73,lead[2],radius*.79,h*.28,radius*.73,angle,7,crown,random,h>=5);
  const branches=spread>.36?3:2;
  for(let i=0;i<branches;i++){
    const t=angle+tau*(i+(random()-.5)*.22)/branches;
    const reach=radius*(.41+random()*.18);
    const cx=fork[0]+Math.cos(t)*reach,cz=fork[2]+Math.sin(t)*reach;
    const cy=y+h*(.59+.10*random());
    limb(builder,fork,[cx,cy,cz],h*.024,h*.012,t,wood);
    builder.surface?.('foliage');
    lobedSolid(builder,cx,cy,cz,radius*.57,h*(.18+.035*random()),radius*.56,t,6,crown,random,spread>.38&&i===0);
  }
}

const outcrops=[
  [-43,-28,1.3],[-45,-46,1.75],[-38,-63,1.15],[-29,-66,1.6],
  [-8,-65,1.0],[.5,-68,1.42],[15.4,-66,1.95],[32,-64.7,1.12],
  [43,-55,1.45],[44,-38,1.9],[44.2,-26,1.0]
];

function rockGroup(builder,x,z,size,random,surfaceHeight) {
  const count=size>1.3?3:2;
  for(let i=0;i<count;i++){
    const s=i===0?size:size*(.29+random()*.30);
    const px=x+(i===0?0:(i===1?1:-1)*size*(1+random()*.45));
    const pz=z+(i===0?0:(random()-.5)*size*1.6);
    const color=stone[Math.floor(random()*stone.length)];
    lobedSolid(builder,px,surfaceHeight(px,pz)+s*.04,pz,s,s*.57,s*.76,tau*random(),5,[color,color,0x56604e],random);
  }
}

export function buildGrove(builder) {
  const random=randomSource(0x84e62b);
  const surfaceHeight=sculptBank(builder);
  for(const [x,z,height,spread] of trees)broadleaf(builder,x,z,height,spread,random,surfaceHeight);
  builder.surface?.('stone');
  for(const [x,z,size] of outcrops)rockGroup(builder,x,z,size,random,surfaceHeight);
}
