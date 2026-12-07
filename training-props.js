import { FT } from '../../vendor/three.js';
import { TRAINING_SHAPES } from '../world/training-shapes.js';
import { FootballBoots } from '../player/boots.js';

const V=FT.Vector3, Q=FT.Quaternion, clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const UP=new V(0,1,0), LOCAL_FACE=new V(0,0,1);
const MAX_SCRAPS=36, bounds=new WeakMap(), shapes=new Map();
const weights=new WeakMap(), weightNormal=new V();
const BOOT_SKIN=.0015, BODY_HEIGHTS=[1.12,.73,.33];
const STRIKE_SOUND_INTERVAL=.085;
const contactProbes=new WeakMap();

// Each sphere encloses one longitudinal slice. It only rejects empty space;
// confirmation uses the calibrated shoe or shin surface used for ball contact.
function probesFor(surface){
  if(contactProbes.has(surface))return contactProbes.get(surface);
  const {min,max}=surface.bounds,span=max.map((n,i)=>n-min[i]),axis=span.indexOf(Math.max(...span));
  const count=4,half=span.map((n,i)=>n/(i===axis?2*count:2));
  const reach=Math.hypot(...half)+BOOT_SKIN,probes=[];
  for(let i=0;i<count;i++){
    const center=new V().fromArray(min.map((v,k)=>(v+max[k])*.5));
    center.setComponent(axis,min[axis]+(i+.5)*span[axis]/count);probes.push(center);
  }
  const radius=Math.max(...probes.map(point=>point.length()+reach));
  const result={probes,reach,radius};contactProbes.set(surface,result);return result;
}

function boxGap(p,box,padZ=0){
  return Math.max(box.minX-p.x,p.x-box.maxX,box.minY-p.y,p.y-box.maxY,box.minZ-padZ-p.z,p.z-box.maxZ-padZ);
}
function emptyBox(){
  return {minX:Infinity,minY:Infinity,minZ:Infinity,maxX:-Infinity,maxY:-Infinity,maxZ:-Infinity};
}
function grow(box,x,y,z,r){
  box.minX=Math.min(box.minX,x-r);box.maxX=Math.max(box.maxX,x+r);
  box.minY=Math.min(box.minY,y-r);box.maxY=Math.max(box.maxY,y+r);
  box.minZ=Math.min(box.minZ,z-r);box.maxZ=Math.max(box.maxZ,z+r);
}
function tearResistance(kind,sheet){return sheet?11:kind==='cardboard'?14:kind==='hurdle'?22:24;}

// Closest point to the actual die-cut outline, including re-entrant edges.
function sheetPoint(x,y,polygon,out){
  let inside=false,best=Infinity,px=x,py=y;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[j],b=polygon[i],dx=b[0]-a[0],dy=b[1]-a[1];
    if((a[1]>y)!==(b[1]>y) && x<a[0]+(y-a[1])*dx/dy)inside=!inside;
    const t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1),0,1);
    const sx=a[0]+t*dx,sy=a[1]+t*dy,ds=(sx-x)**2+(sy-y)**2;
    if(ds<best){best=ds;px=sx;py=sy;}
  }
  out.set(inside?x:px,inside?y:py,0);
  return inside?0:best;
}

function bendAt(piece,p,bend){
  if(!bend)return p[2];
  const h=piece.maxY-piece.minY;
  if(h>.035)return p[2]+bend*clamp((p[1]-piece.minY)/h,0,1);
  const box=bounds.get(piece);
  return p[2]+bend*clamp((p[0]-box.bendStart)/box.bendSpan,0,1);
}

// The return value is signed distance to the material surface, not to the
// bounding box. Keep the surface point too, for the impulse normal and lever.
function partDistance(p,piece,bend,out){
  if(piece.loops)return weights.get(piece).query(p,out,weightNormal);
  if(piece.polygon){
    const planar=sheetPoint(p.x,p.y,piece.polygon,out);
    const half=piece.thickness*.5,offset=p.z-piece.z;
    if(!planar&&Math.abs(offset)<half){
      out.z=piece.z+(offset<0?-half:half);
      return Math.abs(offset)-half;
    }
    out.z=piece.z+clamp(offset,-half,half);
    return Math.sqrt(planar+(p.z-out.z)**2);
  }
  let best=Infinity;
  for(const seg of piece.segments){
    const a=seg.a,b=seg.b,az=bendAt(piece,a,bend),bz=bendAt(piece,b,bend);
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=bz-az;
    const t=clamp(((p.x-a[0])*dx+(p.y-a[1])*dy+(p.z-az)*dz)/(dx*dx+dy*dy+dz*dz||1),0,1);
    const x=a[0]+t*dx,y=a[1]+t*dy,z=az+t*dz;
    const nx=p.x-x,ny=p.y-y,nz=p.z-z,length=Math.sqrt(nx*nx+ny*ny+nz*nz),d=length-seg.radius;
    if(d<best){
      best=d;
      if(length>1e-8)out.set(x+nx/length*seg.radius,y+ny/length*seg.radius,z+nz/length*seg.radius);
      else out.set(x,y,z+seg.radius);
    }
  }
  return best;
}

function eachPoint(piece,bend,visit){
  if(piece.loops){
    for(const loop of piece.loops)for(const [x,y,z] of loop)visit(x,y,z,0);
  }else if(piece.polygon){
    const h=piece.thickness*.5;
    for(const [x,y] of piece.polygon){visit(x,y,piece.z-h,0);visit(x,y,piece.z+h,0);}
  }else for(const seg of piece.segments)for(const p of [seg.a,seg.b])visit(p[0],p[1],bendAt(piece,p,bend),seg.radius);
}

function shapeFor(kind){
  if(shapes.has(kind))return shapes.get(kind);
  const pieces=TRAINING_SHAPES[kind].pieces;
  const neighbors=pieces.map(()=>new Set()),edgeOwners=new Map();
  const sample=new V(),near=new V(),shapeBox=emptyBox();let extent=0;
  for(const [i,piece] of pieces.entries()){
    const c=piece.center,box=emptyBox();box.radius=0;
    eachPoint(piece,0,(x,y,z,r)=>{
      grow(box,x,y,z,r);grow(shapeBox,x,y,z,r);
      box.radius=Math.max(box.radius,Math.hypot(x-c[0],y-c[1],z-c[2])+r);
      extent=Math.max(extent,Math.hypot(x,y,z)+r);
    });
    bounds.set(piece,box);
    if(piece.loops){
      weights.set(piece,FootballBoots.makeContact(new Float32Array(piece.loops.flat(2)),
        {min:[box.minX,box.minY,box.minZ],max:[box.maxX,box.maxY,box.maxZ]},true));
    }
    if(piece.segments){
      const xs=piece.segments.flatMap(s=>[s.a[0],s.b[0]]);
      box.bendStart=Math.min(...xs);box.bendSpan=Math.max(...xs)-box.bendStart||1;
    }
    if(!piece.polygon)continue;
    for(let n=0;n<piece.polygon.length;n++){
      const a=piece.polygon[n].join(','),b=piece.polygon[(n+1)%piece.polygon.length].join(',');
      const key=a<b?a+'/'+b:b+'/'+a,other=edgeOwners.get(key);
      if(other===undefined)edgeOwners.set(key,i);
      else {neighbors[i].add(other);neighbors[other].add(i);}
    }
  }
  // Sample the tubing for actual welds, including crossbar/rail junctions
  // away from an endpoint. Also find the fasteners behind the cardboard.
  for(const [i,piece] of pieces.entries())for(const seg of piece.segments||[]){
    const a=seg.a,b=seg.b,count=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/.035);
    for(let j=0;j<pieces.length;j++){
      if(j===i||neighbors[i].has(j))continue;
      for(let n=0;n<=count;n++){
        const t=n/(count||1);sample.set(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t);
        if(partDistance(sample,pieces[j],0,near)>seg.radius+.012)continue;
        neighbors[i].add(j);neighbors[j].add(i);break;
      }
    }
  }
  const shape={pieces,neighbors,extent:extent+.65,box:shapeBox};
  const intact={kind,shape,missing:[],bends:[],rest:[0,0]};
  refreshSupport(intact);
  shape.support=intact.support;shape.contactHull=intact.contactHull;shape.rest=intact.rest;
  shapes.set(kind,shape);return shape;
}

function groundHeight(points,angle){
  const c=Math.cos(angle),s=Math.sin(angle);let lift=0;
  for(const p of points)lift=Math.max(lift,p[1]*s-p[0]*c+p[2]);
  return lift;
}

function refreshSupport(prop){
  // Points sharing depth and radius need only their height extremes. This
  // reduces the hundreds of artwork vertices to a small support profile.
  const ranges=new Map(),edges=new Map();
  for(const [i,p] of prop.shape.pieces.entries())if(!prop.missing[i])eachPoint(p,prop.bends[i],(x,y,z,r)=>{
    const key=z+','+r,range=ranges.get(key);
    if(range){range[0]=Math.min(range[0],y);range[1]=Math.max(range[1],y);}
    else ranges.set(key,[y,y,z,r]);
    edges.set(x+','+y+','+key,[x,y,z,r]);
  });
  prop.contactHull=Array.from(edges.values());prop.support=[];
  for(const [lo,hi,z,r] of ranges.values())prop.support.push([lo,z,r],[hi,z,r]);
  const massHeight=prop.kind==='hurdle'?.20:prop.kind==='cardboard'?.78:.58;
  for(const side of [-1,1]){
    let best=Infinity;
    for(let i=0;i<=65;i++){
      const angle=side*(1.39+i*.012),height=massHeight*Math.cos(angle)+groundHeight(prop.support,angle);
      if(height<best){best=height;prop.rest[side<0?0:1]=angle;}
    }
  }
}

export class TrainingObstacles {
  constructor(onPlayerImpact=null){
    this.onPlayerImpact=onPlayerImpact;this.props=[];this.fragments=[];this.time=0;
    // Build the common weld/tear graph with the other game systems, before
    // the first obstacle level is revealed in a headset.
    for(const kind of Object.keys(TRAINING_SHAPES))shapeFor(kind);
    this.head=new V();this.headPrimed=false;
    this.from=new V();this.to=new V();this.delta=new V();this.sample=new V();this.near=new V();this.localNormal=new V();
    this.normal=new V();this.contact=new V();this.surface=new V();this.relative=new V();this.spinAxis=new V();
    this.worldFrom=new V();this.worldTo=new V();this.drive=new V();this.arm=new V();
    this.q=new Q();this.tempQ=new Q();this.hitQ=new Q();this.nearestPart=-1;this.hitPart=-1;
    this.bootQ=new Q();this.bootInverse=new Q();this.partInverse=new Q();
    this.bootAnkle=new V();this.bootOrigin=new V();this.partOrigin=new V();this.probe=new V();
    this.bootLocal=new V();this.bootPoint=new V();this.bootNormal=new V();this.bootVelocity=new V();
    this.bootWorldPoint=new V();this.bootDrive=new V();this.bootAngular=new V();
    this.worldBootQ=new Q();this.localStrike=new V();
  }

  resetPlayerContact(){this.headPrimed=false;for(const prop of this.props)prop.footContact.clear();}
  clear(){this.props.length=0;this.fragments.length=0;this.resetPlayerContact();}
  setLayout(defs){
    this.clear();
    for(const def of defs)this.add(def);
  }
  add(def){
    const shape=shapeFor(def.kind),yaw=def.yaw||0;
    const prop={...def,yaw,previousYaw:yaw,previousX:def.x,previousZ:def.z,shape,sin:Math.sin(yaw),cos:Math.cos(yaw),
      slideX:0,slideZ:0,yawSpeed:0,hingeX:1,hingeZ:0,angle:0,previousAngle:0,lift:0,previousLift:0,
      angularVelocity:0,tipped:false,settled:false,bends:new Float32Array(shape.pieces.length),
      missing:new Uint8Array(shape.pieces.length),revision:0,rest:shape.rest.slice(),support:shape.support,contactHull:shape.contactHull,
      footContact:new Map(),lastPlayer:-Infinity,lastSound:-Infinity,lastDeflection:-Infinity};
    prop.quaternion=new Q().setFromAxisAngle(UP,yaw);prop.previousQuaternion=prop.quaternion.clone();
    this.props.push(prop);
    return prop;
  }

  contactClearance(p){
    let result=Infinity;
    for(const prop of this.props)result=Math.min(result,Math.hypot(p.x-prop.x,p.z-prop.z)-prop.shape.extent);
    return result;
  }

  local(prop,p,alpha,out){
    out.set(p.x-prop.previousX-(prop.x-prop.previousX)*alpha,
      p.y-prop.previousLift-(prop.lift-prop.previousLift)*alpha,p.z-prop.previousZ-(prop.z-prop.previousZ)*alpha);
    return out.applyQuaternion(this.q.slerpQuaternions(prop.previousQuaternion,prop.quaternion,alpha).invert());
  }

  nearest(prop,p,limit=Infinity){
    let best=limit;this.nearestPart=-1;
    for(let i=0;i<prop.shape.pieces.length;i++){
      if(prop.missing[i])continue;
      const piece=prop.shape.pieces[i];
      if(boxGap(p,bounds.get(piece),Math.abs(prop.bends[i]))>Math.max(0,best))continue;
      const distance=partDistance(p,piece,prop.bends[i],this.near);
      if(distance<best){best=distance;this.contact.copy(this.near);this.nearestPart=i;}
    }
    return this.nearestPart<0?Infinity:best;
  }

  sweep(prop,start,end,radius,a0,a1){
    const margin=prop.shape.extent+radius;
    if(prop.x+margin<Math.min(start.x,end.x)||prop.x-margin>Math.max(start.x,end.x)||
       prop.z+margin<Math.min(start.z,end.z)||prop.z-margin>Math.max(start.z,end.z))return false;
    this.local(prop,start,a0,this.from);this.local(prop,end,a1,this.to);
    this.delta.subVectors(this.to,this.from);const travel=this.delta.length();
    let t=0;
    // Conservative advancement against the union of the sheet cells and
    // capsules. Thin cardboard and metal survive even a one-tick power shot.
    for(let i=0;i<18;i++){
      this.sample.copy(this.from).addScaledVector(this.delta,t);
      const distance=this.nearest(prop,this.sample),gap=distance-radius;
      if(gap<=.00012){
        this.localNormal.subVectors(this.sample,this.contact);
        if(this.localNormal.lengthSq()<1e-12)this.localNormal.copy(this.delta).negate();
        if(this.localNormal.lengthSq()<1e-12)this.localNormal.set(0,0,1);
        this.localNormal.normalize();if(distance<0)this.localNormal.negate();
        this.hitPart=this.nearestPart;this.hitT=t;
        this.hitAlpha=a0+(a1-a0)*t;
        this.hitQ.slerpQuaternions(prop.previousQuaternion,prop.quaternion,this.hitAlpha);
        this.normal.copy(this.localNormal).applyQuaternion(this.hitQ);
        return true;
      }
      if(gap>travel*(1-t)||travel<1e-8)break;
      t+=gap/travel;
    }
    return false;
  }

  detach(prop,index,velocity){
    if(prop.missing[index])return;
    prop.missing[index]=1;prop.revision++;
    const piece=prop.shape.pieces[index],center=new V().fromArray(piece.center);
    const quaternion=prop.quaternion.clone();
    const position=center.applyQuaternion(quaternion);position.x+=prop.x;position.y+=prop.lift;position.z+=prop.z;
    const direction=(index%2?1:-1),jitter=Math.sin(index*13.53+(prop.seed||0)%53);
    const sheet=!!piece.polygon;
    const linear=velocity.clone().multiplyScalar(sheet?.15:.12).clampLength(0,sheet?7:5);
    linear.x+=jitter*(sheet?.70:.28);linear.y+=sheet?.44:.20;
    if(this.fragments.length>=MAX_SCRAPS){
      const oldestResting=this.fragments.findIndex(f=>f.sleeping);this.fragments.splice(oldestResting<0?0:oldestResting,1);
    }
    this.fragments.push({prop,part:index,position,previousPosition:position.clone(),quaternion,previousQuaternion:quaternion.clone(),
      velocity:linear,spin:new V(direction*(sheet?6:3),jitter*3.1,-jitter*(sheet?5:3)),born:this.time,sleeping:false,lastHit:this.time});
  }

  removeUnsupported(prop,velocity){
    const reached=new Uint8Array(prop.shape.pieces.length),queue=[];
    for(const [i,p] of prop.shape.pieces.entries())if(!prop.missing[i]&&p.fixed){reached[i]=1;queue.push(i);}
    for(let n=0;n<queue.length;n++)for(const j of prop.shape.neighbors[queue[n]])if(!reached[j]&&!prop.missing[j]){
      reached[j]=1;queue.push(j);
    }
    for(let i=0;i<reached.length;i++)if(!reached[i]&&!prop.missing[i])this.detach(prop,i,velocity);
    refreshSupport(prop);
    if(prop.settled)prop.settled=false;
  }

  impact(prop,index,localPoint,velocity,speed,player=false,torso=false,coupling=1,damage=true){
    const part=prop.shape.pieces[index],sheet=!!part.polygon;
    const localX=prop.cos*velocity.x-prop.sin*velocity.z,localZ=prop.sin*velocity.x+prop.cos*velocity.z;
    const card=prop.kind==='cardboard',hurdle=prop.kind==='hurdle';
    const snap=card?25:hurdle?39:52,prior=Math.abs(prop.bends[index]);
    const breaks=sheet ? speed>17 : !part.fixed&&(speed>snap || (prior>.17&&speed>snap*.84));
    const oldTip=prop.tipped;
    // When a ball punches straight through, the stand receives only the
    // momentum spent opening the hole. A well-struck shot can leave a
    // ragged opening in a still-standing sheet.
    const resistance=tearResistance(prop.kind,sheet);
    const transfer=breaks&&!player ? 1-Math.sqrt(Math.max(0,1-(resistance/speed)**2)) : 1;
    const horizontal=Math.hypot(localZ,localX),normalScale=Math.min(1,speed/(horizontal||1))*transfer*coupling;
    const slide=normalScale*(player?(card?.31:hurdle?.25:.19):card?.054:.035)*(prop.settled?1.25:1);
    prop.slideX=clamp(prop.slideX+velocity.x*slide,-2.5,2.5);
    prop.slideZ=clamp(prop.slideZ+velocity.z*slide,-2.5,2.5);
    prop.yawSpeed=clamp(prop.yawSpeed+(localPoint.z*localX-localPoint.x*localZ)*normalScale*(player?.62:.17),-2.4,2.4);
    if(!prop.settled){
      // The torso keeps driving after a rail first meets the leading thigh.
      // Use waist height for that broad push; a boot uses its actual height.
      const lever=clamp(localPoint.y/(hurdle?.40:1.55),torso?.68:.13,1.13);
      if(Math.abs(prop.angle)<.012&&Math.abs(prop.angularVelocity)<.1&&horizontal>.4){
        const faceSign=localZ<0?-1:1;
        prop.hingeX=localZ/horizontal*faceSign;prop.hingeZ=-localX/horizontal*faceSign;
      }
      const torque=(localZ*prop.hingeX-localX*prop.hingeZ)*normalScale;
      const push=torque*lever*(card?.39:hurdle?.55:.23)*(player?2.45:1);
      prop.angularVelocity=clamp(prop.angularVelocity+push,-6,6);
      if(Math.abs(prop.angularVelocity)> (card?1.50:hurdle?1.65:2.05))prop.tipped=true;
    }
    if(!damage)return !oldTip&&prop.tipped?'tip':'hit';
    if(sheet&&breaks){
      const radius=.116+clamp((speed-16)*.002,0,.085);
      // Remove the complete swath of fibres through the near face. A seam
      // between two cells must not stop the same shot one substep later.
      for(const [i,p] of prop.shape.pieces.entries())if(!prop.missing[i]&&p.polygon &&
          sheetPoint(localPoint.x,localPoint.y,p.polygon,this.near)<radius*radius)this.detach(prop,i,velocity);
      this.removeUnsupported(prop,velocity);return 'tear';
    }
    if(!part.fixed&&!sheet){
      if(breaks){
        this.detach(prop,index,velocity);this.removeUnsupported(prop,velocity);return card?'tear':'break';
      }
      const bendSpeed=hurdle?15:22;
      this.localStrike.copy(velocity).applyQuaternion(this.q.copy(prop.quaternion).invert());
      if(!card&&speed>bendSpeed&&Math.abs(this.localStrike.z)>6){
        prop.bends[index]=clamp(prop.bends[index]+Math.sign(this.localStrike.z)*(.052+(speed-bendSpeed)*.0045),-.29,.29);
        prop.revision++;refreshSupport(prop);return 'bend';
      }
    }
    return !oldTip&&prop.tipped?'tip':'hit';
  }

  event(prop,action,speed,position,lastSound=-Infinity){
    // A single swing or shot can clip two welded rails a few substeps apart.
    // Keep each physical impact, but roll the metal sound once for that strike.
    return {type:'obstacle',action,material:prop.kind==='cardboard'?'cardboard':'metal',kind:prop.kind,
      speed,position:position.clone(),time:this.time,playSound:prop.kind==='cardboard'||this.time-lastSound>STRIKE_SOUND_INTERVAL};
  }

  collideBall(physics,start,a0,a1,h){
    const ball=physics.ball,p=ball.position,v=ball.velocity;
    for(const prop of this.props){
      if(!this.sweep(prop,start,p,ball.radius,a0,a1))continue;
      if(physics.heldDrag)physics.releaseHeldDrag();
      const n=this.normal;
      const fullStep=h/Math.max(.00001,a1-a0);
      this.surface.copy(this.contact).applyQuaternion(prop.quaternion);
      this.surface.sub(this.arm.copy(this.contact).applyQuaternion(prop.previousQuaternion));
      this.surface.x+=prop.x-prop.previousX;this.surface.y+=prop.lift-prop.previousLift;this.surface.z+=prop.z-prop.previousZ;
      this.surface.multiplyScalar(1/fullStep);
      this.arm.copy(this.contact).applyQuaternion(this.hitQ);
      this.relative.subVectors(v,this.surface);
      const incoming=-this.relative.dot(n),piece=prop.shape.pieces[this.hitPart];
      let action='hit';
      if(incoming>.38)action=this.impact(prop,this.hitPart,this.contact,this.relative,incoming);
      if(action==='tear'||action==='break'){
        // Work spent tearing material is finite: the same opening costs a
        // much smaller fraction of a high-energy shot. Keep its origin,
        // boot, spin and pace perks while it carries straight through.
        const resistance=tearResistance(prop.kind,!!piece.polygon);
        v.addScaledVector(n,incoming-Math.sqrt(Math.max(0,incoming*incoming-resistance*resistance)));
      }else{
        const depth=this.sample.copy(this.arm);
        depth.x+=prop.previousX+(prop.x-prop.previousX)*this.hitAlpha;depth.z+=prop.previousZ+(prop.z-prop.previousZ)*this.hitAlpha;
        depth.y+=prop.previousLift+(prop.lift-prop.previousLift)*this.hitAlpha;
        const penetration=ball.radius-((p.x-depth.x)*n.x+(p.y-depth.y)*n.y+(p.z-depth.z)*n.z);
        if(penetration>0)p.addScaledVector(n,penetration+.00012);
        if(incoming>0){
          const bounce=incoming>.75?(prop.kind==='cardboard'?.19:.60):0;
          v.addScaledVector(n,incoming*(1+bounce));
          physics.surfaceFriction(n,this.surface,incoming*.14);
          if(incoming>.01){
            // Even a quiet ricochet interrupts a direct goal/frame credit.
            // Resting on a fallen panel shouldn't emit a new event per tick.
            const first=ball.shotOrigin||ball.offWoodwork||physics.time-prop.lastDeflection>.06;
            physics.redirectPlayerShot('obstacle');
            if(first)physics.events.push({type:'obstacle-deflection',time:physics.time});
            prop.lastDeflection=physics.time;
          }
        }
      }
      if(incoming>1 && (action!=='hit'||this.time-prop.lastSound>.12)){
        physics.events.push(this.event(prop,action,incoming,p,prop.lastSound));prop.lastSound=this.time;
      }
    }
    if(v.lengthSq()>1.4**2 && this.moveScraps(p,ball.radius,v,false)){
      physics.redirectPlayerShot('obstacle');
      physics.events.push({type:'obstacle-deflection',time:physics.time});
    }
  }

  pushPlayer(start,end,radius,velocity,massFactor,footId=null){
    for(const prop of this.props){
      if(this.time-prop.lastPlayer<.15||!this.sweep(prop,start,end,radius,0,1))continue;
      let incoming=-velocity.dot(this.normal);
      // The sole can drag a fallen panel along the turf.
      if(footId!==null&&prop.settled&&this.normal.y>.65)incoming=Math.max(incoming,Math.hypot(velocity.x,velocity.z)*.62);
      if(incoming<.48)continue;
      const speed=incoming*massFactor;
      const action=this.impact(prop,this.hitPart,this.contact,velocity,speed,true,footId===null);prop.lastPlayer=this.time;
      if(this.onPlayerImpact&&speed>1){
        const event=this.event(prop,action,speed,end);event.footId=footId;this.onPlayerImpact(event);
      }
    }
    this.moveScraps(end,radius,velocity,true);
  }

  // Work in the moving obstacle's coordinates. Project its nearest sheet,
  // bevel or tube point onto the actual boot, then refine at that boot point.
  // Testing several slices also covers a toe or heel overhanging a hole.
  bootAt(prop,fragment,surface,sections){
    const i=fragment?.part,piece=fragment?prop.shape.pieces[i]:null;
    for(const seed of sections.probes){
      this.probe.copy(seed).applyQuaternion(this.bootQ).add(this.bootOrigin);
      if(boxGap(this.probe,piece?bounds.get(piece):prop.shape.box,piece?Math.abs(prop.bends[i]):.29)>sections.reach)continue;
      let previous=Infinity;
      for(let j=0;j<4;j++){
        const distance=piece?partDistance(this.probe,piece,prop.bends[i],this.contact):this.nearest(prop,this.probe,sections.reach);
        if(distance>sections.reach)break;
        this.bootLocal.copy(this.contact).sub(this.bootOrigin).applyQuaternion(this.bootInverse);
        const gap=surface.query(this.bootLocal,this.bootPoint,this.bootNormal,sections.reach+.01);
        if(gap<=BOOT_SKIN||(j>0&&distance<=BOOT_SKIN)){
          this.localNormal.subVectors(this.probe,this.contact);
          if(this.localNormal.lengthSq()>1e-12){
            this.localNormal.normalize();if(distance<0)this.localNormal.negate();
          }else this.localNormal.copy(this.bootNormal).applyQuaternion(this.bootQ).negate();
          this.normal.copy(this.localNormal).applyQuaternion(this.hitQ);
          this.hitPart=piece?i:this.nearestPart;
          this.bootWorldPoint.copy(this.contact).applyQuaternion(this.hitQ).add(this.partOrigin);
          return true;
        }
        if(gap>=previous-.0001)break;
        previous=gap;this.probe.copy(this.bootPoint).applyQuaternion(this.bootQ).add(this.bootOrigin);
      }
    }
    return false;
  }

  sweepBoot(prop,fragment,foot,surface,fromQ,toQ,sections){
    const previous=foot.previousAnklePosition,current=foot.anklePosition;
    const target=fragment||prop,extent=fragment?bounds.get(prop.shape.pieces[fragment.part]).radius+Math.abs(prop.bends[fragment.part]):prop.shape.extent;
    const cx=fragment?fragment.position.x:prop.x,cz=fragment?fragment.position.z:prop.z;
    const margin=sections.radius+extent+.08;
    if(cx+margin<Math.min(previous.x,current.x)||cx-margin>Math.max(previous.x,current.x)||
      cz+margin<Math.min(previous.z,current.z)||cz-margin>Math.max(previous.z,current.z))return false;
    const approach=previous.distanceTo(current)+fromQ.angleTo(toQ)*sections.radius;
    const targetTravel=fragment?fragment.position.distanceTo(fragment.previousPosition):
      Math.hypot(prop.x-prop.previousX,prop.lift-prop.previousLift,prop.z-prop.previousZ);
    const travel=approach+targetTravel+target.previousQuaternion.angleTo(target.quaternion)*extent;
    const steps=Math.max(1,Math.ceil(travel/.016));
    for(let n=0;n<=steps;n++){
      const t=n/steps;
      this.hitQ.slerpQuaternions(target.previousQuaternion,target.quaternion,t);
      this.partInverse.copy(this.hitQ).invert();
      if(fragment){
        this.partOrigin.lerpVectors(fragment.previousPosition,fragment.position,t);
        this.partOrigin.sub(this.arm.fromArray(prop.shape.pieces[fragment.part].center).applyQuaternion(this.hitQ));
      }else this.partOrigin.set(prop.previousX+(prop.x-prop.previousX)*t,prop.previousLift+(prop.lift-prop.previousLift)*t,
        prop.previousZ+(prop.z-prop.previousZ)*t);
      this.bootAnkle.lerpVectors(previous,current,t);
      this.bootOrigin.subVectors(this.bootAnkle,this.partOrigin).applyQuaternion(this.partInverse);
      // The whole remaining sweep is outside this piece's local bounding box.
      const box=fragment?bounds.get(prop.shape.pieces[fragment.part]):prop.shape.box;
      const clearance=boxGap(this.bootOrigin,box,fragment?Math.abs(prop.bends[fragment.part]):.29)-sections.radius;
      if(clearance>travel*(1-t))return false;
      if(clearance>0){n+=Math.max(0,Math.floor(clearance*steps/travel)-1);continue;}
      this.worldBootQ.slerpQuaternions(fromQ,toQ,t);
      this.bootQ.multiplyQuaternions(this.partInverse,this.worldBootQ);
      this.bootInverse.copy(this.bootQ).invert();
      if(this.bootAt(prop,fragment,surface,sections))return true;
    }
    return false;
  }

  pushTracked(foot,dt,shin=false){
    const shape=shin?foot.shinContactShape:foot.contactShape;if(!shape)return;
    const fromQ=shin?foot.previousShinOrientation:foot.previousOrientation,toQ=shin?foot.shinOrientation:foot.orientation;
    const sections=probesFor(shape);
    this.bootDrive.copy(foot.driveVelocity||foot.ankleVelocity||foot.velocity);
    if(foot.driveVelocity&&foot.ankleVelocity){
      const actual=foot.ankleVelocity.y;
      this.bootDrive.y=clamp(this.bootDrive.y,Math.min(0,actual),Math.max(0,actual));
    }
    this.bootAngular.copy((shin?foot.shinAngularVelocity:foot.angularVelocity)||this.arm.set(0,0,0));
    if(!shin&&foot.controlAngularVelocity)this.bootAngular.sub(foot.controlAngularVelocity).clampLength(0,8).add(foot.controlAngularVelocity);
    if(this.bootDrive.length()+this.bootAngular.length()*sections.radius<.24)return;
    for(const prop of this.props){
      if(!this.sweepBoot(prop,null,foot,shape,fromQ,toQ,sections))continue;
      let touch=prop.footContact.get(foot.id);
      if(!touch){touch={seen:-Infinity,peak:0,applied:-Infinity,sounded:-Infinity,part:-1,normal:new V()};prop.footContact.set(foot.id,touch);}
      if(this.time-touch.seen>.035){touch.peak=0;touch.part=-1;}
      touch.seen=this.time;
      // The tracked toe can penetrate a narrow rail while the weighted base
      // is catching up. Keep pushing its entry side until the shoe clears it.
      const sameFace=this.hitPart===touch.part||(prop.shape.pieces[this.hitPart].polygon&&prop.shape.pieces[touch.part]?.polygon);
      if(sameFace&&touch.normal.dot(this.localNormal)<.30)this.normal.copy(touch.normal).applyQuaternion(this.hitQ);
      this.bootVelocity.crossVectors(this.bootAngular,this.arm.subVectors(this.bootWorldPoint,this.bootAnkle)).add(this.bootDrive);
      this.surface.copy(this.contact).applyQuaternion(prop.quaternion).sub(this.arm.copy(this.contact).applyQuaternion(prop.previousQuaternion));
      this.surface.x+=prop.x-prop.previousX;this.surface.y+=prop.lift-prop.previousLift;this.surface.z+=prop.z-prop.previousZ;
      this.bootVelocity.addScaledVector(this.surface,-1/dt);
      const incoming=-this.bootVelocity.dot(this.normal);
      const scrape=!shin&&prop.settled&&this.normal.y>.65;
      const speed=scrape?Math.max(incoming,Math.hypot(this.bootVelocity.x,this.bootVelocity.z)*.48):incoming;
      if(speed<.25){if(incoming<-.2&&touch.applied!==this.time)touch.peak=0;continue;}
      // Tangential motion mainly skims the surface. Sole contact can drag a
      // fallen panel; a square toe kick transfers its normal momentum fully.
      const grip=scrape?.55:.24;
      this.bootVelocity.multiplyScalar(grip).addScaledVector(this.normal,-Math.max(0,incoming)*(1-grip));
      const force=speed*(shin?1:1.22);
      // Rolling a boot against a rail applies continuous pressure. A fresh
      // swing from that planted position transfers only the extra impulse.
      const strike=!touch.peak||force>touch.peak*1.55+1.3;
      if(!strike&&touch.applied===this.time)continue;
      const coupling=strike?1-touch.peak/force:1-Math.exp(-dt*38);
      const action=this.impact(prop,this.hitPart,this.contact,this.bootVelocity,force,true,false,coupling,strike);
      if(strike)touch.peak=force;
      if(!sameFace){touch.part=this.hitPart;touch.normal.copy(this.localNormal);}
      touch.applied=this.time;prop.lastPlayer=this.time;
      if(this.onPlayerImpact&&strike&&force>.75&&(this.time-touch.sounded>STRIKE_SOUND_INTERVAL||action==='tear'||action==='break'||action==='bend')){
        const event=this.event(prop,action,force,this.bootWorldPoint,touch.sounded);
        touch.sounded=this.time;
        event.footId=foot.id;this.onPlayerImpact(event);
      }
    }
    for(const f of this.fragments){
      if(this.time-f.lastHit<.17||!this.sweepBoot(f.prop,f,foot,shape,fromQ,toQ,sections))continue;
      this.bootVelocity.crossVectors(this.bootAngular,this.arm.subVectors(this.bootWorldPoint,this.bootAnkle)).add(this.bootDrive);
      const speed=-this.relative.subVectors(this.bootVelocity,f.velocity).dot(this.normal);
      if(speed>.55)this.kickScrap(f,this.bootVelocity,speed);
    }
  }

  kickScrap(f,velocity,speed){
    f.sleeping=false;f.lastHit=this.time;
    f.velocity.addScaledVector(this.normal,-Math.min(8,speed*.73));f.velocity.y+=Math.min(.85,speed*.09);
    f.spin.x+=clamp(velocity.z*.7,-8,8);f.spin.z-=clamp(velocity.x*.7,-8,8);
  }

  moveScraps(end,radius,velocity,player){
    let deflected=false;
    for(const f of this.fragments){
      if(this.time-f.lastHit<.17)continue;
      const piece=f.prop.shape.pieces[f.part],reach=radius+bounds.get(piece).radius+Math.abs(f.prop.bends[f.part]);
      if(f.position.distanceToSquared(end)>reach*reach)continue;
      this.q.copy(f.quaternion).invert();this.sample.subVectors(end,f.position).applyQuaternion(this.q);
      this.sample.x+=piece.center[0];this.sample.y+=piece.center[1];this.sample.z+=piece.center[2];
      const d=partDistance(this.sample,piece,f.prop.bends[f.part],this.near);
      if(d>radius)continue;
      this.normal.subVectors(this.sample,this.near).normalize().applyQuaternion(f.quaternion);
      if(d<0)this.normal.negate();
      const speed=-this.relative.subVectors(velocity,f.velocity).dot(this.normal);
      if(speed<.55)continue;
      this.kickScrap(f,velocity,speed);
      if(!player){
        const impulse=speed*(piece.polygon?.035:.22);
        const along=velocity.dot(this.normal)/Math.max(.001,velocity.length());
        deflected ||= impulse*Math.sqrt(Math.max(0,1-along*along))>velocity.length()*.10;
        velocity.addScaledVector(this.normal,impulse);
      }
    }
    return deflected;
  }

  advanceFragment(f,dt){
    f.previousPosition.copy(f.position);f.previousQuaternion.copy(f.quaternion);
    if(f.sleeping)return;
    const piece=f.prop.shape.pieces[f.part],spin=f.spin.length();
    f.velocity.y-=9.81*dt;f.position.addScaledVector(f.velocity,dt);
    if(spin>.001)f.quaternion.premultiply(this.tempQ.setFromAxisAngle(this.spinAxis.copy(f.spin).multiplyScalar(1/spin),spin*dt)).normalize();
    if(f.position.y>bounds.get(piece).radius+Math.abs(f.prop.bends[f.part]))return;
    this.spinAxis.copy(UP).applyQuaternion(this.q.copy(f.quaternion).invert());
    const axis=this.spinAxis,c=piece.center;let bottom=Infinity;
    eachPoint(piece,f.prop.bends[f.part],(x,y,z,r)=>{
      bottom=Math.min(bottom,(x-c[0])*axis.x+(y-c[1])*axis.y+(z-c[2])*axis.z-r);
    });
    if(f.position.y+bottom>0)return;
    f.position.y=-bottom;
    f.velocity.y=f.velocity.y< -1.0?-f.velocity.y*(piece.polygon?.16:.26):0;
    const drag=Math.exp(-dt*(piece.polygon?12:7));f.velocity.x*=drag;f.velocity.z*=drag;f.spin.multiplyScalar(drag);
    // A flat piece comes to rest on a face. Let gravity lay it down instead
    // of freezing a rail or torn card balanced on its end.
    const face=this.normal.copy(LOCAL_FACE).applyQuaternion(f.quaternion);
    this.surface.copy(UP).multiplyScalar(face.y<0?-1:1);
    this.tempQ.setFromUnitVectors(face,this.surface).multiply(f.quaternion);
    f.quaternion.slerp(this.tempQ,1-Math.exp(-dt*12));
    if(Math.abs(face.y)>.9997&&f.velocity.lengthSq()<.003&&f.spin.lengthSq()<.003){
      f.velocity.set(0,0,0);f.spin.set(0,0,0);f.sleeping=true;
    }
  }

  step(dt,head=null,feet=[],body=null){
    this.time+=dt;
    if(!this.props.length)return;
    for(const prop of this.props){
      prop.previousAngle=prop.angle;prop.previousLift=prop.lift;
      prop.previousQuaternion.copy(prop.quaternion);
      prop.previousX=prop.x;prop.previousZ=prop.z;prop.previousYaw=prop.yaw;
      if(prop.slideX||prop.slideZ||prop.yawSpeed){
        const speed=Math.hypot(prop.slideX,prop.slideZ),friction=(prop.kind==='cardboard'?5.1:6.8)*dt;
        const slow=speed>0?Math.max(0,1-friction/speed):0;
        prop.slideX*=slow;prop.slideZ*=slow;prop.x+=prop.slideX*dt;prop.z+=prop.slideZ*dt;
        prop.yawSpeed=Math.sign(prop.yawSpeed)*Math.max(0,Math.abs(prop.yawSpeed)-5*dt);
        prop.yaw+=prop.yawSpeed*dt;prop.sin=Math.sin(prop.yaw);prop.cos=Math.cos(prop.yaw);
      }
      const tipping=!prop.settled&&(prop.angle!==0||prop.angularVelocity!==0);
      if(!tipping&&prop.previousYaw===prop.yaw)continue;
      if(tipping&&prop.tipped){
        const side=Math.sign(prop.angle||prop.angularVelocity),rest=prop.rest[side<0?0:1];
        prop.angularVelocity+=side*(prop.kind==='hurdle'?17:8)*Math.max(.17,Math.sin(Math.abs(prop.angle)))*dt;
        prop.angularVelocity*=Math.exp(-dt*.66);prop.angle+=prop.angularVelocity*dt;
        if(side*prop.angle>=side*rest){
          prop.angle=rest;prop.angularVelocity=0;prop.settled=true;
        }
      }else if(tipping){
        prop.angularVelocity+=(-21*prop.angle-3.1*prop.angularVelocity)*dt;
        prop.angle+=prop.angularVelocity*dt;
        if(Math.abs(prop.angle)>.34)prop.tipped=true;
        if(Math.abs(prop.angle)+Math.abs(prop.angularVelocity)<.002)prop.angle=prop.angularVelocity=0;
      }
      // A side impact starts a sideways fall. Once off balance the narrow
      // outline rolls onto a broad face instead of balancing on its rim.
      const fall=clamp((Math.abs(prop.angle)-.34)/1.20,0,1);
      const roll=-Math.atan2(prop.hingeZ,prop.hingeX)*fall*fall*(3-2*fall);
      prop.quaternion.setFromAxisAngle(UP,prop.yaw)
        .multiply(this.tempQ.setFromAxisAngle(this.spinAxis.set(prop.hingeX,0,prop.hingeZ),prop.angle))
        .multiply(this.tempQ.setFromAxisAngle(UP,roll));
      if(!tipping)continue;
      if(Math.abs(prop.hingeZ)<1e-5)prop.lift=groundHeight(prop.support,prop.angle);
      else{
        const axis=this.spinAxis.copy(UP).applyQuaternion(this.q.copy(prop.quaternion).invert());
        let lift=0;for(const p of prop.contactHull)lift=Math.max(lift,p[3]-axis.x*p[0]-axis.y*p[1]-axis.z*p[2]);
        prop.lift=lift;
      }
    }
    for(const f of this.fragments)this.advanceFragment(f,dt);
    let trackedShins=false;
    for(const f of feet||[]){
      if(!f?.enabled||!f.previous||!f.position||f.previous.distanceToSquared(f.position)>=.5**2)continue;
      if(f.contactShape&&f.anklePosition&&f.previousAnklePosition&&f.previousOrientation&&f.orientation){
        this.pushTracked(f,dt);
        if(f.shinContactShape&&f.shinOrientation&&f.previousShinOrientation){this.pushTracked(f,dt,true);trackedShins=true;}
      }else if(f.velocity?.lengthSq()>.5**2){
        this.pushPlayer(f.previous,f.position,f.radius||.075,f.velocity,1.22,f.id??null);
      }
    }
    if(head&&Number.isFinite(head.lengthSq())){
      if(body?body.valid:this.headPrimed&&this.head.distanceToSquared(head)<.35**2){
        const headAt=body?body.position:head;
        if(body)this.drive.copy(body.velocity);else this.drive.subVectors(head,this.head).multiplyScalar(1/dt);
        this.drive.y=0;
        // The chest supplies the turning moment when the torso contacts a
        // full-height screen. The lower probe still meets low hurdles.
        if(this.drive.lengthSq()>.48**2)for(const height of BODY_HEIGHTS){
          if(trackedShins&&height===.33)continue;
          this.worldTo.set(headAt.x,Math.min(height,headAt.y),headAt.z);
          this.worldFrom.copy(this.worldTo).addScaledVector(this.drive,-dt);
          this.pushPlayer(this.worldFrom,this.worldTo,.19,this.drive,1.65);
        }
      }
      this.head.copy(head);this.headPrimed=true;
    }else this.headPrimed=false;
  }
}
