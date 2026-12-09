import { FT } from "../../vendor/three.js";
import { FB, EXPLORE_LIMITS, SURROUNDINGS_OPTIONS } from "../config.js";
import { FootballPlayerVisuals } from "../player/visuals.js";
import { applyPitchPaint, PITCH_PAINT, perimeterFloodlight, pitchFloodlight, runoffOpacity } from "../render/markings.js";
import { makeGoalMap, makeTurfMap, makeRunoffMap, TURF_TILE_METRES } from "../render/pitch-surfaces.js";
import {buildGroundStage} from './ground-stage.js';
import {unpackGround} from './ground-transfer.js';
import {GroundUploads} from '../render/ground-uploads.js';
import {SurroundingCollisions} from '../physics/surrounding-collisions.js';
import {grandstandBounds} from './terrace-layout.js';
import {SeatDamage} from './seat-damage.js';

/* Floodlit full-size training pitch, reconstructed from the supplied reference. Units: metres. */
class FootballField {
  constructor(scene) {
    this.scene = scene;
    this.root = new FT.Group();
    this.root.name = 'Football pitch';
    scene.add(this.root);
    scene.background = new FT.Color(0x020309);
    this.geometries = new Set();
    this.materials = new Set();
    this.textures = new Set();
    this.matrix = new FT.Matrix4();
    this.translation = new FT.Vector3();
    this.scale = new FT.Vector3();
    this.quaternion = new FT.Quaternion();
    this._makeLighting();
    this._makePitch();
    this._makePracticeGrounds();
    this._makeGoals();
    this._makeBall();
    this.player=new FootballPlayerVisuals(this);
    // The turf and instanced frames span the pitch. The moving ball and its
    // flat shadow each have their own tight sphere for stereo frustum tests.
    this.turfMesh.frustumCulled=this.goalFrames.frustumCulled=this.goalJoints.frustumCulled=false;
  }

  geometry(geometry) { this.geometries.add(geometry); return geometry; }
  material(material) { this.materials.add(material); return material; }
  addMesh(geometry, material, parent = this.root) {
    const mesh = new FT.Mesh(this.geometry(geometry), material);
    parent.add(mesh);
    return mesh;
  }

  _makeLighting() {
    // The reference has an almost black sky but a brightly floodlit playing surface.
    // A baked grass light field avoids ten expensive shadowed spot lights in VR.
    this.skyLight = new FT.HemisphereLight(0xf3f6e8, 0x2d421d, 1.38);
    this.keyLight = new FT.DirectionalLight(0xf4f6ff, .9);
    this.fillLight = new FT.DirectionalLight(0xfff9df, .65);
    this.keyLight.position.set(-42,22,-28);
    this.fillLight.position.set(42,22,28);
    this.root.add(this.skyLight,this.keyLight,this.fillLight);
  }

  setSkyLighting(lighting,horizon) {
    this.skyLight.color.set(lighting.sky);
    this.skyLight.groundColor.set(lighting.ground);
    this.keyLight.color.set(lighting.key);
    this.fillLight.color.set(lighting.fill);
    this.pitchLighting.flood.value.set(lighting.pitch);
    this.pitchLighting.ambient.value.set(lighting.runoff).multiplyScalar(.28);
    this.pitchLighting.horizon.value.copy(horizon);
  }

  _makePracticeGrounds() {
    this.openGround=buildGroundStage(this,0);
    this.stageGrounds=new Array(SURROUNDINGS_OPTIONS.length-1);
    this.preparing=new Map();
    this.activeGround = null;
    this.surroundings = null;
    this.ballLimits = EXPLORE_LIMITS;
    this.collisionCache = new WeakMap();
    this.prepareGround(this.openGround);
  }

  hasGround(stage){return stage<1||stage>SURROUNDINGS_OPTIONS.length-1||!!this.stageGrounds[stage-1];}
  get practiceGround(){return this.stageGrounds[0];}
  get outpostGround(){return this.stageGrounds[1];}
  get pineGround(){return this.stageGrounds[2];}
  get terraceGrounds(){return this.stageGrounds.slice(3,6);}

  // A prepared ground stays detached until the menu choice or milestone commits.
  prepareStage(stage){
    if(this.hasGround(stage))return Promise.resolve(true);
    if(typeof Worker==='undefined'||this.workerFailed||this.disposed)return Promise.resolve(false);
    if(this.preparing.has(stage))return this.preparing.get(stage).promise;
    if(!this.stadiumWorker){
      try{
        const url=new URL('./stadium-worker.js',import.meta.url);
        url.search=new URL(import.meta.url).search;
        this.stadiumWorker=new Worker(url,{type:'module',name:'Stadium preparation'});
        this.workerTimeout=setTimeout(()=>this.stopStadiumWorker(),8000);
        this.stadiumWorker.onmessage=({data})=>{
          clearTimeout(this.workerTimeout);
          if(data.ready){this.workerReady=true;this.dispatchStage();return;}
          this.workerBusy=false;
          const entry=this.preparing.get(data.stage);
          if(!entry)return;
          this.preparing.delete(data.stage);
          try{
            if(!data.failed&&!this.hasGround(data.stage)){
              const ground=unpackGround(this,data);
              this.installGround(data.stage,ground,data.grid);
              (this.uploads??=new GroundUploads()).enqueue(ground);
            }
          }catch(error){console.warn('Stadium data unavailable',error);this.stopStadiumWorker();}
          finally{entry.resolve(this.hasGround(data.stage));this.dispatchStage();}
        };
        this.stadiumWorker.onerror=event=>{console.warn('Stadium worker unavailable',event.message);this.stopStadiumWorker();};
        this.stadiumWorker.onmessageerror=()=>this.stopStadiumWorker();
      }catch{this.stopStadiumWorker();return Promise.resolve(false);}
    }
    let resolve;
    const promise=new Promise(done=>{resolve=done;});
    this.preparing.set(stage,{resolve,promise});
    this.dispatchStage();
    return promise;
  }

  dispatchStage(){
    if(!this.workerReady||this.workerBusy||!this.preparing.size)return;
    // Prioritise the newest menu selection while retaining any run prefetch.
    const stage=Array.from(this.preparing.keys()).at(-1);
    this.workerBusy=true;
    this.workerTimeout=setTimeout(()=>this.stopStadiumWorker(),8000);
    try{this.stadiumWorker.postMessage(stage);}catch{this.stopStadiumWorker();}
  }

  stopStadiumWorker(){
    this.workerFailed=true;this.workerReady=false;clearTimeout(this.workerTimeout);
    this.stadiumWorker?.terminate();this.stadiumWorker=null;
    for(const entry of this.preparing.values())entry.resolve(false);
    this.preparing.clear();
  }

  installGround(stage,ground,grid){
    const collider=this.prepareGround(ground,grid);
    if(stage>=7)collider.standBounds=grandstandBounds(stage);
    this.stageGrounds[stage-1]=ground;
    return ground;
  }

  prepareGround(ground,grid) {
    ground.visible = false;
    const collider = new SurroundingCollisions(ground,null,grid);
    collider.openPitch = ground === this.openGround;
    this.collisionCache.set(ground,collider);
    ground.traverse(mesh => {
      if (!mesh.isMesh) return;
      this.geometry(mesh.geometry);
      this.material(mesh.material);
      if (mesh.material.map) this.textures.add(mesh.material.map);
    });
    return collider;
  }

  restoreSeats(keepWarm=true) {
    this.surroundings?.seatDamage?.reset(keepWarm);
    this.surroundings?.resetSeatDamage();
  }

  setPracticeGroundStage(stage) {
    const prepared=this.hasGround(stage);
    let next=stage<0?null:(this.stageGrounds[stage-1]??this.openGround);
    if(prepared && this.activeGround===next)return false;
    if (this.activeGround) {
      this.restoreSeats(false);
      this.surroundings.seatDamage=null;
      this.activeGround.visible = false;
      this.activeGround.removeFromParent();
    }
    // The fallback builds collision planes directly from the shared fence and
    // verge geometry. Restore the departing stadium before reading those indices.
    if(!prepared)next=this.installGround(stage,buildGroundStage(this,stage));
    if (next) {
      next.visible = true;
      this.root.add(next);
    }
    this.activeGround = next;
    this.surroundings = next ? this.collisionCache.get(next) : null;
    if(next && next!==this.openGround)this.surroundings.seatDamage=new SeatDamage(next,this.surroundings);
    const bounds=this.surroundings?.standBounds;
    this.ballLimits=bounds?{halfWidth:Math.max(EXPLORE_LIMITS.halfWidth,bounds.outerX),
      backZ:Math.min(EXPLORE_LIMITS.backZ,bounds.backZ)}:EXPLORE_LIMITS;
    this.pitchLighting.trainingLamp.value = next?.userData.floodlight ?? 0;
    const hasPerimeter = !!next && next !== this.openGround;
    this.pitchLighting.groundPresent.value = hasPerimeter ? 1 : 0;
    this.pitchLighting.useRunoffGrass.value = hasPerimeter && stage < 7;
    if(!hasPerimeter)this.player?.material?.color.setScalar(1);
    return true;
  }

  _makePitch() {
    this.grassTexture=makeTurfMap();
    const runoffMap=makeRunoffMap();
    this.textures.add(this.grassTexture);this.textures.add(runoffMap);
    const material=this.material(applyPitchPaint(new FT.MeshBasicMaterial({map:this.grassTexture,color:0xffffff,vertexColors:true}),runoffMap));
    this.pitchLighting=material.userData.pitchLighting;
    const positions=[],colours=[],uvs=[];
    const surface=(x,z)=>{
      const fade=perimeterFloodlight(x,z);
      const stripe=(Math.floor((z+FB.halfLength)/(FB.length/12))&1)?.90:1.15;
      const cross=(Math.floor((x+FB.halfWidth)/(FB.width/8))&1)?.985:1.025;
      // Broad, subtle light pools fade smoothly into the unlit run-off area.
      const pool=1+.055*Math.cos(z*Math.PI/27)*Math.min(1,Math.abs(x)/FB.halfWidth);
      return Math.max(.004,fade*stripe*cross*pool);
    };
    const vertex=(x,z,shade)=>{
      positions.push(x,0,z);
      uvs.push(x/TURF_TILE_METRES,z/TURF_TILE_METRES);
      const value=shade??surface(x,z);colours.push(value,value,value);
    };
    // Grid cuts follow mowing edges exactly; there are no overlapping ground planes.
    const xs=[-160,-90,-60,-52,-46,-41,-38,-FB.halfWidth],zs=[-180,-110,-82,-70,-64,-60,-56,-FB.halfLength];
    for(let i=1;i<8;i++)xs.push(-FB.halfWidth+i*FB.width/8);xs.push(FB.halfWidth,38,41,46,52,60,90,160);
    for(let i=1;i<12;i++)zs.push(-FB.halfLength+i*FB.length/12);zs.push(FB.halfLength,56,60,64,70,82,110,180);
    // A separate cell colour preserves the reference's clearly cut mowing bands.
    for(let iz=0;iz<zs.length-1;iz++)for(let ix=0;ix<xs.length-1;ix++){
      const x1=xs[ix],x2=xs[ix+1],z1=zs[iz],z2=zs[iz+1],inside=x1>=-FB.halfWidth&&x2<=FB.halfWidth&&z1>=-FB.halfLength&&z2<=FB.halfLength;
      const shade=inside?surface((x1+x2)/2,(z1+z2)/2):null;
      for(const [x,z]of[[x1,z1],[x2,z2],[x2,z1],[x1,z1],[x1,z2],[x2,z2]]){
        vertex(x,z,shade);
      }
    }
    const geometry=new FT.BufferGeometry();geometry.setAttribute('position',new FT.BufferAttribute(new Float32Array(positions),3));
    geometry.setAttribute('color',new FT.BufferAttribute(new Float32Array(colours),3));geometry.setAttribute('uv',new FT.BufferAttribute(new Float32Array(uvs),2));
    this.turfMesh=this.addMesh(geometry,material);this.turfMesh.name='Floodlit mown turf';

    // The opaque turf shader owns the paint, including filtered distant coverage.
    // No independent thin triangles or second depth surface can break up a line.
    this.pitchBounds = {width: FB.width, length: FB.length, lineWidth: PITCH_PAINT.lineWidth};
  }

  _makeGoals() {
    const enamel = makeGoalMap();
    this.textures.add(enamel);
    const frameMaterial = this.material(new FT.MeshStandardMaterial({
      map: enamel, color: 0xf4f5ee, roughness: .72, metalness: .06
    }));
    const frameGeometry = this.geometry(new FT.CylinderGeometry(1, 1, 1, 24));
    const frames = new FT.InstancedMesh(frameGeometry, frameMaterial, 3);
    const jointGeometry = this.geometry(new FT.SphereGeometry(1, 24, 12));
    const joints = new FT.InstancedMesh(jointGeometry, frameMaterial, 2);
    const half = FB.goalWidth * .5 + FB.postRadius;
    const top = FB.goalHeight + FB.postRadius;
    const z = -FB.halfLength;
    for (let post=0; post<2; post++) {
      const x = post===0 ? -half : half;
      this.translation.set(x, top * .5, z);
      this.quaternion.identity();
      this.scale.set(FB.postRadius, top, FB.postRadius);
      this.matrix.compose(this.translation, this.quaternion, this.scale);
      frames.setMatrixAt(post, this.matrix);
      // The collision capsules include the two rounded outer corners.
      this.translation.set(x, top, z);
      this.scale.setScalar(FB.postRadius);
      this.matrix.compose(this.translation, this.quaternion, this.scale);
      joints.setMatrixAt(post, this.matrix);
    }
    this.translation.set(0, top, z);
    this.quaternion.setFromAxisAngle(new FT.Vector3(0, 0, 1), Math.PI / 2);
    this.scale.set(FB.postRadius, half * 2, FB.postRadius);
    this.matrix.compose(this.translation, this.quaternion, this.scale);
    frames.setMatrixAt(2, this.matrix);
    frames.instanceMatrix.needsUpdate = true;
    joints.instanceMatrix.needsUpdate = true;
    this.root.add(frames, joints);
    this.goalFrames = frames;
    this.goalJoints = joints;

    this.goalBounds = {innerWidth: FB.goalWidth, innerHeight: FB.goalHeight, depth: FB.goalDepth,
      postX: half, crossbarY: top, lineZ: FB.halfLength};
  }

  _makeBall() {
    // Twelve pentagons and twenty hexagons, projected onto a sphere. A single draw call.
    const phi = (1 + Math.sqrt(5)) / 2;
    const original = [[-1,phi,0],[1,phi,0],[-1,-phi,0],[1,-phi,0],
      [0,-1,phi],[0,1,phi],[0,-1,-phi],[0,1,-phi],[phi,0,-1],[phi,0,1],[-phi,0,-1],[-phi,0,1]];
    const points = original.map(p => new FT.Vector3(...p));
    const neighbours = points.map(() => []), faces = [];
    for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) {
      if (Math.abs(points[a].distanceToSquared(points[b]) - 4) < .001) {
        neighbours[a].push(b); neighbours[b].push(a);
      }
    }
    for (let a = 0; a < 12; a++) for (const b of neighbours[a]) if (b > a) {
      for (const c of neighbours[a]) if (c > b && neighbours[b].includes(c)) faces.push([a, b, c]);
    }
    const truncate = (a, b) => points[a].clone().multiplyScalar(2).add(points[b]).normalize();
    const panels = [];
    for (let a = 0; a < 12; a++) {
      const normal = points[a].clone().normalize();
      const tangent = truncate(a, neighbours[a][0]).addScaledVector(normal, -truncate(a, neighbours[a][0]).dot(normal)).normalize();
      const bitangent = new FT.Vector3().crossVectors(normal, tangent);
      const vertices = neighbours[a].map(b => truncate(a, b));
      vertices.sort((u, v) => Math.atan2(u.dot(bitangent), u.dot(tangent)) - Math.atan2(v.dot(bitangent), v.dot(tangent)));
      panels.push({vertices, black: true});
    }
    for (const [a, b, c] of faces) panels.push({vertices: [truncate(a,b),truncate(b,a),truncate(b,c),truncate(c,b),truncate(c,a),truncate(a,c)], black:false});
    const positions = [], normals = [], colours = [];
    const light = new FT.Color(0xf3f3df), dark = new FT.Color(0x111917);
    const triangle = (a, b, c, colour, level) => {
      if (level > 0) {
        const ab = a.clone().add(b).normalize(), bc = b.clone().add(c).normalize(), ca = c.clone().add(a).normalize();
        triangle(a, ab, ca, colour, level-1); triangle(ab, b, bc, colour, level-1);
        triangle(ca, bc, c, colour, level-1); triangle(ab, bc, ca, colour, level-1); return;
      }
      const cross = b.clone().sub(a).cross(c.clone().sub(a));
      const order = cross.dot(a) >= 0 ? [a,b,c] : [a,c,b];
      for (const point of order) {
        positions.push(point.x * FB.ballRadius, point.y * FB.ballRadius, point.z * FB.ballRadius);
        normals.push(point.x, point.y, point.z); colours.push(colour.r, colour.g, colour.b);
      }
    };
    for (const panel of panels) {
      const center = new FT.Vector3(); for (const p of panel.vertices) center.add(p); center.normalize();
      for (let i = 0; i < panel.vertices.length; i++) triangle(center, panel.vertices[i], panel.vertices[(i+1)%panel.vertices.length], panel.black ? dark : light, 1);
    }
    const geometry = this.geometry(new FT.BufferGeometry());
    geometry.setAttribute('position', new FT.BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new FT.BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute('color', new FT.BufferAttribute(new Float32Array(colours), 3));
    this.ballMaterial = this.material(new FT.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.78,metalness:0}));
    this.fadingBallMaterial = this.material(this.ballMaterial.clone());
    this.fadingBallMaterial.transparent = true;
    this.fadingBallMaterial.depthWrite = false;
    this.ballMesh = new FT.Mesh(geometry, this.ballMaterial);
    this.ballMesh.name = 'Football'; this.ballMesh.position.set(0, FB.ballRadius, 0);
    this.root.add(this.ballMesh);

    const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=128;
    const sc=shadowCanvas.getContext('2d'),gradient=sc.createRadialGradient(64,64,10,64,64,62);
    gradient.addColorStop(0,'rgba(0,0,0,.75)');gradient.addColorStop(.35,'rgba(0,0,0,.48)');gradient.addColorStop(1,'rgba(0,0,0,0)');
    sc.fillStyle=gradient;sc.fillRect(0,0,128,128);const shadowMap=new FT.CanvasTexture(shadowCanvas);this.textures.add(shadowMap);
    this.ballShadowMaterial=this.material(new FT.MeshBasicMaterial({map:shadowMap,color:0x0b1806,transparent:true,opacity:.72,depthWrite:false,side:2,forceSinglePass:true}));
    this.ballShadow=new FT.Mesh(this.geometry(new FT.PlaneGeometry(2,2)),this.ballShadowMaterial);
    this.shadowNormal=new FT.Vector3(0,1,0);this.shadowAxis=new FT.Vector3(0,0,1);
    this.ballShadow.rotation.x=-Math.PI/2;this.ballShadow.scale.set(.19,.19,1);this.ballShadow.position.y=.014;this.root.add(this.ballShadow);
    this.ballPanelCounts = {pentagons: 12, hexagons: 20};
  }

  exteriorLight(color,x,z,perimeter) {
    const halfLight=pitchFloodlight(x,z,1),base=halfLight*perimeter,skyAmount=(1-perimeter)*halfLight;
    const ambient=this.pitchLighting.ambient.value;
    let lamp=0;
    if(this.pitchLighting.trainingLamp.value){
      const beam=Math.max(0,1-((x+35.6)*.10)**2-((z+47)*.13)**2);
      lamp=this.pitchLighting.trainingLamp.value*beam*beam;
    }
    return color.setRGB(base+skyAmount*(.12+.92*ambient.r)+lamp*.8,base+skyAmount*(.12+.92*ambient.g)+lamp*.38,
      base+skyAmount*(.12+.92*ambient.b)+lamp*.09);
  }

  updateBall(ball) {
    this.ballMesh.position.copy(ball.position);
    this.ballMesh.quaternion.copy(ball.orientation);
    const {x,z} = ball.position, perimeter = perimeterFloodlight(x,z);
    const light = pitchFloodlight(x,z,perimeter);
    const exterior=this.surroundings&&(Math.abs(x)>FB.halfWidth||z<-FB.halfLength);
    const hasPerimeter=this.surroundings&&!this.surroundings.openPitch;
    const outerDistance=Math.max(0,Math.abs(x)-this.ballLimits.halfWidth,this.ballLimits.backZ-z);
    const opacity = runoffOpacity(exterior && hasPerimeter ? Math.max(perimeter,Math.max(0,1-outerDistance/8)) : perimeter,z);
    // Keep the opaque depth pass for play. In deep shade let the turf or sky
    // show through the ball, including the specular highlights on its panels.
    const material = opacity < 1 ? this.fadingBallMaterial : this.ballMaterial;
    material.color.setScalar(light);
    if(hasPerimeter){
      this.exteriorLight(material.color,x,z,perimeter);
      const foot=this.player.feet[0]?.root.position;
      if(foot){
        if(Math.abs(foot.x)>FB.halfWidth||foot.z<-FB.halfLength||this.pitchLighting.trainingLamp.value&&foot.x< -25&&foot.z<-34)
          this.exteriorLight(this.player.material.color,foot.x,foot.z,perimeterFloodlight(foot.x,foot.z));
        else this.player.material.color.setScalar(1);
      }
    }
    material.opacity = opacity;
    this.ballMesh.material = material;
    this.ballMesh.visible = this.ballShadow.visible = opacity > 0;
    this.shadowNormal.set(0,1,0);
    const floor=exterior ? this.surroundings.floorHeight(x,z,ball.position.y+.02,this.shadowNormal) : 0;
    const height = Math.max(0,ball.position.y-FB.ballRadius-floor);
    const scale = .19 + Math.sqrt(Math.min(height,12))*.038;
    this.ballShadow.position.set(x,floor,z).addScaledVector(this.shadowNormal,.014);
    this.ballShadow.quaternion.setFromUnitVectors(this.shadowAxis,this.shadowNormal);
    this.ballShadow.scale.set(scale,scale,1);
    this.ballShadowMaterial.opacity = .72 * (exterior?Math.max(light,.16):light) * opacity / (1+height*.28);
  }

  makeFoot(hand) { return this.player.makeFoot(hand); }


  dispose() {
    this.disposed=true;this.stopStadiumWorker();this.uploads?.dispose();
    this.surroundings?.seatDamage?.reset();
    this.player.dispose();
    this.root.removeFromParent();
    for(const geometry of this.geometries)geometry.dispose();
    for(const material of this.materials)material.dispose();
    for(const texture of this.textures)texture.dispose();
    this.geometries.clear();this.materials.clear();this.textures.clear();
    this.surroundings=null;this.collisionCache=new WeakMap();
  }
}

export { FootballField };
