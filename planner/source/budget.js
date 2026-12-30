// Unit costs are in whole millions of rupiah. Work on private assignments.
function budgetFold(units,capacity,radius,point,demand){
 const live=new Set(units);
 for(const source of units.slice().sort((a,b)=>a.n-b.n)){
  const tasks=[];
  for(const item of source.members){
   const site=point(item),load=demand(item),options=[];
   for(const t of live){
    if(t===source||t.site.land!==site.land||t.n+load>capacity)continue;
    const dist=km(t.site,site);
    if(dist<=radius)options.push({t,dist});
   }
   if(!options.length)break;
   tasks.push({item,load,options:options.sort((a,b)=>a.dist-b.dist)});
  }
  if(tasks.length!==source.members.length)continue;
  tasks.sort((a,b)=>a.options.length-b.options.length||b.load-a.load);
  // Revert every trial move unless the whole kitchen can be removed.
  let attempts=0;
  function assign(i){
   if(i===tasks.length)return true;
   if(++attempts>5000)return false;
   const {item,load,options}=tasks[i];
   for(const {t} of options){
    if(t.n+load>capacity)continue;
    t.n+=load;t.members.push(item);
    if(assign(i+1))return true;
    t.n-=load;t.members.pop();
   }
   return false;
  }
  if(assign(0))live.delete(source);
 }
 return [...live];
}
// Each nonempty priority band is one execution phase.
function executionPhases(rows){
 const phases=[];
 let totalPupils=0,totalCost=0;
 rows.forEach((r,i)=>{
  if(phases.at(-1)?.level!==r.level){
   phases.push({number:phases.length+1,level:r.level,start:i,pupils:0,cost:0,priced:0,transport:0});
  }
  const p=phases.at(-1);
  r.phase=p.number;
  r.order=i;
  p.end=i+1;
  if(r.direct)p.direct=(p.direct||0)+1;
  p.pupils+=r.local;
  totalPupils+=r.local;
  p.totalPupils=totalPupils;
  p.cost+=r.rate.price;
  p.totalCost=totalCost+=r.rate.price;
  r.phaseCost=p.cost;
  if(r.rate.transport!=null){p.priced++;p.transport+=r.rate.transport}
 });
 return phases;
}
const maxUnitCost=1000000;
const validUnitCost=v=>Number.isInteger(v)&&v>0&&v<=maxUnitCost;
// Capital is in whole million rupiah. Recurring costs are in rupiah per satellite.
const atlasProvince='Nusa Tenggara Timur';
const freightModes={road:'Darat',sea:'Laut',air:'Pesawat',drone:'Drone'};
function roadLink(access,from,to,proxy=false){
 if(!access||!from||!to||!from.land||from.land!==to.land)return {ok:false,reason:'Acuan darat belum tersedia'};
 const key=p=>p.lat+','+p.lon;
 const a=key(from),b=key(to),first=access.distance[a],last=access.distance[b];
 const far=(dist,limit)=>dist==null||dist>limit;
 const label=m=>m==null?'tidak terpetakan':m+' m dari jalan';
 if(far(first,proxy?access.proxyLimit:access.limit))return {ok:false,reason:'Akses asal '+label(first)};
 if(far(last,access.limit))return {ok:false,reason:'Akses tujuan '+label(last)};
 if(!access.reach[a]?.includes(access.nodes[b]))return {ok:false,reason:'Jalur kendaraan belum tersambung di peta'};
 return {ok:true,reason:'Jalan terhubung · akses '+(proxy?'acuan desa ':'asal ')+first+' m, tujuan '+last+' m'};
}
function freightRoute(access,unit,site){
 if(!unit||!unit.land||!site.land)return {mode:'check',reason:'Pemasok atau pulau belum diketahui'};
 if(unit.land===site.land){
  const path=roadLink(access,unit,site,unit.proxy);
  return {mode:path.ok?'road':'check',reason:path.reason};
 }
 const ports=access?.ports;
 if(ports&&unit.land===ports.bolok.land&&site.land===ports.hansisi.land){
  const start=roadLink(access,unit,ports.bolok,unit.proxy),end=roadLink(access,ports.hansisi,site);
  const status=[!start.ok&&start.reason,!end.ok&&end.reason].filter(Boolean).join(' · ');
  return {mode:'sea',plusRoad:true,via:'Bolok–Hansisi',connected:start.ok&&end.ok,
    reason:'Bolok–Hansisi · '+(status||'akses darat kedua sisi terhubung')};
 }
 return {mode:'sea',plusRoad:true,connected:false,reason:'Berbeda pulau · cek pelabuhan, lintasan dan akses darat'};
}
// Screen unserved islands independently of confirmed same-island allocations.
// Reserve spare capacity once across NTT before applying any regional filter.
function islandFreight(run,config,access,opt){
 const spare=new Map(run.facilities.map(u=>[u,u.spare])),result=new Map();
 const rows=run.selected.filter(r=>!r.link&&!r.nearestSPPG&&r.host.land).sort((a,b)=>b.n-a.n||a.code.localeCompare(b.code));
 for(const r of rows){
  const site=r.host,load=r.n;
  const candidates=[];
  for(const u of run.facilities){
   if(u.proposed||!u.land||u.land===site.land||spare.get(u)+1e-8<load)continue;
   const dist=km(u,site);
   if(dist>config.supplyMax)continue;
   const route=freightRoute(access,u,site);
   const length=route.via?km(u,access.ports.bolok)+km(access.ports.bolok,access.ports.hansisi)+km(access.ports.hansisi,site):dist;
   candidates.push({u,route,length});
  }
  candidates.sort((a,b)=>Number(!!b.route.via)-Number(!!a.route.via)||Number(b.route.connected)-Number(a.route.connected)||a.length-b.length||a.u.code.localeCompare(b.u.code));
  const picked=candidates[0];
  if(!picked)continue;
  const {u,route}=picked;
  spare.set(u,spare.get(u)-load);
  result.set(r.code,{site,original:u,route,code:r.code,n:r.n,rate:siteRate(site,opt,r.n,route)});
 }
 return result;
}
const defaultFreight={mode:'auto',days:20,kgPer100:10,kgTrip:null,trips:4,road:500000,sea:4800,air:70000,drone:19000,plusRoad:false,maintenance:null};
const freightLimits={days:31,trips:100,road:100000000,sea:1000000,air:1000000,drone:1000000,maintenance:1000000000};
function validFreight(f){
 return f&&(f.mode==='auto'||Object.hasOwn(freightModes,f.mode))&&Number.isFinite(f.kgPer100)&&f.kgPer100>0&&f.kgPer100<=100&&(f.kgTrip===null||Number.isFinite(f.kgTrip)&&f.kgTrip>0&&f.kgTrip<=10000)&&typeof f.plusRoad==='boolean'&&
  Object.entries(freightLimits).every(([key,max])=>key==='maintenance'&&f[key]===null||
    Number.isSafeInteger(f[key])&&f[key]>=(key==='maintenance'?0:1)&&f[key]<=max);
}
function shippingCost(portions,f,mode=f.mode){
 const kg=f.kgTrip==null?Math.ceil(portions*f.days*Math.round(f.kgPer100*1000)/100000):Math.round(f.kgTrip*f.trips*1000)/1000;
 const perTrip=Math.round(kg/f.trips*1000)/1000;
 if(mode==='auto'||mode==='check')return {kg,perTrip,billed:null,land:null,freight:null,transport:null};
 const land=mode==='road'||f.plusRoad?f.road*f.trips:0;
 const billed=mode==='sea'?Math.max(kg,50*f.trips):kg;
 const freight=mode==='road'?0:Math.round(billed*f[mode]);
 return {kg,perTrip,billed,land,freight,transport:land+freight};
}
function modeName(f){
 if(f.mode==='check')return 'Cek akses';
 if(f.mode==='auto')return 'Otomatis';
 return (f.plusRoad&&f.mode!=='road'?'Darat + ':'')+freightModes[f.mode];
}
function rateLabel(rule){
 return [rule.district,rule.kab].filter(Boolean).join(', ')||atlasProvince;
}
function siteRate(site,opt,portions=0,route){
 const rules=(opt.rates||[]).filter(r=>r.kab===site.kab&&(!r.district||r.district===site.district))
  .sort((a,b)=>Number(!!b.district)-Number(!!a.district));
 const priceRule=rules.find(r=>r.sat!=null),logRule=rules.find(r=>r.log);
 const price=priceRule?.sat??opt.sat,log=logRule?.log||opt.log||defaultFreight;
 if(!validUnitCost(price)||!validFreight(log))throw Error('Tarif wilayah tidak valid');
 const auto=log.mode==='auto'||(route?.mode==='sea'&&log.mode==='road');
 const actual=auto?{...log,mode:route?.mode||'check',plusRoad:!!route?.plusRoad}:log;
 const shipping=shippingCost(portions,actual);
 return {price,origin:priceRule?rateLabel(priceRule):atlasProvince,log:actual,settings:log,auto,route,logOrigin:logRule?rateLabel(logRule):atlasProvince,
  ...shipping,monthly:shipping.transport==null?null:shipping.transport+(log.maintenance??0)};
}
function regionTotals(rows){
 const t={count:rows.length,priced:0,cost:0,transport:0,maintenance:0,maintained:0,monthly:0};
 for(const {rate} of rows){
  t.cost+=rate.price;if(rate.transport==null)continue;
  t.priced++;t.transport+=rate.transport;t.monthly+=rate.monthly;
  if(rate.log.maintenance!=null){t.maintained++;t.maintenance+=rate.log.maintenance}
 }
 return t;
}
function investmentPlan(input,c,opt,inside=()=>true,bySite=false,access){
 const {sat}=opt;
 if(!validUnitCost(sat))throw Error('Harga paket tidak valid');
 const relevant=bySite?input:input.filter(r=>r.chosen.some(s=>inside(s)&&s.students>0));
 const held=relevant.filter(r=>(!bySite||inside(r.host))&&(!r.link||!r.priority.rank));
 const ready=relevant.filter(r=>r.link&&r.priority.rank);
 const sum=xs=>xs.reduce((n,s)=>n+s.students,0);
 const local=xs=>sum(xs.filter(inside));
 const original=new Map(ready.flatMap(r=>r.chosen.map(s=>[s.id,r])));
 const raw=ready.map(r=>({site:r.host,code:r.code,original:r.link.unit,n:r.n,members:r.chosen.slice()}));
 const originalSites=bySite?raw.filter(r=>inside(r.site)):raw;
 const before={sat:originalSites.length,hub:new Set(originalSites.map(r=>r.original)).size};
 before.cost=originalSites.reduce((n,r)=>n+siteRate(r.site,opt).price,0);
 function byProvider(rows){
  const groups=new Map();
  for(const r of rows){
   const site=r.original;
   if(!groups.has(site))groups.set(site,{id:site.code,site,n:0,members:[]});
   const h=groups.get(site);h.members.push(r);h.n+=r.n;
  }
  return groups;
 }
 // Never move a school to a different SPPG in the budget scenario.
 const combined=[...byProvider(raw).values()].flatMap(h=>budgetFold(h.members,SATELLITE_MAX,c.radius,s=>s,s=>s.students)).filter(r=>!bySite||inside(r.site));
 for(const r of combined){
  r.local=local(r.members);
  r.score=Math.round(100*r.members.reduce((v,s)=>v+original.get(s.id).priority.score*s.students,0)/r.n)/100;
 }
 const rows=combined.sort((a,b)=>b.score-a.score||b.local-a.local||a.site.id.localeCompare(b.site.id));
 rows.forEach((r,i)=>{
  r.rank=i&&rows[i-1].score===r.score?rows[i-1].rank:i+1;
  r.level=scoreLevel(r.score);
  r.sources=[...new Set(r.members.map(s=>original.get(s.id)))];
  r.nearest=original.get(r.site.id)?.nearestSPPG?.dist;
  r.route=freightRoute(access,r.original,r.site);
  r.rate=siteRate(r.site,opt,r.n,r.route);
  r.perStudent=Math.round(r.rate.price*1e6/r.n);
 });
 const groups=byProvider(rows),funded=[...groups.values()];
 const totals=regionTotals(rows),cost=totals.cost;
 const full={rows,hubs:funded,cost};
 const phases=executionPhases(rows);
 let cumulative=0;
 const lines=rows.map(r=>({r,h:groups.get(r.original),extra:r.rate.price,cost:cumulative+=r.rate.price}));
 const schools=lines.flatMap(l=>l.r.members);
 const localSchools=schools.filter(inside);
 const moves=[];
 for(const r of full.rows)for(const school of r.members){
  const source=original.get(school.id);
  if(source.code!==r.code)moves.push({source,school,to:r,distance:km(school,r.site)});
 }
 return {before,full,totals,held,phases,moves,lines,funded,cost,schools,localSchools,original,
  pupils:sum(localSchools),allPupils:sum(schools),target:sum(localSchools),
  savings:before.cost-full.cost};
}
