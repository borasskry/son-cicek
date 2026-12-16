// GPU rain streaks + ground ripples that follow the camera.
import * as THREE from 'three';

export class Rain {
  constructor(scene, count = 8000, ripples = 400) {
    this.scene = scene; this.group = new THREE.Group(); scene.add(this.group);
    this.uniforms = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color(0.55, 0.7, 0.95) }, uIntensity: { value: 1 }, uGround: { value: 0 }, uWind: { value: new THREE.Vector2(0.6, 0.2) } };
    this.build(count, ripples);
  }
  build(count, ripples) {
    this.group.clear();
    this.count = count;
    const B = 34, H = 26;
    const pos = new Float32Array(count * 2 * 3), end = new Float32Array(count * 2), rnd = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const x = Math.random() * B, y = Math.random() * H, z = Math.random() * B, r = Math.random();
      for (let k = 0; k < 2; k++) { const j = i * 2 + k; pos.set([x, y, z], j * 3); end[j] = k; rnd[j] = r; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aEnd; attribute float aRnd; uniform float uTime; uniform vec3 uCam; uniform vec2 uWind; uniform float uGround;
        varying float vA; varying float vEnd;
        void main(){
          float B = ${B.toFixed(1)}; float H = ${H.toFixed(1)};
          float speed = 16.0 + aRnd * 8.0;
          vec3 p = position;
          p.y = mod(p.y - uTime * speed, H) + uCam.y - H * 0.45;
          p.xz += uWind * (p.y - uCam.y) * 0.08;
          p.x = uCam.x + mod(p.x - uCam.x + B*0.5, B) - B*0.5;
          p.z = uCam.z + mod(p.z - uCam.z + B*0.5, B) - B*0.5;
          vec3 vel = normalize(vec3(uWind.x * 0.08 * speed, -speed, uWind.y * 0.08 * speed));
          p -= vel * aEnd * (0.35 + aRnd * 0.35);
          vEnd = aEnd;
          float d = length(p.xz - uCam.xz);
          vA = (1.0 - smoothstep(B*0.3, B*0.5, d)) * step(uGround, p.y) * (0.35 + aRnd * 0.65);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uIntensity; varying float vA; varying float vEnd;
        void main(){ float a = vA * mix(0.05, 0.55, 1.0 - vEnd) * uIntensity; gl_FragColor = vec4(uColor * a, a); }`,
    });
    this.lines = new THREE.LineSegments(g, m); this.lines.frustumCulled = false; this.group.add(this.lines);

    // ripples: flat instanced quads
    const rg = new THREE.PlaneGeometry(1, 1); rg.rotateX(-Math.PI / 2);
    const inst = new THREE.InstancedBufferGeometry(); inst.index = rg.index; inst.attributes.position = rg.attributes.position; inst.attributes.uv = rg.attributes.uv;
    const off = new Float32Array(ripples * 3);
    for (let i = 0; i < ripples; i++) off.set([Math.random() * 30, Math.random(), Math.random() * 30], i * 3);
    inst.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
    inst.instanceCount = ripples;
    const rm = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aOff; uniform float uTime; uniform vec3 uCam; uniform float uGround; varying vec2 vUv; varying float vPh; varying float vFade;
        void main(){ float B = 30.0; float ph = fract(uTime * 1.3 + aOff.y); vPh = ph;
          float cyc = floor(uTime * 1.3 + aOff.y);
          vec2 o = aOff.xz + vec2(fract(sin(cyc*12.9+aOff.x)*43758.5)*7.0, fract(sin(cyc*78.2+aOff.z)*12345.6)*7.0);
          vec3 p = position * (0.05 + ph * 0.26); // raindrop rings stay small (a 0.65 m ring read as a drawn ellipse)
          p.x += uCam.x + mod(o.x - uCam.x + B*0.5, B) - B*0.5;
          p.z += uCam.z + mod(o.y - uCam.z + B*0.5, B) - B*0.5;
          p.y += uGround + 0.02;
          vFade = 1.0 - smoothstep(8.0, 15.0, length(p.xz - uCam.xz));
          vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uIntensity; varying vec2 vUv; varying float vPh; varying float vFade;
        void main(){ float r = length(vUv - 0.5) * 2.0; float ring = smoothstep(0.8, 0.92, r) * (1.0 - smoothstep(0.92, 1.0, r));
          float a = ring * (1.0 - vPh) * (1.0 - vPh) * 0.3 * vFade * uIntensity; gl_FragColor = vec4(uColor * a, a); }`,
    });
    this.ripples = new THREE.Mesh(inst, rm); this.ripples.frustumCulled = false; this.group.add(this.ripples);
  }
  update(dt, camPos, time) { this.uniforms.uTime.value = time; this.uniforms.uCam.value.copy(camPos); }
  set visible(v) { this.group.visible = v; }
}
