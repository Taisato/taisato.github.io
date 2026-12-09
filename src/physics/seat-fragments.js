import {FT} from '../../vendor/three.js';
import {poseFragment,translateFragmentPose} from './fragment-shape.js';

const V=FT.Vector3,SKIN=.0018;
const vec=()=>new V(),zero=vec(),up=new V(0,1,0);
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
function boxesMeet(a,A,b,B,margin=0){
  return a.x<=B.x+margin&&A.x>=b.x-margin&&a.y<=B.y+margin&&A.y>=b.y-margin&&a.z<=B.z+margin&&A.z>=b.z-margin;
}
function castBox(a,b,r,lo,hi){
  return Math.min(a.x,b.x)-r<=hi.x&&Math.max(a.x,b.x)+r>=lo.x&&Math.min(a.y,b.y)-r<=hi.y&&Math.max(a.y,b.y)+r>=lo.y&&Math.min(a.z,b.z)-r<=hi.z&&Math.max(a.z,b.z)+r>=lo.z;
}
const cross=vec(),unit=vec(),move=vec(),along=vec(),entry=vec(),previous=vec();
let enter,exit,depth,previousDepth,overlap;
function axis(a,b,d,spanA,spanB){
  const pp=a.points,qq=b.points;
  let amin,amax,bmin,bmax;
  if(spanA){amin=spanA[0];amax=spanA[1];}
  else{amin=amax=dot(pp[0],d);for(let i=1;i<pp.length;i++){const x=dot(pp[i],d);if(x<amin)amin=x;if(x>amax)amax=x;}}
  if(spanB){bmin=spanB[0];bmax=spanB[1];}
  else{bmin=bmax=dot(qq[0],d);for(let i=1;i<qq.length;i++){const x=dot(qq[i],d);if(x<bmin)bmin=x;if(x>bmax)bmax=x;}}
  const pos=bmax-amin,neg=amax-bmin,speed=dot(move,d);
  if(pos+speed<previousDepth){previousDepth=pos+speed;previous.copy(d);}
  if(neg-speed<previousDepth){previousDepth=neg-speed;previous.copy(d).negate();}
  if(pos < -SKIN || neg < -SKIN)overlap=false;
  if(pos<depth){depth=pos;along.copy(d);}
  if(neg<depth){depth=neg;along.copy(d).negate();}
  if(Math.abs(speed)<1e-10)return pos>=-SKIN&&neg>=-SKIN;
  const t0=1+(-neg-SKIN)/speed,t1=1+(pos+SKIN)/speed;
  const first=Math.min(t0,t1);
  if(first>enter){enter=first;entry.copy(d).multiplyScalar(speed>0?-1:1);}
  exit=Math.min(exit,Math.max(t0,t1));
  return enter<=exit&&exit>=0&&enter<=1;
}
const difference=vec();
// A hull edge and a triangle edge contribute a separating plane only
// when they support opposite sides along their cross product (a face of
// the Minkowski difference). Then the two edge endpoints already give the
// exact support distances. This avoids projecting every vertex on every
// edge pair, especially where a shard meets the triangulated torn surface.
function triangleEdges(hull,tri){
  for(const e of hull.worldCreases){
    for(let i=0;i<3;i++){
      const p=tri.points[i];
      cross.crossVectors(e.dir,tri.worldEdges[i]);
      const len=cross.lengthSq();
      if(len<1e-10)continue;
      const opposite=tri.points[(i+2)%3];
      if(difference.subVectors(opposite,p).dot(cross)>0)cross.negate();
      if(e.in1.dot(cross)<-1e-10||e.in2.dot(cross)<-1e-10)continue;
      unit.copy(cross).multiplyScalar(1/Math.sqrt(len));
      const pos=unit.dot(difference.subVectors(p,e.a)),speed=dot(move,unit);
      if(pos+speed<previousDepth){previousDepth=pos+speed;previous.copy(unit);}
      if(pos<depth){depth=pos;along.copy(unit);}
      if(pos< -SKIN)overlap=false;
      if(Math.abs(speed)<1e-10){
        if(pos< -SKIN)return false;
      }else{
        const time=1+(pos+SKIN)/speed;
        if(speed<0){
          if(time>enter){enter=time;entry.copy(unit);}
        }else exit=Math.min(exit,time);
        if(enter>exit||exit<0||enter>1)return false;
      }
    }
  }
  return true;
}
// Continuous linear separating-axis test. The additional angular substeps keep
// the swept chord of a rotating edge below the contact skin.
function collide(a,b,da,db){
  move.subVectors(da,db);enter=-Infinity;exit=Infinity;depth=Infinity;previousDepth=Infinity;overlap=true;
  for(let i=0;i<b.worldNormals.length;i++)if(!axis(a,b,b.worldNormals[i],null,b.worldSpans[i]))return false;
  for(let i=0;i<a.worldNormals.length;i++)if(!axis(a,b,a.worldNormals[i],a.worldSpans[i],null))return false;
  if(b===tri){
    if(!triangleEdges(a,b))return false;
  }else for(const e of a.worldEdges)for(const f of b.worldEdges){
    cross.crossVectors(e,f);const len=cross.lengthSq();if(len<1e-10)continue;
    unit.copy(cross).multiplyScalar(1/Math.sqrt(len));if(!axis(a,b,unit))return false;
  }
  if(enter>=0&&enter<=1){
    const swept=Math.max(0,-entry.dot(move)*(1-enter)-SKIN);
    if(!overlap||entry.dot(along)<.1){along.copy(entry);depth=swept;}
  }else if(previousDepth>=-SKIN&&previousDepth<.008&&move.dot(previous)<-.0001&&(!overlap||previous.dot(along)<-.25)){
    along.copy(previous);depth=previousDepth-move.dot(previous);
  }else if(!overlap)return false;
  return true;
}
const basisU=vec(),basisV=vec();
const turn=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
function feature(points,n,side){
  let height=-Infinity;
  for(const p of points)height=Math.max(height,side*p.dot(n));
  const result=[];
  for(const p of points)if(side*p.dot(n)>=height-.0035){
    result.push({x:p.dot(basisU),y:p.dot(basisV)});
  }
  result.sort((a,b)=>a.x-b.x||a.y-b.y);
  const pts=[];
  for(const p of result)if(!pts.length||Math.abs(p.x-pts.at(-1).x)+Math.abs(p.y-pts.at(-1).y)>1e-7)pts.push(p);
  if(pts.length<3)return {pts,height:side*height};
  const hull=[];
  for(const p of pts){while(hull.length>1&&turn(hull.at(-2),hull.at(-1),p)<=1e-9)hull.pop();hull.push(p);}
  const lower=hull.length;
  for(let i=pts.length-2;i>=0;i--){
    while(hull.length>lower&&turn(hull.at(-2),hull.at(-1),pts[i])<=1e-9)hull.pop();
    hull.push(pts[i]);
  }
  hull.pop();return {pts:hull,height:side*height};
}
const contactPoint=vec();
function manifold(a,b,n,add){
  basisU.set(Math.abs(n.y)<.8?0:1,Math.abs(n.y)<.8?1:0,0).cross(n).normalize();basisV.crossVectors(n,basisU);
  const aa=feature(a.points,n,-1),bb=feature(b.points,n,1),p=aa.pts,q=bb.pts;
  const h=(aa.height+bb.height)*.5;
  let count=0,x=0,y=0,best=Infinity;
  function emit(x,y){contactPoint.copy(n).multiplyScalar(h).addScaledVector(basisU,x).addScaledVector(basisV,y);add(contactPoint);count++;}
  function pointsOnEdges(P,Q){
    for(const v of P){
      let inside=Q.length>=3;
      for(let j=0;j<Q.length;j++){
        const w=Q[j],end=Q[(j+1)%Q.length],dx=end.x-w.x,dy=end.y-w.y;
        if(turn(w,end,v)<-1e-6)inside=false;
        const t=Math.max(0,Math.min(1,((v.x-w.x)*dx+(v.y-w.y)*dy)/(dx*dx+dy*dy||1)));
        const nx=w.x+t*dx,ny=w.y+t*dy,d=(v.x-nx)**2+(v.y-ny)**2;
        if(d<best){best=d;x=(v.x+nx)*.5;y=(v.y+ny)*.5;}
      }
      if(inside)emit(v.x,v.y);
    }
  }
  pointsOnEdges(p,q);pointsOnEdges(q,p);
  for(let i=0;i<p.length&&p.length>1;i++)for(let j=0;j<q.length&&q.length>1;j++){
    const a=p[i],b=p[(i+1)%p.length],c=q[j],d=q[(j+1)%q.length];
    const rx=b.x-a.x,ry=b.y-a.y,sx=d.x-c.x,sy=d.y-c.y,det=rx*sy-ry*sx;
    if(Math.abs(det)<1e-9)continue;
    const dx=c.x-a.x,dy=c.y-a.y,t=(dx*sy-dy*sx)/det,u=(dx*ry-dy*rx)/det;
    if(t>=0&&t<=1&&u>=0&&u<=1)emit(a.x+t*rx,a.y+t*ry);
  }
  if(!count)emit(x,y);
}

const tri={points:[null,null,null],worldNormals:[vec()],worldSpans:[[0,0]],worldEdges:[vec(),vec(),vec()],min:vec(),max:vec()};
function triangle(a,b,c){
  tri.points[0]=a;tri.points[1]=b;tri.points[2]=c;
  const e=tri.worldEdges;e[0].subVectors(b,a);e[1].subVectors(c,b);e[2].subVectors(a,c);
  const n=tri.worldNormals[0].crossVectors(e[0],e[1]);if(n.lengthSq()<1e-12)return false;
  n.normalize();tri.worldSpans[0][0]=tri.worldSpans[0][1]=n.dot(a);
  for(const d of e)d.normalize();
  tri.min.copy(a).min(b).min(c);tri.max.copy(a).max(b).max(c);return true;
}
const temp=vec(),torque=vec(),av=vec(),bv=vec(),rel=vec(),imp=vec(),tangent=vec(),axisStep=vec();
const rotation=new FT.Quaternion(),invertQ=new FT.Quaternion(),sweptMin=vec(),sweptMax=vec();
const localFrom=vec(),localTo=vec(),travel=vec(),at=vec(),nearest=vec(),separation=vec(),normal=vec(),contactTri=new FT.Triangle();

function inertia(body,v,out){return out.copy(v).applyQuaternion(body.inverseQ).applyMatrix4(body.inverseInertia).applyQuaternion(body.q);}
function impulseAt(body,p,j,scale){
  body.vel.addScaledVector(j,body.invMass*scale);
  torque.subVectors(p,body.position).cross(j);inertia(body,torque,temp);
  body.spin.addScaledVector(temp,scale);
}
function effective(body,p,n){
  torque.subVectors(p,body.position).cross(n);
  return body.invMass+inertia(body,torque,temp).dot(torque);
}
function velocity(body,p,out){
  return out.crossVectors(body.spin,temp.subVectors(p,body.position)).add(body.vel);
}
function relative(a,b,p){
  velocity(a,p,av);
  if(b)velocity(b,p,bv);else bv.set(0,0,0);
  return rel.subVectors(av,bv);
}
function sync(p){
  const e=p.mesh.matrix.makeRotationFromQuaternion(p.q).elements,c=p.center;
  e[12]=p.position.x-e[0]*c.x-e[4]*c.y-e[8]*c.z;
  e[13]=p.position.y-e[1]*c.x-e[5]*c.y-e[9]*c.z;
  e[14]=p.position.z-e[2]*c.x-e[6]*c.y-e[10]*c.z;p.mesh.matrixWorldNeedsUpdate=true;
}

export class FragmentSolver{
  constructor(owner){
    this.owner=owner;this.pool=[];this.count=0;this.onContact=null;
    this.hit={body:null,t:1,normal:vec(),point:vec(),depth:0};
  }
  reset(){
    this.pool.length=0;this.count=0;this.hit.body=null;
  }
  prepare(body){
    body.move??=vec();body.move.set(0,0,0);
    body.inverseQ??=new FT.Quaternion();body.inverseQ.copy(body.q).invert();body.quiet=0;
    body.supported=false;body.sweepPad=0;poseFragment(body);
  }
  wake(body){
    if(!body.awake){body.awake=true;this.owner.moving++;body.quiet=0;}
  }
  wakeStack(body){
    this.wake(body);
    for(const other of this.owner.debris){
      if(other.awake||!other.worldMin||!boxesMeet(body.worldMin,body.worldMax,other.worldMin,other.worldMax,.011))continue;
      this.wakeStack(other);
    }
  }
  wakeAround(point,radius){
    for(const body of this.owner.debris)if(body.worldMin&&castBox(point,point,radius,body.worldMin,body.worldMax))this.wakeStack(body);
  }
  pointVelocity(body,point,out){return velocity(body,point,out);}
  impulseDenominator(body,point,n){return effective(body,point,n);}
  push(body,point,impulse){
    if(impulse.lengthSq()<1e-12)return;
    this.wakeStack(body);body.quiet=0;impulseAt(body,point,impulse,1);
    body.vel.clampLength(0,28);body.spin.clampLength(0,65);
  }
  mightHit(from,to,radius){
    for(const b of this.owner.debris)if(b.worldMin&&castBox(from,to,radius,b.worldMin,b.worldMax))return true;
    return false;
  }
  sweepSphere(from,to,radius,ignoreBody){
    let best=Infinity,penetration=-1;this.hit.body=null;
    for(const b of this.owner.debris){
      if(!b.worldMin||ignoreBody?.(b)||!castBox(from,to,radius,b.worldMin,b.worldMax))continue;
      invertQ.copy(b.q).invert();localFrom.subVectors(from,b.position).applyQuaternion(invertQ);
      localTo.subVectors(to,b.position).applyQuaternion(invertQ);travel.subVectors(localTo,localFrom);
      for(const ids of b.faceIds){
        const [i,j,k]=ids;contactTri.set(b.localVerts[i],b.localVerts[j],b.localVerts[k]);
        const lo=sweptMin.copy(contactTri.a).min(contactTri.b).min(contactTri.c),hi=sweptMax.copy(contactTri.a).max(contactTri.b).max(contactTri.c);
        if(!castBox(localFrom,localTo,radius,lo,hi))continue;
        let t=0;
        // Distance to a convex triangle along a straight segment is convex.
        // Its tangent gives a conservative first time of sphere contact.
        for(let it=0;it<18&&t<=1&&t<=best+1e-8;it++){
          at.copy(localFrom).addScaledVector(travel,t);contactTri.closestPointToPoint(at,nearest);
          separation.subVectors(at,nearest);const d=separation.length();
          if(d>1e-9)normal.copy(separation).multiplyScalar(1/d);
          else{contactTri.getNormal(normal);if(normal.dot(travel)>0)normal.negate();}
          if(d<=radius+.000012){
            const pen=Math.max(0,radius-d);
            if(t<best-1e-8||(Math.abs(t-best)<=1e-8&&pen>penetration+1e-8)){
              best=t;penetration=pen;this.hit.body=b;this.hit.t=t;this.hit.depth=pen;
              this.hit.point.copy(nearest).applyQuaternion(b.q).add(b.position);
              this.hit.normal.copy(normal).applyQuaternion(b.q);
            }
            break;
          }
          const closing=-normal.dot(travel);if(closing<=1e-10)break;t+=(d-radius)/closing;
        }
      }
    }
    return this.hit.body?this.hit:null;
  }
  contact(a,b,p,n,pen,id,surface){
    for(let i=0;i<this.count;i++){
      const c=this.pool[i];if(c.a!==a||c.b!==b||c.n.dot(n)<.992||c.p.distanceToSquared(p)>.0012)continue;
      if(pen>c.depth){c.depth=pen;c.p.copy(p);c.n.copy(n);c.id=id;c.surface=surface;}
      return;
    }
    const index=this.count++,c=this.pool[index]??(this.pool[index]={p:vec(),n:vec(),friction:vec()});
    c.a=a;c.b=b;c.p.copy(p);c.n.copy(n);c.depth=Math.max(0,pen);c.id=id;c.surface=surface;c.j=0;c.friction.set(0,0,0);
  }
  staticContacts(a){
    for(const h of a.hulls)if(h.min.y<=SKIN)for(const p of h.points)if(p.y<=Math.min(SKIN,h.min.y+.005)){
      contactPoint.copy(p);contactPoint.y=0;this.contact(a,null,contactPoint,up,-p.y,-1,'earth');
    }
    if(!this.owner.collider?.forEachSolidTriangle)return;
    const pad=a.sweepPad;
    sweptMin.copy(a.worldMin).subScalar(pad);sweptMax.copy(a.worldMax).addScalar(pad);
    this.owner.collider.forEachSolidTriangle(sweptMin,sweptMax,(x,y,z,id,surface)=>{
      if(!triangle(x,y,z))return;
      for(const h of a.hulls){
        if(!boxesMeet(h.min,h.max,tri.min,tri.max,pad)||!collide(h,tri,a.move,zero))continue;
        manifold(h,tri,along,p=>this.contact(a,null,p,along,depth,id,surface));
      }
    });
  }
  pair(a,b){
    const pad=a.sweepPad+b.sweepPad;
    if(!boxesMeet(a.worldMin,a.worldMax,b.worldMin,b.worldMax,pad))return;
    const start=this.count;
    for(const h of a.hulls)for(const g of b.hulls){
      if(!boxesMeet(h.min,h.max,g.min,g.max,pad)||!collide(h,g,a.move,b.move))continue;
      manifold(h,g,along,p=>this.contact(a,b,p,along,depth,-1,b.kind));
    }
    if(this.count>start){
      for(let i=start;i<this.count;i++){
        const c=this.pool[i];
        if((!a.awake||!b.awake)&&(-relative(a,b,c.p).dot(c.n)>.08||c.depth>.006)){
          this.wakeStack(a);this.wakeStack(b);break;
        }
      }
    }
  }
  solve(dt){
    for(let i=0;i<this.count;i++){
      const c=this.pool[i],{a,b,p,n}=c;
      const soft=c.surface==='earth'||c.surface==='foliage',smooth=c.surface==='metal'||c.surface==='wire';
      const restitution=soft?.09:a.kind==='metal'&&smooth?.31:.21;
      const speed=-relative(a,b,p).dot(n);c.target=speed>.75?speed*restitution:0;
      c.mu=soft?.71:smooth&&a.kind==='metal'?.40:a.kind==='metal'?.48:.58;
      c.den=(a.awake?effective(a,p,n):0)+(b?.awake?effective(b,p,n):0);
      if(n.y>.48)a.supported=true;if(b&&n.y<-.48)b.supported=true;
    }
    for(let pass=0;pass<6;pass++)for(let j=0;j<this.count;j++){
      const i=pass%2?this.count-j-1:j,c=this.pool[i],{a,b,p,n}=c;
      if(c.den<=0)continue;
      const old=c.j;c.j=Math.max(0,old+(c.target-relative(a,b,p).dot(n))/c.den);
      const change=c.j-old;
      if(Math.abs(change)>1e-9){if(a.awake)impulseAt(a,p,n,change);if(b?.awake)impulseAt(b,p,n,-change);}
      relative(a,b,p);tangent.copy(rel).addScaledVector(n,-rel.dot(n));const vt=tangent.length();
      if(vt<1e-8)continue;tangent.multiplyScalar(1/vt);
      const den=(a.awake?effective(a,p,tangent):0)+(b?.awake?effective(b,p,tangent):0);
      imp.copy(c.friction).addScaledVector(tangent,-vt/den).clampLength(0,c.mu*c.j);
      tangent.subVectors(imp,c.friction);c.friction.copy(imp);
      if(a.awake)impulseAt(a,p,tangent,1);if(b?.awake)impulseAt(b,p,tangent,-1);
    }
    for(let i=0;i<this.count;i++){
      const c=this.pool[i],{a,b,n}=c;
      if(this.onContact&&c.j>.0001)this.onContact(a,b,c.p,n,c.j,c.id);
      if(n.y>.48&&c.j>.002)a.contacts++;if(b&&n.y<-.48&&c.j>.002)b.contacts++;
      let distance=c.depth-.00065;if(distance<=0)continue;
      // Apply one positional correction per support plane, independent of how
      // many triangles tessellate that face.
      for(let j=0;j<i&&distance>0;j++){
        const h=this.pool[j];
        if(h.a===a&&h.b===b&&h.n.dot(n)>.96)distance=Math.min(distance,c.depth-h.depth);
      }
      if(distance<=0)continue;
      const ia=a.awake?a.invMass:0,ib=b?.awake?b.invMass:0;if(ia+ib===0)continue;
      const split=.84*Math.min(distance,.12)/(ia+ib);
      if(ia)a.position.addScaledVector(n,split*ia);if(ib)b.position.addScaledVector(n,-split*ib);
    }
  }
  step(dt){
    if(!this.owner.moving||dt<=0)return;
    let rate=1;
    for(const b of this.owner.debris)if(b.awake)rate=Math.max(rate,(b.vel.length()+b.spin.length()*b.radius)/.026,b.spin.length()/.075);
    const steps=Math.max(1,Math.min(16,Math.ceil(dt*Math.max(100,rate)))),h=dt/steps;
    for(let k=0;k<steps&&this.owner.moving;k++){
      this.count=0;
      for(const b of this.owner.debris){
        b.move.set(0,0,0);b.sweepPad=SKIN;if(!b.awake)continue;
        b.supported=false;b.vel.y-=9.81*h;b.move.copy(b.vel).multiplyScalar(h);b.position.add(b.move);
        const omega=b.spin.length();
        if(omega>1e-8){axisStep.copy(b.spin).divideScalar(omega);rotation.setFromAxisAngle(axisStep,omega*h);b.q.premultiply(rotation).normalize();}
        b.inverseQ.copy(b.q).invert();b.sweepPad+=b.move.length()+omega*h*b.radius;poseFragment(b);this.staticContacts(b);
      }
      const bodies=this.owner.debris;
      for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++)if(bodies[i].awake||bodies[j].awake)this.pair(bodies[i],bodies[j]);
      this.solve(h);
      for(const b of bodies)if(b.awake){
        if(b.supported&&b.vel.lengthSq()<.025&&b.spin.lengthSq()<.65)b.quiet+=h;else b.quiet=0;
        if(b.quiet>.42){b.awake=false;this.owner.moving--;b.vel.set(0,0,0);b.spin.set(0,0,0);}
        translateFragmentPose(b);sync(b);
      }
    }
  }
}
