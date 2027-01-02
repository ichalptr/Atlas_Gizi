document.querySelectorAll('i[data-i]').forEach(i=>i.outerHTML=ico(i.dataset.i));
function goPage(next){go(next);if(next==='map')openFinalMap()}
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>goPage(b.dataset.page));
$('topAction').onclick=()=>goPage(page==='map'?'analysis':'map');
$('priorityMap').onclick=()=>togglePlanPriority($('priorityMap').getAttribute('aria-pressed')!=='true');
$('layers').onclick=()=>$('layerMenu').hidden=!$('layerMenu').hidden;
$('layerMenu').onchange=e=>{
 if(!e.target.dataset.layer)return;
 flags[e.target.dataset.layer]=e.target.checked;
 regionalPaint();
};
function showSPPG(view='all'){
 if(!resultMap?.finalPlan){
  if(resultMap)clearResults(true);
  openFinalMap();
 }
 resultMap.finalPlan.options.priority=false;resultMap.finalPlan.options.unitView=view;
 tab='units';$('search').value='';listFinalMap();
}
for(const name of ['schools','clusters','units']){
 $(name==='clusters'?'clusterTab':name+'Tab').onclick=()=>{
  if(name==='units')return showSPPG();
  if(resultMap?.finalPlan){tab=name;$('search').value='';listFinalMap();return}
  if(resultMap)clearResults(true);
  if(tab!==name)geoFocus='';
  tab=name;$('search').value='';flags[name==='units'?'units':'schools']=true;
  $('layerMenu').hidden=true;
  regionalList();$('directoryList').scrollTop=0;regionalPaint();
 };
}
$('search').oninput=regionalList;
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-close'))$dlg.close();
 if(b.dataset.access)focusAccess(b.dataset.access);
 if(b.dataset.item)regionalDetail(b.dataset.item);
 if(b.dataset.zoom){toggleDirectory(false);regionalZoom(b.dataset.zoom)}
});
$dlg.addEventListener('click',e=>{if(e.target===$dlg)$dlg.close()});
if (networkEditor) {
    const qs = new URLSearchParams(location.search);
    geoKab = qs.get('kab') || '';
    geoKec = qs.get('kec') || '';
    page = workspace.page;
    d = { config: workspace.settings.config };
    document.body.dataset.view = page;
} else {
    loadRegional();
    initStudio();
    go(routePage(), false);
}
document.body.removeAttribute('data-starting');
$('startup').remove();
