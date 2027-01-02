// Scores are computed once per province. Filtering and reweighting never change catchments.
const indicators=['Jumlah murid','Jumlah SD','Jarak ke acuan SPPG'];
const weightPresets={'Seimbang':[33,33,33],'Pemerataan':[15,15,70],'Cakupan':[60,30,10]};
const priorityLabels={urgent:'Sangat tinggi',high:'Tinggi',medium:'Sedang',low:'Rendah',check:'Perlu verifikasi'};
function validWeights(w){
 return Array.isArray(w)&&w.length===indicators.length&&w.every(v=>Number.isInteger(v)&&v>=0&&v<=100)&&w.some(v=>v>0);
}
function weightShare(w){
 if(!validWeights(w))throw Error('Pilih sedikitnya satu indikator.');
 const total=w.reduce((a,b)=>a+b,0);
 return w.map(v=>v/total);
}
function reviewReasons(r){
 const reasons=[];
 if(!r.nearestSPPG)reasons.push('Belum ada acuan SPPG di pulau ini');
 if(!r.reachable&&r.nearestSPPG)reasons.push(r.supplyReason||'Belum ada SPPG pemasok');
 if(r.estimated)reasons.push('Jumlah murid memakai estimasi');
 if(r.chosen.some(s=>s.statusPending))reasons.push('Status sekolah perlu diperiksa');
 if(r.chosen.some(s=>s.samePoint?.length))reasons.push('Koordinat sekolah berimpit');
 return reasons;
}
function priorityBase(rows){
 const all=rows.map(r=>({r,reasons:reviewReasons(r),values:[r.n,r.chosen.length,r.nearestSPPG?.dist??null],percentiles:[]}));
 const eligible=all.filter(p=>!p.reasons.length);
 // Midpoint of the percentile interval gives equal values the same contribution.
 for(let k=0;k<indicators.length;k++){
  eligible.sort((a,b)=>a.values[k]-b.values[k]);
  for(let i=0;i<eligible.length;){
   let j=i+1;
   while(j<eligible.length&&eligible[j].values[k]===eligible[i].values[k])j++;
   const percentile=50*(i+j)/eligible.length;
   while(i<j)eligible[i++].percentiles.push(percentile);
  }
 }
 return all;
}
function scoreLevel(score){
 return score>=75?'urgent':score>=50?'high':score>=25?'medium':'low';
}
function rankPriorities(base,weights){
 const shares=weightShare(weights);
 const ranked=base.map(b=>{
  if(b.reasons.length)return {...b,level:'check',score:null,rank:null,points:[]};
  const points=b.percentiles.map((p,k)=>p*shares[k]);
  const score=Math.round(points.reduce((s,v)=>s+v,0)*100)/100;
  return {...b,score,points,level:scoreLevel(score)};
 });
 ranked.sort((a,b)=>(b.score??-1)-(a.score??-1)||a.r.host.id.localeCompare(b.r.host.id));
 let rank=0;
 ranked.forEach((p,i)=>{
  if(p.score===null)return;
  if(i===0||p.score!==ranked[i-1].score)rank=i+1;
  p.rank=rank;
 });
 return ranked;
}
function rankNetwork(base,weights){
 const ranked=rankPriorities(base,weights);
 const byCode=new Map(ranked.map(p=>[p.r.code,p]));
 // A supplier has to open by the first phase of a dependent satellite.
 for(const p of ranked){
  const supplier=byCode.get(p.r.source);
  if(supplier&&p.score!=null&&supplier.score!=null&&supplier.score<p.score){
   Object.assign(supplier,{score:p.score,level:p.level,rank:p.rank,followsSatellite:true});
  }
 }
 return ranked.sort((a,b)=>(b.score??-1)-(a.score??-1)||Number(a.r.type==='sat')-Number(b.r.type==='sat'));
}
function setPriorities(run,weights){
 const ranked=rankPriorities(priorityBase(run.selected),weights);
 for(const {r,...result} of ranked)r.priority=result;
 return ranked.map(p=>p.r);
}
