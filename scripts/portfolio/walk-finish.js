/**
 * The materials of a room that was modelled again piece by piece. Drawn by code
 * too, but each piece knows itself: the grain runs along the beam, the joint falls
 * where the stone ends and no two are alike. The light of the room comes in an
 * image, and what shines reflects the room itself, looked at once from its middle.
 */
import * as THREE from "../../vendor/three/build/three.module.min.js";
import { COLOUR, INKS, NOISE, SHADE } from "./walk-materials.js";

/** The noise all the grain is made of, reckoned once: beside each dot, the one of the next layer. */
const SPAN = 256;
const dots = (() => {
  const v = new Uint8Array(SPAN * SPAN), d = new Uint8Array(SPAN * SPAN * 4);
  let a = 7;
  for (let i = 0; i < v.length; i++) v[i] = (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) >>> 24;
  for (let y = 0; y < SPAN; y++)
    for (let x = 0; x < SPAN; x++) {
      d[(y * SPAN + x) * 4] = v[y * SPAN + x];
      d[(y * SPAN + x) * 4 + 1] = v[((y + 17) % SPAN) * SPAN + ((x + 37) % SPAN)];
    }
  const t = new THREE.DataTexture(d, SPAN, SPAN);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return { value: t };
})();

const KIT = /* glsl */ `
uniform sampler2D dots;
// ns() is worked out, for what one sees in relief from close by; nt() is looked up, for all the rest.
float nt(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);vec2 v=textureLod(dots,(i.xy+vec2(37.,17.)*mod(i.z,256.)+f.xy+.5)/256.,0.).rg;return mix(v.x,v.y,f.z);}
// The winery is paler than the rest, as in its pictures.
float winery(){return step(-36.,wp.x)*step(wp.x,-9.4)*step(47.,wp.y)*step(wp.y,59.7);}
// Fine drawing goes out before it is finer than a pixel. k: how many per metre.
float fine(float k){return smoothstep(.62,.22,px*k);}
// The finest noise is only reckoned where it can be seen, and never on a phone.
float grit(vec3 p,float k){
#ifdef PHONE
 return 0.;
#else
 float f=fine(k);return f>0.?nt(p)*f:0.;
#endif
}
// Broad patches: two sizes of them are enough.
float fc(vec3 p){return .62*nt(p)+.38*nt(p*2.7+5.);}
float fr(vec3 p){return .62*ns(p)+.38*nt(p*2.7+5.);}
float fleck(vec3 p,float k){
#ifdef PHONE
 return .5;
#else
 float f=fine(k);return f>0.?mix(.5,nt(p),f):.5;
#endif
}
// Wood as it grows: rings around a heart, fibres along it and the odd knot.
vec3 grain(vec3 q,float id,float ring){
 float k=floor(q.x/.9),there=step(.62,hh(vec3(k,id*37.,3.))),a=6.283*hh(vec3(k,id*37.,5.));vec2 dir=vec2(cos(a),sin(a));
 vec2 p=vec2(q.x-(k+.25+.5*hh(vec3(k,id*37.,7.)))*.9,dot(q.yz,vec2(-dir.y,dir.x)));float kd=length(p*vec2(.55,1.))+9.*step(dot(q.yz,dir),0.)+9.*(1.-there);
 float r=length(q.yz)+.016*nt(vec3(q.x*.8,q.yz*5.)+id*31.)+.004*nt(vec3(q.x*3.,q.yz*24.))+.016*exp(-kd*55.);
 float f=fract(r*ring),late=smoothstep(.25,.9,f)*(1.-smoothstep(.93,1.,f));
 float broad=nt(vec3(q.x*.7,q.yz*13.)+id*17.),fib=fleck(vec3(q.x*11.,q.yz*330.),330.),fib2=fleck(vec3(q.x*2.6,q.yz*80.),80.);
 vec3 w=WOOD*mix(vec3(1.10,1.07,1.03),vec3(.80,.70,.58),mix(.42,late,fine(ring*1.4))*.62);
 w*=(.82+.30*id)*(.86+.24*broad)*(.86+.18*fib2+.12*fib);
 float knot=smoothstep(.013,.006,kd);w=mix(w,vec3(.20,.105,.052)*(.8+.5*fib2),knot*.8);w*=1.-.28*smoothstep(.030,.012,kd)*(1.-knot);
 hb=-(.00022*late*fine(ring*1.4)+.00020*fib*fine(330.));return w;}
`;

/* Each one says its colour `c`, its relief `hb` in metres, how blurred what it
   reflects is `rough`, how much it reflects when faced `f0`, and `sheen`, how much of it all. */
const PATTERN = {
  stone: `vec3 I=inn;float H=high,id=who,near_=clamp(1.5-dst/7.,0.,1.);if(inn.z<-.5){ // bent: its courses run along the curve
     float r=floor(inn.y/.37),k=hh(vec3(r,who,1.)),w=.58+.34*k,x=inn.x+40.+3.*k,s=floor(x/w);I=vec3(x-s*w,inn.y-r*.37,w);if(inn.z<-1.5){s=0.;I.xz=vec2(inn.x+4.,8.);}H=.37;id=hh(vec3(r,s,who));}vec3 a=mix(vec3(.70,.625,.535),vec3(.665,.555,.425),smoothstep(.55,1.,id));float afar=.5*smoothstep(8.,34.,dst);a=mix(a,vec3(.60,.575,.55),smoothstep(.72,1.,fract(id*7.31))*(1.-afar)); // from afar a wall is one, and not a chequerboard
   float big=fc(wp*.42+3.),mid=near_>0.?fr(wp*3.1+id*19.):fc(wp*3.1+id*19.),tiny=nt(wp*27.),dust=fleck(wp*160.,160.);
   a*=mix(.77+.42*fract(id*3.7),.98,afar);a*=mix(.66+.68*mid,1.,afar);a*=.82+.36*big;a*=.86+.16*tiny+.14*dust;
   float jn=1.,e=1.;
   if(H>0.){vec2 sz=vec2(I.z,H),q=I.xy+vec2(nt(wp*8.)-.5,mid-.5)*vec2(.011,.018)+(vec2(tiny,1.-tiny)-.5)*.007;vec2 d=min(q,sz-q);float r=.010+.030*fract(id*5.3);e=min(r-length(max(r-d,0.)),min(d.x,d.y));
     float w=max(.0030,px*.6);jn=smoothstep(w*.55,w*1.5,e);
     float worn=e<.03?smoothstep(.030,.004,e)*smoothstep(.35,.7,nt(wp*11.+id*7.)):0.;a*=1.+.10*worn;
     float t=(fract(id*11.)-.5)*1.1+.75;vec2 u=mat2(cos(t),-sin(t),sin(t),cos(t))*I.xy;float tool=grit(vec3(u.x*105.,u.y*7.,id*50.),105.)*smoothstep(.25,.6,fract(id*17.));
     a*=1.-.07*tool;hb-=tool*.0011;
     hb+=.0075*smoothstep(0.,.013,e)*fine(95.)+.004*smoothstep(0.,.05,e)*near_-.004*worn;}
   float pit=fine(90.);if(pit>0.)pit*=smoothstep(.60,.80,nt(wp*vec3(47.,47.,70.)+id*9.)*.62+fleck(wp*131.+id*5.,131.)*.38)*smoothstep(.45,.85,nt(wp*4.+id*23.));a*=1.-.34*pit;hb-=pit*.0024;
   hb+=mid*.011+tiny*.0019+grit(wp*82.,120.)*.0008+dust*.0005*fine(120.);
   vec3 lime=vec3(.63,.585,.52)*(.72+.35*mid);c=mix(lime*.60,a,jn);
   // Water comes up from the ground and leaves its line; and runs down here and there.
   float up=wp.z-lo.z;if(up<2.2)up+=.9*(fc(vec3(wp.xy*.7,wp.z*.4))-.5)+.25*(mid-.5);float damp=smoothstep(1.35,.1,up);c=mix(c,c*vec3(.56,.54,.49),damp*.8);c*=1.+.16*smoothstep(.20,.0,abs(up-1.35))*tiny;
   float run=smoothstep(.60,.80,nt(vec3(wp.xy*2.3,wp.z*.22)))*smoothstep(.35,.7,big);c*=1.-.24*run;
   float wn=winery();c=mix(vec3(dot(c,vec3(.33))),c,mix(1.,.62,wn))*mix(vec3(1.10,1.04,.94),vec3(1.21,1.16,1.12),wn);pale=.62*wn;hb*=near_;rough=.86-.25*damp;f0=.035;sheen=.35+.5*damp;`,
  // Roughly squared stones in lime, in long uneven courses.
  rubble: `float run_=dot(wp.xy,normalize(vec2(-gn.y,gn.x)+1e-4)),v_=(wp.z+.05*(nt(vec3(wp.xy*.9,wp.z*1.3))-.5)+.03*(nt(wp*3.1)-.5))/.235,r=floor(v_),w_=.42+.50*hh(vec3(r,3.,1.)),u_=run_/w_+9.*hh(vec3(r,5.,2.))+.10*(nt(wp*4.3)-.5),s=floor(u_);
   float l_=.44*(hh(vec3(s,r,4.))-.5),r_=.44*(hh(vec3(s+1.,r,4.))-.5),fu=u_-s;if(fu<l_){s-=1.;fu+=1.;r_=l_;l_=.44*(hh(vec3(s,r,4.))-.5);}else if(fu>1.+r_){s+=1.;fu-=1.;l_=r_;r_=.44*(hh(vec3(s+1.,r,4.))-.5);}
   float id=hh(vec3(s,r,7.)),mid=fr(wp*6.1+id*19.),tiny=nt(wp*31.),big=fc(wp*.6+3.),dust=fleck(wp*160.,160.);
   vec2 dd_=vec2(min(fu-l_,1.+r_-fu)*w_,min(v_-r,1.-v_+r)*.235);float rr=.018+.030*fract(id*5.3),e=(min(rr-length(max(rr-dd_,0.)),min(dd_.x,dd_.y))+(tiny-.5)*.007)/.085,on=smoothstep(.10,.24,e);
   vec3 a=mix(vec3(.66,.585,.49),vec3(.62,.50,.37),smoothstep(.5,1.,id));a=mix(a,vec3(.56,.545,.52),smoothstep(.7,1.,fract(id*7.31)));a*=.62+.46*fract(id*3.7);a*=.62+.70*mid;a*=.88+.14*tiny+.12*dust;
   vec3 lime=vec3(.62,.575,.51)*(.74+.30*nt(wp*9.)+.12*tiny)*(.86+.2*big);c=mix(lime,a,on);c*=1.-.22*smoothstep(.17,.09,e)*smoothstep(.02,.09,e);
   float near_=clamp(1.5-dst/8.,0.,1.);hb=(on*(.006+.014*smoothstep(.15,.75,e)*(.4+.6*id))+mid*.012*on+tiny*.0028+dust*.0006*fine(120.))*near_;
   float up=wp.z-lo.z;if(up<2.)up+=.9*(fc(vec3(wp.xy*.7,wp.z*.4))-.5);float damp=smoothstep(1.1,.1,up);c=mix(c,c*vec3(.60,.58,.53),damp*.7);
   c*=vec3(1.14,1.07,.97);rough=.88;f0=.03;sheen=.35;`,
  // A shaft of one stone, greyer than the rest: the rain has drawn it downwards.
  drum: `float v=nt(vec3(wp.xy*34.,wp.z*1.7+who)),w=nt(vec3(wp.xy*90.,wp.z*3.1+who)),mid=fr(wp*4.3+who*9.),tiny=nt(wp*29.),dust=fleck(wp*150.,150.);c=mix(vec3(.54,.515,.475),vec3(.68,.625,.55),mid)*(.66+.34*v+.18*w)*(.84+.14*tiny+.12*dust);
   float crack=smoothstep(.70,.80,nt(vec3(wp.xy*17.,wp.z*.9+who*5.)))*smoothstep(.45,.7,w);c*=1.-.30*crack;float near_=clamp(1.5-dst/6.,0.,1.);hb=(v*.0022+mid*.005-crack*.003+tiny*.0012)*near_;c*=vec3(1.05,1.02,.97);rough=.62;f0=.04;sheen=.6;`,
  // The red stone of the barrel room, up to the springing, and its wood above it.
  arch: `if(high>0.||wp.z<1.32){float id=who,mid=fr(wp*3.1+id*19.),tiny=nt(wp*27.),dust=fleck(wp*160.,160.);c*=(.60+.62*mid)*(.80+.36*fract(id*3.7))*(.88+.14*tiny+.12*dust);float near_=clamp(1.5-dst/7.,0.,1.),jn=1.;
     if(high>0.){vec2 sz=vec2(inn.z,high),q=inn.xy+(vec2(tiny,1.-tiny)-.5)*.007;vec2 d=min(q,sz-q);float r=.014,e=min(r-length(max(r-d,0.)),min(d.x,d.y));jn=smoothstep(.002,max(.007,px*1.5),e);hb+=.006*smoothstep(0.,.013,e);}
     c*=mix(.55,1.,jn);hb+=mid*.009+tiny*.0018+dust*.0005;hb*=near_;rough=.72;f0=.04;sheen=.6;}else{c=grain(inn,who,170.);rough=.46;sheen=.75;}`,
  tile: `if(gn.z<.05){float b=floor(wp.y/.16),e=min(fract(wp.y/.16),1.-fract(wp.y/.16))*.16,i=hh(vec3(b,floor(wp.x/1.9+hh(vec3(b,2.,1.))*4.),3.));c=grain(vec3(wp.x+9.*i,wp.y-(b+.5)*.16+.05*i,.05+.06*i),i,120.);c*=mix(.5,1.,smoothstep(0.,max(.003,px),e));}else{vec2 g=abs(gn.x)>abs(gn.y)?wp.yz:wp.xz;float s=abs(sin(g.x*13.)),i=hh(vec3(floor(g.x*4.14),floor(g.y*4.),1.));c*=(.55+.6*s)*(.66+.5*i)*(.72+.5*fc(wp*5.+i*9.))*(.9+.2*fleck(wp*120.,120.));hb=(s*.03+.006*i)*clamp(1.5-dst/20.,0.,1.);}rough=.8;f0=.03;sheen=.4;`,
  cloth: `vec2 g=pl(wp,gn);float w=fine(900.)*.5*(sin(g.x*5600.)*sin(g.y*5600.));c*=.88+.10*nt(wp*9.)+.06*fleck(wp*160.,160.)+.05*w;rough=.95;f0=.02;sheen=.15;`,
  dark: `c=grain(inn,who,170.)*vec3(.84,.79,.74);rough=.46;f0=.04;sheen=.7;`,
  white: `c=grain(inn,who,150.);rough=.46;f0=.04;sheen=.7;`,
  inox: `float t=grit(vec3(wp.x*2.,wp.y*60.,wp.z*420.),420.);c=vec3(.80,.79,.77)*(.95+.06*nt(wp*5.))*(1.-.05*t);rough=.30;f0=.62;metal=.55;pale=.9;`,
  metal: `c=vec3(.72,.70,.67)*(.93+.09*nt(wp*7.));rough=.36;f0=.55;metal=.5;pale=.8;`,
  lamp: `c=vec3(.66,.65,.63)*(.94+.08*nt(wp*9.));rough=.30;f0=.55;metal=.5*step(gn.z,.45);pale=.8;`,
  spiral: `if(gn.z>.8){float b=floor(length(inn.xy)*7.);c=grain(vec3(wp.x+b,wp.y,.06),hh(vec3(b,2.,3.)),120.);rough=.42;f0=.04;}else{vec2 k=wp.x<5.?vec2(-5.2,53.7):vec2(13.4,59.2);float a=atan(wp.y-k.y,wp.x-k.x)*2.5465,e=min(fract(a),1.-fract(a))*.55,z=wp.z/1.22,f=min(fract(z),1.-fract(z))*1.22;c=vec3(.50,.48,.455)*(.92+.12*hh(vec3(floor(a),floor(z),2.)));c*=mix(.5,1.,smoothstep(.001,max(.004,px),min(e,f)));hb=.001*smoothstep(0.,.006,min(e,f));rough=.34;f0=.5;metal=.45;pale=.7;}`,
  iron: `c*=.75+.5*fc(wp*14.);rough=.55;f0=.08;`,
  tyre: `c*=.7+.6*nt(wp*30.);c=mix(c,vec3(.16,.125,.085),.45*smoothstep(.5,.8,fc(wp*5.)));rough=.85;sheen=.3;`,
  rim: `c*=.86+.2*nt(wp*14.);rough=.4;f0=.2;`,
  paint: `c*=.94+.1*nt(wp*3.);rough=.30;f0=.06;`,
  thing: `int k=int(who*255.+.5);c=INKS[k];if(high>0.){vec3 s=texture2D(cover,vec2(inn.x,1.-inn.y)).rgb;c=vec3(.02);glows=s*s*1.15;}else{float amber=step(2.5,float(k))*step(float(k),5.5);c*=.90+.12*nt(wp*vec3(70.,70.,9.))+.06*nt(wp*11.);glows=c*amber*.16;bool hard=k==0||k==6||k==8||k==9;rough=hard?.28:.6;f0=k==0||k==9?.45:.045;metal=k==0||k==9?.4:0.;}`,
  floor: `float id=who;if(wp.x>-3.6&&wp.x<24.8&&wp.y>21.&&wp.y<48.6&&wp.z<-1.&&wp.z>-2.05){ // the pebbles of the cloister
    vec2 g=wp.xy*7.5,ip=floor(g),f=fract(g);float d1=9.,d2=9.,k=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y),q=vec2(hh(vec3(ip+o,1.)),hh(vec3(ip+o,2.)));float m=length((o+q*.75-f)*vec2(1.,1.25));if(m<d1){d2=d1;d1=m;k=hh(vec3(ip+o,3.));}else if(m<d2)d2=m;}
    float t=smoothstep(.02,.36,d2-d1),mid=fr(wp*7.+k*9.),dust=fleck(wp*130.,130.);c=mix(vec3(.20,.165,.12)*(.7+.5*nt(wp*40.)),mix(vec3(.42,.38,.32),vec3(.28,.26,.235),k)*(.78+.45*k)*(.62+.38*smoothstep(.62,.1,d1))*(.7+.5*mid)*(.92+.16*dust),t)*(.78+.42*fc(wp*2.));hb=(t*.012+mid*.002)*clamp(1.5-dst/8.,0.,1.);rough=.62;f0=.04;sheen=.6;}else{float big=fc(wp*.8),mid=fr(wp*3.3+id*21.),tiny=nt(wp*34.);pale=.55*winery();c=vec3(.73,.655,.575)*(.80+.28*id)*(.66+.62*mid)*(.86+.24*big)*(.93+.14*mix(.5,tiny,fine(34.))*1.);c=mix(c,c*vec3(1.02,.95,.86),fract(id*9.1));
   float e=1.,jn=1.;if(high>0.){vec2 sz=vec2(inn.z,high),q=inn.xy+(vec2(tiny,nt(wp*34.+5.))-.5)*.002;vec2 d=min(q,sz-q);float r=.006;e=min(r-length(max(r-d,0.)),min(d.x,d.y));float w=max(.0022,px*.7);jn=smoothstep(w*.5,w*1.5,e);hb+=.0022*smoothstep(0.,.006,e);}
   float pit=fine(97.);if(pit>0.)pit*=smoothstep(.62,.80,nt(wp*vec3(31.,31.,20.)+id*9.)*.6+fleck(wp*97.+id*5.,97.)*.4)*smoothstep(.4,.8,nt(wp*3.+id*13.));c*=1.-.28*pit;hb-=pit*.0012;
   float wear=smoothstep(.40,.66,fc(wp*1.3+7.));c*=mix(.46,1.,jn);c*=.94+.10*wear;hb+=tiny*.0003+mid*.0012;hb*=clamp(1.6-dst/6.,0.,1.);
   rough=mix(.52,.30,wear)+.12*mid+.25*pit+.3*(1.-jn);f0=.045;sheen=.9;}`,
  beam: `c=grain(inn,who,170.);rough=.46;f0=.04;sheen=.75;`,
  ply: `if(high>0.){float b=floor(inn.y/.61),i=hh(vec3(b,who*91.,2.));float y=(fract(inn.y/.61)-.5)*.61;c=grain(vec3(inn.x+7.*i,y+.16*(i-.5),.055+.05*i),mix(who,i,.35),62.);float e=min(fract(inn.y/.61),1.-fract(inn.y/.61))*.61;c*=mix(.72,1.,smoothstep(.0,max(.0016,px),e));}else c=grain(inn,who,170.);rough=.42;f0=.04;sheen=.8;`,
  deck: `float hz=step(.7,abs(gn.z));vec2 g=abs(gn.z)>.7?wp.yx:pl(wp,gn).yx;float b=floor(g.x/.14),id=hh(vec3(b,floor(g.y/2.4+hh(vec3(b,1.,1.))*3.),1.)),e=min(fract(g.x/.14),1.-fract(g.x/.14))*.14;c=grain(vec3(g.y+9.*id,g.x-(b+.5)*.14+.05*id,.05+.06*id),id,120.);c*=mix(1.,smoothstep(0.,max(.003,px),e)*.55+.45,hz);rough=.4;f0=.04;sheen=.8;`,
  // The office chairs, black: the cushions woven, the rest smooth.
  chair: `float woven=step(.40,inn.z)*step(inn.z,1.2)*fine(420.);c*=.85+.3*nt(wp*30.)+woven*.35*(sin(inn.x*2600.)*sin((inn.y+inn.z)*2600.));rough=mix(.42,.8,step(.40,inn.z));f0=.05;sheen=.7;`,
  steel: `c*=.9+.2*nt(wp*40.);rough=.38;f0=.10;`,
  node: `c*=.94+.08*nt(wp*24.);c*=1.-.05*grit(wp*240.,240.);rough=.36;f0=.05;`,
  // Satin steel, wound around: a seam up its side and two around it.
  tank: `float lid=smoothstep(.6,.9,abs(gn.z)),turn=grit(vec3(wp.xy*1.7,inn.y*520.+who*9.),520.),slow=nt(vec3(wp.xy*1.4,inn.y*4.+who*9.));float s=min(abs(inn.y+1.33),abs(inn.y+.33)),v=abs(inn.x-1.1);float seam=lid>.5?9.:min(s,v);
   pale=1.;c=mix(vec3(.82,.775,.72),vec3(.89,.87,.84),lid)*(.96+.06*slow)*(1.-.05*turn);c*=mix(.80,1.,smoothstep(.0015,.0045,seam));hb=.0012*smoothstep(.010,.0,seam)+.00004*turn;rough=.27+.08*slow+.10*lid;f0=mix(.68,.34,lid);metal=mix(.60,.22,lid);`,
  pipe: `float lay=nt(vec3(wp.xy*2.2,0.)+vec3(0.,0.,inn.y*17.+who*9.)+1.6*nt(wp*4.)),r=fc(wp*8.),side_=step(abs(gn.z),.9)+step(.9,abs(gn.x)),hole=min(side_,1.)*smoothstep(.72,.95,grit(vec3(inn.y*210.,inn.x*60.,3.),210.))*smoothstep(.40,.8,lay);pale=.6;float old=smoothstep(.45,.75,fc(wp*3.+who));c=mix(vec3(.60,.545,.49),vec3(.47,.415,.36),lay)*(.70+.5*r)*(1.-.22*old);c*=1.-.32*hole;hb=-.0009*hole+.0005*r;rough=.55;f0=.04;sheen=.6;`,
  kalwall: `c*=(.95+.04*nt(wp*vec3(30.,30.,2.)))*mix(.80,1.,in_);rough=.34;f0=.05;`,
  canopy: `c*=.92+.1*fleck(wp*150.,150.);rough=.8;f0=.03;sheen=.4;`,
  dais: `c*=.86+.10*nt(wp*3.)+.08*fleck(wp*150.,150.);rough=.8;f0=.03;sheen=.4;`,
  rail: `c=grain(inn,who,210.);rough=.32;f0=.045;`,
};
PATTERN.glow = PATTERN.lamp;
PATTERN.cart = PATTERN.steel;

/** What turns its back on the sun has no need to ask whether something shades it. */
const SUNLIT = THREE.ShaderChunk.lights_fragment_begin.replace("receiveShadow ) ? getShadow( directionalShadowMap", "receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) ? getShadow( directionalShadowMap");

/** Seen from nowhere, until the room has been looked at. */
export const nothing = new THREE.CubeTexture(Array.from({ length: 6 }, () => new ImageData(1, 1)));
nothing.needsUpdate = true;

/**
 * `packed`: the mesh's corner and size. `room`: what all the pieces of a room share:
 * light and power, the image with its light and how strong it is; mirror and shine,
 * the room as seen from `probe`, `cover`, what the screens show, and the box `lo`–`hi` it is thrown on.
 */
/** What is seen through: the wavy front, and the awnings. How much, facing it from outdoors and from within. */
/** 1 for whoever is indoors, where those sheets glow; from outdoors one sees through them. */
export const indoors = { value: 0 };
export const SHEER = new Set(["kalwall", "canopy", "cloth"]);
export function dress(name, { sun, lamp, time, packed, room, phone, cover }) {
  const made = new THREE.MeshLambertMaterial({ color: new THREE.Color(...COLOUR[name]), side: THREE.DoubleSide });
  const thin = SHEER.has(name),
    lone = name === "chair" || name === "cart"; // drawn many times from one: it brings the light there is around each
  // Two places can share a sheet, and a sheet has two sides: each dot is veiled once.
  if (thin) Object.assign(made, { transparent: true, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
  made.name = name;
  if (phone) made.defines = { PHONE: 1 };
  made.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { in_: indoors }, room, { lamp, time, corner: { value: packed.corner }, size: { value: packed.size }, sol: { value: new THREE.Vector3(...sun) }, cover, dots });
    s.vertexShader =
      `attribute float bent;attribute vec2 map,turn;attribute vec3 inner;attribute float tall;uniform vec3 corner;uniform float size;
varying vec3 wp,gn,inn;varying vec2 at;varying float high;flat varying float who;\n${lone ? "attribute vec3 tone;varying vec3 around;\n" : ""}` +
      s.vertexShader
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal=vec3(turn,1.-abs(turn.x)-abs(turn.y));if(objectNormal.z<0.)objectNormal.xy=(1.-abs(objectNormal.yx))*vec2(turn.x<0.?-1.:1.,turn.y<0.?-1.:1.);objectNormal=normalize(objectNormal);")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nwp=position*size+corner;gn=objectNormal;at=vec2(map.x,1.-map.y);inn=inner*16.;high=tall*32.;who=bent*257.;" + (lone ? "inn=wp;wp=(instanceMatrix*vec4(position,1.)).xyz;gn=normalize(mat3(instanceMatrix)*objectNormal);around=tone;" : ""));
    s.fragmentShader =
      `${lone ? "varying vec3 around;" : ""}varying vec3 wp,gn,inn;varying vec2 at;varying float high;flat varying float who;uniform sampler2D light;uniform samplerCube mirror;uniform float power,shine,lamp,time;uniform vec3 probe,lo,hi,sol;uniform float in_;
float hb=0.,pale=0.,rough=.6,f0=.04,sheen=1.,metal=0.,px=.001;vec3 glows=vec3(0.);\n${name === "thing" ? `uniform sampler2D cover;const vec3 INKS[${INKS.length}]=vec3[${INKS.length}](${INKS.map((q) => `vec3(${q.map((v) => v.toFixed(4))})`)});\n` : ""}` +
      NOISE.replace(/\/\/ The turf as data[\s\S]*?\n}\n/, "") +
      KIT +
      s.fragmentShader
        .replace("#include <color_fragment>", `vec3 c=diffuseColor.rgb;float dst=length(vViewPosition);px=max(length(dFdx(wp)),length(dFdy(wp)));{${PATTERN[name]}}diffuseColor.rgb=c;`)
        // The relief, from how it changes between a pixel and the next.
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
vec3 even=normal;${["steel", "node", "kalwall", "canopy", "dais", "inox", "metal", "lamp", "glow", "thing", "paint", "chair", "cart"].includes(name) ? "" : `{vec3 P=-vViewPosition,sx=dFdx(P),sy=dFdy(P),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1),hx=dFdx(hb),hy=dFdy(hb),st=max(length(sx),length(sy))*.8;hx=clamp(hx,-st,st);hy=clamp(hy,-st,st);vec3 bent_=abs(dt)*normal-sign(dt)*(hx*r1+hy*r2);float l=length(bent_);if(l>1e-12)normal=bent_/l;}`}`)
        .replace("#include <opaque_fragment>", `${name === "glow" || name === "lamp" ? "outgoingLight=mix(outgoingLight,vec3(1.,.53,.20)*1.2,smoothstep(.45,.52,-gn.z));if(high>.5)outgoingLight=vec3(1.,.72,.42)*2.6;" : name === "thing" ? "outgoingLight+=glows*(high>0.?1.:.35+dot(outgoingLight,vec3(.33)));" : ""}\n#include <opaque_fragment>`)
        .replace("#include <shadowmap_pars_fragment>", SHADE)
        .replace("#include <lights_fragment_begin>", SUNLIT)
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
${lone ? `vec3 ir0=around*(.62+.38*gn.z)${name === "chair" ? "*mix(.45,1.,smoothstep(.0,.55,inn.z))" : ""};` : "vec3 ir0=texture2D(light,at).rgb;ir0*=ir0*power;"}vec3 irr=ir0${lone ? "*max(1.,.32/sqrt(dot(ir0,vec3(.3,.59,.11))+.004))" : ""};
// What light there is comes more from above and from the lit side than from below.
vec3 from_=normalize(mix(even,(viewMatrix*vec4(-.3,.8,.5,0.)).xyz,.5));float bs=clamp(1.+1.25*(dot(normal,from_)-dot(even,from_)),.4,1.6);
{vec3 lv=vViewPosition+vec3(.5,.9,.4);float l2=dot(lv,lv);float nl=l2>1e-6?dot(lv/sqrt(l2),normal):1.;irr+=lamp*.45*vec3(1.,.77,.52)*(.25+.75*max(nl,0.))/(1.+l2*.075);}
irr=mix(irr,vec3(dot(irr,vec3(.3,.59,.11)))*mix(vec3(1.09,1.02,.93),vec3(1.),step(.75,pale)),pale);
${name === "kalwall" ? "irr+=vec3(.95,.90,.80)*mix(.08,.17,in_);" : ""}
vec3 sunny=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.02));
reflectedLight.indirectDiffuse+=irr*bs*diffuseColor.rgb${name === "kalwall" ? "*mix(1.05,1.5,in_)" : ""};
reflectedLight.indirectDiffuse*=1.-metal;reflectedLight.directDiffuse*=1.-metal;
${thin ? `{vec3 sv=(viewMatrix*vec4(sol.x,sol.z,-sol.y,0.)).xyz;float face=dot(even,sv),nv=abs(dot(even,normalize(vViewPosition)));
 // The sun that reaches its other side comes through, softened.
 reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.86,.66)*(${name === "kalwall" ? ".16*max(-face,0.)+.05*max(face,0.)" : ".62*max(-face,0.)+.06*max(face,0.)"});
 diffuseColor.a=mix(${name === "kalwall" ? "mix(.60,.86,in_)" : "mix(.74,.88,in_)"},${name === "kalwall" ? "mix(.88,1.,in_)" : "1."},pow(1.-nv,${name === "kalwall" ? "2.4" : "3."}));}` : ""}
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
