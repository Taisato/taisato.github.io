import {FT} from '../../vendor/three.js';
import {SeatContacts,BOOT_IMPACT_MATERIALS} from './seat-contacts.js';

const CELL_SIZE=3;
const WALKABLE_Y=.70;
const EPS=1e-8;
const EDGE_EPS=1e-7;
// Adjacent deck sections store their vertices as float32. At a T-junction
// their independently rounded edges can leave a few micrometres between them.
const FLOOR_EDGE_SLOP=.00002, FLOOR_EDGE_SLOP_SQ=FLOOR_EDGE_SLOP**2;
const KINDS=['earth','wood','foliage','stone','metal','structure','wire'];
const FOLIAGE=KINDS.indexOf('foliage');
const WIRE=KINDS.indexOf('wire');
const BALL_ONLY=1, WALK_ONLY=2;

// Each grid cell references the original indexed triangles. A shot in the
// playing area normally visits one empty cell, regardless of scenery density.
export class SurroundingCollisions {
  constructor(ground,patchBounds=null,prepared=null) {
    this.parts=[];
    const replacements=[];
    let count=0,xmin=Infinity,xmax=-Infinity,zmin=Infinity,zmax=-Infinity;
    for(const mesh of [ground,...ground.children]){
      const wire=mesh.userData.surface==='wire';
      if(mesh!==ground && !wire && mesh.userData.surface!=='scenery')continue;
      const g=mesh.geometry,p=g.attributes.position;
      const n=(g.index?.count??p.count)/3;
      this.parts.push({p,index:g.index?.array,mesh,seats:g.userData.seats,fixtures:g.userData.fixtures,first:count,end:count+n,
        ranges:g.userData.surfaceRanges??[],sounds:g.userData.soundRanges,terrain:g.userData.terrainTriangles??0,wire});
      for(const deck of g.userData.walkSurfaces??[]){
        replacements.push({first:count+deck.first,end:count+deck.end,position:deck.position});
      }
      count+=n;
      if(!prepared)for(let i=0;i<p.count;i++){
        xmin=Math.min(xmin,p.getX(i));xmax=Math.max(xmax,p.getX(i));
        zmin=Math.min(zmin,p.getZ(i));zmax=Math.max(zmax,p.getZ(i));
      }
    }
    const physicalCount=count;
    for(const source of replacements){
      const p=source.position;
      this.parts.push({p,source,first:count,end:count+p.count/3,ranges:[],terrain:0,wire:false});
      count+=p.count/3;
    }
    if(prepared){
      for(const key of ['x0','z0','width','height','planes','exclusiveTo','kinds','indices','cellOffsets'])
        this[key]=prepared[key];
    }else{
      if(replacements.length){
        this.exclusiveTo=new Uint8Array(count);
        this.exclusiveTo.fill(WALK_ONLY,physicalCount);
        for(const {first,end} of replacements)this.exclusiveTo.fill(BALL_ONLY,first,end);
      }
      this.x0=Math.floor(xmin/CELL_SIZE);this.z0=Math.floor(zmin/CELL_SIZE);
      this.width=Math.floor(xmax/CELL_SIZE)-this.x0+1;
      this.height=Math.floor(zmax/CELL_SIZE)-this.z0+1;
      this.planes=new Float32Array(count*6); // unit normal, plane offset, y bounds
      this.kinds=new Uint8Array(count);
    }
    this.visited=new Uint32Array(count);this.stamp=0;
    this.A=new FT.Vector3();this.B=new FT.Vector3();this.C=new FT.Vector3();
    this.edge=new FT.Vector3();this.offset=new FT.Vector3();this.cross=new FT.Vector3();
    this.n=new FT.Vector3();this.point=new FT.Vector3();this.delta=new FT.Vector3();
    this.hit={t:0,depth:0,normal:new FT.Vector3(),material:'earth',triangle:-1};
    this.seatContacts=this.parts.some(part=>part.seats?.length||part.fixtures?.length||part.sounds?.some(s=>BOOT_IMPACT_MATERIALS.has(s.kind)))?new SeatContacts(this,prepared?.contacts):null;
    if(!prepared)this._buildGrid(count,patchBounds);
  }

  _buildGrid(count,patchBounds){
    const cells=new Array(this.width*this.height),floorTypes=new Uint8Array(count);
    let referenceCount=0;
    for(const part of this.parts){
      let range=-1,sound=-1,audible=false,seat=0,fixture=0,kind=part.wire?WIRE:KINDS.indexOf('structure');
      const {seats,fixtures}=part;
      for(let id=part.first;id<part.end;id++){
        const local=id-part.first;
        while(range+1<part.ranges.length&&part.ranges[range+1].first<=local){
          const index=KINDS.indexOf(part.ranges[++range].kind);
          kind=index>=0?index:KINDS.indexOf('structure');
        }
        this.kinds[id]=local<part.terrain?0:kind;
        this._vertices(id,part);
        const {A,B,C,n}=this;
        n.crossVectors(this.edge.subVectors(B,A),this.offset.subVectors(C,A));
        const areaSq=n.lengthSq();
        if(areaSq<1e-16)continue;
        n.normalize();
        const j=id*6,planes=this.planes;
        planes[j]=n.x;planes[j+1]=n.y;planes[j+2]=n.z;planes[j+3]=-n.dot(A);
        planes[j+4]=Math.min(A.y,B.y,C.y);planes[j+5]=Math.max(A.y,B.y,C.y);
        const xmin=Math.min(A.x,B.x,C.x),xmax=Math.max(A.x,B.x,C.x);
        const zmin=Math.min(A.z,B.z,C.z),zmax=Math.max(A.z,B.z,C.z);
        const l=this._x(xmin),r=this._x(xmax),f=this._z(zmin),b=this._z(zmax);
        const surface=this.kinds[id];
        const walkable=surface!==FOLIAGE&&surface!==WIRE&&planes[j+1]>=WALKABLE_Y;
        if(patchBounds){
          const dx=xmax-xmin,dy=planes[j+5]-planes[j+4],dz=zmax-zmin;
          // Edge tests accept points just beyond a triangle. Two barycentric
          // weights can be negative, particularly on very narrow split faces.
          const tolerance=walkable?Math.max(EDGE_EPS,FLOOR_EDGE_SLOP*(dx+dy+dz)):EDGE_EPS;
          const expansion=2*tolerance/Math.sqrt(areaSq);
          const {min,max}=patchBounds;
          min.x=Math.min(min.x,xmin-dx*expansion);max.x=Math.max(max.x,xmax+dx*expansion);
          min.y=Math.min(min.y,planes[j+4]-dy*expansion);max.y=Math.max(max.y,planes[j+5]+dy*expansion);
          min.z=Math.min(min.z,zmin-dz*expansion);max.z=Math.max(max.z,zmax+dz*expansion);
        }
        const floorType=walkable?(surface===0?2:1):0;
        floorTypes[id]=floorType;
        const cellCount=(r-l+1)*(b-f+1);
        while(part.sounds && sound+1<part.sounds.length && local>=part.sounds[sound+1].first){
          audible=BOOT_IMPACT_MATERIALS.has(part.sounds[++sound].kind);
        }
        if(seats)while(seat<seats.length && local>=seats[seat].end)seat++;
        if(fixtures)while(fixture<fixtures.length && local>=fixtures[fixture].end)fixture++;
        if(audible || (seats && seat<seats.length && local>=seats[seat].first) ||
            (fixtures && fixture<fixtures.length && local>=fixtures[fixture].first)){
          for(let z=f;z<=b;z++)this.seatContacts.cellsWithContacts.fill(1,z*this.width+l,z*this.width+r+1);
        }
        referenceCount+=cellCount*(1+floorType);
        for(let z=f;z<=b;z++)for(let x=l;x<=r;x++){
          const i=z*this.width+x;
          (cells[i]??=[]).push(id);
        }
      }
    }
    this._packGrid(cells,floorTypes,referenceCount);
  }

  _packGrid(cells,floorTypes,referenceCount){
    // Store three slices per cell: all contacts, support faces and terrain
    // only. Preserve triangle order in each slice for coplanar edge ties.
    const IndexArray=floorTypes.length<=65536?Uint16Array:Uint32Array;
    const indices=this.indices=new IndexArray(referenceCount);
    const offsets=this.cellOffsets=new Uint32Array(cells.length*3+1);
    let cursor=0;
    for(let i=0;i<cells.length;i++){
      const cell=cells[i],j=i*3;
      offsets[j]=cursor;
      if(cell){indices.set(cell,cursor);cursor+=cell.length;}
      offsets[j+1]=cursor;
      if(cell)for(const id of cell)if(floorTypes[id])indices[cursor++]=id;
      offsets[j+2]=cursor;
      for(let k=offsets[j+1];k<offsets[j+2];k++){
        const id=indices[k];
        if(floorTypes[id]===2)indices[cursor++]=id;
      }
    }
    offsets[cells.length*3]=cursor;
  }

  _x(x){return Math.floor(x/CELL_SIZE)-this.x0;}
  _z(z){return Math.floor(z/CELL_SIZE)-this.z0;}

  _vertices(id,part){
    if(!part){
      part=this.parts[0];
      for(let i=1;id>=part.end;i++)part=this.parts[i];
    }
    const first=(id-part.first)*3,idx=part.index,p=part.p;
    this.A.fromBufferAttribute(p,idx?idx[first]:first);
    this.B.fromBufferAttribute(p,idx?idx[first+1]:first+1);
    this.C.fromBufferAttribute(p,idx?idx[first+2]:first+2);
  }

  _withinEdge(a,b,p,n,slopSq) {
    const side=this.cross.crossVectors(this.edge.subVectors(b,a),this.offset.subVectors(p,a)).dot(n);
    return side>=-EDGE_EPS||(slopSq>0&&side*side<=slopSq*this.edge.lengthSq());
  }
  _inside(p,n,slopSq=0){
    return this._withinEdge(this.A,this.B,p,n,slopSq)&&this._withinEdge(this.B,this.C,p,n,slopSq)&&this._withinEdge(this.C,this.A,p,n,slopSq);
  }

  strikeSeat(hit,point,velocity,speed){
    return this.seatDamage && this.seatContacts ? this.seatContacts.strike(hit.triangle,point,velocity,speed) : null;
  }
  strikeBoot(foot,dt,now){return this.seatContacts?.boot(foot,dt,now)??null;}
  resetSeatDamage(){this.seatContacts?.reset();}

  // Physical triangles only. Callers consume the three shared vertices in the
  // callback. Removed shells and the wide player-only row barriers are excluded.
  forEachSolidTriangle(min,max,visit,source=null){
    const l=Math.max(0,this._x(min.x)),r=Math.min(this.width-1,this._x(max.x));
    const f=Math.max(0,this._z(min.z)),b=Math.min(this.height-1,this._z(max.z));
    if(l>r||f>b)return;
    this.stamp=(this.stamp+1)>>>0;
    if(!this.stamp){this.visited.fill(0);this.stamp=1;}
    const stamp=this.stamp,removed=this.removedFaces,patchCells=this.seatContacts?.patchCells;
    for(let z=f;z<=b;z++)for(let x=l;x<=r;x++){
      const cell=z*this.width+x,offset=cell*3;
      for(let k=this.cellOffsets[offset];k<this.cellOffsets[offset+1];k++){
        const id=this.indices[k];
        if(this.visited[id]===stamp)continue;
        this.visited[id]=stamp;
        if(this.exclusiveTo?.[id]===WALK_ONLY || (removed && (removed[id>>>3]&(1<<(id&7)))))continue;
        if(this.planes[id*6+4]>max.y||this.planes[id*6+5]<min.y)continue;
        this._vertices(id);
        const {A,B,C}=this;
        if(Math.max(A.x,B.x,C.x)<min.x||Math.min(A.x,B.x,C.x)>max.x||
           Math.max(A.z,B.z,C.z)<min.z||Math.min(A.z,B.z,C.z)>max.z)continue;
        visit(A,B,C,source?.id??id,source?.kind??KINDS[this.kinds[id]]);
      }
      const patches=patchCells?.get(cell);
      if(patches)for(const patch of patches){
        if(patch.stamp===stamp||patch.use==='walk')continue;
        patch.stamp=stamp;
        if(patch.max.x<min.x||patch.min.x>max.x||patch.max.y<min.y||patch.min.y>max.y||patch.max.z<min.z||patch.min.z>max.z)continue;
        patch.grid.forEachSolidTriangle(min,max,visit,patch);
      }
    }
  }

  terrainHeight(x,z) { return this._heightAt(x,z,Infinity,null,true); }
  floorHeight(x,z,maxY=Infinity,outNormal=null,forPlayer=false) { return this._heightAt(x,z,maxY,outNormal,false,forPlayer); }

  _heightAt(x,z,maxY,outNormal,earthOnly,forPlayer=false){
    let height=0;
    if(outNormal)outNormal.set(0,1,0);
    const ix=this._x(x),iz=this._z(z);
    if(ix<0||ix>=this.width||iz<0||iz>=this.height)return height;
    const cell=(iz*this.width+ix)*3+(earthOnly?2:1);
    const end=this.cellOffsets[cell+1];
    const planes=this.planes,exclude=forPlayer?BALL_ONLY:WALK_ONLY,removed=this.removedFaces;
    for(let k=this.cellOffsets[cell];k<end;k++){
      const id=this.indices[k];
      const i=id*6;
      if(removed && (removed[id>>>3]&(1<<(id&7))))continue;
      if(this.exclusiveTo && this.exclusiveTo[id]===exclude)continue;
      if(planes[i+4]>maxY||planes[i+5]<height)continue;
      const n=this.n.fromArray(planes,i),y=-(planes[i+3]+n.x*x+n.z*z)/n.y;
      if(y<height||y>maxY+1e-5)continue;
      this._vertices(id);
      if(this._inside(this.point.set(x,y,z),n,FLOOR_EDGE_SLOP_SQ)){
        height=y;
        if(outNormal)outNormal.copy(n);
      }
    }
    return !earthOnly && this.seatContacts?.patchCells.size ?
      this.seatContacts.floor(ix,iz,x,z,maxY,outNormal,forPlayer,height) : height;
  }

  // Earliest continuous contact with a finite triangle: test its planar
  // region, the cylinders around its three edges and the spherical corners.
  // The returned result is reused by the next sweep.
  sweepSphere(start,end,radius,wallsOnly=false,forPlayer=false){
    const l=Math.max(0,this._x(Math.min(start.x,end.x)-radius));
    const r=Math.min(this.width-1,this._x(Math.max(start.x,end.x)+radius));
    const f=Math.max(0,this._z(Math.min(start.z,end.z)-radius));
    const b=Math.min(this.height-1,this._z(Math.max(start.z,end.z)+radius));
    if(l>r||f>b)return null;
    const firstCell=(f*this.width+l)*3;
    if(l===r&&f===b&&this.cellOffsets[firstCell]===this.cellOffsets[firstCell+1]&&
       !this.seatContacts?.patchCells.has(firstCell/3))return null;
    const delta=this.delta.subVectors(end,start),planes=this.planes,exclude=forPlayer?BALL_ONLY:WALK_ONLY;
    if(delta.lengthSq()<1e-18)return null;
    const low=Math.min(start.y,end.y)-radius,high=Math.max(start.y,end.y)+radius;
    // Include a little more than the endpoint tolerance of the edge solver.
    const pad=radius+.0001;
    const minX=Math.min(start.x,end.x)-pad,maxX=Math.max(start.x,end.x)+pad;
    const minZ=Math.min(start.z,end.z)-pad,maxZ=Math.max(start.z,end.z)+pad;
    this.stamp=(this.stamp+1)>>>0;
    if(!this.stamp){this.visited.fill(0);this.stamp=1;}
    this.hit.t=Infinity;this.hit.depth=0;this.hit.triangle=-1;
    const removed=this.removedFaces;
    for(let z=f;z<=b;z++)for(let x=l;x<=r;x++){
      const cell=(z*this.width+x)*3,endId=this.cellOffsets[cell+1];
      for(let k=this.cellOffsets[cell];k<endId;k++){
        const id=this.indices[k];
        const i=id*6;
        if(removed && (removed[id>>>3]&(1<<(id&7))))continue;
        if(this.visited[id]===this.stamp)continue;
        this.visited[id]=this.stamp;
        if(this.exclusiveTo && this.exclusiveTo[id]===exclude)continue;
        if(low>planes[i+5]||high<planes[i+4]||
            (wallsOnly&&(this.kinds[id]===FOLIAGE||planes[i+1]>=WALKABLE_Y)))continue;
        const n=this.n.fromArray(planes,i);
        const offset=n.dot(start)+planes[i+3],travel=n.dot(delta);
        if(Math.min(offset,offset+travel)>radius+EPS||Math.max(offset,offset+travel)<-radius-EPS)continue;
        this._vertices(id);
        const side=offset>=0?1:-1;
        const dist=Math.abs(offset),approach=-side*travel;
        const t=dist<=radius?0:(approach>0?(dist-radius)/approach:Infinity);
        if(t<=1&&t<=this.hit.t+EPS){
          const proj=this.point.copy(start).addScaledVector(delta,t).addScaledVector(n,-(offset+t*travel));
          if(this._inside(proj,n)){
            if(approach>EPS)this._take(id,t,Math.max(0,radius-dist),n.x*side,n.y*side,n.z*side);
            continue;
          }
        }
        const {A,B,C}=this;
        if((A.x<minX&&B.x<minX&&C.x<minX)||(A.x>maxX&&B.x>maxX&&C.x>maxX)||
            (A.z<minZ&&B.z<minZ&&C.z<minZ)||(A.z>maxZ&&B.z>maxZ&&C.z>maxZ))continue;
        this._edgeContact(id,start,delta,radius,A,B);
        this._edgeContact(id,start,delta,radius,B,C);
        this._edgeContact(id,start,delta,radius,C,A);
      }
    }
    if(this.seatContacts?.patchCells.size)this.seatContacts.sweep(l,r,f,b,start,end,radius,wallsOnly,forPlayer,minX,maxX,low,high,minZ,maxZ);
    if(this.hit.t===Infinity)return null;
    this.hit.soundMaterial=forPlayer?null:this._soundAt(this.hit.triangle);
    return this.hit;
  }

  // Consult the authored finish once for the winning triangle. The simpler
  // material used for bounce, footing and challenge rules remains independent.
  _soundAt(id){
    for(const part of this.parts){
      if(id<part.first || id>=part.end)continue;
      const ranges=part.sounds;
      if(!ranges?.length)break;
      const face=id-part.first;
      let lo=0,hi=ranges.length;
      while(lo+1<hi){
        const mid=(lo+hi)>>>1;
        if(ranges[mid].first<=face)lo=mid;else hi=mid;
      }
      return ranges[lo].kind;
    }
    return null;
  }

  _take(id,t,depth,nx,ny,nz){
    const hit=this.hit;
    if(t>hit.t+EPS || (Math.abs(t-hit.t)<EPS&&depth<=hit.depth))return;
    hit.t=t;hit.depth=depth;hit.normal.set(nx,ny,nz);hit.material=KINDS[this.kinds[id]];hit.triangle=id;
  }

  _edgeContact(id,start,delta,r,a,b){
    const ex=b.x-a.x,ey=b.y-a.y,ez=b.z-a.z;
    const mx=start.x-a.x,my=start.y-a.y,mz=start.z-a.z;
    const dx=delta.x,dy=delta.y,dz=delta.z;
    this._roundContact(id,r,mx,my,mz,dx,dy,dz,0,0);
    const lengthSq=ex*ex+ey*ey+ez*ez;
    if(lengthSq<EPS*EPS)return;
    const u=(mx*ex+my*ey+mz*ez)/lengthSq,du=(dx*ex+dy*ey+dz*ez)/lengthSq;
    this._roundContact(id,r,mx-u*ex,my-u*ey,mz-u*ez,dx-du*ex,dy-du*ey,dz-du*ez,u,du);
  }
  _roundContact(id,r,mx,my,mz,dx,dy,dz,u,du){
    const speedSq=dx*dx+dy*dy+dz*dz,along=mx*dx+my*dy+mz*dz;
    if(speedSq<1e-18||along>=0)return;
    const distanceSq=mx*mx+my*my+mz*mz,c=distanceSq-r*r;
    let t=0;
    if(c>0){
      const disc=along*along-speedSq*c;
      if(disc<0)return;
      t=c/(-along+Math.sqrt(disc));
    }
    if(t>1||t>this.hit.t+EPS||u+t*du < -EPS||u+t*du>1+EPS)return;
    const nx=mx+t*dx,ny=my+t*dy,nz=mz+t*dz,d=Math.hypot(nx,ny,nz);
    if(d>EPS)this._take(id,t,Math.max(0,r-d),nx/d,ny/d,nz/d);
  }
}
