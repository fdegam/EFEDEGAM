import * as THREE from "three";

/**
 * The stage of the paintings: the room steps back (blurred and washed in
 * white, as in the owner's collage) and what matters is drawn sharp in
 * front of it. Whatever belongs to the front is on layer FRONT.
 *
 * `backdrop(uv, spread)` is shared with the liquid glass, which refracts
 * this same blurred room.
 */
import { FRONT } from "./figure.js";
export { FRONT };

export const BACKDROP = /* glsl */ `
  uniform sampler2D uRoom;
  uniform float uWash;
  vec3 backdrop(vec2 uv) {
    vec4 c = texture2D(uRoom, clamp(uv, 0.002, 0.998));
    #if defined( TONE_MAPPING )
      c.rgb = toneMapping(c.rgb);
    #endif
    return mix(linearToOutputTexel(vec4(c.rgb, 1.0)).rgb, vec3(1.0), uWash);
  }`;

export function createStage(renderer) {
  const options = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const sharp = new THREE.WebGLRenderTarget(2, 2, options);
  const a = new THREE.WebGLRenderTarget(2, 2, { ...options, depthBuffer: false });
  const b = a.clone();
  const shared = { uRoom: { value: a.texture }, uWash: { value: 0.72 } };
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const vertexShader = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
  const blur = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: null }, uStep: { value: new THREE.Vector2() } },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec2 uStep; varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uMap, vUv) * 0.227;
        c += (texture2D(uMap, vUv + uStep * 1.385) + texture2D(uMap, vUv - uStep * 1.385)) * 0.316;
        c += (texture2D(uMap, vUv + uStep * 3.231) + texture2D(uMap, vUv - uStep * 3.231)) * 0.0703;
        gl_FragColor = min(c, 8.0);
      }`,
  });
  const veil = new THREE.ShaderMaterial({
    uniforms: { ...shared, uAmount: { value: 1 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader,
    fragmentShader: /* glsl */ `
      ${BACKDROP}
      uniform float uAmount; varying vec2 vUv;
      void main() { gl_FragColor = vec4(backdrop(vUv), uAmount); }`,
  });
  const size = new THREE.Vector2();
  const draw = (material, target) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, flat);
  };
  return {
    uniforms: shared,
    /** Draws the room behind, `amount` (0–1) into the scene, and the front. */
    render(scene, camera, amount, power = 1, softness = 1) {
      renderer.getDrawingBufferSize(size);
      const w = Math.ceil(size.x / 2),
        h = Math.ceil(size.y / 2);
      if (sharp.width !== w || sharp.height !== h) {
        sharp.setSize(w, h);
        a.setSize(w >> 1, h >> 1);
        b.setSize(w >> 1, h >> 1);
      }
      // With the lights out there is no white to wash the room with.
      shared.uWash.value = 0.68 * power;
      camera.layers.set(0);
      renderer.setRenderTarget(sharp);
      renderer.render(scene, camera);
      blur.uniforms.uMap.value = sharp.texture;
      {
        blur.uniforms.uStep.value.set(softness / a.width, 0);
        draw(blur, b);
        blur.uniforms.uMap.value = b.texture;
        blur.uniforms.uStep.value.set(0, softness / a.height);
        draw(blur, a);
        blur.uniforms.uMap.value = a.texture;
      }
      renderer.setRenderTarget(null);
      if (amount < 1) renderer.render(scene, camera);
      const { autoClear } = renderer;
      const { background } = scene;
      renderer.autoClear = false;
      if (amount >= 1) renderer.clear();
      veil.uniforms.uAmount.value = amount;
      draw(veil, null);
      renderer.clearDepth();
      scene.background = null;
      camera.layers.set(FRONT);
      renderer.render(scene, camera);
      scene.background = background;
      renderer.autoClear = autoClear;
      camera.layers.set(0);
      camera.layers.enable(FRONT);
    },
  };
}
