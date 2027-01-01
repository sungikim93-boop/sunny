/* 잠금 화면, 앱 화면, 서비스 워커가 함께 쓰는 부분: 저장, 비밀번호 확인, 내용 풀기 */
const SITE='sunny',API='https://script.google.com/macros/s/AKfycbykGmNvLaKcWLWza6ShB-_x0s32qPf2zDEzpcu3eOWwycSfTO_nFC05D4bBpcC1BVwB/exec',PRE='sunny-note-';
const BASE=new URL('./',self.registration?self.registration.scope:location.href).href;
const kvdb=()=>new Promise((ok,no)=>{const r=indexedDB.open(PRE+'db',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
async function kv(k,v){const w=arguments.length>1,d=await kvdb();try{return await new Promise((ok,no)=>{const t=d.transaction('kv',w?'readwrite':'readonly'),s=t.objectStore('kv'),q=w?(v===undefined?s.delete(k):s.put(v,k)):s.get(k);t.oncomplete=()=>ok(w?undefined:q.result);t.onerror=t.onabort=()=>no(t.error)})}finally{d.close()}}
const b64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
/* 구글 스크립트에 묻기. 글자 본문이라 사전 요청 없이 간다 */
async function call(m){const c=new AbortController(),t=setTimeout(()=>c.abort(),30000);
 try{const r=await fetch(API,{method:'POST',body:JSON.stringify(Object.assign({s:SITE},m)),credentials:'omit',redirect:'follow',signal:c.signal});if(!r.ok)throw Error('http '+r.status);return await r.json()}finally{clearTimeout(t)}}
async function keep(r){await kv('key',await crypto.subtle.importKey('raw',b64(r.key),'AES-GCM',false,['decrypt']));await kv('ticket',r.ticket);await kv('push',r.push||'');await kv('cfg',r.cfg||{});if(r.adm)await kv('adm',r.adm)}
async function unlock(p){const r=await call({a:'open',p});if(r.ok)await keep(r);return r}
async function getVer(){const r=await fetch(BASE+'ver.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('ver '+r.status);return r.json()}
/* 파일 하나 받아 확인하고 푼다. f={f:이름,n:크기,h:sha256} */
async function pull(f,on){
 const r=await fetch(BASE+f.f+'?h='+f.h.slice(0,12),{cache:'no-store'});if(!r.ok)throw Error(f.f+' '+r.status);
 const all=new Uint8Array(f.n);let o=0;const rd=r.body.getReader();
 for(;;){const{done,value}=await rd.read();if(done)break;if(o+value.length>f.n)throw Error('size');all.set(value,o);o+=value.length;on&&on(o/f.n)}
 if(o!==f.n||hex(await crypto.subtle.digest('SHA-256',all))!==f.h)throw Error('hash');
 const key=await kv('key');if(!key)throw Error('locked');
 const p=await crypto.subtle.decrypt({name:'AES-GCM',iv:all.slice(0,12),additionalData:new TextEncoder().encode(SITE+'/'+f.f)},key,all.slice(12));
 const n=new DataView(p).getUint32(0),head=JSON.parse(new TextDecoder().decode(new Uint8Array(p,4,n)));let q=4+n;const out=[];
 for(const h of head){let b=p.slice(q,q+h.n);q+=h.n;if(h.z)b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();out.push([h.p,h.t,b])}
 return out}
async function fill(name,list){await caches.delete(name);const c=await caches.open(name);for(const[p,t,b]of list)await c.put(BASE+p,new Response(b,{headers:{'Content-Type':t,'Content-Length':String(b.byteLength)}}))}
const cname=v=>PRE+'c'+v.v,gname=g=>PRE+'g'+g.h.slice(0,16);
/* 새 내용 설치. 다 받은 뒤에 바꿔 끼우므로 도중에 끊겨도 쓰던 내용은 그대로다 */
async function install(v,on){
 await fill(cname(v),await pull(v.core,on));await kv('ver',v);
 const ok=new Set([cname(v),...v.packs.map(gname)]);for(const n of await caches.keys())if((n.startsWith(PRE+'c')||n.startsWith(PRE+'g'))&&!ok.has(n))await caches.delete(n)}
async function wipe(why){for(const n of await caches.keys())if(n.startsWith(PRE+'c')||n.startsWith(PRE+'g'))await caches.delete(n);for(const k of ['key','ticket','ver','push','adm','ox'])await kv(k,undefined);if(why)await kv('why',why)}
/* 연습 목록: 앱 화면과 알림이 같은 글을 쓴다. [제목, 설명] */
const JOB={flash:['자질 카드 9장','소리 내어 한 번씩 말하기, 5분'],cloze:['만능틀 빈칸 10장','틀린 카드부터 나옵니다, 5분'],
 ivt:['면접 타이머 1세트','구상 10분, 답변 10분. 녹화를 켜고 시작하세요'],syt:['수업실연 타이머 1세트','구상 15분, 실연 15분. 녹화를 켜고 시작하세요'],
 stage:['단계 풀기','한 단계에 12문항입니다'],due:['복습할 문항 풀기','틀렸거나 잊을 때가 된 문항부터 풉니다'],ox:['OX 10문장','그날 공부한 단원에서 나옵니다'],quiz:['60초 퀴즈','오늘 과목의 용어를 60초 동안 맞힙니다'],
 note:['요약 노트 한 단원','오늘 과목에서 한 단원을 골라 읽습니다'],exam:['기출 한 문항 쓰기','시험지에서 한 문항을 골라 손으로 써 봅니다']};
const TIMES=['아침','점심','저녁','자기 전'],SET={1:['stage','stage','stage','ox'],2:['flash','cloze','sim','flash']};
const job=(k,d)=>k==='sim'?(d%2===0?'syt':'ivt'):JOB[k]?k:'stage';
/* 알림 규칙. mode 0은 아직 고르지 않은 기기 */
const PLAN={mode:0,track:'',slots:[{on:true,h:7,m:20,done:0},{on:true,h:12,m:40,done:0},{on:true,h:19,m:0,done:0},{on:true,h:23,m:0,done:0}],exam:{iv:'2027-01-06',sy:'2027-01-07',w:'2027-11-06'},after:false};
const ymd=d=>d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();
/* c: 그 시간에 풀 단계 수 */
const NOTE=(i,d,k,c)=>{const j=JOB[job(k||SET[2][i],d)];return [TIMES[i]+(i===3?': ':' 연습: ')+(k==='stage'&&c>0?`단계 ${c}개 풀기`:j[0]),j[1]+'.']};

/* 써니의 임용 노트 서비스 워커. 화면 묶음 3b96dc9900 */
const SHELL=PRE+'s3b96dc9900',OUT=['./','manifest.json','icon-192.png','icon-512.png','icon-maskable.png','badge.png'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(SHELL);await Promise.all(OUT.map(async p=>{const r=await fetch(new Request(BASE+(p==='./'?'':p),{cache:'reload'}));if(!r.ok)throw Error(p);await c.put(BASE+(p==='./'?'':p),r)}));await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const n of await caches.keys())if(n.startsWith(PRE+'s')&&n!==SHELL)await caches.delete(n);await kv('swv',12).catch(()=>{});await self.clients.claim()})()));
async function mine(p){const v=await kv('ver');if(!v||!await kv('key'))return null;return (await (await caches.open(cname(v))).match(BASE+p))||null}
const busy={};
async function paper(p){ // 시험지 그림: 그 해 묶음을 처음 볼 때 한 번만 받는다
 const v=await kv('ver');if(!v)return null;const g=v.packs.find(x=>p.startsWith(x.p));if(!g)return null;
 const get=async()=>(await (await caches.open(gname(g))).match(BASE+p))||null;let r=await get();if(r)return r;
 busy[g.h]=busy[g.h]||pull(g).then(l=>fill(gname(g),l)).finally(()=>delete busy[g.h]);await busy[g.h];return get()}
async function shell(){return (await (await caches.open(SHELL)).match(BASE))||Response.error()}
async function page(req,u,p){
 if(p===''||p==='index.html'){if(!u.searchParams.has('install')){const r=await mine('index.html').catch(()=>null);if(r)return r}
  try{return await fetch(req)}catch(e){return shell()}}
 try{return await fetch(req)}catch(e){return shell()}}
async function file(req,p){
 let r=await mine(p).catch(()=>null);if(r)return r;
 const m=/^gimg\/(.+)\.jpg$/.exec(p);if(m){r=await paper('gimg/'+m[1]+'.webp').catch(()=>null);if(r)return r}
 try{return await fetch(req)}catch(e){r=await (await caches.open(SHELL)).match(BASE+p);return r||Response.error()}}
async function font(req){const c=await caches.open(PRE+'font'),h=await c.match(req);if(h)return h;const r=await fetch(req);if(r.ok)c.put(req,r.clone());return r}
self.addEventListener('fetch',e=>{const q=e.request;if(q.method!=='GET')return;const u=new URL(q.url);
 if(u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com'){if(q.mode!=='no-cors')e.respondWith(font(q));return}
 if(!u.href.startsWith(BASE))return;const p=decodeURIComponent(u.pathname.slice(new URL(BASE).pathname.length));
 if(q.mode==='navigate')return e.respondWith(page(q,u,p));
 if(p==='ver.json'||p==='sw.js'||p.endsWith('.bin'))return;
 e.respondWith(file(q,p))});
/* 알림: 구글 스크립트가 시각에 맞춰 깨우면, 지금과 가장 가까운 연습을 보여 준다. 자기 전 OX는 첫 문장을 보여 주고 O, X 단추를 단다 */
self.addEventListener('push',e=>e.waitUntil((async()=>{
 const s=(await kv('plan').catch(()=>null))||PLAN,n=new Date(),h=n.getHours(),m=h*60+n.getMinutes(),four=s.slots.length>3;let i=four&&(h<4||h>=22)?3:h<11?0:h<17?1:2,b=1e9;
 s.slots.forEach((x,k)=>{let d=Math.abs(m-(x.h*60+x.m));d=Math.min(d,1440-d);if(x.on&&d<b&&d<=90){b=d;i=k}});
 const k=(s.slots[i]||{}).k,q=k==='ox'?await kv('ox').catch(()=>null):null,o={icon:BASE+'icon-192.png',badge:BASE+'badge.png',lang:'ko',tag:PRE+i,renotify:true};
 if(q&&q.s)return self.registration.showNotification(TIMES[i]+' OX: 맞는 문장일까요?',{...o,body:q.s,data:{i,q:q.k},actions:[{action:'o',title:'O 맞다'},{action:'x',title:'X 아니다'}]});
 const t=NOTE(i,ymd(n),k,(s.n||[])[i]);await self.registration.showNotification(t[0],{...o,body:t[1],data:{i},actions:[{action:'go',title:'시작'}]})})()));
self.addEventListener('notificationclick',e=>{e.notification.close();const d=e.notification.data||{},i=d.i||0,a=e.action==='o'||e.action==='x'?e.action:'',q=d.q||'';e.waitUntil((async()=>{
 for(const c of await self.clients.matchAll({type:'window',includeUncontrolled:true}))if(c.url.startsWith(BASE)&&'focus' in c){try{await c.focus();c.postMessage({go:i,a,q});return}catch(x){}}
 await self.clients.openWindow(BASE+'?go='+i+(a?'&a='+a:'')+(q?'&q='+encodeURIComponent(q):''))})())});
self.addEventListener('pushsubscriptionchange',e=>e.waitUntil(kv('resub',1)));
