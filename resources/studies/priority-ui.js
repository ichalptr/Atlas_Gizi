const priorityKey='atlas-ntt-weights-v2';
let weights=weightPresets.Seimbang.slice(),priorityFilter='';
try{
 const stored=JSON.parse(planStorage.getItem(priorityKey));
 if(validWeights(stored))weights=stored;
}catch{}
const pointsFmt=n=>n.toLocaleString('id-ID',{maximumFractionDigits:2});
const profileName=w=>Object.keys(weightPresets).find(k=>weightPresets[k].every((v,i)=>v===w[i]))||'Kustom';
function priorityBadge(p){
 return '<span class="prio-badge pr-'+p.level+'">'+priorityLabels[p.level]+(p.rank?' · '+pointsFmt(p.score):'')+'</span>';
}
function priorityText(p){
 return p.rank?'#'+fmt(p.rank)+' NTT · '+priorityLabels[p.level]+' · '+pointsFmt(p.score):priorityLabels.check;
}
function priorityInfo(r){
 const p=r.priority;
 const head='<div class="priority-info">'+priorityBadge(p);
 if(!p.rank)return head+'<p>'+esc(p.reasons.join(' · '))+'. Klaster tetap terlihat di peta dan belum diberi peringkat.</p></div>';
 const shares=weightShare(weights);
 const values=[fmt(p.values[0])+' murid',fmt(p.values[1])+' SD',kmLabel(p.values[2])];
 return head+'<b>Peringkat '+fmt(p.rank)+' di NTT</b><p>Kontribusi skor · '+profileName(weights)+'</p>'+
 indicators.map((name,i)=>'<div class="point-line"><div>'+name+'<small>'+values[i]+' · persentil '+pointsFmt(p.percentiles[i])+' × '+pointsFmt(100*shares[i])+'%</small></div><b>'+pointsFmt(p.points[i])+' poin</b></div>').join('')+'</div>';
}
function openWeights(){
 const rows=workspace.network?networkPriorityRows():run.selected;
 const base=priorityBase(rows);
 const local=new Set(workspace.network?rows.filter(regionMatch):geoRows.selected);
 const formFields=indicators.map((label,i)=>
  '<label class="weight-line"><span>'+label+'<output id="share'+i+'"></output></span>'+
  '<input type="range" min="0" max="100" step="1" name="weight'+i+'" aria-label="'+label+'"></label>').join('');
 openModal('Prioritas pembangunan · NTT','Bobot prioritas',
  '<form id="weightForm"><div class="weight-presets">'+Object.keys(weightPresets).map(name=>
  '<button type="button" data-profile="'+name+'">'+name+'</button>').join('')+'</div>'+
  '<p class="details">Pilih contoh atau geser tiap bobot. Persentase disesuaikan otomatis hingga total 100%. Nol menonaktifkan indikator.</p>'+
  formFields+'<div class="weight-preview" id="weightPreview" aria-live="polite"></div>'+
  '<p class="details">Jarak ke SPPG memakai acuan terdekat di pulau yang sama. Lokasi tanpa acuan perlu verifikasi. Garis lurus belum menunjukkan akses jalan.</p>'+
  '<div class="modal-actions"><button type="submit" class="primary">Terapkan bobot</button><button type="button" data-close class="ghost">Batal</button></div></form>');
 const form=$('weightForm'),sliders=[...form.querySelectorAll('input')];
 const read=()=>sliders.map(el=>Number(el.value));
 function preview(){
  const draft=read(),ok=validWeights(draft);
  const shares=ok?weightShare(draft):draft;
  sliders.forEach((el,i)=>{
   const text=pointsFmt(shares[i]*100)+'%';
   $('share'+i).textContent=text;
   el.setAttribute('aria-valuetext',text);
  });
  for(const btn of form.querySelectorAll('[data-profile]'))btn.setAttribute('aria-pressed',btn.dataset.profile===profileName(draft));
  form.querySelector('[type=submit]').disabled=!ok;
  if(!ok){$('weightPreview').textContent='Aktifkan minimal satu indikator.';return}
  const best=(workspace.network?rankNetwork:rankPriorities)(base,draft).filter(p=>p.rank&&local.has(p.r)).slice(0,3);
  $('weightPreview').innerHTML='<b>Pratinjau · '+esc(geoKec||geoKab||'Seluruh NTT')+'</b>'+
   (best.length?best.map(p=>'<div><span>'+p.r.code+' · '+esc(p.r.host.name)+'</span><strong>'+pointsFmt(p.score)+'</strong></div>').join(''):'<p>Belum ada klaster yang bisa diberi peringkat.</p>');
 }
 function fill(values){sliders.forEach((el,i)=>el.value=values[i]);preview()}
 for(const btn of form.querySelectorAll('[data-profile]'))btn.onclick=()=>fill(weightPresets[btn.dataset.profile]);
 form.oninput=preview;
 fill(weights);
 form.onsubmit=e=>{
  e.preventDefault();
  if(!validWeights(read()))return;
  weights=read();
  try{planStorage.setItem(priorityKey,JSON.stringify(weights))}catch{}
  $dlg.close();geoFocus='';geoPair=null;
  if(networkEditor)return;
  if(page==='map'){tab='clusters';$('search').value='';$('directoryList').scrollTop=0}
  priorityFilter='';
  run=locationPlan(d,budgetOptions,weights,DB.freightAccess,getRoads());renderRegional();
 };
}
function priorityMethod(){
 return '<p>Contoh bobot '+profileName(weights)+' · '+weightShare(weights).map((v,i)=>indicators[i]+' '+pointsFmt(v*100)+'%').join(' · ')+
 '. Skor adalah jumlah persentil tiap indikator dikalikan bobotnya. Persentil dihitung di antara klaster NTT yang dapat dinilai, dengan nilai sama memakai titik tengah kelompok. Skor yang sama berbagi peringkat.</p>'+
 '<p>Skor mulai 75 sangat tinggi, mulai 50 tinggi, mulai 25 sedang, dan di bawah 25 rendah. Batas ini untuk uji coba. Jarak dihitung dari pusat klaster ke acuan SPPG terdekat di pulau yang sama. Jarak yang lebih jauh menaikkan skor. Kapasitas terpakai dihitung dari total murid dibagi kapasitas dapur.</p>'+
 '<p>Klaster tanpa acuan SPPG di pulau yang sama, tanpa pemasok, jumlah murid estimasi, status sekolah meragukan, atau koordinat berimpit masuk daftar verifikasi. Peringkat tetap se-NTT saat daftar difilter. Kapasitas selalu 600 porsi sehingga persentase terpakai menghasilkan urutan yang sama dengan jumlah murid. Keduanya dihitung sekali melalui jumlah murid. Akses jalan dan kondisi sosial ekonomi belum dinilai.</p>';
}
const priorityColumns=['Peringkat NTT','Prioritas','Skor','Alasan verifikasi','Profil bobot',...indicators.map(k=>'Bobot % '+k),...indicators.map(k=>'Poin '+k)];
function priorityValues(r){
 if(!r)return priorityColumns.map(()=>'');
 const p=r.priority;
 return [p.rank,priorityLabels[p.level],p.score,p.reasons.join(' | '),profileName(weights),...weightShare(weights).map(v=>+(v*100).toFixed(5)),...indicators.map((_,i)=>p.points[i]?.toFixed(5))];
}
