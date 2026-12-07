// Each module follows the mitred front and back edges of the arena.
// In section, the intermediate gallery projects over the lower concourse.
const AISLE=1.125, FRONT=.62, LOWER_BACK=4.72, GALLERY=4.04;
const BALCONY_FRONT=4.92, UPPER_FRONT=8.20, UPPER_BACK=12.20, REAR=12.96;
const LOWER_Y=1.88, UPPER_Y=5.84;
const colours={
  blue:[0x275db6,0x2456a7,0x2a61b9,0x285aaf],
  red:[0xac312e,0xa12e2e,0xb63832,0xad3432]
};

export function buildGrandstandDecks(builder,{width,point,color,leftEnd,rightEnd}){
  const half=width/2, banks=[[-half,-AISLE],[AISLE,half]], ends=[];
  if(leftEnd)ends.push([-half,-1]);
  if(rightEnd)ends.push([half,1]);
  const use=(type,finish)=>{builder.surface(type);builder.finish(finish);};
  const face=(a,b,c,d,colour)=>builder.quad(a,b,c,d,colour);
  const vertex=(x,y,d,shade=1,light=.14)=>{
    const v=point(x,y,d);
    v.push(shade,light);
    return v;
  };
  function floor(l,r,y,d,e,c){
    face(vertex(l,y,e),vertex(r,y,e),vertex(r,y,d),vertex(l,y,d),c);
  }
  const blendColour=(a,b,t)=>{
    const channel=k=>Math.round((a>>k&255)*(1-t)+(b>>k&255)*t);
    return channel(16)<<16|channel(8)<<8|channel(0);
  };
  function front(l,r,y,h,d,c,light=.13){
    face(vertex(l,y,d,.82,light),vertex(l,h,d,1,light),vertex(r,h,d,1,light),vertex(r,y,d,.82,light),c);
  }
  function cheek(x,y,h,d,e,direction,c){
    const a=vertex(x,y,d),b=vertex(x,h,d),f=vertex(x,h,e),g=vertex(x,y,e);
    if(direction>0)face(a,b,f,g,c);else face(g,f,b,a,c);
  }
  function box(l,r,y,h,d,e,c){
    front(l,r,y,h,d,c);front(r,l,y,h,e,c);floor(l,r,h,d,e,c);floor(r,l,y,d,e,c);
    cheek(l,y,h,d,e,-1,c);cheek(r,y,h,d,e,1,c);
  }
  function steps(d,e,y,h,count){
    const z=(e-d)/count,rise=(h-y)/count;
    for(let i=0;i<count;i++){
      const start=d+i*z,finish=d+(i+1)*z,high=y+(i+1)*rise;
      front(-AISLE,AISLE,high-rise,high,start,0x879293);
      floor(-AISLE,AISLE,high,start,start+.045,0xd4caae);
      floor(-AISLE,AISLE,high,start+.045,finish,0xa3a5a0);
    }
  }
  function terrace(d,e,y,h){
    const tread=(e-d)/5,rise=(h-y)/5;
    for(let i=0;i<5;i++){
      const start=d+i*tread,finish=start+tread,high=y+(i+1)*rise;
      for(const [l,r] of banks){
        front(l,r,high-rise,high,start,0x667277);
        const shade=(u,z,s)=>vertex(u,high,z,s,.14);
        for(const [d0,d1,s0,s1] of [[start,start+tread*.40,1,.97],[start+tread*.40,start+tread*.71,.97,.44],[start+tread*.71,finish,.44,.60]]){
          face(shade(l,d1,s1),shade(r,d1,s1),shade(r,d0,s0),shade(l,d0,s0),0x959b98);
        }
      }
      cheek(-AISLE,high-rise,high,start,finish,1,0x727d7e);
      cheek(AISLE,high-rise,high,start,finish,-1,0x727d7e);
      for(const [x,dir] of ends)cheek(x,-.025,high,start,finish,dir,0x58646b);
    }
    steps(d,e,y,h,10);
  }

  use('structure','concrete');
  front(-half,half,-.04,.08,0,0x576469);
  floor(-half,half,.08,0,FRONT,0x8c9693);
  terrace(FRONT,LOWER_BACK,.08,LOWER_Y);
  for(const [l,r] of banks){
    floor(l,r,LOWER_Y,LOWER_BACK,UPPER_FRONT,0x7d8177);
    // Balcony roof soffit and the guard at the lip leave a genuine passage
    // above the last row, with the stairwell open till it meets the gallery.
    floor(r,l,GALLERY-.19,BALCONY_FRONT,UPPER_FRONT,0x334049);
    floor(l,r,GALLERY,BALCONY_FRONT,UPPER_FRONT,0x909795);
    front(l,r,GALLERY-.34,GALLERY+.10,BALCONY_FRONT,0x495760,.24);
    front(r,l,GALLERY-.34,GALLERY-.19,BALCONY_FRONT+.095,0x55616a);
    floor(r,l,GALLERY-.34,BALCONY_FRONT,BALCONY_FRONT+.095,0x637177);
    floor(l,r,GALLERY+.10,BALCONY_FRONT,BALCONY_FRONT+.095,0x829094);
  }
  // The cut between the seating banks gives the access stair enough run
  // to make the intermediate climb using twelve ordinary eighteen-cm rises.
  floor(-AISLE,AISLE,LOWER_Y,LOWER_BACK,LOWER_BACK+.70,0x93968f);
  steps(LOWER_BACK+.70,UPPER_FRONT,LOWER_Y,GALLERY,12);
  for(const x of [-AISLE,AISLE])
    cheek(x,GALLERY-.19,GALLERY,BALCONY_FRONT,UPPER_FRONT,x<0?1:-1,0x667478);
  terrace(UPPER_FRONT,UPPER_BACK,GALLERY,UPPER_Y);
  floor(-half,half,UPPER_Y,UPPER_BACK,REAR,0x939794);
  for(const [x,dir] of ends){
    cheek(x,-.025,.08,0,FRONT,dir,0x657077);
    cheek(x,-.025,LOWER_Y,LOWER_BACK,UPPER_FRONT,dir,0x59666c);
    cheek(x,GALLERY-.19,GALLERY,BALCONY_FRONT,UPPER_FRONT,dir,0x5e6a71);
    cheek(x,-.025,UPPER_Y,UPPER_BACK,REAR,dir,0x576268);
  }
  // The outer cladding closes the stadium from beyond the stands.
  front(half,-half,-.025,8.40,REAR+.065,0x43515b);

  // A dished pan, raked shoulder and dark rear shell read separately even
  // high in the far tier. Continuous metal carriers share each row.
  const rows=[];
  for(const [d,e,y,h] of [[FRONT,LOWER_BACK,.08,LOWER_Y],[UPPER_FRONT,UPPER_BACK,GALLERY,UPPER_Y]]){
    for(let i=0;i<5;i++)
      rows.push({depth:d+(i+.73)*(e-d)/5,height:y+(i+1)*(h-y)/5,index:i});
  }
  function seats(){
    use('structure','paint');
    for(const {depth:d,height:y,index:i} of rows){
      for(const [l,r] of banks){
        const n=Math.max(1,Math.floor((r-l-.16)/.565)),spacing=(r-l-.16)/n;
        // The seating system bolts onto a common dark weathered beam.
        front(l+.12,r-.12,y+.23,y+.31,d-.045,0x4d575b);
        floor(l+.12,r-.12,y+.31,d-.045,d+.035,0x555f60);
        for(let j=0;j<n;j++){
          const x=l+.08+(j+.5)*spacing;
          const base=colours[color][(j+Math.floor(j/3)+i*3)%4];
          const pool=Math.max(0,1-Math.abs(x-(l+r)*.5)*.49)*(i/4);
          const c=blendColour(base,0xdaaa70,pool*.10);
          const pair=(w,dy,dz,shade)=>[
            vertex(x-w,y+dy,d+dz,shade,.18),vertex(x+w,y+dy,d+dz,shade,.18)];
          const [pl,pr]=pair(.220,.380,-.235,.97);
          const [bl,br]=pair(.223,.348,.042,.43);
          const [sl,sr]=pair(.220,.704,.124,.93);
          const [tl,tr]=pair(.167,.770,.145,1);
          const [el,er]=pair(.214,.307,.136,.46);
          face(pl,bl,br,pr,c);face(bl,sl,sr,br,c);face(sl,tl,tr,sr,c);
          face(er,sr,sl,el,c);face(sr,tr,tl,sl,c);face(pl,pr,er,el,c);
          builder.triangle(pr,br,er,c);builder.triangle(br,sr,er,c);
          builder.triangle(pl,el,bl,c);builder.triangle(bl,el,sl,c);
        }
      }
    }
  }
  // The ball still meets each shell. A walking player meets the occupied
  // row at the seat backs, so a boot-sized gap cannot trap their body.
  builder.withWalkSurface(seats,walk=>{
    for(const {depth,height} of rows)for(const [l,r] of banks){
      const y=height,h=y+.775,z=depth+.12;
      walk.quad(point(l+.09,y,z),point(l+.09,h,z),point(r-.09,h,z),point(r-.09,y,z));
    }
  });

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
      const nx=Math.max(2,Math.ceil((b-a)/.76)),ny=3;
      for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
        const u=a+(b-a)*i/nx,w=a+(b-a)*(i+1)/nx;
        const v=low+(high-low)*j/ny,k=low+(high-low)*(j+1)/ny;
        face(lit(u,v,z,c,power),lit(u,k,z,c,power),lit(w,k,z,c,power),lit(w,v,z,c,power),c);
      }
    };
    use('structure','concrete');
    panel(l,s,y,h,d,0x35434c,.82);panel(t,r,y,h,d,0x35434c,.82);
    panel(s,t,lintel,h,d,0x47535a,.91);
    face(lit(s,y,d,0x515354),lit(s,lintel,d,0x515354),lit(s,lintel,e,0x515354),lit(s,y,e,0x515354),0x586165);
    face(lit(t,y,e,0x515354),lit(t,lintel,e,0x515354),lit(t,lintel,d,0x515354),lit(t,y,d,0x515354),0x586165);
    floor(t,s,lintel,d,e,0x827257);floor(s,t,y,d,e,0x70685a);
    panel(s,t,y,lintel,e,0x45473c,.70);
    use('metal','paint');
    panel(s+.10,mid-.016,y+.035,lintel-.09,e-.016,0x343a38,.76);
    panel(mid+.016,t-.10,y+.035,lintel-.09,e-.016,0x343a38,.76);
    for(const a of [-1,1]){
      const u=mid+a*opening*.51;
      front(u-.18,u+.18,y+.95,y+.978,e-.028,0xa5997c,.30);
    }
    // Raised piers break the long horizontal ribbon into structural bays.
    box(l+.025,l+.18,y,h,d-(y===UPPER_Y?.022:.14),d+.005,0x566268);
    // The recess light is set just inside the lintel and faces the pitch.
    const w=opening*.34;
    front(mid-w-.05,mid+w+.05,lintel-.11,lintel+.014,d+.011,0x555752);
    face(vertex(mid-w,lintel-.093,d+.003,1,1),vertex(mid-w,lintel-.035,d-.013,1,1),
      vertex(mid+w,lintel-.035,d-.013,1,1),vertex(mid+w,lintel-.093,d+.003,1,1),0xffdf9e);
  }
  for(const [l,r] of banks)portalWall(l,r,LOWER_Y,GALLERY-.19,UPPER_FRONT-.58,UPPER_FRONT-.025);
  for(const [l,r] of [[-half,0],[0,half]])portalWall(l,r,UPPER_Y,8.40,REAR-.22,REAR+.045);

  // Balcony balustrade wraps the stairwell with a clear opening where the
  // stair arrives. Pitchside rails likewise terminate beside the aisle.
  use('metal','metal');
  function rail(l,r,y,d,high){
    for(const dy of [.27,high*.67,high]){
      box(l,r,y+dy-.024,y+dy+.024,d-.024,d+.024,0x9aa8a6);
    }
    const n=Math.max(1,Math.ceil((r-l)/2.0));
    for(let i=0;i<=n;i++){
      const x=l+.055+(r-l-.11)*i/n;
      box(x-.025,x+.025,y,y+high+.025,d-.026,d+.026,0x828f90);
    }
  }
  for(const [l,r] of banks){
    rail(l+.04,r-.04,.08,.105,.76);
    rail(l+.04,r-.04,GALLERY+.10,BALCONY_FRONT+.06,.84);
  }
  for(const s of [-1,1]){
    const x=s*(AISLE+.055),e=UPPER_FRONT-.49,d=BALCONY_FRONT+.06;
    for(const dy of [.46,.94])box(x-.022,x+.022,GALLERY+dy-.022,GALLERY+dy+.022,d,e,0x9aa8a6);
    for(const z of [d,(d+e)/2,e])box(x-.025,x+.025,GALLERY,GALLERY+.96,z-.025,z+.025,0x828f90);
  }
}
