/**
 * The materials of the walk through the monastery. Everything is drawn by
 * code, with no images: ashlar, river cobbles, boards, beams, barrels. Light
 * from the sky and what bounces around the rooms was worked out beforehand
 * and travels in each vertex; only the sun is worked out here.
 */
import * as THREE from "../../vendor/three/build/three.module.min.js";

/** The sun's shadow: five looks tell whether it is all light or all shade, and only its edge is worked out whole. */
export const SHADE = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/float getShadow\(/, "float wholeShadow(").replace(/#endif\s*$/, `
float getShadow( sampler2D map_, vec2 size_, float strong_, float bias_, float radius_, vec4 at_ ) {
  vec3 q=at_.xyz/at_.w;q.z+=bias_;if(q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.)return 1.;
  vec2 t=1.5/size_;float s=texture2DCompare(map_,q.xy,q.z)+texture2DCompare(map_,q.xy+t,q.z)+texture2DCompare(map_,q.xy-t,q.z)+texture2DCompare(map_,q.xy+vec2(t.x,-t.y),q.z)+texture2DCompare(map_,q.xy+vec2(-t.x,t.y),q.z);
  return s<.5?1.-strong_:s>4.5?1.:wholeShadow(map_,size_,strong_,bias_,radius_,at_);}
#endif
`);
export const NOISE =`
float hh(vec3 p){p=fract(p*vec3(.1031,.1030,.0973)+.013);p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return .5*ns(p)+.25*ns(p*2.1)+.15*ns(p*4.3)+.1*ns(p*9.1);}
// Irregular ashlar: courses of varying height, stones of varying width, some split in two.
float ash(vec2 u,out float id){float H=.86,r=floor(u.y/H),fy=u.y-r*H,cut=.36+.16*hh(vec3(r,5.,1.));float top=step(cut,fy);float hgt=mix(cut,H-cut,top);fy-=top*cut;float rr=r*2.+top;
 float w=.62+.5*hh(vec3(rr,3.,1.)),x=u.x/w+hh(vec3(rr,1.,7.))*7.,c0=floor(x),fx=fract(x),k=.30+.4*hh(vec3(c0,rr,9.)),sp=step(.45,hh(vec3(c0,rr,4.)));float ww=w,sid=0.;
 if(sp>.5){float q=step(k,fx);ww=w*mix(k,1.-k,q);fx=mix(fx/k,(fx-k)/(1.-k),q);sid=q+1.;if(hh(vec3(c0,rr,sid+20.))>.72&&hgt>.4){float hv=step(.5,fy/hgt);fy-=hv*hgt*.5;hgt*=.5;sid+=hv*3.;}}
 id=hh(vec3(c0,rr,sid));vec2 q=vec2(min(fx,1.-fx)*ww,min(fy,hgt-fy));return min(.035-length(max(.035-q,0.)),min(q.x,q.y));}
// The turf as data: square stems on a grid, their height in steps, some lit,
// changing in jumps and not in the wind; and lines of light that read the ground
// as they pass. up: how high on the stem; gives its colour, and what shines of it.
vec3 data(vec2 p,float up,float dst,float time,bool cut,out vec3 shines,out float gone){
 float lod=log2(max(dst,3.)/3.),step_=floor(lod),k=46./exp2(step_);vec2 g=mat2(.86,.51,-.51,.86)*p*k,id=floor(g),f=abs(fract(g)-.5+.34*(vec2(hh(vec3(id,11.)),hh(vec3(id,12.)))-.5));
 float r1=hh(vec3(id,3.)),r2=hh(vec3(id,8.));
 // Where there is no stem nothing else is worked out.
 gone=step(.30+.08*r2,max(f.x,f.y))+step(.86,r2)+step(.62,r1)*step(.30,up)*step(fract(up*5.),.42);if(cut&&gone>0.)discard; // some are written with gaps
 float clump=ns(vec3(p*1.7,6.));
 float beat=hh(vec3(id,floor(time*(1.2+3.*r1)+r2*9.)));
 float tall=(floor((.25+.75*r1)*(.55+.75*clump)*6.)+1.)/7.;
 gone+=step(tall,up-.001);if(cut&&gone>0.)discard;
 float r3=hh(vec3(floor(id/6.),5.));
 float tip=smoothstep(tall-.22,tall,up);
 vec3 green=mix(vec3(.05,.42,.10),vec3(.30,.95,.26),r1),cyan=mix(vec3(.04,.36,.62),vec3(.45,.95,1.),r2),lit=mix(green,cyan,smoothstep(.45,.75,ns(vec3(p*.35+time*.03,2.))*.75+.35*step(.72,r3)));
 // A line of light every eleven metres, like that of a scanner, and its trail.
 float way=(p.x*.38+p.y*.92)/11.-time*.085+.10*ns(vec3(p*.5,1.)),scan=exp(-fract(-way)*9.)+.8*exp(-fract(way)*160.);
 float rows=step(.93,hh(vec3(floor(p.x*k/2.),floor(p.y*k/14.+time*1.6*(.4+r3)),7.)));
 shines=lit*(.035+tip*(.10+.42*step(.80,beat)*r2)+tip*(1.5*scan+.8*rows));
 shines*=mix(1.,.55,smoothstep(20.,60.,dst));
 return mix(vec3(.004,.020,.012),vec3(.03,.13,.035),up)*(.55+.8*clump);
}
// All the wood of the monastery is the same wood.
const vec3 WOOD=vec3(.54,.385,.255);
vec3 wood(vec3 p){float g1=ns(p*vec3(24.,24.,7.)),g2=ns(p*vec3(5.,5.,1.6));return WOOD*(.66+.36*g1+.34*g2)*mix(vec3(1.),vec3(1.10,.985,.87),g2);}
vec3 board(vec2 g,float b,float id){return WOOD*(.82+.26*id)*(.86+.26*ns(vec3(g.x*70.,g.y*3.5,b*3.)));}
vec2 pl(vec3 p,vec3 n){n=abs(n);return n.z>.72?p.xy:(n.x>n.y?p.yz:p.xz);}
`;
const PATTERN = {
stone:`float id;float wob=(ns(wp*5.)-.5)*.03;float e=ash(pl(wp,gn),id)+wob;float lod=clamp(1.5-dst/45.,.25,1.);float jn=smoothstep(.006,.030,e);float r=fb(wp*4.5),r2=ns(wp*31.),r3=ns(wp*13.);
 vec3 a=mix(vec3(.72,.64,.55),vec3(.70,.57,.42),smoothstep(.45,.95,id));a=mix(a,vec3(.62,.585,.56),smoothstep(.75,1.,fract(id*7.3)));a*=.66+.62*r;a*=1.-.34*smoothstep(.62,.86,r3)*smoothstep(.45,.75,r2);a*=.84+.26*fract(id*3.7);
 a*=.82+.36*fb(wp*.35);c=mix(a,mix(vec3(.50,.45,.40),a*.58,smoothstep(.0,.05,e+.02)),(1.-jn)*lod);
 float cerca=clamp(1.5-dst/3.,0.,1.);if(cerca>0.){float f1=ns(wp*78.),f2=ns(wp*190.);c*=1.-cerca*(.20*smoothstep(.55,.9,f1)+.16*f2-.10);hb=cerca*(f1*.0035+f2*.0012);}
 hb+=(smoothstep(.0,.075,e)*.020+r*.040+r2*.006)*clamp(1.6-dst/14.,0.,1.);
 if(wp.x<-10.8&&wp.x>-36.&&wp.y>47.&&wp.y<59.5){pale=.5;c=mix(vec3(dot(c,vec3(.33))),c,.62)*vec3(1.22,1.16,1.12);}
 if(wp.x>-2.8&&wp.x<19.5&&wp.y>51.4&&wp.y<55.9&&(abs(wp.z-7.05)<.12||abs(wp.z-9.95)<.12)){c=vec3(.80,.78,.74);hb=0.;pale=.6;} /* the hanging band of the upper floor */`,
floor:`float cl=step(-3.6,wp.x)*step(wp.x,24.8)*step(21.,wp.y)*step(wp.y,48.6)*step(wp.z,-1.)*step(-2.05,wp.z);
 if(cl>.5){vec2 g=wp.xy*7.5;vec2 ip=floor(g),f=fract(g);float d1=9.,d2=9.,iid=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y);vec2 q=vec2(hh(vec3(ip+o,1.)),hh(vec3(ip+o,2.)));float dd=length((o+q*.75-f)*vec2(1.,1.25));if(dd<d1){d2=d1;d1=dd;iid=hh(vec3(ip+o,3.));}else if(dd<d2)d2=dd;}
  float k=smoothstep(.02,.36,d2-d1);c=mix(vec3(.20,.165,.12),mix(vec3(.40,.36,.30),vec3(.27,.25,.225),iid)*(.8+.4*iid)*(.62+.38*smoothstep(.62,.1,d1)),k)*(.75+.5*fb(wp*2.));hb=k*.010*clamp(1.5-dst/7.,0.,1.);}
 else{vec2 g=wp.xy;float row=floor(g.y/.62);float wd=.9+.5*hh(vec3(row,2.,2.));float x=g.x/wd+hh(vec3(row,8.,2.))*4.;float id=hh(vec3(floor(x),row,6.));float e=min(min(fract(x),1.-fract(x))*wd,min(fract(g.y/.62),1.-fract(g.y/.62))*.62);float jn=mix(1.,smoothstep(.002,.012,e),clamp(1.4-dst/16.,0.,1.));c*=(.72+.5*fb(wp*1.4))*(.88+.22*id);c*=1.-.28*smoothstep(.56,.7,fb(wp*3.7+9.));c*=mix(.55,1.,jn);}`,
deck:`float hz=step(.7,abs(gn.z));vec2 g=abs(gn.z)>.7?wp.yx:pl(wp,gn).yx;float b=floor(g.x/.14);float e=min(fract(g.x/.14),1.-fract(g.x/.14))*.14;float id=hh(vec3(b,floor(g.y/2.4+hh(vec3(b,1.,1.))*3.),1.));c=board(g,b,id);c*=mix(1.,smoothstep(.0,.006,e)*.6+.4,hz*clamp(1.4-dst/11.,0.,1.));`,
beam:`c=wood(wp);`,
dark:`c=wood(wp);`,
barrel:`c*=.7+.6*ns(wp*vec3(9.,30.,30.));`,
tile:`vec2 g=abs(gn.x)>abs(gn.y)?wp.yz:wp.xz;float s=abs(sin(g.x*13.));c*=(.55+.6*s)*(.65+.7*ns(vec3(floor(g.x*4.14),floor(g.y*4.),1.)*7.7));`,
terrain:`float a=fb(vec3(wp.xy*.09,1.)),b=ns(vec3(wp.xy*1.7,2.)),d=ns(vec3(wp.xy*9.,4.));c=mix(vec3(.17,.155,.065),vec3(.33,.27,.14),smoothstep(.35,.62,a));c=mix(vec3(.075,.115,.018),c,smoothstep(28.,58.,length(wp.xy-vec2(-8.,42.))+14.*(a-.5)));c*=.55+.5*b+.45*d*clamp(1.5-dst/40.,0.,1.);float cerca=clamp(1.35-dst/16.,0.,1.);vec2 w1=wp.xy+.05*vec2(ns(wp*7.),ns(wp*7.+9.));float h1=ns(vec3(mat2(.8,.6,-.6,.8)*w1*vec2(16.,85.),1.)),h2=ns(vec3(mat2(.28,-.96,.96,.28)*w1*vec2(18.,95.),5.)),h3=ns(vec3(mat2(.9,-.43,.43,.9)*w1*vec2(30.,140.),8.));float hj=max(max(h1,h2),h3*.95);c*=mix(1.,.28+1.35*smoothstep(.35,.95,hj),cerca);c=mix(c,c*vec3(1.25,1.12,.8),cerca*smoothstep(.75,.95,h2));float sh=smoothstep(.52,.66,fb(vec3(wp.xy*.021+4.,1.)))*smoothstep(60.,130.,length(wp.xy-vec2(5.,40.)));c=mix(c,vec3(.045,.06,.025)*(.6+.9*ns(vec3(wp.xy*.35,3.))),sh);float gone;vec3 lights;vec3 turf_=data(wp.xy,.55,dst,time,false,lights,gone);float near_=smoothstep(120.,75.,length(wp.xy-vec2(5.,30.)))*smoothstep(.25,.5,1.-sh);c=mix(c,turf_*mix(1.,.6,min(gone,1.)),near_);shines=lights*near_*(1.-.85*min(gone,1.));float cut=smoothstep(.62,.38,abs(normalize(cross(dFdx(wp),dFdy(wp))).z));c=mix(c,vec3(.10,.075,.05)*(.5+.9*fb(wp*2.6))*(.75+.5*ns(wp*17.)),cut);shines*=1.-cut;`,
grass:`c*=.7+.6*ns(vec3(wp.xy*2.3,1.));float cerca=clamp(1.35-dst/16.,0.,1.);vec2 w1=wp.xy+.05*vec2(ns(wp*7.),ns(wp*7.+9.));float h1=ns(vec3(mat2(.8,.6,-.6,.8)*w1*vec2(16.,85.),1.)),h2=ns(vec3(mat2(.28,-.96,.96,.28)*w1*vec2(18.,95.),5.)),h3=ns(vec3(mat2(.9,-.43,.43,.9)*w1*vec2(30.,140.),8.));float hj=max(max(h1,h2),h3*.95);c*=mix(1.,.28+1.35*smoothstep(.35,.95,hj),cerca);c=mix(c,c*vec3(1.25,1.12,.8),cerca*smoothstep(.75,.95,h2));float gone;vec3 lights;vec3 turf_=data(wp.xy,.55,dst,time,false,lights,gone);float near_=1.;c=mix(c,turf_*mix(1.,.6,min(gone,1.)),near_);shines=lights*near_*(1.-.85*min(gone,1.));float cut=smoothstep(.62,.38,abs(normalize(cross(dFdx(wp),dFdy(wp))).z));c=mix(c,vec3(.10,.075,.05)*(.5+.9*fb(wp*2.6))*(.75+.5*ns(wp*17.)),cut);shines*=1.-cut;`,road:`c*=.7+.6*fb(vec3(wp.xy*1.2,1.));`,kalwall:`c*=.96;`,white:`c=wood(wp.yzx);`,
cloth:`c*=.9+.12*ns(wp*160.);`,canopy:`c*=.92+.1*ns(wp*150.);`};
Object.assign(PATTERN, {
  shaft: ``,
  // Brushed steel, and what the tractors are made of.
  inox: `c*=.90+.10*ns(vec3(wp.x*2.,wp.y*60.,(wp.z-wp.x*.62)*70.));`,
  tyre: `c*=.7+.6*ns(wp*30.);c=mix(c,vec3(.16,.125,.085),.45*smoothstep(.5,.8,fb(wp*5.)));`,
  rim: `c*=.86+.2*ns(wp*14.);`,
  iron: `c*=.8+.4*ns(wp*18.);`,
  paint: `c*=.94+.1*ns(wp*3.);`,
  // Turf: a stack of sheets, each keeping only the stems that reach its height.
  lawn: `float gone;c=data(wp.xy,up,dst,time,up>0.&&dst<34.,shines,gone);if(up<=0.){shines*=.25;}`,
  // Steel, but for the lower face, which is light: told apart by where it faces.
  lamp: `c*=.93+.1*ns(vec3(wp.xy*40.,wp.z*90.));`,
  // Hanging polycarbonate: clear when faced, milky where its waves turn away.
  film: `c*=.94+.10*ns(vec3(wp.x*1.3,wp.y*2.,wp.z*.35));`,
  node: `c*=.95+.08*ns(wp*20.);`,
  tank: `shiny=1.-smoothstep(.35,.7,gn.z);c=mix(c*.86,vec3(.80,.78,.76),1.-shiny);`,
  pipe: `float r=fb(wp*7.),s=ns(wp*vec3(60.,60.,60.)),v=ns(wp*vec3(9.,28.,28.));c*=.62+.55*r+.22*s;c*=1.-.25*smoothstep(.62,.8,v);`,
  spiral: `if(gn.z>.8){c=wood(wp.yzx);shiny=0.;}else{vec2 k=wp.x<5.?vec2(-5.2,53.7):vec2(13.4,59.2);float a=atan(wp.y-k.y,wp.x-k.x)*2.5465,e=min(fract(a),1.-fract(a))*.55,z=wp.z/1.22,f=min(fract(z),1.-fract(z))*1.22;c*=.9+.14*hh(vec3(floor(a),floor(z),2.));c*=mix(.45,1.,smoothstep(.002,.009,min(e,f)));}`,
  rail:`c=wood(wp);`,
  arch:`if(wp.z>1.32)c=wood(wp);else{float g1=ns(wp*vec3(26.,26.,6.));c*=.68+.6*g1;}`,
  ply:`vec2 q=abs(gn.x)>abs(gn.y)?wp.yz:wp.xz;q.y*=1.4;float g1=ns(vec3(q.x*3.,q.y*46.,1.)),g2=ns(vec3(q.x*.9,q.y*9.,4.));c=WOOD*(.74+.24*g1+.36*g2);`,
});
PATTERN.tile = `if(gn.z<.05){float b=floor(wp.y/.16),e=min(fract(wp.y/.16),1.-fract(wp.y/.16))*.16;c=board(wp.yx,b,hh(vec3(b,floor(wp.x/1.9+hh(vec3(b,2.,1.))*4.),3.)));c*=mix(.5,1.,smoothstep(0.,.006,e));}else{${PATTERN.tile}}`;
PATTERN.glow = PATTERN.lamp;
PATTERN.cask = `float a=atan(gn.y,gn.x),y=wp.z,q=atan(wp.y,wp.x)/6.28318*24.;float st=floor(q),fq=min(fract(q),1.-fract(q));float g1=ns(vec3(wp.xy*45.,y*6.+st));c=mix(vec3(.235,.105,.072),vec3(.33,.165,.115),hh(vec3(st,1.,2.)))*(.62+.55*g1);c*=mix(.45,1.,smoothstep(.0,.07,fq));float ay=abs(y);float hp=step(abs(ay-.435),.022)+step(abs(ay-.30),.017)+step(abs(ay-.13),.017);if(ay>.448&&abs(gn.z)>.8){c=mix(vec3(.27,.135,.092),vec3(.35,.19,.13),hh(vec3(floor(wp.x*13.),3.,1.)))*(.6+.55*ns(vec3(wp.x*60.,wp.y*6.,1.)));hp=0.;}if(hp>.5)c=vec3(.47,.34,.25)*(.8+.3*ns(wp*9.));`;

// Small things: books, jars, instruments. Each vertex says which of these it is.
export const INKS = [
  [0.6, 0.59, 0.57], [0.045, 0.043, 0.04], [0.56, 0.5, 0.4], [0.44, 0.18, 0.022], [0.2, 0.062, 0.01], [0.52, 0.33, 0.09], [0.42, 0.47, 0.46], [0.36, 0.25, 0.16], [0.03, 0.05, 0.075], [0.4, 0.29, 0.13], [0.62, 0.61, 0.58],
  [0.13, 0.042, 0.033], [0.045, 0.066, 0.05], [0.038, 0.05, 0.078], [0.25, 0.175, 0.085], [0.38, 0.325, 0.24], [0.12, 0.072, 0.047], [0.048, 0.044, 0.041], [0.125, 0.145, 0.15], [0.22, 0.108, 0.065],
];
PATTERN.thing = `int k=int(ink+.5);c=INKS[k];float amber=step(2.5,ink)*step(ink,5.5);c*=.86+.2*ns(wp*vec3(70.,70.,9.))+.1*ns(wp*11.);shines=c*amber*.16;`;

export const COLOUR = {
  thing: [0.5, 0.5, 0.5],
  terrain: [0.17, 0.17, 0.075], road: [0.36, 0.3, 0.22], earth: [0.25, 0.18, 0.12], grass: [0.075, 0.115, 0.018],
  kalwall: [0.8, 0.78, 0.75], glass: [0.8, 0.9, 0.9], steel: [0.06, 0.055, 0.05], beam: [0.5, 0.33, 0.21],
  deck: [0.46, 0.33, 0.235], dark: [0.19, 0.1, 0.055], white: [0.74, 0.72, 0.68], floor: [0.55, 0.47, 0.39],
  metal: [0.56, 0.53, 0.5], cloth: [0.82, 0.72, 0.55], canopy: [0.8, 0.71, 0.56], dais: [0.8, 0.71, 0.56], tile: [0.38, 0.13, 0.08],
  stone: [0.56, 0.465, 0.365], film: [0.88, 0.87, 0.85], shaft: [1, 1, 1], node: [0.82, 0.81, 0.78], tank: [0.42, 0.4, 0.38],
  lawn: [0.06, 0.1, 0.015], lamp: [0.34, 0.335, 0.325], glow: [0.34, 0.335, 0.325],
  pipe: [0.5, 0.43, 0.36], spiral: [0.27, 0.255, 0.24], rail: [0.56, 0.41, 0.27], inox: [0.62, 0.61, 0.59], tyre: [0.035, 0.034, 0.033], rim: [0.55, 0.54, 0.5], iron: [0.09, 0.088, 0.085], paint: [0.05, 0.16, 0.075],
  rubble: [0.56, 0.465, 0.365], drum: [0.5, 0.47, 0.43], cart: [0.06, 0.055, 0.05], chair: [0.055, 0.053, 0.051],
  ply: [0.7, 0.54, 0.37], arch: [0.29, 0.15, 0.095], cask: [0.4, 0.2, 0.1],
};

/** How many sheets make the turf, and how tall it is, in metres. */
// The turf is so many sheets, drawn from the top one down: what is covered is not worked out.
export const SHEETS = matchMedia("(pointer: coarse)").matches ? 8 : 14;
const BLADE = 0.055;

/** `packed`: the mesh's corner and size, if its vertices come compressed. */
export function material(name, { sun, lamp, time, packed }) {
  const blades = name === "lawn" && packed;
  const made = new THREE.MeshLambertMaterial({ color: new THREE.Color(...COLOUR[name]), side: THREE.DoubleSide });
  if (name === "shaft") Object.assign(made, { transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  if (name === "film") Object.assign(made, { transparent: true, depthWrite: false });
  // What is code behind a pane is still code: the fourth channel stays as it was.
  if (name === "glass") Object.assign(made, { transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const m = { sun },
    p = { m: name },
    metal = ["metal", "tank", "spiral", "lamp", "glow", "inox"].includes(name);
  made.onBeforeCompile = (s) => {
    s.uniforms.lamp = lamp;
    s.uniforms.time = time;
    if (packed) Object.assign(s.uniforms, { corner: { value: packed.corner }, size: { value: packed.size } });
    s.vertexShader =
      (packed ? "attribute float bent;attribute vec4 la,lb;uniform vec3 corner;uniform float size;" : "") +
      "varying vec3 vIr,wp,gn;" + (blades ? `varying float up;` : "") + (name === "thing" ? "varying float ink;" : "") + "\n" +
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
            "gn=objectNormal;" +
            (name === "thing" ? (packed ? "ink=la.w*255.;" : "ink=0.;") : "") +
            (blades ? `up=1.-float(gl_InstanceID)/${SHEETS}.;transformed.z+=up*${BLADE}/size;` : ""),
        );
    s.fragmentShader='varying vec3 vIr,wp,gn;'+(name==='lawn'?(blades?'varying float up;':'const float up=.4;'):name==='thing'?`varying float ink;const vec3 INKS[${INKS.length}]=vec3[${INKS.length}](${INKS.map((q)=>`vec3(${q.map((v)=>v.toFixed(4))})`)});`:'')+'uniform float lamp,time;vec3 shines=vec3(0.);float hb=0.,bs=1.,shiny=1.,pale=0.;\n'+NOISE+s.fragmentShader.replace('#include <shadowmap_pars_fragment>',SHADE).replace('#include <color_fragment>',`vec3 c=diffuseColor.rgb;float dst=length(vViewPosition);hb=0.;{${PATTERN[name]||''}}diffuseColor.rgb=c;`)
    .replace('#include <opaque_fragment>',name==='film'?`{float nv=abs(dot(normalize(normal),normalize(vViewPosition)));float turn=pow(1.-nv,2.2);diffuseColor.a=.10+.50*turn;outgoingLight=mix(outgoingLight,vec3(dot(outgoingLight,vec3(.33))),.5)*vec3(1.42,1.40,1.40)*(1.+.7*turn);}\n#include <opaque_fragment>`:name==='shaft'?`{float nv=abs(dot(normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))),normalize(vViewPosition)));outgoingLight=vec3(1.,.93,.80)*.055*nv*nv*smoothstep(1.5,9.,wp.z)*(.75+.5*ns(vec3(wp.xy*1.4,wp.z*.4)));}\n#include <opaque_fragment>`:name==='glow'||name==='lamp'?`outgoingLight=mix(outgoingLight,vec3(1.,.53,.20)*1.2,smoothstep(.45,.52,-gn.z));\n#include <opaque_fragment>`:name==='thing'?`outgoingLight+=shines*(.35+outgoingLight);\n#include <opaque_fragment>`:['lawn','grass','terrain'].includes(name)?`outgoingLight=outgoingLight*.8+shines*shines*1.5+shines*.35;\n#include <opaque_fragment>`:'#include <opaque_fragment>')
    .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
${['stone','floor'].includes(p.m)?`{vec3 P=-vViewPosition,sx=dFdx(P),sy=dFdy(P),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);float hx=dFdx(hb),hy=dFdy(hb),st=max(length(sx),length(sy))*.9;hx=clamp(hx,-st,st)*step(abs(hx),st*3.);hy=clamp(hy,-st,st)*step(abs(hy),st*3.);vec3 gd=sign(dt)*(hx*r1+hy*r2);vec3 nn=normalize(abs(dt)*normal-gd);bs=clamp(1.+1.5*(dot(nn,normalize(mix(normal,(viewMatrix*vec4(-.3,.8,.5,0.)).xyz,.45)))-dot(normal,normalize(mix(normal,(viewMatrix*vec4(-.3,.8,.5,0.)).xyz,.45)))),.45,1.5);normal=nn;}`:''}`)
  .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>\nvec3 ir0=max(vIr,vec3(0.));vec3 irr=ir0*max(1.,.32/sqrt(dot(ir0,vec3(.3,.59,.11))+.004));{vec3 lv=vViewPosition+vec3(.5,.9,.4);float l2=dot(lv,lv);float nl=l2>1e-6?dot(lv/sqrt(l2),normal):1.;irr+=lamp*vec3(1.,.77,.52)*(.25+.75*max(nl,0.))/(1.+l2*.075);}\nirr=mix(irr,vec3(dot(irr,vec3(.3,.59,.11)))*vec3(1.09,1.02,.93),pale);${metal?'irr=mix(irr,vec3(dot(irr,vec3(.33))),.55);':p.m=='white'?'irr*=.7;':''}${p.m=='kalwall'?'irr+=vec3(.95,.90,.80)*.17;':''}reflectedLight.indirectDiffuse+=irr*bs*diffuseColor.rgb${p.m=='kalwall'?'*1.5':''};${metal?`{vec3 rv=reflect(-normalize(vViewPosition),normal);vec3 rw=(vec4(rv,0.)*viewMatrix).xyz;float an=atan(rw.z,rw.x);float gr=ns(vec3(wp.xy*140.,wp.z*1.5));float bnd=.26+1.9*pow(.5+.5*sin(an*2.+.9),5.)+.5*max(rw.y,0.)+.9*pow(max(-rw.x,0.),6.);bnd*=.86+.28*gr;reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,irr*vec3(1.,.985,.96)*bnd*1.15${name==='spiral'||name==='lamp'?'*diffuseColor.rgb*1.9':name==='tank'?'*diffuseColor.rgb*2.4':''},.62*shiny);}`:''}${p.m=='kalwall'||p.m=='canopy'?`{vec3 gw=normalize(gn);float back=max(dot(gw,vec3(${m.sun.join(',')})),0.);if(!gl_FrontFacing)back=max(-dot(gw,vec3(${m.sun.join(',')}))*-1.,0.);reflectedLight.indirectDiffuse+=vec3(1.,.9,.74)*${p.m=='canopy'?'.10':'.16'}*back;}`:''}`);
  };
  made.customProgramCacheKey = () => name + !!packed;
  return made;
}

/**
 * What is indoors as it is seen from outdoors: something for the code to run
 * over. It leaves a hole in the fourth channel, and by it the reading knows.
 */
export function skin(home) {
  return new THREE.ShaderMaterial({
    uniforms: { home },
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 4,
    vertexShader: "varying vec3 wp;void main(){vec4 p=modelMatrix*vec4(position,1.);wp=vec3(p.x,-p.z,p.y);gl_Position=projectionMatrix*viewMatrix*p;}",
    fragmentShader: `uniform vec4 home;varying vec3 wp;${NOISE}
      void main(){if(wp.x>home.x&&wp.y>home.y&&wp.x<home.z&&wp.y<home.w)discard;vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));float id,e=ash(pl(wp,n),id);
        float l=(.10+.34*abs(n.x)+.20*abs(n.y)+.08*id)*(.6+.8*fb(wp*2.))*smoothstep(-.01,.05,e);gl_FragColor=vec4(vec3(l),0.);}`,
  });
}

/**
 * Trees and bushes as points that breathe: the same greens as the grass, its same
 * code and the same line of light. `unit`: pixels to a point.
 */
// `room`, for what grows in one: it comes out as the code goes over it. A flower's seed is from 60000 on.
export function grove({ sun, time, unit, share, room = null }) {
  return new THREE.ShaderMaterial({
    uniforms: { sun: { value: sun }, time, unit, ...room },
    vertexShader: `
      attribute float seed;${room ? "uniform vec3 from;uniform float front,foot;" : ""}
      uniform float time, unit;
      varying vec3 tint;
      varying float bark;
      ${NOISE.slice(0, NOISE.indexOf("vec3 data("))}
      float h(float n){return fract(sin(n*127.1)*43758.5453);}
      void main(){
        float w=floor(seed+.5),wood=mod(w,2.),r1=h(w*.013),r2=h(w*.029+3.);
        vec4 p=modelMatrix*vec4(position,1.);
        vec2 g=vec2(p.x,-p.z);
        // Leaves stir with the air; now and then one of them lets go, falls and goes out.
        float loose=(1.-wood)*step(.985,r1),fall=fract(r2+time*(.05+.05*r2));
        p.xyz+=(1.-wood)*.05*sin(time*vec3(.8,1.1,.7)+p.zxy*.9+r1*6.)*(.4+r2);
        p.y-=loose*fall*3.2;p.x+=loose*fall*.7*sin(fall*9.+r1*40.);
        vec4 v=viewMatrix*p;gl_Position=projectionMatrix*v;
        float far=-v.z;
        gl_PointSize=clamp(unit*(wood>.5?17.:27.)*(.5+.9*r2)*float(${share})/far,1.4*unit,${room ? "3.4" : "6."}*unit);
        // As in the grass: greens that turn to cyan here and there, some that beat, and the scanner that goes by.
        vec3 green=mix(vec3(.05,.42,.10),vec3(.30,.95,.26),r1),cyan=mix(vec3(.04,.36,.62),vec3(.45,.95,1.),r2);
        vec3 lit=mix(green,cyan,smoothstep(.45,.75,ns(vec3(g*.35+time*.03,2.))*.75+.35*step(.80,r1)));
        float beat=h(w*.017+floor(time*(1.2+3.*r1)+r2*9.));
        float way=(g.x*.38+g.y*.92)/11.-time*.085+.10*ns(vec3(g*.5,1.)),scan=exp(-fract(-way)*9.)+.8*exp(-fract(way)*160.);
        vec3 s=lit*(.13+.22*r2*r2+.55*step(.86,beat)*r2+.95*scan*(.3+r2));
        vec3 leaf=mix(vec3(.010,.055,.018),vec3(.035,.17,.045),r1)+s*s*1.5+s*.35;
        vec3 stem=mix(vec3(.10,.075,.045),vec3(.26,.19,.11),r2)*(1.+1.2*scan);
        tint=mix(leaf,stem,wood);tint*=(1.-loose*fall*fall)*(1.-1.9*min(fract(seed),.49));bark=wood;
        ${room ? `if(w>59999.){tint=mix(vec3(.20,.045,.24),vec3(.62,.24,.66),r2)*(.8+.9*scan);}
        else tint*=mix(.22,.8,smoothstep(0.,1.1,p.y-foot));` : ""}
        if(far<.5${room ? "||distance(p.xyz,from)>front" : ""})gl_Position=vec4(2.,2.,2.,1.);
      }`,
    // Leaves are small squares, as the grass is written; the wood, round.
    fragmentShader: "varying vec3 tint;varying float bark;void main(){float r=length(gl_PointCoord-.5)*2.;if(bark>.5&&r>.92)discard;gl_FragColor=vec4(tint,1.);}",
  });
}
