import {buildCoveredStand,standDepth} from './covered-stand.js';
import {towerDimensions} from './grandstand-corners.js';
import {grandstandProfile} from './grandstand-profile.js';
import {box} from './pine-facilities.js';

// Each pair is an x/z coordinate at the front of a stand, running from the
// goal end towards the west touchline. Positive depth always faces outwards.
const west=-41.3,end=-59.5,cornerRadius=10.4;
const cx=west+cornerRadius,cz=end+cornerRadius,railOffset=2.6;
const westStand=(z,width)=>[[west,z-width/2],[west,z+width/2]];
const endStand=(x,width)=>[[x+width/2,end],[x-width/2,end]];
function normal(a,b){
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  return [(a[1]-b[1])/length,(b[0]-a[0])/length];
}
function miter(a,b){
  const scale=1/(1+a[0]*b[0]+a[1]*b[1]);
  return [(a[0]+b[0])*scale,(a[1]+b[1])*scale];
}
function stand(a,b,rows,color,before=null,after=null,joins=null){
  const width=Math.hypot(b[0]-a[0],b[1]-a[1]),out=normal(a,b);
  const left=joins?joins[0]:before?miter(normal(before,a),out):out;
  const right=joins?joins[1]:after?miter(out,normal(b,after)):out;
  // Neighbouring wedges land on the same roof/terrace seam at every depth.
  const point=(u,y,d)=>{
    const t=.5+u/width;
    return [a[0]+(b[0]-a[0])*t+(left[0]+(right[0]-left[0])*t)*d,y,
      a[1]+(b[1]-a[1])*t+(left[1]+(right[1]-left[1])*t)*d];
  };
  return {point,width,rows,color,leftEnd:!before,rightEnd:!after,
    a,b,out,mid:[(a[0]+b[0])/2,(a[1]+b[1])/2]};
}

function stands(stage){
  if(stage<6){
    const modules=[stand(...westStand(-34,21.8),4,'blue'),stand(...endStand(0,23.2),4,'red')];
    if(stage===5)modules.push(
      stand(...westStand(-14.8,9.4),3,'blue'),stand(...westStand(-51.5,8.0),3,'blue'),
      stand(...endStand(-23.2,9.6),3,'red'),stand(...endStand(23.4,9.6),3,'red')
    );
    return modules;
  }
  const angle=cornerRadius*Math.SQRT1_2;
  const joints=[[32,end],[16,end],[0,end],[-15.5,end],[cx,end],
    [cx-angle,cz-angle],[west,cz],[west,-35.35],[west,-21.6],[west,-8.0]];
  return joints.slice(1).map((b,i)=>stand(joints[i],b,4,i<5?'red':'blue',joints[i-1],joints[i+2]));
}

export function apron(builder,module,{back=standDepth(module.rows),pitchside=true}={}){
  const {point:p,width:w}=module;
  builder.surface('structure');builder.finish('concrete');
  // Flat outside concourses have the same finish as the cast treads. Cross
  // joints run across each strip; their tops are the actual walkable surface.
  function pave(d0,d1,y0,y1,colour,joints){
    const count=Math.max(1,Math.round(w/joints));
    for(let i=0;i<count;i++){
      const a=-w/2+w*i/count,b=-w/2+w*(i+1)/count;
      const seam=i===count-1?b:b-.021;
      builder.quad(p(a,y1,d1),p(seam,y1,d1),p(seam,y0,d0),p(a,y0,d0),colour);
      if(seam<b)builder.quad(p(seam,y1,d1),p(b,y1,d1),p(b,y0,d0),p(seam,y0,d0),0x52615d);
    }
  }
  if(pitchside)pave(-1.45,.005,.023,.064,0x737b70,2.4);
  pave(back+.015,back+1.12,.041,.018,0x5a655d,2.6);
}

// Mesh rails, removable kickboards and gates are built into the same opaque
// scenery batch. Real openings line up with the aisles and pedestrian apron.
function perimeter(builder,modules){
  const r=cornerRadius-railOffset,k=r*Math.SQRT1_2;
  const route=[[38.7,-11.2],[38.7,-55.0],[36.8,end+railOffset],
    [cx,end+railOffset],[cx-k,cz-k],[west+railOffset,cz],[west+railOffset,-8.0]];
  const serviceGates=[[38.7,-30.8],[29.2,end+railOffset]];
  function facesSeats(x,z){
    return modules.some(({mid,width,out})=>{
      const dx=x-mid[0],dz=z-mid[1],d=dx*out[0]+dz*out[1];
      return d>=-4.1&&d<=-1.0&&Math.abs(dx*out[1]-dz*out[0])<width/2+.12;
    });
  }
  builder.surface('metal');
  for(let i=1;i<route.length;i++){
    const [x,z]=route[i-1],[bx,bz]=route[i],len=Math.hypot(bx-x,bz-z);
    const ux=(bx-x)/len,uz=(bz-z)/len,nx=-uz,nz=ux;
    const at=(u,y,d=0)=>[x+ux*u+nx*d,y,z+uz*u+nz*d];
    const part=(u,y,d,l,h,t,colour)=>box(builder,at(u,y,d),
      [ux*l/2,0,uz*l/2],[0,h/2,0],[nx*t/2,0,nz*t/2],colour);
    const gates=serviceGates.filter(([gx,gz])=>Math.abs((gx-x)*nx+(gz-z)*nz)<.60);
    // At a bend, the barrier can intersect an aisle obliquely. Place the gate
    // on that actual intersection so a player walking straight reaches it.
    for(const {mid:[mx,mz],out} of modules){
      const incidence=out[0]*nx+out[1]*nz;
      if(incidence<.60)continue;
      const d=-((mx-x)*nx+(mz-z)*nz)/incidence;
      if(d<-.45&&d>-6.7)gates.push([mx+out[0]*d,mz+out[1]*d]);
    }
    const openings=gates.map(([gx,gz])=>(gx-x)*ux+(gz-z)*uz)
      .filter(t=>t>.98&&t<len-.98).sort((a,b)=>a-b);
    function run(start,finish,last){
      const count=Math.ceil((finish-start)/3.35);
      if(!count)return;
      const bay=(finish-start)/count;
      for(let j=0;j<=count;j++){
        const u=start+bay*j;
        // The next straight supplies the shared corner post.
        if(j<count||!last||i===route.length-1){
          const gateEnd=(j===0&&start>0)||(j===count&&!last);
          builder.finish('metal');
          part(u,.47,0,gateEnd?.103:.077,.95,.083,0x606f70);
          if(gateEnd)part(u,.96,0,.115,.029,.10,0x91a39f);
        }
        if(j===count)break;
        const mid=u+bay/2,[mx,,mz]=at(mid,0);
        const open=facesSeats(mx,mz);
        builder.finish('metal');
        const top=builder.beginFixture?.();
        part(mid,.875,0,bay,.063,.071,0x768783);
        builder.endFixture?.(top,'metal','rail');
        if(open){
          const middle=builder.beginFixture?.();
          part(mid,.44,0,bay,.045,.045,0x5f7270);
          builder.endFixture?.(middle,'metal','rail');
          builder.finish('concrete');
          part(mid,.072,.012,bay-.065,.151,.146,0x69716b);
        }else{
          builder.finish('paint');
          const colour=[0x697672,0x65746f,0x717e77][(j+i)%3];
          const board=builder.beginFixture?.();
          part(mid,.455,.018,bay-.071,.746,.079,colour);
          if((j+2*i)%5===1)part(mid,.47,-.025,bay-.22,.54,.016,0x929e93);
          builder.endFixture?.(board,'metal','board');
        }
      }
    }
    let start=0;
    for(const entry of openings){run(start,entry-.94,false);start=entry+.94;}
    run(start,len,true);
  }
}

export function buildTerraceLayout(builder,stage,lamps=[]){
  const modules=stands(stage);
  for(const module of modules){
    apron(builder,module);
    buildCoveredStand(builder,{...module,lamps});
  }
  perimeter(builder,modules);
}

// The seating banks stay rectangular. Only the corner galleries and roof
// share a mitre where the two straight wings meet.
const standSide=40.8,standGoalEnd=-59.5,standVoidEnd=-8;

export function grandstandBounds(stage){
  const outerDepth=grandstandProfile(stage>=8,stage===9).rear+.065;
  if(stage===9){
    const bays=finalsWings().flat();
    const outer=bays.map(b=>b.point(-b.width/2,0,outerDepth));
    const last=bays.at(-1);
    outer.push(last.point(last.width/2,0,outerDepth));
    const outerPath=outer.map(([x,,z])=>[x,z]);
    return {frontX:bays[0].a[0],endZ:standVoidEnd,
      outerX:Math.max(...outerPath.map(([x])=>Math.abs(x))),
      backZ:Math.min(...outerPath.map(([,z])=>z)),outerPath};
  }
  return {frontX:standSide,endZ:standVoidEnd,outerX:standSide+outerDepth,backZ:standGoalEnd-outerDepth};
}

// Finish the exposed landings with the same slender steel rails as the balcony.
export function buildGrandstandEndRails(builder,{leftEnd,rightEnd,width,point},arena,final=false){
  if(!leftEnd&&!rightEnd)return;
  const {lowerY,lowerBack,balconyFront,gallery,upperFront,upperBack,upperY,rear}=grandstandProfile(arena);
  const u=(leftEnd?-1:1)*(width/2-.055);
  builder.surface('metal');builder.finish('metal');
  // Open the contact faces where the treads support the posts and where
  // the bars meet them. The painted caps have a small highlight at the top.
  function member(y,h,d,e,r,post){
    const a=point(u-r,y,d),b=point(u+r,y,d),c=point(u+r,h,d),f=point(u-r,h,d);
    const g=point(u-r,y,e),i=point(u+r,y,e),j=point(u+r,h,e),k=point(u-r,h,e);
    builder.quad(f,k,j,c,0x9ca9a6);
    builder.quad(g,k,f,a,0x748584);builder.quad(b,c,j,i,0x7d8d8a);
    if(post){
      builder.quad(a,f,c,b,0x778783);builder.quad(i,j,k,g,0x778783);
    }else builder.quad(i,g,a,b,0x586968);
  }
  const landings=[[lowerY,lowerBack+.05,upperFront-.76],
    [gallery,balconyFront+.14,upperFront-.08],[upperY,upperBack+.05,rear-.31]];
  if(final){
    const top=grandstandProfile(arena,true);
    landings.push([top.thirdGallery,top.thirdLip+.14,top.thirdFront-.08],
      [top.thirdTop,top.thirdBack+.05,top.rear-.31]);
  }
  for(const [floor,start,end] of landings){
    const steps=Math.ceil((end-start)/1.70),radius=.024;
    for(let i=0;i<=steps;i++){
      const depth=start+(end-start)*i/steps;
      member(floor,floor+.96,depth-radius,depth+radius,radius,true);
      if(i)for(const y of [.34,.65,.92])
        member(floor+y-.018,floor+y+.018,depth-(end-start)/steps+radius,depth-radius,.018,false);
    }
  }
}

// Build one half of the horseshoe, then reflect it. The two shoulders are
// matching diagonal bays. A straight radial frame keeps the tunnel walls
// parallel while the neighbouring banks widen toward the upper seats.
function finalsWings(){
  const {lowerRows,upperRows,thirdRows}=grandstandProfile(true,true);
  const rows=lowerRows+upperRows+thirdRows,portalWidth=18;
  const diagonal=portalWidth*.5*Math.SQRT1_2;
  const shoulder=[38.5,-57];
  const sideEnd=[shoulder[0]+diagonal,shoulder[1]+diagonal];
  const goalStart=[shoulder[0]-diagonal,shoulder[1]-diagonal];
  const half=[[43,standVoidEnd]];
  function curve(controlA,controlB,end,knots){
    const start=half.at(-1);
    for(const t of knots){
      const s=1-t;
      half.push(start.map((v,k)=>s*s*s*v+3*s*s*t*controlA[k]+3*s*t*t*controlB[k]+t*t*t*end[k]));
    }
  }
  // Give the terminal bay a longer run: the halfway cut shortens its top row.
  curve([43,-23],[sideEnd[0]+7,sideEnd[1]+7],sideEnd,[.28,.46,.64,.82,1]);
  const sideBays=half.length-1;
  half.push(goalStart);
  curve([goalStart[0]-6,goalStart[1]-6],[11,-70.3],[0,-70.3],[1/3,2/3,1]);
  const joints=[...half,...half.slice(0,-1).reverse().map(([x,z])=>[-x,z])];
  const normals=joints.slice(1).map((b,i)=>normal(joints[i],b));
  const westShoulder=normals.length-1-sideBays;
  const joins=joints.map((_,i)=>{
    // Both terminal walls end exactly at the void cut at every height.
    if(i===0||i===normals.length)return [1/normals[i===0?0:i-1][0],0];
    if(i===sideBays||i===sideBays+1)return normals[sideBays];
    if(i===westShoulder||i===westShoulder+1)return normals[westShoulder];
    return miter(normals[i-1],normals[i]);
  });
  const bays=joints.slice(1).map((b,i)=>{
    const color=i<sideBays||i>westShoulder?'blue':'red';
    const section=stand(joints[i],b,rows,color,joints[i-1],joints[i+2],[joins[i],joins[i+1]]);
    if(i===sideBays)section.blueSide=-1;
    if(i===westShoulder){section.blueSide=1;section.tunnel=true;}
    return section;
  });
  return [bays.slice(0,sideBays),[bays[sideBays]],bays.slice(sideBays+1,westShoulder),
    [bays[westShoulder]],bays.slice(westShoulder+1)];
}

export function grandstandWings(final=false){
  if(final)return finalsWings();
  const side=standSide,endZ=standGoalEnd,tower=towerDimensions.width,endBank=side-tower;
  const sideEnds=[standVoidEnd,-21.8,-35.6,-46,endZ+tower];
  const joints=[...sideEnds.map(z=>[side,z]),[side,endZ],
    [endBank,endZ],[endBank/2,endZ],[0,endZ],[-endBank/2,endZ],[-endBank,endZ],
    [-side,endZ],...sideEnds.slice().reverse().map(z=>[-side,z])];
  const isCorner=([x,z])=>Math.abs(x)===side&&z===endZ;
  const modules=joints.slice(1).map((b,i)=>{
    const a=joints[i],colour=a[1]===b[1]?'red':'blue';
    const section=stand(a,b,10,colour,joints[i-1],joints[i+2]);
    if(isCorner(a)||isCorner(b))section.cornerAtRight=isCorner(b);
    return section;
  });
  const sideBays=sideEnds.length-1,goalStart=sideBays+2,goalEnd=modules.length-goalStart;
  return [modules.slice(0,sideBays),modules.slice(sideBays,goalStart),modules.slice(goalStart,goalEnd),
    modules.slice(goalEnd,goalEnd+2),modules.slice(goalEnd+2)];
}
