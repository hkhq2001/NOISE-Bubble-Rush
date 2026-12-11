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
 const shapes=["house","airplane","car","flower","cloud","star","diamond","random"];
 const shape=shapes[Math.floor(Math.random()*shapes.length)];
 // Every template is drawn by its strokes; there is deliberately no background silhouette.
 const templates={
 // One continuous stroke per illustration. Threads are cuts of this actual drawing,
 // not random lines placed inside a silhouette.
 house:[[
  [180,570],[180,330],[500,100],[820,330],[820,570],[180,570],
  [180,330],[500,330],[500,100],[500,330],[650,330],[650,455],[500,455],[500,330],
  [330,570],[330,410],[430,410],[430,570],[330,570]
 ]],
 airplane:[[
  [500,65],[500,635],[465,585],[465,485],[120,425],[95,390],[465,455],
  [465,325],[350,235],[350,205],[500,285],[650,205],[650,235],[535,325],
  [535,455],[905,390],[880,425],[535,485],[535,585],[500,635],[500,65]
 ]],
 car:[[
  [110,515],[145,445],[205,405],[280,375],[355,270],[645,270],[720,375],[795,405],[855,445],
  [890,515],[890,575],[820,575],
  ...Array.from({length:25},(_,i)=>{const t=Math.PI-i*Math.PI/24;return[735+65*Math.cos(t),575+65*Math.sin(t)]}),
  [265,575],
  ...Array.from({length:25},(_,i)=>{const t=Math.PI-i*Math.PI/24;return[200+65*Math.cos(t),575+65*Math.sin(t)]}),
  [110,575],[110,515],[280,375],[720,375],[645,270],[355,270],[280,375]
 ]],
 flower:[Array.from({length:241},(_,i)=>{
  const t=i/240*Math.PI*8, r=175*Math.cos(4*t);
  return [500+r*Math.cos(t),300+r*Math.sin(t)];
 }).concat([[500,300],[500,680],[500,575],[405,510],[385,535],[500,610],[615,535],[595,510],[500,575]])],
 cloud:[Array.from({length:121},(_,i)=>{const a=-Math.PI/2+i/120*Math.PI*2;const r=245+55*Math.sin(5*a)+22*Math.sin(9*a);return[500+Math.cos(a)*r,350+Math.sin(a)*r*.72]})],
 star:[Array.from({length:51},(_,i)=>{const a=-Math.PI/2+i/50*Math.PI*2,r=i%2?175:360;return[500+Math.cos(a)*r,350+Math.sin(a)*r]})],
 diamond:[[[500,70],[900,350],[500,630],[100,350],[500,70],[500,350],[900,350],[500,70],[390,350],[500,630],[610,350],[500,70]]],
 random:[Array.from({length:100},(_,i)=>[100+i/99*800,350+Math.sin(i/99*Math.PI*4)*190+Math.sin(i/99*Math.PI*9)*55])]
 };
 const paths=templates[shape];
 const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
 const sampled=[];
 for(const path of paths){
  const pts=[];
  for(let i=0;i<path.length-1;i++){
   const a=path[i],b=path[i+1],steps=Math.max(2,Math.ceil(dist(a,b)/14));
   for(let j=0;j<steps;j++){const t=j/steps;pts.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}
  }
  pts.push(path[path.length-1]);sampled.push(pts);
 }
 // Partition every selected stroke independently. Never let a thread slice cross
 // from one disconnected stroke into another: that was truncating shapes.
 const lengths=sampled.map(p=>p.slice(1).reduce((sum,v,i)=>sum+dist(p[i],v),0));
 const eligible=sampled.map((path,i)=>({path,length:lengths[i],index:i})).sort((a,b)=>b.length-a.length);
 const chosen=(n<eligible.length?eligible.slice(0,n):eligible).sort((a,b)=>a.index-b.index);
 const allocations=chosen.map(x=>({ ...x, count:1 }));
 let remaining=n-allocations.length;
 if(remaining>0){
  const total=allocations.reduce((s,x)=>s+x.length,0);
  const quotas=allocations.map(x=>remaining*x.length/total);
  quotas.forEach((q,i)=>{const whole=Math.floor(q);allocations[i].count+=whole;remaining-=whole});
  const remainders=quotas.map((q,i)=>({i,r:q-Math.floor(q)})).sort((a,b)=>b.r-a.r);
  for(let i=0;i<remaining;i++)allocations[remainders[i].i].count++;
 }
 function pointAt(path,target){
  let walked=0;
  for(let i=1;i<path.length;i++){const seg=dist(path[i-1],path[i]);if(walked+seg>=target){const t=seg?(target-walked)/seg:0;return[path[i-1][0]+(path[i][0]-path[i-1][0])*t,path[i-1][1]+(path[i][1]-path[i-1][1])*t]}walked+=seg}
  return path[path.length-1];
 }
 function slicePath(path,from,to){
  const out=[pointAt(path,from)];let walked=0;
  for(let i=1;i<path.length;i++){walked+=dist(path[i-1],path[i]);if(walked>from+1&&walked<to-1)out.push(path[i])}
  out.push(pointAt(path,to));return out;
 }
 const pieces=[];
 for(const stroke of allocations){
  for(let k=0;k<stroke.count;k++){
   const from=stroke.length*k/stroke.count,to=stroke.length*(k+1)/stroke.count;
   pieces.push(slicePath(stroke.path,from,to));
  }
 }
 if(pieces.length!==n)throw Error("Puzzle thread allocation mismatch");
 const nodes=[],threads=[];
 const layers=pieces.map((_,i)=>i).sort(()=>Math.random()-.5);
 const zByIndex=new Map(layers.map((v,i)=>[v,i]));
 for(let i=0;i<pieces.length;i++){
  const pts=pieces[i],a=nodes.length,b=a+1;
  nodes.push({x:pts[0][0],y:pts[0][1]},{x:pts[pts.length-1][0],y:pts[pts.length-1][1]});
  threads.push({id:"t"+i,a,b,points:pts.map(([x,y])=>({x,y})),color:COLORS[i%COLORS.length],layer:zByIndex.get(i)});
 }
 function lineCross(a,b,c,d){const o=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);return o(a,b,c)*o(a,b,d)<-1&&o(c,d,a)*o(c,d,b)<-1}
 function pathsCross(p,q){for(let i=1;i<p.length;i++)for(let j=1;j<q.length;j++)if(lineCross(p[i-1],p[i],q[j-1],q[j]))return true;return false}
 let crossings=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(pathsCross(threads[i].points,threads[j].points))crossings++;
 // Never publish a puzzle with no real over/under crossing: some smooth templates
 // (for example a cloud or a star) can otherwise produce a board with no blockers.
 const puzzleProbe={nodes,threads};
 const hasPlayableBlocker=()=>threads.some(t=>threads.some(other=>other.id!==t.id&&(Number(other.layer)||0)>(Number(t.layer)||0)&&threadCrossingPoints(puzzleProbe,t,other).length>0));
 if(n>=2&&!hasPlayableBlocker()){
  const a=threads[0],b=threads[1];
  const ends=[
   {x:175,y:185},{x:825,y:515},
   {x:175,y:515},{x:825,y:185}
  ];
  a.points=[ends[0],{x:500,y:350},ends[1]];
  b.points=[ends[2],{x:500,y:350},ends[3]];
  nodes[a.a]=ends[0];nodes[a.b]=ends[1];
  nodes[b.a]=ends[2];nodes[b.b]=ends[3];
  crossings=1;
 }
 // Persist each real over/under dependency on the thread itself. Move validation
 // then uses the same stored relationship as the board view.
 for(const t of threads)t.blockedBy=[];
 for(let i=0;i<threads.length;i++)for(let j=i+1;j<threads.length;j++){
  const a=threads[i],b=threads[j],hits=threadCrossingPoints({nodes,threads},a,b);
  if(hits.length){
   const lower=a.layer<b.layer?a:b,upper=lower===a?b:a;
   lower.blockedBy.push(upper.id);
  }
 }
 // Register the guaranteed crossing explicitly as a final safety net.
 if(n>=2&&!threads.some(t=>t.blockedBy.length)){
  const a=threads[0],b=threads[1],lower=a.layer<b.layer?a:b,upper=lower===a?b:a;
  lower.blockedBy.push(upper.id);
 }
 return{width:1000,height:700,shape,outline:[],nodes,threads,crossings};
}
function segmentsCross(a,b,c,d){
 const orient=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
 const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);
 return o1*o2 < -1 && o3*o4 < -1;
}
function segmentIntersection(a,b,c,d){
 const rx=b.x-a.x,ry=b.y-a.y,sx=d.x-c.x,sy=d.y-c.y;
 const den=rx*sy-ry*sx;
 if(Math.abs(den)<1e-8)return null;
 const qx=c.x-a.x,qy=c.y-a.y;
 const t=(qx*sy-qy*sx)/den,u=(qx*ry-qy*rx)/den,eps=1e-7;
 if(t< -eps||t>1+eps||u< -eps||u>1+eps)return null;
 return{x:a.x+t*rx,y:a.y+t*ry,t,u};
}
function threadCrossingPoints(puzzle,thread,other){
 const a=thread.points||[puzzle.nodes[thread.a],puzzle.nodes[thread.b]];
 const b=other.points||[puzzle.nodes[other.a],puzzle.nodes[other.b]];
 const length=path=>path.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-path[i].x,p.y-path[i].y),0);
 const totalA=length(a),totalB=length(b);
 if(totalA<1e-6||totalB<1e-6)return[];
 const points=[];let walkedA=0;
 for(let i=1;i<a.length;i++){
  const al=Math.hypot(a[i].x-a[i-1].x,a[i].y-a[i-1].y);let walkedB=0;
  for(let j=1;j<b.length;j++){
   const bl=Math.hypot(b[j].x-b[j-1].x,b[j].y-b[j-1].y);
   const hit=segmentIntersection(a[i-1],a[i],b[j-1],b[j]);
   if(hit){
    const pa=(walkedA+hit.t*al)/totalA,pb=(walkedB+hit.u*bl)/totalB;
    // Ignore only the actual endpoints of a whole thread. A crossing at a
    // bend (the end of one segment) is still a real obstruction.
    if(pa>.002&&pa<.998&&pb>.002&&pb<.998&&!points.some(p=>Math.hypot(p.x-hit.x,p.y-hit.y)<4))points.push({x:hit.x,y:hit.y});
   }
   walkedB+=bl;
  }
  walkedA+=al;
 }
 return points;
}
function activeBlockerDetails(puzzle,thread,removed){
 const blockers=[],points=[];
 const explicit=Array.isArray(thread.blockedBy)?thread.blockedBy:[];
 for(const id of explicit){
  if(removed.includes(id))continue;
  const other=puzzle.threads.find(t=>t.id===id);
  if(!other)continue;
  blockers.push(id);
  const hits=threadCrossingPoints(puzzle,thread,other);
  if(hits.length){for(const p of hits)if(!points.some(x=>Math.hypot(x.x-p.x,x.y-p.y)<4))points.push(p);}
  else if(thread.points?.length&&other.points?.length){
   const a=thread.points[Math.floor(thread.points.length/2)],b=other.points[Math.floor(other.points.length/2)];
   points.push({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  }
 }
 return{blockers,points};
}
function view(p){let elapsedMs=p.elapsedMs;if(p.status==="playing"&&game.status==="running"&&p.startedAt)elapsedMs=Math.max(0,Date.now()-p.startedAt-(p.pausedTotal||0));else if(p.status==="playing"&&game.status==="paused"&&p.startedAt)elapsedMs=Math.max(0,game.pausedAt-p.startedAt-(p.pausedTotal||0));return{id:p.id,name:p.name,status:p.status,elapsedMs,moves:p.moves||0,errors:p.errors||0,totalErrors:p.totalErrors||0,attempts:p.attempts||0,finishedAt:p.finishedAt,puzzle:p.puzzle?{...p.puzzle,threads:p.puzzle.threads.map(t=>{const detail=activeBlockerDetails(p.puzzle,t,p.removed||[]);return{...t,blockers:detail.blockers,blockerPoints:detail.points,removed:(p.removed||[]).includes(t.id)}})}:null,removed:p.removed||[]};}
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
 if(p==="/api/player/attempt"&&m==="POST"){closeRoundIfExpired();if(game.status==="ended")return fail(res,"انتهى الوقت المحدد للجولة",409);if(!me)return fail(res,"سجّل دخولك كلاعب",401);if(game.status!=="running"||me.status!=="playing"||!me.puzzle)return fail(res,"اللعبة ليست نشطة",409);const id=String((await body(req)).threadId),t=me.puzzle.threads.find(x=>x.id===id);if(!t||me.removed.includes(id))return fail(res,"هذا الخيط غير متاح",400);const blockers=activeBlockerDetails(me.puzzle,t,me.removed).blockers;const blocked=blockers.length>0;me.attempts++;me.moves++;if(blocked){me.errors++;me.totalErrors=(me.totalErrors||0)+1;if(me.errors>=3){me.removed=[];me.errors=0;me.moves=0;me.attempts=0;me.elapsedMs=null;me.finishedAt=null;broadcast();return reply(res,{ok:true,reset:true,message:"ثلاثة أخطاء! أُعيد لغزك من البداية دون التأثير على بقية اللاعبين",player:view(me)})}broadcast();return reply(res,{ok:true,blocked:true,errors:me.errors,message:"هذا الخيط محجوب بخيط آخر. حاول ترتيب الفك بشكل صحيح.",player:view(me)})}
 me.removed.push(id);if(me.removed.length===game.threadCount){me.status="finished";me.elapsedMs=Date.now()-me.startedAt-(me.pausedTotal||0);me.finishedAt=new Date().toISOString();game.history.push({round:game.round,playerId:me.id,name:me.name,elapsedMs:me.elapsedMs,moves:me.moves,finishedAt:me.finishedAt})}broadcast();return reply(res,{ok:true,completed:me.status==="finished",player:view(me)})}
 if(p==="/api/history"&&m==="GET")return reply(res,{results:game.history});
 return fail(res,"المسار غير موجود",404);
}
const server=http.createServer((q,r)=>handle(q,r).catch(e=>{console.error(e);if(!r.headersSent)fail(r,"حدث خطأ في الخادم",500)})),wss=new WebSocketServer({noServer:true});
server.on("upgrade",(req,socket,head)=>{if(new URL(req.url,"http://local").pathname!=="/api/live"){socket.destroy();return}wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req))});
wss.on("connection",(ws,req)=>{ws.session=session(req);clients.add(ws);ws.send(JSON.stringify(state(ws.session?.role==="admin")));ws.on("close",()=>clients.delete(ws));ws.on("error",()=>clients.delete(ws))});
server.listen(PORT,"0.0.0.0",()=>console.log("NOISE Bubble Rush listening on "+PORT));

// Deployment sync check: continuous line-art puzzle templates.
