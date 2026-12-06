import {FT} from '../../vendor/three.js';

const CELL_SIZE=3;
const WALKABLE_Y=.70;
const EPS=1e-8;
const KINDS=['earth','wood','foliage','stone','metal','structure','wire'];
const FOLIAGE=KINDS.indexOf('foliage');
const WIRE=KINDS.indexOf('wire');

// Each grid cell references the original indexed triangles. A shot in the
// playing area normally visits one empty cell, regardless of scenery density.
export class SurroundingCollisions {
  constructor(ground) {
    this.parts=[];
    let count=0,xmin=Infinity,xmax=-Infinity,zmin=Infinity,zmax=-Infinity;
    for(const mesh of [ground,...ground.children]){
      const wire=mesh.userData.surface==='wire';
      if(mesh!==ground && !wire && mesh.userData.surface!=='scenery')continue;
      const g=mesh.geometry,p=g.attributes.position;
      const n=(g.index?.count??p.count)/3;
      this.parts.push({p,index:g.index?.array,first:count,end:count+n,
        ranges:g.userData.surfaceRanges??[],terrain:g.userData.terrainTriangles??0,wire});
      count+=n;
      for(let i=0;i<p.count;i++){
        xmin=Math.min(xmin,p.getX(i));xmax=Math.max(xmax,p.getX(i));
        zmin=Math.min(zmin,p.getZ(i));zmax=Math.max(zmax,p.getZ(i));
      }
    }
    this.x0=Math.floor(xmin/CELL_SIZE);this.z0=Math.floor(zmin/CELL_SIZE);
    this.width=Math.floor(xmax/CELL_SIZE)-this.x0+1;
    this.height=Math.floor(zmax/CELL_SIZE)-this.z0+1;
    this.cells=new Array(this.width*this.height);
    this.visited=new Uint32Array(count);this.stamp=0;
    this.planes=new Float32Array(count*6); // unit normal, plane offset, y bounds
    this.kinds=new Uint8Array(count);
    this.A=new FT.Vector3();this.B=new FT.Vector3();this.C=new FT.Vector3();
    this.edge=new FT.Vector3();this.offset=new FT.Vector3();this.cross=new FT.Vector3();
    this.n=new FT.Vector3();this.point=new FT.Vector3();this.delta=new FT.Vector3();
    this.hit={t:0,depth:0,normal:new FT.Vector3(),material:'earth'};
    for(const part of this.parts){
      let range=-1,kind=part.wire?WIRE:KINDS.indexOf('structure');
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
        if(n.lengthSq()<1e-16)continue;
        n.normalize();
        const j=id*6,planes=this.planes;
        planes[j]=n.x;planes[j+1]=n.y;planes[j+2]=n.z;planes[j+3]=-n.dot(A);
        planes[j+4]=Math.min(A.y,B.y,C.y);planes[j+5]=Math.max(A.y,B.y,C.y);
        const l=this._x(Math.min(A.x,B.x,C.x)),r=this._x(Math.max(A.x,B.x,C.x));
        const f=this._z(Math.min(A.z,B.z,C.z)),b=this._z(Math.max(A.z,B.z,C.z));
        for(let z=f;z<=b;z++)for(let x=l;x<=r;x++){
          const i=z*this.width+x;
          (this.cells[i]??=[]).push(id);
        }
      }
    }
  }

  _x(x){return Math.floor(x/CELL_SIZE)-this.x0;}
  _z(z){return Math.floor(z/CELL_SIZE)-this.z0;}

  _vertices(id,part=id<this.parts[0].end?this.parts[0]:this.parts[1]){
    const first=(id-part.first)*3,idx=part.index,p=part.p;
    this.A.fromBufferAttribute(p,idx?idx[first]:first);
    this.B.fromBufferAttribute(p,idx?idx[first+1]:first+1);
    this.C.fromBufferAttribute(p,idx?idx[first+2]:first+2);
  }

  _withinEdge(a,b,p,n) {
    return this.cross.crossVectors(this.edge.subVectors(b,a),this.offset.subVectors(p,a)).dot(n)>=-1e-7;
  }
  _inside(p,n){
    return this._withinEdge(this.A,this.B,p,n)&&this._withinEdge(this.B,this.C,p,n)&&this._withinEdge(this.C,this.A,p,n);
  }

  terrainHeight(x,z) { return this._heightAt(x,z,Infinity,null,true); }
  floorHeight(x,z,maxY=Infinity,outNormal=null) { return this._heightAt(x,z,maxY,outNormal,false); }

  _heightAt(x,z,maxY,outNormal,earthOnly){
    let height=0;
    if(outNormal)outNormal.set(0,1,0);
    const ix=this._x(x),iz=this._z(z);
    if(ix<0||ix>=this.width||iz<0||iz>=this.height)return height;
    const cell=this.cells[iz*this.width+ix];
    if(!cell)return height;
    const planes=this.planes;
    for(const id of cell){
      const kind=this.kinds[id],i=id*6;
      if((earthOnly&&kind!==0)||kind===FOLIAGE||kind===WIRE||
          planes[i+1]<WALKABLE_Y||planes[i+4]>maxY||planes[i+5]<height)continue;
      const n=this.n.fromArray(planes,i),y=-(planes[i+3]+n.x*x+n.z*z)/n.y;
      if(y<height||y>maxY+1e-5)continue;
      this._vertices(id);
      if(this._inside(this.point.set(x,y,z),n)){
        height=y;
        if(outNormal)outNormal.copy(n);
      }
    }
    return height;
  }

  // Earliest continuous contact with a finite triangle: test its planar
  // region, the cylinders around its three edges and the spherical corners.
  // The returned result is reused by the next sweep.
  sweepSphere(start,end,radius,wallsOnly=false){
    const l=Math.max(0,this._x(Math.min(start.x,end.x)-radius));
    const r=Math.min(this.width-1,this._x(Math.max(start.x,end.x)+radius));
    const f=Math.max(0,this._z(Math.min(start.z,end.z)-radius));
    const b=Math.min(this.height-1,this._z(Math.max(start.z,end.z)+radius));
    if(l>r||f>b)return null;
    if(l===r&&f===b&&!this.cells[f*this.width+l])return null;
    const delta=this.delta.subVectors(end,start),planes=this.planes;
    if(delta.lengthSq()<1e-18)return null;
    const low=Math.min(start.y,end.y)-radius,high=Math.max(start.y,end.y)+radius;
    this.stamp=(this.stamp+1)>>>0;
    if(!this.stamp){this.visited.fill(0);this.stamp=1;}
    this.hit.t=Infinity;this.hit.depth=0;
    for(let z=f;z<=b;z++)for(let x=l;x<=r;x++){
      const cell=this.cells[z*this.width+x];
      if(!cell)continue;
      for(const id of cell){
        const i=id*6;
        if(this.visited[id]===this.stamp)continue;
        this.visited[id]=this.stamp;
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
        this._edgeContact(id,start,delta,radius,this.A,this.B);
        this._edgeContact(id,start,delta,radius,this.B,this.C);
        this._edgeContact(id,start,delta,radius,this.C,this.A);
      }
    }
    return this.hit.t===Infinity?null:this.hit;
  }

  _take(id,t,depth,nx,ny,nz){
    const hit=this.hit;
    if(t>hit.t+EPS || (Math.abs(t-hit.t)<EPS&&depth<=hit.depth))return;
    hit.t=t;hit.depth=depth;hit.normal.set(nx,ny,nz);hit.material=KINDS[this.kinds[id]];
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
