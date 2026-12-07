import {FT} from '../../vendor/three.js';
import {EXPLORE_LIMITS,FB,footballClamp,openPitchWestLimit} from '../config.js';

const BODY_RADIUS=.22;
const MAX_STEP=.25;
const onApron=(x,z)=>Math.abs(x)<=37&&z>=-55;
const sideLimit=(z,fullWidthAtZ=-20)=>FB.halfWidth+5+(EXPLORE_LIMITS.halfWidth-FB.halfWidth-5)*footballClamp((z+2)/(fullWidthAtZ+2),0,1);

// Keep the virtual floor separate from the headset's measured local floor.
// The position tracks the last accepted body centre, including room-scale steps.
export class PitchWalk {
  constructor(){
    this.collider=null;this.x=0;this.z=0;this.floor=0;this.level=0;
    this.start=new FT.Vector3();this.end=new FT.Vector3();
  }
  reset(x,z,floorHint=0){
    this.x=x;this.z=z;
    this.floor=this.level=this.floorAt(x,z,floorHint);
  }
  floorAt(x,z,previous=this.floor){
    if(!this.collider||onApron(x,z))return 0;
    const bank=this.collider.terrainHeight(x,z);
    return this.collider.floorHeight(x,z,Math.max(bank,previous)+MAX_STEP,null,true);
  }
  switchTo(collider,x,z){
    this.collider=collider;
    // Swapping grounds among buildings may put a new solid around the viewer.
    // Retain their side of the pitch and return to the nearest clear apron.
    this.reset(footballClamp(x,-37,37),footballClamp(z,-55,FB.halfLength+5));
  }
  advanceLevel(dt){
    const limit=2.8*dt;
    this.level+=footballClamp(this.floor-this.level,-limit,limit);
  }
  visit(x,z,headHeight){
    const openPitch=this.collider?.openPitch;
    const back=openPitch?-FB.halfLength-5:EXPLORE_LIMITS.backZ;
    z=footballClamp(z,back,FB.halfLength+5);
    // Let the side boundaries taper back to the original width near halfway.
    const side=openPitch?FB.halfWidth+5:sideLimit(z,this.collider?.fullWidthAtZ);
    x=footballClamp(x,openPitch?openPitchWestLimit(z):-side,side);
    const dx=x-this.x,dz=z-this.z;
    if(dx*dx+dz*dz<1e-14)return;
    if(onApron(this.x,this.z)&&onApron(x,z)){
      this.x=x;this.z=z;this.floor=0;return;
    }
    // Usually one step. Subdivide long room-scale changes to follow the banks
    // and keep sweeping the body at the height of the terrain under it.
    const count=Math.ceil(Math.hypot(dx,dz)/.38);
    for(let i=0;i<count;i++)this.slide(dx/count,dz/count,headHeight);
    // Glancing off an angled surface can send the slide beyond either cap.
    const boundedZ=footballClamp(this.z,back,FB.halfLength+5);
    const width=openPitch?FB.halfWidth+5:sideLimit(boundedZ,this.collider?.fullWidthAtZ);
    const boundedX=footballClamp(this.x,openPitch?openPitchWestLimit(boundedZ):-width,width);
    if(boundedX!==this.x||boundedZ!==this.z){
      this.x=boundedX;this.z=boundedZ;this.floor=this.floorAt(this.x,this.z);
    }
  }
  slide(dx,dz,headHeight){
    const head=footballClamp(headHeight-.08,.46,1.90);
    for(let attempt=0;attempt<3;attempt++){
      const length=Math.hypot(dx,dz);if(length<.00001)break;
      const targetFloor=this.floorAt(this.x+dx,this.z+dz);
      let t=1,nx=0,nz=0;
      for(let j=0;j<3;j++){
        const height=j===0?.45:j===1?(head+.45)*.5:head;
        this.start.set(this.x,this.floor+height,this.z);
        this.end.set(this.x+dx,targetFloor+height,this.z+dz);
        const contact=this.collider.sweepSphere(this.start,this.end,BODY_RADIUS,true,true);
        if(!contact||contact.t>=t)continue;
        const n=contact.normal,horizontal=Math.hypot(n.x,n.z);
        if(horizontal<.10||dx*n.x+dz*n.z>=-1e-8)continue;
        t=contact.t;nx=n.x/horizontal;nz=n.z/horizontal;
      }
      const fraction=t===1?1:Math.max(0,t-.001/length);
      this.x+=dx*fraction;this.z+=dz*fraction;
      this.floor=fraction===1?targetFloor:this.floorAt(this.x,this.z);
      if(t===1)return;
      const inward=dx*nx+dz*nz;
      dx=(dx-nx*inward)*(1-fraction);dz=(dz-nz*inward)*(1-fraction);
    }
  }
}
