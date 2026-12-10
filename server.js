import http from "node:http";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {WebSocketServer} from "ws";
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),"public"),PORT=Number(process.env.PORT||10000);
const COLORS=["#ff3b5f","#22a7ff","#20d6a1","#ffc247","#a879ff","#ff70bd","#8bdc3f","#ff8747","#48e0e8","#d4e34a","#bd76ff","#ff6688"],MIN=2,MAX=30;
const game={status:"lobby",threadCount:12,difficulty:"medium",round:0,players:[],history:[],startedAt:null,pausedAt:null,roundId:null},sessions=new Map(),clients=new Set();
const reply=(r,d,s=200,h={})=>{r.writeHead(s,{"content-type":"application/json; charset=utf-8",...h});r.end(JSON.stringify(d));},fail=(r,e,s=400)=>reply(r,{error:e},s);
function cookies(req){const o={};for(const p of(req.headers.cookie||"").split(";")){const i=p.indexOf("=");if(i>0)try{o[p.slice(0,i).trim()]=decodeURIComponent(p.slice(i+1).trim())}catch{}}return o}
const session=req=>sessions.get(cookies(req).noise_session)||null, cookie=t=>`noise_session=${encodeURIComponent(t)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`;
async function body(req){let s="";for await(const c of req){s+=c;if(s.length>1e6)throw Error("body too large")}try{return s?JSON.parse(s):{}}catch{return{}}}
function makePuzzle(n,difficulty){
 const shapes=["house","diamond","star","zigzag","random","crystal","flower"];
 const shape=shapes[Math.floor(Math.random()*shapes.length)];
 const polygon=shape==="house"?[[180,570],[180,310],[500,90],[820,310],[820,570],[180,570]]:
 shape==="diamond"?[[500,65],[900,350],[500,635],[100,350],[500,65]]:
 shape==="star"?Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,r=i%2?165:390;return[500+Math.cos(a)*r,350+Math.sin(a)*r]}):
 shape==="zigzag"?[[90,130],[300,90],[180,310],[440,250],[330,500],[610,420],[530,650],[900,560]]:
 shape==="crystal"?[[330,70],[700,100],[920,340],[700,610],[300,640],[80,350]]:
 shape==="flower"?Array.from({length:12},(_,i)=>{const a=-Math.PI/2+i*Math.PI/6,r=i%2?245:390;return[500+Math.cos(a)*r,350+Math.sin(a)*r]}):null;
 const rand=()=>Math.random();
 function pointOnShape(){
  if(shape==="random")return{x:85+rand()*830,y:65+rand()*570};
  const edges=polygon.length-1,k=Math.floor(rand()*edges),t=.12+rand()*.76,A=polygon[k],B=polygon[k+1];
  return{x:A[0]+(B[0]-A[0])*t+(rand()-.5)*30,y:A[1]+(B[1]-A[1])*t+(rand()-.5)*30};
 }
 function cross(a,b,c,d){const cross2=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);const x1=cross2(a,b,c),x2=cross2(a,b,d),x3=cross2(c,d,a),x4=cross2(c,d,b);return x1*x2 < -1 && x3*x4 < -1;}
 const target=difficulty==="easy"?Math.max(1,Math.floor(n*.18)):difficulty==="medium"?Math.max(2,Math.floor(n*.5)):Math.max(4,Math.floor(n*.95));
 let chosen=null;
 for(let attempt=0;attempt<180;attempt++){
  const nodes=Array.from({length:n*2},()=>pointOnShape());
  let order=nodes.map((p,i)=>({i,a:Math.atan2(p.y-350,p.x-500)})).sort((a,b)=>a.a-b.a).map(v=>v.i);
  if(difficulty==="medium"){for(let k=order.length-1;k>0;k--){const j=Math.floor(rand()*(k+1));[order[k],order[j]]=[order[j],order[k]]}}
  const pairs=[];
  for(let i=0;i<n;i++){const a=difficulty==="hard"?order[i]:order[i*2],b=difficulty==="hard"?order[i+n]:order[i*2+1];pairs.push({a,b,z:rand()})}
  // Make the actual blockers endpoint-on-thread contacts, never line crossings.
  // A higher thread's endpoint is placed directly on a lower thread.
  const pointBlockTarget=Math.min(Math.floor(n/2),difficulty==="easy"?Math.max(1,Math.floor(n*.15)):difficulty==="medium"?Math.max(2,Math.floor(n*.32)):Math.max(3,Math.floor(n*.5)));
  pairs.sort((a,b)=>a.z-b.z);
  for(let k=0;k<pointBlockTarget;k++){
   const lower=pairs[k],upper=pairs[n-1-k],a=nodes[lower.a],b=nodes[lower.b],t=.38+rand()*.24;
   nodes[upper.a]={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
  }
  let crossings=0;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(cross(nodes[pairs[i].a],nodes[pairs[i].b],nodes[pairs[j].a],nodes[pairs[j].b]))crossings++;
  if(!chosen||crossings>chosen.crossings)chosen={nodes,pairs,crossings};
  if(crossings>=target)break;
 }
 const nodes=chosen.nodes;
 const sorted=chosen.pairs.sort((a,b)=>a.z-b.z);
 const threads=sorted.map((p,i)=>({id:"t"+i,a:p.a,b:p.b,color:COLORS[i%COLORS.length],blockers:[]}));
 const pointOnSegment=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;if(!len2)return Math.hypot(p.x-a.x,p.y-a.y)<=4;const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len2));return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy))<=4};
 for(let i=0;i<threads.length;i++)for(let j=i+1;j<threads.length;j++){
  const lower=threads[i],upper=threads[j],a=nodes[lower.a],b=nodes[lower.b];
  if(pointOnSegment(nodes[upper.a],a,b)||pointOnSegment(nodes[upper.b],a,b))lower.blockers.push(upper.id);
 }
 return{width:1000,height:700,shape,nodes,threads,crossings:chosen.crossings};
}
function view(p){let elapsedMs=p.elapsedMs;if(p.status==="playing"&&game.status==="running"&&p.startedAt)elapsedMs=Math.max(0,Date.now()-p.startedAt-(p.pausedTotal||0));else if(p.status==="playing"&&game.status==="paused"&&p.startedAt)elapsedMs=Math.max(0,game.pausedAt-p.startedAt-(p.pausedTotal||0));return{id:p.id,name:p.name,status:p.status,elapsedMs,moves:p.moves||0,errors:p.errors||0,attempts:p.attempts||0,finishedAt:p.finishedAt,puzzle:p.puzzle?{...p.puzzle,threads:p.puzzle.threads.map(t=>({...t,removed:p.removed.includes(t.id)}))}:null,removed:p.removed||[]};}
function state(admin=false){return{status:game.status,threadCount:game.threadCount,difficulty:game.difficulty,round:game.round,players:game.players.map(view),...(admin?{history:game.history,startedAt:game.startedAt,roundId:game.roundId}:{})};}
function broadcast(){for(const ws of clients)if(ws.readyState===1)try{ws.send(JSON.stringify(state(ws.session?.role==="admin")))}catch{}}
const playerFor=s=>s?.role==="player"?game.players.find(p=>p.id===s.playerId):null;
const normalizePlayerName=value=>String(value??"").normalize("NFKC").replace(/[\u0640\u064B-\u065F\u0670]/g,"").replace(/\s+/g," ").trim().toLocaleLowerCase("ar");
async function staticFile(req,res){let p=decodeURIComponent(new URL(req.url,"http://local").pathname);if(p==="/")p="/index.html";const f=path.resolve(root,"."+p);if(!f.startsWith(root+path.sep))return fail(res,"غير مصرح",403);try{const b=await readFile(f),e=path.extname(f);res.writeHead(200,{"content-type":({".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8"}[e]||"application/octet-stream"),"cache-control":e===".html"?"no-cache":"public,max-age=300"});res.end(b)}catch{fail(res,"الصفحة غير موجودة",404)}}
async function handle(req,res){
 const u=new URL(req.url,"http://local"),p=u.pathname,m=req.method,s=session(req),admin=s?.role==="admin",me=playerFor(s);
 if(p==="/api/health")return reply(res,{ok:true,service:"NOISE Bubble Rush",mode:"sequential-thread-puzzle"});
 if(!p.startsWith("/api/"))return staticFile(req,res);
 if(p==="/api/state"&&m==="GET")return reply(res,state(admin));
 if(p==="/api/me"&&m==="GET")return reply(res,{role:s?.role||null,player:me?view(me):null,gameStatus:game.status});
 if(p==="/api/players"&&m==="GET")return reply(res,{players:game.players.map(p=>({id:p.id,name:p.name,status:p.status}))});
 if(p==="/api/admin/login"&&m==="POST"){const b=await body(req),expected=String(process.env.ADMIN_CODE||"");if(!expected.trim())return fail(res,"لم يتم ضبط رمز المشرف في إعدادات الخادم",503);if(String(b.code||"")!==expected)return fail(res,"رمز المشرف غير صحيح",401);const t=randomUUID();sessions.set(t,{role:"admin"});return reply(res,{ok:true},200,{"set-cookie":cookie(t)})}
 if(p==="/api/player/enter"&&m==="POST"){const b=await body(req),name=normalizePlayerName(b.name),id=String(b.id||"");const x=game.players.find(v=>(id&&v.id===id)||(!id&&name&&normalizePlayerName(v.name)===name));if(!x)return fail(res,"الاسم غير مسجل في قائمة هذه المسابقة. تأكد أن المشرف أضافه في هذه الجولة ثم حدّث الصفحة.",404);const t=randomUUID();sessions.set(t,{role:"player",playerId:x.id});return reply(res,{ok:true,player:view(x)},200,{"set-cookie":cookie(t)})}
 if(p==="/api/logout"&&m==="POST"){sessions.delete(cookies(req).noise_session);return reply(res,{ok:true},200,{"set-cookie":"noise_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"})}
 if(p.startsWith("/api/admin/")&&!admin)return fail(res,"غير مصرح",401);
 if(p==="/api/admin/players"&&m==="POST"){if(game.status!=="lobby")return fail(res,"أعد الجولة قبل إضافة اللاعبين",409);const name=String((await body(req)).name||"").trim();if(!name||name.length>32)return fail(res,"اكتب اسمًا من 1 إلى 32 حرفًا");if(game.players.some(x=>normalizePlayerName(x.name)===normalizePlayerName(name)))return fail(res,"الاسم مسجل مسبقًا (تجاهل اختلاف المسافات والتشكيل وحالة الأحرف)",409);game.players.push({id:randomUUID(),name,status:"waiting",moves:0,errors:0,attempts:0,removed:[],puzzle:null});broadcast();return reply(res,{ok:true})}
 if(p.startsWith("/api/admin/players/")&&m==="DELETE"){const id=p.split("/").pop();if(!game.players.some(x=>x.id===id))return fail(res,"اللاعب غير موجود",404);game.players=game.players.filter(x=>x.id!==id);for(const [token,ss] of sessions)if(ss.role==="player"&&ss.playerId===id)sessions.delete(token);broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/refresh"&&m==="POST"){for(const [token,ss] of sessions){if(ss.role==="player")sessions.delete(token)}game.status="lobby";game.round=0;game.roundId=null;game.startedAt=null;game.pausedAt=null;game.pausedTotal=0;game.players=[];game.history=[];broadcast();return reply(res,{ok:true,message:"تم تجهيز مسابقة جديدة وطرد جميع اللاعبين"})}
 if(p.startsWith("/api/admin/players/")&&m==="DELETE"){const id=p.split("/").pop();if(!game.players.some(x=>x.id===id))return fail(res,"اللاعب غير موجود",404);game.players=game.players.filter(x=>x.id!==id);for(const [token,ss] of sessions)if(ss.role==="player"&&ss.playerId===id)sessions.delete(token);broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/config"&&m==="POST"){if(game.status!=="lobby")return fail(res,"أعد الجولة أولًا",409);const b=await body(req),n=Number(b.threadCount),d=String(b.difficulty||"medium");if(!Number.isInteger(n)||n<MIN||n>MAX)return fail(res,"عدد الخيوط يجب أن يكون بين 2 و30");if(!["easy","medium","hard"].includes(d))return fail(res,"مستوى الصعوبة غير صحيح");game.threadCount=n;game.difficulty=d;broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/start"&&m==="POST"){if(!game.players.length)return fail(res,"أضف لاعبين أولًا");if(game.status!=="lobby")return fail(res,"أعد الجولة الحالية أولًا",409);game.status="running";game.round++;game.startedAt=Date.now();game.roundId=randomUUID();for(const x of game.players)Object.assign(x,{status:"playing",moves:0,errors:0,attempts:0,removed:[],elapsedMs:null,startedAt:game.startedAt,puzzle:makePuzzle(game.threadCount,game.difficulty)});broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/pause"&&m==="POST"){if(game.status==="running"){game.status="paused";game.pausedAt=Date.now()}else if(game.status==="paused"){game.status="running";game.pausedTotal=(game.pausedTotal||0)+Date.now()-game.pausedAt;game.pausedAt=null}else return fail(res,"لا توجد جولة نشطة",409);broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/reset"&&m==="POST"){game.status="lobby";game.roundId=null;game.startedAt=null;game.pausedAt=null;game.pausedTotal=0;for(const x of game.players)Object.assign(x,{status:"waiting",moves:0,errors:0,attempts:0,removed:[],elapsedMs:null,puzzle:null});broadcast();return reply(res,{ok:true})}
 if(p==="/api/player/attempt"&&m==="POST"){if(!me)return fail(res,"سجّل دخولك كلاعب",401);if(game.status!=="running"||me.status!=="playing"||!me.puzzle)return fail(res,"اللعبة ليست نشطة",409);const id=String((await body(req)).threadId),t=me.puzzle.threads.find(x=>x.id===id);if(!t||me.removed.includes(id))return fail(res,"هذا الخيط غير متاح",400);const blocked=t.blockers.some(b=>!me.removed.includes(b));me.attempts++;me.moves++;if(blocked){me.errors++;if(me.errors>=3){me.removed=[];me.errors=0;me.moves=0;me.attempts=0;me.elapsedMs=null;me.finishedAt=null;me.startedAt=Date.now();broadcast();return reply(res,{ok:true,reset:true,message:"ثلاثة أخطاء! أُعيد لغزك من البداية دون التأثير على بقية اللاعبين",player:view(me)})}broadcast();return reply(res,{ok:true,blocked:true,errors:me.errors,message:"هذا الخيط محجوب بخيط آخر. حاول ترتيب الفك بشكل صحيح.",player:view(me)})}
 me.removed.push(id);if(me.removed.length===game.threadCount){me.status="finished";me.elapsedMs=Date.now()-me.startedAt-(me.pausedTotal||0);me.finishedAt=new Date().toISOString();game.history.push({round:game.round,playerId:me.id,name:me.name,elapsedMs:me.elapsedMs,moves:me.moves,finishedAt:me.finishedAt})}broadcast();return reply(res,{ok:true,completed:me.status==="finished",player:view(me)})}
 if(p==="/api/history"&&m==="GET")return reply(res,{results:game.history});
 return fail(res,"المسار غير موجود",404);
}
const server=http.createServer((q,r)=>handle(q,r).catch(e=>{console.error(e);if(!r.headersSent)fail(r,"حدث خطأ في الخادم",500)})),wss=new WebSocketServer({noServer:true});
server.on("upgrade",(req,socket,head)=>{if(new URL(req.url,"http://local").pathname!=="/api/live"){socket.destroy();return}wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req))});
wss.on("connection",(ws,req)=>{ws.session=session(req);clients.add(ws);ws.send(JSON.stringify(state(ws.session?.role==="admin")));ws.on("close",()=>clients.delete(ws));ws.on("error",()=>clients.delete(ws))});
server.listen(PORT,"0.0.0.0",()=>console.log("NOISE Bubble Rush listening on "+PORT));
