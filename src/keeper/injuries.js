import {FT} from '../../vendor/three.js';
import {splitKeeperSkin,cutKeeperPiece} from './cut-mesh.js';
import {LooseLimb,LooseContacts} from './loose-limb.js';
import {makeCutMaterial} from './cut-surface.js';

const EXTREME_SHOT_SPEED=70;

function collisionPart(capsule) {
  const a=capsule.aName;
  if(a==='head')return 'head';
  if(a==='pelvis')return null;
  return (capsule.kind==='leg'?'leg':'arm')+a.slice(-1);
}

class KeeperInjuries {
  constructor(visual) {
    this.visual=visual;this.pieces=new Map();this.material=null;
    this.layout=splitKeeperSkin(visual);
    this.surfaceCuts=new Map();this.contacts=new LooseContacts();
    this.maxTravel=0;this.point=new FT.Vector3();
  }
  get active(){return this.pieces.size>0;}
  detach(part,velocity,point) {
    if(!part||this.pieces.has(part))return null;
    const section=this.layout.sections.find(s=>s.name===part);
    if(!section)return null;
    this.material??=makeCutMaterial();
    const cut=cutKeeperPiece(this.visual,section,this.material,this.surfaceCuts.get(part));
    this.pieces.set(part,new LooseLimb(part,cut,this.visual.landmarks,velocity,point));
    this.refreshSkin();
    return {position:cut.joint.clone().applyMatrix4(cut.bone.matrixWorld),direction:velocity.clone().normalize()};
  }
  refreshSkin() {
    const body=this.visual.body.geometry;
    if(!this.active&&![...this.surfaceCuts.values()].some(s=>s.size)){
      body.index.array.set(this.layout.original);body.setDrawRange(0,Infinity);
    }else{
      let n=0;
      for(const section of this.layout.sections){
        if(this.pieces.has(section.name))continue;
        const idx=section.indices,cuts=this.surfaceCuts.get(section.name);
        if(!cuts?.size){body.index.array.set(idx,n);n+=idx.length;continue;}
        for(let i=0;i<idx.length;i+=3)if(!cuts.has(i/3)){
          body.index.array[n++]=idx[i];body.index.array[n++]=idx[i+1];body.index.array[n++]=idx[i+2];
        }
      }
      body.setDrawRange(0,n);
    }
    body.index.needsUpdate=true;
  }
  step(dt) {
    this.maxTravel=0;
    for(const piece of this.pieces.values()){piece.step(dt);this.maxTravel=Math.max(this.maxTravel,piece.maxTravel);}
  }
  render(alpha) {
    for(const piece of this.pieces.values())piece.render(alpha);
  }
  collideFeet(feet) {
    let loudest=null;
    for(const piece of this.pieces.values())for(const foot of feet){
      const hit=this.contacts.boot(piece,foot);
      if(hit&&(!loudest||hit.speed>loudest.speed))loudest=hit;
    }
    return loudest;
  }
  collideBall(physics,alpha) {
    for(const piece of this.pieces.values())this.contacts.ball(piece,physics,alpha);
  }
  contactClearance(ball) {
    let clearance=Infinity;
    for(const piece of this.pieces.values()){
      const p=piece.nodes[0].p;
      clearance=Math.min(clearance,Math.max(Math.abs(p.x-ball.position.x),Math.abs(p.y-ball.position.y),Math.abs(p.z-ball.position.z))-piece.boundRadius);
    }
    return clearance;
  }
  clearContacts() {
    for(const piece of this.pieces.values())piece.bootContacts.clear();
  }
  detachedBoneMatrix(part,boneName,out) {
    return this.pieces.get(part)?.boneMatrix(boneName,out)??false;
  }
  woundPosition(part,out,detached) {
    const piece=this.pieces.get(part);
    if(!piece)return false;
    const cut=piece.cut;
    if(detached)piece.transformReleasePoint(this.point.copy(cut.offset).add(cut.origin),0,out);
    else out.copy(cut.joint).applyMatrix4(cut.bone.matrixWorld);
    return true;
  }
  reset() {
    const dirty=this.active||this.surfaceCuts.size;
    for(const {cut} of this.pieces.values())cut.dispose();
    this.pieces.clear();this.surfaceCuts.clear();this.maxTravel=0;
    if(dirty)this.refreshSkin();
  }
  dispose(){this.reset();this.material?.map.dispose();this.material?.dispose();this.layout=null;}
}

export {KeeperInjuries,collisionPart,EXTREME_SHOT_SPEED};
