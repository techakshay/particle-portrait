// GLSL for the particle swarm. All motion happens on the GPU:
// the CPU only advances a handful of timeline uniforms.

const noise = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
vec3 flow(vec3 p){
  return vec3(snoise(p), snoise(p+vec3(31.4,-12.7,5.1)), snoise(p+vec3(-7.3,19.2,47.9)));
}
vec3 rotY(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(c*p.x+s*p.z, p.y, -s*p.x+c*p.z); }
vec3 rotX(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x, c*p.y-s*p.z, s*p.y+c*p.z); }
float easeInOutCubic(float t){ return t<0.5 ? 4.0*t*t*t : 1.0-pow(-2.0*t+2.0,3.0)*0.5; }
`;

export const swarmVertex = /* glsl */ `
uniform float uTime;
uniform float uScale;      // px per world unit at distance 1
uniform float uSize;       // sprite size in world units
uniform float uIntro;      // 0→1 lights on
uniform float uP1;         // cloud → sphere
uniform float uP2;         // sphere → portrait
uniform float uP3;         // sphere → name
uniform float uSpin;
uniform float uBreath;
uniform float uIdle;
uniform float uPulseY;
uniform float uPulseAmt;
uniform float uShimmer;
uniform float uMaster;
uniform vec3  uPointer;
uniform float uPointerAmt;

attribute vec3 aStart;
attribute vec3 aSphere;
attribute vec3 aTarget;
attribute vec3 aColor;
attribute vec4 aSeed;
attribute float aBright;
attribute float aKind;     // 0 portrait, 1 name
attribute float aOrder;    // portrait: 0 top → 1 bottom. name: 0 left → 1 right

varying vec3 vColor;

${noise}

void main(){
  float t = uTime;
  const float PI = 3.14159265;

  // ── 1. drifting nebula → lattice sphere ─────────────────────
  float s1 = clamp((uP1 - aSeed.x*0.55)/0.45, 0.0, 1.0);
  float e1 = easeInOutCubic(s1);
  vec3 cloud = rotY(aStart, t*0.06) + flow(aStart*0.11 + vec3(0.0, t*0.05, t*0.03))*1.8;
  vec3 sn = normalize(aSphere);
  float breathe = 1.0 + 0.022*sin(sn.y*5.0 + sn.x*2.5 - t*2.2)*uBreath;
  vec3 sph = rotX(rotY(aSphere*breathe, uSpin), 0.28);
  // far hemisphere dimmer → reads as a lattice ball, not a flat disc
  float facing = 0.5 + 0.5*normalize(sph).z;
  vec3 p1 = mix(cloud, sph, e1);
  p1 += flow(aSphere*0.45 + t*0.18) * sin(PI*s1) * 1.5;

  // ── 2. vortex → portrait / name ─────────────────────────────
  bool isName = aKind > 0.5;
  float spread = isName ? 0.62 : 0.72;
  float del = isName ? (aOrder*0.8 + aSeed.y*0.2) : (aOrder*0.62 + aSeed.y*0.38);
  float s2 = clamp(((isName ? uP3 : uP2) - del*spread)/(1.0-spread), 0.0, 1.0);
  float e2 = easeInOutCubic(s2);
  float arc = sin(PI*s2);

  // Name particles leave the sphere with the portrait and wait as a
  // drifting band of dust where the word will be written.
  float hold = 0.0;
  if (isName) {
    float sh = clamp((uP2 - (0.35 + aSeed.y*0.35))/0.3, 0.0, 1.0);
    hold = easeInOutCubic(sh);
    vec3 dust = vec3(aTarget.x*1.35, aTarget.y, aTarget.z)
              + flow(aTarget*0.35 + vec3(t*0.3, 0.0, t*0.2)) * vec3(1.3, 0.55, 1.6);
    p1 = mix(p1, dust, hold) + flow(aSphere*0.4 + t*0.3) * sin(PI*sh) * 1.6;
  }

  vec3 from = isName ? p1 : rotY(p1, s2*2.2) * (1.0 + 0.45*arc);
  vec3 tgt = aTarget;
  // drones hovering in place once the image holds
  tgt += flow(aTarget*0.55 + vec3(t*0.22)) * 0.03 * uIdle;
  tgt.z += sin(aTarget.x*0.6 + aTarget.y*0.4 + t*0.7) * 0.08 * uIdle;

  vec3 p = mix(from, tgt, e2);
  p += flow(aTarget*0.3 + vec3(t*0.25) + aSeed.z*4.0) * arc * 2.1;
  p.z += arc * 1.2;

  // pointer ripple
  vec2 dp = p.xy - uPointer.xy;
  float pr = exp(-dot(dp,dp)*0.9) * uPointerAmt;
  p.xy += normalize(dp + 1e-4) * pr * 0.45;
  p.z  += pr * 1.4;

  // ── colour ──────────────────────────────────────────────────
  vec3 warm = vec3(1.0, 0.76, 0.66);
  float tw = 0.7 + 0.3*sin(t*(1.2 + aSeed.w*2.6) + aSeed.x*40.0);
  vec3 c = mix(warm*(0.28 + 0.32*tw), warm*(0.12 + 0.5*facing*facing), e1);
  c = mix(c, warm*(0.18 + 0.22*tw), hold);

  vec3 cT = aColor * aBright * 1.15;
  cT *= 1.0 + 0.12*sin(t*(1.6 + aSeed.w*3.0) + aSeed.y*50.0)*uIdle;
  float band = exp(-pow((aTarget.y - uPulseY)*0.9, 2.0)) * uPulseAmt;
  cT *= 1.0 + band*1.8;
  if (isName) {
    float sh = exp(-pow((aOrder - uShimmer)*6.0, 2.0));
    cT *= 1.0 + sh*1.1*uIdle;
  }
  c = mix(c, cT, e2);
  c *= 1.0 + 0.5*arc;
  c *= 1.0 + pr*0.45;

  float fadeIn = clamp((uIntro - aSeed.z*0.6)/0.4, 0.0, 1.0);
  vColor = c * fadeIn * uMaster;

  // ── size ────────────────────────────────────────────────────
  float sz = uSize * (0.8 + aSeed.w*0.4);
  sz *= mix(mix(1.1, 0.8, e1), 0.5 + 0.7*sqrt(aBright), e2);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = max(1.0, sz * uScale / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;

export const spriteFragment = /* glsl */ `
varying vec3 vColor;
void main(){
  vec2 uv = gl_PointCoord*2.0 - 1.0;
  float r2 = dot(uv, uv);
  if (r2 > 1.0) discard;
  float core = exp(-r2*18.0);
  float halo = exp(-r2*4.0) * 0.05;
  gl_FragColor = vec4(vColor * (core + halo), 1.0);
}
`;

// Generic sprite points (stars, fireworks): per-point colour + size.
export const simpleVertex = /* glsl */ `
uniform float uScale;
uniform float uTime;
uniform float uTwinkle;
attribute vec3 color;
attribute float size;
varying vec3 vColor;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float tw = 1.0 - uTwinkle * (0.5 + 0.5*sin(uTime*(0.8 + fract(position.x*7.13)*2.5) + position.y*13.7));
  vColor = color * tw;
  gl_PointSize = max(1.0, size * uScale / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;

export const auraFragment = /* glsl */ `
uniform float uAmt;
uniform float uTime;
varying vec2 vUv;
void main(){
  vec2 p = vUv - 0.5;
  float d = length(p * vec2(1.0, 1.15));
  float g = exp(-d*d*9.0);
  vec3 col = mix(vec3(0.06, 0.03, 0.14), vec3(0.22, 0.11, 0.16), g);
  gl_FragColor = vec4(col * g * uAmt * (0.9 + 0.1*sin(uTime*0.7)), 1.0);
}
`;

export const quadVertex = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

// Final grade: vignette + fine film grain.
export const gradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float v = smoothstep(1.15, 0.25, length((vUv-0.5)*vec2(1.25,1.0)));
      c.rgb *= mix(0.4, 1.0, v);
      c.rgb += (hash(vUv*1000.0 + fract(uTime)*91.0) - 0.5) * 0.02 * v;
      gl_FragColor = c;
    }`,
};
