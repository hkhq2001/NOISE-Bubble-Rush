const COLORS=["#ff3b5f","#22a7ff","#20d6a1","#ffc247","#a879ff","#ff70bd","#8bdc3f","#ff8747","#48e0e8","#d4e34a","#bd76ff","#ff6688"];
const rand=(a,b)=>a+Math.random()*(b-a);
const lerp=(a,b,t)=>a+(b-a)*t;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function edgePoint(){
  const side=Math.floor(Math.random()*4),u=rand(55,945);
  return side===0?{x:u,y:42}:side===1?{x:958,y:rand(55,645)}:side===2?{x:u,y:658}:{x:42,y:rand(55,645)};
}
function bezier(a,b,c,d,t){
  const s=1-t;
  return{x:s*s*s*a.x+3*s*s*t*b.x+3*s*t*t*c.x+t*t*t*d.x,y:s*s*s*a.y+3*s*s*t*b.y+3*s*t*t*c.y+t*t*t*d.y};
}
const SHAPE_LIBRARY=[
  {name:"airplane",strokes:[
    [[500,105],[490,270],[330,390],[190,420],[180,455],[480,430],[485,575],[420,620],[420,650],[505,625],[590,650],[590,620],[520,575],[520,430],[820,455],[810,420],[670,390],[510,270],[500,105]],
    [[500,285],[430,355],[330,390]],[[500,285],[570,355],[670,390]],
    [[490,565],[445,615],[420,620]],[[520,565],[555,615],[590,620]],
    [[500,110],[540,210],[500,285],[460,210],[500,110]],
    [[260,410],[390,430],[500,410],[610,430],[740,410]]
  ]},
  {name:"bird",strokes:[
    [[120,430],[235,315],[345,235],[445,305],[500,390],[550,305],[655,235],[765,315],[880,430]],
    [[120,430],[250,395],[360,365],[470,400],[555,395],[665,365],[780,395],[880,430]],
    [[430,390],[485,350],[545,360],[590,405],[545,455],[485,460],[430,390]],
    [[485,460],[455,535],[405,575]],[[545,455],[590,525],[640,560]],
    [[500,365],[460,270],[395,185]],[[540,365],[585,270],[655,185]],
    [[420,410],[330,485],[250,520]],[[580,410],[670,485],[750,520]]
  ]},
  {name:"dolphin",strokes:[
    [[140,410],[245,315],[385,275],[540,300],[665,365],[780,385],[860,345],[825,435],[745,480],[620,505],[485,500],[350,470],[235,450],[140,410]],
    [[390,285],[420,205],[505,150],[535,295]],
    [[625,360],[700,295],[735,270],[720,380]],
    [[780,385],[875,320],[850,420],[900,500],[815,455]],
    [[350,470],[420,530],[510,545],[620,505]],
    [[250,350],[320,315],[400,310]],[[475,395],[555,415],[640,405]],
    [[450,480],[500,465],[545,475]]
  ]},
  {name:"rose",strokes:[
    [[500,320],[425,270],[390,200],[435,125],[510,170],[555,115],[630,155],[610,245],[555,305],[500,320]],
    [[500,320],[410,330],[350,270],[360,205],[420,215],[460,280]],
    [[500,320],[590,330],[655,275],[650,210],[590,215],[550,280]],
    [[500,320],[455,390],[490,445],[550,405],[545,345]],
    [[500,320],[540,365],[585,390],[610,445],[555,465],[505,425]],
    [[500,320],[495,420],[500,520],[500,625]],
    [[500,485],[410,430],[315,450],[365,535],[500,555]],
    [[500,535],[595,455],[690,470],[640,555],[500,575]],
    [[500,575],[470,620],[450,650]],[[500,575],[535,620],[560,650]]
  ]},
  {name:"tree",strokes:[
    [[500,630],[500,520],[470,430],[500,345],[500,240]],
    [[500,450],[410,380],[335,300],[260,260]],
    [[500,425],[590,350],[675,270],[750,230]],
    [[500,350],[430,275],[410,190],[450,125]],
    [[500,330],[570,250],[590,165],[550,105]],
    [[260,260],[300,180],[385,155],[450,125]],
    [[750,230],[710,150],[625,130],[550,105]],
    [[335,300],[250,330],[190,290],[220,220]],
    [[675,270],[760,320],[820,275],[790,205]],
    [[500,520],[430,575],[380,625]],[[500,520],[570,575],[620,625]]
  ]}
];
function smoothStroke(raw,offset=0,sampleCount=14){
  const pts=raw.map(([x,y])=>({x:x+offset,y:y+offset*.23}));
  const out=[],samples=sampleCount;
  for(let i=0;i<pts.length-1;i++){
    const p0=pts[Math.max(0,i-1)],p1=pts[i],p2=pts[i+1],p3=pts[Math.min(pts.length-1,i+2)];
    for(let k=0;k<samples;k++){
      const t=k/samples,t2=t*t,t3=t2*t;
      const x=.5*((2*p1.x)+(-p0.x+p2.x)*t+(2*p0.x-5*p1.x+4*p2.x-p3.x)*t2+(-p0.x+3*p1.x-3*p2.x+p3.x)*t3);
      const y=.5*((2*p1.y)+(-p0.y+p2.y)*t+(2*p0.y-5*p1.y+4*p2.y-p3.y)*t2+(-p0.y+3*p1.y-3*p2.y+p3.y)*t3);
      out.push({x:Math.max(28,Math.min(972,x)),y:Math.max(45,Math.min(1755,y))});
    }
  }
  out.push({...pts[pts.length-1]});
  return out;
}
function makeShapeRoutes(n,shape){
  const endpoint=()=>{
    const side=Math.floor(rand(0,4)),u=rand(65,935);
    return side===0?{x:u,y:55}:side===1?{x:945,y:rand(90,1710)}:side===2?{x:u,y:1745}:{x:55,y:rand(90,1710)};
  };
  const makeRoute=()=>{
    const a=endpoint(),b=endpoint(),anchors=[a],count=Math.floor(rand(10,15)),phase=rand(0,Math.PI*2);
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,normal={x:-dy/len,y:dx/len},amplitude=rand(90,260);
    for(let k=1;k<count-1;k++){
      const t=k/(count-1),wave=Math.sin(t*Math.PI*rand(2.2,4.8)+phase)*amplitude,envelope=.35+.65*Math.sin(Math.PI*t);
      anchors.push({x:Math.max(65,Math.min(935,a.x+dx*t+normal.x*wave*envelope+rand(-95,95))),y:Math.max(70,Math.min(1730,a.y+dy*t+normal.y*wave*envelope+rand(-110,110)))});
    }
    anchors.push(b);
    const loops=Math.random()<.72?2:1;
    for(let l=0;l<loops;l++){
      const at=Math.floor(rand(2,anchors.length-3)),p=anchors[at],q=anchors[at+1],vx=q.x-p.x,vy=q.y-p.y,vl=Math.hypot(vx,vy)||1,nx=-vy/vl,ny=vx/vl,reach=rand(45,125)*(Math.random()<.5?-1:1);
      anchors.splice(at+1,0,{x:Math.max(55,Math.min(945,p.x+vx*.22+nx*reach)),y:Math.max(55,Math.min(1745,p.y+vy*.22+ny*reach))},{x:Math.max(55,Math.min(945,p.x+vx*.52-nx*reach*.8)),y:Math.max(55,Math.min(1745,p.y+vy*.52-ny*reach*.8))},{x:Math.max(55,Math.min(945,p.x+vx*.82+nx*reach*.35)),y:Math.max(55,Math.min(1745,p.y+vy*.82+ny*reach*.35))});
    }
    const sampled=smoothStroke(anchors.map(p=>[p.x,p.y]),0,8);
    return sampled.map((p,j)=>{const taper=Math.sin(Math.PI*j/Math.max(1,sampled.length-1));return{x:Math.max(45,Math.min(955,p.x+rand(-4,4)*taper)),y:Math.max(45,Math.min(1755,p.y+rand(-4,4)*taper))};});
  };
  return Array.from({length:n},makeRoute);
}
function intersection(a,b,c,d){
  const rx=b.x-a.x,ry=b.y-a.y,sx=d.x-c.x,sy=d.y-c.y,den=rx*sy-ry*sx;
  if(Math.abs(den)<1e-7)return null;
  const qx=c.x-a.x,qy=c.y-a.y,t=(qx*sy-qy*sx)/den,u=(qx*ry-qy*rx)/den;
  if(t<=.035||t>=.965||u<=.035||u>=.965)return null;
  return{x:a.x+t*rx,y:a.y+t*ry};
}
function crossings(a,b){
  const hits=[],cell=28,cols=36,rows=66,grid=new Map();
  const key=(x,y)=>y*cols+x;
  const clampX=x=>Math.max(0,Math.min(cols-1,Math.floor(x/cell)));
  const clampY=y=>Math.max(0,Math.min(rows-1,Math.floor(y/cell)));
  // Index the second strand's short segments by their bounding cells so
  // distant pieces are never compared during intersection testing.
  for(let j=1;j<b.length;j++){
    const p=b[j-1],q=b[j];
    const x0=clampX(Math.min(p.x,q.x)),x1=clampX(Math.max(p.x,q.x));
    const y0=clampY(Math.min(p.y,q.y)),y1=clampY(Math.max(p.y,q.y));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const k=key(x,y),bucket=grid.get(k)||[];
      bucket.push(j);grid.set(k,bucket);
    }
  }
  const seen=new Set();
  for(let i=1;i<a.length;i++){
    const p=a[i-1],q=a[i];
    const x0=clampX(Math.min(p.x,q.x)),x1=clampX(Math.max(p.x,q.x));
    const y0=clampY(Math.min(p.y,q.y)),y1=clampY(Math.max(p.y,q.y));
    const candidates=new Set();
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      for(const j of grid.get(key(x,y))||[])candidates.add(j);
    }
    for(const j of candidates){
      const r=b[j-1],s=b[j];
      if(Math.max(p.x,q.x)<Math.min(r.x,s.x)||Math.max(r.x,s.x)<Math.min(p.x,q.x)||
         Math.max(p.y,q.y)<Math.min(r.y,s.y)||Math.max(r.y,s.y)<Math.min(p.y,q.y))continue;
      const hit=intersection(p,q,r,s);
      if(!hit)continue;
      const gx=Math.floor(hit.x/8),gy=Math.floor(hit.y/8);
      let duplicate=false;
      for(let oy=-1;oy<=1&&!duplicate;oy++)for(let ox=-1;ox<=1;ox++){
        if(seen.has((gx+ox)+","+(gy+oy))){duplicate=true;break;}
      }
      if(!duplicate){seen.add(gx+","+gy);hits.push(hit);}
    }
  }
  return hits;
}
function forcedCrossingRoutes(){
  const cx=rand(390,610),cy=rand(760,1040),angle=rand(0,Math.PI*2);
  const boundary=(dx,dy)=>{
    const tx=dx>0?(965-cx)/dx:dx<0?(35-cx)/dx:Infinity;
    const ty=dy>0?(1765-cy)/dy:dy<0?(35-cy)/dy:Infinity;
    return Math.min(tx>0?tx:Infinity,ty>0?ty:Infinity)*.88;
  };
  const route=(dx,dy,bend)=>{
    const radius=boundary(dx,dy),a={x:cx-dx*radius,y:cy-dy*radius},b={x:cx+dx*radius,y:cy+dy*radius};
    const normal={x:-dy,y:dx};
    return Array.from({length:20},(_,i)=>{
      const t=i/19,wave=Math.sin(2*Math.PI*t)*bend;
      return{x:lerp(a.x,b.x,t)+normal.x*wave,y:lerp(a.y,b.y,t)+normal.y*wave};
    });
  };
  return[
    route(Math.cos(angle),Math.sin(angle),rand(-42,42)),
    route(-Math.sin(angle),Math.cos(angle),rand(-42,42))
  ];
}
function measureRouteCrossings(routes){
  const pairs=[],participating=new Set();
  let total=0;
  for(let i=0;i<routes.length;i++)for(let j=i+1;j<routes.length;j++){
    const hits=crossings(routes[i],routes[j]);
    if(!hits.length)continue;
    pairs.push({i,j,hits});
    total+=hits.length;
    participating.add(i);participating.add(j);
  }
  return{pairs,total,participating:participating.size};
}
export function makePuzzle(n,difficulty="medium"){
  if(!Number.isInteger(n)||n<2||n>100)throw new RangeError("thread count must be 2..100");
  const chosenShape=SHAPE_LIBRARY[Math.floor(Math.random()*SHAPE_LIBRARY.length)];
  let routes,pairData,bestScore=-1;
  const minimumCrossings=n<5?1:Math.ceil(n*.55);
  const minimumParticipants=Math.min(n,Math.max(2,Math.ceil(n*.45)));
  // Try a few independently woven layouts and keep the one with the richest
  // real crossings. This prevents instantly readable, barely-intersecting boards.
  for(let attempt=0;attempt<3;attempt++){
    const candidate=makeShapeRoutes(n,chosenShape);
    const measured=measureRouteCrossings(candidate);
    const score=measured.total+measured.participating*2;
    if(score>bestScore){routes=candidate;pairData=measured;bestScore=score;}
    if(measured.total>=minimumCrossings&&measured.participating>=minimumParticipants)break;
  }
  if(!pairData?.total){
    const forced=forcedCrossingRoutes();
    routes[0]=forced[0];routes[1]=forced[1];
    pairData=measureRouteCrossings(routes);
  }
  // Randomized drawing order determines which strand lies visually on top.
  const order=Array.from({length:n},(_,i)=>i).sort(()=>Math.random()-.5);
  const layerByIndex=new Map(order.map((threadIndex,layer)=>[threadIndex,layer]));
  const threads=routes.map((points,i)=>({id:"t"+i,a:i*2,b:i*2+1,points,color:COLORS[i%COLORS.length],layer:layerByIndex.get(i),blockedBy:[],blockerPoints:[]}));
  // Reuse the measured intersections instead of calculating the same pairs twice.
  for(const {i,j,hits} of pairData.pairs){
    const lower=threads[i].layer<threads[j].layer?threads[i]:threads[j];
    const upper=lower===threads[i]?threads[j]:threads[i];
    if(!lower.blockedBy.includes(upper.id))lower.blockedBy.push(upper.id);
    for(const p of hits)lower.blockerPoints.push({...p,with:upper.id});
  }
  const nodes=threads.flatMap(t=>[t.points[0],t.points[t.points.length-1]]);
  threads.forEach((t,i)=>{t.a=i*2;t.b=i*2+1;});
  const actualCrossings=threads.reduce((sum,t)=>sum+t.blockerPoints.length,0);
  const butterfly=[[[500,330],[390,180],[210,160],[120,300],[165,470],[360,570],[500,720]],[[500,330],[610,180],[790,160],[880,300],[835,470],[640,570],[500,720]],[[500,720],[380,850],[260,1040],[390,1160],[500,1080]],[[500,720],[620,850],[740,1040],[610,1160],[500,1080]],[[500,330],[460,260],[430,190]],[[500,330],[540,260],[570,190]],[[500,330],[500,520],[500,720],[500,900],[500,1080]]];
  // Split every butterfly contour into progressive reveal pieces. At high
  // strand counts, all strands contribute to the silhouette instead of only
  // the first seven strands revealing seven oversized strokes.
  const outline=[];
  const piecesPerStroke=Math.max(1,Math.ceil(n/butterfly.length));
  let revealIndex=0;
  for(const stroke of butterfly){
    const sampled=smoothStroke(stroke,0,16);
    const pieces=Math.min(piecesPerStroke,Math.max(1,sampled.length-1));
    for(let part=0;part<pieces;part++){
      const start=Math.floor(part*(sampled.length-1)/pieces);
      const end=Math.floor((part+1)*(sampled.length-1)/pieces);
      const points=sampled.slice(start,Math.max(start+2,end+1));
      if(points.length>=2)outline.push({points,revealThread:"t"+(revealIndex%n)});
      revealIndex++;
    }
  }
  return{width:1000,height:1800,shape:"butterfly",outline,nodes,threads,crossings:actualCrossings,difficulty};
}
export function activeBlockerDetails(puzzle,thread,removed=[]){
  const removedSet=removed instanceof Set?removed:new Set(removed);
  const blockers=(thread.blockedBy||[]).filter(id=>!removedSet.has(id));
  const points=(thread.blockerPoints||[]).filter(point=>blockers.includes(point.with)).map(({x,y,with:overId})=>({x,y,with:overId}));
  return{blockers,points};
}
export function isThreadBlocked(puzzle,thread,removed=[]){return activeBlockerDetails(puzzle,thread,removed).blockers.length>0;}
export function evaluateThreadAttempt(puzzle,thread,removed=[],errors=0){
  if(isThreadBlocked(puzzle,thread,removed)){
    const nextErrors=errors+1;
    return{blocked:true,errors:nextErrors,reset:nextErrors>=3,removed:nextErrors>=3?[]:[...removed]};
  }
  return{blocked:false,errors,reset:false,removed:[...removed,thread.id]};
}
