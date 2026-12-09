import {FT} from '../../vendor/three.js';
import {buildFragmentShape} from '../physics/fragment-shape.js';
import {FragmentSolver} from '../physics/seat-fragments.js';
import {SEAT_STRENGTH} from '../physics/seat-material.js';
import {STRIDE,readShell,readMounted,fractureFrame,splitShell,releaseSeam} from './seat-fracture.js';
import {fixtureStage,shapeFixture,extinguishHalo,restoreHalos} from './fixture-fracture.js';
import {darkenFixtureSpill} from './fixture-spill.js';

const CRACK_SPEED=13, BREAK_SPEED=24, DETACH_SPEED=43;
const MAX_DEBRIS=8, PAGE_VERTICES=3072;
const layout=[['position',3,0],['tint',4,3],['lightWeights',4,7],['grainUV',2,11],['finishStyle',2,13],['bankEdge',1,15]];
function randomGenerator(seed){
  let state=seed>>>0;
  return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
}
function vertexBuffer(capacity){
  const geo=new FT.BufferGeometry();
  const data=new FT.InterleavedBuffer(new Float32Array(capacity*STRIDE),STRIDE).setUsage(FT.DynamicDrawUsage);
  for(const [name,n,offset] of layout)geo.setAttribute(name,new FT.InterleavedBufferAttribute(data,n,offset));
  // Chain-link fabric uses the same two UV components as the scenery grain.
  geo.setAttribute('uv',geo.getAttribute('grainUV'));
  geo.setDrawRange(0,0);
  return {geo,data};
}
function upload(data,offset,vertices){
  let i=offset*STRIDE;
  for(const v of vertices){data.array.set(v,i);i+=STRIDE;}
  data.addUpdateRange(offset*STRIDE,vertices.length*STRIDE);
  data.needsUpdate=true;
}
function writeIndex(geometry,offset,saved,hide){
  const index=geometry.index;
  if(hide)index.array.fill(saved[0],offset,offset+saved.length);
  else index.array.set(saved,offset);
  index.addUpdateRange(offset,saved.length);
  index.needsUpdate=true;
}
function solidTriangles(vertices){
  const out=new Float32Array(vertices.length*3);
  for(let i=0;i<vertices.length;i++){
    const v=vertices[i];out[3*i]=v[0];out[3*i+1]=v[1];out[3*i+2]=v[2];
  }
  return out;
}
// All stationary splits in a wing share batched buffers. Only a damaged
// range is written. Filling a freed range with degenerate triangles leaves
// neighbouring scars and the original stadium draw intact.
class ScarPage{
  constructor(parent,capacity){
    this.parent=parent;this.capacity=capacity;this.end=0;this.gaps=[];this.count=0;
    const {geo,data}=vertexBuffer(capacity);
    geo.boundingSphere=parent.geometry.boundingSphere?.clone()??null;
    this.data=data;this.mesh=new FT.Mesh(geo,parent.material);this.mesh.renderOrder=parent.renderOrder;
    this.mesh.name='Stadium seat fractures';parent.add(this.mesh);
  }
  reserve(n){
    for(let i=0;i<this.gaps.length;i++){
      const gap=this.gaps[i];
      if(gap.n>=n){
        const start=gap.start;gap.start+=n;gap.n-=n;
        if(!gap.n)this.gaps.splice(i,1);
        return start;
      }
    }
    if(this.end+n>this.capacity)return -1;
    const start=this.end;this.end+=n;return start;
  }
  store(vertices,start){
    upload(this.data,start,vertices);this.count++;
    this.mesh.visible=true;this.mesh.geometry.setDrawRange(0,this.end);
    return {page:this,start,n:vertices.length};
  }
  release({start,n}){
    this.count--;
    if(!this.count){
      this.mesh.visible=false;this.mesh.geometry.setDrawRange(0,0);
      this.end=0;this.gaps.length=0;return;
    }
    if(start+n===this.end)this.end=start;
    else{
      this.data.array.fill(0,start*STRIDE,(start+n)*STRIDE);
      this.data.addUpdateRange(start*STRIDE,n*STRIDE);this.data.needsUpdate=true;
      this.gaps.push({start,n});
    }
    this.mesh.geometry.setDrawRange(0,this.end);
  }
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();}
  attach(parent){
    if(parent===this.parent)return;
    this.parent=parent;this.mesh.material=parent.material;
    this.mesh.renderOrder=parent.renderOrder;
    this.mesh.geometry.boundingSphere=parent.geometry.boundingSphere?.clone()??null;
    parent.add(this.mesh);
  }
}
export class SeatDamage{
  constructor(ground,collider=null,prewarm=true){
    this.ground=ground;this.collider=collider;this.time=0;this.moving=0;this.serial=0;
    this.damage=new Map();this.fixtureDamage=new Map();this.pages=new Map();this.debris=[];
    this.darkPitchShare=0;this.haloDamage=new Map();
    this.fragments=new FragmentSolver(this);
    this.reservePage=null;
    if(prewarm)this.prepareFirstPage();
  }
  prepareFirstPage(){
    if(this.pages.size)return;
    const part=this.collider?.parts.find(p=>p.seats?.length||p.fixtures?.length);
    if(!part)return;
    const page=this.reservePage??=new ScarPage(part.mesh,PAGE_VERTICES);
    // Let Three upload the empty buffer on the next scene render. The empty
    // draw range produces no fragments. Any stadium wing can claim this page.
    page.mesh.frustumCulled=false;page.mesh.visible=true;
    page.data.onUpload(()=>{
      if(!page.count)page.mesh.visible=false;
      page.mesh.frustumCulled=true;
    });
  }
  scar(mesh,vertices){
    if(!vertices.length)return null;
    let pages=this.pages.get(mesh);
    if(!pages)this.pages.set(mesh,pages=[]);
    for(const page of pages){
      const slot=page.reserve(vertices.length);
      if(slot>=0)return page.store(vertices,slot);
    }
    let page=this.reservePage;
    if(page&&vertices.length<=page.capacity){
      this.reservePage=null;page.attach(mesh);
    }else page=new ScarPage(mesh,Math.max(PAGE_VERTICES,vertices.length));
    pages.push(page);return page.store(vertices,page.reserve(vertices.length));
  }
  strike(mesh,seatIndex,point,incomingVelocity,speed){
    const geometry=mesh?.geometry,range=geometry?.userData.seats?.[seatIndex];
    const equivalentSpeed=speed/SEAT_STRENGTH[range?.kind];
    if(!Number.isFinite(equivalentSpeed)||equivalentSpeed<CRACK_SPEED)return null;
    let states=this.damage.get(mesh);
    if(!states)this.damage.set(mesh,states=new Map());
    let state=states.get(seatIndex);
    if(state?.stage==='detach'||(state&&this.time-state.time<.14))return null;
    const prev=state?.stage;
    let stage='crack';
    if(equivalentSpeed>=DETACH_SPEED||prev==='break')stage='detach';
    else if(equivalentSpeed>=BREAK_SPEED||prev==='crack')stage='break';
    if(prev==='break'&&equivalentSpeed<CRACK_SPEED*1.18)return null;
    if(!state){state={stage:null,scar:null,saved:null,seam:null,frame:null};states.set(seatIndex,state);}
    const p=[point.x,point.y,point.z],v=[incomingVelocity.x,incomingVelocity.y,incomingVelocity.z];
    const seed=seatIndex*21713+Math.round(p[0]*29)*18661+Math.round(p[1]*154)*9137+Math.round(p[2]*37)*4159;
    const rng=randomGenerator(seed);
    const shell=state.scar?readMounted(state.scar):readShell(geometry,range.first,range.end);
    // Both halves still belong to this cut. Releasing the mounted half
    // needs its existing material axes, regardless of the next contact point.
    const frame=state.frame??fractureFrame(shell,p,v,range.kind,rng());
    if(state.scar){state.scar.page.release(state.scar);state.scar=null;}
    state.stage=stage;state.time=this.time;
    if(!state.saved){
      const start=range.first*3;
      state.saved=geometry.index.array.slice(start,range.end*3);
      writeIndex(geometry,start,state.saved,true);
    }
    this.fragments.wakeAround(point,1.15);
    if(prev==='break'){
      this.throwPiece(mesh,shell,frame,incomingVelocity,speed,rng,-1,range.kind,point);
      state.frame=null;
      return {stage,triangles:new Float32Array(0)};
    }
    const parts=state.seam?releaseSeam(shell,state.seam):splitShell(shell,frame,range.kind,rng,stage==='crack');
    const {remaining,chunk,joined}=parts;
    if(stage==='crack'){
      state.seam=parts.seam;
      state.frame=frame;
      state.scar=this.scar(mesh,joined);
      return {stage,triangles:solidTriangles(joined)};
    }
    state.seam=null;
    this.throwPiece(mesh,chunk,frame,incomingVelocity,speed,rng,-1,range.kind,point);
    if(stage==='detach'){
      this.throwPiece(mesh,remaining,frame,incomingVelocity,speed,rng,1,range.kind,point);
      state.frame=null;
      return {stage,triangles:new Float32Array(0)};
    }
    state.frame=frame;
    state.scar=this.scar(mesh,remaining);
    return {stage,triangles:solidTriangles(remaining)};
  }
  strikeFixture(mesh,index,point,velocity,speed){
    const geo=mesh.geometry,range=geo.userData.fixtures?.[index];
    if(!range)return null;
    let states=this.fixtureDamage.get(mesh),state=states?.get(index);
    const stage=fixtureStage(range,state?.stage,speed);
    if(!stage||(state&&this.time-state.time<.14))return null;
    if(!states){this.fixtureDamage.set(mesh,states=new Map());}
    if(!state){
      state={saved:geo.index.array.slice(range.first*3,range.end*3),stage:null,scar:null};
      states.set(index,state);
    }
    const rng=randomGenerator(range.first+Math.round(point.x*97)*1597+Math.round(point.y*71)*7793);
    const carryShape=range.kind==='wood'||(stage==='detach'&&(state.stage==='break'||range.fixture==='lamp'));
    const mounted=state.scar&&carryShape?readMounted(state.scar):null;
    const result=shapeFixture(geo,range,state,stage,point,velocity,rng,mounted);
    if(!state.stage){
      writeIndex(geo,range.first*3,state.saved,true);
      if(range.fixture==='lamp'){
        state.halo=extinguishHalo(this.ground,range,this.haloDamage);
        state.restoreSpill=darkenFixtureSpill(mesh,range);
        const lamp=mesh.material.uniforms?.trainingLamp;
        if(lamp&&range.pitchShare){
          this.darkPitchShare+=range.pitchShare;
          this.pitchLamp=lamp;
          const remaining=this.darkPitchShare>1-1e-6?0:1-this.darkPitchShare;
          lamp.value=this.ground.userData.floodlight*remaining;
        }
      }
    }
    if(state.scar)state.scar.page.release(state.scar);
    state.scar=this.scar(mesh,result.remaining);
    state.stage=stage;state.time=this.time;
    this.fragments.wakeAround(point,1.15);
    for(let i=0;i<result.loose.length;i++){
      this.throwPiece(mesh,result.loose[i],result.frame,velocity,speed,rng,i===0?-1:1,range.kind,point);
    }
    const resistance=range.kind==='wood'?15:range.fixture==='lamp'?11:range.fixture==='mesh'?10:range.fixture==='board'?18:25;
    return {stage,triangles:solidTriangles(result.remaining),resistance};
  }
  throwPiece(parent,vertices,frame,incoming,speed,rng,side=-1,kind='plastic',hitPoint=null){
    if(!vertices.length)return;
    let piece;
    if(this.debris.length<MAX_DEBRIS){
      piece={mesh:null,center:new FT.Vector3(),position:new FT.Vector3(),vel:new FT.Vector3(),spin:new FT.Vector3(),q:new FT.Quaternion()};
      this.debris.push(piece);
    }else{
      piece=this.debris.reduce((a,b)=>a.serial<b.serial?a:b);
      this.fragments.wakeAround(piece.position,piece.radius+.35);
      if(piece.awake)this.moving--;
    }
    if(!piece.mesh||piece.data.count<vertices.length){
      if(piece.mesh){piece.mesh.removeFromParent();piece.mesh.geometry.dispose();}
      const capacity=Math.max(512,2**Math.ceil(Math.log2(vertices.length)));
      const {geo,data}=vertexBuffer(capacity);piece.data=data;
      piece.mesh=new FT.Mesh(geo,parent.material);piece.mesh.name='Loose stadium seat';
      piece.mesh.matrixAutoUpdate=false;
    }
    const m=piece.mesh;
    m.material=parent.material;m.renderOrder=parent.renderOrder;
    if(m.parent!==parent)parent.add(m);
    // Keep vertices in stadium coordinates so the original grain, floodlight
    // spill and halfway fade remain continuous when the part first separates.
    upload(piece.data,0,vertices);
    m.geometry.setDrawRange(0,vertices.length);m.visible=true;
    if(!buildFragmentShape(piece,vertices,kind,frame.across)){
      m.visible=false;this.debris.splice(this.debris.indexOf(piece),1);
      m.removeFromParent();m.geometry.dispose();return;
    }
    piece.position.copy(piece.center);piece.q.identity();
    m.geometry.boundingSphere=new FT.Sphere(piece.center.clone(),piece.radius+.01);
    piece.born=this.time;piece.serial=++this.serial;piece.awake=true;piece.contacts=0;
    this.fragments.prepare(piece);
    piece.vel.set(0,0,0);piece.spin.set(0,0,0);
    // Transfer momentum along the incoming strike. The contact lever arm and
    // mass tensor determine spin. Only a small elastic release opens the seam.
    const impact=hitPoint?hitPoint.clone():new FT.Vector3(...frame.point);
    impact.sub(piece.position).clampLength(0,piece.radius*.92).add(piece.position);
    const direction=incoming.clone().normalize();
    const inverseMass=1/.43+this.fragments.impulseDenominator(piece,impact,direction);
    const impulse=direction.multiplyScalar(Math.min(17,speed*.45)/inverseMass);
    this.fragments.push(piece,impact,impulse);
    const seam=new FT.Vector3(...frame.s);
    const sign=Math.sign(seam.dot(new FT.Vector3().subVectors(piece.center,new FT.Vector3(...(frame.center??frame.point)))))||side;
    piece.vel.addScaledVector(seam,sign*.15);
    this.moving++;m.matrix.identity();m.matrixWorldNeedsUpdate=true;
  }
  step(dt){
    if(!(dt>0))return;
    this.time+=dt;
    this.fragments.step(dt);
  }
  reset(keepWarm=false){
    for(const [mesh,states] of this.damage){
      for(const [id,state] of states)if(state.saved)
        writeIndex(mesh.geometry,mesh.geometry.userData.seats[id].first*3,state.saved,false);
    }
    for(const [mesh,states] of this.fixtureDamage){
      for(const [id,state] of states){
        writeIndex(mesh.geometry,mesh.geometry.userData.fixtures[id].first*3,state.saved,false);
        state.restoreSpill?.();
      }
    }
    restoreHalos(this.haloDamage);
    if(this.pitchLamp)this.pitchLamp.value=this.ground.userData.floodlight;
    this.pitchLamp=null;this.darkPitchShare=0;this.fixtureDamage.clear();
    for(const pages of this.pages.values())for(const page of pages){
      if(keepWarm&&!this.reservePage&&page.capacity===PAGE_VERTICES){
        this.reservePage=page;page.count=page.end=0;page.gaps.length=0;
        page.mesh.geometry.setDrawRange(0,0);page.mesh.visible=false;
      }else page.dispose();
    }
    if(!keepWarm){this.reservePage?.dispose();this.reservePage=null;}
    for(const piece of this.debris){piece.mesh.removeFromParent();piece.mesh.geometry.dispose();}
    this.fragments.reset();
    this.debris.length=0;this.damage.clear();this.pages.clear();this.time=0;this.moving=0;
  }
}
