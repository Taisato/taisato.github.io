import {FT} from '../../vendor/three.js';

// The open stretch of the west touchline gives access to the bleachers.
const rails=[
  {a:[-39,-60],b:[7,-60],bays:12},
  {a:[10.5,-60],b:[39,-60],bays:7},
  {a:[-39,-60],b:[-39,-43.5],bays:4},
  {a:[-39,-31.3],b:[-39,-12],bays:5},
  {a:[39,-60],b:[39,-12],bays:12}
];
// The service gate swings out from its left hinge, clearing the path to the trees.
const gate={a:[7.09,-60],b:[6.38,-63.24]};
const railHeight=1.48;

// Hexagonal tube section. Only exposed ends of upright posts need a cap.
function pipe(builder,start,end,radius,colour,cap=false){
  const delta=end.map((p,i)=>p-start[i]);
  const length=Math.hypot(...delta);
  const [x,y,z]=delta.map(n=>n/length);
  const horizontal=Math.hypot(x,z);
  const [ux,uz]=horizontal?[z/horizontal,-x/horizontal]:[1,0];
  const v=[y*uz,z*ux-x*uz,-y*ux];
  function ring(at){
    return Array.from({length:6},(_,i)=>{
      const t=(i+.5)*Math.PI/3, uScale=radius*Math.cos(t),vScale=radius*Math.sin(t);
      return [at[0]+uScale*ux+vScale*v[0],at[1]+vScale*v[1],at[2]+uScale*uz+vScale*v[2]];
    });
  }
  const base=ring(start),top=ring(end);
  for(let i=0;i<6;i++){
    const j=(i+1)%6;
    builder.quad(base[i],base[j],top[j],top[i],colour);
    if(cap)builder.triangle(top[i],top[j],end,colour);
  }
}

export function buildPineFenceFrame(builder){
  const posts=new Set();
  for(const {a:[x0,z0],b:[x1,z1],bays} of rails){
    pipe(builder,[x0,railHeight,z0],[x1,railHeight,z1],.040,0x596566);
    for(let i=0;i<=bays;i++){
      const x=x0+(x1-x0)*i/bays,z=z0+(z1-z0)*i/bays;
      const key=x+','+z;
      if(posts.has(key))continue;
      posts.add(key);
      const terminal=i===0||i===bays;
      pipe(builder,[x,-.15,z],[x,1.55,z],terminal ? .063 : .048,0x495658,true);
    }
  }
  const gatePipe=(a,y0,b,y1)=>pipe(builder,[a[0],y0,a[1]],[b[0],y1,b[1]],.032,0x687571);
  gatePipe(gate.a,.13,gate.b,.13);
  gatePipe(gate.a,1.43,gate.b,1.43);
  gatePipe(gate.a,.13,gate.a,1.43);
  gatePipe(gate.b,.13,gate.b,1.43);
  gatePipe(gate.a,.14,gate.b,1.42);
}

function diamondWire(){
  const size=64,pixels=new Uint8Array(size*size*4);
  // Two periodic diagonals form the two strands of each diamond. The
  // fractional edge coverage survives downsampling when seen from midfield.
  const strand=t=>Math.max(0,Math.min(1,2.1-Math.abs(t-Math.round(t/size)*size)));
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const offset=(y*size+x)*4;
    pixels[offset]=pixels[offset+1]=pixels[offset+2]=255;
    pixels[offset+3]=Math.round(255*Math.max(strand(x+y+1),strand(x-y)));
  }
  const texture=new FT.DataTexture(pixels,size,size);
  texture.name='Galvanized diamond wire';
  texture.wrapS=texture.wrapT=1000; // RepeatWrapping
  texture.magFilter=FT.LinearFilter;
  texture.minFilter=1008; // LinearMipmapLinearFilter
  texture.anisotropy=4;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}

export function createFenceFabric(field){
  const position=[],uv=[],colours=[],indices=[];
  const wire=new FT.Color(0x424f50).toArray();
  function stretch([x0,z0],[x1,z1],low,high){
    const i=position.length/3, length=Math.hypot(x1-x0,z1-z0);
    position.push(x0,low,z0,x1,low,z1,x1,high,z1,x0,high,z0);
    uv.push(0,0,length/.18,0,length/.18,(high-low)/.22,0,(high-low)/.22);
    for(let j=0;j<4;j++)colours.push(...wire);
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  for(const {a,b} of rails)stretch(a,b,.055,railHeight);
  stretch(gate.a,gate.b,.13,1.43);
  const geometry=new FT.BufferGeometry();
  geometry.setAttribute('position',new FT.BufferAttribute(new Float32Array(position),3));
  geometry.setAttribute('uv',new FT.BufferAttribute(new Float32Array(uv),2));
  geometry.setAttribute('color',new FT.BufferAttribute(new Float32Array(colours),3));
  geometry.setIndex(indices);geometry.computeBoundingSphere();
  const material=new FT.MeshBasicMaterial({
    map:diamondWire(),vertexColors:true,transparent:true,opacity:.84,
    side:2,forceSinglePass:true,depthWrite:false,toneMapped:false
  });
  material.color=field.keyLight.color;
  const mesh=new FT.Mesh(geometry,material);
  mesh.name='Perimeter chain-link';
  mesh.userData.surface='wire';
  // The merged perimeter encloses the goal. Draw its wire behind the goal net.
  mesh.renderOrder=-1;
  return mesh;
}
