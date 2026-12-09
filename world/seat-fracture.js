// A fracture is cut out of the triangles of the original seat. The vertex layout
// carries the same colour, baked illumination and grain coordinates as the stand.
import {FT} from '../../vendor/three.js';
import {finishes} from '../render/scenery-materials.js';

export const STRIDE=16;
function vertexViews(buffer){
  const views=new Array(buffer.length/STRIDE);
  for(let i=0;i<views.length;i++)views[i]=buffer.subarray(i*STRIDE,(i+1)*STRIDE);
  return views;
}
export function readMounted({page,start,n}){
  // The range can be recycled as soon as the impact releases it. Copy once
  // to recover the exact shaped shell already displayed on the previous frame.
  return vertexViews(page.data.array.slice(start*STRIDE,(start+n)*STRIDE));
}
export function releaseSeam(mounted,{divide,ligaments}){
  return {
    remaining:mounted.slice(0,divide).concat(vertexViews(ligaments[0])),
    chunk:mounted.slice(divide).concat(vertexViews(ligaments[1]))
  };
}
export function readShell(geometry,first,end,saved=null){
  const attributes=geometry.attributes,index=saved??geometry.index.array,cache=new Map(),triangles=[];
  const channels=[['position',3],['tint',4],['lightWeights',4],['grainUV',2],['finishStyle',2],['bankEdge',1]];
  for(let i=first*3;i<end*3;i++){
    const id=index[saved?i-first*3:i];
    let v=cache.get(id);
    if(!v){
      v=[];
      for(const [name,n] of channels){
        const a=attributes[name],values=a.array;
        const scale=a.normalized?(values instanceof Uint16Array?65535:255):1;
        for(let k=0;k<n;k++)v.push(k<a.itemSize?values[id*a.itemSize+k]/scale:1);
      }
      cache.set(id,v);
    }
    triangles.push(v);
  }
  return triangles;
}
function mix(a,b,t){
  const out=new Array(STRIDE);
  for(let k=0;k<STRIDE;k++)out[k]=a[k]+(b[k]-a[k])*t;
  return out;
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const scale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>scale(a,1/(Math.hypot(...a)||1));
const clamp=(v,l,r)=>Math.max(l,Math.min(r,v));
const triangleNormal=(a,b,c)=>unit(cross(sub(b,a),sub(c,a)));
function tintFracture(v,colour,amount){
  const out=v.slice();
  for(let k=0;k<3;k++)out[3+k]+=(colour[k]-out[3+k])*amount;
  return out;
}
const fractureColours={
  plastic:{core:[.53,.48,.41],lip:[.50,.48,.45]},
  metal:{core:[.49,.53,.53],lip:[.40,.43,.43]},
  wood:{core:[.41,.225,.093],lip:[.51,.31,.14]}
};
function fan(poly,out){
  for(let i=1;i<poly.length-1;i++){
    const a=poly[0],b=poly[i],c=poly[i+1];
    const bx=b[0]-a[0],by=b[1]-a[1],bz=b[2]-a[2],cx=c[0]-a[0],cy=c[1]-a[1],cz=c[2]-a[2];
    const x=by*cz-bz*cy,y=bz*cx-bx*cz,z=bx*cy-by*cx;
    if(x*x+y*y+z*z>1e-17)out.push(a,b,c);
  }
}
function clip(poly,distance,out){
  if(!poly.length)return poly;
  out.length=0;
  let a=poly.at(-1),da=distance(a);
  for(const b of poly){
    const db=distance(b);
    if((da<0)!==(db<0))out.push(mix(a,b,da/(da-db)));
    if(db>=0)out.push(b);
    a=b;da=db;
  }
  return out;
}
// Produce both sides of one cut in their original winding. The two sides
// share the intersection's colour, grain and lighting as well as its position.
function partition(poly,distances,halves){
  const [low,high]=halves;
  low.length=high.length=0;
  let a=poly[poly.length-1],da=distances[poly.length-1];
  for(let i=0;i<poly.length;i++){
    const b=poly[i],db=distances[i];
    const entersLow=(da>0)!==(db>0),entersHigh=(da<0)!==(db<0);
    if(entersLow||entersHigh){
      const vertex=mix(a,b,da/(da-db));
      if(entersLow)low.push(vertex);
      if(entersHigh)high.push(vertex);
    }
    if(db<=0)low.push(b);
    if(db>=0)high.push(b);
    a=b;da=db;
  }
}
function locate(shell,hit,incoming){
  const tri=new FT.Triangle(),query=new FT.Vector3(...hit),near=new FT.Vector3();
  let best=Infinity,normal=[0,1,0],point=hit;
  for(let i=0;i<shell.length;i+=3){
    const [a,b,c]=[shell[i],shell[i+1],shell[i+2]];
    tri.a.fromArray(a);tri.b.fromArray(b);tri.c.fromArray(c);
    tri.closestPointToPoint(query,near);
    const n=triangleNormal(a,b,c);
    const dist=query.distanceToSquared(near)+Math.max(0,dot(n,incoming))*.000003;
    if(dist<best){best=dist;point=near.toArray();normal=n;}
  }
  return {point,normal};
}
export function fractureFrame(shell,point,velocity,kind,seed){
  const unique=new Map();
  for(const v of shell)unique.set(v[0]+','+v[1]+','+v[2],v);
  const vals=Array.from(unique.values());
  const center=scale(vals.reduce((a,v)=>add(a,v),[0,0,0]),1/vals.length);
  const low=Math.min(...vals.map(v=>v[1])),high=Math.max(...vals.map(v=>v[1]));
  const impact=locate(shell,point,unit(velocity));
  let across,lengthways;
  if(kind==='plastic'){
    const top=vals.filter(v=>v[1]>=low+(high-low)*.79);
    const back=scale(top.reduce((a,v)=>add(a,v),[0,0,0]),1/top.length);
    let inward=[back[0]-center[0],0,back[2]-center[2]];
    if(dot(inward,inward)<1e-10)inward=[impact.normal[0],0,impact.normal[2]];
    inward=dot(inward,inward)>1e-10?unit(inward):[0,0,1];
    across=[inward[2],0,-inward[0]];
    lengthways=unit([inward[0]*.63,.90,inward[2]*.63]);
  }else{
    // Get the plank grain from its footprint, even if it is laid on a diagonal.
    let xx=0,xz=0,zz=0;
    for(const v of vals){const x=v[0]-center[0],z=v[2]-center[2];xx+=x*x;xz+=x*z;zz+=z*z;}
    const angle=Math.atan2(2*xz,xx-zz)*.5;
    across=[Math.cos(angle),0,Math.sin(angle)];
    lengthways=[-across[2],0,across[0]];
  }
  if(kind==='wood'){
    // Broad face, narrow edge and end-grain hits all split along the same
    // fibres. Use the dimensions of this board to distinguish pan and back.
    const grain=across,up=[0,1,0],side=lengthways;
    const lateral=vals.map(v=>dot(sub(v,center),side));
    const flat=Math.max(...lateral)-Math.min(...lateral)>high-low;
    const width=flat?side:up,thickness=flat?up:side;
    const offset=sub(impact.point,center);
    const towardEdge=dot(offset,width),towardEnd=dot(offset,grain);
    const chooseSign=value=>Math.abs(value)>1e-5?Math.sign(value):seed>.5?1:-1;
    const s=scale(width,chooseSign(towardEdge)),t=scale(grain,chooseSign(towardEnd));
    const flexNormal=scale(thickness,dot(thickness,velocity)>0?-1:1);
    return {...impact,center,s,t,across:side,lengthways:grain,thickness,flexNormal};
  }
  let sign=Math.sign(dot(sub(impact.point,center),across));
  if(!sign)sign=seed>.5?1:-1;
  const turn=kind==='plastic'?.65+seed*.35:.12+seed*.23;
  const s=unit(add(scale(across,sign),scale(lengthways,turn)));
  const t=unit(add(scale(across,-sign*turn),lengthways));
  return {...impact,center,s,t,across,lengthways};
}

// Close the two fracture faces. In each strip the cut is planar. From the
// ordered contour segments take every solid interval between the front and
// back of the shell. This also handles the bend where the pan meets the back.
function closeCut(segments,t,normal,positive,negative,colours,rng,timber){
  if(segments.length<2)return;
  const deep=cross(t,normal);
  const cuts=new Set();
  for(const seg of segments){cuts.add(Math.round(seg.lo*1e7)/1e7);cuts.add(Math.round(seg.hi*1e7)/1e7);}
  const ts=Array.from(cuts).sort((a,b)=>a-b);
  for(let i=1;i<ts.length;i++){
    const lo=ts[i-1],hi=ts[i],mid=(lo+hi)*.5;
    if(hi-lo<.000008)continue;
    const through=[];
    for(const seg of segments){
      if(seg.lo>=mid||seg.hi<=mid)continue;
      const {a,b}=seg,span=seg.hi-seg.lo,u=(mid-seg.lo)/span;
      const depth=(a[0]+(b[0]-a[0])*u)*deep[0]+(a[1]+(b[1]-a[1])*u)*deep[1]+(a[2]+(b[2]-a[2])*u)*deep[2];
      through.push([mix(a,b,clamp((lo-seg.lo)/span,0,1)),mix(a,b,clamp((hi-seg.lo)/span,0,1)),depth]);
    }
    through.sort((a,b)=>a[2]-b[2]);
    for(let j=1;j<through.length;j+=2){
      const a=through[j-1],b=through[j],colour=colours.core;
      const quad=[a[0],a[1],b[1],b[0]];
      if(dot(triangleNormal(...quad),normal)<0)quad.reverse();
      const shade=timber?.37:.52+.19*rng();
      const face=quad.map(p=>{
        const v=tintFracture(p,colour,shade);
        if(timber){
          v[11]=dot(p,timber.lengthways)*finishes.wood.uScale;
          v[12]=dot(p,timber.thickness)*finishes.wood.vScale;
        }
        return v;
      });
      fan(face,negative);
      fan(face.slice().reverse(),positive);
    }
  }
}
// A loaded board peels a long strip from its nearer edge. Start the tear
// outside the board, run it into the grain, then carry it to the free end.
// One narrow fibre steps across the split; a sawtooth along every band would
// look like a saw cut. A hit near the end sheds a shorter splinter.
function timberProfile(minS,maxS,minT,maxT,hitS,hitT,rng){
  const width=maxS-minS,length=maxT-minT;
  const tip=Math.max(minT+length*.025,hitT-length*(.31+.22*rng()));
  const run=maxT-tip,clear=maxS+width*.025;
  const depth=clamp(maxS-hitS+width*.15,width*.22,width*.58);
  const shoulder=.32+.14*rng(),fiber=.065+.05*rng(),drift=(rng()-.5)*.11;
  const knots=[
    [0,0],[shoulder*.36,.18],[shoulder,.78],[shoulder+.08,.83],
    [.60,.88],[.67,.88+fiber],[.80,.94+fiber],[1,1+drift]
  ];
  return {
    steps:[minT-.0001,...knots.map(([u])=>tip+u*run+(u===1?.0001:0))],
    waves:[clear,...knots.map(([,depthAt])=>clear-(depth+clear-maxS)*depthAt)]
  };
}
export function splitShell(shell,frame,kind,rng,held=false){
  const {center,point,s,t}=frame;
  const project=(v,axis)=>(v[0]-center[0])*axis[0]+(v[1]-center[1])*axis[1]+(v[2]-center[2])*axis[2];
  const sv=v=>project(v,s),tv=v=>project(v,t);
  let minS=Infinity,maxS=-Infinity,minT=Infinity,maxT=-Infinity;
  for(const v of shell){
    minS=Math.min(minS,sv(v));maxS=Math.max(maxS,sv(v));
    minT=Math.min(minT,tv(v));maxT=Math.max(maxT,tv(v));
  }
  // Strike position biases the bite toward the actual side struck. Limit the
  // cut to ensure both the missing chunk and the mounted remnant are readable.
  const extent=maxS-minS,centre=clamp(sv(point)-extent*.025,minS+.26*extent,minS+.77*extent);
  const timber=kind==='wood';
  let steps,waves;
  if(frame.crossGrain){
    // Narrow fence rails snap across the grain. The long, uneven points are
    // fibres pulled out of the opposing half at the impact cross-section.
    const height=maxT-minT,hit=clamp(sv(point),minS+extent*.10,maxS-extent*.10);
    const tooth=Math.min(extent*.12,height*(.86+.44*rng()));
    steps=[minT-.0001,...[.15,.28,.40,.48,.68,.78,.91].map(t=>minT+height*t),maxT+.0001];
    waves=[-.09,.52,.33,-.74,.65,.24,-.53,.36,-.10].map(s=>hit+s*tooth);
  }else if(timber){
    ({steps,waves}=timberProfile(minS,maxS,minT,maxT,sv(point),tv(point),rng));
  }else{
    const bands=10;
    steps=[minT-.0001];waves=[];
    for(let j=1;j<bands;j++)steps.push(minT+((j+(rng()-.5)*.74)/bands)*(maxT-minT));
    steps.push(maxT+.0001);
    const kink=2+Math.floor(rng()*(bands-3));
    let drift=rng()-.5;
    for(let j=0;j<=bands;j++){
      drift=.48*drift+.70*(rng()-.5);
      const notch=j===kink?.052:j===kink+1?-.036:0;
      waves.push(centre+extent*(drift*.096+notch));
    }
  }
  const negative=[],positive=[],coreA=[],coreB=[],lipStress=new Map(),colours=fractureColours[kind];
  const width=timber?.0009:.0031;
  const left=Math.min(...waves)-width,right=Math.max(...waves)+width,faces=[];
  for(let i=0;i<shell.length;i+=3){
    const tri=[shell[i],shell[i+1],shell[i+2]];
    // On a direct break only the cut and its lip change shape. Keep
    // undisturbed faces whole, including their original grain and lighting.
    // A held split flexes around a ligament and still needs its subdivisions.
    if(!held&&tri.every(v=>sv(v)<left)){fan(tri,negative);continue;}
    if(!held&&tri.every(v=>sv(v)>right)){fan(tri,positive);continue;}
    const a=tv(tri[0]),b=tv(tri[1]),c=tv(tri[2]);
    faces.push({tri,lo:Math.min(a,b,c),hi:Math.max(a,b,c)});
  }
  // The clipped faces are immediately triangulated. Reuse their vertex lists
  // across the strips while keeping the resulting skin and cut vertices owned.
  const lowerClip=[],upperClip=[],halves=[[],[]],lipFaces=[[],[]],distances=[];
  for(let j=0;j<steps.length-1;j++){
    const a=steps[j],b=steps[j+1],slope=(waves[j+1]-waves[j])/(b-a);
    const d=v=>sv(v)-waves[j]-slope*(tv(v)-a),segments=[];
    const n=unit(sub(s,scale(t,slope)));
    for(const {tri,lo,hi} of faces){
      if(hi<a||lo>b)continue;
      let poly=lo<a?clip(tri,v=>tv(v)-a,lowerClip):tri;
      if(hi>b)poly=clip(poly,v=>b-tv(v),upperClip);
      if(poly.length<3)continue;
      let min=Infinity,max=-Infinity;
      for(let k=0;k<poly.length;k++){
        const distance=d(poly[k]);distances[k]=distance;
        min=Math.min(min,distance);max=Math.max(max,distance);
      }
      if(max<-width){fan(poly,negative);continue;}
      if(min>width){fan(poly,positive);continue;}
      const pair=[];
      for(let k=0;k<poly.length;k++){
        const l=poly[k],r=poly[(k+1)%poly.length],dl=distances[k],dr=distances[(k+1)%poly.length];
        if((dl<0)!==(dr<0))pair.push(mix(l,r,dl/(dl-dr)));
      }
      if(pair.length>=2){
        if(tv(pair[0])>tv(pair[1]))pair.reverse();
        segments.push({a:pair[0],b:pair[1],lo:tv(pair[0]),hi:tv(pair[1])});
      }
      partition(poly,distances,halves);
      for(let h=0;h<2;h++){
        const side=h?1:-1,out=h?positive:negative,surface=halves[h];
        if(surface.length<3)continue;
        for(let k=0;k<surface.length;k++)distances[k]=side*d(surface[k])-width;
        partition(surface,distances,lipFaces);
        const [lip,intact]=lipFaces;
        fan(intact,out);
        for(const v of lip)lipStress.set(v,(timber?.18:.38)*(1-clamp(side*d(v)/width,0,1)));
        fan(lip,out);
      }
    }
    closeCut(segments,t,n,coreB,coreA,colours,rng,timber?frame:null);
  }
  // The cut grows inwards from the nearer free edge. Stop at a mesh band
  // so both halves still share every edge below the tip of the split.
  let lo=Infinity,hi=-Infinity;
  for(const v of coreA){const u=tv(v);lo=Math.min(lo,u);hi=Math.max(hi,u);}
  if(!Number.isFinite(lo)){lo=minT;hi=maxT;}
  const span=Math.max(.001,hi-lo),opensHigh=timber||tv(point)>=(lo+hi)*.5;
  const ideal=opensHigh?lo+span*.38:hi-span*.38;
  let tip=ideal,error=Infinity;
  for(const u of steps){
    if(u<=lo+.12*span||u>=hi-.12*span)continue;
    if(Math.abs(u-ideal)<error){tip=u;error=Math.abs(u-ideal);}
  }
  const freeEnd=opensHigh?hi:lo;
  const opening=v=>clamp((tv(v)-tip)/(freeEnd-tip||.001),0,1);
  const bend=frame.flexNormal??unit(sub(frame.normal,scale(s,dot(frame.normal,s))));
  const gape=(timber?.005:kind==='metal'?.014:.023)*(.87+.22*rng());
  const curl=(kind==='metal'?.034:timber?.010:.027)*(.85+.30*rng());
  const joined=held?[]:null,seam=held?{divide:0,ligaments:[]}:null;
  function finish(surface,core,side){
    const cache=new Map(),result=[],hidden=[];
    function deform(v){
      let out=cache.get(v);
      if(out)return out;
      const progress=held?opening(v):1;
      const stress=(lipStress.get(v)??0)*progress;
      out=stress?tintFracture(v,colours.lip,stress):v;
      if(held&&progress>0){
        if(out===v)out=v.slice();
        const flex=progress*progress*(3-2*progress);
        const share=timber?(side>0?.94:-.06):(side>0?.76:-.24);
        for(let k=0;k<3;k++)out[k]+=share*flex*(gape*s[k]-curl*bend[k]);
      }
      cache.set(v,out);return out;
    }
    for(let i=0;i<surface.length;i++)result.push(deform(surface[i]));
    if(held)for(const v of result)joined.push(v);
    for(let i=0;i<core.length;i+=3){
      const a=deform(core[i]),b=deform(core[i+1]),c=deform(core[i+2]);
      result.push(a,b,c);
      // Only open sections expose cut walls. The unbroken ligament is still
      // solid: no coplanar caps between adjoining pieces in its collision mesh.
      if(held){
        const open=opening(core[i])>.0001||opening(core[i+1])>.0001||opening(core[i+2])>.0001;
        if(open)joined.push(a,b,c);
        else hidden.push(a,b,c);
      }
    }
    if(held){
      // The visible halves already live in the stationary draw buffer.
      // Only a few faces concealed inside the ligament need separate storage.
      const buffer=new Float32Array(hidden.length*STRIDE);
      for(let j=0;j<hidden.length;j++)buffer.set(hidden[j],j*STRIDE);
      seam.ligaments.push(buffer);
      if(side<0)seam.divide=joined.length;
    }
    return result;
  }
  const remaining=finish(negative,coreA,-1),chunk=finish(positive,coreB,1);
  return {remaining,chunk,joined,seam};
}
