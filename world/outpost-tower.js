import {FT} from '../../vendor/three.js';
import {plate,tube} from './pine-facilities.js';
import {outpostLamps} from './outpost-buildings.js';

const centreX=-4,centreZ=-77,deckHeight=12.45;
const beacon=[centreX,15.10,centreZ];

export function buildBeaconTower(builder){
  const upright=0x535f64,brace=0x47535a,galvanized=0x778387;
  const stations=[[.18,1.94],[3.52,1.47],[6.76,1.08],[9.69,.75],[deckHeight,.53]];
  const turn=.22,cs=Math.cos(turn),sn=Math.sin(turn);
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  function ring(y,r){
    return corners.map(([i,j])=>[centreX+r*(i*cs-j*sn),y,centreZ+r*(j*cs+i*sn)]);
  }
  const rings=stations.map(([y,r])=>ring(y,r));
  for(const [x,,z] of rings[0]){
    builder.finish?.('concrete');
    plate(builder,x,.09,z,.60,.29,.60,0x64695e);
    builder.finish?.('metal');
    plate(builder,x,.245,z,.37,.045,.37,galvanized);
  }
  for(let level=0;level<rings.length-1;level++){
    const lower=rings[level],upper=rings[level+1];
    for(let i=0;i<4;i++){
      const next=(i+1)%4;
      tube(builder,lower[i],upper[i],.16-level*.016,upright);
      tube(builder,upper[i],upper[next],.094,brace);
      tube(builder,lower[i],upper[next],.072,brace);
      tube(builder,upper[i],lower[next],.072,brace);
    }
  }
  // The railing breaks the tapered silhouette just below the beacon.
  plate(builder,centreX,deckHeight+.04,centreZ,1.94,.13,1.94,galvanized);
  const rim=ring(deckHeight+.91,.83),mid=ring(deckHeight+.53,.83);
  for(let i=0;i<4;i++){
    const j=(i+1)%4,foot=[rim[i][0],deckHeight+.11,rim[i][2]];
    tube(builder,foot,rim[i],.062,upright);
    tube(builder,rim[i],rim[j],.061,galvanized);
    tube(builder,mid[i],mid[j],.049,brace);
    tube(builder,rings.at(-1)[i],[centreX,14.89,centreZ],.044,brace);
  }
  tube(builder,[centreX,deckHeight,centreZ],[centreX,15.21,centreZ],.082,galvanized);
  plate(builder,centreX,14.91,centreZ,.39,.09,.39,0x414c50);
  // Identical near and distant lamp cores, with a separate soft halo.
  const glass=[[14.96,.122],[15.035,.152],[15.166,.152],[15.24,.122]].map(([y,r])=>
    Array.from({length:8},(_,i)=>[centreX+r*Math.cos(i*Math.PI/4),y,centreZ+r*Math.sin(i*Math.PI/4),1,1]));
  const reds=[0xfb362b,0xffc3a5,0xff4031];
  for(let band=0;band<reds.length;band++){
    const low=glass[band],high=glass[band+1];
    for(let i=0;i<8;i++){
      const next=(i+1)%8;
      builder.quad(low[i],high[i],high[next],low[next],reds[band]);
    }
  }
  plate(builder,centreX,15.25,centreZ,.25,.027,.25,upright);
}

// Camera-facing haloes have a world-space radius so both eyes see the light
// at the same depth. Opaque roofs and trees can still occlude each light.
export function createSceneryHalos(name,emit){
  const position=[],corners=[],colours=[],aim=[],indices=[];
  let maxRadius=0;
  function halo(centre,radius,color,strength,direction){
    maxRadius=Math.max(maxRadius,radius);
    const i=position.length/3,linear=new FT.Color(color).toArray();
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      position.push(...centre);corners.push(u,v,radius);colours.push(...linear,strength);aim.push(...direction);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  emit(halo);
  const geometry=new FT.BufferGeometry();
  for(const [name,data,size] of [['position',position,3],['corner',corners,3],['tint',colours,4],['aim',aim,3]])
    geometry.setAttribute(name,new FT.BufferAttribute(new Float32Array(data),size));
  geometry.setIndex(indices);geometry.computeBoundingSphere();geometry.boundingSphere.radius+=maxRadius;
  return makeHaloMesh(name,geometry);
}

export function makeHaloMesh(name,geometry){
  const material=new FT.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute vec3 corner,aim;
      attribute vec4 tint;
      varying vec2 disc;
      varying vec4 light;
      void main(){
        vec4 centre=modelViewMatrix*vec4(position,1.0);
        float facing=dot(mat3(modelViewMatrix)*aim,normalize(-centre.xyz));
        float visible=dot(aim,aim)<0.01?1.0:smoothstep(-0.02,0.42,facing);
        disc=corner.xy;light=vec4(tint.rgb,tint.a*visible);
        centre.xy+=corner.xy*corner.z;centre.z+=0.12;
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader:`
      varying vec2 disc;
      varying vec4 light;
      void main(){
        float r2=dot(disc,disc);
        float fade=max(0.0,1.0-r2);
        gl_FragColor=vec4(light.rgb,light.a*fade*fade*exp2(-7.0*r2));
        #include <colorspace_fragment>
      }`
  });
  const mesh=new FT.Mesh(geometry,material);
  mesh.name=name;mesh.renderOrder=-2;
  return mesh;
}

export function createOutpostHalos(){
  return createSceneryHalos('Outpost lamp haloes',halo=>{
    halo(beacon,1.10,0xff2926,.48,[0,0,0]);
    halo(outpostLamps.flood,3.8,0xffedc4,.22,[1,-.24,0]);
    halo(outpostLamps.dugout,.90,0xffd186,.22,[1,0,0]);
    halo(outpostLamps.hut,.83,0xffc674,.33,[0,0,1]);
  });
}
