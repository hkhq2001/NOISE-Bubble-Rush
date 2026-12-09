import { validatePaths } from "../game-logic.js";

const PUZZLES = {
  easy: { label:"سهل", size:5, pairs:[{c:"#ef5350",a:0,b:4},{c:"#3988ed",a:20,b:24},{c:"#36ad75",a:10,b:14}] },
  medium: { label:"متوسط", size:6, pairs:[{c:"#ef5350",a:0,b:5},{c:"#3988ed",a:30,b:35},{c:"#36ad75",a:12,b:17},{c:"#f0b82e",a:18,b:23}] },
  hard: { label:"صعب", size:7, pairs:[{c:"#ef5350",a:0,b:42},{c:"#3988ed",a:1,b:43},{c:"#36ad75",a:2,b:44},{c:"#f0b82e",a:3,b:45},{c:"#a16ad6",a:4,b:46}] },
  pro: { label:"احترافي", size:8, pairs:[{c:"#ef5350",a:0,b:56},{c:"#3988ed",a:1,b:57},{c:"#36ad75",a:2,b:58},{c:"#f0b82e",a:3,b:59},{c:"#a16ad6",a:4,b:60},{c:"#ed72ae",a:5,b:61}] }
};
const freshGame = () => ({status:"lobby",difficulty:"easy",round:0,players:[],history:[],startedAt:null,pausedAt:null,pausedTotal:0,roundId:null});
const json = (data,status=200,headers={}) => new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8",...headers}});
const fail = (message,status=400) => json({error:message},status);
const parseCookie = request => {
  const out={};
  for(const part of (request.headers.get("cookie")||"").split(";")){
    const i=part.indexOf("="); if(i<0) continue;
    try{out[part.slice(0,i).trim()]=decodeURIComponent(part.slice(i+1).trim())}catch{}
  }
  return out;
};
function publicPlayer(p,game){
  let elapsedMs=p.elapsedMs;
  if(p.status==="playing"&&(game.status==="running"||game.status==="paused")&&p.startedAt){const now=game.status==="paused"&&game.pausedAt?game.pausedAt:Date.now();elapsedMs=Math.max(0,now-p.startedAt-(p.pausedTotal||0));}
  return {id:p.id,name:p.name,status:p.status,elapsedMs,errors:p.errors,resets:p.resets,totalErrors:p.totalErrors||0,connectedPairs:Array.isArray(p.paths)?p.paths.length:0,finishedAt:p.finishedAt};
}
function snapshot(game){
  return {status:game.status,difficulty:game.difficulty,level:PUZZLES[game.difficulty].label,round:game.round,players:game.players.map(p=>publicPlayer(p,game))};
}
function adminSnapshot(game){
  return {...snapshot(game),startedAt:game.startedAt,pausedAt:game.pausedAt,pausedTotal:game.pausedTotal,roundId:game.roundId,
    players:game.players.map(p=>({...publicPlayer(p,game),paths:p.paths||[],startedAt:p.startedAt||null,pausedAt:p.pausedAt||null,pausedTotal:p.pausedTotal||0})) ,
    history:game.history||[]};
}
function cookie(token){return `noise_session=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`;}

export class GameRoom {
  constructor(ctx,env){this.ctx=ctx;this.env=env}
  async getGame(){const game=await this.ctx.storage.get("game")||freshGame();if(!Array.isArray(game.history))game.history=[];return game}
  broadcast(game){
    for(const ws of this.ctx.getWebSockets()){
      try{
        const meta=ws.deserializeAttachment()||{};
        ws.send(JSON.stringify(meta.role==="admin"?adminSnapshot(game):snapshot(game)));
      }catch{}
    }
  }
  async save(game){await this.ctx.storage.put("game",game);this.broadcast(game)}
  async session(request){const token=parseCookie(request).noise_session;if(!token)return null;return await this.ctx.storage.get("session:"+token)||null}
  async fetch(request){
    const url=new URL(request.url),path=url.pathname,method=request.method;
    if(path==="/api/health")return json({ok:true,service:"NOISE Bubble Rush",runtime:"Cloudflare Workers",adminCodeConfigured:Boolean(String(this.env.ADMIN_CODE||"").trim())});
    const game=await this.getGame(),session=await this.session(request);
    const admin=()=>session?.role==="admin";
    const player=()=>session?.role==="player"?game.players.find(p=>p.id===session.playerId):null;
    const body=async()=>{try{return await request.json()}catch{return {}}};

    if(path==="/api/live"&&request.headers.get("Upgrade")==="websocket"){
      const pair=new WebSocketPair(),client=pair[0],server=pair[1];
      server.serializeAttachment({role:session?.role||"watcher"});
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify(admin()?adminSnapshot(game):snapshot(game)));
      return new Response(null,{status:101,webSocket:client});
    }
    if(path==="/api/state"&&method==="GET")return json(admin()?adminSnapshot(game):snapshot(game));
    if(path==="/api/me"&&method==="GET"){
      const p=player();
      return json({role:session?.role||null,playerId:session?.playerId||null,player:p?publicPlayer(p,game):null,paths:p?.paths||[],puzzle:p?PUZZLES[game.difficulty]:null,gameStatus:game.status});
    }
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
      return json({ok:true,player:publicPlayer(p,game),paths:p.paths||[],puzzle:PUZZLES[game.difficulty],gameStatus:game.status},200,{"set-cookie":cookie(token)});
    }
    if(path==="/api/logout"&&method==="POST"){
      const token=parseCookie(request).noise_session;if(token)await this.ctx.storage.delete("session:"+token);
      return json({ok:true},200,{"set-cookie":"noise_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"});
    }
    if(path.startsWith("/api/admin/")&&!admin())return fail("غير مصرح",401);
    if(path==="/api/admin/players"&&method==="POST"){
      const b=await body(),name=String(b.name||"").trim();if(!name||name.length>32)return fail("اكتب اسمًا من 1 إلى 32 حرفًا");
      if(game.players.some(p=>p.name.toLocaleLowerCase()===name.toLocaleLowerCase()))return fail("الاسم موجود مسبقًا",409);
      game.players.push({id:crypto.randomUUID(),name,status:"waiting",elapsedMs:null,errors:0,resets:0,totalErrors:0,finishedAt:null,paths:[]});
      await this.save(game);return json({ok:true,players:game.players.map(p=>publicPlayer(p,game))});
    }
    if(path.startsWith("/api/admin/players/")&&method==="DELETE"){
      if(game.status!=="lobby")return fail("أعد الجولة إلى غرفة الانتظار قبل حذف لاعب",409);
      const id=path.split("/").pop();game.players=game.players.filter(p=>p.id!==id);await this.save(game);return json({ok:true});
    }
    if(path==="/api/admin/config"&&method==="POST"){
      const b=await body();if(game.status!=="lobby")return fail("أعد الجولة إلى غرفة الانتظار أولًا",409);
      if(!PUZZLES[b.difficulty])return fail("مستوى غير صالح");
      game.difficulty=b.difficulty;await this.save(game);return json({ok:true});
    }
    if(path==="/api/admin/start"&&method==="POST"){
      if(!game.players.length)return fail("أضف لاعبين أولًا");if(game.status!=="lobby")return fail("أعد الجولة الحالية قبل بدء جولة جديدة",409);
      game.status="running";game.round++;game.startedAt=Date.now();game.pausedAt=null;game.pausedTotal=0;game.roundId=crypto.randomUUID();
      for(const p of game.players)Object.assign(p,{status:"playing",elapsedMs:null,errors:0,resets:0,totalErrors:0,finishedAt:null,startedAt:game.startedAt,pausedTotal:0,pausedAt:null,paths:[]});
      await this.save(game);return json({ok:true});
    }
    if(path==="/api/admin/pause"&&method==="POST"){
      if(game.status==="running"){game.status="paused";game.pausedAt=Date.now();for(const p of game.players)if(p.status==="playing")p.pausedAt=game.pausedAt}
      else if(game.status==="paused"){
        const now=Date.now();game.pausedTotal+=(now-game.pausedAt);
        for(const p of game.players)if(p.status==="playing"&&p.pausedAt){p.pausedTotal=(p.pausedTotal||0)+(now-p.pausedAt);p.pausedAt=null}
        game.pausedAt=null;game.status="running";
      }else return fail("لا توجد جولة نشطة لإيقافها",409);
      await this.save(game);return json({ok:true,status:game.status});
    }
    if(path==="/api/admin/reset"&&method==="POST"){
      game.status="lobby";game.roundId=null;game.startedAt=null;game.pausedAt=null;game.pausedTotal=0;
      for(const p of game.players)Object.assign(p,{status:"waiting",elapsedMs:null,errors:0,resets:0,totalErrors:0,finishedAt:null,startedAt:null,pausedAt:null,pausedTotal:0,paths:[]});
      await this.save(game);return json({ok:true});
    }
    if(path==="/api/player/check"&&method==="POST"){
      const p=player();if(!p)return fail("اختر لاعبًا مسجلًا",401);
      if(game.status!=="running"||p.status!=="playing")return fail("اللعبة ليست نشطة",409);
      p.errors=(p.errors||0)+1;p.totalErrors=(p.totalErrors||0)+1;
      let reset=false;
      if(p.errors>=3){
        p.resets=(p.resets||0)+1;p.errors=0;p.paths=[];p.startedAt=Date.now();p.pausedTotal=0;p.pausedAt=null;reset=true;
      }
      await this.save(game);
      return json({ok:true,reset,player:{...publicPlayer(p,game),paths:p.paths||[]}});
    }
    if(path==="/api/player/progress"&&method==="POST"){
      const p=player();if(!p)return fail("اختر لاعبًا مسجلًا",401);
      if(game.status!=="running"||p.status!=="playing")return fail("اللعبة ليست نشطة",409);
      const b=await body(),submitted=Array.isArray(b.paths)?b.paths:[];
      if(!validatePaths(submitted,PUZZLES[game.difficulty],true)){
        p.errors=(p.errors||0)+1;p.totalErrors=(p.totalErrors||0)+1;
        if(p.errors>=3){p.resets=(p.resets||0)+1;p.errors=0;p.paths=[];p.startedAt=Date.now();p.pausedTotal=0;p.pausedAt=null;}
        await this.save(game);return json({ok:true,valid:false,reset:p.resets,player:{...publicPlayer(p,game),paths:p.paths||[]}});
      }
      p.paths=submitted;
      const completed=validatePaths(submitted,PUZZLES[game.difficulty],false);
      if(completed){
        p.status="finished";p.elapsedMs=Math.max(0,Date.now()-(p.startedAt||Date.now())-(p.pausedTotal||0));
        p.finishedAt=new Date().toISOString();
        game.history.push({round:game.round,playerId:p.id,name:p.name,elapsedMs:p.elapsedMs,errors:p.totalErrors||0,resets:p.resets||0,finishedAt:p.finishedAt});
      }
      await this.save(game);
      return json({ok:true,valid:true,completed,player:publicPlayer(p,game)});
    }
    if(path==="/api/history"&&method==="GET")return json({results:game.history.slice().sort((a,b)=>b.round-a.round||a.elapsedMs-b.elapsedMs)});
    if(path==="/api/leaderboard"&&method==="GET"){
      const done=game.players.filter(p=>p.status==="finished").sort((a,b)=>a.elapsedMs-b.elapsedMs||(a.totalErrors||a.errors)-(b.totalErrors||b.errors));
      return json({finished:done.map((p,i)=>({...publicPlayer(p,game),rank:i+1})),players:game.players.length});
    }
    return fail("المسار غير موجود",404);
  }
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==="/api/health"){
      return json({ok:true,service:"NOISE Bubble Rush",runtime:"Cloudflare Workers",adminCodeConfigured:Boolean(String(env.ADMIN_CODE||"").trim())});
    }
    if(url.pathname.startsWith("/api/")){
      const id=env.GAME_ROOM.idFromName("noise-bubble-rush-main");
      if(url.pathname==="/api/admin/login"&&request.method==="POST"){
        const headers=new Headers(request.headers);
        headers.set("x-noise-admin-secret",String(env.ADMIN_CODE||""));
        request=new Request(request,{headers});
      }
      return env.GAME_ROOM.get(id).fetch(request);
    }
    return env.ASSETS.fetch(request);
  }
};
