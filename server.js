import http from "node:http";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {WebSocketServer} from "ws";
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),"public"),PORT=Number(process.env.PORT||10000);
const COLORS=["#ff3b5f","#22a7ff","#20d6a1","#ffc247","#a879ff","#ff70bd","#8bdc3f","#ff8747","#48e0e8","#d4e34a","#bd76ff","#ff6688"],MIN=2,MAX=100;
const ROUND_MS=60000;const game={status:"lobby",threadCount:12,difficulty:"medium",round:0,players:[],history:[],startedAt:null,pausedAt:null,pausedTotal:0,roundId:null},sessions=new Map(),clients=new Set();
const reply=(r,d,s=200,h={})=>{r.writeHead(s,{"content-type":"application/json; charset=utf-8",...h});r.end(JSON.stringify(d));},fail=(r,e,s=400)=>reply(r,{error:e},s);
function cookies(req){const o={};for(const p of(req.headers.cookie||"").split(";")){const i=p.indexOf("=");if(i>0)try{o[p.slice(0,i).trim()]=decodeURIComponent(p.slice(i+1).trim())}catch{}}return o}
const session=req=>sessions.get(cookies(req).noise_session)||null, cookie=t=>`noise_session=${encodeURIComponent(t)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`;
async function body(req){let s="";for await(const c of req){s+=c;if(s.length>1e6)throw Error("body too large")}try{return s?JSON.parse(s):{}}catch{return{}}}
function makePuzzle(n,difficulty){
 const shapes=["star","house","airplane","car","flower","cloud","diamond","crystal","zigzag","random"];
 const shape=shapes[Math.floor(Math.random()*shapes.length)];
 const polygon=shape==="house"?[[180,570],[180,310],[500,90],[820,310],[820,570],[180,570]]:
 shape==="diamond"?[[500,65],[900,350],[500,635],[100,350],[500,65]]:
 shape==="star"?Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,r=i%2?165:390;return[500+Math.cos(a)*r,350+Math.sin(a)*r]}):
 shape==="zigzag"?[[90,130],[300,90],[180,310],[440,250],[330,500],[610,420],[530,650],[900,560]]:
 shape==="crystal"?[[330,70],[700,100],[920,340],[700,610],[300,640],[80,350]]:
 shape==="flower"?Array.from({length:16},(_,i)=>{const a=-Math.PI/2+i*Math.PI/8,r=i%2?190:365;return[500+Math.cos(a)*r,350+Math.sin(a)*r]}):
 shape==="airplane"?[[500,55],[565,275],[900,390],[900,455],[565,405],[550,625],[650,675],[650,710],[500,665],[350,710],[350,675],[435,625],[435,405],[100,455],[100,390],[435,275],[500,55]]:
 shape==="car"?[[145,470],[190,365],[300,300],[700,300],[810,365],[855,470],[900,490],[900,585],[100,585],[100,490],[145,470]]:
 shape==="cloud"?Array.from({length:24},(_,i)=>{const a=-Math.PI/2+i*Math.PI/12;const r=[290,300,320,360,390,360,330,350,390,360,320,300,290,300,320,360,390,360,330,350,390,360,320,300][i];return[500+Math.cos(a)*r,350+Math.sin(a)*r]}):null;
 const rand=()=>Math.random();
 function pointOnShape(){
  if(shape==="random")return{x:85+rand()*830,y:65+rand()*570};
  const edges=polygon.length-1,k=Math.floor(rand()*edges),t=.12+rand()*.76,A=polygon[k],B=polygon[k+1];
  return{x:A[0]+(B[0]-A[0])*t+(rand()-.5)*30,y:A[1]+(B[1]-A[1])*t+(rand()-.5)*30};
 }
 function cross(a,b,c,d){const cross2=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);const x1=cross2(a,b,c),x2=cross2(a,b,d),x3=cross2(c,d,a),x4=cross2(c,d,b);return x1*x2 < -1 && x3*x4 < -1;}
 const target=difficulty==="easy"?Math.max(1,Math.floor(n*.12)):difficulty==="medium"?Math.max(2,Math.floor(n*.32)):Math.max(3,Math.floor(n*.58));
 let chosen=null;
 for(let attempt=0;attempt<180;attempt++){
  const nodes=Array.from({length:n*2},()=>pointOnShape());
  let order=nodes.map((p,i)=>({i,a:Math.atan2(p.y-350,p.x-500)})).sort((a,b)=>a.a-b.a).map(v=>v.i);
  if(difficulty==="medium"){for(let k=order.length-1;k>0;k--){const j=Math.floor(rand()*(k+1));[order[k],order[j]]=[order[j],order[k]]}}
  const pairs=[];
  for(let i=0;i<n;i++){const a=difficulty==="hard"?order[i]:order[i*2],b=difficulty==="hard"?order[i+n]:order[i*2+1];pairs.push({a,b,z:rand()})}
  pairs.sort((a,b)=>a.z-b.z);
  let crossings=0;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(cross(nodes[pairs[i].a],nodes[pairs[i].b],nodes[pairs[j].a],nodes[pairs[j].b]))crossings++;
  if(!chosen||crossings>chosen.crossings)chosen={nodes,pairs,crossings};
  if(crossings>=target)break;
 }
 const nodes=chosen.nodes;
 const sorted=chosen.pairs.sort((a,b)=>a.z-b.z);
 const threads=sorted.map((p,i)=>({id:"t"+i,a:p.a,b:p.b,color:COLORS[i%COLORS.length],layer:i}));
 // Layering is explicit: a higher thread physically lies above and obstructs a lower one.
 return{width:1000,height:700,shape,outline:polygon||[],nodes,threads,crossings:chosen.crossings};
}
function segmentsCross(a,b,c,d){
 const orient=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
 const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);
 return o1*o2 < -1 && o3*o4 < -1;
}
function activeBlockers(puzzle,thread,removed){
 const a=puzzle.nodes[thread.a],b=puzzle.nodes[thread.b];
 return puzzle.threads.filter(other=>other.id!==thread.id&&!removed.includes(other.id)&&other.layer>thread.layer)
  .filter(other=>segmentsCross(a,b,puzzle.nodes[other.a],puzzle.nodes[other.b])).map(other=>other.id);
}
function view(p){let elapsedMs=p.elapsedMs;if(p.status==="playing"&&game.status==="running"&&p.startedAt)elapsedMs=Math.max(0,Date.now()-p.startedAt-(p.pausedTotal||0));else if(p.status==="playing"&&game.status==="paused"&&p.startedAt)elapsedMs=Math.max(0,game.pausedAt-p.startedAt-(p.pausedTotal||0));return{id:p.id,name:p.name,status:p.status,elapsedMs,moves:p.moves||0,errors:p.errors||0,totalErrors:p.totalErrors||0,attempts:p.attempts||0,finishedAt:p.finishedAt,puzzle:p.puzzle?{...p.puzzle,threads:p.puzzle.threads.map(t=>({...t,blockers:activeBlockers(p.puzzle,t,p.removed||[]),removed:(p.removed||[]).includes(t.id)}))}:null,removed:p.removed||[]};}
function roundElapsed(){if(!game.startedAt)return 0;const now=game.status==="paused"?game.pausedAt:Date.now();return Math.max(0,now-game.startedAt-(game.pausedTotal||0))}
function closeRoundIfExpired(){if(game.status==="running"&&roundElapsed()>=ROUND_MS){game.status="ended";for(const p of game.players){if(p.status==="playing"){p.status="timedout";p.elapsedMs=ROUND_MS;p.finishedAt=new Date().toISOString();game.history.push({round:game.round,playerId:p.id,name:p.name,elapsedMs:ROUND_MS,moves:p.moves,removedCount:(p.removed||[]).length,completed:false,finishedAt:p.finishedAt})}}broadcast();}}
function state(admin=false){closeRoundIfExpired();return{status:game.status,threadCount:game.threadCount,difficulty:game.difficulty,round:game.round,roundRemainingMs:Math.max(0,ROUND_MS-roundElapsed()),roundDurationMs:ROUND_MS,players:game.players.map(view),...(admin?{history:game.history,startedAt:game.startedAt,roundId:game.roundId}:{})};}
function broadcast(){for(const ws of clients)if(ws.readyState===1)try{ws.send(JSON.stringify(state(ws.session?.role==="admin")))}catch{}}
const playerFor=s=>s?.role==="player"?game.players.find(p=>p.id===s.playerId):null;
const normalizePlayerName=value=>String(value??"").normalize("NFKC").replace(/[\u0640\u064B-\u065F\u0670]/g,"").replace(/\s+/g," ").trim().toLocaleLowerCase("ar");
async function staticFile(req,res){let p=decodeURIComponent(new URL(req.url,"http://local").pathname);if(p==="/")p="/index.html";const f=path.resolve(root,"."+p);if(!f.startsWith(root+path.sep))return fail(res,"غير مصرح",403);try{const b=await readFile(f),e=path.extname(f);res.writeHead(200,{"content-type":({".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8"}[e]||"application/octet-stream"),"cache-control":e===".html"?"no-cache":"public,max-age=300"});res.end(b)}catch{fail(res,"الصفحة غير موجودة",404)}}
async function handle(req,res){
 const u=new URL(req.url,"http://local"),p=u.pathname,m=req.method,s=session(req),admin=s?.role==="admin",me=playerFor(s);
 if(p==="/api/health")return reply(res,{ok:true,service:"NOISE Bubble Rush",mode:"line-tangle-paired-balls"});
 if(!p.startsWith("/api/"))return staticFile(req,res);
 if(p==="/api/state"&&m==="GET")return reply(res,state(admin));
 if(p==="/api/me"&&m==="GET")return reply(res,{role:s?.role||null,player:me?view(me):null,gameStatus:game.status});
 if(p==="/api/players"&&m==="GET")return reply(res,{players:game.players.map(p=>({id:p.id,name:p.name,status:p.status}))});
 if(p==="/api/admin/login"&&m==="POST"){const b=await body(req),expected=String(process.env.ADMIN_CODE||"");if(!expected.trim())return fail(res,"لم يتم ضبط رمز المشرف في إعدادات الخادم",503);if(String(b.code||"")!==expected)return fail(res,"رمز المشرف غير صحيح",401);const t=randomUUID();sessions.set(t,{role:"admin"});return reply(res,{ok:true},200,{"set-cookie":cookie(t)})}
 if(p==="/api/player/enter"&&m==="POST"){const b=await body(req),name=normalizePlayerName(b.name),id=String(b.id||"");const x=game.players.find(v=>(id&&v.id===id)||(!id&&name&&normalizePlayerName(v.name)===name));if(!x)return fail(res,"الاسم غير مسجل في قائمة هذه المسابقة. تأكد أن المشرف أضافه في هذه الجولة ثم حدّث الصفحة.",404);const t=randomUUID();sessions.set(t,{role:"player",playerId:x.id});return reply(res,{ok:true,player:view(x)},200,{"set-cookie":cookie(t)})}
 if(p==="/api/logout"&&m==="POST"){sessions.delete(cookies(req).noise_session);return reply(res,{ok:true},200,{"set-cookie":"noise_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"})}
 if(p.startsWith("/api/admin/")&&!admin)return fail(res,"غير مصرح",401);
 if(p==="/api/admin/players"&&m==="POST"){if(game.status!=="lobby")return fail(res,"أعد الجولة قبل إضافة اللاعبين",409);const name=String((await body(req)).name||"").trim();if(!name||name.length>32)return fail(res,"اكتب اسمًا من 1 إلى 32 حرفًا");if(game.players.some(x=>normalizePlayerName(x.name)===normalizePlayerName(name)))return fail(res,"الاسم مسجل مسبقًا (تجاهل اختلاف المسافات والتشكيل وحالة الأحرف)",409);game.players.push({id:randomUUID(),name,status:"waiting",moves:0,errors:0,totalErrors:0,attempts:0,removed:[],puzzle:null});broadcast();return reply(res,{ok:true})}
 if(p.startsWith("/api/admin/players/")&&m==="DELETE"){const id=p.split("/").pop();if(!game.players.some(x=>x.id===id))return fail(res,"اللاعب غير موجود",404);game.players=game.players.filter(x=>x.id!==id);for(const [token,ss] of sessions)if(ss.role==="player"&&ss.playerId===id)sessions.delete(token);broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/refresh"&&m==="POST"){for(const [token,ss] of sessions){if(ss.role==="player")sessions.delete(token)}game.status="lobby";game.round=0;game.roundId=null;game.startedAt=null;game.pausedAt=null;game.pausedTotal=0;game.players=[];game.history=[];broadcast();return reply(res,{ok:true,message:"تم تجهيز مسابقة جديدة وطرد جميع اللاعبين"})}
 if(p.startsWith("/api/admin/players/")&&m==="DELETE"){const id=p.split("/").pop();if(!game.players.some(x=>x.id===id))return fail(res,"اللاعب غير موجود",404);game.players=game.players.filter(x=>x.id!==id);for(const [token,ss] of sessions)if(ss.role==="player"&&ss.playerId===id)sessions.delete(token);broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/config"&&m==="POST"){if(game.status!=="lobby")return fail(res,"أعد الجولة أولًا",409);const b=await body(req),n=Number(b.threadCount),d=String(b.difficulty||"medium");if(!Number.isInteger(n)||n<MIN||n>MAX)return fail(res,"عدد الخيوط يجب أن يكون بين 2 و100");if(!["easy","medium","hard"].includes(d))return fail(res,"مستوى الصعوبة غير صحيح");game.threadCount=n;game.difficulty=d;broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/start"&&m==="POST"){if(!game.players.length)return fail(res,"أضف لاعبين أولًا");if(game.status!=="lobby")return fail(res,"أعد الجولة الحالية أولًا",409);game.status="running";game.round++;game.startedAt=Date.now();game.pausedTotal=0;game.pausedAt=null;game.roundId=randomUUID();for(const x of game.players)Object.assign(x,{status:"playing",moves:0,errors:0,attempts:0,removed:[],elapsedMs:null,startedAt:game.startedAt,puzzle:makePuzzle(game.threadCount,game.difficulty)});broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/pause"&&m==="POST"){if(game.status==="running"){game.status="paused";game.pausedAt=Date.now()}else if(game.status==="paused"){game.status="running";game.pausedTotal=(game.pausedTotal||0)+Date.now()-game.pausedAt;game.pausedAt=null}else return fail(res,"لا توجد جولة نشطة",409);broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/reset"&&m==="POST"){game.status="lobby";game.roundId=null;game.startedAt=null;game.pausedAt=null;game.pausedTotal=0;for(const x of game.players)Object.assign(x,{status:"waiting",moves:0,errors:0,attempts:0,removed:[],elapsedMs:null,puzzle:null});broadcast();return reply(res,{ok:true})}
 if(p==="/api/player/attempt"&&m==="POST"){closeRoundIfExpired();if(game.status==="ended")return fail(res,"انتهى الوقت المحدد للجولة",409);if(!me)return fail(res,"سجّل دخولك كلاعب",401);if(game.status!=="running"||me.status!=="playing"||!me.puzzle)return fail(res,"اللعبة ليست نشطة",409);const id=String((await body(req)).threadId),t=me.puzzle.threads.find(x=>x.id===id);if(!t||me.removed.includes(id))return fail(res,"هذا الخيط غير متاح",400);const blockers=activeBlockers(me.puzzle,t,me.removed);const blocked=blockers.length>0;me.attempts++;me.moves++;if(blocked){me.errors++;me.totalErrors=(me.totalErrors||0)+1;if(me.errors>=3){me.removed=[];me.errors=0;me.moves=0;me.attempts=0;me.elapsedMs=null;me.finishedAt=null;broadcast();return reply(res,{ok:true,reset:true,message:"ثلاثة أخطاء! أُعيد لغزك من البداية دون التأثير على بقية اللاعبين",player:view(me)})}broadcast();return reply(res,{ok:true,blocked:true,errors:me.errors,message:"هذا الخيط محجوب بخيط آخر. حاول ترتيب الفك بشكل صحيح.",player:view(me)})}
 me.removed.push(id);if(me.removed.length===game.threadCount){me.status="finished";me.elapsedMs=Date.now()-me.startedAt-(me.pausedTotal||0);me.finishedAt=new Date().toISOString();game.history.push({round:game.round,playerId:me.id,name:me.name,elapsedMs:me.elapsedMs,moves:me.moves,finishedAt:me.finishedAt})}broadcast();return reply(res,{ok:true,completed:me.status==="finished",player:view(me)})}
 if(p==="/api/history"&&m==="GET")return reply(res,{results:game.history});
 return fail(res,"المسار غير موجود",404);
}
const server=http.createServer((q,r)=>handle(q,r).catch(e=>{console.error(e);if(!r.headersSent)fail(r,"حدث خطأ في الخادم",500)})),wss=new WebSocketServer({noServer:true});
server.on("upgrade",(req,socket,head)=>{if(new URL(req.url,"http://local").pathname!=="/api/live"){socket.destroy();return}wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req))});
wss.on("connection",(ws,req)=>{ws.session=session(req);clients.add(ws);ws.send(JSON.stringify(state(ws.session?.role==="admin")));ws.on("close",()=>clients.delete(ws));ws.on("error",()=>clients.delete(ws))});
server.listen(PORT,"0.0.0.0",()=>console.log("NOISE Bubble Rush listening on "+PORT));
