import { FT } from '../../vendor/three.js';

const WIDTH = 1000, HEIGHT = 510;
const ROW_TOP = 116, ROW_HEIGHT = 53;
export function smoothstep(start, end, value) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
// Cue positions are fractions of the long recording's 6.10 s firmware passage.
const POST = [
  [.32 / 6.10, 'probe  xr/display',        'STEREO'],
  [.80 / 6.10, 'bind   xr/reference',      'LOCAL FLOOR'],
  [1.20 / 6.10, 'Initialise brainlocker.exe', 'RESIDENT'],
  [2.20 / 6.10, 'bind   player/session',    'PERMANENT'],
  [3.23 / 6.10, 'route  audio/output',      'READY'],
  [4.65 / 6.10, 'probe  exit/return',       'NO ROUTE'],
  [5.34 / 6.10, 'exec   third-touch',       'RUN']
];

function consoleTexture() {
  const image = document.createElement('canvas');
  image.width = WIDTH;
  image.height = HEIGHT;
  const ink = image.getContext('2d');
  ink.fillStyle = '#000';
  ink.fillRect(0, 0, WIDTH, HEIGHT);
  ink.font = 'bold 52px monospace';
  ink.fillStyle = '#385b61';
  ink.fillText('Third Touch OS', 34, 75);
  ink.fillStyle = '#e4f2df';
  ink.fillText('Third Touch OS', 32, 75);
  ink.font = '28px monospace';
  ink.textAlign = 'right';
  ink.fillStyle = '#90bbc3';
  ink.fillText('BOOT ROM', WIDTH - 32, 72);
  ink.fillStyle = '#284447';
  ink.fillRect(32, 98, WIDTH - 64, 2);
  ink.fillStyle = '#c9e795';
  ink.fillRect(32, 98, 54, 2);
  ink.font = '32px monospace';
  for (const [i, [, command, result]] of POST.entries()) {
    const y = ROW_TOP + i * ROW_HEIGHT + 37;
    ink.textAlign = 'left';
    ink.fillStyle = '#9abfa2';
    ink.fillText('>', 32, y);
    ink.fillStyle = '#c1d5d4';
    ink.fillText(command, 80, y);
    ink.textAlign = 'right';
    ink.fillStyle = i === POST.length - 1 ? '#d4eca1' : '#98c3ce';
    ink.fillText(result, WIDTH - 32, y);
  }
  const texture = new FT.CanvasTexture(image);
  texture.colorSpace = FT.SRGBColorSpace;
  return texture;
}

export class StartupConsole {
  constructor() {
    const texture = consoleTexture();
    this.uniforms = { uBootText: {value:texture}, lines: {value:0}, light: {value:0} };
    const material = new FT.ShaderMaterial({
      uniforms:this.uniforms, toneMapped:false, depthFunc:FT.AlwaysDepth,
      vertexShader:`
        varying vec2 vUV;
        void main() {
          vUV = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader:`
        uniform sampler2D uBootText;
        uniform float lines, light;
        varying vec2 vUV;
        void main() {
          float y = (1.0 - vUV.y) * ${HEIGHT.toFixed(1)};
          float row = floor((y - ${ROW_TOP.toFixed(1)}) / ${ROW_HEIGHT.toFixed(1)});
          float written = clamp(lines - row, 0.0, 1.0);
          float ink = (row < 0.0) ? 1.0 : smoothstep(vUV.x, vUV.x + .025, written);
          gl_FragColor = vec4(texture2D(uBootText, vUV).rgb, 1.0);
          #include <colorspace_fragment>
          gl_FragColor.rgb *= ink * light;
        }`
    });
    const width = 1.38;
    this.mesh = new FT.Mesh(new FT.PlaneGeometry(width, width * HEIGHT / WIDTH), material);
    this.mesh.name = 'Third Touch OS boot console';
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    this.rightPosition = new FT.Vector3();
    this.rightRotation = new FT.Quaternion();
  }

  setTime(progress) {
    this.uniforms.light.value = smoothstep(0, .035, progress) * (1 - smoothstep(.935, 1, progress));
    let lines = 0;
    for (const [at] of POST) lines += smoothstep(at, at + .055, progress);
    this.uniforms.lines.value = lines;
  }

  place(eyes) {
    const [left, right] = eyes;
    const mesh = this.mesh;
    mesh.position.setFromMatrixPosition(left.matrixWorld);
    mesh.quaternion.setFromRotationMatrix(left.matrixWorld);
    if (right) {
      mesh.position.lerp(this.rightPosition.setFromMatrixPosition(right.matrixWorld), .5);
      mesh.quaternion.slerp(this.rightRotation.setFromRotationMatrix(right.matrixWorld), .5);
    }
    // Both eyes project the same panel 1.72 m from the centre of the headset.
    mesh.translateZ(-1.72);
    mesh.translateY(-.025);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.uniforms.uBootText.value.dispose();
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
  }
}
