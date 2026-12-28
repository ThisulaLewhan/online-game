import * as THREE from "three";
import { daylight } from "./day";
import { noiseGLSL } from "./textures";
import { HAZE, SUN_DIR, THEMES, type Theme } from "./themes";


export const time = { value: 0 };
/** colour of everything too far away to see under water */
export const UNDER = new THREE.Color("#1c4a4d");

export function paintSky(mat: THREE.ShaderMaterial, t: Theme) {
  const u = mat.uniforms;
  u.uZen.value.set(...t.zenith); u.uMid.value.set(...t.middle); u.uCover.value = t.clouds;
}

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: time, uSun: daylight.sky, uMoon: daylight.moon, uGlow: daylight.glow, uTint: daylight.tint, uStars: daylight.stars, uHaze: { value: HAZE }, uClouds: { value: 1 }, uZen: { value: new THREE.Vector3() }, uMid: { value: new THREE.Vector3() }, uCover: { value: 0.47 } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `${noiseGLSL}
      varying vec3 vD; uniform float uTime, uClouds, uCover, uStars; uniform vec3 uSun, uMoon, uGlow, uTint, uHaze, uZen, uMid;
      void main(){
        vec3 d = normalize(vD); float up = max(d.y, 0.0);
        vec3 c = mix(uMid, uZen, smoothstep(0.08,0.7,up));
        c = mix(uHaze, c, smoothstep(-0.02,0.24,d.y));
        float s = max(dot(d,uSun),0.0);
        c += uGlow*vec3(1.0,0.72,0.42)*(pow(s,7.0)*0.20 + pow(s,60.0)*0.28);
        c += vec3(1.0,0.9,0.72)*smoothstep(0.9994,0.9997,s)*18.0*uClouds*smoothstep(-0.02,0.01,d.y);
        if (uStars > 0.0 && d.y > 0.0) {
          // One star in some cells of a grid laid over the sky, and a moon with its darker plains.
          vec3 g = d*95.0, cell = floor(g); float h = fract(sin(dot(cell, vec3(12.9898,78.233,37.719)))*43758.5453);
          vec3 at = vec3(fract(h*91.7), fract(h*47.3), fract(h*13.1))*0.6+0.2;
          c += vec3(0.75,0.85,1.0)*step(0.93,h)*smoothstep(0.17,0.03,length(fract(g)-at))*(0.25+fract(h*713.0))*0.55*uStars*smoothstep(0.02,0.3,d.y);
          float o = max(dot(d,uMoon),0.0); c += vec3(0.35,0.48,0.75)*(pow(o,14.0)*0.022 + pow(o,220.0)*0.09)*uStars;
          c += vec3(0.80,0.87,1.0)*smoothstep(0.99962,0.99974,o)*(0.55+0.45*vnoise(d.xz*150.0))*uStars;
        }
        if (d.y > 0.015 && uClouds > 0.5) {
          vec2 p = d.xz/(d.y+0.10)*1.05 + uTime*0.0035;
          float n = fbm(p*1.25), n2 = fbm(p*1.25 + uSun.xz*0.14);
          float cov = smoothstep(uCover,uCover+0.27,n)*smoothstep(0.015,0.17,d.y);
          float lit = clamp(0.62 + (n-n2)*3.2, 0.0, 1.0);
          vec3 cl = mix(vec3(0.42,0.46,0.52), vec3(1.0,0.96,0.89), lit)*uTint + uGlow*vec3(1.0,0.75,0.45)*pow(s,6.0)*0.25;
          c = mix(c, cl, cov*0.88);
        }
        gl_FragColor = vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  paintSky(mat, THEMES.island);
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), mat);
  m.frustumCulled = false;
  m.renderOrder = 5; // after opaque geometry, so hidden sky pixels cost nothing
  return m;
}

export function makeEnvironment(gl: THREE.WebGLRenderer, t: Theme) {
  const scene = new THREE.Scene(), sky = makeSky();
  paintSky(sky.material as THREE.ShaderMaterial, t);
  (sky.material as THREE.ShaderMaterial).uniforms.uClouds.value = 0;
  scene.add(sky);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(t.groundLight).multiplyScalar(0.7) }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.6;
  scene.add(ground);
  const pm = new THREE.PMREMGenerator(gl), rt = pm.fromScene(scene, 0.02, 0.1, 30);
  pm.dispose(); sky.geometry.dispose(); (sky.material as THREE.Material).dispose(); ground.geometry.dispose();
  return rt;
}

/** `span` is what the height texture covers, `size` how far the water reaches. */
export function makeWater(heightTex: THREE.Texture, span: number, size: number) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: time, uSun: { value: SUN_DIR }, uHaze: { value: HAZE }, uH: { value: heightTex }, uFog: { value: 0.002 }, uTint: daylight.tint, uSpark: daylight.spark },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${noiseGLSL}
      #define UNDER vec3(${UNDER.r.toFixed(4)},${UNDER.g.toFixed(4)},${UNDER.b.toFixed(4)})
      varying vec3 vW; uniform float uTime, uFog; uniform vec3 uSun, uHaze, uTint, uSpark; uniform sampler2D uH;
      float wave(vec2 p){ float t=uTime; return vnoise(p*0.22+vec2(t*0.16,t*0.11))*1.0 + vnoise(p*0.55-vec2(t*0.22,-t*0.17))*0.45 + vnoise(p*1.5+vec2(-t*0.4,t*0.5))*0.16; }
      void main(){
        if (cameraPosition.y < 0.0) {
          // From below: a bright, restless sheet overhead that fades into the murk.
          vec3 D = vW - cameraPosition; float l = length(D), w0 = wave(vW.xz*1.6);
          float open = smoothstep(0.25, 0.75, abs(D.y)/l);
          vec3 u = mix(vec3(0.05,0.2,0.21), vec3(0.34,0.56,0.55), open*0.8 + (w0-0.8)*0.35);
          u = mix(u, UNDER, 1.0-exp(-l*l*0.0022));
          gl_FragColor = vec4(u*uTint, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        vec2 uv = vW.xz/${span.toFixed(1)}+0.5;
        float bed = (uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) ? -9.0 : texture2D(uH, uv).r;
        float depth = max(-bed, 0.0);
        vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
        float e = 0.35 + dist*0.004, k = 0.55/(1.0+dist*0.012);
        float h0 = wave(vW.xz);
        vec3 N = normalize(vec3((h0-wave(vW.xz+vec2(e,0)))*k/e, 1.0, (h0-wave(vW.xz+vec2(0,e)))*k/e));
        float fr = 0.03 + 0.97*pow(1.0-max(dot(N,V),0.0),5.0);
        vec3 R = reflect(-V,N); R.y = abs(R.y);
        vec3 sky = mix(uHaze, vec3(0.16,0.30,0.47)*uTint, smoothstep(0.0,0.5,R.y));
        vec3 body = mix(vec3(0.10,0.235,0.225), vec3(0.018,0.075,0.10), smoothstep(0.3,6.0,depth))*uTint;
        vec3 c = mix(body, sky, fr*0.9);
        c += uSpark*vec3(1.0,0.82,0.58)*pow(max(dot(R,uSun),0.0),160.0)*1.6;
        float edge = depth + (h0-0.8)*0.35;
        float foam = smoothstep(0.42,0.05,edge)*0.65 + smoothstep(0.1,0.0,abs(fract(edge*0.7-uTime*0.09)-0.5)*2.0-0.02)*smoothstep(2.2,0.3,edge)*vnoise(vW.xz*1.3)*0.7;
        c = mix(c, vec3(0.80,0.84,0.82)*uTint, clamp(foam,0.0,1.0));
        float a = clamp(smoothstep(0.0,1.7,depth)*0.86 + foam*0.7 + fr*0.3, 0.0, 0.97);
        float f = 1.0-exp(-uFog*uFog*dist*dist);
        gl_FragColor = vec4(mix(c,uHaze,f), mix(a,1.0,f));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 6;
  return m;
}
