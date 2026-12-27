/* Packs the walk of a project into its rooms, a floor and a shadow, small enough for a phone.
 * node tools/walk/see.cjs MODEL room:0 room:1 … sun:0 sun:1 sun:2   what is seen from each room, triangle by triangle
 * python3 tools/walk/cloud.py MODEL   the cloud of points
 * node --max-old-space-size=8000 tools/walk/pack.mjs MODEL OUT   needs the npm package meshoptimizer
 * MODEL is a folder outside the repository: m.json, m.bin, rooms.json, floor.json, floor.u16, barr.json and vis/. */
import fs from 'fs';import {MeshoptEncoder as E,MeshoptSimplifier as Z} from 'meshoptimizer';await E.ready;await Z.ready;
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
 const map=new Map(),src=[];idx=idx.map(v=>{const key=light?`${V[v*3].toFixed(3)},${V[v*3+1].toFixed(3)},${V[v*3+2].toFixed(3)},${N[v*4]>>3},${N[v*4+1]>>3},${N[v*4+2]>>3},${A[v*4]>>3},${B[v*4]>>3}`:`${V[v*3].toFixed(3)},${V[v*3+1].toFixed(3)},${V[v*3+2].toFixed(3)}`;let r=map.get(key);if(r===undefined){r=src.length;map.set(key,r);src.push(v)}return r});
 const good=[];for(let i=0;i<idx.length;i+=3)if(idx[i]!=idx[i+1]&&idx[i+1]!=idx[i+2]&&idx[i]!=idx[i+2])good.push(idx[i],idx[i+1],idx[i+2]);idx=new Uint32Array(good);
 if(!light){const P=new Float32Array(src.length*3);src.forEach((v,k)=>P.set(V.subarray(v*3,v*3+3),k*3));idx=Z.simplify(idx,P,3,0,.03,['ErrorAbsolute'])[0]}
 const[rm,nv]=E.reorderMesh(idx,true,true);const ord=new Uint32Array(nv);src.forEach((v,k)=>{if(rm[k]!=0xffffffff)ord[rm[k]]=v});
 const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const v of ord)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],V[v*3+j]);hi[j]=Math.max(hi[j],V[v*3+j])}const sc=Math.max(...hi.map((h,j)=>h-lo[j]))/65535||1;
 const P=new Uint16Array(nv*4),L=new Uint8Array(nv*8);ord.forEach((v,k)=>{for(let j=0;j<3;j++)P[k*4+j]=Math.round((V[v*3+j]-lo[j])/sc);const o=oct(N[v*4],N[v*4+1],N[v*4+2]);new Int8Array(P.buffer,k*8+6,2).set(o);for(let j=0;j<3;j++){L[k*8+j]=A[v*4+j];L[k*8+4+j]=B[v*4+j]}});
 return{head:{m:p.m,n:nv,t:idx.length,lo:lo.map(v=>+v.toFixed(4)),sc},streams:[['i',idx,idx.length,4],['p',P,nv,8],...(light?[['l',L,nv,8]]:[])]}};
const base=[];let T=0;for(const p of m.parts){base.push(T);T+=p.t/3}
const within=(c,q,r)=>c.every((v,j)=>v>q[j]-r&&v<q[j+3]+r);
rooms.forEach((room,l)=>{const s=vis(l),ms=[],own=room.solid.filter(q=>q.join()!=rooms[1].solid[1].join());m.parts.forEach((p,k)=>{if(p.m=='barrel'||(p.m=='film'&&!['bodega','primera','laboratorio'].includes(room.id))||(p.m=='shaft'&&room.id!='bodega'))return;
  const I=new Uint32Array(buf,p.i,p.t),V=new Float32Array(buf,p.p,p.n*3),n=p.t/3,used=new Set(),keep=[],K=v=>`${V[v*3].toFixed(3)},${V[v*3+1].toFixed(3)},${V[v*3+2].toFixed(3)}`;
  const clear=['glass','film','shaft'].includes(p.m)||(['lamp','glow','rail'].includes(p.m)&&!['sur','norte','oeste'].includes(room.id)),mid=t=>[0,1,2].map(j=>(V[I[t*3]*3+j]+V[I[t*3+1]*3+j]+V[I[t*3+2]*3+j])/3);if(!clear)for(let t=0;t<n;t++)if(s[base[k]+t])for(let j=0;j<3;j++)used.add(K(I[t*3+j]));
  // Seen from here, and here or just beyond the doors.
  for(let t=0;t<n;t++)if(clear||s[base[k]+t]||(used.has(K(I[t*3]))&&used.has(K(I[t*3+1]))&&used.has(K(I[t*3+2])))){const c=mid(t);if((clear?own:room.solid).some(q=>within(c,q,clear?.3:2.4)))keep.push(t)}if(keep.length)ms.push(mesh(p,keep,true))});
 const[list,size]=chunkFile(`${room.id}.bin`,ms);
 const near=barr.map(q=>{const e=q[3].map((v,j)=>v-q[2][j]);const ax=e[0]>.86&&e[0]>e[1]&&e[0]>e[2]?0:e[1]>.86&&e[1]>=e[0]&&e[1]>e[2]?1:2;return[...q[2].map((v,j)=>+((v+q[3][j])/2).toFixed(3)),ax]}).filter(c=>!['sur','norte','oeste'].includes(room.id)&&own.some(q=>within(c.slice(0,3),q,1)));
 const{eyes,at,...head}=room;index.rooms.push({...head,barrels:near,meshes:list,size});console.log(room.id,(size/1e6).toFixed(2),'MB',list.reduce((a,q)=>a+q.t/3,0)|0,'tri',near.length,'barricas')});
{const f=fs.readFileSync(S+'floor.u16'),j=JSON.parse(fs.readFileSync(S+'floor.json')),e=E.encodeVertexBufferLevel(new Uint8Array(f.buffer,f.byteOffset,j.n*8),j.n,8,3,0);fs.writeFileSync(O+'suelo.bin',e);index.floor=j;console.log('suelo',(e.length/1e3)|0,'kB')}
{const ms=[];m.parts.forEach((p,k)=>{if(['barrel','glass','film','shaft','leaf','lawn','terrain','road'].includes(p.m))return;const keep=[];for(let t=0;t<p.t/3;t++)if(sun.some(q=>q[base[k]+t]))keep.push(t);if(keep.length)ms.push(mesh(p,keep,false))});const[list,size]=chunkFile('sombra.bin',ms);index.shade={meshes:list,size};console.log('sombra',(size/1e6).toFixed(2),'MB',list.reduce((a,q)=>a+q.t/3,0)|0,'tri')}
{const c=JSON.parse(fs.readFileSync(S+'cloud.json')),q=fs.readFileSync(S+'cloud.u16');let from=0;index.cloud={lo:c.lo,size:c.size,n:c.n,bytes:[]};c.n.forEach((n,k)=>{const e=E.encodeVertexBufferLevel(new Uint8Array(q.buffer,q.byteOffset+from,n*8),n,8,3,0);from+=n*8;fs.writeFileSync(O+`nube${k+1}.bin`,e);index.cloud.bytes.push(e.length)});console.log('nube',index.cloud.bytes)}
fs.writeFileSync(O+'paseo.json',JSON.stringify(index));console.log('indice',(fs.statSync(O+'paseo.json').size/1e3)|0,'kB')
