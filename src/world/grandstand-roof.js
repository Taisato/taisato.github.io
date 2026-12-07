import {tube} from './pine-facilities.js';

// Coordinates follow the terrace cross-section. The diagonal chord pitches
// back over the seats so the truss can be read from either the pitch or the aisle.
const EAVE=-1.05, REAR=13.38;
const crown=d=>10.08-.042*(d-EAVE);
const topChord=crown(EAVE)-.32, lowChord=8.57;

// A steel web is sawn level to meet the chords. Bound its two ends at the
// joint centre lines so adjacent mitres meet cleanly without coplanar skins.
function web(builder,lower,upper,lowCut,highCut,gauge,colour){
  const [x,y,z]=lower,dx=upper[0]-x,dz=upper[2]-z,dy=upper[1]-y;
  const length=Math.hypot(dx,dz),ux=dx/length,uz=dz/length;
  const half=gauge*.5,spread=half*Math.hypot(length,dy)/dy;
  function ring(height){
    const along=length*(height-y)/dy;
    const point=(edge,side)=>{
      const u=Math.max(0,Math.min(length,along+edge*spread));
      return [x+ux*u-uz*side*half,height,z+uz*u+ux*side*half];
    };
    return [point(-1,-1),point(1,-1),point(1,1),point(-1,1)];
  }
  const base=ring(lowCut),top=ring(highCut);
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    builder.quad(base[i],top[i],top[j],base[j],colour);
  }
}

export function buildGrandstandRoof(builder,{width,point,leftEnd,rightEnd,cornerAtRight},lamps){
  const half=width/2;
  const corner=cornerAtRight!==undefined;
  const beam=(a,b,gauge,colour)=>tube(builder,point(...a),point(...b),gauge,colour);
  const brace=(a,b,low,high,gauge,colour)=>web(builder,point(...a),point(...b),low,high,gauge,colour);
  const q=(a,b,c,d,colour)=>builder.quad(a,b,c,d,colour);
  const p=(u,y,d,shade=1,glow=0)=>[...point(u,y,d),shade,glow];
  const roof=(u,d,drop=0)=>p(u,crown(d)-drop,d);
  const tip=EAVE+.15, heel=.37, spanCount=corner?1:Math.max(2,Math.round(width/2.5));

  builder.surface('metal');
  builder.finish('metal');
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
  function chord(y,d,gauge,colour){
    const r=gauge/2;
    const end=u=>[p(u,y-r,d-r),p(u,y+r,d-r),p(u,y+r,d+r),p(u,y-r,d+r)];
    const a=end(-half),b=end(half);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;q(a[i],a[j],b[j],b[i],colour);
    }
    if(leftEnd)q(a[3],a[2],a[1],a[0],colour);
    if(rightEnd)q(...b,colour);
  }
  chord(lowChord,tip,.19,0x6e7c80);
  chord(lowChord,heel,.135,0x5f7074);
  chord(topChord-.10,tip,.125,0x78858b);
  for(let i=0;i<spanCount;i++){
    const u0=-half+width*i/spanCount,u1=-half+width*(i+1)/spanCount,mid=(u0+u1)/2;
    brace([mid,lowChord,tip],[u0,topChord-.10,tip],lowChord+.093,topChord-.160,.113,0x8c9492);
    brace([mid,lowChord,tip],[u1,topChord-.10,tip],lowChord+.093,topChord-.160,.113,0x7f8e93);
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
      brace([u,8.55,mid],[u,crown(d0)-.31,d0],8.608,crown(d0)-.31,.118,0x758281);
      brace([u,8.55,mid],[u,crown(d1)-.31,d1],8.608,crown(d1)-.31,.118,0x687777);
    }
    // Narrow amber downlights pick out the braced portals between banks.
    if(!corner){
      // The top of the casting enters the pitched lower chord. The glass is
      // its actual underside, so a side view cannot reveal a floating lens.
      const base=8.453,top=8.50,f=(du,y,dd,glow=0)=>p(u+du,y,2.1+dd,1,glow);
      const corners=[[-.082,-.30],[.082,-.30],[.082,.30],[-.082,.30]];
      for(let i=0;i<4;i++){
        const [u0,d0]=corners[i],[u1,d1]=corners[(i+1)%4];
        q(f(u0,base,d0),f(u0,top,d0),f(u1,top,d1),f(u1,base,d1),0x6a665b);
      }
      builder.finish('none');
      q(...corners.map(([du,dd])=>f(du,base,dd,.97)),0xffbd5d);
      builder.finish('metal');
    }
  }

  // The concrete pier meets the underside of the hip truss directly.
  if(corner)return;

  // One yoke per bank holds twelve individually framed lenses. They angle
  // down at the playing half; sighting along the catwalk shows the housing.
  const lensY=8.19,lensD=EAVE-.035;
  const h=.55,w=Math.min(1.70,width*.24);
  const upY=.94,upD=-.341;
  const face=(u,v,offset,glow=0)=>
    p(u,lensY+v*upY+offset*upD,lensD+v*upD-offset*upY,1,glow);
  const a=face(-w,-h,0),b=face(w,-h,0),c=face(w,h,0),d=face(-w,h,0);
  const e=face(-w,-h,-.26),f=face(w,-h,-.26),g=face(w,h,-.26),k=face(-w,h,-.26);
  q(e,f,g,k,0x52636c);
  q(a,e,k,d,0x636e74);q(b,c,g,f,0x636e74);
  q(a,b,f,e,0x404c53);q(d,k,g,c,0x79878a);
  for(const sign of [-1,1]){
    const x=sign*(w-.24);
    beam([x,lowChord,heel],[x,lensY+.10,lensD+.17],.12,0x545e62);
  }
  const rim=.103,gap=.084,cell=(2*w-2*rim-5*gap)/6;
  // Metal grid and lenses tile one continuous face. The emitting surface is
  // the same plane the ball strikes, including between adjoining cells.
  const tile=(l,r,bottom,top,colour=0x485058,glow=0)=>
    q(face(l,bottom,0,glow),face(l,top,0,glow),face(r,top,0,glow),face(r,bottom,0,glow),colour);
  tile(-w,w,-h,-h+rim);tile(-w,w,h-rim,h);
  tile(-w,-w+rim,-h+rim,h-rim);tile(w-rim,w,-h+rim,h-rim);
  for(let col=0;col<6;col++){
    const l=-w+rim+col*(gap+cell),r=l+cell;
    tile(l,r,-gap/2,gap/2);
    if(col<5)tile(r,r+gap,-h+rim,h-rim);
    builder.finish('none');
    tile(l,r,-h+rim,-gap/2,col%3?0xfff3d9:0xfff7e5,1);
    tile(l,r,gap/2,h-rim,(col+1)%3?0xfff3d9:0xfff7e5,1);
    builder.finish('metal');
  }
  if(lamps){
    const origin=point(0,lensY,lensD);
    const ahead=point(0,lensY+upD,lensD-upY);
    const direction=ahead.map((value,i)=>value-origin[i]);
    const length=Math.hypot(...direction);
    lamps.push({position:origin,direction:direction.map(v=>v/length),width:2*w*.90,height:2*h});
  }
}
