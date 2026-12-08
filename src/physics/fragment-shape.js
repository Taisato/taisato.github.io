import {FT} from '../../vendor/three.js';

const V=FT.Vector3;
const pointKey=p=>[p.x,p.y,p.z].map(v=>Math.round(v*100000)).join(',');
const tmp=new V(),tmp2=new V();
const centroid=(a,b,c)=>a.clone().add(b).add(c).multiplyScalar(1/3);
function signed(a,b,c,p){
  return tmp.crossVectors(tmp2.subVectors(b,a),c.clone().sub(a)).dot(p.clone().sub(a));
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
  if(!axes.some(other=>Math.abs(vec.dot(other))>.99997))axes.push(vec);
}
// Incremental convex hull in shard-local space. Coplanar triangulation edges
// do not create extra separating axes, particularly along torn cut faces.
function makeHull(polys){
  const coords=new Map();
  for(const poly of polys)for(const v of poly)coords.set(pointKey(v),v);
  let points=Array.from(coords.values());
  if(points.length<4)return null;
  // Keep the outside of intricate fracture surfaces economical to simulate.
  // The full-resolution triangle surface remains available for ball and boot hits.
  if(points.length>32){
    const keep=new Set();
    for(const dir of directions){
      let extreme=points[0],value=-Infinity;
      for(const p of points){const d=p.dot(dir);if(d>value){extreme=p;value=d;}}
      keep.add(extreme);
    }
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
  function face(i,j,k){
    const a=points[i],b=points[j],c=points[k],n=b.clone().sub(a).cross(tmp.subVectors(c,a)).normalize();
    if(tmp.subVectors(interior,a).dot(n)>0){[j,k]=[k,j];n.negate();}
    return {i,j,k,n,offset:n.dot(a)};
  }
  let faces=[face(p0,p1,p2),face(p0,p3,p1),face(p1,p3,p2),face(p2,p3,p0)];
  for(let u=0;u<points.length;u++){
    const horizon=new Map(),rest=[];
    for(const f of faces){
      if(f.n.dot(points[u])<=f.offset+1e-6){rest.push(f);continue;}
      for(const [a,b] of [[f.i,f.j],[f.j,f.k],[f.k,f.i]]){
        const key=Math.min(a,b)*points.length+Math.max(a,b);
        if(horizon.has(key))horizon.delete(key);else horizon.set(key,[a,b]);
      }
    }
    if(!horizon.size)continue;
    for(const [a,b] of horizon.values())rest.push(face(a,b,u));
    faces=rest;
  }
  const normals=[],edges=[],edgeMap=new Map(),used=new Set();
  for(const f of faces){
    addAxis(normals,f.n.clone());
    for(const [a,b] of [[f.i,f.j],[f.j,f.k],[f.k,f.i]]){
      used.add(a);const key=Math.min(a,b)*points.length+Math.max(a,b),last=edgeMap.get(key);
      if(last && Math.abs(last.dot(f.n))<.99997)addAxis(edges,points[a].clone().sub(points[b]));
      edgeMap.set(key,f.n);
    }
  }
  const local=Array.from(used,i=>points[i]);
  return {local,normals,edges,points:local.map(()=>new V()),worldNormals:normals.map(()=>new V()),
    worldEdges:edges.map(()=>new V()),min:new V(),max:new V(),center:new V()};
}
const directions=[];
for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++){
  if(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))===2)directions.push(new V(x,y,z).normalize());
}

export function buildFragmentShape(piece,vertices,kind,across){
  const verts=[],faces=[],owners=new Map(),indices=[],areas=[];
  const massCenter=new V();let total=0;
  for(let i=0;i<vertices.length;i+=3){
    const ids=[];
    for(let j=0;j<3;j++){
      const p=new V().fromArray(vertices[i+j]),key=pointKey(p);let id=owners.get(key);
      if(id===undefined){id=verts.length;owners.set(key,id);verts.push(p);}
      ids.push(id);
    }
    const [a,b,c]=ids.map(id=>verts[id]),area=tmp.crossVectors(tmp2.subVectors(b,a),c.clone().sub(a)).length()*.5;
    if(area<=1e-11)continue;
    total+=area;massCenter.addScaledVector(centroid(a,b,c),area);areas.push(area);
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
    const g=[a,b,c],sum=tmp.copy(a).add(b).add(c),f=areas[i]*linear/12;
    for(const [j,l,r] of [[0,'x','x'],[1,'y','y'],[2,'z','z'],[3,'x','y'],[4,'x','z'],[5,'y','z']])
      second[j]+=f*(sum[l]*sum[r]+g.reduce((s,v)=>s+v[l]*v[r],0));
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
  piece.worldMin=new V();piece.worldMax=new V();
  piece.radius=Math.sqrt(verts.reduce((r,p)=>Math.max(r,p.lengthSq()),0));
  piece.boundMinY=min;piece.boundMaxY=max;
  return true;
}

export function poseFragment(p){
  p.worldMin.set(Infinity,Infinity,Infinity);p.worldMax.set(-Infinity,-Infinity,-Infinity);
  for(const h of p.hulls){
    h.min.set(Infinity,Infinity,Infinity);h.max.set(-Infinity,-Infinity,-Infinity);
    for(let i=0;i<h.local.length;i++){
      const w=h.points[i].copy(h.local[i]).applyQuaternion(p.q).add(p.position);
      h.min.min(w);h.max.max(w);
    }
    for(let i=0;i<h.normals.length;i++)h.worldNormals[i].copy(h.normals[i]).applyQuaternion(p.q);
    for(let i=0;i<h.edges.length;i++)h.worldEdges[i].copy(h.edges[i]).applyQuaternion(p.q);
    h.center.addVectors(h.min,h.max).multiplyScalar(.5);
    p.worldMin.min(h.min);p.worldMax.max(h.max);
  }
}
