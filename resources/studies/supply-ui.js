const centralPriceKey='atlas-sppg-price-v1',depotPriceKey='atlas-hub-price-v1';
function savedPrice(key,fallback){
 try{const v=Number(planStorage.getItem(key));if(validUnitCost(v))return v}catch{}
 return fallback;
}
function supplyControls(prefix){
 const all=run.execution.projects.filter(p=>regionMatch(p.site));
 const count=all.reduce((n,p)=>n+p.group.rows.length,0);
 const fee=all.reduce((n,p)=>n+p.group.saving,0);
 const added=all.filter(p=>!p.existing).length;
 return `<section class="panel supply-options">
  <div><b>${all.length?fmt(count)+' satelit diganti · '+added+' SPPG baru'+(all.length>added?' · '+(all.length-added)+' SPPG eksisting':''):'Layanan langsung SPPG'}</b>
  <small>${all.length?'Penghematan investasi '+moneyM(fee)+' sudah masuk rencana':'Belum ada penggantian di wilayah ini'}${all.some(p=>p.transfer)?' · Alih layanan bersyarat':''}</small></div>
  <button class="smallbtn" id="${prefix}Audit">Uji alih se-NTT</button>
  <button class="smallbtn" id="${prefix}Compare">Rincian SPPG</button>
  <button class="smallbtn" id="${prefix}Gap">SPPG atau hub pasok</button>
 </section>`;
}
function bindSupply(prefix){
 $(prefix+'Audit').onclick=transferAudit;
 $(prefix+'Compare').onclick=directList;
 $(prefix+'Gap').onclick=()=>gapList();
}
function nearbyExisting(r){
 if(!r.direct||r.existing)return [];
 const radius=d.config.direct;
 return run.facilities.filter(u=>!u.proposed&&u.land===r.site.land)
  .map(u=>({u,dist:km(u,r.site),within:r.members.filter(s=>km(s,u)<=radius).length}))
  .filter(x=>x.dist<=radius*2).sort((a,b)=>a.dist-b.dist);
}
function existingComparison(r){
 const nearby=nearbyExisting(r);
 if(!nearby.length)return '';
 const proxy=nearby.filter(x=>x.u.proxy).map(x=>x.u.code);
 return `<section class="cd-existing"><h3>SPPG eksisting di sekitar</h3>
 <table class="cd-table"><thead><tr><th>SPPG</th><th>Ke ${esc(r.code)}</th><th>SD ≤ ${kmLabel(d.config.direct)}</th><th>Sisa porsi</th></tr></thead>
 <tbody>${nearby.map(({u,dist,within})=>'<tr><td>'+esc(u.code)+'</td><td>'+kmLabel(dist)+'</td><td>'+within+' / '+r.members.length+'</td><td>'+fmt(u.spare)+'</td></tr>').join('')}</tbody></table>
 <p class="details">Jarak lurus dan sisa kapasitas setelah simulasi.${proxy.length?' Verifikasi lokasi '+proxy.join(', ')+'. Titik masih memakai acuan desa.':''}</p></section>`;
}
function transferFor(r){
 return run.execution.transfers.find(t=>t.project.code===(r.transfer||r.code));
}
function transferLabel(t){
 if(!t.parts.length)return 'Tetap diusulkan';
 if(remoteLimits.minutes-t.max<5)return 'Risiko tinggi';
 return t.strict?'Sesuai batas awal':'Bersyarat';
}
function transferMove(t){
 const m=t.move;
 return m?'Alih pasokan '+m.row.code+' ('+fmt(m.row.n)+' porsi) dari '+m.from.code+' ke '+m.to.code+' · '+kmLabel(m.distance)+' lurus':'';
}
function transferAudit(){
 const rows=run.execution.transfers.slice().sort((a,b)=>Number(!a.parts.length)-Number(!b.parts.length)||Number(!!a.move)-Number(!!b.move)||a.project.code.localeCompare(b.project.code));
 const active=rows.filter(t=>t.active);
 const summary=active.length?active.length+' aktif · hemat investasi '+moneyM(active.reduce((s,t)=>s+t.project.rate.price,0)):rows.length+' usulan · '+rows.filter(t=>t.strict).length+' sesuai batas awal';
 openModal('Simulasi · seluruh NTT','Alih layanan ke SPPG eksisting',`
  <div class="audit-summary"><b>${summary}</b><button class="smallbtn" id="exportTransfers">CSV ${ico('download')}</button></div>
  <p class="details">Batas awal ${kmLabel(d.config.direct)} dan ${run.execution.review.limit} menit. Uji hingga ${remoteLimits.minutes} menit per SD dengan titik acuan desa.</p>
  ${rows.map((t,i)=>{
    const p=t.project;
    const description=t.reason||t.parts.map(x=>x.code).join(' + ')+' · '+fmt(+t.max.toFixed(1))+' mnt terlama'+(t.move?' · pindah pasokan '+t.move.row.code:'');
    return `<button class="audit-row" data-audit="${i}"><b>${p.code} · ${esc(p.site.kab)}</b><span class="${!t.parts.length?'':t.move||remoteLimits.minutes-t.max<5?'risk':'conditional'}">${t.active?'Aktif · ':''}${transferLabel(t)}</span><small>${esc(description)}</small></button>`;
  }).join('')}`);
 $dlg.querySelectorAll('[data-audit]').forEach(btn=>btn.onclick=()=>{
  const t=rows[+btn.dataset.audit];directDetail(t.active?t.parts[0]:t.project);
 });
 $('exportTransfers').onclick=()=>csv('audit-alih-sppg-ntt.csv',[
  ['Usulan','Kabupaten/kota','Acuan','SD','Porsi/hari','Hasil simulasi','Aktif','SPPG pengganti (porsi / sisa)','Alih pasokan','Terlama (menit)','Cadangan (menit)','SD di atas '+run.execution.review.limit+' menit','SD di luar '+kmLabel(d.config.direct),'Potensi penghematan pembangunan (Rp)','Kendala','SPPG terdekat satu pulau','Jarak lurus ke acuan (km)','Catatan'],
  ...rows.map(t=>{
   const p=t.project;
   return [p.code,p.site.kab,p.site.name,p.members.length,p.n,transferLabel(t),t.active?'Ya':'Tidak',t.parts.map(x=>x.code+' ('+x.n+' / '+x.remaining+')').join(' + '),transferMove(t),t.max?.toFixed(2),t.parts.length?(remoteLimits.minutes-t.max).toFixed(2):'',t.overTime,t.overRadius,t.parts.length?p.rate.price*1e6:0,t.reason,t.nearest?.code,t.nearest?km(t.nearest,p.site).toFixed(2):'','Simulasi per perjalanan ke SD. Verifikasi titik desa dan rute. Biaya operasional di luar perhitungan.'];
  })]);
}
function transferCard(r){
 const t=transferFor(r);
 if(!t)return '';
 if(!t.parts.length)return '<section class="transfer-card"><b>Alih layanan belum layak</b><p>'+esc(t.reason)+(t.nearest?' · '+t.nearest.code+' terdekat, '+kmLabel(km(t.nearest,r.site))+' lurus':'')+'</p></section>';
 const fmtMin=n=>fmt(+n.toFixed(1))+' mnt';
 return `<section class="transfer-card">
  <div><b>Alih layanan ${t.project.code} · ${transferLabel(t)}</b><strong>Hemat ${moneyM(t.project.rate.price)} jika ${t.project.code} ditiadakan</strong></div>
  <table class="cd-table"><thead><tr><th>SPPG</th><th>SD</th><th>Porsi</th><th>Sisa</th><th>Terlama</th></tr></thead>
  <tbody>${t.parts.map(p=>'<tr><td>'+p.code+'</td><td>'+p.members.length+'</td><td>'+fmt(p.n)+'</td><td>'+fmt(p.remaining)+'</td><td>'+fmtMin(p.group.minutes)+'</td></tr>').join('')}</tbody></table>
  ${t.move?'<p><b>'+transferMove(t)+'</b></p>':''}
  <p>${t.overRadius} SD di luar ${kmLabel(d.config.direct)} · ${t.overTime} SD di atas ${run.execution.review.limit} menit. Cadangan minimum ${fmtMin(remoteLimits.minutes-t.max)}. Verifikasi titik desa dan rute per SD.</p>
  <button id="toggleTransfer" class="smallbtn">${t.active?'Kembalikan usulan '+t.project.code:'Simulasikan tanpa '+t.project.code} ${ico('arrow')}</button>
 </section>`;
}
function toggleTransfer(t){
 if(!t)return;
 const code=t.project.code,priority=resultMap?.finalPlan?.options.priority;
 if($dlg.open)$dlg.close();
 const transfers=run.execution.transfers.filter(x=>x.active&&x!==t).map(x=>x.key);
 if(!t.active)transfers.push(t.key);
 budgetOptions={...budgetOptions,transfers};
 replan();
 if(page!=='map'){renderRegional();return}
 clearResults();
 if(geoKec||geoKab&&[t.project,...t.parts].some(p=>p.site.kab!==geoKab)){geoKab=geoKec='';$('kabZoom').value='';regionalOptions()}
 renderRegional();
 openFinalMap({phase:0,kind:'all',links:true,priority,tab:'clusters'});
 $('search').value=code;
 listFinalMap();
 if(resultMap.items.length)focusPlanSite(resultMap.items[0],resultMap.items);
}
function directDetail(r){
 const g=r.group;
 const times=run.execution.routes.get(g.anchor);
 const travel=s=>s===g.anchor?'<span class="cd-host">Acuan</span>':Math.ceil(times.get(s))+' menit';
 openModal((r.existing?'SPPG eksisting':'SPPG baru')+' · '+r.code+' · Simulasi',r.site.name,`
  <div class="cd-status"><span class="cd-host">${r.transfer?"Perlu verifikasi":"Dalam rencana"}</span>Pengganti ${g.rows.length} satelit</div>
  ${globalThis.atlasDetail?'':fields([['Layanan langsung',fmt(r.n)+' porsi · '+g.schools.length+' SD'],['Kapasitas produksi',fmt(r.original.capacity)+' porsi/hari']])}
  <div class="cd-invest"><div><small>Investasi SPPG</small><strong>${moneyM(g.fee)}</strong></div><b>${r.transfer?"Nilai satelit yang digantikan":"Hemat"} ${moneyM(g.saving)}</b></div>
  ${fields([['Jarak terjauh',kmLabel(g.max)],['Waktu terlama (estimasi)',Math.ceil(g.minutes)+' menit']])}
  ${transferCard(r)}
  ${existingComparison(r)}
  <table class="cd-table cd-recipients"><caption>Sekolah yang dilayani langsung</caption>
   <thead><tr><th>Nama sekolah</th><th>Murid</th><th>Waktu</th></tr></thead>
   <tbody>${r.members.map(s=>`<tr><td><button class="cd-school" data-item="${esc(s.id)}">${esc(s.name)}</button></td><td>${fmt(s.students)}</td><td>${travel(s)}</td></tr>`).join('')}</tbody>
  </table>
  <table class="cd-table cd-replaced"><caption>Satelit yang digantikan</caption>
   <thead><tr><th>Satelit</th><th>Porsi</th><th>Investasi</th></tr></thead>
   <tbody>${g.rows.map(row=>`<tr><td>${esc(row.code)}<small>${esc(row.site.name)}</small></td><td>${fmt(row.n)}</td><td>${moneyM(row.rate.price)}</td></tr>`).join('')}</tbody>
   <tfoot><tr><th colspan="2">Total satelit</th><th>${moneyM(g.base)}</th></tr></tfoot>
  </table>
  <div class="cd-basis">${fields([['Investasi SPPG',moneyM(g.fee)],['Penghematan',moneyM(g.saving)]])}
   <p class="details">Prioritas mengikuti skor tertinggi satelit asal. Ongkos distribusi harian belum termasuk.</p></div>
  ${accessNote(g.anchor)}
  <p class="details cd-survey">Verifikasi kelayakan tapak dan waktu tempuh sebelum pembangunan.</p>
  <div class="modal-actions"><button class="primary" data-zoom="${esc(r.original.point.id)}">Fokus di peta</button></div>`);
 globalThis.atlasDetail?.('project',r.site,r);
 const transferButton=$('toggleTransfer');if(transferButton)transferButton.onclick=()=>toggleTransfer(transferFor(r));
}
function directList(){
 const {projects,review}=run.execution;
 const rows=projects.filter(p=>regionMatch(p.site));
 const blocked=review.blocked.filter(g=>regionMatch(g.anchor));
 openModal('Rencana · '+(geoKec||geoKab||'NTT'),'Penggantian satelit',`
  <form id="compareForm" class="compare-form">
   <label class="fld">Investasi per SPPG baru di NTT (juta Rp)<input id="comparePrice" type="number" min="1" max="${maxUnitCost}" step="1" required value="${budgetOptions.hub}"></label>
   <button class="primary">Terapkan</button>
  </form>
  ${run.execution.transfers.some(t=>t.active)?'<p class="details">Pengalihan layanan bersyarat · pengecualian radius dan cadangan waktu. Verifikasi sebelum pelaksanaan.</p>':''}
  <div id="compareResult"><div class="compare-total">Penghematan investasi<strong>${moneyM(rows.reduce((n,p)=>n+p.group.saving,0))}</strong></div>
  ${rows.map((p,i)=>`<button class="rowbtn" data-proj="${i}"><div><b>${esc(p.code+' · '+p.site.name)}</b><small>${p.group.rows.length} satelit · ${fmt(p.n)} porsi · Hemat ${moneyM(p.group.saving)}</small></div>${ico('right')}</button>`).join('')}
  <details class="compare-help"><summary>Dasar keputusan · ${blocked.length} alternatif perlu cek rute</summary>
   <p>Atlas memeriksa sisa kapasitas SPPG eksisting sebelum menguji lokasi baru. Semua SD dalam klaster harus terjangkau di pulau yang sama dalam ${kmLabel(d.config.direct)} dan ${review.limit} menit estimasi per perjalanan, dengan cadangan 10 menit. Satu klaster hanya diganti sekali.</p>
   <p>Perbandingan hanya mencakup pembangunan. Biaya lahan, peningkatan fasilitas, distribusi makanan siap saji dan operasional perlu kajian.</p>
   ${blocked.map(g=>`<p>${esc(g.anchor.name)} · ${g.missing.length} SD perlu cek rute</p>`).join('')}
  </details></div>
  <button id="compareCSV" class="action">Unduh rincian</button>`);
 $('compareResult').onclick=e=>{const btn=e.target.closest('[data-proj]');if(btn)directDetail(rows[btn.dataset.proj])};
 $('compareCSV').onclick=()=>csv('Penggantian satelit.csv',[
  ['Kode','Lokasi','Kecamatan','Kabupaten','Satelit asal','Porsi','Investasi satelit Rp','Investasi SPPG Rp','Hemat Rp','Waktu maksimum menit','Sekolah'],
  ...rows.map(p=>[p.code,p.site.name,p.site.district,p.site.kab,p.group.rows.map(r=>r.code).join(' | '),p.n,p.group.base*1e6,p.group.fee*1e6,p.group.saving*1e6,Math.ceil(p.group.minutes),p.members.map(s=>s.name).join(' | ')])]);
 $('compareForm').onsubmit=e=>{
  e.preventDefault();const hub=$('comparePrice').valueAsNumber;
  if(!validUnitCost(hub))return;
  try{planStorage.setItem(centralPriceKey,String(hub))}catch{}
  budgetOptions={...budgetOptions,hub};$dlg.close();replan();renderRegional();
 };
}
function replan(){
 run=locationPlan(d,budgetOptions,weights,DB.freightAccess,getRoads());
 geoFocus='';geoPair=null;
}
function gapList(code,focus,only=false){
 const relevant=r=>code?r.code===code:regionMatch(r.host);
 const groups=run.gaps.groups.filter(g=>only?g.h.code===focus:g.rows.some(relevant));
 const reuse=only?[]:run.gaps.reuse.filter(x=>relevant(x.row));
 openModal('Belum dianggarkan · '+(code||geoKec||geoKab||'NTT'),'SPPG atau hub pasok',`
  <label class="fld">Investasi hub pasok (juta Rp)<input type="number" id="depotPrice" min="1" max="${maxUnitCost}" step="1" placeholder="Kosong untuk melihat titik impas" value="${savedPrice(depotPriceKey,'')}"></label>
  <p class="details">Cakupan sama per kelompok. SPPG dapat melayani SD terdekat secara langsung. Hub memerlukan satelit di setiap klaster. Kelompok lintas wilayah ditampilkan utuh.</p>
  <div id="gapCosts"></div>
  <details class="compare-help"><summary>Asumsi dan batas</summary><p>Setiap kelompok memuat minimal dua klaster. Atlas mencari titik yang mengurangi biaya satelit paling banyak lalu memilih jarak tertimbang porsi terpendek. Penggunaan di bawah 50% ditandai untuk ditinjau. Perlu verifikasi akses pasok, sumber bahan, kapasitas hub, biaya operasional dan rute harian. Hanya investasi dibandingkan. Kelompok ini terpisah dari anggaran utama.</p></details>
  <button id="gapCSV" class="action">Unduh kajian</button>`);
 const price=$('depotPrice');
 function render(){
  const expanded=new Set([...$('gapCosts').querySelectorAll('[data-study][open]')].map(el=>el.dataset.study));
  if(!price.validity.valid){$('gapCosts').textContent='Gunakan juta rupiah dalam angka bulat positif.';$('gapCSV').disabled=true;return}
  $('gapCSV').disabled=false;
  try{if(price.value)planStorage.setItem(depotPriceKey,price.value);else planStorage.removeItem(depotPriceKey)}catch{}
  const depot=price.value?price.valueAsNumber:null;
  const result=g=>supplyVerdict(g,depot);
  $('gapCosts').innerHTML=`
   ${reuse.length?`<details class="compare-help" ${code?'open':''}><summary>${reuse.length} klaster bisa memakai sisa kapasitas</summary>${reuse.map(x=>`<p>${x.row.code} → ${x.unit.code} · ${fmt(x.row.n)} porsi · satelit ${moneyM(x.price)}</p>`).join('')}</details>`:''}
   ${!groups.length&&!reuse.length?'<p>Tidak ada kelompok yang memenuhi syarat di wilayah ini.</p>':''}
   ${groups.map(g=>`<details class="compare-row" data-study="${g.h.code}" ${code||expanded.has(g.h.code)||focus===g.h.code||groups.length===1?'open':''}><summary>${esc(g.h.code+' · '+g.h.place)}<small>${esc(g.h.kec+', '+g.h.kab)} · ${fmt(g.h.n)} porsi · ${g.h.schools} SD · ${fmt(Math.round(g.h.n/g.h.capacity*100))}% kapasitas</small><b>${result(g)}</b></summary>
    ${g.h.n<g.h.capacity/2?'<p>Di bawah 50% kapasitas · tinjau pemakaian sebelum membangun.</p>':''}<p>1 SPPG + ${g.rows.length-g.direct.length} satelit · ${moneyM(g.sppg)}<br>1 hub + ${g.rows.length} satelit · ${depot==null?moneyM(g.sat)+' + biaya hub':moneyM(g.sat+depot)}</p>
    ${code?'<p><b>'+esc(code)+'</b> '+(g.direct.some(r=>r.code===code)?'dilayani langsung jika SPPG dibangun.':'tetap memerlukan satelit pada kedua pilihan.')+'</p>':''}
    <small>${g.direct.length?'Langsung dari SPPG · '+g.direct.map(r=>r.code).join(', '):'Belum ada klaster yang lolos layanan langsung.'}</small>
    <p>${g.rows.map(r=>r.code).join(', ')} · ${fmt(g.kg)} kg/bulan melalui hub · terjauh ${kmLabel(g.h.max)}</p>
    <div class="study-actions"><button class="smallbtn" data-network="sppg">${ico("map")} Peta SPPG</button><button class="smallbtn" data-network="hub">${ico("map")} Peta hub</button></div></details>`).join('')}`;
  $('gapCSV').onclick=()=>csv('Kajian SPPG atau hub.csv',[
   ['Acuan','Kabupaten','Kecamatan','Klaster','Porsi','SPPG dan satelit Rp','Hub dan satelit Rp','Titik impas biaya hub Rp','Kesimpulan'],
   ...groups.map(g=>[g.h.place,g.h.kab,g.h.kec,g.h.codes.join(' | '),g.h.n,g.sppg*1e6,depot==null?'':(g.sat+depot)*1e6,g.threshold*1e6,result(g)]),
   ...reuse.map(x=>[x.unit.code,x.row.host.kab,x.row.host.district,x.row.code,x.row.n,x.price*1e6,'','','Sisa kapasitas'])]);
 }
 $('gapCosts').onclick=e=>{
  const btn=e.target.closest('[data-network]');
  if(!btn)return;
  const group=groups.find(g=>g.h.code===btn.closest('[data-study]').dataset.study);
  openSupplyStudy(group,btn.dataset.network,code);
 };
 price.oninput=render;render();
 if(focus)$('gapCosts').querySelector('[data-study="'+focus+'"]')?.scrollIntoView({block:'nearest'});
}

function directExport(r,b,area,c,cost){
 const g=r.group,u=r.original;
 return [area,r.code,r.site.name,r.site.district,r.site.kab,u.code,u.name,u.place,satelliteDemand(u),'',r.members.length,
  r.members.map(s=>s.id).join(' | '),r.local,r.n,r.score,0,g.fee*1e6,g.fee*1e6,cost*1e6,'Skor prioritas',c.direct,c.radius,c.supplyMax,
  r.order+1,r.rank,priorityLabels[r.level],r.transfer?'Alih '+r.transfer+' bersyarat':r.existing?'SPPG eksisting':'SPPG baru','Layanan langsung mengganti '+g.rows.length+' satelit',r.perStudent,
  r.members.map(s=>s.name).join(' | '),profileName(weights),...weightShare(weights).map(v=>+(100*v).toFixed(4)),
  'Investasi saja',r.rate.origin,'','Langsung',...Array(12).fill(''),u.n,g.rows.map(x=>x.code).join(' | '),g.saving*1e6,
  Math.ceil(g.minutes),r.phase,+(100*b.phases[r.phase-1].totalPupils/b.target).toFixed(2),r.phaseCost*1e6];
}

// One point per cluster. The candidate shares the coordinates of its host.
function openSupplyStudy(g,mode,code){
 const origin=resultMap?.recommendations?recommendationState():null;
 const restore=()=>gapList(code,g.h.code,!!origin);
 const study={g,mode,restore,origin};
 const rows=[...g.rows].sort((a,b)=>Number(b.host===g.anchor)-Number(a.host===g.anchor));
 const items=rows.map(row=>({row,point:row.host}));
 if(resultMap?.study?.g===g){
  $dlg.close();
  changeSupplyMode(mode);
  regionalFit();
  return;
 }
 if(origin)clearResults(true);
 viewResults(g.h.code,items,origin?()=>openRecommendations(origin):restore,[],study);
}
function setupSupplyStudy(study){
 document.body.classList.add('show-supply-study');
 const bar=$('resultBar');
 $('resultsBack').setAttribute('aria-label','Kembali ke kajian');
 $('resultsBack').innerHTML=ico('back')+(study.origin?' Rekomendasi':' Kajian');
 if(study.origin)$('resultsBack').setAttribute('aria-label','Kembali ke rekomendasi');
 bar.querySelector('b').outerHTML=`<div class="study-summary"><strong>${esc(study.g.h.code)} · Usulan</strong><small id="studyTotal"></small><small id="studyMobileKey"></small></div>
 ${study.origin?'<button class="action" id="studyCompare">Biaya</button>':''}<div class="study-switch" role="group" aria-label="Alternatif pasokan">
 <button data-mode="sppg">SPPG</button><button data-mode="hub">Hub</button></div>`;
 if(study.origin)$('studyCompare').onclick=study.restore;
 for(const b of bar.querySelectorAll('[data-mode]'))b.onclick=()=>changeSupplyMode(b.dataset.mode);
 changeSupplyMode(study.mode);
}
function changeSupplyMode(mode){
 const {items,study}=resultMap,{g}=study;
 study.mode=mode;
 const hub=mode==='hub',name=hub?'Hub':'SPPG',count=g.rows.length-(hub?0:g.direct.length);
 const title=g.h.code+' · '+name;
 for(const b of $('resultBar').querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
 $('studyTotal').textContent=count+' satelit · '+fmt(g.h.n)+' porsi';
 $('dirCount').parentElement.querySelector('h2').textContent='Jaringan '+g.h.code;
 for(const x of items){
  const {row:r,point:s}=x;
  const origin=s===g.anchor,direct=!hub&&g.direct.includes(r);
  const role=direct?'Langsung':'Satelit',dist=kmLabel(km(g.anchor,s));
  x.origin=origin;x.direct=direct;
  x.tone=origin?(hub?'study-hub':'study-sppg'):direct?'study-direct':'study-satellite';
  x.label=(origin?title+' · ':r.code+' · ')+s.name;
  x.meta=origin?r.code+' · '+role+' · '+g.h.schools+' SD di jaringan':role+' · '+r.chosen.length+' SD · '+fmt(r.n)+' porsi · '+dist;
  x.peek=()=>pointSummary(origin?title+' usulan':role+' '+r.code,s.name,s.district+' · '+s.kab,
   origin?[['Jaringan',count+' satelit · '+g.h.schools+' SD'],['Total',fmt(g.h.n)+' porsi/hari'],[r.code,role+' · '+fmt(r.n)+' porsi'],['Status','Belum dianggarkan']]:
   [['Pusat usulan',title],['Cakupan',r.chosen.length+' SD · '+fmt(r.n)+' porsi'],['Jarak lurus',dist]]);
  x.open=()=>openStudyPoint(x);
 }
 $('legend').innerHTML='<span><i class="dot '+items[0].tone+'"></i>'+name+' usulan</span><span><i class="dot study-satellite"></i>Satelit</span>'+
 (!hub&&g.direct.length?'<span><i class="dot study-direct"></i>Langsung</span>':'')+'<span><i class="study-link"></i>Garis lurus</span>';
 showResultList();
 if($('studyMobileKey'))$('studyMobileKey').textContent='Jarak garis lurus';
 regionalPaint();
}
function openStudyPoint(x){
 const {g,mode,restore}=resultMap.study,r=x.row;
 const title=g.h.code+' · '+(mode==='hub'?'Hub pasok':'SPPG')+' usulan';
 openModal('Kajian · Belum dianggarkan',x.origin?title:r.code+' · '+r.host.name,`
  ${x.origin?'<h3>'+esc(g.h.place)+'</h3>'+fields([['Jaringan',g.h.schools+' SD · '+fmt(g.h.n)+' porsi/hari'],['Jarak terjauh',kmLabel(g.h.max)]]):fields([['Pusat',title],['Jarak lurus',kmLabel(km(g.anchor,r.host))]])}
  <h3>${r.code} · ${x.direct?'Layanan langsung':'Dapur satelit'} · ${fmt(r.n)} porsi</h3>
  ${r.chosen.map(s=>'<p>'+esc(s.name)+' · '+fmt(s.students)+' murid</p>').join('')}
  <button class="action" id="studyCost">Bandingkan investasi ${ico('right')}</button>`);
 $('studyCost').onclick=restore;
}
function paintSupplyStudy({g,mode}){
 const at=s=>[s.lat,s.lon],origin=at(g.anchor),center=map.latLngToLayerPoint(origin);
 const hub=mode==='hub',title=g.h.code+' · '+(hub?'Hub':'SPPG');
 const used=[center];
 for(const x of resultMap.items){
  const {point:s,origin:main,row:r,direct}=x,pt=map.latLngToLayerPoint(at(s));
  if(!main)L.polyline([origin,at(s)],{renderer:geoCanvas,interactive:false,weight:2,opacity:.8,
   color:direct?'#0f62fe':hub?'#007d79':'#6929c4',dashArray:direct?undefined:'6 5'}).addTo(geoLayer);
  const room=!used.some(p=>Math.abs(p.x-pt.x)<(p===center?75:49)&&Math.abs(p.y-pt.y)<(p===center?55:30));
  if(room)used.push(pt);
  const html=main?ico(hub?'central':'kitchen')+'<span>'+esc(title)+'</span><small class="'+(direct?'study-direct':'study-satellite')+'">'+r.code+' · '+(direct?'Langsung':'Satelit')+'</small>':room?r.code:'';
  const pin=L.marker(at(s),{alt:x.label,zIndexOffset:main?5000:room?500:0,icon:L.divIcon({
   className:'study-point '+x.tone+(main?' study-origin':room?'':' study-dot'),iconSize:main?[106,46]:room?[46,23]:[12,12],html
  })}).addTo(geoLayer);
  pin.getElement().setAttribute('aria-label',x.label+' · '+x.meta);
  withPeek(pin,x.peek).on('click',x.open);
 }
}

// Recommendations are a map mode. Keep their coverage separate from budgeted projects.
function supplyVerdict(g,depot=savedPrice(depotPriceKey,null)){
 if(depot===null)return g.threshold<=0?'SPPG lebih hemat':'Hub lebih hemat jika di bawah '+moneyM(g.threshold);
 if(depot===g.threshold)return 'Investasi sama';
 return (depot<g.threshold?'Hub':'SPPG')+' lebih hemat '+moneyM(Math.abs(depot-g.threshold));
}
function recommendationItems(){
 const items=[],reuse=new Map();
 const matches=r=>regionMatch(r.host)||r.chosen.some(regionMatch);
 for(const g of run.gaps.groups.filter(g=>g.rows.some(matches))){
  const {h,anchor}=g;
  const meta=h.schools+' SD · '+fmt(h.n)+' porsi';
  items.push({code:h.code,point:anchor,label:h.place,tone:'rec-study',kind:'SPPG atau hub',meta,
   rows:g.rows,note:supplyVerdict(g),
   peek:()=>pointSummary(h.code+' · Kajian SPPG atau hub',h.place,h.kec+' · '+h.kab,[
    ['Cakupan',meta],['Satelit',g.rows.length-g.direct.length+' via SPPG · '+g.rows.length+' via hub'],['Investasi',supplyVerdict(g)]]),
   open:()=>openSupplyStudy(g,savedPrice(depotPriceKey,Infinity)<g.threshold?'hub':'sppg')});
 }
 for(const p of run.execution.projects.filter(p=>regionMatch(p.site)||p.members.some(regionMatch))){
  const kind=p.transfer?'Alih '+p.transfer+' bersyarat':p.existing?'SPPG eksisting':'SPPG baru';
  const meta=p.members.length+' SD · '+fmt(p.n)+' porsi';
  items.push({code:p.code,point:p.site,label:p.site.name,tone:'rec-plan',kind:kind+' · Dalam rencana',meta,
   rows:p.group.rows,note:'Hemat '+moneyM(p.group.saving),
   peek:()=>pointSummary(p.code+' · '+kind,p.site.name,p.site.district+' · '+p.site.kab,[
    ['Cakupan',meta],['Mengganti',p.group.rows.length+' satelit'],['Hemat',moneyM(p.group.saving)]]),
   open:()=>directDetail(p)});
 }
 for(const x of run.gaps.reuse.filter(x=>matches(x.row))){
  if(!reuse.has(x.unit))reuse.set(x.unit,[]);
  reuse.get(x.unit).push(x);
 }
 for(const [u,entries] of reuse){
  const total=entries.reduce((n,x)=>n+x.row.n,0),cost=entries.reduce((n,x)=>n+x.price,0);
  const meta=entries.length+' klaster · '+fmt(total)+' porsi';
  items.push({code:u.code,point:u,label:u.name,tone:'rec-reuse',kind:'Sisa kapasitas',meta,
   rows:entries.map(x=>x.row),note:'Investasi satelit '+moneyM(cost),
   peek:()=>pointSummary(u.code+' · Sisa kapasitas',u.name,u.kec+' · '+u.kab,[['Tambahan',meta],['Tersedia',fmt(u.spare)+' porsi']]),
   open:()=>openModal(u.code+' · Kajian sisa kapasitas',u.name,
    fields([['Kebutuhan',meta],['Sisa sebelum alokasi',fmt(u.spare)+' porsi'],['Investasi satelit',moneyM(cost)],['Status','Belum dianggarkan']])+
    entries.map(({row:r})=>'<button class="rowbtn" data-item="'+esc(r.host.id)+'"><div><b>'+esc(r.code+' · '+r.host.name)+'</b><small>'+fmt(r.n)+' porsi</small></div>'+ico('right')+'</button>').join(''))});
 }
 return items;
}
function openRecommendations(state){
 closeMenus();hidePeek();clearAccessMark();map.closePopup();
 geoFocus='';tab='clusters';
 const all=recommendationItems();
 resultMap={recommendations:true,items:all,all,lines:[],center:map.getCenter(),zoom:map.getZoom(),scope:geoKab+'|'+geoKec,
  search:$('search').value,placeholder:$('search').placeholder};
 document.body.classList.add('recommend-map');
 $('priorityMap').setAttribute('aria-pressed','false');
 $('distribution').setAttribute('aria-pressed','false');
 $('recommendMap').setAttribute('aria-pressed','true');
 $('dirCount').parentElement.querySelector('h2').textContent='Rekomendasi';
 $('search').placeholder='Cari U1, K1424, SPPG, atau sekolah';
 $('search').value=state?.query||'';
 $('legend').innerHTML='<span><i class="dot rec-study"></i>SPPG atau hub</span><span><i class="dot rec-plan"></i>Dalam rencana</span><span><i class="dot rec-reuse"></i>Sisa kapasitas</span>';
 listRecommendations();
 $('directoryList').scrollTop=state?.scroll||0;
 if(state)map.setView(state.center,state.zoom,{animate:false});
}
function listRecommendations(){
 const q=$('search').value.trim().toLowerCase();
 const byCode=/^[ubks]\d+$/.test(q);
 const matches=x=>byCode?[x.code,...x.rows.map(r=>r.code)].some(code=>code.toLowerCase()===q):
  [x.code,x.kind,x.label,x.point.kab,x.point.district,x.point.kec,
  ...x.rows.flatMap(r=>[r.code,...(r.chosen||r.members).flatMap(s=>[s.name,s.id,s.district,s.kab])])].join(' ').toLowerCase().includes(q);
 const items=resultMap.items=resultMap.all.filter(matches);
 $('dirCount').textContent=fmt(items.length);
 $('listStatus').textContent='Estimasi investasi pembangunan';
 $('directoryList').innerHTML=items.map((x,i)=>`<button class="rowbtn rec-row" data-result="${i}">
  <span class="dot ${x.tone}"></span><div><span class="row-top"><strong>${esc(x.code)}</strong>${esc(x.kind)}</span>
  <b>${esc(x.label)}</b><small>${esc(x.point.district||x.point.kec)} · ${esc(x.meta)}</small>
  <small class="rec-price">${esc(x.note)}</small></div>${ico('right')}</button>`).join('')||
  '<p class="empty">Tidak ada rekomendasi yang sesuai.</p>';
 regionalFit();
}
function recommendationState(){
 return {center:map.getCenter(),zoom:map.getZoom(),query:$('search').value,scroll:$('directoryList').scrollTop};
}
