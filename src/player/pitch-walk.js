import {FT} from '../../vendor/three.js';
import {EXPLORE_LIMITS,FB,footballClamp,openPitchWestLimit} from '../config.js';

const BODY_RADIUS=.22;
const MAX_STEP=.25;
const onApron=(x,z)=>Math.abs(x)<=37&&z>=-55;
const sideLimit=z=>FB.halfWidth+5+(EXPLORE_LIMITS.halfWidth-FB.halfWidth-5)*footballClamp((z+2)/-18,0,1);

function outsideCurvedStand(x,z,bounds){
  if(!bounds.outerPath||z>=bounds.endZ)return false;
  // The cut at halfway closes the footprint. Below that cut a horizontal
  // ray only intersects the actual outer wall segments.
  let inside=false;
  for(let i=1;i<bounds.outerPath.length;i++){
    const [ax,az]=bounds.outerPath[i-1],[bx,bz]=bounds.outerPath[i];
    if((az>z)!==(bz>z)&&x<ax+(bx-ax)*(z-az)/(bz-az))inside=!inside;
  }
  return !inside;
}

// Keep the virtual floor separate from the headset's measured local floor.
// The position tracks the last accepted body centre, including room-scale steps.
export class PitchWalk {
  constructor(){
    this.collider=null;this.x=0;this.z=0;this.floor=0;this.level=0;
    this.start=new FT.Vector3();this.end=new FT.Vector3();
  }
  reset(x,z,floorHint=0){
    const b=this.collider?.standBounds;
    if(b&&(Math.abs(x)>b.outerX-BODY_RADIUS||z<b.backZ+BODY_RADIUS||
      (Math.abs(x)>b.frontX-BODY_RADIUS&&z>b.endZ-BODY_RADIUS)||outsideCurvedStand(x,z,b))){
      // Recentring or restoring an exterior position must also land on a
      // known floor. The nearest pitch apron is clear on every stadium.
      x=footballClamp(x,-37,37);z=footballClamp(z,-55,FB.halfLength+5);floorHint=0;
    }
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
    const openPitch=this.collider?.openPitch,bounds=this.collider?.standBounds;
    const back=bounds?bounds.backZ+BODY_RADIUS:openPitch?-FB.halfLength-5:EXPLORE_LIMITS.backZ;
    z=footballClamp(z,back,FB.halfLength+5);
    // Let the side boundaries taper back to the original width near halfway.
    const side=bounds?bounds.outerX-BODY_RADIUS:openPitch?FB.halfWidth+5:sideLimit(z);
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
    const width=bounds||openPitch?side:sideLimit(boundedZ);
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
      const bounds=this.collider.standBounds;
      if(bounds){
        // The U ends in two right angles. Collide on the first boundary
        // crossed and slide along it, including for large tracked steps.
        // Within the pitch corridor the player can still walk to halfway.
        const side=bounds.frontX-BODY_RADIUS,end=bounds.endZ-BODY_RADIUS;
        if(dz>0&&this.z<=end){
          const hit=(end-this.z)/dz;
          if(hit<t&&Math.abs(this.x+hit*dx)>=side){t=hit;nz=-1;}
        }
        const sign=Math.sign(dx);
        if(sign&&sign*this.x<=side){
          const hit=(sign*side-this.x)/dx;
          if(hit<t&&this.z+hit*dz>=end){t=hit;nx=-sign;nz=0;}
        }
      }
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
