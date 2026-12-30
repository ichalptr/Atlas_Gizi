// Summary cards are passive. Click or tap the marker for the complete record.
let resultMap=null,analysisQuery='',previewOwner=null;
function pointSummary(kind,name,place,rows,tone='blue'){
 return `<div class="peek-kind ${tone}">${esc(kind)}</div><b>${esc(name)}</b>
 ${place?`<small>${esc(place)}</small>`:''}<dl>${rows.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}
function schoolPeek(s){
 const a=run.allocations.get(s.id),r=a?.row;
 const place=[s.district,s.kab].filter(Boolean).join(' · ');
 if(r?.host===s){
  const p=r.priority,source=r.link;

  return pointSummary('Satelit '+r.code+' · '+priorityLabels[p.level],s.name,place,[
   ['Cakupan',r.chosen.length+' SD · '+fmt(r.n)+' porsi'+(r.estimated?' (est.)':'')],
   ['Sisa kapasitas',fmt(r.size.spare)+' dari 600'],
   ['SPPG pemasok',source?source.unit.code+' · '+kmLabel(source.dist):(r.supplyReason||'Belum tersedia')],
   ['Prioritas NTT',p.rank?'#'+fmt(p.rank)+' · '+pointsFmt(p.score)+'/100':'Perlu verifikasi']
  ],source?'green':'gold');
 }
 return pointSummary('Sekolah · '+s.id,s.name,place,[
  ['Murid',fmt(s.students)+(s.estimated?' (estimasi)':'')],
  ['Alokasi',r?r.code+(r.link?' · satelit':' · tanpa pemasok'):a.provider?a.provider.code+' · langsung':a.reason],
  ...(a.dist!=null?[['Jarak layanan',kmLabel(a.dist)]]:[]),
  ...(s.statusPending||s.samePoint?.length?[['Catatan',s.statusPending?'Cek status aktif':'Koordinat berimpit']]:[])
 ]);
}
function supplyPeek(units){
 const sum=k=>units.reduce((n,u)=>n+u[k],0);
 const u=units[0];
 return pointSummary((units.length>1?units.length+' SPPG':u.code)+' · '+(u.proposed?'SPPG usulan':u.proxy?'Acuan desa':'Lokasi SPPG'),units.length>1?u.place:u.name,[u.kec,u.kab].join(' · '),[
  ['Layanan langsung',fmt(sum('directN'))+' porsi'],
  ['Pasokan satelit',fmt(units.reduce((n,x)=>n+satelliteDemand(x),0))+' porsi'],
  ['Sisa produksi',fmt(sum('spare'))+' / '+fmt(sum('capacity'))],
  ['Satelit dipasok',fmt(units.reduce((n,x)=>n+x.codes.length,0))]
 ],'purple');
}
function binPeek(items){
 const places=[...new Set(items.map(e=>e.p.kab).filter(Boolean))];
 const units=items.filter(e=>e.isUnit).reduce((v,x)=>v+x.p.members.length,0);
 const sites=items.filter(e=>!e.isUnit);
 const pupils=sites.reduce((n,e)=>n+e.p.students,0);
 return pointSummary('Kelompok titik',places.length===1?places[0]:fmt(places.length)+' kabupaten/kota','Pilih untuk melihat rincian',[
  ...(sites.length?[['Sekolah',fmt(sites.length)],['Murid',fmt(pupils)]]:[]),
  ...(units?[['SPPG',fmt(units)]]:[])
 ]);
}
function hidePeek(){
 previewOwner=null;
 $('pointPeek').hidden=true;
}
function withPeek(pin,content){
 const el=pin.getElement(),card=$('pointPeek');
 if(!el)return pin;
 el.removeAttribute('title');
 const close=()=>{if(previewOwner===pin)hidePeek()};
 function show(){
  if($dlg.open||!el.isConnected||page!=='map')return;
  previewOwner=pin;
  card.innerHTML=content();card.hidden=false;
  const box=card.parentElement.getBoundingClientRect(),target=el.getBoundingClientRect();
  const x=target.left+target.width/2-box.left,y=target.top+target.height/2-box.top;
  const w=card.offsetWidth,h=card.offsetHeight,room=x+w+32<box.width;
  const left=room?x+23:x-w-23;
  const top=left<6?y>h+40?y-h-23:y+32:y-h*.48;
  card.style.left=Math.round(Math.max(7,Math.min(box.width-w-7,left)))+'px';
  card.style.top=Math.round(Math.max(7,Math.min(box.height-h-7,top)))+'px';
 }
 el.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')show()});
 el.addEventListener('pointerleave',close);
 el.addEventListener('focus',()=>{if(el.matches(':focus-visible'))show()});
 el.addEventListener('blur',close);
 pin.on('remove click',close);
 return pin;
}
function clearResults(restore=false){
 if(!resultMap)return;
 const previous=resultMap;
 resultMap=null;
 if(previous.finalPlan)closeFinalMap(previous);
 if(previous.recommendations){
  document.body.classList.remove('recommend-map');
  $('recommendMap').setAttribute('aria-pressed','false');
  $('layerMenu').hidden=true;
 }
 document.body.classList.remove('show-results','show-routes','show-supply-study');
 $('resultBar').hidden=true;
 $('search').value=previous.search;
 if(page==='map')regionalList();
 $('dirCount').parentElement.querySelector('h2').textContent='Direktori lokasi';
 $('search').placeholder=previous.placeholder;
 if(restore&&previous.center&&map&&previous.scope===geoKab+'|'+geoKec)map.setView(previous.center,previous.zoom,{animate:false});
}
function viewResults(label,items,back,lines=[],study=null){
 if(!items.length)return;
 const source=page,scroll=window.scrollY;
 const center=map?.atlasScope===geoKab+'|'+geoKec?map.getCenter():null,zoom=map?.getZoom(),search=$('search').value;
 if($dlg.open)$dlg.close();
 go('map');
 clearAccessMark();map.closePopup();
 resultMap={items,lines,source,scroll,center,zoom,search,placeholder:$('search').placeholder,scope:geoKab+'|'+geoKec,study};
 document.body.classList.add('show-results');
 document.body.classList.toggle('show-routes',!!lines.length||!!study);
 $('search').value='';
 $('resultBar').hidden=false;
 $('resultBar').innerHTML=`<button class="action" id="resultsBack">${ico('back')} ${esc(titles[source].split(' ')[0])}</button><b>${esc(label)} · ${fmt(items.length)}</b><button class="close" id="resultsDone" aria-label="Kembali ke peta distribusi">${ico('close')}</button>`;
 $('resultsBack').onclick=()=>{
  clearResults(true);go(source);
  if(back)back();
  window.scrollTo(0,scroll);
 };
 $('resultsDone').onclick=()=>{clearResults(true);renderRegional()};
 $('dirCount').parentElement.querySelector('h2').textContent='Hasil pilihan';
 $('search').placeholder='Cari dalam hasil ini';
 $('directoryList').scrollTop=0;
 $('legend').innerHTML=lines.length?'<span><i class="dot" style="background:#235bed"></i>Rute estimasi</span><span><i class="dot" style="background:#b55e0b"></i>Akses asumsi</span>':'<span>Lokasi pilihan · Klik titik untuk rincian</span>';
 if(study)setupSupplyStudy(study);
 showResultList();
 map.fitBounds([...items.map(t=>[t.point.lat,t.point.lon]),...lines.flatMap(l=>l.path)],{...fitOptions(),maxZoom:15});
 regionalPaint();
}
function showResultList(){
 if(resultMap.finalPlan)return listFinalMap();
 if(resultMap.recommendations)return listRecommendations();
 const q=$('search').value.trim().toLowerCase();
 const items=resultMap.items;
 const found=items.map((x,i)=>({x,i})).filter(({x})=>[x.label,x.meta,x.point.kab,x.point.district,x.point.id].join(' ').toLowerCase().includes(q));
 $('dirCount').textContent=fmt(found.length);
 $('listStatus').textContent='Hasil sesuai pilihan';
 $('directoryList').innerHTML=found.map(({x,i})=>`<button class="rowbtn" data-result="${i}"><span class="dot ${x.tone}"></span><div><b>${esc(x.label)}</b><small>${esc(x.meta)}</small></div>${ico('focusMap')}</button>`).join('')||'<p class="empty">Tidak ada hasil.</p>';
}
function paintResults(){
 if(resultMap.finalPlan)return paintFinalMap();
 if(resultMap.recommendations)$('layerMenu').innerHTML=roadMenu();
 if(resultMap.study)return paintSupplyStudy(resultMap.study);
 for(const {path,access} of resultMap.lines)L.polyline(path,{renderer:geoCanvas,weight:3,interactive:false,
  color:access?'#b55e0b':'#235bed',dashArray:access?'4 4':undefined}).addTo(geoLayer);
 const bins=[],bounds=map.getBounds().pad(.03);
 for(const item of resultMap.items){
  const at=[item.point.lat,item.point.lon];
  if(!bounds.contains(at))continue;
  const pt=map.latLngToLayerPoint(at);
  const bin=bins.find(b=>b.items[0].tone!=='remote-origin'&&b.pt.distanceTo(pt)<40);
  if(bin)bin.items.push(item);else bins.push({at,pt,items:[item]});
 }
 for(const {at,items} of bins){
  const first=items[0],n=items.length;
  const label=n===1?first.label:fmt(n)+' lokasi berdekatan';
  const rec=resultMap.recommendations&&n===1;
  const pin=L.marker(at,{alt:label,zIndexOffset:first.tone==='remote-origin'?1000:0,icon:L.divIcon({className:'result-pin '+(n===1?first.tone:'many'),iconSize:rec?[40,28]:[32,32],html:rec?esc(first.code):n===1?ico(first.icon||'cluster'):fmt(n)})}).addTo(geoLayer);
  withPeek(pin,n===1?first.peek:()=>pointSummary('Lokasi pilihan',label,'Pilih untuk memperbesar',items.slice(0,3).map(x=>[x.point.district,x.label])));
  pin.on('click',()=>{
   if(n===1)return first.open();
   const box=L.latLngBounds(items.map(x=>[x.point.lat,x.point.lon]));
   if(map.getZoom()<16&&box.getSouthWest().distanceTo(box.getNorthEast())>40){
    map.fitBounds(box,{...fitOptions(),maxZoom:17});return;
   }
   openModal('Titik berdekatan','Pilih lokasi',items.map((x,i)=>`<button class="rowbtn" data-open-result="${i}">${esc(x.label)}</button>`).join(''));
   for(const b of $('modal').querySelectorAll('[data-open-result]'))b.onclick=()=>items[+b.dataset.openResult].open();
  });
 }
}
function clusterItem(r){
 return {point:r.host,label:r.code+' · '+r.host.name,meta:r.host.district+' · '+fmt(r.n)+' porsi · '+priorityLabels[r.priority.level],tone:'pr-'+r.priority.level,peek:()=>schoolPeek(r.host),open:()=>regionalDetail(r.host.id)};
}
function budgetItems(plan,key,b,c,opt){
 return plan.map((r,i)=>{
  if(key==='held')return clusterItem(r);
  const index=r.order;
  const price=b.lines[index].cost;
  if(r.direct)return {point:r.original.point,label:r.code+' · '+r.site.name,meta:'Fase '+r.phase+' · SPPG '+(r.existing?'lama':'baru')+' · '+moneyM(r.rate.price),tone:'fund',peek:()=>supplyPeek([r.original]),open:()=>directDetail(r)};
  return {point:r.site,label:'#'+(index+1)+' · '+r.code+' · '+r.site.name,meta:'Fase '+r.phase+' · '+r.site.district+' · '+fmt(r.local)+' murid · '+moneyM(r.rate.price),tone:'fund',
   peek:()=>pointSummary(r.code+' · Urutan '+(index+1),r.site.name,r.site.district+' · '+r.site.kab,[
    ['Cakupan',r.members.length+' SD · '+fmt(r.n)+' porsi'],
    ['Investasi',moneyM(r.rate.price)],['Kumulatif',moneyM(price)],['Angkut / bulan',freightAmount(r)],['SPPG pemasok',r.original.code]
   ],'green'),open:()=>budgetDetail(r,index,b,c,opt)};
 });
}
function provinceNeeds(){
 const data=DB.province.regions.map(({name})=>{
  const schools=d.schools.filter(s=>s.kab===name);
  const missing=schools.filter(s=>{const a=run.allocations.get(s.id);return a.row&&!a.row.link});
  const pupils=missing.reduce((n,s)=>n+s.students,0);
  return {name,pupils,missing,schools};
 }).sort((a,b)=>b.pupils-a.pupils);
 $('provincePage').insertAdjacentHTML('afterbegin',`<section class="panel sheet needs-panel">
 <div class="insight-heading"><div><h2>Klaster tanpa pemasok</h2><p>Simulasi berdasarkan wilayah asal SD.</p></div>
 <select id="needSort" aria-label="Urutkan wilayah"><option value="pupils">Murid terbanyak</option><option value="count">SD terbanyak</option><option value="name">Nama wilayah</option></select></div>
 <div id="needList"></div><button id="needToggle" class="action"></button></section>`);
 let full=false;
 function fill(){
  const sort=$('needSort').value;
  data.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='count'?b.missing.length-a.missing.length:b.pupils-a.pupils);
  const max=Math.max(1,...data.map(x=>x.pupils));
  $('needList').innerHTML=data.slice(0,full?data.length:5).map(({name,pupils,missing,schools},i)=>`<div class="need-row"><b>${esc(name)}</b><span>${fmt(missing.length)} dari ${fmt(schools.length)} SD</span><progress aria-label="Murid tanpa pemasok" max="${max}" value="${pupils}"></progress><strong>${fmt(pupils)} murid</strong><div><button class="action" data-need="${i}" data-to="map">Peta ${ico('open')}</button><button class="action" data-need="${i}" data-to="analysis">Analisis ${ico('open')}</button></div></div>`).join('');
  $('needToggle').textContent=full?'Ringkas daftar':'Lihat semua '+data.length+' wilayah';
 }
 $('needToggle').onclick=()=>{full=!full;fill()};$('needSort').onchange=fill;fill();
 $('needList').onclick=e=>{
  const btn=e.target.closest('[data-need]');if(!btn)return;
  const item=data[+btn.dataset.need],sort=$('needSort').value;
  geoKab=item.name;geoKec='';$('kabZoom').value=geoKab;regionalOptions();
  priorityFilter=item.missing.length?'gap':'';analysisQuery='';geoFocus='';tab='clusters';$('search').value='';
  if(btn.dataset.to==='map'&&item.missing.length){
   viewResults('SD tanpa pemasok',item.missing.map(s=>({
    point:s,label:s.name,meta:s.district+' · '+fmt(s.students)+' murid',tone:'check',icon:'school',
    peek:()=>pointSummary('Tanpa pemasok',s.name,s.district,[['Murid',studentLabel(s)],['Klaster',run.allocations.get(s.id).row.code],['Alasan',run.allocations.get(s.id).row.supplyReason]]),open:()=>regionalDetail(s.id)
   })),()=>{$('needSort').value=sort;$('needSort').onchange();if(full)$('needToggle').click()});
  }else{
   go(btn.dataset.to);if(btn.dataset.to==='map')regionalFit();
  }
 };
}
function qualityActions(){
 const local=d.schools.filter(regionMatch);
 const missing=d.unknown.filter(regionMatch);
 const issues=[
  ['SD dengan estimasi murid',local.filter(s=>s.estimated),'Jumlah murid menggunakan estimasi'],
  ['Koordinat berimpit',local.filter(s=>s.samePoint?.length),'Beberapa NPSN di satu titik'],
  ['Status SD belum pasti',local.filter(s=>s.statusPending),'Status operasional perlu konfirmasi'],
  ['SPPG tanpa titik',missing,'Alamat belum memiliki koordinat']
 ];
 $('sourcesPage').insertAdjacentHTML('afterbegin',`<section class="panel sheet quality-panel">
 <div class="insight-heading"><div><h2>Kualitas data</h2><p>${esc([geoKec,geoKab].filter(Boolean).join(', ')||'Seluruh NTT')} · ${fmt(local.length)} SD terpetakan</p></div></div>
 <div class="quality-actions">${issues.map(([title,items],i)=>`<button data-issue="${i}" ${items.length?'':'disabled'}><span>${esc(title)}</span><b>${fmt(items.length)}</b><small>${items.length?(i===3?'Periksa alamat':'Lihat di peta')+' '+ico('open'):'Tidak ada catatan'}</small></button>`).join('')}</div></section>`);
 for(const btn of $('sourcesPage').querySelectorAll('[data-issue]'))btn.onclick=()=>{
  const [title,items,note]=issues[+btn.dataset.issue];
  if(items===missing)return openModal('Direktori SPPG',title,items.map(u=>`<div class="capacity-note"><b>${esc(u.name)}</b><p>${esc(u.address)}</p></div>`).join('')+link(provinceBGN,'Periksa direktori BGN'));
  viewResults(title,items.map(s=>({point:s,label:s.name,meta:s.id+' · '+s.district,tone:'check',icon:'school',
   peek:()=>pointSummary('Periksa data',s.name,s.district,[['NPSN',s.id],['Catatan',note]]),open:()=>regionalDetail(s.id)})));
 };
}
