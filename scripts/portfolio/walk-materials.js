/**
 * The materials of the walk through the monastery. Everything is drawn by
 * code, with no images: ashlar, river cobbles, boards, beams, barrels. Light
 * from the sky and what bounces around the rooms was worked out beforehand
 * and travels in each vertex; only the sun is worked out here.
 */
import * as THREE from "../../vendor/three/build/three.module.min.js";

const NOISE =`
float hh(vec3 p){p=fract(p*vec3(.1031,.1030,.0973)+.013);p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return .5*ns(p)+.25*ns(p*2.1)+.15*ns(p*4.3)+.1*ns(p*9.1);}
// Irregular ashlar: courses of varying height, stones of varying width, some split in two.
float ash(vec2 u,out float id){float H=.86,r=floor(u.y/H),fy=u.y-r*H,cut=.36+.16*hh(vec3(r,5.,1.));float top=step(cut,fy);float hgt=mix(cut,H-cut,top);fy-=top*cut;float rr=r*2.+top;
 float w=.62+.5*hh(vec3(rr,3.,1.)),x=u.x/w+hh(vec3(rr,1.,7.))*7.,c0=floor(x),fx=fract(x),k=.30+.4*hh(vec3(c0,rr,9.)),sp=step(.45,hh(vec3(c0,rr,4.)));float ww=w,sid=0.;
 if(sp>.5){float q=step(k,fx);ww=w*mix(k,1.-k,q);fx=mix(fx/k,(fx-k)/(1.-k),q);sid=q+1.;if(hh(vec3(c0,rr,sid+20.))>.72&&hgt>.4){float hv=step(.5,fy/hgt);fy-=hv*hgt*.5;hgt*=.5;sid+=hv*3.;}}
 id=hh(vec3(c0,rr,sid));vec2 q=vec2(min(fx,1.-fx)*ww,min(fy,hgt-fy));return min(.035-length(max(.035-q,0.)),min(q.x,q.y));}
vec2 pl(vec3 p,vec3 n){n=abs(n);return n.z>.72?p.xy:(n.x>n.y?p.yz:p.xz);}
`;
const PATTERN = {
stone:`float id;float wob=(ns(wp*5.)-.5)*.03;float e=ash(pl(wp,gn),id)+wob;float lod=clamp(1.5-dst/45.,.25,1.);float jn=smoothstep(.006,.030,e);float r=fb(wp*4.5),r2=ns(wp*31.),r3=ns(wp*13.);
 vec3 a=mix(vec3(.72,.64,.55),vec3(.70,.57,.42),smoothstep(.45,.95,id));a=mix(a,vec3(.62,.585,.56),smoothstep(.75,1.,fract(id*7.3)));a*=.66+.62*r;a*=1.-.34*smoothstep(.62,.86,r3)*smoothstep(.45,.75,r2);a*=.84+.26*fract(id*3.7);
 a*=.82+.36*fb(wp*.35);c=mix(a,mix(vec3(.50,.45,.40),a*.58,smoothstep(.0,.05,e+.02)),(1.-jn)*lod);
 float cerca=clamp(1.5-dst/3.,0.,1.);if(cerca>0.){float f1=ns(wp*78.),f2=ns(wp*190.);c*=1.-cerca*(.20*smoothstep(.55,.9,f1)+.16*f2-.10);hb=cerca*(f1*.0035+f2*.0012);}
 hb+=(smoothstep(.0,.075,e)*.020+r*.040+r2*.006)*clamp(1.6-dst/14.,0.,1.);
 if(wp.x>-9.8&&wp.x<-2.5&&wp.y>-11.6&&wp.y<14.5&&wp.z<4.){c=vec3(.80,.72,.62)*(.80+.34*fb(wp*1.1));hb=.004*r;}`,
floor:`float cl=step(-3.6,wp.x)*step(wp.x,24.8)*step(21.,wp.y)*step(wp.y,48.6)*step(wp.z,-1.)*step(-2.05,wp.z);
 if(cl>.5){vec2 g=wp.xy*7.5;vec2 ip=floor(g),f=fract(g);float d1=9.,d2=9.,iid=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y);vec2 q=vec2(hh(vec3(ip+o,1.)),hh(vec3(ip+o,2.)));float dd=length((o+q*.75-f)*vec2(1.,1.25));if(dd<d1){d2=d1;d1=dd;iid=hh(vec3(ip+o,3.));}else if(dd<d2)d2=dd;}
  float k=smoothstep(.03,.26,d2-d1);c=mix(vec3(.20,.165,.12),mix(vec3(.50,.45,.38),vec3(.34,.31,.28),iid)*(.8+.4*iid),k)*(.75+.5*fb(wp*2.));hb=k*.020*clamp(1.5-dst/9.,0.,1.);}
 else{vec2 g=wp.xy;float row=floor(g.y/.62);float wd=.9+.5*hh(vec3(row,2.,2.));float x=g.x/wd+hh(vec3(row,8.,2.))*4.;float id=hh(vec3(floor(x),row,6.));float e=min(min(fract(x),1.-fract(x))*wd,min(fract(g.y/.62),1.-fract(g.y/.62))*.62);float jn=mix(1.,smoothstep(.002,.012,e),clamp(1.4-dst/16.,0.,1.));c*=(.72+.5*fb(wp*1.4))*(.88+.22*id);c*=1.-.28*smoothstep(.56,.7,fb(wp*3.7+9.));c*=mix(.55,1.,jn);}`,
deck:`float hz=step(.7,abs(gn.z));vec2 g=abs(gn.z)>.7?wp.yx:pl(wp,gn).yx;float b=floor(g.x/.14);float e=min(fract(g.x/.14),1.-fract(g.x/.14))*.14;float id=hh(vec3(b,floor(g.y/2.4+hh(vec3(b,1.,1.))*3.),1.));float gr=ns(vec3(g.x*70.,g.y*3.5,b*3.));c*=(.74+.34*id)*(.82+.32*gr);c*=mix(1.,smoothstep(.0,.006,e)*.6+.4,hz*clamp(1.4-dst/11.,0.,1.));`,
beam:`float g1=ns(wp*vec3(24.,24.,7.)),g2=ns(wp*vec3(5.,5.,1.6));c*=.62+.42*g1+.42*g2;c=mix(c,c*vec3(1.12,.98,.85),g2);`,
dark:`float g1=ns(wp*vec3(24.,24.,7.));c*=.7+.6*g1;`,
barrel:`c*=.7+.6*ns(wp*vec3(9.,30.,30.));`,
tile:`vec2 g=abs(gn.x)>abs(gn.y)?wp.yz:wp.xz;float s=abs(sin(g.x*13.));c*=(.55+.6*s)*(.65+.7*ns(vec3(floor(g.x*4.14),floor(g.y*4.),1.)*7.7));`,
terrain:`float a=fb(vec3(wp.xy*.09,1.)),b=ns(vec3(wp.xy*1.7,2.)),d=ns(vec3(wp.xy*9.,4.));c=mix(vec3(.17,.155,.065),vec3(.33,.27,.14),smoothstep(.35,.62,a));c*=.55+.5*b+.45*d*clamp(1.5-dst/40.,0.,1.);float cerca=clamp(1.35-dst/16.,0.,1.);vec2 w1=wp.xy+.05*vec2(ns(wp*7.),ns(wp*7.+9.));float h1=ns(vec3(mat2(.8,.6,-.6,.8)*w1*vec2(16.,85.),1.)),h2=ns(vec3(mat2(.28,-.96,.96,.28)*w1*vec2(18.,95.),5.)),h3=ns(vec3(mat2(.9,-.43,.43,.9)*w1*vec2(30.,140.),8.));float hj=max(max(h1,h2),h3*.95);c*=mix(1.,.28+1.35*smoothstep(.35,.95,hj),cerca);c=mix(c,c*vec3(1.25,1.12,.8),cerca*smoothstep(.75,.95,h2));float sh=smoothstep(.52,.66,fb(vec3(wp.xy*.021+4.,1.)))*smoothstep(60.,130.,length(wp.xy-vec2(5.,40.)));c=mix(c,vec3(.045,.06,.025)*(.6+.9*ns(vec3(wp.xy*.35,3.))),sh);`,
grass:`c*=.7+.6*ns(vec3(wp.xy*2.3,1.));float cerca=clamp(1.35-dst/16.,0.,1.);vec2 w1=wp.xy+.05*vec2(ns(wp*7.),ns(wp*7.+9.));float h1=ns(vec3(mat2(.8,.6,-.6,.8)*w1*vec2(16.,85.),1.)),h2=ns(vec3(mat2(.28,-.96,.96,.28)*w1*vec2(18.,95.),5.)),h3=ns(vec3(mat2(.9,-.43,.43,.9)*w1*vec2(30.,140.),8.));float hj=max(max(h1,h2),h3*.95);c*=mix(1.,.28+1.35*smoothstep(.35,.95,hj),cerca);c=mix(c,c*vec3(1.25,1.12,.8),cerca*smoothstep(.75,.95,h2));`,road:`c*=.7+.6*fb(vec3(wp.xy*1.2,1.));`,kalwall:`c*=.96;`,white:`if(wp.x<-9.){c=vec3(.52,.36,.20)*(.62+.42*ns(wp*vec3(24.,5.,24.))+.42*ns(wp*vec3(5.,2.,5.)));}else c*=.93+.1*ns(wp*3.);`,
cloth:`c*=.9+.12*ns(wp*160.);`,canopy:`c*=.92+.1*ns(wp*150.);`};
PATTERN.cask = `float a=atan(gn.y,gn.x),y=wp.z,q=atan(wp.y,wp.x)/6.28318*24.;float st=floor(q),fq=min(fract(q),1.-fract(q));float g1=ns(vec3(wp.xy*45.,y*6.+st));c=mix(vec3(.27,.105,.062),vec3(.38,.165,.10),hh(vec3(st,1.,2.)))*(.62+.55*g1);c*=mix(.45,1.,smoothstep(.0,.07,fq));float ay=abs(y);float hp=step(abs(ay-.435),.022)+step(abs(ay-.30),.017)+step(abs(ay-.13),.017);if(ay>.448&&abs(gn.z)>.8){c=mix(vec3(.31,.135,.082),vec3(.40,.19,.115),hh(vec3(floor(wp.x*13.),3.,1.)))*(.6+.55*ns(vec3(wp.x*60.,wp.y*6.,1.)));hp=0.;}if(hp>.5)c=vec3(.60,.47,.36)*(.8+.3*ns(wp*9.));`;

const COLOUR = {
  terrain: [0.17, 0.17, 0.075], road: [0.36, 0.3, 0.22], earth: [0.25, 0.18, 0.12], grass: [0.15, 0.17, 0.065],
  kalwall: [0.8, 0.78, 0.75], glass: [0.8, 0.9, 0.9], steel: [0.06, 0.055, 0.05], beam: [0.5, 0.33, 0.21],
  deck: [0.46, 0.33, 0.235], dark: [0.19, 0.1, 0.055], white: [0.74, 0.72, 0.68], floor: [0.55, 0.47, 0.39],
  metal: [0.56, 0.53, 0.5], cloth: [0.82, 0.72, 0.55], canopy: [0.8, 0.71, 0.56], tile: [0.38, 0.13, 0.08],
  stone: [0.56, 0.465, 0.365], cask: [0.4, 0.2, 0.1],
};

/** `packed`: the mesh's corner and size, if its vertices come compressed. */
export function material(name, { sun, lamp, packed }) {
  const made = new THREE.MeshLambertMaterial({ color: new THREE.Color(...COLOUR[name]), side: THREE.DoubleSide });
  if (name === "glass") Object.assign(made, { transparent: true, opacity: 0.18, depthWrite: false });
  const m = { sun },
    p = { m: name };
  made.onBeforeCompile = (s) => {
    s.uniforms.lamp = lamp;
    if (packed) Object.assign(s.uniforms, { corner: { value: packed.corner }, size: { value: packed.size } });
    s.vertexShader =
      (packed ? "attribute float bent;attribute vec4 la,lb;uniform vec3 corner;uniform float size;" : "") +
      "varying vec3 vIr,wp,gn;\n" +
      s.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          packed
            ? `float both=floor(bent*65535.+.5);vec2 o=vec2(mod(both,256.),floor(both/256.));o-=256.*step(127.5,o);o/=127.;
vec3 objectNormal=vec3(o,1.-abs(o.x)-abs(o.y));if(objectNormal.z<0.)objectNormal.xy=(1.-abs(o.yx))*vec2(o.x<0.?-1.:1.,o.y<0.?-1.:1.);objectNormal=normalize(objectNormal);`
            : "#include <beginnormal_vertex>",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n" +
            (packed ? "vIr=la.rgb*la.rgb*4.+lb.rgb*lb.rgb*4.;wp=position*size+corner;" : "vIr=vec3(.09,.0625,.04);wp=position;") +
            "gn=objectNormal;",
        );
    s.fragmentShader='varying vec3 vIr,wp,gn;uniform float lamp;float hb=0.,bs=1.;\n'+NOISE+s.fragmentShader.replace('#include <color_fragment>',`vec3 c=diffuseColor.rgb;float dst=length(vViewPosition);hb=0.;{${PATTERN[name]||''}}diffuseColor.rgb=c;`)
    .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
${['stone','floor'].includes(p.m)?`{vec3 P=-vViewPosition,sx=dFdx(P),sy=dFdy(P),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);float hx=dFdx(hb),hy=dFdy(hb),st=max(length(sx),length(sy))*.9;hx=clamp(hx,-st,st)*step(abs(hx),st*3.);hy=clamp(hy,-st,st)*step(abs(hy),st*3.);vec3 gd=sign(dt)*(hx*r1+hy*r2);vec3 nn=normalize(abs(dt)*normal-gd);bs=clamp(1.+1.5*(dot(nn,normalize(mix(normal,(viewMatrix*vec4(-.3,.8,.5,0.)).xyz,.45)))-dot(normal,normalize(mix(normal,(viewMatrix*vec4(-.3,.8,.5,0.)).xyz,.45)))),.45,1.5);normal=nn;}`:''}`)
  .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>\nvec3 ir0=max(vIr,vec3(0.));vec3 irr=ir0*max(1.,.32/sqrt(dot(ir0,vec3(.3,.59,.11))+.004));{vec3 lv=vViewPosition+vec3(.5,.9,.4);float l2=dot(lv,lv);float nl=l2>1e-6?dot(lv/sqrt(l2),normal):1.;irr+=lamp*vec3(1.,.77,.52)*(.25+.75*max(nl,0.))/(1.+l2*.075);}\n${p.m=='metal'?'irr=mix(irr,vec3(dot(irr,vec3(.33))),.55);':p.m=='white'?'irr*=.7;':''}${p.m=='kalwall'?'irr+=vec3(.95,.90,.80)*.17;':''}reflectedLight.indirectDiffuse+=irr*bs*diffuseColor.rgb${p.m=='kalwall'?'*1.5':''};${p.m=='metal'?`{vec3 rv=reflect(-normalize(vViewPosition),normal);vec3 rw=(vec4(rv,0.)*viewMatrix).xyz;float an=atan(rw.z,rw.x);float gr=ns(vec3(wp.xy*140.,wp.z*1.5));float bnd=.26+1.9*pow(.5+.5*sin(an*2.+.9),5.)+.5*max(rw.y,0.)+.9*pow(max(-rw.x,0.),6.);bnd*=.86+.28*gr;reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,irr*vec3(1.,.985,.96)*bnd*1.15,.62);}`:''}${p.m=='kalwall'||p.m=='canopy'?`{vec3 gw=normalize(gn);float back=max(dot(gw,vec3(${m.sun.join(',')})),0.);if(!gl_FrontFacing)back=max(-dot(gw,vec3(${m.sun.join(',')}))*-1.,0.);reflectedLight.indirectDiffuse+=vec3(1.,.9,.74)*${p.m=='canopy'?'.10':'.16'}*back;}`:''}`);
  };
  made.customProgramCacheKey = () => name + !!packed;
  return made;
}
