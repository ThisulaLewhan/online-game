import * as THREE from "three";
import { beam } from "../world/day";
import { SUN_DIR, type Theme } from "../world/themes";

const vertexShader = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, toneMapped = false) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader: `varying vec2 vUv; ${fragmentShader}`, uniforms, depthTest: false, depthWrite: false, toneMapped });
const tex = () => ({ value: null as THREE.Texture | null });
// Packed floats: high dynamic range for the cost of an ordinary 32-bit target.
const hdr = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: false } as const;

/**
 * The image after the scene is drawn: a little bloom on anything brighter than white, contact shading and sun
 * shafts on the top setting, then the colour grade of the map. Everything except the last pass runs at half
 * size or smaller. Low quality and phones skip all of it.
 */
export class Post {
  private main: THREE.WebGLRenderTarget;
  private ao: THREE.WebGLRenderTarget; private soft: THREE.WebGLRenderTarget; private rays: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private stage = new THREE.Scene();
  private eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private size = new THREE.Vector2();
  /** set to false when the machine cannot keep up: bloom and the colour grade stay, the rest goes */
  rich: boolean;

  private bright = pass(`uniform sampler2D t; uniform vec2 px;
    void main(){ vec3 c = vec3(0.0); for (int i=0;i<4;i++){ vec2 o = vec2(float(i%2), float(i/2))*2.0-1.0; c += min(texture2D(t, vUv+o*px).rgb, vec3(12.0)); } c *= 0.25;
      float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c*max(0.0, l-1.25)/max(l, 0.001), 1.0); }`, { t: tex(), px: { value: new THREE.Vector2() } });
  private down = pass(`uniform sampler2D t; uniform vec2 px;
    void main(){ vec3 c = texture2D(t, vUv).rgb*0.4; for (int i=0;i<4;i++){ vec2 o = vec2(float(i%2), float(i/2))*2.0-1.0; c += texture2D(t, vUv+o*px*1.2).rgb*0.15; } gl_FragColor = vec4(c, 1.0); }`, { t: tex(), px: { value: new THREE.Vector2() } });
  private up = pass(`uniform sampler2D t, u; uniform vec2 px;
    void main(){ vec3 c = vec3(0.0); for (int i=0;i<4;i++){ vec2 o = vec2(float(i%2), float(i/2))*2.0-1.0; c += texture2D(u, vUv+o*px).rgb*0.25; } gl_FragColor = vec4(texture2D(t, vUv).rgb + c*0.85, 1.0); }`, { t: tex(), u: tex(), px: { value: new THREE.Vector2() } });
  private shade = pass(`uniform sampler2D d; uniform vec2 px, proj; uniform float near, far;
    float eyeZ(vec2 uv){ float z = texture2D(d, uv).r; return near*far/(far - z*(far-near)); }
    vec3 at(vec2 uv){ float z = eyeZ(uv); return vec3((uv*2.0-1.0)*proj*z, -z); }
    void main(){
      vec3 p = at(vUv); if (-p.z > 70.0) { gl_FragColor = vec4(1.0); return; }
      // the nearer neighbour on each side keeps silhouettes from bending the surface
      vec3 r = at(vUv+vec2(px.x,0.0))-p, l = p-at(vUv-vec2(px.x,0.0)), u = at(vUv+vec2(0.0,px.y))-p, b = p-at(vUv-vec2(0.0,px.y));
      vec3 n = normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(b.z)?u:b));
      float a = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715))))*6.2832, occ = 0.0;
      float reach = clamp(0.55/(-p.z), 0.006, 0.12);
      for (int i=0;i<9;i++){
        float k = (float(i)+0.5)/9.0; a += 2.3999632; vec2 o = vec2(cos(a), sin(a))*sqrt(k)*reach; o.x *= proj.y/proj.x;
        vec3 v = at(vUv+o)-p; float d2 = dot(v,v); occ += max(0.0, dot(v,n)-0.02-0.004*(-p.z))/(d2+0.04)*step(d2, 1.2);
      }
      gl_FragColor = vec4(mix(clamp(1.0-occ*0.13, 0.25, 1.0), 1.0, smoothstep(45.0,70.0,-p.z)));
    }`, { d: tex(), px: { value: new THREE.Vector2() }, proj: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 1 } });
  private smooth = pass(`uniform sampler2D t; uniform vec2 px;
    void main(){ float s = 0.0; for (int y=0;y<4;y++) for (int x=0;x<4;x++) s += texture2D(t, vUv+(vec2(float(x),float(y))-1.5)*px).r; gl_FragColor = vec4(s/16.0); }`, { t: tex(), px: { value: new THREE.Vector2() } });
  private shafts = pass(`uniform sampler2D d; uniform vec2 sun;
    void main(){ vec2 s = (sun-vUv)/14.0*0.8, p = vUv + s*fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5); float l = 0.0, w = 1.0;
      for (int i=0;i<14;i++){ l += step(0.99999, texture2D(d, p).r)*w; w *= 0.93; p += s; }
      gl_FragColor = vec4(l/9.0*smoothstep(0.9,0.0,distance(vUv,sun))); }`, { d: tex(), sun: { value: new THREE.Vector2() } });
  private final = pass(`uniform sampler2D t, bloom, ao, rays; uniform vec3 lift, gain, ray; uniform float sat, con, rich;
    void main(){
      vec3 c = texture2D(t, vUv).rgb;
      if (rich > 0.5) c = c*texture2D(ao, vUv).r + ray*texture2D(rays, vUv).r;
      gl_FragColor = vec4(c + texture2D(bloom, vUv).rgb*0.22, 1.0);
      #include <tonemapping_fragment>
      c = gl_FragColor.rgb*gain + lift; c = mix(vec3(dot(c, vec3(0.2126,0.7152,0.0722))), c, sat);
      c = pow(max(c, 0.0)/0.18, vec3(con))*0.18;
      vec2 q = vUv-0.5; c *= 1.0-dot(q,q)*0.28;
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`, { t: tex(), bloom: tex(), ao: tex(), rays: tex(), lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) }, ray: { value: new THREE.Vector3() }, sat: { value: 1 }, con: { value: 1 }, rich: { value: 0 } }, true);

  constructor(private gl: THREE.WebGLRenderer, rich: boolean, samples: number) {
    this.rich = rich;
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: true, stencilBuffer: true, samples, resolveStencilBuffer: false });
    if (rich) this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedInt248Type, undefined, undefined, undefined, undefined, undefined, undefined, THREE.DepthStencilFormat);
    const grey = { type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: false } as const;
    this.ao = new THREE.WebGLRenderTarget(4, 4, grey); this.soft = new THREE.WebGLRenderTarget(4, 4, grey); this.rays = new THREE.WebGLRenderTarget(4, 4, grey);
    for (let i = 0; i < 9; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, hdr));
    this.quad.frustumCulled = false; this.stage.add(this.quad);
  }

  /** Takes the next step that is hardly seen but saves time: first the contact shading, then half the smoothing of edges. False once there is none left. */
  ease() {
    if (this.rich) { this.rich = false; return true; }
    if (this.main.samples > 2) { this.main.samples = 2; this.main.dispose(); return true; }
    return false;
  }
  get eased() { return !this.rich && this.main.samples <= 2; }

  /** draw calls of the last scene, read by the performance tests */
  calls = 0;
  /** The target the scene is drawn to. Shaders have to be compiled for it, not for the screen. */
  get target() { return this.main; }
  theme(t: Theme) {
    const u = this.final.uniforms;
    u.lift.value.set(...t.grade.lift); u.gain.value.set(...t.grade.gain); u.sat.value = t.grade.saturation; u.con.value = t.grade.contrast;
  }

  private resize() {
    this.gl.getDrawingBufferSize(this.size);
    const { x, y } = this.size;
    if (this.main.width === x && this.main.height === y) return;
    this.main.setSize(x, y);
    for (const [t, k] of [[this.ao, 1], [this.soft, 1], [this.rays, 2]] as const) t.setSize(Math.max(1, x >> k), Math.max(1, y >> k));
    // 0-4 going down, 5-8 coming back up
    for (let i = 0; i < 5; i++) { const w = Math.max(1, x >> (i + 1)), h = Math.max(1, y >> (i + 1)); this.mips[i].setSize(w, h); if (i < 4) this.mips[8 - i].setSize(w, h); }
  }
  private run(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.gl.setRenderTarget(to); this.gl.render(this.stage, this.eye); }

  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    this.resize();
    const { gl, main, mips } = this, texel = (v: THREE.Vector2, t: THREE.WebGLRenderTarget) => v.set(1 / t.width, 1 / t.height);
    // Only the scene itself uses the stencil. Copying it out of the antialiased target takes longer than drawing the
    // whole scene on Windows (Direct3D has no fast way), so it stays behind, and so does the depth when nobody reads it.
    main.resolveDepthBuffer = this.rich;
    gl.setRenderTarget(main); gl.render(scene, cam); this.calls = gl.info.render.calls;
    // full-screen passes must not redraw the shadow map
    const auto = gl.shadowMap.autoUpdate; gl.shadowMap.autoUpdate = false;
    this.bright.uniforms.t.value = main.texture; texel(this.bright.uniforms.px.value, main); this.run(this.bright, mips[0]);
    for (let i = 1; i < 5; i++) { this.down.uniforms.t.value = mips[i - 1].texture; texel(this.down.uniforms.px.value, mips[i - 1]); this.run(this.down, mips[i]); }
    for (let i = 3; i >= 0; i--) { const low = i === 3 ? mips[4] : mips[8 - i - 1]; this.up.uniforms.t.value = mips[i].texture; this.up.uniforms.u.value = low.texture; texel(this.up.uniforms.px.value, low); this.run(this.up, mips[8 - i]); }
    const u = this.final.uniforms;
    u.t.value = main.texture; u.bloom.value = mips[8].texture; u.rich.value = this.rich ? 1 : 0;
    if (this.rich) {
      const s = this.shade.uniforms, t = Math.tan((cam.fov * Math.PI) / 360);
      s.d.value = main.depthTexture; texel(s.px.value, main); s.proj.value.set(t * cam.aspect, t); s.near.value = cam.near; s.far.value = cam.far;
      this.run(this.shade, this.ao);
      this.smooth.uniforms.t.value = this.ao.texture; texel(this.smooth.uniforms.px.value, this.ao); this.run(this.smooth, this.soft);
      u.ao.value = this.soft.texture; u.rays.value = this.rays.texture;
      at.copy(SUN_DIR).multiplyScalar(100).add(cam.position).project(cam);
      cam.getWorldDirection(look);
      const facing = Math.max(0, look.dot(SUN_DIR));
      u.ray.value.set(beam.color.r, beam.color.g, beam.color.b).multiplyScalar(0.16 * facing * facing * beam.k);
      this.shafts.uniforms.d.value = main.depthTexture; this.shafts.uniforms.sun.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5);
      if (facing > 0.05) this.run(this.shafts, this.rays);
    }
    this.run(this.final, null);
    gl.shadowMap.autoUpdate = auto;
  }
  dispose() {
    this.main.depthTexture?.dispose();
    for (const t of [this.main, this.ao, this.soft, this.rays, ...this.mips]) t.dispose();
    for (const m of [this.bright, this.down, this.up, this.shade, this.smooth, this.shafts, this.final]) m.dispose();
    this.quad.geometry.dispose();
  }
}
const at = new THREE.Vector3(), look = new THREE.Vector3();
