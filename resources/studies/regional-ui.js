let geoKab='',geoKec='',geoFocus='',geoLimit=80,geoRows,geoBase,geoLayer,geoCanvas;
let geoPair=null,geoRadius='focus';
let serviceReturn=null;
function pairReason(a,b){
 if(a.direct&&b.direct)return 'Kedua titik mewakili SPPG yang sudah ada. Sekolah dialokasikan satu kali.';
 if(a.direct||b.direct){
  const sat=a.direct?b:a,point=a.direct?a:b;
  const inside=sat.chosen.filter(s=>km(s,point.host)<=d.config.direct);
  return inside.length?fmt(inside.length)+' SD masuk radius langsung. Periksa sisa kapasitas SPPG dan akses.':'Tidak ada SD anggota satelit dalam radius langsung SPPG ini.';
 }
 const n=a.n+b.n,extra=n-SATELLITE_MAX;
 if(extra>0)return fmt(n)+' porsi, melebihi kapasitas satu satelit sebanyak '+fmt(extra)+' porsi.';
 const all=a.chosen.concat(b.chosen);
 const hosts=all.filter(s=>!s.statusPending&&s.site!=='no'&&s.truck!=='no'&&all.every(t=>km(s,t)<=d.config.radius));
 if(!hosts.length)return fmt(n)+' porsi muat, tetapi tidak ada satu sekolah pusat yang menjangkau semua SD dalam '+kmLabel(d.config.radius)+'.';
 if(!a.link||!b.link)return 'Kapasitas satelit cukup. Pasokan masih perlu dikonfirmasi.';
 return a.link.unit!==b.link.unit?'SPPG pemasok berbeda. Uji kapasitas dan rute gabungan sebelum menyatukan layanan.':'Kapasitas dan radius memungkinkan. Periksa kelayakan tapak serta pasokan.';
}
function serviceAudit(restrict=null){
 const opt=run.optimization,selected=new Set(geoRows.selected);
 const active=x=>x.direct?x.chosen.some(regionMatch):selected.has(x);
 const inView=x=>page==='map'&&map&&map.getBounds().contains([x.host.lat,x.host.lon]);
 const pairs=opt.pairs.filter(({a,b})=>restrict?a===restrict||b===restrict:active(a)||active(b));
 const visible=pairs.filter(({a,b})=>inView(a)||inView(b));
 const n=opt.pairs.filter(x=>!x.b.direct).length;
 const count=opt.pairs.filter(x=>x.b.direct&&!x.a.direct).length;
 const fixed=opt.pairs.length-n-count;
 const initial=opt.before-opt.beforeSat-fixed;
 const start=d.config.compact===false;
 openModal('Jangkauan hingga SD terjauh',restrict?'Irisan '+restrict.code:'Irisan layanan',
 `<div class="audit">
  <div class="audit-summary"><div><b>${fmt(opt.beforeSat)} → ${fmt(n)}</b><small>Antarsatelit</small></div>
  <div><b>${fmt(initial)} → ${fmt(count)}</b><small>Satelit dan SPPG</small></div>
  <div><b>${opt.removed.length}</b><small>Usulan digabung</small></div></div>
  <p>${start?'Alokasi awal NTT. Pilih Optimalkan layanan untuk membandingkan.':'Seluruh NTT sebelum dan sesudah penyesuaian.'} ${fmt(fixed)} irisan antaracuan SPPG tetap. Setiap SD mendapat paling banyak satu alokasi.</p>
  ${opt.merges.length?'<p>'+opt.merges.map(m=>m.code+' dialihkan ke '+m.target.join(' dan ')).join(' · ')+'.</p>':''}
  <div class="audit-settings"><button class="smallbtn" id="toggleOptimization">${start?'Optimalkan layanan':'Lihat alokasi awal'}</button>
  <button class="action" id="showRings">Radius saat diperbesar ${ico('open')}</button></div>
  <details><summary>Cara membaca hasil</summary><p>Irisan terjadi jika jarak dua pusat lebih kecil dari jumlah radius sampai sekolah terjauh. Radius menggambarkan jarak lurus. Rute dan layanan MBG aktual perlu dikonfirmasi.</p>
  <p>Model menguji penggabungan, perpindahan SD dan perubahan pusat. Perpindahan bisa mengubah pemasok suatu SD. Total jarak pasok berbobot porsi tidak boleh naik. Angka panah membandingkan alokasi setelah pengaturan jarak pusat dengan hasil optimasi tambahan. Pilihan alokasi berlaku juga untuk analisis dan anggaran selama sesi ini.</p></details>
  <div class="audit-controls"><select id="auditScope" aria-label="Cakupan pemeriksaan" ${restrict?'disabled':''}><option value="view">Area peta (${visible.length})</option><option value="all">${restrict?'Klaster ini':'Wilayah pilihan'} (${pairs.length})</option></select>
  <select aria-label="Jenis irisan" id="auditKind"><option value="">Semua jenis</option><option value="0">Antarsatelit</option><option value="1">Satelit dan SPPG</option><option value="2">Antar-SPPG</option></select></div>
  <input type="search" id="auditSearch" aria-label="Cari pasangan" placeholder="Kode klaster, sekolah, atau desa">
  <div id="auditResults"></div></div>`);
 $('auditScope').value=restrict||!visible.length?'all':'view';
 let limit=24,filtered=[];
 function render(){
  const q=$('auditSearch').value.trim().toLowerCase(),type=$('auditKind').value;
  filtered=($('auditScope').value==='view'?visible:pairs).filter(({a,b})=>
   (!type||Number(!!a.direct)+Number(!!b.direct)===+type)&&
   [a.code,b.code,a.host.name,b.host.name,a.host.district,b.host.district].join(' ').toLowerCase().includes(q));
  $('auditResults').innerHTML=`<p>${filtered.length?fmt(filtered.length)+' pasangan · Pilih untuk membandingkan di peta':'Tidak ada pasangan yang cocok.'}</p>`+
   filtered.slice(0,limit).map(({a,b,distance},i)=>`<button class="audit-row" data-audit="${i}">
   <b>${esc(a.code)} <span>×</span> ${esc(b.code)}</b><strong>${kmLabel(distance)} ${ico('open')}</strong>
   <small>${esc(pairReason(a,b))}</small></button>`).join('')+
   (limit<filtered.length?'<button class="action" id="auditMore">Tampilkan lagi</button>':'');
  if($('auditMore'))$('auditMore').onclick=()=>{limit+=24;render()};
 }
 for(const id of ['auditScope','auditKind','auditSearch'])$(id).oninput=()=>{limit=24;render()};
 $('auditResults').onclick=e=>{
  const button=e.target.closest('[data-audit]');if(!button)return;
  if(!serviceReturn&&page==='map'&&map)serviceReturn={center:map.getCenter(),zoom:map.getZoom()};
  compareCenters(filtered[+button.dataset.audit]);
 };
 $('showRings').onclick=()=>{
  $dlg.close();if(page!=='map')go('map');geoRadius='served';geoFocus='';flags.units=flags.schools=true;
  $('clusterTab').click();regionalPaint();
 };
 $('toggleOptimization').onclick=()=>{
  const config={...d.config,compact:start};
  $dlg.close();geoFocus='';geoPair=null;
  d=regionalData(d.original,config);run=locationPlan(d,budgetOptions,weights,DB.freightAccess,getRoads());
  renderRegional();serviceAudit();
 };
 render();
}
function showClosePairs(){
 const pairs=geoRows.pairs;
 const heading=geoKec||geoKab?'Wilayah terpilih':'Seluruh NTT';
 openModal(heading,'Pusat satelit berdekatan',
  '<p class="details">'+pairs.length+' pasangan di bawah target '+kmLabel(run.spacing.target)+'. Target dapat dilonggarkan agar sekolah tetap mendapat alokasi. Angka ini menghitung jarak antarpusat, bukan luas irisan.</p>'+
  pairs.map(({a,b,distance},i)=>'<div class="close-pair"><button class="action" data-compare="'+i+'">'+a.code+' dan '+b.code+' · '+kmLabel(distance)+' '+ico('open')+'</button><p>'+esc(a.host.name+' · '+b.host.name)+'</p><small>'+esc(pairReason(a,b))+'</small></div>').join(''));
 $('modal').querySelectorAll('[data-compare]').forEach(btn=>btn.onclick=()=>compareCenters(pairs[Number(btn.dataset.compare)]));
}
function compareCenters(pair){
 toggleDirectory(false);
 if($dlg.open)$dlg.close();
 if(page!=='map')go('map');
 const {a,b}=pair;
 geoFocus='compare';geoPair=pair;
 flags.schools=flags.links=true;
 const box=L.latLngBounds([a.host,b.host].map(s=>[s.lat,s.lon]));
 for(const g of [a,b])box.extend(L.latLng(g.host.lat,g.host.lon).toBounds(2.15*g.max*1000));
 const padding=fitOptions();
 if(mobileMap.matches)padding.paddingBottomRight=[24,Math.min(235,Math.round(map.getSize().y*.37))];
 else padding.paddingBottomRight=[50,Math.min(174,Math.round(map.getSize().y*.27))];
 map.fitBounds(box,{...padding,maxZoom:16});
 regionalPaint();$('map').scrollIntoView({block:'nearest'});
}
const geoKey='atlas-ntt-network-v1';
function loadRegional(){
 const config={...regionDefaults};
 try{Object.assign(config,JSON.parse(planStorage.getItem(geoKey)))}catch{}
 delete config.coldHub;delete config.freezers;
 if(!config.enrollmentVersion)config.estimate=regionDefaults.estimate;
 config.enrollmentVersion=1;
 for(const key of ['capacity','small','medium','large'])delete config[key];
 const original={schools:DB.network.schools.slice(),units:DB.network.units.slice()};
 for(const region of ['Amfoang Timur','Kupang Timur']){
  let saved;
  try{saved=JSON.parse(planStorage.getItem('atlas-gizi-ntt-v1:'+region+':ref'))}catch{}
  for(const s of DB.schools.filter(x=>x.district===region)){
   original.schools.push({...mergeSurvey(s,saved?.schools?.[s.id]),kab:'Kab. Kupang',land:'timor'});
  }
  for(const u of saved?.units||[]){
   if(!located(u))continue;
   const existing=original.units.findIndex(x=>x.name.toUpperCase()===u.name.toUpperCase()&&x.kec===region);
   const local={...u,kab:'Kab. Kupang',kec:region,land:'timor'};
   if(existing<0)original.units.push(local);else original.units[existing]=local;
  }
 }
 d=regionalData(original,config);run=locationPlan(d,budgetOptions,weights,DB.freightAccess,getRoads());geoFocus='';
 $('kabZoom').innerHTML='<option value="">Kabupaten/kota</option>'+DB.province.regions.map(x=>'<option>'+esc(x.name)+'</option>').join('');
 const query=new URLSearchParams(location.search);
 if(d.schools.some(x=>x.kab===query.get('kab')))geoKab=query.get('kab');
 if(d.schools.some(x=>(!geoKab||x.kab===geoKab)&&x.district===query.get('kec')))geoKec=query.get('kec');
 $('kabZoom').value=geoKab;
 $('kabZoom').onchange=e=>{geoKab=e.target.value;geoKec='';regionalOptions();changeRegion()};
 $('kecZoom').onchange=e=>{geoKec=e.target.value;changeRegion()};
 regionalOptions();
}
function regionalOptions(){
 const keys=[...new Set(d.schools.filter(s=>!geoKab||s.kab===geoKab).map(s=>s.district))].sort();
 $('kecZoom').innerHTML='<option value="">Kecamatan</option>'+keys.map(k=>'<option>'+esc(k)+'</option>').join('');
 $('kecZoom').value=geoKec;
}
function changeRegion(){
 const recommending=resultMap?.recommendations,finalOptions=resultMap?.finalPlan?.options;
 clearResults();analysisQuery="";
 priorityFilter='';geoFocus='';geoLimit=80;$('search').value='';renderRegional();
 if(page==='map')regionalFit();
 if(recommending&&page==='map')openRecommendations();
 if(finalOptions&&page==='map')openFinalMap(finalOptions);
}
function regionMatch(x){return (!geoKab||x.kab===geoKab)&&(!geoKec||(x.district||x.kec)===geoKec)}
function regionalSubset(){
 const schools=d.schools.filter(regionMatch),selected=setPriorities(run,weights).filter(r=>r.chosen.some(regionMatch));
 const linked=new Set(schools.map(x=>run.allocations.get(x.id).unit));
 for(const r of selected)if(r.link)linked.add(r.link?.unit.point);
 const units=run.units.filter(x=>regionMatch(x)||linked.has(x));
 const set=new Set(selected);
 const pairs=run.spacing.pairs.filter(p=>set.has(p.a)||set.has(p.b));
 const centrals=[...new Set(selected.map(r=>r.link?.unit).filter(Boolean))];
 return {schools,selected,centrals,units,pairs,unknown:d.unknown.filter(regionMatch),direct:run.direct.filter(regionMatch),satellite:run.satellite.filter(regionMatch)};
}
function recordBasis(s){
 if(s.estimated)return 'Estimasi';
 if(s.manual)return 'Data lapangan';
 return s.semester?'Sekolah Kita':'Rekap Kemendikdasmen';
}
function recordPeriod(s){
 return s.estimated?'':s.manual?s.date:s.semester||'1 Oktober 2026';
}
function recordUrl(s){
 return s.estimated||s.manual?'':s.semester?s.profile:DB.enrollmentUrl;
}
function enrollmentNote(schools){
 const estimated=schools.filter(x=>x.estimated).length;
 const recorded=schools.length-estimated;
 return '<strong>'+fmt(recorded)+' SD dengan data murid</strong> · '+(estimated?'<button class="action" id="showEstimates">'+fmt(estimated)+' SD memakai estimasi '+fmt(d.config.estimate)+' murid per sekolah '+ico('open')+'</button>':'Tidak ada estimasi murid.')+' Acuan SPPG berdasarkan desa jika titik dapur belum tersedia. Jarak garis lurus.';
}
function enrollmentCSV(schools,estimate){
 const rows=schools.map(s=>[s.id,s.name,s.kab||'Kab. Kupang',s.district,s.lat,s.lon,
  s.estimated?'':s.students,s.estimated?estimate:'',s.estimated?estimate:s.students,recordBasis(s),recordPeriod(s),recordUrl(s),
  s.statusPending?'Perlu konfirmasi':'',s.samePoint?.join(' | '),s.revised?'Ya':'',s.url]);
 csv('Jumlah murid SD NTT.csv',[['NPSN','Sekolah','Kabupaten/kota','Kecamatan','Lintang','Bujur','Murid tercatat','Estimasi bila kosong','Murid simulasi','Dasar jumlah','Semester atau tanggal','Sumber jumlah murid','Status operasional','NPSN di titik sama','Koordinat diperbarui','Profil NPSN'],...rows]);
}
function renderRegional(){
 const keepPlan=resultMap?.finalPlan?.options;
 if(resultMap)clearResults(true);
 $('autoBar').hidden=false;$('clusterTab').hidden=false;
 $('scopeNote').textContent='Nusa Tenggara Timur · 22 kabupaten/kota';
 $('subtitle').textContent=page==='analysis'?'':'Pilih wilayah untuk melihat sekolah, SPPG, dan lokasi dapur satelit yang diusulkan.';
 const c=d.config;
 geoRows=regionalSubset();$('resetRegion').hidden=!(geoKab||geoKec);
 const r=geoRows;
 $('autoBar').innerHTML='<div class="auto-controls"><span>'+ico('radius')+'<b>Jangkauan</b></span><span>SPPG ≤ '+fmt(c.direct)+' km</span><span>Satelit ≤ '+fmt(c.radius)+' km</span><span>Maks. 600 porsi/satelit</span><span>'+fmt(productionCap(c))+' porsi/SPPG</span><button class="action" id="regionalParams">Parameter</button></div>'+
 '<p id="enrollmentNote">'+enrollmentNote(r.schools)+'</p>';
 if(run.spacing.target){
  $('regionalParams').insertAdjacentHTML('beforebegin','<button id="closePairs" class="action" '+(r.pairs.length?'':'disabled')+'>'+r.pairs.length+' pasangan &lt; '+kmLabel(run.spacing.target)+'</button>');
  $('closePairs').onclick=showClosePairs;
 }
 $('regionalParams').onclick=regionalSettings;
 $('regionalParams').insertAdjacentHTML('afterend','<button class="smallbtn" id="editWeights">'+ico('adjust')+'Bobot prioritas · '+profileName(weights)+'</button>');
 $('editWeights').onclick=openWeights;
 if($('showEstimates'))$('showEstimates').onclick=()=>{
  const missing=(r.schools).filter(s=>s.estimated);
  openModal('Data jumlah murid',fmt(missing.length)+' SD dengan estimasi',
   '<p class="details">Jumlah murid belum tersedia. Simulasi memakai '+fmt(c.estimate)+' murid per SD. Pilih sekolah untuk memeriksa lokasi dan alokasinya.</p>'+
   missing.map(s=>'<button class="rowbtn" data-item="'+esc(s.id)+'"><span class="dot gold"></span><div><b>'+esc(s.name)+'</b><small>'+esc([s.id,s.district,s.kab].join(' · '))+'</small></div>'+ico('right')+'</button>').join(''));
 };
 if(d.config.omitPending){
  $('autoBar').insertAdjacentHTML('beforeend','<p class="notice warn">Simulasi tanpa siswa SD Inpres Lelogama. <button class="action" id="includePending">Sertakan kembali</button></p>');
  $('includePending').onclick=()=>{d=regionalData(d.original,{...d.config,omitPending:false});run=locationPlan(d,budgetOptions,weights,DB.freightAccess,getRoads());geoFocus='';renderRegional()};
 }
 if(page==='budget')return renderBudget();
 if(page==='analysis')return regionalAnalysis();
 $('metrics').innerHTML=metric('school',fmt(r.schools.length),'SD terpetakan','')+
 metric('kitchen',fmt(r.units.filter(u=>!u.proposed&&regionMatch(u)).reduce((n,u)=>n+u.members.length,0)),'SPPG terpetakan','purple')+
 metric('cluster',fmt(r.selected.length),'Klaster satelit','gold')+metric('central',fmt(r.centrals.length),'SPPG yang memasok satelit','blue');
 makeMetricButtons();
 $('mapSub').textContent=(geoKec||geoKab||'NTT · 22 kabupaten/kota')+' · '+fmt(r.satellite.length)+' SD dalam klaster · '+fmt(r.centrals.length)+' SPPG pemasok';
 regionalList();regionalDraw();
 if(keepPlan)openFinalMap(keepPlan);
}
function regionalSettings(){
 const field=(k,t,max,step=1)=>input(k,t,d.config[k],'type="number" min="'+step+'" max="'+max+'" step="'+step+'" required');
 openModal('Perencanaan NTT','Parameter klaster','<form id="nttForm">'+
 '<div class="capacity-note"><b>Kapasitas produksi harian</b><p>Satelit maksimal 600 porsi untuk seluruh SD dalam klaster. Satu porsi per murid, tanpa batas minimum.</p><p>SPPG melayani sekolah terdekat lebih dulu. Produksi langsung dan pasokan satelit berbagi kapasitas yang sama.</p></div><div class="formgrid">'+
 input('centralCapacity','Porsi harian per SPPG',productionCap(d.config),'type="number" min="2500" max="3000" step="1" required')+
 field('direct','Radius langsung SPPG (km)',30,.1)+field('radius','Radius satelit (km)',10,.1)+field('supplyMax','SPPG ke satelit (km)',200,.1)+field('estimate','Murid per SD tanpa data',10000)+
 input('spacing','Target jarak antarpusat (km)',d.config.spacing,'type="number" min="0" max="10" step="0.1" required')+
 '<p class="wide details">Jarak antarpusat adalah target untuk dapur satelit. Sistem mempertahankan cakupan, kapasitas dan batas radius saat memilih lokasi. Isi 0 untuk membandingkan dengan penempatan awal.</p>'+
 '<p class="wide details">Estimasi awal 200 murid hanya berlaku jika jumlah siswa belum tersedia. Angka resmi dan hasil survei tidak berubah. Sekolah dengan catatan 0 murid dikeluarkan dari alokasi.</p></div><div class="modal-actions"><button class="ghost" type="button" id="restoreGeo">Nilai awal</button><button class="primary">Hitung ulang</button></div></form>');
 $('restoreGeo').onclick=()=>{for(const [k,v] of Object.entries(regionDefaults))$('nttForm').elements[k].value=v};
 $('nttForm').onsubmit=e=>{
  e.preventDefault();const config={...d.config,...Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,+v]))};
  try{planStorage.setItem(geoKey,JSON.stringify({...config,compact:undefined,omitPending:false}))}catch{}
  d=regionalData(d.original,config);run=locationPlan(d,budgetOptions,weights,DB.freightAccess,getRoads());geoFocus='';$dlg.close();renderRegional();
 };
}
function regionalList(){
 if(resultMap)return showResultList();
 const r=geoRows,q=$('search').value.trim().toLowerCase(),c=tab==='clusters',s=tab==='schools';
 for(const [id,active,t] of [['clusterTab',c,'Klaster'],['schoolsTab',s,'Sekolah'],['unitsTab',tab==='units'||tab==='centrals','SPPG']]){
  $(id).textContent=t;$(id).className=active?'sel':'';$(id).setAttribute('aria-pressed',active);
 }
 const rows=tab==='centrals'?r.centrals.map(u=>[u,'central',u.code+' · '+u.name,centralLoad(u)+' · '+u.codes.length+' satelit · '+u.kab,u.place+' '+u.codes.join(' ')]):c?r.selected.map(x=>[x.host,'pr-'+x.priority.level,x.code+' · '+x.host.name,priorityText(x.priority)+' · '+fmt(x.n)+' / '+fmt(x.size.capacity)+' porsi · '+x.chosen.length+' SD · '+(x.link?.unit.code||'Tanpa pemasok'),x.chosen.map(s=>s.name+' '+s.id).join(' ')+' '+(x.link?.unit.place||'')]):
 s?r.schools.map(x=>[x,autoStatus(run.allocations.get(x.id))[0],x.name,x.statusPending?'Periksa status · '+x.id:x.samePoint?'Koordinat sama · '+x.id:fmt(x.students)+' murid'+(x.estimated?' (estimasi)':'')+' · '+autoDestination(run.allocations.get(x.id)),'']):
 [...r.units.map(u=>[u,'purple',u.name,(u.proposed?'Usulan':u.members.length+' SPPG')+' · '+u.kec,u.members.map(m=>m.name).join(' ')]),...r.unknown.map(u=>[u,'gray',u.name,'Alamat tanpa koordinat',u.address])];
 const list=rows.filter(([x,,a,b,m])=>[x.id,x.kab,x.place,x.district,a,b,m].join(' ').toLowerCase().includes(q));
 prepareList(list);
 $('directoryList').innerHTML=list.slice(0,geoLimit).map(studioRow).join('')+
 (list.length>geoLimit?'<button class="action" id="moreGeo">Tampilkan lagi · '+fmt(list.length-geoLimit)+' tersisa</button>':'')||'<p class="empty">Tidak ada hasil di wilayah ini.</p>';
 if($('moreGeo'))$('moreGeo').onclick=()=>{geoLimit+=80;regionalList()};
}
function studentLabel(s){
 return fmt(s.students)+(s.estimated?' (estimasi)':' · '+recordPeriod(s));
}
function locationChecks(s){
 const others=(s.samePoint||[]).map(id=>d.schools.find(x=>x.id===id)).filter(Boolean);
 const pending=[s,...others].find(x=>x.statusPending);
 const same=others.length?'<div class="coincident"><b>Koordinat sama · NPSN berbeda</b><p>Jarak fisik belum dapat dipastikan. Sekolah lain di titik ini</p>'+
  others.map(x=>'<button class="action" data-item="'+esc(x.id)+'">'+esc(x.name)+' · '+esc(x.id)+' '+ico('open')+'</button>').join('')+'</div>':'';
 const conflict=pending?'<div class="notice warn"><b>Periksa status '+esc(pending.name)+'</b><p>NPSN aktif di ODS pada '+esc(DB.verification.date)+'. Lokasi perlu konfirmasi lapangan. Data pendidikan mencatat '+fmt(pending.students)+' murid. Sekolah ini tidak dipilih sebagai pusat satelit.</p>'+
  '<button type="button" class="action" id="pendingScenario">'+(d.config.omitPending?'Sertakan kembali murid dalam simulasi':'Simulasikan tanpa '+fmt(pending.students)+' murid ini')+' '+ico('arrow')+'</button></div>':'';
 return conflict+same;
}
function regionalDetail(id){
 const project=run.execution.projects.find(p=>p.direct&&!p.existing&&(p.original.point.id===id||p.original.id===id));
 if(project)return directDetail(project);
 const central=run.centrals.find(u=>u.id===id);
 if(central)return centralDetail(central);
 const u=run.units.find(x=>x.id===id),s=d.schools.find(x=>x.id===id),unknown=d.unknown.find(x=>x.id===id);
 const zoom='<div class="modal-actions"><button class="primary" data-zoom="'+esc(id)+'">Fokus di peta</button></div>';
 if(unknown)return openModal('Alamat belum cocok dengan desa',unknown.name,'<p>'+esc(unknown.address)+'</p>');
 if(u){
  const n=run.direct.filter(x=>run.allocations.get(x.id).unit===u).length;
  openModal(u.proxy?'Acuan desa · lokasi perkiraan':'Titik lapangan',u.name,fields([['Kabupaten/kota',u.kab],['Kecamatan',u.kec],['SD langsung',n],['SPPG di titik ini',u.members.length]])+run.facilities.filter(x=>x.point===u).map(x=>'<p class="details"><b>'+esc(x.code+' · '+x.name)+'</b><br>'+esc(x.address)+'<br>'+fmt(x.directN)+' langsung · '+fmt(satelliteDemand(x))+' untuk satelit · sisa '+fmt(x.spare)+' porsi'+(x.codes.length?' <button class="action" data-item="'+x.id+'">Lihat jaringan '+ico('open')+'</button>':'')+'</p>').join('')+accessNote(u)+zoom);
  return globalThis.atlasDetail?.('point',u);
 }
 if(!s)return;
 const a=run.allocations.get(id),r=a.row,nearest=run.supply.get(id);
 const supply=r?.link;
 const group=r?'<div class="notice"><b>'+esc(r.code+' · '+r.host.name)+'</b><p>'+esc(supplyText(r))+'</p><ul>'+r.chosen.map(x=>{
  const delta=km(r.host,x);
  const label=x===r.host?'pusat':delta===0?'koordinat sama':delta<.01?'< 10 m':kmLabel(delta);
  return '<li>'+esc(x.name)+' · '+fmt(x.students)+' murid'+(x.estimated?' (estimasi)':'')+' · '+esc(label)+'</li>';
 }).join('')+'</ul><b>Satelit</b> · '+fmt(r.n)+' / '+fmt(r.size.capacity)+' porsi · sisa '+fmt(r.size.spare)+' porsi · '+pointsFmt(100*r.n/r.size.capacity)+'% terpakai'+(r.estimated?' · estimasi':'')+'</div>':'';
 const audit=page==='analysis'&&r&&run.optimization.pairs.some(p=>p.a===r||p.b===r)?'<button class="action" id="nearAudit">Periksa irisan '+r.code+' '+ico('open')+'</button>':'';
 const sources=(s.estimated?'<p class="details">Jumlah murid semester ini belum tersedia. Simulasi menggunakan estimasi per sekolah dari menu Parameter.</p>':'')+(s.url?link(s.url,'Referensi NPSN'):'')+(recordUrl(s)?link(recordUrl(s),recordBasis(s)):s.manual?'<p class="details">Data lapangan · '+esc(s.note)+'</p>':s.profile?link(s.profile,'Periksa Sekolah Kita'):'');
 openModal('Alokasi · '+autoStatus(a)[1],s.name,fields([['NPSN',id],['Murid',studentLabel(s)],['Kabupaten/kota',s.kab],['Kecamatan',s.district],['SPPG terdekat di pulau ini',nearest?nearest.unit.name+' · '+kmLabel(nearest.dist):'Belum ada acuan'],['Layanan usulan',autoDestination(a)]])+locationChecks(s)+accessNote(s,r?(s===r.host?supply?.unit:r.host):a.unit)+group+audit+(r?priorityInfo(r):'')+sources+
 (supply?'<div class="capacity-note"><b>Pasokan bahan beku</b><p>'+esc(supplyText(r))+' · '+esc(supply.unit.kec)+'</p><button class="action" data-item="'+supply.unit.id+'">Lihat alokasi SPPG</button> · <button id="nearestGeo" class="action">Jalur pasok usulan '+ico('open')+'</button></div>':'')+zoom);
 if($('nearAudit'))$('nearAudit').onclick=()=>serviceAudit(r);
 if(page==='map'&&r&&!resultMap&&geoRows.selected.includes(r)){
  const detail=document.createElement('button');detail.className='smallbtn';detail.id='analyzePoint';detail.textContent='Analisis '+r.code+' ';detail.insertAdjacentHTML('beforeend',ico('open'));
  detail.onclick=()=>{$dlg.close();priorityFilter='';analysisQuery=r.code;go('analysis');$('analysisFind').scrollIntoView({block:'center'})};
  $('modal').querySelector('[data-zoom]')?.before(detail);
 }
 if(supply)$('nearestGeo').onclick=()=>regionalZoom(id,true);
 if($('pendingScenario'))$('pendingScenario').onclick=()=>{
  const config={...d.config,omitPending:!d.config.omitPending};
  d=regionalData(d.original,config);run=locationPlan(d,budgetOptions,weights,DB.freightAccess,getRoads());geoFocus='';
  renderRegional();regionalDetail(id);
 };
 if(r?.nearest){
  const b=run.allocations.get(r.nearest.host.id).row;
  $('modal').querySelector('.modal-actions').insertAdjacentHTML('beforebegin','<div class="close-pair"><button class="action" id="compareNearest">Bandingkan dengan '+b.code+' · '+kmLabel(r.nearest.distance)+' '+ico('open')+'</button><p>'+esc(pairReason(r,b))+'</p></div>');
  $('compareNearest').onclick=()=>compareCenters({a:r,b,distance:r.nearest.distance});
 }
 globalThis.atlasDetail?.('school',s);
}
function regionalFit(){
 if(!map)return;
 if(resultMap?.finalPlan)return fitFinalMap();
 if(resultMap?.items.length){map.invalidateSize({pan:false});map.fitBounds([...resultMap.items.map(t=>[t.point.lat,t.point.lon]),...resultMap.lines.flatMap(l=>l.path)],{...fitOptions(),maxZoom:resultMap.recommendations?12:15});regionalPaint();return}
 geoFocus='';map.invalidateSize({pan:false});
 const pts=(tab==='centrals'&&geoRows.centrals.length?geoRows.centrals:geoRows.schools).map(s=>[s.lat,s.lon]);
 const bounds=geoKab||geoKec?L.latLngBounds(pts):geoBase.getBounds();
 map.fitBounds(bounds,fitOptions());map.atlasScope=geoKab+'|'+geoKec;regionalPaint();
}
function regionalZoom(id,showLink=false){
 clearResults();
 toggleDirectory(false);
 if($dlg.open)$dlg.close();
 const s=d.schools.find(x=>x.id===id)||run.units.find(x=>x.id===id);
 if(!s)return;
 flags.units=flags.schools=true;
 if(page!=='map')go('map');
 const row=run.allocations.get(id)?.row;
 geoFocus=row?row.host.id:id;
 if(showLink&&row?.link){showCentral(row.link.unit);return}
 if(row&&row.chosen.length>1)map.fitBounds(row.chosen.map(x=>[x.lat,x.lon]),{...fitOptions(),maxZoom:16});
 else map.setView([s.lat,s.lon],15,{animate:false});
 regionalPaint();$('map').scrollIntoView({block:'nearest'});
}
function regionalDraw(){
 if(!map){
  map=L.map('map',{zoomControl:false,minZoom:4,maxZoom:18,zoomSnap:.25,preferCanvas:true});
  map.attributionControl.setPrefix(false);
  initRelief();
  map.attributionControl.addAttribution('<a href="https://www.geoboundaries.org/api/current/gbOpen/IDN/ADM2/">geoBoundaries · BPS/WFP/OCHA</a> · <a href="https://creativecommons.org/licenses/by/3.0/igo/">CC BY 3.0 IGO</a> · <a href="https://download.geofabrik.de/asia/indonesia/nusa-tenggara.html">Geofabrik</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · <a href="https://registry.opendata.aws/terrain-tiles/">Mapzen</a>');
  addMapZoom(map,'bottomright');L.control.scale({imperial:false}).addTo(map);
  const back=L.control({position:'bottomright'});
  back.onAdd=()=>{const b=L.DomUtil.create('button','smallbtn geo-home');b.title='Seluruh NTT';b.setAttribute('aria-label','Seluruh NTT');b.innerHTML=ico('focusMap');b.onclick=()=>{geoKab=geoKec='';$('kabZoom').value='';regionalOptions();changeRegion()};L.DomEvent.disableClickPropagation(b);return b};
  back.addTo(map);
  geoBase=L.geoJSON(DB.province.regions.map(r=>({type:'Feature',properties:{name:r.name},geometry:r.geom})),{
   style:{weight:1,color:'#729883',fillColor:'#e1ebd3',fillOpacity:.2},
   onEachFeature:(f,layer)=>layer.bindTooltip(f.properties.name).on('click',()=>{if(resultMap||map.getZoom()>9)return;geoKab=f.properties.name;geoKec='';$('kabZoom').value=geoKab;regionalOptions();changeRegion()})
  }).addTo(map);
  map.setMaxBounds(geoBase.getBounds().pad(.65));
  initRoads();
  map.createPane('geoLines');map.getPane('geoLines').style.zIndex=415;map.getPane('geoLines').style.pointerEvents='none';
  geoCanvas=L.canvas({pane:'geoLines',padding:.2});
  geoLayer=L.layerGroup().addTo(map);
  map.on('movestart zoomstart',hidePeek);
  map.on('moveend',()=>{if(page==='map')regionalPaint()});
  regionalFit();
 }
 map.invalidateSize({pan:false});
 const scopeKey=geoKab+'|'+geoKec;
 if(map.atlasScope!==scopeKey&&!geoFocus)regionalFit();
 map.atlasScope=scopeKey;regionalPaint();
}
const noSupplyColor='#a97629';
document.documentElement.style.setProperty('--unsupplied',noSupplyColor);
function distributionLegend(unitsOnly){
 const labels=unitsOnly?{purple:'SPPG'}:{
  dark:'Pusat satelit (K)',purple:'SPPG',green:'SD',
  count:'Jumlah SD'
 };
 // Status tambahan mengikuti hasil alokasi seluruh provinsi, terlepas dari posisi peta.
 if(!unitsOnly){
  if(run.selected.some(g=>!g.reachable))labels.gold='Belum ada pasokan';
  if(run.excluded.length)labels.gray='Di luar alokasi';
 }
 return Object.entries(labels).map(([color,label])=>'<span><i class="pin '+color+'" aria-hidden="true"></i>'+label+'</span>').join('');
}
function regionalPaint(){
 if(!map||page!=='map')return;
 hidePeek();geoLayer.clearLayers();
 $('pairCard').hidden=geoFocus!=='compare';
 if(geoFocus!=='compare')serviceReturn=null;
 const r=geoRows,z=map.getZoom(),pos=x=>[x.lat,x.lon],bounds=map.getBounds().pad(.05);
 const on=x=>bounds.contains(pos(x));
 const around=bounds.pad(0);
 around.extend(bounds.getNorthEast().toBounds(d.config.radius*2200));
 around.extend(bounds.getSouthWest().toBounds(d.config.radius*2200));
 const focus=run.allocations.get(geoFocus),row=focus?.row,unit=run.units.find(x=>x.id===geoFocus);
 paintRelief(z);paintRoads(z);
 if(resultMap)return paintResults();
 if(z>=11){
  const seen=new Set();
  for(const [lat,lon,name] of DB.network.labels){
   if(!bounds.contains([lat,lon]))continue;
   const pt=map.latLngToLayerPoint([lat,lon]);
   const cell=Math.round(pt.x/112)+'/'+Math.round(pt.y/45);
   if(seen.has(cell))continue;
   seen.add(cell);
   L.marker([lat,lon],{interactive:false,keyboard:false,zIndexOffset:-3000,icon:L.divIcon({className:'geo-village',html:esc(name),iconSize:[110,20]})}).addTo(geoLayer);
  }
 }
 const central=run.centrals.find(u=>u.id===geoFocus);
 if(central||tab==='centrals'&&!geoFocus)return paintCentrals(central);
 const entries=[];
 const line=(a,b,color,dashArray='')=>L.polyline([pos(a),pos(b)],{renderer:geoCanvas,color,dashArray,weight:2,opacity:.83,interactive:false}).addTo(geoLayer);
 const circle=(u,km,color)=>L.circle(pos(u),{renderer:geoCanvas,radius:km*1000,color,weight:1.5,fillOpacity:.06,interactive:false,dashArray:'5 4'}).addTo(geoLayer);
 const pair=geoFocus==='compare'?geoPair:null;
 $('priorityMap').setAttribute('aria-pressed','false');
 const chosen=pair?[]:row?row.chosen:focus?d.schools.filter(s=>s.id===geoFocus):unit?run.direct.filter(s=>run.allocations.get(s.id).unit===unit):r.schools;
 const sources=pair?[]:unit?[unit]:row?[]:focus?[focus.unit].filter(Boolean):r.units;
 const groups=pair?[pair.a,pair.b]:row?[row]:unit?[]:focus?[]:r.selected;
 const reach=!!pair||geoRadius==='served'||geoRadius==='focus'&&!!geoFocus,maximum=!pair&&geoRadius==='max';
 const otherColor='#ac5620';
 const unitsOnly=tab==='units'&&!geoFocus;
 if(flags.schools&&!unitsOnly){
  const all=new Set(chosen);
  for(const g of groups){
   if(g.direct)entries.push({p:g.host,color:'purple',title:g.host.name,isUnit:true});
   else all.add(g.host);
   if(!unit)for(const s of g.chosen)all.add(s);
   if(z<10&&!geoFocus)continue;
   if(!around.contains(pos(g.host)))continue;
   const color=pair&&g===pair.b?otherColor:!pair&&!g.reachable?noSupplyColor:'#007853';
   if(maximum||reach&&g.max>0)circle(g.host,maximum?d.config.radius:g.max,color);
   if(!pair&&g.reachable&&flags.supplyLines&&z>=12&&on(g.host))line(g.host,g.link.unit,'#af5121','6 6');
   if(flags.links&&!unit)for(const s of g.chosen)if(s!==g.host&&(on(s)||on(g.host)))line(s,g.host,color);
  }
  for(const s of all){
   if(!on(s))continue;
   const a=run.allocations.get(s.id);
   if(!pair&&a.unit&&flags.links&&flags.units&&z>=10)line(s,a.unit,'#4477b8');
   const host=a.row?.host===s;
   const color=pair?(pair.b.chosen.includes(s)?'pair-b':'pair-a'):host&&a.row.reachable?'dark':autoStatus(a)[0];
   entries.push({p:s,color,code:host?a.row.code:'',title:(host?a.row.code+' · '+priorityText(a.row.priority)+' · '+fmt(a.row.n)+'/'+fmt(a.row.size.capacity)+' · ':'')+s.name});
  }
 }
 if(flags.units)for(const u of sources){
  if(!on(u))continue;
  if(z>=10&&maximum)circle(u,d.config.direct,'#8b56a0');
  else if(z>=10&&reach&&!row){
   const radius=chosen.reduce((max,s)=>{const a=run.allocations.get(s.id);return a.unit===u?Math.max(max,a.dist):max},0);
   if(radius)circle(u,radius,'#8b56a0');
  }
  entries.push({p:u,color:'purple',code:'',title:u.name+' · '+u.members.length+' SPPG',isUnit:true});
 }
 entries.sort((a,b)=>Number(!!b.code)-Number(!!a.code));
 const bins=[],cells=new Map(),scale=z<9?(map.getSize().x<550?46:64):geoFocus?36:40;
 for(const e of entries){
  const pt=map.latLngToLayerPoint(pos(e.p)),cx=Math.floor(pt.x/scale),cy=Math.floor(pt.y/scale);
  let bin;
  for(let x=cx-1;x<=cx+1&&!bin;x++)for(let y=cy-1;y<=cy+1&&!bin;y++)
   bin=cells.get(x+','+y)?.find(b=>b.pt.distanceTo(pt)<scale);
  if(!bin){
   bin={pt,items:[]};bins.push(bin);const key=cx+','+cy;
   if(!cells.has(key))cells.set(key,[]);cells.get(key).push(bin);
  }
  bin.items.push(e);
 }
 function marker(p,html,className,size,title,fn,peek){
  const pin=L.marker(p,{alt:title,icon:L.divIcon({className,html,iconSize:size,iconAnchor:size.map(n=>n/2)})}).on('click',fn).addTo(geoLayer);
  return withPeek(pin,peek);
 }
 for(const b of bins){
  const items=b.items,e=items[0],p=pos(e.p);
  const supplyClass=e.color==='gold'&&items.every(t=>t.color==='gold')?' unsupplied':'';
  const peek=()=>e.isUnit?supplyPeek(run.facilities.filter(u=>u.point===e.p)):schoolPeek(e.p);
  if(items.length===1||e.code&&z>=10&&items.every(t=>!t.isUnit&&run.allocations.get(t.p.id).row?.host===e.p)){
   const caption=items.length>1?e.title+' · '+items.length+' SD berdekatan':e.title;
   const txt=e.code?'<b>'+e.code+'</b>':'';
   if(z<9&&!geoFocus&&!e.isUnit){marker(p,'<b>1</b>','geo-bundle'+supplyClass,[27,27],caption,()=>regionalDetail(e.p.id),peek);continue}
   marker(p,'<span class="pin '+e.color+'">'+ico(e.isUnit?'kitchen':e.code?'cluster':'school')+'</span>'+txt+(items.length>1?'<i>'+items.length+'</i>':''),'geo-school'+supplyClass, [24,24],caption,()=>regionalDetail(e.p.id),peek);
   continue;
  }
  const n=items.filter(t=>!t.isUnit).length,u=items.reduce((v,t)=>v+(t.p.members?.length||0),0);
  const title=[...new Set(items.map(t=>t.p.kab))].join(', ')+' · '+(n+' SD · '+u+' SPPG');
  marker(p,'<b>'+fmt(n||u)+'</b>'+(n&&u&&z>=9?'<i>'+u+'</i>':''),'geo-bundle'+supplyClass+(!n?' only-unit':z<9&&n>200?' big-count':''),z<9&&n>200?(mobileMap.matches?[35,35]:[42,42]):mobileMap.matches?[29,29]:[34,34],title,()=>{
   const box=L.latLngBounds(items.map(t=>pos(t.p)));
   if(z>=16||box.getSouthWest().distanceTo(box.getNorthEast())<40){
    openModal('Lokasi berdekatan','Pilih titik',items.map(t=>'<button class="rowbtn" data-item="'+esc(t.p.id)+'">'+esc(t.title)+'</button>').join(''));return;
   }
   map.fitBounds(box,{...fitOptions(),maxZoom:17});
  },()=>binPeek(items));
 }
 if(pair)$('legend').innerHTML='<strong><i class="dot pair-a"></i> '+pair.a.code+' · '+fmt(pair.a.n)+' porsi</strong><strong><i class="dot pair-b"></i> '+pair.b.code+' · '+fmt(pair.b.n)+' porsi</strong><span>Jarak antarpusat '+kmLabel(pair.distance)+'</span><button class="action" id="resetFocus">Tampilkan sekitar ×</button><span>'+esc(pairReason(pair.a,pair.b))+'</span>';
 else {
  const legendHTML=distributionLegend(unitsOnly)+(unitsOnly?'<button class="action" id="exitUnits">Semua titik ×</button>':geoFocus?'<button class="action" id="resetFocus">Tampilkan sekitar ×</button>':'');
  if($('legend').innerHTML!==legendHTML)$('legend').innerHTML=legendHTML;
 }
 if($('exitUnits'))$('exitUnits').onclick=()=>$('clusterTab').click();
 if($('resetFocus'))$('resetFocus').onclick=()=>{
  const previous=serviceReturn;geoFocus='';geoPair=null;serviceReturn=null;
  if(previous)map.setView(previous.center,previous.zoom,{animate:false});
  regionalPaint();
 };
 if(pair){
  const {a,b,distance}=pair;
  $('pairCard').innerHTML='<div><b>'+esc(a.code)+' × '+esc(b.code)+'</b> · '+kmLabel(distance)+'<button id="exitPair" aria-label="Tutup perbandingan">'+ico('close')+'</button></div><p><b style="color:#007853">'+esc(a.code)+' · '+fmt(a.n)+'</b> &nbsp; <b style="color:#ac5620">'+esc(b.code)+' · '+fmt(b.n)+'</b> porsi</p><p>'+esc(pairReason(a,b))+'</p><button id="backAudit" class="action">'+ico('back')+' Daftar irisan</button>';
  $('exitPair').onclick=()=>$('resetFocus').click();
  $('backAudit').onclick=()=>{$('resetFocus').click();serviceAudit()};
 }
 $('layerMenu').innerHTML=roadMenu()+Object.entries({schools:'SD dan pusat klaster',units:'SPPG / acuan desa',links:'Garis layanan (lurus)',supplyLines:'Garis ke SPPG pemasok saat diperbesar'}).map(([k,v])=>'<label><input type="checkbox" data-layer="'+k+'" '+(flags[k]?'checked':'')+'>'+v+'</label>').join('')+
 '<div class="radius-picker"><b>Lingkaran layanan</b>'+Object.entries({focus:'Hanya saat fokus',served:'Sampai SD terjauh',max:'Radius maksimum',none:'Sembunyikan'}).map(([key,label])=>'<label><input type="radio" name="geoRadius" value="'+key+'" '+(geoRadius===key?'checked':'')+'>'+label+'</label>').join('')+'</div>';
 $('layerMenu').insertAdjacentHTML('beforeend','<button class="action" id="auditButton">Periksa irisan layanan '+ico('open')+'</button>');
 $('auditButton').onclick=()=>serviceAudit();
 $('layerMenu').querySelectorAll('[name=geoRadius]').forEach(input=>input.onchange=()=>{geoRadius=input.value;regionalPaint()});
}
function regionalExport(result){
 const rows=d.schools.map(s=>{
  const a=result.allocations.get(s.id),r=a.row,u=r?.link?.unit||a.provider||a.unit;
  return [s.kab,s.district,s.id,s.name,s.lat,s.lon,s.students,recordBasis(s),autoStatus(a)[1],r?.code,r?.host.name,r?.host.lat,r?.host.lon,a.dist===0&&r&&r.host!==s?'Koordinat sama':a.dist?.toFixed(3),u?.name,u?.kab,u?.kec,u?.lat,u?.lon,u?(u.proxy?'Acuan desa SPPG':'SPPG lapangan'):'',r?.link?.dist.toFixed(3),r?.size.capacity,r?.n,r?.size.spare,d.config.spacing,r?.nearest?.host.name,r?.nearest?.distance.toFixed(3),r?.max===0&&r.chosen.length>1?'Koordinat sama':r?.max.toFixed(3),s.statusPending?'Perlu konfirmasi':'',s.samePoint?.join(' | '),s.url,recordUrl(s),recordPeriod(s),s.estimated?'':s.students,s.estimated?s.students:'',...priorityValues(r)];
 });
 csv('Alokasi-SD-NTT.csv',[['Kabupaten','Kecamatan','NPSN','SD','Lintang','Bujur','Murid','Dasar jumlah','Alokasi','Klaster','Pusat','Lat pusat','Lon pusat','Jarak layanan km','SPPG pemasok atau langsung','Kab pemasok','Kec pemasok','Lat acuan','Lon acuan','Lokasi','Jarak pasok km','Kapasitas klaster','Murid klaster','Sisa kapasitas klaster','Target jarak antarpusat km','Pusat lain terdekat di bawah target','Jarak antarpusat km','Jarak SD terjauh km','Status operasional perlu dicek','NPSN dengan koordinat sama','Referensi','Sumber jumlah murid','Periode murid','Jumlah tercatat','Estimasi bila kosong',...priorityColumns],...rows]);
}
function regionalAnalysis(){
 const list=geoRows.selected;
 const demand=list.reduce((v,r)=>v+r.n,0);
 const gaps=list.filter(r=>!r.link),missing=gaps.reduce((v,r)=>v+r.n,0);
 const area=geoKec||geoKab||'Nusa Tenggara Timur';
 const sizes='<div class="size-card"><span>'+ico('cluster')+'Usulan satelit</span><b>'+fmt(list.length)+'</b><small>Maks. 600 porsi per dapur</small></div>'+
 '<div class="size-card"><span>'+ico('meals')+'Porsi per hari</span><b>'+fmt(demand)+'</b><small>Kebutuhan seluruh klaster</small></div>'+
 '<button class="size-card" id="centralList"><span>'+ico('central')+'SPPG pemasok</span><b>'+fmt(geoRows.centrals.length)+'</b><small>'+fmt(productionCap(d.config))+' porsi per SPPG</small></button>';
 const summary=run.spacing.target?'<p>Pasangan pusat di NTT dengan jarak di bawah '+kmLabel(run.spacing.target)+' berubah dari '+fmt(run.spacing.before)+' menjadi '+fmt(run.spacing.pairs.length)+'. Radius maksimum masih bisa beririsan.</p>':'';
 $('analysisPage').innerHTML='<div class="size-grid">'+sizes+'</div>'+supplyControls('analysisSupply')+
 '<section class="panel supply-review"><div><h2>Cakupan layanan</h2><p>'+fmt(geoRows.direct.length)+' SD dilayani langsung · '+fmt(geoRows.satellite.length)+' SD dalam klaster'+(run.excluded.some(regionMatch)?' · '+fmt(run.excluded.filter(regionMatch).length)+' SD di luar alokasi':'')+'</p></div>'+
 '<div class="supply-gap"><div><strong>'+(gaps.length?fmt(gaps.length)+' klaster tanpa pemasok':'Semua klaster mendapat pemasok')+'</strong><p>'+fmt(missing)+' porsi per hari belum teralokasi</p></div>'+
 '<button class="primary" id="remoteReview">'+ico('roads')+'Kajian 3T</button>'+
 '</div>'+
 '<details><summary>Metode dan batas penggunaan</summary>'+summary+priorityMethod()+
 '<p>Ringkasan mencakup semua klaster yang melayani wilayah pilihan, termasuk anggota lintas wilayah. Jumlah SD hanya untuk wilayah pilihan. Setiap murid dihitung satu porsi. Status penerimaan MBG aktual belum diperiksa.</p>'+
 '<p>Produksi langsung dan pasokan satelit berbagi kapasitas. Layanan langsung diprioritaskan.</p>'+
 '<p>Pusat satelit dipilih dari SD anggota berdasarkan jarak rata-rata berbobot murid ditambah 20% jarak terjauh. Penggabungan dibatasi radius dan 600 porsi. SD di atas 600 murid tanpa layanan langsung perlu kajian tersendiri. Jarak garis lurus belum memperhitungkan kondisi jalan.</p></details></section>'+
 '<section class="sheet panel"><div class="sheet-head"><h2>Prioritas dapur satelit</h2><button class="smallbtn" id="sizeExport"></button><button class="smallbtn" id="centralExport">'+ico('download')+'SPPG</button><button class="smallbtn" id="geoExport">'+ico('download')+'SD se-NTT</button></div>'+
 '<div class="priority-select"><input id="analysisFind" type="search" aria-label="Cari kode, SD, kecamatan atau NPSN" placeholder="Kode, sekolah, atau NPSN"><label for="priorityFilter" hidden>Prioritas</label><select id="priorityFilter"><option value="">Semua tingkat</option><option value="gap">Tanpa pemasok ('+gaps.length+')</option>'+Object.entries(priorityLabels).map(([k,name])=>'<option value="'+k+'">'+name+' ('+list.filter(r=>r.priority.level===k).length+')</option>').join('')+'</select><small><span id="sizeHeading"></span> · <span id="supplyCount"></span></small><button id="mapAnalysis" class="smallbtn">Lihat di peta</button></div><div class="analysis-labels" aria-hidden="true"><span>Prioritas</span><span>Pusat satelit</span><span>Kapasitas</span><span>SPPG pemasok</span></div><div id="geoCards"></div></section>';
 bindSupply('analysisSupply');
 $('remoteReview').onclick=openRemote;
 $('centralList').onclick=()=>openCentrals();
 $('centralExport').onclick=()=>centralCSV(geoRows.centrals);
 $('centralExport').disabled=!geoRows.centrals.length;
 let limit=60;
 $('analysisFind').value=analysisQuery;
 $('analysisFind').oninput=e=>{analysisQuery=e.target.value;limit=60;cards()};
 $('priorityFilter').value=priorityFilter;
 $('priorityFilter').onchange=e=>{priorityFilter=e.target.value;limit=60;cards()};
 function cards(){
  const q=analysisQuery.trim().toLowerCase();
  const shown=list.filter(r=>(!priorityFilter||r.priority.level===priorityFilter||(priorityFilter==='gap'&&!r.link))&&
   (!q||(/^k\d+$/.test(q)?r.code.toLowerCase()===q:[r.code,r.link?.unit.code,r.link?.unit.name,...r.chosen.flatMap(s=>[s.name,s.id,s.district,s.kab])].join(' ').toLowerCase().includes(q))));
  $('mapAnalysis').disabled=!shown.length;
  $('mapAnalysis').innerHTML=ico('map')+'Lihat di peta';
  $('mapAnalysis').onclick=()=>viewResults(priorityLabels[priorityFilter]||(priorityFilter==='gap'?'Tanpa pemasok':'Analisis lokasi'),shown.map(clusterItem));
  $('sizeHeading').textContent=fmt(shown.length)+' klaster';
  $('supplyCount').textContent=fmt(shown.reduce((v,r)=>v+r.n,0))+' porsi/hari';
  $('sizeExport').innerHTML=ico('download')+'Satelit';
  $('geoCards').hidden=false;
  $('sizeExport').disabled=!shown.length;
  $('sizeExport').onclick=()=>csv('Dapur-satelit-'+(priorityFilter||'semua')+'.csv',[
   ['Klaster','NPSN pusat','Pusat','Kabupaten/kota','Kecamatan','Lintang','Bujur','Kapasitas porsi per hari','Jumlah SD','Total murid','Sisa kapasitas','Mengandung estimasi','Pasokan','NPSN anggota','Kode SPPG pemasok','Jarak pasok km','Produksi SPPG','Sisa produksi SPPG','Jarak ke acuan SPPG km',...priorityColumns],
   ...shown.map(r=>[r.code,r.host.id,r.host.name,r.host.kab,r.host.district,r.host.lat,r.host.lon,r.size.capacity,r.chosen.length,r.n,r.size.spare,r.estimated?'Ya':'Tidak',supplyText(r),r.chosen.map(s=>s.id).join(' | '),r.link?.unit.code,r.link?.dist.toFixed(3),r.link?.unit.n,r.link?.unit.spare,r.nearestSPPG?.dist.toFixed(3),...priorityValues(r)])
  ]);
  $('geoCards').innerHTML=shown.slice(0,limit).map(r=>'<article class="cluster-row"><div class="priority-summary"><button type="button" class="score-button" data-item="'+r.host.id+'">'+priorityBadge(r.priority)+'<small>'+(r.priority.rank?'#'+fmt(r.priority.rank)+' NTT':'Lihat alasan')+' '+ico('open')+'</small></button></div><div><button class="action" data-zoom="'+esc(r.host.id)+'">'+r.code+' · '+esc(r.host.name)+' '+ico('open')+'</button><p>'+esc(r.host.district+', '+r.host.kab)+'</p></div><div><b>'+fmt(r.n)+' / '+fmt(r.size.capacity)+' porsi'+(r.estimated?' (est.)':'')+'</b><p>'+r.chosen.length+' SD · '+(r.max===0&&r.chosen.length>1?'Koordinat sama':'terjauh '+kmLabel(r.max))+'</p></div><div>'+(r.link?'<button class="action" data-item="'+r.link.unit.id+'">'+esc(r.link.unit.code+' · '+r.link.unit.place)+' '+ico('open')+'</button><p>'+esc(r.link.unit.kec)+' · '+kmLabel(r.link.dist)+'</p>':'<strong class="missing-label">Tanpa pemasok</strong><p>'+esc(r.supplyReason)+'</p>')+'</div></article>').join('')+(shown.length>limit?'<button class="action" id="geoMore">Tampilkan lagi</button>':'');
  if(!shown.length)$('geoCards').innerHTML='<p class="details">Tidak ada klaster yang sesuai. Ubah filter prioritas.</p>';
  if($('geoMore'))$('geoMore').onclick=()=>{limit+=60;cards()};
 }
 cards();$('geoExport').onclick=()=>regionalExport(run);
}
