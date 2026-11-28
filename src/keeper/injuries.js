import {FT} from '../../vendor/three.js';
import {FB} from '../config.js';
import {splitKeeperSkin,cutKeeperPiece} from './cut-mesh.js';

const EXTREME_SHOT_SPEED=70;
const axes=[];
for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
  if(x||y||z)axes.push(new FT.Vector3(x,y,z));
}

function collisionPart(capsule) {
  const a=capsule.aName;
  if(a==='head')return 'head';
  if(a==='pelvis')return null;
  return (capsule.kind==='leg'?'leg':'arm')+a.slice(-1);
}

// A small support hull includes the posed glove/boot. A turning limb lands
// on its actual extremities instead of floating on a bounding sphere.
function groundHull(group) {
  const dots=axes.map(()=>-Infinity),points=axes.map(()=>new FT.Vector3());
  const vertex=new FT.Vector3();
  for(const mesh of group.children){
    mesh.updateMatrix();
    const attr=mesh.geometry.attributes.position;
    const candidates=mesh.geometry.userData.contactHull;
    const count=candidates?candidates.length:attr.count;
    for(let k=0;k<count;k++){
      const i=candidates?candidates[k]:k;
      vertex.fromBufferAttribute(attr,i).applyMatrix4(mesh.matrix);
      for(let j=0;j<axes.length;j++){
        const dot=vertex.dot(axes[j]);
        if(dot>dots[j]){dots[j]=dot;points[j].copy(vertex);}
      }
    }
  }
  return points;
}

class KeeperInjuries {
  constructor(visual) {
    this.visual=visual;this.pieces=new Map();this.material=null;
    // Build immutable cut boundaries during loading, before desktop or XR play.
    this.layout=splitKeeperSkin(visual);
    this.up=new FT.Vector3();this.axis=new FT.Vector3();this.lever=new FT.Vector3();
    this.rotation=new FT.Quaternion();
  }
  get active(){return this.pieces.size>0;}
  detach(part,velocity,point) {
    if(!part||this.pieces.has(part))return null;
    if(!this.material)this.material=new FT.MeshStandardMaterial({
      vertexColors:true,roughness:.48,metalness:0,side:2
    });
    const section=this.layout.sections.find(s=>s.name===part);
    const cut=cutKeeperPiece(this.visual,section,this.material);
    const p=cut.origin.clone(),speed=velocity.length(),direction=velocity.clone().divideScalar(speed);
    const kick=Math.min(9,3.5+(speed-EXTREME_SHOT_SPEED)*.05);
    const linear=direction.clone().multiplyScalar(kick);
    linear.y+=part==='head'?1.45:1.05;
    const spin=this.lever.subVectors(point,p).cross(direction).multiplyScalar(18);
    const side=part.endsWith('L')?-1:1;
    const angular=spin.clone().add(this.axis.set(direction.z*.8,side*1.1,-direction.x*.8)).clampLength(0,9);
    this.pieces.set(part,{cut,p,previous:p.clone(),q:new FT.Quaternion(),previousQ:new FT.Quaternion(),
      linear,angular,hull:groundHull(cut.object),asleep:false,groundTime:0});
    const body=this.visual.body.geometry;
    let length=0;
    for(const piece of this.layout.sections)if(!this.pieces.has(piece.name)){
      body.index.array.set(piece.indices,length);length+=piece.indices.length;
    }
    body.index.needsUpdate=true;body.setDrawRange(0,length);
    return {position:cut.joint.clone().applyMatrix4(cut.bone.matrixWorld),direction};
  }
  step(dt) {
    for(const piece of this.pieces.values()){
      if(piece.asleep)continue;
      const {p,q,linear,angular}=piece;
      piece.previous.copy(p);piece.previousQ.copy(q);
      linear.y-=FB.gravity*dt;p.addScaledVector(linear,dt);
      const spin=angular.length();
      if(spin>.0001)q.premultiply(this.rotation.setFromAxisAngle(this.axis.copy(angular).divideScalar(spin),spin*dt)).normalize();
      this.up.set(0,1,0).applyQuaternion(this.rotation.copy(q).invert());
      let bottom=Infinity,contact;
      for(const v of piece.hull){const y=v.dot(this.up);if(y<bottom){bottom=y;contact=v;}}
      if(p.y+bottom<.002){
        p.y=.002-bottom;
        const rebound=Math.max(0,-linear.y);
        if(rebound>.6){
          this.lever.copy(contact).applyQuaternion(q);
          angular.add(this.axis.set(-this.lever.z,0,this.lever.x).multiplyScalar(Math.min(4,rebound*1.6))).clampLength(0,9);
        }
        linear.y=rebound>.9?rebound*.19:0;
        const grip=Math.exp(-6.5*dt);linear.x*=grip;linear.z*=grip;
        angular.multiplyScalar(Math.exp(-5*dt));
        piece.groundTime+=dt;
        if(piece.groundTime>.25&&linear.lengthSq()<.0025&&angular.lengthSq()<.012){
          piece.asleep=true;piece.previous.copy(p);piece.previousQ.copy(q);
        }
      }else piece.groundTime=0;
    }
  }
  render(alpha) {
    for(const {cut,p,previous,q,previousQ} of this.pieces.values()){
      cut.object.position.lerpVectors(previous,p,alpha);
      cut.object.quaternion.slerpQuaternions(previousQ,q,alpha);
    }
  }
  woundPosition(part,out,detached) {
    const piece=this.pieces.get(part);
    if(!piece)return false;
    const cut=piece.cut;
    if(detached)out.copy(cut.offset).applyQuaternion(cut.object.quaternion).add(cut.object.position);
    else out.copy(cut.joint).applyMatrix4(cut.bone.matrixWorld);
    return true;
  }
  reset() {
    if(!this.active)return;
    for(const {cut} of this.pieces.values())cut.dispose();
    this.pieces.clear();
    const body=this.visual.body.geometry;
    body.index.array.set(this.layout.original);body.index.needsUpdate=true;
    body.setDrawRange(0,Infinity);
  }
  dispose(){this.reset();this.material?.dispose();this.layout=null;}
}

export {KeeperInjuries,collisionPart,EXTREME_SHOT_SPEED};
