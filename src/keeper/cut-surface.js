import {FT} from '../../vendor/three.js';

// Keep the original WebGL sampler for the cross-section texture.
const NEAREST_MIPMAP_LINEAR_FILTER=1005;

function hash(a,b){
  let h=Math.imul(a,1597334677)^Math.imul(b,3812015801);
  h=Math.imul(h^(h>>>16),2246822519);return ((h^(h>>>13))>>>0)/4294967295;
}
function noise(x,y){
  const ix=Math.floor(x),iy=Math.floor(y);
  let u=x-ix,v=y-iy;u*=u*(3-2*u);v*=v*(3-2*v);
  const a=hash(ix,iy),b=hash(ix+1,iy),c=hash(ix,iy+1),d=hash(ix+1,iy+1);
  return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
}

export function makeCutMaterial(){
  const size=96,pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,broad=noise(u*5.2,v*4.1);
    const folded=noise(u*8+broad*2.1,v*15-broad*2.3),grain=noise(u*32,v*39);
    const dark=Math.max(0,1-Math.abs(folded-.48)*12);
    const soft=Math.max(0,(noise(u*7.1+.4,v*5.5+3.2)-.54)*3.4);
    const light=41*broad+26*folded+12*grain-29*dark;
    const i=(x+y*size)*4;
    pixels[i]=68+light+24*soft;pixels[i+1]=10+light*.24+21*soft;
    pixels[i+2]=22+light*.29+16*soft;pixels[i+3]=255;
  }
  const map=new FT.DataTexture(pixels,size,size);
  map.colorSpace=FT.SRGBColorSpace;map.generateMipmaps=true;
  map.magFilter=FT.LinearFilter;map.minFilter=NEAREST_MIPMAP_LINEAR_FILTER;map.needsUpdate=true;
  return new FT.MeshStandardMaterial({map,vertexColors:true,roughness:.56,side:2});
}

const layers=[1,.88,.66,.40,.17];
export function prepareCutSurface(section,attrs,anchor){
  const ring=[...new Set(section.edges.flat())],remap=new Map(ring.map((v,i)=>[v,i]));
  const edges=section.edges.map(([a,b])=>[remap.get(a),remap.get(b)]);
  const center=new FT.Vector3(),point=new FT.Vector3(),n=ring.length*layers.length+1;
  const weights=new FT.BufferAttribute(new Float32Array(n*4),4),joints=new FT.BufferAttribute(new Uint16Array(n*4),4);
  for(let j=0;j<ring.length;j++){
    const v=ring[j],bone=attrs.skinWeight.getX(v)>=.5?attrs.skinIndex.getX(v):attrs.skinIndex.getY(v);
    center.add(point.fromBufferAttribute(attrs.position,v));joints.copyAt(j,attrs.skinIndex,v);weights.copyAt(j,attrs.skinWeight,v);
    for(let layer=1;layer<layers.length;layer++){
      const i=layer*ring.length+j,w=bone===anchor?0:layers[layer]**2;
      joints.setXY(i,anchor,bone);weights.setXY(i,1-w,w);
    }
  }
  center.divideScalar(ring.length);joints.setX(n-1,anchor);weights.setX(n-1,1);
  const indices=[],reversed=[];
  for(let [left,right] of edges){
    for(let layer=1;layer<layers.length;layer++){
      const innerL=left+ring.length,innerR=right+ring.length;
      indices.push(left,right,innerL,right,innerR,innerL);left=innerL;right=innerR;
    }
    indices.push(left,right,n-1);
  }
  for(let i=0;i<indices.length;i+=3)reversed.push(indices[i],indices[i+2],indices[i+1]);
  return {ring,edges,n,center,joints,weights,indices:new FT.BufferAttribute(Uint16Array.from(indices),1),
    reversed:new FT.BufferAttribute(Uint16Array.from(reversed),1)};
}

// The shape is designed in the actual release pose. UVs run continuously
// across the cross-section and both halves share precisely the same outer lip.
export function cutSurfaces(visual,section,palette,anchor){
  const {ring,edges,n,center,joints,weights,indices,reversed}=section.capLayout;
  const attrs=visual.body.geometry.attributes,middle=new FT.Vector3(),tmp=new FT.Vector3();
  const rim=ring.map(v=>{
    const p=new FT.Vector3().fromBufferAttribute(attrs.position,v);
    const w=attrs.skinWeight.getY(v);
    tmp.copy(p).applyMatrix4(palette[attrs.skinIndex.getY(v)]);p.applyMatrix4(palette[attrs.skinIndex.getX(v)]).lerp(tmp,w);
    middle.add(p);return p;
  });
  middle.divideScalar(ring.length);
  const relative=rim.map(p=>p.clone().sub(middle)),normal=new FT.Vector3();
  for(const [a,b] of edges)normal.add(tmp.crossVectors(relative[a],relative[b]));
  normal.normalize();
  const side=section.name.slice(-1),tip=section.name==='head'?'head':(section.name.startsWith('leg')?'knee':'elbow')+side;
  const reverse=normal.dot(tmp.subVectors(visual.landmarks[tip],middle))<0;
  if(reverse)normal.negate();
  const u=new FT.Vector3(Math.abs(normal.x)<.8?1:0,0,Math.abs(normal.x)<.8?0:1).cross(normal).normalize();
  const vaxis=new FT.Vector3().crossVectors(normal,u);
  let width=.01,height=.01;
  for(const p of relative){width=Math.max(width,Math.abs(p.dot(u)));height=Math.max(height,Math.abs(p.dot(vaxis)));}
  const buf=channels=>new FT.BufferAttribute(new Float32Array(n*channels),channels);
  const attached=buf(3),loose=buf(3),uv=buf(2),color=buf(3);
  const position=new FT.Vector3();
  const anchorInverse=palette[anchor].clone().invert(),maxDepth=Math.min(width,height)*.17;
  function setSample(i,point,offset,baseU,baseV,shade){
    position.copy(point).addScaledVector(normal,offset);loose.setXYZ(i,position.x,position.y,position.z);
    uv.setXY(i,.5+.47*baseU,.5+.47*baseV);color.setXYZ(i,shade,shade,shade);
    position.copy(point).addScaledVector(normal,-offset);
  }
  for(let layer=0;layer<layers.length;layer++){
    const r=layers[layer];
    const inverses=[];
    for(let j=0;j<ring.length;j++){
      const i=layer*ring.length+j,source=ring[j],d=relative[j];
      const x=r*d.dot(u)/width,y=r*d.dot(vaxis)/height;
      const irregular=.004*Math.sin(8*x+4*y)*Math.sin(2*x-7*y);
      tmp.copy(middle).addScaledVector(d,r).addScaledVector(normal,d.dot(normal)*(r*r-r));
      const depth=(1-r)*(maxDepth+irregular),shade=layer===0?.52:layer===1?.92:.81+.10*noise(x*2+7,y*2);
      setSample(i,tmp,depth,x,y,shade);
      if(layer===0){
        attached.copyAt(i,attrs.position,source);
      }else{
        const bone=joints.getY(i);
        if(!inverses[bone]){
          const blend=new FT.Matrix4(),w=bone===anchor?0:r*r;
          for(let k=0;k<16;k++)blend.elements[k]=(1-w)*palette[anchor].elements[k]+w*palette[bone].elements[k];
          inverses[bone]=blend.invert();
        }
        position.applyMatrix4(inverses[bone]);attached.setXYZ(i,position.x,position.y,position.z);
      }
    }
  }
  const last=n-1;setSample(last,middle,maxDepth,0,0,.83);
  position.applyMatrix4(anchorInverse);attached.setXYZ(last,position.x,position.y,position.z);
  const cap=new FT.BufferGeometry(),end=new FT.BufferGeometry();
  cap.setAttribute('skinIndex',joints);cap.setAttribute('skinWeight',weights);
  // Give the centre a broad lit plane. Most of the release rim is slightly
  // non-planar; per-triangle highlights along a long cut look like spokes.
  for(const [geo,pos,sign] of [[cap,attached,1],[end,loose,-1]]){
    geo.setAttribute('position',pos);geo.setAttribute('uv',uv);geo.setAttribute('color',color);
    geo.setIndex((sign===1)===reverse?reversed:indices);
    const normals=buf(3);geo.setAttribute('normal',normals);
    for(let i=0;i<n;i++){
      tmp.copy(normal).multiplyScalar(sign).addScaledVector(u,(.5-uv.getX(i))*.48).addScaledVector(vaxis,(.5-uv.getY(i))*.48).normalize();
      if(sign===1)tmp.transformDirection(anchorInverse);
      normals.setXYZ(i,tmp.x,tmp.y,tmp.z);
    }
  }
  return {cap,end,center};
}
