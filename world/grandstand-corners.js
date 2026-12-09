import {buildGrandstandSeats} from './grandstand-decks.js';
import {grandstandProfile} from './grandstand-profile.js';
import {buildGalleryWindows} from './arena-gallery.js';
import {FB} from '../config.js';

// The two stadiums share the same corner bay width.
export const towerDimensions={width:2.4,height:8.57};

function pierSightlines([cx,,cz]){
  const half=towerDimensions.width/2,goal=-FB.halfLength,post=FB.goalWidth/2;
  return ([x,y,z])=>{
    if(y>towerDimensions.height)return false;
    // Both tiers sit below the pier cap. All sightlines run inwards from
    // this corner, so its horizontal footprint gives the exact blockage.
    function blocked(tx,tz){
      const ax=(cx-half-x)/(tx-x),bx=(cx+half-x)/(tx-x);
      const az=(cz-half-z)/(tz-z),bz=(cz+half-z)/(tz-z);
      return Math.max(0,Math.min(ax,bx),Math.min(az,bz))<Math.min(1,Math.max(ax,bx),Math.max(az,bz));
    }
    if(blocked(-post,goal)&&blocked(post,goal)&&blocked(0,goal+11))return true;
    // A seat can see the goal sideways yet have most of the playable half
    // behind concrete. Sample four depths and five lanes across the pitch.
    let hidden=0;
    for(let tx=-24;tx<=24;tx+=12)for(const tz of [-48,-35,-18,-3])if(blocked(tx,tz))hidden++;
    return hidden>=12;
  };
}

function buildCornerPier(builder,x,z){
  const half=towerDimensions.width/2,top=towerDimensions.height,base=-.055;
  const left=x-half,right=x+half,front=z+half,back=z-half;
  const outline=[[left,front],[right,front],[right,back],[left,back]];
  const concrete=[0x5c6870,.20],wash=[0xa48760,.36];
  const trim=[0x514b43,.22],amber=[0xffcd78,.98];
  builder.surface('structure');
  // The lens, frame and concrete share edges on the actual column face.
  // The vertex colour on the concrete fades the reflected light into the wall.
  function ring(low,high,finish,lower,upper=lower){
    builder.finish(finish);
    for(let i=0;i<4;i++){
      const a=outline[i],b=outline[(i+1)%4],side=i%2===1;
      function vertex([x,z],y,[colour,emission]){
        const bounce=side?.80:1;
        const shade=finish==='none'?1:bounce*(.81+.19*(y-base)/(top-base));
        return [x,y,z,shade,emission,colour];
      }
      builder.quad(vertex(a,low,lower),vertex(b,low,lower),
        vertex(b,high,upper),vertex(a,high,upper),lower[0]);
    }
  }
  let start=base;
  for(const height of [3.35,6.85]){
    ring(start,height-.38,'concrete',concrete);
    ring(height-.38,height-.078,'concrete',concrete,wash);
    ring(height-.078,height-.050,'metal',trim);
    ring(height-.050,height+.050,'none',amber);
    ring(height+.050,height+.078,'metal',trim);
    ring(height+.078,height+.23,'concrete',wash,concrete);
    start=height+.23;
  }
  ring(start,top,'concrete',concrete);
  builder.quad(...outline.map(([x,z])=>[x,top,z,1,.20]),0x6a7579);
}

export function buildGrandstandCorner(builder,{point,width,color,cornerAtRight,arena=false,final=false}){
  const left=-width/2,right=width/2,end=cornerAtRight?left:right;
  const {lowerRows,upperRows,lowerBack,lowerY,gallery,balconyFront,upperFront,upperBack,upperY,
    rear,wallTop,thirdRows,thirdFront,thirdBack,thirdTop,thirdLip,thirdGallery}=grandstandProfile(arena,final);
  const lowerWall=upperFront-.58,topY=final?thirdTop:upperY;
  const set=(surface,finish)=>{builder.surface(surface);builder.finish(finish);};
  const p=(u,y,d,shade=1,fill=.14)=>[...point(u,y,d),shade,fill];
  const q=(a,b,c,d,tint)=>builder.quad(a,b,c,d,tint);
  function wall(l,r,y,h,d,tint,shade=.86,fill=.14){
    q(p(l,y,d,shade,fill),p(l,h,d,1,fill),p(r,h,d,1,fill),p(r,y,d,shade,fill),tint);
  }
  function floor(l,r,y,d,e,tint){
    q(p(l,y,e),p(r,y,e),p(r,y,d),p(l,y,d),tint);
  }
  // The straight edge of this half is fixed. The diagonal seam moves out
  // one metre per metre of depth. Measure seats and the aisle in world space.
  const origin=point(end,0,0),rearward=point(end,0,1),startPoint=point(left,0,0),endPoint=point(right,0,0);
  const ux=(endPoint[0]-startPoint[0])/width,uz=(endPoint[2]-startPoint[2])/width;
  const dx=rearward[0]-origin[0],dz=rearward[2]-origin[2];
  const metric=(u,y,d)=>[origin[0]+u*ux+d*dx,y,origin[2]+u*uz+d*dz];
  const sign=cornerAtRight?1:-1,rows=[];
  // 1.14 m measured parallel to a row leaves an aisle 1.61 m wide
  // perpendicular to the diagonal where the red and blue stands meet.
  const bankEdge=d=>sign*(width+d-1.14);
  const seam=d=>sign*(width+d);
  const fixed=()=>0;
  function treadStrip(from,to,d,e,y,c,shade0=1,shade1=1){
    const sample=(u,z,shade)=>[...metric(u,y,z),shade,.14];
    const a=sample(from(e),e,shade1),b=sample(to(e),e,shade1);
    const f=sample(to(d),d,shade0),g=sample(from(d),d,shade0);
    if(cornerAtRight)q(a,b,f,g,c);else q(g,f,b,a,c);
  }
  function riser(from,to,low,high,d,colour){
    const a=Math.min(from(d),to(d)),b=Math.max(from(d),to(d));
    q(metric(a,low,d),metric(a,high,d),metric(b,high,d),metric(b,low,d),colour);
  }
  function stair(start,finish,bottom,top,count,approach=false){
    const tread=(finish-start)/count,rise=(top-bottom)/count;
    for(let i=0;i<count;i++){
      const d=start+i*tread,m=d+tread/2,e=d+tread,y=bottom+i*rise,h=y+rise;
      const crossAisle=approach&&i<2,inner=crossAisle?fixed:bankEdge;
      if(!crossAisle){
        riser(fixed,bankEdge,y,h,d,0x667277);
        for(const [a,b,s,t] of [[0,.40,1,.97],[.40,.71,.97,.44],[.71,1,.44,.60]])
          treadStrip(fixed,bankEdge,d+a*tread,d+b*tread,h,0x959b98,s,t);
      }
      if(!(approach&&i===0)){
        const depth=d+.73*tread,limit=bankEdge(depth);
        rows.push({depth,height:h,index:i,left:Math.min(0,limit),right:Math.max(0,limit)});
      }
      riser(inner,seam,y,y+rise/2,d,0x879293);
      riser(inner,seam,y+rise/2,h,m,0x879293);
      for(const [a,b,height] of [[d,m,y+rise/2],[m,e,h]]){
        treadStrip(inner,seam,a,a+.045,height,0xd4caae);
        treadStrip(inner,seam,a+.045,b,height,0xa3a5a0);
      }
      // The open base gives either side of the pillar access to the aisle.
      // Its outside neighbour is the last full-height seating riser.
      const edge=crossAisle?fixed:bankEdge,low=y+rise/2;
      const a=metric(edge(d),low,d),b=metric(edge(d),h,d);
      const c=metric(edge(m),h,m),f=metric(edge(m),low,m);
      if(cornerAtRight)q(a,b,c,f,0x737e80);else q(f,c,b,a,0x737e80);
    }
  }

  set('structure','concrete');
  wall(left,right,-.04,.08,0,0x616d74);
  floor(left,right,.08,0,.62,0x899392);
  // The Grandstand splits its entry around a pier. In the arena the
  // diagonal aisle runs straight to the front row between the two banks.
  stair(.62,lowerBack,.08,lowerY,lowerRows,!arena);
  function balcony(back,baseY,fascia,height,next){
    const lip=fascia+.095,wallDepth=next-.58;
    floor(left,right,baseY,back,wallDepth,0x7d8177);
    floor(right,left,height-.19,lip,wallDepth,0x334049);
    wall(left,right,height-.34,height+.10,fascia,0x495760,.86,.24);
    wall(right,left,height-.34,height-.19,lip,0x55616a);
    wall(right,left,height,height+.10,lip,0x55616a);
    floor(left,right,height+.10,fascia,lip,0x829094);
    floor(right,left,height-.34,fascia,lip,0x637177);
    floor(left,right,height,lip,next,0x909795);
  }
  balcony(lowerBack,lowerY,balconyFront,gallery,upperFront);
  stair(upperFront,upperBack,gallery,upperY,upperRows);
  if(final){
    balcony(upperBack,upperY,thirdLip,thirdGallery,thirdFront);
    stair(thirdFront,thirdBack,thirdGallery,thirdTop,thirdRows);
  }
  floor(left,right,topY,final?thirdBack:upperBack,rear-.22,0x939794);
  if(arena){
    // Use real metres along the face rather than stretching one window
    // across the entire expanding width of the corner.
    const galleries=[[lowerY,gallery-.19,lowerWall],
      final?[upperY,thirdGallery-.19,thirdFront-.58]:[upperY,wallTop,rear-.22]];
    for(const [y,h,d] of galleries){
      const span=width+d;
      const cornerPoint=(u,v,z)=>point(u*width/span,v,z);
      buildGalleryWindows(builder,cornerPoint,-span/2,span/2,y,h,d,{plainGlass:final});
    }
    if(final){set('structure','metal');wall(left,right,topY,wallTop,rear-.22,0x445661);}
    set('structure','concrete');
  }else{
    wall(left,right,lowerY,gallery-.19,lowerWall,0x35434d);
    wall(left,right,upperY,wallTop,rear-.22,0x46525c);
  }
  wall(right,left,-.035,wallTop,rear+.065,0x43515b);
  floor(left,right,wallTop,rear-.22,rear+.065,0x61717a);
  const pier=point(cornerAtRight?right:left,0,0);
  buildGrandstandSeats(builder,metric,color,rows,arena?null:pierSightlines(pier));

  // The straight-standing banks and corner balcony share the same gallery lip.
  set('metal','metal');
  function galleryRails(fascia,height){
    const d=fascia+.06,y=height+.10,h=.84;
    const a=point(left,0,d),b=point(right,0,d);
    const length=Math.hypot(b[0]-a[0],b[2]-a[2]),count=Math.ceil(length/1.85);
    const scale=width/length,gauge=.027*scale;
    // At the straight ends the bars reach the face of the neighboring
    // bank's terminal post. At the miter the other half supplies the return.
    const start=cornerAtRight?left-.043*scale:left,finish=cornerAtRight?right:right+.043*scale;
    function bars(l,r){
      for(const dy of [.27,h*.67,h]){
        const low=y+dy-.022,high=y+dy+.022;
        wall(l,r,low,high,d-.022,0x9aa8a6);
        wall(r,l,low,high,d+.022,0x9aa8a6);
        floor(l,r,high,d-.022,d+.022,0x9aa8a6);
        floor(r,l,low,d-.022,d+.022,0x8c9a98);
      }
    }
    let spanStart=start;
    for(let i=0;i<count;i++){
      const u=left+width*(i+.50)/count,l=u-gauge,r=u+gauge,top=y+h+.041;
      bars(spanStart,l);
      wall(l,r,y,top,d-.027,0x828f90);
      wall(r,l,y,top,d+.027,0x828f90);
      q(p(l,y,d+.027),p(l,top,d+.027),p(l,top,d-.027),p(l,y,d-.027),0x828f90);
      q(p(r,y,d-.027),p(r,top,d-.027),p(r,top,d+.027),p(r,y,d+.027),0x828f90);
      floor(l,r,top,d-.027,d+.027,0x98a3a1);
      spanStart=r;
    }
    bars(spanStart,finish);
  }
  galleryRails(balconyFront,gallery);
  if(final)galleryRails(thirdLip,thirdGallery);
  if(cornerAtRight&&!arena){
    const [x,,z]=point(right,0,0);
    buildCornerPier(builder,x,z);
  }
}
