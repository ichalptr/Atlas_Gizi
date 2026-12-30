// Local launcher. Keep the PHP development server on the loopback interface.
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const base = __dirname;
const port = Number(process.argv[2] || 8127);
if(!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Port tidak valid');
const url = 'http://127.0.0.1:'+port+'/peta';
async function probe(timeout=2500){
  try {
    const res=await fetch(url,{signal:AbortSignal.timeout(timeout),redirect:'error'});
    const html=await res.text();
    if(res.ok && html.includes('data-page') && html.includes('Atlas Gizi')) return true;
    throw Error('Port '+port+' sudah dipakai atau Atlas gagal memuat. Lihat storage/logs.');
  } catch(e) {
    if(e.cause?.code==='ECONNREFUSED')return false;
    throw e;
  }
}
(async()=>{
  if(!await probe()){
    const phpPath='C:\\laragon\\bin\\php\\php-8.3.26-Win32-vs16-x64\\php.exe';
    const log=fs.openSync(path.join(base,'storage/logs/atlas-server-'+port+'.log'),'a');
    const child=spawn(fs.existsSync(phpPath)?phpPath:'php.exe',[
       '-S','127.0.0.1:'+port,'../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php'
    ],{cwd:path.join(base,'public'),windowsHide:true,detached:true,stdio:['ignore',log,log]});
    await new Promise((ok,fail)=>{child.once('spawn',ok);child.once('error',fail)});
    child.unref();
    fs.closeSync(log);
    console.log('PID server Atlas: '+child.pid);
    for(let i=0;i<12;i++){
      await new Promise(r=>setTimeout(r,500));
      if(await probe(15000)){console.log(url);return}
    }
    throw Error('Server belum siap. Periksa storage/logs/.');
  }
  console.log(url);
})().catch(e=>{console.error("Port "+port+" tidak siap. "+e.message);process.exitCode=1});

