import { FT } from "../../vendor/three.js";
import { footballClamp } from "../config.js";
import { FootballBoots } from "../player/boots.js";
import { FootballKeeperMeshes } from "./meshes.js";
import { KeeperFootwork } from "./footwork.js";

/* One smooth goalkeeper: pre-baked geometry, fixed-length limbs and shared visual/contact poses. */
class FootballGoalkeeperVisual {
  static boneNames=['pelvis','torso','head','upperArmL','forearmL','handL','upperArmR','forearmR','handR','thighL','shinL','footL','thighR','shinR','footR','elbowL','elbowR','kneeL','kneeR'];
  static rests=[[0,.95,0],[0,.94,0],[0,1.506,0],[-.207,1.435,0],[-.207,1.154,0],[-.207,.895,0],[.207,1.435,0],[.207,1.154,0],[.207,.895,0],[-.095,.95,0],[-.095,.52,0],[-.095,.08,0],[.095,.95,0],[.095,.52,0],[.095,.08,0],[-.207,1.154,0],[.207,1.154,0],[-.095,.52,0],[.095,.52,0]];
  constructor(owner){
    this.owner=owner;this.scale=1.04;this.root=new FT.Group();this.group=this.root;this.root.name='Goalkeeper';owner.root.add(this.root);this.root.scale.setScalar(this.scale);
    this.up=new FT.Vector3(0,1,0);this.down=new FT.Vector3(0,-1,0);this.forward=new FT.Vector3(0,0,-1);this.xAxis=new FT.Vector3(1,0,0);this.zAxis=new FT.Vector3(0,0,1);
    this.footwork=new KeeperFootwork(this.scale);this.ankleTargets=[new FT.Vector3(),new FT.Vector3()];this.upperQ=new FT.Quaternion();
    this.v=new FT.Vector3();this.v2=new FT.Vector3();this.v3=new FT.Vector3();this.v4=new FT.Vector3();this.q=new FT.Quaternion();this.q2=new FT.Quaternion();this.bodyQ=new FT.Quaternion();this.yawQ=new FT.Quaternion();this.inverseYaw=new FT.Quaternion();this.hip=new FT.Vector3();this.target=new FT.Vector3();this.leadTarget=new FT.Vector3();this.handCentreLocal=new FT.Vector3(0,-.094,-.009);this.handDirection=new FT.Vector3();this.handPalm=new FT.Vector3();this.handRestPalm=new FT.Vector3();this.handSide=new FT.Vector3();this.handBasis=new FT.Matrix4();
    this.bones=FootballGoalkeeperVisual.boneNames.map((name,i)=>{const b=new FT.Bone();b.name=name;b.position.set(...FootballGoalkeeperVisual.rests[i]);this.root.add(b);return b;});this.bone={};for(let i=0;i<this.bones.length;i++)this.bone[FootballGoalkeeperVisual.boneNames[i]]=this.bones[i];
    const atlas=this.makeAtlas(),map=new FT.CanvasTexture(atlas);map.colorSpace=FT.SRGBColorSpace;map.anisotropy=4;owner.textures.add(map);this.bodyCanvas=atlas;
    this.material=owner.material(new FT.MeshStandardMaterial({map,color:0xffffff,roughness:.93,metalness:0}));
    this.body=new FT.SkinnedMesh(owner.geometry(FootballKeeperMeshes.create('body')),this.material);this.body.name='Smooth black keeper kit';this.root.add(this.body);
    const restBounds=this.body.geometry.boundingSphere;
    this.body.boundingSphere=restBounds.clone();
    this.skinReach=restBounds.radius+Math.max(...this.bones.map(b=>b.position.distanceTo(restBounds.center)));
    this.skeleton=new FT.Skeleton(this.bones);this.root.updateMatrixWorld(true);this.body.bind(this.skeleton);
    const bootMap=new FT.CanvasTexture(this.makeBootAtlas());bootMap.colorSpace=FT.SRGBColorSpace;bootMap.anisotropy=4;owner.textures.add(bootMap);this.bootCanvas=bootMap.image;
    this.bootMaterial=owner.material(new FT.MeshStandardMaterial({map:bootMap,color:0xffffff,roughness:.70,metalness:0}));this.hands=[];this.boots=[];
    for(let i=0;i<2;i++){
      const side=i?'R':'L',hand=i?'right':'left',glove=new FT.Mesh(owner.geometry(FootballKeeperMeshes.create(i?'gloveR':'gloveL')),this.material);glove.name=hand+' padded goalkeeper glove';this.root.add(glove);this.hands.push(glove);
      const boot=new FT.Mesh(owner.geometry(this.makeKeeperBoot(hand)),this.bootMaterial);boot.name=hand+' 285 mm black goalkeeper boot';boot.scale.setScalar(1/(FootballBoots.authorScale*this.scale));this.root.add(boot);this.boots.push(boot);
    }
    this.landmarks={};for(const name of ['pelvis','chest','neck','head','handL','handR','wristL','wristR','elbowL','elbowR','shoulderL','shoulderR','hipL','hipR','kneeL','kneeR','ankleL','ankleR','toeL','toeR'])this.landmarks[name]=new FT.Vector3();
    // Both the fixed-step solver and the rendered pose use these same joints.
    const b=this.bone,lm=this.landmarks;
    this.landmarkOrigins=[[lm.pelvis,b.pelvis.position],[lm.neck,b.head.position]];
    this.limbs=['L','R'].map(side=>{
      const joints={};
      for(const name of ['thigh','shin','foot','knee','upperArm','forearm','hand','elbow'])joints[name]=b[name+side];
      for(const [point,joint] of [['hip','thigh'],['knee','shin'],['ankle','foot'],['shoulder','upperArm'],['elbow','forearm'],['wrist','hand']])
        this.landmarkOrigins.push([lm[point+side],joints[joint].position]);
      joints.palmCentre=lm['hand'+side];joints.toe=lm['toe'+side];
      return joints;
    });
    const capsule=(aName,bName,radius,kind)=>({aName,bName,a:this.landmarks[aName],b:this.landmarks[bName],radius,kind});
    this.capsules=[capsule('handL','handL',.103,'glove'),capsule('handR','handR',.103,'glove'),capsule('pelvis','chest',.173,'body'),capsule('head','head',.098,'body')];
    for(const s of ['L','R'])this.capsules.push(capsule('shoulder'+s,'elbow'+s,.064,'body'),capsule('elbow'+s,'wrist'+s,.053,'body'),capsule('hip'+s,'knee'+s,.077,'leg'),capsule('knee'+s,'ankle'+s,.055,'leg'),capsule('ankle'+s,'toe'+s,.043,'leg'));
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;const c=canvas.getContext('2d'),gradient=c.createRadialGradient(32,32,1,32,32,31);gradient.addColorStop(0,'rgba(0,0,0,.50)');gradient.addColorStop(.5,'rgba(0,0,0,.22)');gradient.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=gradient;c.fillRect(0,0,64,64);const shadowMap=new FT.CanvasTexture(canvas);owner.textures.add(shadowMap);this.shadowMaterial=owner.material(new FT.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,side:2,forceSinglePass:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));this.shadow=new FT.Mesh(owner.geometry(new FT.PlaneGeometry(1,1)),this.shadowMaterial);this.shadow.name='Goalkeeper contact shadow';this.shadow.rotation.x=-Math.PI/2;owner.root.add(this.shadow);
    this.ragdollPoints=Object.fromEntries(Object.keys(this.landmarks).map(name=>[name,new FT.Vector3()]));
    this.ragdollSegments=[];this.ragdollJoints=[];
    const footAxis=new FT.Vector3(0,-.035,-.178).normalize(),handAxis=this.handCentreLocal.clone().normalize();
    const addSegment=(bone,from,to,axis,parent)=>this.ragdollSegments.push({
      bone:this.bone[bone],from:this.ragdollPoints[from],to:this.ragdollPoints[to],axis,parent:this.bone[parent],palm:axis===handAxis,
      startDirection:new FT.Vector3(),startRotation:new FT.Quaternion(),readyRotation:new FT.Quaternion()
    });
    addSegment('head','neck','head',this.up,'torso');
    for(const side of ['L','R']){
      for(const [name,from,to,axis,parent] of [
        ['thigh','hip','knee',this.down],['shin','knee','ankle',this.down,'thigh'],['foot','ankle','toe',footAxis,'shin'],
        ['upperArm','shoulder','elbow',this.down],['forearm','elbow','wrist',this.down,'upperArm'],['hand','wrist','hand',handAxis,'forearm']
      ]){
        addSegment(name+side,from+side,to+side,axis,parent?parent+side:'torso');
      }
      for(const [name,upper,lower] of [['elbow','upperArm','forearm'],['knee','thigh','shin']]){
        this.ragdollJoints.push({bone:this.bone[name+side],point:this.ragdollPoints[name+side],
          upper:this.bone[upper+side].quaternion,lower:this.bone[lower+side].quaternion,sign:1,readyRotation:new FT.Quaternion()});
      }
    }
    this.ragdollYaw=new FT.Quaternion();this.ragdollInverseParent=new FT.Quaternion();this.ragdollDelta=new FT.Quaternion();
    this.ragdollNeutral=new FT.Quaternion();this.ragdollDirection=new FT.Vector3();this.ragdollRelative=new FT.Vector3();
    this.ragdollBasis=new FT.Matrix4();this.ragdollRight=new FT.Vector3();this.ragdollUp=new FT.Vector3();this.ragdollBack=new FT.Vector3();
    this._state={position:new FT.Vector3(0,0,-51.9),yaw:Math.PI,phase:'ready',phaseProgress:0,side:1,targetHeight:1,time:0,lateralSpeed:0};this.footwork.reset(this._state);this.updatePose(this._state);
  }
  smooth(a,b,x){const t=footballClamp((x-a)/(b-a),0,1);return t*t*(3-2*t);}
  mix(a,b,t){return a+(b-a)*t;}
  makeAtlas(){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;const c=canvas.getContext('2d');
    const colours=['#171b20','#171b20','#181d22','#13171b','#151a1e','#161d22','#baa08c','#101417','#baa08c','#d0d6c9','#3b362d','#252d31','#d0d6c9','#dde1d5','#20282c','#baa08c'];
    let seed=6513;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    for(let k=0;k<16;k++){const x=(k%4)*256,y=Math.floor(k/4)*256;c.save();c.translate(x,y);c.scale(2,2);c.fillStyle=colours[k];c.fillRect(0,0,128,128);
      if(k!==6&&k!==15){for(let j=0;j<1400;j++){c.fillStyle=random()>.5?'rgba(255,255,255,.025)':'rgba(0,0,0,.025)';c.fillRect(random()*128,random()*128,.6,.6);}}
      if([0,1,2,3,4].includes(k)){c.strokeStyle='rgba(125,145,151,.028)';c.lineWidth=.35;for(let xx=5;xx<125;xx+=5){c.beginPath();c.moveTo(xx,0);c.lineTo(xx,128);c.stroke();}c.fillStyle='rgba(0,0,0,.12)';c.fillRect(0,118,128,3);}
      if(k===9){
        // A single continuous backhand panel replaces a triangle-coloured edge.
        c.fillStyle='#293238';c.beginPath();c.moveTo(47,24);c.lineTo(82,24);c.quadraticCurveTo(91,24,92,34);c.lineTo(93,54);c.quadraticCurveTo(93,64,84,68);c.quadraticCurveTo(63,76,43,68);c.quadraticCurveTo(35,64,35,55);c.lineTo(36,35);c.quadraticCurveTo(37,24,47,24);c.closePath();c.fill();
        c.strokeStyle='rgba(104,120,122,.28)';c.lineWidth=.7;c.beginPath();c.moveTo(43,38);c.quadraticCurveTo(64,41,85,38);c.moveTo(42,54);c.quadraticCurveTo(64,59,86,54);c.stroke();
      }
      if(k===12||k===13){c.strokeStyle='rgba(51,67,69,.13)';c.lineWidth=.65;for(let yy=13;yy<120;yy+=22){c.beginPath();c.moveTo(5,yy);c.quadraticCurveTo(64,yy+8,123,yy);c.stroke();}}
      c.restore();}
    return canvas;
  }
  makeKeeperBoot(hand){
    const geometry=FootballBoots.create(hand),uv=geometry.attributes.uv;let cuff=false;
    // The first contiguous accent island is the two outer cuff rings. Keep
    // the collar black while the later lace / stud islands remain slate.
    for(let i=0;i<uv.count;i++){const u=uv.getX(i),v=uv.getY(i),accent=u>.5&&v<.5;if(accent){cuff=true;uv.setXY(i,u-.5,v+.5);}else if(cuff)break;}return geometry;
  }
  makeBootAtlas(){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=512;const c=canvas.getContext('2d');
    for(let k=0;k<4;k++){c.save();c.translate(k%2*256,Math.floor(k/2)*256);c.fillStyle=['#181d20','#20272b','#0c1012','#7c888c'][k];c.fillRect(0,0,256,256);
      if(k===1){const g=c.createLinearGradient(0,0,256,0);g.addColorStop(0,'rgba(0,0,0,.25)');g.addColorStop(.45,'rgba(110,128,135,.15)');g.addColorStop(.6,'rgba(110,128,135,.08)');g.addColorStop(1,'rgba(0,0,0,.25)');c.fillStyle=g;c.fillRect(0,0,256,256);c.strokeStyle='rgba(130,149,156,.20)';c.lineWidth=1.1;for(const sign of [-1,1]){c.beginPath();c.moveTo(128+sign*60,24);c.bezierCurveTo(128+sign*36,70,128+sign*72,155,128+sign*91,231);c.stroke();}c.fillStyle='rgba(190,205,211,.06)';for(let y=76;y<250;y+=7)for(let x=20;x<240;x+=7)c.fillRect(x+(y%14?3:0),y,1,1);}
      c.restore();}return canvas;
  }
  rotate(q,x=0,y=0,z=0){q.setFromAxisAngle(this.up,y);if(x)q.multiply(this.q2.setFromAxisAngle(this.xAxis,x));if(z)q.multiply(this.q2.setFromAxisAngle(this.zAxis,z));return q;}
  solveJoint(root,end,l1,l2,bend,out){
    this.v.subVectors(end,root);let distance=this.v.length();if(distance<.00001)this.v.set(0,-1,0);else this.v.multiplyScalar(1/distance);
    distance=footballClamp(distance,.001,l1+l2-.00002);end.copy(root).addScaledVector(this.v,distance);
    const along=(l1*l1-l2*l2+distance*distance)/(2*distance),height=Math.sqrt(Math.max(0,l1*l1-along*along));
    this.v2.copy(bend).addScaledVector(this.v,-bend.dot(this.v));if(this.v2.lengthSq()<.00001)this.v2.set(0,0,-1);this.v2.normalize();return out.copy(root).addScaledVector(this.v,along).addScaledVector(this.v2,height);
  }
  aimBone(bone,from,to){bone.position.copy(from);this.v.subVectors(to,from).normalize();bone.quaternion.setFromUnitVectors(this.down,this.v);return bone;}
  readyHandQuaternion(wrist,elbow,side,armQuaternion,blend,out,grip){
    // The lowered hands continue the forearms, keeping the wrists neutral.
    // Open palms face into play and slightly toward one another.
    this.handDirection.subVectors(wrist,elbow).normalize();
    this.handPalm.set(-side*(.45+1.15*grip),.18*grip,-1+.65*grip);
    this.handPalm.addScaledVector(this.handDirection,-this.handPalm.dot(this.handDirection));
    if(blend>=.999999)return out.copy(armQuaternion);
    // Blend palm directions in the forearm frame. Keeping them in the same
    // hemisphere prevents a shortest-path quaternion flip on high reaches.
    this.handRestPalm.set(0,0,-1).applyQuaternion(armQuaternion);
    const alignment=this.handPalm.dot(this.handRestPalm);if(alignment<.5)this.handPalm.addScaledVector(this.handRestPalm,.5-alignment);
    this.handPalm.normalize().lerp(this.handRestPalm,blend).normalize();
    this.handSide.crossVectors(this.handDirection,this.handPalm).normalize();
    // A small relaxed wrist angle lets the softly curled fingertips hang down.
    const tilt=.1396263402*(1-blend),cos=Math.cos(tilt),sin=Math.sin(tilt);
    this.v.copy(this.handDirection);this.handDirection.multiplyScalar(cos).addScaledVector(this.handPalm,-sin);
    this.handPalm.multiplyScalar(cos).addScaledVector(this.v,sin);
    this.v.copy(this.handDirection).negate();this.v2.copy(this.handPalm).negate();
    this.handBasis.makeBasis(this.handSide,this.v,this.v2);return out.setFromRotationMatrix(this.handBasis);
  }
  updatePose(state,alpha=1){
    const t=footballClamp(state.phaseProgress||0,0,1),phase=state.phase||'ready',yaw=state.yaw??Math.PI,time=state.time||0,side=state.side>=0?1:-1,dir=side*(Math.cos(yaw)>=0?1:-1);
    this.root.position.copy(state.position);this.yawQ.setFromAxisAngle(this.up,yaw);this.root.quaternion.copy(this.yawQ);this.inverseYaw.copy(this.yawQ).invert();
    const height=footballClamp((state.targetHeight||1)/this.scale,.13,2.65),rollTarget=this.mix(1.47,.55,this.smooth(.25,2.65,height));
    let roll=0,hipY=.884+Math.sin(time*2.3)*.004,reach=0,settle=0,recover=0,push=0;
    if(phase==='push'){push=this.smooth(0,1,t);hipY-=.124*push;roll=.12*push;}
    else if(phase==='dive'){
      reach=this.smooth(0,.45,t);push=1-reach;settle=this.smooth(.70,1,t);roll=this.mix(.12,rollTarget,reach);roll=this.mix(roll,1.48,settle);
      const flightHip=footballClamp(height-.94*Math.cos(rollTarget)+.06,.30,1.78);hipY=this.mix(.760,flightHip,reach);hipY=this.mix(hipY,.238,settle);
    }else if(phase==='land'){reach=1;settle=1;roll=1.48;hipY=.238-.018*Math.sin(Math.PI*t);}
    else if(phase==='recover'){
      reach=1;settle=1;recover=this.smooth(0,1,t);roll=1.48*(1-this.smooth(0,.65,t));hipY=this.mix(.238,.50,this.smooth(0,.50,t));hipY=this.mix(hipY,.884,this.smooth(.45,1,t));
    }
    const activeDive=reach*(1-recover),fw=this.footwork;
    // Drop behind the planted leg. The opposite boot attacks the low ball
    // while the arms stay free to cover either side of the upper body.
    const block=(state.block||0)*(1-activeDive)*(1-(state.gather||0));
    const blockSide=state.blockSide<0?-1:1;
    const scoop=(state.scoop||0)*(1-activeDive);
    hipY-=.48*scoop+.44*block;
    const feetWeight=alpha===null?0:phase==='ready'?1:phase==='push'?1-push:0;
    if(alpha===null)alpha=1; // The ragdoll stands into a stationary ready pose.
    const effort=this.mix(fw.previousEffort,fw.effort,alpha)*feetWeight;
    const weight=this.mix(fw.previousWeight,fw.weight,alpha)*feetWeight;
    const leftGuard=this.mix(fw.feet[0].previousGuard,fw.feet[0].guard,alpha)*feetWeight;
    const rightGuard=this.mix(fw.feet[1].previousGuard,fw.feet[1].guard,alpha)*feetWeight;
    const offload=leftGuard-rightGuard;
    const guardedLoad=weight<0?-weight*leftGuard:weight*rightGuard;
    const sway=weight*(.009+.019*effort)+offload*(.025+.011*effort);
    hipY-=effort*.038;hipY+=effort*Math.abs(weight)*.012;
    hipY-=Math.max(leftGuard,rightGuard)*.012+guardedLoad*effort*.045;
    for(let i=0;i<2;i++){
      const f=fw.feet[i],a=this.ankleTargets[i];
      a.set(f.side*.231,.080,-.018+f.side*.018);
      if(feetWeight>0){
        this.v3.lerpVectors(f.previous,f.at,alpha).sub(state.position).applyQuaternion(this.inverseYaw).multiplyScalar(1/this.scale);
        this.v3.y+=.080;a.lerp(this.v3,feetWeight);
        // When one leg trails a wide shuffle the hips sink, keeping the
        // planted sole on the grass and leaving a bend in the supporting knee.
        hipY=Math.min(hipY,a.y+Math.sqrt(Math.max(.18,.857**2-(a.x-sway-f.side*.095)**2-a.z**2)));
      }
      if(block>0&&f.side===blockSide){
        a.lerp(this.v3.set(f.side*.83,.083,-.18),block);
        a.y+=.072*Math.sin(Math.PI*block);
      }
    }
    const legLead=this.ankleTargets[1].z-this.ankleTargets[0].z;
    const twist=footballClamp(legLead*.17,-.09,.09)*feetWeight;
    const guardLean=offload*.035+weight*guardedLoad*.070;
    this.hip.set(sway,hipY,.035*scoop);this.rotate(this.bodyQ,-.09*(1-activeDive)-effort*.045-.68*scoop,twist,-dir*roll-weight*.021-guardLean);
    this.upperQ.copy(this.bodyQ).multiply(this.q.setFromAxisAngle(this.up,-1.7*twist));
    this.bone.pelvis.position.copy(this.hip);this.bone.pelvis.quaternion.copy(this.bodyQ);
    this.bone.torso.position.set(0,-.01,0).applyQuaternion(this.bodyQ).add(this.hip);this.bone.torso.quaternion.copy(this.upperQ);
    this.bone.head.position.set(0,.556,0).applyQuaternion(this.upperQ).add(this.hip);this.bone.head.quaternion.copy(this.upperQ).multiply(this.q.setFromAxisAngle(this.xAxis,.045+effort*.035-.13*scoop));
    for(let i=0;i<2;i++){
      const bones=this.limbs[i],sg=i?1:-1,hand=i?'right':'left',hip=bones.thigh.position,ankle=bones.foot.position,knee=bones.shin.position;
      hip.set(sg*.095,0,0).applyQuaternion(this.bodyQ).add(this.hip);
      ankle.copy(this.ankleTargets[i]);
      if(activeDive>0){
        this.v3.set(sg*.15,-.76+(sg===dir?.18:0),sg===dir?-.06:.13).applyQuaternion(this.bodyQ).add(this.hip);this.v3.y+=.18*reach;
        // Side landing: one leg folded slightly above the supporting calf.
        this.v4.set(-dir*(sg===dir?.40:.70),sg===dir?.34:.11,sg===dir?-.15:.12);this.v3.lerp(this.v4,settle);ankle.lerp(this.v3,activeDive);
      }
      if(phase==='recover'){
        const kneel=this.smooth(0,.42,t)*(1-this.smooth(.55,1,t));this.v3.set(sg*.18,.080,sg===dir?-.27:.27);ankle.lerp(this.v3,kneel);ankle.lerp(this.v4.set(sg*.231,.080,-.018),this.smooth(.52,1,t));
      }
      const f=fw.feet[i],bootYaw=f.previousYaw+Math.atan2(Math.sin(f.yaw-f.previousYaw),Math.cos(f.yaw-f.previousYaw))*alpha-yaw;
      const footQ=bones.foot.quaternion;this.rotate(footQ,-.04+feetWeight*this.mix(f.previousPitch,f.pitch,alpha),sg*.08+feetWeight*Math.atan2(Math.sin(bootYaw),Math.cos(bootYaw)),0);if(activeDive>0)footQ.slerp(this.q.copy(this.bodyQ).multiply(this.q2.setFromAxisAngle(this.xAxis,sg===dir?-.27:.24)),activeDive);
      if(block>0&&sg===blockSide)footQ.slerp(this.q.setFromAxisAngle(this.up,-sg*.54),block);
      const clearance=FootballBoots.groundClearance(footQ,hand)/(FootballBoots.authorScale*this.scale);ankle.y=Math.max(ankle.y,clearance);
      // Clamp after sole support correction; this keeps the ankle continuous
      // with the shin rather than floating a separately rendered boot.
      this.v3.set(0,.04,-1).applyQuaternion(this.bodyQ);
      if(block>0&&sg!==blockSide)this.v3.lerp(this.v4.set(-sg*.72,-.38,-.58),block);
      this.solveJoint(hip,ankle,.43,.44,this.v3,knee);this.aimBone(bones.thigh,hip,knee);this.aimBone(bones.shin,knee,ankle);
      bones.knee.position.copy(knee);bones.knee.quaternion.copy(bones.thigh.quaternion).slerp(bones.shin.quaternion,.5);
      this.boots[i].position.copy(ankle);this.boots[i].quaternion.copy(footQ);
      const shoulder=bones.upperArm.position,wrist=bones.hand.position,elbow=bones.forearm.position;
      shoulder.set(sg*.207,.485,0).applyQuaternion(this.upperQ).add(this.hip);
      wrist.set(sg*(.32-.035*push),hipY+.13-.025*push,-.34+.035*push);
      wrist.z-=sg*footballClamp(legLead*.19,-.088,.088)*feetWeight;
      wrist.x+=weight*.014;wrist.y+=effort*.030+sg*weight*.015;
      if(block>0){
        this.v3.set(sg*.47,.18,-.12).applyQuaternion(this.upperQ).add(shoulder);
        wrist.lerp(this.v3,block);
      }
      if(activeDive>0){
        // Work from the frozen predicted ball point, but solve a fixed-length
        // arm: unreachable shots remain genuinely unreachable.
        if(state.reachTarget)this.leadTarget.copy(state.reachTarget).sub(state.position).applyQuaternion(this.inverseYaw).multiplyScalar(1/this.scale);
        else this.leadTarget.set(dir*.98,height,-.32);
        this.leadTarget.x-=dir*(sg===dir?.015:.065);this.leadTarget.y-=sg===dir?0:.095;this.leadTarget.z+=sg===dir?0:.045;
        this.v3.subVectors(this.leadTarget,shoulder).normalize();this.leadTarget.addScaledVector(this.v3,-.096);
        this.v4.set(dir*.93,.16+(sg===dir?0:.09),-.22+(sg===dir?0:.08));this.leadTarget.lerp(this.v4,settle);wrist.lerp(this.leadTarget,activeDive);
      }
      if(phase==='recover'){
        const support=this.smooth(.08,.30,t)*(1-this.smooth(.48,.84,t));this.v4.set(dir*(sg===dir?.30:.12),sg===dir?.11:.45,sg===dir?-.10:-.30);wrist.lerp(this.v4,support);
      }
      const gather=state.gather||0,carry=state.carry||0;
      if(gather>0 && state.gatherTarget){
        // Wrap both palms around the contact point. The same arm-length
        // constraint drives the rendered gloves and their collision shapes.
        this.leadTarget.copy(state.gatherTarget).sub(state.position).applyQuaternion(this.inverseYaw).multiplyScalar(1/this.scale);
        this.leadTarget.x+=sg*.124;
        if(carry>0){
          this.v4.set(sg*.166,.25,-.29).applyQuaternion(this.upperQ).add(this.hip);
          this.leadTarget.lerp(this.v4,carry);
        }
        this.v3.subVectors(this.leadTarget,shoulder).normalize();
        this.leadTarget.addScaledVector(this.v3,-.094);
        wrist.lerp(this.leadTarget,gather*(1-activeDive*(1-carry)));
      }
      this.v3.set(sg*.40,-.60,-.40).lerp(this.v4.set(sg*.22,-.55,1),activeDive);this.solveJoint(shoulder,wrist,.281,.259,this.v3,elbow);this.aimBone(bones.upperArm,shoulder,elbow);this.aimBone(bones.forearm,elbow,wrist);
      this.readyHandQuaternion(wrist,elbow,sg,bones.forearm.quaternion,activeDive,bones.hand.quaternion,Math.max(scoop,carry)*gather);bones.elbow.position.copy(elbow);bones.elbow.quaternion.copy(bones.upperArm.quaternion).slerp(bones.forearm.quaternion,.5);
      this.hands[i].position.copy(wrist);this.hands[i].quaternion.copy(bones.hand.quaternion);
    }
    // Collision landmarks and actual skin share the very same authored pose.
    // The ground check reads the root transform and local joints. Publish the
    // child matrices and skin palette once the final height is known.
    this.root.updateWorldMatrix(false,false);this.updateLandmarks();
    // Conservative support only during dives / recovery, based on the real
    // anatomical contacts. No hand, head or calf is allowed through the pitch.
    let lift=0;for(const c of this.capsules)if(!c.detached)lift=Math.max(lift,c.radius-Math.min(c.a.y,c.b.y));
    if(lift>.0001)this.root.position.y+=lift+.001;
    this.root.updateMatrixWorld(true);this.skeleton.update();
    if(lift>.0001)this.updateLandmarks();
    this.updateSkinBounds();
    this.shadow.position.set(state.position.x,.017,state.position.z);this.shadow.rotation.z=0;this.shadow.scale.set(1.05+activeDive*1.9,.72+activeDive*.18,1);this.shadowMaterial.opacity=1-footballClamp((hipY-.85)*.35,0,.45);
  }
  captureRagdollPose(){
    // Retain each segment's twist relative to its parent when the motors release.
    // Endpoint constraints can then swing the limbs without rolling the skin at impact.
    this.ragdollYaw.copy(this.root.quaternion);
    for(const segment of this.ragdollSegments){
      segment.startRotation.copy(segment.parent.quaternion).invert().multiply(segment.bone.quaternion);
      segment.startDirection.copy(segment.axis).applyQuaternion(segment.startRotation);
    }
    for(const joint of this.ragdollJoints)joint.sign=joint.upper.dot(joint.lower)<0?-1:1;
    return this.landmarks;
  }
  captureRagdollRecoveryPose(){
    // The keeper may rise facing a different direction. Cache the ready
    // rotations in the same local frame as the interpolated ragdoll.
    this.ragdollDelta.copy(this.ragdollYaw).invert().multiply(this.root.quaternion);
    for(const segment of this.ragdollSegments){
      segment.readyRotation.copy(this.ragdollDelta).multiply(segment.bone.quaternion);
    }
    for(const joint of this.ragdollJoints)joint.readyRotation.copy(this.ragdollDelta).multiply(joint.bone.quaternion);
    return this.landmarks;
  }
  ragdollFrame(out,rightReference,upReference){
    this.ragdollUp.copy(upReference).normalize();
    this.ragdollBack.crossVectors(rightReference,this.ragdollUp).normalize();
    this.ragdollRight.crossVectors(this.ragdollUp,this.ragdollBack);
    return out.setFromRotationMatrix(this.ragdollBasis.makeBasis(this.ragdollRight,this.ragdollUp,this.ragdollBack));
  }
  updateRagdollPose(pose){
    const p=this.ragdollPoints,b=this.bone;
    this.root.position.set(pose.pelvis.x,0,pose.pelvis.z);
    this.root.quaternion.copy(this.ragdollYaw);
    this.inverseYaw.copy(this.ragdollYaw).invert();
    for(const name in p)p[name].copy(pose[name]).sub(this.root.position).applyQuaternion(this.inverseYaw).multiplyScalar(1/this.scale);

    this.v3.subVectors(p.shoulderR,p.shoulderL);
    this.ragdollFrame(this.bodyQ,this.v3,this.v4.subVectors(p.neck,p.pelvis));
    b.pelvis.position.copy(p.pelvis);b.pelvis.quaternion.copy(this.bodyQ);
    b.torso.position.copy(p.chest).addScaledVector(this.ragdollUp,-.34);b.torso.quaternion.copy(this.bodyQ);
    const readyWeight=pose.readyWeight||0;
    for(const segment of this.ragdollSegments){
      const {bone,from,to,axis,parent,palm,startDirection,startRotation,readyRotation}=segment;
      bone.position.copy(from);
      this.ragdollDirection.subVectors(to,from).normalize();
      this.ragdollInverseParent.copy(parent.quaternion).invert();
      this.ragdollRelative.copy(this.ragdollDirection).applyQuaternion(this.ragdollInverseParent);
      this.ragdollDelta.setFromUnitVectors(startDirection,this.ragdollRelative);
      bone.quaternion.copy(parent.quaternion).multiply(this.ragdollDelta).multiply(startRotation);
      const support=palm?1-this.smooth(.070,.098,to.y*this.scale):0;
      if(support>0){
        // Roll onto the palm while the wrist and fingers keep their solved positions.
        this.v.copy(this.down).addScaledVector(this.ragdollDirection,this.ragdollDirection.y);
        const amount=support*this.smooth(.25,.78,this.v.length());
        this.v.normalize();
        this.v2.copy(this.forward).applyQuaternion(bone.quaternion);
        this.v2.addScaledVector(this.ragdollDirection,-this.v2.dot(this.ragdollDirection)).normalize();
        const roll=this.v3.crossVectors(this.v2,this.v).dot(this.ragdollDirection)*amount;
        bone.quaternion.premultiply(this.ragdollDelta.setFromAxisAngle(this.ragdollDirection,roll));
      }
      if(readyWeight>0){
        this.ragdollRelative.copy(axis).applyQuaternion(readyRotation);
        this.ragdollNeutral.copy(readyRotation).premultiply(this.ragdollDelta.setFromUnitVectors(this.ragdollRelative,this.ragdollDirection));
        bone.quaternion.slerp(this.ragdollNeutral,readyWeight);
      }
    }
    for(const {bone,point,upper,lower,sign,readyRotation} of this.ragdollJoints){
      bone.position.copy(point);
      // Keep the midpoint on its original quaternion branch through deep bends.
      // Picking the shortest arc each frame can flip the skin by 180 degrees.
      const weight=sign*this.smooth(-.96,-.66,sign*upper.dot(lower));
      bone.quaternion.set(upper.x+lower.x*weight,upper.y+lower.y*weight,upper.z+lower.z*weight,upper.w+lower.w*weight).normalize();
      bone.quaternion.slerp(readyRotation,readyWeight);
    }
    for(let i=0;i<2;i++){
      const {hand,foot}=this.limbs[i];
      this.hands[i].position.copy(hand.position);this.hands[i].quaternion.copy(hand.quaternion);
      this.boots[i].position.copy(foot.position);this.boots[i].quaternion.copy(foot.quaternion);
    }
    this.root.updateMatrixWorld(true);this.skeleton.update();this.updateLandmarks();this.updateSkinBounds();

    const torso=this.v.subVectors(pose.neck,pose.pelvis),flat=Math.hypot(torso.x,torso.z)/Math.max(.001,torso.length());
    this.shadow.position.set(pose.pelvis.x+torso.x*.25,.017,pose.pelvis.z+torso.z*.25);
    this.shadow.rotation.z=.5*Math.atan2(-2*torso.x*torso.z,torso.x*torso.x-torso.z*torso.z)*this.smooth(.10,.42,flat);
    this.shadow.scale.set(1.05+flat*1.14,.72+flat*.16,1);
    this.shadowMaterial.opacity=1-footballClamp((pose.pelvis.y-.85)*.35,0,.45);
  }
  updateLandmarks(){
    const world=this.root.matrixWorld,b=this.bone;
    for(const pair of this.landmarkOrigins)pair[0].copy(pair[1]).applyMatrix4(world);
    this.landmarks.chest.set(0,.34,0).applyQuaternion(b.torso.quaternion).add(b.torso.position).applyMatrix4(world);
    this.landmarks.head.set(0,.18,0).applyQuaternion(b.head.quaternion).add(b.head.position).applyMatrix4(world);
    for(const limb of this.limbs){
      limb.palmCentre.copy(this.handCentreLocal).applyQuaternion(limb.hand.quaternion).add(limb.hand.position).applyMatrix4(world);
      limb.toe.set(0,-.035,-.178).applyQuaternion(limb.foot.quaternion).add(limb.foot.position).applyMatrix4(world);
    }
  }
  updateSkinBounds(){
    // Every weighted vertex lies in the convex hull of its bone-transformed
    // positions. Enclosing every joint plus its maximum bind-space offset
    // also encloses a diving or ragdolled keeper without re-skinning vertices.
    const bounds=this.body.boundingSphere;
    bounds.center.copy(this.bone.pelvis.position);
    let furthest=0;
    for(const b of this.bones)furthest=Math.max(furthest,b.position.distanceToSquared(bounds.center));
    bounds.radius=Math.sqrt(furthest)+this.skinReach;
  }
  dispose(){this.skeleton.dispose();this.root.removeFromParent();this.shadow.removeFromParent();}
}

export { FootballGoalkeeperVisual };
