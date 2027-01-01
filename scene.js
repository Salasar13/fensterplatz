// The miniature world under the aircraft. Ground, woods and towns come from map tiles; day and night from the real position of the sun.
// The landscape is costly to draw, so it is drawn only when the view changes and then kept as a picture. Each frame adds just the route and the aircraft.
import * as T from './lib/three-2.min.js';
import { vec, latLon, dot, cross, add, mul, norm, angle, along, toward, sunVec } from './logic.js';
import { Z, PX, windowAt, has, tileBlob, planes } from './map.js';
import { buildPlane } from './plane.js';

const FOV = 55, TAN = Math.tan(FOV * Math.PI / 360), TAU = Math.PI * 2;
// Each step asks less of the graphics chip; app.js takes the next one when a step fails on a device.
export const LEVELS = [
  { ratio: 1.75, samples: 4, shadow: 2048, grid: [300, 440], crowd: 1, taps: 72 },
  { ratio: 1.25, samples: 0, shadow: 1024, grid: [220, 320], crowd: .5, taps: 32 },
  { ratio: 1, samples: 0, shadow: 512, grid: [150, 220], crowd: .2, taps: 12 },
];
const sst = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

const COMMON = `
precision highp float; precision highp int;
uniform sampler2D near, cover, use, near0, cover0, use0, valid, sh; uniform mat4 LM; uniform vec4 win; uniform vec2 rep;
uniform float depthPass, dark, low, px; uniform vec3 C, C1, ff, Rt, key;
const float PI = 3.14159265, TX = 2.*PI/${Z * PX}.;
vec2 toUv(vec3 P){ return vec2(atan(P.y,P.x)/(2.*PI)+.5, .5-atanh(clamp(P.z,-.9965,.9965))/(2.*PI)); }
float hs(vec2 p){ vec3 a=fract(vec3(p.xyx)*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*ns(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
// How far the detailed tiles are to be trusted here: 0 outside the loaded window, where the rough world map takes over.
float fineAt(vec2 q){ vec2 t=q*${Z}.; t.x=win.x+mod(t.x-win.x,${Z}.); vec2 e=min(t-win.xy,win.xy+win.zw-t);
  return smoothstep(.1,.6,min(e.x,e.y))*smoothstep(.5,.95,textureLod(valid,q*rep,0.).r); }
vec2 nearAt(vec2 q,float l,float w){ vec2 a=vec2(0.); if(w>0.){ a=textureLod(near,q*rep,l).rg; a=vec2(a.r*a.r*.012,a.g*36.-24.); }
  if(w<1.){ vec2 b=textureLod(near0,q,max(l-3.,0.)).rg; a=mix(vec2(b.r*b.r*.012,(b.g*36.-24.)*16.),a,w); } return a; }
float vlod(float d,vec3 P){ return log2(max(1.,d*.0030/(TX*sqrt(1.-P.z*P.z)))); }
#ifdef FS
float shadowAt(vec3 W,vec3 n){ vec4 s=LM*vec4(W+n*.0005,1.); vec2 q=s.xy*.5+.5; float z=s.z*.5+.5-.0007,r=0.,an=hs(gl_FragCoord.xy)*6.28; if(q.x<.01||q.x>.99||q.y<.01||q.y>.99) return 1.;
  for(int i=0;i<12;i++){ float k=sqrt(float(i)+.5)*.62,t=float(i)*2.4+an; r+=step(z,textureLod(sh,q+vec2(cos(t),sin(t))*k/vec2(textureSize(sh,0)),0.).r); } return r/12.; }
#endif
// Day to night in even steps for the eye: the page switches its text colour half way.
vec3 dusk(vec3 a,vec3 b){ return exp(mix(log(a),log(b),dark)); }
vec3 sun(float l,float s){ vec3 day=mix(vec3(1.95,1.58,1.12),vec3(2.1,1.15,.72),low)*l*s+vec3(.27,.33,.40); return mix(day,vec3(.44,.41,.60)*l*s+vec3(.060,.080,.155),dark); }
// The landscape is the quiet backdrop: less colour and contrast than nature, so that aircraft, route and cards stand out.
vec3 quiet(vec3 c){ float g=dot(c,vec3(.3,.59,.11)); c=mix(vec3(g),c,mix(.60,.52,dark)); return mix(mix(c,vec3(.60,.64,.62),.24),c*.62+vec3(.008,.010,.018),dark); }
vec3 haze(vec3 c,vec3 W,vec3 V){ vec3 P=normalize(W); float g=clamp(dot(V,P),0.,1.),k=exp(-g*mix(9.,11.,dark))*.92; vec3 day=mix(vec3(1.35,1.48,1.44),vec3(1.50,1.12,.92),low*.7); return mix(c,dusk(day,vec3(.055,.065,.11)),k); }
`;
const PLACE = 'gl_Position = depthPass>.5 ? LM*vec4(W,1.) : projectionMatrix*viewMatrix*vec4(W,1.);', DEPTH = 'if(depthPass>.5){ gl_FragColor=vec4(1.); return; }';

const GROUND_VS = `${COMMON}uniform vec2 span; varying vec2 q; varying vec3 W;
void main(){ float d=exp(mix(log(.030),log(.95),uv.y)),an=(uv.x-.5)*span.x; vec3 P=C1*cos(d)+(ff*cos(an)+Rt*sin(an))*sin(d); q=toUv(P); float w=fineAt(q); W=P*(1.+nearAt(q,vlod(d,P),w).x); ${PLACE} }`;
const GROUND_FS = `#define FS
${COMMON}varying vec2 q; varying vec3 W;
void main(){ ${DEPTH}
  vec3 P=normalize(W),V=normalize(C-W); float d=distance(C,W),foot=px*d,cl=sqrt(1.-P.z*P.z); vec3 E=normalize(vec3(-P.y,P.x,0.)),N=cross(P,E);
  float tx=TX*cl,w=fineAt(toUv(P)),e=max(tx*mix(6.,1.,w),foot*1.2),l=max(0.,log2(foot/tx)); vec2 u=toUv(P),dx=vec2(e/(2.*PI*cl),0.),dy=vec2(0.,-e/(2.*PI*cl));
  vec2 D=nearAt(u,l,w); vec4 K=w>0.?textureLod(cover,u*rep,max(l-1.,0.)):vec4(0.); vec2 B=w>0.?textureLod(use,u*rep,max(l-1.,0.)).rg:vec2(0.);
  if(w<1.){ K=mix(textureLod(cover0,u,max(l-4.,0.)),K,w); B=mix(textureLod(use0,u,max(l-4.,0.)).rg,B,w); }
  float h0=D.x,sd=D.y,M=K.r,snow=K.g,forest=K.b,bare=K.a,built=B.r,crop=B.g;
  float gx=(nearAt(u+dx,l,w).x-nearAt(u-dx,l,w).x)/(2.*e),gy=(nearAt(u+dy,l,w).x-nearAt(u-dy,l,w).x)/(2.*e);
  vec2 m=vec2(u.x,-u.y)*2.*PI; float land=smoothstep(-.35,.35,sd);
  // model-maker's ground: flock and grit
  float vis=smoothstep(.0012,.00025,foot),vis2=smoothstep(.0005,.00012,foot);
  float b0=fbm(m*900.),bx=fbm((m+vec2(.00035,0.))*900.),by=fbm((m+vec2(0.,.00035))*900.);
  float c0=ns(m*3600.),cx=ns((m+vec2(.00012,0.))*3600.),cy=ns((m+vec2(0.,.00012))*3600.),soft=1.-.55*snow;
  vec2 g=vec2(gx,gy)+land*(vec2(bx-b0,by-b0)*1.15*vis*mix(1.,.8,M)+vec2(cx-c0,cy-c0)*.42*vis2)*soft;
  float dune=smoothstep(.55,.9,bare)*(1.-smoothstep(.05,.45,M))*land;
  if(dune>0.){ vec2 o=m+.0042*vec2(fbm(m*70.),fbm(m*70.+9.)); float ph=dot(o,vec2(.52,.85))*1150.+3.*ns(m*45.),s=pow(.5+.5*sin(ph),1.7); g=mix(g,vec2(gx,gy)+vec2(.52,.85)*cos(ph)*(.35+.5*s)*.62*smoothstep(.0016,.0004,foot)+(g-vec2(gx,gy))*.25,dune); }
  vec3 n=normalize(P-E*g.x-N*g.y); float slope=length(vec2(gx,gy));
  float h2=nearAt(u,max(l,1.5),w).x,h4=nearAt(u,max(l,3.),w).x,h6=nearAt(u,max(l,4.5),w).x,cav=clamp(1.+(h0-h2)*620.+(h0-h4)*210.,.32,1.35),ao=clamp(1.-(h6-h0)*120.,.45,1.);
  float n1=fbm(m*120.),n2=fbm(m*340.+5.),n3=ns(m*1500.);
  vec3 grass=mix(vec3(.150,.250,.085),vec3(.400,.400,.145),smoothstep(.30,.68,n1)); grass=mix(grass,vec3(.150,.270,.115),smoothstep(.45,.75,n2)*.7);
  grass=mix(grass,mix(vec3(.560,.500,.200),vec3(.400,.440,.150),n2),smoothstep(.25,.7,crop)*.55); grass=mix(grass,vec3(.085,.185,.095),smoothstep(.25,.65,forest)*.85);
  grass=mix(grass,mix(vec3(.800,.600,.350),vec3(.900,.730,.470),n1),smoothstep(.30,.80,bare)); grass*=.80+.42*mix(.5,n3,vis2);
  vec3 rock=mix(vec3(.560,.355,.185),vec3(.800,.590,.365),smoothstep(.25,.75,n2+(h0-h2)*380.)); rock=mix(rock,vec3(.330,.215,.135),smoothstep(1.,.45,cav)*.8);
  // rock takes over where a massif stands; green creeps up its feet and gentle benches
  float rk=smoothstep(.50,.72,M+(n2-.5)*.55+(slope-.42)*.55),wood=smoothstep(.35,.7,forest)*(1.-smoothstep(.0028,.0052,h0)); rk*=1.-.62*wood*smoothstep(.95,.45,slope);
  vec3 col=mix(grass,rock,rk*land);
  float sn=smoothstep(.26,.46,snow+(n2-.5)*.40+(cav-1.)*.22-(slope-.9)*.10)*max(smoothstep(.0030,.0050,h0),smoothstep(.75,.95,snow)*(1.-M)); col=mix(col,vec3(.93,.95,.98),sn*land);
  col=mix(col,vec3(.50,.47,.43),smoothstep(.18,.5,built)*.8*land);
  float s=shadowAt(W,n); vec3 o=col*sun(max(dot(n,key),0.),s)*mix(1.,ao*cav,.85); o+=sn*land*mix(vec3(.06,.09,.14),vec3(.05,.07,.13),dark);
  if(land<1.){ vec2 r=m*vec2(1.,1.25),wp=r+.012*vec2(fbm(r*60.),fbm(r*60.+4.)); float st=fbm(wp*vec2(150.,420.)),st2=fbm(wp*vec2(520.,1300.)+7.),sx=fbm((wp+vec2(.0006,.0004))*vec2(520.,1300.)+7.);
    vec3 nw=normalize(P+(E*.7+N)*(st2-sx)*1.15*vis+(E-N)*(st-.5)*.10); float depth=smoothstep(0.,-22.,sd);
    vec3 wc=mix(mix(vec3(.160,.420,.480),vec3(.040,.150,.240),depth),mix(vec3(.030,.200,.270),vec3(.012,.070,.125),depth),dark);
    float foam=smoothstep(.56,.78,st+.22*(st2-.5))*.55+smoothstep(-5.,-.6,sd)*smoothstep(.42,.62,st2)*.45; wc=mix(wc,mix(vec3(.72,.82,.84),vec3(.16,.26,.36),dark),foam*.42);
    vec3 hv=normalize(key+V); float sp=pow(max(dot(nw,hv),0.),60.)*.55+pow(max(dot(nw,hv),0.),12.)*.10;
    wc=wc*(sun(max(dot(nw,key),0.),mix(.45,1.,s))*.92)+sp*s*mix(vec3(1.,.90,.72),vec3(.35,.5,.9),dark); o=mix(wc*(1.-.35*smoothstep(-4.,0.,sd)),o,land); }
  o=quiet(o);
  // neon shoreline, at full strength
  float tw=max(2.,foot/tx*3.2),far=smoothstep(.75,.30,d)*mix(.35,1.,w); { float x=sd/tw,body=smoothstep(1.,.72,abs(x)),hl=exp(-pow(x+.28,2.)*9.); vec3 am=vec3(1.,.50,.10);
    o=mix(o,am*mix(.92,1.15,dark)+hl*vec3(.35,.34,.28),body*far*.96); o+=am*far*(exp(-abs(sd)/(2.2+tw))*mix(.10,.42,dark)+exp(-abs(sd)/9.)*mix(.03,.15,dark)); }
  o+=vec3(1.,.52,.16)*smoothstep(.10,.55,built)*land*mix(.05,.80,dark);
  gl_FragColor=vec4(haze(o,W,V),d); }`;

const MODEL_VS = `${COMMON}attribute float tip; attribute vec3 iP; attribute vec4 iS; varying vec3 W,cP,lp; varying float tp,rn;
void main(){ cP=iP; tp=tip; lp=position; rn=iS.w; vec3 e=normalize(vec3(-iP.y,iP.x,0.)),n=cross(iP,e),X=e*cos(iS.z)+n*sin(iS.z),Y=cross(X,iP); vec2 q=toUv(iP);
  W=iP*(1.+nearAt(q,vlod(acos(min(dot(iP,C1),1.)),iP),fineAt(q)).x-.00004+position.y*iS.y)+(X*position.x+Y*position.z)*iS.x; ${PLACE} }`;
const modelFs = name => { const k = name.replace('Far', ''); const tree = k !== 'tower' && k !== 'house'; return `#define FS
${COMMON}varying vec3 W,cP,lp; varying float tp,rn;
void main(){ ${DEPTH} vec3 V=normalize(C-W),n=normalize(cross(dFdx(W),dFdy(W))); if(dot(n,V)<0.) n=-n; vec3 c; float em=0.,up=dot(n,cP);
  ${tree ? `n=normalize(n*.75+cP*.35);
  ${k === 'fir' ? 'c=mix(vec3(.050,.150,.085),vec3(.120,.270,.125),rn); c=mix(c*.50,c*1.45+vec3(.03,.04,.0),clamp(tp,0.,1.)); c*=.55+.42*lp.y;' : k === 'bush' ? 'c=mix(vec3(.130,.235,.080),vec3(.400,.430,.150),rn); c*=.65+1.6*lp.y; c=mix(c*.7,c*1.25,tp);' : 'c=mix(vec3(.170,.300,.090),vec3(.420,.430,.130),rn); c=mix(c*.62,c*1.3,clamp(tp,0.,1.)); c*=.35+.66*lp.y;'}
  if(tp<-.5) c=vec3(.20,.12,.07);`
  : `c=mix(vec3(.80,.76,.69),vec3(.93,.90,.84),rn); ${k === 'house' ? 'if(tp>.3) c=mix(vec3(.66,.27,.15),vec3(.78,.42,.22),rn);' : 'if(up>.7) c*=.86;'}
  if(up<.5&&tp<.3){ vec2 g=vec2(abs(lp.x)>.49?lp.z:lp.x,lp.y)*vec2(4.,${k === 'tower' ? '7.' : '3.'}),f=fract(g+.5); float w=step(.28,f.x)*step(f.x,.74)*step(.30,f.y)*step(f.y,.74); c=mix(c,vec3(.16,.19,.24),w*.75); em=w*step(.34,hs(floor(g+.5)+rn*91.)); }`}
  float s=shadowAt(W,n); vec3 r=c*sun(max(dot(n,key),0.)*${tree ? '1.05+.10' : '1.'},s); ${tree ? 'r+=c*sun(.35,s)*pow(1.-max(dot(n,V),0.),2.)*.7;' : ''}
  gl_FragColor=vec4(haze(quiet(r)+em*mix(vec3(0.),mix(vec3(2.1,1.05,.32),vec3(2.0,.34,.85),step(.78,rn)),dark),W,V),distance(C,W)); }`; };

const SKY_FS = `${COMMON}varying vec2 v; uniform vec3 Fv,Uv,disc; uniform vec2 tv; uniform float side;
void main(){ vec3 D=normalize(Fv+Rt*(v.x-side)*tv.x+Uv*v.y*tv.y); float b=dot(C,D),h=max((length(C-D*b)-1.)/.01,0.);
  vec3 c=dusk(mix(vec3(1.52,1.66,1.60),vec3(1.34,1.44,1.38),smoothstep(0.,14.,h)),mix(vec3(.050,.058,.095),vec3(.012,.014,.022),smoothstep(0.,20.,h)));
  c+=(1.-dark)*.10*exp(-h*.5)+dark*(vec3(.95,.34,.16)*exp(-h*.75)*.16+vec3(.34,.20,.70)*exp(-h*.16)*.10);
  c=mix(c,dusk(vec3(1.55,.98,.72),vec3(.50,.15,.13)),low*exp(-h*.16)*.75); float sd=distance(D,disc);
  c+=low*(smoothstep(.024,.020,sd)*vec3(1.2,.8,.4)+vec3(.9,.42,.16)*exp(-sd*13.)*.5)*smoothstep(0.,.8,h); gl_FragColor=vec4(c,1.6); }`;
const lensFs = taps => `precision highp float; varying vec2 v; uniform sampler2D img; uniform vec2 res; uniform float dark,dpr;
float coc(float d){ return clamp(max((.17-d)/.17*9.,(d-.36)/.42*7.5),0.,8.5)*dpr; }
vec3 tone(vec3 x){ x*=mix(.98,1.12,dark); return clamp((x*(2.35*x+.10))/(x*(2.25*x+.62)+.14),0.,1.); }
void main(){ vec2 q=v*.5+.5; vec4 o=texture2D(img,q); float r0=coc(o.a); vec3 s=o.rgb; float w=1.;
  for(int i=1;i<${taps};i++){ float t=float(i)*2.39996,r=sqrt(float(i)/${taps}.)*8.5*dpr; vec4 k=texture2D(img,q+vec2(cos(t),sin(t))*r/res); float c=coc(k.a); if(k.a>o.a) c=min(c,r0*1.5); float a=smoothstep(r-1.,r+1.,c)*(1.+2.*dark*smoothstep(.7,1.6,max(k.r,k.b))); s+=k.rgb*a; w+=a; }
  gl_FragColor=vec4(pow(tone(s/w),vec3(1./1.06)),1.); }`;

// The route floats at cruise height: one bend at the aircraft, so that it always meets it, even off the great circle.
const ALT = .0165, ALT_GLSL = `float alt(float k){ float a=${ALT}*smoothstep(0.,.07,k); return mix(a*.75*smoothstep(0.,.10,1.-k), k<=here?a:a*(1.-pow((k-here)/max(1.-here,1e-3),3.)), show); }`;
const altAt = (k, here, cruise) => { const a = ALT * sst(0, .07, k); return !cruise ? a * .75 * sst(0, .10, 1 - k) : k <= here ? a : a * (1 - ((k - here) / Math.max(1 - here, 1e-3)) ** 3); };
const TRACK_VS = `precision highp float; attribute vec2 ab; uniform vec3 C,A,T1,P0,T2; uniform float l1,l2,px,here,show,dpr; varying float s,k; varying vec3 W; ${ALT_GLSL}
void main(){ s=ab.y; float t; vec3 P,d; if(ab.x<.5){ t=ab.x*2.*l1; P=A*cos(t)+T1*sin(t); d=T1*cos(t)-A*sin(t); k=ab.x*2.*here; } else { t=(ab.x*2.-1.)*l2; P=P0*cos(t)+T2*sin(t); d=T2*cos(t)-P0*sin(t); k=mix(here,1.,ab.x*2.-1.); }
  P*=1.+alt(k); float r=max(px*distance(C,P)*2.1*dpr,.0006); W=P+normalize(cross(d,normalize(C-P)))*s*r*6.; gl_Position=projectionMatrix*viewMatrix*vec4(W,1.); }`;
const TRACK_FS = `precision highp float; uniform vec3 C; uniform float here,kO,show,dark,time; varying float s,k; varying vec3 W;
void main(){ if(k>kO) discard; float r=abs(s)*6.,ahead=step(here,k)*step(.5,show),z=mix(k,clamp((k-here+.20)/(1.2-here),0.,1.),show); vec3 rc=mix(vec3(1.,.08,.42),vec3(1.,.46,.06),z);
  float dash=mix(1.,smoothstep(.30,.42,abs(fract(k*150.-time*.5)-.5)),ahead),w=mix(1.,.62,ahead),body=smoothstep(w,w*.72,r)*dash,hot=exp(-r*r/(w*w*.20))*dash,gl=(exp(-r*.75)-.0111)*mix(.62,.9,dark)*mix(1.,.30,ahead);
  hot*=1.+1.4*exp(-pow((fract(k*3.-time*.10)-.5)*14.,2.))*(1.-ahead); float fade=smoothstep(.03,.07,distance(C,W));
  vec3 c=rc*body*1.1+vec3(.55,.62,.55)*hot*mix(.75,1.3,dark)*body+rc*gl*(1.-body); gl_FragColor=vec4(c,body+(1.-body)*gl*mix(.75,.25,dark))*fade; }`;

// ---- miniature trees and houses
function models() {
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const geom = (p, t) => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('tip', new T.Float32BufferAttribute(t, 1)); return g; };
  const trunk = (p, t, r, top) => { for (let j = 0; j < 5; j++) { const a = j / 5 * TAU, b = (j + 1) / 5 * TAU; for (const [x, y] of [[a, -.3], [b, -.3], [a, top], [b, -.3], [b, top], [a, top]]) { p.push(Math.cos(x) * r, y, Math.sin(x) * r); t.push(-1); } } };
  const fir = (tiers, n) => { const p = [], t = []; for (let i = 0; i < tiers; i++) {
    const k = i / tiers, r = .52 * (1 - k) ** .85 + .05, y = .24 + k * 1.62, top = y + (tiers > 4 ? .50 : .85) - .12 * k, o = rnd() * 6, ring = [];
    for (let j = 0; j < n * 2; j++) { const a = o + j / (n * 2) * TAU, q = (j % 2 ? .60 : 1) * (.86 + rnd() * .28); ring.push([Math.cos(a) * r * q, y - (j % 2 ? -.05 : .07) * (1 - k * .5), Math.sin(a) * r * q, j % 2 ? .25 : 1]); }
    for (let j = 0; j < n * 2; j++) { const A = ring[j], B = ring[(j + 1) % (n * 2)]; p.push(0, top, 0, B[0], B[1], B[2], A[0], A[1], A[2]); t.push(0, B[3], A[3]); }
  } trunk(p, t, .055, .34); return geom(p, t); };
  const leaf = (blobs, wood, fine = 1) => { const p = [], t = []; for (const [x, y, z, r] of blobs) { const P = new T.IcosahedronGeometry(r, fine).attributes.position, hash = (a, b, c) => { const s = Math.sin(a * 41.3 + b * 17.7 + c * 29.1) * 4375.5; return s - Math.floor(s); };
    for (let i = 0; i < P.count; i++) { const X = P.getX(i), Y = P.getY(i), W = P.getZ(i), k = .84 + .30 * hash(Math.round(X / r * 40), Math.round(Y / r * 40), Math.round(W / r * 40)); p.push(x + X * k, y + Y * k * .9, z + W * k); t.push(k > 1 ? 1 : .3); } } if (wood) trunk(p, t, .06, .6); return geom(p, t); };
  const box = () => { const g = new T.BoxGeometry(1, 1, 1).toNonIndexed(); g.translate(0, .5, 0); return [...g.attributes.position.array]; };
  const house = () => { const b = box(), g = new T.CylinderGeometry(0, .80, .55, 4, 1).toNonIndexed(); g.rotateY(Math.PI / 4); g.translate(0, 1.27, 0); const r = [...g.attributes.position.array]; return geom([...b, ...r], [...Array(b.length / 3).fill(0), ...Array(r.length / 3).fill(2)]); };
  const b = box();
  const crown = [[0, 1.02, 0, .44], [.30, .80, .10, .32], [-.28, .78, .14, .33], [.02, .76, -.30, .32], [-.05, 1.34, .02, .27]];
  return { fir: fir(7, 8), firFar: fir(3, 4), oak: leaf(crown, true), oakFar: leaf([[0, 1.0, 0, .56], [-.02, 1.28, .05, .34]], false, 0), bush: leaf([[0, .12, 0, .30], [.24, .08, .10, .2]], false, 0), tower: geom(b, Array(b.length / 3).fill(0)), house: house() };
}
const KINDS = ['fir', 'oak', 'bush', 'tower', 'house'];
// model: what it shows, most at once, nearest and farthest distance as an angle
const CROWD = { fir: ['fir', 900, 0, .20], firFar: ['fir', 3500, .20, .62], oak: ['oak', 350, 0, .17], oakFar: ['oak', 3000, .17, .62], bush: ['bush', 1500, 0, .30], tower: ['tower', 1500, 0, .60], house: ['house', 2500, 0, .60] };
/** What stands on a tile. Seeded by the tile, so that a wood looks the same on every visit. */
function plant(x, y, d) {
  let seed = (y * Z + x + 1) * 7919 % 2147483646 + 1; for (let i = 0; i < 3; i++) seed = seed * 16807 % 2147483647;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, out = Object.fromEntries(KINDS.map(k => [k, []])), H = PX / 2;
  const mer = v => Math.atan(Math.sinh(Math.PI * (1 - 2 * v / Z))), cos = Math.cos(mer(y + .5)), cell = TAU / Z * cos; // width of the tile as an angle
  const put = (k, P, s, sy = s, turn = rnd() * TAU) => out[k].push(P[0], P[1], P[2], s, sy, turn, rnd());
  const grid = (step, fn) => { const n = Math.min(128, Math.max(4, Math.round(cell / step))); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = (i + rnd()) / n, v = (j + rnd()) / n, a = ((v * PX | 0) * PX + (u * PX | 0)) * 2, b = (v * H | 0) * H + (u * H | 0), lo = ((x + u) / Z - .5) * TAU, la = mer(y + v);
    fn({ lo, la, P: [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], h: (d.near[a] / 255) ** 2 * .012, sd: d.near[a + 1] / 255 * 36 - 24, M: d.cover[b * 4] / 255, snow: d.cover[b * 4 + 1] / 255, fo: d.cover[b * 4 + 2] / 255, ba: d.cover[b * 4 + 3] / 255, bu: d.use[b * 2] / 255 });
  } };
  const wave = (a, b) => Math.sin(a + Math.sin(b * 1.7)) * Math.cos(b + Math.sin(a * 1.3)), clump = (a, b) => .5 + .28 * wave(a * 210, b * 210) + .22 * wave(a * 530 + 4, b * 530);
  grid(.0025, o => {
    if (o.sd < 3 || o.snow > .25) return; const c = clump(o.lo, o.la), lat = Math.abs(o.la) * 360 / TAU;
    if (o.bu <= .22 && o.fo >= .28 && rnd() < ((o.fo - .30) * 1.5 + (c - .55) * 1.5) * (o.M > .5 ? (o.h < .0042 ? .62 : .06) : 1)) { const fir = rnd() < (lat > 48 || o.M > .25 ? .97 : lat < 24 ? .04 : .74); return put(fir ? 'fir' : 'oak', o.P, (fir ? .00225 : .00178) * (.70 + rnd() * .55) * (o.M > .5 ? .8 : 1)); }
    if (o.bu <= .2 && o.M <= .55 && o.ba <= .5 && rnd() < .20 + .25 * c) put('bush', o.P, .00095 * (.5 + rnd() * .8));
  });
  grid(.00105, o => { if (o.sd < 1.6 || o.bu < .20 || o.M > .7 || rnd() > o.bu * 1.25) return; const t = o.bu > .42 && rnd() < .5; put(t ? 'tower' : 'house', o.P, .00060 * (.8 + rnd() * .5), t ? .00072 * (1 + o.bu * 3.4 * rnd()) : .00052, .4 + (rnd() < .3 ? .6 : 0)); });
  return Object.fromEntries(Object.entries(out).map(([k, l]) => [k, new Float32Array(l)]));
}

export function createScene(canvas, { onLight, onFail, onView, covered, level = 0 }) {
  const Q = LEVELS[level], SHADOW = Q.shadow, R = new T.WebGLRenderer({ canvas, alpha: true, antialias: level < 2, powerPreference: 'low-power' }), gl = R.getContext();
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('GPU ohne Half-Float-Ziele');
  // A lost graphics context or a shader the chip refuses: stop for good, app.js starts afresh.
  let dead = false; const quit = new AbortController(), stop = () => { if (dead) return; dead = true; quit.abort(); R.dispose(); }, fail = why => { if (!dead) { stop(); onFail(why); } };
  canvas.addEventListener('webglcontextlost', () => fail('Grafikspeicher entzogen')); R.debug.onShaderError = (g, program, vs, fs) => { const log = [g.getProgramInfoLog(program), g.getShaderInfoLog(vs), g.getShaderInfoLog(fs)].filter(Boolean).join(' ').slice(0, 200); console.error(log); setTimeout(() => fail('Shader: ' + log)); };
  R.autoClear = false; R.shadowMap.enabled = true; R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = true;
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), NX = innerWidth >= 900 ? 16 : 8, NY = 8; // the tile window: 2 MB of texture per row of 8

  // ---- map textures: a rough world that is always there, and a window of detailed tiles that wraps around as the aircraft moves
  const tex = (d, w, h, fmt, mip) => { const t = new T.DataTexture(d, w, h, fmt); t.magFilter = T.LinearFilter; t.minFilter = mip ? T.LinearMipmapLinearFilter : T.LinearFilter; t.generateMipmaps = mip; t.wrapS = T.RepeatWrapping; t.wrapT = mip === 'base' ? T.ClampToEdgeWrapping : T.RepeatWrapping; t.needsUpdate = true; return t; };
  const W0 = NX * PX, H0 = NY * PX, near = tex(new Uint8Array(W0 * H0 * 2), W0, H0, T.RGFormat, true), cover = tex(new Uint8Array(W0 * H0), W0 / 2, H0 / 2, T.RGBAFormat, true), use = tex(new Uint8Array(W0 * H0 / 2), W0 / 2, H0 / 2, T.RGFormat, true), valid = tex(new Uint8Array(NX * NY * 4), NX, NY, T.RGBAFormat, false);
  const u = { near: { value: near }, cover: { value: cover }, use: { value: use }, near0: { value: null }, cover0: { value: null }, use0: { value: null }, valid: { value: valid }, sh: { value: null }, LM: { value: new T.Matrix4() }, win: { value: new T.Vector4(0, 0, NX, NY) }, rep: { value: new T.Vector2(Z / NX, Z / NY) }, depthPass: { value: 0 }, dark: { value: 0 }, low: { value: 0 }, px: { value: 0 }, span: { value: new T.Vector2(1.9, 0) },
    ...Object.fromEntries(['C', 'C1', 'ff', 'Rt', 'key', 'Fv', 'Uv', 'disc'].map(n => [n, { value: new T.Vector3() }])), tv: { value: new T.Vector2() }, side: { value: 0 } };
  let base = false, dirty = true;
  const loadBase = () => fetch('lib/world/base.webp').then(r => { if (!r.ok) throw new Error('Weltkarte: ' + r.status); return r.blob(); }).then(b => planes(b, 2048)).then(d => {
    u.near0.value = tex(d.near, 2048, 2048, T.RGFormat, 'base'); u.cover0.value = tex(d.cover, 1024, 1024, T.RGBAFormat, 'base'); u.use0.value = tex(d.use, 1024, 1024, T.RGFormat, 'base'); base = dirty = true;
  }).catch(e => { console.error(e); if (!dead) setTimeout(loadBase, 15e3); });
  loadBase();

  const slots = new Map(), busy = new Set(), failed = new Map(), SEA = { near: new Uint8Array(PX * PX * 2), cover: new Uint8Array(PX * PX), use: new Uint8Array(PX * PX / 2) }; // slots: place in the window -> tile standing there
  let loaded = [], drawnAt = 0;
  const mod = (a, n) => ((a % n) + n) % n;
  function upload(t, n, x, y, fmt, data) { R.state.bindTexture(gl.TEXTURE_2D, R.properties.get(t).__webglTexture); gl.texSubImage2D(gl.TEXTURE_2D, 0, x * n, y * n, n, n, fmt, gl.UNSIGNED_BYTE, data); }
  function tiles(p, f) {
    const { cx, cy, x0, y0 } = windowAt(p, f, NX, NY), want = [];
    u.win.value.set(x0, y0, NX, NY);
    for (let y = y0; y < y0 + NY; y++) for (let x = x0; x < x0 + NX; x++) { const wx = mod(x, Z), id = `${wx}_${y}`, s = mod(x, NX) + mod(y, NY) * NX; if (slots.get(s)?.id !== id) want.push([Math.hypot(x + .5 - cx, y + .5 - cy), id, wx, y, s]); }
    want.sort((a, b) => a[0] - b[0]); const now = new Map(want.map(w => [w[1], w])); let n = 0;
    for (const [s, t] of slots) if (want.some(w => w[4] === s) && t.id) { valid.image.data[s * 4] = 0; valid.needsUpdate = true; slots.set(s, {}); }
    const done = (w, d, plants) => { const sx = w[4] % NX, sy = w[4] / NX | 0; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); upload(near, PX, sx, sy, gl.RG, d.near); upload(cover, PX / 2, sx, sy, gl.RGBA, d.cover); upload(use, PX / 2, sx, sy, gl.RG, d.use); valid.image.data[w[4] * 4] = 255; slots.set(w[4], { id: w[1], plants }); n++; };
    for (const w of want) if (!has(w[2], w[3])) done(w, SEA);
    let left = calm.matches ? 9 : 2; loaded = loaded.filter(([id, d, plants]) => { const w = now.get(id); if (!w) return false; if (left-- <= 0) return true; done(w, d, plants); return false; }); // a few per frame keep the frame rate
    for (const w of want) { if (busy.size >= 6) break; const id = w[1]; if (!has(w[2], w[3]) || slots.get(w[4])?.id === id || busy.has(id) || loaded.some(l => l[0] === id) || performance.now() - (failed.get(id) ?? -1e9) < 2e4) continue;
      busy.add(id); tileBlob(id).then(b => planes(b)).then(d => loaded.push([id, d, plant(w[2], w[3], d)])).catch(() => failed.set(id, performance.now())).finally(() => busy.delete(id)); }
    if (n) { for (const t of [near, cover, use]) { R.state.bindTexture(gl.TEXTURE_2D, R.properties.get(t).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D); } valid.needsUpdate = true; dirty = true; }
  }
  for (const t of [near, cover, use]) R.initTexture(t);

  // ---- scenes
  const land = new T.Scene(), fx = new T.Scene(), air = new T.Scene(), flat = new T.Camera(), cam = new T.PerspectiveCamera(FOV, 1, .01, 2), airCam = new T.PerspectiveCamera(FOV, 1, .1, 100), sunCam = new T.OrthographicCamera(-.36, .36, .36, -.36, .05, 1.2);
  const still = (o, scene) => { o.frustumCulled = false; o.matrixAutoUpdate = false; scene.add(o); return o; };
  const grid = innerWidth < 900 || level ? Q.grid : [520, 620], ground = new T.PlaneGeometry(1, 1, ...grid);
  still(new T.Mesh(ground, new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide, vertexShader: GROUND_VS, fragmentShader: GROUND_FS })), land);
  const crowd = Object.entries(models()).map(([k, g]) => { const [kind, most, from, reach] = CROWD[k], max = Math.ceil(most * Q.crowd), a = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3), b = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); for (const x of [a, b]) x.setUsage(T.DynamicDrawUsage); g.setAttribute('iP', a); g.setAttribute('iS', b); g.instanceCount = 0;
    still(new T.Mesh(g, new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide, vertexShader: MODEL_VS, fragmentShader: modelFs(k) })), land); return { kind, g, a, b, max, near: Math.cos(from) + (from ? 0 : 1), far: Math.cos(reach) }; });
  const full = (fs, uniforms, o) => { const s = new T.Scene(), m = new T.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: fs, ...o }); still(new T.Mesh(new T.PlaneGeometry(2, 2), m), s); return s; };
  const sky = full(SKY_FS, u), lu = { img: { value: null }, res: { value: new T.Vector2() }, dark: u.dark, dpr: { value: 1 } }, lens = full(lensFs(Q.taps), lu), lensQuick = full(lensFs(12), lu);
  const cu = { img: { value: null } }, copy = full('precision highp float; varying vec2 v; uniform sampler2D img; void main(){ gl_FragColor=texture2D(img,v*.5+.5); }', cu);
  const mu = { a: { value: null }, b: { value: null }, k: { value: 1 } }, show = full('precision highp float; varying vec2 v; uniform sampler2D a,b; uniform float k; void main(){ vec2 q=v*.5+.5; gl_FragColor=mix(texture2D(a,q),texture2D(b,q),k); }', mu);

  const ab = [], ix = []; for (let i = 0; i <= 600; i++) { ab.push(i / 600, -1, i / 600, 1); if (i < 600) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  const tg = new T.BufferGeometry(); tg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(ab.length * 1.5), 3)); tg.setAttribute('ab', new T.Float32BufferAttribute(ab, 2)); tg.setIndex(ix);
  const tu = { C: u.C, px: u.px, dark: u.dark, time: { value: 0 }, here: { value: 0 }, kO: { value: 1 }, show: { value: 0 }, dpr: { value: 1 }, l1: { value: 0 }, l2: { value: 0 }, ...Object.fromEntries(['A', 'T1', 'P0', 'T2'].map(n => [n, { value: new T.Vector3() }])) };
  const track = still(new T.Mesh(tg, new T.ShaderMaterial({ uniforms: tu, transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, vertexShader: TRACK_VS, fragmentShader: TRACK_FS })), fx);

  R.toneMapping = T.ACESFilmicToneMapping;
  const plane = buildPlane(), key = new T.DirectionalLight(0xffe2bd, 3.9), pink = new T.DirectionalLight(0xff4a90, 0), warm = new T.DirectionalLight(0xff8a3a, 0), pm = new T.PMREMGenerator(R);
  air.environment = pm.fromScene(new T.RoomEnvironment(), .04).texture; pm.dispose(); air.add(plane.g, key, pink, warm);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, far: 30 }); key.shadow.bias = -.0006; key.shadow.normalBias = .015; for (const l of [key, pink, warm]) l.target = plane.g;

  // ---- render targets: shadow, one band of the sharp landscape, the whole of it, a quick one for travelling, two finished pictures to fade between
  const shadow = new T.WebGLRenderTarget(SHADOW, SHADOW, { depthTexture: new T.DepthTexture(SHADOW, SHADOW, T.UnsignedIntType), minFilter: T.NearestFilter, magFilter: T.NearestFilter }); u.sh.value = shadow.depthTexture;
  const rt = (o = {}) => new T.WebGLRenderTarget(4, 4, { generateMipmaps: false, ...o }), BANDS = 6, band = rt({ type: T.HalfFloatType, samples: Q.samples }), sharp = rt({ type: T.HalfFloatType, depthBuffer: false }), quick = rt({ type: T.HalfFloatType }), pics = [rt({ depthBuffer: false }), rt({ depthBuffer: false })];
  let w = 1, h = 1, ratio = Math.min(devicePixelRatio || 1, Q.ratio), pace = .6, slow = 0, pic = 0, fade = 1, job = null, rush = false; // job = the sharp picture in the making; rush = finish it within one frame
  function resize() {
    w = canvas.clientWidth || innerWidth; h = canvas.clientHeight || innerHeight; R.setPixelRatio(ratio); R.setSize(w, h, false);
    const W = Math.round(w * ratio), H = Math.round(h * ratio); sharp.setSize(W, H); band.setSize(W, Math.ceil(H / BANDS)); for (const p of pics) p.setSize(W, H); quick.setSize(Math.round(W * pace), Math.round(H * pace));
    for (const c of [cam, airCam]) c.aspect = w / h; u.span.value.x = Math.min(3, Math.max(1.9, 2.5 * Math.atan(TAN * w / h) + 1)); u.tv.value.set(TAN * w / h, TAN); tu.dpr.value = ratio; dirty = rush = true; job = null;
  }
  addEventListener('resize', resize, { signal: quit.signal }); resize();

  // want = where the camera should go, cur = where it is; while travelling, every frame closes part of the gap.
  const YAW = -10 * Math.PI / 180, want = { p: vec(48, 9), f: toward(vec(48, 9), vec(60, 20)), h: .17, yh: .34, back: .25, show: 0, side: 0, yaw: 0, sun: sunVec(Date.now()) };
  let cur = structuredClone(want), dest = null, from = null, moving = false, first = true, pull = 0, dragging = false, bare = false, last = 0, tick = 0, theme = -1, onRoute = () => {}, mark = null, here = 0;

  function setCamera() {
    const yaw = cur.yaw + pull, f1 = add(mul(cur.f, Math.cos(yaw)), cross(cur.f, cur.p), Math.sin(yaw)), C1 = norm(add(mul(cur.p, Math.cos(cur.back)), f1, -Math.sin(cur.back))), C = mul(C1, 1 + cur.h), ff = norm(add(cur.p, C1, -dot(cur.p, C1)));
    const dip = Math.acos(1 / (1 + cur.h)), pitch = dip + Math.atan((1 - 2 * cur.yh) * TAN), F = add(mul(ff, Math.cos(pitch)), C1, -Math.sin(pitch)), Rt = cross(ff, C1);
    cam.position.set(...C); cam.up.set(...C1); cam.lookAt(...add(C, F)); cam.updateMatrixWorld(); for (const c of [cam, airCam]) { c.updateProjectionMatrix(); c.projectionMatrix.elements[8] = -cur.side; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); }
    const light = norm(add(add(mul(C1, .60), Rt, -.78), ff, .22)), mid = norm(add(C1, ff, .27));
    sunCam.position.set(...add(mid, light, .6)); sunCam.up.set(...C1); sunCam.lookAt(...mid); sunCam.updateMatrixWorld(); u.LM.value.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse);
    for (const [n, v] of Object.entries({ C, C1, ff, Rt, key: light, Fv: F, Uv: cross(Rt, F) })) u[n].value.set(...v); u.side.value = cur.side; u.px.value = 2 * TAN / (h * ratio);
    const e = dot(cur.p, cur.sun); u.dark.value = sst(.07, -.10, e); u.low.value = sst(-.22, -.05, e) * sst(.24, .06, e);
    // The sun's height over the horizon is real; its direction is drawn into the view, so that rise and set are seen on any course.
    const az = Math.sin(Math.atan2(dot(cur.sun, Rt), dot(cur.sun, ff))) * .16, el = Math.asin(e) - dip; u.disc.value.set(...add(mul(add(mul(ff, Math.cos(az)), Rt, Math.sin(az)), Math.cos(el)), C1, Math.sin(el)));
    const t = u.dark.value > .5 ? 1 : 0; if (t !== theme) onLight(theme = t);
    // the route, and the last point of it above the horizon
    mark = null; if (!dest) return; const cruise = want.show > .5, left = angle(cur.p, dest), done = from ? angle(from, cur.p) : 0; here = done / (done + left || 1);
    tu.A.value.set(...(from || cur.p)); tu.T1.value.set(...(done > 1e-4 ? toward(from, cur.p) : toward(cur.p, dest))); tu.P0.value.set(...cur.p); tu.T2.value.set(...(left > 1e-4 ? toward(cur.p, dest) : cur.f)); tu.l1.value = done; tu.l2.value = left; tu.here.value = here;
    let s = 0; for (; s < 1; s += .004) { const P = along(cur.p, dest, left * s); if (left > 1e-4 && angle(P, C1) > dip + Math.acos(1 / (1 + altAt(here + (1 - here) * s, here, cruise))) - .004) break; } s = Math.min(1, s); tu.kO.value = here + (1 - here) * s;
    if (left > 1e-4) { const v = new T.Vector3(...mul(along(cur.p, dest, left * s), 1 + altAt(tu.kO.value, here, cruise))).project(cam); mark = [(v.x * .5 + .5) * w, (.5 - v.y * .5) * h];
      const a = new T.Vector3(...mul(cur.p, 1 + altAt(here, here, true))).project(cam); if (cruise && Math.abs(v.x - a.x) * w < .36 * h && Math.abs(v.y - a.y) < .12) mark = null; } // never on top of the aircraft
  }

  // lo, hi: height range of the picture that is needed. Without it: everything, and the share to keep is settled for the bands that follow.
  function populate(lo, hi) {
    const M = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, c1 = u.C1.value.toArray();
    for (const c of crowd) { const A = c.a.array, B = c.b.array, keep = c.keep ?? 1; let n = 0, all = 0;
      for (const t of slots.values()) { const d = t.plants?.[c.kind]; if (!d) continue;
        for (let i = 0; i < d.length; i += 7) { const x = d[i], y = d[i + 1], z = d[i + 2]; const d1 = x * c1[0] + y * c1[1] + z * c1[2]; if (d1 < c.far || d1 >= c.near) continue;
          const W = M[3] * x + M[7] * y + M[11] * z + M[15], X = M[0] * x + M[4] * y + M[8] * z + M[12], Y = M[1] * x + M[5] * y + M[9] * z + M[13]; if (W <= 0 || Math.abs(X) > W * 1.15 || Y < -W * 1.2 || Y > W * 1.1) continue;
          if (lo !== undefined && (Y < (lo - .25) * W || Y > (hi + .05) * W)) continue; // a tree reaches up from its foot
          all++; if (n >= c.max || d[i + 6] * 7.31 % 1 > keep) continue;
          A[n * 3] = x; A[n * 3 + 1] = y; A[n * 3 + 2] = z; B.set(d.subarray(i + 3, i + 7), n * 4); n++; } }
      if (lo === undefined) c.keep = Math.min(1, c.max / (all || 1)) * .97 + .03;
      c.g.instanceCount = n; for (const a of [c.a, c.b]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } }
  }
  function drawShadow() { R.setRenderTarget(shadow); R.setClearColor(0, 1); R.clear(); u.depthPass.value = 1; u.sh.value = null; R.render(land, sunCam); u.depthPass.value = 0; u.sh.value = shadow.depthTexture; }
  function drawLand(target) { R.setRenderTarget(target); R.setClearColor(0, 1); R.clear(); R.render(sky, flat); R.clearDepth(); R.render(land, cam); }
  /** Lowest and highest point in the picture for strips of eight rows of the ground. */
  function groundRows() {
    const M = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, [C1, ff, Rt] = ['C1', 'ff', 'Rt'].map(n => u[n].value.toArray()), rows = [];
    for (let r = 0; r <= grid[1]; r += 8) { const d = Math.exp(Math.log(.95) + Math.log(.03 / .95) * r / grid[1]); let lo = 9, hi = -9;
      for (let i = 0; i <= 16; i++) { const an = (i / 16 - .5) * u.span.value.x, P = add(mul(C1, Math.cos(d)), add(mul(ff, Math.cos(an)), Rt, Math.sin(an)), Math.sin(d));
        for (const k of [1, 1.013]) { const W = k * (M[3] * P[0] + M[7] * P[1] + M[11] * P[2]) + M[15], y = (k * (M[1] * P[0] + M[5] * P[1] + M[9] * P[2]) + M[13]) / W; if (W <= 0) { lo = -9; hi = 9; } else { lo = Math.min(lo, y); hi = Math.max(hi, y); } } }
      rows.push([lo, hi]); }
    return rows;
  }
  /** The sharp picture in full quality, a piece per frame: shadows, six bands of landscape, three of the lens. */
  function* drawing(target) {
    populate(); populate(); drawShadow(); yield;
    const W = sharp.width, H = sharp.height, bh = band.height, rows = groundRows(), per = grid[0] * 6;
    for (let y = 0; y < H; y += bh) {
      const lo = y / H * 2 - 1, hi = (y + bh) / H * 2 - 1; populate(lo, hi);
      let a = rows.length, b = 0; for (let r = 0; r + 1 < rows.length; r++) if (Math.min(rows[r][0], rows[r + 1][0]) < hi + .02 && Math.max(rows[r][1], rows[r + 1][1]) > lo - .02) { a = Math.min(a, r); b = r + 1; }
      ground.setDrawRange(a * 8 * per, Math.max(0, b - a) * 8 * per); band.viewport.set(0, -y, W, H); drawLand(band); ground.setDrawRange(0, Infinity);
      cu.img.value = band.texture; sharp.viewport.set(0, y, W, bh); R.setRenderTarget(sharp); R.render(copy, flat); yield;
    }
    target.scissorTest = true;
    for (let i = 0; i < 3; i++) { const y = Math.floor(H * i / 3); target.scissor.set(0, y, W, Math.floor(H * (i + 1) / 3) - y); develop(sharp, target, lens); if (i < 2) yield; }
    target.scissorTest = false;
  }
  function develop(source, target, scene) { lu.img.value = source.texture; lu.res.value.set(source.width, source.height); lu.dpr.value = source.width / w; R.setRenderTarget(target); R.render(scene, flat); }

  function frame(ms) {
    if (dead) return; requestAnimationFrame(frame);
    if (document.hidden || ms - last < (job || moving ? 14 : calm.matches ? 900 : 30)) return;
    // Never queue a picture before the last one is finished: a backlog freezes the page until the system kills the graphics process.
    if (fence) { const s = gl.clientWaitSync(fence, 0, 0); if (s === gl.TIMEOUT_EXPIRED) return; gl.deleteSync(fence); fence = null; }
    const gap = ms - last, dt = Math.min(.1, gap / 1000), k = calm.matches ? 1 : 1 - Math.exp(-dt * 3.2), time = calm.matches ? 0 : ms / 1000 % 600; last = ms;
    if (!dragging && pull) { pull *= Math.exp(-dt * 4); if (Math.abs(pull) < .001) pull = 0; }
    const off = Math.max(angle(cur.p, want.p), angle(cur.f, want.f) * .2, angle(cur.sun, want.sun) * .1, ...['h', 'yh', 'back', 'side', 'yaw'].map(n => Math.abs(want[n] - cur[n]) * .2)), far = angle(cur.p, want.p) > (moving ? .4 : .06);
    if (first || far) { // another place: keep the old picture until the new one is ready, instead of racing across the map
      if (quickShown) { develop(quick, pics[pic], lensQuick); mu.a.value = mu.b.value = pics[pic].texture; }
      cur = structuredClone(want); cur.show = 0; job = null; dirty = hold = true; drawnAt = ms; fade = 1; first = moving = false; }
    else if (calm.matches) { if (off > 0 && !job) { cur = { ...structuredClone(want), show: cur.show }; dirty ||= off > .0008; } moving = false; }
    else if (moving || off > .004 || pull) {
      job = null; const s = off < .0006; moving = !s || !!pull; for (const n of ['p', 'f', 'sun']) cur[n] = s ? want[n] : norm(add(mul(cur[n], 1 - k), want[n], k)); for (const n of ['h', 'yh', 'back', 'side', 'yaw']) cur[n] = s ? want[n] : cur[n] + (want[n] - cur[n]) * k;
      if (!moving) { dirty = true; drawnAt = 0; }
      // Slow GPU: fewer pixels while moving.
      if (gap < 1000) { slow = gap > 50 ? slow + 1 : Math.max(0, slow - 1); if (slow > 6 && pace > .25) { pace *= .75; slow = 0; quick.setSize(Math.round(w * ratio * pace), Math.round(h * ratio * pace)); } }
    } else if (off > .0012 && !job) { cur = { ...structuredClone(want), show: cur.show }; dirty = true; } // the live flight creeps: a fresh picture about every minute
    if (!hold) cur.show = Math.abs(want.show - cur.show) < .002 ? want.show : cur.show + (want.show - cur.show) * k;
    setCamera(); if (!job) tiles(cur.p, cur.f); tick++; // a picture in the making keeps its map
    if (base && ready && !bare) {
      if (moving) { hold = false; populate(); if (tick % 3 === 0 || dirty) drawShadow(); drawLand(quick); dirty = false; develop(quick, null, lensQuick); fade = 1; if (!moving) dirty = true; }
      else {
        // While tiles are still arriving, show them in batches instead of redrawing for each.
        const on = canvas.classList.contains('on'), pending = busy.size + loaded.length;
        if (dirty && !job && fade >= 1 && (!pending || ms - drawnAt > 700 || rush || !(on || covered()))) {
          if (quickShown) { develop(quick, pics[pic], lensQuick); mu.a.value = mu.b.value = pics[pic].texture; }
          dirty = false; job = drawing(pics[pic ^ 1]);
        }
        if (job) { let r; do r = job.next(); while (rush && !r.done);
          if (r.done) { const old = pics[pic], next = pics[pic ^= 1]; job = null; drawnAt = ms; mu.a.value = old.texture; mu.b.value = next.texture; fade = on && !calm.matches && !rush ? 0 : 1; hold = rush = false; canvas.classList.add('on'); if (!pending && !dirty) keepView(next); } }
        fade = Math.min(1, fade + dt / .45); mu.k.value = fade * fade * (3 - 2 * fade);
        R.setRenderTarget(null); R.setClearColor(0, 0); R.clear(); if (mu.b.value) R.render(show, flat);
      }
      quickShown = moving;
    } else { R.setRenderTarget(null); R.setClearColor(0, 0); R.clear(); }
    tu.time.value = time; tu.show.value = cur.show; R.setRenderTarget(null);
    if (dest && base && ready && !hold && !bare) R.render(fx, cam);
    if (cur.show > .02 && ready && !hold) {
      const s = 1 - cur.show, D = 16, v = new T.Vector3(...mul(cur.p, 1 + altAt(here, here, true))).project(cam), n = u.dark.value, G = plane.g;
      G.position.set(-s * 3, v.y * TAN * D + Math.sin(time * .7) * .05 - s * 9, -D); G.scale.setScalar(.52); G.rotation.set(21 * Math.PI / 180, cur.yaw + pull, Math.sin(time * .43) * .03 + pull * .5, 'XYZ');
      R.toneMappingExposure = .80 + .12 * n; air.environmentIntensity = .30 + .10 * n; key.color.setHex(0xffe2bd).lerp(new T.Color(0xaebfff), n); key.intensity = 3.9 - 2.5 * n; pink.intensity = 1.5 * n; warm.intensity = .5 * n + .8 * u.low.value;
      key.position.set(-7, 6, -D + 1); pink.position.set(8, 1, -D - 3); warm.position.set(0, -6, -D + 6); plane.light(n, time);
      if (planeDrawn++ < 2 || pull) R.shadowMap.needsUpdate = true; R.clearDepth(); R.render(air, airCam);
    }
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    onRoute(hold ? null : mark && { to: mark });
  }
  // The finished landscape of a flight goes to app.js, which shows it at once the next time.
  function keepView(pic) {
    const name = tag && `${tag}-${theme}`; if (!name || kept.has(name)) return; kept.add(name);
    const W = pic.width, H = pic.height, data = new Uint8Array(W * H * 4); R.readRenderTargetPixelsAsync(pic, 0, 0, W, H, data).then(() => dead || onView(name, data, W, H)).catch(e => console.error(e));
  }
  let quickShown = false, planeDrawn = 0, fence = null, hold = false, ready = false, tag = ''; const kept = new Set();
  // Shaders are translated in the background, one scene after the other, before anything is drawn.
  (async () => { for (const [scene, camera, target] of [[land, cam, band], [sky, flat, band], [copy, flat, sharp], [lens, flat, pics[0]], [lensQuick, flat, pics[0]], [show, flat, null], [fx, cam, null], [air, airCam, null]]) { if (dead) return; R.setRenderTarget(target); const p = R.compileAsync(scene, camera); R.setRenderTarget(null); await p; } })()
    .catch(e => console.error(e)).finally(() => { ready = true; });
  requestAnimationFrame(frame);

  return {
    /** p = place, from/to = ends of the route as unit vectors. ms sets the sun. mode 'cruise' = behind the aircraft, 'ground' = high above a place. */
    look({ p, from: a, to, mode, wide, ms = Date.now(), view = '' }) {
      tag = view;
      const cruise = mode === 'cruise', f = to && angle(p, to) > .002 ? toward(p, to) : a && angle(a, p) > .002 ? mul(toward(p, a), -1) : toward(p, norm(add(p, [0, 0, .5])));
      Object.assign(want, { p, f, sun: sunVec(ms), show: cruise ? 1 : 0, h: cruise ? .125 : .17, back: cruise ? .20 : .25, yaw: cruise ? YAW : -.01, side: wide ? .3 : 0, yh: wide ? .36 : cruise ? .305 : .34 });
      dest = (a && to) || null; from = a || null;
    },
    drag(dx) { dragging = dx !== null; if (dragging) pull = Math.max(-.6, Math.min(.6, pull + dx * .004)); },
    stop, bare(on) { if (bare !== on) dirty = true; bare = on; }, onRoute(fn) { onRoute = fn; },
  };
}
