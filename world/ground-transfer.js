import {FT} from '../../vendor/three.js';
import {makeSceneryMesh} from './practice-ground.js';
import {makeFenceMesh} from './pine-fence.js';
import {makeHaloMesh} from './outpost-tower.js';
import {makeDoorPane,makeShirtMesh} from './final-tunnel.js';

// Transfer only game data. Materials and references to live sky uniforms
// always belong to the renderer on the receiving thread.
export function packGround(stage,ground,grid){
  const buffers=new Set();
  function array(a){if(a)buffers.add(a.buffer);return a;}
  const attr=a=>[array(a.array),a.itemSize,a.normalized];
  const meshes=[ground,...ground.children].map(m=>{
    const g=m.geometry,u=g.userData,s=g.boundingSphere;
    const kind=g.attributes.grainUV?'scenery':m.userData.surface==='wire'?'wire':g.attributes.aim?'halo':
      m.material.uniforms?.kit?'shirts':m.name==='Dressing-room vision panel'?'glass':null;
    if(!kind)throw Error('Unknown stadium material on '+m.name);
    return {name:m.name,kind,surface:m.userData.surface,edge:Boolean(m.material.defines?.STADIUM_EDGE),
      index:attr(g.index),attributes:Object.fromEntries(Object.entries(g.attributes).map(([k,a])=>[k,attr(a)])),
      sphere:[...s.center.toArray(),s.radius],
      data:{...u,walkSurfaces:u.walkSurfaces?.map(w=>({...w,position:attr(w.position)}))}};
  });
  const payload={stage,floodlight:ground.userData.floodlight,meshes,grid:{x0:grid.x0,z0:grid.z0,width:grid.width,height:grid.height,
    planes:array(grid.planes),kinds:array(grid.kinds),exclusiveTo:array(grid.exclusiveTo),indices:array(grid.indices),
    cellOffsets:array(grid.cellOffsets),contacts:array(grid.seatContacts?.cellsWithContacts)}};
  return {payload,buffers:Array.from(buffers)};
}

export function unpackGround(field,packet){
  const attr=data=>new FT.BufferAttribute(...data);
  const meshes=packet.meshes.map((m,i)=>{
    const verge=i===0&&packet.stage>=4&&packet.stage<=6;
    const shared=verge?field.terraceVerge:m.kind==='wire'?field.stadiumFence:null;
    if(shared){const clone=shared.clone(false);clone.name=m.name;return clone;}
    const g=new FT.BufferGeometry();
    for(const [name,value] of Object.entries(m.attributes))g.setAttribute(name,attr(value));
    g.setIndex(attr(m.index));
    g.userData=m.data;
    if(m.data.walkSurfaces)for(const w of m.data.walkSurfaces)w.position=attr(w.position);
    g.boundingSphere=new FT.Sphere(new FT.Vector3().fromArray(m.sphere),m.sphere[3]);
    let mesh;
    if(m.kind==='scenery')mesh=makeSceneryMesh(field,m.name,g,m.edge);
    else if(m.kind==='halo')mesh=makeHaloMesh(m.name,g);
    else if(m.kind==='shirts')mesh=makeShirtMesh(field,g);
    else if(m.kind==='glass')mesh=makeDoorPane(g);
    else{mesh=makeFenceMesh(field,g);field.stadiumFence=mesh;}
    if(m.surface)mesh.userData.surface=m.surface;
    if(verge)field.terraceVerge=mesh.clone(false);
    return mesh;
  });
  const [ground,...children]=meshes;
  for(const child of children)ground.add(child);
  if(packet.floodlight!==undefined)ground.userData.floodlight=packet.floodlight;
  return ground;
}
