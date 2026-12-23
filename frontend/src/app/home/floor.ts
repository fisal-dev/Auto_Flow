/** A glossy showroom floor: a real reflection, softened and faded out the further it gets from the car. */
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

const shader = {
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    halfSize: { value: new THREE.Vector2(1, 2) },
    strength: { value: 0.72 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vFloor;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vFloor = (modelMatrix * vec4(position, 1.0)).xz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 halfSize;
    uniform float strength;
    varying vec4 vUv;
    varying vec2 vFloor;
    void main() {
      float away = length(max(abs(vFloor) - halfSize * 0.7, 0.0));
      float fade = 1.0 - smoothstep(0.0, 2.2, away);
      if (fade <= 0.0) discard;
      vec2 uv = vUv.xy / vUv.w;
      float spread = 0.001 + away * 0.005;
      vec4 sum = texture2D(tDiffuse, uv);
      // Samples spread along a spiral, so the blur stays smooth with no repeated edges.
      for (int i = 1; i < 32; i++) {
        float a = float(i) * 2.39996;
        sum += texture2D(tDiffuse, uv + vec2(cos(a), sin(a)) * spread * sqrt(float(i) / 32.0));
      }
      sum /= 32.0;
      if (sum.a <= 0.001) discard;
      // Straight under the car the floor would mirror the chassis, so there it stays mostly shadow.
      vec2 past = abs(vFloor) - halfSize * 0.9;
      float outside = smoothstep(-0.25, 0.12, max(past.x, past.y));
      gl_FragColor = vec4(sum.rgb / sum.a, sum.a * pow(fade, 1.6) * strength * mix(0.3, 1.0, outside));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function createFloor(leftOut: THREE.Object3D[]) {
  const mesh = new Reflector(new THREE.PlaneGeometry(14, 14), { shader, textureWidth: 1024, textureHeight: 1024, clipBias: 0.002 });
  const material = mesh.material as THREE.ShaderMaterial;
  material.transparent = true;
  material.depthWrite = false;
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.001;
  // Drawn after the soft shadow, so the shadow does not black the reflection out.
  mesh.renderOrder = 1;
  const reflect = mesh.onBeforeRender;
  mesh.onBeforeRender = (...args) => {
    const seen = leftOut.filter((o) => o.visible);
    for (const o of seen) o.visible = false;
    reflect.apply(mesh, args);
    for (const o of seen) o.visible = true;
  };
  return {
    mesh,
    fit: (width: number, length: number) => { (material.uniforms.halfSize!.value as THREE.Vector2).set(width / 2, length / 2); },
    // Slower phones get a smaller reflection picture.
    lighten: () => mesh.getRenderTarget().setSize(512, 512),
    dispose: () => { mesh.geometry.dispose(); mesh.dispose(); },
  };
}
