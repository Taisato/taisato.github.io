import {FT} from '../../vendor/three.js';
import {FB} from '../config.js';

const V=()=>new FT.Vector3(),SIDES=7,SEGMENTS=11;

// Short soft loops attach at both ends. The centres live in world space so the
// loops lag behind the shirt when the keeper falls or changes direction.
class WoundStrands {
  constructor(root,rx,ry,material,rimAt){
    this.root=root;this.chains=[];this.temp=V();this.delta=V();this.normal=V();this.side=V();this.inverse=new FT.Matrix4();
    const colours=[],index=[];
    for(let row=0;row<3;row++){
      const chain={nodes:[],rest:[]};this.chains.push(chain);
      const left=rimAt(...[[-.88,-.41],[.19,-.96],[-.96,-.19]][row]);
      const right=rimAt(...[[-.10,-.95],[.94,-.32],[-.60,-.78]][row]);
      const drop=[.73,.58,.87][row],thick=[.0135,.010,.0055][row];
      for(let i=0;i<=SEGMENTS;i++){
        const t=i/SEGMENTS,s=Math.sin(t*Math.PI);
        const local=left.clone().lerp(right,t);
        local.x+=rx*.14*s*Math.sin(t*5.9-row);local.y-=ry*drop*s*(.87+.13*t);
        local.z+=s*(.042+.008*row+.009*Math.sin(6.5*t));
        const p=root.localToWorld(local.clone());
        chain.nodes.push({local,p,previous:p.clone(),driver:p.clone(),last:p.clone(),r:thick*(.58+.42*s)*(.9+.1*Math.cos(t*13))});
        if(i)chain.rest.push(p.distanceTo(chain.nodes[i-1].p));
        for(let j=0;j<SIDES;j++){
          const rgb=new FT.Color(j===0&&row!==2?0x9e5553:row===0?0x762e3c:row===1?0x874249:0x501d32);
          colours.push(rgb.r,rgb.g,rgb.b);
          if(i<SEGMENTS){
            const a=(row*(SEGMENTS+1)+i)*SIDES+j,b=a-j+(j+1)%SIDES;
            index.push(a,b,a+SIDES,b,b+SIDES,a+SIDES);
          }
        }
      }
    }
    const geo=new FT.BufferGeometry();this.attrib=new FT.BufferAttribute(new Float32Array(colours.length),3).setUsage(35048);
    geo.setAttribute('position',this.attrib);geo.setAttribute('color',new FT.BufferAttribute(new Float32Array(colours),3));geo.setIndex(index);
    this.mesh=new FT.Mesh(geo,material);this.mesh.name='Hanging interior folds';this.mesh.frustumCulled=false;root.add(this.mesh);
    this.sleep=0;this.anchor=V();root.getWorldPosition(this.anchor);this.quat=new FT.Quaternion();root.getWorldQuaternion(this.quat);
    this.q=new FT.Quaternion();this.dirty=true;this.render(1);
  }
  step(dt){
    const root=this.root;
    root.updateWorldMatrix(true,false);root.getWorldPosition(this.temp);root.getWorldQuaternion(this.q);
    if(this.anchor.distanceToSquared(this.temp)>.00000002||this.quat.angleTo(this.q)>.0005)this.sleep=0;
    else this.sleep+=dt;
    this.anchor.copy(this.temp);this.quat.copy(this.q);
    if(this.sleep>2.4)return;
    const gravity=FB.gravity*dt*dt,drag=Math.exp(-6*dt);
    for(const chain of this.chains){
      const nodes=chain.nodes;
      for(let i=0;i<nodes.length;i++){
        const n=nodes[i];n.last.copy(n.p);
        this.temp.copy(n.local).applyMatrix4(root.matrixWorld);
        if(i===0||i===SEGMENTS){n.previous.copy(n.p);n.p.copy(this.temp);continue;}
        // The material around the rim carries part of each fold with it.
        // Leave the remaining displacement to inertia, even on a sudden fall.
        this.delta.subVectors(this.temp,n.driver).multiplyScalar(.66);n.driver.copy(this.temp);
        n.p.add(this.delta);n.previous.add(this.delta);
        this.delta.subVectors(n.p,n.previous).multiplyScalar(drag);n.previous.copy(n.p);
        n.p.add(this.delta);n.p.y-=gravity*.48;
        this.delta.subVectors(n.p,n.driver).clampLength(0,.062);n.p.copy(n.driver).addScaledVector(this.delta,1-86*dt*dt);
      }
      for(let k=0;k<4;k++)for(let i=0;i<SEGMENTS;i++){
        const a=nodes[i],b=nodes[i+1];this.delta.subVectors(b.p,a.p);
        const len=this.delta.length();
        if(len<1e-7)continue;
        this.delta.multiplyScalar((len-chain.rest[i])/len);
        if(i>0)a.p.addScaledVector(this.delta,i+1===SEGMENTS?1:.5);
        if(i+1<SEGMENTS)b.p.addScaledVector(this.delta,i===0?-1:-.5);
      }
    }
    this.dirty=true;
  }
  render(alpha){
    if(!this.dirty&&this.sleep>2.4)return;
    this.inverse.copy(this.root.matrixWorld).invert();let count=0;
    for(const {nodes} of this.chains){
      for(let i=0;i<nodes.length;i++){
        const n=nodes[i];
        this.temp.lerpVectors(n.last,n.p,alpha).applyMatrix4(this.inverse);
        this.delta.subVectors(nodes[Math.min(i+1,SEGMENTS)].p,nodes[Math.max(i-1,0)].p).transformDirection(this.inverse);
        this.side.set(0,0,1).cross(this.delta);
        if(this.side.lengthSq()<.00001)this.side.set(1,0,0).cross(this.delta);
        this.side.normalize();this.normal.crossVectors(this.delta,this.side).normalize();
        for(let j=0;j<SIDES;j++){
          const angle=j*Math.PI*2/SIDES,u=Math.cos(angle)*n.r,v=Math.sin(angle)*n.r;
          this.attrib.setXYZ(count++,this.temp.x+u*this.side.x+v*this.normal.x,this.temp.y+u*this.side.y+v*this.normal.y,this.temp.z+u*this.side.z+v*this.normal.z);
        }
      }
    }
    this.attrib.needsUpdate=true;this.mesh.geometry.computeVertexNormals();this.dirty=false;
  }
}
export {WoundStrands};
