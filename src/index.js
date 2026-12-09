const PUZZLES = {
  easy: { label:"سهل", count:4 },
  medium: { label:"متوسط", count:5 },
  hard: { label:"صعب", count:6 },
  pro: { label:"احترافي", count:7 }
};
const COLORS=["#ef5350","#3988ed","#36ad75","#f0b82e","#a16ad6","#ed72ae"];
const freshGame=()=>({status:"lobby",difficulty:"easy",round:0,players:[],history:[],startedAt:null,pausedAt:null,pausedTotal:0,roundId:null});
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8",...headers}});
const fail=(message,status=400)=>json({error:message},status);
const parseCookie=request=>{const out={};for(const part of(request.headers.get("cookie")||"").split(";")){const i=part.indexOf("=");if(i<0)continue;try{out[part.slice(0,i).trim()]=decodeURIComponent(part.slice(i+1).trim())}catch{}}return out;};
function makePuzzle(difficulty){
  const count=PUZZLES[difficulty].count,nodes=[];
  for(let i=0;i<count*2;i++){const a=(Math.PI*2*i/(count*2))-Math.PI/2;nodes.push({x:500+390*Math.cos(a),y:350+255*Math.sin(a)});}
  const lines=Array.from({length:count},(_,i)=>({a:i,b:i+count,color:COLORS[i%COLORS.length]}));
  return {width:1000,height:700,nodes,lines};
}
function orient(a,b,c){return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)}
function intersects(a,b,c,d){const e=1e-7,o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);return ((o1>e&&o2< -e)||(o1< -e&&o2>e))&&((o3>e&&o4< -e)||(o3< -e&&o4>e));}
function countCrossings(puzzle,positions){
  if(!puzzle||!Array.isArray(positions))return 0;let total=0;
  for(const line of puzzle.lines){const a=positions[line.a],b=positions[line.b];if(Math.hypot(a.x-b.x,a.y-b.y)<120)total++;}
  for(let i=0;i<puzzle.lines.length;i++)for(let j=i+1;j<puzzle.lines.length;j++){
    const a=puzzle.lines[i],b=puzzle.lines[j],a1=positions[a.a],a2=positions[a.b],b1=positions[b.a],b2=positions[b.b];
    if(intersects(a1,a2,b1,b2)){total++;continue;}
    if([a1,a2].some(x=>[b1,b2].some(y=>Math.hypot(x.x-y.x,x.y-y.y)<52)))total++;
  }
  return total;
}
function publicPlayer(p,game){
  let elapsedMs=p.elapsedMs;
  if(p.status==="playing"&&(game.status==="running"||game.status==="paused")&&p.startedAt){const now=game.status==="paused"&&game.pausedAt?game.pausedAt:Date.now();elapsedMs=Math.max(0,now-p.startedAt-(p.pausedTotal||0));}
  return {id:p.id,name:p.name,status:p.status,elapsedMs,intersections:p.intersections??0,moves:p.moves||0,finishedAt:p.finishedAt};
}
function snapshot(game){return {status:game.status,difficulty:game.difficulty,level:PUZZLES[game.difficulty].label,round:game.round,players:game.players.map(p=>publicPlayer(p,game))};}
function adminSnapshot(game){return {...snapshot(game),startedAt:game.startedAt,pausedAt:game.pausedAt,pausedTotal:game.pausedTotal,roundId:game.roundId,players:game.players.map(p=>({...publicPlayer(p,game),puzzle:p.puzzle||null,positions:p.positions||[]})),history:game.history||[]};}
function cookie(token){return `noise_session=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`;}

export class GameRoom {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.queue=Promise.resolve();}
  fetch(request){
    const run=this.queue.then(()=>this.handle(request));
    this.queue=run.then(()=>undefined,()=>undefined);
    return run;
  }
  async getGame(){const game=await this.ctx.storage.get("game")||freshGame();if(!Array.isArray(game.history))game.history=[];return game;}
  broadcast(game){for(const ws of this.ctx.getWebSockets()){try{const meta=ws.deserializeAttachment()||{};ws.send(JSON.stringify(meta.role==="admin"?adminSnapshot(game):snapshot(game)));}catch{}}}
  async save(game){await this.ctx.storage.put("game",game);this.broadcast(game);}
  async session(request){const token=parseCookie(request).noise_session;if(!token)return null;return await this.ctx.storage.get("session:"+token)||null;}
  async handle(request){
    const url=new URL(request.url),path=url.pathname,method=request.method;
    if(path==="/api/health")return json({ok:true,service:"NOISE Bubble Rush",runtime:"Cloudflare Workers",adminCodeConfigured:Boolean(String(this.env.ADMIN_CODE||"").trim()),mode:"line-tangle"});
    const game=await this.getGame(),session=await this.session(request),admin=()=>session?.role==="admin",player=()=>session?.role==="player"?game.players.find(p=>p.id===session.playerId):null;
    const body=async()=>{try{return await request.json()}catch{return {}}};
    if(path==="/api/live"&&request.headers.get("Upgrade")==="websocket"){
      const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.serializeAttachment({role:session?.role||"watcher"});this.ctx.acceptWebSocket(server);server.send(JSON.stringify(admin()?adminSnapshot(game):snapshot(game)));return new Response(null,{status:101,webSocket:client});
    }
    if(path==="/api/state"&&method==="GET")return json(admin()?adminSnapshot(game):snapshot(game));
    if(path==="/api/me"&&method==="GET"){const p=player();return json({role:session?.role||null,playerId:session?.playerId||null,player:p?publicPlayer(p,game):null,puzzle:p?.puzzle||null,positions:p?.positions||[],gameStatus:game.status});}
    if(path==="/api/players"&&method==="GET")return json({players:game.players.map(p=>publicPlayer(p,game))});
    if(path==="/api/admin/login"&&method==="POST"){
      const b=await body(),expected=String(request.headers.get("x-noise-admin-secret")||""),supplied=String(b.code||"");
      if(!expected)return fail("لم يتم ضبط ADMIN_CODE في إعدادات Cloudflare",503);
      if(!supplied||supplied!==expected)return fail("رمز المشرف غير صحيح",401);
      const token=crypto.randomUUID();await this.ctx.storage.put("session:"+token,{role:"admin",createdAt:Date.now()});
      return json({ok:true,state:adminSnapshot(game)},200,{"set-cookie":cookie(token)});
    }
    if(path==="/api/player/enter"&&method==="POST"){
      const b=await body(),p=game.players.find(x=>x.id===b.id);if(!p)return fail("الاسم غير مسجل",404);
      const token=crypto.randomUUID();await this.ctx.storage.put("session:"+token,{role:"player",playerId:p.id,createdAt:Date.now()});
      return json({ok:true,player:publicPlayer(p,game),puzzle:p.puzzle||null,positions:p.positions||[],gameStatus:game.status},200,{"set-cookie":cookie(token)});
    }
    if(path==="/api/logout"&&method==="POST"){const token=parseCookie(request).noise_session;if(token)await this.ctx.storage.delete("session:"+token);return json({ok:true},200,{"set-cookie":"noise_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"});}
    if(path.startsWith("/api/admin/")&&!admin())return fail("غير مصرح",401);
    if(path==="/api/admin/players"&&method==="POST"){
      if(game.status!=="lobby")return fail("أوقف الجولة وأعدها قبل إضافة لاعبين",409);const b=await body(),name=String(b.name||"").trim();if(!name||name.length>32)return fail("اكتب اسمًا من 1 إلى 32 حرفًا");
      if(game.players.some(p=>p.name.toLocaleLowerCase()===name.toLocaleLowerCase()))return fail("الاسم موجود مسبقًا",409);
      game.players.push({id:crypto.randomUUID(),name,status:"waiting",elapsedMs:null,intersections:0,moves:0,finishedAt:null,puzzle:null,positions:[]});await this.save(game);return json({ok:true,players:game.players.map(p=>publicPlayer(p,game))});
    }
    if(path.startsWith("/api/admin/players/")&&method==="DELETE"){
      if(game.status!=="lobby")return fail("أعد الجولة إلى غرفة الانتظار قبل حذف لاعب",409);
      const id=path.split("/").pop();game.players=game.players.filter(p=>p.id!==id);await this.save(game);return json({ok:true});
    }
    if(path==="/api/admin/config"&&method==="POST"){const b=await body();if(game.status!=="lobby")return fail("أعد الجولة إلى غرفة الانتظار أولًا",409);if(!PUZZLES[b.difficulty])return fail("مستوى غير صالح");game.difficulty=b.difficulty;await this.save(game);return json({ok:true});}
    if(path==="/api/admin/start"&&method==="POST"){
      if(!game.players.length)return fail("أضف لاعبين أولًا");if(game.status!=="lobby")return fail("أعد الجولة الحالية قبل بدء جولة جديدة",409);
      game.status="running";game.round++;game.startedAt=Date.now();game.pausedAt=null;game.pausedTotal=0;game.roundId=crypto.randomUUID();
      for(const p of game.players)Object.assign(p,{status:"playing",elapsedMs:null,intersections:countCrossings(makePuzzle(game.difficulty),[]),moves:0,finishedAt:null,startedAt:game.startedAt,pausedTotal:0,pausedAt:null,puzzle:makePuzzle(game.difficulty)});
      for(const p of game.players)p.positions=p.puzzle.nodes.map(n=>({...n})),p.intersections=countCrossings(p.puzzle,p.positions);
      await this.save(game);return json({ok:true});
    }
    if(path==="/api/admin/pause"&&method==="POST"){
      if(game.status==="running"){game.status="paused";game.pausedAt=Date.now();for(const p of game.players)if(p.status==="playing")p.pausedAt=game.pausedAt;}
      else if(game.status==="paused"){const now=Date.now();game.pausedTotal+=(now-game.pausedAt);for(const p of game.players)if(p.status==="playing"&&p.pausedAt){p.pausedTotal=(p.pausedTotal||0)+(now-p.pausedAt);p.pausedAt=null;}game.pausedAt=null;game.status="running";}
      else return fail("لا توجد جولة نشطة لإيقافها",409);await this.save(game);return json({ok:true,status:game.status});
    }
    if(path==="/api/admin/reset"&&method==="POST"){
      game.status="lobby";game.roundId=null;game.startedAt=null;game.pausedAt=null;game.pausedTotal=0;
      for(const p of game.players)Object.assign(p,{status:"waiting",elapsedMs:null,intersections:0,moves:0,finishedAt:null,startedAt:null,pausedAt:null,pausedTotal:0,puzzle:null,positions:[]});
      await this.save(game);return json({ok:true});
    }
    if(path==="/api/player/positions"&&method==="POST"){
      const p=player();if(!p)return fail("اختر لاعبًا مسجلًا",401);
      if(game.status!=="running"||p.status!=="playing"||!p.puzzle)return fail("اللعبة ليست نشطة",409);
      const b=await body(),next=b.positions;
      if(!Array.isArray(next)||next.length!==p.puzzle.nodes.length||next.some(n=>!n||!Number.isFinite(n.x)||!Number.isFinite(n.y)||n.x<25||n.x>975||n.y<25||n.y>675))return fail("حركة غير صالحة");
      p.positions=next.map(n=>({x:n.x,y:n.y}));p.moves=(p.moves||0)+1;p.intersections=countCrossings(p.puzzle,p.positions);
      if(p.intersections===0){p.status="finished";p.elapsedMs=Math.max(0,Date.now()-(p.startedAt||Date.now())-(p.pausedTotal||0));p.finishedAt=new Date().toISOString();game.history.push({round:game.round,playerId:p.id,name:p.name,elapsedMs:p.elapsedMs,moves:p.moves,finishedAt:p.finishedAt});}
      await this.save(game);return json({ok:true,intersections:p.intersections,completed:p.status==="finished",player:publicPlayer(p,game)});
    }
    if(path==="/api/history"&&method==="GET")return json({results:game.history.slice().sort((a,b)=>b.round-a.round||a.elapsedMs-b.elapsedMs)});
    if(path==="/api/leaderboard"&&method==="GET"){const done=game.players.filter(p=>p.status==="finished").sort((a,b)=>a.elapsedMs-b.elapsedMs);return json({finished:done.map((p,i)=>({...publicPlayer(p,game),rank:i+1})),players:game.players.length});}
    return fail("المسار غير موجود",404);
  }
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==="/api/health")return json({ok:true,service:"NOISE Bubble Rush",runtime:"Cloudflare Workers",adminCodeConfigured:Boolean(String(env.ADMIN_CODE||"").trim()),mode:"line-tangle"});
    if(url.pathname.startsWith("/api/")){
      const id=env.GAME_ROOM.idFromName("noise-bubble-rush-main");
      if(url.pathname==="/api/admin/login"&&request.method==="POST"){const headers=new Headers(request.headers);headers.set("x-noise-admin-secret",String(env.ADMIN_CODE||""));request=new Request(request,{headers});}
      return env.GAME_ROOM.get(id).fetch(request);
    }
    return env.ASSETS.fetch(request);
  }
};