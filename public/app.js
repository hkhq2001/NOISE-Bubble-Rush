const $=id=>document.getElementById(id);
let state={},player=null,startAt=0,baseElapsed=0,tick=null,paths=[],activePath=null,puzzle=null,dragging=false,liveSocket=null;
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2400)}
function show(id){
  ['home','player','admin','watch'].forEach(x=>$(x).classList.toggle('hidden',x!==id));
  if(id==='player')loadNames();if(id==='watch')renderState();if(id==='admin')restoreAdmin();
}
async function api(url,opts={}){
  const r=await fetch(url,{...opts,headers:{'Content-Type':'application/json',...(opts.headers||{})}});
  let j={};try{j=await r.json()}catch{}
  if(!r.ok)throw Error(j.error||'حدث خطأ');return j;
}
async function loadNames(){
  try{const j=await api('/api/players');$('playerNames').innerHTML='';
    j.players.forEach(p=>{const b=document.createElement('button');b.textContent=p.name;b.onclick=()=>enter(p.id);$('playerNames').append(b)});
  }catch(e){toast(e.message)}
}
async function enter(id){
  try{
    const j=await api('/api/player/enter',{method:'POST',body:JSON.stringify({id})});
    player=j.player;puzzle=j.puzzle;paths=Array.isArray(j.paths)?j.paths:[];
    $('playerNames').classList.add('hidden');$('playerGame').classList.remove('hidden');
    $('playerTitle').textContent='أهلًا '+player.name;drawBoard();paintPaths();syncPlayerStatus(j.gameStatus,player.elapsedMs);renderErrors();
    connectLive();
  }catch(e){toast(e.message)}
}
function syncPlayerStatus(s,elapsed=0){
  clearInterval(tick);tick=null;state.status=s;baseElapsed=Number(elapsed)||0;
  if(s==='running')startTimer(baseElapsed);
  else $('timer').textContent=s==='paused'?'متوقفة':s==='lobby'?'بانتظار بدء الجولة':fmt(baseElapsed);
}
function startTimer(elapsed=0){
  clearInterval(tick);baseElapsed=Number(elapsed)||0;startAt=Date.now();
  const update=()=>$('timer').textContent=fmt(baseElapsed+Date.now()-startAt);
  update();tick=setInterval(update,250);
}
function fmt(ms){const s=Math.floor(Math.max(0,ms)/1000);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
function drawBoard(){
  const b=$('board');b.style.gridTemplateColumns=`repeat(${puzzle.size},1fr)`;b.innerHTML='';
  const ends={};puzzle.pairs.forEach((p,i)=>{ends[p.a]={color:p.c,pair:i,side:'a'};ends[p.b]={color:p.c,pair:i,side:'b'}});
  for(let i=0;i<puzzle.size*puzzle.size;i++){
    const c=document.createElement('div');c.className='cell';c.dataset.i=i;const endpoint=ends[i];
    if(endpoint){c.classList.add('endpoint');c.dataset.pair=endpoint.pair;c.dataset.side=endpoint.side;
      const d=document.createElement('div');d.className='bubble';d.style.background=`radial-gradient(circle at 30% 25%,white,${endpoint.color} 45%,${endpoint.color} 80%)`;c.append(d)}
    c.addEventListener('pointerdown',onCellDown);c.addEventListener('pointerenter',onCellEnter);b.append(c);
  }
  b.onpointerup=onBoardUp;b.onpointercancel=onBoardUp;
  toast('ابدأ من الفقاعة الأولى واسحب حتى الفقاعة المطابقة');
}
function onCellDown(e){
  if(!player||player.status!=='playing'||state.status!=='running')return;
  const el=e.currentTarget,idx=+el.dataset.i;if(el.dataset.side!=='a')return;
  activePath={pairIndex:+el.dataset.pair,cells:[idx]};dragging=true;paintPaths();
}
function visitCell(el){
  if(!dragging||!activePath||!el?.classList?.contains('cell'))return;
  const idx=+el.dataset.i,last=activePath.cells.at(-1);if(idx===last)return;
  const size=puzzle.size,dr=Math.abs(Math.floor(idx/size)-Math.floor(last/size)),dc=Math.abs(idx%size-last%size);
  if(dr+dc!==1||activePath.cells.includes(idx))return;
  if(el.dataset.pair!==undefined&&+el.dataset.pair!==activePath.pairIndex)return;
  if(paths.some(p=>p.cells.includes(idx)))return;
  activePath.cells.push(idx);paintPaths();
}
function onCellEnter(e){visitCell(e.currentTarget)}
function onBoardMove(e){
  if(!dragging||!activePath)return;
  const el=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('.cell');
  if(el)visitCell(el);
}
async function onBoardUp(){
  if(!dragging)return;dragging=false;if(!activePath)return;
  const pair=puzzle.pairs[activePath.pairIndex],last=activePath.cells.at(-1);
  if(last===pair.b){
    paths=paths.filter(p=>p.pairIndex!==activePath.pairIndex);paths.push(activePath);
    activePath=null;paintPaths();
    if(paths.length===puzzle.pairs.length)await submitPuzzle();else await syncProgress(false);
  }else{activePath=null;paintPaths();toast('المسار غير مكتمل؛ حاول من الفقاعة الأولى')}
}
function paintPaths(){
  if(!puzzle)return;const colors={};
  [...paths,...(activePath?[activePath]:[])].forEach(p=>p.cells.forEach(i=>colors[i]=puzzle.pairs[p.pairIndex].c));
  document.querySelectorAll('.cell').forEach(el=>{const c=colors[+el.dataset.i];el.style.background=c?`${c}33`:'#f0eadf';el.style.boxShadow=c?`inset 0 0 0 2px ${c}`:'none'});
}
async function syncProgress(showMessage=false){
  try{
    const j=await api('/api/player/progress',{method:'POST',body:JSON.stringify({paths})});
    player=j.player;renderErrors();
    if(!j.valid){
      paths=Array.isArray(player.paths)?player.paths:[];paintPaths();
      if(j.reset){startTimer(0);toast('وصلت إلى 3 أخطاء؛ تمت إعادة لغزك وحدك من البداية')}
      else toast(`المسار غير صحيح — الخطأ ${player.errors} من 3`);
    }else if(showMessage&& !j.completed)toast('تم حفظ تقدمك');
    if(j.completed){clearInterval(tick);tick=null;toast('أحسنت! أكملت اللغز بنجاح')}
    return j;
  }catch(e){toast(e.message);return null}
}
async function submitPuzzle(){
  if(paths.length!==puzzle.pairs.length){
    try{
      const j=await api('/api/player/check',{method:'POST',body:'{}'});
      player=j.player;paths=Array.isArray(player.paths)?player.paths:[];renderErrors();paintPaths();
      if(j.reset){startTimer(0);toast('وصلت إلى 3 أخطاء؛ تمت إعادة لغزك وحدك من البداية')}
      else toast(`الحل غير مكتمل — الخطأ ${player.errors} من 3`);
    }catch(e){toast(e.message)}
    return;
  }
  await syncProgress(false);
}
async function undoPath(){
  if(!paths.length){toast('لا يوجد مسار للتراجع عنه');return}
  paths.pop();paintPaths();await syncProgress(true);
}
function renderErrors(){if(player)$('errors').textContent=`${player.errors} / 3`}
async function restoreAdmin(){
  try{
    const me=await api('/api/me'),yes=me.role==='admin';
    $('adminLogin').classList.toggle('hidden',yes);$('adminPanel').classList.toggle('hidden',!yes);
    if(yes){await renderState();connectLive()}
  }catch(e){}
}
async function adminLogin(){
  try{
    await api('/api/admin/login',{method:'POST',body:JSON.stringify({code:$('adminCode').value})});
    $('adminLogin').classList.add('hidden');$('adminPanel').classList.remove('hidden');$('adminCode').value='';
    await renderState();connectLive();
  }catch(e){toast(e.message)}
}
async function addPlayer(){
  try{await api('/api/admin/players',{method:'POST',body:JSON.stringify({name:$('newName').value})});$('newName').value='';await renderState()}
  catch(e){toast(e.message)}
}
async function adminAction(action){
  try{
    if(action==='start')await api('/api/admin/config',{method:'POST',body:JSON.stringify({difficulty:$('difficulty').value})});
    await api('/api/admin/'+action,{method:'POST',body:'{}'});toast('تم تحديث الجولة');
  }catch(e){toast(e.message)}
}
async function renderState(incoming){
  try{
    state=incoming||await api('/api/state');const list=state.players||[];
    $('watchPlayers').innerHTML=list.map(p=>`<div class="playerline"><span>${esc(p.name)}</span><small>${status(p.status)} · مسارات ${p.connectedPairs||0} · أخطاء ${p.totalErrors??p.errors??0} · إعادات ${p.resets||0} · ${p.elapsedMs==null?'—':fmt(p.elapsedMs)}</small></div>`).join('')||'<p>لا يوجد لاعبون بعد.</p>';
    if(!$('adminPanel').classList.contains('hidden')){
      $('adminOverview').innerHTML=`<div>حالة الجولة: <b>${status(state.status)}</b></div><div>رقم الجولة: <b>${state.round||0}</b></div><div>الصعوبة: <b>${esc(state.level||state.difficulty||'—')}</b></div><div>عدد اللاعبين: <b>${list.length}</b></div>`;
      $('adminPlayers').innerHTML=list.map(p=>{
        const routes=Array.isArray(p.paths)?p.paths.map(route=>`<div class="route-detail">المسار ${route.pairIndex+1}: ${route.cells.join(' ← ')}</div>`).join(''):'';
        return `<div class="playerline admin-player"><div><b>${esc(p.name)}</b><small>${status(p.status)} · ${p.elapsedMs==null?'—':fmt(p.elapsedMs)} · الأخطاء ${p.totalErrors??p.errors??0} · الإعادات ${p.resets||0} · المسارات ${p.connectedPairs||0}</small>${routes}</div><button class="soft" onclick="removePlayer('${p.id}')">حذف</button></div>`;
      }).join('')||'<p>لا يوجد لاعبون بعد.</p>';
      const history=Array.isArray(state.history)?state.history:[];
      $('adminHistory').innerHTML=history.slice().reverse().map(h=>`<div class="playerline"><b>جولة ${h.round} · ${esc(h.name)}</b><small>${fmt(h.elapsedMs)} · أخطاء ${h.errors||0} · إعادات ${h.resets||0}</small></div>`).join('')||'<p>لا توجد نتائج محفوظة بعد.</p>';
    }
    const done=list.filter(p=>p.status==='finished').sort((a,b)=>a.elapsedMs-b.elapsedMs||(a.totalErrors||a.errors)-(b.totalErrors||b.errors));
    $('watchRanks').innerHTML=done.map((p,i)=>`<div class="playerline"><b>${i+1}. ${esc(p.name)}</b><span>${fmt(p.elapsedMs)}</span></div>`).join('')||'<p>لم ينهِ أحد اللغز بعد.</p>';
    if(player){
      const mine=list.find(p=>p.id===player.id);
      if(mine){
        const oldStatus=player.status;player=mine;renderErrors();
        if(mine.status==='playing'&&state.status==='running'&&!tick)startTimer(mine.elapsedMs||0);
        if(state.status==='paused'){clearInterval(tick);tick=null;$('timer').textContent='متوقفة'}
        if(mine.status!=='playing'){clearInterval(tick);tick=null}
        if(mine.status==='waiting'&&oldStatus!=='waiting'){paths=[];paintPaths()}
      }
    }
  }catch(e){}
}
function status(s){return({lobby:'غرفة الانتظار',running:'الجولة جارية',paused:'الجولة متوقفة',waiting:'ينتظر',playing:'يلعب',finished:'أنهى'})[s]||s}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function removePlayer(id){try{await api('/api/admin/players/'+id,{method:'DELETE'});await renderState()}catch(e){toast(e.message)}}
function connectLive(){
  if(liveSocket){const old=liveSocket;liveSocket=null;try{old.close()}catch{}}
  const url=new URL('/api/live',location.href);url.protocol=location.protocol==='https:'?'wss:':'ws:';
  const socket=new WebSocket(url);liveSocket=socket;
  socket.onmessage=e=>{if(liveSocket!==socket)return;try{const s=JSON.parse(e.data);renderState(s)}catch{}};
  socket.onclose=()=>{if(liveSocket!==socket)return;liveSocket=null;setTimeout(()=>{if(!liveSocket)connectLive()},3000)};
  socket.onerror=()=>{try{socket.close()}catch{}};
}
async function restorePlayer(){
  try{
    const me=await api('/api/me');
    if(me.role==='player'&&me.player){
      player=me.player;puzzle=me.puzzle;paths=Array.isArray(me.paths)?me.paths:[];
      $('playerNames').classList.add('hidden');$('playerGame').classList.remove('hidden');
      $('playerTitle').textContent='أهلًا '+player.name;drawBoard();paintPaths();
      syncPlayerStatus(me.gameStatus,player.elapsedMs);renderErrors();connectLive();
    }
  }catch(e){}
}
connectLive();
document.addEventListener('pointermove',onBoardMove,{passive:true});
document.addEventListener('pointerup',onBoardUp);
document.addEventListener('pointercancel',onBoardUp);
setInterval(()=>{
  if(!$('watch').classList.contains('hidden')||!$('admin').classList.contains('hidden')||player)renderState();
},15000);
restorePlayer();
