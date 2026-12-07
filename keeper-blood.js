import {FT} from '../../vendor/three.js';
import {FB} from '../config.js';
import {pitchFloodlight} from './markings.js';

const MAX_DROPS=192, MAX_STAINS=512, MAX_SOURCES=24, DRY_SECONDS=22;
const FLOWS={
  sever:{volume:1,width:1,spray:1,reach:.24,stretch:3.5,pace:1},
  chip:{volume:.43,width:.24,spray:.22,reach:.036,stretch:1.7,pace:.30},
  hole:{volume:.84,width:.36,spray:.32,reach:.057,stretch:2.1,pace:.42}
};
const UP=new FT.Vector3(0,1,0);

// Four irregular footprints with feathered edges and smaller spots. Use the same
// mipmapped ink mask for all deposits so individual drops never add draw calls.
function makeStainMask(){
  const tile=64,side=tile*2,data=new Uint8Array(side*side*4);
  let seed=819;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let variant=0;variant<4;variant++){
    const phase=random()*6.28,rim=Array.from({length:64},()=>random());
    const satellites=Array.from({length:12},()=>{
      const angle=random()*Math.PI*2,rad=.64+random()*.18;
      return [rad*Math.cos(angle),rad*Math.sin(angle),.018+random()*.066];
    });
    for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
      const px=(x+.5)/tile*2-1,py=(y+.5)/tile*2-1;
      const angle=Math.atan2(py,px),ring=(angle/Math.PI*.5+.5)*64,k=Math.floor(ring),f=ring-k;
      const radius=.60+.11*Math.sin(3*angle+phase)+.065*Math.cos(7*angle-phase)+
        .055*(rim[k%64]*(1-f)+rim[(k+1)%64]*f);
      let inside=radius-Math.hypot(px,py);
      for(const [sx,sy,r] of satellites)inside=Math.max(inside,r-Math.hypot(px-sx,py-sy));
      const i=4*((y+Math.floor(variant/2)*tile)*side+x+(variant%2)*tile);
      data[i]=Math.round(255*Math.max(0,Math.min(1,(inside+.032)*17))*(.86+random()*.14));
      data[i+1]=Math.round(255*random());data[i+3]=255;
    }
  }
  const map=new FT.DataTexture(data,side,side);
  map.minFilter=1008;map.magFilter=FT.LinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

function makeTurfMaterial(field,mask,clock){
  return new FT.ShaderMaterial({
    uniforms:{inkMask:{value:mask},grass:{value:field.grassTexture},flood:field.pitchLighting.flood,clock},
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`uniform float clock;
      varying vec2 stampUV; varying vec2 pitchUV; varying float wet; varying float light;
      void main(){
        vec4 point=modelMatrix*instanceMatrix*vec4(position,1.);
        vec2 cell=vec2(mod(instanceColor.g,2.),floor(instanceColor.g*.5));
        stampUV=(uv+cell)*.5; pitchUV=point.xz/2.25;
        wet=1.-smoothstep(1.,22.,clock-instanceColor.r); light=instanceColor.b;
        gl_Position=projectionMatrix*viewMatrix*point;
      }`,
    fragmentShader:`uniform sampler2D inkMask; uniform sampler2D grass; uniform vec3 flood;
      varying vec2 stampUV; varying vec2 pitchUV; varying float wet; varying float light;
      void main(){
        vec2 ink=texture2D(inkMask,stampUV).rg; if(ink.r<.025)discard;
        float blades=texture2D(grass,pitchUV).g;
        vec3 pigment=mix(vec3(.051,.006,.004),vec3(.145,.008,.011),wet);
        pigment*=.67+2.*blades;
        pigment+=vec3(.010,.006,.005)*wet*ink.g*blades;
        gl_FragColor=vec4(pigment*flood*light,ink.r*(.79+.13*wet));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}

class KeeperBlood {
  constructor(field,keeper){
    this.keeper=keeper;
    this.sources=[];this.drops=[];this.spare=[];this.stains=[];
    this.seed=65471;this.serial=0;this.clock={value:0};this.lastDeposit=-Infinity;
    this.point=new FT.Vector3();this.vector=new FT.Vector3();this.scale=new FT.Vector3();
    this.rotation=new FT.Quaternion();this.matrix=new FT.Matrix4();this.colour=new FT.Color();
    this.mask=makeStainMask();
    const floorGeo=new FT.PlaneGeometry(1,1).rotateX(-Math.PI*.5);
    this.ground=new FT.InstancedMesh(floorGeo,makeTurfMaterial(field,this.mask,this.clock),MAX_STAINS);
    this.ground.name='Blood soaked into turf';
    // Create the optional attribute before the shader is compiled. These three
    // values store the deposit time, mask variation and local floodlight.
    this.ground.setColorAt(0,this.colour.setRGB(0,0,1));
    this.ground.instanceColor.setUsage(35048);
    // Rounded ends with a parallel middle keep neighbouring pieces of the
    // stream connected. Free-falling droplets use this same small capsule.
    const liquidGeo=new FT.SphereGeometry(1,8,8),vertices=liquidGeo.getAttribute('position');
    for(let i=0;i<vertices.count;i++){
      const y=vertices.getY(i);
      vertices.setY(i,Math.abs(y)<1e-6?0:Math.sign(y)*.67+.33*y);
    }
    this.fluid=new FT.InstancedMesh(liquidGeo,new FT.MeshStandardMaterial({
      color:0x891321,roughness:.37,metalness:.01
    }),MAX_DROPS+MAX_SOURCES);
    this.fluid.name='Keeper blood in flight';
    for(const batch of [this.ground,this.fluid]){
      batch.count=0;batch.visible=false;batch.frustumCulled=false;
      batch.instanceMatrix.setUsage(35048);field.root.add(batch);
    }
  }
  random(){
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
    return this.seed/4294967296;
  }
  hit(part,position,direction,kind='sever'){
    if(this.keeper.graphicViolence===false||!position||!direction||this.sources.some(s=>s.part===part))return;
    const axis=new FT.Vector3().copy(direction).normalize();
    const shape=FLOWS[kind]||FLOWS.sever,flow=shape.volume,ends=kind==='sever'?2:1;
    for(let end=0;end<ends;end++){
      if(this.sources.length>=MAX_SOURCES)this.sources.shift();
      this.sources.push({part,detached:end===1,axis,shape,age:0,credit:1,last:null,serial:0,phase:this.random()*6.28,
        position:position.clone(),anchor:position.clone(),motion:new FT.Vector3()});
    }
    // The initial impact scatters separate drops. The slow, connected flow
    // comes from the moving cut surface over the next few seconds.
    for(let i=0;i<Math.round(18*flow);i++){
      const spread=1.3+this.random()*.9,pace=.8+this.random()*3.4;
      this.vector.copy(axis).multiplyScalar(pace);
      this.vector.x+=(this.random()-.5)*spread*2;this.vector.z+=(this.random()-.5)*spread*2;
      this.vector.y+=.25+this.random()*1.35;
      this.spawn(position,this.vector,(.009+this.random()*.018)*shape.spray,null,shape);
    }
  }
  spawn(position,velocity,radius,source,shape=FLOWS.sever){
    if(this.drops.length>=MAX_DROPS)return;
    const d=this.spare.pop()||{position:new FT.Vector3(),velocity:new FT.Vector3()};
    d.position.copy(position);d.velocity.copy(velocity);d.radius=radius;d.serial=++this.serial;
    d.previous=source?.last;d.previousSerial=source?.serial;d.shape=shape;d.alive=true;
    if(source){source.last=d;source.serial=d.serial;}
    this.drops.push(d);
  }
  deposit(d){
    const {x,z}=d.position,light=pitchFloodlight(x,z);
    if(light<.035)return;
    const amount=d.radius*(1.7+this.random());
    let near=null,nearest=Infinity,smallest=null,smallestScore=Infinity;
    for(const stain of this.stains){
      const dist=(stain.x-x)**2+(stain.z-z)**2;
      if(dist<nearest){nearest=dist;near=stain;}
      if(this.stains.length===MAX_STAINS){
        const score=stain.radius+.30*Math.max(0,1-(this.clock.value-stain.time)/2);
        if(score<smallestScore){smallestScore=score;smallest=stain;}
      }
    }
    const threshold=near?Math.min(.29,near.radius*.80+.045):0;
    if(!near||nearest>threshold*threshold){
      if(smallest){
        // Reclaim a dry, small spot. Fold its ink into an overlapping patch
        // when possible. Fresh drops always land at their physical coordinates.
        let neighbour=null,closest=Infinity;
        for(const other of this.stains){
          if(other===smallest)continue;
          const dd=(other.x-smallest.x)**2+(other.z-smallest.z)**2;
          if(dd<closest&&dd<(other.radius+smallest.radius)**2){neighbour=other;closest=dd;}
        }
        if(neighbour){
          neighbour.radius=Math.min(.54,Math.hypot(neighbour.radius,smallest.radius));
          this.placeStain(neighbour);
        }
        near=smallest;
      }else{
        near={index:this.stains.length};this.stains.push(near);
      }
      near.x=x;near.z=z;near.light=light;near.radius=amount+.018;
      near.stretch=1.05+this.random()*.38;near.variant=Math.floor(this.random()*4);
      near.angle=Math.atan2(-d.velocity.z,d.velocity.x)+(this.random()-.5)*1.2;
    }else{
      // Drops in the same spot soak together, becoming a wider patch.
      near.radius=Math.min(.54,Math.sqrt(near.radius*near.radius+amount*amount*1.5));
    }
    near.time=this.lastDeposit=this.clock.value;this.placeStain(near);
    this.ground.count=this.stains.length;this.ground.visible=true;
    this.ground.instanceMatrix.needsUpdate=true;this.ground.instanceColor.needsUpdate=true;
  }
  placeStain(stain){
    this.point.set(stain.x,.001,stain.z);this.rotation.setFromAxisAngle(UP,stain.angle);
    this.scale.set(stain.radius*2.65*stain.stretch,1,stain.radius*2.65);
    this.ground.setMatrixAt(stain.index,this.matrix.compose(this.point,this.rotation,this.scale));
    this.ground.setColorAt(stain.index,this.colour.setRGB(stain.time,stain.variant,stain.light));
  }
  renderDrop(a,b,radius,index){
    this.vector.subVectors(b,a);
    const distance=this.vector.length();
    this.point.addVectors(a,b).multiplyScalar(.5);
    if(distance>.0001)this.rotation.setFromUnitVectors(UP,this.vector.multiplyScalar(1/distance));
    else this.rotation.identity();
    this.scale.set(radius,Math.max(radius,distance*.59),radius);
    this.fluid.setMatrixAt(index,this.matrix.compose(this.point,this.rotation,this.scale));
  }
  update(dt){
    if(!(dt>0)||!Number.isFinite(dt))return;
    if(!this.sources.length&&!this.drops.length){
      if(this.clock.value<this.lastDeposit+DRY_SECONDS)this.clock.value+=dt;
      return;
    }
    this.clock.value+=dt;
    for(let i=this.sources.length-1;i>=0;i--){
      const s=this.sources[i];s.age+=dt;
      const shape=s.shape,duration=(s.detached?2.25:4.1)*shape.volume;
      if(s.age>=duration||!this.keeper.woundPosition(s.part,s.anchor,s.detached)){
        this.sources.splice(i,1);continue;
      }
      s.motion.subVectors(s.anchor,s.position).multiplyScalar(1/dt).clampLength(0,4);
      const fade=1-s.age/duration,pulse=.63+.37*Math.sin(s.age*9.2+.6)**2;
      const rate=(s.detached?21:39)*(.25+.75*fade)*pulse*shape.volume;
      s.credit+=rate*dt;
      while(s.credit>=1){
        s.credit--;
        const along=1-Math.min(1,s.credit/(rate*dt));
        this.point.lerpVectors(s.position,s.anchor,along);
        this.vector.copy(s.axis).multiplyScalar((s.detached?.7:1)*(1.8*Math.exp(-s.age/.55)+.16)*pulse*shape.pace);
        this.vector.addScaledVector(s.motion,.65);this.vector.y-=.32;
        this.vector.x+=.095*Math.sin(6.3*s.age+s.phase)+(this.random()-.5)*.045;
        this.vector.z+=.09*Math.cos(5.1*s.age+s.phase)+(this.random()-.5)*.045;
        this.spawn(this.point,this.vector,(s.detached?.014:.021)*(.55+.45*fade)*(.85+.30*this.random())*shape.width,s,shape);
      }
      s.position.copy(s.anchor);
    }
    for(let i=this.drops.length-1;i>=0;i--){
      const d=this.drops[i];
      d.position.addScaledVector(d.velocity,dt);d.position.y-=.5*FB.gravity*dt*dt;
      d.velocity.y-=FB.gravity*dt;
      if(d.position.y<=d.radius*.5){
        this.deposit(d);d.alive=false;d.previous=null;
        this.spare.push(d);this.drops[i]=this.drops[this.drops.length-1];this.drops.pop();
      }
    }
    let count=0;
    for(const d of this.drops){
      const previous=d.previous,reach=d.shape.reach;
      const gap=previous?.alive&&previous.serial===d.previousSerial?d.position.distanceToSquared(previous.position):Infinity;
      if(gap<reach*reach){
        const taper=d.shape===FLOWS.sever?1:1-.48*gap/(reach*reach);
        this.renderDrop(d.position,previous.position,d.radius*taper,count++);
      }else{
        this.point.copy(d.position);
        this.vector.copy(d.velocity).normalize();
        this.rotation.setFromUnitVectors(UP,this.vector);
        this.scale.set(d.radius,d.radius*Math.min(d.shape.stretch,1+d.velocity.length()*.50),d.radius);
        this.fluid.setMatrixAt(count++,this.matrix.compose(this.point,this.rotation,this.scale));
      }
    }
    for(const s of this.sources){
      const reach=Math.min(.20,s.shape.reach);
      if(s.last?.alive&&s.last.serial===s.serial&&s.position.distanceToSquared(s.last.position)<reach*reach){
        this.renderDrop(s.position,s.last.position,s.last.radius,count++);
      }
    }
    this.fluid.count=count;this.fluid.visible=count>0;
    if(count)this.fluid.instanceMatrix.needsUpdate=true;
  }
  clearSources(){this.sources.length=0;}
  clear(){
    this.clearSources();
    for(const d of this.drops){d.alive=false;d.previous=null;this.spare.push(d);}
    this.drops.length=this.stains.length=0;this.lastDeposit=-Infinity;this.clock.value=0;
    this.fluid.count=this.ground.count=0;this.fluid.visible=this.ground.visible=false;
  }
  dispose(){
    this.clear();
    for(const batch of [this.fluid,this.ground]){
      batch.removeFromParent();batch.dispose();batch.material.dispose();batch.geometry.dispose();
    }
    this.mask.dispose();
  }
}
export {KeeperBlood};
