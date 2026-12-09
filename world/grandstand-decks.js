// Each module follows the mitred front and back edges of the arena.
// In section, the intermediate gallery projects over the lower concourse.
import {grandstandProfile} from './grandstand-profile.js';
import {buildGalleryWindows} from './arena-gallery.js';
const AISLE=1.125, FRONT=.62;
const colours={
  blue:[0x275db6,0x2456a7,0x2a61b9,0x285aaf],
  red:[0xac312e,0xa12e2e,0xb63832,0xad3432]
};

function blendColour(a,b,t){
  const channel=k=>Math.round((a>>k&255)*(1-t)+(b>>k&255)*t);
  return channel(16)<<16|channel(8)<<8|channel(0);
}

function grandstandFaces(builder,point){
  const face=(a,b,c,d,colour)=>builder.quad(a,b,c,d,colour);
  const vertex=(x,y,d,shade=1,light=.14)=>{
    const v=point(x,y,d);
    v.push(shade,light);
    return v;
  };
  function floor(l,r,y,d,e,c){
    face(vertex(l,y,e),vertex(r,y,e),vertex(r,y,d),vertex(l,y,d),c);
  }
  function front(l,r,y,h,d,c,light=.13){
    face(vertex(l,y,d,.82,light),vertex(l,h,d,1,light),vertex(r,h,d,1,light),vertex(r,y,d,.82,light),c);
  }
  function sideProfile(x,d,e,low,high,nextLow,nextHigh,direction,c){
    const a=vertex(x,low,d),b=vertex(x,high,d),f=vertex(x,nextHigh,e),g=vertex(x,nextLow,e);
    if(Math.abs(high-low)<1e-8){
      if(Math.abs(nextHigh-nextLow)>1e-8)builder.triangle(...(direction>0?[a,f,g]:[g,f,a]),c);
      return;
    }
    if(Math.abs(nextHigh-nextLow)<1e-8){
      builder.triangle(...(direction>0?[a,b,f]:[f,b,a]),c);return;
    }
    if(direction>0)face(a,b,f,g,c);else face(g,f,b,a,c);
  }
  function cheek(x,y,h,d,e,direction,c){
    sideProfile(x,d,e,y,h,y,h,direction,c);
  }
  return {face,vertex,floor,front,cheek,sideProfile};
}

// All dimensions here are orthogonal world metres, even for the tapered
// banks at a corner. Their rows get longer, but every shell has the same size.
export function buildGrandstandSeats(builder,point,color,rows,obstructed){
  const {face,vertex,floor,front,cheek}=grandstandFaces(builder,point);
  const banks=[];
  for(const row of rows){
    const n=Math.max(1,Math.floor((row.right-row.left-.16)/.565)),spacing=(row.right-row.left-.16)/n;
    const add=(first,end)=>banks.push({row,first,end,spacing,left:row.left+first*spacing,right:row.right-(n-end)*spacing});
    if(!obstructed){add(0,n);continue;}
    let first=0;
    for(let j=0;j<n;j++){
      const x=row.left+.08+(j+.5)*spacing;
      if(!obstructed(point(x,row.height+1.2,row.depth)))continue;
      if(first<j)add(first,j);
      first=j+1;
    }
    if(first<n)add(first,n);
  }
  function seats(){
    builder.surface('structure');builder.finish('paint');
    for(const {row,first,end,spacing,left:l,right:r} of banks){
      const {depth:d,height:y,index:i}=row;
      // The pressed pans bolt onto a common weathered carrier.
      front(l+.12,r-.12,y+.23,y+.31,d-.045,0x4d575b);
      floor(l+.12,r-.12,y+.31,d-.045,d+.035,0x555f60);
      front(r-.12,l+.12,y+.23,y+.31,d+.035,0x4d575b);
      floor(r-.12,l+.12,y+.23,d-.045,d+.035,0x41494e);
      cheek(l+.12,y+.23,y+.31,d-.045,d+.035,-1,0x495459);
      cheek(r-.12,y+.23,y+.31,d-.045,d+.035,1,0x495459);
      for(let j=first;j<end;j++){
        const x=row.left+.08+(j+.5)*spacing;
        const base=colours[color][(j+Math.floor(j/3)+i*3)%4];
        const pool=Math.max(0,1-Math.abs(x-(row.left+row.right)*.5)*.49)*(i/4);
        const c=blendColour(base,0xdaaa70,pool*.10);
        const pair=(w,dy,dz,shade)=>[
          vertex(x-w,y+dy,d+dz,shade,.18),vertex(x+w,y+dy,d+dz,shade,.18)];
        const [pl,pr]=pair(.220,.380,-.235,.97);
        const [bl,br]=pair(.223,.348,.042,.43);
        const [sl,sr]=pair(.220,.704,.124,.93);
        const [tl,tr]=pair(.167,.770,.145,1);
        const [el,er]=pair(.214,.307,.136,.46);
        const seatStart=builder.beginSeat?.();
        face(pl,bl,br,pr,c);face(bl,sl,sr,br,c);face(sl,tl,tr,sr,c);
        face(er,tr,tl,el,c);face(pl,pr,er,el,c);
        builder.triangle(pr,br,er,c);builder.triangle(br,sr,er,c);
        builder.triangle(pl,el,bl,c);builder.triangle(bl,el,sl,c);
        builder.triangle(sr,tr,er,c);builder.triangle(sl,el,tl,c);
        builder.endSeat?.(seatStart,'plastic');
      }
    }
  }
  // Balls meet each shell. Walking meets the back of the occupied row so
  // the small spaces between individual seats cannot trap the player.
  builder.withWalkSurface(seats,walk=>{
    for(const {row:{depth,height},left,right} of banks){
      const y=height,h=y+.775,z=depth+.12;
      walk.quad(point(left+.09,y,z),point(left+.09,h,z),point(right-.09,h,z),point(right-.09,y,z));
    }
  });
}

// Bays meet at mitres. Distribute the change of width across the seat blocks
// so the central stair follows the bay centre at a constant physical width.
function curvedBayFrame(width,sectionPoint){
  const half=width/2,frames=new Map();
  function row(d){
    let frame=frames.get(d);
    if(!frame){
      const a=sectionPoint(-half,0,d),b=sectionPoint(half,0,d);
      const dx=b[0]-a[0],dz=b[2]-a[2],span=Math.hypot(dx,dz);
      frame={x:(a[0]+b[0])*.5,z:(a[2]+b[2])*.5,ux:dx/span,uz:dz/span,
        stretch:(span*.5-AISLE)/(half-AISLE)};
      frames.set(d,frame);
    }
    return frame;
  }
  const across=(u,d)=>Math.abs(u)<=AISLE?u:Math.sign(u)*AISLE+(u-Math.sign(u)*AISLE)*row(d).stretch;
  const metric=(u,y,d)=>{
    const r=row(d);
    return [r.x+r.ux*u,y,r.z+r.uz*u];
  };
  return {across,metric,point:(u,y,d)=>metric(across(u,d),y,d)};
}

export function buildGrandstandDecks(builder,{width,point:sectionPoint,color,leftEnd,rightEnd,arena=false,final=false,tunnel=false,blueSide=0}){
  const {lowerRows,upperRows,lowerBack:LOWER_BACK,lowerY:LOWER_Y,gallery:GALLERY,balconyFront:BALCONY_FRONT,
    upperFront:UPPER_FRONT,upperBack:UPPER_BACK,upperY:UPPER_Y,rear:REAR,wallTop,
    thirdGallery,thirdLip,thirdFront,thirdBack,thirdTop,thirdRows}=grandstandProfile(arena,final);
  const LOWER_WALL=UPPER_FRONT-.58, REAR_WALL=REAR-.22, OUTER=REAR+.065;
  const half=width/2, banks=[[-half,-AISLE],[AISLE,half]], ends=[];
  const curve=final?curvedBayFrame(width,sectionPoint):null;
  const point=curve?curve.point:sectionPoint;
  if(leftEnd)ends.push([-half,-1]);
  if(rightEnd)ends.push([half,1]);
  const use=(type,finish)=>{builder.surface(type);builder.finish(finish);};
  const {face,vertex,floor,front,cheek,sideProfile}=grandstandFaces(builder,point);
  const topY=final?thirdTop:UPPER_Y,topBack=final?thirdBack:UPPER_BACK;
  const tiers=[[FRONT,LOWER_BACK,.08,LOWER_Y,lowerRows],[UPPER_FRONT,UPPER_BACK,GALLERY,UPPER_Y,upperRows]];
  if(final)tiers.push([thirdFront,thirdBack,thirdGallery,thirdTop,thirdRows]);
  function steps(d,e,y,h,count){
    const z=(e-d)/count,rise=(h-y)/count;
    for(let i=0;i<count;i++){
      const start=d+i*z,finish=d+(i+1)*z,high=y+(i+1)*rise;
      if(final&&i%3===0){
        // Recessed aisle markers occupy the riser face at ankle height.
        const litEdge=Math.sign(i%6-.5),mid=litEdge*(AISLE-.16),l=mid-.095,r=mid+.095;
        front(-AISLE,l,high-rise,high,start,0x879293);
        front(r,AISLE,high-rise,high,start,0x879293);
        front(l,r,high-rise,high-.09,start,0x879293);front(l,r,high-.047,high,start,0x879293);
        builder.finish('none');front(l,r,high-.09,high-.047,start,0xffdb9c,.97);builder.finish('concrete');
      }else front(-AISLE,AISLE,high-rise,high,start,0x879293);
      floor(-AISLE,AISLE,high,start,start+.045,0xd4caae);
      floor(-AISLE,AISLE,high,start+.045,finish,0xa3a5a0);
    }
  }
  function terrace(d,e,y,h,count){
    const tread=(e-d)/count,rise=(h-y)/count;
    for(let i=0;i<count;i++){
      const start=d+i*tread,finish=start+tread,high=y+(i+1)*rise;
      for(const [l,r] of banks){
        front(l,r,high-rise,high,start,0x667277);
        const shade=(u,z,s)=>vertex(u,high,z,s,.14);
        for(const [d0,d1,s0,s1] of [[start,start+tread*.40,1,.97],[start+tread*.40,start+tread*.71,.97,.44],[start+tread*.71,finish,.44,.60]]){
          face(shade(l,d1,s1),shade(r,d1,s1),shade(r,d0,s0),shade(l,d0,s0),0x959b98);
        }
      }
      // The bank is exposed only above the first half-step in each row.
      cheek(-AISLE,high-rise/2,high,start,start+tread/2,1,0x727d7e);
      cheek(AISLE,high-rise/2,high,start,start+tread/2,-1,0x727d7e);
      for(const [x,dir] of ends)cheek(x,-.025,high,start,finish,dir,0x58646b);
    }
    steps(d,e,y,h,2*count);
  }

  function connectTiers(back,base,lip,height,next,bridge=false){
    const wallDepth=next-.58;
    const start=back+.70,run=next-start,climb=height-base;
    const slab=.18,exposed=start+run*slab/climb;
    for(const [l,r] of (bridge?[[-half,half]]:banks)){
      if(!bridge){
        // The aisle gently rotates across a curved bay. The two floor
        // strips sharing its edge need the same breaks along the mitre.
        const cuts=curve?[back,start,exposed,wallDepth]:[back,wallDepth];
        for(let i=1;i<cuts.length;i++)floor(l,r,base,cuts[i-1],cuts[i],0x7d8177);
      }
      // Balcony roof soffit and the guard at the lip leave a genuine passage
      // above the last row, with the stairwell open till it meets the gallery.
      floor(r,l,height-.19,lip+.095,bridge?next:wallDepth,0x334049);
      floor(l,r,height,lip+.095,next,0x909795);
      front(l,r,height-.34,height+.10,lip,0x495760,.24);
      front(r,l,height-.34,height-.19,lip+.095,0x55616a);
      front(r,l,height,height+.10,lip+.095,0x55616a);
      floor(r,l,height-.34,lip,lip+.095,0x637177);
      floor(l,r,height+.10,lip,lip+.095,0x829094);
    }
    if(bridge)return;
    // The cut between the seating banks gives the access stair enough run
    // to make the intermediate climb using twelve ordinary eighteen-cm rises.
    const underside=d=>Math.max(base,base+climb*(d-start)/run-slab);
    floor(-AISLE,AISLE,base,back,start,0x93968f);
    steps(start,next,base,height,12);
    // The concrete underside emerges from the lower landing. A continuous
    // floor and a back wall finish the accessible space below the flight.
    if(curve){
      floor(-AISLE,AISLE,base,exposed,wallDepth,0x737a75);
      floor(-AISLE,AISLE,base,wallDepth,next,0x737a75);
    }else floor(-AISLE,AISLE,base,exposed,next,0x737a75);
    face(vertex(-AISLE,base,exposed),vertex(AISLE,base,exposed),
      vertex(AISLE,underside(next),next),vertex(-AISLE,underside(next),next),0x526069);
    front(-AISLE,AISLE,base,underside(next),next,0x48565e);
    for(const x of [-AISLE,AISLE]){
      const inward=x<0?1:-1;
      cheek(x,height-.34,height+.10,lip,lip+.095,inward,0x667478);
      cheek(x,height-.19,height,lip+.095,wallDepth,inward,0x667478);
      for(let i=0;i<12;i++){
        const d=start+run*i/12,e=start+run*(i+1)/12,h=base+climb*(i+1)/12;
        const cuts=[d,...[exposed,wallDepth].filter(v=>v>d+1e-8&&v<e-1e-8),e];
        for(let j=1;j<cuts.length;j++){
          const a=cuts[j-1],b=cuts[j];
          if(a<wallDepth){
            sideProfile(x,a,b,underside(a),h,underside(b),h,-inward,0x748087);
          }else{
            sideProfile(x,a,b,base,underside(a),base,underside(b),inward,0x4a5861);
            if(h<height-1e-8)cheek(x,h,height,a,b,inward,0x667478);
          }
        }
      }
    }
  }

  use('structure','concrete');
  if(!tunnel){
    front(-half,half,-.04,.08,0,0x576469);
    floor(-half,half,.08,0,FRONT,0x8c9693);
    terrace(FRONT,LOWER_BACK,.08,LOWER_Y,lowerRows);
  }
  connectTiers(LOWER_BACK,LOWER_Y,BALCONY_FRONT,GALLERY,UPPER_FRONT,tunnel);
  terrace(UPPER_FRONT,UPPER_BACK,GALLERY,UPPER_Y,upperRows);
  if(final){
    connectTiers(UPPER_BACK,UPPER_Y,thirdLip,thirdGallery,thirdFront);
    terrace(thirdFront,thirdBack,thirdGallery,thirdTop,thirdRows);
  }
  floor(-half,half,topY,topBack,REAR_WALL,0x939794);
  for(const [x,dir] of ends){
    cheek(x,-.025,.08,0,FRONT,dir,0x657077);
    cheek(x,-.025,LOWER_Y,LOWER_BACK,UPPER_FRONT,dir,0x59666c);
    cheek(x,LOWER_Y,GALLERY,LOWER_WALL,UPPER_FRONT,dir,0x59666c);
    cheek(x,GALLERY-.34,GALLERY+.10,BALCONY_FRONT,BALCONY_FRONT+.095,dir,0x5e6a71);
    cheek(x,GALLERY-.19,GALLERY,BALCONY_FRONT+.095,LOWER_WALL,dir,0x5e6a71);
    if(final){
      cheek(x,-.025,UPPER_Y,UPPER_BACK,thirdFront,dir,0x59666c);
      cheek(x,UPPER_Y,thirdGallery,thirdFront-.58,thirdFront,dir,0x59666c);
      cheek(x,thirdGallery-.34,thirdGallery+.10,thirdLip,thirdLip+.095,dir,0x5e6a71);
      cheek(x,thirdGallery-.19,thirdGallery,thirdLip+.095,thirdFront-.58,dir,0x5e6a71);
    }
    cheek(x,-.025,topY,topBack,OUTER,dir,0x576268);
    cheek(x,topY,wallTop,REAR_WALL,OUTER,dir,0x46525b);
  }
  // The outer cladding closes the stadium from beyond the stands.
  front(half,-half,-.025,wallTop,OUTER,0x43515b);
  floor(-half,half,wallTop,REAR_WALL,OUTER,0x61717a);

  const rows=[];
  for(const [d,e,y,h,count] of tiers){
    if(tunnel&&d===FRONT)continue;
    for(let i=0;i<count;i++){
      const depth=d+(i+.73)*(e-d)/count;
      for(const [l,r] of banks)rows.push({depth,height:y+(i+1)*(h-y)/count,index:i,
        left:curve?curve.across(l,depth):l,right:curve?curve.across(r,depth):r});
    }
  }
  const seatPoint=curve?curve.metric:point;
  if(blueSide){
    for(const side of [-1,1])buildGrandstandSeats(builder,seatPoint,side===blueSide?'blue':'red',
      rows.filter(row=>Math.sign(row.left)===side));
  }else buildGrandstandSeats(builder,seatPoint,color,rows);

  // Recesses have real reveals, tinted jambs and a shaded back wall.
  // Their warm lamps and local pools are baked into the same opaque draw.
  function portalWall(l,r,y,h,d,e){
    const mid=(l+r)/2,opening=Math.min(.91,(r-l)*.23),s=mid-opening,t=mid+opening;
    const lintel=Math.min(y+2.10,h-.14);
    // Sample a honey-coloured pool into each reveal, door and surrounding
    // concrete. Falloff in both axes keeps unlit bays visibly cooler.
    function lit(u,v,z,base,brightness=1){
      const dx=(u-mid)/1.62,dy=(v-(lintel-.22))/1.3;
      const pool=brightness*Math.exp(-dx*dx-dy*dy)*Math.max(.32,1-(z-d)*.75);
      const p=vertex(u,v,z,.80+.20*pool,.09+.49*pool);
      p.push(blendColour(base,0xe9ba77,Math.min(.92,pool*.94)));
      return p;
    }
    const panel=(a,b,low,high,z,c,power)=>{
      const nx=Math.max(1,Math.ceil((b-a)/.76)),ny=Math.max(1,Math.ceil((high-low)/.73));
      for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
        const u=a+(b-a)*i/nx,w=a+(b-a)*(i+1)/nx;
        const v=low+(high-low)*j/ny,k=low+(high-low)*(j+1)/ny;
        face(lit(u,v,z,c,power),lit(u,k,z,c,power),lit(w,k,z,c,power),lit(w,v,z,c,power),c);
      }
    };
    use('structure','concrete');
    // The proud pier replaces its strip of wall, including the two returns.
    const pierL=l+.025,pierR=l+.18,proud=d-(y===UPPER_Y?.022:.14);
    panel(l,pierL,y,h,d,0x35434c,.82);panel(pierR,s,y,h,d,0x35434c,.82);
    panel(pierL,pierR,y,h,proud,0x566268,.82);
    cheek(pierL,y,h,proud,d,-1,0x566268);cheek(pierR,y,h,proud,d,1,0x566268);
    if(y===UPPER_Y)floor(pierL,pierR,h,proud,d,0x61717a);
    panel(t,r,y,h,d,0x35434c,.82);
    panel(s,t,lintel,h,d,0x47535a,.91);
    face(lit(s,y,d,0x515354),lit(s,lintel,d,0x515354),lit(s,lintel,e,0x515354),lit(s,y,e,0x515354),0x586165);
    face(lit(t,y,e,0x515354),lit(t,lintel,e,0x515354),lit(t,lintel,d,0x515354),lit(t,y,d,0x515354),0x586165);
    floor(s,t,y,d,e,0x70685a);
    // Jambs, meeting stile, door leaves and push bars partition a single
    // back plane. The recess threshold starts where the gallery floor ends.
    const bottom=y+.035,head=lintel-.09;
    panel(s,t,y,bottom,e,0x45473c,.70);panel(s,t,head,lintel,e,0x45473c,.70);
    for(const [a,b] of [[s,s+.10],[mid-.016,mid+.016],[t-.10,t]])
      panel(a,b,bottom,head,e,0x45473c,.70);
    for(const [a,b] of [[s+.10,mid-.016],[mid+.016,t-.10]]){
      const u=(a+b)*.5,barL=u-.18,barR=u+.18,low=y+.95,high=low+.028;
      use('metal','paint');
      panel(a,b,bottom,low,e,0x343a38,.76);panel(a,b,high,head,e,0x343a38,.76);
      panel(a,barL,low,high,e,0x343a38,.76);panel(barR,b,low,high,e,0x343a38,.76);
      use('metal','metal');
      const depth=e-.052;
      front(barL,barR,low,high,depth,0xa5997c,.30);
      floor(barL,barR,high,depth,e,0xac9f81);floor(barR,barL,low,depth,e,0x726e61);
      cheek(barL,low,high,depth,e,-1,0x8e8772);cheek(barR,low,high,depth,e,1,0x8e8772);
    }
    // Recessed luminaire, built into an opening in the soffit.
    const w=opening*.34,a=mid-w-.05,b=mid+w+.05,z=d+.12,low=lintel-.11;
    use('structure','concrete');
    floor(a,s,lintel,d,e,0x827257);floor(t,b,lintel,d,e,0x827257);floor(b,a,lintel,z,e,0x827257);
    use('metal','metal');
    const fixture=builder.beginFixture?.();
    front(a,b,low,low+.017,d,0x555752);front(a,b,lintel-.035,lintel,d,0x555752);
    front(a,mid-w,low+.017,lintel-.035,d,0x555752);front(mid+w,b,low+.017,lintel-.035,d,0x555752);
    front(b,a,low,lintel,z,0x555752);floor(b,a,low,d,z,0x555752);
    cheek(a,low,lintel,d,z,-1,0x555752);cheek(b,low,lintel,d,z,1,0x555752);
    use('metal','none');
    front(mid-w,mid+w,low+.017,lintel-.035,d,0xffdf9e,1);
    builder.endFixture?.(fixture,'metal','lamp');
  }
  function windows(l,r,base,top,d){
    if(!curve){buildGalleryWindows(builder,point,l,r,base,top,d,{plainGlass:final});return;}
    // Sample the real width at the glass. The shallow window reveals still
    // meet the sides of each tapered bay, including the last mullion.
    const left=curve.across(l,d),right=curve.across(r,d),scale=(r-l)/(right-left);
    const panePoint=(u,y,depth)=>point(l+(u-left)*scale,y,depth);
    buildGalleryWindows(builder,panePoint,left,right,base,top,d,{plainGlass:final});
  }
  if(arena){
    if(!tunnel)for(const [l,r] of banks)windows(l,r,LOWER_Y,GALLERY-.19,LOWER_WALL);
    if(final){
      for(const [l,r] of banks)windows(l,r,UPPER_Y,thirdGallery-.19,thirdFront-.58);
      // The top seats back onto the metal-lined rear wall under the roof.
      use('structure','metal');front(-half,half,topY,wallTop,REAR_WALL,0x445661);
    }else buildGalleryWindows(builder,point,-half,half,UPPER_Y,wallTop,REAR_WALL);
  }else{
    for(const [l,r] of banks)portalWall(l,r,LOWER_Y,GALLERY-.19,LOWER_WALL,UPPER_FRONT-.025);
    // One upper entrance serves both seating blocks from the central aisle.
    portalWall(-half,half,UPPER_Y,wallTop,REAR_WALL,REAR+.045);
  }

  // Balcony balustrade wraps the stairwell with a clear opening where the
  // stair arrives. Pitchside rails likewise terminate beside the aisle.
  use('metal','metal');
  function post(x,y,h,d,radius=.027){
    const l=x-radius,r=x+radius,a=d-.027,b=d+.027;
    front(l,r,y,h,a,0x828f90);front(r,l,y,h,b,0x828f90);
    cheek(l,y,h,a,b,-1,0x828f90);cheek(r,y,h,a,b,1,0x828f90);
    floor(l,r,h,a,b,0x98a3a1);
  }
  function rail(l,r,y,d,high){
    const length=curve?curve.across(r,d)-curve.across(l,d):r-l;
    const n=Math.max(1,Math.ceil(length/2.0)),radius=.027*((r-l)/length);
    const posts=[];
    for(let i=0;i<=n;i++){
      const x=l+radius+(r-l-2*radius)*i/n;posts.push(x);post(x,y,y+high+.041,d,radius);
    }
    // Terminate each bar against its post instead of overlapping its skin.
    for(let i=0;i<n;i++)for(const dy of [.27,high*.67,high]){
      const a=posts[i]+radius,b=posts[i+1]-radius,low=y+dy-.022,h=y+dy+.022;
      const first=builder.beginFixture?.();
      front(a,b,low,h,d-.022,0x9aa8a6);front(b,a,low,h,d+.022,0x9aa8a6);
      floor(a,b,h,d-.022,d+.022,0x9aa8a6);floor(b,a,low,d-.022,d+.022,0x8c9a98);
      builder.endFixture?.(first,'metal','rail');
    }
  }
  function galleryRails(lip,height,next,bridge=false){
    for(const [l,r] of (bridge?[[-half,half]]:banks)){
      if(lip===BALCONY_FRONT&&!bridge)rail(l+.04,r-.04,.08,.105,.76);
      rail(l+.04,r-.04,height+.10,lip+.06,.84);
    }
    if(bridge)return;
    for(const s of [-1,1]){
      const x=s*(AISLE+.067),e=next-(final?.92:.49),d=lip+.06;
      const supports=[d,(d+e)/2,e],base=height+.10;
      // The front end shares the existing corner post. Both rails meet it at
      // the same elevation as the corresponding transverse rails.
      for(const z of supports.slice(1))post(x,height,base+.881,z);
      for(let i=0;i<2;i++)for(const dy of [.84*.67,.84]){
        const a=supports[i]+.027,b=supports[i+1]-.027,y=base+dy-.022,h=base+dy+.022;
        const first=builder.beginFixture?.();
        cheek(x-.022,y,h,a,b,-1,0x9aa8a6);cheek(x+.022,y,h,a,b,1,0x9aa8a6);
        floor(x-.022,x+.022,h,a,b,0x9aa8a6);floor(x+.022,x-.022,y,a,b,0x8c9a98);
        builder.endFixture?.(first,'metal','rail');
      }
    }
  }
  galleryRails(BALCONY_FRONT,GALLERY,UPPER_FRONT,tunnel);
  if(final)galleryRails(thirdLip,thirdGallery,thirdFront);
}
