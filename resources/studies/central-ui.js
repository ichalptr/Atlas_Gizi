const centralMembers=u=>run.selected.filter(r=>r.link?.unit===u);
const centralLoad=u=>fmt(u.n)+' / '+fmt(u.capacity)+' porsi';
function centralCSV(centers){
 csv('SPPG-pemasok-NTT.csv',[
  ['SPPG pemasok','Kabupaten/kota','Kecamatan','Desa','Nama SPPG','Lintang','Bujur','Jumlah satelit','Produksi per hari','Kapasitas produksi','Sisa produksi','Porsi termasuk estimasi','Jarak terjauh km','Batas pasok km','Kode satelit','Porsi langsung','Porsi satelit','Acuan lokasi','Alamat'],
  ...centers.map(u=>[u.code,u.kab,u.kec,u.place,u.name,u.lat,u.lon,u.codes.length,u.n,u.capacity,u.spare,u.estimated?'Ya':'Tidak',Math.max(...centralMembers(u).map(r=>r.link.dist)).toFixed(3),d.config.supplyMax,u.codes.join(' | '),u.directN,satelliteDemand(u),u.proxy?'Desa':'Titik SPPG',u.address])
 ]);
}
function openCentrals(){
 const all=geoRows.centrals;
 openModal('Distribusi bahan beku',fmt(all.length)+' SPPG pemasok',
  '<p class="details">Produksi mencakup layanan langsung dan seluruh satelit lintas wilayah.</p>'+
  '<label class="search">'+ico('search')+'<input id="searchCentral" placeholder="Cari SPPG, satelit atau wilayah" aria-label="Cari SPPG"></label><div id="centralRows"></div>');
 const render=()=>{
  const q=$('searchCentral').value.toLowerCase().trim();
  $('centralRows').innerHTML=all.filter(u=>[u.code,u.name,u.kab,u.kec,u.place,...u.codes].join(' ').toLowerCase().includes(q)).map(u=>
   '<button class="rowbtn" data-item="'+u.id+'"><span class="dot central"></span><div><b>'+esc(u.code+' · '+u.name)+'</b><small>'+centralLoad(u)+' · '+u.codes.length+' satelit</small></div>'+ico('right')+'</button>').join('')||'<p>Tidak ada hasil.</p>';
 };
 $('searchCentral').oninput=render;render();
}
function centralDetail(u){
 const rows=centralMembers(u);
 openModal('SPPG pemasok · '+u.code,u.name,
  fields([['Produksi harian',centralLoad(u)],['Sisa kapasitas',fmt(u.spare)+' porsi'],['Layanan langsung',fmt(u.directN)+' porsi'],['Pasokan satelit',fmt(satelliteDemand(u))+' porsi'],['Satelit dipasok',rows.length],['Satelit terjauh',kmLabel(Math.max(...rows.map(r=>r.link.dist)))],['Kecamatan',u.kec],['Kabupaten/kota',u.kab]])+
  '<div class="capacity-note">'+esc(u.address||u.place)+'. '+(u.proxy?'Lokasi mengacu pada titik desa. ':'')+'Kapasitas dan rute perlu dikonfirmasi. '+(u.estimated?'Sebagian porsi memakai estimasi.':'')+'</div>'+
  accessNote(u)+'<button id="centralMap" class="primary">Lihat jaringan di peta</button><h3>Alokasi harian</h3>'+
  rows.map(r=>'<button class="rowbtn" data-item="'+esc(r.host.id)+'"><span class="dot dark"></span><div><b>'+esc(r.code+' · '+r.host.name)+'</b><small>'+fmt(r.n)+' porsi · '+(r.link.dist?kmLabel(r.link.dist):'Acuan lokasi sama')+'</small></div>'+ico('right')+'</button>').join(''));
 $('centralMap').onclick=()=>showCentral(u);
 globalThis.atlasDetail?.('supplier',u);
}
function showCentral(u){
 clearResults();
 toggleDirectory(false);
 if($dlg.open)$dlg.close();
 tab='centrals';geoFocus=u.id;
 if(page!=='map')go('map');
 $('search').value='';regionalList();$('layerMenu').hidden=true;
 const pts=centralMembers(u).map(r=>[r.host.lat,r.host.lon]);
 map.fitBounds([[u.lat,u.lon],...pts],{...fitOptions(),maxZoom:14});regionalPaint();
 $('map').scrollIntoView({block:'nearest'});
}
function paintCentrals(central){
 $('priorityMap').setAttribute('aria-pressed','false');
 const pos=p=>[p.lat,p.lon];
 const used=[];
 const pin=(p,title,html,fn,cls='')=>{
  const at=map.latLngToContainerPoint(pos(p)),size=map.getSize();
  let target=at;
  if(central&&cls==='to-satellite'){
   if(!map.getBounds().contains(pos(p)))return;
   let best=Infinity;
   for(let i=-5;i<=5;i++)for(let j=-6;j<=6;j++){
    const candidate=at.add([i*26,j*16]),distance=at.distanceTo(candidate);
    if(distance>=best||candidate.x<25||candidate.y<15||candidate.x>size.x-25||candidate.y>size.y-20)continue;
    if(used.some(t=>Math.abs(t.x-candidate.x)<50&&Math.abs(t.y-candidate.y)<30))continue;
    best=distance;target=candidate;
   }
   if(target.distanceTo(at)>0){
    L.polyline([pos(p),map.containerPointToLatLng(target)],{renderer:geoCanvas,weight:1,color:'#164c42',interactive:false}).addTo(geoLayer);
    L.circleMarker(pos(p),{renderer:geoCanvas,radius:3,color:'#164c42',fillOpacity:1,interactive:false}).addTo(geoLayer);
   }
  }
  used.push(target);
  const marker=L.marker(map.containerPointToLatLng(target),{alt:title,icon:L.divIcon({className:'central-pin '+cls,html,iconSize:[46,26]})})
   .on('click',fn).addTo(geoLayer);
  withPeek(marker,()=>cls==='to-satellite'?schoolPeek(p):cls==='central-count'?pointSummary('Kelompok titik',title,'Pilih untuk memperbesar',[]):supplyPeek([p]));
 };
 const more='<button class="action" id="centralBack">'+(central?'Semua pemasok':'Peta distribusi')+'</button>';
 if(central){
  const u=central;
  pin(u,u.name+' · '+centralLoad(u),u.code,()=>centralDetail(u));
  for(const r of centralMembers(u)){
   if(!r.link.dist){
    pin(r.host,r.host.name+' · acuan sama dengan '+u.code,r.code,()=>regionalDetail(r.host.id),'to-satellite');
    continue;
   }
   L.polyline([pos(u),pos(r.host)],{renderer:geoCanvas,weight:2.4,color:'#b1541c',dashArray:'6 5',interactive:false}).addTo(geoLayer);
   pin(r.host,r.host.name+' · '+fmt(r.n)+' porsi',r.code,()=>regionalDetail(r.host.id),'to-satellite');
  }
  $('legend').innerHTML='<button class="action" data-item="'+u.id+'">'+esc(u.name)+'</button><b>'+centralLoad(u)+'</b><span>'+u.codes.length+' satelit · garis putus-putus menunjukkan pasokan</span>'+more;
 }else{
  const bins=[];
  for(const u of geoRows.centrals){
   const p=map.latLngToLayerPoint(pos(u));
   const bin=bins.find(b=>Math.abs(p.x-b.p.x)<50&&Math.abs(p.y-b.p.y)<30);
   if(bin)bin.items.push(u);else bins.push({p,items:[u]});
  }
  for(const {items} of bins){
   const u=items[0];
   if(items.length===1)pin(u,u.name+' · '+u.kec+' · '+centralLoad(u),u.code,()=>centralDetail(u));
   else pin(u,items.length+' SPPG pemasok',items.length,()=>{
    if(map.getZoom()>=16){
     openModal('SPPG berdekatan','Pilih pemasok',items.map(t=>'<button class="rowbtn" data-item="'+t.id+'">'+esc(t.name)+'</button>').join(''));return;
    }
    map.fitBounds(items.map(pos),{...fitOptions(),maxZoom:17});
   },'central-count');
  }
  $('legend').innerHTML='<span><i class="dot central"></i>SPPG pemasok</span>'+more;
 }
 $('centralBack').onclick=()=>{if(central){geoFocus='';regionalFit()}else $('clusterTab').click()};
 $('layerMenu').innerHTML=roadMenu()+'<p class="details">Sebagian lokasi SPPG menggunakan acuan desa.</p><button class="action" id="toSchools">Kembali ke peta distribusi</button>';
 $('toSchools').onclick=()=>$('clusterTab').click();
}
