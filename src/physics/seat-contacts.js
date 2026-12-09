import {FT} from '../../vendor/three.js';
import {SurroundingCollisions} from './surrounding-collisions.js';

const V=FT.Vector3;
const TAP_SPEED=1.35;
export const BOOT_IMPACT_MATERIALS=new Set(['wood','plastic','metal','stand-metal']);

function rangeIndex(ranges,face){
  if(!ranges?.length)return -1;
  let a=0,b=ranges.length;
  while(a<b){
    const mid=(a+b)>>>1;
    if(ranges[mid].end<=face)a=mid+1;else b=mid;
  }
  return a<ranges.length && ranges[a].first<=face?a:-1;
}

// Only altered surfaces acquire their own collision patch. The ordinary
// stadium grid remains immutable and retains the original triangle identifiers.
export class SeatContacts {
  constructor(grid,cells=null){
    this.grid=grid;
    this.cellsWithContacts=cells??new Uint8Array(grid.width*grid.height);
    this.patchCells=new Map();
    this.patches=new Map();
    this.rows=new Map();
    this.punched=new Set();
    this.bootTime=new Map();
    this.normal=new V();
    this.center=new V();
    this.start=new V();this.end=new V();this.velocity=new V();
    this.bootHit={triangle:-1,body:null,point:new V(),normal:new V(),velocity:new V()};
    this.fragmentVelocity=new V();this.slip=new V();
  }
  reset(){
    this.grid.removedFaces=null;
    this.patchCells.clear();this.patches.clear();this.rows.clear();this.punched.clear();this.bootTime.clear();
  }
  find(id){
    for(const part of this.grid.parts){
      if(id<part.first || id>=part.end)continue;
      const face=id-part.first;
      const index=rangeIndex(part.seats,face);
      if(index!==-1){
        const seat=part.seats[index];
        return {part,seat,index,id:part.first+seat.first};
      }
      const fi=rangeIndex(part.fixtures,face);
      if(fi===-1)return null;
      const fixture=part.fixtures[fi];
      return {part,fixture,index:fi,id:part.first+fixture.first};
    }
    return null;
  }
  strike(id,point,velocity,speed){
    if(speed<TAP_SPEED)return null;
    const target=this.find(id);
    if(!target)return null;
    if(target.fixture){
      const {part,fixture,index,id:first}=target;
      const result=this.grid.seatDamage.strikeFixture(part.mesh,index,point,velocity,speed);
      if(result?.triangles){
        this.hide(first,part.first+fixture.end);
        const surface=fixture.fixture==='mesh'?'wire':fixture.kind;
        const use=this.grid.exclusiveTo?.[first]===1?'ball':'both';
        this.setPatch(first,result.triangles,use,surface);
      }
      return {stage:result?.stage??'tap',material:fixture.kind,fixture:fixture.fixture,resistance:result?.resistance};
    }
    const {seat,part,index}=target;
    const tap={stage:'tap',material:seat.kind};
    if(speed<10)return tap;
    // The renderer removes submitted index ranges on fracture. Capture the
    // shell's original footprint before that write to open the player barrier.
    const cut=seat.kind==='plastic' && !this.punched.has(target.id)?this.walkCut(target):null;
    const result=this.grid.seatDamage.strike(part.mesh,index,point,velocity,speed);
    if(!result)return tap;
    if(result.triangles!=null){
      this.hide(target.id,part.first+seat.end);
      if(cut){
        this.openRow(cut);
        this.punched.add(target.id);
      }
      const walkable=!this.grid.exclusiveTo?.[target.id] || this.punched.has(target.id);
      this.setPatch(target.id,result.triangles,walkable?'both':'ball',seat.kind);
    }
    return {stage:result.stage,material:seat.kind};
  }
  hide(first,end){
    const removed=this.grid.removedFaces??=new Uint8Array(Math.ceil(this.grid.kinds.length/8));
    for(let i=first;i<end;i++)removed[i>>>3]|=1<<(i&7);
  }
  walkCut({part,seat,id}){
    const proxy=this.grid.parts.find(p=>p.source && p.source.first<=id && p.source.end>id);
    if(!proxy)return null;
    const array=part.index,p=part.p,pos=proxy.p.array;
    const first=seat.first*3,end=seat.end*3;
    this.center.set(0,0,0);
    for(let i=first;i<end;i++){
      const v=array?array[i]:i;
      this.center.x+=p.getX(v);this.center.y+=p.getY(v);this.center.z+=p.getZ(v);
    }
    this.center.multiplyScalar(1/(end-first));
    // Each grandstand row has a vertical walk quad from the first chair to
    // the last. Neighbouring intact chairs must keep that continuous barrier.
    for(let i=0;i<pos.length;i+=18){
      const x=pos[i],y=pos[i+1],z=pos[i+2],h=pos[i+4]-y;
      const dx=pos[i+6]-x,dz=pos[i+8]-z,length=Math.hypot(dx,dz);
      if(h<.5||length<.2||this.center.y<y||this.center.y>y+h)continue;
      const ux=dx/length,uz=dz/length;
      const px=this.center.x-x,pz=this.center.z-z,u=px*ux+pz*uz;
      if(u<-.06||u>length+.06||Math.abs(px*uz-pz*ux)>.30)continue;
      let lo=Infinity,hi=-Infinity;
      for(let j=first;j<end;j++){
        const v=array?array[j]:j,along=(p.getX(v)-x)*ux+(p.getZ(v)-z)*uz;
        lo=Math.min(lo,along);hi=Math.max(hi,along);
      }
      return {id:proxy.first+i/9,x,y,z,h,ux,uz,length,
        lo:Math.max(0,lo-.065),hi:Math.min(length,hi+.065)};
    }
    return null;
  }
  openRow(cut){
    const {id,x,y,z,h,ux,uz,length}=cut;
    let gaps=this.rows.get(id);
    if(!gaps){gaps=[];this.rows.set(id,gaps);this.hide(id,id+2);}
    gaps.push([cut.lo,cut.hi]);gaps.sort((a,b)=>a[0]-b[0]);
    const triangles=[];
    function span(l,r){
      if(r<=l+.0001)return;
      const ax=x+ux*l,az=z+uz*l,bx=x+ux*r,bz=z+uz*r,top=y+h;
      triangles.push(ax,y,az,ax,top,az,bx,top,bz,ax,y,az,bx,top,bz,bx,y,bz);
    }
    let start=0;
    for(const [a,b] of gaps){span(start,a);start=Math.max(start,b);}
    span(start,length);
    this.setPatch(id,new Float32Array(triangles),'walk','structure');
  }
  setPatch(id,positions,use,kind){
    const old=this.patches.get(id);
    if(old){
      for(const cell of old.cells){
        const entries=this.patchCells.get(cell);
        entries.delete(old);if(!entries.size)this.patchCells.delete(cell);
      }
      this.patches.delete(id);
    }
    if(!positions.length)return;
    const geometry={attributes:{position:new FT.BufferAttribute(positions,3)},
      userData:{surfaceRanges:[{first:0,kind}]}};
    const patch={id,use,kind,min:new V(Infinity,Infinity,Infinity),max:new V(-Infinity,-Infinity,-Infinity),cells:[],stamp:0};
    const grid=patch.grid=new SurroundingCollisions({geometry,userData:{},children:[]},patch);
    // Include float32 plane rounding at the stadium's world coordinates.
    patch.min.subScalar(.0001);patch.max.addScalar(.0001);
    const parent=this.grid;
    for(let iz=0;iz<grid.height;iz++)for(let ix=0;ix<grid.width;ix++){
      const x=ix+grid.x0-parent.x0,z=iz+grid.z0-parent.z0;
      if(x<0||x>=parent.width||z<0||z>=parent.height)continue;
      const cell=z*parent.width+x;
      let entries=this.patchCells.get(cell);
      if(!entries){entries=new Set();this.patchCells.set(cell,entries);}
      entries.add(patch);patch.cells.push(cell);
    }
    this.patches.set(id,patch);
  }
  floor(ix,iz,x,z,maxY,normal,player,height){
    const patches=this.patchCells.get(iz*this.grid.width+ix);
    if(!patches)return height;
    for(const patch of patches){
      if(patch.use==='walk'||(player&&patch.use==='ball'))continue;
      if(x<patch.min.x||x>patch.max.x||z<patch.min.z||z>patch.max.z||patch.min.y>maxY||patch.max.y<height)continue;
      const y=patch.grid.floorHeight(x,z,maxY,this.normal);
      if(y>height){height=y;normal?.copy(this.normal);}
    }
    return height;
  }
  sweep(l,r,f,b,start,end,radius,wallsOnly,player,minX,maxX,minY,maxY,minZ,maxZ){
    const parent=this.grid;
    for(let z=f;z<=b;z++)for(let x=l;x<=r;x++){
      const patches=this.patchCells.get(z*parent.width+x);
      if(!patches)continue;
      for(const patch of patches){
        if(patch.stamp===parent.stamp)continue;
        patch.stamp=parent.stamp;
        if(player?patch.use==='ball':patch.use==='walk')continue;
        if(patch.max.x<minX||patch.min.x>maxX||patch.max.y<minY||patch.min.y>maxY||patch.max.z<minZ||patch.min.z>maxZ)continue;
        const hit=patch.grid.sweepSphere(start,end,radius,wallsOnly);
        if(hit)parent._take(patch.id,hit.t,hit.depth,hit.normal.x,hit.normal.y,hit.normal.z);
      }
    }
  }
  boot(foot,dt,now){
    if(!foot?.enabled || !(dt>0))return null;
    const {grid}=this,from=foot.previous,to=foot.position;
    if(!from||!to||from.distanceToSquared(to)>.55**2)return null;
    const half=foot.halfLength??.095,radius=foot.radius??.055,extent=half+radius+.015;
    const l=Math.max(0,grid._x(Math.min(from.x,to.x)-extent)),r=Math.min(grid.width-1,grid._x(Math.max(from.x,to.x)+extent));
    const f=Math.max(0,grid._z(Math.min(from.z,to.z)-extent)),b=Math.min(grid.height-1,grid._z(Math.max(from.z,to.z)+extent));
    let nearby=false;
    for(let z=f;z<=b&&!nearby;z++)for(let x=l;x<=r;x++){
      const cell=z*grid.width+x;
      if(this.cellsWithContacts[cell]||(this.patchCells.size&&this.patchCells.has(cell))){nearby=true;break;}
    }
    const solver=grid.seatDamage?.fragments;
    const looseNearby=grid.seatDamage?.debris?.length && solver?.mightHit(from,to,extent);
    const canSound=now-(this.bootTime.get(foot.id)??-Infinity)>=.13;
    if(!looseNearby&&(!nearby||!canSound))return null;
    const {bootHit:best}=this;
    let earliest=Infinity,strength=0;
    for(const sign of [-1,0,1]){
      this.start.set(0,0,half*sign);this.end.copy(this.start);
      if(foot.previousOrientation)this.start.applyQuaternion(foot.previousOrientation);
      if(foot.orientation)this.end.applyQuaternion(foot.orientation);
      if(foot.velocity){
        if(foot.angularVelocity)this.velocity.crossVectors(foot.angularVelocity,this.end);
        else this.velocity.set(0,0,0);
        this.velocity.add(foot.velocity);
      }
      this.start.add(from);this.end.add(to);
      if(!foot.velocity)this.velocity.subVectors(this.end,this.start).multiplyScalar(1/dt);
      if(!looseNearby && this.velocity.lengthSq()<TAP_SPEED**2)continue;
      const hit=grid.sweepSphere(this.start,this.end,radius);
      const loose=looseNearby && solver.sweepSphere(this.start,this.end,radius);
      const contact=loose&&(!hit||loose.t<hit.t-1e-7)?loose:hit;
      if(!contact||contact.t>=earliest)continue;
      best.body=contact.body??null;best.normal.copy(contact.normal);
      best.triangle=contact.triangle;
      best.soundMaterial=contact.soundMaterial;
      best.velocity.copy(this.velocity);
      if(best.body){
        best.point.copy(contact.point);
        solver.pointVelocity(best.body,best.point,this.fragmentVelocity);
        best.velocity.sub(this.fragmentVelocity);
      }else best.point.lerpVectors(this.start,this.end,contact.t).addScaledVector(contact.normal,-radius+contact.depth);
      earliest=contact.t;strength=-best.velocity.dot(contact.normal);
    }
    if(earliest===Infinity)return null;
    let impact,type='seatImpact';
    if(best.body){
      if(strength<.12)return null;
      const invBootMass=1/2.5;
      const j=1.22*strength/(invBootMass+solver.impulseDenominator(best.body,best.point,best.normal));
      const kick=this.fragmentVelocity.copy(best.normal).multiplyScalar(-j);
      const slip=this.slip.copy(best.velocity).addScaledVector(best.normal,strength);
      const speed=slip.length();
      if(speed>1e-6){
        slip.multiplyScalar(1/speed);
        kick.addScaledVector(slip,Math.min(.45*j,speed/(invBootMass+solver.impulseDenominator(best.body,best.point,slip))));
      }
      solver.push(best.body,best.point,kick);
      if(!canSound||strength<TAP_SPEED)return null;
      impact={stage:'tap',material:best.body.kind};
    }else{
      if(!canSound||strength<TAP_SPEED)return null;
      // A boot transfers more momentum than the football at equal speed.
      if(grid.seatDamage)impact=this.strike(best.triangle,best.point,best.velocity,strength*1.65);
      const material=best.soundMaterial;
      if(!impact && BOOT_IMPACT_MATERIALS.has(material)){
        impact={material};type='scenery';
      }
    }
    if(!impact)return null;
    this.bootTime.set(foot.id,now);
    return {type,...impact,speed:strength,position:best.point.clone(),footId:foot.id,time:now};
  }
}
