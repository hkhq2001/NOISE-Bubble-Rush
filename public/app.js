const $=id=>document.getElementById(id);let state={},player=null,role=null,socket=null,selection=[],memoryShown=false,answered=false,clockTimer=null;
const COLORS=["أحمر","أزرق","أخضر","أصفر","بنفسجي","وردي"],HEX=["#e65b68","#4e8bd8","#54a879","#e5b64d","#9674c8","#dc83ae"];
const colorHex=c=>HEX[COLORS.indexOf(c)]||"#888";
function toast(t){$("toast").textContent=t;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2300)}
function show(id){["home","player","admin","watch"].forEach(x=>$(x).classList.toggle("hidden",x!==id));if(id==="admin")restoreAdmin();render()}
async function api(url,opts={}){const r=await fetch(url,{...opts,credentials:"same-origin",headers:{"Content-Type":"application/json",...(opts.headers||{})}});let j={};try{j=await r.json()}catch{}if(!r.ok)throw Error(j.error||"حدث خطأ");return j}
function connect(){if(socket)socket.close();socket=new WebSocket((location.protocol==="https:"?"wss://":"ws://")+location.host+"/api/live");socket.onmessage=e=>{state=JSON.parse(e.data);render()};socket.onclose=()=>setTimeout(connect,2500)}
async function enter(){try{const j=await api("/api/player/enter",{method:"POST",body:JSON.stringify({name:$("playerName").value.trim()})});player=j.player;role="player";$("playerEntry").classList.add("hidden");$("playerGame").classList.remove("hidden");connect();render()}catch(e){toast(e.message)}}
async function adminLogin(){try{await api("/api/admin/login",{method:"POST",body:JSON.stringify({code:$("adminCode").value})});role="admin";$("adminLogin").classList.add("hidden");$("adminPanel").classList.remove("hidden");connect();render()}catch(e){toast(e.message)}}
async function restoreAdmin(){if(role==="admin")return;try{const j=await api("/api/me");if(j.role==="admin"){role="admin";$("adminLogin").classList.add("hidden");$("adminPanel").classList.remove("hidden");connect()}}catch{}}
async function addPlayer(){try{await api("/api/admin/players",{method:"POST",body:JSON.stringify({name:$("newName").value})});$("newName").value="";toast("تمت إضافة اللاعب")}catch(e){toast(e.message)}}
async function adminAction(a){try{await api("/api/admin/"+a,{method:"POST",body:"{}"});toast("تم تنفيذ الأمر")}catch(e){toast(e.message)}}
async function removePlayer(id){try{await api("/api/admin/players/"+id,{method:"DELETE"});}catch(e){toast(e.message)}}
function rankHtml(){return [...(state.players||[])].sort((a,b)=>b.score-a.score).map((p,i)=>`<div class="rank"><b>${i+1}</b><span>${esc(p.name)}</span><strong>${p.score} نقطة</strong></div>`).join("")||"لا يوجد لاعبون بعد"}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function render(){if(!state.players)return;const p=state.players.find(x=>x.id===player?.id);if(p)player=p;
$("adminOverview").innerHTML=`<div class="stats">الحالة: ${state.status} · الجولة ${state.round}/${state.totalRounds} · اللاعبون ${state.players.length}/100</div>`;
$("adminPlayers").innerHTML=state.players.map(p=>`<div class="playerrow"><span>${esc(p.name)}</span><span>${p.status==="answered"?"أجاب":p.status==="missed"?"انتهى الوقت":p.status==="playing"?"يلعب":"بانتظار البدء"}</span><b>${p.roundScore||0} / ${p.score}</b><button class="mini danger" onclick="removePlayer('${p.id}')">×</button></div>`).join("");
$("adminRanks").innerHTML=rankHtml();$("watchPlayers").innerHTML=state.players.map(p=>`<div class="playerrow"><span>${esc(p.name)}</span><b>${p.status==="answered"?"أنهى الجولة":p.status==="missed"?"لم يجب":"مشارك"}</b><strong>${p.score}</strong></div>`).join("");$("watchRanks").innerHTML=rankHtml();$("watchStatus").textContent=`الجولة ${state.round} من ${state.totalRounds} · ${state.status}`;
if(player){$("roundLabel").textContent=`الجولة ${state.round} / ${state.totalRounds}`;$("myScore").textContent=`${player.score} نقطة · ${player.status==="answered"?"تم تسجيل إجابتك":""}`;renderChallenge(p)}
if(clockTimer)clearInterval(clockTimer);const localDeadline=Date.now()+state.remainingMs;clockTimer=setInterval(()=>{if(state.status==="running")$("clock").textContent=Math.ceil(Math.max(0,localDeadline-Date.now())/1000);},200);
}
function renderChallenge(p){const c=state.challenge;if(!c)return;$("challengeTitle").textContent=c.title;$("challengeText").textContent=c.instruction;
if(state.status!=="running"||p.status!=="playing"){$("answerStatus").textContent=state.status==="intermission"?"انتهت الجولة. انتظر الجولة التالية.":p.status==="answered"?"تم تسجيل إجابتك!":"بانتظار بدء الجولة";return}
$("answerStatus").textContent="";if(c.type==="tap"||c.type==="odd"){$("challengeArea").innerHTML=`<div class="tiles ${c.type}">${c.tiles.map(t=>`<button class="tile ${selection.includes(t.id)?"chosen":""}" style="--tile:${colorHex(t.color)}" onclick="pickTile(${t.id})" aria-label="مربع ${t.id+1}"></button>`).join("")}</div><button onclick="submitAnswer()">تأكيد الإجابة</button>`}
else{$("challengeArea").innerHTML=`<div class="sequence">${c.sequence.map((v,i)=>`<span style="--tile:${colorHex(v)}">${c.type==="memory"&&!memoryShown?"؟":""}</span>`).join("")}</div><p>${c.type==="memory"?"احفظ الألوان ثم اضغط إظهار الإجابة عند الاستعداد":"رتب الألوان بالضغط عليها"}</p><div class="palette">${COLORS.map(v=>`<button style="--tile:${colorHex(v)}" onclick="pickColor('${v}')"></button>`).join("")}</div><div class="chosenseq">${selection.map(v=>`<span style="--tile:${colorHex(v)}"></span>`).join("")}</div><button onclick="submitAnswer()">تأكيد الإجابة</button>`}
}
function pickTile(id){const c=state.challenge;if(c.type==="odd")selection=[id];else selection=selection.includes(id)?selection.filter(x=>x!==id):[...selection,id];renderChallenge(player)}
function pickColor(v){if(selection.length<state.challenge.sequence.length)selection.push(v);renderChallenge(player)}
async function submitAnswer(){if(answered)return;answered=true;const c=state.challenge,answer=(c.type==="tap"?selection.sort((a,b)=>a-b):c.type==="odd"?selection[0]:selection);try{const j=await api("/api/player/answer",{method:"POST",body:JSON.stringify({answer})});$("answerStatus").textContent=j.correct?`إجابة صحيحة! +${j.points} نقطة`:"ليست صحيحة — حاول في الجولة القادمة";toast(j.correct?"أحسنت!":"انتهت المحاولة")}catch(e){toast(e.message)}}
function resetSelection(){selection=[];answered=false;memoryShown=false}
const oldRender=render;render=function(){if(state.round!==window.lastRound){window.lastRound=state.round;resetSelection()}oldRender()};
connect();
