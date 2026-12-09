// Local stand coordinates are metres. Positive depth runs away from the pitch.
// The same section can be laid out straight or widened at the back at a corner.
const FRONT=.88, TREAD=.90, RISE=.34, BASE=.07, AISLE=.60;
export const standDepth=rows=>FRONT+rows*TREAD+.55;

const shells={
  blue:[0x264f90,0x2d589b,0x285497,0x315c9e],
  red:[0x8c322f,0x973b34,0x903832,0x9d3e37]
};
// Depth, height, half-width and edge shade of a pressed bucket seat.
const seatSection=[
  [-.234,.424,.208,.94], [.047,.375,.221,.76], [.126,.704,.226,1],
  [.166,.789,.186,1], [.203,.774,.184,.91], [.098,.336,.214,.64],[-.219,.367,.207,.65]
];
const channelShade=[.94,.58,.87,1];
function warmed(colour,strength){
  const t=Math.round(strength*32)/32;
  const mix=(v,w)=>Math.round(v+(w-v)*t);
  return mix(colour>>16,225)<<16 | mix(colour>>8&255,187)<<8 | mix(colour&255,132);
}

export function mouldedSeat(b,p,u,y,d,colour,fill){
  // A rounded-over front lip and a raked, clipped-shoulder back are one
  // moulding. The rear and side shells are visible from the upper aisle.
  const tint=warmed(colour,.34*fill);
  const rim=sign=>seatSection.map(([z,h,w,shade])=>{
    const vertex=p(u+sign*w,y+h,d+z);
    vertex.push(shade,fill,tint);
    return vertex;
  });
  const left=rim(-1),right=rim(1);
  // The seat pan and back share a shallow pressed channel. Raking its two
  // facets toward the centre keeps each moulding readable from the aisle.
  const middle=channelShade.map((shade,i)=>{
    const [z,h]=seatSection[i];
    const crease=i===1||i===2,v=p(u,y+h-(i===1?.018:0),d+z+(crease?.026:0));
    v.push(shade,fill,tint);
    return v;
  });
  for(let i=0;i<7;i++){
    const j=(i+1)%7;
    if(i<3){
      b.quad(left[i],left[j],middle[j],middle[i],colour);
      b.quad(middle[i],middle[j],right[j],right[i],colour);
    }else b.quad(left[i],left[j],right[j],right[i],colour);
  }
  for(const [a,b0,c,d0] of [[6,0,1,5],[5,1,2,4]]){
    b.quad(right[a],right[b0],right[c],right[d0],colour);
    b.quad(left[d0],left[c],left[b0],left[a],colour);
  }
  b.triangle(right[2],right[3],right[4],colour);
  b.triangle(left[4],left[3],left[2],colour);
}

export function buildCoveredStand(builder,{width,point,rows=4,color='blue',leftEnd=true,rightEnd=true,lamps}){
  const half=width/2,back=standDepth(rows),upper=BASE+rows*RISE;
  const roofY=d=>upper+2.67-.055*d;
  const q=(a,b,c,d,colour)=>builder.quad(a,b,c,d,colour);
  const paint=(kind,finish)=>{builder.surface(kind);builder.finish(finish);};
  // Six outward-facing planes, with optional pitch across the depth.
  function block(x0,x1,y0,y1,d0,d1,colour,slope=0){
    const vertex=(x,y,d)=>point(x,y+(d-d0)*slope,d);
    const a=vertex(x0,y0,d0),b=vertex(x1,y0,d0),c=vertex(x1,y1,d0),d=vertex(x0,y1,d0);
    const e=vertex(x0,y0,d1),f=vertex(x1,y0,d1),g=vertex(x1,y1,d1),h=vertex(x0,y1,d1);
    q(a,d,c,b,colour);q(e,f,g,h,colour);q(d,h,g,c,colour);
    q(a,b,f,e,colour);q(a,e,h,d,colour);q(b,c,g,f,colour);
  }
  const top=(l,r,h,d0,d1,c,frontShade=1,rearShade=1)=>{
    const sample=(x,z,shade)=>{
      const heat=warmBounce(x,z),v=point(x,h,z);
      v.push(shade,heat*.53,warmed(c,heat*.52));return v;
    };
    q(sample(l,d1,rearShade),sample(r,d1,rearShade),sample(r,d0,frontShade),sample(l,d0,frontShade),c);
  };
  const riser=(l,r,low,high,d,c)=>q(point(l,low,d),point(l,high,d),point(r,high,d),point(r,low,d),c);
  function side(x,d0,d1,y0,y1,dir,c){
    const a=point(x,y0,d0),b=point(x,y1,d0),e=point(x,y0,d1),f=point(x,y1,d1);
    if(dir>0)q(a,b,f,e,c);else q(a,e,f,b,c);
  }
  const nLights=Math.max(2,Math.round(width/5.0));
  const lights=Array.from({length:nLights},(_,i)=>width*((i+.5)/nLights-.5));
  const warmBounce=(u,d)=>{
    const spread=width/nLights;
    const nearest=-half+(Math.min(nLights-1,Math.max(0,Math.floor((u+half)/spread)))+.5)*spread;
    const a=(u-nearest)/2.8,b=(d-.20)/4.65;
    return .035+.32*Math.max(0,1-a*a-b*b);
  };
  // Straight flights sit between split terrace decks. Every stair tread
  // reaches the next row with two 17 cm rises.
  paint('structure','concrete');
  riser(-half,half,-.05,BASE,0,0x747775);
  top(-half,half,BASE,0,FRONT,0x91938d);
  const flights=[[-half,-AISLE],[AISLE,half]];
  for(let i=0;i<rows;i++){
    const z=FRONT+i*TREAD,low=BASE+i*RISE,h=low+RISE;
    for(const [l,r] of flights){
      riser(l,r,low,h,z,0x747974);
      const spans=Math.max(1,Math.ceil((r-l)/2.1));
      for(let j=0;j<spans;j++){
        const x0=l+(r-l)*j/spans,x1=l+(r-l)*(j+1)/spans;
        top(x0,x1,h,z,z+.25,0x93948d,.95,.90);
        top(x0,x1,h,z+.25,z+.57,0x93948d,.90,.49);
        top(x0,x1,h,z+.57,z+TREAD,0x93948d,.49,.73);
      }
    }
    // The inside stringers close the exposed edges beside the half-step.
    side(-AISLE,z,z+TREAD/2,low+RISE/2,h,1,0x747976);
    side(AISLE,z,z+TREAD/2,low+RISE/2,h,-1,0x747976);
    for(let s=0;s<2;s++){
      const d=z+s*TREAD/2,y=low+(s+1)*RISE/2;
      riser(-AISLE,AISLE,y-RISE/2,y,d,0x8c9089);
      top(-AISLE,AISLE,y,d,d+.042,0xc0bfae);
      top(-AISLE,AISLE,y,d+.042,d+TREAD/2,0xa0a199);
    }
    for(const [x,dir,open] of [[-half,-1,leftEnd],[half,1,rightEnd]]){
      if(open)side(x,z,z+TREAD,-.05,h,dir,0x737b77);
    }
  }
  top(-half,half,upper,back-.55,back,0x93968d,.88,.53);
  riser(half,-half,-.05,upper,back,0x747b77);
  for(const [x,dir,open] of [[-half,-1,leftEnd],[half,1,rightEnd]]){
    if(open){side(x,0,FRONT,-.05,BASE,dir,0x777d76);side(x,back-.55,back,-.05,upper,dir,0x747b77);}
  }

  const seatColours=shells[color];
  for(let i=0;i<rows;i++){
    const h=BASE+(i+1)*RISE,z=FRONT+(i+.63)*TREAD;
    for(const [l,r] of flights){
      // The hips of each seat fasten onto one steel carrier. In the gap below
      // it you can see both the concrete riser and spaced anchor pedestals.
      paint('metal','metal');
      block(l+.13,r-.13,h+.265,h+.345,z-.015,z+.085,0x485453);
      const count=Math.max(1,Math.ceil((r-l)/2.7));
      for(let j=0;j<count;j++){
        const x=l+(r-l)*(j+.5)/count;
        block(x-.048,x+.048,h,h+.27,z-.015,z+.085,0x57625f);
      }
      paint('structure','paint');
      const seats=Math.max(1,Math.floor((r-l-.16)/.535));
      const pitch=(r-l-.16)/seats;
      for(let j=0;j<seats;j++){
        const x=l+.08+(j+.5)*pitch;
        const variant=(j*31+i*13+Math.floor(j/3))%4;
        const seatStart=builder.beginSeat?.();
        mouldedSeat(builder,point,x,h,z,seatColours[variant],warmBounce(x,z));
        builder.endSeat?.(seatStart,'plastic');
      }
    }
  }

  // Rear screens and the deep eave frame the coloured seats. Narrow gaps in
  // the cladding leave slivers of sky visible from the pitch and back walkway.
  paint('metal','paint');
  block(-half,half,upper,upper+.95,back-.09,back,0x485957);
  block(-half,half,upper+1.04,roofY(back)-.26,back-.079,back,0x3f5154);
  block(-half,half,upper+.92,upper+.99,back-.12,back+.034,0x75837f);
  const bayCount=Math.max(2,Math.ceil(width/5.6));
  for(let i=0;i<=bayCount;i++){
    if((i===0&&!leftEnd)||(i===bayCount&&!rightEnd))continue;
    const x=(width-.19)*(i/bayCount-.5);
    block(x-.067,x+.067,upper,roofY(back)-.02,back-.19,back-.054,0x6a7877);
    block(x-.044,x+.044,roofY(.15)-.265,roofY(.15)-.14,.15,back,0x566367,-.055);
  }
  // Eaves are visually continuous between neighbouring sections. Their
  // soffit is darker than the weathered zinc top; the hem has a bright edge.
  paint('metal','metal');
  const front=-.36,rear=back+.30;
  const at=(u,delta,d)=>point(u,roofY(d)+delta,d);
  const seamCount=Math.max(2,Math.round(width/2.2));
  for(let i=0;i<seamCount;i++){
    const x0=-half+width*i/seamCount,x1=-half+width*(i+1)/seamCount;
    q(at(x0,0,rear),at(x1,0,rear),at(x1,0,front),at(x0,0,front),i%3===0?0x68767b:0x647277);
    if(i>0)block(x0-.018,x0+.018,roofY(front),roofY(front)+.029,front,rear,0x778389,-.055);
  }
  // The luminaire's spill on the folded soffit is sampled at build time.
  // Every pool travels with its own lamp when adjacent bays form a corner.
  const ceiling=(x,d)=>{
    const index=Math.min(nLights-1,Math.max(0,Math.floor((x+half)/(width/nLights))));
    const dx=(x-lights[index])/1.44,dz=(d+.12)/1.8,pool=Math.max(0,1-dx*dx-dz*dz)**2;
    const v=at(x,-.18,d);
    v.push(.86+.14*pool,.64*pool,warmed(0x48535a,.46*pool));return v;
  };
  const depths=[front,.07,.63,1.32,rear];
  const spill=[];
  for(let i=0;i<nLights;i++){
    const pitch=width/nLights,start=-half+i*pitch;
    const first=builder.vertexCount?.();
    for(let j=0;j<4;j++)for(let k=1;k<depths.length;k++){
      const x0=start+pitch*j/4,x1=start+pitch*(j+1)/4,d0=depths[k-1],d1=depths[k];
      q(ceiling(x0,d0),ceiling(x1,d0),ceiling(x1,d1),ceiling(x0,d1),0x48535a);
    }
    if(builder.vertexCount)spill[i]=[[first,builder.vertexCount(),0x48535a,.86,0]];
  }
  q(at(-half,-.18,front),at(-half,0,front),at(half,0,front),at(half,-.18,front),0x68767d);
  q(at(-half,-.18,rear),at(half,-.18,rear),at(half,0,rear),at(-half,0,rear),0x515e65);
  block(-half,half,roofY(front)-.218,roofY(front)-.177,front-.016,front+.059,0x7a8787);
  for(const [x,dir,open] of [[-half,-1,leftEnd],[half,1,rightEnd]]){
    if(!open)continue;
    const a=at(x,-.18,front),b=at(x,0,front),c=at(x,0,rear),d=at(x,-.18,rear);
    if(dir>0)q(a,b,c,d,0x637177);else q(d,c,b,a,0x637177);
    // Open side screens have a stepped cheek, keeping the roof light and
    // allowing a view into the stand from either end of the concourse.
    const cx=x-dir*.09;
    block(cx-.072,cx+.072,upper,upper+.50,back-.57,back-.12,0x626e70);
  }
  // The lens tilts toward spectators on the pitch. Reflected light is baked
  // onto nearby seats; the emitter itself keeps its warm colour in every sky.
  for(let i=0;i<lights.length;i++){
    const x=lights[i],d=-.21,y=roofY(d)-.55,hw=.66;
    block(x-.085,x+.085,y+.085,roofY(d)-.175,d+.008,d+.097,0x4e5756);
    const first=builder.beginFixture?.();
    block(x-hw-.048,x+hw+.048,y+.205,y+.33,d-.088,d+.098,0x414949,-2);
    const lens=(u,h,z)=>{
      const v=point(u,h,z);v.push(1,1);return v;
    };
    const z0=d+.078,z1=d-.078,low=y-.156,hi=y+.156;
    q(lens(x-hw,low,z0),lens(x-hw,hi,z1),lens(x+hw,hi,z1),lens(x+hw,low,z0),0xffedc2);
    const origin=point(x,(low+hi)/2,(z0+z1)/2);
    builder.endFixture?.(first,'metal','lamp',{halo:origin,spill:spill[i]});
    if(lamps){
      const near=point(x,(low+hi)/2-.45,(z0+z1)/2-.9);
      const dx=near[0]-origin[0],dy=near[1]-origin[1],dz=near[2]-origin[2],length=Math.hypot(dx,dy,dz);
      lamps.push({position:origin,direction:[dx/length,dy/length,dz/length],width:2*hw,height:Math.hypot(z0-z1,hi-low)});
    }
  }
}
