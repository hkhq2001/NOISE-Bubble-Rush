require("dotenv").config();
const express = require("express");
const http = require("http");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const { Server } = require("socket.io");
const crypto = require("crypto");
const path = require("path");
const { validatePaths } = require("./game-logic");

const app = express(), server = http.createServer(app);
const io = new Server(server, { cors: { origin: false } });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false });
const sessionMiddleware = session({
  store: new PgSession({ pool, createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || "development-only-change-me",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 1000*60*60*24*7 }
});
app.use(express.json({limit:"100kb"})); app.use(sessionMiddleware); app.use(express.static(path.join(__dirname,"public")));
io.engine.use(sessionMiddleware);

const PUZZLES = {
  easy: { label:"سهل", size:5, pairs:[
    {c:"#ef5350",a:0,b:4},{c:"#3988ed",a:20,b:24},{c:"#36ad75",a:10,b:14}
  ]},
  medium: { label:"متوسط", size:6, pairs:[
    {c:"#ef5350",a:0,b:5},{c:"#3988ed",a:30,b:35},{c:"#36ad75",a:12,b:17},{c:"#f0b82e",a:18,b:23}
  ]},
  hard: { label:"صعب", size:7, pairs:[
    {c:"#ef5350",a:0,b:42},{c:"#3988ed",a:1,b:43},{c:"#36ad75",a:2,b:44},{c:"#f0b82e",a:3,b:45},{c:"#a16ad6",a:4,b:46}
  ]},
  pro: { label:"احترافي", size:8, pairs:[
    {c:"#ef5350",a:0,b:56},{c:"#3988ed",a:1,b:57},{c:"#36ad75",a:2,b:58},{c:"#f0b82e",a:3,b:59},{c:"#a16ad6",a:4,b:60},{c:"#ed72ae",a:5,b:61}
  ]}
};
let game = { status:"lobby", difficulty:"easy", round:0, players:[], startedAt:null, pausedAt:null, pausedTotal:0, roundId:null };
const publicPlayer = p => ({id:p.id,name:p.name,status:p.status,elapsedMs:p.elapsedMs,errors:p.errors,resets:p.resets,totalErrors:p.totalErrors||0,connectedPairs:Array.isArray(p.paths)?p.paths.length:0,finishedAt:p.finishedAt});
function snapshot(){ return {status:game.status,difficulty:game.difficulty,level:PUZZLES[game.difficulty].label,round:game.round,players:game.players.map(publicPlayer)}; }
function broadcast(){ io.emit("state",snapshot()); }

async function saveGame(){
  const saved = {
    status: game.status === "running" ? "paused" : game.status,
    difficulty: game.difficulty, round: game.round, startedAt: game.startedAt,
    pausedAt: game.status === "running" ? Date.now() : game.pausedAt,
    pausedTotal: game.pausedTotal, roundId: game.roundId,
    players: game.players.map(p => ({...p, pausedAt: game.status === "running" && p.status === "playing" ? Date.now() : p.pausedAt, paths: Array.isArray(p.paths) ? p.paths : []}))
  };
  await pool.query(`INSERT INTO game_state(id,state,updated_at) VALUES(1,$1::jsonb,now())
    ON CONFLICT(id) DO UPDATE SET state=EXCLUDED.state,updated_at=now()`, [JSON.stringify(saved)]);
}

async function init(){
  await pool.query(`CREATE TABLE IF NOT EXISTS players(id text primary key,name text unique not null,created_at timestamptz default now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS rounds(id serial primary key,status text not null,difficulty text not null,created_at timestamptz default now(),ended_at timestamptz)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS results(id bigserial primary key,round_id integer references rounds(id),player_id text,name text,elapsed_ms bigint,errors integer,resets integer,created_at timestamptz default now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS game_state(id integer primary key check(id=1),state jsonb not null,updated_at timestamptz default now())`);
  const {rows}=await pool.query("SELECT id,name FROM players ORDER BY created_at");
  game.players=rows.map(x=>({id:x.id,name:x.name,status:"waiting",elapsedMs:null,errors:0,resets:0,totalErrors:0,finishedAt:null,paths:[]}));
  const saved=await pool.query("SELECT state FROM game_state WHERE id=1");
  if(saved.rows[0]?.state){
    const s=saved.rows[0].state;
    if(PUZZLES[s.difficulty]){
      game={...game,status:s.status==="running"?"paused":(s.status||"lobby"),difficulty:s.difficulty,round:s.round||0,startedAt:s.startedAt||null,pausedAt:s.status==="running"?Date.now():(s.pausedAt||null),pausedTotal:s.pausedTotal||0,roundId:s.roundId||null};
      const restored=new Map((s.players||[]).map(p=>[p.id,p]));
      game.players=game.players.map(base=>({...base,...(restored.get(base.id)||{}),status:(restored.get(base.id)?.status==="playing"&&s.status==="running")?"playing":(restored.get(base.id)?.status||base.status),pausedAt:s.status==="running"?Date.now():(restored.get(base.id)?.pausedAt||null),paths:restored.get(base.id)?.paths||[]}));
    }
  }
}

const requireAdmin=(req,res,next)=>req.session.role==="admin"?next():res.status(401).json({error:"غير مصرح"});
const requirePlayer=(req,res,next)=>req.session.role==="player" && game.players.some(p=>p.id===req.session.playerId)?next():res.status(401).json({error:"اختر لاعبًا مسجلًا"});
app.get("/api/health",(req,res)=>res.json({ok:true,service:"NOISE Bubble Rush"}));
app.get("/api/state",(req,res)=>res.json(snapshot()));
app.post("/api/admin/login",(req,res)=>{
  if(!process.env.ADMIN_CODE) return res.status(503).json({error:"لم يتم ضبط ADMIN_CODE في إعدادات الخادم"});
  const supplied=String(req.body.code||""), expected=String(process.env.ADMIN_CODE);
  if(!supplied || Buffer.byteLength(supplied)!==Buffer.byteLength(expected) || !crypto.timingSafeEqual(Buffer.from(supplied),Buffer.from(expected))) return res.status(401).json({error:"رمز المشرف غير صحيح"});
  req.session.regenerate(err=>{if(err)return res.status(500).json({error:"تعذر إنشاء جلسة آمنة"});req.session.role="admin";req.session.save(e=>{if(e)return res.status(500).json({error:"تعذر حفظ الجلسة"});res.json({ok:true,state:snapshot()});});});
});
app.post("/api/player/enter",(req,res)=>{
  const p=game.players.find(x=>x.id===req.body.id);
  if(!p) return res.status(404).json({error:"الاسم غير مسجل"});
  req.session.regenerate(err=>{if(err)return res.status(500).json({error:"تعذر إنشاء جلسة آمنة"});req.session.role="player";req.session.playerId=p.id;req.session.save(e=>{if(e)return res.status(500).json({error:"تعذر حفظ الجلسة"});res.json({ok:true,player:publicPlayer(p),paths:p.paths||[],puzzle:PUZZLES[game.difficulty],gameStatus:game.status});});});
});
app.post("/api/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/players",(req,res)=>res.json({players:game.players.map(publicPlayer)}));
app.post("/api/admin/players",requireAdmin,async(req,res)=>{
  const name=String(req.body.name||"").trim();
  if(!name||name.length>32)return res.status(400).json({error:"اكتب اسمًا من 1 إلى 32 حرفًا"});
  const id=crypto.randomUUID();
  try{await pool.query("INSERT INTO players(id,name) VALUES($1,$2)",[id,name]);game.players.push({id,name,status:"waiting",elapsedMs:null,errors:0,resets:0,totalErrors:0,finishedAt:null,paths:[]});await saveGame();broadcast();res.json({ok:true,players:game.players.map(publicPlayer)});}
  catch(e){res.status(409).json({error:"الاسم موجود مسبقًا"});}
});
app.delete("/api/admin/players/:id",requireAdmin,async(req,res)=>{
  if(game.status!=="lobby")return res.status(409).json({error:"أعد الجولة إلى غرفة الانتظار قبل حذف لاعب"});
  await pool.query("DELETE FROM players WHERE id=$1",[req.params.id]);game.players=game.players.filter(p=>p.id!==req.params.id);await saveGame();broadcast();res.json({ok:true});
});
app.post("/api/admin/config",requireAdmin,async(req,res)=>{
  if(game.status!=="lobby")return res.status(409).json({error:"أعد الجولة إلى غرفة الانتظار أولًا"});
  if(!PUZZLES[req.body.difficulty])return res.status(400).json({error:"مستوى غير صالح"});
  game.difficulty=req.body.difficulty;await saveGame();broadcast();res.json({ok:true});
});
app.post("/api/admin/start",requireAdmin,async(req,res)=>{
  if(!game.players.length)return res.status(400).json({error:"أضف لاعبين أولًا"});
  if(game.status!=="lobby")return res.status(409).json({error:"أعد الجولة الحالية قبل بدء جولة جديدة"});
  game.status="running";game.round++;game.startedAt=Date.now();game.pausedAt=null;game.pausedTotal=0;
  const rr=await pool.query("INSERT INTO rounds(status,difficulty) VALUES($1,$2) RETURNING id",["running",game.difficulty]);game.roundId=rr.rows[0].id;
  for(const p of game.players){p.status="playing";p.elapsedMs=null;p.errors=0;p.resets=0;p.totalErrors=0;p.finishedAt=null;p.startedAt=game.startedAt;p.pausedTotal=0;p.pausedAt=null;p.paths=[];}
  await saveGame();broadcast();res.json({ok:true});
});
app.post("/api/admin/pause",requireAdmin,async(req,res)=>{
  if(game.status==="running"){
    game.status="paused";game.pausedAt=Date.now();
    for(const p of game.players)if(p.status==="playing")p.pausedAt=game.pausedAt;
  }else if(game.status==="paused"){
    const now=Date.now();game.pausedTotal+=now-game.pausedAt;
    for(const p of game.players)if(p.status==="playing"&&p.pausedAt){p.pausedTotal=(p.pausedTotal||0)+(now-p.pausedAt);p.pausedAt=null;}
    game.pausedAt=null;game.status="running";
  }else return res.status(409).json({error:"لا توجد جولة نشطة لإيقافها"});
  await saveGame();broadcast();res.json({ok:true,status:game.status});
});
app.post("/api/admin/reset",requireAdmin,async(req,res)=>{
  game.status="lobby";
  if(game.roundId)await pool.query("UPDATE rounds SET status=$1,ended_at=now() WHERE id=$2",["reset",game.roundId]);
  game.roundId=null;game.startedAt=null;game.pausedAt=null;game.pausedTotal=0;
  for(const p of game.players){p.status="waiting";p.elapsedMs=null;p.errors=0;p.resets=0;p.totalErrors=0;p.finishedAt=null;p.paths=[];}
  await saveGame();broadcast();res.json({ok:true});
});
app.post("/api/player/progress",requirePlayer,async(req,res)=>{
  const p=game.players.find(x=>x.id===req.session.playerId);
  if(game.status!=="running"||p.status!=="playing")return res.status(409).json({error:"اللعبة ليست نشطة"});
  const puzzle=PUZZLES[game.difficulty], paths=req.body.paths;
  const valid=validatePaths(paths,puzzle);
  if(!valid){
    p.errors++;p.totalErrors=(p.totalErrors||0)+1;
    if(p.errors>=3){p.resets++;p.errors=0;p.paths=[];p.startedAt=Date.now();p.pausedTotal=0;p.pausedAt=null;}
    await saveGame();broadcast();return res.json({ok:true,valid:false,reset:p.resets,player:publicPlayer(p)});
  }
  p.paths=paths;p.status="finished";p.elapsedMs=Math.max(0,Date.now()-p.startedAt-(p.pausedTotal||0));p.finishedAt=new Date().toISOString();
  await pool.query("INSERT INTO results(round_id,player_id,name,elapsed_ms,errors,resets) VALUES($1,$2,$3,$4,$5,$6)",[game.roundId,p.id,p.name,p.elapsedMs,p.totalErrors||p.errors,p.resets]);
  await saveGame();broadcast();res.json({ok:true,valid:true,player:publicPlayer(p)});
});
app.get("/api/leaderboard",async(req,res)=>{
  const done=game.players.filter(p=>p.status==="finished").sort((a,b)=>a.elapsedMs-b.elapsedMs||(a.totalErrors||a.errors)-(b.totalErrors||b.errors));
  res.json({finished:done.map((p,i)=>({...publicPlayer(p),rank:i+1})),players:game.players.length});
});
io.on("connection",socket=>{socket.emit("state",snapshot());});
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
const port=process.env.PORT||3000;
init().then(()=>server.listen(port,"0.0.0.0",()=>console.log("Bubble Rush listening on",port))).catch(e=>{console.error(e);process.exit(1);});
