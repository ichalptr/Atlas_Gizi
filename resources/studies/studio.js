const mobileMap=matchMedia('(max-width: 760px)');
let alphabetic=false,reliefLayer,previousOpacity=-1;
function routePage(){
 const hash=location.hash.slice(1);
 return Object.hasOwn(titles,hash)?hash:workspace.page;
}
function studioPage(next,push){
 document.body.dataset.view=next;
 $('filterTitle').textContent=next==='map'?'Peta distribusi':'Wilayah';
 if(next==='budget'||next==='analysis')$('topAction').before($('bar'));
 else $('options').before($('bar'));
 document.title=titles[next]+' · Atlas Gizi';
 if(!document.documentElement.hasAttribute('data-panel')&&push&&location.hash.slice(1)!==next)history.pushState(null,'','#'+next);
 if(next==='province'||next==='sources')geoRows=regionalSubset();
 $('settings').hidden=!['analysis','map','budget'].includes(next);
 closeMenus();toggleDirectory(false);
}
function closeMenus(except=''){
 for(const name of ['options','notes','layerMenu'])if(name!==except)$(name).hidden=true;
}
function toggleDirectory(open){document.body.classList.toggle('browse',open);$('dirOpen').setAttribute('aria-expanded',open)}
function makeMetricButtons(){
 const buttons=['schoolsTab','unitsTab','clusterTab'];
 $('metrics').querySelectorAll('.metric').forEach((el,i)=>{
  const btn=document.createElement('button');
  btn.className='metric';btn.innerHTML=el.innerHTML;
  btn.querySelector('small').dataset.short=['SD','SPPG','Satelit','Pasok satelit'][i];
  btn.title='Buka '+btn.querySelector('small').textContent.toLowerCase();
  btn.onclick=()=>{
   if(document.body.classList.contains('folded'))$('fold').click();
   geoFocus='';
   if(i===3)showSPPG('supply');else $(buttons[i]).click();
   if(mobileMap.matches&&i!==2)toggleDirectory(true)
  };
  el.replaceWith(btn);
 });
}
function prepareList(list){
 if(alphabetic)list.sort((a,b)=>(a[0].name||a[2]).localeCompare(b[0].name||b[2],'id'));
 $('dirCount').textContent=fmt(list.length);
 $('listStatus').textContent=alphabetic?'Nama A–Z':({clusters:'Prioritas tertinggi',schools:'Urutan data SD',units:'Urutan data SPPG',centrals:'SPPG pemasok'})[tab];
 $('orderResults').setAttribute('aria-pressed',alphabetic);
 $('search').placeholder=({clusters:'Cari klaster, sekolah, atau desa',schools:'Cari nama SD atau NPSN',units:'Cari SPPG atau desa',centrals:'Cari SPPG atau klaster'})[tab];
}
function studioRow([x,color,a,b]){
 const r=tab==='clusters'?run.allocations.get(x.id)?.row:null;
 let info;
 if(r){
  const p=r.priority;
  info='<div class="row-top"><strong>'+r.code+'</strong><span class="severity '+color+'">'+priorityLabels[p.level]+'</span></div>'+
   '<b>'+esc(x.name)+'</b><small>'+esc(x.district+' · '+x.kab)+'</small>'+
   '<div class="row-facts">'+ico('school')+r.chosen.length+' SD <i></i>'+ico('people')+fmt(r.n)+' murid <i></i>'+ico('central')+(r.link?.unit.code||'Tanpa pemasok')+'</div>';
 }else info='<b>'+esc(a)+'</b><small>'+esc(b)+'</small><small>'+esc([x.district||x.kec,x.kab].filter(Boolean).join(' · '))+'</small>';
 return '<button class="rowbtn" data-item="'+esc(x.id)+'">'+(r?'':'<span class="dot '+color+'"></span>')+'<div>'+info+'</div>'+(r?'<span class="quick-focus" title="Fokus di peta">'+ico('focusMap')+'</span>':ico('right'))+'</button>';
}
function initRelief(){
 const pane=map.createPane('atlasTerrain');pane.style.zIndex=275;pane.style.pointerEvents='none';
 reliefLayer=L.imageOverlay(DB.relief.img,DB.relief.bounds,{pane:'atlasTerrain',interactive:false}).addTo(map);
}
function paintRelief(z){
 const fade=Math.max(0,Math.min(1,(z-9.25)/2));
 if(previousOpacity!==fade){
  reliefLayer.setOpacity(1-fade);
  geoBase.setStyle({weight:.9,color:fade>.6?'#799989':'#608f7d',opacity:.62,fillColor:'#e9f1dd',fillOpacity:.08+.92*fade});
  previousOpacity=fade;
 }
 if(z<9.75){
  const wide=map.getSize().x>560;
  for(const [lat,lon,name,show] of [[-7.25,121.1,'Laut Flores',1],[-9.8,122.72,'Laut Sawu',1],[-11.14,124.62,'Laut Timor',0],[-10.82,119.45,'Samudra Hindia',0]]){
   const at=map.latLngToContainerPoint([lat,lon]);
   if((!wide&&!show)||at.x<68||at.x>map.getSize().x-86||at.y<138||at.y>map.getSize().y-86)continue;
   L.marker([lat,lon],{interactive:false,keyboard:false,zIndexOffset:-4000,icon:L.divIcon({className:'seaText',html:name,iconSize:[170,20]})}).addTo(geoLayer);
  }
 }
}
function fitOptions(){
 const mobile=mobileMap.matches;
 const top=mobile?126:72,bottom=mobile?102:85;
 const height=map.getSize().y,extra=Math.min(1,height/(top+bottom+155));
 return {paddingTopLeft:[mobile?24:46,top*extra],paddingBottomRight:[mobile?24:46,bottom*extra],animate:false,maxZoom:13};
}
function initShell(){
 const wide=matchMedia('(min-width: 1400px)'),menu=$('shellMenu');
 const resize=()=>requestAnimationFrame(()=>{
  if(page==='map'&&map){map.invalidateSize({animate:false});regionalPaint()}
  if(page==='province'&&provMap)provMap.invalidateSize({animate:false});
 });
 function expand(open){
  document.body.classList.toggle('nav-expanded',open);
  menu.title=open?'Ciutkan navigasi':'Buka navigasi';
  menu.setAttribute('aria-label',menu.title);
  menu.setAttribute('aria-expanded',String(open));
  resize();
 }
 const auto=()=>expand(wide.matches);
 auto();wide.addEventListener('change',auto);
 mobileMap.addEventListener('change',auto);
 menu.onclick=()=>expand(!document.body.classList.contains('nav-expanded'));
 for(const b of $('mainNav').querySelectorAll('.nav')){
  b.title=b.textContent.trim();
  b.setAttribute('aria-label',b.title);
 }
 const dismiss=()=>{
  if(innerWidth<1200&&document.body.classList.contains('nav-expanded'))expand(false);
 };
 $('mainNav').addEventListener('click',dismiss);
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#mainNav,#shellMenu'))dismiss()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$dlg.open)dismiss()});
 const density=$('density');
 density?.addEventListener('click',()=>{
  const cozy=document.body.classList.toggle('cozy');
  density.setAttribute('aria-pressed',String(cozy));
  density.title=cozy?'Tampilan ringkas':density.getAttribute('aria-label');
  resize();
 });
}
function initStudio(){
 initShell();
 let planResize;
 window.addEventListener('resize',()=>{
  clearTimeout(planResize);
  if(resultMap?.finalPlan)planResize=setTimeout(()=>{
   if(!resultMap?.finalPlan)return;
   map.invalidateSize({pan:false});
   if(resultMap.finalPlan.focus)focusPlanSite(resultMap.finalPlan.focus[0],resultMap.finalPlan.focus);else fitFinalMap();
  },100);
 });
 $('directoryList').addEventListener('click',e=>{
  const entry=e.target.closest('[data-plan-focus],[data-plan-open]');
  if(entry&&resultMap?.finalPlan){
   toggleDirectory(false);
   const item=resultMap.directory[+(entry.dataset.planFocus??entry.dataset.planOpen)];
   if(entry.hasAttribute('data-plan-focus'))item.focus();else item.open();
   return;
  }
  const btn=e.target.closest('[data-result]');
  if(!btn||!resultMap)return;
  const item=resultMap.items[+btn.dataset.result];toggleDirectory(false);
  if(resultMap.recommendations)return item.open();
  if(resultMap.study){
   const a=resultMap.study.g.anchor;
   if(item.origin)regionalFit();
   else map.fitBounds([[a.lat,a.lon],[item.point.lat,item.point.lon]],{...fitOptions(),paddingTopLeft:[62,110],paddingBottomRight:[62,95]});
  }else map.setView([item.point.lat,item.point.lon],15,{animate:false});
  item.open();
 });
 const placeLegend=()=>{const el=$('legend');if(mobileMap.matches)$('mapSub').before(el);else $('moreInfo').before(el)};
 placeLegend();mobileMap.addEventListener('change',placeLegend);
 if(!geoRows)geoRows=regionalSubset();
 $('directoryList').addEventListener('click',e=>{
  const icon=e.target.closest('.quick-focus');
  if(icon){e.stopPropagation();regionalZoom(icon.closest('[data-item]').dataset.item)}
 });
 $('exitFocus').onclick=()=>($('resetFocus')||$('centralBack')||$('exitUnits'))?.click();
 new MutationObserver(()=>{$('exitFocus').hidden=!($('resetFocus')||$('centralBack')||$('exitUnits'))}).observe($('legend'),{childList:true});
 $('brandHome').onclick=()=>goPage('map');
 $('resetRegion').onclick=()=>{geoKab=geoKec='';$('kabZoom').value='';regionalOptions();changeRegion()};
 $('orderResults').onclick=()=>{alphabetic=!alphabetic;regionalList();$('directoryList').scrollTop=0};
 $('dirOpen').onclick=()=>toggleDirectory(true);$('dirClose').onclick=()=>toggleDirectory(false);
 $('fold').onclick=()=>{
  const closed=document.body.classList.toggle('folded');
  $('fold').title=closed?'Buka direktori':'Ciutkan direktori';
  $('fold').setAttribute('aria-label',$('fold').title);
  map.invalidateSize({animate:false});regionalPaint();
 };
 $('exportMenu').onclick=()=>{
  openModal('Atlas Gizi','Ekspor data',
   '<p class="details">Unduh CSV untuk '+esc([geoKec,geoKab].filter(Boolean).join(', ')||'seluruh NTT')+'.</p>'+
   '<div class="download-list">'+[['downloadLocal','Data murid',fmt(geoRows.schools.length)+' SD'],['downloadHubs','SPPG pemasok',fmt(geoRows.centrals.length)+' SPPG'],['downloadRoads','Akses jalan','Periksa dan unduh'],['downloadNetwork','Alokasi semua SD','Seluruh NTT']].map(([id,name,n])=>'<button class="rowbtn" id="'+id+'">'+ico('download')+'<div><b>'+name+'</b><small>'+n+'</small></div>'+ico('right')+'</button>').join('')+'</div>');
  $('downloadLocal').onclick=()=>enrollmentCSV(geoRows.schools,d.config.estimate);
  $('downloadHubs').onclick=()=>centralCSV(geoRows.centrals);
  $('downloadRoads').onclick=inspectSchoolAccess;
  $('downloadNetwork').onclick=()=>regionalExport(run);
 };
 for(const [id,pop] of [['settings','options'],['moreInfo','notes'],['layers','layerMenu']]){
  const btn=$(id),menu=$(pop);
  btn.setAttribute('aria-controls',pop);
  btn.onclick=()=>{closeMenus(pop);menu.hidden=!menu.hidden};
  new MutationObserver(()=>btn.setAttribute('aria-expanded',String(!menu.hidden))).observe(menu,{attributes:true,attributeFilter:['hidden']});
 }
 $('distribution').onclick=()=>{
  if(resultMap?.finalPlan)return togglePlanPriority(false);
  if(resultMap)clearResults(true);
  openFinalMap();
 };
 $('recommendMap').onclick=()=>{
  if(resultMap?.recommendations)return $('distribution').click();
  if(resultMap)clearResults(true);
  openRecommendations();
 };
 document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#options,#settings,#layerMenu,#layers,#notes,#moreInfo'))closeMenus();
 });
 document.addEventListener('click',e=>{const b=e.target.closest('[data-dismiss]');if(b)$(b.dataset.dismiss).hidden=true});
 document.addEventListener('keydown',e=>{
  if($dlg.open)return;
  if(e.key==='Escape'){
   hidePeek();
   if(['options','notes','layerMenu'].some(k=>!$(k).hidden))closeMenus();else toggleDirectory(false);
  }
  if(page==='map'&&e.key==='/'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.target.closest('input,textarea,select')){
   e.preventDefault();if(mobileMap.matches)toggleDirectory(true);else if(document.body.classList.contains('folded'))$('fold').click();
   $('search').focus();$('search').select();
  }
 });
 addEventListener('popstate',()=>{if($dlg.open)$dlg.close();go(routePage(),false)});
 mobileMap.addEventListener('change',()=>{toggleDirectory(false);document.body.classList.remove('folded');if(page==='map')regionalFit()});
}
