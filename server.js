import http from "node:http";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {WebSocketServer} from "ws";
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),"public"),PORT=Number(process.env.PORT||10000);
const COLORS=["#ef5350","#3988ed","#36ad75","#f0b82e","#a16ad6","#ed72ae"],MIN=2,MAX=30;
const game={status:"lobby",threadCount:12,difficulty:"medium",round:0,players:[],history:[],startedAt:null,pausedAt:null,roundId:null},sessions=new Map(),clients=new Set();
const reply=(r,d,s=200,h={})=>{r.writeHead(s,{"content-type":"application/json; charset=utf-8",...h});r.end(JSON.stringify(d));},fail=(r,e,s=400)=>reply(r,{error:e},s);
function cookies(req){const o={};for(const p of(req.headers.cookie||"").split(";")){const i=p.indexOf("=");if(i>0)try{o[p.slice(0,i).trim()]=decodeURIComponent(p.slice(i+1).trim())}catch{}}return o}
const session=req=>sessions.get(cookies(req).noise_session)||null, cookie=t=>`noise_session=${encodeURIComponent(t)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`;
async function body(req){let s="";for await(const c of req){s+=c;if(s.length>1e6)throw Error("body too large")}try{return s?JSON.parse(s):{}}catch{return{}}}
function makePuzzle(n,difficulty){
 const level={easy:{cross:.24,tries:12},medium:{cross:.48,tries:42},hard:{cross:.72,tries:110}}[difficulty]||{cross:.48,tries:42};
 const shapes=difficulty==="easy"?["house","diamond","flower"]:difficulty==="medium"?["house","diamond","flower","random"]:["random","maze","flower","house","crystal"];
 const shape=shapes[Math.floor(Math.random()*shapes.length)];
 const rand=()=>Math.random();
 function point(){
  let x,y;
  if(shape==="house"){
   const pts=[[170,570],[170,310],[500,105],[830,310],[830,570]];
   const edges=[[0,1],[1,2],[2,3],[3,4],[4,0]];
   const e=edges[Math.floor(rand()*edges.length)],t=.08+rand()*.84;
   x=pts[e[0]][0]*(1-t)+pts[e[1]][0]*t+(rand()-.5)*90;
   y=pts[e[0]][1]*(1-t)+pts[e[1]][1]*t+(rand()-.5)*90;
  }else if(shape==="diamond"||shape==="crystal"){
   const u=rand()*2-1,v=rand()*2-1;
   const scale=shape==="crystal"?Math.max(Math.abs(u),Math.abs(v)):.5*(Math.abs(u)+Math.abs(v));
   x=500+u*330;y=350+v*255;
   if(scale<.08)return point();
  }else if(shape==="flower"){
   const a=rand()*Math.PI*2,r=125+Math.pow(rand(),.7)*220*(.68+.32*Math.cos(5*a));
   x=500+Math.cos(a)*r;y=350+Math.sin(a)*r*.72;
  }else if(shape==="maze"){
   const band=Math.floor(rand()*5),t=rand();
   x=150+t*700;y=135+band*105+(rand()-.5)*55;
   if(rand()<.5){const z=x;x=150+band*175+(rand()-.5)*55;y=130+rand()*440;}
  }else{
   x=105+rand()*790;y=85+rand()*530;
  }
  return{x:Math.max(65,Math.min(935,x)),y:Math.max(65,Math.min(635,y))};
 }
 function intersects(a,b,c,d){
  const cross=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
  const ab1=cross(a,b,c),ab2=cross(a,b,d),cd1=cross(c,d,a),cd2=cross(c,d,b);
  return ab1*ab2 < -0.5 && cd1*cd2 < -0.5;
 }
 let best=null,bestScore=-1;
 for(let attempt=0;attempt<level.tries;attempt++){
  const pts=Array.from({length:n*2},point);
  const order=pts.map((p,i)=>({i,a:Math.atan2(p.y-350,p.x-500)})).sort((a,b)=>a.a-b.a).map(v=>v.i);
  let pairs;
  if(difficulty==="easy"){pairs=Array.from({length:n},(_,i)=>({a:pts[order[i*2]],b:pts[order[i*2+1]]}));}
  else if(difficulty==="hard"){pairs=Array.from({length:n},(_,i)=>({a:pts[order[i]],b:pts[order[i+n]]}));for(let i=pairs.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[pairs[i],pairs[j]]=[pairs[j],pairs[i]]}}
  else {const shuffled=order.slice();for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]]}pairs=Array.from({length:n},(_,i)=>({a:pts[shuffled[i*2]],b:pts[shuffled[i*2+1]]}));}
  const crossings=Array.from({length:n},()=>Array(n).fill(false));let count=0;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(intersects(pairs[i].a,pairs[i].b,pairs[j].a,pairs[j].b)){crossings[i][j]=true;count++}
  const possible=n*(n-1)/2,ratio=possible?count/possible:0;
  const score=1-Math.abs(ratio-level.cross);
  if(score>bestScore){bestScore=score;best={pts,pairs,crossings,count}}
  if(ratio>=level.cross*.88&&ratio<=level.cross*1.12)break;
 }
 const nodes=best.pts;
 const threads=best.pairs.map((pair,i)=>({id:"t"+i,a:nodes.indexOf(pair.a),b:nodes.indexOf(pair.b),color:COLORS[(i*5+Math.floor(rand()*COLORS.length))%COLORS.length],blockers:best.crossings[i].map((v,j)=>v&&j>i?"t"+j:null).filter(Boolean),layer:i}));
 return{width:1000,height:700,shape,nodes,threads,crossings:best.count,difficulty};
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
 if(p==="/api/player/attempt"&&m==="POST"){if(!me)return fail(res,"سجّل دخولك كلاعب",401);if(game.status!=="running"||me.status!=="playing"||!me.puzzle)return fail(res,"اللعبة ليست نشطة",409);const id=String((await body(req)).threadId),t=me.puzzle.threads.find(x=>x.id===id);if(!t||me.removed.includes(id))return fail(res,"هذا الخيط غير متاح",400);const blocked=t.blockers.some(b=>!me.removed.includes(b));me.attempts++;me.moves++;if(blocked){me.errors++;if(me.errors>=3){me.puzzle=makePuzzle(game.threadCount,game.difficulty);me.removed=[];me.errors=0;me.moves=0;me.attempts=0;me.startedAt=Date.now();broadcast();return reply(res,{ok:true,reset:true,message:"ثلاثة أخطاء! أُعيد لغزك من البداية دون التأثير على بقية اللاعبين",player:view(me)})}broadcast();return reply(res,{ok:true,blocked:true,errors:me.errors,message:"هذا الخيط محجوب بخيط آخر. حاول ترتيب الفك بشكل صحيح.",player:view(me)})}
 me.removed.push(id);if(me.removed.length===game.threadCount){me.status="finished";me.elapsedMs=Date.now()-me.startedAt-(me.pausedTotal||0);me.finishedAt=new Date().toISOString();game.history.push({round:game.round,playerId:me.id,name:me.name,elapsedMs:me.elapsedMs,moves:me.moves,finishedAt:me.finishedAt})}broadcast();return reply(res,{ok:true,completed:me.status==="finished",player:view(me)})}
 if(p==="/api/history"&&m==="GET")return reply(res,{results:game.history});
 return fail(res,"المسار غير موجود",404);
}
const server=http.createServer((q,r)=>handle(q,r).catch(e=>{console.error(e);if(!r.headersSent)fail(r,"حدث خطأ في الخادم",500)})),wss=new WebSocketServer({noServer:true});
server.on("upgrade",(req,socket,head)=>{if(new URL(req.url,"http://local").pathname!=="/api/live"){socket.destroy();return}wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req))});
wss.on("connection",(ws,req)=>{ws.session=session(req);clients.add(ws);ws.send(JSON.stringify(state(ws.session?.role==="admin")));ws.on("close",()=>clients.delete(ws));ws.on("error",()=>clients.delete(ws))});
server.listen(PORT,"0.0.0.0",()=>console.log("NOISE Bubble Rush listening on "+PORT));
