import { FT } from '../../vendor/three.js';

const PARTS=['body','head','armL','armR','legL','legR'];
const CUT_PARENT={head:'torso',armL:'torso',armR:'torso',legL:'pelvis',legR:'pelvis'};
const axes=[];
for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)if(x||y||z)axes.push([x,y,z]);

// Keep extremal points per bone so a flexed elbow or bent knee can support
// the piece. Their indices stay valid through every animated pose.
function groundCandidates(position,vertices,skinIndex,skinWeight) {
  const parts=new Map();
  const length=vertices?vertices.length:position.count;
  for(let i=0;i<length;i++){
    const v=vertices?vertices[i]:i;
    const bone=skinIndex?(skinWeight.getX(v)>=.5?skinIndex.getX(v):skinIndex.getY(v)):0;
    let p=parts.get(bone);
    if(!p){p={dots:axes.map(()=>-Infinity),ids:[]};parts.set(bone,p);}
    const x=position.getX(v),y=position.getY(v),z=position.getZ(v);
    for(let j=0;j<axes.length;j++){
      const axis=axes[j],d=x*axis[0]+y*axis[1]+z*axis[2];
      if(d>p.dots[j]){p.dots[j]=d;p.ids[j]=i;}
    }
  }
  return [...new Set([...parts.values()].flatMap(p=>p.ids))];
}

function localTopology(geometry,indices) {
  const vertices=Uint16Array.from(new Set(indices)),map=new Uint16Array(geometry.attributes.position.count);
  for(let i=0;i<vertices.length;i++)map[vertices[i]]=i;
  return {vertices,localIndices:Uint16Array.from(indices,v=>map[v])};
}

function bonePart(name) {
  if(name==='head')return 1;
  if(name==='torso'||name==='pelvis')return 0;
  const right=name.endsWith('R')?1:0;
  return (/^(upperArm|forearm|hand|elbow)/.test(name)?2:4)+right;
}

// Partition the authored skin at its weight transitions. Both sides keep the
// exact same boundary edges even where the sleeve and shorts meet the body.
function splitKeeperSkin(visual) {
  const geometry=visual.body.geometry, attrs=geometry.attributes, original=geometry.index.array.slice();
  const count=attrs.position.count,bones=visual.bones.map(bone=>bonePart(bone.name));
  const joint=new Uint8Array(count),touches=new Uint8Array(count);
  for(let v=0;v<count;v++){
    joint[v]=bones[attrs.skinWeight.getX(v)>=.5?attrs.skinIndex.getX(v):attrs.skinIndex.getY(v)];
  }
  const lists=PARTS.map(()=>[]);
  for(let i=0;i<original.length;i+=3){
    const a=original[i],b=original[i+1],c=original[i+2];
    const part=joint[a]===joint[b]?joint[a]:joint[c];
    lists[part].push(a,b,c);
    const bit=1<<part;
    touches[a]|=bit;touches[b]|=bit;touches[c]|=bit;
  }
  const sections=lists.map((list,i)=>{
    const indices=new Uint16Array(list),section={name:PARTS[i],indices};
    if(!i)return section;
    const edges=new Map(),other=~(1<<i);
    for(let k=0;k<list.length;k+=3){
      for(let j=0;j<3;j++){
        const a=list[k+j],b=list[k+(j+1)%3];
        if(!(touches[a]&touches[b]&other))continue;
        const key=Math.min(a,b)*count+Math.max(a,b);
        if(edges.has(key))edges.delete(key);
        else edges.set(key,[a,b]);
      }
    }
    section.edges=[...edges.values()];
    section.topology=localTopology(geometry,indices);
    section.support=groundCandidates(attrs.position,section.topology.vertices,attrs.skinIndex,attrs.skinWeight);
    return section;
  });
  for(const gear of [...visual.hands,...visual.boots]){
    const g=gear.geometry;
    g.userData.contactHull=groundCandidates(g.attributes.position);
  }
  return {original,sections};
}

function capGeometry(visual,section) {
  const ring=[...new Set(section.edges.flat())],remap=new Map(ring.map((v,i)=>[v,i+1]));
  const n=ring.length+1,position=new FT.BufferAttribute(new Float32Array(3*n),3);
  const colors=new FT.BufferAttribute(new Float32Array(3*n),3);
  const skinIndex=new FT.BufferAttribute(new Uint16Array(4*n),4),skinWeight=new FT.BufferAttribute(new Float32Array(4*n),4);
  const attrs=visual.body.geometry.attributes,center=new FT.Vector3(),point=new FT.Vector3(),color=new FT.Color();
  for(let k=0;k<ring.length;k++){
    const i=k+1,v=ring[k];
    point.fromBufferAttribute(attrs.position,v);
    position.setXYZ(i,point.x,point.y,point.z);center.add(point);
    skinIndex.copyAt(i,attrs.skinIndex,v);skinWeight.copyAt(i,attrs.skinWeight,v);
    color.setHex(v%7===0?0x912932:v%5===0?0x60101c:0x791b28);
    colors.setXYZ(i,color.r,color.g,color.b);
  }
  center.divideScalar(ring.length);
  position.setXYZ(0,center.x,center.y,center.z);
  const anchor=visual.bones.indexOf(visual.bone[CUT_PARENT[section.name]]);
  skinIndex.setX(0,anchor);skinWeight.setX(0,1);
  color.setHex(0x3d070e);colors.setXYZ(0,color.r,color.g,color.b);
  const cap=new FT.BufferGeometry();
  cap.setAttribute('position',position);cap.setAttribute('color',colors);
  cap.setAttribute('skinIndex',skinIndex);cap.setAttribute('skinWeight',skinWeight);
  cap.setIndex(section.edges.flatMap(([a,b])=>[0,remap.get(a),remap.get(b)]));
  cap.computeVertexNormals();
  return {cap,center,anchor};
}

// Freeze only the struck section into its actual posed shape. The ordinary
// keeper keeps a single skinned draw call and its original texture and UVs.
function bakeSection(mesh,topology,origin,palette) {
  const attrs=mesh.geometry.attributes;
  const {vertices,localIndices}=topology;
  const position=new FT.BufferAttribute(new Float32Array(vertices.length*3),3);
  const normal=new FT.BufferAttribute(new Float32Array(vertices.length*3),3);
  const uv=attrs.uv&&new FT.BufferAttribute(new Float32Array(vertices.length*2),2);
  const colors=attrs.color&&new FT.BufferAttribute(new Float32Array(vertices.length*3),3);
  const p=new FT.Vector3(),q=new FT.Vector3(),n=new FT.Vector3(),m=new FT.Vector3();
  for(let k=0;k<vertices.length;k++){
    const v=vertices[k],w=attrs.skinWeight.getY(v);
    const first=palette[attrs.skinIndex.getX(v)],second=palette[attrs.skinIndex.getY(v)];
    p.fromBufferAttribute(attrs.position,v);q.copy(p);p.applyMatrix4(first);
    n.fromBufferAttribute(attrs.normal,v);m.copy(n);n.transformDirection(first);
    if(w){p.lerp(q.applyMatrix4(second),w);n.lerp(m.transformDirection(second),w).normalize();}
    p.sub(origin);
    position.setXYZ(k,p.x,p.y,p.z);
    normal.setXYZ(k,n.x,n.y,n.z);
    if(uv)uv.copyAt(k,attrs.uv,v);
    if(colors)colors.copyAt(k,attrs.color,v);
  }
  const geometry=new FT.BufferGeometry();
  geometry.setAttribute('position',position);geometry.setAttribute('normal',normal);
  if(uv)geometry.setAttribute('uv',uv);
  if(colors)geometry.setAttribute('color',colors);
  geometry.setIndex(new FT.BufferAttribute(localIndices,1));
  geometry.computeBoundingSphere();
  return geometry;
}

function cutKeeperPiece(visual,section,material) {
  const {cap,center,anchor}=capGeometry(visual,section);
  const stump=new FT.SkinnedMesh(cap,material);
  stump.name=section.name+' cut surface';stump.frustumCulled=false;
  visual.root.add(stump);stump.bind(visual.skeleton,visual.body.bindMatrix);stump.updateMatrixWorld();
  const joint=center.applyMatrix4(visual.body.bindMatrix).applyMatrix4(visual.skeleton.boneInverses[anchor]);
  const seam=joint.clone().applyMatrix4(visual.bones[anchor].matrixWorld);
  const name=section.name,side=name.endsWith('R')?1:0;
  const tip=name==='head'?'head':(name.startsWith('arm')?'hand':'ankle')+(side?'R':'L');
  const origin=seam.clone().lerp(visual.landmarks[tip],name==='head'?.85:.54);
  const object=new FT.Group();object.name='Detached keeper '+name;
  // The skin has two bone weights per vertex and a uniformly scaled root.
  // Cache the world transforms once per hit rather than rebuilding per vertex.
  const palette=visual.bones.map((bone,i)=>new FT.Matrix4().multiplyMatrices(bone.matrixWorld,
    visual.skeleton.boneInverses[i]).multiply(visual.body.bindMatrix));
  const skin=new FT.Mesh(bakeSection(visual.body,section.topology,origin,palette),visual.material);
  skin.geometry.userData.contactHull=section.support;
  const end=new FT.Mesh(bakeSection(stump,localTopology(cap,cap.index.array),origin,palette),material);
  object.add(skin,end);
  let gear=null;
  if(name!=='head'){
    gear=(name.startsWith('arm')?visual.hands:visual.boots)[side];
    const copy=new FT.Mesh(gear.geometry,gear.material);copy.name=gear.name;
    gear.matrixWorld.decompose(copy.position,copy.quaternion,copy.scale);copy.position.sub(origin);
    object.add(copy);gear.visible=false;
  }
  object.position.copy(origin);visual.root.parent.add(object);object.updateMatrixWorld(true);
  return {object,stump,gear,joint,bone:visual.bones[anchor],offset:seam.sub(origin),origin,
    dispose(){
      stump.removeFromParent();object.removeFromParent();
      cap.dispose();skin.geometry.dispose();end.geometry.dispose();
      if(gear)gear.visible=true;
    }};
}

export {splitKeeperSkin,cutKeeperPiece};
