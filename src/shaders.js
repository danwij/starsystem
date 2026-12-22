// All cel shading lives here: light is cut into flat steps, shapes get ink outlines.
import * as THREE from 'three';

export const MAX_LIGHTS = 4, MAX_SHADOWS = 24, MAX_HOLES = 4, MAX_WAVES = 4;
const v4s = n => Array.from({ length: n }, () => new THREE.Vector4());

/** Uniforms shared by every material. view.js refreshes them once per frame. */
export const G = {
  uTime: { value: 0 },
  uL: { value: v4s(MAX_LIGHTS) }, // star position, brightness
  uLC: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Color('#fff')) },
  uLN: { value: 0 },
  uO: { value: v4s(MAX_SHADOWS) }, // shadow casters: position, radius
  uON: { value: 0 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uInk: { value: 2.5 }, // outline width in pixels
};

const NOISE = /* glsl */`
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.53, s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+7.1; a*=.5; } return s; }`;

const LIGHT = /* glsl */`
uniform vec4 uL[${MAX_LIGHTS}]; uniform vec3 uLC[${MAX_LIGHTS}]; uniform int uLN;
uniform vec4 uO[${MAX_SHADOWS}]; uniform int uON;
// Returns the light step (dark, half, full). Other worlds in the way cast hard shadows: eclipses!
float toon(vec3 P, vec3 N, bool flatSide, out vec3 tint, out vec3 dir){
  float best=0.; tint=vec3(1.); dir=vec3(.45,.7,.55);
  if(uLN==0){ float l=dot(N,normalize(dir)); return l>.4?.62:.3; }
  dir=vec3(0.);
  for(int i=0;i<uLN;i++){
    vec3 L=uL[i].xyz-P; float d=length(L); L/=d;
    float l=flatSide?1.:dot(N,L);
    if(i==0) dir=L;
    if(l>0.) for(int j=0;j<uON;j++){
      vec3 c=uO[j].xyz-P; float t=dot(c,L);
      if(t>.02 && t<d && length(c-L*t)<uO[j].w){ l=0.; break; }
    }
    l*=uL[i].w;
    if(l>best){ best=l; tint=uLC[i]; dir=L; }
  }
  return best>.38?1.:best>.06?.66:.3;
}
vec3 lit(vec3 c, float s, vec3 tint){ return c*mix(vec3(.3,.36,.62),mix(vec3(1.),tint,.16),s); }`;

const BODY_VERT = /* glsl */`
varying vec3 vP, vN, vW;
void main(){
  mat4 m=modelMatrix;
  #ifdef USE_INSTANCING
    m=m*instanceMatrix;
  #endif
  vP=position; vec4 w=m*vec4(position,1.); vW=w.xyz; vN=mat3(m)*normal;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

const mat = (vertexShader, fragmentShader, uniforms, more) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...G, ...uniforms }, ...more });
const cols = (list, n = 5) => ({ value: Array.from({ length: n }, (_, i) => new THREE.Color(list[Math.min(i, list.length - 1)])) });
const u = value => ({ value });

// ---------------------------------------------------------------- worlds
export const TYPES = { rock: 0, living: 1, bands: 2, ice: 3, cloudy: 4, eyeball: 5, lump: 6, cigar: 6 };
export const worldMat = (skin, seed = 0) => mat(BODY_VERT, /* glsl */`
precision highp float;
uniform float uTime,uSeed,uHeat,uN,uCaps,uSpot,uLife,uAurora; uniform int uType; uniform vec3 uC[5];
varying vec3 vP,vN,vW;
${NOISE}${LIGHT}
float crater(vec3 x){ vec3 i=floor(x), f=fract(x); float best=9.;
  for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++)for(int c=-1;c<=1;c++){ vec3 g=vec3(a,b,c), k=i+g;
    vec3 o=vec3(hash(k),hash(k+31.),hash(k+57.))*.7+.15; float r=.1+.3*hash(k+11.)*hash(k+5.);
    best=min(best,length(g+o-f)/r); } return best; }
void main(){
  vec3 p=normalize(vP), q=p+uSeed, N=normalize(vN), V=normalize(cameraPosition-vW), tint, L;
  float s=toon(vW,N,false,tint,L), glow=0.; vec3 c=uC[1]; bool sea=false, land=false;
  if(uType==0||uType==6){
    float n=fbm(q*2.4); c=n<.44?uC[0]:n<.58?uC[1]:uC[2];
    if(uType==0){ float k=crater(q*3.2); if(k<.72) c*=.76; else if(k<1.) c=mix(c,uC[2],.7); }
    if(uCaps>.5 && abs(p.y)+(n-.5)*.35>.88) c=vec3(.97,.98,1.);
  } else if(uType==1){
    float h=fbm(q*1.9), dry=clamp(uHeat,0.,1.), cold=clamp(-uHeat,0.,1.);
    land=h>.52; sea=!land && dry<.6;
    vec3 water=h>.47?uC[1]:uC[0]; vec3 ground=h<.55?uC[2]:h<.68?uC[3]:uC[4];
    c=land?mix(ground,mix(uC[4],uC[2],.5),dry):mix(water,h>.47?uC[2]:uC[4],step(.5,dry));
    float lat=abs(p.y)+(h-.5)*.35;
    if(dry<.5 && lat>mix(.87,-.4,cold)){ c=h>.5?vec3(1.):vec3(.8,.92,1.); sea=false; land=false; }
    if(dry<.7 && fbm(vec3(q.x*2.1+uTime*.02,q.y*4.2,q.z*2.1+uTime*.013)+9.)>.62){ c=vec3(1.); sea=false; land=false; }
  } else if(uType==2){
    float w=(fbm(vec3(q.x*1.6+uTime*.03,q.y*6.,q.z*1.6))-.5)*.16, y=(p.y+w)*.5+.5;
    c=uC[int(mod(floor(y*uN),4.))];
    if(uSpot>.5){ float d=length((p-normalize(vec3(.8,-.34,.5)))*vec3(1.,2.,1.)); if(d<.3) c=uC[4]; else if(d<.4) c=uC[2]; }
  } else if(uType==3){
    float n=fbm(q*2.2); c=n<.42?uC[0]:n<.58?uC[1]:uC[2];
    if(abs(fbm(q*2.7+5.)-.5)<.014) c=uC[3];
  } else if(uType==4){
    float n=fbm(vec3(q.x*1.2+uTime*.03,q.y*3.6+fbm(q*1.5)*2.,q.z*1.2)); c=n<.44?uC[0]:n<.58?uC[1]:uC[2];
  } else {
    float k=(uLN==0?-1.:dot(N,L))+(fbm(q*3.)-.5)*.3;
    if(k>.78){ c=uC[0]; sea=true; } else if(k>.66) c=uC[1]; else if(k>.54) c=uC[2];
    else { c=uC[3]; if(abs(fbm(q*2.7+5.)-.5)<.016) c=vec3(.55,.75,.88); }
  }
  if(uHeat>1.){ float m=uHeat-1., f=abs(fbm(q*2.5+uTime*.015)-.5);
    if(f<.035*m){ c=vec3(1.,.9,.35); glow=1.; } else if(f<.085*m){ c=vec3(1.,.42,.12); glow=1.; } else c=mix(c,c*vec3(.55,.4,.42),m); }
  vec3 o=lit(c,s,tint);
  if(uLife>.5 && land && s<.5 && noise(q*26.)>.7){ o=vec3(1.,.87,.45); }
  if(sea && s>.9 && dot(reflect(-L,N),V)>.93) o=vec3(1.);
  if(s>.9 && 1.-dot(N,V)>.74) o=mix(o,vec3(1.),.28);
  if(uAurora>0.){ float a=atan(p.z,p.x), y=abs(p.y)-.8-.05*sin(a*5.+uTime*3.)-.03*sin(a*11.-uTime*2.);
    if(abs(y)<.075*min(uAurora,1.)){ o=y>.025?vec3(.8,.45,1.):vec3(.35,1.,.62); glow=1.; } }
  gl_FragColor=vec4(mix(o,c,glow*step(1.0001,uHeat)*step(uAurora,0.)),1.);
}`, { uC: cols(skin.c), uType: u(TYPES[skin.t] ?? 0), uSeed: u(seed), uHeat: u(skin.heat || 0), uN: u(skin.n || 6), uCaps: u(skin.caps || 0),
  uSpot: u(skin.spot || 0), uLife: u(0), uAurora: u(0) });

export const starMat = (skin, seed = 0, dim = 0) => mat(BODY_VERT, /* glsl */`
precision highp float;
uniform float uTime,uSeed,uDim; uniform vec3 uC[3]; varying vec3 vP,vN,vW; ${NOISE}
void main(){
  vec3 p=normalize(vP), q=p+uSeed; float e=dot(normalize(vN),normalize(cameraPosition-vW));
  float n=fbm(q*3.2+vec3(0.,uTime*.06,uTime*.03)); if(uDim>.5) n=fbm(vec3(q.x,q.y*4.,q.z)+uTime*.03);
  vec3 c=n<.42?uC[0]:n<.6?uC[1]:uC[2];
  if(e<.42) c=mix(uC[0],uC[1],step(.26,e)*.6);
  if(uDim<.5 && fbm(q*2.1+20.)>.72) c=uC[0]*.72;
  gl_FragColor=vec4(c,1.);
}`, { uC: cols(skin.c, 3), uSeed: u(seed), uDim: u(dim) });

export const blackMat = () => new THREE.MeshBasicMaterial({ color: '#020308' });

/** Ink line: the same shape again, pushed outward by a fixed number of pixels and seen from inside. */
export const inkMat = (color = '#071019', px = 1) => mat(/* glsl */`
uniform vec2 uRes; uniform float uInk,uPx;
void main(){
  mat4 m=modelMatrix;
  #ifdef USE_INSTANCING
    m=m*instanceMatrix;
  #endif
  vec4 c=projectionMatrix*viewMatrix*m*vec4(position,1.);
  vec2 n=(projectionMatrix*viewMatrix*vec4(mat3(m)*normalize(position),0.)).xy*uRes;
  float seen=length(m[0].xyz)*projectionMatrix[1][1]*uRes.y*.5/c.w; // radius in pixels: small things get thin lines
  c.xy+=normalize(n+1e-6)*min(uInk*uPx,seen*.22)*2./uRes*c.w; gl_Position=c;
}`, 'uniform vec3 uC; void main(){ gl_FragColor=vec4(uC,1.); }', { uC: u(new THREE.Color(color)), uPx: u(px) }, { side: THREE.BackSide });

// ---------------------------------------------------------------- flat things
const FLAT_VERT = /* glsl */`varying vec2 vQ; varying vec3 vW; varying vec3 vVel;
void main(){ vQ=position.xy; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz;
  vVel=normalize(mat3(modelMatrix)*vec3(-position.y,position.x,0.)); gl_Position=projectionMatrix*viewMatrix*w; }`;

export const ringMat = (skin, inner, outer) => mat(FLAT_VERT, /* glsl */`
precision highp float; uniform vec3 uC[3]; uniform vec2 uR; uniform float uThin,uGrow; varying vec2 vQ; varying vec3 vW; ${NOISE}${LIGHT}
void main(){
  float t=(length(vQ)-uR.x)/(uR.y-uR.x); vec3 tint,L;
  if(t<0.||t>1.||(t>.63&&t<.68)) discard;
  if(uThin>.5 && fract(t*4.)>.3) discard;
  if((atan(vQ.y,vQ.x)/6.2832+.5)>uGrow) discard;
  float n=hash(vec3(floor(t*17.),3.,1.)); if(n<.1) discard;
  gl_FragColor=vec4(lit(n<.4?uC[2]:n<.72?uC[0]:uC[1],max(.3,toon(vW,vec3(0.),true,tint,L)),tint),1.);
}`, { uC: cols(skin, 3), uR: u(new THREE.Vector2(inner, outer)), uThin: u(0), uGrow: u(1) }, { side: THREE.DoubleSide });

/** Swirling disc for black holes and baby stars. The side spinning towards you is brighter, as in reality. */
export const discMat = (c, inner, outer, hot) => mat(FLAT_VERT, /* glsl */`
precision highp float; uniform vec3 uC[3]; uniform vec2 uR; uniform float uTime,uHot; varying vec2 vQ; varying vec3 vW,vVel; ${NOISE}
void main(){
  float r=length(vQ), t=(r-uR.x)/(uR.y-uR.x); if(t<0.||t>1.) discard;
  float a=atan(vQ.y,vQ.x)-uTime*mix(.5,2.2,uHot)+3.2*log(r);
  float n=noise(vec3(cos(a)*2.6,sin(a)*2.6,r*2.2))*.65+noise(vec3(cos(a)*6.,sin(a)*6.,r*5.))*.35;
  if(n<.22+.42*smoothstep(.45,1.,t)+.3*smoothstep(.06,0.,t)) discard;
  float b=n+(.5-t)*.7+uHot*.38*dot(vVel,normalize(cameraPosition-vW));
  gl_FragColor=vec4(b<.42?uC[0]:b<.72?uC[1]:uC[2],1.);
}`, { uC: cols(c, 3), uR: u(new THREE.Vector2(inner, outer)), uHot: u(hot) }, { side: THREE.DoubleSide });

// ---------------------------------------------------------------- glows and camera-facing quads
const BILL_VERT = /* glsl */`varying vec2 vQ;
void main(){ vQ=position.xy; float s=length(modelMatrix[0].xyz);
  vec4 v=viewMatrix*vec4(modelMatrix[3].xyz,1.); v.xy+=position.xy*s; gl_Position=projectionMatrix*v; }`;
// Light added on top. Alpha carries the brightness so glows also look right on transparent button pictures.
const ADD = 'vec4 add(vec3 c){ float a=clamp(max(c.r,max(c.g,c.b)),.001,1.); return vec4(c/a,a); }';
const GLOW = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

/** Stepped glow around stars. uIn is where the surface is, as a fraction of the quad. */
export const haloMat = (color, inner, power = 1) => mat(BILL_VERT, /* glsl */`
precision highp float; uniform vec3 uCol; uniform float uIn,uPow,uTime; varying vec2 vQ; ${ADD}
void main(){ float d=length(vQ), a=atan(vQ.y,vQ.x);
  float g=1.-(d-uIn)/(1.-uIn); g+=.055*sin(a*9.+uTime*.7)+.04*sin(a*5.-uTime*.5);
  if(d>1.||g<=.12) discard; g=d<uIn?1.:floor(g*4.+.4)/4.;
  gl_FragColor=add(uCol*g*g*.5*uPow); }`, { uCol: u(new THREE.Color(color)), uIn: u(inner), uPow: u(power) }, GLOW);

export const shockMat = color => mat(BILL_VERT, /* glsl */`
precision highp float; uniform vec3 uCol; uniform float uLife; varying vec2 vQ; ${ADD}
void main(){ float d=length(vQ), w=.05+.22*uLife; if(d>1.||d<1.-w) discard;
  gl_FragColor=add(uCol*(d>1.-w*.45?1.:.5)*min(1.,uLife*2.)); }`, { uCol: u(new THREE.Color(color)), uLife: u(1) }, GLOW);

export const photonMat = color => mat(BILL_VERT, /* glsl */`
uniform vec3 uCol; varying vec2 vQ; void main(){ float d=length(vQ); if(d>1.||d<.86) discard; gl_FragColor=vec4(d>.93?uCol:vec3(1.),1.); }`,
{ uCol: u(new THREE.Color(color)) }, { transparent: false });

export const wormMat = c => mat(BILL_VERT, /* glsl */`
precision highp float; uniform vec3 uC[3]; uniform float uTime; varying vec2 vQ;
void main(){ float d=length(vQ); if(d>1.) discard; float a=atan(vQ.y,vQ.x);
  float s=sin(a*3.+log(d+.02)*7.+uTime*3.); vec3 c=s>.35?uC[2]:s>-.4?uC[1]:uC[0];
  if(d<.2) c=vec3(.01,.05,.08); if(d>.92) c=vec3(.03,.07,.1); gl_FragColor=vec4(c,1.); }`, { uC: cols(c, 3) });

/** Cone of light: pulsar beams, jets, gamma-ray bursts. Geometry runs from y=0 to y=1. */
export const beamMat = color => mat(/* glsl */`varying vec3 vP,vN,vW; void main(){ vP=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`,
/* glsl */`precision highp float; uniform vec3 uCol; uniform float uTime,uLife; varying vec3 vP,vN,vW; ${ADD}
void main(){ float f=abs(dot(normalize(vN),normalize(cameraPosition-vW))), g=f*(1.-vP.y)*uLife*(.85+.15*sin(vP.y*30.-uTime*14.));
  g=floor(g*4.+.5)/4.; if(g<=0.) discard; gl_FragColor=add(uCol*g*.8); }`, { uCol: u(new THREE.Color(color)), uLife: u(1) }, { ...GLOW, side: THREE.DoubleSide });

export const galaxyMat = (c, turn = 1) => mat(FLAT_VERT, /* glsl */`
precision highp float; uniform vec3 uC[3]; uniform float uTurn,uTime; varying vec2 vQ; ${NOISE}
void main(){ float r=length(vQ); if(r>1.) discard; float a=atan(vQ.y,vQ.x)*uTurn;
  float arm=.5+.5*cos(2.*(a-uTime*.02)-6.5*log(r+.06)); float n=fbm(vec3(vQ*7.,2.));
  float g=arm*.75*(1.-r)+n*.55*(1.-r)+smoothstep(.3,0.,r); if(g<.3) discard;
  vec3 col=r<.13?uC[2]:g>.72?mix(uC[1],uC[2],smoothstep(.4,.1,r)):uC[0];
  if(hash(vec3(floor(vQ*70.),1.))>.95) col=vec3(1.);
  gl_FragColor=vec4(col,g>.5?.95:.5); }`, { uC: cols(c, 3), uTurn: u(turn) }, { transparent: true, depthWrite: false, side: THREE.DoubleSide });

// ---------------------------------------------------------------- puffs: smoke, gas, clouds, sparks
export const puffMat = alpha => mat(/* glsl */`
attribute vec4 iP,iC; uniform float uAlpha; varying vec2 vQ; varying vec4 vC;
void main(){ vQ=position.xy; vC=iC; vec4 w=modelMatrix*vec4(iP.xyz,1.); float s=iP.w*length(modelMatrix[0].xyz);
  vec4 v=viewMatrix*w; if(uAlpha>=1.) s=min(s,-v.z*.045); // sparks near the camera must not fill the screen
  v.xy+=position.xy*s; gl_Position=projectionMatrix*v; }`, /* glsl */`
precision highp float; uniform float uAlpha; varying vec2 vQ; varying vec4 vC;
void main(){ float d=length(vQ); if(d>1.) discard; vec3 c=vC.rgb;
  if(vC.a>.5) c=d<.55?mix(c,vec3(1.),.55):c; // glowing spark
  else { float s=dot(vec3(vQ,sqrt(1.-d*d)),normalize(vec3(-.5,.65,.5))); c=s>.72?mix(c,vec3(1.),.22):s>.15?c:c*vec3(.62,.6,.78); }
  gl_FragColor=vec4(c,uAlpha<1.?uAlpha*(d>.8?.45:1.):1.); }`, { uAlpha: u(alpha) },
alpha < 1 ? { transparent: true, depthWrite: false } : {});

// ---------------------------------------------------------------- orbit paths and the comfy zone
export const orbitMat = () => mat(/* glsl */`
uniform vec3 uCen,uP,uQ; uniform vec2 uRes; uniform float uE; attribute vec2 aT; varying float vF;
vec4 at(float t){ return projectionMatrix*viewMatrix*vec4(uCen+uP*cos(t)+uQ*sin(t),1.); }
void main(){ vec4 a=at(aT.x), b=at(aT.x+.02); vec2 d=(b.xy/b.w-a.xy/a.w)*uRes; vec2 n=normalize(vec2(-d.y,d.x)+1e-6);
  a.xy+=n*aT.y*1.6*2./uRes*a.w; vF=fract((uE-aT.x)/6.2832); gl_Position=a; }`, /* glsl */`
uniform vec3 uCol; varying float vF; void main(){ gl_FragColor=vec4(uCol,vF<.12?.85:vF<.35?.5:.24); }`,
{ uCen: u(new THREE.Vector3()), uP: u(new THREE.Vector3()), uQ: u(new THREE.Vector3()), uE: u(0), uCol: u(new THREE.Color('#bfe6f2')) },
{ transparent: true, depthWrite: false, side: THREE.DoubleSide });

export const zoneMat = () => mat(FLAT_VERT, /* glsl */`
uniform float uTime; varying vec2 vQ; void main(){ float r=length(vQ), a=atan(vQ.y,vQ.x); float e=min(r-.9,1.4-r);
  gl_FragColor=vec4(.45,.95,.5,e<.015?.8:fract(a*9.55+r*3.+uTime*.05)<.5?.2:.12); }`, {}, { transparent: true, depthWrite: false, side: THREE.DoubleSide });

// ---------------------------------------------------------------- the painted sky
export const skyMat = () => mat(/* glsl */`varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position.z=gl_Position.w*.99999; }`,
/* glsl */`precision highp float; uniform vec3 uC[4]; uniform float uSeed,uTime; varying vec3 vP; ${NOISE}
void main(){ vec3 p=normalize(vP);
  float band=1.-abs(dot(p,normalize(vec3(.35,.8,.45))))*1.5;
  float n=fbm(p*2.1+uSeed)+band*.2; vec3 c=n<.5?uC[0]:n<.6?uC[1]:n<.71?uC[2]:uC[3];
  for(int k=0;k<2;k++){ float sc=k==0?38.:95.; vec3 x=p*sc+uSeed, i=floor(x); float h=hash(i+float(k)*9.);
    if(h>(k==0?.93:.955-.05*max(band,0.))){ vec3 o=vec3(hash(i+1.),hash(i+2.),hash(i+3.))*.6+.2; float d=length(fract(x)-o);
      float r=(k==0?.055+.05*hash(i+4.):.09)*(.85+.15*sin(uTime*1.5+h*400.)); if(d<r) c=h>.985?vec3(1.,.82,.6):vec3(.97,.98,.93); } }
  gl_FragColor=vec4(c,1.); }`, { uC: cols(['#0b2233', '#0f2d42', '#143a52', '#1b4a63'], 4), uSeed: u(3) }, { side: THREE.BackSide, depthWrite: false });

/** Final pass: bends the picture around black holes and wobbles it for gravitational waves. */
export const finalMat = (color, depth) => mat('varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', /* glsl */`
precision highp float; uniform sampler2D tScene; uniform highp sampler2D tDepth; uniform vec4 uHole[${MAX_HOLES}], uWave[${MAX_WAVES}];
uniform int uHN; uniform vec2 uNF, uRes; varying vec2 vUv;
float z(vec2 p){ return uNF.x*uNF.y/(uNF.y-(uNF.y-uNF.x)*texture2D(tDepth,p).x); }
void main(){ vec2 asp=vec2(uRes.x/uRes.y,1.), p=vUv; float here=z(vUv);
  for(int i=0;i<${MAX_WAVES};i++) if(uWave[i].w>0.){ vec2 d=(vUv-uWave[i].xy)*asp; float r=length(d)+1e-4, k=r-uWave[i].z;
    p+=d/r/asp*sin(k*70.)*exp(-k*k*60.)*uWave[i].w; }
  // xy: place on screen, z: Einstein radius, w: distance. Only what is behind the hole gets bent.
  for(int i=0;i<uHN;i++){ vec4 h=uHole[i]; vec2 d=(p-h.xy)*asp; float r=length(d)+1e-5;
    if(here>h.w && r<h.z*4.){ vec2 q=h.xy+d*(1.-h.z*h.z/(r*r)*(1.-smoothstep(2.,4.,r/h.z)))/asp; if(z(clamp(q,0.,1.))>h.w*.9) p=q; } }
  gl_FragColor=vec4(texture2D(tScene,clamp(p,.001,.999)).rgb,1.); }`,
{ tScene: u(color), tDepth: u(depth), uHole: u(v4s(MAX_HOLES)), uHN: u(0), uWave: u(v4s(MAX_WAVES)), uNF: u(new THREE.Vector2()) }, { depthTest: false, depthWrite: false });
