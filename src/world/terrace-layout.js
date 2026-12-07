import {buildCoveredStand,standDepth} from './covered-stand.js';
import {towerDimensions} from './grandstand-corners.js';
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
function stand(a,b,rows,color,before=null,after=null){
  const width=Math.hypot(b[0]-a[0],b[1]-a[1]),out=normal(a,b);
  const left=before?miter(normal(before,a),out):out;
  const right=after?miter(out,normal(b,after)):out;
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

export function apron(builder,module,back=standDepth(module.rows)){
  const {point:p,width:w}=module;
  builder.surface('structure');builder.finish('concrete');
  // Flat outside concourses have the same finish as the cast treads. Cross
  // joints run across each strip; their tops are the actual walkable surface.
  function pave(u0,u1,d0,d1,y0,y1,colour,joints){
    const count=Math.max(1,Math.round((u1-u0)/joints));
    for(let i=0;i<count;i++){
      const a=u0+(u1-u0)*i/count,b=u0+(u1-u0)*(i+1)/count;
      const seam=i===count-1?b:b-.021;
      builder.quad(p(a,y1,d1),p(seam,y1,d1),p(seam,y0,d0),p(a,y0,d0),colour);
      if(seam<b)builder.quad(p(seam,y1,d1),p(b,y1,d1),p(b,y0,d0),p(seam,y0,d0),0x52615d);
    }
  }
  pave(-w/2,w/2,-1.45,.005,.023,.064,0x737b70,2.4);
  pave(-w/2,w/2,back+.015,back+1.12,.041,.018,0x5a655d,2.6);
  if(module.cornerAtRight===undefined)pave(-.76,.76,-2.96,-1.45,.012,.023,0x777e70,2.0);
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
        part(mid,.875,0,bay,.063,.071,0x768783);
        if(open){
          part(mid,.44,0,bay,.045,.045,0x5f7270);
          builder.finish('concrete');
          part(mid,.072,.012,bay-.065,.151,.146,0x69716b);
        }else{
          builder.finish('paint');
          const colour=[0x697672,0x65746f,0x717e77][(j+i)%3];
          part(mid,.455,.018,bay-.071,.746,.079,colour);
          if((j+2*i)%5===1)part(mid,.47,-.025,bay-.22,.54,.016,0x929e93);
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

// The seating banks stay rectangular through their full depth. Only the two
// faces of a square corner tower share a mitre, hidden inside the tower.
export function grandstandWings(){
  const side=40.8,endZ=-59.5,tower=towerDimensions.width,endBank=side-tower;
  const sideEnds=[-8,-21.8,-35.6,-46,endZ+tower];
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
