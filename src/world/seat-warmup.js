import {FT} from '../../vendor/three.js';
import {SurroundingCollisions} from '../physics/surrounding-collisions.js';
import {SeatDamage} from './seat-damage.js';
import {mouldedSeat} from './covered-stand.js';

let prepared=false;
// Exercise the real split and debris paths once during the opaque VR handoff.
// Build just two shells; warming a fracture must not construct a stadium.
export function warmSeatImpacts(){
  if(prepared)return;
  prepared=true;
  const geometry=new FT.BufferGeometry(),indices=[],seats=[],positions=[];
  function face(points){
    const start=positions.length/3;
    for(const v of points)positions.push(v[0],v[1],v[2]);
    indices.push(start,start+1,start+2);
    if(points.length===4)indices.push(start,start+2,start+3);
  }
  const builder={triangle:(a,b,c)=>face([a,b,c]),quad:(a,b,c,d)=>face([a,b,c,d])};
  for(let seat=0;seat<2;seat++){
    const first=indices.length/3;
    mouldedSeat(builder,(x,y,z)=>[x,y,z],seat*.56,1,-57,0x264f90,.2);
    seats.push({first,end:indices.length/3,kind:'plastic'});
  }
  geometry.setAttribute('position',new FT.BufferAttribute(new Float32Array(positions),3));
  for(const [name,n] of [['tint',4],['lightWeights',4],['grainUV',2],['finishStyle',2],['bankEdge',1]]){
    const data=new Float32Array(positions.length/3*n).fill(.5);
    geometry.setAttribute(name,new FT.BufferAttribute(data,n));
  }
  geometry.setIndex(indices);geometry.userData.seats=seats;
  const mesh=new FT.Mesh(geometry),collider=new SurroundingCollisions(mesh);
  const damage=collider.seatDamage=new SeatDamage(mesh,collider,false);
  const targets=seats.map(({first})=>{
    collider._vertices(first);
    return collider.A.clone().add(collider.B).add(collider.C).multiplyScalar(1/3);
  });
  const velocity=new FT.Vector3();
  try{
    for(const [index,speed] of [[0,18],[0,32],[1,60]]){
      const id=seats[index].first;
      velocity.fromArray(collider.planes,id*6).multiplyScalar(-speed);
      damage.time+=.2;
      collider.seatContacts.strike(id,targets[index],velocity,speed);
      damage.step(1/120);
    }
  }finally{damage.reset();geometry.dispose();mesh.material.dispose();}
}
