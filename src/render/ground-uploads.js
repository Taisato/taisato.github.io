import {FT} from '../../vendor/three.js';

// Upload one detached stadium mesh between frames. A single triangle warms
// the real buffers/material without rendering a second stadium or XR view.
export class GroundUploads{
  constructor(){
    this.meshes=[];
    this.warmed=new WeakSet();
    this.stage=new FT.Scene();
    this.camera=new FT.PerspectiveCamera();
    this.proxy=new FT.Mesh();
    this.proxy.geometry.dispose();this.proxy.material.dispose();
    this.proxy.frustumCulled=false;
    this.stage.add(this.proxy);
    this.target=new FT.WebGLRenderTarget(1,1,{colorSpace:FT.SRGBColorSpace,depthBuffer:false});
  }
  enqueue(ground){
    ground.traverse(m=>{if(m.isMesh&&m.material&&!this.warmed.has(m.geometry))this.meshes.push(m);});
  }
  step(renderer){
    const m=this.meshes.shift();
    if(!m||this.warmed.has(m.geometry))return;
    // Shirt textures finish asynchronously; the ordinary draw handles them.
    if(m.material.uniforms?.kit&&!m.visible)return;
    const g=m.geometry,{start,count}=g.drawRange;
    const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel(),xr=renderer.xr.enabled;
    this.proxy.geometry=g;this.proxy.material=m.material;
    try{
      renderer.xr.enabled=false;
      g.setDrawRange(start,Math.min(3,count));
      renderer.setRenderTarget(this.target);
      renderer.render(this.stage,this.camera);
      this.warmed.add(g);
    }finally{
      renderer.setRenderTarget(target,face,level);
      renderer.xr.enabled=xr;g.setDrawRange(start,count);
      this.proxy.geometry=null;this.proxy.material=null;
    }
  }
  reset(){this.warmed=new WeakSet();this.meshes.length=0;}
  dispose(){this.reset();this.target.dispose();}
}
