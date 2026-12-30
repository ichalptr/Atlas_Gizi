// SK BGN 31679/2026 §4.1. Speeds and access distance are Atlas assumptions.
const remoteLimits={minutes:30,reserve:10,people:999,roadKmh:20,walkKmh:4,accessM:250};
function remoteCrew(n){
 return n>0&&n<=999?(n<250?15:n<=500?18:n<=750?21:25):null;
}
function remoteWay(w){
 const t=w.tags;
 return w.level<=3&&!w.restricted&&w.kind!=='busway'&&
  (!t.motorcar||['yes','permissive','designated'].includes(t.motorcar))&&
  !['impassable','horrible','very_horrible'].includes(t.smoothness)&&
  (!t.ford||t.ford==='no')&&(!t.oneway||['yes','1','true','-1','no','0','false'].includes(t.oneway));
}
// Split ways at projected entrances. Only shared vertices connect two ways.
// The graph is local to a tile, with a margin larger than a 30-minute trip.
function remoteGraph(ways,snaps,coords){
 const graph=new Map(),splits=new Map();
 for(const a of snaps){
  coords?.set(a.node,[a.lat,a.lon]);
  if(!splits.has(a.way))splits.set(a.way,new Map());
  const bySegment=splits.get(a.way);
  if(!bySegment.has(a.segment))bySegment.set(a.segment,[]);
  bySegment.get(a.segment).push(a);
 }
 function edge(from,to,cost){
  if(!graph.has(from))graph.set(from,[]);
  graph.get(from).push({to,cost});
 }
 // Keep junctions and snapped stops, accumulate length across ordinary bends.
 const seen=new Set(),junctions=new Set(),key=(v,i)=>v[i]*1e7+v[i+1];
 for(const {points:v} of ways)for(let i=0;i<v.length;i+=2){
  const k=key(v,i);
  if(coords){coords.set(k,[v[i+1]/1e5,v[i]/1e5]);continue}
  if(seen.has(k))junctions.add(k);
  else seen.add(k);
 }
 for(const w of ways){
  const v=w.points,parts=splits.get(w),dir=w.tags.oneway;
  let prev=key(v,0),carried=0;
  for(let i=2;i<v.length;i+=2){
   const len=km({lat:v[i-1]/1e5,lon:v[i-2]/1e5},{lat:v[i+1]/1e5,lon:v[i]/1e5});
   let offset=0;
   function connect(node,fraction){
    const time=(carried+(fraction-offset)*len)*60/remoteLimits.roadKmh;
    if(dir!=='-1')edge(prev,node,time);
    if(!['yes','1','true'].includes(dir))edge(node,prev,time);
    prev=node;offset=fraction;carried=0;
   }
   const section=parts?.get(i);
   if(section)for(const a of section.sort((x,y)=>x.fraction-y.fraction))connect(a.node,a.fraction);
   if(coords||i===v.length-2||junctions.has(key(v,i)))connect(key(v,i),1);
   else carried+=(1-offset)*len;
  }
 }
 return graph;
}
// Dijkstra with a min-heap. The time limit includes both access legs.
function remoteTimes(graph,start,targets,previous){
 const best=new Map([[start.node,start.walk]]),queue=[[start.walk,start.node]],times=new Map();
 while(queue.length){
  const [time,node]=queue[0],last=queue.pop();
  if(queue.length){
   let i=0;
   while(2*i+1<queue.length){
    let child=i*2+1;
    if(child+1<queue.length&&queue[child+1][0]<queue[child][0])child++;
    if(queue[child][0]>=last[0])break;
    queue[i]=queue[child];i=child;
   }
   queue[i]=last;
  }
  if(time>best.get(node))continue;
  const end=targets.get(node);
  if(end&&end.point!==start.point&&end.point.land===start.point.land&&time+end.walk<=remoteLimits.minutes)
   times.set(end.point,time+end.walk);
  for(const {to,cost} of graph.get(node)||[]){
   const t=time+cost;
   if(t>remoteLimits.minutes||t>=(best.get(to)??Infinity))continue;
   best.set(to,t);
   previous?.set(to,node);
   let i=queue.length;
   while(i>0&&queue[(i-1)>>1][0]>t){queue[i]=queue[(i-1)>>1];i=(i-1)>>1}
   queue[i]=[t,to];
  }
 }
 return times;
}
function remoteLines(group,index){
 const p=group.host,coords=new Map(),previous=new Map(),lines=[];
 const points=[p,...group.items.map(x=>x.s).filter(s=>s!==p)];
 const stops=points.map((point,i)=>{
  const hit=index.nearest(point,remoteLimits.accessM,remoteWay);
  return {...hit,point,node:-i-1,walk:hit.dist*.06/remoteLimits.walkKmh};
 });
 const m=(remoteLimits.roadKmh*remoteLimits.minutes/60+.1)/105;
 const graph=remoteGraph(index.find(p.lon-m,p.lat-m,p.lon+m,p.lat+m,remoteWay),stops,coords);
 const times=remoteTimes(graph,stops[0],new Map(stops.map(a=>[a.node,a])),previous);
 for(const stop of stops){
  if(stop.point!==p&&!times.has(stop.point))continue;
  const path=[];
  for(let i=stop.node;i!==undefined;i=previous.get(i))path.push(coords.get(i));
  if(path.length>1)lines.push({path:path.reverse()});
  lines.push({path:[[stop.point.lat,stop.point.lon],[stop.lat,stop.lon]],access:true});
 }
 return lines;
}
async function remoteRoutes(schools,units,index,progress){
 const steps=routeSteps(schools,units,index);
 for(let step=steps.next();;step=steps.next()){
  if(step.done)return step.value;
  if(progress&&!(await progress(...step.value)))return null;
 }
}
function* routeSteps(schools,units,index){
 const reach=remoteLimits.roadKmh*remoteLimits.minutes/60;
 const origins=[...schools,...units.filter(u=>u.spare>0&&schools.some(s=>s.land===u.land&&km(s,u)<=reach+.01))];
 const tiles=new Map(),snaps=[],targets=new Map(),routes=new Map();
 for(const p of origins){
  const hit=index.nearest(p,remoteLimits.accessM,remoteWay);
  if(!hit)continue;
  const a={...hit,point:p,node:-1-snaps.length,walk:hit.dist*.06/remoteLimits.walkKmh};
  snaps.push(a);
  if(schools.includes(p))targets.set(a.node,a);
  const x=Math.floor(p.lon*6),y=Math.floor(p.lat*6),key=x+','+y;
  if(!tiles.has(key))tiles.set(key,{x,y,starts:[]});
  tiles.get(key).starts.push(a);
 }
 const margin=(reach+.1)/105;
 let done=0;
 for(const {x,y,starts} of tiles.values()){
  yield [done++,tiles.size];
  const ways=index.find(x/6-margin,y/6-margin,(x+1)/6+margin,(y+1)/6+margin,remoteWay);
  const graph=remoteGraph(ways,snaps.filter(a=>ways.has(a.way)));
  for(const a of starts)routes.set(a.point,remoteTimes(graph,a,targets));
 }
 return routes;
}
async function remoteReview(schools,facilities,index,progress){
 const check=[],clean=[];
 for(const s of schools){
  const reason=s.statusPending?'Periksa status SD':s.estimated?'Murid estimasi':s.samePoint?.length?'Koordinat berimpit':
   !s.land||!located(s)?'Periksa lokasi':!Number.isInteger(s.students)||s.students<=0?'Periksa jumlah murid':
   s.students>remoteLimits.people?'Melebihi batas terpencil':'';
  if(reason)check.push({s,reason});else clean.push(s);
 }
 const routes=await remoteRoutes(clean,facilities,index,progress);
 if(!routes)return null;
 // Compute the network once. Each comparison starts with the same spare capacity.
 const scenarios=new Map();
 for(const reserve of [0,5,remoteLimits.reserve]){
  const result=remoteAssign(clean,facilities,routes,reserve);
  result.check.push(...check);
  scenarios.set(reserve,result);
 }
 return {scenarios,...scenarios.get(remoteLimits.reserve)};
}
function remoteAssign(clean,facilities,routes,reserve=remoteLimits.reserve){
 const target=remoteLimits.minutes-reserve;
 const remaining=new Set(clean),reuse=new Map(),local=[],check=[];
 const options=clean.map(s=>({s,units:facilities.filter(u=>u.spare>=s.students&&routes.get(u)?.get(s)<=target)
  .sort((a,b)=>routes.get(a).get(s)-routes.get(b).get(s)||a.code.localeCompare(b.code))}));
 // Reuse spare portions without reallocating existing direct or satellite demand.
 for(const {s,units} of options.sort((a,b)=>a.units.length-b.units.length||b.s.students-a.s.students||a.s.id.localeCompare(b.s.id))){
  const u=units.find(x=>(reuse.get(x)?.n||0)+s.students<=x.spare);
  if(!u)continue;
  if(!reuse.has(u))reuse.set(u,{host:u,n:0,items:[],code:u.code});
  const group=reuse.get(u);
  group.n+=s.students;group.items.push({s,time:routes.get(u).get(s)});remaining.delete(s);
 }
 // Greedy covering: first reduce the number of separate sites, then maximize
 // pupils reached and minimize the longest trip. A school is never split.
 const choices=new Map();
 for(const s of remaining){
  const neighbors=[...(routes.get(s)||[])].filter(([x,time])=>remaining.has(x)&&time<=target)
   .sort(([a,t],[b,v])=>a.students-b.students||t-v||a.id.localeCompare(b.id));
  choices.set(s,neighbors);
 }
 while(remaining.size){
  let best;
  for(const host of remaining){
   const items=[{s:host,time:0}];
   let n=host.students,max=0;
   for(const [s,time] of choices.get(host)){
    if(!remaining.has(s)||n+s.students>remoteLimits.people)continue;
    items.push({s,time});n+=s.students;max=Math.max(max,time);
   }
   if(items.length<2)continue;
   if(!best||items.length>best.items.length||items.length===best.items.length&&
     (n>best.n||n===best.n&&(max<best.max||max===best.max&&host.id<best.host.id)))
    best={host,n,max,items};
  }
  if(!best)break;
  for(const {s} of best.items)remaining.delete(s);
  local.push({...best,code:'T'+(local.length+1),crew:remoteCrew(best.n)});
 }
 for(const s of remaining)check.push({s,reason:!routes.has(s)?'Akses jalan belum terpetakan ≤250 m':'Cek rute atau layanan setempat'});
 const existing=[...reuse.values()];
 const exposed=[...existing,...local].reduce((n,h)=>n+h.items.filter(x=>x.time+remoteLimits.reserve>remoteLimits.minutes).length,0);
 return {reuse:existing,local,check,reserve,target,exposed};
}
