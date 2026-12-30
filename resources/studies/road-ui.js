let roadIndex,roadCanvas,roadMark;
function getRoads(){
 if(!roadIndex){
  roadIndex=makeRoadIndex(DB.roads);
  delete DB.roads.ways;
 }
 return roadIndex;
}
const roadLevels=[8,9,10.5,11.5,12,12.5,9,12];
const visibleRoad=(w,z)=>z>=roadLevels[w.level]&&(w.level>=6||flags.roads&&(!(w.level===4||w.level===5)||flags.trails));
function roadInfo(w){
 const p=w.tags;
 const metadata=[['Kelas',w.label],['Permukaan',surfaceNames[p.surface]||p.surface||'Belum tercatat']];
 for(const [key,label] of Object.entries({access:'Akses',vehicle:'Kendaraan',motor_vehicle:'Kendaraan bermotor',
  motorcar:'Mobil',motorcycle:'Motor',hgv:'Truk',maxweight:'Batas berat',maxwidth:'Batas lebar',width:'Lebar',
  bridge:'Jembatan',ford:'Penyeberangan air',oneway:'Satu arah',smoothness:'Kondisi',tracktype:'Kelas trek'})){
  if(!p[key])continue;
  let value=['bridge','ford','oneway'].includes(key)?({yes:'Ya',no:'Tidak','-1':'Ya, arah terbalik'}[p[key]]||p[key]):accessNames[p[key]]||p[key];
  if(['width','maxweight','maxwidth'].includes(key)&&/^\d+(\.\d+)?$/.test(value))value+=key==='maxweight'?' ton':' m';
  metadata.push([label,value]);
 }
 return '<div class="road-info"><b>'+esc(roadTitle(w))+'</b>'+metadata.map(([key,val])=>'<div>'+key+' · '+esc(val)+'</div>').join('')+
  link('https://www.openstreetmap.org/way/'+w.id,'Periksa di OpenStreetMap')+'</div>';
}
const accessDistance=m=>m<10?'&lt; 10 m':m<1000?fmt(Math.round(m))+' m':kmLabel(m/1000);
function accessNote(p,from){
 const near=getRoads().nearest(p,3000);
 const title=near?accessDistance(near.dist)+' ke '+esc(roadTitle(near.way)):'Belum ditemukan dalam 3 km';
 const route=from&&km(from,p)>.01;
 const point=a=>encodeURIComponent(a.lat+','+a.lon);
 const url=route?'https://www.google.com/maps/dir/?api=1&origin='+point(from)+'&destination='+point(p)+'&travelmode=driving':
  'https://www.google.com/maps/search/?api=1&query='+point(p);
 return '<div class="capacity-note road-note"><b>Jalan terdekat · '+title+'</b>'+
  (near?'<p>'+esc(near.way.label)+' · '+esc(surfaceNames[near.way.tags.surface]||near.way.tags.surface||'Permukaan belum tercatat')+'</p>':'')+
  '<p>Jarak lurus ke ruas terpetakan. Trek, jalan setapak dan ruas dengan pembatasan akses yang diketahui dikecualikan. Akses truk perlu diperiksa.</p>'+
  '<button class="action" data-access="'+esc(p.id)+'">Lihat akses di peta</button> · '+link(url,route?'Cek rute dari '+(from.proxy?'acuan desa':from.code||from.name):'Buka Google Maps')+'</div>';
}
function focusAccess(id){
 clearResults();
 toggleDirectory(false);
 const p=d.schools.find(x=>x.id===id)||d.units.find(x=>x.id===id)||run.centrals.find(x=>x.id===id);
 if(!p)return;
 if($dlg.open)$dlg.close();
 flags.roads=true;
 if(page!=='map')go('map');
 geoFocus=id;clearAccessMark();
 $('layerMenu').hidden=true;
 const hit=getRoads().nearest(p,3000);
 map.closePopup();
 if(hit&&hit.dist>150)map.fitBounds([[p.lat,p.lon],[hit.lat,hit.lon]],{...fitOptions(),maxZoom:16});
 else map.setView([p.lat,p.lon],16.5,{animate:false});
 regionalPaint();
 if(hit){
  const end=[hit.lat,hit.lon];
  roadMark=L.layerGroup([
   L.polyline([[p.lat,p.lon],end],{color:'#812e58',weight:3,dashArray:'3 5',interactive:false}),
   L.circleMarker(end,{radius:6,color:'#fff',weight:2,fillColor:'#812e58',fillOpacity:1})
    .bindTooltip('Jalan terdekat · '+accessDistance(hit.dist),{permanent:true,direction:'top',offset:[0,-14]})
    .bindPopup(roadInfo(hit.way))
  ]).addTo(map);roadMark.accessId=id;
 }else L.popup({offset:[0,-17]}).setLatLng([p.lat,p.lon]).setContent(esc(p.name)+' · Ruas yang sesuai belum ditemukan dalam 3 km.').openOn(map);
 $('map').scrollIntoView({block:'nearest'});
}
function clearAccessMark(){
 if(roadMark){roadMark.remove();roadMark=null}
}
function initRoads(){
 const pane=map.createPane('geoRoads');
 pane.style.zIndex='410';pane.style.pointerEvents='none';
 roadCanvas=L.DomUtil.create('canvas','leaflet-zoom-hide road-canvas',pane);
 map.on('click',e=>{
  const z=map.getZoom();
  if(!flags.roads||z<10)return;
  const pos={lat:e.latlng.lat,lon:e.latlng.lng};
  const m=map.distance(e.latlng,map.containerPointToLatLng(e.containerPoint.add([9,0])));
  const hit=getRoads().nearest(pos,m,w=>w.level<6&&visibleRoad(w,z));
  if(hit)L.popup({maxWidth:245}).setLatLng([hit.lat,hit.lon]).setContent(roadInfo(hit.way)).openOn(map);
 });
}
function paintRoads(z){
 const badge=$('roadLegend');
 badge.innerHTML=flags.roads?(z<8?'Perbesar peta untuk melihat jaringan jalan.':
  '<span><i class="road-key main"></i>Jalan utama</span>'+
  (z>=10.5?'<span><i class="road-key side-road"></i>Lokal / akses</span>':'')+
  (flags.trails&&z>=12?'<span><i class="road-key trail"></i>Trek / setapak</span>':'')+
  (z>=10?'<span><i class="road-key restricted"></i>Pembatasan tercatat</span>':'')+
  '<span>'+(z>=10?'Klik ruas untuk detail. Garis layanan menunjukkan hubungan antartitik.':'Perbesar untuk melihat jalan lokal.')+'</span>'):'Jaringan jalan disembunyikan. Aktifkan di Lapisan.';
 badge.insertAdjacentHTML('beforeend','<button class="action" id="checkRoads">Periksa akses SD '+ico('arrow')+'</button>');
 $('checkRoads').onclick=inspectSchoolAccess;
 if(roadMark&&(!flags.roads||!geoFocus||roadMark.accessId!==geoFocus))clearAccessMark();
 roadCanvas.hidden=z<8;
 if(z<8)return;
 const size=map.getSize(),pad=65,offset=L.point(-pad,-pad),ratio=Math.min(window.devicePixelRatio||1,2);
 const width=size.x+pad*2,height=size.y+pad*2;
 const nw=map.containerPointToLatLng(offset),se=map.containerPointToLatLng(size.subtract(offset));
 const roads=getRoads().find(nw.lng,se.lat,se.lng,nw.lat,w=>visibleRoad(w,z));
 const scale=map.options.crs.scale(z),origin=map.project(nw,z);
 L.DomUtil.setPosition(roadCanvas,map.containerPointToLayerPoint(offset));
 roadCanvas.width=width*ratio;roadCanvas.height=height*ratio;
 roadCanvas.style.width=width+'px';roadCanvas.style.height=height+'px';
 const g=roadCanvas.getContext('2d');g.scale(ratio,ratio);
 g.lineCap='round';g.lineJoin='round';
 const paths=Array.from({length:9},()=>new Path2D()),labels=[];
 for(const w of roads){
  const level=w.restricted&&w.level<6?8:w.level;
  const path=paths[level],v=w.points;
  let px,py,best=0,anchor;
  for(let i=0;i<v.length;i+=2){
   const x=scale*(.5+v[i]/36000000)-origin.x;
   const y=scale*(.5-Math.asinh(Math.tan(v[i+1]*Math.PI/18000000))/(2*Math.PI))-origin.y;
   if(!i)path.moveTo(x,y);
   else{
    path.lineTo(x,y);
    if(z>=12&&(w.tags.name||w.tags.ref)){
     const mx=(x+px)/2,my=(y+py)/2,length=Math.hypot(x-px,y-py);
     if(length>best&&mx>pad&&mx<width-pad&&my>pad&&my<height-pad){
      best=length;anchor=[mx,my,Math.atan2(y-py,x-px)];
     }
    }
   }
   px=x;py=y;
  }
  if(anchor&&best>=12)labels.push([w,...anchor]);
 }
 const factor=Math.max(.54,Math.min(2.5,2**((z-13)/4)));
 function stroke(i,color,weight,dashes=[]){
  g.strokeStyle=color;g.lineWidth=weight*factor;g.setLineDash(dashes);g.stroke(paths[i]);
 }
 stroke(6,'#71b5cf',2.6);stroke(7,'#8ac6dc',1.25);
 stroke(5,'#85725f',1,[1,4]);stroke(4,'#a08057',1.4,[5,4]);
 for(const [i,weight] of [[3,1.6],[2,2.4],[1,3.1],[0,4.2]]){
  stroke(i,i<2?'#bc905a':'#a1ad9d',weight+1.35);
  stroke(i,['#edb565','#ffda8e','#fffef8','#fffef8'][i],weight);
 }
 stroke(8,'#b24a50',2,[5,3]);
 g.setLineDash([]);g.font='600 11px DM, sans-serif';g.textAlign='center';g.textBaseline='middle';
 const used=new Set(),spots=[];
 for(let [w,x,y,angle] of labels.sort((a,b)=>a[0].level-b[0].level)){
  const name=roadTitle(w);
  if(used.has(name)||spots.some(p=>Math.abs(x-p[0])<145&&Math.abs(y-p[1])<55))continue;
  used.add(name);spots.push([x,y]);
  g.save();g.translate(x,y);if(Math.cos(angle)<0)angle+=Math.PI;
  g.rotate(angle);g.lineWidth=3.5;g.strokeStyle='#fffff5';g.fillStyle=w.level>=6?'#447894':'#655640';
  g.strokeText(name,0,-5,155);g.fillText(name,0,-5,155);g.restore();
 }
 roadCanvas.dataset.ways=roads.size;
}
function roadMenu(){
 return '<div class="road-menu">'+[['roads','Jaringan jalan'],['trails','Trek dan jalan setapak']].map(([k,t])=>
  '<label><input type="checkbox" data-layer="'+k+'" '+(flags[k]?'checked':'')+' '+(k==='trails'&&!flags.roads?'disabled':'')+'>'+t+'</label>').join('')+'</div>';
}

function inspectSchoolAccess(){
 const index=getRoads(),area=[geoKec,geoKab].filter(Boolean).join(', ')||'NTT';
 const rows=geoRows.schools.map(s=>({s,hit:index.nearest(s,3000)}))
  .sort((a,b)=>(b.hit?.dist??Infinity)-(a.hit?.dist??Infinity)||a.s.name.localeCompare(b.s.name));
 const missing=rows.filter(r=>!r.hit);
 openModal('Pemeriksaan akses · '+area,fmt(missing.length)+' SD perlu dicek',
  '<p class="details">Dari '+fmt(rows.length)+' SD, '+fmt(rows.length-missing.length)+' memiliki ruas jalan dalam jarak lurus 3 km. Pencarian mengecualikan trek, jalan setapak dan ruas dengan pembatasan yang diketahui. Kedekatan ini belum memastikan ada sambungan jalan atau akses truk.</p>'+
  '<div class="modal-actions"><button class="smallbtn" id="exportAccess">'+ico('download')+'Unduh semua SD di wilayah</button></div>'+
  '<h3>Belum ditemukan jalan yang sesuai dalam 3 km</h3><p class="details">Pilih sekolah untuk melihat peta. Data jalan atau koordinat sekolah mungkin belum lengkap.</p>'+
  (missing.map(({s})=>'<button class="rowbtn" data-access="'+esc(s.id)+'"><span class="dot gold"></span><div><b>'+esc(s.name)+'</b><small>'+esc(s.district+' · '+s.kab)+'</small></div>'+ico('right')+'</button>').join('')||'<p>Semua SD di wilayah ini memiliki ruas terpetakan dalam radius pencarian.</p>'));
 $('exportAccess').onclick=()=>csv('Akses SD - '+area+'.csv',[
  ['NPSN','SD','Kabupaten/kota','Kecamatan','Lintang SD','Bujur SD','Jalan dalam 3 km','Jarak lurus meter','Kelas','Nama atau kode','Permukaan','Tautan OSM','Tanggal data jalan','Sumber dan lisensi'],
  ...rows.map(({s,hit})=>{
   const w=hit?.way;
   return [s.id,s.name,s.kab,s.district,s.lat,s.lon,hit?'Terpetakan, cek rute':'Belum ditemukan, cek lokasi',
    hit?Math.round(hit.dist):'',w?.label,w?.tags.name||w?.tags.ref,surfaceNames[w?.tags.surface]||w?.tags.surface,
    hit?'https://www.openstreetmap.org/way/'+w.id:'',index.timestamp.slice(0,10),DB.roads.source+' · '+DB.roads.license];
  })]);
}
