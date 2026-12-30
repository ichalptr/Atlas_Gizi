const ico=key=>'<svg class="icon icon-'+key+'" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#atlas-icon-'+key+'"/></svg>';
function addMapZoom(map,position){
 L.control.zoom({position,zoomInText:ico('plus'),zoomOutText:ico('minus'),zoomInTitle:'Perbesar peta',zoomOutTitle:'Perkecil peta'}).addTo(map);
}
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n).toLocaleString('id-ID'),rp=n=>'Rp'+fmt(Math.round(n));
const sourceBgn=a=>'https://www.bgn.go.id/operasional-sppg?search='+encodeURIComponent(a.toUpperCase());
const link=(url,label)=>'<a class="source-link" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label)+' '+ico('external')+'</a>';
const $dlg=$('dlg');
function metric(icon,value,label,color){return '<div class="metric"><div class="spot '+color+'">'+ico(icon)+'</div><div><b>'+esc(value)+'</b><small>'+esc(label)+'</small></div></div>'}
function openModal(kicker,title,body){
 hidePeek();closeMenus();
 $('modal').innerHTML='<div class="modal-body"><div class="modal-head"><div><small>'+esc(kicker)+'</small><h2 id="modalTitle">'+esc(title)+'</h2></div><button class="close" aria-label="Tutup" data-close>'+ico('close')+'</button></div>'+body+'</div>';
 $dlg.setAttribute('aria-labelledby','modalTitle');if(!$dlg.open)$dlg.showModal();$dlg.scrollTop=0;
}
const fields=arr=>'<div class="fieldlist">'+arr.map(([a,b])=>'<div><small>'+esc(a)+'</small><b>'+esc(b)+'</b></div>').join('')+'</div>';
function input(name,label,value,opts=''){return '<label class="fld">'+esc(label)+'<input name="'+name+'" value="'+esc(value??'')+'" '+opts+'></label>'}
function csv(name,rows){const val=x=>{let t=String(x??'');if(typeof x==='string'&&/^[-=+@\t\r]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"'};const text='\ufeff'+rows.map(row=>row.map(val).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const regionalSource='https://services-ap1.arcgis.com/wYEzTTDGwSuQQW1R/ArcGIS/rest/services/DEWI_BAHARI_ADM_Batas_Administrasi_Desa_NTT/FeatureServer/0';
function shortUnit(u){return u.name.replace('SPPG Kupang Kupang Timur ','SPPG ')}
const kmLabel=n=>fmt(+n.toFixed(2))+' km';
function autoStatus(a){
 if(a.type==='direct')return ['green',a.provider?.proposed?'Langsung · SPPG usulan':'Langsung dari SPPG'];
 if(a.type==='excluded')return ['gray',a.reason];
 return a.row.reachable?['green','Layanan satelit']:['gold','Pasokan belum tersedia'];
}
function autoDestination(a){
 return a.type==='direct'?(a.provider||a.unit).name:a.type==='excluded'?a.reason:a.row.code+' · '+a.row.host.name;
}
function supplyText(r){
 return r.link?r.link.unit.name+' · '+(r.link.dist===0?'titik acuan sama':kmLabel(r.link.dist)):(r.supplyReason||'Belum ada SPPG pemasok');
}

let page='map',tab='clusters',d,run,map;
const flags={roads:true,trails:true,schools:true,units:true,links:true,supplyLines:false};
const titles={map:'Peta distribusi',province:'Ikhtisar NTT',analysis:'Analisis lokasi',budget:'Anggaran pembangunan',sources:'Sumber data'};
function go(next,push=true){
 hidePeek();if(resultMap)clearResults(true);
 page=next;studioPage(next,push);
 const regional=page==='map'||page==='analysis'||page==='budget';
 for(const p of Object.keys(titles))$(p+'Page').hidden=p!==page;
 $('bar').hidden=$('autoBar').hidden=!regional;
 $('layerMenu').hidden=true;
 $('pageTitle').textContent=titles[page];
 document.querySelectorAll('.nav').forEach(b=>{
  b.classList.toggle('active',b.dataset.page===page);
  b.setAttribute('aria-current',b.dataset.page===page?'page':'false');
 });
 $('topAction').innerHTML=page==='map'?ico('chart')+'Analisis lokasi':ico('map')+'Peta distribusi';
 if(regional){
  renderRegional();
  if(!push&&next==='map')openFinalMap();
 }
 else if(page==='province'){
  $('subtitle').textContent='';
  renderProvince();provinceNeeds();
 }else{
  $('subtitle').textContent='';
  renderSources();qualityActions();
 }
 window.scrollTo(0,0);
}
function renderSources(){
 const estimate=d.config.estimate,students=d.schools;
 const missing=students.filter(s=>s.estimated).length;
 const manual=students.filter(s=>s.manual).length;
 const recorded=students.length-missing-manual;
 const box=(icon,title,provider,desc,links)=>`<details class="source-row">
  <summary><span class="title-icon">${ico(icon)}</span><b>${title}</b><span class="provider">${provider}</span>${ico('chev')}</summary>
  <div class="source-body"><p>${desc}</p><div>${links}</div></div></details>`;
 $('sourcesPage').innerHTML=`<section class="sheet panel source-list">
  <div class="sheet-head"><h2>Referensi dan metode</h2>
    <button class="smallbtn" id="dlEnrollment">${ico('download')}Murid SD</button>
    <button class="smallbtn" id="dlUnits">${ico('download')}SPPG</button>
  </div>`+
  box('people','Jumlah murid SD di NTT','Kemendikdasmen',fmt(recorded)+' dari '+fmt(students.length)+' SD terpetakan memiliki data jumlah murid dari Kemendikdasmen. '+(manual?fmt(manual)+' SD memakai data survei. ':'')+(missing?fmt(missing)+' SD memakai estimasi '+fmt(estimate)+' murid per sekolah. ':'')+'Data diambil pada 14 Desember 2026. CSV memisahkan data tercatat dan estimasi, beserta periode dan tautan sumber per NPSN.', link('https://sekolah.data.kemendikdasmen.go.id/','Sekolah Kita'))+
 box('map','Cakupan sekolah di peta','API Sekolah Indonesia','Data awal berasal dari 5.019 SD di API. Pemeriksaan awal menyisihkan 77 entri dengan koordinat bermasalah, mengecualikan satu NPSN merger, dan mengutamakan 38 profil sekolah yang telah dicocokkan berdasarkan NPSN. Cakupan ini berbeda dari rekap SD sederajat.',link('https://github.com/wanrabbae/api-sekolah-indonesia','API Sekolah Indonesia')+link(regionalSource,'Acuan desa NTT'))+
 box('school','Status sekolah','Kemendikdasmen','Per '+esc(DB.verification.date)+', '+fmt(DB.verification.active)+' dari '+fmt(DB.verification.checked)+' NPSN berstatus aktif di ODS. Sebanyak '+fmt(DB.verification.excluded)+' NPSN tidak aktif dikeluarkan sebelum menghitung layanan.',link('/verifikasi-sd-ntt.csv','Hasil verifikasi NPSN (CSV)'))+
 box('school','Pemeriksaan NPSN dan lokasi','Profil sekolah','Sebanyak '+DB.network.checked+' profil diperiksa pada 14 Desember 2026 karena koordinat berimpit atau data murid belum cocok. Koordinat '+DB.network.schools.filter(s=>s.revised).length+' sekolah diperbarui. Tersisa '+DB.network.shared+' titik bersama yang perlu dikonfirmasi. Dalam pemeriksaan awal, '+DB.network.removed.length+' entri merger atau ganda disisihkan.',DB.network.removed.map(x=>link(x.url,x.id+' · '+x.status)).join(' '))+
 box('kitchen','Lokasi SPPG di provinsi','Direktori BGN · Acuan desa','Alamat BGN dicocokkan berdasarkan kabupaten, kecamatan dan desa. Sebanyak 266 alamat cocok dengan 222 titik tengah desa. Bolonga dan Watubaing tetap tercatat tanpa koordinat. Perkiraan dapat memengaruhi jarak dan kelayakan layanan.',link(provinceBGN,'Direktori BGN'))+
 box('roads','Kajian SPPG Terpencil','BGN · SK 31679/2026','Bab 4 mengatur layanan kurang dari 1.000 penerima dan pengantaran maksimal 30 menit. Kajian 3T hanya menghitung SD, dengan waktu perjalanan simulasi. Status wilayah, penerima lain, lokasi dan kelayakan fasilitas perlu validasi Satgas serta BGN.',link(remoteSource+'#page=36','Pedoman wilayah terpencil')+link(remoteSource+'#page=25','Kebutuhan relawan'))+
 box('relief','Relief wilayah','Mapzen','Elevasi Mapzen Terrain Tiles melalui AWS Open Data. Sumber mencakup SRTM, GMTED2010, ETOPO1 dan data NOAA. Relief hanya digunakan untuk tampilan peta.',link('https://registry.opendata.aws/terrain-tiles/','Mapzen')+link('https://github.com/tilezen/joerd/blob/master/docs/attribution.md','Atribusi'))+
 box('roads','Jaringan jalan NTT · luring','OpenStreetMap · Geofabrik','Ruas jalan, trek, jalan setapak dan aliran air dari ekstrak Nusa Tenggara tanggal '+esc(DB.roads.timestamp.slice(0,10))+'. Data © kontributor OpenStreetMap melalui Geofabrik, disaring mengikuti batas NTT dengan sedikit penyangga di tepi. Sebagian jalan dan batasan kendaraan belum tercatat. Garis pasok dan radius tetap menggunakan jarak lurus.',link('https://www.openstreetmap.org/copyright','OpenStreetMap')+link(DB.roads.license,'Lisensi ODbL 1.0')+link('https://download.geofabrik.de/asia/indonesia/nusa-tenggara.html','Geofabrik'))+
 box('globe','Rekap wilayah NTT','BGN · Pendidikan · geoBoundaries','Ikhtisar memuat jumlah SD/SMP sederajat dan alamat unit SPPG di 22 kabupaten/kota per 14 Desember 2026. Batas peta 2020 dari BPS, WFP, dan OCHA ROAP melalui geoBoundaries, dengan lisensi CC BY 3.0 IGO.',link(provinceSchool,'Rekap pendidikan NTT')+link(provinceBGN,'Direktori SPPG NTT')+link('https://www.geoboundaries.org/api/current/gbOpen/IDN/ADM2/','Metadata batas wilayah'))+'</section>';

 $('dlUnits').onclick=provinceCSV;
 $('dlEnrollment').onclick=()=>enrollmentCSV(students,estimate);
}
