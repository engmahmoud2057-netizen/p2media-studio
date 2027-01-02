// Offline sales demo. Only selected example fields and public assets leave this build.
import {readFile,writeFile} from 'node:fs/promises';
import {preview} from '../../public/astra/preview.js';
const read=(path,encoding='utf8')=>readFile(new URL(path,import.meta.url),encoding);
const asset=(name,encoding)=>read('../../public/astra/assets/'+name,encoding);
const {astra}=preview('tamanina_space',1);
const demo={
 channel:astra.name,title:astra.episode,
 snapshots:astra.history.map(({snapshot_date,views_28d,subscribers,watch_hours_28d,avg_pct_viewed})=>
  [snapshot_date,views_28d,subscribers,watch_hours_28d,avg_pct_viewed]).reverse()
};
let html=await read('template.html');
for(const [file,type] of Object.entries({'manrope.woff2':'font/woff2','vazir.woff2':'font/woff2','lake.jpg':'image/jpeg','pose.png':'image/png'})){
 html=html.replaceAll('@'+file,'data:'+type+';base64,'+await asset(file,'base64'));
}
const licenses=await Promise.all(['manrope','vazirmatn','three'].map(n=>asset(n+'-LICENSE.txt')));
for(const [key,value] of Object.entries({DEMO:JSON.stringify(demo).replaceAll('<','\\u003c'),CSS:await read('client.css'),UI:await read('client.js'),ORBIT:(await asset('orbit.js')).replace(/<\/script/gi,'<\\/script'),LICENSE:licenses.join('\n')})){
 html=html.replace('@@'+key+'@@',()=>value);
}
await writeFile(process.argv[2]||'Astra-Client.html',html);
