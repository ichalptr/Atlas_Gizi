// Store OSM ways in a geographic grid. Only project ways intersecting the viewport.
const roadKinds={
 motorway:[0,'Jalan bebas hambatan'],trunk:[0,'Jalan utama'],primary:[0,'Jalan primer'],
 secondary:[1,'Jalan sekunder'],tertiary:[1,'Jalan tersier'],
 residential:[2,'Jalan permukiman'],unclassified:[2,'Jalan lokal'],living_street:[2,'Jalan lingkungan'],
 service:[3,'Jalan akses'],road:[3,'Jalan belum terklasifikasi'],busway:[3,'Jalur bus'],
 track:[4,'Jalan kebun / trek'],path:[5,'Jalur setapak'],pedestrian:[5,'Jalur pejalan kaki'],
 footway:[5,'Jalan setapak'],steps:[5,'Tangga'],cycleway:[5,'Jalur sepeda'],bridleway:[5,'Jalur berkuda'],
 corridor:[5,'Koridor'],river:[6,'Sungai'],stream:[7,'Anak sungai'],canal:[7,'Kanal']
};
const surfaceNames={asphalt:'Aspal',paved:'Diperkeras',unpaved:'Belum diperkeras',concrete:'Beton',
 gravel:'Kerikil',fine_gravel:'Kerikil halus',compacted:'Dipadatkan',dirt:'Tanah',ground:'Tanah',
 paving_stones:'Paving',sand:'Pasir',grass:'Rumput',earth:'Tanah',mud:'Lumpur',rock:'Batu'};
const accessNames={private:'Pribadi',no:'Dilarang',yes:'Diizinkan',destination:'Hanya tujuan setempat',
 permissive:'Dengan izin pemilik',customers:'Khusus pelanggan',delivery:'Khusus pengiriman',agricultural:'Khusus pertanian'};
const roadRestriction=p=>['access','vehicle','motor_vehicle','hgv'].some(k=>p[k]&&!['yes','permissive','designated'].includes(p[k]))||!!(p.maxweight||p.maxwidth);
const roadTitle=w=>w.tags.name||w.tags.ref||w.label;
function makeRoadIndex(data){
 const grid=new Map(),key=(i,j)=>i*10000+j,cell=x=>Math.floor(x*25);
 let count=0;
 for(const [id,kind,encoded,tags] of data.ways){
  const [level,label]=roadKinds[kind.replace(/_link$/,'')];
  const xy=new Int32Array(encoded.length);
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,x=0,y=0,k=0,n=0;
  function delta(){
   let num=0,shift=0,b;
   do{b=encoded.charCodeAt(k++)-63;num|=(b&31)<<shift;shift+=5}while(b>=32);
   return (num>>>1)^-(num&1);
  }
  while(k<encoded.length){
   x+=delta();y+=delta();xy[n++]=x;xy[n++]=y;
   minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }
  const way={id,level,label,kind,tags,points:xy.slice(0,n),restricted:roadRestriction(tags),
   west:minX/1e5,east:maxX/1e5,south:minY/1e5,north:maxY/1e5};
  if(level<6)count++;
  for(let i=cell(way.west);i<=cell(way.east);i++)for(let j=cell(way.south);j<=cell(way.north);j++){
   const index=key(i,j);
   if(!grid.has(index))grid.set(index,[]);
   grid.get(index).push(way);
  }
 }
 function find(west,south,east,north,accept){
  const results=new Set();
  for(let i=cell(west);i<=cell(east);i++)for(let j=cell(south);j<=cell(north);j++){
   for(const w of grid.get(key(i,j))||[]){
    if(!results.has(w)&&w.east>=west&&w.west<=east&&w.north>=south&&w.south<=north&&accept(w))results.add(w);
   }
  }
  return results;
 }
 // Distance to the closest point on a segment, not just the nearest OSM vertex.
 function nearest(p,meters,accept=w=>w.level<=3&&w.kind!=='busway'&&!w.restricted){
  const sy=111195,sx=sy*Math.cos(p.lat*Math.PI/180);
  const candidates=find(p.lon-meters/sx,p.lat-meters/sy,p.lon+meters/sx,p.lat+meters/sy,accept);
  let best,dist=meters;
  for(const way of candidates){
   const v=way.points;
   let x=(v[0]/1e5-p.lon)*sx,y=(v[1]/1e5-p.lat)*sy;
   for(let i=2;i<v.length;i+=2){
    const u=(v[i]/1e5-p.lon)*sx,t=(v[i+1]/1e5-p.lat)*sy,dx=u-x,dy=t-y;
    const k=Math.max(0,Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy||1)));
    const a=x+k*dx,b=y+k*dy,delta=Math.hypot(a,b);
    if(delta<dist){dist=delta;best={way,dist,segment:i,fraction:k,lat:p.lat+b/sy,lon:p.lon+a/sx}}
    x=u;y=t;
   }
  }
  return best;
 }
 return {count,find,nearest,timestamp:data.timestamp};
}
