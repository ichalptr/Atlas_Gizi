// Carbon detail panel. Reuse the application's live controls and allocations.
(()=>{
 const el=(tag,cls,html='')=>{
  const node=document.createElement(tag);node.className=cls;node.innerHTML=html;return node;
 };
 const heading=text=>el('h3','cd-section',esc(text));
 function capacity(n,limit,count,label,estimated){
  const pct=limit?100*n/limit:0;
  return el('section','cd-capacity',`
   <div class="cd-numbers">
    <div><span>Porsi per hari${estimated?' · estimasi':''}</span><strong>${fmt(n)} <small>/ ${fmt(limit)}</small></strong></div>
    <div><span>Sisa porsi</span><strong>${fmt(limit-n)}</strong></div>
    <div><span>${label}</span><strong>${fmt(count)}</strong></div>
   </div>
   <div class="cd-meter"><span><i style="width:${Math.max(0,Math.min(100,pct))}%"></i></span><b>${pointsFmt(pct)}% terpakai</b></div>`);
 }
 function schools(list,site,budget,selected){
  const lines=list.map(x=>{
   const distance=km(site,x);
   const dist=x.id===site.id?'Pusat':distance===0?'Titik sama':distance<.01?'&lt; 10 m':kmLabel(distance);
   const origin=budget?.original.get(x.id);
   const notes=[x.estimated?'Estimasi':null,budget&&!regionMatch(x)?'Luar wilayah':null,
    origin&&origin.code!==budget.original.get(site.id).code?'Dari '+origin.code:null].filter(Boolean);
   const name=budget||x===selected?esc(x.name):'<button class="cd-school" data-item="'+esc(x.id)+'">'+esc(x.name)+'</button>';
   return `<tr><td>${name}${notes.length?'<small>'+esc(notes.join(' · '))+'</small>':''}</td>
    <td>${fmt(x.students)}</td><td>${x.id===site.id?'<span class="cd-host">Pusat</span>':dist}</td></tr>`;
  });
  return el('table','cd-table','<caption>Sekolah dalam klaster</caption><thead><tr><th>Nama sekolah</th><th>Murid</th><th>Jarak</th></tr></thead><tbody>'+lines.join('')+'</tbody>');
 }
 function setTabs(body,groups,footer){
  const head=body.querySelector('.modal-head');
  const bar=el('div','cd-tabs');bar.setAttribute('role','tablist');bar.setAttribute('aria-label','Rincian');
  const scroll=el('div','cd-content');
  const controls=[],panels=[];
  function select(i,focus){
   controls.forEach((btn,j)=>{
    btn.setAttribute('aria-selected',String(i===j));btn.tabIndex=i===j?0:-1;
    panels[j].hidden=i!==j;
   });
   scroll.scrollTop=0;
   if(focus)controls[i].focus({preventScroll:true});
  }
  for(const [title,...nodes] of groups){
   if(!nodes.some(Boolean))continue;
   const idx=panels.length,btn=el('button','',esc(title)),panel=el('section','cd-panel');
   btn.type='button';btn.id='cd-tab-'+idx;panel.id='cd-panel-'+idx;
   btn.setAttribute('role','tab');btn.setAttribute('aria-controls',panel.id);
   panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',btn.id);panel.tabIndex=0;
   btn.onclick=()=>select(idx,false);
   btn.onkeydown=e=>{
    const n=controls.length;
    const to={ArrowLeft:(idx+n-1)%n,ArrowRight:(idx+1)%n,Home:0,End:n-1}[e.key];
    if(to!=null){e.preventDefault();select(to,true)}
   };
   panel.append(...nodes.filter(Boolean));controls.push(btn);panels.push(panel);
   bar.append(btn);scroll.append(panel);
  }
  body.classList.add('cd-record');
  footer.classList.add('cd-actions');
  body.replaceChildren(head,bar,scroll,footer);
  select(0,false);$dlg.scrollTop=0;head.querySelector('[data-close]').focus({preventScroll:true});
 }
 // Rebuild a linked record from its ID, keeping only the last ten navigation steps.
 function navigate(id,trail,project){
  if(project)directDetail(project);else regionalDetail(id);
  const body=$('modal').querySelector('.cd-record');
  if(!body||!trail.length)return;
  const back=el('button','cd-back',ico('back'));
  const last=trail.at(-1);
  back.title='Kembali ke '+last.label;back.setAttribute('aria-label',back.title);
  back.onclick=()=>{
   navigate(last.id,trail.slice(0,-1),last.project);
   const tab=$('modal').querySelectorAll('[role=tab]')[last.tab];
   if(tab){tab.click();tab.focus({preventScroll:true})}
   const scroller=$('modal').querySelector('.cd-content');
   if(scroller)scroller.scrollTop=last.top;
  };
  body.recordTrail=trail;
  body.querySelector('.modal-head>div').prepend(back);
 }
 globalThis.atlasDetail=(kind,x,budget)=>{
  const body=$('modal').firstElementChild;
  const get=s=>body.querySelector(s),all=s=>Array.from(body.querySelectorAll(s));
  const title=get('.modal-head small'),road=get('.road-note');
  const place=[x.district||x.kec,x.kab].filter(Boolean).join(' · ');
  const zoom=get('[data-zoom]'),footer=get('.modal-actions')||el('div','modal-actions');
  if(kind!=='budget')body.addEventListener('click',e=>{
   const id=e.target.closest('button[data-item]')?.dataset.item;
   if(!id)return;
   e.stopPropagation();
   const step={id:x.id,label:x.name,tab:all('[role=tab]').indexOf(get('[aria-selected=true]')),top:get('.cd-content').scrollTop};
   if(kind==='project')step.project=budget;
   navigate(id,[...(body.recordTrail||[]),step].slice(-10));
  });
  if(kind!=='budget')get('.modal-head>div').append(el('span','cd-place',esc(place)));
  if(zoom){zoom.className='primary';zoom.innerHTML=(kind==='budget'?'Peta alokasi awal':'Fokus di peta')+' '+ico('arrow');footer.append(zoom)}
  if(kind==='project'){
   const r=budget,u=r.original;
   const summary=['Ringkasan',get('.cd-status'),
    capacity(u.n,u.capacity,r.members.length,'Sekolah',r.members.some(s=>s.estimated)),
    r.existing?el('div','cd-distribution','<span>Tambahan layanan langsung <b>'+fmt(r.n)+' porsi</b></span>'):null,
    get('.cd-invest'),get('.fieldlist'),get('.transfer-card'),get('.cd-existing')];
   const view=el('button','','Rencana SPPG '+ico('open'));
   view.onclick=directList;footer.prepend(view);
   setTabs(body,[summary,['Sekolah',get('.cd-recipients')],['Investasi',get('.cd-replaced'),get('.cd-basis')],
    ['Akses',road,get('.cd-survey')]],footer);
  }else if(kind==='school'){
   const a=run.allocations.get(x.id),r=a.row;
   const checks=all('.coincident,.notice.warn');
   const profile=['Sekolah',get('.fieldlist'),...checks,...all(':scope > .details,:scope > .source-link')];
   const access=['Akses',road,get('.capacity-note:not(.road-note)')];
   const groups=[profile,access];
   if(r){
    const isHost=x===r.host;
    title.textContent=(isHost?'Pusat satelit':'Sekolah anggota')+' · '+r.code+' · Simulasi';
    const supply=r.link;
    const meta=el('div','cd-status',
      (r.priority.rank?priorityBadge(r.priority):'<span class="cd-check">Perlu verifikasi</span>')+
      (r.priority.rank?'<span>Peringkat '+fmt(r.priority.rank)+' di NTT</span>':''));
    const supplier=el('div','cd-provider'+(supply?'':' cd-warning'),
     '<span>'+(supply?'SPPG pemasok · '+esc(supply.unit.code):'Belum ada SPPG pemasok')+'</span><b>'+esc(supplyText(r))+'</b>'+clusterFreight(r));

    if(supply){
     const link=el('button','action','Lihat pemasok '+ico('right'));
     link.dataset.item=supply.unit.id;supplier.append(link);
    }
    const cluster=['Klaster',meta,capacity(r.n,r.size.capacity,r.chosen.length,'Sekolah',r.estimated),
      supplier,schools(r.chosen,r.host,null,x),get('.close-pair'),get('#nearAudit')];
    groups.splice(isHost&&!checks.length?0:1,0,cluster);
    groups.splice(2,0,['Prioritas',get('.priority-info')]);
   }
   setTabs(body,groups,footer);
  }else if(kind==='supplier'){
   const rows=centralMembers(x),button=get('#centralMap');
   button.innerHTML='Jaringan di peta '+ico('arrow');footer.append(button);
   title.textContent='SPPG pemasok · '+x.code+' · Simulasi';
   const network=['Jaringan',capacity(x.n,x.capacity,rows.length,'Satelit',x.estimated),
    el('div','cd-distribution','<span>Langsung <b>'+fmt(x.directN)+'</b></span><span>Ke satelit <b>'+fmt(satelliteDemand(x))+'</b></span>'),
    heading('Satelit yang dipasok'),...all('.rowbtn')];
   setTabs(body,[network,['Profil SPPG',get('.fieldlist'),get('.capacity-note:not(.road-note)')],['Akses',road]],footer);
  }else if(kind==='point'){
   setTabs(body,[['SPPG',get('.fieldlist'),...all(':scope > .details')],['Akses',road]],footer);
  }else if(kind==='budget'){
   const sections=all('.budget-detail > h3'),supply=sections[1];
   const summary=['Investasi',get('.cost-summary'),get('.cost-exclusion'),sections[0],
     ...all('.budget-detail > p:not(.cost-exclusion)').filter(node=>node!==supply.nextElementSibling),
     get('.fieldlist'),get('details:not(.school-summary)')];
   const plan=['Sekolah',capacity(x.n,SATELLITE_MAX,x.members.length,'Sekolah',x.members.some(s=>s.estimated)),schools(x.members,x.site,budget)];
   const source=['SPPG pemasok',supply,supply.nextElementSibling,all('.fieldlist')[1]];
   setTabs(body,[summary,plan,source],footer);
  }
 };
})();
