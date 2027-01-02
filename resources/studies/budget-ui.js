const unitCostKey='atlas-ntt-satellite-cost-millions-v1';
const defaultUnitCost=900;
function loadUnitCost(){
 try{
  const value=Number(planStorage.getItem(unitCostKey));
  if(validUnitCost(value))return value;
 }catch{}
 return defaultUnitCost;
}
let budgetOptions={transfers:workspace.settings.transfers.slice(),sat:loadUnitCost(),hub:savedPrice(centralPriceKey,2400),...loadRegionalCosts()};
function editUnitCost(plan,area,phase,apply){
 const current=budgetOptions.sat;
 const selected=plan.phases.find(p=>p.number===phase);
 openModal('Anggaran · '+area,'Biaya per dapur satelit',`
  <form id="unitCostForm" novalidate>
   <div class="cost-field">
    <label for="unitCost">Biaya satuan (juta Rp)</label>
    <button type="button" class="action" id="unitCostReset">Nilai awal · ${moneyM(defaultUnitCost)}</button>
   </div>
   <label class="fld"><input id="unitCost" inputmode="numeric" type="text" autocomplete="off" value="${current}" aria-describedby="costHelp costError"></label>
   <p id="costError" role="alert" hidden></p>
   <p class="details" id="costHelp">Pratinjau memakai komposisi saat ini. Saat diterapkan, Atlas memilih ulang satelit dan SPPG dengan harga baru.</p>
   <div id="unitCostPreview" aria-live="polite"></div>
   <div class="modal-actions"><button type="button" class="ghost" data-close>Batal</button><button type="submit" class="primary">Terapkan</button></div>
  </form>`);
 const field=$('unitCost'),error=$('costError'),preview=$('unitCostPreview');
 function update(){
  const raw=field.value.trim(),value=Number(raw);
  const ok=/^[0-9]+$/.test(raw)&&validUnitCost(value);
  field.setAttribute('aria-invalid',String(!ok));
  error.hidden=ok;
  error.textContent=ok?'':'Masukkan angka bulat 1–'+fmt(maxUnitCost)+' tanpa titik atau koma. Contoh 850 untuk Rp850 juta.';
  if(!ok){preview.replaceChildren();return null}
  const count=plan.lines.length,sumCost=lines=>lines.reduce((n,{r})=>n+(r.rate.origin===atlasProvince?value:r.rate.price),0),total=sumCost(plan.lines),delta=total-plan.cost;
  preview.innerHTML=`<div><span>Per dapur</span><b>${rp(value*1e6)}</b></div>
   ${selected?`<div><span>Fase ${phase} · ${fmt(selected.end-selected.start)} dapur</span><b>${moneyM(sumCost(plan.lines.slice(selected.start,selected.end)))}</b></div>`:''}
   <div><span>Semua fase · ${fmt(count)} dapur</span><strong>${moneyM(total)}</strong></div>
   ${delta?`<small>${delta>0?'Naik':'Turun'} ${moneyM(Math.abs(delta))} dari estimasi saat ini</small>`:''}`;
  return value;
 }
 field.oninput=update;
 $('unitCostReset').onclick=()=>{field.value=defaultUnitCost;update();field.select()};
 $('unitCostForm').onsubmit=e=>{
  e.preventDefault();
  const value=update();
  if(value===null){field.focus();return}
  $dlg.close();
  if(value===current)return;
  budgetOptions={...budgetOptions,sat:value};
  try{planStorage.setItem(unitCostKey,String(value))}catch{}
  apply(budgetOptions);
  $('editUnitCost').focus({preventScroll:true});
 };
 update();field.select();
}
const moneyM=v=>v>=1000?'Rp'+fmt(v/1000)+' miliar':v?'Rp'+fmt(v)+' juta':'Rp0';
function renderBudget(){
 const o=budgetOptions,c=d.config,rows=setPriorities(run,weights);
 const area=[geoKec,geoKab].filter(Boolean).join(', ')||'Seluruh NTT';
 $('subtitle').textContent='';
 $('budgetPage').innerHTML='<div id="budgetResult"></div>';
 showBudget(rows,c,area,o);
}
function budgetPackage(b){
 const prices=new Map();
 for(const {extra} of b.lines.filter(l=>!l.r.direct))prices.set(extra,(prices.get(extra)||0)+1);
 return [...prices].sort(([a],[b])=>a-b).map(([price,n])=>fmt(n)+' paket × '+moneyM(price)).concat(b.direct.filter(r=>!r.existing).map(r=>r.code+' · '+moneyM(r.rate.price))).join(' + ')+' = '+'<b>'+moneyM(b.cost)+'</b>. Termasuk dapur fisik dan monitoring. Pengiriman dan perawatan dihitung terpisah.';
}
function budgetReason(r,c){
 if(r.nearest==null)return 'Posisi SPPG terdekat perlu dikonfirmasi.';
 return r.nearest>c.direct?`Pusat klaster berjarak ${kmLabel(r.nearest)} dari acuan SPPG eksisting terdekat, di luar radius layanan langsung ${kmLabel(c.direct)}.`:`Pusat klaster berada dalam radius ${kmLabel(c.direct)}, tetapi kapasitas layanan langsung yang tersisa tidak mencukupi.`;
}
function phasePanel(b){
 if(!b.phases.length)return '';
 const cards=b.phases.map(p=>{
  const n=p.end-p.start;
   const percent=b.target ? Math.round(1000*p.totalPupils/b.target)/10 : 0;
  return `<button type="button" class="phase-choice" data-phase="${p.number}" aria-pressed="false" aria-controls="investBody">
   <span class="phase-name"><b>Fase ${p.number}</b><span>${priorityLabels[p.level]}</span></span>
   <strong>${moneyM(p.cost)}</strong>
   <span>+${fmt(n-(p.direct||0))} satelit${p.direct?" · "+p.direct+" SPPG":""} · +${fmt(p.pupils)} murid</span>
   <span>Ongkir ${p.priced?rp(p.transport)+"/bln":"—"}${p.priced<n-(p.direct||0)?" · "+p.priced+"/"+(n-(p.direct||0)):""}</span>
   <span class="phase-running">Kumulatif ${moneyM(p.totalCost)}</span>
   <span class="phase-coverage" title="Cakupan kumulatif dari ${fmt(b.target)} murid dalam rencana">
    <span>${fmt(p.totalPupils)} murid</span><b>${fmt(percent)}%</b>
    <span class="phase-track" aria-hidden="true"><span style="width:${percent}%"></span></span>
   </span></button>`;
 }).join('');
 return `<section class="panel execution">
  <div class="invest-title"><h2>Fase pembangunan</h2><button class="action" data-phase="0" aria-pressed="true">Semua fase</button></div>
  <div class="phase-grid">${cards}</div>
  <details><summary>Dasar urutan dan biaya</summary>
   <p>Setiap tingkat prioritas yang memiliki usulan layak menjadi satu fase. Skor tertinggi didahulukan. Jika seri, klaster dengan lebih banyak murid di wilayah dipilih lebih dulu.</p>
   <p>Investasi mencakup satelit dan SPPG baru. Fase SPPG mengikuti skor tertinggi satelit yang digantikan. Pembangunan dihitung menurut lokasi dapur dan murid lokal menurut lokasi SD. Klaster tanpa pemasok atau yang perlu verifikasi belum masuk fase.</p>
   ${b.phases.map(p=>`<div class="phase-compare"><b>Fase ${p.number} · ${priorityLabels[p.level]}</b><span>${rp(Math.round(p.cost*1e6/p.pupils))} per murid di wilayah</span><span>${fmt(Math.round(1000*p.totalPupils/b.target)/10)}% tercakup kumulatif</span></div>`).join('')}
  </details>
 </section>`;
}
function showBudget(rows,c,area,opt,restore){
 const b=appliedBudget(run,regionMatch);
 b.islands=[...islandFreight(run,c,DB.freightAccess,opt).values()].filter(r=>regionMatch(r.site));
 const regions=budgetRegions(b.full.rows);
 const previewOnly=!b.lines.length&&b.islands.length>0;
 const localRates=[...new Set(b.sat.map(r=>r.rate.price))].sort((x,y)=>x-y);
 const basicPrice=geoKab&&localRates.length?moneyM(localRates[0])+(localRates.length>1?' – '+moneyM(localRates.at(-1)):'')+' per dapur':'Dasar NTT · '+moneyM(opt.sat);
 const {before,full,held,lines,funded,pupils,target,cost,localSchools,allPupils}=b;
 const count=lines.length;
 const gaps=held.filter(r=>!r.link),review=held.filter(r=>r.link);
 const urgent=full.rows.filter(r=>r.level==='urgent').length;
 const excluded=run.excluded.filter(regionMatch).length;
 const planLine=(title,n,price)=>`<div class="invest-compare"><span>${title}</span><span>${fmt(n)} satelit</span><b>${moneyM(price)}</b></div>`;
 const tabButton=(id,name,n)=>`<button type="button" data-plan="${id}" aria-pressed="false">${name} <b>${fmt(n)}</b></button>`;
 $('budgetResult').innerHTML=`<div class="invest-overview">
  <section class="invest-hero" aria-live="polite">
   <span class="cost-label">${previewOnly?"Belum dianggarkan":"Pembangunan"} · ${esc(area)}</span>
   <strong id="investmentCost">${moneyM(cost)}</strong>
   <div class="cost-line"><small>${basicPrice}</small><button id="editUnitCost" type="button" class="action" aria-haspopup="dialog">Ubah biaya</button></div>
  </section>
  <section class="panel invest-scope">
   <div class="scope-kpis">
    ${previewOnly?islandKpis(b.islands):`
    <div><span>Satelit baru</span><strong>${fmt(b.sat.length)}</strong><small>${fmt(funded.length)} SPPG pemasok</small></div>
    <div><span>Murid terjangkau</span><strong>${fmt(pupils)}</strong><small>${fmt(localSchools.length)} SD di wilayah</small></div>
    <div><span>Prioritas sangat tinggi</span><strong>${fmt(urgent)}</strong><small>Bobot ${esc(profileName(weights))}</small></div>
    `}
   </div>
  </section></div>
  ${supplyControls("budgetSupply")}
  ${freightPanel(b,regions,opt)}
  ${phasePanel(b)}
  <section class="panel invest-table">
   <div class="invest-title"><h2 id="executionTitle">Urutan pembangunan</h2><div class="plan-commands"><button id="budgetMap" class="smallbtn"></button><button class="smallbtn" id="budgetCSV" ${count?'':'disabled'}>${ico('download')}Unduh rencana</button></div></div>
   <div class="plan-tabs" role="group" aria-label="Status usulan">
    ${tabButton('funded','Dalam rencana',count)}${tabButton('held','Perlu verifikasi',held.length)}
   </div>
   <div id="planNote"></div>
   <div class="invest-scroll"><table><thead id="planHead"></thead><tbody id="investBody"></tbody></table></div>
   <button id="budgetMore" class="action">Tampilkan lebih banyak</button>
  </section>
  <section class="panel invest-review"><div class="invest-title"><h2>Dasar perhitungan biaya</h2><b class="${b.savings?'':'no-saving'}">${geoKab||geoKec?"Investasi "+moneyM(cost):"Hemat "+moneyM(b.savings)}</b></div>
   <details class="cost-breakdown"><summary>Rincian investasi dan cakupan</summary><p>${budgetPackage(b)}</p>
   ${planLine('Sebelum penggabungan',before.sat,before.cost)}${planLine('Setelah penggabungan',b.baseCount,b.baseline)}<div class="invest-compare"><span>Rencana akhir</span><span>${b.sat.length} satelit · ${b.direct.filter(r=>!r.existing).length} SPPG baru</span><b>${moneyM(cost)}</b></div>
   <p>Rekap mengikuti lokasi pembangunan setelah penggabungan se-NTT. Murid di wilayah dari dapur terpilih berjumlah ${fmt(target)}. ${fmt(geoRows.direct.filter(s=>!run.allocations.get(s.id).project).length)} SD semula dialokasikan langsung ke SPPG, ${fmt(excluded)} SD di luar alokasi. Keduanya dikecualikan dari sasaran satelit.</p>
   ${(geoKab||geoKec)?`<p>Dapur di wilayah ini juga melayani ${fmt(allPupils-pupils)} murid dari luar wilayah.</p>`:''}
   </details>
   ${b.moves.length?`<details id="budgetMoves"><summary>Pengalihan ${fmt(b.moves.length)} SD dalam rencana penuh</summary>${b.moves.map(({source,school,to,distance})=>`<p><b>${esc(school.name)}</b> · ${source.code} → ${to.code} · ${esc(to.site.name)} · ${kmLabel(distance)} · total tujuan ${fmt(to.n)} / 600 porsi</p>`).join('')}</details>`:''}
   <details><summary>Urutan prioritas dan batas simulasi</summary><p>Skor tertinggi didahulukan dengan bobot ${esc(profileName(weights))}.</p>${priorityMethod()}
   <p>Penggabungan memerlukan pemasok yang sama, jarak setiap sekolah maksimal ${kmLabel(c.radius)} dan total maksimal 600 porsi. Skor setelah penggabungan adalah rata-rata skor klaster asal berbobot jumlah murid. Jika skor sama, jumlah murid di wilayah didahulukan. Jarak adalah garis lurus. Ketersediaan pemasok, rute dan kondisi tapak perlu dikonfirmasi.</p></details>
  </section>`;
 let current,shown,phase=0;
 const plans={held:held.slice().sort((a,b)=>b.n-a.n)};
 function choosePhase(number){
  phase=number;
  const matches=r=>!phase||r.phase===phase;
  plans.funded=lines.map(l=>l.r).filter(matches);
  for(const btn of $('budgetPage').querySelectorAll('[data-phase]'))btn.setAttribute('aria-pressed',String(+btn.dataset.phase===phase));
  for(const btn of $('budgetPage').querySelectorAll('[data-plan]')){
   btn.hidden=!!phase&&btn.dataset.plan==='held';
   btn.querySelector('b').textContent=fmt(plans[btn.dataset.plan].length);
  }
  $('executionTitle').textContent=phase?'Lokasi fase '+phase:'Urutan pembangunan';
  $('budgetCSV').onclick=()=>exportBudget(b,c,area,opt,phase);
  switchTab(plans.funded.length?'funded':'held');
 }
 function switchTab(key){
  current=key;shown=0;
  const resultName={funded:'Dalam rencana',held:'Perlu verifikasi'}[key];
  $('budgetMap').disabled=!plans[key].length;
  $('budgetMap').innerHTML=ico('map')+'Petakan '+fmt(plans[key].length)+' lokasi';
  $('budgetMap').onclick=()=>viewResults((phase?'Fase '+phase+' · ':'')+resultName,budgetItems(plans[key],key,b,c,opt),()=>{
   if(phase)document.querySelector('[data-phase="'+phase+'"]').click();
   document.querySelector('[data-plan="'+key+'"]').click();
  });
  for(const btn of $('budgetPage').querySelectorAll('[data-plan]'))btn.setAttribute('aria-pressed',String(btn.dataset.plan===key));
  $('budgetCSV').disabled=!plans.funded.length||key!=='funded';
  $('budgetCSV').hidden=key!=='funded';
  const headers=key==='held'?['Klaster','Kebutuhan','Alasan','Tindak lanjut']:['No.','Lokasi','Prioritas','Cakupan','Layanan','Per murid','Kumulatif'];
  $('planHead').innerHTML='<tr>'+headers.map(t=>`<th scope="col">${t}</th>`).join('')+'</tr>';
  $('investBody').closest('table').dataset.planView=key;
  $('planNote').innerHTML=key==='held'&&held.length?`${fmt(gaps.length)} tanpa pemasok · ${fmt(review.length)} perlu cek data ${gaps.length?'<button class="action" id="budgetGaps">SPPG atau hub pasok '+ico('open')+'</button>':''}`:
    '';
  if($('budgetGaps'))$('budgetGaps').onclick=()=>gapList();
  $('investBody').innerHTML='';$('investBody').closest('.invest-scroll').scrollTop=0;
  more();
 }
 function more(){
  const list=plans[current],end=Math.min(list.length,shown+40);
  let html='';
  for(;shown<end;shown++){
   const r=list[shown];
   if(current==='held'){
    html+=`<tr><td><button class="action" data-item="${esc(r.host.id)}">${esc(r.code+' · '+r.host.name)} ${ico('open')}</button><small>${esc(r.host.district+', '+r.host.kab)}</small></td><td>${fmt(r.n)} porsi${r.estimated?' (estimasi)':''}<small>${r.chosen.length} SD</small></td><td>${esc(r.priority.reasons.join(' · '))}</td><td>${r.link?'Periksa data SD':'Periksa pasokan dan rute'}</td></tr>`;
    continue;
   }
   const index=r.order;
   const price=lines[index].cost;
   html+=`<tr><td><span class="plan-rank">${fmt(index+1)}</span><small>Fase ${r.phase}</small></td>
    <td><button class="action" ${index===0?'id="budgetLead"':''} data-budget="${index}">${esc(r.code+' · '+r.site.name)} ${ico('open')}</button><small>${esc(r.site.district+', '+r.site.kab)}</small></td>
    <td>${priorityBadge(r)}</td>
    <td><b>${fmt(r.n)} murid</b><small>${r.members.length} SD${r.local!==r.n?' · '+fmt(r.local)+' murid di wilayah':''}</small></td>
    <td>${r.direct?(r.transfer?'Alih '+r.transfer+' bersyarat':r.existing?'SPPG eksisting':'SPPG baru')+'<small>Langsung · '+Math.ceil(r.group.minutes)+' menit</small>':esc(r.original.code+' · '+r.original.place)+'<small>'+kmLabel(km(r.site,r.original))+' · '+esc(modeName(r.rate.log))+'</small>'}</td>
    <td data-label="Per murid">${rp(r.perStudent)}</td>
    <td data-label="Kumulatif"><b>${moneyM(price)}</b></td></tr>`;
  }
  $('investBody').insertAdjacentHTML('beforeend',html||`<tr><td colspan="${current==='held'?4:7}">${current==='held'?'Tidak ada klaster yang perlu verifikasi.':'Belum ada usulan dengan pemasok dan data yang cukup.'}</td></tr>`);
  $('budgetMore').hidden=end===list.length;
 }
 for(const btn of $('budgetPage').querySelectorAll('[data-phase]'))btn.onclick=()=>choosePhase(+btn.dataset.phase);
 for(const btn of $('budgetPage').querySelectorAll('[data-plan]'))btn.onclick=()=>switchTab(btn.dataset.plan);
 $('budgetMore').onclick=more;
 $('investBody').onclick=e=>{
  const button=e.target.closest('[data-budget]');if(!button)return;
  const index=+button.dataset.budget;
  budgetDetail(full.rows[index],index,b,c,opt);
 };
 function refreshCosts(next){
  budgetOptions=next;
  replan();geoRows=regionalSubset();
  const scroll=$('investBody').closest('.invest-scroll');
  showBudget(rows,c,area,next,{phase,current,shown,top:scroll.scrollTop,expanded:$('territoryCosts').open});
 }
 $('editUnitCost').onclick=()=>{
  if(geoKab||geoKec){$('editFreight').click();$('areaPrice')?.focus();return}
  editUnitCost(b,area,phase,refreshCosts);
 };
 bindSupply('budgetSupply',b);
 wireFreight(b,regions,opt,refreshCosts);
 $('territoryCosts').open=!!restore?.expanded;
 choosePhase(b.phases.some(p=>p.number===restore?.phase)?restore.phase:0);
 if(restore){
  if(restore.current!==current)switchTab(restore.current);
  while(shown<restore.shown&&shown<plans[current].length)more();
  $('investBody').closest('.invest-scroll').scrollTop=restore.top;
 }
}
function budgetDetail(r,index,b,c,opt){
 if(r.direct)return directDetail(r);
 const u=r.original;
 const h=b.funded.find(x=>x.site===u);
 const near=b.sat.filter(t=>t!==r&&t.original===u&&t.site.land===r.site.land&&km(t.site,r.site)<=c.radius);
 const canTake=near.filter(t=>t.n+r.site.students<=SATELLITE_MAX);
 const reason=!near.length?`Tidak ada satelit lain dengan pemasok yang sama dalam ${kmLabel(c.radius)} dari sekolah pusat.`:
  !canTake.length?'Sisa kapasitas satelit terdekat dengan pemasok yang sama tidak cukup untuk menampung sekolah pusat.':
   `Sekolah pusat mungkin bisa dialihkan ke ${canTake.map(t=>t.code).join(', ')}. Periksa kembali apakah semua SD anggota dapat dialihkan bersama sebelum membangun.`;
 const total=b.lines[index].cost;
 const schools=r.members.map(s=>`<p>${esc(s.name)} · ${fmt(s.students)} murid · ${kmLabel(km(r.site,s))}${regionMatch(s)?'':' · luar wilayah'}${b.original.get(s.id).code===r.code?'':' · dari '+b.original.get(s.id).code}</p>`).join('');
 const origin=b.original.get(r.site.id);
 openModal(`Fase ${r.phase} · Urutan ${fmt(index+1)} · ${priorityLabels[r.level]}`,r.code+' · '+r.site.name,
  `<div class="budget-detail">
   <section class="cost-summary">
    <div><span>1 dapur satelit dan monitoring</span><strong>${moneyM(r.rate.price)}</strong></div>
    <div><span>Investasi per murid</span><b>${rp(r.perStudent)}</b></div>
    <div><span>Anggaran kumulatif</span><b>${moneyM(total)}</b></div>
   </section>
   <p class="cost-exclusion">Tarif pembangunan · ${esc(r.rate.origin)}<br>Pengiriman · ${esc(modeName(r.rate.log))} · ${fmt(r.rate.perTrip)} kg/kirim · ${r.rate.transport==null?"Belum dihitung":rp(r.rate.transport)+"/bln"}<br>${esc(r.route.reason)}<br>Perawatan · ${r.rate.log.maintenance===null?'Belum diisi':rp(r.rate.log.maintenance)+'/bln'}</p>
   <h3>Alasan pemilihan</h3><p>${budgetReason(r,c)} SD terjauh berjarak ${kmLabel(Math.max(...r.members.map(s=>km(r.site,s))))}.</p>
   <p>${esc(r.reviewNote||reason)}</p>
   ${fields([['Skor prioritas',pointsFmt(r.score)+' / 100'],['Peringkat setelah penggabungan','#'+fmt(r.rank)],['Kapasitas satelit',fmt(r.n)+' / 600 porsi'],['Murid di wilayah',fmt(r.local)]])}
   <details><summary>Skor dan metode pemeringkatan</summary><p>Urutan mengikuti skor prioritas. Jarak dihitung dalam garis lurus. Periksa akses jalan, tapak dan kapasitas sebelum membangun.</p>${r.sources.length===1?priorityInfo(origin):`<p>Rata-rata skor asal berbobot jumlah murid yang dialihkan ke lokasi ini.</p>${r.sources.map(source=>`<p>${source.code} · ${fmt(r.members.filter(s=>b.original.get(s.id)===source).reduce((v,s)=>v+s.students,0))} murid × skor ${pointsFmt(source.priority.score)}</p>`).join('')}`}</details>
   <h3>Pasokan dari ${esc(u.code)}</h3>
   <p>${esc(u.name)} · ${kmLabel(km(r.site,u))} dari pusat satelit${u.proxy?' (acuan desa)':''}.</p>
   ${fields([['Beban produksi SPPG',centralLoad(u)],['Layanan langsung',fmt(u.directN)+' porsi'],['Satelit dalam rencana',fmt(h?.n||0)+' porsi'],['Sisa produksi',fmt(u.spare)+' porsi']])}
   <details class="school-summary"><summary>${r.members.length} SD dalam usulan</summary>${schools}</details>
   <button class="smallbtn" data-zoom="${esc(r.site.id)}">Periksa lokasi di peta awal ${ico('open')}</button></div>`);
 globalThis.atlasDetail?.('budget',r,b);
}
function exportBudget(b,c,area,opt,phase=0){
 const selected=b.lines.filter(l=>!phase||l.r.phase===phase);
 csv('Anggaran dapur - '+area+(phase?' - Fase '+phase:'')+'.csv',[
  ['Wilayah','Kode','Lokasi','Kecamatan','Kabupaten/kota','Kode SPPG','Nama SPPG','Desa acuan','Porsi satelit seluruh rencana per SPPG','Jarak pasok km','SD','NPSN sekolah','Murid wilayah','Porsi lokasi','Skor','Satelit Rp','Pembangunan SPPG Rp','Tambahan Rp','Kumulatif Rp','Tujuan','Radius SPPG km','Radius satelit km','Radius pasok SPPG km','Urutan pendanaan','Peringkat skor wilayah','Tingkat prioritas','Paket pembangunan','Dasar kebutuhan','Investasi per murid Rp','Nama sekolah','Profil bobot','Bobot murid %','Bobot SD %','Bobot jarak %','Cakupan biaya','Tarif pembangunan','Tarif logistik','Moda','Hari layanan','Kg bahan baku per 100 porsi','Kg per kirim','Pemilihan moda','Dasar akses','Berat kg per bulan','Pengiriman per bulan','Darat Rp per rit','Kargo Rp per kg','Pengiriman Rp per bulan','Perawatan Rp per bulan','Subtotal logistik Rp per bulan','Produksi SPPG per hari','Satelit diganti','Hemat investasi Rp','Menit terjauh','Fase','Cakupan kumulatif akhir fase %','Biaya kumulatif dalam fase Rp'],
  ...selected.map(({r,h,extra,cost})=>r.direct?directExport(r,b,area,c,cost):[area,r.code,r.site.name,r.site.district,r.site.kab,h.id,h.site.name,h.site.place,h.n,+km(r.site,h.site).toFixed(3),r.members.length,r.members.map(s=>s.id).join(' | '),r.local,r.n,r.score,extra*1e6,0,extra*1e6,cost*1e6,'Skor prioritas',c.direct,c.radius,c.supplyMax,
   r.order+1,r.rank,priorityLabels[r.level],'1 dapur satelit dan sistem monitoring',budgetReason(r,c),r.perStudent,r.members.map(s=>s.name).join(' | '),profileName(weights),...weightShare(weights).map(v=>+(100*v).toFixed(4)),'Investasi dan logistik terpisah',r.rate.origin,r.rate.logOrigin,modeName(r.rate.log),r.rate.log.kgTrip==null?r.rate.log.days:null,r.rate.log.kgTrip==null?r.rate.log.kgPer100:null,r.rate.perTrip,r.rate.auto?"Otomatis":"Manual",r.route.reason,r.rate.kg,r.rate.log.trips,r.rate.land?r.rate.log.road:'',r.rate.log.mode==='road'?'':r.rate.log[r.rate.log.mode],r.rate.transport,r.rate.log.maintenance,r.rate.monthly,r.original.n,'','','',r.phase,+(100*b.phases[r.phase-1].totalPupils/b.target).toFixed(2),r.phaseCost*1e6])]);
}
