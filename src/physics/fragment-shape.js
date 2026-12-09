import {FT} from '../../vendor/three.js';

const V=FT.Vector3;
// Weld to the original 10-micron tolerance. Relative quantized coordinates
// of a seat fragment almost always fit in a JS integer (18 + 17 + 18 bits).
function pointKeys(x,y,z){
  const ox=Math.round(x*1e5),oy=Math.round(y*1e5),oz=Math.round(z*1e5);
  return (x,y,z)=>{
    const a=Math.round(x*1e5)-ox+131072,b=Math.round(y*1e5)-oy+65536,c=Math.round(z*1e5)-oz+131072;
    if(a>=0&&a<262144&&b>=0&&b<131072&&c>=0&&c<262144)return (a*131072+b)*262144+c;
    return a+','+b+','+c;
  };
}
const tmp=new V(),tmp2=new V(),tmp3=new V();
function signed(a,b,c,p){
  return tmp.crossVectors(tmp2.subVectors(b,a),tmp3.subVectors(c,a)).dot(tmp2.subVectors(p,a));
}
function clip(poly,height,positive){
  const out=[];
  let a=poly.at(-1),av=height(a);
  for(const b of poly){
    const bv=height(b);
    if((av<0)!==(bv<0))out.push(a.clone().lerp(b,av/(av-bv)));
    if(positive?bv>=0:bv<=0)out.push(b);
    a=b;av=bv;
  }
  return out;
}
function bisect(polygons,distance){
  const halves=[[],[]];
  for(const poly of polygons){
    for(let i=0;i<2;i++){
      const p=clip(poly,distance,i===1);
      if(p.length>=3)halves[i].push(p);
    }
  }
  return halves.filter(p=>p.length>0);
}
function addAxis(axes,vec){
  if(vec.lengthSq()<1e-14)return;
  vec.normalize();
  for(const other of axes)if(Math.abs(vec.dot(other))>.99997)return;
  axes.push(vec.clone());
}
// A hull uses at most the 98 directional extrema below. These lists are
// construction scratch only; each finished fragment owns its axes and points.
const hullFaces=[],faceLists=[[],[]],horizon=[];
const horizonSlots=new Uint16Array(98*98),firstEdge=new Uint32Array(98*98);
const extremePoints=new Uint32Array(98);
// Incremental convex hull in shard-local space. Coplanar triangulation edges
// do not create extra separating axes, particularly along torn cut faces.
function makeHull(polys){
  const coords=new Map(),first=polys[0][0],key=pointKeys(first.x,first.y,first.z);
  for(const poly of polys)for(const v of poly)coords.set(key(v.x,v.y,v.z),v);
  let points=Array.from(coords.values());
  if(points.length<4)return null;
  // Keep the outside of intricate fracture surfaces economical to simulate.
  // The full-resolution triangle surface remains available for ball and boot hits.
  if(points.length>32){
    // Opposite directions have the same dot products with the sign reversed.
    // Find both extrema together; retain the original direction/tie order.
    for(let j=0;j<directions.length/2;j++){
      const {x,y,z}=directions[j];let lo=Infinity,hi=-Infinity,min=0,max=0;
      for(let i=0;i<points.length;i++){
        const p=points[i],d=p.x*x+p.y*y+p.z*z;
        if(d>hi){hi=d;max=i;}
        if(d<lo){lo=d;min=i;}
      }
      extremePoints[j]=max;extremePoints[directions.length-1-j]=min;
    }
    const keep=new Set();for(const i of extremePoints)keep.add(points[i]);
    points=Array.from(keep);
  }
  const p0=0;
  let p1=-1,p2=-1,p3=-1,dist=0;
  for(let i=1;i<points.length;i++){
    const d=points[i].distanceToSquared(points[0]);if(d>dist){dist=d;p1=i;}
  }
  if(p1<0)return null;
  const ab=points[p1].clone().sub(points[p0]);dist=0;
  for(let i=0;i<points.length;i++){
    const d=tmp.crossVectors(ab,tmp2.subVectors(points[i],points[p0])).lengthSq();
    if(d>dist){dist=d;p2=i;}
  }
  if(dist<1e-14)return null;
  dist=0;
  for(let i=0;i<points.length;i++){
    const d=Math.abs(signed(points[p0],points[p1],points[p2],points[i]));if(d>dist){dist=d;p3=i;}
  }
  if(dist<1e-10)return null;
  const interior=points[p0].clone().add(points[p1]).add(points[p2]).add(points[p3]).multiplyScalar(.25);
  let faceCount=0;
  function face(i,j,k){
    const f=hullFaces[faceCount]??(hullFaces[faceCount]={n:new V()});
    faceCount++;
    const a=points[i],n=f.n.subVectors(points[j],a).cross(tmp.subVectors(points[k],a)).normalize();
    if(tmp.subVectors(interior,a).dot(n)>0){const t=j;j=k;k=t;n.negate();}
    f.i=i;f.j=j;f.k=k;f.offset=n.dot(a);
    return f;
  }
  const stride=points.length;
  function toggleEdge(a,b){
    const key=Math.min(a,b)*stride+Math.max(a,b);
    const slot=horizonSlots[key];
    if(slot){horizon[slot-1]=-1;horizonSlots[key]=0;}
    else{horizon.push(a*stride+b);horizonSlots[key]=horizon.length;}
  }
  let [faces,rest]=faceLists;
  faces.length=0;
  faces.push(face(p0,p1,p2),face(p0,p3,p1),face(p1,p3,p2),face(p2,p3,p0));
  for(let u=0;u<points.length;u++){
    horizon.length=0;rest.length=0;
    for(const f of faces){
      if(f.n.dot(points[u])<=f.offset+1e-6){rest.push(f);continue;}
      toggleEdge(f.i,f.j);toggleEdge(f.j,f.k);toggleEdge(f.k,f.i);
    }
    const kept=rest.length;
    for(const edge of horizon)if(edge>=0){
      const a=Math.floor(edge/stride),b=edge%stride;
      horizonSlots[Math.min(a,b)*stride+Math.max(a,b)]=0;
      rest.push(face(a,b,u));
    }
    if(rest.length===kept)continue;
    const previous=faces;faces=rest;rest=previous;
  }
  const normals=[],edges=[],creases=[],used=new Set();
  firstEdge.fill(0,0,stride*stride);
  for(let i=0;i<faces.length;i++){
    const f=faces[i];
    addAxis(normals,tmp.copy(f.n));
    let a=f.i,b=f.j,opposite=f.k;
    for(let side=0;side<3;side++){
      used.add(a);const key=Math.min(a,b)*stride+Math.max(a,b),last=firstEdge[key]-1;
      if(last>=0){
        if(Math.abs(faces[Math.floor(last/stride)].n.dot(f.n))<.99997){
          addAxis(edges,tmp.subVectors(points[a],points[b]));
          creases.push([a,b,opposite,last%stride]);
        }
      }else firstEdge[key]=1+i*stride+opposite;
      const previous=a;a=b;b=opposite;opposite=previous;
    }
  }
  const local=Array.from(used,i=>points[i]),world=local.map(()=>new V());
  const lookup=new Map(Array.from(used,(i,j)=>[i,world[j]]));
  const worldCreases=creases.map(([a,b,c,d])=>({a:lookup.get(a),b:lookup.get(b),c:lookup.get(c),d:lookup.get(d),
    dir:new V(),in1:new V(),in2:new V()}));
  const spans=normals.map(n=>{
    let lo=Infinity,hi=-Infinity;
    for(const p of local){const u=n.dot(p);lo=Math.min(lo,u);hi=Math.max(hi,u);}
    return [lo,hi];
  });
  return {local,normals,edges,worldCreases,spans,worldSpans:spans.map(()=>[0,0]),points:world,worldNormals:normals.map(()=>new V()),
    worldEdges:edges.map(()=>new V()),min:new V(),max:new V(),center:new V()};
}
const directions=[];
for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++){
  if(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))===2)directions.push(new V(x,y,z).normalize());
}

export function buildFragmentShape(piece,vertices,kind,across){
  if(!vertices.length)return false;
  const verts=[],faces=[],owners=new Map(),indices=[],areas=[];
  const first=vertices[0],key=pointKeys(first[0],first[1],first[2]);
  const massCenter=new V();let total=0;
  for(let i=0;i<vertices.length;i+=3){
    const ids=[];
    for(let j=0;j<3;j++){
      const p=vertices[i+j],k=key(p[0],p[1],p[2]);let id=owners.get(k);
      if(id===undefined){id=verts.length;owners.set(k,id);verts.push(new V(p[0],p[1],p[2]));}
      ids.push(id);
    }
    const a=verts[ids[0]],b=verts[ids[1]],c=verts[ids[2]],area=tmp.crossVectors(tmp2.subVectors(b,a),tmp3.subVectors(c,a)).length()*.5;
    if(area<=1e-11)continue;
    total+=area;massCenter.addScaledVector(tmp.copy(a).add(b).add(c).multiplyScalar(1/3),area);areas.push(area);
    indices.push(ids);faces.push([a,b,c]);
  }
  if(!total)return false;
  massCenter.divideScalar(total);piece.center.copy(massCenter);
  verts.forEach(v=>v.sub(massCenter));
  // Exact lamina second moments for uniform surface density. A hollow seat
  // back and a long solid plank then have different off-axis inertia.
  const mass=Math.max(.035,total*({plastic:2.55,wood:12.0,metal:4.7}[kind]??2.55));
  const linear=mass/total;const second=[0,0,0,0,0,0];
  faces.forEach(([a,b,c],i)=>{
    const s=tmp.copy(a).add(b).add(c),f=areas[i]*linear/12;
    second[0]+=f*(s.x*s.x+(a.x*a.x+b.x*b.x+c.x*c.x));
    second[1]+=f*(s.y*s.y+(a.y*a.y+b.y*b.y+c.y*c.y));
    second[2]+=f*(s.z*s.z+(a.z*a.z+b.z*b.z+c.z*c.z));
    second[3]+=f*(s.x*s.y+(a.x*a.y+b.x*b.y+c.x*c.y));
    second[4]+=f*(s.x*s.z+(a.x*a.z+b.x*b.z+c.x*c.z));
    second[5]+=f*(s.y*s.z+(a.y*a.z+b.y*b.z+c.y*c.z));
  });
  const [xx,yy,zz,xy,xz,yz]=second,eps=mass*.00008;
  const tensor=new FT.Matrix4().set(yy+zz+eps,-xy,-xz,0,-xy,xx+zz+eps,-yz,0,-xz,-yz,xx+yy+eps,0,0,0,0,1).invert();
  piece.inverseInertia=tensor;piece.invMass=1/mass;
  piece.localVerts=verts;piece.faceIds=indices;piece.kind=kind;
  let panels=[faces];
  const min=Math.min(...verts.map(v=>v.y)),max=Math.max(...verts.map(v=>v.y));
  if(kind==='plastic'&&max-min>.16){
    const bend=min+Math.min(.13,(max-min)*.26);
    panels=bisect(faces,v=>v.y-bend);
  }
  // Separate disconnected bench slats and keep the moulding's elbow and
  // missing shoulder out of the occupied volume.
  const clusters=[];
  for(const polys of panels){
    const dir=kind==='plastic'?new V(...across):new V(-across[2],0,across[0]);
    let lo=Infinity,hi=-Infinity;
    for(const poly of polys)for(const v of poly){const s=v.dot(dir);lo=Math.min(lo,s);hi=Math.max(hi,s);}
    const width=hi-lo;
    if(kind==='plastic'){
      const banks=width>.19?bisect(polys,v=>v.dot(dir)-(lo+hi)*.5):[polys];
      clusters.push(...banks);
    }else{
      const intervals=polys.map(poly=>{
        const d=poly.map(v=>v.dot(dir));return [Math.min(...d),Math.max(...d),poly];
      }).sort((a,b)=>a[0]-b[0]);
      let bank=[],right=-Infinity;
      for(const [l,r,poly] of intervals){
        if(l>right+.002 && bank.length){clusters.push(bank);bank=[];}
        bank.push(poly);right=Math.max(r,right);
      }
      if(bank.length)clusters.push(bank);
    }
  }
  piece.hulls=clusters.map(makeHull).filter(Boolean);
  if(!piece.hulls.length)return false;
  piece.worldMin=new V();piece.worldMax=new V();piece.poseAt=new V();
  piece.radius=Math.sqrt(verts.reduce((r,p)=>Math.max(r,p.lengthSq()),0));
  piece.boundMinY=min;piece.boundMaxY=max;
  return true;
}

export function poseFragment(p){
  p.poseAt.copy(p.position);
  p.worldMin.set(Infinity,Infinity,Infinity);p.worldMax.set(-Infinity,-Infinity,-Infinity);
  for(const h of p.hulls){
    h.min.set(Infinity,Infinity,Infinity);h.max.set(-Infinity,-Infinity,-Infinity);
    for(let i=0;i<h.local.length;i++){
      const w=h.points[i].copy(h.local[i]).applyQuaternion(p.q).add(p.position);
      h.min.min(w);h.max.max(w);
    }
    for(let i=0;i<h.normals.length;i++){
      const offset=h.worldNormals[i].copy(h.normals[i]).applyQuaternion(p.q).dot(p.position);
      h.worldSpans[i][0]=h.spans[i][0]+offset;h.worldSpans[i][1]=h.spans[i][1]+offset;
    }
    for(const e of h.worldCreases){
      e.dir.subVectors(e.b,e.a).normalize();
      e.in1.subVectors(e.c,e.a);e.in2.subVectors(e.d,e.a);
    }
    for(let i=0;i<h.edges.length;i++)h.worldEdges[i].copy(h.edges[i]).applyQuaternion(p.q);
    h.center.addVectors(h.min,h.max).multiplyScalar(.5);
    p.worldMin.min(h.min);p.worldMax.max(h.max);
  }
}

const correction=new V();
// The contact solver corrects position after the hulls have been rotated for
// this substep. Their orientation and separating axes are still current.
export function translateFragmentPose(p){
  correction.subVectors(p.position,p.poseAt);
  if(correction.x===0&&correction.y===0&&correction.z===0)return;
  for(const h of p.hulls){
    for(const v of h.points)v.add(correction);
    for(let i=0;i<h.worldSpans.length;i++){
      const shift=h.worldNormals[i].dot(correction);
      h.worldSpans[i][0]+=shift;h.worldSpans[i][1]+=shift;
    }
    h.min.add(correction);h.max.add(correction);h.center.add(correction);
  }
  p.worldMin.add(correction);p.worldMax.add(correction);p.poseAt.copy(p.position);
}
