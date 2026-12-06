import {FT} from '../../vendor/three.js';
import {FB} from '../config.js';
import {pitchFloodlight} from '../render/markings.js';
import {buildGrove} from './training-grove.js';
import {buildBoundary} from './training-fence.js';

// Each facet stores its response to the fixed pitch lights. A sky change only
// changes their colours. The fragment shader interpolates a single lit colour.
export function createPracticeGround(field) {
  const positions=[], colours=[], lightWeights=[], indices=[];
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
    for(const [x,y,z,shade=1] of d?[a,b,c,d]:[a,b,c]){
      positions.push(x,y,z);
      colours.push(Math.round(rgb[0]*shade),Math.round(rgb[1]*shade),Math.round(rgb[2]*shade));
      const outside=Math.max(0,Math.abs(x)-FB.halfWidth,-z-FB.halfLength);
      const depthTint=1-Math.min(.48,Math.max(0,outside-7)*.016);
      lightWeights.push(sky,key,fill,Math.round(255*pitchFloodlight(x,z,1)*depthTint));
    }
    indices.push(start,start+1,start+2);
    if(d)indices.push(start,start+2,start+3);
  }
  const builder={triangle:(a,b,c,colour)=>face(a,b,c,null,colour),quad:face};
  buildGrove(builder);buildBoundary(builder);
  const geometry=new FT.BufferGeometry();
  geometry.setAttribute('position',new FT.BufferAttribute(new Float32Array(positions),3));
  geometry.setAttribute('tint',new FT.BufferAttribute(new Uint16Array(colours),3,true));
  geometry.setAttribute('lightWeights',new FT.BufferAttribute(new Uint8Array(lightWeights),4,true));
  geometry.setIndex(indices);geometry.computeBoundingSphere();
  const material=new FT.ShaderMaterial({
    uniforms:{
      sky:{value:field.skyLight.color},ground:{value:field.skyLight.groundColor},
      key:{value:field.keyLight.color},fill:{value:field.fillLight.color},horizon:field.pitchLighting.horizon
    },
    vertexShader:`
      attribute vec3 tint;
      attribute vec4 lightWeights;
      uniform vec3 sky,ground,key,fill,horizon;
      varying vec3 litColour;
      void main(){
        vec3 ambient=mix(ground,sky,lightWeights.x)*.55;
        vec3 direct=key*(.56*lightWeights.y)+fill*(.20*lightWeights.z);
        litColour=mix(horizon,tint*(ambient+direct),lightWeights.w);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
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
  mesh.name='Woodland training ground';
  return mesh;
}
