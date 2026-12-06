import {FT} from '../../vendor/three.js';
import {FB} from '../config.js';
import {perimeterFloodlight,pitchFloodlight} from '../render/markings.js';
import {buildGrove} from './training-grove.js';
import {buildBoundary} from './training-fence.js';
import {buildPineVerge} from './pine-verge.js';
import {buildPineFacilities} from './pine-facilities.js';
import {buildPineFenceFrame,createFenceFabric} from './pine-fence.js';
import {buildOutpostForest} from './outpost-forest.js';
import {buildOutpostBuildings} from './outpost-buildings.js';
import {buildBeaconTower,createOutpostHalos} from './outpost-tower.js';

// Each facet stores its response to the fixed pitch lights. A sky change only
// changes their colours. The fragment shader interpolates a single lit colour.
function makeGround(field,name,build,hasLamps=false) {
  const positions=[], colours=[], lightWeights=[],bankBlend=[],indices=[];
  const surfaceRanges=[{first:0,kind:'earth'}];
  function surface(kind){
    if(surfaceRanges.at(-1).kind!==kind)surfaceRanges.push({first:indices.length/3,kind});
  }
  const palette=new Map();
  const keyDirection=field.keyLight.position.clone().normalize();
  const fillDirection=field.fillLight.position.clone().normalize();
  const sideA=new FT.Vector3(),sideB=new FT.Vector3(),normal=new FT.Vector3();
  function face(a,b,c,d,colour) {
    sideA.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    sideB.set(c[0]-a[0],c[1]-a[1],c[2]-a[2]);
    normal.crossVectors(sideA,sideB).normalize();
    const sky=Math.round(255*(normal.y*.5+.5));
    const key=Math.round(255*Math.max(0,normal.dot(keyDirection)));
    const fill=Math.round(255*Math.max(0,normal.dot(fillDirection)));
    let rgb=palette.get(colour);
    if(!rgb){
      rgb=new FT.Color(colour).toArray().map(v=>Math.round(v*65535));
      palette.set(colour,rgb);
    }
    const start=positions.length/3;
    for(const [x,y,z,shade=1,selfLit=0] of d?[a,b,c,d]:[a,b,c]){
      positions.push(x,y,z);
      colours.push(Math.round(rgb[0]*shade),Math.round(rgb[1]*shade),Math.round(rgb[2]*shade));
      if(hasLamps)colours.push(Math.round((1-selfLit)*65535));
      const outside=Math.max(0,Math.abs(x)-FB.halfWidth,-z-FB.halfLength);
      const spill=perimeterFloodlight(x,z);
      lightWeights.push(sky,key,fill,Math.round(255*pitchFloodlight(x,z,spill)));
      // Match the flat grass on the inner lip, then bring in the bank's own colour.
      const edge=surfaceRanges.at(-1).kind==='earth'?
        Math.max(0,1-Math.max(0,y)/.77)*Math.max(0,Math.min(1,(18-outside)/6)):0;
      bankBlend.push(Math.round(255*edge));
    }
    indices.push(start,start+1,start+2);
    if(d)indices.push(start,start+2,start+3);
  }
  const builder={triangle:(a,b,c,colour)=>face(a,b,c,null,colour),quad:face,surface};
  build(builder);
  const geometry=new FT.BufferGeometry();
  geometry.setAttribute('position',new FT.BufferAttribute(new Float32Array(positions),3));
  // A three-component woodland tint automatically supplies 1 for the fourth channel.
  geometry.setAttribute('tint',new FT.BufferAttribute(new Uint16Array(colours),hasLamps?4:3,true));
  geometry.setAttribute('lightWeights',new FT.BufferAttribute(new Uint8Array(lightWeights),4,true));
  geometry.setAttribute('bankEdge',new FT.BufferAttribute(new Uint8Array(bankBlend),1,true));
  geometry.userData.surfaceRanges=surfaceRanges;
  geometry.userData.terrainTriangles=surfaceRanges[1]?.first??indices.length/3;
  geometry.setIndex(indices);geometry.computeBoundingSphere();
  const material=new FT.ShaderMaterial({
    uniforms:{
      sky:{value:field.skyLight.color},ground:{value:field.skyLight.groundColor},
      key:{value:field.keyLight.color},fill:{value:field.fillLight.color},horizon:field.pitchLighting.horizon,
      runoff:field.pitchLighting.ambient,pitch:field.pitchLighting.flood,trainingLamp:field.pitchLighting.trainingLamp
    },
    vertexShader:`
      attribute vec4 tint;
      attribute vec4 lightWeights;
      attribute float bankEdge;
      uniform vec3 sky,ground,key,fill,horizon,runoff,pitch;
      uniform float trainingLamp;
      varying vec3 litColour;
      void main(){
        float spill=lightWeights.w;
        vec3 hemi=mix(ground,sky,lightWeights.x);
        vec3 fieldLight=hemi*.55+key*(.56*lightWeights.y)+fill*(.20*lightWeights.z);
        vec3 skylight=hemi*.27+runoff*(.70+.85*lightWeights.x);
        vec3 lighting=mix(skylight,fieldLight,spill);
        vec2 beam=(position.xz-vec2(-35.6,-47.0))*vec2(.10,.13);
        float local=max(0.0,1.0-dot(beam,beam));
        lighting+=trainingLamp*local*local*vec3(.8,.38,.09);
        vec3 solid=tint.rgb*mix(vec3(1.0),lighting,tint.a);
        vec3 turf=vec3(.020,.110,.008)*pitch*spill+vec3(.080)*runoff*(1.0-spill);
        litColour=mix(solid,turf,bankEdge);
        vec4 eye=modelViewMatrix*vec4(position,1.0);
        float haze=smoothstep(22.0,112.0,length(eye.xyz))*(.15+.34*(1.0-spill))*tint.a;
        litColour=mix(litColour,horizon,haze);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec3 litColour;
      void main(){
        gl_FragColor=vec4(litColour,1.0);
        #include <colorspace_fragment>
      }`,
    toneMapped:false
  });
  const mesh=new FT.Mesh(geometry,material);
  mesh.name=name;
  return mesh;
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
  return ground;
}
