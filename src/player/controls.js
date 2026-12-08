import { FT } from "../../vendor/three.js";
import { FB, footballClamp } from "../config.js";
import { DEFAULT_SETTINGS, SNAP_ANGLE } from "../settings.js";
import { calibrationProfile, readCalibration, saveCalibration } from "./calibration-storage.js";
import { PitchWalk } from "./pitch-walk.js";
import { createInterfaceMaterial } from "../render/optics.js";

const VR_BOOT_DROP=.05;
const SPECTATOR_SPEED_MULTIPLIER=1.5;

function xrPose(frame,space,base) {
  if(frame&&space&&base)try{return frame.getPose(space,base);}catch{}
  return null;
}

class FootballControls {
  constructor(scene,rig,camera,field) {
    this.scene=scene;this.rig=rig;this.camera=camera;this.field=field;
    this.walk=new PitchWalk();
    this.spectator=false;this.spectatorReturn=new FT.Vector3();this.spectatorYaw=0;
    this.flightTriggersArmed=false;this.flightSticksArmed=false;this.flightExitHeld=false;this.flightTurn=0;
    this.flightRecenterHead=null;this.flightRecenterYaw=0;
    this.headLocal=new FT.Vector3(0,1.7,0);this.headOrientation=new FT.Quaternion();
    this.headWorld=new FT.Vector3();this.viewOrientation=new FT.Quaternion();
    this.forward=new FT.Vector3(0,0,-1);this.right=new FT.Vector3(1,0,0);
    this.velocity=new FT.Vector3();this.up=new FT.Vector3(0,1,0);
    this.runBonusSpeed=0;this.runBonusTravel=new FT.Vector3();this.previousRunBonusTravel=new FT.Vector3();
    this.runBonusSample=new FT.Vector3();this.runBonusVelocity=new FT.Vector3();
    this.temp=new FT.Vector3();this.temp2=new FT.Vector3();this.instepQ=new FT.Quaternion();this.shinQ=new FT.Quaternion();
    this.pitchAxis=new FT.Vector3(1,0,0);
    // Player feet may pass through the turf during a low swing. This limit is
    // measured at the actual shoe surface, not at its ankle or contact centre.
    this.floorPenetration=.20;
    this.footAxis=new FT.Vector3();this.contactOffset=new FT.Vector3();
    this.calibration={stage:'floor',progress:0,stable:false,reason:'Touch both controllers to the floor.',floorY:0,revision:0,awaitRelease:true};
    this.calibrationRecord=null;this.calibrationInMemoryOnly=false;this.calibrationPaused=false;this._captureArmed=false;this._floorHeadHeight=null;this.calibrationHeadsetFloorAvailable=false;
    this._calibrationSqueezed=[false,false];
    this._calibrationTime=0;this._calibrationCount=0;this._calibrationGap=0;
    this._calibrationAnchor=[new FT.Vector3(),new FT.Vector3(),new FT.Vector3()];
    this._calibrationMean=[new FT.Vector3(),new FT.Vector3(),new FT.Vector3()];
    this._calibrationAnchorQ=[new FT.Quaternion(),new FT.Quaternion()];
    this._calibrationMeanQ=[new FT.Quaternion(),new FT.Quaternion()];
    this._desktopProfile=Object.freeze({length:.91,offset:Object.freeze(new FT.Vector3(0,-.91,0)),correction:Object.freeze(new FT.Quaternion())});
    this.poseValid=false;this.calibrationHeadTracked=false;this.desktop=false;this.desktopPitch=-.45;
    this.poseInverse=new FT.Quaternion();this.poseVector=new FT.Vector3();
    this.trackingHoldSeconds=.12;
    this.keys=new Set();this.kickAge=10;this.kickFoot='right';
    this._xrMenuSession=null;this._xrMenuSelections=new Map();
    this._onXRMenuSelectStart=({inputSource:source})=>{
      if(!this.calibrationPaused||source?.hand||source?.targetRayMode!=='tracked-pointer')return;
      const hand=this.hands.find(item=>item.name===source.handedness);
      const previous=this._xrMenuSelections.get(source);
      if(hand&&previous?.ended!==false){
        const alreadySampled=hand.source===source&&hand.trigger&&!previous?.ended;
        this._xrMenuSelections.set(source,{pending:!alreadySampled,ended:false});
      }
    };
    this._onXRMenuSelectEnd=({inputSource:source})=>{
      const selection=this._xrMenuSelections.get(source);
      if(selection)selection.ended=true;
    };
    this.edges={ball:false,menu:false,spectator:false,headsetFloor:false};this.left={x:0,y:0};this.turn=0;this.turnSpeedMultiplier=1;this.speedMultiplier=1;this.sprint=false;
    this.turnMode=DEFAULT_SETTINGS.turnMode;this.snapArmed=false;
    this.hands=['left','right'].map((name,index)=>{
      const visual=field.makeFoot(name);scene.add(visual.root);visual.root.visible=false;
      const collider=this.colliderFor(visual);
      const reachOf=mesh=>{const bound=mesh?.geometry?.boundingSphere;return bound?bound.center.length()+bound.radius:0;};
      const visualReach=Math.max(reachOf(visual.boot),reachOf(visual.shin),collider.offset.length()+collider.radius+collider.halfLength);
      const ray=new FT.Mesh(new FT.CylinderGeometry(.002,.002,1,5),createInterfaceMaterial({color:0xccf191,opacity:.9,toneMapped:false}));
      ray.renderOrder=200;ray.frustumCulled=false;ray.visible=false;scene.add(ray);
      return {name,index,visual,visualReach,ray,source:null,frameSource:null,tracked:false,ready:false,previousTracked:false,
        inputPresent:false,contactTracked:false,rayTracked:false,poseMode:'none',poseAge:Infinity,hasPose:false,hasRayGrip:false,
        lastPosePosition:new FT.Vector3(),lastPoseOrientation:new FT.Quaternion(),
        rayToGripPosition:new FT.Vector3(),rayToGripOrientation:new FT.Quaternion(),
        length:0,calibrated:false,profile:null,visualProfile:null,colliderOffset:collider.offset,neutralHeight:collider.neutralHeight||.105,instep:false,instepInput:0,instepAmount:0,grip:false,trigger:false,previousTrigger:false,
        lastA:false,lastX:false,lastMenu:false,select:false,
        localPosition:new FT.Vector3(),localOrientation:new FT.Quaternion(),
        rayLocalPosition:new FT.Vector3(),rayLocalOrientation:new FT.Quaternion(),
        rayPosition:new FT.Vector3(),rayOrientation:new FT.Quaternion(),rayDirection:new FT.Vector3(),
        worldPosition:new FT.Vector3(),worldOrientation:new FT.Quaternion(),
        frameStartControllerPosition:new FT.Vector3(),frameTargetControllerPosition:new FT.Vector3(),
        frameStartControllerOrientation:new FT.Quaternion(),frameTargetControllerOrientation:new FT.Quaternion(),
        frameStartOrientation:new FT.Quaternion(),frameTargetOrientation:new FT.Quaternion(),
        frameStartShinOrientation:new FT.Quaternion(),frameTargetShinOrientation:new FT.Quaternion(),
        frameStartDrive:new FT.Vector3(),frameTargetDrive:new FT.Vector3(),frameLocalDrive:new FT.Vector3(),
        frameStartLocomotion:new FT.Vector3(),frameTargetLocomotion:new FT.Vector3(),
        frameStart:new FT.Vector3(),frameTarget:new FT.Vector3(),sampleVelocity:new FT.Vector3(),
        foot:{id:name,position:new FT.Vector3(),previous:new FT.Vector3(),velocity:new FT.Vector3(),anklePosition:new FT.Vector3(),previousAnklePosition:new FT.Vector3(),ankleVelocity:new FT.Vector3(),orientation:new FT.Quaternion(),previousOrientation:new FT.Quaternion(),angularVelocity:new FT.Vector3(),contactShape:collider.shape||null,contactOffset:collider.offset,radius:collider.radius,halfLength:collider.halfLength,
          drivePosition:new FT.Vector3(),previousDrivePosition:new FT.Vector3(),driveVelocity:new FT.Vector3(),locomotionPosition:new FT.Vector3(),previousLocomotionPosition:new FT.Vector3(),locomotionVelocity:new FT.Vector3(),runBonusVelocity:new FT.Vector3(),controlOrientation:new FT.Quaternion(),previousControlOrientation:new FT.Quaternion(),controlAngularVelocity:new FT.Vector3(),
          shinContactShape:visual.shinContactShape||visual.shin?.geometry?.userData?.footballShin?.contact||null,shinOrientation:new FT.Quaternion(),previousShinOrientation:new FT.Quaternion(),shinAngularVelocity:new FT.Vector3(),instep:false,instepAmount:0,enabled:false}}
    });
    this.feet=this.hands.map(hand=>hand.foot);this.angularDelta=new FT.Quaternion();
    if(this.feet.some(foot=>foot.contactShape)){const reach=1.02-Math.max(...this.hands.map(h=>h.neutralHeight));this._desktopProfile=Object.freeze({length:reach,offset:Object.freeze(new FT.Vector3(0,-reach,0)),correction:Object.freeze(new FT.Quaternion())});}
    this.abort=new AbortController();
    const listen=(type,fn)=>window.addEventListener(type,fn,{signal:this.abort.signal});
    listen('keydown',event=>{
      if(!this.desktop||event.repeat)return;
      if(event.code!=='Escape'&&event.target?.closest?.('button,input,select,textarea,summary,[contenteditable]'))return;
      this.keys.add(event.code);
      if(event.code==='KeyB')this.edges.ball=true;
      if(event.code==='Escape'||event.code==='KeyM')this.edges.menu=true;
      if(['Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.code))event.preventDefault();
    });
    listen('keyup',event=>{this.keys.delete(event.code);});
    listen('blur',()=>{this.keys.clear();this.invalidate();});
  }
  colliderFor(visual) {
    const description=visual.boot?.geometry?.userData?.footballBoot;
    if(description){const c=description.collider;return{radius:c.radius,halfLength:c.halfLength,offset:Object.freeze(new FT.Vector3(...c.offset)),shape:description.contact,neutralHeight:description.spec.neutralAnkleHeight};}
    const p=visual.boot?.geometry?.attributes?.position;
    if(!p)return{radius:.075,halfLength:.095,offset:Object.freeze(new FT.Vector3())};
    let minX=Infinity,maxX=-Infinity,minY=Infinity,minZ=Infinity,maxZ=-Infinity;
    for(let i=0;i<p.count;i++){
      minX=Math.min(minX,p.getX(i));maxX=Math.max(maxX,p.getX(i));minY=Math.min(minY,p.getY(i));minZ=Math.min(minZ,p.getZ(i));maxZ=Math.max(maxZ,p.getZ(i));
    }
    // Fit the rigid contact shape to the actual sole, width and toe/heel span once.
    // The shoe origin is at its ankle, so its contact body sits lower and forwards.
    const radius=footballClamp((maxX-minX)*.5,.04,.10);
    const halfLength=footballClamp((maxZ-minZ)*.5-radius,0,.15);
    return{radius,halfLength,offset:Object.freeze(new FT.Vector3((minX+maxX)*.5,minY+radius,(minZ+maxZ)*.5))};
  }
  setDesktop(enabled) {
    this.desktop=enabled;this.poseValid=false;this.keys.clear();this.velocity.set(0,0,0);
    if(enabled)this._setXRMenuSession(null);
    else{
      const record=(this.calibrationInMemoryOnly?null:readCalibration())??this.calibrationRecord;
      if(record)this.applyCalibration(record);
      else if(this.calibration.stage==='stance')this.beginCalibration();
    }
    this.invalidate();
    // The input pass only needs the rig matrix. The scene render updates its camera and HUD children.
    this.rig.position.y=this.groundLevel-this.floorY;this.resetCalibrationWindow();
    if(enabled){this.headLocal.set(0,1.7,0);this.headOrientation.setFromAxisAngle(new FT.Vector3(1,0,0),this.desktopPitch);}
  }
  get isCalibrated(){return this.desktop||(this.calibration.stage==='ready'&&!!this.calibrationRecord);}
  get floorY(){return this.desktop?0:(this.calibration.stage==='stance'?this.calibration.floorY:(this.calibrationRecord?.floorY||0));}
  get groundLevel(){return this.walk.level;}
  localFloor(x,z){return this.walk.floorAt(x,z);}
  setSpectator(enabled){
    if(this.spectator===enabled)return;
    if(enabled){
      this.refreshHead();
      this.spectatorReturn.set(this.headWorld.x,this.walk.floor,this.headWorld.z);
      this.spectatorYaw=Math.atan2(-this.forward.x,-this.forward.z);
      this.spectator=true;
      this.invalidate();
      this.flightTriggersArmed=this.hands.every(hand=>hand.instepInput<=.08);
      this.flightSticksArmed=!this.left.x&&!this.left.y&&!this.turn;
      for(const hand of this.hands)hand.visual.root.visible=false;
    }else{
      this.spectator=false;
      this.flightRecenterHead=null;
      this.flightExitHeld=this.hands.some(hand=>hand.instepInput>.08);
      this.place(this.spectatorReturn,this.spectatorYaw);
    }
  }
  setSurroundings(collider){
    if(this.walk.collider===collider)return false;
    if(this.spectator){
      // Revalidate the grounded return spot when the player switches stadiums
      // in midair. The camera can continue flying in the new surroundings.
      this.walk.switchTo(collider,this.spectatorReturn.x,this.spectatorReturn.z);
      this.spectatorReturn.set(this.walk.x,this.walk.floor,this.walk.z);
      return false;
    }
    this.refreshHead();
    const level=this.groundLevel;
    this.walk.switchTo(collider,this.headWorld.x,this.headWorld.z);
    const dx=this.walk.x-this.headWorld.x,dz=this.walk.z-this.headWorld.z;
    this.rig.position.x+=dx;this.rig.position.z+=dz;
    this.refreshHead();
    const moved=Math.abs(dx)+Math.abs(dz)+Math.abs(level-this.groundLevel)>.001;
    if(moved)this.invalidate();
    return moved;
  }
  stick(x,y) {
    if(!Number.isFinite(x+y))return [0,0];
    const length=Math.hypot(x,y);if(length<=.16)return [0,0];
    const gain=(Math.min(length,1)-.16)/(.84*length);return [x*gain,y*gain];
  }
  button(gamepad,index) {const b=gamepad?.buttons?.[index];return !!(b&&(b.pressed||b.value>.55));}
  buttonValue(gamepad,index) {const b=gamepad?.buttons?.[index];return b?footballClamp(Number.isFinite(b.value)?b.value:Number(!!b.pressed),0,1):0;}
  validPose(pose) {
    const p=pose?.transform?.position,q=pose?.transform?.orientation;
    return !!(p&&q&&Number.isFinite(p.x+p.y+p.z+q.x+q.y+q.z+q.w)&&Math.hypot(q.x,q.y,q.z,q.w)>.5);
  }
  _setXRMenuSession(session) {
    if(this._xrMenuSession===session)return;
    this._xrMenuSession?.removeEventListener?.('selectstart',this._onXRMenuSelectStart);
    this._xrMenuSession?.removeEventListener?.('selectend',this._onXRMenuSelectEnd);
    this.resetTrackingSpace();this._xrMenuSession=session;
    session?.addEventListener?.('selectstart',this._onXRMenuSelectStart);
    session?.addEventListener?.('selectend',this._onXRMenuSelectEnd);
  }
  resetTrackingSpace(referenceChanged=false) {
    this.flightTriggersArmed=false;this.flightSticksArmed=false;
    if(referenceChanged&&this.spectator&&this.poseValid){
      this.flightRecenterHead=this.headWorld.clone();
      this.flightRecenterYaw=Math.atan2(-this.forward.x,-this.forward.z);
    }
    this.invalidate();this.clearEdges();this.poseValid=false;this.calibrationHeadTracked=false;
    for(const hand of this.hands){
      hand.source=null;hand.frameSource=null;
      hand.hasPose=hand.hasRayGrip=hand.tracked=hand.contactTracked=hand.rayTracked=hand.inputPresent=false;
      hand.select=hand.trigger=hand.grip=hand.instep=false;hand.instepInput=0;
      hand.poseAge=Infinity;hand.poseMode='none';hand.visual.root.visible=false;hand.ray.visible=false;
    }
  }
  controllerRank(source,hand,frame,reference) {
    // Two tracked pointers for the same handedness can overlap at reconnection.
    // Only consult pose availability for that uncommon tie.
    const grip=xrPose(frame,source.gripSpace,reference);
    const ray=this.validPose(grip)&&!grip.emulatedPosition?grip:xrPose(frame,source.targetRaySpace,reference);
    const located=this.validPose(ray)&&!ray.emulatedPosition;
    return (located?4:0)+(source.gamepad?2:0)+(hand.source===source?1:0);
  }
  readControllerInput(hand,source) {
    const pad=source.gamepad,connected=hand.source!==source;
    if(connected){
      if(hand.name==='right')this.snapArmed=false;
      if(hand.source)this._xrMenuSelections.delete(hand.source);
      this.requireCalibrationRelease();hand.ready=false;hand.hasPose=false;hand.hasRayGrip=false;hand.poseAge=Infinity;
      // A newly attached controller may already be held. Start from its live
      // button state; only a subsequent press is an action edge.
      hand.previousTrigger=this.button(pad,0);
      hand.lastA=hand.name==='right'&&this.button(pad,4);
      hand.lastX=hand.name==='left'&&this.button(pad,4);
      hand.lastMenu=hand.name==='left'&&(this.button(pad,5)||this.button(pad,6));
    }
    hand.source=source;hand.inputPresent=true;
    const axes=pad?.axes||[],offset=axes.length>=4?2:0,stick=this.stick(axes[offset]||0,axes[offset+1]||0);
    if(hand.name==='left'){this.left.x=stick[0];this.left.y=stick[1];}else this.turn=stick[0];
    hand.trigger=this.button(pad,0);hand.instep=hand.trigger;hand.instepInput=this.buttonValue(pad,0);hand.grip=this.button(pad,1);
    hand.select=hand.trigger&&!hand.previousTrigger;hand.previousTrigger=hand.trigger;this.sprint=this.sprint||hand.grip;
    const a=hand.name==='right'&&this.button(pad,4),x=hand.name==='left'&&this.button(pad,4),menu=hand.name==='left'&&(this.button(pad,5)||this.button(pad,6));
    if(a&&!hand.lastA)this.edges.ball=true;
    if(x&&!hand.lastX){
      if(this.canUseHeadsetFloor)this.edges.headsetFloor=true;
      else this.edges.spectator=true;
    }
    if(menu&&!hand.lastMenu)this.edges.menu=true;
    hand.lastA=a;hand.lastX=x;hand.lastMenu=menu;
  }
  sampleControllerPose(hand,frame,reference,dt) {
    const source=hand.source;
    // Failure of one space must not discard a valid pose in the other space.
    const grip=xrPose(frame,source.gripSpace,reference),ray=xrPose(frame,source.targetRaySpace,reference);
    const gripValid=this.validPose(grip),rayValid=this.validPose(ray),fullGrip=gripValid&&!grip.emulatedPosition,fullRay=rayValid&&!ray.emulatedPosition;
    if(rayValid){
      const p=ray.transform.position,q=ray.transform.orientation;
      hand.rayLocalPosition.set(p.x,p.y,p.z);hand.rayLocalOrientation.set(q.x,q.y,q.z,q.w).normalize();hand.rayTracked=true;
    }
    if(!hand.hasRayGrip&&(fullGrip!==fullRay)){
      // The runtime may still know these two spaces relative to each other even
      // when only one can be located against local-floor.
      const relative=xrPose(frame,source.gripSpace,source.targetRaySpace);
      if(this.validPose(relative)&&!relative.emulatedPosition){
        const {position,orientation}=relative.transform;
        hand.rayToGripPosition.copy(position);hand.rayToGripOrientation.copy(orientation).normalize();hand.hasRayGrip=true;
      }
    }
    if(fullGrip){
      const p=grip.transform.position,q=grip.transform.orientation;
      hand.localPosition.set(p.x,p.y,p.z);hand.localOrientation.set(q.x,q.y,q.z,q.w).normalize();hand.poseMode='grip';
      if(fullRay){
        // Keep the latest measured relationship for this input source.
        this.poseInverse.copy(hand.rayLocalOrientation).invert();
        hand.rayToGripPosition.copy(hand.localPosition).sub(hand.rayLocalPosition).applyQuaternion(this.poseInverse);
        hand.rayToGripOrientation.copy(this.poseInverse).multiply(hand.localOrientation).normalize();hand.hasRayGrip=true;
      }
    }else if(fullRay&&hand.hasRayGrip){
      hand.localPosition.copy(hand.rayToGripPosition).applyQuaternion(hand.rayLocalOrientation).add(hand.rayLocalPosition);
      hand.localOrientation.copy(hand.rayLocalOrientation).multiply(hand.rayToGripOrientation).normalize();hand.poseMode='ray';
    }
    if(hand.poseMode==='grip'||hand.poseMode==='ray'){
      hand.tracked=true;hand.contactTracked=true;hand.poseAge=0;hand.hasPose=true;
      hand.lastPosePosition.copy(hand.localPosition);hand.lastPoseOrientation.copy(hand.localOrientation);
    }else{
      hand.poseAge+=Math.max(0,dt);
      if(gripValid||rayValid&&hand.hasRayGrip){
        // A headset may keep reporting an estimated location with live rotation
        // outside camera coverage. Display it for as long as it is supplied.
        // Only a located 6DoF sample above may contribute contact or calibration.
        if(gripValid){
          const {position,orientation}=grip.transform;
          hand.localPosition.copy(position);hand.localOrientation.copy(orientation).normalize();
        }else{
          hand.localPosition.copy(hand.rayToGripPosition).applyQuaternion(hand.rayLocalOrientation).add(hand.rayLocalPosition);
          hand.localOrientation.copy(hand.rayLocalOrientation).multiply(hand.rayToGripOrientation).normalize();
        }
        hand.tracked=true;hand.poseMode='estimated';
      }else if(hand.hasPose&&hand.poseAge<=this.trackingHoldSeconds){
        // When neither space reports a pose, bridge a short visual dropout.
        hand.localPosition.copy(hand.lastPosePosition);hand.localOrientation.copy(hand.lastPoseOrientation);
        hand.tracked=true;hand.poseMode='hold';
      }
    }
    if(!fullRay&&fullGrip&&hand.hasRayGrip){
      this.poseInverse.copy(hand.rayToGripOrientation).invert();
      hand.rayLocalOrientation.copy(hand.localOrientation).multiply(this.poseInverse).normalize();
      this.poseVector.copy(hand.rayToGripPosition).applyQuaternion(hand.rayLocalOrientation);
      hand.rayLocalPosition.copy(hand.localPosition).sub(this.poseVector);hand.rayTracked=true;
    }
  }
  sample(frame,reference,session,dt) {
    this.left.x=0;this.left.y=0;this.turn=0;this.sprint=false;
    for(const hand of this.hands){hand.frameSource=null;hand.previousTracked=hand.tracked;hand.tracked=false;hand.contactTracked=false;hand.rayTracked=false;hand.inputPresent=false;hand.poseMode='none';hand.select=false;}
    if(this.desktop){this.sampleDesktop(dt);return true;}
    this._setXRMenuSession(session??null);
    if(!this.calibrationPaused)this._xrMenuSelections.clear();
    // WebXR gamepad state is independent of whether getPose can locate a hand
    // (or the viewer) this frame. Always read it, including release transitions.
    for(const source of session?.inputSources||[]){
      const hand=this.hands.find(h=>h.name===source.handedness);
      if(!hand||source.hand||source.targetRayMode!=='tracked-pointer'||source.gamepad?.connected===false)continue;
      if(!hand.frameSource||this.controllerRank(source,hand,frame,reference)>this.controllerRank(hand.frameSource,hand,frame,reference))hand.frameSource=source;
    }
    for(const hand of this.hands){
      const source=hand.frameSource;
      if(!source)continue;
      this.readControllerInput(hand,source);
      const selection=this._xrMenuSelections.get(source);
      if(selection){
        // A browser may report primary input between frames or before its polled
        // Gamepad edge. Each native press owns one menu selection until release.
        hand.select=selection.pending;selection.pending=false;
        if(selection.ended)this._xrMenuSelections.delete(source);
      }
    }
    for(const hand of this.hands)if(!hand.inputPresent){
      if(hand.source){this.requireCalibrationRelease();this._xrMenuSelections.delete(hand.source);}
      hand.source=null;hand.hasPose=false;hand.hasRayGrip=false;hand.poseAge=Infinity;hand.ready=false;
      hand.trigger=hand.instep=hand.grip=hand.previousTrigger=hand.lastA=hand.lastX=hand.lastMenu=false;hand.instepInput=0;
    }
    let viewer=null;
    if(frame&&reference)try{viewer=frame.getViewerPose(reference);}catch{}
    this.poseValid=this.validPose(viewer);
    this.calibrationHeadTracked=this.poseValid&&!viewer.emulatedPosition;
    if(this.poseValid){
      const hp=viewer.transform.position,hq=viewer.transform.orientation;
      this.headLocal.set(hp.x,hp.y,hp.z);this.headOrientation.set(hq.x,hq.y,hq.z,hq.w).normalize();
      if(this.flightRecenterHead&&this.calibrationHeadTracked){
        this.horizontalForward(this.headOrientation,this.temp);
        this.rig.rotation.y=this.flightRecenterYaw-Math.atan2(-this.temp.x,-this.temp.z);
        this.temp.copy(this.headLocal).applyQuaternion(this.rig.quaternion);
        this.rig.position.subVectors(this.flightRecenterHead,this.temp);
        this.flightRecenterHead=null;
      }
    }else this.clearEdges();
    for(const hand of this.hands)if(hand.inputPresent){this.sampleControllerPose(hand,frame,reference,dt);if(!hand.previousTracked)hand.ready=false;}
    for(const hand of this.hands)if(!hand.tracked||!this.poseValid){
      this.resetFootHistory(hand);hand.foot.enabled=false;hand.ready=false;hand.visual.root.visible=false;
      if(!this.poseValid){hand.select=false;hand.rayTracked=false;hand.ray.visible=false;}
    }
    this.updateCalibration(dt);
    return this.poseValid;
  }
  beginCalibration() {
    if(this.desktop)return false;
    this.calibration.stage='floor';this.calibration.progress=0;this.calibration.stable=false;
    this._floorHeadHeight=null;this.calibration.floorY=0;this.rig.position.y=this.groundLevel-this.floorY;
    this.calibration.reason='Touch both controllers to the floor.';
    for(const hand of this.hands){hand.instepInput=0;hand.instepAmount=0;hand.foot.instep=false;hand.foot.instepAmount=0;}
    this.requireCalibrationRelease();this.invalidate();
    return true;
  }
  // Kept as a deliberate restart entry point, never called automatically by tracking.
  calibrateAll(){return this.beginCalibration();}
  resetCalibrationWindow() {
    this._calibrationTime=0;this._calibrationCount=0;this._calibrationGap=0;
    if(this.calibration.stage!=='ready'){this.calibration.progress=0;this.calibration.stable=false;}
  }
  requireCalibrationRelease() {
    if(this.desktop||this.calibration.stage==='ready'&&!this.calibration.awaitRelease)return;
    this._captureArmed=false;this.calibration.awaitRelease=true;
    this._calibrationSqueezed[0]=false;this._calibrationSqueezed[1]=false;
    this.resetCalibrationWindow();
  }
  resetCalibrationReference(transform) {
    // A manual floor height and the crouched head height refer to the old space.
    // Moving the horizontal origin or turning around the vertical axis preserves both.
    if(this.calibration.stage!=='stance'||this._floorHeadHeight===null)return;
    if(this.validPose({transform})){
      const {position,orientation}=transform;
      if(Math.abs(position.y)<=.001&&Math.hypot(orientation.x,orientation.z)<=.001)return;
    }
    this.beginCalibration();
  }
  get canUseHeadsetFloor() {
    return this.calibrationHeadsetFloorAvailable && this.calibration.stage==='floor' &&
      this.hands[0].source?.gamepad?.buttons?.length>4;
  }
  beginStance(floorY,floorHeadHeight) {
    this.calibration.floorY=floorY;this._floorHeadHeight=floorHeadHeight;
    this.calibration.stage='stance';this.calibration.reason='Stand up; hold your normal playing grip.';
    this.rig.position.y=this.groundLevel-floorY;
    this.requireCalibrationRelease();
    this.pulse('left',.3);this.pulse('right',.3);
  }
  calibrationTrackingReason() {
    if(!this.poseValid||this.calibrationHeadTracked===false)return 'Waiting for headset tracking.';
    const [left,right]=this.hands;
    if(!left.contactTracked&&!right.contactTracked)return 'Bring both controllers into view.';
    if(!left.contactTracked)return 'Bring the left controller into view.';
    if(!right.contactTracked)return 'Bring the right controller into view.';
    return '';
  }
  calibrationPoseReason() {
    const tracking=this.calibrationTrackingReason();
    if(tracking)return tracking;
    const left=this.hands[0].localPosition,right=this.hands[1].localPosition;
    if(this.calibration.stage==='floor'){
      if(Math.abs(left.y-right.y)>.10)return 'Touch both controllers to the same floor.';
      // Manual calibration tolerates a substantial error in the platform's floor origin.
      // The second stage also requires standing up, so a normal grip cannot finish both stages.
      if(Math.max(left.y,right.y)>.85||Math.min(left.y,right.y)<-1)return 'Touch both controllers to the floor.';
      if(this.headLocal.y-Math.max(left.y,right.y)<.18)return 'Keep the headset above the controllers.';
    }else if(this.calibration.stage==='stance'){
      const floor=this.calibration.floorY;
      if(this.headLocal.y-floor<.95||(this._floorHeadHeight!==null&&this.headLocal.y<this._floorHeadHeight+.18))return 'Stand up fully.';
      for(const hand of this.hands){
        const height=hand.localPosition.y-floor,length=height-hand.neutralHeight;
        if(height<.42||hand.localPosition.y>this.headLocal.y-.08||length<.20||length>1.65)return 'Hold your hands at playing height.';
      }
      if(Math.abs(left.y-right.y)>.32)return 'Hold both hands in your playing position.';
    }
    return '';
  }
  updateCalibration(dt) {
    if(this.desktop)return;
    const calibration=this.calibration;
    const released=this.hands.every(hand=>hand.inputPresent&&hand.instepInput<=.15);
    if(calibration.stage==='ready'){
      // Completing the release after a valid capture is a button transition,
      // not another positional measurement. Occlusion must not trap this gate.
      if(released&&!this.calibrationPaused){this._captureArmed=true;calibration.awaitRelease=false;this._calibrationSqueezed[0]=false;this._calibrationSqueezed[1]=false;}
      if(calibration.awaitRelease){
        const [left,right]=this.hands;
        calibration.reason=!left.inputPresent&&!right.inputPresent?'Wake both controllers.':
          !left.inputPresent?'Wake the left controller.':!right.inputPresent?'Wake the right controller.':'Release both triggers.';
      }else calibration.reason='';
      return;
    }
    if(this.calibrationPaused){
      this.requireCalibrationRelease();calibration.reason='Release both triggers.';return;
    }
    if(this.canUseHeadsetFloor&&this.edges.headsetFloor){
      // In the calibration panel X accepts the headset floor. Both hands
      // are still measured in the following stance step.
      this.edges.headsetFloor=false;
      this.beginStance(0,null);return;
    }
    if(released){
      this._captureArmed=true;calibration.awaitRelease=false;
      this._calibrationSqueezed[0]=false;this._calibrationSqueezed[1]=false;
    }
    for(let index=0;index<2;index++){
      const value=this.hands[index].instepInput;
      if(value>=.85)this._calibrationSqueezed[index]=true;
      else if(value<=.65)this._calibrationSqueezed[index]=false;
    }
    const squeezing=this._calibrationSqueezed.every(Boolean);
    const tracking=this.calibrationTrackingReason();
    if(tracking){
      // Polled trigger releases still count while a pose is missing. Only fresh
      // measured poses contribute to capture time, never an occluded visual hold.
      if(this._calibrationCount&&!squeezing)this.requireCalibrationRelease();
      this._calibrationGap+=Math.max(0,dt);
      if(this._calibrationGap>.25&&!calibration.awaitRelease)this.requireCalibrationRelease();
      calibration.reason=tracking;return;
    }
    // The first recovered interval contains unobserved time. A displaced hand
    // will also re-anchor the sample below and start a fresh measurement window.
    if(this._calibrationGap>0){dt=0;this._calibrationGap=0;}
    const reason=this.calibrationPoseReason();
    if(reason){
      if(squeezing||this._calibrationCount)this.requireCalibrationRelease();
      calibration.reason=reason;this.resetCalibrationWindow();return;
    }
    if(calibration.awaitRelease){calibration.reason='Release both triggers.';this.resetCalibrationWindow();return;}
    if(!squeezing){
      // An interrupted hold cannot resume from a partially pressed trigger.
      if(this._calibrationCount&&!released)this.requireCalibrationRelease();
      calibration.reason=calibration.awaitRelease?'Release both triggers.':'Squeeze both triggers.';
      this.resetCalibrationWindow();return;
    }
    let moved=!this._calibrationCount;
    for(let index=0;index<2&&!moved;index++){
      const hand=this.hands[index];
      if(hand.localPosition.distanceToSquared(this._calibrationAnchor[index])>.025**2||hand.localOrientation.angleTo(this._calibrationAnchorQ[index])>.12)moved=true;
    }
    if(this.headLocal.distanceToSquared(this._calibrationAnchor[2])>.045**2)moved=true;
    if(moved){
      this.resetCalibrationWindow();
      for(let index=0;index<2;index++){
        this._calibrationAnchor[index].copy(this.hands[index].localPosition);this._calibrationMean[index].copy(this.hands[index].localPosition);
        this._calibrationAnchorQ[index].copy(this.hands[index].localOrientation);this._calibrationMeanQ[index].copy(this.hands[index].localOrientation);
      }
      this._calibrationAnchor[2].copy(this.headLocal);this._calibrationMean[2].copy(this.headLocal);this._calibrationCount=1;
    }else{
      this._calibrationCount++;const weight=1/this._calibrationCount;
      for(let index=0;index<2;index++){
        this._calibrationMean[index].lerp(this.hands[index].localPosition,weight);this._calibrationMeanQ[index].slerp(this.hands[index].localOrientation,weight);
      }
      this._calibrationMean[2].lerp(this.headLocal,weight);
      this._calibrationTime+=Math.max(0,Math.min(dt,.05));
    }
    calibration.progress=Math.min(1,this._calibrationTime/.30);calibration.stable=calibration.progress>=1;
    calibration.reason='Keep holding.';
    if(this._captureArmed&&calibration.stable)this.captureCalibration();
  }
  captureCalibration() {
    const calibration=this.calibration;
    if(this.desktop||this.calibrationPaused||calibration.stage==='ready')return {ok:false,stage:calibration.stage,reason:calibration.reason};
    const reason=this.calibrationPoseReason();
    if(reason||!calibration.stable||calibration.awaitRelease||!this._captureArmed||!this._calibrationSqueezed.every(Boolean)){
      calibration.reason=reason||(calibration.awaitRelease?'Release both triggers.':'Squeeze both triggers.');
      return {ok:false,stage:calibration.stage,reason:calibration.reason};
    }
    if(calibration.stage==='floor'){
      // Grip-space origins sit a little above the casing touching the real floor.
      this.beginStance((this._calibrationMean[0].y+this._calibrationMean[1].y)*.5-.025,this._calibrationMean[2].y);
    }else{
      this.temp.set(0,0,-1).applyQuaternion(this.headOrientation);this.temp.y=0;
      const yaw=this.temp.lengthSq()>.01?Math.atan2(-this.temp.x,-this.temp.z):0;
      const neutralFoot=new FT.Quaternion().setFromAxisAngle(this.up,yaw);
      const profiles=[];
      for(let index=0;index<2;index++){
        const length=this._calibrationMean[index].y-calibration.floorY-this.hands[index].neutralHeight;
        if(length<.20||length>1.65){calibration.reason='Hold your normal playing grip.';return {ok:false,stage:calibration.stage,reason:calibration.reason};}
        const inverse=this._calibrationMeanQ[index].clone().invert();
        const offset=new FT.Vector3(0,-length,0).applyQuaternion(inverse);
        const correction=inverse.clone().multiply(neutralFoot);
        profiles.push(calibrationProfile(length,offset,correction));
      }
      calibration.revision++;
      this.applyCalibration({floorY:calibration.floorY,headHeight:this._calibrationMean[2].y-calibration.floorY,profiles});
      this.calibrationInMemoryOnly=!saveCalibration(this.calibrationRecord);
    }
    calibration.awaitRelease=true;this._captureArmed=false;this.resetCalibrationWindow();this.invalidate();
    return {ok:true,stage:calibration.stage,reason:calibration.reason};
  }
  applyCalibration({floorY,headHeight,profiles}) {
    const cal=this.calibration;
    this.calibrationRecord=Object.freeze({floorY,headHeight,revision:cal.revision,profiles:Object.freeze(profiles)});
    cal.stage='ready';cal.floorY=floorY;cal.stable=true;cal.progress=1;
    cal.awaitRelease=true;cal.reason='Release both triggers.';
    this.rig.position.y=this.groundLevel-floorY;
    for(const hand of this.hands){
      hand.profile=profiles[hand.index];hand.length=hand.profile.length;hand.calibrated=true;
      hand.instepInput=0;hand.instepAmount=0;hand.foot.instep=false;hand.foot.instepAmount=0;
      hand.visual.setLength(hand.length);hand.visualProfile=hand.profile;
    }
  }
  kickDesktop(foot) {
    this.kickFoot=foot;this.kickAge=0;
  }
  sampleDesktop(dt) {
    this.poseValid=true;const key=k=>this.keys.has(k);
    this.left.x=(key('KeyD')?1:0)-(key('KeyA')?1:0);
    this.left.y=(key('KeyS')?1:0)-(key('KeyW')?1:0);
    this.turn=(key('ArrowRight')?1:0)-(key('ArrowLeft')?1:0);
    const length=Math.hypot(this.left.x,this.left.y);if(length>1){this.left.x/=length;this.left.y/=length;}
    this.sprint=key('ShiftLeft')||key('ShiftRight');
    this.kickAge+=dt;
    if(this.kickAge>1&&(key('KeyQ')||key('Space')))this.kickDesktop(key('KeyQ')?'left':'right');
    const a=this.kickAge,phase=footballClamp(a/.18,0,1);
    for(const hand of this.hands){
      hand.tracked=true;hand.contactTracked=true;hand.rayTracked=true;hand.poseMode='desktop';hand.localOrientation.identity();hand.rayLocalOrientation.identity();
      const right=hand.name==='right',baseX=right?.16:-.16;
      const active=hand.name===this.kickFoot&&a<.34;
      const swing=active?(a<.18?-.62+phase*1.3:.68-(a-.18)*4.25):0;
      hand.localPosition.set(baseX,1.02+(active?Math.max(0,Math.sin(phase*Math.PI))*.16:0),-.17-swing);
      hand.instep=key('KeyE');hand.instepInput=Number(hand.instep);
      hand.rayLocalPosition.copy(hand.localPosition);
    }
    this.headOrientation.setFromAxisAngle(new FT.Vector3(1,0,0),this.desktopPitch);
  }
  horizontalForward(orientation,target) {
    target.set(0,0,-1).applyQuaternion(orientation);
    target.y=0;
    // Looking down at the ball can take the gaze through vertical. The line
    // between the ears still describes the player's heading at that angle.
    const upright=1-2*(orientation.x*orientation.x+orientation.z*orientation.z);
    if(upright<.30){
      this.right.set(1,0,0).applyQuaternion(orientation);
      const weight=.30-upright;
      target.x+=this.right.z*weight;target.z-=this.right.x*weight;
    }
    return target.normalize();
  }
  refreshHead() {
    // The input pass only needs the rig matrix. The scene render updates its camera and HUD children.
    if(!this.spectator)this.rig.position.y=this.groundLevel-this.floorY;
    this.rig.updateWorldMatrix(false,false);
    this.headWorld.copy(this.headLocal).applyMatrix4(this.rig.matrixWorld);
    if(!this.spectator&&this.walk.collider){
      this.walk.visit(this.headWorld.x,this.headWorld.z,this.headLocal.y-this.floorY);
      const dx=this.walk.x-this.headWorld.x,dz=this.walk.z-this.headWorld.z;
      if(Math.abs(dx)+Math.abs(dz)>1e-9){
        this.rig.position.x+=dx;this.rig.position.z+=dz;
        this.rig.updateWorldMatrix(false,false);
        this.headWorld.x=this.walk.x;this.headWorld.z=this.walk.z;
      }
    }
    this.viewOrientation.copy(this.rig.quaternion).multiply(this.headOrientation);
    this.horizontalForward(this.viewOrientation,this.forward);
    this.right.crossVectors(this.forward,this.up).normalize();
    if(this.desktop){this.camera.position.copy(this.headLocal);this.camera.quaternion.copy(this.headOrientation);}
  }
  ballClearance(hand,ball,margin){
    const foot=hand.foot,reach=hand.visualReach,ankle=hand.frameTarget;
    const translation=ankle.distanceTo(foot.anklePosition);
    const outer=ball.position.distanceTo(ankle)-reach-translation-ball.radius;
    if(outer>=margin||!foot.contactShape||!foot.shinContactShape)return outer;
    // Both authored boxes are ankle-local. Cover the angular sweep as well as
    // the translation between the solved foot and the displayed controller.
    const boot=this.shapeClearance(ball.position,ankle,hand.frameTargetOrientation,foot.orientation,foot.contactShape.bounds,reach);
    const shin=this.shapeClearance(ball.position,ankle,hand.frameTargetShinOrientation,foot.shinOrientation,foot.shinContactShape.bounds,reach);
    return Math.min(boot,shin)-translation-ball.radius;
  }
  overlapsBallAtStepStart(foot,ball,skin){
    const r=ball.radius+skin;
    const point=this.temp.subVectors(ball.position,foot.previous)
      .applyQuaternion(this.shinQ.copy(foot.previousOrientation).invert());
    if(!foot.contactShape){
      point.z-=footballClamp(point.z,-foot.halfLength,foot.halfLength);
      return point.lengthSq()<=(r+foot.radius)**2;
    }
    point.add(foot.contactOffset);
    if(foot.contactShape.query(point,this.temp2,this.footAxis,r)<=r)return true;
    if(!foot.shinContactShape)return false;
    point.subVectors(ball.position,foot.previousAnklePosition)
      .applyQuaternion(this.shinQ.copy(foot.previousShinOrientation).invert());
    return foot.shinContactShape.query(point,this.temp2,this.footAxis,r)<=r;
  }
  shapeClearance(point,ankle,target,solved,bounds,reach){
    const local=this.temp.copy(point).sub(ankle).applyQuaternion(this.shinQ.copy(target).invert());
    const {min,max}=bounds;
    const distance=Math.hypot(Math.max(min[0]-local.x,0,local.x-max[0]),Math.max(min[1]-local.y,0,local.y-max[1]),Math.max(min[2]-local.z,0,local.z-max[2]));
    const dot=target.dot(solved);
    return distance-2*reach*Math.sqrt(Math.max(0,1-dot*dot));
  }
  move(dt,blocked) {
    this.refreshHead();
    this.previousRunBonusTravel.copy(this.runBonusTravel);
    const canMove=!blocked&&this.poseValid&&this.isCalibrated&&(this.desktop||!this.calibration.awaitRelease)
      &&(!this.spectator||this.desktop||this.calibrationHeadTracked);
    if(this.spectator&&(!canMove||!this.flightSticksArmed)){
      this.flightSticksArmed=!this.left.x&&!this.left.y&&!this.turn;
    }
    const sticksEnabled=!this.spectator||this.flightSticksArmed;
    const turn=sticksEnabled?this.turn:0,turnMagnitude=Math.abs(turn);
    if(turnMagnitude<=.25)this.snapArmed=true;
    else if(!canMove||this.turnMode!=='snap')this.snapArmed=false;
    if(!canMove){
      this.velocity.set(0,0,0);this.runBonusSpeed=0;this.flightTurn=0;
      if(this.spectator)this.flightTriggersArmed=this.hands.every(hand=>hand.instepInput<=.08);
      else this.followFloor(dt);
      return;
    }
    let yaw=0;
    if(this.spectator&&this.turnMode!=='smooth')this.flightTurn=0;
    if(this.turnMode==='smooth'){
      let travel=turn*dt;
      if(this.spectator){
        const rate=turn?10:17,blend=-Math.expm1(-rate*dt);
        travel+=(this.flightTurn-turn)*blend/rate;
        this.flightTurn+=(turn-this.flightTurn)*blend;
        if(!turn&&Math.abs(this.flightTurn)<.0001)this.flightTurn=0;
      }
      yaw=-travel*FB.turnSpeed*this.turnSpeedMultiplier;
    }
    else if(this.turnMode==='snap'&&this.snapArmed&&turnMagnitude>=.65){
      this.snapArmed=false;yaw=-Math.sign(turn)*SNAP_ANGLE*Math.PI/180;
      // Rebase both boots at the new heading. The jump must never become a kick.
      for(const hand of this.hands)hand.ready=false;
    }
    if(Math.abs(yaw)>1e-6){
      this.temp.copy(this.headWorld);this.rig.rotation.y+=yaw;this.rig.updateWorldMatrix(false,false);
      this.temp2.copy(this.headLocal).applyMatrix4(this.rig.matrixWorld);
      this.rig.position.x+=this.temp.x-this.temp2.x;this.rig.position.z+=this.temp.z-this.temp2.z;
      this.refreshHead();
    }
    const baseSpeed=this.sprint?FB.sprintSpeed:FB.walkSpeed;
    this.temp.copy(this.forward).multiplyScalar(-this.left.y).addScaledVector(this.right,this.left.x);
    if(this.spectator){
      if(!sticksEnabled)this.temp.set(0,0,0);
      this.fly(dt,this.temp,baseSpeed*SPECTATOR_SPEED_MULTIPLIER);return;
    }
    const speed=baseSpeed*this.speedMultiplier;
    const inputLength=this.temp.length();
    if(this.velocity.lengthSq()===0)this.runBonusSpeed=0;
    if(inputLength>1e-6){
      // Direction follows the stick immediately. Smoothing the velocity vector
      // makes a reversal brake through zero, even while the stick stays fully held.
      const targetSpeed=speed*Math.min(inputLength,1),currentSpeed=this.velocity.length();
      const blend=1-Math.exp(-24*dt),nextSpeed=currentSpeed+(targetSpeed-currentSpeed)*blend;
      this.runBonusSpeed+=((speed-baseSpeed)*Math.min(inputLength,1)-this.runBonusSpeed)*blend;
      this.velocity.copy(this.temp).multiplyScalar(nextSpeed/inputLength);
    }else{
      const decay=Math.exp(-18*dt);
      this.velocity.multiplyScalar(decay);this.runBonusSpeed*=decay;
      if(this.velocity.lengthSq()<1e-8)this.velocity.set(0,0,0);
    }
    const startX=this.rig.position.x,startZ=this.rig.position.z;
    this.rig.position.addScaledVector(this.velocity,dt);
    if(!this.walk.collider){
      this.rig.updateWorldMatrix(false,false);
      this.temp.copy(this.headLocal).applyMatrix4(this.rig.matrixWorld);
      const bx=FB.halfWidth+5,bz=FB.halfLength+5;
      this.rig.position.x+=footballClamp(this.temp.x,-bx,bx)-this.temp.x;
      this.rig.position.z+=footballClamp(this.temp.z,-bz,bz)-this.temp.z;
    }
    this.refreshHead();
    this.followFloor(dt);
    // Only the perk's actual stick translation contributes extra run-up power.
    // Exclude turning, controller swings, and travel blocked by the pitch bounds.
    const fraction=this.runBonusSpeed/Math.max(.000001,this.velocity.length());
    this.runBonusTravel.x+=(this.rig.position.x-startX)*fraction;
    this.runBonusTravel.z+=(this.rig.position.z-startZ)*fraction;
  }
  fly(dt,direction,speed){
    const left=this.hands[0].instepInput,right=this.hands[1].instepInput;
    // A held menu-selection trigger must be released before it can move the camera.
    if(left<=.08&&right<=.08)this.flightTriggersArmed=true;
    const lift=this.flightTriggersArmed?Math.max(0,right-.08)-Math.max(0,left-.08):0;
    direction.y=lift/.92;
    const magnitude=direction.length();
    direction.multiplyScalar(speed/Math.max(1,magnitude));
    // Integrate an exponential response over the actual frame interval. A
    // stop, reversal or diagonal input feels the same across XR refresh rates.
    const rate=magnitude>0?7:13,blend=-Math.expm1(-rate*dt);
    this.rig.position.addScaledVector(this.velocity,blend/rate).addScaledVector(direction,dt-blend/rate);
    this.velocity.lerp(direction,blend);
    if(!magnitude&&this.velocity.lengthSq()<1e-6)this.velocity.set(0,0,0);
    this.refreshHead();
  }
  followFloor(dt){
    if(this.walk.level!==this.walk.floor){
      this.walk.advanceLevel(dt);this.refreshHead();
    }
  }
  place(position,yaw=0) {
    this.walk.reset(position.x,position.z,position.y);
    if(this.spectator){
      this.spectatorReturn.set(this.walk.x,this.walk.floor,this.walk.z);
      this.spectatorYaw=yaw;return;
    }
    this.horizontalForward(this.headOrientation,this.temp);
    const localYaw=Math.atan2(-this.temp.x,-this.temp.z);
    this.rig.rotation.set(0,yaw-localYaw,0);this.rig.position.set(0,this.groundLevel-this.floorY,0);this.rig.updateWorldMatrix(false,false);
    this.temp.copy(this.headLocal).applyMatrix4(this.rig.matrixWorld);
    this.rig.position.set(this.walk.x-this.temp.x,this.groundLevel-this.floorY,this.walk.z-this.temp.z);
    this.velocity.set(0,0,0);this.invalidate();this.refreshHead();
  }
  prepareFeet(dt,blocked) {
    this.rig.updateWorldMatrix(false,false);
    if(this.flightExitHeld&&this.hands.every(hand=>hand.instepInput<=.08))this.flightExitHeld=false;
    for(const hand of this.hands){
      hand.ray.visible=false;
      // Menu aiming can remain available even when the boot has no trusted
      // position. Transform each ray from its fresh local value exactly once.
      if(hand.rayTracked&&this.poseValid){
        hand.rayPosition.copy(hand.rayLocalPosition).applyMatrix4(this.rig.matrixWorld);
        hand.rayOrientation.copy(this.rig.quaternion).multiply(hand.rayLocalOrientation);
        hand.rayDirection.set(0,0,-1).applyQuaternion(hand.rayOrientation);
      }else hand.rayTracked=false;
      if(this.spectator){hand.visual.root.visible=false;hand.foot.enabled=false;hand.ready=false;continue;}
      if(!hand.tracked||!this.poseValid){this.resetFootHistory(hand);hand.foot.enabled=false;hand.visual.root.visible=false;hand.ready=false;continue;}
      hand.worldOrientation.copy(this.rig.quaternion).multiply(hand.localOrientation);
      hand.worldPosition.copy(hand.localPosition).applyMatrix4(this.rig.matrixWorld);
      hand.frameStartControllerPosition.copy(hand.frameTargetControllerPosition);hand.frameTargetControllerPosition.copy(hand.worldPosition);
      hand.frameStartControllerOrientation.copy(hand.frameTargetControllerOrientation);hand.frameTargetControllerOrientation.copy(hand.worldOrientation);
      const profile=this.desktop?this._desktopProfile:hand.profile;
      const calibrated=this.isCalibrated&&(this.desktop||!this.calibration.awaitRelease);
      if(!profile||!calibrated){this.resetFootHistory(hand);hand.foot.enabled=false;hand.visual.root.visible=false;hand.ready=false;continue;}
      if(hand.visualProfile!==profile){hand.visual.setLength(profile.length);hand.visualProfile=profile;}
      this.temp.copy(profile.offset).applyQuaternion(hand.worldOrientation).add(hand.worldPosition);
      // Impact energy follows the real controller-driven ankle. A clearance
      // adjustment can move the visible pose, but must not invent a foot swing.
      // Separate the rig's movement from the real calibrated controller swing.
      // Keep a cumulative displacement so both components use exactly the same
      // fixed-step interpolation, including frames with no physics step.
      this.temp2.copy(profile.offset).applyQuaternion(hand.localOrientation).add(hand.localPosition);
      this.poseVector.subVectors(this.temp2,hand.frameLocalDrive).applyQuaternion(this.rig.quaternion);
      hand.frameLocalDrive.copy(this.temp2);
      hand.frameStartLocomotion.copy(hand.frameTargetLocomotion);
      hand.frameTargetLocomotion.add(this.temp).sub(hand.frameTargetDrive).sub(this.poseVector);
      hand.frameStartDrive.copy(hand.frameTargetDrive);hand.frameTargetDrive.copy(this.temp);
      // In the reference's held-up-foot demonstration, full instep extends the
      // toe along the shin, a quarter turn about the ankle. Follow the analog
      // trigger directly; fixed-step pose interpolation handles the sweep.
      hand.instepAmount=footballClamp(hand.instepInput,0,1);
      this.instepQ.setFromAxisAngle(this.pitchAxis,-Math.PI*.5*hand.instepAmount);
      hand.frameStartOrientation.copy(hand.frameTargetOrientation);
      this.shinQ.copy(hand.worldOrientation).multiply(profile.correction);
      hand.frameTargetOrientation.copy(this.shinQ).multiply(this.instepQ);hand.foot.instep=hand.instep;hand.foot.instepAmount=hand.instepAmount;
      this.footAxis.set(0,0,1).applyQuaternion(hand.frameTargetOrientation);
      this.contactOffset.copy(hand.colliderOffset).applyQuaternion(hand.frameTargetOrientation);
      // Preserve the calibrated rigid controller -> ankle path through the turf.
      // Only the lower penetration limit may constrain the calibrated reach.
      const capsuleClearance=hand.foot.radius+hand.foot.halfLength*Math.abs(this.footAxis.y)-this.contactOffset.y+.005;
      const clearance=hand.foot.contactShape?(hand.visual.groundClearance?.(hand.frameTargetOrientation)||hand.neutralHeight):Math.max(.085,capsuleClearance,hand.visual.groundClearance?.(hand.frameTargetOrientation)||0);
      const minimumAnkle=this.localFloor(this.temp.x,this.temp.z)+clearance-this.floorPenetration-(hand.foot.contactShape ? .002 : 0);
      // Lower the playable pose in world space after sampling the swing. The
      // same correction applies to a new stance and a previously saved grip.
      const drop=this.desktop?0:VR_BOOT_DROP;
      this.temp.y=Math.max(minimumAnkle,this.temp.y-drop);
      // At the 20 cm limit, keep the ankle inside the same fixed reach.
      // Above that limit, this leaves controller translation and rotation untouched.
      const rise=this.temp.y-(hand.worldPosition.y-drop);
      if(Math.abs(rise)>profile.length+.0001){this.resetFootHistory(hand);hand.foot.enabled=false;hand.visual.root.visible=false;hand.ready=false;continue;}
      const dx=this.temp.x-hand.worldPosition.x,dz=this.temp.z-hand.worldPosition.z;
      const horizontalSquared=dx*dx+dz*dz,maxHorizontalSquared=Math.max(0,profile.length*profile.length-rise*rise);
      if(horizontalSquared>maxHorizontalSquared+1e-10){
        const factor=Math.sqrt(maxHorizontalSquared/horizontalSquared);
        this.temp.x=hand.worldPosition.x+dx*factor;this.temp.z=hand.worldPosition.z+dz*factor;
      }
      hand.frameStart.copy(hand.frameTarget);hand.frameTarget.copy(this.temp);
      hand.frameStartShinOrientation.copy(hand.frameTargetShinOrientation);
      hand.visual.root.position.copy(hand.frameTarget);hand.visual.root.quaternion.copy(hand.frameTargetOrientation);
      hand.visual.setInstep(hand.instep);hand.visual.root.visible=!blocked;
      hand.visual.setEndpoints?.(hand.worldPosition,hand.frameTarget,hand.frameTargetOrientation,this.shinQ);
      // The visible shin has its own ankle-rooted orientation; instep rotates
      // only the boot. Capture that exact pose before fixed-step interpolation.
      hand.frameTargetShinOrientation.copy(this.shinQ);
      if(hand.visual.shin)hand.frameTargetShinOrientation.copy(hand.visual.root.quaternion).multiply(hand.visual.shin.quaternion).normalize();
      // An intentional instep toggle or the calibrated lever's amplified ankle
      // arc is not lost tracking. Validate the source controller pose, before
      // that known lever and boot rotation, plus the independent visible shin.
      if(blocked||this.flightExitHeld||!hand.contactTracked||!hand.ready||dt<=0||dt>.08||hand.frameStartControllerPosition.distanceToSquared(hand.frameTargetControllerPosition)>Math.max(.4,dt*22)**2||hand.frameStartControllerOrientation.angleTo(hand.frameTargetControllerOrientation)>Math.max(.75,dt*40)||hand.frameStartShinOrientation.angleTo(hand.frameTargetShinOrientation)>Math.max(.75,dt*40)){
        this.resetFootHistory(hand);hand.ready=!blocked&&!this.flightExitHeld&&hand.contactTracked;hand.foot.enabled=false;
      }else{
        hand.sampleVelocity.subVectors(hand.frameTarget,hand.frameStart).divideScalar(dt);
        hand.foot.enabled=true;
      }
    }
  }
  resetFootHistory(hand) {
    const foot=hand.foot;
    hand.frameStart.copy(hand.frameTarget);hand.sampleVelocity.set(0,0,0);
    hand.frameStartControllerPosition.copy(hand.frameTargetControllerPosition);hand.frameStartControllerOrientation.copy(hand.frameTargetControllerOrientation);
    hand.frameStartDrive.copy(hand.frameTargetDrive);foot.drivePosition.copy(hand.frameTargetDrive);foot.previousDrivePosition.copy(foot.drivePosition);foot.driveVelocity.set(0,0,0);
    hand.frameStartLocomotion.set(0,0,0);hand.frameTargetLocomotion.set(0,0,0);foot.locomotionPosition.set(0,0,0);foot.previousLocomotionPosition.set(0,0,0);foot.locomotionVelocity.set(0,0,0);
    foot.controlOrientation.copy(hand.frameTargetControllerOrientation);foot.previousControlOrientation.copy(foot.controlOrientation);foot.controlAngularVelocity.set(0,0,0);
    hand.frameStartOrientation.copy(hand.frameTargetOrientation);foot.orientation.copy(hand.frameTargetOrientation);foot.previousOrientation.copy(foot.orientation);
    foot.anklePosition.copy(hand.frameTarget);foot.previousAnklePosition.copy(foot.anklePosition);foot.ankleVelocity.set(0,0,0);
    this.contactOffset.copy(hand.colliderOffset).applyQuaternion(foot.orientation);foot.position.copy(foot.anklePosition).add(this.contactOffset);foot.previous.copy(foot.position);
    foot.velocity.set(0,0,0);foot.angularVelocity.set(0,0,0);
    hand.frameStartShinOrientation.copy(hand.frameTargetShinOrientation);foot.shinOrientation.copy(hand.frameTargetShinOrientation);foot.previousShinOrientation.copy(foot.shinOrientation);foot.shinAngularVelocity.set(0,0,0);
  }
  measureAngularVelocity(previous,current,output) {
    this.angularDelta.copy(previous).invert().premultiply(current);
    if(this.angularDelta.w<0){this.angularDelta.x*=-1;this.angularDelta.y*=-1;this.angularDelta.z*=-1;this.angularDelta.w*=-1;}
    const sine=Math.hypot(this.angularDelta.x,this.angularDelta.y,this.angularDelta.z),rate=sine>1e-8?2*Math.atan2(sine,Math.max(0,this.angularDelta.w))/(sine*FB.fixedStep):0;
    output.set(this.angularDelta.x*rate,this.angularDelta.y*rate,this.angularDelta.z*rate);
  }
  physicsFeet(alpha1) {
    if(this.spectator)return this.feet;
    this.runBonusVelocity.copy(this.runBonusSample);
    this.runBonusSample.lerpVectors(this.previousRunBonusTravel,this.runBonusTravel,alpha1);
    this.runBonusVelocity.subVectors(this.runBonusSample,this.runBonusVelocity).multiplyScalar(1/FB.fixedStep);
    for(const hand of this.hands){
      hand.foot.runBonusVelocity.copy(this.runBonusVelocity);
      hand.foot.previous.copy(hand.foot.position);hand.foot.previousOrientation.copy(hand.foot.orientation);
      hand.foot.previousShinOrientation.copy(hand.foot.shinOrientation);
      hand.foot.previousDrivePosition.copy(hand.foot.drivePosition);
      hand.foot.drivePosition.lerpVectors(hand.frameStartDrive,hand.frameTargetDrive,alpha1);
      hand.foot.driveVelocity.subVectors(hand.foot.drivePosition,hand.foot.previousDrivePosition).multiplyScalar(1/FB.fixedStep);
      hand.foot.previousLocomotionPosition.copy(hand.foot.locomotionPosition);
      hand.foot.locomotionPosition.lerpVectors(hand.frameStartLocomotion,hand.frameTargetLocomotion,alpha1);
      hand.foot.locomotionVelocity.subVectors(hand.foot.locomotionPosition,hand.foot.previousLocomotionPosition).multiplyScalar(1/FB.fixedStep);
      hand.foot.previousControlOrientation.copy(hand.foot.controlOrientation);
      hand.foot.controlOrientation.slerpQuaternions(hand.frameStartControllerOrientation,hand.frameTargetControllerOrientation,alpha1);
      this.measureAngularVelocity(hand.foot.previousControlOrientation,hand.foot.controlOrientation,hand.foot.controlAngularVelocity);
      hand.foot.previousAnklePosition.copy(hand.foot.anklePosition);
      hand.foot.anklePosition.lerpVectors(hand.frameStart,hand.frameTarget,alpha1);
      hand.foot.ankleVelocity.subVectors(hand.foot.anklePosition,hand.foot.previousAnklePosition).multiplyScalar(1/FB.fixedStep);
      hand.foot.position.copy(hand.foot.anklePosition);
      hand.foot.orientation.slerpQuaternions(hand.frameStartOrientation,hand.frameTargetOrientation,alpha1);
      hand.foot.shinOrientation.slerpQuaternions(hand.frameStartShinOrientation,hand.frameTargetShinOrientation,alpha1);
      this.measureAngularVelocity(hand.foot.previousOrientation,hand.foot.orientation,hand.foot.angularVelocity);
      this.measureAngularVelocity(hand.foot.previousShinOrientation,hand.foot.shinOrientation,hand.foot.shinAngularVelocity);
      this.contactOffset.copy(hand.colliderOffset).applyQuaternion(hand.foot.orientation);hand.foot.position.add(this.contactOffset);
      // Keep translation and rotation separate. Clipping the centre velocity
      // first corrupts the recovered ankle motion when the shoe rotates quickly.
      // The collision solver bounds the final velocity at the contact surface.
      hand.foot.velocity.subVectors(hand.foot.position,hand.foot.previous).multiplyScalar(1/FB.fixedStep);
    }
    return this.feet;
  }
  showRay(hand,point) {
    hand.ray.visible=true;hand.ray.position.addVectors(hand.rayPosition,point).multiplyScalar(.5);
    this.temp.subVectors(point,hand.rayPosition);hand.ray.scale.y=this.temp.length();
    if(this.temp.lengthSq()>1e-8)hand.ray.quaternion.setFromUnitVectors(this.up,this.temp.normalize());
  }
  pulse(footId,strength=.25,duration=35) {
    const actuator=this.hands.find(hand=>hand.name===footId)?.source?.gamepad?.hapticActuators?.[0];
    if(actuator?.pulse)try{const p=actuator.pulse(footballClamp(strength,0,1),duration);p?.catch?.(()=>{});}catch{}
  }
  invalidate(){this.requireCalibrationRelease();this._xrMenuSelections.clear();for(const hand of this.hands){this.resetFootHistory(hand);hand.ready=false;hand.foot.enabled=false;hand.poseAge=this.trackingHoldSeconds;}this.velocity.set(0,0,0);this.flightTurn=0;this.runBonusSpeed=0;this.runBonusSample.copy(this.runBonusTravel);}
  clearEdges(){this.edges.ball=false;this.edges.menu=false;this.edges.spectator=false;this.edges.headsetFloor=false;}
  dispose(){this.abort.abort();this._setXRMenuSession(null);for(const hand of this.hands){hand.ray.geometry.dispose();hand.ray.material.dispose();hand.ray.removeFromParent();hand.visual.root.removeFromParent();}}
}

export { FootballControls };
