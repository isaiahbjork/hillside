const GLSL = {};
GLSL.common = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform float uT, uA; uniform vec4 uCam; uniform vec2 uJit; // eye height, sin pitch, cos pitch, tan half fov
const vec2 WD = vec2(.937,-.349);
float ss(float a,float b,float v){v=clamp((v-a)/(b-a),0.,1.);return v*v*(3.-2.*v);}
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
// p = (x, depth). The hill climbs to a ridge at 85 m, higher on the left.
float terrain(vec2 p){
  float k=max(p.y,0.)/85.;
  float g=pow(k,1.6)*(1.-ss(.92,1.7,k));
  return (4.1-.043*p.x)*g+.10*sin(p.x*.35+p.y*.21)*ss(4.,20.,p.y)*(1.-.6*ss(50.,85.,p.y));
}
// The simulation grid follows the camera: fine up close, coarse far away.
vec2 w2uv(vec2 p){return vec2(p.x/(p.y+1.5)/2.8+.5,log((p.y+.6)/1.2)/4.8283);}
vec2 uv2w(vec2 u){float z=1.2*exp(u.y*4.8283)-.6;return vec2((u.x-.5)*2.8*(z+1.5),z);}
vec4 proj(vec3 p){
  float y=p.y-uCam.x, yv=y*uCam.z+p.z*uCam.y, zv=p.z*uCam.z-y*uCam.y;
  const float n=.25,f=260.;
  vec4 c=vec4(p.x/(uA*uCam.w),yv/uCam.w,(zv*(f+n)-2.*f*n)/(f-n),zv);
  c.xy+=uJit*c.w; return c;
}
float amp(float i,float q){return .52+.48*ss(.15,.75,.5+.5*sin(i*2.399+q*.06+1.9*sin(i*1.3)));}
// Only the strong gusts reach the foreground, and the near left stays sheltered.
float reach(float i,float q){return .18+.82*ss(.60,.92,.5+.5*sin(i*2.1+.6+q*.05));}
float local(float i,float q,vec2 p){
  float z=max(p.y,0.), a=p.x/(z+1.5);
  return mix(reach(i,q),1.,ss(4.2,9.5,z+4.2*ss(-.12,.48,a)))*mix(mix(.32,1.,ss(-.46,-.05,a)),1.,ss(14.,34.,z));
}
// One gust is not a line. Each has its own ragged outline and weak spots, and the grass goes over in bundles:
// long sheaves lying along the wind, each a little early or late. Returns x: how hard it presses, y: the lit edge as it lets go.
vec2 gust2(vec2 p,float t){
  float s=dot(p,WD),q=dot(p,vec2(-WD.y,WD.x));
  float lobes=(vn(vec2(s*.15-t*.50,q*.19))-.5)*.36+(vn(vec2(s*.34-t*.95,q*.46)+7.)-.5)*.20;
  float sheaf=(vn(vec2(s*.17-t*.16,q*.95)+21.)-.5)*.20+(vn(vec2(s*.46,q*2.3)+3.)-.5)*.11;
  float tau=(t*6.6-s)/17.+lobes+sheaf, n=floor(tau); vec2 o=vec2(0.);
  // the sides of a gust wander as well, so no edge runs straight along the wind
  float w=q+(vn(vec2(s*.13-t*.25+9.,q*.11))-.5)*6.+(vn(vec2(s*.37-t*.4,q*.30)+17.)-.5)*2.4;
  for(float i=n-1.;i<=n+1.;i++){
    float f=tau-i-(vn(vec2(w*.075,i*5.7))-.5)*.80-(vn(vec2(w*.21+s*.04,i*3.1+40.))-.5)*.30;
    float whole=mix(.45,1.06,ss(.20,.52,vn(vec2(w*.15+s*.035,i*9.1+11.))));
    float a=amp(i,w)*local(i,w,p)*whole, late=vn(vec2(q*1.3,s*.3+i*4.))*.16;
    float down=ss(.04,.60,f)*(1.-ss(.84+late*.6,1.+late*.4,f)), lit=ss(.88,1.02,f)*(1.-ss(1.02,1.17+late,f));
    o.x+=a*down*(1.-o.x); o.y=max(o.y,a*lit);
  }
  return o;
}
// Pressed grass sinks and the crest stands proud, so a gust reads as a wave from far off.
float swell(vec2 p,float fl,float cr){return ss(5.,16.,p.y)*(.55*cr-.45*fl)*(1.-.75*ss(45.,85.,p.y));}
// Standing grass shades the pressed grass beside it. The light sits low on the left.
float relief(sampler2D S,vec2 p,float fl){
  float d=.22+.035*p.y; vec2 l=vec2(-.72,.69);
  float a=min(length(texture(S,w2uv(p+l*d)).xy),1.8)*.62, b=min(length(texture(S,w2uv(p+l*d*2.6)).xy),1.8)*.62;
  float up=(fl-a)*.62+(fl-b)*.38;
  return 1.-.66*ss(.02,.46,up)+.42*ss(.03,.48,-up);
}
// s: 0 root to 1 tip, fl: pressed flat, cr: springing back up
// N: soft patches, tufts, fine tufts, and the ripple running through pressed grass
vec3 shade(float s,float fl,float cr,vec2 p,float r,vec4 N){
  float a=p.x/(p.y+1.5);
  float left=ss(.62,-.60,a), far=ss(4.,17.,p.y);
  float patchy=N.x;
  float clump=mix(ss(.22,.78,N.y*.62+N.z*.38),.62,far);
  float silk=N.w;
  vec3 root=mix(vec3(.0,.050,.080),vec3(.03,.17,.15),far);
  vec3 teal=mix(vec3(.008,.165,.178),vec3(.012,.225,.225),far);
  teal=mix(teal,vec3(.24,.46,.41),left*ss(12.,40.,p.y)*.9)*(.40+1.18*silk);
  vec3 up=mix(vec3(.030,.200,.160),vec3(.190,.330,.170),left*(.45+.7*patchy));
  up=mix(up,mix(vec3(.165,.385,.190),vec3(.54,.63,.42),left),far);
  up*=mix(1.,.62+.72*patchy,far)*(.45+.95*r*r)*mix(mix(.16,.38,far),1.50,clump);
  vec3 tip=mix(up,teal*mix(.70+.60*r,.85+.3*r,far),fl);
  tip=mix(tip,mix(vec3(.56,.72,.34),vec3(.66,.75,.47),left),clamp(cr*1.25,0.,1.)*(.60+.40*r)*mix(.18,1.,far)*(1.-.75*fl));
  tip=mix(tip,vec3(.60,.73,.66),fl*left*ss(12.,40.,p.y)*ss(.35,.95,r)*ss(.3,.8,silk)*.85);
  return mix(root,tip,pow(s,mix(2.0,.75,far)));
}
`;
GLSL.quad = `#version 300 es
precision highp float; out vec2 v; void main(){v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;gl_Position=vec4(v*2.-1.,0.,1.);}`;

GLSL.wind = GLSL.common + `
in vec2 v; out vec4 o;
void main(){vec2 p=uv2w(v);float s=dot(p,WD),q=dot(p,vec2(.349,.937));
  vec2 g=gust2(p,uT); g.y*=mix(.30,1.12,vn(vec2(s*.45-uT*.6,q*1.15)+61.));
  o=vec4(g,vn(vec2(s*.42-uT*2.,q*1.15))*.60+vn(vec2(s*1.05-uT*2.8,q*2.7)+15.)*.40,1.);}`;
// Air you push with the cursor: carried along by itself and by the wind, fading out.
GLSL.air = GLSL.common + `
in vec2 v; out vec4 o; uniform sampler2D uM,uG; uniform vec4 uSeg; uniform vec3 uHand; uniform float uDt;
void main(){
  vec2 p=uv2w(v), m=texture(uM,v).xy;
  vec2 b=p-(m*.55+WD*(1.6+3.*texture(uG,v).x))*uDt;
  vec2 k=texture(uM,w2uv(b)).xy*exp(-uDt*1.05);
  vec2 ab=uSeg.zw-uSeg.xy, q=p-uSeg.xy; float l=dot(ab,ab);
  vec2 c=q-ab*clamp(l>1e-6?dot(q,ab)/l:0.,0.,1.);
  float w=exp(-dot(c,c)/(uHand.z*uHand.z));
  vec2 push=uHand.xy+normalize(c+1e-4)*length(uHand.xy)*.45;
  k=mix(k,push,w*step(1e-4,dot(uHand.xy,uHand.xy)));
  if(!(dot(k,k)<1e4))k=vec2(0.);
  o=vec4(k,0.,1.);
}`;
// Every patch of grass is a damped spring: xy = lean (radians), zw = how fast it is leaning.
GLSL.grass = GLSL.common + `
in vec2 v; out vec4 o; uniform sampler2D uS,uM,uG; uniform float uDt,uCalm;
void main(){
  vec2 p=uv2w(v); vec4 s=texture(uS,v);
  float g=texture(uG,v).x*uCalm*mix(.52+.34*ss(-.25,.5,p.x/(p.y+1.5)),1.,ss(2.8,9.5,p.y))*(1.-.45*ss(50.,85.,p.y)), a=dot(p,WD), q=dot(p,vec2(-WD.y,WD.x));
  float n1=vn(vec2(a*.26-uT*.85,q*.42)), n2=vn(vec2(a*.70-uT*1.7,q*.75+9.)), n3=vn(vec2(a*1.6-uT*2.7,q*1.5));
  float turb=((n1-.5)*.55+(n2-.5)*.42+(n3-.5)*.24)*mix(.40,1.,ss(3.,14.,p.y))*mix(.60,1.,ss(-.45,.05,p.x/(p.y+1.5)));
  float own=vn(vec2(a*.22,q*1.25)+31.), fan=vn(vec2(a*.16-uT*.12,q*.40)+53.);
  float ang=(n1-.5)*.9+(n2-.5)*.6+(own-.5)*1.15+(fan-.5)*1.3; vec2 d=mat2(cos(ang),sin(ang),-sin(ang),cos(ang))*WD;
  vec2 want=d*(.11+1.75*g*mix(.52,1.14,own)+turb*(.30+.75*g)*mix(.4,1.,uCalm));
  vec2 m=texture(uM,v).xy; float mm=length(m);
  want=mix(want,m*.185,ss(.3,3.5,mm)*.94)+m*.03;
  float w=mix(4.9,6.6,ss(3.,14.,p.y))*mix(.80,1.24,vn(p*1.7+71.)); vec2 acc=w*w*(want-s.xy)-2.*.42*w*s.zw;
  s.zw+=acc*uDt; s.xy+=s.zw*uDt;
  float L=length(s.xy); if(L>1.9)s.xy*=1.9/L;
  o=dot(s,s)<1e4?s:vec4(0.);
}`;
GLSL.tuft = GLSL.common + `
in vec2 v; out vec4 o;
void main(){vec2 p=uv2w(v);o=vec4(vn(p*.22+3.)*.6+vn(p*.9)*.4,vn(p*2.7),vn(p*6.5+4.),1.);}`;
GLSL.sky = GLSL.common + `
in vec2 v; out vec4 o;
void main(){
  float x=v.x, y=1.-v.y;
  vec3 c=mix(vec3(.915,.888,.874),vec3(.690,.738,.800),ss(.10,1.08,x+.10*y));
  c=mix(c,vec3(.845,.840,.855),ss(.42,.0,abs(x-.45))*.45);
  vec2 q=vec2(x*uA*.95+uT*.0035,y*3.6-x*.35);
  q+=vec2(vn(q*.9+4.),vn(q*1.1+11.))*.32;
  float n=vn(q*1.3)*.46+vn(q*vec2(2.4,3.1)+7.)*.29+vn(q*vec2(4.6,6.5)+2.)*.16+vn(q*vec2(9.,14.))*.09;
  float b=ss(.36,.66,n);
  c=mix(c*vec3(.945,.953,.970),c*vec3(1.022,1.014,1.008),b);
  c=mix(c,vec3(.735,.785,.860),ss(.62,.78,vn(q*vec2(1.2,1.9)+31.))*ss(.25,.75,x)*.45);
  c=mix(c,vec3(.885,.850,.835),ss(.10,.32,y)*ss(.8,.0,x)*.5);
  o=vec4(c,1.);
}`;
// A soft canopy under the blades, so the field never shows holes and the gusts carve real dips.
GLSL.canopyV = GLSL.common + `
layout(location=0) in vec2 aU; uniform sampler2D uS,uG; out vec2 vP,vU; out vec4 vS; out vec3 vG;
void main(){
  vec2 p=uv2w(aU); vec4 s=texture(uS,aU); float m=length(s.xy);
  float hgt=.80*mix(.10,.80,ss(3.,26.,p.y))*mix(1.,.24,ss(.3,1.5,m));
  vec4 am=texture(uG,aU); float cr=am.y; vG=vec3(am.yz,relief(uS,p,min(m,1.8)*.62));
  vP=p;vU=aU;vS=s; gl_Position=proj(vec3(p.x,terrain(p)+hgt+swell(p,ss(.32,1.02,m),cr),p.y));
}`;
GLSL.canopyF = GLSL.common + `
in vec2 vP,vU; in vec4 vS; in vec3 vG; out vec4 o; uniform sampler2D uN;
void main(){
  float m=length(vS.xy), fl=ss(.32,1.02,m), rise=clamp(-dot(vS.zw,vS.xy)/(m+.12)*.2,0.,1.);
  float back=ss(.12,-.3,dot(vS.xy,WD));
  vec2 g=vec2(vU.x*900.,vU.y*240.); g.x+=g.y*(vS.x*1.4+.2);
  float n=vn(g*vec2(.55,.35))*.5+vn(g*vec2(1.3,.5)+5.)*.5;
  vec3 c=shade(.50+.42*n,fl,rise*.6+back*.5+vG.x*.75,vP,n,vec4(texture(uN,vU).xyz,vG.y))*vG.z;
  c*=mix(vec3(.20,.34,.46),vec3(.95),ss(2.5,18.,vP.y));
  o=vec4(c,1.);
}`;
GLSL.bladeV = GLSL.common + `
layout(location=0) in vec4 aA; // x, depth, length, width
layout(location=1) in vec4 aB; // random, random, phase, kind (0 grass, 1 flower stem, 2 leaf, 3 seed stalk)
uniform sampler2D uS,uG,uN; uniform int uSeg; uniform float uPx; out vec3 vC; out vec4 vE;
void main(){
  float s=float(gl_VertexID/2)/float(uSeg), e=float(gl_VertexID&1)*2.-1., kind=aB.w;
  vec2 p=aA.xy, uv=w2uv(p); vec4 st=texture(uS,uv), am=texture(uG,uv), N=vec4(texture(uN,uv).xyz,am.z);
  float a=aB.x*6.2832, m0=length(st.xy);
  vec2 nat=vec2(cos(a),sin(a))*(.08+.42*aB.y*aB.y);
  float stiff=kind>2.5?.85:kind>.5?.5:mix(.78,1.18,aB.y);
  float fl=sin(uT*(3.4+2.2*aB.x)+aB.z*6.28+dot(p,WD)*-2.)*.030*(1.+2.*min(m0,1.2));
  vec2 B=st.xy*stiff+nat*(kind>.5&&kind<1.5?.35:1.)+vec2(-WD.y,WD.x)*fl+WD*fl*.6;
  if(kind>1.5&&kind<2.5)B+=vec2(cos(a),sin(a))*.55;
  float m=length(B)+1e-4; vec2 d=B/m; m=1.85*tanh(m/1.85);
  float t0=.36*m,k=1.18*m,ang=t0+k*s,L=aA.z;
  float hx=(cos(t0)-cos(ang))/k*L, hy=(sin(ang)-sin(t0))/k*L;
  float flat_=ss(.32,1.02,m0), gc=am.y;
  vec3 P=vec3(p.x+d.x*hx,terrain(p)+hy+swell(p,flat_,gc),p.y+d.y*hx), T=vec3(d.x*sin(ang),cos(ang),d.y*sin(ang));
  vec3 V=normalize(vec3(0.,uCam.x,0.)-P), W=cross(T,V); W/=max(length(W),.15);
  float zc=max(P.z*uCam.z-(P.y-uCam.x)*uCam.y,.1), px=uPx*zc;
  float tap=kind>2.5?(s>.74?1.+3.*sin((s-.74)/.26*3.1416):.8):kind>1.5?sin(3.1416*pow(s,.6))+.05:kind>.5?.9:(1.-pow(s,1.7)*.97);
  float w=aA.w*tap*mix(.5,1.,abs(sin(a*2.+T.x)))*(kind<.5?.75+.75*ss(.72,.98,aB.x):1.);
  float w1=max(w,px*mix(1.15,1.85,ss(12.,60.,p.y))*(kind>.5?.9:mix(1.,.72,s*s)));
  P+=W*e*w1*.5;
  float rise=clamp(-dot(st.zw,st.xy)/(m0+.12)*.2,0.,1.), back=ss(.12,-.3,dot(st.xy,WD));
  vec3 c=shade(s,flat_,rise*.6+back*.5+gc*.75,p,aB.y,N)*mix(1.,relief(uS,p,min(m0,1.8)*.62),.35+.65*s);
  float left=ss(.5,-.62,p.x/(p.y+1.5)), nearK=1.-ss(5.,16.,p.y);
  // thin blades glow where the low sky on the left shines through; bent ones catch a pale edge
  float lit=ss(.72,.98,aB.x)*nearK*mix(.35,1.2,ss(.3,.75,N.y));
  c+=mix(vec3(.13,.29,.15),vec3(.46,.52,.24),left)*pow(s,.95)*lit*(1.-.80*flat_);
  c+=vec3(.26,.36,.30)*pow(s,1.6)*step(.955,aB.z)*nearK*(1.-.88*flat_);
  if(kind>2.5)c=mix(c,mix(vec3(.17,.27,.20),vec3(.36,.40,.30),s),.5*s*(1.-.6*flat_));
  else if(kind>.5)c=mix(c,mix(vec3(.05,.16,.10),vec3(.27,.39,.20),s*.8+.2),.62);
  vC=c; vE=vec4(e,s,kind,aB.x); gl_Position=proj(P);
}`;
GLSL.bladeF = GLSL.common + `
in vec3 vC; in vec4 vE; out vec4 o;
void main(){
  vec3 c=vC*(1.-.22*vE.x); float a=1.;
  if(vE.z>2.5&&vE.y>.74){float g=sin(vE.y*300.+vE.x*2.6+vE.w*40.);a=ss(-.35,.35,g+.55-abs(vE.x)*1.1);}
  o=vec4(c,a);
}`;
GLSL.petalV = GLSL.common + `
layout(location=0) in vec4 aA; // root x, root depth, stem length, size
layout(location=1) in vec4 aB; // offset in the head xyz, hue
layout(location=2) in vec4 aC; // stem random x, y, phase, floret random
uniform sampler2D uS,uG; uniform float uPx; out vec2 vQ; out vec3 vC; out float vR;
void main(){
  vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1., p=aA.xy; vec4 st=texture(uS,w2uv(p));
  float a=aC.x*6.2832,m0=length(st.xy);
  float fl=sin(uT*(3.4+2.2*aC.x)+aC.z*6.28+dot(p,WD)*-2.)*.030*(1.+2.*min(m0,1.2));
  vec2 B=st.xy*.5+vec2(cos(a),sin(a))*(.08+.42*aC.y*aC.y)*.35+vec2(-WD.y,WD.x)*fl+WD*fl*.6;
  float m=length(B)+1e-4; vec2 d=B/m; m=1.85*tanh(m/1.85);
  float t0=.36*m,k=1.18*m,ang=t0+k,L=aA.z;
  vec3 P=vec3(p.x+d.x*(cos(t0)-cos(ang))/k*L,terrain(p)+swell(p,ss(.32,1.02,m0),texture(uG,w2uv(p)).y)+(sin(ang)-sin(t0))/k*L,p.y+d.y*(cos(t0)-cos(ang))/k*L);
  float tilt=min(ang,1.5); vec3 ax=vec3(d.x*sin(tilt),cos(tilt),d.y*sin(tilt)), sd=normalize(cross(ax,vec3(0.,0.,1.))+1e-4), fw=cross(sd,ax);
  P+=sd*aB.x+ax*aB.y+fw*aB.z;
  float zc=max(P.z*uCam.z-(P.y-uCam.x)*uCam.y,.1), z=max(aA.w,uPx*zc*.72);
  float r=aC.w*6.28+fl*2.; vec2 sq=vec2(1.,mix(.45,1.,fract(aC.w*7.3))); vec2 u=q*sq; u=mat2(cos(r),sin(r),-sin(r),cos(r))*u;
  P+=vec3(u.x,u.y,0.)*z;
  float left=ss(.5,-.62,p.x/(p.y+1.5)), dome=ss(-.015,.015,aB.y);
  vec3 pink=mix(vec3(.66,.36,.55),vec3(.83,.55,.73),fract(aC.w*3.7)), vio=mix(vec3(.38,.30,.60),vec3(.55,.43,.72),fract(aC.w*5.1));
  vC=mix(pink,vio,aB.w)*mix(.52,1.24,dome)*mix(.86,1.,left)*mix(1.,.72,ss(.6,1.4,m0));
  vQ=q; vR=aC.w; gl_Position=proj(P);
}`;
GLSL.petalF = GLSL.common + `
in vec2 vQ; in vec3 vC; in float vR; out vec4 o;
void main(){
  float r=length(vQ), a=atan(vQ.y,vQ.x), pet=.62+.36*abs(cos(a*2.));
  float e=(pet-r)/max(fwidth(r),1e-3)+.5; if(e<=0.)discard;
  vec3 c=vC*(.80+.32*ss(.1,.8,r)); c=mix(c,vec3(.86,.72,.62),ss(.2,.08,r)*.6);
  o=vec4(c,clamp(e,0.,1.));
}`;
GLSL.blend = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uC,uH; uniform float uK;
void main(){vec3 c=texture(uC,v).rgb,h=texture(uH,v).rgb;o=vec4(dot(h,h)<1e2?mix(h,c,uK):c,1.);}`;
GLSL.post = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uC; uniform vec2 uR; uniform float uT;
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){
  vec2 p=1./uR; vec3 c=texture(uC,v).rgb, b=vec3(0.);
  for(int i=0;i<4;i++){float a=float(i)*1.5708+.7854;b+=texture(uC,v+vec2(cos(a),sin(a))*p*1.6).rgb;}
  c=mix(c,b/4.,.32);
  vec2 q=v-.5; c*=1.-dot(q,q)*.08;
  c+=(h1(gl_FragCoord.xy+fract(uT)*61.)-.5)*.014;
  o=vec4(c,1.);
}`;
