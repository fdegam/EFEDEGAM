/* Packs the walk of a project into its rooms, a floor and a shadow, small enough for a phone.
 * node tools/walk/see.cjs MODEL room:0 room:1 … sun:0 sun:1 sun:2   what is seen from each room, triangle by triangle
 * python3 tools/walk/cloud.py MODEL   the cloud of points
 * python3 tools/walk/indoors.py MODEL   what is indoors, for whoever looks from outdoors
 * node --max-old-space-size=8000 tools/walk/pack.mjs MODEL OUT   needs the npm package meshoptimizer
 * node tools/walk/mirrors.cjs MODEL   what each room reflects, looked at from its middle in the packed walk
 * Where there is MODEL/ROOM.new.json, the room was modelled again (pieces.py, light.py) and takes the place of what it stands for.
 * MODEL is a folder outside the repository: m.json, m.bin, rooms.json, floor.json, floor.u16, barr.json, arrive.json, patio.json and vis/. */
import fs from 'fs';import{gzipSync}from 'zlib';import {MeshoptEncoder as E,MeshoptSimplifier as Z} from 'meshoptimizer';await E.ready;await Z.ready;
const S=process.argv[2]+'/',O=process.argv[3]+'/';const m=JSON.parse(fs.readFileSync(S+'m.json')),b=fs.readFileSync(S+'m.bin'),buf=b.buffer.slice(b.byteOffset,b.byteOffset+b.length);
const vis=l=>fs.readFileSync(S+`vis/room_${l}.u8`);
const sun=[0,1,2].map(q=>fs.readFileSync(S+`vis/sun_${q}.u8`));
const oct=(x,y,z)=>{const s=Math.abs(x)+Math.abs(y)+Math.abs(z)||1;let a=x/s,c=y/s;if(z<0){const t=(1-Math.abs(c))*(a<0?-1:1);c=(1-Math.abs(a))*(c<0?-1:1);a=t}return[Math.round(a*127),Math.round(c*127)]};
const rooms=JSON.parse(fs.readFileSync(S+'rooms.json')),barr=JSON.parse(fs.readFileSync(S+'barr.json'));
const index={sun:m.sun,rooms:[]};
const chunkFile=(name,meshes)=>{let off=0;const out=[],list=[];for(const q of meshes){const e={...q.head};for(const[k,d,n,st]of q.streams){const enc=k=='i'?E.encodeIndexBuffer(new Uint8Array(d.buffer),n,4):E.encodeVertexBufferLevel(new Uint8Array(d.buffer),n,st,3,0);e[k]=[off,enc.length];out.push(enc);off+=enc.length}list.push(e)}fs.writeFileSync(O+name,Buffer.concat(out));return[list,off]};
const mesh=(p,tris,light)=>{const I=new Uint32Array(buf,p.i,p.t),V=new Float32Array(buf,p.p,p.n*3),N=new Int8Array(buf,p.N,p.n*4),A=new Uint8Array(buf,p.a,p.n*4),B=new Uint8Array(buf,p.b,p.n*4);
 let idx=new Uint32Array(tris.length*3);tris.forEach((t,k)=>{for(let j=0;j<3;j++)idx[k*3+j]=I[t*3+j]});
 // weld equal vertices
 const map=new Map(),src=[];idx=idx.map(v=>{const key=light?`${V[v*3].toFixed(3)},${V[v*3+1].toFixed(3)},${V[v*3+2].toFixed(3)},${N[v*4]>>3},${N[v*4+1]>>3},${N[v*4+2]>>3},${A[v*4]>>3},${B[v*4]>>3}${p.m=='thing'?','+A[v*4+3]:''}`:`${V[v*3].toFixed(3)},${V[v*3+1].toFixed(3)},${V[v*3+2].toFixed(3)}`;let r=map.get(key);if(r===undefined){r=src.length;map.set(key,r);src.push(v)}return r});
 const good=[];for(let i=0;i<idx.length;i+=3)if(idx[i]!=idx[i+1]&&idx[i+1]!=idx[i+2]&&idx[i]!=idx[i+2])good.push(idx[i],idx[i+1],idx[i+2]);idx=new Uint32Array(good);
 if(!light){const P=new Float32Array(src.length*3);src.forEach((v,k)=>P.set(V.subarray(v*3,v*3+3),k*3));idx=Z.simplify(idx,P,3,0,.03,['ErrorAbsolute'])[0]}
 const[rm,nv]=E.reorderMesh(idx,true,true);const ord=new Uint32Array(nv);src.forEach((v,k)=>{if(rm[k]!=0xffffffff)ord[rm[k]]=v});
 const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const v of ord)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],V[v*3+j]);hi[j]=Math.max(hi[j],V[v*3+j])}const sc=Math.max(...hi.map((h,j)=>h-lo[j]))/65535||1;
 const P=new Uint16Array(nv*4),L=new Uint8Array(nv*8);ord.forEach((v,k)=>{for(let j=0;j<3;j++)P[k*4+j]=Math.round((V[v*3+j]-lo[j])/sc);const o=oct(N[v*4],N[v*4+1],N[v*4+2]);new Int8Array(P.buffer,k*8+6,2).set(o);for(let j=0;j<3;j++){L[k*8+j]=A[v*4+j];L[k*8+4+j]=B[v*4+j]}if(p.m=='thing')L[k*8+3]=A[v*4+3]});
 return{head:{m:p.m,n:nv,t:idx.length,lo:lo.map(v=>+v.toFixed(4)),sc},streams:[['i',idx,idx.length,4],['p',P,nv,8],...(light?[['l',L,nv,8]]:[])]}};
// A plain box: x, y, z of two opposite corners.
const slab=q=>{const sc=Math.max(...[0,1,2].map(j=>q[j+3]-q[j]))/65535,P=new Uint16Array(32);for(let v=0;v<8;v++)for(let j=0;j<3;j++)P[v*4+j]=v>>j&1?Math.round((q[j+3]-q[j])/sc):0;
 const idx=new Uint32Array([0,1,3,0,3,2,4,7,5,4,6,7,0,5,1,0,4,5,2,3,7,2,7,6,0,2,6,0,6,4,1,5,7,1,7,3]);return{head:{m:'stone',n:8,t:36,lo:q.slice(0,3),sc},streams:[['i',idx,36,4],['p',P,8,8]]}};
// The glass of the lift's cabin: plain boxes, lit as the glass around it.
const panes=fs.existsSync(S+'lift.json')?JSON.parse(fs.readFileSync(S+'lift.json')):[];
const pane=qs=>{const lo=[0,1,2].map(j=>Math.min(...qs.map(q=>q[j]))),sc=Math.max(...[0,1,2].map(j=>Math.max(...qs.map(q=>q[j+3]))-lo[j]))/65535,n=qs.length*24,P=new Uint16Array(n*4),L=new Uint8Array(n*8),idx=new Uint32Array(qs.length*36);
 qs.forEach((q,k)=>{for(let f=0;f<6;f++){const a=f>>1,s=f&1,b=(a+1)%3,c=(a+2)%3,N=[0,0,0];N[a]=s?1:-1;const o=oct(...N);for(let v=0;v<4;v++){const i=k*24+f*4+v,p=[0,0,0];p[a]=q[a+(s?3:0)];p[b]=q[b+(v&1?3:0)];p[c]=q[c+(v&2?3:0)];for(let j=0;j<3;j++)P[i*4+j]=Math.round((p[j]-lo[j])/sc);new Int8Array(P.buffer,i*8+6,2).set(o);L.set([37,30,21,0,9,8,5,0],i*8)}const w=k*24+f*4;idx.set(s?[w,w+1,w+3,w,w+3,w+2]:[w,w+3,w+1,w,w+2,w+3],k*36+f*6)}});
 return{head:{m:'glass',n,t:idx.length,lo:lo.map(v=>+v.toFixed(4)),sc},streams:[['i',idx,idx.length,4],['p',P,n,8],['l',L,n,8]]}};
// Pieces with a place in the light's image, and where each corner is within its own piece.
const remade=id=>{const f=S+id+'.new.json';if(!fs.existsSync(f))return null;const j=JSON.parse(fs.readFileSync(f)),raw=fs.readFileSync(S+id+'.new.bin'),at=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),clip=(v,a)=>Math.max(-a,Math.min(a,Math.round(v)));
 return{light:j.light,hall:j.hall,chairs:j.chairs,carts:j.carts,gone:fs.readFileSync(S+id+'.gone.u8'),meshes:j.meshes.map(q=>made(q,at))}};
const made=(q,at)=>{const clip=(v,a)=>Math.max(-a,Math.min(a,Math.round(v))),D=new Float32Array(at,q.v,q.n*13),idx=new Uint32Array(at.slice(q.i,q.i+q.t*4)),[rm,nv]=E.reorderMesh(idx,true,true),lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
  for(let v=0;v<q.n;v++)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],D[v*13+j]);hi[j]=Math.max(hi[j],D[v*13+j])}const up=['node','beam'].includes(q.m)?4:2,sc=Math.max(...hi.map((h,j)=>h-lo[j]))/65535*up||1,P=new Uint16Array(nv*4),L=new Uint8Array(nv*16),U=new Uint16Array(L.buffer),I=new Int16Array(L.buffer);
  for(let v=0;v<q.n;v++){const k=rm[v];if(k==0xffffffff)continue;const d=D.subarray(v*13,v*13+13);for(let j=0;j<3;j++)P[k*4+j]=Math.round((d[j]-lo[j])/sc);P[k*4+3]=d[10];
   U[k*8]=clip(d[11]*4095.9,4095)*16;U[k*8+1]=clip(d[12]*4095.9,4095)*16;for(let j=0;j<3;j++)I[k*8+2+j]=clip(d[6+j]*512,8191)*4;U[k*8+5]=clip(d[9]*512,16383)*4;
   const s=Math.abs(d[3])+Math.abs(d[4])+Math.abs(d[5])||1;let a=d[3]/s,c=d[4]/s;if(d[5]<0){const t=(1-Math.abs(c))*(a<0?-1:1);c=(1-Math.abs(a))*(c<0?-1:1);a=t}I[k*8+6]=clip(a*255,255)*128;I[k*8+7]=clip(c*255,255)*128}
  return{head:{m:q.m,n:nv,t:idx.length,lo:lo.map(v=>+v.toFixed(4)),sc,made:1},streams:[['i',idx,idx.length,4],['p',P,nv,8],['l',L,nv,16]]}};
const base=[];let T=0;for(const p of m.parts){base.push(T);T+=p.t/3}
// Indoors, as seen from outdoors through a window or a door: a skin of its own, that the walk writes as code and never as stone.
const inner=new Uint8Array(fs.readFileSync(S+'inner.u8'));
const OUT=['sur','norte','oeste','mirador'];
const within=(c,q,r)=>c.every((v,j)=>v>q[j]-r&&v<q[j+3]+r);
const tones=[]; // the light along the way of each cart
rooms.forEach((room,l)=>{const s=vis(l),ms=[],anew=remade(room.id),own=room.solid.filter(q=>q.join()!=rooms[1].solid[1].join());m.parts.forEach((p,k)=>{if(p.m=='barrel'||p.m=='leaf'||p.m=='trunk'||(p.m=='film'&&!['bodega','primera','laboratorio'].includes(room.id))||(p.m=='shaft'&&room.id!='bodega'))return;
  const I=new Uint32Array(buf,p.i,p.t),V=new Float32Array(buf,p.p,p.n*3),n=p.t/3,used=new Set(),keep=[],K=v=>`${V[v*3].toFixed(3)},${V[v*3+1].toFixed(3)},${V[v*3+2].toFixed(3)}`;
  const clear=['glass','film','shaft'].includes(p.m)||(['lamp','glow','rail'].includes(p.m)&&!OUT.includes(room.id)),mid=t=>[0,1,2].map(j=>(V[I[t*3]*3+j]+V[I[t*3+1]*3+j]+V[I[t*3+2]*3+j])/3);if(!clear)for(let t=0;t<n;t++)if(s[base[k]+t])for(let j=0;j<3;j++)used.add(K(I[t*3+j]));
  // Seen from here, and here or just beyond the doors.
  for(let t=0;t<n;t++)if(!anew?.gone[base[k]+t]&&!(OUT.includes(room.id)&&inner[base[k]+t])&&(clear||s[base[k]+t]||(used.has(K(I[t*3]))&&used.has(K(I[t*3+1]))&&used.has(K(I[t*3+2]))))){const c=mid(t);if((clear?own:room.solid).some(q=>within(c,q,clear?.3:2.4)))keep.push(t)}if(keep.length)ms.push(mesh(p,keep,true))});
 if(panes.length&&['escalera','primera','laboratorio'].includes(room.id))ms.push(pane(panes));
 if(anew)ms.unshift(...anew.meshes);const[list,size]=chunkFile(`${room.id}.bin`,ms);
 const near=barr.map(q=>{const e=q[3].map((v,j)=>v-q[2][j]);const ax=e[0]>.86&&e[0]>e[1]&&e[0]>e[2]?0:e[1]>.86&&e[1]>=e[0]&&e[1]>e[2]?1:2;return[...q[2].map((v,j)=>+((v+q[3][j])/2).toFixed(3)),ax]}).filter(c=>!OUT.includes(room.id)&&own.some(q=>within(c.slice(0,3),q,1)));
 for(const[k,q]of(anew?.carts??[]).entries())q.forEach((v,i)=>v&&!tones[k]?.[i]&&((tones[k]??=[])[i]=v));
 const{eyes,at,...head}=room;index.rooms.push({...head,...(anew?{light:anew.light,hall:anew.hall,...(anew.chairs?{chairs:anew.chairs}:{})}:{}),barrels:near,meshes:list,size});console.log(room.id,(size/1e6).toFixed(2),'MB',list.reduce((a,q)=>a+q.t/3,0)|0,'tri',near.length,'barricas')});
// The trees by the gate (trees.py): what each is, its foot, how tall and how wide; nobody walks through them.
const grown=fs.existsSync(S+'trees.json')?JSON.parse(fs.readFileSync(S+'trees.json')):[];if(grown.length)index.avenue=grown;
{const j=JSON.parse(fs.readFileSync(S+'floor.json')),all=fs.readFileSync(S+'floor.u16'),cell=k=>[all.readUInt16LE(k*8),all.readUInt16LE(k*8+2)],clear=[];for(let k=0;k<j.n;k++){const[a,b]=cell(k),x=j.x+(a+.5)*j.d,y=j.y+(b+.5)*j.d;if(!grown.some(q=>Math.hypot(x-q[1],y-q[2])<.55&&Math.abs(all.readUInt16LE(k*8+4)/1000-20-q[3])<1.5))clear.push(all.subarray(k*8,k*8+8))}
 j.n=clear.length;const f=Buffer.concat(clear),e=E.encodeVertexBufferLevel(new Uint8Array(f.buffer,f.byteOffset,j.n*8),j.n,8,3,0);fs.writeFileSync(O+'suelo.bin',e);index.floor=j;console.log('suelo',(e.length/1e3)|0,'kB')}
// What was carved anew casts its own shade: the old goes, and a core within the new stays.
const carved=[[30.6,-16.12,3.28,31.45,-14.25,6.1],...[-18.645,-17.445,-12.925,-11.725].map(y=>[30.985,y-.43,-3.9,31.45,y+.43,2.6])];
const cores=[...[-18.645,-17.445,-12.925,-11.725].map(y=>[30.9,y-.22,-3.9,31.2,y+.22,2.6]),[30.9,-15.9,5.03,31.05,-14.47,5.24],...[-1,1].flatMap(s=>[[30.9,-15.185+s*.585-.09,3.7,31.05,-15.185+s*.585+.09,5],[30.9,-15.185+s*3.1-.7,3.36,31.05,-15.185+s*3.1+.7,3.6],[30.9,-15.185+s*3.1-.5,4.75,31.035,-15.185+s*3.1+.5,4.9]]),[30.9,-15.5,2.5,31.3,-14.87,3.28]];
const was=rooms.some(r=>r.id=='sur'&&fs.existsSync(S+'sur.new.json'));
{const ms=[];m.parts.forEach((p,k)=>{if(['barrel','glass','film','shaft','leaf','trunk','lawn','terrain','road'].includes(p.m))return;const I=new Uint32Array(buf,p.i,p.t),V=new Float32Array(buf,p.p,p.n*3),keep=[];for(let t=0;t<p.t/3;t++)if(sun.some(q=>q[base[k]+t])&&!(was&&p.m=='stone'&&carved.some(q=>[0,1,2].every(j=>within([...V.subarray(I[t*3+j]*3,I[t*3+j]*3+3)],q,0)))))keep.push(t);if(keep.length)ms.push(mesh(p,keep,false))});if(was)for(const q of cores)ms.push(slab(q));for(const r of rooms){const f=S+r.id+'.new.json',l=fs.existsSync(f)&&JSON.parse(fs.readFileSync(f)).lid;for(const q of l||[])ms.push(slab(q))}const[list,size]=chunkFile('sombra.bin',ms);index.shade={meshes:list,size};console.log('sombra',(size/1e6).toFixed(2),'MB',list.reduce((a,q)=>a+q.t/3,0)|0,'tri')}
{const ms=[],far=new Uint8Array(T);rooms.forEach((room,l)=>{if(OUT.includes(room.id)){const s=vis(l);for(let t=0;t<T;t++)far[t]|=s[t]}});m.parts.forEach((p,k)=>{const keep=[];for(let t=0;t<p.t/3;t++)if(inner[base[k]+t]&&far[base[k]+t])keep.push(t);if(keep.length)ms.push(mesh(p,keep,false))});const[list,size]=chunkFile('dentro.bin',ms);index.inside={meshes:list,size};console.log('dentro',(size/1e6).toFixed(2),'MB',list.reduce((a,q)=>a+q.t/3,0)|0,'tri')}
// The trees, only points: x, y, z and a number of their own (even: leaf, odd: wood). A third of them comes first, enough for a phone.
{let seed=7;const rnd=()=>(seed=(seed*1664525+1013904223)%4294967296)/4294967296,P=[];
 for(const[name,many]of[['trunk',17000],['leaf',64000]])for(const p of m.parts.filter(p=>p.m==name)){const I=new Uint32Array(buf,p.i,p.t),V=new Float32Array(buf,p.p,p.n*3),at=k=>[V[k*3],V[k*3+1],V[k*3+2]],sum=[];let all=0;for(let t=0;t<p.t;t+=3){const[a,b,c]=[at(I[t]),at(I[t+1]),at(I[t+2])],u=b.map((v,j)=>v-a[j]),w=c.map((v,j)=>v-a[j]);all+=Math.hypot(u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]);sum.push(all)}
  for(let n=0;n<many;n++){const x=rnd()*all;let l=0,h=sum.length-1;while(l<h){const g=(l+h)>>1;sum[g]<x?l=g+1:h=g}let u=rnd(),w=rnd();if(u+w>1)[u,w]=[1-u,1-w];const[a,b,c]=[0,1,2].map(j=>at(I[l*3+j]));P.push([...a.map((v,j)=>v+(b[j]-v)*u+(c[j]-v)*w),(Math.floor(rnd()*32767)*2)+(name=='trunk'?1:0)])}}
 const lo=[0,1,2].map(j=>P.reduce((a,q)=>Math.min(a,q[j]),1e9)),size=Math.max(...[0,1,2].map(j=>P.reduce((a,q)=>Math.max(a,q[j]),-1e9)-lo[j]));for(let i=P.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[P[i],P[j]]=[P[j],P[i]]}
 const some=Math.floor(P.length/3),key=q=>{let z=0;for(let b=9;b>=0;b--)for(let j=0;j<3;j++)z=z*2+((Math.round((q[j]-lo[j])/size*1023)>>b)&1);return z},sorted=[...P.slice(0,some).sort((a,b)=>key(a)-key(b)),...P.slice(some).sort((a,b)=>key(a)-key(b))],Q=new Uint16Array(P.length*4);
 sorted.forEach((q,k)=>{for(let j=0;j<3;j++)Q[k*4+j]=Math.round((q[j]-lo[j])/size*65535);Q[k*4+3]=q[3]});const e=E.encodeVertexBufferLevel(new Uint8Array(Q.buffer),P.length,8,3,0);fs.writeFileSync(O+'arboles.bin',e);index.trees={lo:lo.map(v=>+v.toFixed(4)),size,n:P.length,some};console.log('arboles',P.length,'puntos',(e.length/1e3)|0,'kB')}
{const c=JSON.parse(fs.readFileSync(S+'cloud.json')),q=fs.readFileSync(S+'cloud.u16');let from=0;index.cloud={lo:c.lo,size:c.size,n:c.n,bytes:[]};c.n.forEach((n,k)=>{const e=E.encodeVertexBufferLevel(new Uint8Array(q.buffer,q.byteOffset+from,n*8),n,8,3,0);from+=n*8;fs.writeFileSync(O+`nube${k+1}.bin`,e);index.cloud.bytes.push(e.length)});console.log('nube',index.cloud.bytes)}
// The chair, once.
if(fs.existsSync(S+'chair.one.json')){const q=JSON.parse(fs.readFileSync(S+'chair.one.json')),raw=fs.readFileSync(S+'chair.one.bin'),[list]=chunkFile('silla.bin',[made({...q,v:0,i:q.n*52},raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length))]);index.chair=list[0]}
// The carts of the barrel room and where each may go: x, y, its turn and the light there is.
if(fs.existsSync(S+'cart.one.json')){const raw=fs.readFileSync(S+'cart.one.bin'),at=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),[meshes,size]=chunkFile('carros.bin',JSON.parse(fs.readFileSync(S+'cart.one.json')).map(q=>made(q,at)));
 index.carts={meshes,runs:JSON.parse(fs.readFileSync(S+'rails.json')).map((q,k)=>{const t=tones[k]??[],lit=q.way.map((_,i)=>{for(let d=0;d<q.way.length;d++)if(t[i-d]||t[i+d])return t[i-d]??t[i+d];return[.1,.08,.06]});
  return{shape:q.shape,z:q.z,rest:q.rest,way:q.way.map((p,i)=>[...p.map(v=>+v.toFixed(3)),...[0,1,2].map(j=>{let a=0,n=0;for(let w=i-4;w<=i+4;w++)if(lit[w])(a+=lit[w][j]),n++;return+(a/n).toFixed(3)})])}})};console.log('carros',size/1e3|0,'kB')}
// Where one arrives in each room and what the list says of it, where outdoors is planted, and the gardens.
if(fs.existsSync(S+'arrive.json')){const d=JSON.parse(fs.readFileSync(S+'arrive.json'));index.floor.list=d.L;index.floor.air='Desde arriba';index.garden={field:d.G.field};for(const r of index.rooms)if(d.A[r.id])r.arrive=d.A[r.id].map(v=>+v.toFixed(3))}
if(fs.existsSync(S+'patio.json'))index.plots=JSON.parse(fs.readFileSync(S+'patio.json'));
// How strongly each room reflects itself (mirrors.cjs, afterwards, looks at them again).
if(fs.existsSync(S+'mirrors.json')){const q=JSON.parse(fs.readFileSync(S+'mirrors.json'));for(const r of index.rooms)if(q[r.id])r.mirror=q[r.id]}
fs.writeFileSync(O+'paseo.json',JSON.stringify(index));console.log('indice',(fs.statSync(O+'paseo.json').size/1e3)|0,'kB')
// Squeezed once more: the server sends them as they are.
for(const f of fs.readdirSync(O))if(f.endsWith('.bin')){const d=fs.readFileSync(O+f);if(d[0]!=31||d[1]!=139)fs.writeFileSync(O+f,gzipSync(d,{level:9}))}
