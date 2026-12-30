function km(a,b){
 const rad=Math.PI/180,dlat=(b.lat-a.lat)*rad,dlon=(b.lon-a.lon)*rad;
 const hav=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlon/2)**2;
 return 12742*Math.asin(Math.min(1,Math.sqrt(hav)));
}
const located=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon);
const SATELLITE_MAX=600,CENTRAL_MAX=3000;
const regionDefaults={centralCapacity:3000,direct:3,radius:3,supplyMax:40,estimate:200,spacing:3};
function sizeFor(n){
 if(n>SATELLITE_MAX)return null;
 return {capacity:SATELLITE_MAX,spare:SATELLITE_MAX-n};
}
function mergeSurvey(s,patch){
 if(!patch)return s;
 const {students,...fields}=patch;
 const manual=Number.isSafeInteger(students)&&students>0&&students!==s.students&&students!==s.previousStudents&&!!patch.date;
 return {...s,...fields,...(manual?{students,manual:true}:{})};
}
// Repair nearby centers before assigning central kitchens. Use a static
// index of candidate sites and update the active centers after each repair.
function spreadCenters(rows,neighbors,c){
 const target=c.spacing??regionDefaults.spacing;
 const stats={target,before:0,pairs:[],moves:0};
 if(!target)return stats;
 const cells=new Map(),near=new Map(),active=new Map();
 const initialDist=new Map();
 for(const r of rows){
  active.set(r.host,r);
  for(const s of r.chosen){
   initialDist.set(s,neighbors.get(r.host).get(s));
   if(s.statusPending||s.site==='no'||s.truck==='no')continue;
   const x=Math.floor(s.lon*105/target),y=Math.floor(s.lat*105/target);
   const key=(i,j)=>s.land+':'+i+','+j;
   const adj=new Map();near.set(s,adj);
   for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
    for(const t of cells.get(key(i,j))||[]){
     const distance=km(s,t);
     if(distance>=target)continue;
     adj.set(t,distance);near.get(t).set(s,distance);
    }
   }
   if(!cells.has(key(x,y)))cells.set(key(x,y),[]);
   cells.get(key(x,y)).push(s);
  }
 }
 function closePairs(){
  const list=[];
  for(const a of rows)for(const [other,distance] of near.get(a.host)){
   const b=active.get(other);
   if(b&&a.host.id<b.host.id)list.push({a,b,distance});
  }
  return list.sort((x,y)=>x.distance-y.distance);
 }
 function improve(a,b){
  if(!near.get(a.host).has(b.host))return;
  const schools=[...a.chosen,...b.chosen];
  const total=a.n+b.n;
  const options=schools.filter(s=>near.has(s)).map(host=>{
   let count=0,loss=0,min=target;
   for(const [s,dist] of near.get(host)){
    const r=active.get(s);
    if(r&&r!==a&&r!==b){count++;loss+=target-dist;min=Math.min(min,dist)}
   }
   return {host,count,loss,min,adj:neighbors.get(host)};
  });
  const eligible=(s,h)=>h.adj.has(s);
  const budget=schools.reduce((v,s)=>v+s.students*initialDist.get(s),0)+total*c.radius*.1;
  const pairCost=(p,q)=>{
   const distance=near.get(p.host).get(q.host)??target;
   return {count:p.count+q.count+Number(distance<target),loss:p.loss+q.loss+target-distance,min:Math.min(p.min,q.min,distance)};
  };
  const old=pairCost(options.find(x=>x.host===a.host),options.find(x=>x.host===b.host));
  const oldTravel=schools.reduce((v,s)=>v+s.students*neighbors.get(a.chosen.includes(s)?a.host:b.host).get(s),0);
  let bestCount=old.count,bestScore=oldTravel/total+old.loss,best;
  // Keep already served schools supplied even when two centers are repositioned.
  if(!!a.link!==!!b.link)return;
  function fits(r,host,n,other){
   if(!r.link)return true;
   const u=r.link.unit;
   return km(host,u)<=c.supplyMax&&(u===other.link.unit||n<=r.n+u.spare);
  }
  // Enumerate feasible assignments for small pairs. For large groups keep
  // membership fixed, but still try different centers within each group.
  function consider(p,q,left,right,n,m,travel,penalty){
   if(travel>budget||penalty.count>bestCount)return;
   const score=travel/total+penalty.loss;
   if(penalty.count===bestCount&&score>=bestScore-1e-8)return;
   const pack=(h,xs,size)=>({host:h.host,chosen:xs.slice(),n:size,
    max:Math.max(...xs.map(s=>h.adj.get(s)))});
   if(fits(a,p.host,n,b)&&fits(b,q.host,m,a))best=[pack(p,left,n),pack(q,right,m)];
   else if(fits(a,q.host,m,b)&&fits(b,p.host,n,a))best=[pack(q,right,m),pack(p,left,n)];
   else return;
   bestScore=score;bestCount=penalty.count;
  }
  for(let i=0;i<options.length;i++)for(let j=i+1;j<options.length;j++){
   const p=options[i],q=options[j],penalty=pairCost(p,q);
   if(penalty.min<old.min-1e-8||penalty.count>bestCount||!eligible(p.host,p)||!eligible(q.host,q))continue;
   if(penalty.count===old.count&&penalty.loss>old.loss+1e-8)continue;
   if(schools.length>10){
    if(!a.chosen.includes(p.host)||!b.chosen.includes(q.host))continue;
    if(!a.chosen.every(s=>eligible(s,p))||!b.chosen.every(s=>eligible(s,q)))continue;
    const travel=a.chosen.reduce((v,s)=>v+s.students*p.adj.get(s),0)+b.chosen.reduce((v,s)=>v+s.students*q.adj.get(s),0);
    consider(p,q,a.chosen,b.chosen,a.n,b.n,travel,penalty);continue;
   }
   const rest=schools.filter(s=>s!==p.host&&s!==q.host);
   const left=[p.host],right=[q.host];
   function assign(k,n,m,travel){
    if(travel>budget||n>SATELLITE_MAX||m>SATELLITE_MAX)return;
    if(k===rest.length)return consider(p,q,left,right,n,m,travel,penalty);
    const s=rest[k];
    if(eligible(s,p)){left.push(s);assign(k+1,n+s.students,m,travel+s.students*p.adj.get(s));left.pop()}
    if(eligible(s,q)){right.push(s);assign(k+1,n,m+s.students,travel+s.students*q.adj.get(s));right.pop()}
   }
   assign(0,p.host.students,q.host.students,0);
  }
  if(!best)return;
  active.delete(a.host);active.delete(b.host);
  for(const [r,next] of [[a,best[0]],[b,best[1]]]){
   if(r.link){
    const u=r.link.unit;u.n+=next.n-r.n;u.spare=u.capacity-u.n;
    r.link={unit:u,dist:km(next.host,u)};
   }
   Object.assign(r,next);
  }
  for(const r of [a,b]){
   active.set(r.host,r);
  }
  stats.moves++;
 }
 let list=closePairs();stats.before=list.length;
 for(let pass=0;pass<3;pass++){
  const before=stats.moves;
  for(const {a,b} of list)improve(a,b);
  if(stats.moves===before)break;
  list=closePairs();
 }
 stats.pairs=list;
 for(const {a,b,distance} of list){
  if(!a.nearest)a.nearest={host:b.host,distance,n:b.n};
  if(!b.nearest)b.nearest={host:a.host,distance,n:a.n};
 }
 return stats;
}
// Match registered facilities to village centroids. Co-located entries share one marker.
function regionalData(ref,config){
 const groups=new Map(),unknown=[];
 for(const u of ref.units){
  const pt=located(u)?[u.lat,u.lon]:u.anchor;
  if(!pt){unknown.push(u);continue}
  const key='geo-'+pt.join('-');
  if(!groups.has(key))groups.set(key,{...u,id:key,lat:pt[0],lon:pt[1],radius:config.direct,
    name:located(u)?shortUnit(u):'Acuan '+u.place,proxy:!located(u),members:[]});
  groups.get(key).members.push(u);
 }
 return {schools:ref.schools.map(s=>Number.isSafeInteger(s.students)&&s.students>=0?s:{...s,students:config.estimate,estimated:true}),
  units:[...groups.values()],unknown,config,original:ref};
}
// Single-linkage, with a feasibility test at each merge. Only spatial neighbors
// can generate candidate edges, and each school has one owner.
function regionalPlan(data,cohort=new Map()){
 const {schools,units,config:c}=data;
 const facilities=existingSPPG(units,c),nearby=[];
 const direct=[],excluded=[],supply=new Map(),allocations=new Map(),far=[];
 const byId=(a,b)=>a.id.localeCompare(b.id);
 const pos=s=>[Math.floor(105*s.lon/c.radius),Math.floor(105*s.lat/c.radius)];
 const grid=new Map(),edges=[],neighbors=new Map();
 for(const s of schools){
  let near;
  for(const u of units){
   if(u.land!==s.land)continue;
   const dist=km(s,u);
   if(!near||dist<near.dist)near={unit:u,dist};
  }
  supply.set(s.id,near);
  if(s.students===0){
   excluded.push(s);allocations.set(s.id,{type:'excluded',reason:'Tercatat 0 murid · periksa status'});
  }else if(s.statusPending&&c.omitPending){
   excluded.push(s);allocations.set(s.id,{type:'excluded',reason:'Status operasional perlu konfirmasi'});
  }else if(s.kind==='Swasta'&&s.resources==='high'){
   excluded.push(s);allocations.set(s.id,{type:'excluded',reason:'Swasta di luar sasaran'});
  }else if(near&&near.dist<=c.direct){
   nearby.push({host:s,n:s.students});
  }else if(s.students>SATELLITE_MAX){
   excluded.push(s);allocations.set(s.id,{type:'excluded',reason:'Lebih dari 600 porsi · perlu pembagian layanan'});
  }else far.push(s);
 }
 assignSupply(nearby,facilities,c.direct);
 for(const {host:s,link} of nearby){
  if(link){
   const {unit:provider,dist}=link;
   provider.directN+=s.students;
   provider.estimated||=!!s.estimated;
   direct.push(s);allocations.set(s.id,{type:'direct',unit:provider.point,provider,dist});
  }else if(s.students<=SATELLITE_MAX)far.push(s);
  else {excluded.push(s);allocations.set(s.id,{type:'excluded',reason:'Kapasitas SPPG tidak cukup dan kebutuhan melebihi 600 porsi'})}
 }
 for(const s of far.sort(byId)){
  const [x,y]=pos(s),k=s.land+':';
  const adj=new Map([[s,0]]);neighbors.set(s,adj);
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
   for(const t of grid.get(k+i+','+j)||[]){
    if(cohort.get(s.id)!==cohort.get(t.id))continue;
    const dist=km(s,t);
    if(dist>c.radius)continue;
    edges.push({s,t,dist});adj.set(t,dist);neighbors.get(t).set(s,dist);
   }
  }
  const key=k+x+','+y;
  if(!grid.has(key))grid.set(key,[]);
  grid.get(key).push(s);
 }
 const owner=new Map(),groups=new Set();
 function fit(chosen,n){
  if(n>SATELLITE_MAX)return;
  let best;
  for(const host of chosen){
   if(host.statusPending||host.site==='no'||host.truck==='no')continue;
   const adj=neighbors.get(host);
   if(!chosen.every(s=>adj.has(s)))continue;
   const max=Math.max(...chosen.map(s=>adj.get(s)));
   const score=chosen.reduce((v,s)=>v+adj.get(s)*s.students,0)/n+.2*max;
   if(!best||score<best.score)
    best={chosen,n,host,max,score};
  }
  return best;
 }
 const add=r=>{groups.add(r);for(const s of r.chosen)owner.set(s,r)};
 for(const s of far)add(fit([s],s.students)||{chosen:[s],n:s.students});
 edges.sort((a,b)=>a.dist-b.dist);
 for(const {s,t} of edges){
  const a=owner.get(s),b=owner.get(t);
  if(a===b||a.n+b.n>SATELLITE_MAX)continue;
  const r=fit(a.chosen.concat(b.chosen),a.n+b.n);
  if(!r)continue;
  groups.delete(a);groups.delete(b);add(r);
 }
 // Try to eliminate a redundant center by moving its members to nearby groups.
 for(const source of [...groups].sort((a,b)=>a.n-b.n)){
  if(!groups.has(source))continue;
  const trial=new Map();
  for(const s of source.chosen.slice().sort((a,b)=>b.students-a.students)){
   let best;
   for(const t of neighbors.get(s).keys()){
    const orig=owner.get(t);
    if(orig===source)continue;
    const g=trial.get(orig)||orig;
    const r=fit([...g.chosen,s],g.n+s.students);
    if(!r)continue;
    if(!best||r.score<best.r.score)best={orig,r};
   }
   if(!best){trial.clear();break}
   trial.set(best.orig,best.r);
  }
  if(trial.size){groups.delete(source);for(const [old,r] of trial){groups.delete(old);add(r)}}
 }
 const selected=[...groups].filter(g=>g.host);
 for(const r of selected)r.nearestSPPG=supply.get(r.host.id);
 assignSupply(selected,facilities,c.supplyMax);
 const spacing=spreadCenters(selected,neighbors,c);
 selected.sort((a,b)=>b.n-a.n||byId(a.host,b.host));
 for(const g of groups)if(!g.host)for(const s of g.chosen){
  excluded.push(s);allocations.set(s.id,{type:'excluded',reason:'Belum ada tapak layak'});
 }
 // Retain a site's code when another NPSN is retired. Never reuse the number of a retired site.
 let nextCode=Math.max(...Object.values(atlasSiteCodes.sat));
 selected.forEach(r=>{r.code='K'+(atlasSiteCodes.sat[r.host.id]||++nextCode)});
 if(spacing.moves){
  for(const r of selected)r.nearestSPPG=supply.get(r.host.id);
  assignSupply(selected.filter(r=>!r.link),facilities,c.supplyMax);
 }
 const optimization=compactServices(selected,direct,allocations,neighbors,spacing,c);
 selected.forEach(r=>{
  r.size=sizeFor(r.n);
  r.nearestSPPG=supply.get(r.host.id);
  r.estimated=r.chosen.some(x=>x.estimated);
  for(const s of r.chosen)allocations.set(s.id,{type:'satellite',row:r,dist:neighbors.get(r.host).get(s)});
 });
 for(const r of selected){
  if(r.link){
   r.link.unit.codes.push(r.code);
   r.link.unit.estimated||=!!r.estimated;
  }
 }
 const centrals=facilities.filter(u=>u.codes.length);
 const directPupils=direct.reduce((n,s)=>n+s.students,0);
 return {selected,centrals,facilities,spacing,optimization,allocations,supply,units,direct,excluded,directPupils,satellite:selected.flatMap(r=>r.chosen),
  pupils:directPupils+selected.reduce((n,r)=>n+(r.reachable?r.n:0),0)};
}

const satelliteDemand=u=>u.n-u.directN;
function productionCap(c){
 const v=c.centralCapacity;
 return Number.isInteger(v)&&v>=2500&&v<=CENTRAL_MAX?v:CENTRAL_MAX;
}
// A village marker can represent multiple registered kitchens. Each has one shared daily limit.
function existingSPPG(points,c){
 const capacity=productionCap(c);
 return points.flatMap(point=>point.members.map(m=>({...m,point,lat:point.lat,lon:point.lon,
  land:m.land||point.land,proxy:!located(m),id:'sppg-'+m.id,capacity,spare:capacity,
  directN:0,n:0,codes:[],proposed:false}))).map((u,i)=>({...u,code:'S'+(i+1)}));
}
// Reserve direct meals first. Within each pass serve constrained sites first.
// A whole load may move to another feasible kitchen to free a slot.
function assignSupply(rows,units,radius){
 const loads=new Map(units.map(u=>[u,[]]));
 const jobs=rows.map(r=>{
  const options=[];
  for(const unit of units){
   if(unit.land!==r.host.land)continue;
   const dist=km(unit,r.host);
   if(dist<=radius)options.push({unit,dist});
  }
  options.sort((a,b)=>a.dist-b.dist||a.unit.code.localeCompare(b.unit.code));
  return {r,options};
 }).sort((a,b)=>a.options.length-b.options.length||b.r.n-a.r.n||String(a.r.host.id).localeCompare(String(b.r.host.id)));
 function put(job,link){
  const {r}=job;
  if(r.link){
   const old=r.link.unit,group=loads.get(old);
   group.splice(group.indexOf(job),1);old.n-=r.n;old.spare+=r.n;
  }
  r.link=link;r.reachable=true;
  link.unit.n+=r.n;link.unit.spare-=r.n;loads.get(link.unit).push(job);
 }
 for(const job of jobs){
  const {r,options}=job;
  const link=options.find(x=>x.unit.spare>=r.n);
  if(link){put(job,link);continue}
  outer:for(const opt of options){
   for(const prev of loads.get(opt.unit)){
    if(opt.unit.spare+prev.r.n<r.n)continue;
    const alt=prev.options.find(x=>x.unit!==opt.unit&&x.unit.spare>=prev.r.n);
    if(alt){put(prev,alt);put(job,opt);break outer}
   }
  }
  if(!r.link){
   r.link=null;r.reachable=false;
   r.supplyReason=options.length?'Sisa kapasitas SPPG tidak cukup':r.nearestSPPG?'Di luar radius pasok SPPG':'Belum ada acuan SPPG di pulau ini';
  }
 }
}
// Screen only unserved, non-estimated clusters. No change to baseline allocations.
function candidateSPPG(input,c,minShare=.5){
 const cap=productionCap(c);
 const rows=input.filter(r=>!r.link&&!r.estimated&&!r.chosen.some(s=>s.statusPending||s.samePoint?.length));
 const byLand=new Map(),groups=[];
 for(const r of rows){
  if(!byLand.has(r.host.land))byLand.set(r.host.land,[]);
  byLand.get(r.host.land).push(r);
 }
 for(const landRows of byLand.values()){
  const distances=new Map(landRows.map(r=>[r,new Map([[r,0]])]));
  for(let i=0;i<landRows.length;i++)for(let j=0;j<i;j++){
   const a=landRows[i],b=landRows[j],dist=km(a.host,b.host);
   if(dist<=c.supplyMax){distances.get(a).set(b,dist);distances.get(b).set(a,dist)}
  }
  // Start at the least connected site, grow a local group, then choose its weighted medoid.
  const remaining=new Set(landRows.slice().sort((a,b)=>distances.get(a).size-distances.get(b).size||b.n-a.n||a.host.id.localeCompare(b.host.id)));
  const hubs=new Set();
  for(const seed of remaining){
   const chosen=[];
   let n=0;
   for(const [r] of [...distances.get(seed)].sort((a,b)=>a[1]-b[1]||b[0].n-a[0].n)){
    if(!remaining.has(r)||n+r.n>cap)continue;
    chosen.push(r);n+=r.n;remaining.delete(r);
   }
   hubs.add({seed,n,chosen});
  }
  // Consolidate a lightly loaded depot only if every satellite can be reassigned.
  for(const source of [...hubs].sort((a,b)=>a.n-b.n)){
   const trial=new Map();
   for(const r of [...source.chosen].sort((a,b)=>b.n-a.n)){
    let best,shortest=Infinity;
    for(const h of hubs){
     if(h===source||h.n+(trial.get(h)?.extra||0)+r.n>cap)continue;
     const dist=distances.get(h.seed).get(r);
     if(dist<shortest){shortest=dist;best=h}
    }
    if(!best){trial.clear();break}
    if(!trial.has(best))trial.set(best,{extra:0,rows:[]});
    trial.get(best).extra+=r.n;trial.get(best).rows.push(r);
   }
   if(trial.size){
    hubs.delete(source);
    for(const [h,add] of trial){h.chosen.push(...add.rows);h.n+=add.extra}
   }
  }
  for(const h of hubs){
   let anchor=h.seed,min=Infinity;
   for(const candidate of h.chosen){
    const adj=distances.get(candidate);
    const travel=h.chosen.reduce((sum,r)=>sum+(adj.get(r)??Infinity)*r.n,0);
    if(travel<min){anchor=candidate;min=travel}
   }
   groups.push({anchor:anchor.host,chosen:h.chosen,n:h.n});
  }
 }
 return groups.sort((a,b)=>b.n-a.n||a.anchor.id.localeCompare(b.anchor.id)).map(({anchor,chosen,n},i)=>{
  const code='U'+(i+1);
  const u={id:'central-'+code,code,name:'Kandidat SPPG '+code,proposed:true,anchorId:anchor.id,place:anchor.name,
   kab:anchor.kab,kec:anchor.district,lat:anchor.lat,lon:anchor.lon,land:anchor.land,
   n,capacity:cap,spare:cap-n,codes:chosen.map(r=>r.code),estimated:chosen.some(r=>r.estimated)};
  u.directSchools=chosen.flatMap(r=>r.chosen).filter(s=>km(s,u)<=c.direct).length;
  u.max=Math.max(...chosen.map(r=>km(r.host,u)));
  u.schools=chosen.reduce((v,r)=>v+r.chosen.length,0);
  for(const r of chosen){
   const dist=km(r.host,u);
   if(dist>c.supplyMax||r.host.land!==u.land||n>cap||r.n>SATELLITE_MAX)throw Error('Alokasi tidak valid '+r.code);

  }
  return u;
 }).filter(u=>u.codes.length>=2&&u.n>=cap*minShare);
}

// Distances use the same great-circle calculation as allocation. Each SPPG
// marker represents all facilities sharing a reference coordinate.
function servicePairs(rows,points,c){
 const all=rows.concat(points),pairs=[],grid=new Map();
 const span=Math.max(c.radius,c.direct)*2;
 for(const a of all){
  if(!a.max)continue;
  const x=Math.floor(a.host.lon*105/span),y=Math.floor(a.host.lat*105/span);
  const key=(i,j)=>a.host.land+':'+i+','+j;
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
   for(const b of grid.get(key(i,j))||[]){
    const distance=km(a.host,b.host),depth=a.max+b.max-distance;
    if(depth>1e-7)pairs.push({a:b,b:a,distance,depth});
   }
  }
  const cell=key(x,y);
  if(!grid.has(cell))grid.set(cell,[]);
  grid.get(cell).push(a);
 }
 return pairs.sort((p,q)=>q.depth-p.depth);
}
function compactServices(rows,direct,allocations,neighbors,spacing,c){
 const points=new Map();
 for(const s of direct){
  const {unit,dist}=allocations.get(s.id);
  if(!points.has(unit))points.set(unit,{host:unit,code:unit.name,direct:true,chosen:[],n:0,max:0});
  const g=points.get(unit);g.chosen.push(s);g.n+=s.students;g.max=Math.max(g.max,dist);
 }
 const hubs=[...points.values()];
 const pairs=()=>servicePairs(rows,hubs,c);
 const original=pairs();
 const stats={before:original.length,pairs:original,moved:0,removed:[],merges:[],beforeSat:original.filter(x=>!x.b.direct).length};
 if(c.compact===false)return stats;
 const safe=r=>r.link&&r.chosen.every(s=>!s.estimated&&!s.statusPending&&!s.samePoint?.length);
 const dist=(a,b)=>neighbors.get(a)?.get(b)??Infinity;
 const travel=(host,xs)=>xs.reduce((v,s)=>v+s.students*dist(host,s),0);
 const pack=(host,chosen)=>({host,chosen,n:chosen.reduce((v,s)=>v+s.students,0),max:Math.max(...chosen.map(s=>dist(host,s)))});
 // Close a redundant site only if every SD has a complete assignment.
 // Keep all affected loads with their existing SPPG.
 const supplyDistance=()=>rows.reduce((v,r)=>v+r.n*(r.link?.dist||0),0);
 const initialSupply=supplyDistance();
 function consolidate(slack){
  const owners=new Map(rows.map(r=>[r.host,r]));
  for(const source of rows.slice().filter(safe).sort((a,b)=>a.n-b.n)){
   const tasks=source.chosen.map(s=>({s,options:[...neighbors.get(s).keys()].map(h=>owners.get(h))
    .filter(r=>r&&r!==source&&r.link?.unit===source.link.unit&&safe(r)&&r.n+s.students<=SATELLITE_MAX)
    .sort((a,b)=>dist(s,a.host)-dist(s,b.host))})).sort((a,b)=>a.options.length-b.options.length);
   let attempts=0;
   const targets=new Map();
   function move(i,delivery){
    if(i===tasks.length)return delivery<=source.link.dist*source.n+slack+1e-6;
    if(++attempts>2000)return false;
    const {s,options}=tasks[i];
    for(const r of options){
     if(r.n+s.students>SATELLITE_MAX)continue;
     r.n+=s.students;r.chosen.push(s);
     targets.set(s,r);
     if(move(i+1,delivery+s.students*r.link.dist))return true;
     r.n-=s.students;r.chosen.pop();
    }
    return false;
   }
   if(!move(0,0))continue;
   slack+=source.link.dist*source.n-[...targets].reduce((v,[school,dest])=>v+school.students*dest.link.dist,0);
   stats.merges.push({code:source.code,target:[...new Set([...targets.values()].map(t=>t.code))]});
   owners.delete(source.host);rows.splice(rows.indexOf(source),1);stats.removed.push(source.code);
  }
  for(const r of rows)r.max=pack(r.host,r.chosen).max;

 }
 consolidate(0);
 // Score only nearby services. Reject a change that creates more intersecting
 // pairs, worsens minimum spacing or increases pupil-weighted travel.
 const all=rows.concat(hubs);
 const closeTo=new Map();
 function nearby(s){
  if(!closeTo.has(s)){
   const span=Math.max(c.radius*2,c.radius+c.direct,c.spacing);
   const result=[];
   for(const t of all){
    const h=t.host;
    if(h.land!==s.land||Math.abs(h.lat-s.lat)>span/105||Math.abs(h.lon-s.lon)>span/105)continue;
    const d=km(s,h);
    if(d<=span)result.push([t,d]);
   }
   closeTo.set(s,result);
  }
  return closeTo.get(s);
 }
 function penalty(group,skip){
  let count=0,depth=0,short=0,near=0;
  for(const [other,d] of nearby(group.host)){
   if(skip.includes(other))continue;
   if(!other.direct&&d<c.spacing){near++;short+=c.spacing-d}
   const delta=group.max+other.max-d;
   if(group.max>0&&other.max>0&&delta>1e-7){count++;depth+=delta}
  }
  return {count,depth,short,near};
 }
 const load=r=>travel(r.host,r.chosen);
 const accept=(old,next,delta)=>delta<=1e-6&&next.near<=old.near&&next.short<=old.short+1e-7&&
  (next.count<old.count||next.count===old.count&&next.depth<old.depth-.001);
 const commit=(r,next)=>{
  const u=r.link.unit;
  u.n+=next.n-r.n;u.spare=u.capacity-u.n;
  Object.assign(r,next,{link:{unit:u,dist:km(u,next.host)}});
 };
 for(let pass=0;pass<3;pass++){
  const last=stats.moved;
  for(const {a,b} of pairs()){
   if(a.direct||!safe(a))continue;
   // Try shifting the furthest boundary school to an existing centre.
   if(!b.direct&&safe(b))for(const [r,t] of [[a,b],[b,a]]){
    const cost=(x,y)=>{
     const p=penalty(x,[r,t]),q=penalty(y,[r,t]),d=km(x.host,y.host);
     const delta=x.max&&y.max?Math.max(0,x.max+y.max-d):0;
     return {count:p.count+q.count+Number(delta>1e-7),depth:p.depth+q.depth+delta,near:p.near+q.near+Number(d<c.spacing),short:p.short+q.short+Math.max(0,c.spacing-d)};
    };
    // For small adjacent groups test alternate pairs of school sites
    // and whole-school allocations, including swaps between satellites.
    if(r===a&&r.chosen.length+t.chosen.length<=10){
     const both=r.chosen.concat(t.chosen),total=r.n+t.n,baseline=load(r)+load(t);
     let best,score=cost(r,t);
     const viable=(x,provider)=>!x.statusPending&&x.site!=='no'&&x.truck!=='no'&&km(x,provider)<=c.supplyMax;
     for(const h of r.chosen)for(const k of t.chosen){
      if(!viable(h,r.link.unit)||!viable(k,t.link.unit))continue;
      const rest=both.filter(s=>s!==h&&s!==k);
      const left=[h],right=[k];
      function propose(i,n,m,w){
       if(n>SATELLITE_MAX||m>SATELLITE_MAX||w>baseline+1e-6)return;
       if(i===rest.length){
        if(n+m!==total||r.link.unit!==t.link.unit&&(n>r.n+r.link.unit.spare||m>t.n+t.link.unit.spare))return;
        const dh=km(r.link.unit,h),dk=km(t.link.unit,k);
        if(dh+dk>r.link.dist+t.link.dist+1e-6||n*dh+m*dk>r.n*r.link.dist+t.n*t.link.dist+1e-6)return;
        const x=pack(h,left.slice()),y=pack(k,right.slice()),p=cost(x,y);
        if(accept(score,p,w-baseline)){best=[x,y];score=p}
        return;
       }
       const s=rest[i];
       if(dist(s,h)<=c.radius){left.push(s);propose(i+1,n+s.students,m,w+s.students*dist(s,h));left.pop()}
       if(dist(s,k)<=c.radius){right.push(s);propose(i+1,n,m+s.students,w+s.students*dist(s,k));right.pop()}
      }
      propose(0,h.students,k.students,0);
     }
     if(best){commit(r,best[0]);commit(t,best[1]);closeTo.clear();stats.moved++}
    }
    for(const s of r.chosen.slice()){
     if(s===r.host||t.link.dist>r.link.dist+1e-7||dist(s,t.host)>dist(s,r.host)||s.students+t.n>SATELLITE_MAX)continue;
     if(r.link.unit!==t.link.unit&&t.link.unit.spare<s.students)continue;
     const x=pack(r.host,r.chosen.filter(y=>y!==s)),y=pack(t.host,t.chosen.concat(s));
     if(!accept(cost(r,t),cost(x,y),load(x)+load(y)-load(r)-load(t)))continue;
     commit(r,x);commit(t,y);stats.moved++;
    }
   }
   for(const r of [a,b]){
    if(r.direct||!safe(r))continue;
    let best=r,score=penalty(r,[r]);
    for(const host of r.chosen){
     if(host===r.host||host.site==='no'||host.truck==='no'||km(r.link.unit,host)>Math.min(c.supplyMax,r.link.dist+1e-7))continue;
     const next=pack(host,r.chosen);
     if(next.max>c.radius)continue;
     const p=penalty(next,[r]);
     if(accept(score,p,load(next)-load(r))){score=p;best=next}
    }
    if(best!==r){commit(r,best);closeTo.clear();stats.moved++}
   }
  }
  if(last===stats.moved)break;
 }
 // Revisit consolidation after reducing supply travel. Spend at most
 // the distance already saved across the provincial network.
 consolidate(Math.max(0,initialSupply-supplyDistance()));
 all.splice(0,all.length,...rows,...hubs);closeTo.clear();
 stats.pairs=pairs();
 // Refresh spacing diagnostics against the final hosts.
 spacing.pairs=[];
 for(const r of rows)delete r.nearest;
 for(const a of rows)for(const [b,distance] of nearby(a.host)){
  if(!b.direct&&a.code<b.code&&distance<c.spacing)spacing.pairs.push({a,b,distance});
 }
 spacing.pairs.sort((a,b)=>a.distance-b.distance);
 for(const {a,b,distance} of spacing.pairs){
  if(!a.nearest)a.nearest={host:b.host,distance,n:b.n};
  if(!b.nearest)b.nearest={host:a.host,distance,n:a.n};
 }
 return stats;
}
