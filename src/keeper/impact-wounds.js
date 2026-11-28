import {FT} from '../../vendor/three.js';
import {FB} from '../config.js';
import {surfaceFrame,selectFaces,markMask,markMesh,bindMark,cutSurface} from './wound-surface.js';
import {WoundStrands} from './wound-strands.js';

const V=()=>new FT.Vector3();
function woundKind(part,speed,incidence,curvePace=1,ballNormalSpeed=speed*incidence){
  if(part==='body'&&speed>=70&&incidence*incidence>=.22)return 'hole';
  if(speed>=54&&incidence>=.50)return 'chip';
  if(speed>=48&&incidence<.62&&incidence>=.20)return 'trace';
  // A base shot tops out at 38 m/s before the high/curved trajectory speed-up.
  // Only the ball's closing speed into the surface counts toward a bruise.
  const directSpeed=Math.min(ballNormalSpeed,speed*incidence)/curvePace;
  return directSpeed>=36?'mark':null;
}
function anchorBone(capsule,part){
  if(part==='head')return 'head';
  if(part==='body')return 'torso';
  const a=capsule.aName,side=a.slice(-1);
  if(a.startsWith('shoulder'))return 'upperArm'+side;
  if(a.startsWith('elbow'))return 'forearm'+side;
  if(a.startsWith('hip'))return 'thigh'+side;
  if(a.startsWith('knee'))return 'shin'+side;
  return null;
}
function footprint(kind,part){
  if(kind==='hole')return [.155,.164];
  if(kind==='trace')return part==='body'?[.132,.038]:[.087,.027];
  if(kind==='chip')return part==='body'?[.080,.067]:part==='head'?[.053,.044]:[.046,.057];
  return part==='body'?[.079,.064]:part==='head'?[.046,.041]:[.045,.056];
}

class KeeperImpactWounds {
  constructor(visual,injuries){
    this.visual=visual;this.injuries=injuries;this.items=[];this.fragments=[];this.serial=0;
    this.cuts=injuries.surfaceCuts;
    this.materials={};this.textures=[];this.hole=null;
    this.a=V();this.b=V();this.m=new FT.Matrix4();this.boneWorld=new FT.Matrix4();
    this.axis=V();this.spin=new FT.Quaternion();
  }
  get active(){return this.items.length>0;}
  get torsoOpen(){return !!this.hole;}
  material(kind){
    if(this.materials[kind])return this.materials[kind];
    let options;
    if(kind==='mark'||kind==='trace'){
      const map=markMask(kind==='trace');this.textures.push(map);
      options={map,transparent:true,alphaTest:.025,depthWrite:false,roughness:.69,side:2,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-1};
    }else options={vertexColors:true,roughness:kind==='fold'?.35:.54,metalness:0,side:2};
    return this.materials[kind]=new FT.MeshStandardMaterial(options);
  }
  hit(capsule,point,normal,velocity,incoming,ballCenter,curvePace=1){
    if(!capsule||capsule.detached||!point||!normal||!velocity)return null;
    const speed=velocity.length(),part=capsule.part||'body';
    const kind=woundKind(part,speed,incoming/speed,curvePace,-velocity.dot(normal));
    if(!kind||(kind==='hole'&&this.hole))return null;
    const boneName=anchorBone(capsule,part);
    if(!boneName)return null;
    const visual=this.visual,bone=visual.bone[boneName],boneIndex=visual.bones.indexOf(bone);
    const section=this.injuries.layout.sections.find(s=>s.name===part);
    const frame=surfaceFrame(visual,section,boneIndex,point,normal,velocity,kind,ballCenter??point.clone().addScaledVector(normal,FB.ballRadius));
    if(!frame)return null;
    const [rx,ry]=footprint(kind,part),decal=kind==='trace'||kind==='mark';
    for(const w of this.items){
      if(w.part!==part||w.bone!==bone||w.center.distanceToSquared(frame.center)>.034**2)continue;
      if(w.kind===kind||w.kind==='hole'||(decal&&w.kind==='chip'))return null;
    }
    const replace=this.items.filter(w=>w.kind==='mark'||w.kind==='trace');
    if(this.items.length>=(kind==='hole'?10:9)){
      if(!replace.length)return null;
      this.removeItem(replace[0]);
    }
    const prior=this.cuts.get(part),seed=++this.serial;
    const region=selectFaces(visual,section,frame,rx,ry,kind,seed,kind==='hole'?null:prior);
    if(region.selected.length<2)return null;
    if(kind==='chip')for(const w of replace){
      if(this.items.includes(w)&&w.part===part&&w.center.distanceToSquared(frame.center)<Math.min(rx,ry)**2)this.removeItem(w);
    }
    const root=new FT.Group(),base=new FT.Matrix4().multiplyMatrices(frame.bindToBone,frame.frame);
    root.name='Keeper '+kind+' '+part;root.matrixAutoUpdate=false;root.matrix.copy(base);
    bone.add(root);root.matrixWorldNeedsUpdate=true;root.updateWorldMatrix(true,false);
    const w={id:'impact-'+seed,kind,part,root,base,bone,boneName,center:frame.center,rx,ry,depth:0,loose:false};
    this.items.push(w);
    if(decal){
      w.mark=markMesh(section,region,rx,ry,this.material(kind),visual.body);
      w.mark.bindToBone=frame.bindToBone;root.add(w.mark.mesh);
      w.mark.mesh.updateMatrixWorld(true);
    }else{
      const cut=cutSurface(section,region,rx,ry,kind,this.material('cut'),frame.center.y);
      root.add(cut.lining);w.depth=cut.depth;
      const removed=prior??new Set();for(const t of region.selected)removed.add(t);
      this.cuts.set(part,removed);this.injuries.refreshSkin();
      if(cut.fragment)this.addFragment(root,cut.fragment,normal,velocity);
      if(kind==='hole'){
        this.trimEarlierWounds(w);
        this.hole=w;
        w.rimAnchor=cut.rimAt(-.26,-.98);
        w.strands=new WoundStrands(root,rx,ry,this.material('fold'),cut.rimAt);
      }
    }
    root.updateWorldMatrix(true,true);
    const position=V();this.position(w.id,position);
    return {kind,part,id:w.id,position,direction:normal.clone().normalize()};
  }
  trimEarlierWounds(opening){
    // A later through-shot can consume an existing chip on either face. Keep
    // the old rim wherever it is still outside the new opening.
    const inverse=opening.base.clone().invert(),intoOpening=new FT.Matrix4(),point=V();
    for(const prior of this.items.slice()){
      if(prior===opening||prior.bone!==opening.bone)continue;
      intoOpening.multiplyMatrices(inverse,prior.mark?.bindToBone??prior.base);
      const mesh=prior.root.children[0],g=mesh.geometry,pos=g.attributes.position,idx=g.index?.array;
      const count=idx?.length??pos.count,keep=[];
      for(let i=0;i<count;i+=3){
        const a=idx?idx[i]:i,b=idx?idx[i+1]:i+1,c=idx?idx[i+2]:i+2;
        point.set((pos.getX(a)+pos.getX(b)+pos.getX(c))/3,(pos.getY(a)+pos.getY(b)+pos.getY(c))/3,
          (pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3).applyMatrix4(intoOpening);
        if((point.x/opening.rx)**2+(point.y/opening.ry)**2>=1||point.z>.1||point.z<-(opening.depth+.035))keep.push(a,b,c);
      }
      if(!keep.length)this.removeItem(prior);
      else if(keep.length<count)g.setIndex(keep);
    }
  }
  addFragment(root,mesh,normal,velocity){
    root.matrixWorld.decompose(mesh.position,mesh.quaternion,mesh.scale);
    this.visual.root.parent.add(mesh);
    const v=normal.clone().multiplyScalar(1.4).addScaledVector(this.a.copy(velocity).normalize(),1.05);
    v.y+=.95;
    this.fragments.push({mesh,v,p:mesh.position.clone(),last:mesh.position.clone(),q:mesh.quaternion.clone(),
      lastQ:mesh.quaternion.clone(),spin:this.b.set(.8,.45,-.5).cross(normal).addScaledVector(normal,.30).multiplyScalar(8).clone(),asleep:false});
  }
  syncLoose(){
    for(const w of this.items){
      if(!w.loose||!this.injuries.detachedBoneMatrix(w.part,w.boneName,this.boneWorld))continue;
      this.m.copy(w.root.parent.matrixWorld).invert();
      w.root.matrix.copy(this.m).multiply(this.boneWorld).multiply(w.base);w.root.updateMatrixWorld(true);
    }
  }
  onDetach(part){
    let vertexMap=null;
    for(const w of this.items){
      if(w.part!==part||w.loose)continue;
      this.visual.root.parent.add(w.root);w.loose=true;
      if(w.mark){
        const skin=this.injuries.pieces.get(part).cut.object.children.find(child=>child.isSkinnedMesh);
        if(!vertexMap){
          const ids=this.injuries.layout.sections.find(s=>s.name===part).topology.vertices;
          vertexMap=new Map();for(let i=0;i<ids.length;i++)vertexMap.set(ids[i],i);
        }
        const vertices=w.mark.vertices.map(id=>vertexMap.get(id));
        bindMark(w.mark.mesh,skin,vertices);
      }
    }
    this.syncLoose();
  }
  step(dt){
    if(!this.active||!(dt>0))return;
    if(this.hole)this.hole.strands.step(dt);
    for(const f of this.fragments){
      if(f.asleep)continue;
      f.last.copy(f.p);f.lastQ.copy(f.q);
      f.p.addScaledVector(f.v,dt);f.v.y-=FB.gravity*dt;
      const omega=f.spin.length();
      if(omega>.01)f.q.premultiply(this.spin.setFromAxisAngle(this.axis.copy(f.spin).divideScalar(omega),omega*dt));
      if(f.p.y<.015){
        f.p.y=.015;f.v.y=f.v.y<-.9?-f.v.y*.22:0;
        const drag=Math.exp(-9*dt);f.v.x*=drag;f.v.z*=drag;f.spin.multiplyScalar(drag);
        if(f.v.lengthSq()<.0006&&f.spin.lengthSq()<.001){f.asleep=true;f.last.copy(f.p);f.lastQ.copy(f.q);}
      }
    }
  }
  render(alpha){
    if(!this.active)return;
    this.syncLoose();
    if(this.hole){this.hole.root.updateWorldMatrix(true,false);this.hole.strands.render(alpha);}
    for(const f of this.fragments){
      f.mesh.position.lerpVectors(f.last,f.p,alpha);f.mesh.quaternion.slerpQuaternions(f.lastQ,f.q,alpha);
    }
  }
  position(id,out){
    const w=this.items.find(item=>item.id===id);
    if(!w)return false;
    if(w.rimAnchor)w.root.localToWorld(out.copy(w.rimAnchor));else w.root.getWorldPosition(out);
    return true;
  }
  apertureContains(center,velocity,radius){
    const w=this.hole;if(!w||!(radius>0))return false;
    w.root.updateWorldMatrix(true,false);this.m.copy(w.root.matrixWorld).invert();
    const p=this.a.copy(center).applyMatrix4(this.m),dir=this.b.copy(velocity).transformDirection(this.m);
    if(Math.abs(dir.z)<.72||p.z>.42||p.z<-(w.depth+.42))return false;
    const scale=w.root.matrixWorld.getMaxScaleOnAxis(),rx=w.rx*.80-radius/scale,ry=w.ry*.80-radius/scale;
    if(rx<=0||ry<=0)return false;
    for(const z of [0,-w.depth]){
      const t=(z-p.z)/dir.z,x=(p.x+t*dir.x)/rx,y=(p.y+t*dir.y)/ry;
      if(x*x+y*y>1)return false;
    }
    return true;
  }
  removeItem(w){
    w.root.removeFromParent();w.root.traverse(obj=>obj.geometry?.dispose());
    const i=this.items.indexOf(w);if(i>=0)this.items.splice(i,1);
  }
  reset(){
    while(this.items.length)this.removeItem(this.items.at(-1));
    for(const f of this.fragments){f.mesh.removeFromParent();f.mesh.geometry.dispose();}
    this.fragments.length=0;this.hole=null;
    if(this.cuts.size){this.cuts.clear();this.injuries.refreshSkin();}
  }
  dispose(){this.reset();for(const m of Object.values(this.materials))m.dispose();for(const t of this.textures)t.dispose();}
}

export {KeeperImpactWounds,woundKind};
