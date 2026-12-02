import { FT } from '../../vendor/three.js';
import { TRAINING_SHAPES } from '../world/training-shapes.js';

const WHITE=[1,1,1], PLAIN=[.014,.988];
const STOCK_HEIGHT=1.89, STOCK_WIDTH=STOCK_HEIGHT*576/1024;
const palette=new Map();
function pigment(hex) {
  if(!palette.has(hex)){const c=new FT.Color(hex);palette.set(hex,[c.r,c.g,c.b]);}
  return palette.get(hex);
}
const edgeKey=(a,b)=>{const s=a.join(','),t=b.join(',');return s<t?s+'|'+t:t+'|'+s;};
const wedge=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function triangles(points) {
  const remaining=points.map((_,i)=>i),out=[];
  while(remaining.length>2){
    let clipped=false;
    for(let i=0;i<remaining.length;i++){
      const a=remaining[(i+remaining.length-1)%remaining.length], b=remaining[i], c=remaining[(i+1)%remaining.length];
      if(wedge(points[a],points[b],points[c])<=0)continue;
      if(remaining.some(j=>j!==a&&j!==b&&j!==c&&Math.min(wedge(points[a],points[b],points[j]),
          wedge(points[b],points[c],points[j]),wedge(points[c],points[a],points[j]))>=0))continue;
      out.push(a,b,c);remaining.splice(i,1);clipped=true;break;
    }
    if(!clipped)throw new Error('Invalid die cut');
  }
  return out;
}

class Surface {
  constructor(){this.positions=[];this.normals=[];this.colors=[];this.uv=[];this.indices=[];}
  vertex(x,y,z,nx,ny,nz,color,uv=PLAIN){
    const index=this.positions.length/3;
    this.positions.push(x,y,z);this.normals.push(nx,ny,nz);this.colors.push(...color);this.uv.push(...uv);
    return index;
  }
  quad(a,b,c,d){this.indices.push(a,b,d,b,c,d);}
}

function cutSheet(g,piece,edges,neighbors,index) {
  const p=piece.polygon,z=piece.z+piece.thickness/2;
  const front=[],back=[];
  for(const [x,y] of p){
    // Sample one continuous sheet across every tear cell. Turn the stock
    // over on the reverse face so both surfaces keep the photo's grain scale.
    front.push(g.vertex(x,y,z,0,0,1,WHITE,[.47+x/STOCK_WIDTH,y/STOCK_HEIGHT]));
    back.push(g.vertex(x,y,-z,0,0,-1,WHITE,[.54-x/STOCK_WIDTH,1-y/STOCK_HEIGHT]));
  }
  const face=triangles(p);
  for(let i=0;i<face.length;i+=3){
    const [a,b,c]=face.slice(i,i+3);
    g.indices.push(front[a],front[b],front[c],back[c],back[b],back[a]);
  }
  // The cut edge shows two face papers and the darker corrugation between.
  for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const nx=(b[1]-a[1])/length,ny=(a[0]-b[0])/length;
    const other=neighbors.get(edgeKey(a,b)).find(n=>n!==index);
    const start=g.indices.length, layers=[[-z,0xd3ae79],[-z+.004,0x765739],[z-.004,0xe0ba80],[z,0xe0ba80]];
    for(let j=0;j<3;j++){
      const [za,col]=layers[j],zb=layers[j+1][0],tint=pigment(col);
      const corner=(pt,zz)=>g.vertex(pt[0],pt[1],zz,nx,ny,0,tint);
      g.quad(corner(a,za),corner(b,za),corner(b,zb),corner(a,zb));
    }
    if(other!==undefined){
      // Only a new tear exposes the fibres along its front lip. An intact
      // sheet shows continuous grain across the cutout.
      const w=.0038+.0016*Math.sin(a[0]*190+a[1]*123);
      const rim=pigment(0xdac095),v=(pt,width)=>g.vertex(pt[0]-nx*width,pt[1]-ny*width,z+.00020,0,0,1,rim);
      g.quad(v(a,0),v(b,0),v(b,w),v(a,w));
      edges.push({start,end:g.indices.length,other});
    }
  }
}

const finish={yellow:0xe9b52b,orange:0xc85336,taped:0xc85336,shoe:0x303736,weight:0x343b3a,
  fold:0xa27d4f,dowel:0xb59770,band:0x626963,cream:0xe8e5ce};
function tubing(g,points,radius,style,sides=12){
  const rings=[],t=new FT.Vector3(),u=new FT.Vector3(),v=new FT.Vector3(),n=new FT.Vector3();
  const color=pigment(finish[style]),endColor=pigment(style==='weight'||style==='shoe'?0x252a29:style==='fold'||style==='dowel'?0x987650:0x9b9e8d);
  for(let i=0;i<points.length;i++){
    const p=points[i],left=points[i-1]||p,right=points[i+1]||p,ring=[];
    t.set(right[0]-left[0],right[1]-left[1],right[2]-left[2]).normalize();
    u.set(0,0,1);if(Math.abs(t.z)>.92)u.set(1,0,0);
    u.addScaledVector(t,-t.dot(u)).normalize();v.crossVectors(t,u);
    for(let k=0;k<sides;k++){
      const a=2*Math.PI*k/sides;
      n.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a));
      ring.push(g.vertex(p[0]+radius*n.x,p[1]+radius*n.y,p[2]+radius*n.z,n.x,n.y,n.z,color));
    }
    if(i){
      const old=rings[i-1];
      for(let k=0;k<sides;k++){const next=(k+1)%sides;g.quad(old[k],old[next],ring[next],ring[k]);}
    }
    rings.push(ring);
    if(i===0||i===points.length-1){
      const dir=i===0?-1:1,cap=[];
      for(const source of ring){
        const k=source*3;
        cap.push(g.vertex(g.positions[k],g.positions[k+1],g.positions[k+2],t.x*dir,t.y*dir,t.z*dir,endColor));
      }
      for(let k=1;k+1<sides;k++)g.indices.push(cap[0],cap[dir<0?k+1:k],cap[dir<0?k:k+1]);
    }
  }
}
function weightedShoe(g,p){
  const x=p.center[0],navy=pigment(0x333a39),edge=pigment(0x46504a),top=pigment(0x424945);
  const profile=[[.066,.148,.003],[.075,.165,.016],[.074,.159,.059],[.056,.129,.090]],loops=[];
  for(const [w,l,y] of profile){
    const bevel=.023;
    loops.push([[-w+bevel,-l],[w-bevel,-l],[w,-l+bevel],[w,l-bevel],
      [w-bevel,l],[-w+bevel,l],[-w,l-bevel],[-w,-l+bevel]].map(([dx,z])=>[x+dx,y,z]));
  }
  const a=new FT.Vector3(),b=new FT.Vector3(),origin=new FT.Vector3(),normal=new FT.Vector3();
  for(let n=0;n<3;n++)for(let i=0;i<8;i++){
    const j=(i+1)%8,lower=loops[n],upper=loops[n+1];
    origin.fromArray(lower[i]);
    normal.crossVectors(a.fromArray(upper[i]).sub(origin),b.fromArray(lower[j]).sub(origin)).normalize();
    const v=pt=>g.vertex(...pt,normal.x,normal.y,normal.z,n===2?edge:navy);
    g.quad(v(lower[i]),v(upper[i]),v(upper[j]),v(lower[j]));
  }
  for(const [ring,ny] of [[loops[3],1],[loops[0],-1]]){
    const cap=ring.map(pt=>g.vertex(...pt,0,ny,0,top));
    for(let i=1;i<cap.length-1;i++)g.indices.push(cap[0],cap[ny>0?i+1:i],cap[ny>0?i:i+1]);
  }
  for(const z of [-.088,.088])tubing(g,[[x,.09,z],[x,.097,z]],.013,'band',6);
}
function makeHardware(g,p){
  if(p.finish==='weight'){weightedShoe(g,p);return;}
  const chain=[p.segments[0].a,...p.segments.map(s=>s.b)],r=p.segments[0].radius;
  tubing(g,chain,r,p.finish,p.finish==='fold'?5:12);
  if(p.finish==='shoe'){
    const [a,b]=chain;
    for(const z of [a[2]+.025,b[2]-.03])tubing(g,[[a[0],a[1],z],[a[0],a[1],z+.009]],r+.0025,'shoe');
  }else if(p.finish==='yellow'&&chain[0][1]<.10){
    const x=chain[0][0];
    tubing(g,[[x,.073,0],[x,.129,0]],r+.006,'band');
    tubing(g,[[x,.134,0],[x,.143,0]],r+.0015,'yellow');
  }else if(p.finish==='taped'){
    for(const x of [-.365,-.301,.255,.319])tubing(g,[[x,.407,0],[x+.043,.407,0]],r+.0012,'cream');
  }
}

function makeTemplate(kind){
  const pieces=TRAINING_SHAPES[kind].pieces,g=new Surface(),neighbors=new Map(),parts=[];
  for(let j=0;j<pieces.length;j++){
    const p=pieces[j].polygon;if(!p)continue;
    for(let i=0;i<p.length;i++){
      const key=edgeKey(p[i],p[(i+1)%p.length]);
      if(!neighbors.has(key))neighbors.set(key,[]);
      neighbors.get(key).push(j);
    }
  }
  for(let j=0;j<pieces.length;j++){
    const piece=pieces[j],part={start:g.indices.length,vert:g.positions.length/3,edges:[]};
    if(piece.polygon)cutSheet(g,piece,part.edges,neighbors,j);else makeHardware(g,piece);
    part.end=g.indices.length;part.last=g.positions.length/3;
    if(piece.segments){
      part.bendAcross=piece.maxY-piece.minY<=.035;
      const xs=piece.segments.flatMap(s=>[s.a[0],s.b[0]]);
      part.bendStart=part.bendAcross?Math.min(...xs):piece.minY;
      part.bendSpan=(part.bendAcross?Math.max(...xs):piece.maxY)-part.bendStart||1;
    }
    part.radius=0;
    for(let i=part.vert*3;i<part.last*3;i+=3)part.radius=Math.max(part.radius,Math.hypot(
      g.positions[i]-piece.center[0],g.positions[i+1]-piece.center[1],g.positions[i+2]-piece.center[2]));
    parts.push(part);
  }
  return {parts,positions:new Float32Array(g.positions),normals:new Float32Array(g.normals),
    color:new FT.BufferAttribute(new Float32Array(g.colors),3),uv:new FT.BufferAttribute(new Float32Array(g.uv),2),
    indices:new Uint16Array(g.indices)};
}

// Ranges may survive a culled frame. Union repeat edits to the same chip so
// the GPU receives each dirty span once when either eye next sees the mesh.
function uploadPart(attribute,start,count){
  for(const r of attribute.updateRanges){
    if(start>r.start+r.count||start+count<r.start)continue;
    const end=Math.max(start+count,r.start+r.count);r.start=Math.min(start,r.start);r.count=end-r.start;
    attribute.needsUpdate=true;return;
  }
  attribute.addUpdateRange(start,count);attribute.needsUpdate=true;
}

export class TrainingPropVisuals {
  constructor(field) {
    this.field=field;this.objects=new Map();this.templates={};this.dead=false;
    this.point=new FT.Vector3();this.offset=new FT.Vector3();this.frame=0;
    this.rot=new FT.Quaternion();this.tip=new FT.Quaternion();this.unrotate=new FT.Quaternion();
    this.card=new FT.MeshStandardMaterial({color:0xc2a079,roughness:.93,metalness:0,vertexColors:true});
    this.paint=new FT.MeshStandardMaterial({color:0xffffff,roughness:.51,metalness:.20,vertexColors:true});
    this.shadowMaterial=new FT.MeshBasicMaterial({map:field.ballShadowMaterial?.map||null,color:0x26301f,transparent:true,
      opacity:.56,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    this.disc=new FT.PlaneGeometry(1,1);this.ready=this.loadCardStock();
    this.scheduleWarmup();
  }
  scheduleWarmup(){
    if(typeof window==='undefined'||this.dead)return;
    const kind=Object.keys(TRAINING_SHAPES).find(k=>!this.templates[k]);
    if(!kind)return;
    const warm=()=>{
      if(this.dead)return;
      this.templates[kind]??=makeTemplate(kind);
      this.scheduleWarmup();
    };
    // At most one template per idle slice. A player loading an existing late
    // chance can still build that particular shape synchronously on demand.
    if(window.requestIdleCallback)this.warmup=window.requestIdleCallback(warm,{timeout:3000});
    else this.warmup=window.setTimeout(warm,100);
  }
  async loadCardStock(){
    if(typeof Image==='undefined')return;
    const img=new Image(),url=new URL('../../assets/training/card-stock.webp',import.meta.url);
    url.search=new URL(import.meta.url).search;
    img.src=url.href;
    try {await img.decode();} catch {return;}
    if(this.dead)return;
    this.stockTexture=new FT.CanvasTexture(img);this.stockTexture.colorSpace=FT.SRGBColorSpace;
    this.stockTexture.anisotropy=4;
    this.card.color.set(0xffffff);this.card.map=this.stockTexture;this.card.needsUpdate=true;
  }
  bind(prop){
    const t=this.templates[prop.kind]??=makeTemplate(prop.kind),g=new FT.BufferGeometry();
    g.setAttribute('position',new FT.BufferAttribute(t.positions.slice(),3));
    g.setAttribute('normal',new FT.BufferAttribute(t.normals.slice(),3));
    g.setAttribute('color',t.color);g.setAttribute('uv',t.uv);
    g.setIndex(new FT.BufferAttribute(new Uint16Array(t.indices.length),1));g.computeBoundingSphere();
    const mesh=new FT.Mesh(g,prop.kind==='cardboard'?this.card:this.paint);mesh.name='Training '+prop.kind;
    const shadow=new FT.Mesh(this.disc,this.shadowMaterial);shadow.name='Training footprint';
    this.field.root.add(mesh,shadow);
    const count=t.parts.length;
    const v={mesh,shadow,t,rev:-1,radius:g.boundingSphere.radius,loose:new Array(count).fill(null),changed:true,hasLoose:false,
      seen:new Float64Array(count),sleeping:new Uint8Array(count),extent:new Float32Array(count)};
    this.objects.set(prop,v);return v;
  }
  rebuild(prop,v){
    const {mesh,t}=v,indices=mesh.geometry.index.array;let write=0;
    for(let j=0;j<t.parts.length;j++){
      const part=t.parts[j],detached=v.loose[j];
      if(prop.missing[j]&&!detached)continue;
      let from=part.start;
      for(const edge of part.edges){
        if(detached||prop.missing[edge.other])continue;
        indices.set(t.indices.subarray(from,edge.start),write);write+=edge.start-from;
        from=edge.end;
      }
      indices.set(t.indices.subarray(from,part.end),write);write+=part.end-from;
    }
    mesh.geometry.setDrawRange(0,write);mesh.geometry.index.needsUpdate=true;v.changed=false;
  }
  drawPart(kind,j,v,frag,bend,alpha){
    const spec=TRAINING_SHAPES[kind].pieces[j],{mesh,t}=v,part=t.parts[j],g=mesh.geometry,
      target=g.attributes.position.array,normals=g.attributes.normal.array,center=spec.center;
    if(frag){
      this.rot.copy(frag.previousQuaternion).slerp(frag.quaternion,alpha).premultiply(this.unrotate);
      this.offset.lerpVectors(frag.previousPosition,frag.position,alpha).sub(mesh.position).applyQuaternion(this.unrotate);
    }
    for(let i=part.vert*3;i<part.last*3;i+=3){
      const x=t.positions[i],y=t.positions[i+1];let z=t.positions[i+2];
      const nx=t.normals[i],ny=t.normals[i+1],nz=t.normals[i+2];
      let slopeX=0,slopeY=0;
      if(bend){
        const f=((part.bendAcross?x:y)-part.bendStart)/part.bendSpan;
        z+=Math.max(0,Math.min(1,f))*bend;
        if(part.bendAcross)slopeX=bend/part.bendSpan;else slopeY=bend/part.bendSpan;
      }
      this.point.set(x,y,z);
      if(frag)this.point.set(x-center[0],y-center[1],z-center[2]).applyQuaternion(this.rot).add(this.offset);
      this.point.toArray(target,i);
      this.point.set(nx-slopeX*nz,ny-slopeY*nz,nz);
      if(bend)this.point.normalize();if(frag)this.point.applyQuaternion(this.rot);
      this.point.toArray(normals,i);
    }
    uploadPart(g.attributes.position,part.vert*3,(part.last-part.vert)*3);
    uploadPart(g.attributes.normal,part.vert*3,(part.last-part.vert)*3);
    return frag?this.offset.distanceTo(g.boundingSphere.center)+part.radius+Math.abs(bend):0;
  }
  render(sim,alpha=1) {
    for(const [prop,v] of this.objects)if(!sim.props.includes(prop))this.remove(prop,v);
    for(const prop of sim.props)if(!this.objects.has(prop))this.bind(prop);
    this.frame++;
    for(const f of sim.fragments){
      const v=this.objects.get(f.prop);if(!v)continue;
      if(v.loose[f.part]!==f){v.loose[f.part]=f;v.sleeping[f.part]=0;v.changed=true;}
      v.seen[f.part]=this.frame;v.hasLoose=true;
    }
    for(const prop of sim.props){
      const view=this.objects.get(prop),{mesh,shadow}=view;
      const lift=prop.previousLift+(prop.lift-prop.previousLift)*alpha;
      const x=prop.x+(prop.previousX-prop.x)*(1-alpha),z=prop.z+(prop.previousZ-prop.z)*(1-alpha);
      if(prop.previousQuaternion.equals(prop.quaternion))this.tip.copy(prop.quaternion);
      else this.tip.slerpQuaternions(prop.previousQuaternion,prop.quaternion,alpha);
      const moved=view.rev<0||mesh.position.x!==x||mesh.position.z!==z||mesh.position.y!==lift||!mesh.quaternion.equals(this.tip);
      if(moved){
        mesh.position.set(x,lift,z);mesh.quaternion.copy(this.tip);
        this.point.set(0,prop.kind==='hurdle'?.42:1.75,0).applyQuaternion(mesh.quaternion);
        const span=Math.hypot(this.point.x,this.point.z);
        shadow.position.set(x+this.point.x*.46,.012,z+this.point.z*.46);
        shadow.rotation.set(-Math.PI/2,span>.02?Math.atan2(this.point.x,this.point.z):prop.yaw,0,'YXZ');
        shadow.scale.set(prop.kind==='hurdle'?1.26:.96,.39+span,1);
      }
      const changed=view.rev!==prop.revision;
      if(!changed&&!view.hasLoose&&!view.changed)continue;
      this.unrotate.copy(mesh.quaternion).invert();
      let extent=view.radius,hasLoose=false;
      for(let i=0;i<view.loose.length;i++){
        if(view.loose[i]&&view.seen[i]!==this.frame){view.loose[i]=null;view.changed=true;}
        const f=view.loose[i];
        if(f){
          hasLoose=true;
          if(!view.sleeping[i]||!f.sleeping||moved||changed){
            view.extent[i]=this.drawPart(prop.kind,i,view,f,prop.bends[i],alpha);
            view.sleeping[i]=Number(f.sleeping&&f.previousPosition.equals(f.position)&&f.previousQuaternion.equals(f.quaternion));
          }
          extent=Math.max(extent,view.extent[i]);
        }else if(!prop.missing[i]&&prop.bends[i]){
          if(changed)this.drawPart(prop.kind,i,view,null,prop.bends[i],alpha);
          const part=TRAINING_SHAPES[prop.kind].pieces[i];
          extent=Math.max(extent,this.point.fromArray(part.center).distanceTo(mesh.geometry.boundingSphere.center)+view.t.parts[i].radius+Math.abs(prop.bends[i]));
        }
      }
      view.hasLoose=hasLoose;
      mesh.geometry.boundingSphere.radius=extent;
      if(view.changed||changed)this.rebuild(prop,view);
      view.rev=prop.revision;
    }
  }
  remove(prop,v){v.mesh.removeFromParent();v.shadow.removeFromParent();v.mesh.geometry.dispose();this.objects.delete(prop);}
  dispose(){
    this.dead=true;for(const [p,v] of this.objects)this.remove(p,v);
    if(typeof window!=='undefined'){
      if(window.cancelIdleCallback)window.cancelIdleCallback(this.warmup);
      else window.clearTimeout(this.warmup);
    }
    this.stockTexture?.dispose();this.card.dispose();this.paint.dispose();this.shadowMaterial.dispose();this.disc.dispose();
  }
}
