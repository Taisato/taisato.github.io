// The seating cutback, tower cladding and roof bearing use one footprint.
export const towerDimensions={width:2.4,front:.52,back:3.24,height:8.40};

// Each half is a mitred slice of the same square stair tower. The three
// galleries cross the joint at their neighbouring stand's actual floor height.
export function buildGrandstandCorner(builder,{point,width,cornerAtRight}){
  const left=-width/2,right=width/2,end=cornerAtRight?left:right;
  const {front:nose,back,height:top}=towerDimensions,rear=12.96;
  const facade=0x46525c,shadow=0x35434d;
  const set=(surface,finish)=>{builder.surface(surface);builder.finish(finish);};
  const p=(u,y,d,shade=1,fill=.14)=>[...point(u,y,d),shade,fill];
  const q=(a,b,c,d,tint)=>builder.quad(a,b,c,d,tint);
  function wall(l,r,y,h,d,tint,shade=.86,fill=.14){
    q(p(l,y,d,shade,fill),p(l,h,d,1,fill),p(r,h,d,1,fill),p(r,y,d,shade,fill),tint);
  }
  function floor(l,r,y,d,e,tint){
    q(p(l,y,e),p(r,y,e),p(r,y,d),p(l,y,d),tint);
  }
  // Only the cap against the straight seating wing is exposed. The other
  // end meets the matching half across a 45-degree seam with no internal wall.
  function side(y,h,d,e,tint,shade=.86,fill=.14){
    const a=p(end,y,d,shade,fill),b=p(end,h,d,1,fill);
    const c=p(end,h,e,1,fill),f=p(end,y,e,shade,fill);
    if(cornerAtRight)q(f,c,b,a,tint);else q(a,b,c,f,tint);
  }
  set('structure','concrete');
  // Hard plinth, lower passage and a cantilevered gallery to match the
  // adjoining fascia. All three routes remain open through both wing joints.
  floor(left,right,.08,0,nose,0x899392);
  wall(left,right,-.04,.08,0,0x616d74);
  side(-.04,.08,0,nose,0x637079);
  floor(left,right,1.88,back,7.62,0x7d8177);
  side(-.035,1.88,back,7.62,0x626e74);
  wall(left,right,1.88,3.85,7.62,shadow);
  floor(right,left,3.85,4.92,7.62,0x334049);
  wall(left,right,3.70,4.14,4.92,0x495760);
  floor(left,right,4.14,4.92,5.015,0x818e94);
  floor(right,left,3.70,4.92,5.015,0x657077);
  floor(left,right,4.04,5.015,9.25,0x909795);
  side(3.85,4.04,4.92,9.25,0x647078);
  wall(left,right,4.04,5.84,9.25,0x647078);
  floor(left,right,5.84,9.25,rear+.035,0x939794);
  side(4.04,5.84,9.25,12.20,0x657177);
  wall(left,right,5.84,top,rear-.16,facade);
  wall(right,left,-.035,top,rear+.065,0x43515b);
  floor(left,right,top,rear-.16,rear+.065,0x61717a);

  // Tower cladding is broken into stacked cassettes with shallow recessed
  // joints. Flush construction preserves the sharp square corner on both faces.
  set('structure','metal');
  wall(right,left,1.88,top,back,facade);
  const bands=[3.35,6.85],joints=[.40,1.61,2.77,4.67,5.85,7.74];
  const edges=[-.035,top,...joints.flatMap(y=>[y-.009,y+.009]),
    ...bands.flatMap(y=>[y-.72,y-.14,y-.075,y+.028,y+.085])].sort((a,b)=>a-b);
  const palette=[0x3b474f,0x495661,0x46535d,0x46545d,0x48555f,0x46525c];
  for(let i=1;i<edges.length;i++){
    const y=edges[i-1],h=edges[i],mid=(y+h)/2;
    if(bands.some(b=>mid>=b-.14&&mid<b+.085))continue;
    const joint=joints.some(j=>Math.abs(mid-j)<.009);
    const tint=joint?shadow:palette[joints.filter(j=>mid>j).length%palette.length];
    const spill=v=>joint?0:Math.max(...bands.map(b=>Math.max(0,1-Math.abs(v-(b-.14))/.58)));
    const facePoint=(u,v,d)=>{
      const warmth=spill(v),c=k=>Math.round((tint>>k&255)*(1-warmth)+([0x9c,0x81,0x56][(16-k)/8])*warmth);
      return [...p(u,v,d,.89+.1*warmth,.13+.24*warmth),c(16)<<16|c(8)<<8|c(0)];
    };
    q(facePoint(left,y,nose),facePoint(left,h,nose),facePoint(right,h,nose),facePoint(right,y,nose),tint);
    const a=facePoint(end,y,nose),b=facePoint(end,h,nose),c=facePoint(end,h,back),f=facePoint(end,y,back);
    if(cornerAtRight)q(f,c,b,a,tint);else q(a,b,c,f,tint);
  }
  floor(left,right,top,nose,back,0x59666e);
  // Amber fittings wrap the inside right angle. The warm grazes on the
  // cladding are local vertex lighting, with no transparent planes or new lamps.
  for(const height of bands){
    set('metal','metal');
    const front=nose-.055;
    for(const [low,high] of [[-.14,-.075],[.028,.085]]){
      wall(left,right,height+low,height+high,front,0x554d40);
      side(height+low,height+high,front,back,0x554d40);
    }
    floor(left,right,height+.085,front,nose,0x9b8968);
    floor(right,left,height-.14,front,nose,0x493f33);
    set('metal','none');
    wall(left,right,height-.075,height+.028,front,0xffcb70,1,.97);
    side(height-.075,height+.028,front,back,0xffcb70,1,.94);
  }
  // Balustrades across the open balcony and wider upper walkway, away from
  // the lower route running beneath them. Neither gallery has a crossbar.
  set('metal','metal');
  for(const [d,y,h] of [[4.985,4.14,.84],[9.32,5.84,.88]]){
    for(const dy of [.27,h*.67,h]){
      wall(left,right,y+dy-.019,y+dy+.019,d-.019,0x9aa8a6);
      wall(right,left,y+dy-.019,y+dy+.019,d+.019,0x869596);
      floor(left,right,y+dy+.019,d-.019,d+.019,0xa0aeab);
    }
    // At the miter the front edge grows with depth, so space the posts in
    // world metres rather than bunching them near the stand end.
    const a=point(left,0,d),b=point(right,0,d);
    const count=Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/1.85);
    const gauge=.027*width/Math.hypot(b[0]-a[0],b[2]-a[2]);
    for(let i=0;i<count;i++){
      const u=left+width*(i+.50)/count;
      wall(u-gauge,u+gauge,y,y+h,d-.021,0x849294);
      wall(u+gauge,u-gauge,y,y+h,d+.021,0x849294);
    }
  }
}
