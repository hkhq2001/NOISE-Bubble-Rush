const $=id=>document.getElementById(id);let state={},player=null,liveSocket=null,selectedId=null,selectedEndpoint=null;const animatingThreads=new Set();let celebratedFinishKey='',lastBlockedThreadId=null;
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2600)}
function show(id){['home','player','admin','watch'].forEach(x=>$(x).classList.toggle('hidden',x!==id));if(id==='watch')renderState();if(id==='admin')restoreAdmin()}
async function api(url,opts={}){const r=await fetch(url,{...opts,credentials:'same-origin',headers:{'Content-Type':'application/json',...(opts.headers||{})}});let j={};try{j=await r.json()}catch{}if(!r.ok)throw Error(j.error||'حدث خطأ');return j}
function fmt(ms){let s=Math.floor(Math.max(0,ms||0)/1000);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

async function enter(){try{const j=await api('/api/player/enter',{method:'POST',body:JSON.stringify({name:$('playerName').value.trim()})});player=j.player;show('player');$('playerEntry').classList.add('hidden');$('playerGame').classList.remove('hidden');connectLive(true);renderState()}catch(e){toast(e.message)}}
async function attempt(id){
 if(!player||player.status!=='playing'||state.status!=='running'||animatingThreads.has(id))return;
 const thread=player.puzzle?.threads?.find(t=>t.id===id);
 if(!thread||player.removed.includes(id))return;
 lastBlockedThreadId=null;
 animatingThreads.add(id);
 try{
  // Ask the server first. A blocked thread never performs the misleading disappear/reappear animation.
  const j=await api('/api/player/attempt',{method:'POST',body:JSON.stringify({threadId:id})});
  player=j.player;
  if(j.blocked){lastBlockedThreadId=id;toast(j.message);showMistake(false);renderState();return}
  if(j.reset){lastBlockedThreadId=null;toast(j.message);showMistake(true);renderState();return}
  lastBlockedThreadId=null;
  const group=document.querySelector('#playerBoard [data-thread="'+id+'"]');
  if(group){
   const circles=group.querySelectorAll('circle'),a=player.puzzle.nodes[thread.a],b=player.puzzle.nodes[thread.b],pts=thread.points||[a,b];let total=0;for(let i=1;i<pts.length;i++)total+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].y-pts[i-1].y);let walked=0,mx=(a.x+b.x)/2,my=(a.y+b.y)/2;for(let i=1;i<pts.length;i++){const seg=Math.hypot(pts[i].x-pts[i-1].x,pts[i].y-pts[i-1].y);if(walked+seg>=total/2){const t=seg?(total/2-walked)/seg:0;mx=pts[i-1].x+(pts[i].x-pts[i-1].x)*t;my=pts[i-1].y+(pts[i].y-pts[i-1].y)*t;break}walked+=seg}
   const svgNS='http://www.w3.org/2000/svg';
   const moveBall=(circle,from)=>{for(const [attribute,start,end] of [['cx',from.x,mx],['cy',from.y,my]]){const motion=document.createElementNS(svgNS,'animate');motion.setAttribute('attributeName',attribute);motion.setAttribute('from',String(start));motion.setAttribute('to',String(end));motion.setAttribute('dur','620ms');motion.setAttribute('calcMode','spline');motion.setAttribute('keySplines','.2 .75 .25 1');motion.setAttribute('keyTimes','0;1');motion.setAttribute('fill','freeze');circle.appendChild(motion);motion.beginElement()}};
   if(circles.length>=2){moveBall(circles[0],a);moveBall(circles[1],b)}
   group.querySelectorAll('path').forEach(line=>line.animate([{opacity:1},{opacity:0}],{duration:620,easing:'ease-in',fill:'forwards'}));
   await new Promise(resolve=>setTimeout(resolve,640));
  }
  if(j.completed){toast('🏆 اكتمل اللغز! '+fmt(player.elapsedMs))}
  renderState();
 }catch(e){toast(e.message);renderState()}finally{animatingThreads.delete(id)}
}
function tapThread(event){
 if(!player?.puzzle||player.status!=='playing'||state.status!=='running')return;
 const group=event.target.closest?.('g[data-thread]');
 if(!group)return;
 const threadId=group.getAttribute('data-thread');
 if(!threadId||(player.removed||[]).includes(threadId)||animatingThreads.has(threadId))return;
 selectedEndpoint=null;
 attempt(threadId);
}
function smoothThreadPath(points){
 if(!points||points.length<2)return '';
 let d='M '+points[0].x.toFixed(1)+' '+points[0].y.toFixed(1);
 for(let i=0;i<points.length-1;i++){
  const p0=points[Math.max(0,i-1)],p1=points[i],p2=points[i+1],p3=points[Math.min(points.length-1,i+2)];
  const c1={x:p1.x+(p2.x-p0.x)/6,y:p1.y+(p2.y-p0.y)/6};
  const c2={x:p2.x-(p3.x-p1.x)/6,y:p2.y-(p3.y-p1.y)/6};
  d+=' C '+c1.x.toFixed(1)+' '+c1.y.toFixed(1)+' '+c2.x.toFixed(1)+' '+c2.y.toFixed(1)+' '+p2.x.toFixed(1)+' '+p2.y.toFixed(1);
 }
 return d;
}
function boardMarkup(p,interactive=false){
 if(!p?.puzzle)return '<div class="mini-empty">لم تبدأ الجولة بعد</div>';
 const q=p.puzzle,removed=new Set(p.removed||[]);
 const defs='<defs><filter id="threadShadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur in="SourceAlpha" stdDeviation="1.1" result="blur"/><feOffset dy="1" dx=".5"/><feComponentTransfer><feFuncA type="linear" slope=".18"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>'+q.threads.map((t,i)=>'<radialGradient id="bubbleGrad'+i+'" cx="28%" cy="22%" r="78%"><stop offset="0%" stop-color="#ffffff"/><stop offset="24%" stop-color="'+t.color+'"/><stop offset="100%" stop-color="'+t.color+'"/></radialGradient>').join('')+'</defs>';
 const lines=[...q.threads].sort((a,b)=>(a.layer??0)-(b.layer??0)).filter(t=>!removed.has(t.id)).map(t=>{
  const i=Number(t.id.replace('t',''))||0,a=q.nodes[t.a],b=q.nodes[t.b],pts=t.points||[a,b],d=smoothThreadPath(pts);
  let total=0;for(let k=1;k<pts.length;k++)total+=Math.hypot(pts[k].x-pts[k-1].x,pts[k].y-pts[k-1].y);
  const beads=[];const spacing=19;let walked=spacing/2,next=walked;
  for(let k=1;k<pts.length;k++){const p0=pts[k-1],p1=pts[k],seg=Math.hypot(p1.x-p0.x,p1.y-p0.y);while(next<=walked+seg&&next<total-spacing/3){const u=seg?(next-walked)/seg:0,x=p0.x+(p1.x-p0.x)*u,y=p0.y+(p1.y-p0.y)*u;beads.push('<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="4.5" fill="url(#bubbleGrad'+i+')" stroke="#fffdf8" stroke-width="1.3" pointer-events="none"/>');next+=spacing}walked+=seg}
  const hit='<path d="'+d+'" fill="none" stroke="transparent" stroke-width="30" stroke-linecap="round" stroke-linejoin="round" pointer-events="stroke"/>';
  return '<g data-thread="'+t.id+'" class="'+(interactive?'thread-hit':'')+'"><path d="'+d+'" fill="none" stroke="#756d65" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" opacity=".12"/><path d="'+d+'" fill="none" stroke="'+t.color+'" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" filter="url(#threadShadow)"/>'+hit+beads.join('')+'<circle data-thread="'+t.id+'" data-endpoint="a" cx="'+a.x+'" cy="'+a.y+'" r="7.8" fill="url(#bubbleGrad'+i+')" stroke="#fffdf8" stroke-width="1.8"/><circle data-thread="'+t.id+'" data-endpoint="b" cx="'+b.x+'" cy="'+b.y+'" r="7.8" fill="url(#bubbleGrad'+i+')" stroke="#fffdf8" stroke-width="1.8"/></g>';
 }).join('');
 const revealed=(q.outline||[]).filter(part=>removed.has(part.revealThread)).map(part=>'<path class="shape-reveal" d="'+smoothThreadPath(part.points||[])+'" fill="none" stroke="#655d54" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity=".72" pointer-events="none"/>').join('');
 const marks=interactive?q.threads.filter(t=>t.id===lastBlockedThreadId&&!removed.has(t.id)).flatMap(t=>(t.blockerPoints||[]).slice(0,1).map(p=>'<g class="blocker-marker" pointer-events="none"><circle cx="'+p.x+'" cy="'+p.y+'" r="9" fill="#fff0f2" stroke="#ff5364" stroke-width="3"/><circle cx="'+p.x+'" cy="'+p.y+'" r="3" fill="#ff5364"/></g>')).join(''):'';
 return '<svg class="board '+(interactive?'active-board':'')+'" viewBox="0 0 1000 1800" role="img" '+(interactive?'onclick="tapThread(event)"':'')+'><rect x="0" y="0" width="1000" height="1800" rx="22" fill="#fffaf1"/>'+defs+revealed+lines+marks+'</svg>';
}
function status(s){return({lobby:'غرفة الانتظار',running:'الجولة جارية',paused:'متوقفة مؤقتًا',ended:'انتهى الوقت',timedout:'انتهى الوقت',waiting:'ينتظر',playing:'يفك الخيوط',finished:'أنهى اللغز'})[s]||s}
function renderLeaderboard(list,target){const ranked=[...list].sort((a,b)=>{const af=a.status==='finished',bf=b.status==='finished';if(af!==bf)return af?-1:1;if(af&&bf)return (a.elapsedMs-b.elapsedMs)||((a.totalErrors??0)-(b.totalErrors??0));const ap=(a.removed||[]).length,bp=(b.removed||[]).length;return bp-ap||((a.totalErrors??a.errors??0)-(b.totalErrors??b.errors??0))||a.name.localeCompare(b.name,'ar')});$(target).innerHTML=ranked.map((p,i)=>'<div class="rank-row '+(i===0&&p.status==='finished'?'rank-first':'')+'"><span class="rank-number">'+(i+1)+'</span><b>'+esc(p.name)+'</b><span class="rank-time">'+(p.status==='finished'?'أنهى · '+fmt(p.elapsedMs):fmt(p.elapsedMs)+' · '+(p.removed||[]).length+' خيط')+'</span><span class="rank-errors">✖ '+(p.totalErrors??p.errors??0)+'</span></div>').join('')||'<p>بانتظار تسجيل اللاعبين.</p>'}
function renderViewer(list,target,interactive=false){const p=list.find(x=>x.id===selectedId)||list[0];if(!p){$(target).innerHTML='<p>لا يوجد لاعبون.</p>';return}selectedId=p.id;$(target).innerHTML='<div class="viewer-head"><b>'+esc(p.name)+'</b><span>'+status(p.status)+' · الأخطاء '+p.errors+' · المحاولات '+p.attempts+'</span></div><div class="board-wrap">'+boardMarkup(p,interactive)+'</div><div class="viewer-nav"><button class="soft" onclick="selectPlayer(-1)">السابق</button><span>'+(list.findIndex(x=>x.id===p.id)+1)+' / '+list.length+'</span><button class="soft" onclick="selectPlayer(1)">التالي</button></div>'}
function selectPlayer(dir){const list=state.players||[];if(!list.length)return;let i=list.findIndex(p=>p.id===selectedId);selectedId=list[(i+dir+list.length)%list.length].id;renderState()}
async function renderState(incoming){try{state=incoming||await api('/api/state');const list=state.players||[];if(player){const mine=list.find(x=>x.id===player.id);if(mine){player=mine;if(player.status==='finished'||player.status==='timedout'){const resultKey=player.id+':'+player.status+':'+(player.finishedAt||player.elapsedMs);if(celebratedFinishKey!==resultKey){celebratedFinishKey=resultKey;if(player.status==='finished'){toast('🏆 أنهيت اللغز في '+fmt(player.elapsedMs));celebrate(player.elapsedMs)}else{toast('انتهى الوقت · أنجزت '+(player.removed||[]).length+' من '+state.threadCount+' خيط · '+fmt(player.elapsedMs))}}}$('playerTitle').textContent='أهلًا '+player.name;$('playerLives').innerHTML=Array.from({length:3},(_,i)=>'<span class="life-heart '+(i<(3-(player.errors||0))?'alive':'lost')+'" aria-hidden="true">♥</span>').join('');$('playerLives').setAttribute('aria-label','المحاولات المتبقية: '+(3-(player.errors||0))+' من 3');$('playerStats').textContent='الحالة: '+status(player.status)+' · الأخطاء: '+player.errors+' / 3 · الخيوط المتبقية: '+(state.threadCount-player.removed.length)+' · الوقت المتبقي: '+fmt(state.roundRemainingMs);$('playerHint').textContent=state.status==='paused'?'الجولة متوقفة مؤقتًا':player.status==='finished'?'أحسنت! أنهيت اللغز.': 'اضغط على أي جزء من الخيط مرة واحدة لتحريره. الخيط المحجوب لا يتحرر.';if(!animatingThreads.size)$('playerBoard').innerHTML=boardMarkup(player,true)}}
 const lines=list.map(p=>'<div class="playerline" onclick="chooseViewer(\''+p.id+'\')"><b>'+esc(p.name)+'</b><small>'+status(p.status)+' · أخطاء '+p.errors+' · محاولات '+p.attempts+'</small></div>').join('')||'<p>لا يوجد لاعبون.</p>';
 const adminLines=list.map(p=>'<div class="playerline admin-playerline"><div onclick="chooseViewer(\''+p.id+'\')"><b>'+esc(p.name)+'</b><small>'+status(p.status)+' · أخطاء '+p.errors+' · محاولات '+p.attempts+'</small></div><button class="outline remove-player" onclick="event.stopPropagation();removePlayer(\''+p.id+'\')">حذف</button></div>').join('')||'<p>لا يوجد لاعبون.</p>';
 $('watchPlayers').innerHTML=lines;renderViewer(list,'watchBoard',false);
 if(!$('adminPanel').classList.contains('hidden')){$('adminOverview').innerHTML='حالة الجولة: <b>'+status(state.status)+'</b> · الجولة '+state.round+' · الخيوط '+state.threadCount+' · الصعوبة '+state.difficulty;$('adminPlayers').innerHTML=adminLines;renderViewer(list,'adminBoard',false);if(document.activeElement!==$('threadCount'))$('threadCount').value=state.threadCount;if(document.activeElement!==$('difficulty'))$('difficulty').value=state.difficulty;$('adminHistory').innerHTML=(state.history||[]).map(h=>'<div class="playerline">'+esc(h.name)+' · '+fmt(h.elapsedMs)+'</div>').join('')||'لا توجد نتائج.'}
 renderLeaderboard(list,'watchRanks');renderLeaderboard(list,'playerRanks');renderLeaderboard(list,'adminRanks');
 }catch(e){}}
function chooseViewer(id){selectedId=id;renderState()}
async function adminLogin(){try{await api('/api/admin/login',{method:'POST',body:JSON.stringify({code:$('adminCode').value})});$('adminLogin').classList.add('hidden');$('adminPanel').classList.remove('hidden');$('adminCode').value='';connectLive(true);renderState()}catch(e){toast(e.message)}}
async function restoreAdmin(){try{const j=await api('/api/me');const yes=j.role==='admin';$('adminLogin').classList.toggle('hidden',yes);$('adminPanel').classList.toggle('hidden',!yes);if(yes){connectLive();renderState()}}catch(e){}}
async function addPlayer(){try{await api('/api/admin/players',{method:'POST',body:JSON.stringify({name:$('newName').value})});$('newName').value='';renderState()}catch(e){toast(e.message)}}
async function adminAction(a){try{if(a==='start')await api('/api/admin/config',{method:'POST',body:JSON.stringify({threadCount:Number($('threadCount').value),difficulty:$('difficulty').value})});await api('/api/admin/'+a,{method:'POST',body:'{}'});toast('تم');renderState()}catch(e){toast(e.message)}}
function connectLive(force=false){if(liveSocket&&liveSocket.readyState<=1){if(!force)return;liveSocket.close()}const u=new URL('/api/live',location.href);u.protocol=location.protocol==='https:'?'wss:':'ws:';const ws=new WebSocket(u);liveSocket=ws;ws.onmessage=e=>{if(liveSocket===ws)renderState(JSON.parse(e.data))};ws.onclose=()=>{if(liveSocket===ws){liveSocket=null;setTimeout(connectLive,2500)}}}
async function restorePlayer(){try{const j=await api('/api/me');if(j.role==='player'&&j.player){player=j.player;$('playerEntry').classList.add('hidden');$('playerGame').classList.remove('hidden');show('player');connectLive(true);renderState()}}catch(e){}}
setInterval(()=>{if(!$('watch').classList.contains('hidden')||!$('admin').classList.contains('hidden')||player)renderState()},5000);restorePlayer();

function celebrate(elapsedMs=0){
 const layer=document.createElement('div');layer.className='celebration';layer.setAttribute('aria-hidden','true');
 const colors=['#ffcf5a','#ff70bd','#62d8ff','#7ee7ad','#b69aff','#ffffff'];
 for(let i=0;i<72;i++){const bit=document.createElement('i');bit.style.left='50%';bit.style.top='48%';bit.style.background=colors[i%colors.length];bit.style.setProperty('--angle',(Math.PI*2*i/72)+'rad');bit.style.setProperty('--distance',(110+Math.random()*260)+'px');bit.style.setProperty('--spin',(Math.random()*540-270)+'deg');bit.style.animationDelay=(Math.random()*.18)+'s';layer.appendChild(bit)}
 const title=document.createElement('div');title.className='finish-banner';title.innerHTML='<span>✦</span><strong>تم فكّ التشابك!</strong><small>زمنك: '+fmt(elapsedMs)+' · NOISE BUBBLE RUSH</small>';layer.appendChild(title);
 document.body.appendChild(layer);setTimeout(()=>layer.remove(),3600);
 const board=$('playerBoard');board.classList.remove('puzzle-won');void board.offsetWidth;board.classList.add('puzzle-won');
}


function showMistake(reset){const layer=document.createElement('div');layer.className='heart-feedback'+(reset?' heart-reset':'');layer.innerHTML='<div class="broken-heart">💔</div><strong>'+(reset?'إعادة اللغز':'محاولة خاطئة')+'</strong><span>'+(reset?'ثلاثة أخطاء… نبدأ من جديد':'هذا الخيط محجوب، جرّب ترتيبًا آخر')+'</span>';document.body.appendChild(layer);setTimeout(()=>layer.classList.add('visible'),10);setTimeout(()=>layer.remove(),reset?2400:1300)}
async function removePlayer(id){if(!confirm('حذف هذا اللاعب وطرده من الجولة؟'))return;try{await api('/api/admin/players/'+encodeURIComponent(id),{method:'DELETE'});if(selectedId===id)selectedId=null;toast('تم حذف اللاعب');renderState()}catch(e){toast(e.message)}}
async function newCompetition(){if(!confirm('سيتم طرد جميع اللاعبين وحذف قائمة الأسماء وسجل النتائج وإعادة المسابقة من البداية. هل تريد المتابعة؟'))return;try{await api('/api/admin/refresh',{method:'POST',body:'{}'});selectedId=null;player=null;toast('تمت إعادة تنظيم المسابقة. أضف اللاعبين الجدد الآن.');renderState()}catch(e){toast(e.message)}}
