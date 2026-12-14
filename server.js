import http from "node:http";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {WebSocketServer} from "ws";
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),"public"),PORT=Number(process.env.PORT||10000);
const MIN=2,MAX=100,ROUNDS=5,DEFAULT_ROUND_MS=15000,MIN_ROUND_MS=5000,MAX_ROUND_MS=120000;
const COLORS=["أحمر","أزرق","أخضر","أصفر","بنفسجي","وردي"];
const HEX=["#e65b68","#4e8bd8","#54a879","#e5b64d","#9674c8","#dc83ae"];
const sessions=new Map(),clients=new Set();
const game={status:"lobby",players:[],round:0,startedAt:null,deadline:null,history:[],challenge:null,roundSettings:Array.from({length:ROUNDS},()=>({type:"auto",difficulty:"medium",durationMs:DEFAULT_ROUND_MS})),roundRanks:[]};
const cookie=t=>`noise_session=${encodeURIComponent(t)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`;
function reply(r,d,s=200,h={}){r.writeHead(s,{"content-type":"application/json; charset=utf-8",...h});r.end(JSON.stringify(d))}
function fail(r,e,s=400){reply(r,{error:e},s)}
function cookies(req){const o={};for(const p of(req.headers.cookie||"").split(";")){const i=p.indexOf("=");if(i>0)try{o[p.slice(0,i).trim()]=decodeURIComponent(p.slice(i+1).trim())}catch{}}return o}
const session=req=>sessions.get(cookies(req).noise_session)||null;
async function body(req){let s="";for await(const c of req){s+=c;if(s.length>1e6)throw Error("body too large")}try{return s?JSON.parse(s):{}}catch{return{}}}
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function makeChallenge(round,selectedType="auto",difficulty="medium"){
 const type=selectedType==="auto"?["tap","odd","order","memory"][Math.floor(Math.random()*4)]:selectedType,base=shuffle(COLORS),level={easy:{tiles:12,sequence:3},medium:{tiles:24,sequence:4},hard:{tiles:36,sequence:6}}[difficulty]||{tiles:24,sequence:4};
 if(type==="tap"){const target=base[0],tiles=Array.from({length:level.tiles},(_,i)=>({id:i,color:i<Math.max(3,Math.floor(level.tiles*.28))?target:base[1+Math.floor(Math.random()*(base.length-1))]}));return{type:"tap",title:"التقط اللون",target,instruction:"اللون المطلوب: "+target+" — اضغط جميع المربعات التي تحمله",tiles:shuffle(tiles),answer:tiles.filter(x=>x.color===target).map(x=>x.id).sort((a,b)=>a-b)}}
 if(type==="odd"){const colors=shuffle(COLORS).slice(0,5),odd=colors[0],tiles=Array.from({length:level.tiles},(_,i)=>({id:i,color:i===Math.floor(level.tiles/2)?odd:colors[1+Math.floor(Math.random()*4)]}));return{type:"odd",title:"اكتشف المختلف",instruction:"اختر المربع المختلف عن بقية المربعات",tiles,answer:Math.floor(level.tiles/2)}}
 if(type==="order"){const sequence=shuffle(COLORS).slice(0,level.sequence);return{type:"order",title:"رتّب الألوان",instruction:"اضغط الألوان بالترتيب الظاهر",sequence,answer:sequence}}
 const sequence=Array.from({length:level.sequence},()=>COLORS[Math.floor(Math.random()*COLORS.length)]);return{type:"memory",title:"اختبر ذاكرتك",instruction:"احفظ التسلسل ثم أدخله بالترتيب",sequence,answer:sequence};
}
function publicChallenge(){if(!game.challenge)return null;const {answer,...safe}=game.challenge;return safe}
function settle(){if(game.status!=="running"||Date.now()<game.deadline)return;for(const p of game.players)if(p.status==="playing"){p.status="missed";p.lastTime=game.roundDurationMs||DEFAULT_ROUND_MS}game.roundRanks=[...game.players].sort((a,b)=>{const ac=a.status==="answered",bc=b.status==="answered";if(ac!==bc)return ac?-1:1;return (a.lastTime??Infinity)-(b.lastTime??Infinity)||(a.errors||0)-(b.errors||0)}).map((p,i)=>({id:p.id,name:p.name,rank:i+1,timeMs:p.lastTime??null,errors:p.errors||0,status:p.status,roundScore:p.roundScore||0}));game.history.push({round:game.round,results:game.roundRanks});if(game.round>=ROUNDS){game.status="ended";game.deadline=null}else{game.status="intermission";game.deadline=null}broadcast()}
function playerView(p){return{id:p.id,name:p.name,status:p.status,score:p.score,roundScore:p.roundScore||0,answer:p.answer??null,elapsedMs:p.lastTime??null,errors:p.errors||0}}
function state(admin=false){settle();return{status:game.status,round:game.round,totalRounds:ROUNDS,remainingMs:game.deadline?Math.max(0,game.deadline-Date.now()):0,roundDurationMs:game.roundDurationMs||DEFAULT_ROUND_MS,challenge:publicChallenge(),roundSettings:game.roundSettings,roundRanks:game.roundRanks,players:game.players.map(p=>({...playerView(p),liveSelection:p.liveSelection||[],progress:p.progress||0})),...(admin?{history:game.history,answer:game.challenge?.answer??null}: {})}}
function broadcast(){for(const ws of clients)if(ws.readyState===1)try{ws.send(JSON.stringify(state(ws.session?.role==="admin")))}catch{}}
const playerFor=s=>s?.role==="player"?game.players.find(p=>p.id===s.playerId):null;
async function staticFile(req,res){let p=decodeURIComponent(new URL(req.url,"http://local").pathname);if(p==="/")p="/index.html";const f=path.resolve(root,"."+p);if(!f.startsWith(root+path.sep))return fail(res,"غير مصرح",403);try{const b=await readFile(f),e=path.extname(f);res.writeHead(200,{"content-type":({".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8"}[e]||"application/octet-stream"),"cache-control":e===".html"?"no-cache":"public,max-age=300"});res.end(b)}catch{fail(res,"الصفحة غير موجودة",404)}}
async function handle(req,res){
 const u=new URL(req.url,"http://local"),p=u.pathname,m=req.method,s=session(req),admin=s?.role==="admin",me=playerFor(s);
 if(p==="/api/health")return reply(res,{ok:true,service:"NOISE CHROMA RUSH"});
 if(!p.startsWith("/api/"))return staticFile(req,res);
 if(p==="/api/state"&&m==="GET")return reply(res,state(admin));
 if(p==="/api/me"&&m==="GET")return reply(res,{role:s?.role||null,player:me?playerView(me):null});
 if(p==="/api/admin/login"&&m==="POST"){const b=await body(req),code=String(process.env.ADMIN_CODE||"");if(!code)return fail(res,"رمز المشرف غير مضبوط على الخادم",503);if(String(b.code||"")!==code)return fail(res,"رمز المشرف غير صحيح",401);const t=randomUUID();sessions.set(t,{role:"admin"});return reply(res,{ok:true},200,{"set-cookie":cookie(t)})}
 if(p==="/api/player/enter"&&m==="POST"){const b=await body(req),name=String(b.name||"").trim(),x=game.players.find(v=>v.name.toLocaleLowerCase()===name.toLocaleLowerCase());if(!x)return fail(res,"اسمك غير موجود في قائمة اللاعبين",404);const t=randomUUID();sessions.set(t,{role:"player",playerId:x.id});return reply(res,{ok:true,player:playerView(x)},200,{"set-cookie":cookie(t)})}
 if(p==="/api/logout"&&m==="POST"){sessions.delete(cookies(req).noise_session);return reply(res,{ok:true},200,{"set-cookie":"noise_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"})}
 if(p.startsWith("/api/admin/")&&!admin)return fail(res,"غير مصرح",401);
 if(p==="/api/admin/players"&&m==="POST"){if(game.status!=="lobby")return fail(res,"لا يمكن إضافة لاعبين بعد بدء المسابقة");if(game.players.length>=MAX)return fail(res,"الحد الأعلى 100 لاعب");const name=String((await body(req)).name||"").trim();if(!name||name.length>32)return fail(res,"اكتب اسم اللاعب");if(game.players.some(x=>x.name.toLocaleLowerCase()===name.toLocaleLowerCase()))return fail(res,"الاسم مسجل مسبقًا");game.players.push({id:randomUUID(),name,status:"waiting",score:0,roundScore:0});broadcast();return reply(res,{ok:true})}
 if(p.startsWith("/api/admin/players/")&&m==="DELETE"){const id=p.split("/").pop();game.players=game.players.filter(x=>x.id!==id);for(const [t,v] of sessions)if(v.playerId===id)sessions.delete(t);broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/settings"&&m==="POST"){if(game.status!=="lobby")return fail(res,"لا يمكن تعديل إعدادات الجولات بعد بدء المسابقة");const b=await body(req);if(!Array.isArray(b.roundSettings)||b.roundSettings.length!==ROUNDS)return fail(res,"أرسل إعدادات الجولات الخمس");for(const [i,x] of b.roundSettings.entries()){if(!["auto","tap","odd","order","memory"].includes(x.type))return fail(res,"نوع تحدٍ غير صالح في الجولة "+(i+1));const seconds=Number(x.seconds);if(!Number.isFinite(seconds)||seconds<5||seconds>120)return fail(res,"وقت الجولة يجب أن يكون بين 5 و120 ثانية")}if(b.roundSettings.some(x=>!["easy","medium","hard"].includes(x.difficulty||"medium")))return fail(res,"مستوى صعوبة غير صالح");game.roundSettings=b.roundSettings.map(x=>({type:x.type,difficulty:x.difficulty||"medium",durationMs:Number(x.seconds)*1000}));broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/start"&&m==="POST"){if(game.players.length<MIN)return fail(res,"أضف لاعبين اثنين على الأقل");if(game.status!=="lobby")return fail(res,"أعد المسابقة أولًا");game.players.forEach(p=>{p.score=0;p.status="playing"});game.round=0;game.status="intermission";return startRound(res)}
 if(p==="/api/admin/next"&&m==="POST"){if(game.status!=="intermission")return fail(res,"الجولة لم تنتهِ بعد");return startRound(res)}
 if(p==="/api/admin/reset-points"&&m==="POST"){game.players.forEach(p=>p.score=0);broadcast();return reply(res,{ok:true})}
 if(p==="/api/admin/reset"&&m==="POST"){game.status="lobby";game.round=0;game.deadline=null;game.challenge=null;game.history=[];game.players.forEach(p=>Object.assign(p,{status:"waiting",score:0,roundScore:0,answer:null,lastTime:null,errors:0}));game.roundRanks=[];broadcast();return reply(res,{ok:true})}
 if(p==="/api/player/progress"&&m==="POST"){settle();if(!me)return fail(res,"سجل دخولك كلاعب",401);if(game.status!=="running"||me.status!=="playing")return fail(res,"انتهى وقت الجولة",409);const b=await body(req);me.liveSelection=Array.isArray(b.selection)?b.selection.slice(0,30):[];me.progress=Number(b.progress)||0;broadcast();return reply(res,{ok:true})}
 if(p==="/api/player/answer"&&m==="POST"){settle();if(!me)return fail(res,"سجل دخولك كلاعب",401);if(game.status!=="running"||me.status!=="playing")return fail(res,"انتهى وقت الجولة",409);const b=await body(req),answer=b.answer,expected=game.challenge.answer;const normalize=x=>JSON.stringify(x);const correct=normalize(answer)===normalize(expected);const elapsed=Math.min(game.roundDurationMs||DEFAULT_ROUND_MS,Date.now()-(game.deadline-(game.roundDurationMs||DEFAULT_ROUND_MS)));const points=correct?Math.max(100,1000-Math.floor(elapsed/30)):0;if(!correct){me.errors=(me.errors||0)+1;broadcast();return reply(res,{ok:true,correct:false,points:0,errors:me.errors,player:playerView(me)})}me.answer=answer;me.roundScore=points;me.score+=points;me.lastTime=elapsed;me.status="answered";if(game.players.every(p=>p.status!=="playing")){game.deadline=Date.now();settle()}broadcast();return reply(res,{ok:true,correct,points,player:playerView(me)})}
 return fail(res,"المسار غير موجود",404);
}
function startRound(res){game.round++;const cfg=game.roundSettings[game.round-1]||{type:"auto",difficulty:"medium",durationMs:DEFAULT_ROUND_MS};game.roundDurationMs=cfg.durationMs;game.challenge=makeChallenge(game.round,cfg.type,cfg.difficulty);game.roundRanks=[];game.status="running";game.deadline=Date.now()+cfg.durationMs;for(const p of game.players)Object.assign(p,{status:"playing",roundScore:0,answer:null,lastTime:null,errors:0,liveSelection:[],progress:0});broadcast();return reply(res,{ok:true})}
const server=http.createServer((q,r)=>handle(q,r).catch(e=>{console.error(e);if(!r.headersSent)fail(r,"حدث خطأ في الخادم",500)})),wss=new WebSocketServer({noServer:true});
server.on("upgrade",(req,socket,head)=>{if(new URL(req.url,"http://local").pathname!=="/api/live"){socket.destroy();return}wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req))});
wss.on("connection",(ws,req)=>{ws.session=session(req);clients.add(ws);ws.send(JSON.stringify(state(ws.session?.role==="admin")));ws.on("close",()=>clients.delete(ws));ws.on("error",()=>clients.delete(ws))});
setInterval(()=>{if(game.status==="running")settle()},250).unref();
server.listen(PORT,"0.0.0.0",()=>console.log("NOISE CHROMA RUSH listening on "+PORT));
