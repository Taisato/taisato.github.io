import {FT} from '../../vendor/three.js';

const V=()=>new FT.Vector3(), pigment=new Map();
function colour(hex){
  if(!pigment.has(hex))pigment.set(hex,new FT.Color(hex));
  return pigment.get(hex);
}
class Faces {
  constructor(anchors=null){this.p=[];this.c=[];this.anchors=anchors;this.vertices=anchors?[]:null;}
  tri(a,b,c,ca,cb=ca,cc=ca){
    for(const [v,h] of [[a,ca],[b,cb],[c,cc]]){
      this.p.push(v.x,v.y,v.z);const rgb=colour(h);this.c.push(rgb.r,rgb.g,rgb.b);
      if(this.anchors)this.vertices.push(this.anchors.get(v));
    }
  }
  mesh(material,name){
    const g=new FT.BufferGeometry();
    g.setAttribute('position',new FT.BufferAttribute(new Float32Array(this.p),3));
    g.setAttribute('color',new FT.BufferAttribute(new Float32Array(this.c),3));
    g.computeVertexNormals();g.computeBoundingSphere();
    const m=this.anchors?new FT.SkinnedMesh(g,material):new FT.Mesh(g,material);m.name=name;return m;
  }
}

// Work on the keeper's authored surface in its bind pose. The anchor supplies
// the inverse transform from the struck bone's current world pose.
function entryPoint(position,indices,start,direction){
  const a=V(),ab=V(),ac=V(),h=V(),s=V(),q=V();let near=Infinity;
  for(let i=0;i<indices.length;i+=3){
    a.fromBufferAttribute(position,indices[i]);ab.fromBufferAttribute(position,indices[i+1]).sub(a);ac.fromBufferAttribute(position,indices[i+2]).sub(a);
    h.crossVectors(direction,ac);const det=ab.dot(h);
    if(Math.abs(det)<1e-9)continue;
    s.subVectors(start,a);const u=s.dot(h)/det;
    if(u<0||u>1)continue;
    q.crossVectors(s,ab);const v=direction.dot(q)/det;
    if(v<0||u+v>1)continue;
    const d=ac.dot(q)/det;if(d>=0&&d<near)near=d;
  }
  return near<.85?start.clone().addScaledVector(direction,near):null;
}

// Across a bent knee or shoulder the collision capsule and the visible skin
// can rotate about different joints. Pick the patch on the posed outer skin,
// then use its original vertex and weights to follow it through the next pose.
function bruiseContact(visual,vertices,point,normal,bindNormal){
  const {position,normal:normals,skinIndex,skinWeight}=visual.body.geometry.attributes;
  const pose=visual.bones.map((bone,i)=>new FT.Matrix4().multiplyMatrices(
    bone.matrixWorld,visual.skeleton.boneInverses[i]).multiply(visual.body.bindMatrix));
  const inverse=new FT.Matrix4();
  const outward=pose.map(matrix=>normal.clone().transformDirection(inverse.copy(matrix).invert()));
  const rest=V(),a=V(),b=V(),n=V();
  let best=Infinity,found=-1;
  for(const v of vertices){
    const first=skinIndex.getX(v),second=skinIndex.getY(v),w=skinWeight.getY(v);
    rest.fromBufferAttribute(position,v);
    a.copy(rest).applyMatrix4(pose[first]);
    if(w)a.lerp(b.copy(rest).applyMatrix4(pose[second]),w);
    a.sub(point);
    const distance=a.lengthSq(),depth=a.dot(normal);
    if(distance>.14**2)continue;
    // Allow for the gap between the capsule and the cloth along the hit
    // normal; favour a vertex directly under the strike.
    const score=distance-.75*depth*depth;
    if(score>=best)continue;
    n.copy(outward[first]).lerp(outward[second],w).normalize();
    if(b.fromBufferAttribute(normals,v).dot(n)<.22)continue;
    bindNormal.copy(n);found=v;best=score;
  }
  return found;
}
function surfaceFrame(visual,section,boneIndex,point,normal,velocity,kind,ballCenter){
  const bindToBone=new FT.Matrix4().multiplyMatrices(visual.skeleton.boneInverses[boneIndex],visual.body.bindMatrix);
  const toBind=new FT.Matrix4().multiplyMatrices(visual.bones[boneIndex].matrixWorld,bindToBone).invert();
  const contact=point.clone().applyMatrix4(toBind),n=normal.clone().transformDirection(toBind);
  const vec=velocity.clone().transformDirection(toBind);
  const {position,normal:normals}=visual.body.geometry.attributes;
  const pool=section.topology?.vertices??section.indices;
  const p=V(),localN=V();let best=Infinity,found=-1;
  if(kind==='mark'||kind==='faint'){
    found=bruiseContact(visual,pool,point,normal,n);
  }else{
    for(const v of pool){
      p.fromBufferAttribute(position,v);
      const d=p.distanceToSquared(contact);
      if(d>=best||localN.fromBufferAttribute(normals,v).dot(n)<.22)continue;
      best=d;found=v;
    }
    if(best>.12)return null;
  }
  if(found<0)return null;
  let center=V().fromBufferAttribute(position,found);
  if(kind==='hole'){
    const start=ballCenter.clone().applyMatrix4(toBind).addScaledVector(vec,-.13);
    const entry=entryPoint(position,section.indices,start,vec);
    if(entry)center=entry;
  }
  const z=kind==='hole'?vec.clone().negate():localN.fromBufferAttribute(normals,found).lerp(n,.23).normalize();
  const x=V();
  if(kind==='trace')x.copy(vec).addScaledVector(z,-vec.dot(z));
  if(x.lengthSq()<.003)x.set(0,1,0).cross(z);
  if(x.lengthSq()<.003)x.set(1,0,0).cross(z);
  x.normalize();
  const y=V().crossVectors(z,x).normalize();
  const frame=new FT.Matrix4().makeBasis(x,y,z).setPosition(center);
  return {frame,center,x,y,z,bindToBone,found};
}

function selectFaces(visual,section,frame,rx,ry,kind,seed,alreadyCut){
  const {position}=visual.body.geometry.attributes,{indices}=section,{x,y,z,center}=frame;
  const p=position.array,selected=[],projected=new Map(),inverse=frame.frame.clone().invert();
  const through=kind==='hole',decal=kind==='mark'||kind==='trace';
  for(let i=0;i<indices.length;i+=3){
    if(alreadyCut?.has(i/3))continue;
    const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
    const px=(p[a]+p[b]+p[c])/3-center.x,py=(p[a+1]+p[b+1]+p[c+1])/3-center.y,pz=(p[a+2]+p[b+2]+p[c+2])/3-center.z;
    const d=px*z.x+py*z.y+pz*z.z;
    if(d>(through?.10:.04)||(!through&&d<-(decal?.039:.050))||(through&&d<-.52))continue;
    const u=(px*x.x+py*x.y+pz*x.z)/rx,v=(px*y.x+py*y.y+pz*y.z)/ry;
    const r=u*u+v*v;
    if(r>(decal?2.55:1.36))continue;
    if(!decal){
      const angle=Math.atan2(v,u),rim=1+.065*Math.sin(angle*5+seed)+.035*Math.sin(angle*9-seed);
      if(r>rim*rim)continue;
    }
    selected.push(i/3);
    for(let j=0;j<3;j++){
      const vertex=indices[i+j];
      if(!projected.has(vertex))projected.set(vertex,V().fromBufferAttribute(position,vertex).applyMatrix4(inverse));
    }
  }
  return {selected,projected};
}

function markMask(trace){
  const n=96,data=new Uint8Array(n*n*4);
  const mix=(a,b,t)=>a+(b-a)*Math.min(1,Math.max(0,t));
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i+.5)/n*2-1,y=(j+.5)/n*2-1,angle=Math.atan2(y,x);
    const noise=Math.sin(i*173.7+j*67.4)*43758.5453,grain=noise-Math.floor(noise);
    const f=Math.sin(6*x+3*y+.6)*.045+Math.sin(9*y-3*x)*.043+(grain-.5)*.065;
    const r=Math.hypot(x,y*(1+.13*Math.sin(x*7)))+f;
    // Leave a genuinely transparent margin so UV clamping on large skin
    // triangles cannot stretch the last texel into a visible line.
    const border=Math.min(1,Math.max(0,(.92-Math.max(Math.abs(x),Math.abs(y)))*13));
    const inward=Math.min(1,Math.max(0,1-r));
    const feather=Math.min(1,inward*1.45);
    const opacity=border*(trace?Math.min(1,inward*5.3):feather*feather*(3-2*feather));
    let striae=0;
    if(trace)for(let line=0;line<4;line++){
      const mid=(line-1.6)*.24+.061*Math.sin(4*x+.66*line)+.045*x*x*(line-1);
      const span=Math.max(0,1-((x-.085*Math.cos(3*line))/(.66+.11*Math.sin(2+line)))**2);
      const across=(y-mid)/(.023+.012*span);
      striae=Math.max(striae,span*Math.exp(-across*across));
    }
    const edge=Math.exp(-((r-.58)**2)/.018);
    const mottling=.50+.24*Math.sin(4*x+2*y+.6)*Math.cos(6*y-1.2)+.14*edge;
    const bright=trace?(.45+.55*striae):mottling;
    const k=4*(j*n+i);
    data[k]=mix(trace?71:132,trace?188:194,bright)+14*(grain-.5);
    data[k+1]=mix(trace?12:60,trace?44:110,bright);
    data[k+2]=trace?mix(25,37,bright):mix(87,147,bright)*(.81+.19*inward);
    data[k+3]=255*opacity*(trace?.53+.47*striae:.95);
  }
  const tex=new FT.DataTexture(data,n,n);tex.colorSpace=FT.SRGBColorSpace;
  tex.magFilter=FT.LinearFilter;tex.minFilter=1008;tex.generateMipmaps=true;tex.needsUpdate=true;
  return tex;
}

// The UVs describe the impact in the bind pose. Its vertices, normals and
// weights come from the underlying skin, including smoothing bones at joints.
function bindAttributes(mesh,source,vertices,names){
  const g=mesh.geometry;
  for(const name of names){
    const src=source.geometry.getAttribute(name);
    let dst=g.getAttribute(name);
    if(!dst){
      dst=new FT.BufferAttribute(new src.array.constructor(vertices.length*src.itemSize),src.itemSize);
      g.setAttribute(name,dst);
    }
    for(let i=0;i<vertices.length;i++)dst.copyAt(i,src,vertices[i]);
    dst.needsUpdate=true;
  }
  mesh.bind(source.skeleton,source.bindMatrix);
  mesh.frustumCulled=false;
}
function bindMark(mesh,source,vertices){
  bindAttributes(mesh,source,vertices,['position','normal','skinIndex','skinWeight']);
}

// Bake the recess into the same release pose as the detached skin. The loose
// chain has its own joint weights, including half-angle knee and elbow bones.
function releaseChip(chip,visual,looseSkin,localVertices,origin){
  const {mesh}=chip,g=mesh.geometry,positions=g.attributes.position;
  const {skinIndex,skinWeight}=g.attributes;
  const palette=visual.bones.map((b,i)=>new FT.Matrix4().multiplyMatrices(b.matrixWorld,
    visual.skeleton.boneInverses[i]).multiply(visual.body.bindMatrix));
  const p=V(),q=V();
  for(let i=0;i<positions.count;i++){
    p.fromBufferAttribute(positions,i);q.copy(p);
    p.applyMatrix4(palette[skinIndex.getX(i)]);
    if(skinWeight.getY(i))p.lerp(q.applyMatrix4(palette[skinIndex.getY(i)]),skinWeight.getY(i));
    p.sub(origin);positions.setXYZ(i,p.x,p.y,p.z);
  }
  positions.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();
  bindAttributes(mesh,looseSkin,localVertices,['skinIndex','skinWeight']);
}
function markMesh(section,data,rx,ry,mat,body){
  const uv=[],index=[],colours=[];
  const atlasUV=body.geometry.attributes.uv;
  const id=new Map();
  for(const t of data.selected)for(let j=0;j<3;j++){
    const v=section.indices[t*3+j];
    if(!id.has(v)){
      const a=data.projected.get(v);id.set(v,id.size);
      uv.push(.5+.5*a.x/rx,.5+.5*a.y/ry);
      if(mat.vertexColors){
        // Match the underlying atlas island. Skin takes a deep violet-red
        // bruise; black kit needs a lighter, desaturated impact mark.
        const tile=Math.floor(atlasUV.getX(v)*4)+4*Math.floor((1-atlasUV.getY(v))*4);
        if(tile===6||tile===8||tile===15)colours.push(.44,.17,.42);
        else colours.push(1,1,1);
      }
    }
    index.push(id.get(v));
  }
  const geo=new FT.BufferGeometry();
  geo.setAttribute('uv',new FT.BufferAttribute(new Float32Array(uv),2));geo.setIndex(index);
  if(colours.length)geo.setAttribute('color',new FT.BufferAttribute(new Float32Array(colours),3));
  const mesh=new FT.SkinnedMesh(geo,mat),vertices=Uint16Array.from(id.keys());
  mesh.name='Surface impact';mesh.renderOrder=1;bindMark(mesh,body,vertices);
  return {mesh,vertices};
}

function fragmentMesh(section,data,rx,ry,mat,bodyHeight){
  const faces=new Faces(),edges=new Map(),back=new Map(),{projected}=data;
  const skin=section.name==='head'||section.name.startsWith('arm')||(section.name.startsWith('leg')&&bodyHeight>.48);
  const outer=skin?0x927e74:0x242327;
  const radius=p=>Math.hypot((p.x/rx+.14)/.56,(p.y/ry-.10)/.65);
  for(const t of data.selected){
    const ids=[section.indices[t*3],section.indices[t*3+1],section.indices[t*3+2]],p=ids.map(id=>projected.get(id));
    if(radius(V().copy(p[0]).add(p[1]).add(p[2]).divideScalar(3))>1)continue;
    for(let j=0;j<3;j++){
      const id=ids[j],next=ids[(j+1)%3],edge=Math.min(id,next)*65536+Math.max(id,next);
      if(edges.has(edge))edges.delete(edge);else edges.set(edge,[id,next]);
      if(!back.has(id)){
        const q=p[j].clone(),taper=Math.max(0,1-radius(q)**2);
        q.x-=.002;q.z-=.004+.014*taper;back.set(id,q);
      }
    }
    faces.tri(...p,outer);faces.tri(back.get(ids[2]),back.get(ids[1]),back.get(ids[0]),0x69313b);
  }
  for(const [a,b] of edges.values()){
    faces.tri(projected.get(a),projected.get(b),back.get(b),0x79414a);faces.tri(projected.get(a),back.get(b),back.get(a),0x642d39);
  }
  return faces.p.length?faces.mesh(mat,'Impact fragment'):null;
}
function cutSurface(section,data,rx,ry,kind,mat,frame,body){
  const edges=new Map(),hole=kind==='hole',{projected}=data;
  const anchors=hole?null:new Map(),faces=new Faces(anchors);
  let deepest=0;
  for(const p of projected.values())deepest=Math.min(deepest,p.z);
  const depth=hole?Math.max(.115,-deepest):.038;
  const floorZ=hole?-depth*.52:Math.min(-.035,deepest-.016);
  const floor=new Map(),floorColours=new Map(),exterior=0x52222d;
  // Bend the actual removed patch into an uneven blind recess. Each original
  // triangle retains its neighbours, keeping the base continuous at any angle.
  if(!hole)for(const [v,p] of projected){
    const u=p.x/rx,z=p.y/ry,r=Math.min(1,Math.hypot(u,z));
    const fold=Math.sin(4.8*u+1.9*z+.85*Math.sin(3.9*z));
    const shape=Math.sin(6.3*z-1.8*u)*.55+fold*.45;
    floor.set(v,new FT.Vector3(p.x*(.91+.03*Math.cos(2.8*z)),p.y*.94,
      p.z-.006-(1-r*r)*(.024+.008*shape)));
    anchors.set(p,v);anchors.set(floor.get(v),v);
    const lit=.5+.5*shape,h=((51+42*lit)|0)<<16|((14+12*lit)|0)<<8|((26+13*lit)|0);
    floorColours.set(v,h);
  }
  for(const t of data.selected){
    const [a,b,c]=[section.indices[t*3],section.indices[t*3+1],section.indices[t*3+2]];
    if(!hole){
      faces.tri(floor.get(a),floor.get(b),floor.get(c),floorColours.get(a),floorColours.get(b),floorColours.get(c));
    }
    for(const [s,e] of [[a,b],[b,c],[c,a]]){
      const k=Math.min(s,e)*65536+Math.max(s,e);
      if(edges.has(k))edges.delete(k);else edges.set(k,[s,e]);
    }
  }
  const ridge=(a,v,far)=>{
    const scale=.86+.04*Math.sin(v*5.23);
    return new FT.Vector3(a.x*scale,a.y*scale,a.z+(far?1:-1)*(.008+.008*(.5+.5*Math.sin(v*3.1))));
  };
  const deep=(a,v)=>new FT.Vector3(a.x*(hole?.82:.54),a.y*(hole?.83:.55),floorZ+.002*Math.sin(v*2.61));
  for(const [va,vb] of edges.values()){
    const a=projected.get(va),b=projected.get(vb);
    const back=hole&&(a.z+b.z)*.5<floorZ;
    const ra=ridge(a,va,back),rb=ridge(b,vb,back),da=hole?deep(a,va):floor.get(va),db=hole?deep(b,vb):floor.get(vb);
    const rim=0x783742,shade=hole?0x320e20:exterior;
    if(hole){
      faces.tri(a,b,rb,0x481f2a,0x481f2a,rim);faces.tri(a,rb,ra,0x481f2a,rim,rim);
      faces.tri(ra,rb,db,rim,rim,shade);faces.tri(ra,db,da,rim,shade,shade);
    }else{
      faces.tri(a,b,db,rim,rim,floorColours.get(vb));faces.tri(a,db,da,rim,floorColours.get(vb),floorColours.get(va));
    }
    // A handful of lifted fabric/skin edges cast their own silhouette.
    if(va%17===0&&!back){
      const tip=new FT.Vector3((a.x+b.x)*.47,(a.y+b.y)*.47-.006,(a.z+b.z)*.5+.007);
      if(anchors)anchors.set(tip,va);
      faces.tri(a,b,tip,0x652630,0x401d24,0x9b4343);
    }
  }
  function rimAt(u,v){
    let closest=null,distance=Infinity;
    for(const [id] of edges.values()){
      const p=projected.get(id),d=(p.x-rx*u)**2+(p.y-ry*v)**2+.40*p.z*p.z;
      if(p.z>floorZ&&d<distance){closest=p;distance=d;}
    }
    return closest?closest.clone():new FT.Vector3(rx*u,ry*v,0);
  }
  const lining=faces.mesh(mat,'Recessed impact lining');
  let chip=null;
  if(!hole){
    const vertices=Uint16Array.from(faces.vertices),g=lining.geometry;
    g.applyMatrix4(frame.frame);
    // An outer lip must share the exact position and weights of its neighbour
    // even when the cut crosses a joint or a UV seam.
    const pos=g.attributes.position,skin=body.geometry.attributes.position,p=V(),q=V();
    for(let i=0;i<vertices.length;i++){
      if(p.fromBufferAttribute(pos,i).distanceToSquared(q.fromBufferAttribute(skin,vertices[i]))<1e-12)pos.copyAt(i,skin,vertices[i]);
    }
    bindAttributes(lining,body,vertices,['skinIndex','skinWeight']);
    lining.boundingSphere=g.boundingSphere;
    let anchor=0,nearest=Infinity;
    // The first triangles form the recessed floor. Sample its centre for
    // emission so the source follows the actual gouge through joint flexion.
    for(let i=0;i<data.selected.length*3;i++){
      const distance=p.fromBufferAttribute(pos,i).distanceToSquared(frame.center);
      if(distance<nearest){nearest=distance;anchor=i;}
    }
    chip={mesh:lining,vertices,anchor,bindToBone:frame.bindToBone};
  }
  return {lining,chip,fragment:hole?null:fragmentMesh(section,data,rx,ry,mat,frame.center.y),depth,rimAt};
}

export {surfaceFrame,selectFaces,markMask,markMesh,bindMark,cutSurface,releaseChip};
