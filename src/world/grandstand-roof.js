import {tube} from './pine-facilities.js';
import {towerDimensions} from './grandstand-corners.js';

// Coordinates follow the terrace cross-section. The diagonal chord pitches
// back over the seats so the truss can be read from either the pitch or the aisle.
const EAVE=-1.05, REAR=13.38;
const crown=d=>10.08-.042*(d-EAVE);
const topChord=crown(EAVE)-.32, lowChord=8.57;

export function buildGrandstandRoof(builder,{width,point,leftEnd,rightEnd,cornerAtRight},lamps){
  const half=width/2;
  const corner=cornerAtRight!==undefined;
  const beam=(a,b,gauge,colour)=>tube(builder,point(...a),point(...b),gauge,colour);
  const q=(a,b,c,d,colour)=>builder.quad(a,b,c,d,colour);
  const p=(u,y,d,shade=1,glow=0)=>[...point(u,y,d),shade,glow];
  const roof=(u,d,drop=0)=>p(u,crown(d)-drop,d);
  const tip=EAVE+.15, heel=.37, spanCount=corner?1:Math.max(2,Math.round(width/2.5));

  builder.surface('metal');
  // The roof is closed at both end stands. Its rake, drip edge and sheet
  // divisions continue through the mitered corners into the next canopy.
  for(let i=0;i<spanCount;i++){
    const u0=-half+width*i/spanCount,u1=-half+width*(i+1)/spanCount;
    q(roof(u0,REAR),roof(u1,REAR),roof(u1,EAVE),roof(u0,EAVE),i%2?0x5d6b74:0x626e76);
  }
  q(roof(-half,EAVE,.24),roof(-half,EAVE),roof(half,EAVE),roof(half,EAVE,.24),0x63737d);
  q(roof(-half,EAVE,.32),roof(-half,EAVE,.24),roof(half,EAVE,.24),roof(half,EAVE,.32),0x88939a);
  q(roof(-half,REAR,.32),roof(half,REAR,.32),roof(half,REAR),roof(-half,REAR),0x596872);
  for(const [u,cap] of [[-half,leftEnd],[half,rightEnd]]){
    if(!cap)continue;
    const a=roof(u,EAVE),b=roof(u,REAR),c=roof(u,REAR,.32),d=roof(u,EAVE,.32);
    if(u<0)q(a,d,c,b,0x61717a);else q(a,b,c,d,0x61717a);
  }

  // A cool wash just above the LED cluster and warmer pools at the outer
  // brackets are baked into the soffit. The rest keeps the active sky light.
  const soffit=(u,d)=>{
    const cool=corner?0:Math.max(0,1-(u/3.2)**2-((d-.6)/3.7)**2);
    const warm=Math.max(0,1-((half-Math.abs(u))/2.1)**2-((d-1.6)/3.4)**2);
    const fill=.18*cool*cool+.26*warm*warm;
    const v=p(u,crown(d)-.32,d,.88+.12*Math.max(cool,warm),.06+fill);
    if(warm>0)v.push(warm>.6?0x886e51:0x6a6560);
    return v;
  };
  const depths=[EAVE,.60,2.50,5.20,9.40,REAR];
  const slices=2*Math.ceil(width/4.5);
  for(let j=0;j<slices;j++){
    const u0=-half+width*j/slices,u1=-half+width*(j+1)/slices;
    for(let i=1;i<depths.length;i++){
      const d0=depths[i-1],d1=depths[i];
      q(soffit(u0,d0),soffit(u1,d0),soffit(u1,d1),soffit(u0,d1),0x495963);
    }
  }

  // The front Warren truss has a broad lower chord and alternating diagonal
  // webs. The darker rear chord and ties give the girder real depth up close.
  beam([-half,lowChord,tip],[half,lowChord,tip],.19,0x6e7c80);
  beam([-half,lowChord,heel],[half,lowChord,heel],.135,0x5f7074);
  beam([-half,topChord-.10,tip],[half,topChord-.10,tip],.125,0x78858b);
  for(let i=0;i<spanCount;i++){
    const u0=-half+width*i/spanCount,u1=-half+width*(i+1)/spanCount,mid=(u0+u1)/2;
    beam([u0,topChord-.10,tip],[mid,lowChord,tip],.113,0x8c9492);
    beam([mid,lowChord,tip],[u1,topChord-.10,tip],.113,0x7f8e93);
    beam([mid,lowChord,tip],[mid,lowChord,heel],.090,0x5f6e70);
  }
  // Each shared transverse girder and column is built by its following bay.
  // Its rear foot rests on the wall behind the top walkway.
  // The turning bay carries one hip truss along the actual 45-degree seam.
  const firstGirder=cornerAtRight===false?-half:-half+.105;
  for(const [u,include] of [[firstGirder,true],[half-.105,rightEnd]]){
    if(!include)continue;
    beam([u,8.36,12.88],[u,crown(12.88)-.29,12.88],.245,0x647178);
    beam([u,lowChord,tip],[u,8.53,12.88],.174,0x69787d);
    const bays=4;
    for(let i=0;i<bays;i++){
      const d0=heel+(12.88-heel)*i/bays,d1=heel+(12.88-heel)*(i+1)/bays;
      const mid=(d0+d1)*.5;
      beam([u,crown(d0)-.36,d0],[u,8.55,mid],.118,0x758281);
      beam([u,8.55,mid],[u,crown(d1)-.36,d1],.118,0x687777);
    }
    // Narrow amber downlights pick out the braced portals between banks.
    if(!corner){
      const lens=(du,dd)=>p(u+du,8.453,2.1+dd,1,.97);
      q(lens(-.082,-.30),lens(.082,-.30),lens(.082,.30),lens(-.082,.30),0xffbd5d);
    }
  }

  if(corner){
    // Both halves of this bearing follow the square tower below. Its folded
    // amber band turns the corner without a second flood head or halo.
    const front=towerDimensions.front-.07,back=towerDimensions.back+.01;
    const bottom=towerDimensions.height,top=bottom+.26;
    q(p(-half,bottom,front),p(-half,top,front),p(half,top,front),p(half,bottom,front),0x6a7779);
    q(p(-half,top,back),p(half,top,back),p(half,top,front),p(-half,top,front),0x67767c);
    q(p(-half,bottom,front),p(half,bottom,front),p(half,bottom,back),p(-half,bottom,back),0x4d565b);
    q(p(-half,bottom,back),p(half,bottom,back),p(half,top,back),p(-half,top,back),0x52636c);
    const edge=cornerAtRight?-half:half;
    const a=p(edge,bottom,front),b=p(edge,top,front),c=p(edge,top,back),d=p(edge,bottom,back);
    if(cornerAtRight)q(a,d,c,b,0x697579);else q(a,b,c,d,0x697579);
    const l=cornerAtRight?-half+.16:-half,r=cornerAtRight?half:half-.16;
    const amber=(u,y)=>p(u,y,front-.004,1,.76);
    q(amber(l,bottom+.026),amber(l,bottom+.074),amber(r,bottom+.074),amber(r,bottom+.026),0xf3b65d);
    return;
  }

  // One yoke per bank holds twelve individually framed lenses. They angle
  // down at the playing half; sighting along the catwalk shows the housing.
  const lensY=8.19,lensD=EAVE-.035;
  const h=.55,w=Math.min(1.70,width*.24);
  const upY=.94,upD=-.341;
  const face=(u,v,offset,glow=0)=>
    p(u,lensY+v*upY+offset*upD,lensD+v*upD-offset*upY,1,glow);
  const a=face(-w,-h,0),b=face(w,-h,0),c=face(w,h,0),d=face(-w,h,0);
  const e=face(-w,-h,-.26),f=face(w,-h,-.26),g=face(w,h,-.26),k=face(-w,h,-.26);
  q(a,d,c,b,0x485058);q(e,f,g,k,0x52636c);
  q(a,e,k,d,0x636e74);q(b,c,g,f,0x636e74);
  q(a,b,f,e,0x404c53);q(d,k,g,c,0x79878a);
  for(const sign of [-1,1]){
    const x=sign*(w-.24);
    beam([x,lowChord,heel],[x,lensY+.10,lensD+.17],.12,0x545e62);
  }
  builder.finish('none');
  const rim=.103,gap=.084,cell=(2*w-2*rim-5*gap)/6;
  for(let row=0;row<2;row++){
    const bottom=row===0?-h+rim:gap/2,top=row===0?-gap/2:h-rim;
    for(let col=0;col<6;col++){
      const l=-w+rim+col*(gap+cell),r=l+cell;
      q(face(l,bottom,.009,1),face(l,top,.009,1),face(r,top,.009,1),face(r,bottom,.009,1),
        (col+row)%3?0xfff3d9:0xfff7e5);
    }
  }
  if(lamps){
    const origin=point(0,lensY,lensD);
    const ahead=point(0,lensY+upD,lensD-upY);
    const direction=ahead.map((value,i)=>value-origin[i]);
    const length=Math.hypot(...direction);
    lamps.push({position:origin,direction:direction.map(v=>v/length),width:2*w*.90,height:2*h});
  }
}
