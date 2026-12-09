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
import {buildBeaconTower,createOutpostHalos,createSceneryHalos} from './outpost-tower.js';
import {apron,buildGrandstandEndRails,buildTerraceLayout,grandstandWings} from './terrace-layout.js';
import {buildGrandstandDecks} from './grandstand-decks.js';
import {buildGrandstandCorner} from './grandstand-corners.js';
import {buildGrandstandRoof} from './grandstand-roof.js';
import {buildFinalTunnel} from './final-tunnel.js';
import {grandstandProfile} from './grandstand-profile.js';
import {buildTerraceVerge,buildTerraceMast,createTerraceHalos} from './terrace-verge.js';

// Each facet stores its response to the fixed pitch lights. A sky change only
// changes their colours. All opaque finishes share a single draw.
function makeGround(field,name,build,hasLamps=false,fadeAtHalfway=false) {
  // Author into fixed-size typed pages. A large stand contains over 70,000
  // vertices; growing separate JS number arrays for each channel makes many
  // transient copies before their final WebGL buffers can be uploaded.
  const pageSize=4096,tintSize=hasLamps?4:3,pages=[],indices=[];
  let page,vertices=0;
  function nextPage(){
    page={
      position:new Float32Array(pageSize*3),grainUV:new Float32Array(pageSize*2),
      tint:new Uint16Array(pageSize*tintSize),lightWeights:new Uint8Array(pageSize*4),
      finishStyle:new Uint8Array(pageSize*2),bankEdge:new Uint8Array(pageSize)
    };
    pages.push(page);
  }
  const surfaceRanges=[{first:0,kind:'earth'}];
  const soundRanges=[{first:0,kind:'earth'}];
  const defaults={earth:'grass',wood:'wood',metal:'metal',stone:'stone',foliage:'leaf',structure:'paint'};
  const impactSurfaces={wood:'wood',bark:'wood',metal:'metal',concrete:'stone',stone:'stone',
    earth:'earth',grass:'earth',leaf:'foliage',needles:'foliage'};
  let metalSound='metal',finishName='grass';
  let style=finishes.grass;
  function recordSound(){
    let kind=impactSurfaces[finishName]??surfaceRanges.at(-1).kind;
    if(kind==='metal')kind=metalSound;
    const last=soundRanges.at(-1),first=indices.length/3;
    if(last.first===first)last.kind=kind;
    else if(last.kind!==kind)soundRanges.push({first,kind});
  }
  function finish(name){
    finishName=name??defaults[surfaceRanges.at(-1).kind];
    style=finishes[finishName]??finishes.none;
    recordSound();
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
    const start=vertices;
    const grassEdge=style===finishes.grass&&surfaceRanges.at(-1).kind==='earth';
    for(const [x,y,z,shade=1,selfLit=0,localTint] of d?[a,b,c,d]:[a,b,c]){
      const i=vertices++%pageSize;
      if(i===0)nextPage();
      page.position[3*i]=x;page.position[3*i+1]=y;page.position[3*i+2]=z;
      page.grainUV[2*i]=(x*along.x+y*along.y+z*along.z)*style.uScale;
      page.grainUV[2*i+1]=(x*across.x+y*across.y+z*across.z)*style.vScale;
      page.finishStyle[2*i]=style.channel;page.finishStyle[2*i+1]=style.gain;
      const rgb=localTint===undefined?faceTint:linearTint(localTint);
      const t=tintSize*i;
      page.tint[t]=Math.round(rgb[0]*shade);page.tint[t+1]=Math.round(rgb[1]*shade);
      page.tint[t+2]=Math.round(rgb[2]*shade);
      if(hasLamps)page.tint[t+3]=Math.round((1-selfLit)*65535);
      const spill=perimeterFloodlight(x,z);
      const l=4*i;
      page.lightWeights[l]=sky;page.lightWeights[l+1]=key;page.lightWeights[l+2]=fill;
      // Covered terraces receive reflected light from the gallery and roof fixtures.
      // Their longitudinal falloff is applied once to the finished colour below.
      const fieldLight=fadeAtHalfway?Math.max(.48,spill):pitchFloodlight(x,z,spill);
      page.lightWeights[l+3]=Math.round(255*fieldLight);
      // Match the flat grass on the inner lip, then bring in the bank's own colour.
      if(grassEdge){
        const outside=Math.max(0,Math.abs(x)-FB.halfWidth,-z-FB.halfLength);
        const edge=Math.max(0,1-Math.max(0,y)/.77)*Math.max(0,Math.min(1,(18-outside)/6));
        page.bankEdge[i]=Math.round(255*edge);
      }
    }
    indices.push(start,start+1,start+2);
    if(d)indices.push(start,start+2,start+3);
  }
  const walkSurfaces=[];
  // Keep the ball on the visible metalwork. Walking can use a closed deck
  // where a foot or body otherwise fits between individual boards and braces.
  function withWalkSurface(drawDetails,drawWalkSurface,metalImpact='metal'){
    const first=indices.length/3,vertices=[];
    const previousMetal=metalSound;
    metalSound=metalImpact;recordSound();
    drawDetails(builder);
    metalSound=previousMetal;recordSound();
    const triangle=(a,b,c)=>vertices.push(...a,...b,...c);
    drawWalkSurface({triangle,quad(a,b,c,d){triangle(a,b,c);triangle(a,c,d);}});
    walkSurfaces.push({first,end:indices.length/3,
      position:new FT.BufferAttribute(new Float32Array(vertices),3)});
  }
  const seats=[],fixtures=[];
  const builder={triangle:(a,b,c,colour)=>face(a,b,c,null,colour),quad:face,surface,finish,withWalkSurface,
    vertexCount:()=>vertices,
    beginSeat:()=>indices.length/3,
    endSeat(first,kind){seats.push({first,end:indices.length/3,kind});},
    beginFixture:()=>indices.length/3,
    endFixture(first,kind,fixture,lighting){
      fixtures.push({first,end:indices.length/3,kind,fixture,...lighting});
    }
  };
  build(builder);
  const geometry=new FT.BufferGeometry();
  function attribute(name,ArrayType,size,normalized=false){
    const values=new ArrayType(vertices*size);
    for(let i=0;i<pages.length;i++){
      const offset=i*pageSize*size,source=pages[i][name];
      values.set(source.subarray(0,values.length-offset),offset);
    }
    geometry.setAttribute(name,new FT.BufferAttribute(values,size,normalized));
  }
  attribute('position',Float32Array,3);
  // A three-component woodland tint automatically supplies 1 for the fourth channel.
  attribute('tint',Uint16Array,tintSize,true);
  attribute('lightWeights',Uint8Array,4,true);
  attribute('bankEdge',Uint8Array,1,true);
  attribute('grainUV',Float32Array,2);
  attribute('finishStyle',Uint8Array,2);
  geometry.userData.surfaceRanges=surfaceRanges;
  geometry.userData.soundRanges=soundRanges;
  if(seats.length)geometry.userData.seats=seats;
  if(fixtures.length)geometry.userData.fixtures=fixtures;
  if(walkSurfaces.length)geometry.userData.walkSurfaces=walkSurfaces;
  geometry.userData.terrainTriangles=surfaceRanges[0].kind==='earth'?(surfaceRanges[1]?.first??indices.length/3):0;
  geometry.setIndex(indices);geometry.computeBoundingSphere();
  return makeSceneryMesh(field,name,geometry,fadeAtHalfway);
}

export function makeSceneryMesh(field,name,geometry,fadeAtHalfway) {
  const [grainMap,plantMap]=getSceneryMaps(field);
  const material=new FT.ShaderMaterial({
    defines:fadeAtHalfway?{STADIUM_EDGE:1}:{},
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
      #ifdef STADIUM_EDGE
        varying float fieldZ;
      #endif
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
        #ifdef STADIUM_EDGE
          fieldZ=position.z;
        #endif
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec3 litColour;
      varying vec4 detail;
      uniform sampler2D grainMap,plantMap;
      #ifdef STADIUM_EDGE
        varying float fieldZ;
        uniform vec3 horizon;
      #endif
      void main(){
        vec2 uv=detail.xy,dx=dFdx(uv),dy=dFdy(uv);
        int channel=int(detail.z+.5);
        vec4 tile=channel<4?textureGrad(grainMap,uv,dx,dy):textureGrad(plantMap,uv,dx,dy);
        float albedo=1.0+detail.w*(2.0*tile[channel%4]-1.0);
        gl_FragColor=vec4(litColour*albedo,1.0);
        #ifdef STADIUM_EDGE
          // Use the turf's fade after texturing. Wide roofs, narrow seat shells and
          // luminous lenses now have the same exposure at the same field position.
          float halfLight=smoothstep(0.0,${FB.halfwayFadeMetres.toFixed(1)},-fieldZ);
          gl_FragColor.rgb=mix(horizon,gl_FragColor.rgb,halfLight);
        #endif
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

export function createPineGround(field,fence) {
  const ground=makeGround(field,'Pine training ground',builder=>{
    buildPineVerge(builder);
    builder.surface('metal');
    buildPineFacilities(builder);
    buildPineFenceFrame(builder);
  },true);
  ground.add(fence?fence.clone(false):createFenceFabric(field));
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

export function createTerraceGrounds(field,options,sharedValley){
  // The valley and its floodlight are the same place across all three builds.
  // Share the GPU buffers while keeping each layout's seats and passages distinct.
  const valley=sharedValley??makeGround(field,'Stadium verge',builder=>{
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

export function createGrandstand(field,stage=7){
  const arena=stage>=8,final=stage===9;
  const name=final?'Finals Stadium':arena?'Floodlight Arena':'Grandstand';
  const back=grandstandProfile(arena,final).rear+.065;
  const lamps=[];
  let roomDetails=[];
  const wings=grandstandWings(final).map((modules,i)=>makeGround(field,name+' wing '+i,builder=>{
    for(const module of modules){
      const section={...module,arena,final};
      apron(builder,section,{back,pitchside:false});
      if(section.cornerAtRight===undefined)buildGrandstandDecks(builder,section);
      else buildGrandstandCorner(builder,section);
      if(section.tunnel)roomDetails=buildFinalTunnel(builder,section,field);
      buildGrandstandRoof(builder,section,lamps);
      buildGrandstandEndRails(builder,section,arena,final);
    }
  },true,true));
  const [ground,...sections]=wings;
  ground.name=name;
  for(const mesh of sections){mesh.userData.surface='scenery';ground.add(mesh);}
  for(const detail of roomDetails)ground.add(detail);
  ground.add(createSceneryHalos(name+' floodlights',halo=>{
    for(const {position,direction,width} of lamps)
      halo(position,width*1.10,arena?0xe9f2ff:0xffefd5,.16*pitchFloodlight(0,position[2],1),direction);
  }));
  return ground;
}
