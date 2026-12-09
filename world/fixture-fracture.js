import {FT} from '../../vendor/three.js';
import {fractureFrame,splitShell,releaseSeam,readShell} from './seat-fracture.js';

// Normal contact speed in metres per second. A glancing strike and a direct
// strike at the same shot speed put very different loads on a mounting.
const timber=[18,29,46],tube=[32,52,76],panel=[25,41,62],fabric=[19,34,56];
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function fixtureStage(range,previous,speed){
  if(!(speed>0)||previous==='detach')return null;
  if(range.fixture==='lamp'){
    const bank=range.end-range.first>90,crack=bank?18:14,detach=bank?54:39;
    if(speed>=detach||(previous&&speed>=detach*.84))return 'detach';
    return !previous&&speed>=crack?'crack':null;
  }
  const [dent,breakAt,release]=range.kind==='wood'?timber:
    range.fixture==='mesh'?fabric:range.fixture==='board'?panel:tube;
  if(speed>=release||(previous==='break'&&speed>=release*.77))return 'detach';
  if(previous!=='break'&&(speed>=breakAt||(previous==='crack'&&speed>=breakAt*.78)))return 'break';
  return !previous&&speed>=dent?'crack':null;
}

const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const vec=v=>new FT.Vector3().fromArray(v);
const centerOf=verts=>verts.reduce((c,v)=>c.add(vec(v)),new FT.Vector3()).multiplyScalar(1/verts.length);
function positioned(src,x,y,z){const v=src.slice();v[0]=x;v[1]=y;v[2]=z;return v;}
function triangles(poly,out){for(let j=1;j+1<poly.length;j++)out.push(poly[0],poly[j],poly[j+1]);}

// Add bend stations only to the struck rail. Keeping both sides of each cut
// shares the interpolated grain and colour at their common edge.
function splitAt(poly,axis,at){
  const near=[],far=[];let a=poly.at(-1),da=dot(a,axis)-at;
  for(const b of poly){
    const db=dot(b,axis)-at;
    if(da*db<0){const v=mix(a,b,da/(da-db));near.push(v);far.push(v);}
    if(db<=0)near.push(b);if(db>=0)far.push(b);
    a=b;da=db;
  }
  return [near,far];
}
function steelShape(shell,frame,velocity,stage,isBoard){
  const axis=frame.across,normal=velocity.clone(),along=vec(axis);
  normal.addScaledVector(along,-normal.dot(along));
  if(normal.lengthSq()<1e-6)normal.set(-axis[2],0,axis[0]);
  normal.normalize();
  let low=Infinity,high=-Infinity,base=Infinity,top=-Infinity;
  for(const v of shell){const d=dot(v,axis);low=Math.min(low,d);high=Math.max(high,d);base=Math.min(base,v[1]);top=Math.max(top,v[1]);}
  const span=Math.max(.001,high-low),peak=clamp((dot(frame.point,axis)-low)/span,.16,.84);
  const looseRight=peak>=.5,tear=stage!=='crack';
  const stations=[peak*.5,peak,(peak+1)*.5].map(t=>low+t*span);
  const bent=[];
  function deform(v){
    const u=clamp((dot(v,axis)-low)/span,0,1);
    const lever=looseRight?u:1-u;
    const ry=Math.abs(v[1]-frame.point[1])/Math.max(.15,top-base);
    const dent=Math.min(.23,span*.08)*(isBoard?Math.max(.3,1-.75*ry):1);
    const bow=clamp(u<peak?u/peak:(1-u)/(1-peak),0,1);
    const displacement=dent*bow+(tear?lever*lever*Math.min(.7,span*.18):0);
    const clearance=isBoard?Math.max(0,base-.023):Infinity;
    const drop=tear?Math.min(.48,span*.14,clearance)*lever*lever:0;
    // Let the loose end rotate toward the other post as the fastening fails.
    const retract=tear?(looseRight?-1:1)*lever*lever*Math.min(.15,span*.038):0;
    const height=v[1]+normal.y*displacement-drop;
    return positioned(v,v[0]+normal.x*displacement+axis[0]*retract,
      isBoard?Math.max(.018,height):height,v[2]+normal.z*displacement+axis[2]*retract);
  }
  for(let i=0;i<shell.length;i+=3){
    let tail=shell.slice(i,i+3);
    for(const cut of stations){
      if(!tail.length)break;
      const [left,right]=splitAt(tail,axis,cut);
      if(left.length>2)triangles(left.map(deform),bent);tail=right;
    }
    if(tail.length>2)triangles(tail.map(deform),bent);
  }
  return bent;
}

// Original wire bays share their post vertices. Derive a small independent
// patch with the original repeating UVs, keeping neighbouring bays intact.
function wireShape(geometry,ids,point,velocity,stage){
  const {position,uv,lightWeights}=geometry.attributes;
  function corner(id){
    return [position.getX(id),position.getY(id),position.getZ(id),1,1,1,1,
      lightWeights.getX(id),lightWeights.getY(id),lightWeights.getZ(id),lightWeights.getW(id),
      uv.getX(id),uv.getY(id),0,0,0];
  }
  const a=corner(ids[0]),b=corner(ids[1]),d=corner(ids[5]);
  const axis=vec(b).sub(vec(a)),span=axis.length(),height=d[1]-a[1];axis.normalize();
  const normal=new FT.Vector3(-axis.z,0,axis.x);
  if(normal.dot(velocity)<0)normal.negate();
  const hitU=clamp(point.clone().sub(vec(a)).dot(axis)/span,.16,.84);
  const hitV=clamp((point.y-a[1])/height,.18,.82);
  const tear=stage!=='crack',hangsFromTop=hitV<.5;
  const end=hangsFromTop?0:1,tip=clamp(hitV+(hangsFromTop?.49:-.49),.13,.87);
  const cols=[0,hitU*.51,hitU*.86,hitU,hitU+(1-hitU)*.14,hitU+(1-hitU)*.49,1];
  const rows=[0,tip*.30,tip*.66,tip,tip+(1-tip)*.31,tip+(1-tip)*.62,1];
  function vertex(u,v,side){
    const base=mix(a,b,u);
    base[1]=a[1]+v*height;base[12]=a[12]+v*(d[12]-a[12]);
    const pin=4*u*(1-u),bend=(1-Math.abs(u-hitU))*(1-Math.min(1,Math.abs(v-hitV)));
    let push=pin*bend*(tear?.32:.21),shift=0,drop=0;
    if(tear){
      const open=Math.sqrt(clamp((v-tip)/(end-tip),0,1));
      const around=u<=hitU?u/hitU:(1-u)/(1-hitU);
      const fold=around*around*open;
      const kink=Math.abs(Math.sin(v*height/.22*Math.PI));
      shift=side*fold*Math.min(.69,span*.21)*(.82+.18*kink);
      push+=(side===1?.58:.25)*fold;
      drop=fold*(hangsFromTop?Math.min(.04,a[1]):.38);
    }
    return positioned(base,base[0]+normal.x*push+axis.x*shift,
      base[1]-drop,base[2]+normal.z*push+axis.z*shift);
  }
  const shell=[];
  for(let x=0;x<cols.length-1;x++)for(let y=0;y<rows.length-1;y++){
    const side=x<3?-1:1,u=cols[x],r=cols[x+1],v=rows[y],t=rows[y+1];
    triangles([vertex(u,v,side),vertex(r,v,side),vertex(r,t,side),vertex(u,t,side)],shell);
  }
  return shell;
}

// The back plate remains behind the broken lens. Triangular slivers stop
// short of the contact point and expose its recessed, unlit interior.
function brokenLamp(shell,point,velocity){
  const out=[],tri=new FT.Triangle(),nearest=new FT.Vector3();
  let best=Infinity,face=null;
  for(let i=0;i<shell.length;i+=3){
    const [a,b,c]=shell.slice(i,i+3);if(Math.min(a[6],b[6],c[6])>.85)continue;
    tri.a.fromArray(a);tri.b.fromArray(b);tri.c.fromArray(c);tri.closestPointToPoint(point,nearest);
    const d=nearest.distanceToSquared(point);
    if(d<best){best=d;face={i,hit:nearest.clone()};}
  }
  const glass=v=>{
    const g=v.slice();g[3]=.095;g[4]=.13;g[5]=.14;g[6]=1;return g;
  };
  let start=face?.i??-1,count=3;
  // Both triangles emitted by a quad share its first and diagonal vertices.
  if(start>=3&&shell[start-3]===shell[start]&&shell[start-1]===shell[start+1])start-=3;
  if(start>=0&&shell[start]===shell[start+3]&&shell[start+2]===shell[start+4])count=6;
  for(let i=0;i<shell.length;i++){
    if(start>=0&&i>=start&&i<start+count)continue;
    const v=shell[i];out.push(v[6]<.85?glass(v):v);
  }
  if(!face)return out;
  const rim=[shell[start],shell[start+1],shell[start+2]];
  if(count===6)rim.push(shell[start+5]);
  const center=face.hit.lerp(centerOf(rim),.30);
  const n=vec(rim[1]).sub(vec(rim[0])).cross(vec(rim[2]).sub(vec(rim[0]))).normalize();
  if(n.dot(velocity)>0)n.negate();
  const impact=positioned(glass(rim[0]),center.x,center.y,center.z);
  const edge=[];
  for(let i=0;i<rim.length;i++){edge.push(glass(rim[i]),glass(mix(rim[i],rim[(i+1)%rim.length],i%2?.43:.61)));}
  triangles(rim.map(src=>{
    const v=positioned(src,src[0]-.019*n.x,src[1]-.019*n.y,src[2]-.019*n.z);
    v[3]=.025;v[4]=.033;v[5]=.037;v[6]=1;return v;
  }),out);
  for(let i=0;i<edge.length;i++){
    const l=edge[i],r=edge[(i+1)%edge.length],amount=i%3===0?.34:.12;
    const left=mix(impact,l,amount),right=mix(impact,r,amount);
    for(const v of [left,right]){const inset=(i%3)*.005;
      v[0]-=n.x*inset;v[1]-=n.y*inset;v[2]-=n.z*inset;
      v[3]*=.60+i%3*.19;v[4]*=.60+i%3*.19;v[5]*=.60+i%3*.19;
    }
    triangles([l,r,right,left],out);
  }
  return out;
}

export function shapeFixture(geometry,range,state,stage,point,velocity,rng,mounted){
  let shell;
  if(mounted){
    shell=mounted;
  }else if(range.fixture==='mesh'){
    shell=wireShape(geometry,state.saved,point,velocity,stage);
  }else{
    shell=readShell(geometry,range.first,range.end,state.saved);
  }
  const frame=state.frame??fractureFrame(shell,point.toArray(),velocity.toArray(),range.kind,rng());
  if(range.kind==='wood'){
    if(range.fixture==='rail'&&!state.frame){
      const grain=frame.lengthways,offset=frame.point.map((v,i)=>v-frame.center[i]);
      const sign=dot(offset,grain)<0?-1:1;
      frame.s=grain.map(v=>v*sign);frame.t=[0,1,0];frame.crossGrain=true;
    }
    state.frame=frame;
    if(state.stage==='break')return {remaining:[],loose:[shell],frame};
    const parts=state.seam?releaseSeam(shell,state.seam):splitShell(shell,frame,'wood',rng,stage==='crack');
    state.seam=parts.seam??null;
    if(stage==='crack')return {remaining:parts.joined,loose:[],frame};
    if(stage==='detach')return {remaining:[],loose:[parts.chunk,parts.remaining],frame};
    let remaining=parts.remaining;
    if(frame.crossGrain){
      // One end is still bolted to a post. Let the broken tip pivot down
      // around that end immediately; the other section is free to tumble.
      const axis=frame.s,left=remaining.reduce((m,v)=>Math.min(m,dot(v,axis)),Infinity);
      const rootY=frame.center[1],rootThick=frame.thickness,tilt=Math.min(.26,Math.max(0,rootY-.18)/
        Math.max(.01,Math.abs(dot(frame.point,axis)-left)));
      const c=Math.cos(tilt),s=Math.sin(tilt),twist=dot(rootThick,velocity.toArray())>=0?1:-1;
      remaining=remaining.map(v=>{
        const along=dot(v,axis)-left,dy=v[1]-rootY;
        const dx=(c-1)*along+s*dy,inward=.035*along*twist;
        return positioned(v,v[0]+axis[0]*dx+rootThick[0]*inward,rootY+c*dy-s*along,
          v[2]+axis[2]*dx+rootThick[2]*inward);
      });
    }
    return {remaining,loose:[parts.chunk],frame};
  }
  if(mounted)return {remaining:[],loose:[shell],frame};
  if(range.fixture==='lamp')shell=brokenLamp(shell,point,velocity);
  else if(range.fixture!=='mesh')shell=steelShape(shell,frame,velocity,stage,range.fixture==='board');
  return stage==='detach'?{remaining:[],loose:[shell],frame}:{remaining:shell,loose:[],frame};
}

export function extinguishHalo(ground,range,bank){
  if(!range.halo)return null;
  const target=range.halo,key=target.join(',');
  let state=bank.get(key);
  if(!state){
    ground.traverse(mesh=>{
      const g=mesh.geometry,position=g?.attributes.position;
      if(state||!g?.attributes.aim||!g.attributes.corner||!g.index)return;
      for(let i=0;i<position.count;i+=4){
        const error=Math.max(Math.abs(position.getX(i)-target[0]),Math.abs(position.getY(i)-target[1]),Math.abs(position.getZ(i)-target[2]));
        if(error>.003)continue;
        const offset=i/4*6,tint=g.attributes.tint;
        state={geometry:g,offset,saved:g.index.array.slice(offset,offset+6),v:i,
          strength:[0,1,2,3].map(j=>tint.getW(i+j)),outages:0,dimmed:false,hidden:false};
        bank.set(key,state);break;
      }
    });
  }
  if(!state)return null;
  state.outages+=range.haloShare??1;
  const remaining=state.outages>1-1e-6?0:1-state.outages,g=state.geometry;
  if(range.haloShare){
    const attr=g.attributes.tint;
    for(let k=0;k<4;k++)attr.setW(state.v+k,state.strength[k]*remaining);
    attr.addUpdateRange(state.v*4,16);attr.needsUpdate=true;state.dimmed=true;
  }
  if(!remaining&&!state.hidden){
    g.index.array.fill(state.saved[0],state.offset,state.offset+6);
    g.index.addUpdateRange(state.offset,6);g.index.needsUpdate=true;state.hidden=true;
  }
  return state;
}

export function restoreHalos(bank){
  for(const s of bank.values()){
    const g=s.geometry;
    if(s.dimmed){
      for(let k=0;k<4;k++)g.attributes.tint.setW(s.v+k,s.strength[k]);
      g.attributes.tint.addUpdateRange(s.v*4,16);g.attributes.tint.needsUpdate=true;
    }
    if(s.hidden){
      g.index.array.set(s.saved,s.offset);g.index.addUpdateRange(s.offset,6);g.index.needsUpdate=true;
    }
  }
  bank.clear();
}
