// Compare whole satellites only. A replacement must serve all their schools.
function directCandidates(rows,anchors,config,price,cohort){
 const cell=config.direct/100,grid=new Map();
 const key=(p,i=0,j=0)=>p.land+':'+(Math.floor(p.lat/cell)+i)+','+(Math.floor(p.lon/cell)+j);
 for(const r of rows){
  const k=key(r.site);
  if(!grid.has(k))grid.set(k,[]);
  grid.get(k).push(r);
 }
 const options=[];
 const bySchool=new Map(rows.flatMap(r=>r.members.map(s=>[s,r])));
 const occupied=new Set(anchors.filter(a=>a.directN!=null).map(a=>a.lat+','+a.lon));
 for(const anchor of anchors){
  if(!anchor.land||anchor.statusPending||anchor.site==='no'||anchor.truck==='no'||anchor.samePoint?.length)continue;
  const matches=[];
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const r of grid.get(key(anchor,i,j))||[]){
   if(r.members.every(s=>cohort.get(s.id)===cohort.get(anchor.id)&&s.land===anchor.land&&km(anchor,s)<=config.direct))matches.push(r);
  }
  const existing=anchor.directN!=null;
  const hostRow=existing?null:bySchool.get(anchor);
  if(!existing&&(!hostRow||!matches.includes(hostRow)||occupied.has(anchor.lat+','+anchor.lon)))continue;
  if(existing?matches.length:matches.length>=2&&matches.reduce((n,r)=>n+r.rate.price,0)>price)options.push({anchor,existing,matches,hostRow});
 }
 return options;
}
// Bounded selection by available production. Only release the replaced unit's own shared load.
function directBundle(option,rows,config,price){
 const {anchor,existing}=option;
 const cap=existing?anchor.spare:productionCap(config);
 const host=option.hostRow;
 if(host&&(!rows.includes(host)||host.n>cap))return null;
 const initial=host?{load:host.n,base:host.rate.price,n:host.n,rows:[host]}:{load:0,base:0,n:0,rows:[]};
 const states=new Map([[initial.load+'/'+initial.rows.length,initial]]);
 for(const row of rows){
  if(row===host)continue;
  const load=existing&&row.original===anchor?0:row.n;
  for(const entry of [...states.values()]){
   const next=entry.load+load,base=entry.base+row.rate.price,key=next+"/"+Math.min(2,entry.rows.length+1);
   if(next>cap||base<=(states.get(key)?.base??0))continue;
   states.set(key,{load:next,base,n:entry.n+row.n,rows:entry.rows.concat(row)});
  }
 }
 const fee=existing?0:price;
 const group=[...states.values()].filter(g=>g.rows.length>=(existing?1:2)&&g.base>fee)
  .sort((a,b)=>b.base-a.base||b.n-a.n)[0];
 if(!group)return null;
 const schools=group.rows.flatMap(r=>r.members);
 const max=Math.max(...schools.map(s=>km(anchor,s)));
 return {...group,anchor,existing,fee,saving:group.base-fee,schools,max};
}
// Re-test the residual set after each replacement. A new site must absorb
// its own host cluster and may never share a construction point with a satellite.
function directReview(options,config,price,routes){
 const limit=remoteLimits.minutes-remoteLimits.reserve;
 const taken=new Set(),sites=new Set(),chosen=[],blocked=[],seen=new Set();
 const time=(a,s)=>s===a?0:routes.get(a)?.get(s)??Infinity;
 const viable=options.map(opt=>({...opt,eligible:opt.matches.filter(r=>r.members.every(s=>time(opt.anchor,s)<=limit))}));
 // Preserve site codes for unchanged catchments even when the anchor moves.
 const compare=(a,b)=>Number(b.existing)-Number(a.existing)||b.saving-a.saving||a.minutes-b.minutes||b.n-a.n;
 const order=new Map(),occupied=new Set();
 const signature=g=>g.rows.map(r=>r.code).sort().join('|');
 const initial=viable.map(o=>directBundle({...o,hostRow:null},o.eligible,config,price)).filter(Boolean);
 for(const g of initial)g.minutes=Math.max(...g.schools.map(s=>time(g.anchor,s)));
 for(const g of initial.sort(compare)){
  if(g.rows.some(r=>occupied.has(r)))continue;
  order.set(signature(g),order.size);
  for(const r of g.rows)occupied.add(r);
 }
 for(;;){
  const candidates=[];
  for(const opt of viable){
   const key=opt.anchor.lat+','+opt.anchor.lon;
   if(sites.has(key))continue;
   const group=directBundle(opt,opt.eligible.filter(r=>!taken.has(r)),config,price);
   if(!group)continue;
   group.minutes=Math.max(...group.schools.map(s=>time(group.anchor,s)));
   candidates.push(group);
  }
  if(!candidates.length)break;
  candidates.sort(compare);
  const best=candidates[0];
  chosen.push(best);sites.add(best.anchor.lat+','+best.anchor.lon);
  for(const r of best.rows)taken.add(r);
 }
 for(const opt of viable){
  const raw=directBundle(opt,opt.matches.filter(r=>!taken.has(r)),config,price);
  if(!raw)continue;
  const id=raw.rows.map(r=>r.code).sort().join(',');
  const missing=raw.schools.filter(s=>time(opt.anchor,s)>limit);
  if(missing.length&&!seen.has(id)){seen.add(id);blocked.push({...raw,missing})}
 }
 chosen.sort((a,b)=>(order.get(signature(a))??Infinity)-(order.get(signature(b))??Infinity));
 return {chosen,blocked:blocked.sort((a,b)=>b.saving-a.saving),saving:chosen.reduce((n,g)=>n+g.saving,0),limit};
}

// Apply decisions once across NTT, before geographic filters or phase selection.
function routesFor(points,index){
 const steps=routeSteps([...points],[],index);
 let step=steps.next();
 while(!step.done)step=steps.next();
 return step.value;
}
// Retire a satellite only after finding a complete, route-checked reassignment.
// Each trial can also move non-host schools from adjacent kitchens to make room.
function pruneSatellites(rows,review,base,c,opt,index){
 const live=new Set(rows.map(r=>({...r,members:r.members.slice()})));
 const spare=new Map();
 function add(u,n){spare.set(u,(spare.get(u)??u.spare)+n)}
 for(const g of review.chosen){
  for(const r of g.rows)add(r.original,r.n);
  if(g.existing)add(g.anchor,-g.n);
 }
 const choices=new Map(),points=new Set(),trials=[];
 const span=c.radius/100;
 const grid=new Map(),key=(s,i,j)=>s.land+':'+(Math.floor(s.lat/span)+i)+','+(Math.floor(s.lon/span)+j);
 for(const r of live){
  const k=key(r.site,0,0);
  if(!grid.has(k))grid.set(k,[]);
  grid.get(k).push(r);
 }
 for(const r of live)for(const s of r.members){
  const near=[];
  for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const t of grid.get(key(s,i,j))||[]){
   if(t===r||t.site.students+s.students>SATELLITE_MAX)continue;
   if(km(t.site,s)<=c.radius)near.push(t);
  }
  choices.set(s,near);
 }
 for(const src of live){
  if(src.members.some(s=>!choices.get(s).length))continue;
  const targets=new Set(src.members.flatMap(s=>choices.get(s)));
  const pool=[...targets].flatMap(t=>t.members.filter(s=>s!==t.site&&choices.get(s).some(x=>x!==src)));
  const flexible=new Set([...targets,...pool.flatMap(s=>choices.get(s))]);
  flexible.delete(src);
  if([...flexible].reduce((n,t)=>n+SATELLITE_MAX-t.n,0)<src.n)continue;
  trials.push(src);
  for(const s of src.members.concat(pool)){
   points.add(s);for(const t of choices.get(s))points.add(t.site);
  }
 }
 const times=routesFor(points,index),removed=[],changed=new Set();
 const canMove=(s,t)=>live.has(t)&&!changed.has(t)&&times.get(t.site)?.get(s)<=review.limit;
 for(const src of trials.sort((a,b)=>b.rate.price-a.rate.price||a.n-b.n)){
  if(changed.has(src))continue;
  const options=s=>choices.get(s).filter(t=>t!==src&&canMove(s,t));
  const tasks=src.members.map(s=>({s,to:options(s)}));
  if(tasks.some(t=>!t.to.length))continue;
  const neighbors=new Set(tasks.flatMap(t=>t.to));
  for(const r of neighbors)for(const s of r.members){
   if(s===r.site)continue;
   const to=options(s);
   if(to.length)tasks.push({s,from:r,to:[r,...to]});
  }
  tasks.sort((a,b)=>a.to.length-b.to.length||b.s.students-a.s.students);
  const loads=new Map(),alloc=new Map();
  const adjust=(r,n)=>{loads.set(r,(loads.get(r)??r.n)+n);add(r.original,-n)};
  for(const t of tasks)adjust(t.from||src,-t.s.students);
  let budget=8000;
  function assign(i){
   if(i===tasks.length)return true;
   if(--budget<0)return false;
   const {s,to}=tasks[i];
   for(const t of to){
    if((loads.get(t)??t.n)+s.students>SATELLITE_MAX||(spare.get(t.original)??t.original.spare)<s.students)continue;
    adjust(t,s.students);
    if(assign(i+1)){alloc.set(s,t);return true}
    adjust(t,-s.students);
   }
   return false;
  }
  if(!assign(0)){
   for(const t of tasks)adjust(t.from||src,t.s.students);
   continue;
  }
  for(const {s,from} of tasks){
   const t=alloc.get(s);
   if(t===from)continue;
   if(from){from.members=from.members.filter(x=>x!==s);changed.add(from)}
   t.members.push(s);changed.add(t);
  }
  live.delete(src);removed.push(src.code);
  for(const t of changed)if(loads.has(t))t.n=loads.get(t);
 }
 for(const r of changed){
  r.local=r.n;r.sources=[...new Set(r.members.map(s=>base.original.get(s.id)))];
  r.score=Math.round(100*r.members.reduce((n,s)=>n+base.original.get(s.id).priority.score*s.students,0)/r.n)/100;
  r.level=scoreLevel(r.score);
  r.rate=siteRate(r.site,opt,r.n,r.route);
  r.perStudent=Math.round(r.rate.price*1e6/r.n);
 }
 review.removed=removed;
 return [...live];
}

// Check whole original clusters against all existing kitchens on the same
// island. Keep the ordinary screen separate from a 30-minute sensitivity test.
function transferKey(p){return p.members.map(s=>s.id).sort().join('|')}
function transferReview(projects,model,satellites,review,routes,c,opt,access,index){
 const units=model.facilities.filter(u=>!u.proposed);
 const reach=remoteLimits.roadKmh*remoteLimits.minutes/60+.1;
 const requested=new Set(opt.transfers||[]),trials=[];
 const points=new Set();
 for(const project of projects.filter(p=>!p.existing)){
  const same=units.filter(u=>u.land===project.site.land).sort((a,b)=>km(a,project.site)-km(b,project.site));
  const candidates=same.filter(u=>project.members.some(s=>km(u,s)<=reach));
  if(candidates.length)for(const x of [...project.members,...candidates])points.add(x);
  trials.push({key:transferKey(project),project,nearest:same[0],candidates,active:false,parts:[]});
 }
 const times=routesFor(points,index),moved=new Set();
 // Apply selected alternatives before evaluating the remaining alternatives.
 // Their actual loads are deducted immediately, including any freight transfer.
 const ordered=trials.slice().sort((a,b)=>Number(requested.has(b.key))-Number(requested.has(a.key))||b.project.score-a.project.score);
 for(const trial of ordered){
  const p=trial.project;
  const eligible=trial.candidates.filter(u=>!projects.some(x=>x.original===u));
  const used=eligible.filter(u=>p.members.some(s=>times.get(u)?.get(s)<=remoteLimits.minutes));
  trial.reachable=p.members.filter(s=>used.some(u=>times.get(u)?.get(s)<=remoteLimits.minutes)).length;
  trial.available=used.reduce((n,u)=>n+u.spare,0);
  trial.times=times;
  if(!trial.candidates.length){trial.reason='Tidak ada SPPG satu pulau dalam jangkauan 30 menit';continue}
  if(trial.reachable<p.members.length){
   trial.reason=(p.members.length-trial.reachable)+' SD tanpa rute terpetakan ≤30 menit';continue;
  }
  const tasks=p.group.rows.map(row=>used.flatMap(u=>{
   const minutes=row.members.map(s=>times.get(u)?.get(s)??Infinity);
   const max=Math.max(...minutes);
   if(max>remoteLimits.minutes)return [];
   const strict=max<=review.limit&&row.members.every(s=>km(u,s)<=c.direct);
   return [{row,u,max,strict,travel:minutes.reduce((n,t,i)=>n+t*row.members[i].students,0)}];
  }).sort((a,b)=>a.max-b.max||a.u.code.localeCompare(b.u.code))).sort((a,b)=>a.length-b.length);
  if(tasks.some(t=>!t.length)){trial.reason='Rute tidak mencakup satu klaster utuh';continue}
  function solve(strict,move=null){
   let best=null;
   const loads=new Map(used.map(u=>[u,0]));
   function visit(i,list,max,travel){
    if(best&&(max>best.max||max===best.max&&travel>=best.travel))return;
    if(i===tasks.length){best={list,max,travel,move};return}
    for(const item of tasks[i]){
     const {u,row}=item,n=loads.get(u);
     const spare=u.spare+(move?.from===u?move.row.n:0)-(move?.to===u?move.row.n:0);
     if((strict&&!item.strict)||n+row.n>spare)continue;
     loads.set(u,n+row.n);
     visit(i+1,list.concat(item),Math.max(max,item.max),travel+item.travel);
     loads.set(u,n);
    }
   }
   visit(0,[],0,0);
   return best;
  }
  // Try one change of supplier only if the existing network cannot serve
  // all schools. Never drop the displaced satellite or change its membership.
  function rebalance(strict){
   if(tasks.some(t=>!t.some(x=>!strict||x.strict)))return null;
   const moves=[];
   for(const row of satellites){
    const from=row.original;
    if(!used.includes(from)||moved.has(row.code)||trial.available+row.n<p.n)continue;
    for(const to of units){
     if(to===from||to.land!==row.site.land||to.spare<row.n)continue;
     const distance=km(to,row.site);
     if(distance<=c.supplyMax&&roadLink(access,to,row.site,to.proxy).ok)moves.push({row,from,to,distance});
    }
   }
   for(const move of moves.sort((a,b)=>a.distance-b.distance||a.row.n-b.row.n)){
    const res=solve(strict,move);
    if(res)return res;
   }
  }
  const normal=solve(true)||rebalance(true);
  const best=normal||solve(false)||rebalance(false);
  if(!best){
   trial.reason=trial.available<p.n?'Sisa kapasitas pada rute terpetakan tidak cukup':'Tidak ada pembagian klaster yang muat';
   continue;
  }
  const {parts}=trial;
  trial.strict=!!normal;trial.max=best.max;trial.move=best.move;
  trial.overTime=0;trial.overRadius=0;
  for(const u of used){
   const rows=best.list.filter(x=>x.u===u).map(x=>x.row);
   if(!rows.length)continue;
   const members=rows.flatMap(r=>r.members),n=rows.reduce((sum,r)=>sum+r.n,0);
   const base=rows.reduce((sum,r)=>sum+r.rate.price,0);
   const minutes=Math.max(...members.map(s=>times.get(u).get(s)));
   const max=Math.max(...members.map(s=>km(u,s)));
   trial.overTime+=members.filter(s=>times.get(u).get(s)>review.limit).length;
   trial.overRadius+=members.filter(s=>km(u,s)>c.direct).length;
   const remaining=u.spare-n+(best.move?.from===u?best.move.row.n:0)-(best.move?.to===u?best.move.row.n:0);
   parts.push({code:u.code,direct:true,existing:true,transfer:p.code,site:{...u,district:u.kec},original:u,members,n,remaining,
    score:p.score,level:p.level,perStudent:0,rate:{price:0,origin:'Pengalihan bersyarat',transport:null},
    group:{anchor:u,existing:true,rows,schools:members,n,minutes,max,fee:0,base,saving:base},
    reviewNote:'Pengalihan '+p.code+' bersyarat. Periksa titik desa, radius dan waktu tempuh.'});
  }
  if(requested.has(trial.key)){
   if(trial.move){
    const {row,from,to,distance}=trial.move;
    const service=model.selected.find(r=>r.code===row.code);
    from.n-=row.n;from.spare+=row.n;from.codes=from.codes.filter(code=>code!==row.code);
    to.n+=row.n;to.spare-=row.n;to.codes.push(row.code);
    service.link={unit:to,dist:distance};
    row.original=to;row.route=freightRoute(access,to,row.site);
    row.rate=siteRate(row.site,opt,row.n,row.route);
    row.reviewNote='Pasokan '+row.code+' dialihkan dari '+from.code+' ke '+to.code+' untuk pengalihan '+p.code+'.';
    moved.add(row.code);
   }
   applyTransfer(trial,model,projects,review,routes);
  }
 }
 for(const u of model.facilities)if(u.spare<0||u.n+u.spare!==u.capacity)throw Error('Kapasitas alih layanan '+u.code);
 return trials;
}
function applyTransfer(trial,model,projects,review,routes){
 const {project,parts,times}=trial;
 const old=project.original;
 model.facilities=model.facilities.filter(u=>u!==old);
 model.units=model.units.filter(u=>u!==old.point);
 projects.splice(projects.indexOf(project),1,...parts);
 review.chosen.splice(review.chosen.indexOf(project.group),1,...parts.map(p=>p.group));
 review.saving+=project.rate.price;
 for(const part of parts){
  const u=part.original;
  u.directN+=part.n;u.n+=part.n;u.spare-=part.n;
  routes.set(u,times.get(u));
  for(const s of part.members)model.allocations.set(s.id,{type:'direct',unit:u.point,provider:u,project:part,dist:km(u,s)});
 }
 trial.active=true;
}
function locationPlan(data,opt,w,access,index){
 // Preserve the exact school sets selected in a saved transfer when rebuilding
 // after an ODS update. Recheck routes and spare capacity in transferReview.
 const cohort=new Map((opt.transfers||[]).flatMap(key=>key.split('|').map(id=>[id,key])));
 const model=regionalPlan(data,cohort),c=data.config;
 const original=setPriorities(model,w);
 const base=investmentPlan(original,c,opt,()=>true,true,access);
 const options=directCandidates(base.full.rows,[...model.facilities,...data.schools],c,opt.hub,cohort);
 const points=new Set();
 for(const o of options){
  points.add(o.anchor);
  for(const r of o.matches)for(const s of r.members)points.add(s);
 }
 const routes=routesFor(points,index);
 const review=directReview(options,c,opt.hub,routes);
 const taken=new Set(review.chosen.flatMap(g=>g.rows));
 let satellites=pruneSatellites(base.full.rows.filter(r=>!taken.has(r)),review,base,c,opt,index),projects=[];
 model.units=data.units.slice();
 const directBefore=model.direct.length;
 // Keep a proposed facility's original number only at the same school.
 let serial=Math.max(...Object.values(atlasSiteCodes.sppg));
 for(const g of review.chosen){
  const a=g.anchor,code=g.existing?a.code:'B'+(atlasSiteCodes.sppg[a.id]||++serial);
  let u=a;
  if(!g.existing){
   const point={id:'plan-'+code,code,proposed:true,name:'Usulan SPPG '+code+' · '+a.name,place:a.name,
    lat:a.lat,lon:a.lon,kab:a.kab,kec:a.district,land:a.land,members:[],radius:c.direct};
   u={...point,id:'direct-'+code,point,capacity:productionCap(c),directN:0,codes:[],estimated:false,proxy:false};
   point.members.push(u);model.units.push(point);model.facilities.push(u);
  }
  const score=Math.max(...g.rows.map(r=>r.score));
  const project={direct:true,existing:g.existing,code,site:{...a,district:a.district||a.kec},original:u,
   members:g.schools,n:g.n,score,level:scoreLevel(score),group:g,perStudent:Math.round(g.fee*1e6/g.n),
   rate:{price:g.fee,origin:g.existing?'SPPG eksisting':'SPPG baru',transport:null}};
  projects.push(project);
  u.directN+=g.n;
  for(const school of g.schools){
   model.direct.push(school);
   model.allocations.set(school.id,{type:'direct',unit:u.point,provider:u,project,dist:km(a,school)});
  }
 }
 // Rebuild the map after the budget's whole-school consolidations and direct switches.
 const served=satellites.map(r=>{
  const src=base.original.get(r.site.id);
  const row={...src,host:r.site,chosen:r.members,n:r.n,size:sizeFor(r.n),max:Math.max(...r.members.map(s=>km(r.site,s)))};
  for(const s of row.chosen)model.allocations.set(s.id,{type:'satellite',row,dist:km(row.host,s)});
  return row;
 });
 model.selected=served.concat(base.held);
 for(const u of model.facilities){u.codes=[];u.n=u.directN}
 for(const r of model.selected)if(r.link){
  const u=r.link.unit;
  u.codes.push(r.code);u.n+=r.n;
 }
 for(const u of model.facilities){
  u.spare=u.capacity-u.n;
  if(u.spare<0)throw Error('Kapasitas terlampaui '+u.code);
 }
 const transfers=transferReview(projects,model,satellites,review,routes,c,opt,access,index);
 if(c.sharedSites!==false)satellites=shareSatellites(model,satellites,base,review,c,opt,index,access);
 base.moves=satellites.flatMap(to=>to.members.map(school=>({source:base.original.get(school.id),school,to,distance:km(school,to.site)})).filter(m=>m.source.code!==to.code));
 // Explain why a neighbouring direct project cannot replace this satellite.
 for(const r of satellites){
  const p=projects.filter(p=>p.site.land===r.site.land&&km(p.site,r.site)<=c.direct)
   .sort((a,b)=>km(a.site,r.site)-km(b.site,r.site))[0];
  if(!p)continue;
  const a=p.group.anchor;
  const far=r.members.find(s=>km(s,a)>c.direct);
  const slow=r.members.find(s=>s!==a&&!(routes.get(a)?.get(s)<=review.limit));
  const hit=slow&&index.nearest(slow,3000,remoteWay);
  const why=far?far.name+' di luar radius '+c.direct+' km':
   slow&&hit&&hit.dist>remoteLimits.accessM?slow.name+' berjarak '+Math.round(hit.dist)+' m dari jalan terpetakan (batas '+remoteLimits.accessM+' m)':
   slow?'Rute ke '+slow.name+' dalam '+review.limit+' menit belum terkonfirmasi':
   p.original.spare<r.n&&r.original!==p.original?'Sisa kapasitas '+p.original.spare+' porsi untuk kebutuhan '+r.n+' porsi':
   'Periksa kembali cakupan dan kapasitas sebelum pembangunan';
  r.reviewNote=(r.reviewNote?r.reviewNote+' ':'')+'Belum digabung ke '+p.code+' ('+km(p.site,r.site).toFixed(2).replace('.',',')+' km). '+why+'.';
 }
 model.centrals=model.facilities.filter(u=>u.codes.length);
 model.satellite=model.selected.flatMap(r=>r.chosen);
 model.directPupils=model.direct.reduce((n,s)=>n+s.students,0);
 model.pupils=model.directPupils+model.selected.reduce((v,r)=>v+(r.link?r.n:0),0);
 const spacing={...model.spacing};
 const service=compactServices(model.selected,model.direct,model.allocations,null,spacing,{...c,compact:false});
 model.optimization={...model.optimization,pairs:service.pairs};
 for(const r of model.selected)delete r.nearest;
 model.spacing.pairs=[];
 for(const [i,a] of model.selected.entries())for(let j=0;j<i;j++){
  const b=model.selected[j];
  if(a.host.land!==b.host.land||Math.abs(a.host.lat-b.host.lat)>c.spacing/105)continue;
  const distance=km(a.host,b.host);
  if(distance<c.spacing)model.spacing.pairs.push({a,b,distance});
 }
 model.spacing.pairs.sort((a,b)=>a.distance-b.distance);
 for(const {a,b,distance} of model.spacing.pairs){
  a.nearest??={host:b.host,distance};b.nearest??={host:a.host,distance};
 }
 model.execution={base,review,routes,satellites,projects,directBefore,original,opt,transfers};
 model.gaps=gapReview(model,c,opt,access,index);
 return model;
}
function appliedBudget(model,inside){
 const {base,review,satellites,projects,original,opt}=model.execution;
 const scoped=rows=>rows.filter(r=>inside(r.site));
 const beforeRows=original.filter(r=>r.link&&r.priority.rank&&inside(r.host));
 const before={sat:beforeRows.length,cost:beforeRows.reduce((n,r)=>n+siteRate(r.host,opt).price,0)};
 const selected=scoped([...satellites,...projects]).map(row=>({...row,local:row.members.reduce((n,s)=>n+(inside(s)?s.students:0),0)}));
 const rows=selected.sort((a,b)=>b.score-a.score||b.local-a.local||a.site.id.localeCompare(b.site.id));
 const sat=rows.filter(r=>!r.direct),direct=rows.filter(r=>r.direct);
 const groups=new Map();
 for(const r of sat){
  const u=r.original;
  if(!groups.has(u))groups.set(u,{id:u.code,site:u,n:0,members:[]});
  const h=groups.get(u);h.n+=r.n;h.members.push(r);
 }
 const phases=executionPhases(rows);
 let cost=0;
 const lines=rows.map((r,i)=>{
  r.rank=i&&rows[i-1].score===r.score?rows[i-1].rank:i+1;
  return {r,h:groups.get(r.original),extra:r.rate.price,cost:cost+=r.rate.price};
 });
 const funded=[...groups.values()],schools=rows.flatMap(r=>r.members);
 const localSchools=schools.filter(inside),pupils=localSchools.reduce((n,s)=>n+s.students,0);
 const baseline=scoped(base.full.rows);
 return {before,full:{rows,hubs:funded,cost},sat,direct,totals:regionTotals(sat),held:base.held.filter(r=>inside(r.host)),phases,
  moves:base.moves.filter(m=>sat.some(r=>r.code===m.to.code)),lines,funded,cost,schools,localSchools,original:base.original,
  pupils,allPupils:schools.reduce((n,s)=>n+s.students,0),target:pupils,savings:before.cost-cost,
  baseline:baseline.reduce((n,r)=>n+r.rate.price,0),baseCount:baseline.length,review};
}
// Additional coverage is a separate decision: reserve available capacity once
// and compare the same remaining clusters under both capital scenarios.
function gapReview(model,config,opt,access,index){
 const free=new Map(model.facilities.map(u=>[u,u.spare])),reuse=[],remaining=[];
 const unserved=model.selected.filter(r=>!r.link&&!r.estimated&&!r.chosen.some(s=>s.statusPending||s.samePoint?.length));
 for(const r of unserved.slice().sort((a,b)=>b.n-a.n||a.code.localeCompare(b.code))){
  const choices=model.facilities.filter(u=>u.land===r.host.land&&free.get(u)>=r.n&&km(u,r.host)<=config.supplyMax&&roadLink(access,u,r.host,u.proxy).ok)
   .sort((a,b)=>km(a,r.host)-km(b,r.host));
  if(!choices.length){remaining.push(r);continue}
  const u=choices[0];free.set(u,free.get(u)-r.n);
  reuse.push({row:r,unit:u,price:siteRate(r.host,opt).price});
 }
 const byCode=new Map(remaining.map(r=>[r.code,r]));
 const groups=candidateSPPG(remaining,config,0).map(h=>{
  const rows=h.codes.map(code=>byCode.get(code));
  const anchor=rows.find(r=>r.host.id===h.anchorId).host;
  return {h,anchor,rows};
 });
 const points=new Set();
 for(const g of groups){
  g.sites=[];
  for(const {host} of g.rows){
   if(!g.rows.every(r=>km(host,r.host)<=config.supplyMax))continue;
   const near=g.rows.filter(r=>r.chosen.every(s=>km(host,s)<=config.direct));
   points.add(host);
   for(const r of near)for(const s of r.chosen)points.add(s);
   g.sites.push({host,near,travel:g.rows.reduce((n,r)=>n+r.n*km(host,r.host),0)});
  }
 }
 const times=routesFor(points,index);
 for(const g of groups){
  const {rows}=g;
  const price=r=>siteRate(r.host,opt).price;
  const sum=rows=>rows.reduce((n,r)=>n+price(r),0);
  for(const site of g.sites){
   site.direct=site.near.filter(r=>r.chosen.every(s=>s===site.host||times.get(site.host)?.get(s)<=remoteLimits.minutes-remoteLimits.reserve));
  }
  const best=g.sites.sort((a,b)=>sum(b.direct)-sum(a.direct)||a.travel-b.travel)[0];
  g.direct=best.direct;g.anchor=best.host;
  Object.assign(g.h,{anchorId:g.anchor.id,place:g.anchor.name,kab:g.anchor.kab,kec:g.anchor.district,
    lat:g.anchor.lat,lon:g.anchor.lon,max:Math.max(...rows.map(r=>km(r.host,g.anchor)))});
  delete g.sites;
  g.sat=sum(rows);
  g.sppg=opt.hub+g.sat-sum(g.direct);
  g.threshold=g.sppg-g.sat;
  g.kg=rows.reduce((n,r)=>n+siteRate(r.host,opt,r.n).kg,0);
 }
 return {reuse,groups};
}
