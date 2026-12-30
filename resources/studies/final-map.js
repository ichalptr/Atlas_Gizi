// Projection of the applied plan only. Province-wide phases stay fixed across filters.
function openFinalMap(options={phase:0,kind:'all',links:true}){
 closeMenus();hidePeek();clearAccessMark();map.closePopup();
 geoFocus='';tab=options.tab||'clusters';
 const budget=appliedBudget(run,()=>true);
 const all=budget.full.rows.filter(r=>regionMatch(r.site));
 const held=budget.held.filter(r=>regionMatch(r.host));
 if(options.phase>budget.phases.length)options.phase=0;
 const plan={budget,all,held,options,metrics:[...$('metrics').children],note:$('mapSub').textContent};
 resultMap={finalPlan:plan,items:[],lines:[],center:map.getCenter(),zoom:map.getZoom(),scope:geoKab+'|'+geoKec,
  search:$('search').value,placeholder:$('search').placeholder};
 document.body.classList.add('final-map');
 $('priorityMap').setAttribute('aria-pressed','false');
 $('distribution').setAttribute('aria-pressed','true');
 $('dirCount').parentElement.querySelector('h2').textContent='Rencana distribusi';
 $('search').value='';$('search').placeholder='Cari dapur, sekolah, atau kode';
 $('clusterTab').parentElement.insertAdjacentHTML('beforebegin',`<div id="planFilters">
 <select id="planUntil" aria-label="Pembangunan kumulatif sampai fase">
 <option value="0">Semua fase</option>
 ${budget.phases.map(p=>'<option value="'+p.number+'" title="'+priorityLabels[p.level]+'">Hingga fase '+p.number+'</option>').join('')}
 </select><select id="planKind" aria-label="Jenis pembangunan"><option value="all">Semua dapur</option><option value="sppg">SPPG baru</option><option value="sat">Satelit</option></select>
 <select id="unitView" aria-label="Filter SPPG" hidden><option value="all">Semua SPPG</option><option value="existing">SPPG eksisting</option><option value="new">SPPG usulan</option><option value="supply">Memasok satelit</option></select></div>`);
 $('planUntil').value=String(options.phase);$('planKind').value=options.kind;
 $('planUntil').onchange=()=>{options.phase=+$('planUntil').value;listFinalMap()};
 $('unitView').onchange=()=>{options.unitView=$('unitView').value;listFinalMap()};
 $('planKind').onchange=()=>{options.kind=$('planKind').value;listFinalMap()};
 $('orderResults').insertAdjacentHTML('beforebegin','<button class="action" id="planCSV">CSV '+ico('download')+'</button>');
 $('planCSV').onclick=exportFinalMap;

 $('mapSub').textContent='Proyeksi Atlas berdasarkan lokasi dapur dan fase prioritas se-NTT. Biaya pembangunan di luar operasional. Garis putus-putus menunjukkan pasokan bahan baku. Garis penuh menunjukkan layanan ke SD. Keduanya menggunakan jarak lurus.';
 $('legend').innerHTML='<span class="plan-tag">Simulasi</span><span><i class="dot fp-sat"></i>Satelit baru</span><span><i class="dot fp-new"></i>SPPG baru</span><span><i class="dot fp-supply"></i>SPPG eksisting</span><span><i class="dot fp-school"></i>SD</span><span><i class="dot fp-count"></i>Jumlah lokasi</span>';
 plan.key=$('legend').innerHTML;plan.description=$('mapSub').textContent;
 $('layerMenu').innerHTML=roadMenu()+'<label><input id="planLinks" type="checkbox">Garis pasok dan layanan saat diperbesar</label>';
 $('layerMenu').insertAdjacentHTML('beforeend','<label><input id="planUnits" type="checkbox">SPPG eksisting</label>');
 $('planUnits').checked=options.showUnits!==false;
 $('planUnits').onchange=e=>{options.showUnits=e.target.checked;regionalPaint()};
 $('planLinks').checked=options.links;
 $('planLinks').onchange=e=>{options.links=e.target.checked;regionalPaint()};
 $('dirOpen').childNodes.forEach(n=>{if(n.nodeType===3)n.textContent=' Rencana distribusi '});
 listFinalMap();
}
function closeFinalMap(previous){
 $('metrics').replaceChildren(...previous.finalPlan.metrics);
 $('mapSub').textContent=previous.finalPlan.note;
 $('transferAudit')?.remove();$('planFilters').remove();$('planCSV').remove();$('planFocusBack')?.remove();
 $('dirOpen').childNodes.forEach(n=>{if(n.nodeType===3)n.textContent=' Direktori lokasi '});
 $('layerMenu').hidden=true;
 document.body.classList.remove('final-map','priority-plan');
 $('distribution').setAttribute('aria-pressed','false');
 $('priorityMap').setAttribute('aria-pressed','false');
}
function finalKind(r){return r.transfer?'Alih '+r.transfer+' bersyarat':r.direct?(r.existing?'SPPG eksisting':'SPPG baru'):'Satelit baru'}
function finalTone(r){return !r.direct?'fp-sat':r.existing?'fp-supply':'fp-new'}
function listFinalMap(){
 const state=resultMap,{budget,options,all,held}=state.finalPlan;
 const q=$('search').value.trim().toLowerCase(),exact=/^[bks]\d+$/.test(q);
 options.tab=tab;
 $('planKind').hidden=tab==='units';
 $('unitView').hidden=tab!=='units';
 $('unitView').value=options.unitView||'all';
 $('dirCount').parentElement.querySelector('h2').textContent=tab==='units'?'Direktori SPPG':'Rencana distribusi';
 const rows=all.filter(r=>{
  if(options.phase&&r.phase>options.phase)return false;
  if(tab==='units')return true;
  if(options.kind!=='all'&&!!r.direct!==(options.kind==='sppg'))return false;
  if(!q)return true;
  const codes=[r.code,r.original.code,r.transfer||'',...(r.direct?r.group.rows.map(x=>x.code):r.shared?.codes||[])];
  if(exact)return codes.some(c=>c.toLowerCase()===q);
  if(tab==='schools')return r.members.some(s=>[s.name,s.id,s.district,s.kab].join(' ').toLowerCase().includes(q));
  return [...codes,r.site.name,r.site.kab,r.site.district,r.original.name,...r.members.flatMap(s=>[s.name,s.id])].join(' ').toLowerCase().includes(q);
 });
 state.items=rows.map(r=>({row:r,point:r.site,label:r.code+' · '+(r.transfer?r.site.place:r.site.name),tone:finalTone(r),
  open:()=>openPlanRecord(r,budget)}));
 const count=rows.filter(r=>!r.direct).length,added=rows.filter(r=>r.direct&&!r.existing).length;
 const total=k=>rows.reduce((sum,r)=>sum+k(r),0);
 const cost=total(r=>r.rate.price),pupils=total(r=>r.n),schools=total(r=>r.members.length);
 $('metrics').innerHTML=[
  [fmt(count),'Satelit baru','Satelit'],[fmt(added),'SPPG baru','SPPG baru'],
  [fmt(pupils),'Murid · '+fmt(schools)+' SD','Murid'],[moneyM(cost),'Investasi pembangunan','Investasi']
 ].map(([v,label,short])=>'<div class="metric"><div><b>'+v+'</b><small data-short="'+short+'">'+label+'</small></div></div>').join('');
 $('listStatus').textContent=fmt(held.length)+' klaster di luar rencana';
 if(rows.some(r=>r.transfer))$('listStatus').textContent='Simulasi pengalihan · perlu verifikasi';
 $('planCSV').disabled=!rows.length;
 $('planUntil').title=options.phase?priorityLabels[budget.phases[options.phase-1].level]:'Semua fase';
 planDirectory(state,q,exact);fitFinalMap();
}
// One row per facility. Supplying satellites is a role, independent of site status.
function planUnits(state,q,exact){
 const {options}=state.finalPlan;
 const byUnit=new Map();
 if(!options.phase){
  for(const u of run.facilities)if(!u.proposed&&regionMatch(u))byUnit.set(u,[]);
 }
 for(const item of state.items){
  const u=item.row.original;
  if(!byUnit.has(u))byUnit.set(u,[]);
  byUnit.get(u).push(item);
 }
 const entries=[];
 for(const [u,items] of byUnit){
  const project=items.find(i=>i.row.direct);
  const satellites=items.filter(i=>!i.row.direct);
  const count=satellites.length;
  const label=u.proposed&&project?project.label:u.code+' · '+u.name;
  const view=options.unitView;
  if(view==='existing'&&u.proposed||view==='new'&&!u.proposed||view==='supply'&&!count)continue;
  const codes=[u.code,...items.flatMap(i=>[i.row.code,i.row.transfer||''])];
  if(q&&(exact?!codes.some(c=>c.toLowerCase()===q):![label,u.kec,u.kab,u.place,...codes].join(' ').toLowerCase().includes(q)))continue;
  const status=u.proposed?'SPPG usulan':'SPPG eksisting';
  const tone=u.proposed?'fp-new':'fp-supply';
  const demand=satellites.reduce((n,x)=>n+x.row.n,0);
  const roles=[];
  if(u.directN)roles.push(project?.row.transfer?'Alih '+project.row.transfer+' bersyarat':'Langsung ke SD');
  if(count)roles.push('Memasok '+fmt(count)+' satelit');
  if(!roles.length)roles.push('Tanpa alokasi dalam pilihan');
  const open=()=>project?project.open():u.codes.length?centralDetail(u):regionalDetail(u.point.id);
  entries.push({point:u,label,status,count,demand,code:u.code,tone,open,items,
   peek:()=>pointSummary(status+' · '+u.code,u.name,u.kec,[['Langsung ke SD',fmt(u.directN)+' porsi/hari'],['Pasokan ke '+count+' satelit',fmt(demand)+' porsi/hari'],['Kapasitas',fmt(u.capacity)+' porsi/hari']]),
   html:`<span class="row-top"><strong><i class="dot ${tone}"></i>${status}</strong>${esc(u.kec)}</span>
    <b>${esc(label)}</b><small>${roles.join(' · ')}</small><small>${fmt(u.directN+demand)} / ${fmt(u.capacity)} porsi per hari</small>`,
   focus:()=>{if(items.length)focusPlanSite(items[0],items);else{fitFinalMap();map.setView(planCoords(u),15,{animate:false});regionalPaint()}}});
 }
 const total=entries.length,added=entries.filter(x=>x.point.proposed).length;
 const supply=entries.filter(x=>x.count).length,count=entries.reduce((n,x)=>n+x.count,0);
 $('metrics').innerHTML=[
  [total-added,'SPPG eksisting','Eksisting'],[added,'SPPG usulan','Usulan'],[supply,'SPPG yang memasok satelit','Pasok satelit'],[count,'Satelit dipasok','Satelit']
 ].map(([v,label,short])=>'<div class="metric"><div><b>'+fmt(v)+'</b><small data-short="'+short+'">'+label+'</small></div></div>').join('');
 $('listStatus').textContent=fmt(supply)+' dari '+fmt(total)+' memasok satelit';
 $('planCSV').disabled=!total;
 return entries;
}
function exportUnitPlan(){
 const rows=resultMap.directory.map(({point:u,status,count,demand,items})=>[
  u.code,u.name,status,u.kab,u.kec,u.lat,u.lon,u.directN,count,demand,u.capacity,items.filter(x=>!x.row.direct).map(x=>x.row.code).join(' | ')]);
 csv('SPPG - '+(geoKec||geoKab||'NTT')+'.csv',[
  ['Kode','Nama SPPG','Status','Kabupaten','Kecamatan','Lintang','Bujur','Porsi langsung per hari','Satelit dipasok','Porsi ke satelit per hari','Kapasitas per hari','Kode satelit'],...rows]);
}
function planDirectory(state,q,exact){
 const plan=state.finalPlan;
 const names={clusters:'clusterTab',schools:'schoolsTab',units:'unitsTab'};
 for(const [name,id] of Object.entries(names)){
  $(id).className=name===tab?'sel':'';$(id).setAttribute('aria-pressed',name===tab);
 }
 $('search').placeholder={clusters:'Cari dapur, sekolah, atau kode',schools:'Cari SD, NPSN, atau kode dapur',units:'Cari SPPG, desa, atau kode satelit'}[tab];
 const entries=tab==='units'?planUnits(state,q,exact):[];
 if(tab==='clusters'){
  for(const item of state.items){
   const {row:r,label,tone}=item;
   const html=`<span class="row-top"><strong><i class="dot ${tone}"></i>Fase ${r.phase} · ${finalKind(r)}</strong><span class="severity pr-${r.level}">${priorityLabels[r.level]}</span></span>
    <b>${esc(label)}</b><small>${esc(r.site.district)} · ${r.transfer?'Tanpa pembangunan':moneyM(r.rate.price)}</small>
    <span class="row-facts">${ico('school')}${r.members.length} SD <i></i>${ico('people')}${fmt(r.n)} murid <i></i>${ico('central')}${r.direct?'Langsung':esc(r.original.code)}</span>`;
   entries.push({label,html,open:item.open,focus:()=>focusPlanSite(item)});
  }
 }else if(tab==='schools'){
  for(const item of state.items){
   const r=item.row,byCode=exact||!q;
   for(const s of r.members){
    const label=s.name;
    if(!byCode&&![label,s.id,s.kab,s.district].join(' ').toLowerCase().includes(q))continue;
    entries.push({label,html:`<b>${esc(label)}</b><small>${esc(s.district)} · ${fmt(s.students)} murid</small><small>Fase ${r.phase} · ${esc(r.code)} · ${finalKind(r)}</small>`,
     open:()=>regionalDetail(s.id),focus:()=>focusPlanSite(item)});
   }
  }
 }
 // Keep unbudgeted schools searchable without billing them.
 state.context=[];
 if(!plan.options.phase&&plan.options.kind==='all'&&tab==='schools'){
  const served=new Set(plan.budget.full.rows.flatMap(r=>r.members));
  for(const point of geoRows.schools){
   if(served.has(point))continue;
   const a=run.allocations.get(point.id),code=a.row?.code||a.provider?.code||'',label=point.name;
   if(q&&(exact?code.toLowerCase()!==q:![label,point.id,point.district,point.kab,code].join(' ').toLowerCase().includes(q)))continue;
   const note=a.row?'Di luar rencana · '+code:autoDestination(a);
   const entry={point,label,code:'SD',tone:'fp-school',
    html:`<b>${esc(label)}</b><small>${esc(point.district)} · ${fmt(point.students)} murid</small><small>${esc(note)}</small>`,
    open:()=>regionalDetail(point.id),peek:()=>schoolPeek(point),
    focus:()=>{fitFinalMap();map.setView(planCoords(point),15,{animate:false});regionalPaint()}};
   entries.push(entry);state.context.push(entry);
  }
 }
 $('dirCount').textContent=fmt(entries.length);
 state.directory=entries;
 const list=$('directoryList');list.scrollTop=0;
 list.innerHTML=entries.length?'':'<p class="empty">Tidak ada hasil dalam rencana ini.</p>';
 let shown=0;
 function more(){
  $('morePlan')?.remove();
  const part=entries.slice(shown,shown+80);
  list.insertAdjacentHTML('beforeend',part.map(({html,label},j)=>`<div class="plan-entry"><button class="rowbtn" data-plan-open="${shown+j}"><div>${html}</div></button>
  <button class="plan-focus" data-plan-focus="${shown+j}" title="Fokus di peta" aria-label="Fokus ${esc(label)} di peta">${ico('focusMap')}</button></div>`).join(''));
  shown+=part.length;
  if(shown<entries.length){
   list.insertAdjacentHTML('beforeend','<button class="action" id="morePlan">Tampilkan lagi</button>');
   $('morePlan').onclick=more;
  }
 }
 more();
}
function exportFinalMap(){
 if(tab==='units')return exportUnitPlan();
 const rows=resultMap.items.map(({row:r})=>[r.phase,r.code,finalKind(r),r.site.name,r.site.kab,r.site.district,r.site.lat,r.site.lon,
  r.members.length,r.n,r.rate.price*1e6,r.direct&&!r.transfer?'':r.original.code,r.direct?'':km(r.site,r.original).toFixed(2),
  Math.max(...r.members.map(s=>km(r.site,s))).toFixed(2),r.members.map(s=>s.id).join(' | '),priorityLabels[r.level],r.reviewNote||'']);
 csv('Proyeksi Atlas - '+(geoKec||geoKab||'NTT')+'.csv',[
  ['Fase NTT','Kode','Jenis','Lokasi acuan','Kabupaten','Kecamatan','Lintang','Bujur','SD','Murid','Investasi Rp','SPPG pemasok','Jarak pasok lurus km','Jarak layanan SD terjauh lurus km','NPSN','Prioritas','Alasan dipertahankan'],...rows]);
}
function planCoords(p){return [p.lat,p.lon]}
function fitFinalMap(){
 const state=resultMap;
 state.finalPlan.focus=null;
 $('planFocusBack')?.remove();
 map.invalidateSize({pan:false});
 const points=(tab==='units'?state.directory:[...state.items,...state.context]).map(x=>planCoords(x.point));
 if(tab==='clusters'&&!$('search').value.trim()&&(geoKab||geoKec)&&state.finalPlan.options.showUnits!==false){
  const assigned=new Set(state.items.map(x=>x.row.original));
  for(const u of run.facilities) if(!u.proposed&&(regionMatch(u)||assigned.has(u)))points.push(planCoords(u));
 }
 const bounds=points.length?points:geoKab&&geoRows.schools.length?geoRows.schools.map(planCoords):geoBase.getBounds();
 map.fitBounds(bounds,{...fitOptions(),maxZoom:12});
 regionalPaint();
}
function focusPlanSite(item,items=[item]){
 resultMap.finalPlan.options.links=true;$('planLinks').checked=true;
 toggleDirectory(false);
 resultMap.finalPlan.focus=items;
 if(!$('planFocusBack')){
  $('mapInfo').insertAdjacentHTML('beforebegin','<button class="smallbtn" id="planFocusBack">'+ico('back')+' Semua lokasi</button>');
  $('planFocusBack').onclick=fitFinalMap;
 }
 const points=items.flatMap(({row:r})=>[r.site,...r.members,...(r.direct?nearbyExisting(r).map(x=>x.u):[r.original])]);
 const fit=fitOptions();fit.paddingBottomRight[0]=mobileMap.matches?54:84;
 map.fitBounds(points.map(planCoords),{...fit,maxZoom:14});
 regionalPaint();
}
function openPlanRecord(r,budget){
 budgetDetail(r,r.order,budget,d.config,budgetOptions);
 const button=$('modal').querySelector('[data-zoom]');
 if(button){
  button.removeAttribute('data-zoom');
  button.dataset.planNetwork=r.code;
  button.innerHTML='Jaringan di peta '+ico('arrow');
  button.onclick=()=>{
   $dlg.close();
   const item=resultMap.items.find(i=>i.row===r);
   focusPlanSite(item,r.transfer?resultMap.items.filter(i=>i.row.transfer===r.transfer):[item]);
  };
 }
}
function togglePlanPriority(enabled){
 if(!resultMap?.finalPlan){
  if(resultMap)clearResults(true);
  openFinalMap();
 }
 const plan=resultMap.finalPlan;
 plan.options.priority=enabled;
 if(enabled&&tab==='units'){
  tab='clusters';$('search').value='';plan.options.kind='all';$('planKind').value='all';
  listFinalMap();
 }else regionalPaint();
}
function planLegend(priority,unitsOnly){
 $('priorityMap').setAttribute('aria-pressed',String(priority));
 $('distribution').setAttribute('aria-pressed',String(!priority));
 $('planLinks').parentElement.hidden=unitsOnly;
 const plan=resultMap.finalPlan;
 const mode=priority?'priority':unitsOnly?'units':'plan';
 if(plan.legend===mode)return;
 plan.legend=mode;
 document.body.classList.toggle('priority-plan',priority);
 if(priority){
  $('legend').innerHTML=['urgent','high','medium','low'].map(level=>'<span><i class="dot pr-'+level+'"></i>'+priorityLabels[level]+'</span>').join('')+'<span><i class="dot pr-unit"></i>SPPG eksisting</span><span><i class="dot pr-school"></i>SD</span>';
  $('mapSub').textContent='Warna kelompok mengikuti lokasi dengan skor tertinggi. Angka besar menunjukkan jumlah lokasi, angka ungu menunjukkan jumlah SPPG baru. Ambang skor 25, 50 dan 75.';
 }else{
  $('mapSub').textContent=plan.description;
  $('legend').innerHTML=unitsOnly?'<span><i class="dot fp-supply"></i>SPPG eksisting</span><span><i class="dot fp-new"></i>SPPG usulan</span><span><i class="dot fp-count"></i>Jumlah SPPG</span>':plan.key;
 }
}
function paintFinalMap(){
 const {focus,options}=resultMap.finalPlan,z=map.getZoom(),bounds=map.getBounds().pad(.06);
 const unitsOnly=tab==='units'&&!focus;
 const priority=!!options.priority&&!unitsOnly;
 planLegend(priority,unitsOnly);
 const showUnits=unitsOnly||focus||options.showUnits!==false;
 $('planUnits').disabled=!!unitsOnly||!!focus;
 $('planUnits').checked=!!showUnits;
 const sites=unitsOnly?[]:focus||resultMap.items;
 const nodes=[],suppliers=new Map();
 const on=p=>bounds.contains(planCoords(p));
 const line=(a,b,supply,trip)=>L.polyline([planCoords(a),...(trip?.path||[]).map(([lon,lat])=>[lat,lon]),planCoords(b)],{renderer:geoCanvas,interactive:false,
  color:supply?'#6929c4':'#007d79',weight:2,opacity:.76,dashArray:supply?'6 4':undefined}).addTo(geoLayer);
 if(unitsOnly)for(const entry of resultMap.directory)if(on(entry.point))nodes.push(entry);
 for(const x of sites){
  const r=x.row,u=r.original;
  if(on(r.site)){
   nodes.push({...x,code:r.code,peek:()=>pointSummary(r.code+' · '+finalKind(r),r.site.name,r.site.district+' · '+r.site.kab,
    [['Fase '+r.phase,priorityLabels[r.level]+(priority?' · '+pointsFmt(r.score):'')],['Cakupan',r.members.length+' SD · '+fmt(r.n)+' murid'],
    ['Investasi',moneyM(r.rate.price)],...(!r.direct?[['Pasok · '+u.code,kmLabel(km(u,r.site))+' lurus']]:[]),
    ['SD terjauh',kmLabel(Math.max(...r.members.map(s=>km(r.site,s))))+' lurus'],...(r.reviewNote?[['Evaluasi',r.reviewNote]]:[])])});
  }
  if(focus&&r.direct)for(const {u} of nearbyExisting(r)){
   if(on(u))nodes.push({point:u,code:u.code,tone:'fp-supply',label:u.name,peek:()=>supplyPeek([u]),
    open:()=>u.codes.length?centralDetail(u):regionalDetail(u.point.id)});
  }
  if(!focus&&z<10&&(tab==='clusters'||resultMap.directory.length>50))continue;
  if(!r.direct){
   if(!suppliers.has(u))suppliers.set(u,[]);
   suppliers.get(u).push(r);
   if(showUnits&&options.links&&(focus||z>=10)&&(on(r.site)||on(u)))line(u,r.site,true);
  }
  if(focus||z>=12||tab==='schools'&&resultMap.directory.length<=50)for(const s of r.members){
   if(!r.shared&&s.id===r.site.id)continue;
   if(options.links&&(on(r.site)||on(s)))line(r.site,s,false,r.shared?.trips[s.id]);
   if(on(s))nodes.push({point:s,code:'SD',tone:'fp-school',label:s.name,open:()=>regionalDetail(s.id),
    peek:()=>pointSummary('Sekolah · '+r.code,s.name,s.district,[['Murid',fmt(s.students)],['Jarak layanan lurus',kmLabel(km(r.site,s))],...(r.transfer?[['Estimasi perjalanan',fmt(+transferFor(r).times.get(r.original).get(s).toFixed(1))+' menit']]:[])])});
  }
 }
 if(showUnits)for(const [u,rows] of suppliers)if(on(u)&&!nodes.some(x=>x.row?.direct&&x.row.original===u))nodes.push({point:u,code:u.code,tone:'fp-supply',label:u.name,
  peek:()=>pointSummary(u.code+' · SPPG pemasok',u.name,u.kec,[['Satelit pilihan',fmt(rows.length)],['Pasokan',fmt(rows.reduce((v,r)=>v+r.n,0))+' porsi/hari'],
   ...(u.proxy?[['Lokasi','Acuan desa']]:[])]),open:()=>centralDetail(u)});
 if(showUnits&&!unitsOnly&&!focus){
  const known=new Set(nodes.map(x=>x.point));
  for(const u of run.facilities){
   if(u.proposed||!regionMatch(u)||known.has(u)||!on(u))continue;
   nodes.push({point:u,code:u.code,tone:'fp-supply',label:u.name,
    peek:()=>pointSummary(u.code+' · SPPG eksisting',u.name,u.kec,[['Produksi',centralLoad(u)],['Satelit',fmt(u.codes.length)],...(u.proxy?[['Lokasi','Acuan desa']]:[])]),
    open:()=>u.codes.length?centralDetail(u):regionalDetail(u.point.id)});
  }
 }
 if(!focus&&(z>=11||resultMap.context.length<=50)){
  for(const x of resultMap.context)if(on(x.point)&&!suppliers.has(x.point))nodes.push(x);
 }
 const bins=[];
 for(const x of nodes){
  const at=planCoords(x.point),pt=map.latLngToLayerPoint(at);
  const bin=bins.find(b=>!!b.nodes[0].row===!!x.row&&b.nodes[0].tone!=='fp-school'&&x.tone!=='fp-school'&&Math.abs(b.pt.x-pt.x)<(z<10?48:44)&&Math.abs(b.pt.y-pt.y)<(z<10?46:29));
  if(bin)bin.nodes.push(x);else bins.push({at,pt,nodes:[x]});
 }
 for(const bin of bins){
  const entries=bin.nodes,first=entries[0],n=entries.length;
  const projects=entries.filter(x=>x.row),newUnits=entries.filter(x=>x.tone==='fp-new').length;
  const ranked=priority&&projects.length;
  const top=ranked&&projects.reduce((a,b)=>a.row.score>=b.row.score?a:b).row;
  const pair=projects.length===2;
  const label=n===1?first.label:pair?projects.map(x=>x.code).join(' dan ')+' · Jarak '+kmLabel(km(projects[0].point,projects[1].point)):fmt(n)+' titik berdekatan'+(newUnits?' · '+newUnits+' SPPG baru':'');
  const baseTone=n===1?first.tone:!projects.length&&!unitsOnly?'fp-count fp-supply': 'fp-count'+(newUnits?' fp-has-new':'');
  const tone=baseTone+(ranked?' pr-'+top.level:'');
  const summary=()=>!projects.length?pointSummary('SPPG',label,'Pilih untuk memperbesar',entries.slice(0,3).map(x=>[x.code,x.label])):pointSummary(ranked?'Prioritas':'Rencana final',label,'Klik untuk memperbesar',[
   ...(ranked?[['Tertinggi · '+top.code,priorityLabels[top.level]+' · '+pointsFmt(top.score)]]:[]),
   ...(pair?projects.map(x=>[x.code+' · '+finalKind(x.row),fmt(x.row.n)+' murid']):[['Satelit baru',fmt(projects.filter(x=>!x.row.direct).length)],['SPPG baru',fmt(newUnits)]]),
   ...(n>projects.length?[['SD / pemasok',fmt(n-projects.length)]]:[]),
   ['Investasi',moneyM(projects.reduce((v,x)=>v+x.row.rate.price,0))]]);
  const school=first.tone==='fp-school';
  const badge=!first.row&&!school&&!unitsOnly&&z<10;
  const near=badge&&bins.find(c=>c.nodes[0].row&&c.pt.distanceTo(bin.pt)<28);
  const anchor=near?map.layerPointToLatLng(near.pt.add([17,15])):bin.at;
  const pin=L.marker(anchor,{alt:label,zIndexOffset:badge?1800:first.row?1200:school?0:300,icon:L.divIcon({className:'fp-marker '+tone+(badge?' fp-context':''),iconSize:school?[13,13]:badge?[n>1?21:35,21]:n===1?[42,25]:[36,36],
   html:school?'':n===1?esc(first.code):fmt(n)+(newUnits?'<span>'+fmt(newUnits)+'</span>':'')})}).addTo(geoLayer);
  pin.getElement().setAttribute('aria-label',ranked?label+' · '+priorityLabels[top.level]:label);
  withPeek(pin,n===1?first.peek:summary).on('click',()=>{
   if(n===1)return first.open();
   const box=L.latLngBounds(entries.map(x=>planCoords(x.point)));
   if(z<16&&box.getSouthWest().distanceTo(box.getNorthEast())>40){
    map.fitBounds(box,{...fitOptions(),maxZoom:17});return;
   }
   openModal('Rencana final','Pilih lokasi',entries.map((x,i)=>'<button class="rowbtn" data-near-plan="'+i+'">'+esc(x.label)+'</button>').join(''));
   for(const el of $('modal').querySelectorAll('[data-near-plan]'))el.onclick=()=>entries[+el.dataset.nearPlan].open();
  });
 }
}
