/**
 * The materials of a room that was modelled again piece by piece. Drawn by code
 * too, but each piece knows itself: the grain runs along the beam, the joint falls
 * where the stone ends and no two are alike. The light of the room comes in an
 * image, and what shines reflects the room itself, looked at once from its middle.
 */
import * as THREE from "../../vendor/three/build/three.module.min.js";
import { COLOUR, NOISE } from "./walk-materials.js";

const KIT = /* glsl */ `
// Fine drawing goes out before it is finer than a pixel. k: how many per metre.
float fine(float k){return smoothstep(.62,.22,px*k);}
// The finest noise is only reckoned where it can be seen, and never on a phone.
float grit(vec3 p,float k){
#ifdef PHONE
 return 0.;
#else
 float f=fine(k);return f>0.?ns(p)*f:0.;
#endif
}
// Broad patches: two sizes of them are enough.
float fc(vec3 p){return .62*ns(p)+.38*ns(p*2.7+5.);}
float fleck(vec3 p,float k){
#ifdef PHONE
 return .5;
#else
 float f=fine(k);return f>0.?mix(.5,ns(p),f):.5;
#endif
}
// Wood as it grows: rings around a heart, fibres along it and the odd knot.
vec3 grain(vec3 q,float id,float ring){
 float k=floor(q.x/.9),there=step(.62,hh(vec3(k,id*37.,3.))),a=6.283*hh(vec3(k,id*37.,5.));vec2 dir=vec2(cos(a),sin(a));
 vec2 p=vec2(q.x-(k+.25+.5*hh(vec3(k,id*37.,7.)))*.9,dot(q.yz,vec2(-dir.y,dir.x)));float kd=length(p*vec2(.55,1.))+9.*step(dot(q.yz,dir),0.)+9.*(1.-there);
 float r=length(q.yz)+.016*ns(vec3(q.x*.8,q.yz*5.)+id*31.)+.004*ns(vec3(q.x*3.,q.yz*24.))+.016*exp(-kd*55.);
 float f=fract(r*ring),late=smoothstep(.25,.9,f)*(1.-smoothstep(.93,1.,f));
 float broad=ns(vec3(q.x*.7,q.yz*13.)+id*17.),fib=fleck(vec3(q.x*11.,q.yz*330.),330.),fib2=fleck(vec3(q.x*2.6,q.yz*80.),80.);
 vec3 w=WOOD*mix(vec3(1.10,1.07,1.03),vec3(.80,.70,.58),mix(.42,late,fine(ring*1.4))*.62);
 w*=(.82+.30*id)*(.86+.24*broad)*(.86+.18*fib2+.12*fib);
 float knot=smoothstep(.013,.006,kd);w=mix(w,vec3(.20,.105,.052)*(.8+.5*fib2),knot*.8);w*=1.-.28*smoothstep(.030,.012,kd)*(1.-knot);
 hb=-(.00022*late*fine(ring*1.4)+.00020*fib*fine(330.));return w;}
`;

/* Each one says its colour `c`, its relief `hb` in metres, how blurred what it
   reflects is `rough`, how much it reflects when faced `f0`, and `sheen`, how much of it all. */
const PATTERN = {
  stone: `float id=who,near_=clamp(1.5-dst/7.,0.,1.);vec3 a=mix(vec3(.70,.625,.535),vec3(.665,.555,.425),smoothstep(.55,1.,id));a=mix(a,vec3(.60,.575,.55),smoothstep(.72,1.,fract(id*7.31)));
   float big=fc(wp*.42+3.),mid=fc(wp*3.1+id*19.),tiny=ns(wp*27.),dust=fleck(wp*160.,160.);
   a*=.77+.42*fract(id*3.7);a*=.66+.68*mid;a*=.82+.36*big;a*=.86+.16*tiny+.14*dust;
   float jn=1.,e=1.;
   if(high>0.){vec2 sz=vec2(inn.z,high),q=inn.xy+vec2(ns(wp*8.)-.5,mid-.5)*vec2(.011,.018)+(vec2(tiny,1.-tiny)-.5)*.007;vec2 d=min(q,sz-q);float r=.010+.030*fract(id*5.3);e=min(r-length(max(r-d,0.)),min(d.x,d.y));
     float w=max(.0030,px*.6);jn=smoothstep(w*.55,w*1.5,e);
     float worn=smoothstep(.030,.004,e)*smoothstep(.35,.7,ns(wp*11.+id*7.));a*=1.+.10*worn;
     float t=(fract(id*11.)-.5)*1.1+.75;vec2 u=mat2(cos(t),-sin(t),sin(t),cos(t))*inn.xy;float tool=grit(vec3(u.x*105.,u.y*7.,id*50.),105.)*smoothstep(.25,.6,fract(id*17.));
     a*=1.-.07*tool;hb-=tool*.0011;
     hb+=.0075*smoothstep(0.,.013,e)*fine(95.)+.004*smoothstep(0.,.05,e)*near_-.004*worn;}
   float pit=fine(90.);if(pit>0.)pit*=smoothstep(.60,.80,ns(wp*vec3(47.,47.,70.)+id*9.)*.62+fleck(wp*131.+id*5.,131.)*.38)*smoothstep(.45,.85,ns(wp*4.+id*23.));a*=1.-.34*pit;hb-=pit*.0024;
   hb+=mid*.011+tiny*.0019+grit(wp*82.,120.)*.0008+dust*.0005*fine(120.);
   vec3 lime=vec3(.63,.585,.52)*(.72+.35*mid);c=mix(lime*.60,a,jn);
   // Water comes up from the ground and leaves its line; and runs down here and there.
   float up=wp.z+2.23+.9*(fc(vec3(wp.xy*.7,wp.z*.4))-.5)+.25*(mid-.5),damp=smoothstep(1.35,.1,up);c=mix(c,c*vec3(.56,.54,.49),damp*.8);c*=1.+.16*smoothstep(.20,.0,abs(up-1.35))*tiny;
   float run=smoothstep(.60,.80,ns(vec3(wp.xy*2.3,wp.z*.22)))*smoothstep(.35,.7,big);c*=1.-.24*run;
   c=mix(vec3(dot(c,vec3(.33))),c,.62)*vec3(1.21,1.16,1.12);pale=.62;hb*=near_;rough=.86-.25*damp;f0=.035;sheen=.35+.5*damp;`,
  floor: `float id=who;float big=fc(wp*.8),mid=fc(wp*3.3+id*21.),tiny=ns(wp*34.);pale=.55;c=vec3(.73,.655,.575)*(.80+.28*id)*(.66+.62*mid)*(.86+.24*big)*(.93+.14*mix(.5,tiny,fine(34.))*1.);c=mix(c,c*vec3(1.02,.95,.86),fract(id*9.1));
   float e=1.,jn=1.;if(high>0.){vec2 sz=vec2(inn.z,high),q=inn.xy+(vec2(tiny,ns(wp*34.+5.))-.5)*.002;vec2 d=min(q,sz-q);float r=.006;e=min(r-length(max(r-d,0.)),min(d.x,d.y));float w=max(.0022,px*.7);jn=smoothstep(w*.5,w*1.5,e);hb+=.0022*smoothstep(0.,.006,e);}
   float pit=fine(97.);if(pit>0.)pit*=smoothstep(.62,.80,ns(wp*vec3(31.,31.,20.)+id*9.)*.6+fleck(wp*97.+id*5.,97.)*.4)*smoothstep(.4,.8,ns(wp*3.+id*13.));c*=1.-.28*pit;hb-=pit*.0012;
   float wear=smoothstep(.40,.66,fc(wp*1.3+7.));c*=mix(.46,1.,jn);c*=.94+.10*wear;hb+=tiny*.0003+mid*.0012;hb*=clamp(1.6-dst/6.,0.,1.);
   rough=mix(.52,.30,wear)+.12*mid+.25*pit+.3*(1.-jn);f0=.045;sheen=.9;`,
  beam: `c=grain(inn,who,170.);rough=.46;f0=.04;sheen=.75;`,
  ply: `if(high>0.){float b=floor(inn.y/.61),i=hh(vec3(b,who*91.,2.));float y=(fract(inn.y/.61)-.5)*.61;c=grain(vec3(inn.x+7.*i,y+.16*(i-.5),.055+.05*i),mix(who,i,.35),62.);float e=min(fract(inn.y/.61),1.-fract(inn.y/.61))*.61;c*=mix(.72,1.,smoothstep(.0,max(.0016,px),e));}else c=grain(inn,who,170.);rough=.42;f0=.04;sheen=.8;`,
  deck: `float hz=step(.7,abs(gn.z));vec2 g=abs(gn.z)>.7?wp.yx:pl(wp,gn).yx;float b=floor(g.x/.14),id=hh(vec3(b,floor(g.y/2.4+hh(vec3(b,1.,1.))*3.),1.)),e=min(fract(g.x/.14),1.-fract(g.x/.14))*.14;c=grain(vec3(g.y+9.*id,g.x-(b+.5)*.14+.05*id,.05+.06*id),id,120.);c*=mix(1.,smoothstep(0.,max(.003,px),e)*.55+.45,hz);rough=.4;f0=.04;sheen=.8;`,
  steel: `c*=.9+.2*ns(wp*40.);rough=.38;f0=.10;`,
  node: `c*=.94+.08*ns(wp*24.);c*=1.-.05*grit(wp*240.,240.);rough=.36;f0=.05;`,
  // Satin steel, wound around: a seam up its side and two around it.
  tank: `float lid=smoothstep(.6,.9,abs(gn.z)),turn=grit(vec3(wp.xy*1.7,inn.y*520.+who*9.),520.),slow=ns(vec3(wp.xy*1.4,inn.y*4.+who*9.));float s=min(abs(inn.y+1.33),abs(inn.y+.33)),v=abs(inn.x-1.1);float seam=lid>.5?9.:min(s,v);
   pale=1.;c=mix(vec3(.82,.775,.72),vec3(.89,.87,.84),lid)*(.96+.06*slow)*(1.-.05*turn);c*=mix(.80,1.,smoothstep(.0015,.0045,seam));hb=.0012*smoothstep(.010,.0,seam)+.00004*turn;rough=.27+.08*slow+.10*lid;f0=mix(.68,.34,lid);metal=mix(.60,.22,lid);`,
  pipe: `float lay=ns(vec3(wp.xy*2.2,0.)+vec3(0.,0.,inn.y*17.+who*9.)+1.6*ns(wp*4.)),r=fc(wp*8.),side_=step(abs(gn.z),.9)+step(.9,abs(gn.x)),hole=min(side_,1.)*smoothstep(.72,.95,grit(vec3(inn.y*210.,inn.x*60.,3.),210.))*smoothstep(.40,.8,lay);pale=.6;float old=smoothstep(.45,.75,fc(wp*3.+who));c=mix(vec3(.60,.545,.49),vec3(.47,.415,.36),lay)*(.70+.5*r)*(1.-.22*old);c*=1.-.32*hole;hb=-.0009*hole+.0005*r;rough=.55;f0=.04;sheen=.6;`,
  kalwall: `c*=.95+.04*ns(wp*vec3(30.,30.,2.));rough=.34;f0=.05;`,
  canopy: `c*=.92+.1*fleck(wp*150.,150.);rough=.8;f0=.03;sheen=.4;`,
  rail: `c=grain(inn,who,210.);rough=.32;f0=.045;`,
};

/** Seen from nowhere, until the room has been looked at. */
export const nothing = new THREE.CubeTexture(Array.from({ length: 6 }, () => new ImageData(1, 1)));
nothing.needsUpdate = true;

/**
 * `packed`: the mesh's corner and size. `room`: what all the pieces of a room share:
 * light and power, the image with its light and how strong it is; mirror and shine,
 * the room as seen from `probe`, and the box `lo`–`hi` it is thrown on.
 */
export function dress(name, { sun, lamp, time, packed, room, phone }) {
  const made = new THREE.MeshLambertMaterial({ color: new THREE.Color(...COLOUR[name]), side: THREE.DoubleSide });
  const thin = name === "kalwall" || name === "canopy";
  if (phone) made.defines = { PHONE: 1 };
  made.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, room, { lamp, time, corner: { value: packed.corner }, size: { value: packed.size }, sol: { value: new THREE.Vector3(...sun) } });
    s.vertexShader =
      `attribute float bent;attribute vec2 map,turn;attribute vec3 inner;attribute float tall;uniform vec3 corner;uniform float size;
varying vec3 wp,gn,inn;varying vec2 at;varying float high;flat varying float who;\n` +
      s.vertexShader
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal=vec3(turn,1.-abs(turn.x)-abs(turn.y));if(objectNormal.z<0.)objectNormal.xy=(1.-abs(objectNormal.yx))*vec2(turn.x<0.?-1.:1.,turn.y<0.?-1.:1.);objectNormal=normalize(objectNormal);")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nwp=position*size+corner;gn=objectNormal;at=map;inn=inner*16.;high=tall*32.;who=bent*257.;");
    s.fragmentShader =
      `varying vec3 wp,gn,inn;varying vec2 at;varying float high;flat varying float who;uniform sampler2D light;uniform samplerCube mirror;uniform float power,shine,lamp,time;uniform vec3 probe,lo,hi,sol;
float hb=0.,pale=0.,rough=.6,f0=.04,sheen=1.,metal=0.,px=.001;\n` +
      NOISE.replace(/\/\/ The turf as data[\s\S]*?\n}\n/, "") +
      KIT +
      s.fragmentShader
        .replace("#include <color_fragment>", `vec3 c=diffuseColor.rgb;float dst=length(vViewPosition);px=max(length(dFdx(wp)),length(dFdy(wp)));{${PATTERN[name]}}diffuseColor.rgb=c;`)
        // The relief, from how it changes between a pixel and the next.
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
vec3 even=normal;${["steel", "node", "kalwall", "canopy"].includes(name) ? "" : `{vec3 P=-vViewPosition,sx=dFdx(P),sy=dFdy(P),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1),hx=dFdx(hb),hy=dFdy(hb),st=max(length(sx),length(sy))*.8;hx=clamp(hx,-st,st);hy=clamp(hy,-st,st);vec3 bent_=abs(dt)*normal-sign(dt)*(hx*r1+hy*r2);float l=length(bent_);if(l>1e-12)normal=bent_/l;}`}`)
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
vec3 ir0=texture2D(light,at).rgb;ir0*=ir0*power;vec3 irr=ir0*max(1.,.32/sqrt(dot(ir0,vec3(.3,.59,.11))+.004));
// What light there is comes more from above and from the lit side than from below.
vec3 from_=normalize(mix(even,(viewMatrix*vec4(-.3,.8,.5,0.)).xyz,.5));float bs=clamp(1.+1.25*(dot(normal,from_)-dot(even,from_)),.4,1.6);
{vec3 lv=vViewPosition+vec3(.5,.9,.4);float l2=dot(lv,lv);float nl=l2>1e-6?dot(lv/sqrt(l2),normal):1.;irr+=lamp*.45*vec3(1.,.77,.52)*(.25+.75*max(nl,0.))/(1.+l2*.075);}
irr=mix(irr,vec3(dot(irr,vec3(.3,.59,.11)))*mix(vec3(1.09,1.02,.93),vec3(1.),step(.75,pale)),pale);
${name === "kalwall" ? "irr+=vec3(.95,.90,.80)*.17;" : ""}
vec3 sunny=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.02));
reflectedLight.indirectDiffuse+=irr*bs*diffuseColor.rgb${name === "kalwall" ? "*1.5" : ""};
reflectedLight.indirectDiffuse*=1.-metal;reflectedLight.directDiffuse*=1.-metal;
${thin ? `{vec3 gw=normalize(gn);float back=max(dot(gw,sol),0.);reflectedLight.indirectDiffuse+=vec3(1.,.9,.74)*${name === "canopy" ? ".10" : ".16"}*back;}` : ""}
{vec3 v=normalize(vViewPosition),r=reflect(-v,normal);float nv=clamp(dot(normal,v),0.,1.),fr=f0+(max(1.-rough,f0)-f0)*pow(1.-nv,5.);
 // Thrown on the walls of the room, and as blurred as the thing is rough.
 vec3 rw=(vec4(r,0.)*viewMatrix).xyz;vec3 rm=vec3(rw.x,-rw.z,rw.y);vec3 p=clamp(wp,lo+.05,hi-.05),t=max((hi-p)/rm,(lo-p)/rm);float far=min(t.x,min(t.y,t.z));vec3 q=p+rm*far-probe;
 vec3 seen=textureLod(mirror,vec3(q.x,q.z,-q.y),clamp(rough*7.2,0.,6.)).rgb*shine;
 // Nothing reflects more than the light that reaches it: in a corner, less.
 float dim=mix(clamp(dot(irr,vec3(.33))*3.2,.12,1.),1.,metal);
 vec3 tint=mix(vec3(1.),diffuseColor.rgb*1.5,step(.2,f0));
 vec3 h=normalize(v+(viewMatrix*vec4(sol.x,sol.z,-sol.y,0.)).xyz);float a2=max(rough*rough*rough*rough,.002),nh=max(dot(normal,h),0.),dd=nh*nh*(a2-1.)+1.;
 reflectedLight.indirectDiffuse+=sheen*fr*tint*(seen*dim+min(sunny*a2/(12.*dd*dd),vec3(6.)));}`);
  };
  made.customProgramCacheKey = () => `${name}*${phone}`;
  return made;
}
