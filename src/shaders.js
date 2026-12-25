// Both picture styles live here. Cartoon: light is cut into flat steps, shapes get ink outlines.
// Realistic (#ifdef REAL): smooth light, soft shadows, bumpy ground, air, no outlines.
import * as THREE from 'three';
import { MIRROR, WIDE } from './physics.js';

export const MAX_LIGHTS = 4, MAX_SHADOWS = 24, MAX_HOLES = 4, MAX_WAVES = 4;
const v4s = n => Array.from({ length: n }, () => new THREE.Vector4());

/** Uniforms shared by every material. view.js refreshes them once per frame. */
export const G = {
  uTime: { value: 0 },
  uL: { value: v4s(MAX_LIGHTS) }, // star position, distance of what is built around it
  uLC: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Color('#fff')) },
  uLB: { value: Array(MAX_LIGHTS).fill(0) }, // what that is: 0 nothing, or 1 + its place in BUILT
  uLN: { value: 0 },
  uO: { value: v4s(MAX_SHADOWS) }, // shadow casters: position, radius
  uON: { value: 0 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uInk: { value: 2.5 }, // outline width in pixels
};

export const BUILT = ['dyson', 'ringworld', 'engine'];

const NOISE = /* glsl */`
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.53, s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+7.1; a*=.5; } return s; }
float fine(vec3 p){ float a=.5, s=0.; for(int i=0;i<6;i++){ s+=a*noise(p); p=p*2.07+3.7; a*=.5; } return s; }
vec3 blend(vec3 a, vec3 b, vec3 c, float n){ return mix(mix(a,b,smoothstep(.34,.5,n)),c,smoothstep(.5,.68,n)); }`;

const LIGHT = /* glsl */`
uniform vec4 uL[${MAX_LIGHTS}]; uniform vec3 uLC[${MAX_LIGHTS}]; uniform int uLN; uniform float uLB[${MAX_LIGHTS}];
uniform vec4 uO[${MAX_SHADOWS}]; uniform int uON;
// Does starlight get past what is built around the star? L points to the star. The same as shaded() in physics.js.
float past(float kind, float shell, vec3 L, float d){
  if(kind<.5||d<shell*1.02) return 1.;
  return kind<1.5?0.:kind<2.5?step(${WIDE},abs(L.y)):step(-L.x,${MIRROR});
}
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
      if(t>.02*uO[j].w && t<d && length(c-L*t)<uO[j].w){ l=0.; break; }
    }
    l*=past(uLB[i],uL[i].w,L,d);
    if(l>best){ best=l; tint=uLC[i]; dir=L; }
  }
  return best>.38?1.:best>.06?.66:.3;
}
// Realistic light: all stars add up and shadows have soft edges. Works in linear light.
vec3 sun(vec3 P, vec3 N, bool flatSide, out vec3 dir){
  dir=normalize(vec3(.45,.7,.55)); float best=-1.;
  if(uLN==0) return vec3(.1,.13,.2)*(flatSide?.6:.15+max(dot(N,dir),0.));
  vec3 sum=vec3(.010,.013,.022);
  for(int i=0;i<uLN;i++){
    vec3 L=uL[i].xyz-P; float d=length(L); L/=d;
    float l=flatSide?.75:max(dot(N,L),0.); l*=smoothstep(0.,.35,l); // dusk
    if(l>0.) for(int j=0;j<uON;j++){
      vec3 c=uO[j].xyz-P; float t=dot(c,L);
      if(t>.02*uO[j].w && t<d) l*=smoothstep(.86,1.1,length(c-L*t)/uO[j].w);
    }
    l*=past(uLB[i],uL[i].w,L,d); sum+=l*mix(vec3(1.),uLC[i]*uLC[i],.4);
    if(l>best){ best=l; dir=L; }
  }
  return sum;
}
vec3 film(vec3 c){ return pow(c/(1.+.2*c),vec3(1./2.2)); }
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

export let real = false;
// The realistic planet shader is big, so each type of world gets its own small one. All in one takes minutes to compile on Windows.
const flags = un => (real ? { REAL: 1, ...(un.uType && { TYPE: un.uType.value }) } : {});
/** Picks the style for materials made from now on and for those already under `root`, if given. */
export function setReal(on, root) {
  real = on;
  root?.traverse(({ material: m }) => { if (m?.isShaderMaterial) { m.defines = flags(m.uniforms); m.needsUpdate = true; } });
}
const mat = (vertexShader, fragmentShader, uniforms, more) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...G, ...uniforms }, defines: flags(uniforms), ...more });
const cols = (list, n = 5) => ({ value: Array.from({ length: n }, (_, i) => new THREE.Color(list[Math.min(i, list.length - 1)])) });
const u = value => ({ value });

// ---------------------------------------------------------------- worlds
export const TYPES = { rock: 0, living: 1, bands: 2, ice: 3, cloudy: 4, eyeball: 5, lump: 6, cigar: 6 };
const REAL_WORLD = /* glsl */`
#define uType TYPE
#if TYPE==1
#define HILLS 4
#else
#define HILLS 6
#endif
uniform mat4 modelMatrix;
// Like noise(), but xyz is the slope and w the height. Working the slope out beats measuring it with three more samples.
vec4 hill(vec3 x){ vec3 i=floor(x), f=fract(x), u=f*f*(3.-2.*f), du=6.*f*(1.-f);
  float a=hash(i), b=hash(i+vec3(1,0,0)), c=hash(i+vec3(0,1,0)), d=hash(i+vec3(1,1,0)), e=hash(i+vec3(0,0,1)), k=hash(i+vec3(1,0,1)), g=hash(i+vec3(0,1,1)), h=hash(i+vec3(1,1,1));
  float k1=b-a, k2=c-a, k3=e-a, k4=a-b-c+d, k5=a-c-e+g, k6=a-b-e+k, k7=b+c+e+h-a-d-k-g;
  return vec4(du*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z, k2+k5*u.z+k4*u.x+k7*u.z*u.x, k3+k6*u.x+k5*u.y+k7*u.x*u.y),
    a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z); }
vec4 hills(vec3 p, float a, float k, float o){ vec4 s=vec4(0.); float z=1.; for(int i=0;i<HILLS;i++){ vec4 n=hill(p); s+=a*vec4(n.xyz*z,n.w); p=p*k+o; z*=k; a*=.5; } return s; }
// Nearest crater: xyz is the slope of the ground, w its height (0 outside, below 0 in the bowl).
vec4 bowl(vec3 x){ vec3 i=floor(x), f=fract(x), to=vec3(1.); float d=9.;
  for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++)for(int c=-1;c<=1;c++){ vec3 g=vec3(a,b,c), k=i+g;
    vec3 v=f-g-vec3(hash(k),hash(k+31.),hash(k+57.))*.7-.15; float e=length(v)/(.1+.3*hash(k+11.)*hash(k+5.)); if(e<d){ d=e; to=v; } }
  float rim=exp(-25.*(d-1.)*(d-1.));
  return vec4(normalize(to+1e-5)*((d<1.?d:0.)-12.*(d-1.)*rim*.4), d<1.?d*d-1.:0.); }
void main(){
  vec3 p=normalize(vP), q=p+uSeed, N=normalize(vN), V=normalize(cameraPosition-vW), L;
  float near=1.-smoothstep(.01,.07,length(fwidth(p))); // from far away bumps would only flicker
  #if TYPE==1
    vec4 land0=hills(q*1.9,.53,2.03,7.1), rough=hills(q*9.,.5,2.07,3.7); // same continents as the cartoon
    float h=land0.w+.06*(rough.w-.5); vec3 slope=(land0.xyz*1.9+rough.xyz*.54)*.2;
  #elif TYPE==2 || TYPE==4
    float h=0.; vec3 slope=vec3(0.);
  #else
    vec4 land0=hills(q*2.4,.5,2.07,3.7); float h=land0.w; vec3 slope=land0.xyz*2.4*.11;
  #endif
  float wet=0., veil=0., town=0., dry=clamp(uHeat,0.,1.), cold=clamp(-uHeat,0.,1.);
  vec3 c, air=vec3(0.), glow=vec3(0.);
  if(uType==0||uType==6){
    c=blend(uC[0],uC[1],uC[2],h);
    if(uType==0){ vec4 a=bowl(q*3.2), b=bowl(q*8.+3.); slope+=(a.xyz+b.xyz*.7)*.3; c*=1.+.22*a.w+.15*b.w; }
    if(uCaps>.5) c=mix(c,vec3(.95,.97,1.),smoothstep(.86,.91,abs(p.y)+(h-.5)*.35));
  } else if(uType==1){
    float land=smoothstep(.515,.53,h);
    vec3 water=mix(uC[0]*.4,uC[1]*.75,smoothstep(.36,.52,h));
    vec3 ground=blend(uC[2]*.8,uC[3]*.9,uC[4],(h-.52)*1.7+.2+.35*noise(q*6.));
    c=mix(mix(water,uC[4]*.9,dry),mix(ground,mix(uC[4],uC[2],.4),dry),land);
    float edge=mix(.87,-.4,cold), ice=smoothstep(edge-.025,edge+.025,abs(p.y)+(h-.5)*.35+(fine(q*8.)-.5)*.1)*(1.-smoothstep(.35,.6,dry));
    c=mix(c,vec3(.93,.96,1.),ice); wet=(1.-land)*(1.-ice)*(1.-dry);
    vec3 k=vec3(q.x*2.1+uTime*.02,q.y*4.2,q.z*2.1+uTime*.013)+9.;
    veil=smoothstep(.46,.72,fine(k+fbm(k*.8+4.)*1.6))*(1.-smoothstep(.4,.8,dry))*.95;
    air=mix(vec3(.2,.48,1.),vec3(.9,.6,.35),dry);
    town=uLife*land*(1.-ice)*smoothstep(.55,.8,noise(q*46.))*smoothstep(.45,.62,noise(q*8.));
  } else if(uType==2){
    float w=(fbm(vec3(q.x*1.6+uTime*.03,q.y*6.,q.z*1.6))-.5)*.16+(fine(vec3(q.x*5.+uTime*.05,q.y*17.,q.z*5.))-.5)*.07;
    float y=((p.y+w)*.5+.5)*uN, i=floor(y);
    c=mix(uC[int(mod(i,4.))],uC[int(mod(i+1.,4.))],smoothstep(.45,1.,fract(y)));
    c*=.8+.4*fine(vec3(q.x*2.5,(q.y+w)*30.,q.z*2.5));
    if(uSpot>.5){ vec3 o=(p-normalize(vec3(.8,-.34,.5)))*vec3(1.,2.,1.); float d=length(o)+(fine(q*7.)-.5)*.12;
      c=mix(c,mix(uC[4],uC[2],.5+.5*sin(d*46.+atan(o.y,o.x)*2.)*smoothstep(0.,.2,d)*.6),1.-smoothstep(.26,.4,d)); }
    air=uC[1]*.7;
  } else if(uType==3){
    c=blend(uC[0],uC[1],uC[2],h); wet=.3;
    c=mix(c,uC[3]*.8,(1.-smoothstep(.004,.02,abs(fbm(q*2.7+5.)-.5)))*.85);
    float sea=step(.001,dry)*(1.-smoothstep(-.015,.015,h+(fine(q*8.)-.5)*.1-mix(.2,.85,dry))); // floes shrink as it melts
    c=mix(c,mix(vec3(.03,.13,.32),vec3(.1,.36,.58),smoothstep(.3,.7,h)),sea); wet=mix(wet,1.,sea);
  } else if(uType==4){
    c=blend(uC[0],uC[1],uC[2],fine(vec3(q.x*1.2+uTime*.03,q.y*3.6+fbm(q*1.5)*2.,q.z*1.2))); air=uC[2]*.8;
  } else {
    vec3 S; sun(vW,N,false,S); float k=(uLN==0?-1.:dot(N,S))+(h-.5)*.45;
    c=mix(mix(uC[3],vec3(.5,.7,.85),(1.-smoothstep(.004,.02,abs(fbm(q*2.7+5.)-.5)))*.8),uC[2],smoothstep(.5,.6,k));
    wet=smoothstep(.74,.78,k); c=mix(mix(c,uC[1],smoothstep(.62,.7,k)),uC[0]*.6,wet); air=vec3(.25,.5,.9);
  }
  if(uHeat>1.){ float m=min(uHeat-1.,1.), f=abs(fbm(q*2.5+uTime*.015)-.5)+(fine(q*13.)-.5)*.04, hot=1.-smoothstep(0.,.09*m,f);
    c*=mix(vec3(1.),vec3(.3,.24,.24),m); wet*=1.-m; glow=mix(vec3(.9,.07,.01),vec3(1.6,.8,.2),hot*hot)*hot*m; }
  slope-=p*dot(slope,p);
  vec3 B=normalize(N-mat3(modelMatrix)/length(modelMatrix[0].xyz)*slope*near*(1.-veil)*(1.-step(.5,wet)));
  vec3 light=sun(vW,B,false,L), o=mix(pow(c,vec3(2.2)),vec3(.85),veil)*light*1.5;
  o+=light*wet*(1.-veil)*pow(max(dot(reflect(-L,B),V),0.),45.)*.8;
  o+=vec3(1.,.55,.2)*town*(1.-veil)*(1.-smoothstep(.02,.15,light.g))*1.4;
  float rim=pow(1.-max(dot(N,V),0.),2.6); o=mix(o,air*air*light*1.6,rim*.8*step(.01,air.g));
  if(uAurora>0.){ float a=atan(p.z,p.x), y=abs(p.y)-.8-.05*sin(a*5.+uTime*3.)-.03*sin(a*11.-uTime*2.);
    glow+=mix(vec3(.1,1.,.4),vec3(.6,.2,1.),smoothstep(0.,.06,y))*exp(-y*y*500.)*(.5+.5*noise(vec3(a*14.,y*4.,uTime)))*min(uAurora,1.)*1.2; }
  gl_FragColor=vec4(film(o+glow),1.);
}`;
export const worldMat = (skin, seed = 0) => mat(BODY_VERT, /* glsl */`
precision highp float;
uniform float uTime,uSeed,uHeat,uN,uCaps,uSpot,uLife,uAurora; uniform int uType; uniform vec3 uC[5];
varying vec3 vP,vN,vW;
${NOISE}${LIGHT}
#ifdef REAL
${REAL_WORLD}
#else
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
    if(uHeat>0. && n<mix(.2,.85,min(uHeat,1.))){ c=n<.5?vec3(.12,.44,.76):vec3(.25,.63,.88); sea=true; } // floes shrink as it melts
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
}
#endif`, { uC: cols(skin.c), uType: u(TYPES[skin.t] ?? 0), uSeed: u(seed), uHeat: u(skin.heat || 0), uN: u(skin.n || 6), uCaps: u(skin.caps || 0),
  uSpot: u(skin.spot || 0), uLife: u(0), uAurora: u(0) });

/** Metal that people made: one colour outside, another inside. */
export const metalMat = (out, inside = out) => mat(BODY_VERT, /* glsl */`
precision highp float; uniform vec3 uOut,uIn; varying vec3 vP,vN,vW; ${LIGHT}
void main(){
  vec3 N=normalize(vN)*(gl_FrontFacing?1.:-1.), c=gl_FrontFacing?uOut:uIn, tint, L;
  #ifdef REAL
    vec3 light=sun(vW,N,false,L), V=normalize(cameraPosition-vW);
    gl_FragColor=vec4(film(pow(c,vec3(2.2))*(light*1.4+.05)+light*pow(max(dot(reflect(-L,N),V),0.),30.)*.6),1.); return;
  #endif
  gl_FragColor=vec4(lit(c,toon(vW,N,false,tint,L),tint),1.);
}`, { uOut: u(new THREE.Color(out)), uIn: u(new THREE.Color(inside)) }, { side: THREE.DoubleSide });

export const starMat = (skin, seed = 0, dim = 0) => mat(BODY_VERT, /* glsl */`
precision highp float;
uniform float uTime,uSeed,uDim; uniform vec3 uC[3]; varying vec3 vP,vN,vW; ${NOISE}
#ifdef REAL
void main(){
  vec3 p=normalize(vP), q=p+uSeed*vec3(1.,1.7,2.3); float e=max(dot(normalize(vN),normalize(cameraPosition-vW)),0.), t=uTime*.05;
  float n=fine(q*4.+vec3(0.,t,t*.6)+fbm(q*3.-t)*1.3), grain=noise(q*38.+t*4.);
  if(uDim>.5) n=fine(vec3(q.x*1.5,q.y*6.,q.z*1.5)+t*.6);
  vec3 c=mix(blend(uC[0],uC[1],uC[2],n),mix(uC[1],vec3(1.),.35),uDim>.5?0.:.35)*(.93+.14*grain);
  if(uDim<.5) c*=1.-.75*smoothstep(.7,.8,fbm(q*2.1+20.)); // star spots
  c=mix(c*uC[0],c,.25+.75*pow(e,.55)); // the edge is darker and redder: limb darkening
  gl_FragColor=vec4(c*(uDim>.5?.85:1.12),1.);
}
#else
void main(){
  vec3 p=normalize(vP), q=p+uSeed; float e=dot(normalize(vN),normalize(cameraPosition-vW));
  float n=fbm(q*3.2+vec3(0.,uTime*.06,uTime*.03)); if(uDim>.5) n=fbm(vec3(q.x,q.y*4.,q.z)+uTime*.03);
  vec3 c=n<.42?uC[0]:n<.6?uC[1]:uC[2];
  if(e<.42) c=mix(uC[0],uC[1],step(.26,e)*.6);
  if(uDim<.5 && fbm(q*2.1+20.)>.72) c=uC[0]*.72;
  gl_FragColor=vec4(c,1.);
}
#endif`, { uC: cols(skin.c, 3), uSeed: u(seed), uDim: u(dim) });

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
  #ifdef REAL
    float k=t*34., g=mix(hash(vec3(floor(k),3.,1.)),hash(vec3(floor(k)+1.,3.,1.)),smoothstep(.2,.8,fract(k)))*.75+noise(vec3(t*160.,1.,2.))*.25;
    float a=smoothstep(.05,.45,g)*smoothstep(0.,.03,t)*smoothstep(1.,.96,t)*.95; if(a<.03) discard;
    gl_FragColor=vec4(film(pow(blend(uC[2],uC[0],uC[1],g),vec3(2.2))*sun(vW,vec3(0.),true,L)*1.4),a); return;
  #endif
  float n=hash(vec3(floor(t*17.),3.,1.)); if(n<.1) discard;
  gl_FragColor=vec4(lit(n<.4?uC[2]:n<.72?uC[0]:uC[1],max(.3,toon(vW,vec3(0.),true,tint,L)),tint),1.);
}`, { uC: cols(skin, 3), uR: u(new THREE.Vector2(inner, outer)), uThin: u(0), uGrow: u(1) }, { side: THREE.DoubleSide, transparent: real });

/** Swirling disc for black holes and baby stars. The side spinning towards you is brighter, as in reality. */
export const discMat = (c, inner, outer, hot) => mat(FLAT_VERT, /* glsl */`
precision highp float; uniform vec3 uC[3]; uniform vec2 uR; uniform float uTime,uHot; varying vec2 vQ; varying vec3 vW,vVel; ${NOISE}
void main(){
  float r=length(vQ), t=(r-uR.x)/(uR.y-uR.x); if(t<0.||t>1.) discard;
  float a=atan(vQ.y,vQ.x)-uTime*mix(.5,2.2,uHot)+3.2*log(r);
  float n=noise(vec3(cos(a)*2.6,sin(a)*2.6,r*2.2))*.65+noise(vec3(cos(a)*6.,sin(a)*6.,r*5.))*.35;
  #ifdef REAL
    float f=n*.55+fine(vec3(cos(a)*4.,sin(a)*4.,r*9.))*.6, spin=dot(vVel,normalize(cameraPosition-vW));
    float body=smoothstep(.2,.75,f+.25-t*.45)*smoothstep(0.,.05,t)*smoothstep(1.,.55,t); if(body<.02) discard;
    vec3 heat=mix(blend(uC[0]*.6,uC[1],uC[2],1.-t),vec3(1.),uHot*smoothstep(.3,0.,t)*.7);
    gl_FragColor=vec4(heat*(.45+.8*f)*pow(1.+.5*uHot*spin,2.),min(1.,body*1.2)); return;
  #endif
  if(n<.22+.42*smoothstep(.45,1.,t)+.3*smoothstep(.06,0.,t)) discard;
  float b=n+(.5-t)*.7+uHot*.38*dot(vVel,normalize(cameraPosition-vW));
  gl_FragColor=vec4(b<.42?uC[0]:b<.72?uC[1]:uC[2],1.);
}`, { uC: cols(c, 3), uR: u(new THREE.Vector2(inner, outer)), uHot: u(hot) }, { side: THREE.DoubleSide, transparent: real });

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
  #ifdef REAL
    if(d>1.) discard; float x=clamp((d-uIn)/(1.-uIn),0.,1.), ray=.88+.07*sin(a*7.+uTime*.3)+.05*sin(a*17.-uTime*.2);
    gl_FragColor=add(uCol*(exp(-x*9.)*.75+pow(1.-x,3.)*.32*ray)*(1.-x)*uPow); return;
  #endif
  float g=1.-(d-uIn)/(1.-uIn); g+=.055*sin(a*9.+uTime*.7)+.04*sin(a*5.-uTime*.5);
  if(d>1.||g<=.12) discard; g=d<uIn?1.:floor(g*4.+.4)/4.;
  gl_FragColor=add(uCol*g*g*.5*uPow); }`, { uCol: u(new THREE.Color(color)), uIn: u(inner), uPow: u(power) }, GLOW);

export const shockMat = color => mat(BILL_VERT, /* glsl */`
precision highp float; uniform vec3 uCol; uniform float uLife; varying vec2 vQ; ${ADD}
void main(){ float d=length(vQ), w=.05+.22*uLife;
  #ifdef REAL
    if(d>1.) discard; gl_FragColor=add(uCol*(exp(-pow((1.-w*.5-d)/(w*.35),2.))+.12*d*d)*smoothstep(1.,.97,d)*min(1.,uLife*1.6)); return;
  #endif
  if(d>1.||d<1.-w) discard;
  gl_FragColor=add(uCol*(d>1.-w*.45?1.:.5)*min(1.,uLife*2.)); }`, { uCol: u(new THREE.Color(color)), uLife: u(1) }, GLOW);

export const photonMat = color => mat(BILL_VERT, /* glsl */`
uniform vec3 uCol; varying vec2 vQ; void main(){ float d=length(vQ);
  #ifdef REAL
    float g=exp(-pow((d-.86)/.045,2.)); if(d>1.||d<.8||g<.02) discard; gl_FragColor=vec4(mix(uCol,vec3(1.),g*.8),g); return;
  #endif
  if(d>1.||d<.86) discard; gl_FragColor=vec4(d>.93?uCol:vec3(1.),1.); }`,
{ uCol: u(new THREE.Color(color)) }, { transparent: real });

export const wormMat = c => mat(BILL_VERT, /* glsl */`
precision highp float; uniform vec3 uC[3]; uniform float uTime; varying vec2 vQ; ${NOISE}
void main(){ float d=length(vQ); if(d>1.) discard; float a=atan(vQ.y,vQ.x);
  #ifdef REAL
    float k=a+log(d+.02)*2.4+uTime*.8, n=fine(vec3(cos(k)*2.,sin(k)*2.,d*3.-uTime*.4));
    vec3 o=blend(uC[0]*.3,uC[1]*.7,uC[2],n-.12+.12*d)*smoothstep(.05,.5,d); o+=uC[2]*exp(-pow((d-.95)/.03,2.))*.6; gl_FragColor=vec4(o,1.); return;
  #endif
  float s=sin(a*3.+log(d+.02)*7.+uTime*3.); vec3 c=s>.35?uC[2]:s>-.4?uC[1]:uC[0];
  if(d<.2) c=vec3(.01,.05,.08); if(d>.92) c=vec3(.03,.07,.1); gl_FragColor=vec4(c,1.); }`, { uC: cols(c, 3) });

/** Cone of light: pulsar beams, jets, gamma-ray bursts. Geometry runs from y=0 to y=1. */
export const beamMat = color => mat(/* glsl */`varying vec3 vP,vN,vW; void main(){ vP=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`,
/* glsl */`precision highp float; uniform vec3 uCol; uniform float uTime,uLife; varying vec3 vP,vN,vW; ${ADD}
void main(){ float f=abs(dot(normalize(vN),normalize(cameraPosition-vW))), g=f*(1.-vP.y)*uLife*(.85+.15*sin(vP.y*30.-uTime*14.));
  #ifdef REAL
    g*=g*1.3;
  #else
    g=floor(g*4.+.5)/4.;
  #endif
  if(g<=0.) discard; gl_FragColor=add(uCol*g*.8); }`, { uCol: u(new THREE.Color(color)), uLife: u(1) }, { ...GLOW, side: THREE.DoubleSide });

export const galaxyMat = (c, turn = 1) => mat(FLAT_VERT, /* glsl */`
precision highp float; uniform vec3 uC[3]; uniform float uTurn,uTime; varying vec2 vQ; ${NOISE}
void main(){ float r=length(vQ); if(r>1.) discard; float a=atan(vQ.y,vQ.x)*uTurn;
  float arm=.5+.5*cos(2.*(a-uTime*.02)-6.5*log(r+.06)); float n=fbm(vec3(vQ*7.,2.));
  float g=arm*.75*(1.-r)+n*.55*(1.-r)+smoothstep(.3,0.,r);
  #ifdef REAL
    float k=smoothstep(.12,1.1,g*.8+fine(vec3(vQ*16.,4.))*.35*(1.-r)); vec3 o=mix(mix(uC[0],uC[1],k),uC[2],smoothstep(.35,0.,r));
    o+=step(.985,hash(vec3(floor(vQ*170.),1.)))*.6*(1.-r); gl_FragColor=vec4(o*(.7+.6*k),k*smoothstep(1.,.75,r)); return;
  #endif
  if(g<.3) discard;
  vec3 col=r<.13?uC[2]:g>.72?mix(uC[1],uC[2],smoothstep(.4,.1,r)):uC[0];
  if(hash(vec3(floor(vQ*70.),1.))>.95) col=vec3(1.);
  gl_FragColor=vec4(col,g>.5?.95:.5); }`, { uC: cols(c, 3), uTurn: u(turn) }, { transparent: true, depthWrite: false, side: THREE.DoubleSide });

// ---------------------------------------------------------------- puffs: smoke, gas, clouds, sparks
export const puffMat = alpha => mat(/* glsl */`
attribute vec4 iP,iC; uniform float uAlpha; varying vec2 vQ; varying vec4 vC; varying float vK;
void main(){ vQ=position.xy; vC=iC; vK=dot(iP.xyz,vec3(7.,13.,5.)); vec4 w=modelMatrix*vec4(iP.xyz,1.); float s=iP.w*length(modelMatrix[0].xyz);
  vec4 v=viewMatrix*w; if(uAlpha>=1.) s=min(s,-v.z*.045); // sparks near the camera must not fill the screen
  #ifdef REAL
    s*=uAlpha<1.?1.9:1.5; // soft edges look smaller
  #endif
  v.xy+=position.xy*s; gl_Position=projectionMatrix*v; }`, /* glsl */`
precision highp float; uniform float uAlpha; varying vec2 vQ; varying vec4 vC; varying float vK; ${NOISE}
void main(){ float d=length(vQ); if(d>1.) discard; vec3 c=vC.rgb;
  #ifdef REAL // colours arrive multiplied by alpha, so alpha 0 means pure light
    float soft=(1.-d)*(1.-d);
    if(uAlpha<1.){ float a=uAlpha*soft*smoothstep(.25,.7,fine(vec3(vQ*1.7,vK)))*1.1; gl_FragColor=vec4(c*c*a*1.5,a*.55); }
    else if(vC.a>.5) gl_FragColor=vec4(c*soft*.5+vec3(.35)*pow(1.-d,7.),0.);
    else { float a=soft*.7; gl_FragColor=vec4(c*a,a*.8); }
    return;
  #endif
  if(vC.a>.5) c=d<.55?mix(c,vec3(1.),.55):c; // glowing spark
  else { float s=dot(vec3(vQ,sqrt(1.-d*d)),normalize(vec3(-.5,.65,.5))); c=s>.72?mix(c,vec3(1.),.22):s>.15?c:c*vec3(.62,.6,.78); }
  gl_FragColor=vec4(c,uAlpha<1.?uAlpha*(d>.8?.45:1.):1.); }`, { uAlpha: u(alpha) },
alpha < 1 || real ? { transparent: true, depthWrite: false, premultipliedAlpha: real } : {});

// ---------------------------------------------------------------- orbit paths and the comfy zone
export const orbitMat = () => mat(/* glsl */`
uniform vec3 uCen,uP,uQ; uniform vec2 uRes; uniform float uE,uInk; attribute vec2 aT; varying float vF;
vec4 at(float t){ return projectionMatrix*viewMatrix*vec4(uCen+uP*cos(t)+uQ*sin(t),1.); }
void main(){ vec4 a=at(aT.x), b=at(aT.x+.02); vec2 d=(b.xy/b.w-a.xy/a.w)*uRes; vec2 n=normalize(vec2(-d.y,d.x)+1e-6);
  a.xy+=n*aT.y*uInk*.615*2./uRes*a.w; vF=fract((uE-aT.x)/6.2832); gl_Position=a; }`, /* glsl */`
uniform vec3 uCol; varying float vF; void main(){ gl_FragColor=vec4(uCol,vF<.12?.85:vF<.35?.5:.24); }`,
{ uCen: u(new THREE.Vector3()), uP: u(new THREE.Vector3()), uQ: u(new THREE.Vector3()), uE: u(0), uCol: u(new THREE.Color('#bfe6f2')) },
{ transparent: true, depthWrite: false, side: THREE.DoubleSide });

export const zoneMat = () => mat(FLAT_VERT, /* glsl */`
uniform float uTime; varying vec2 vQ; void main(){ float r=length(vQ), a=atan(vQ.y,vQ.x); float e=min(r-.9,1.4-r);
  gl_FragColor=vec4(.45,.95,.5,e<.015?.8:fract(a*9.55+r*3.+uTime*.05)<.5?.2:.12); }`, {}, { transparent: true, depthWrite: false, side: THREE.DoubleSide });

// ---------------------------------------------------------------- the painted sky
export const skyMat = () => mat(/* glsl */`varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position.z=gl_Position.w*.99999; }`,
/* glsl */`precision highp float; uniform vec3 uC[4]; uniform float uSeed,uTime; varying vec3 vP; ${NOISE}
#ifdef REAL
void main(){ vec3 p=normalize(vP), axis=normalize(vec3(.35,.8,.45)); float b=dot(p,axis), way=exp(-b*b*14.);
  float dust=fine(p*5.+uSeed), gas=fine(p*2.4+uSeed+3.);
  vec3 c=uC[0]*.05+way*(vec3(.3,.26,.24)*smoothstep(.3,.75,gas)*(1.-.85*smoothstep(.45,.62,dust)*exp(-b*b*70.)))+uC[2]*uC[2]*smoothstep(.5,.85,gas)*.5;
  for(int k=0;k<3;k++){ float sc=k==0?45.:k==1?110.:210.; vec3 x=p*sc+uSeed, i=floor(x); float h=hash(i+float(k)*9.);
    if(h>.965-.07*way*float(k)){ vec3 o=vec3(hash(i+1.),hash(i+2.),hash(i+3.))*.6+.2; float d=length(fract(x)-o), m=hash(i+4.);
      c+=mix(mix(vec3(.65,.78,1.),vec3(1.),smoothstep(0.,.5,m)),vec3(1.,.75,.5),smoothstep(.7,1.,m))*exp(-d*d*(k==0?500.:170.))*(.3+.7*m*m)*(.9+.1*sin(uTime*2.+h*900.)); } }
  gl_FragColor=vec4(c,1.); }
#else
void main(){ vec3 p=normalize(vP);
  float band=1.-abs(dot(p,normalize(vec3(.35,.8,.45))))*1.5;
  float n=fbm(p*2.1+uSeed)+band*.2; vec3 c=n<.5?uC[0]:n<.6?uC[1]:n<.71?uC[2]:uC[3];
  for(int k=0;k<2;k++){ float sc=k==0?38.:95.; vec3 x=p*sc+uSeed, i=floor(x); float h=hash(i+float(k)*9.);
    if(h>(k==0?.93:.955-.05*max(band,0.))){ vec3 o=vec3(hash(i+1.),hash(i+2.),hash(i+3.))*.6+.2; float d=length(fract(x)-o);
      float r=(k==0?.055+.05*hash(i+4.):.09)*(.85+.15*sin(uTime*1.5+h*400.)); if(d<r) c=h>.985?vec3(1.,.82,.6):vec3(.97,.98,.93); } }
  gl_FragColor=vec4(c,1.); }
#endif`, { uC: cols(['#0b2233', '#0f2d42', '#143a52', '#1b4a63'], 4), uSeed: u(3) }, { side: THREE.BackSide, depthWrite: false });

/** Final pass: bends the picture around black holes and wobbles it for gravitational waves. */
export const finalMat = (color, depth) => mat('varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', /* glsl */`
precision highp float; uniform sampler2D tScene; uniform highp sampler2D tDepth; uniform vec4 uHole[${MAX_HOLES}], uWave[${MAX_WAVES}];
uniform int uHN; uniform vec2 uNF, uRes; varying vec2 vUv;
float z(vec2 p){ float d=texture2D(tDepth,p).x; return uNF.x/((1.-d)+d*uNF.x/uNF.y); } // exact even when near and far are extremely far apart
void main(){ vec2 asp=vec2(uRes.x/uRes.y,1.), p=vUv; float here=z(vUv);
  for(int i=0;i<${MAX_WAVES};i++) if(uWave[i].w>0.){ vec2 d=(vUv-uWave[i].xy)*asp; float r=length(d)+1e-4, k=r-uWave[i].z;
    p+=d/r/asp*sin(k*70.)*exp(-k*k*60.)*uWave[i].w; }
  // xy: place on screen, z: Einstein radius, w: distance. Only what is behind the hole gets bent.
  for(int i=0;i<uHN;i++){ vec4 h=uHole[i]; vec2 d=(p-h.xy)*asp; float r=length(d)+1e-5;
    #ifdef REAL // the hole's shadow: no light comes back from here
      if(here>h.w*.985 && r<h.z*1.3){ gl_FragColor=vec4(0.,0.,0.,1.); return; }
    #endif
    if(here>h.w && r<h.z*4.){ vec2 q=h.xy+d*(1.-h.z*h.z/(r*r)*(1.-smoothstep(2.,4.,r/h.z)))/asp; if(z(clamp(q,0.,1.))>h.w*.9) p=q; } }
  gl_FragColor=vec4(texture2D(tScene,clamp(p,.001,.999)).rgb,1.); }`,
{ tScene: u(color), tDepth: u(depth), uHole: u(v4s(MAX_HOLES)), uHN: u(0), uWave: u(v4s(MAX_WAVES)), uNF: u(new THREE.Vector2()) }, { depthTest: false, depthWrite: false });
