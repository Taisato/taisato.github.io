import { FT } from '../../vendor/three.js';
import {prepareCutSurface,cutSurfaces} from './cut-surface.js';

const PARTS=['body','head','armL','armR','legL','legR'];
const CUT_PARENT={head:'torso',armL:'torso',armR:'torso',legL:'pelvis',legR:'pelvis'};
const directions=[];
for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)if(x||y||z)directions.push([x,y,z]);

// Sample the skin and equipment once during loading. Each source bone keeps
// its outline, so a bent knee and a turned boot can both support their weight.
function groundCandidates(attrs,vertices){
  const groups=new Map(),pos=attrs.position,count=vertices?vertices.length:pos.count;
  for(let i=0;i<count;i++){
    const v=vertices?vertices[i]:i;
    const bone=attrs.skinIndex?(attrs.skinWeight.getX(v)>=.5?attrs.skinIndex.getX(v):attrs.skinIndex.getY(v)):0;
    let g=groups.get(bone);
    if(!g){g={dots:directions.map(()=>-Infinity),ids:[]};groups.set(bone,g);}
    const x=pos.getX(v),y=pos.getY(v),z=pos.getZ(v);
    for(let j=0;j<directions.length;j++){
      const u=directions[j],d=x*u[0]+y*u[1]+z*u[2];
      if(d>g.dots[j]){g.dots[j]=d;g.ids[j]=i;}
    }
  }
  return [...new Set([...groups.values()].flatMap(g=>g.ids))];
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
    // Keep the transition strip with the torso. Alternating ownership of the
    // two triangles of a stretched sleeve/shorts quad makes long sawteeth in
    // the cut as the shoulders or hips open up.
    const part=joint[a]===joint[b]&&joint[b]===joint[c]?joint[a]:0;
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
    section.support=groundCandidates(attrs,section.topology.vertices);
    section.anchor=visual.bones.indexOf(visual.bone[CUT_PARENT[section.name]]);
    section.capLayout=prepareCutSurface(section,attrs,section.anchor);
    section.looseGeometry=prepareLooseGeometry(visual,section);
    section.fullIndex=section.looseGeometry.index;
    return section;
  });
  for(const mesh of [...visual.boots,...visual.hands])mesh.geometry.userData.support=groundCandidates(mesh.geometry.attributes);
  return {original,sections};
}

// Freeze only the struck section into its actual posed shape. The ordinary
// keeper keeps a single skinned draw call and its original texture and UVs.
function poseGeometry(mesh,section,origin,palette) {
  const attrs=mesh.geometry.attributes;
  const {vertices}=section.topology,geometry=section.looseGeometry;
  const {position,normal}=geometry.attributes;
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
  }
  position.needsUpdate=normal.needsUpdate=true;
  return geometry;
}

// Map authored joints to the new three-link chain. The kit has a small
// smoothing bone at each elbow and knee which follows both adjacent links.
function looseBone(name){
  if(name.startsWith('elbow')||name.startsWith('knee'))return .5;
  if(name.startsWith('forearm')||name.startsWith('shin'))return 1;
  if(name.startsWith('hand')||name.startsWith('foot'))return 2;
  return 0;
}
function prepareLooseGeometry(visual,section){
  const count=section.name==='head'?1:5;
  const lookup=visual.bones.map(b=>count===1?0:looseBone(b.name));
  const local=section.topology.vertices,src=visual.body.geometry.attributes;
  const geometry=new FT.BufferGeometry();
  geometry.setAttribute('position',new FT.BufferAttribute(new Float32Array(local.length*3),3));
  geometry.setAttribute('normal',new FT.BufferAttribute(new Float32Array(local.length*3),3));
  for(const key of ['uv','color']){
    const attr=src[key];if(!attr)continue;
    const out=new FT.BufferAttribute(new Float32Array(local.length*attr.itemSize),attr.itemSize);
    for(let i=0;i<local.length;i++)out.copyAt(i,attr,local[i]);
    geometry.setAttribute(key,out);
  }
  geometry.setIndex(new FT.BufferAttribute(section.topology.localIndices,1));
  const indices=new FT.BufferAttribute(new Uint16Array(local.length*4),4);
  const weights=new FT.BufferAttribute(new Float32Array(local.length*4),4);
  const slots=[0,3,1,4,2];
  for(let i=0;i<local.length;i++){
    const v=local[i],first=lookup[src.skinIndex.getX(v)],second=lookup[src.skinIndex.getY(v)],w=src.skinWeight.getY(v);
    // The two extra bones follow the half-angle at each joint. A linear
    // mixture of opposing rotations would otherwise shrink a flexed knee.
    const phase=((1-w)*first+w*second)*2,low=Math.floor(phase),high=Math.min(4,low+1);
    indices.setXY(i,slots[low],count===1?0:slots[high]);weights.setXY(i,1-(phase-low),phase-low);
  }
  geometry.setAttribute('skinIndex',indices);geometry.setAttribute('skinWeight',weights);
  return geometry;
}

function cutKeeperPiece(visual,section,material,removed) {
  const anchor=section.anchor;
  const palette=visual.bones.map((bone,i)=>new FT.Matrix4().multiplyMatrices(bone.matrixWorld,
    visual.skeleton.boneInverses[i]).multiply(visual.body.bindMatrix));
  const {cap,end:looseCap,center}=cutSurfaces(visual,section,palette,anchor);
  const stump=new FT.SkinnedMesh(cap,material);
  stump.name=section.name+' cut surface';stump.frustumCulled=false;
  visual.root.add(stump);stump.bind(visual.skeleton,visual.body.bindMatrix);stump.updateMatrixWorld();
  const joint=center.clone().applyMatrix4(visual.body.bindMatrix).applyMatrix4(visual.skeleton.boneInverses[anchor]);
  const seam=joint.clone().applyMatrix4(visual.bones[anchor].matrixWorld);
  const name=section.name,side=name.endsWith('R')?1:0;
  const tip=name==='head'?'head':(name.startsWith('arm')?'hand':'ankle')+(side?'R':'L');
  const origin=seam.clone().lerp(visual.landmarks[tip],name==='head'?.85:.54);
  const object=new FT.Group();object.name='Detached keeper '+name;
  const geometry=poseGeometry(visual.body,section,origin,palette);
  if(removed?.size){
    const indices=section.topology.localIndices.filter((_,i)=>!removed.has(Math.floor(i/3)));
    geometry.setIndex(new FT.BufferAttribute(indices,1));
  }else geometry.setIndex(section.fullIndex);
  const skin=new FT.SkinnedMesh(geometry,visual.material);
  const bones=Array.from({length:name==='head'?1:5},()=>new FT.Bone());
  skin.add(...bones);skin.bind(new FT.Skeleton(bones),new FT.Matrix4());skin.frustumCulled=false;
  // These meshes draw without frustum culling. Supply their sorting centres so
  // the renderer never has to skin the entire detached section a second time.
  skin.boundingSphere=visual.body.geometry.boundingSphere.clone();
  skin.boundingSphere.center.set(0,0,0);
  stump.boundingSphere=visual.body.boundingSphere.clone();
  const support=[],point=new FT.Vector3(),attributes=visual.body.geometry.attributes;
  for(const i of section.support){
    const v=section.topology.vertices[i],bone=attributes.skinWeight.getX(v)>=.5?attributes.skinIndex.getX(v):attributes.skinIndex.getY(v);
    point.fromBufferAttribute(geometry.attributes.position,i).add(origin);
    support.push({p:point.clone(),link:bones.length===1?0:Math.round(looseBone(visual.bones[bone].name))});
  }
  const end=new FT.Mesh(looseCap.translate(-origin.x,-origin.y,-origin.z),material);
  object.add(skin);bones[0].add(end);
  let gear=null;
  if(name!=='head'){
    gear=(name.startsWith('arm')?visual.hands:visual.boots)[side];
    for(const v of gear.geometry.userData.support)
      support.push({p:new FT.Vector3().fromBufferAttribute(gear.geometry.attributes.position,v).applyMatrix4(gear.matrixWorld),link:2});
    const copy=new FT.Mesh(gear.geometry,gear.material);copy.name=gear.name;
    gear.matrixWorld.decompose(copy.position,copy.quaternion,copy.scale);copy.position.sub(origin);
    bones[2].add(copy);gear.visible=false;
  }
  object.position.copy(origin);visual.root.parent.add(object);object.updateMatrixWorld(true);
  return {object,stump,gear,bones,support,joint,bone:visual.bones[anchor],offset:seam.sub(origin),origin,
    releaseBones:new Map(visual.bones.map(b=>[b.name,{matrix:b.matrixWorld.clone(),link:Math.min(bones.length-1,Math.round(looseBone(b.name)))}])),
    dispose(){
      stump.removeFromParent();object.removeFromParent();
      cap.dispose();skin.geometry.dispose();skin.skeleton.dispose();end.geometry.dispose();
      if(gear)gear.visible=true;
    }};
}

export {splitKeeperSkin,cutKeeperPiece};
