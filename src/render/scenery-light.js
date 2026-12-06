// Both the opaque frames and the transparent wire use the same sky palette,
// floodlight spill and distance haze. The values follow Freeroam sky changes.
export function sceneryLightUniforms(field){
  return {
    sky:{value:field.skyLight.color},ground:{value:field.skyLight.groundColor},
    key:{value:field.keyLight.color},fill:{value:field.fillLight.color},
    horizon:field.pitchLighting.horizon,runoff:field.pitchLighting.ambient,
    trainingLamp:field.pitchLighting.trainingLamp
  };
}

export const sceneryVertexLight=`
  uniform vec3 sky,ground,key,fill,horizon,runoff;
  uniform float trainingLamp;
  vec3 sceneryIrradiance(vec4 weights,vec2 xz){
    vec3 hemi=mix(ground,sky,weights.x);
    vec3 fieldLight=hemi*.55+key*(.56*weights.y)+fill*(.20*weights.z);
    vec3 skyLight=hemi*.27+runoff*(.70+.85*weights.x);
    vec2 beam=(xz-vec2(-35.6,-47.0))*vec2(.10,.13);
    float local=max(0.0,1.0-dot(beam,beam));
    return mix(skyLight,fieldLight,weights.w)+trainingLamp*local*local*vec3(.8,.38,.09);
  }
  float sceneryHaze(vec3 eye,float spill){
    return smoothstep(22.0,112.0,length(eye))*(.15+.34*(1.0-spill));
  }`;
