const remoteSource='https://cdn-web.bgn.go.id/juknis/01KGCYQMYQYJZCPWC5AC9PFHRX.pdf';
const remoteDuration=seconds=>seconds<60?seconds+' dtk':Math.floor(seconds/60)+' mnt'+(seconds%60?' '+seconds%60+' dtk':'');
const remoteMinutes=t=>t===0?'Di lokasi':remoteDuration(Math.ceil(t*60));
const remoteSlack=t=>remoteDuration(remoteLimits.minutes*60-Math.ceil(t*60));
const remoteLate=t=>t+remoteLimits.reserve>remoteLimits.minutes;
const remoteNames={local:'Layanan bersama',reuse:'Uji SPPG aktif',check:'Perlu survei'};
let remoteCache;
async function openRemote(){
 const scope=geoKec||geoKab||'NTT',plan=run,key=geoKab+'|'+geoKec;
 if(remoteCache?.plan===plan&&remoteCache.key===key)return showRemote(remoteCache);
 const schools=geoRows.schools.filter(s=>{
  const a=plan.allocations.get(s.id);
  return a.row?!a.row.link:a.type==='excluded'&&s.students>SATELLITE_MAX&&!(s.kind==='Swasta'&&s.resources==='high')&&!s.statusPending;
 });
 openModal('Analisis lokasi · '+scope,'Kajian 3T',schools.length?
  '<p class="details" role="status">Menelusuri jalan untuk '+fmt(schools.length)+' SD…</p><progress id="remoteProgress" max="100"></progress>':
  '<p>Tidak ada SD tanpa pasokan yang perlu dikaji dalam simulasi wilayah ini.</p>');
 if(!schools.length)return;
 const bar=$('remoteProgress');
 try{
  await new Promise(resolve=>setTimeout(resolve,30));
  if(!$dlg.open||!bar.isConnected)return;
  let next=0;
  const results=await remoteReview(schools,plan.facilities.filter(u=>!u.proposed),getRoads(),async (i,total)=>{
   if(performance.now()>=next){
    bar.value=100*i/total;
    await new Promise(resolve=>setTimeout(resolve,5));
    next=performance.now()+45;
   }
   return $dlg.open&&bar.isConnected&&plan===run;
  });
  if(!results||!bar.isConnected||!$dlg.open||plan!==run)return;
  remoteCache={plan,key,scope,schools,...results};
  showRemote(remoteCache);
 }catch(error){
  console.error(error);
  if(bar.isConnected&&$dlg.open)openModal('Analisis lokasi','Kajian 3T','<p>Rute belum dapat dihitung. Periksa data jalan lalu coba lagi.</p>');
 }
}
function remoteCSV(data){
 const rows=[];
 for(const key of ['reuse','local','check'])for(const h of data[key]){
  for(const {s,time} of h.items||[{s:h.s}]){
   rows.push([remoteNames[key],h.code,h.host?.name,h.host?.id,h.host?.proxy?'Acuan desa':h.host?'Titik SD atau SPPG':'',
    s.id,s.name,s.district,s.kab,s.students,s.estimated?'Estimasi':'',data.plan.allocations.get(s.id).row?.code,
    time==null?'':time.toFixed(2),h.n,h.crew,h.reason||'Validasi lapangan',remoteLimits.roadKmh,remoteLimits.walkKmh,remoteLimits.accessM,
    'Simulasi SD saja. Cek semua penerima dan status wilayah.',remoteSource+'#page=36',
    data.reserve,data.target,time==null?'':Math.ceil(time*60),time==null?'':remoteLimits.minutes*60-Math.ceil(time*60),
    time==null?'':remoteLate(time)?'Melebihi batas':'Dalam batas']);
  }
 }
 csv('Kajian-3T-NTT.csv',[['Simulasi','Kode','Acuan','ID acuan','Lokasi','NPSN','SD','Kecamatan','Kabupaten','Murid SD','Dasar estimasi','Klaster awal',
  'Estimasi menit sekali jalan','Murid SD per titik (ulangan)','Acuan relawan per titik (ulangan)','Tindak lanjut','Asumsi km/jam','Akses km/jam','Batas akses m','Batas kajian','Pedoman',
  'Cadangan rencana (menit)','Target maksimal (menit)','Estimasi perjalanan (detik)','Sisa hingga batas (detik)','Uji tambahan '+remoteLimits.reserve+' menit'],...rows]);
}
function showRemote(data,selected='local',expanded=null){
 const {schools,scope}=data;
 const count=h=>h.items?.length||1;
 const total=schools.reduce((n,s)=>n+s.students,0);
 const sum=key=>data[key].reduce((v,h)=>v+count(h),0);
 if(!data[selected].length)selected=data.local.length?'local':data.reuse.length?'reuse':'check';
 const rows=data[selected],isLocal=selected==='local',survey=selected==='check';
 const category=survey?'SD untuk diverifikasi':isLocal?'titik bersama':'SPPG dengan sisa kapasitas';
 const label=fmt(rows.length)+' '+category;
 const road=remoteLimits;
 openModal('Simulasi SD · '+scope,'Kajian 3T',
  `<div class="remote">
  <div class="remote-summary"><div><b>${fmt(schools.length)} SD tanpa pasokan</b><small>${fmt(total)} murid · Alokasi awal Atlas</small></div>
  <button id="remoteExport" class="smallbtn">${ico('download')}CSV</button></div>
  <div class="remote-delay">
   <div class="remote-summary"><b>Cadangan waktu</b>
    <div role="group" aria-label="Cadangan waktu">${[...data.scenarios.keys()].map(n=>`<button data-reserve="${n}" aria-pressed="${data.reserve===n}">${n} mnt</button>`).join('')}</div>
   </div>
   <small aria-live="polite" class="${data.exposed?'is-late':''}">Target ≤${data.target} menit · ${sum('local')+sum('reuse')?'Jika perjalanan bertambah '+road.reserve+' menit, '+fmt(data.exposed)+' dari '+fmt(sum('local')+sum('reuse'))+' SD melewati batas.':'Belum ada rute untuk diuji.'}</small>
  </div>
  <div class="remote-switch">${['reuse','local','check'].map(k=>`<button data-remote="${k}" aria-pressed="${selected===k}" ${data[k].length?'':'disabled'}><strong>${fmt(sum(k))} SD</strong>${remoteNames[k]}</button>`).join('')}</div>
  <details class="remote-method"><summary>Acuan BGN · ≤${road.minutes} menit · &lt;1.000 penerima</summary>
   <p>Atlas menyisihkan ${road.reserve} menit secara default untuk hambatan perjalanan. Ini asumsi perencanaan. Mengubah cadangan menghitung ulang titik dan anggota. Uji keterlambatan selalu menambah ${road.reserve} menit pada tiap perjalanan yang dialokasikan. SD yang perlu survei tidak ikut diuji.</p>
   <p>Jika perkiraan tiba melampaui batas, koordinasikan dengan penanggung jawab SPPG dan sekolah untuk menilai rute atau layanan pengganti sesuai SOP. Atlas tidak memantau pengiriman secara langsung.</p>
   <p>SPPG Terpencil dapat memakai fasilitas sekolah, renovasi atau bangunan baru. Periksa dahulu dapur yang tersedia. Status wilayah dan titik wajib dikonfirmasi dengan Satgas serta BGN.</p>
   <p>Atlas menguji sisa kapasitas SPPG lebih dulu, lalu mencari sekolah di pulau yang sama yang dapat menjangkau paling banyak SD. Perhitungan diulang per wilayah pilihan. Jangan menjumlahkan hasil wilayah yang berbeda.</p>
   <p>Setiap rute dihitung terpisah dari titik layanan ke satu SD. Atlas mengasumsikan ${road.roadKmh} km/jam di jalan OSM dan ${road.walkKmh} km/jam pada akses lurus hingga ${road.accessM} m di tiap ujung. Periksa posisi SPPG, cuaca, penyeberangan, larangan belok dan waktu aktual. Rute keliling beberapa SD belum dihitung.</p>
   <p>Hitung juga penerima di luar SD sebelum menilai batas 999 orang dan kebutuhan relawan. Cek air, listrik, sanitasi dan enam ruang utama. Usulan ini tidak menambah anggaran atau mengubah batas 600 porsi per satelit.</p>
   ${link(remoteSource+'#page=36','SK BGN 31679/2026 §4.1–4.3')} ${link(remoteSource+'#page=25','Tabel relawan')}
  </details>
  <div class="remote-summary"><b>${label}</b><button id="remoteMap" class="action">${ico('map')} Peta</button></div>
  <small>${survey?'Cek akses atau data sekolah sebelum mengusulkan fasilitas.':isLocal?'Cek fasilitas yang ada dan jumlah penerima di luar SD. Waktu dihitung per tujuan.':'Uji layanan langsung dari titik acuan. Konfirmasi kapasitas dan alamat.'}</small>
  <div id="remoteList"></div></div>`);
 const back=()=>showRemote(data,selected);
 for(const b of $('modal').querySelectorAll('[data-reserve]'))b.onclick=()=>{
  const reserve=Number(b.dataset.reserve);
  if(reserve===data.reserve)return;
  remoteCache={...data,...data.scenarios.get(reserve)};
  showRemote(remoteCache,selected);
  $('modal').querySelector('[data-reserve][aria-pressed=true]').focus({preventScroll:true});
 };
 $('remoteExport').onclick=()=>remoteCSV(data);
 for(const b of $('modal').querySelectorAll('[data-remote]'))b.onclick=()=>showRemote(data,b.dataset.remote);
 function summary(h){
  if(survey)return h.reason+' · '+fmt(h.s.students)+' murid';
  const max=Math.max(...h.items.map(x=>x.time));
  return h.items.length+' SD · '+fmt(h.n)+' murid · Terjauh '+remoteMinutes(max);
 }
 const title=h=>survey?h.s.name:h.code+' · '+h.host.name;
 const info=h=>survey?h.s:h.host;
 const item=(h,i)=>({point:info(h),label:title(h),meta:summary(h),tone:survey?'check':'fund',icon:survey?'school':isLocal?'cluster':'kitchen',
  peek:()=>pointSummary(remoteNames[selected],title(h),info(h).district||info(h).kec,[['Kajian',summary(h)]]),
  open:()=>survey?regionalDetail(h.s.id):showRemote(data,selected,i)});
 function present(label,items,restore,lines){
  if(page==='map'){clearResults(true);go('analysis')}
  viewResults(label,items,restore,lines);
 }
 $('remoteMap').onclick=()=>present('Kajian 3T · '+remoteNames[selected],rows.map(item),back);
 function route(h,i){
  const lines=remoteLines(h,getRoads());
  const points=[{...item(h,i),tone:'remote-origin'},...h.items.filter(x=>x.s!==h.host).map(({s,time})=>({
   point:s,label:s.name,icon:'school',tone:'pr-low',meta:remoteMinutes(time)+' · '+fmt(s.students)+' murid',
   peek:()=>pointSummary('Estimasi dari '+h.code,s.name,s.district,[['Waktu',remoteMinutes(time)],['Sisa ke batas',remoteSlack(time)],['Murid',fmt(s.students)]],remoteLate(time)?'gold':'blue'),
   open:()=>regionalDetail(s.id)
  }))];
  present(h.code+' · Rute estimasi',points,()=>showRemote(data,selected,i),lines);
 }
 $('remoteList').innerHTML=rows.map((h,i)=>{
  const p=info(h);
  const place=esc((p.district||p.kec)+' · '+p.kab);
  const header=`<b>${esc(title(h))}</b><small>${place}</small><span>${esc(summary(h))}</span>`;
  if(survey)return `<button class="remote-site" data-item="${esc(p.id)}">${header}</button>`;
  const atRisk=h.items.some(x=>remoteLate(x.time));
  return `<details class="remote-site" ${i===expanded?'open':''}><summary>${header}${atRisk?'<small class="is-late">Cadangan kurang dari '+road.reserve+' menit</small>':''}</summary>
   <div class="remote-summary"><small>${isLocal?'Acuan awal · '+h.crew+' relawan<br>Maks. '+fmt(remoteLimits.people-h.n)+' penerima lain':'Sisa awal '+fmt(p.spare)+' porsi'+(p.proxy?' · Acuan desa':'')}</small>
    <button class="smallbtn" data-route="${i}">${ico('roads')}Lihat rute</button></div>
   <div class="remote-member"><small>SD</small><small>Murid</small><small>Estimasi</small></div>
   ${h.items.map(({s,time})=>`<div class="remote-member"><span>${esc(s.name)}</span><span>${fmt(s.students)}</span><span>${remoteMinutes(time)}${remoteLate(time)?'<small class="is-late">Sisa '+remoteSlack(time)+'</small>':''}</span></div>`).join('')}
  </details>`;
 }).join('');
 for(const b of $('remoteList').querySelectorAll('[data-route]'))b.onclick=()=>route(rows[b.dataset.route],+b.dataset.route);
 if(expanded!=null)$('remoteList').children[expanded]?.scrollIntoView({block:'center'});
}
