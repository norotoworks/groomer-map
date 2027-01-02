// 山の上で電波がなくても開けるように、アプリ一式を端末に保存する。
// ファイルを変えたら V を上げる。
const V='assetsu-48'; // 航空写真（photo-1）と、配車表を読むためのファイル（read-1）は別の入れ物に残すので、版が変わっても取り込み直さない
const FILES=['./','index.html','style.css','app.js','read.js','nippo.js','height.js','snow.js','lines.js','howto.js','use-start.webp','use-work.webp','map-data.js','groomers.js','photo.js','groomer-pb300.webp','groomer-pb300w.webp','groomer-pb600.webp','groomer-pb600w.webp','groomer-df430.webp','terrain.jpg','panel/d-bay.webp','panel/d-bez.webp','panel/d-face.webp','panel/d-hero.webp','panel/d-key.webp','panel/d-keyd.webp','panel/d-keyl.webp','panel/d-keyld.webp','panel/d-keyr.webp','panel/d-keyrd.webp','panel/d-lcd.webp','panel/d-lcs.webp','panel/d-ring.webp','panel/d-tile.webp','panel/d-tray.webp','panel/n-bay.webp','panel/n-bez.webp','panel/n-face.webp','panel/n-hero.webp','panel/n-key.webp','panel/n-keyd.webp','panel/n-keyl.webp','panel/n-keyld.webp','panel/n-keyr.webp','panel/n-keyrd.webp','panel/n-lcd.webp','panel/n-lcs.webp','panel/n-ring.webp','panel/n-tile.webp','panel/n-tray.webp','figures.woff2','manifest.webmanifest','icon-180.png?v=14','icon-192.png?v=14'];
// 画面を開いた時に届いた物は、変わっていないかだけを聞いて使い回す。遅い通信で、同じ物を2回取らないため。うまくいかなければ、全部を取り直す
const all=(c,m)=>c.addAll(FILES.map(f=>new Request(f,{cache:m})));
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>all(c,'no-cache').catch(()=>all(c,'reload'))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('assetsu-')&&n!==V).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)));
});
