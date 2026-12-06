import {FT} from '../../vendor/three.js';
import {FB} from '../config.js';
import {perimeterFloodlight,pitchFloodlight} from '../render/markings.js';
import {finishes,getSceneryMaps} from '../render/scenery-materials.js';
import {sceneryLightUniforms,sceneryVertexLight} from '../render/scenery-light.js';
import {buildLoneOak} from './lone-oak.js';
import {buildGrove} from './training-grove.js';
import {buildBoundary} from './training-fence.js';
import {buildPineVerge} from './pine-verge.js';
import {buildPineFacilities} from './pine-facilities.js';
import {buildPineFenceFrame,createFenceFabric} from './pine-fence.js';
import {buildOutpostForest} from './outpost-forest.js';
import {buildOutpostBuildings} from './outpost-buildings.js';
import {buildBeaconTower,createOutpostHalos} from './outpost-tower.js';
import {buildTerraceLayout} from './terrace-layout.js';
import {buildTerraceVerge,buildTerraceMast,createTerraceHalos} from './terrace-verge.js';

// Each facet stores its response to the fixed pitch lights. A sky change only
// changes their colours. All opaque finishes share a single draw.
function makeGround(field,name,build,hasLamps=false) {
  const positions=[], colours=[], lightWeights=[],bankBlend=[],indices=[],uv=[],styles=[];
  const surfaceRanges=[{first:0,kind:'earth'}];
  const defaults={earth:'grass',wood:'wood',metal:'metal',stone:'stone',foliage:'leaf',structure:'paint'};
  let style=finishes.grass;
  function finish(name){
    style=finishes[name??defaults[surfaceRanges.at(-1).kind]]??finishes.none;
  }
  function surface(kind){
    const last=surfaceRanges.at(-1),first=indices.length/3;
    if(last.first===first)last.kind=kind;
    else if(last.kind!==kind)surfaceRanges.push({first,kind});
    finish(null);
  }
  const palette=new Map();
  function linearTint(colour){
    let rgb=palette.get(colour);
    if(!rgb){
      rgb=new FT.Color(colour).toArray().map(v=>Math.round(v*65535));
      palette.set(colour,rgb);
    }
    return rgb;
  }
  const keyDirection=field.keyLight.position.clone().normalize();
  const fillDirection=field.fillLight.position.clone().normalize();
  const sideA=new FT.Vector3(),sideB=new FT.Vector3(),normal=new FT.Vector3();
  const along=new FT.Vector3(),across=new FT.Vector3();
  function face(a,b,c,d,colour) {
    sideA.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    sideB.set(c[0]-a[0],c[1]-a[1],c[2]-a[2]);
    normal.crossVectors(sideA,sideB).normalize();
    if(style.grain&&d){
      sideB.set(d[0]-a[0],d[1]-a[1],d[2]-a[2]);
      along.copy(sideA.lengthSq()>=sideB.lengthSq()?sideA:sideB).normalize();
      const major=Math.abs(along.y)>Math.abs(along.x)?along.y:along.x;
      if((Math.abs(along.z)>Math.abs(major)?along.z:major)<0)along.negate();
      across.crossVectors(normal,along);
    }else if(Math.abs(normal.y)>=Math.max(Math.abs(normal.x),Math.abs(normal.z))){
      along.set(1,0,0);across.set(0,0,1);
    }else if(Math.abs(normal.x)>=Math.abs(normal.z)){
      along.set(0,0,1);across.set(0,1,0);
    }else{
      along.set(1,0,0);across.set(0,1,0);
    }
    // Thin broadleaves transmit and scatter light around the underside of
    // the crown. Keep the top facets at their original exposure.
    const leafBounce=style===finishes.leaf ? .16 : 0;
    const sky=Math.round(255*(leafBounce+(1-leafBounce)*(normal.y*.5+.5)));
    const key=Math.round(255*(leafBounce+(1-leafBounce)*Math.max(0,normal.dot(keyDirection))));
    const fill=Math.round(255*(leafBounce+(1-leafBounce)*Math.max(0,normal.dot(fillDirection))));
    const faceTint=linearTint(colour);
    const start=positions.length/3;
    for(const [x,y,z,shade=1,selfLit=0,localTint] of d?[a,b,c,d]:[a,b,c]){
      positions.push(x,y,z);
      uv.push((x*along.x+y*along.y+z*along.z)*style.uScale,
        (x*across.x+y*across.y+z*across.z)*style.vScale);
      styles.push(style.channel,style.gain);
      const rgb=localTint===undefined?faceTint:linearTint(localTint);
      colours.push(Math.round(rgb[0]*shade),Math.round(rgb[1]*shade),Math.round(rgb[2]*shade));
      if(hasLamps)colours.push(Math.round((1-selfLit)*65535));
      const outside=Math.max(0,Math.abs(x)-FB.halfWidth,-z-FB.halfLength);
      const spill=perimeterFloodlight(x,z);
      lightWeights.push(sky,key,fill,Math.round(255*pitchFloodlight(x,z,spill)));
      // Match the flat grass on the inner lip, then bring in the bank's own colour.
      const edge=surfaceRanges.at(-1).kind==='earth'&&style===finishes.grass?
        Math.max(0,1-Math.max(0,y)/.77)*Math.max(0,Math.min(1,(18-outside)/6)):0;
      bankBlend.push(Math.round(255*edge));
    }
    indices.push(start,start+1,start+2);
    if(d)indices.push(start,start+2,start+3);
  }
  const builder={triangle:(a,b,c,colour)=>face(a,b,c,null,colour),quad:face,surface,finish};
  build(builder);
  const geometry=new FT.BufferGeometry();
  geometry.setAttribute('position',new FT.BufferAttribute(new Float32Array(positions),3));
  // A three-component woodland tint automatically supplies 1 for the fourth channel.
  geometry.setAttribute('tint',new FT.BufferAttribute(new Uint16Array(colours),hasLamps?4:3,true));
  geometry.setAttribute('lightWeights',new FT.BufferAttribute(new Uint8Array(lightWeights),4,true));
  geometry.setAttribute('bankEdge',new FT.BufferAttribute(new Uint8Array(bankBlend),1,true));
  geometry.setAttribute('grainUV',new FT.BufferAttribute(new Float32Array(uv),2));
  geometry.setAttribute('finishStyle',new FT.BufferAttribute(new Uint8Array(styles),2));
  geometry.userData.surfaceRanges=surfaceRanges;
  geometry.userData.terrainTriangles=surfaceRanges[0].kind==='earth'?(surfaceRanges[1]?.first??indices.length/3):0;
  geometry.setIndex(indices);geometry.computeBoundingSphere();
  const [grainMap,plantMap]=getSceneryMaps(field);
  const material=new FT.ShaderMaterial({
    uniforms:{
      grainMap:{value:grainMap},plantMap:{value:plantMap},
      ...sceneryLightUniforms(field),pitch:field.pitchLighting.flood
    },
    vertexShader:`
      attribute vec4 tint;
      attribute vec4 lightWeights;
      attribute float bankEdge;
      attribute vec2 grainUV,finishStyle;
      varying vec4 detail;
      uniform vec3 pitch;
      ${sceneryVertexLight}
      varying vec3 litColour;
      void main(){
        float spill=lightWeights.w;
        vec3 lighting=sceneryIrradiance(lightWeights,position.xz);
        vec3 solid=tint.rgb*mix(vec3(1.0),lighting,tint.a);
        vec3 turf=vec3(.020,.110,.008)*pitch*spill+vec3(.080)*runoff*(1.0-spill);
        litColour=mix(solid,turf,bankEdge);
        vec4 eye=modelViewMatrix*vec4(position,1.0);
        float haze=sceneryHaze(eye.xyz,spill)*tint.a;
        litColour=mix(litColour,horizon,haze);
        detail=vec4(grainUV,finishStyle.x,finishStyle.y*(1.0/255.0)*tint.a*(1.0-haze));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec3 litColour;
      varying vec4 detail;
      uniform sampler2D grainMap,plantMap;
      void main(){
        vec2 uv=detail.xy,dx=dFdx(uv),dy=dFdy(uv);
        int channel=int(detail.z+.5);
        vec4 tile=channel<4?textureGrad(grainMap,uv,dx,dy):textureGrad(plantMap,uv,dx,dy);
        float albedo=1.0+detail.w*(2.0*tile[channel%4]-1.0);
        gl_FragColor=vec4(litColour*albedo,1.0);
        #include <colorspace_fragment>
      }`,
    toneMapped:false
  });
  const mesh=new FT.Mesh(geometry,material);
  mesh.name=name;
  return mesh;
}

export function createOpenGround(field){
  return makeGround(field,'Open pitch oak',buildLoneOak);
}

export function createPracticeGround(field) {
  return makeGround(field,'Woodland training ground',builder=>{
    buildGrove(builder);
    builder.surface('wood');
    buildBoundary(builder);
  });
}

export function createPineGround(field) {
  const ground=makeGround(field,'Pine training ground',builder=>{
    buildPineVerge(builder);
    builder.surface('metal');
    buildPineFacilities(builder);
    buildPineFenceFrame(builder);
  },true);
  ground.add(createFenceFabric(field));
  return ground;
}

export function createOutpostGround(field,fence) {
  const ground=makeGround(field,'Forest outpost',builder=>{
    buildOutpostForest(builder);
    builder.surface('structure');
    buildOutpostBuildings(builder);
    builder.surface('metal');
    buildBeaconTower(builder);
    buildPineFenceFrame(builder);
  },true);
  ground.add(fence.clone(false),createOutpostHalos());
  ground.userData.floodlight=1;
  return ground;
}

export function createTerraceGrounds(field,options){
  // The valley and its floodlight are the same place across all three builds.
  // Share the GPU buffers while keeping each layout's seats and passages distinct.
  const valley=makeGround(field,'Stadium verge',builder=>{
    buildTerraceVerge(builder);
    buildTerraceMast(builder);
  },true);
  return options.map(({name,stage})=>{
    const ground=valley.clone(false);
    ground.name=name;
    ground.userData.floodlight=.60;
    const lamps=[];
    const stands=makeGround(field,name+' terraces',builder=>{
      builder.surface('structure');
      buildTerraceLayout(builder,stage,lamps);
    },true);
    stands.userData.surface='scenery';
    ground.add(stands,createTerraceHalos(lamps));
    return ground;
  });
}
