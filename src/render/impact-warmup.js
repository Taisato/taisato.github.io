import {FT} from '../../vendor/three.js';

// The driver can defer linking and buffer uploads until the first draw. Submit
// the rare impact materials to a single pixel while the launcher is loading.
export function warmImpactRendering(renderer,scene,keeper,blood,netVisual){
  if(!renderer.compile||!renderer.setRenderTarget)return;
  const stage=new FT.Scene(),camera=new FT.PerspectiveCamera(60,1,.01,10);
  scene.traverseVisible(object=>{if(object.isLight)stage.add(object.clone(false));});
  camera.position.z=2;

  const patch=new FT.PlaneGeometry(1,1),vertices=patch.attributes.position.count;
  patch.setAttribute('color',new FT.BufferAttribute(new Float32Array(vertices*3).fill(1),3));
  patch.setAttribute('skinIndex',new FT.BufferAttribute(new Uint16Array(vertices*4),4));
  const weights=new Float32Array(vertices*4);
  for(let i=0;i<vertices;i++)weights[i*4]=1;
  patch.setAttribute('skinWeight',new FT.BufferAttribute(weights,4));
  const capMaterial=keeper.injuries.material,cutMaterial=keeper.wounds.material('cut');
  for(const material of [capMaterial,cutMaterial,keeper.wounds.material('mark')]){
    const skin=new FT.SkinnedMesh(patch,material);
    skin.bind(keeper.visual.skeleton,new FT.Matrix4());
    stage.add(skin);
  }
  stage.add(new FT.Mesh(patch,capMaterial),new FT.Mesh(patch,cutMaterial));

  for(const batch of [blood.fluid,blood.ground]){
    const sample=new FT.InstancedMesh(batch.geometry,batch.material,1);
    sample.instanceMatrix=batch.instanceMatrix;
    sample.instanceColor=batch.instanceColor;
    stage.add(sample);
  }
  const frays=netVisual.goals.map(goal=>goal.frayMesh.geometry);
  const ranges=frays.map(g=>({...g.drawRange}));
  for(const g of frays)stage.add(new FT.Mesh(g,netVisual.frayMaterial));
  for(const mesh of stage.children)mesh.frustumCulled=false;

  const target=new FT.WebGLRenderTarget(1,1,{colorSpace:FT.LinearSRGBColorSpace});
  const previous=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel();
  const xrEnabled=renderer.xr.enabled;
  try{
    renderer.xr.enabled=false;
    renderer.setRenderTarget(null);
    renderer.compile(stage,camera);
    for(const g of frays)g.setDrawRange(0,3);
    renderer.setRenderTarget(target);
    renderer.render(stage,camera);
  }finally{
    frays.forEach((g,i)=>g.setDrawRange(ranges[i].start,ranges[i].count));
    renderer.setRenderTarget(previous,face,level);
    renderer.xr.enabled=xrEnabled;
    target.dispose();patch.dispose();
  }
}
