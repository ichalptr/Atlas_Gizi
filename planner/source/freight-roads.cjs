// Build once from the bundled OSM snapshot. No external router at page load.
const fs=require('node:fs'),path=require('node:path');
module.exports=function buildAccess(roads,network,local){
 const engine=['roads.js','regional.js','remote.js'].map(f=>fs.readFileSync(path.join(__dirname,f),'utf8')).join('\n');
 const {makeRoadIndex,remoteWay,remoteGraph,located,limit}=new Function(engine+';return {makeRoadIndex,remoteWay,remoteGraph,located,limit:remoteLimits.accessM}')();
 const index=makeRoadIndex(roads);
 // Port references from Mapcarta / OpenStreetMap W1577473168 and W1577619972.
 const ports={bolok:{lat:-10.21991,lon:123.51931,land:'timor'},hansisi:{lat:-10.18216,lon:123.49792,land:'Kab. Kupang-1'}};
 const sources=network.units.map(u=>located(u)?u:u.anchor?{lat:u.anchor[0],lon:u.anchor[1],land:u.land}:null).filter(Boolean);
 const key=p=>p.lat+','+p.lon;
 const origins=new Set([...sources,ports.hansisi].map(key));
 const points=new Map([...network.schools,...local,...sources,...Object.values(ports)].map(p=>[key(p),p]));
 const proxyLimit=1000;
 const snaps=[],nodes={},distance={},reach={};
 for(const [id,p] of points){
  const hit=index.nearest(p,3000,remoteWay);
  distance[id]=hit?Math.round(hit.dist):null;
  if(!hit||hit.dist>(origins.has(id)?proxyLimit:limit))continue;
  nodes[id]=snaps.length;
  snaps.push({...hit,id,node:-1-snaps.length});
 }
 const graph=remoteGraph(index.find(118,-12,127,-7,remoteWay),snaps);
 // Only keep reachable stops. Search follows one-way rules without the meal delivery time limit.
 for(const a of snaps){
  if(!origins.has(a.id))continue;
  const stack=[a.node],visited=new Set(stack),dest=[];
  while(stack.length){
   const node=stack.pop();
   if(node<0)dest.push(-1-node);
   for(const edge of graph.get(node)||[]){
    if(visited.has(edge.to))continue;
    visited.add(edge.to);stack.push(edge.to);
   }
  }
  reach[a.id]=dest.sort((a,b)=>a-b);
 }
 return {ports,limit,proxyLimit,nodes,distance,reach};
};
