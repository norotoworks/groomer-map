// 山の上で電波がなくても開けるように、アプリ一式を端末に保存する。
// ファイルを変えたら V を上げる。
const V='assetsu-31'; // 航空写真（photo-1）と、配車表を読むためのファイル（read-1）は別の入れ物に残すので、版が変わっても取り込み直さない
const FILES=['./','index.html','style.css','app.js','read.js','nippo.js','height.js','snow.js','lines.js','map-data.js','groomers.js','photo.js','groomer-pb300.webp','groomer-pb300w.webp','groomer-pb600.webp','groomer-pb600w.webp','groomer-df430.webp','terrain.jpg','figures.woff2','manifest.webmanifest','icon-180.png','icon-192.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('assetsu-')&&n!==V).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)));
});
