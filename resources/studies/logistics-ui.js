const regionalCostKey='atlas-ntt-regional-costs-v1';
function loadRegionalCosts(){
 try{
  const {log,rates}=JSON.parse(planStorage.getItem(regionalCostKey));
  for(const f of [log,...rates.map(r=>r.log)]){
   if(f&&Number.isInteger(f.grams)&&f.kgPer100==null){
    f.kgPer100=f.grams/10;f.kgTrip=null;f.mode='auto';f.plusRoad=false;delete f.grams;
   }
  }
  if(validFreight(log)&&Array.isArray(rates)&&rates.every(r=>typeof r.kab==='string'&&r.kab&&typeof r.district==='string'&&
   (r.sat===null||validUnitCost(r.sat))&&(r.log===null||validFreight(r.log))))return {log,rates};
 }catch{}
 return {log:defaultFreight,rates:[]};
}
function budgetRegions(rows){
 const groups=new Map();
 for(const school of d.schools.filter(regionMatch)){
  const {kab}=school,district=geoKab||geoKec?school.district:'';
  const id=JSON.stringify([kab,district]);
  if(!groups.has(id))groups.set(id,{kab,district,rows:[]});
 }
 for(const r of rows)groups.get(JSON.stringify([r.site.kab,geoKab||geoKec?r.site.district:'']))?.rows.push(r);
 return [...groups.values()].sort((a,b)=>b.rows.length-a.rows.length||rateLabel(a).localeCompare(rateLabel(b)));
}
function maintenanceLabel(t){
 return t.maintained?rp(t.maintenance):'Belum diisi';
}
function freightAmount(r){
 return r.rate.transport==null?'Cek akses':rp(r.rate.transport);
}
function routeList(rows,island=false){
 if(!rows.length)return '';
 const total=regionTotals(rows);
 const label=island?'Usulan lintas pulau':'Akses perlu diperiksa';
 return `<details class="route-audit" ${island&&geoKec?'open':''}><summary>${label} · ${fmt(rows.length)} satelit${island?' · '+rp(total.transport)+'/bln':''}</summary>
 <p>${island?'Estimasi pengiriman di luar anggaran. Kandidat SPPG memakai sisa kapasitas simulasi. Periksa jadwal, tarif dan akses pelabuhan.':'Ongkir belum masuk subtotal. Jalur yang tidak terpetakan perlu pemeriksaan lapangan.'}</p>
 <div class="area-scroll"><table><thead><tr><th>Satelit</th><th>${island?'Calon SPPG':'SPPG'}</th><th>Moda dan akses</th><th>Kg/kirim</th><th>Ongkir/bln</th></tr></thead>
 <tbody>${rows.map(r=>`<tr><td><button class="action" data-item="${esc(r.site.id)}">${esc(r.code+' · '+r.site.name)}</button><small>${esc(r.site.district+' · '+r.site.kab)}</small></td>
 <td>${esc(r.original.code+' · '+r.original.place)}</td><td>${esc(modeName(r.rate.log))}<small>${esc(r.route.reason)}</small></td><td>${fmt(r.rate.perTrip)}</td><td>${freightAmount(r)}</td></tr>`).join('')}</tbody></table></div>
 ${island?'<button class="action" id="islandCSV">Unduh usulan lintas pulau</button>':''}</details>`;
}
function clusterFreight(r){
 if(!r)return '';
 const tentative=!r.link;
 const row=tentative?islandFreight(run,d.config,DB.freightAccess,budgetOptions).get(r.code):{original:r.link.unit,route:freightRoute(DB.freightAccess,r.link.unit,r.host)};
 if(!row)return '';
 const rate=row.rate||siteRate(r.host,budgetOptions,r.n,row.route);
 return `<span>${tentative?'Usulan terpisah · '+esc(row.original.code+' '+row.original.place)+' · ':''}${esc(modeName(rate.log))} · ${fmt(rate.perTrip)} kg/kirim</span><span>${esc(row.route.reason)}</span>`;
}
function freightPanel(b,regions,opt){
 const tentative=!b.lines.length&&b.islands.length;
 const shown=tentative?b.islands:b.sat,t=tentative?regionTotals(shown):b.totals,unique=new Set(shown.filter(r=>r.rate.transport!=null).map(r=>modeName(r.rate.log)));
 const mode=unique.size>1?unique.size+' pilihan moda':[...unique][0]||(t.count?'Cek akses':'Tanpa satelit');
 const caption=geoKec?'Rincian lokasi':geoKab?'Biaya per kecamatan':'Biaya per kabupaten/kota';
 return `<section class="panel freight-panel">
  <div class="invest-title"><h2>${tentative?'Logistik bulanan · usulan lintas pulau':'Logistik bulanan'}</h2><button class="smallbtn" id="editFreight" aria-haspopup="dialog">Bandingkan dan atur tarif</button></div>
  <div class="freight-stats">
   <div><span>${t.priced<t.count?`Ongkir · ${fmt(t.priced)}/${fmt(t.count)} satelit`:`Estimasi pengiriman · ${esc(mode)}`}</span><b id="transportTotal">${t.priced?rp(t.transport):"—"}</b></div>
   <div><span>Perawatan armada${t.maintained&&t.maintained<t.count?' · '+fmt(t.maintained)+'/'+fmt(t.count)+' satelit':''}</span><b>${maintenanceLabel(t)}</b></div>
   <div><span>${t.maintained?(t.maintained<t.count?'Subtotal':'Total')+' per bulan':'Bahan baku per bulan'}</span><b id="monthlyTotal">${t.maintained?rp(t.monthly):fmt(shown.reduce((sum,r)=>sum+r.rate.kg,0))+' kg'}</b></div>
  </div>
  ${routeList(b.islands,true)}
  ${routeList(b.sat.filter(r=>r.rate.transport==null))}
  <details id="territoryCosts" ${tentative?"hidden":""}><summary>${caption} · ${regions.length}</summary>
   <p>Menurut lokasi dapur setelah penggabungan. Moda otomatis mengikuti pulau dan sambungan jalan tiap pasangan SPPG–satelit. Perawatan terisi untuk ${t.maintained} dari ${fmt(t.count)} satelit.</p>
   <div class="area-scroll"><table><thead><tr><th>Wilayah</th><th>Satelit</th><th>Pembangunan</th><th>Moda</th><th>Pengiriman/bln</th><th>Perawatan/bln</th><th>Tarif</th></tr></thead><tbody>
    ${regions.map(({kab,district,rows},i)=>{
     const total=regionTotals(rows.filter(r=>!r.direct)),custom=opt.rates.some(r=>r.kab===kab&&r.district===district);
     const modes=[...new Set(rows.map(r=>r.direct?"Langsung":modeName(r.rate.log)))];
     return `<tr><td>${!district?`<button class="action" data-area="${i}">${esc(kab)} →</button>`:esc(district)+(geoKab?'':' · '+esc(kab))}</td>
      <td>${total.count}</td><td>${moneyM(rows.reduce((n,r)=>n+r.rate.price,0))}</td><td>${esc(modes.join(', ')||'—')}</td><td>${total.priced?rp(total.transport):'—'}${total.priced<total.count?' · '+total.priced+'/'+total.count:''}</td>
      <td>${total.maintained?rp(total.maintenance)+(total.maintained<total.count?' (sebagian)':''):'—'}</td>
      <td><button class="action" data-tariff="${i}" aria-label="Atur tarif ${esc(district||kab)}">${custom?'Ubah':'Atur'}</button></td></tr>`;
    }).join('')}
   </tbody></table></div>
  </details>
 </section>`;
}
function freightEditor(scope,opt,apply){
 const {kab,district}=scope,regional=!!kab;
 const tentative=!scope.directCost&&!scope.rows.length&&scope.islands?.length;
 const rows=tentative?scope.islands:scope.rows;
 const rule=opt.rates.find(r=>r.kab===kab&&r.district===district);
 const rest=opt.rates.filter(r=>r!==rule);
 const parent=siteRate(scope,{...opt,rates:rest});
 const inherited=rule?.log||parent.settings;
 const active=tentative&&inherited.mode==='road'?{...inherited,mode:'auto'}:inherited;
 const field=(id,label,val,placeholder='')=>`<label class="fld">${label}<input id="${id}" type="text" inputmode="numeric" autocomplete="off" value="${val??''}" placeholder="${esc(placeholder)}"></label>`;
 openModal('Anggaran · '+rateLabel(scope),'Tarif wilayah',`
 <form id="freightForm" novalidate>
  ${regional?field('areaPrice','Pembangunan per satelit (juta Rp)',rule?.sat,'Ikuti '+parent.origin+' · '+moneyM(parent.price)):''}
  <div class="freight-sub"><b>Pengiriman per bulan</b><button id="restoreRate" type="button" class="action">${regional?'Reset ke tarif induk':'Nilai awal'}</button></div>
  <div class="freight-grid">
   ${field('fDays','Hari layanan',active.days)}${field('fTrips','Pengiriman per bulan',active.trips)}
   <label class="fld">Bahan baku<select id="weightBasis"><option value="pupils">Kg per 100 porsi</option><option value="shipment" ${active.kgTrip!=null?'selected':''}>Kg per kirim per satelit</option></select></label>
   ${field('fWeight','Berat (kg)',active.kgTrip??active.kgPer100)}
  </div><div id="loadSummary" class="details"></div>
  <fieldset id="modeChoices"><legend>Estimasi ongkir · ${fmt(rows.length)} satelit${tentative?' · usulan terpisah':''}</legend>
   <label class="mode-row"><input type="radio" name="mode" value="auto" ${active.mode==='auto'?'checked':''}><span>Otomatis${tentative?' · Darat + Laut':''}</span><b id="estimate-auto"></b></label>
   ${Object.entries(freightModes).map(([key,name])=>`<label class="mode-row"><input type="radio" name="mode" value="${key}" ${key===active.mode?'checked':''}><span>${name}</span><b id="estimate-${key}"></b></label>`).join('')}
  </fieldset>
  <div class="freight-grid">
   ${Object.keys(freightModes).map(k=>field('f-'+k,freightModes[k]+(k==='road'?' (Rp/rit)':' (Rp/kg)'),active[k])).join('')}
  </div>
  <label class="freight-check"><input id="withRoad" type="checkbox" ${active.plusRoad?'checked':''}> Tambahkan angkutan darat</label>
  ${field('fMaintenance','Perawatan per satelit (Rp/bulan)',active.maintenance,'Opsional · kosong jika belum diketahui')}
  <p id="freightError" role="alert" hidden></p>
  <div id="freightPreview" aria-live="polite"></div>
  <details class="freight-help"><summary>Asumsi dan sumber tarif</summary>
   <p>Estimasi satu jalur SPPG ke tiap satelit. Biaya darat per rit dikalikan frekuensi. Untuk armada bersama, masukkan bagian ongkir dan perawatan per satelit. Kosongkan perawatan bila belum ada data, isi 0 jika sudah termasuk tarif.</p>
   <p>Atlas mengecek sambungan jalan kendaraan menurut OpenStreetMap, termasuk pembatasan akses dan arah jalan. Ambang akses 250 m, atau 1 km untuk acuan desa SPPG. Akses yang belum jelas perlu survei. Pesawat dan drone hanya untuk pembanding sampai rute dan kapasitas terverifikasi.</p>
   <p>Untuk pulau tanpa SPPG terpetakan, Atlas mencari kandidat dengan sisa kapasitas dalam radius pasok. ${link('https://hubdat.kemenhub.go.id/id/bptd/ntt/satuan-pelayanan/wilayah-kerja-pelabuhan-penyeberangan-hansisi/','Pelabuhan Hansisi')} dan Bolok menjadi acuan lintasan Semau. Lintasan lain perlu konfirmasi. Tarif laut masih memakai contoh kargo.</p>
   <p>Perkiraan berat bulanan mengikuti porsi harian × hari × kg per 100 porsi ÷ 100, dibulatkan ke atas per dapur. Jika berat per kirim diketahui, gunakan kg per kirim × frekuensi. Minimum tarif laut 50 kg tiap kiriman. Satu rit darat mewakili seluruh bagian darat per pengiriman.</p>
   <p>Contoh darat Rp500.000 per rit memakai asumsi sewa boks Rp320.000/hari dan alokasi tambahan Rp180.000. ${link('https://balioh.com/sewa-pickup-di-kupang','Sewa di Kupang')}</p>
   <p>Contoh per kg · ${link('https://lsjexpress.com/ekspedisi-denpasar-kupang-ntt','Laut Denpasar–Kupang')} Rp4.800 · ${link('https://jdih.nttprov.go.id/dokumen/view-lampiran?id=2306#page=36','Kargo pesawat dari Kupang')} Rp70.000 · ${link('https://halorobotics.com/cargo-drones/','Drone')} Rp19.000 (batas bawah contoh vendor).</p>
   <p>Tarif ilustratif untuk membandingkan moda. Verifikasi rute, waktu, daya angkut, izin, harga setempat dan rantai dingin sebelum digunakan. Pengiriman ke sekolah dan pembelian armada di luar estimasi.</p>
  </details>
  <div class="modal-actions"><button class="ghost" type="button" data-close>Batal</button><button type="submit" class="primary">Terapkan</button></div>
 </form>`);
 const form=$('freightForm'),preview=$('freightPreview'),error=$('freightError');
 const inputs={days:'fDays',trips:'fTrips',maintenance:'fMaintenance',...Object.fromEntries(Object.keys(freightModes).map(k=>[k,'f-'+k]))};
 const read=id=>{
  const raw=$(id).value.trim();
  return !raw?null:/^\d+$/.test(raw)?Number(raw):NaN;
 };
 $('fWeight').inputMode='decimal';
 let custom=!!rule?.log;
 $('weightBasis').onchange=()=>{
  $('fWeight').value=$('weightBasis').value==='shipment'?(active.kgTrip??''):active.kgPer100;
  update();
 };
 function update(){
  if(tentative){
   $('estimate-road').parentElement.hidden=true;
   if(form.elements.mode.value==='road')form.elements.mode.value='auto';
  }
  const mode=form.elements.mode.value;
  if(mode==='road'||mode==='auto')$('withRoad').checked=false;
  const plusRoad=$('withRoad').checked;
  $('withRoad').parentElement.hidden=mode==='road'||mode==='auto';
  const fixed=$('weightBasis').value==='shipment',raw=$('fWeight').value.trim().replace(',','.');
  const weight=/^\d+(\.\d{1,3})?$/.test(raw)?Number(raw):NaN;
  $('fDays').disabled=fixed;
  const log={mode,plusRoad,kgTrip:fixed?weight:null,kgPer100:fixed?active.kgPer100:weight};
  for(const [key,id] of Object.entries(inputs))log[key]=read(id);
  if(fixed)log.days=active.days;
  for(const key of Object.keys(freightModes)){
   const visible=mode==='auto'&&(key==='road'||key==='sea')||key===mode||key==='road'&&plusRoad;
   $('f-'+key).parentElement.hidden=!visible;
   if(!visible&&!(log[key]>0&&log[key]<=freightLimits[key]))$('f-'+key).value=log[key]=active[key];
  }
  const sat=regional?read('areaPrice'):null;
  const ok=(sat===null||validUnitCost(sat))&&validFreight(log);
  error.hidden=ok;
  error.textContent=ok?'':'Periksa tarif dan jumlah. Berat harus positif dengan maksimal tiga desimal, hingga 100 kg per 100 porsi atau 10.000 kg per kirim. Maksimal 31 hari dan 100 pengiriman. Perawatan boleh nol.';
  for(const key of Object.keys(freightModes)){
   $('estimate-'+key).previousElementSibling.textContent=modeName({...log,mode:key});
   $('estimate-'+key).textContent=ok&&rows.length?rp(rows.reduce((sum,r)=>sum+shippingCost(r.n,log,key).transport,0)):'—';
  }
  const auto=ok?regionTotals(rows.map(r=>({rate:siteRate(r.site,{sat:opt.sat,log:{...log,mode:'auto'}},r.n,r.route)}))):null;
  $('estimate-auto').textContent=auto?.priced?(auto.priced<rows.length?auto.priced+'/'+rows.length+' · ':'')+rp(auto.transport):'—';
  const volume=ok?rows.reduce((n,r)=>n+shippingCost(r.n,log).kg,0):0;
  $('loadSummary').textContent=ok&&rows.length?fmt(volume/log.trips)+' kg/kirim · '+fmt(volume)+' kg/bulan untuk seluruh pilihan':'';
  if(!ok){preview.textContent='';return}
  const rates=rest.slice();
  if(regional&&(sat!==null||custom))rates.push({kab,district,sat,log:custom?log:null});
  const next={...opt,rates,log:regional?opt.log:log};
  const projected=rows.map(r=>({rate:siteRate(r.site,next,r.n,r.route)}));
  const t=regionTotals(projected);
  const overrides=regional?rest.filter(r=>r.kab===kab&&r.district&&!district):rest;
  const nOverride=rows.filter(({site})=>overrides.some(r=>r.kab===site.kab&&(!r.district||r.district===site.district))).length;
  preview.innerHTML=rows.length?`<div>${tentative?'Potensi pembangunan':'Pembangunan'} <b>${moneyM(t.cost+(scope.directCost||0))}</b></div>
   <div>${t.maintained<t.count?'Subtotal':'Total'} logistik / bulan <b>${t.priced?rp(t.monthly):'Cek akses'}</b></div>
   <small>Ongkir ${t.priced}/${t.count} · Perawatan ${fmt(t.maintained)}/${fmt(t.count)} satelit</small>
   ${nOverride?'<br><small>Rekap mempertahankan tarif khusus untuk '+fmt(nOverride)+' satelit.</small>':''}`:'Belum ada satelit dalam rencana di wilayah ini.';
  return next;
 }
 form.oninput=e=>{if(e.target.id!=='areaPrice')custom=true;update()};
 $('restoreRate').onclick=()=>{
  const f=regional?parent.settings:defaultFreight;
  if(regional)$('areaPrice').value='';
  for(const [key,id] of Object.entries(inputs))$(id).value=f[key]??'';
  $('weightBasis').value=f.kgTrip==null?'pupils':'shipment';
  $('fWeight').value=f.kgTrip??f.kgPer100;
  form.elements.mode.value=f.mode;$('withRoad').checked=f.plusRoad;
  custom=false;update();
 };
 form.onsubmit=e=>{
  e.preventDefault();
  const next=update();
  if(!next)return;
  try{planStorage.setItem(regionalCostKey,JSON.stringify({rates:next.rates,log:next.log}))}catch{alert('Tarif berlaku selama halaman ini terbuka. Penyimpanan browser tidak tersedia.')}
  $dlg.close();
  apply(next);
 };
 update();
}
function wireFreight(b,regions,opt,apply){
 const open=scope=>freightEditor({...scope,directCost:scope.rows.filter(r=>r.direct).reduce((n,r)=>n+r.rate.price,0),rows:scope.rows.filter(r=>!r.direct),islands:b.islands.filter(r=>(!scope.kab||scope.kab===r.site.kab)&&(!scope.district||scope.district===r.site.district))},opt,apply);
 if($('islandCSV'))$('islandCSV').onclick=()=>csv('Usulan lintas pulau.csv',[
  ['Klaster','Kabupaten','Kecamatan','Sekolah','Kandidat SPPG','Moda','Akses','Kg per kirim','Kg per bulan','Estimasi pengiriman Rp per bulan','Status'],
  ...b.islands.map(r=>[r.code,r.site.kab,r.site.district,r.site.name,r.original.code,modeName(r.rate.log),r.route.reason,r.rate.perTrip,r.rate.kg,r.rate.transport,'Perlu verifikasi, di luar anggaran'])]);
 $('editFreight').onclick=()=>{
  if(!geoKab&&geoKec&&regions.length!==1){$('territoryCosts').open=true;$('territoryCosts').scrollIntoView({block:'center'});return}
  open(!geoKab&&geoKec?regions[0]:{kab:geoKab,district:geoKec,rows:b.full.rows});
 };
 $('territoryCosts').onclick=e=>{
  const btn=e.target.closest('button');if(!btn)return;
  if(btn.hasAttribute('data-tariff'))open(regions[+btn.dataset.tariff]);
  if(btn.hasAttribute('data-area')){
   $('kabZoom').value=regions[+btn.dataset.area].kab;
   $('kabZoom').dispatchEvent(new Event('change'));
   $('territoryCosts').open=true;
  }
 };
}

function islandKpis(rows){
 return '<div><span>Usulan lintas pulau</span><strong>'+fmt(rows.length)+'</strong><small>Perlu verifikasi</small></div>'+
  '<div><span>Kebutuhan per hari</span><strong>'+fmt(rows.reduce((n,r)=>n+r.n,0))+'</strong><small>Porsi</small></div>'+
  '<div><span>Potensi pembangunan</span><strong>'+moneyM(regionTotals(rows).cost)+'</strong><small>Di luar anggaran</small></div>';
}
