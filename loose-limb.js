import {FT} from '../../vendor/three.js';
import {FB,footballClamp} from '../config.js';
import {closestAxes} from './player-contact.js';

const V=FT.Vector3;
const X=new V(1,0,0),Z=new V(0,0,1),ONE=new V(1,1,1);
const axis=new V(),across=new V(),normal=new V(),delta=new V(),matrix=new FT.Matrix4();
function basis(a,b,wing,out){
  axis.subVectors(b,a).normalize();
  normal.crossVectors(axis,across.subVectors(wing,a)).normalize();
  across.crossVectors(normal,axis);
  out.setFromRotationMatrix(matrix.makeBasis(axis,across,normal));
}
function node(p,radius,inverseMass){
  return {p:p.clone(),old:p.clone(),previous:p.clone(),view:p.clone(),rest:p.clone(),v:new V(),radius,inverseMass,grounded:false};
}
function constraint(a,b,min,max=min){
  return {a,b,min,max};
}

// Each segment has two joint particles and an off-axis particle. Keeping that
// triangle rigid gives the skin an actual orientation, including twist, while
// the segments rotate independently around their shared joint.
class LooseLimb{
  constructor(part,cut,landmarks,velocity,impact){
    this.cut=cut;this.part=part;this.nodes=[];this.links=[];this.constraints=[];
    this.p=cut.origin.clone();this.q=new FT.Quaternion();
    this.lastBallSound=-Infinity;this.ballClear=false;this.bootContacts=new Set();
    this.asleep=false;this.restRendered=false;this.quiet=0;this.maxTravel=0;
    const seam=cut.origin.clone().add(cut.offset),side=part.slice(-1),head=part==='head',leg=part.startsWith('leg');
    let joints;
    if(head){
      const centre=landmarks.head;
      joints=[seam.clone().lerp(centre,.23),centre.clone().addScaledVector(delta.subVectors(centre,seam),.32)];
    }else joints=[seam,...(leg?['knee','ankle','toe']:['elbow','wrist','hand']).map(j=>landmarks[j+side])];
    const radii=head?[.075,.086]:leg?[.096,.071,.057,.052]:[.077,.058,.042,.083];
    const masses=head?[.9,1]:leg?[.68,.76,1.05,1.15]:[.85,.9,1.13,1.12];
    for(let i=0;i<joints.length;i++)this.nodes.push(node(joints[i],radii[i],masses[i]));
    this.particles=this.nodes.slice();
    const hingeSide=head?null:new V().subVectors(joints[1],joints[0]).cross(delta.subVectors(joints[2],joints[1])).normalize();
    for(let i=0;i<this.nodes.length-1;i++){
      const a=this.nodes[i],b=this.nodes[i+1],length=a.p.distanceTo(b.p);
      axis.subVectors(b.p,a.p).normalize();
      across.copy(hingeSide??X).addScaledVector(axis,-axis.dot(hingeSide??X));
      if(across.lengthSq()<.0001){across.copy(Math.abs(axis.x)<.75?X:Z);across.addScaledVector(axis,-axis.dot(across));}
      across.normalize();
      const width=head?.066:leg?.081:.06,wingPos=a.p.clone().lerp(b.p,.46).addScaledVector(across,width);
      const wing=node(wingPos,head?.046:leg?.041:.033,1.8);
      this.particles.push(wing);
      const link={a,b,wing,length,width,support:[],radius:(a.radius+b.radius)*.5,
        basis:new FT.Quaternion(),inverseRest:new FT.Quaternion(),rotation:new FT.Quaternion()};
      basis(a.p,b.p,wing.p,link.inverseRest);link.inverseRest.invert();this.links.push(link);
      this.constraints.push(constraint(a,b,length),constraint(a,wing,a.p.distanceTo(wing.p)),constraint(b,wing,b.p.distanceTo(wing.p)));
      if(i){
        const upper=this.links[i-1],distance=upper.a.p.distanceTo(b.p);
        const maxAngle=(i===1?145:88)*Math.PI/180;
        const minReach=Math.sqrt(upper.length**2+length**2+2*upper.length*length*Math.cos(maxAngle));
        this.constraints.push(constraint(upper.a,b,Math.min(distance,minReach),upper.length+length-.00005));
        // The side ligaments allow some twist without letting joints spin freely through one another.
        const gap=upper.wing.p.distanceTo(wing.p);
        this.constraints.push(constraint(upper.wing,wing,gap*.30,gap+.105));
      }
    }
    for(const sample of cut.support){
      const link=this.links[sample.link];
      link.support.push(sample.p.sub(link.a.rest).applyQuaternion(link.inverseRest));
    }
    const speed=velocity.length(),direction=velocity.clone().normalize();
    const launch=direction.clone().multiplyScalar(Math.min(12,4.4+Math.max(0,speed-70)*.07));
    launch.y+=head?1.85:1.4;
    const spin=new V().subVectors(impact,this.p).cross(direction).multiplyScalar(16);
    spin.add(new V(direction.z*1.35,side==='L'?-1.4:1.4,-direction.x*1.35)).clampLength(0,10);
    for(const n of this.particles){
      n.v.copy(launch).add(delta.subVectors(n.p,this.p).cross(spin).negate());
    }
    this.boundRadius=head?.26:leg?1.24:.91;
    this.render(1);
  }
  step(dt){
    this.maxTravel=0;
    if(this.asleep)return;
    for(const n of this.particles)n.previous.copy(n.p);
    const steps=Math.max(1,Math.ceil(dt*180)),h=dt/steps;
    let resting=false,fastest=0;
    for(let s=0;s<steps;s++){
      resting=false;fastest=0;
      for(const n of this.particles){
        n.old.copy(n.p);n.v.y-=FB.gravity*h;n.p.addScaledVector(n.v,h);
      }
      for(let pass=0;pass<6;pass++){
        for(const c of this.constraints){
          const {a,b}=c;
          delta.subVectors(b.p,a.p);
          const distance=delta.length();
          if(distance<1e-8)continue;
          const error=distance-footballClamp(distance,c.min,c.max);
          if(error===0)continue;
          delta.multiplyScalar(error/(distance*(a.inverseMass+b.inverseMass)));
          a.p.addScaledVector(delta,a.inverseMass);b.p.addScaledVector(delta,-b.inverseMass);
        }
        for(const n of this.particles){
          n.grounded=n.p.y<=n.radius+.0012;n.p.y=Math.max(n.p.y,n.radius+.001);
        }
        if(pass>=4)for(const l of this.links)this.supportGround(l);
      }
      for(const n of this.particles){
        const landing=-n.v.y;
        n.v.subVectors(n.p,n.old).multiplyScalar(1/h);
        if(n.grounded){
          resting=true;
          const grip=Math.exp(-(this.part==='head'?3.5:7)*h);
          n.v.x*=grip;n.v.z*=grip;
          n.v.y=landing>1.8?Math.max(n.v.y,landing*.17):Math.max(n.v.y,0);
        }
        n.v.multiplyScalar(Math.exp(-.26*h));
        fastest=Math.max(fastest,n.v.lengthSq());
      }
    }
    for(const n of this.nodes)this.maxTravel=Math.max(this.maxTravel,n.previous.distanceTo(n.p));
    this.quiet=resting&&fastest<.008?this.quiet+dt:0;
    if(this.quiet>.32){
      this.asleep=true;
      for(const n of this.particles){n.previous.copy(n.p);n.v.set(0,0,0);}
    }
  }
  supportGround(l){
    if(Math.min(l.a.p.y,l.b.p.y)>.34)return;
    axis.subVectors(l.b.p,l.a.p).normalize();
    normal.crossVectors(axis,across.subVectors(l.wing.p,l.a.p)).normalize();
    across.crossVectors(normal,axis);
    let bottom=.002,contact;
    for(const v of l.support){
      const y=l.a.p.y+axis.y*v.x+across.y*v.y+normal.y*v.z;
      if(y<bottom){bottom=y;contact=v;}
    }
    if(!contact)return;
    const side=footballClamp(contact.y/l.width,-1.5,1.5),b=footballClamp(contact.x/l.length,-.45,1.45)-side*.46,a=1-b-side;
    const shift=Math.max(0,.0015-bottom)/(a*a*l.a.inverseMass+b*b*l.b.inverseMass+side*side*l.wing.inverseMass);
    l.a.p.y+=a*l.a.inverseMass*shift;l.b.p.y+=b*l.b.inverseMass*shift;l.wing.p.y+=side*l.wing.inverseMass*shift;
    if(a>.12)l.a.grounded=true;if(b>.12)l.b.grounded=true;if(side>.12)l.wing.grounded=true;
  }
  render(alpha){
    if(this.asleep&&this.restRendered)return;
    for(const n of this.particles)n.view.lerpVectors(n.previous,n.p,alpha);
    for(const link of this.links){
      basis(link.a.view,link.b.view,link.wing.view,link.basis);
      link.rotation.multiplyQuaternions(link.basis,link.inverseRest);
    }
    const root=this.links[0],object=this.cut.object;
    this.q.copy(root.rotation);
    this.p.subVectors(this.cut.origin,root.a.rest).applyQuaternion(this.q).add(root.a.view);
    object.position.copy(this.p);
    for(let i=0;i<this.links.length;i++){
      const l=this.links[i],bone=this.cut.bones[i];
      bone.quaternion.copy(l.rotation);
      bone.position.subVectors(this.cut.origin,l.a.rest).applyQuaternion(l.rotation).add(l.a.view).sub(this.p);
      if(i){
        const hinge=this.cut.bones[i+2];
        hinge.quaternion.slerpQuaternions(this.links[i-1].rotation,l.rotation,.5);
        hinge.position.subVectors(this.cut.origin,l.a.rest).applyQuaternion(hinge.quaternion).add(l.a.view).sub(this.p);
      }
    }
    object.updateMatrixWorld(true);
    this.restRendered=this.asleep;
  }
  transformReleasePoint(point,index,out){
    const l=this.links[index];
    return out.subVectors(point,l.a.rest).applyQuaternion(l.rotation).add(l.a.view);
  }
  boneMatrix(name,out){
    const release=this.cut.releaseBones.get(name);if(!release)return false;
    const link=this.links[release.link];
    delta.copy(link.a.rest).applyQuaternion(link.rotation).negate().add(link.a.view);
    out.compose(delta,link.rotation,ONE).multiply(release.matrix);
    return true;
  }
  kick(link,along,direction,speed){
    this.asleep=false;this.restRendered=false;this.quiet=0;
    // A strike at the end of the chain should swing that end first; the
    // constraint solve transfers some of its momentum to the other links.
    for(const n of this.particles)n.v.addScaledVector(direction,speed*.16);
    link.a.v.addScaledVector(direction,speed*(1-along)*1.65);
    link.b.v.addScaledVector(direction,speed*along*1.65);
    link.wing.v.addScaledVector(direction,speed*.72);
    for(const n of this.particles)n.v.clampLength(0,18);
  }
}

class LooseContacts{
  constructor(){
    this.bootA=new V();this.bootB=new V();this.bootPoint=new V();this.limbPoint=new V();
    this.center=new V();this.direction=new V();this.normal=new V();this.surface=new V();this.movement=new V();this.axis=new V();
    this.axes=[new V(),new V(),new V()];this.orientation=new FT.Quaternion();
  }
  boot(piece,foot){
    const from=foot.previous,to=foot.position,velocity=foot.driveVelocity||foot.velocity;
    if(!foot.enabled||!from||!to||!velocity){piece.bootContacts.delete(foot.id);return null;}
    const travel=from.distanceTo(to),range=piece.boundRadius+.50+travel;
    if(!Number.isFinite(travel+velocity.lengthSq())||travel>.58||piece.nodes[0].p.distanceToSquared(to)>range*range){
      piece.bootContacts.delete(foot.id);return null;
    }
    // Sweep the boot so fast motions in VR cannot step over a narrow shin.
    const steps=Math.max(1,Math.ceil(travel/.05)),radius=foot.radius??.061;
    let touching=false;
    for(let i=1;i<=steps;i++){
      const t=i/steps;
      this.center.lerpVectors(from,to,t);
      this.orientation.slerpQuaternions(foot.previousOrientation,foot.orientation,t);
      this.axis.set(0,0,foot.halfLength??.085).applyQuaternion(this.orientation);
      this.bootA.copy(this.center).sub(this.axis);this.bootB.copy(this.center).add(this.axis);
      for(const l of piece.links){
        const along=closestAxes(this.bootA,this.bootB,l.a.p,l.b.p,this.bootPoint,this.limbPoint,this.axes);
        this.normal.subVectors(this.limbPoint,this.bootPoint);
        const dist=this.normal.length(),reach=l.radius+radius;
        if(dist>reach+.018)continue;
        touching=true;
        if(dist>reach||piece.bootContacts.has(foot.id))continue;
        this.surface.copy(velocity);
        if(foot.angularVelocity&&foot.anklePosition){
          this.movement.subVectors(this.bootPoint,foot.anklePosition).cross(foot.angularVelocity);
          this.surface.sub(this.movement);
        }
        if(dist>1e-6)this.normal.multiplyScalar(1/dist);
        else this.normal.copy(this.surface).normalize();
        if(this.surface.dot(this.normal)<.34)continue;
        const speed=this.surface.dot(this.normal)-this.movement.lerpVectors(l.a.v,l.b.v,along).dot(this.normal);
        if(speed<.32)continue;
        this.direction.copy(this.surface).normalize().multiplyScalar(.42).addScaledVector(this.normal,.58);
        // A forefoot can get underneath a resting piece without tracking below the real floor.
        this.direction.y=Math.max(this.direction.y,Math.min(.28,.05+speed*.022));
        this.direction.normalize();
        piece.kick(l,along,this.direction,Math.min(13,speed)*.81);
        piece.bootContacts.add(foot.id);
        return {type:'keeper-contact',surface:'body',loosePart:piece.part,footId:foot.id,speed,position:this.limbPoint.clone()};
      }
    }
    if(!touching)piece.bootContacts.delete(foot.id);
    return null;
  }
  ball(piece,physics,alpha){
    const ball=physics.ball,range=piece.boundRadius+ball.radius+.18;
    if(ball.position.distanceToSquared(piece.nodes[0].p)>range*range){piece.ballClear=true;return;}
    let best=null,bestDepth=-Infinity,bestT=0;
    for(const l of piece.links){
      this.bootA.lerpVectors(l.a.previous,l.a.p,alpha);
      this.bootB.lerpVectors(l.b.previous,l.b.p,alpha);
      this.axis.subVectors(this.bootB,this.bootA);
      const t=footballClamp(this.center.subVectors(ball.position,this.bootA).dot(this.axis)/Math.max(1e-9,this.axis.lengthSq()),0,1);
      this.center.copy(this.bootA).addScaledVector(this.axis,t);
      const d=this.center.distanceTo(ball.position),depth=ball.radius+l.radius-d;
      if(depth>bestDepth){bestDepth=depth;best=l;bestT=t;this.limbPoint.copy(this.center);}
    }
    if(bestDepth<-.012){piece.ballClear=true;return;}
    if(!piece.ballClear||bestDepth<=0)return;
    this.surface.lerpVectors(best.a.v,best.b.v,bestT);
    this.normal.subVectors(ball.position,this.limbPoint);
    if(this.normal.lengthSq()<1e-8)this.normal.copy(this.surface).sub(ball.velocity);
    if(this.normal.lengthSq()<1e-8)this.normal.set(0,1,0);
    this.normal.normalize();ball.position.addScaledVector(this.normal,bestDepth+.0001);
    const speed=-this.direction.copy(ball.velocity).sub(this.surface).dot(this.normal);
    if(speed<=0)return;
    ball.velocity.addScaledVector(this.normal,speed*1.14);
    if(speed>.25){
      this.direction.copy(this.normal).negate();
      piece.kick(best,bestT,this.direction,Math.min(6,speed*(piece.part==='head'?.24:.16)));
      physics.redirectPlayerShot('loose-part');
      if(speed>1&&physics.time-piece.lastBallSound>.12){
        physics.events.push({type:'keeper-contact',time:physics.time,surface:'body',loosePart:piece.part,speed,position:this.limbPoint.clone()});
        piece.lastBallSound=physics.time;
      }
    }
  }
}
export {LooseLimb,LooseContacts};
