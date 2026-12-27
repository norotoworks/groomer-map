// 圧雪車日報の用紙を描いて、印刷できるPDFにする。
// 位置と大きさはすべてミリ。実物の用紙を測った値なので、印刷すると枠の位置が用紙とそろう。
window.NIPPO=(()=>{
'use strict';
const WX=['晴','曇','雨','雪','吹雪','霧'],OTH=['CAT','コマツ','クローラー','SM','キャリバー','他'],KIND=['PB','大','プリ'],
  CHK=['E OIL・G OIL・作動油','冷却水','灯火類・電気系統','ベルト類摩耗・張り具合','タイヤ（ホイルの亀裂・空気圧等）','作業装置（ブレード・ミル等）','足回り（キャタピラ・スプルケット等）','各部グリスアップ'];
const COLS=7,TIMES=3,ROWS=4; // 給油場所の列／1か所に書ける給油の回数／作業内容の行
const K=300/25.4,W=Math.round(210*K),H=Math.round(297*K); // 300dpi の A4
const GO='"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",Meiryo,sans-serif',MARU='"Hiragino Maru Gothic ProN","M PLUS Rounded 1c",'+GO;
const THICK=5,MID=3,THIN=2; // 線の太さ（ドット）

function draw(g,d){
  const R=Math.round;
  const hl=(y,x0,x1,w)=>g.fillRect(R(x0*K-w/2),R(y*K-w/2),R((x1-x0)*K+w),w),vl=(x,y0,y1,w)=>g.fillRect(R(x*K-w/2),R(y0*K-w/2),w,R((y1-y0)*K+w));
  const box=(x0,y0,x1,y1,w=THICK)=>{hl(y0,x0,x1,w);hl(y1,x0,x1,w);vl(x0,y0,y1,w);vl(x1,y0,y1,w)};
  const font=(z,o)=>g.font=`${o.b||400} ${z*K}px ${o.f||GO}`,wide=(s,z,o={})=>{font(z,o);return g.measureText(s).width/K};
  function put(s,x,y,z,o={}){ // z:文字の大きさ　o.a:'l' 左寄せ 'r' 右寄せ　o.w:この幅に収める（横に縮め、足りなければ小さくする）　o.j:この幅ちょうどにする
    s=String(s??'');if(!s)return;let w=wide(s,z,o),k=o.j?o.j/w:o.w&&w>o.w?o.w/w:1;if(!o.j&&k<.66){z*=k/.66;k=.66}
    font(z,o);g.save();g.translate(x*K,(y+z*.37)*K);g.scale(k,1);g.textAlign=o.a==='l'?'left':o.a==='r'?'right':'center';g.fillText(s,0,0);g.restore();
  }
  const sp=(s,x0,x1,y,z,o)=>[...s].forEach((c,i,a)=>put(c,a.length>1?x0+(x1-x0)*i/(a.length-1):(x0+x1)/2,y,z,o)); // 1文字ずつ、中心が x0 から x1 まで等間隔になるように置く
  const ring=(x,y,rx,ry)=>{g.beginPath();g.ellipse(x*K,y*K,rx*K,ry*K,0,0,7);g.lineWidth=4;g.stroke()};
  const tick=(x,y)=>{g.beginPath();g.moveTo((x-1.7)*K,(y-.1)*K);g.lineTo((x-.4)*K,(y+1.4)*K);g.lineTo((x+2)*K,(y-1.8)*K);g.lineWidth=6;g.lineCap=g.lineJoin='round';g.stroke()};
  const V={b:600}; // 書き込む文字は、用紙の文字より少し太くする
  function split(s,z,ws){ // 文章を、行ごとの幅 ws に合わせて分ける。入りきらなければ null
    font(z,V);const L=[];
    for(const p of s.split('\n')){let l='';for(const c of p){if(L.length<ws.length&&g.measureText(l+c).width>ws[L.length]*K&&!/[、。，．）」・ー]/.test(c)){L.push(l);l=''}l+=c}L.push(l)}
    return L.length>ws.length?null:L;
  }
  const cut=(s,z,ws)=>{for(let t=s;;){t=t.slice(0,Math.floor(t.length*.95));const L=split(t+'…',z,ws);if(L)return L}}; // 入る所までで切る
  function para(s,X,x1,Y,z){ // 罫線の行に合わせて文章を入れる。長いときは、1行の中に2段、3段で入れる
    s=s.trim();if(!s)return;const gap=Y[1]-Y[0];
    for(const n of[1,2,3]){
      const q=z*[1,.66,.45][n-1],ws=Y.flatMap((_,i)=>Array(n).fill(x1-X[i])),L=split(s,q,ws)||n===3&&cut(s,q,ws);
      if(L){L.forEach((l,i)=>{const r=Math.floor(i/n);put(l,X[r],Y[r]+gap*((i%n+.5)/n-.5),q,{...V,a:'l',w:x1-X[r]})});return}
    }
  }
  function cell(s,x0,x1,y,z,h){ // 1つの欄に入れる。横に縮めても入らなければ、2段、3段にする
    s=String(s||'').replace(/\s*\n\s*/g,'　').trim();if(!s)return;const w=x1-x0;if(wide(s,z,V)*.72<=w){put(s,x0,y,z,{...V,a:'l',w});return}
    for(const n of[2,3]){const q=z*[.66,.45][n-2],ws=Array(n).fill(w),L=split(s,q,ws)||n===3&&cut(s,q,ws);if(L){L.forEach((l,i)=>put(l,x0,y+h*((i+.5)/L.length-.5),q,{...V,a:'l',w}));return}}
  }
  const hr=v=>v==null?'':v.toFixed(1),hms=t=>/^\d+:\d+$/.test(t||'')?[String(+t.split(':')[0]),t.split(':')[1]]:['',''];

  g.fillStyle='#fff';g.fillRect(0,0,W,H);g.fillStyle=g.strokeStyle='#000';g.textBaseline='alphabetic';
  if(d.demo){put('見本',34,18.6,6,{b:700});box(26,14,42,23,MID)}

  /* 題と班長印 */
  sp('圧雪車日報',68.3,99.1,18.6,7.5,{f:MARU,b:700});sp('兼出勤簿',114.7,138.1,18.6,7.5,{f:MARU,b:700});
  box(185.4,12,201.7,33.1);hl(16.25,185.4,201.7,THIN);put('班長印',193.5,14.1,2.9);

  /* 日付と天気 */
  box(21.9,24.6,185.4,33.1);vl(111.8,24.6,33.1,THICK);
  put('20',26.3,29.2,3.3,{b:700});for(const[s,x]of[['年',42.5],['月',66.9],['日',91.5],['曜',107.9]])put(s,x,29.2,3.3,{b:600});
  for(const[s,x]of[[d.y,35],[d.m,54.6],[d.d,79.6],[d.w,99.8]])put(s,x,29.1,5,V);
  put('天',114.9,29,3.3);put('気',120.8,29,3.3);put('（',126,29,3.6);put('）',183.4,29,3.6);
  WX.forEach((s,i)=>{const x=[131.4,137.5,143.7,149.9,157.9,165.9][i];put(s,x,29,3.3);if(d.wx.includes(s))ring(x,29,i===4?4.4:2.9,2.9)});
  put(d.wo,175.8,29,3.2,{...V,w:12.4});

  /* 勤務時間と氏名 */
  box(21.9,34.4,201.6,50.6);hl(42.6,21.9,111.8,THIN);vl(111.8,34.4,50.6,THICK);vl(136.2,34.4,50.6,THIN);
  [39,47].forEach((y,i)=>{put('勤務時間（',23.2,y,3.1,{a:'l',j:14});put('：',50.7,y,3.1);put('出勤',67.4,y,3.1,{j:5.6});put('：',86.3,y,3.1);put('退勤）',102.7,y,3.1,{a:'l',j:7.6});
    const[a,b]=d.duty[i]||[],[p,q]=hms(a),[r,s]=hms(b);for(const[v,x]of[[p,44.4],[q,57.2],[r,80],[s,93.2]])put(v,x,y-.1,4.8,V)});
  sp('氏名',119.3,128.5,42.5,5);put(d.name,139.5,42.5,7,{...V,a:'l',w:60});

  /* 運転した車両 */
  box(21.9,51.8,201.6,59.1);vl(46.5,51.8,59.1,THIN);vl(111.8,51.8,59.1,THICK);vl(128.1,51.8,59.1,THIN);vl(152.5,51.8,59.1,THIN);
  sp('圧雪車以外の',26.4,41.9,54,2.8);sp('運転車両',28.2,40.4,57.2,2.8);
  OTH.forEach((s,i)=>{const[x,w]=[[50.2,6],[59.4,5.6],[69.4,9.9],[78.9,4.6],[88.4,10.4],[98,3.2]][i];put(s,x,55.5,3.4,{j:w});if(d.oth.includes(s))ring(x,55.5,w/2+.7,2.9)});
  for(const x of[54.6,63.3,75.6,82.3,95])put('・',x,55.5,3.4);
  put('運転車両',120,55.5,3.6,{j:14.4});KIND.forEach((s,i)=>{const[x,w]=[[131.3,4.6],[139.3,3.4],[147.7,5.8]][i];put(s,x,55.5,3.6,{j:w});if(d.kind===s)ring(x,55.5,w/2+1.1,2.9)});for(const x of[135.6,143])put('・',x,55.5,3.6);
  put('－',173,55.5,3.6);sp('号車',192.2,197.6,55.4,5.4);put(d.pre,162.5,55.4,5.2,{...V,w:16});put(d.no,182,55.4,5.6,{...V,w:13});

  /* 給油場所 */
  const cx=i=>30.1+24.485*i;
  box(21.9,62,201.5,115.7);hl(69.3,21.9,201.5,THICK);hl(73.7,30.1,201.5,THIN);hl(79.6,21.9,201.5,THICK);for(const y of[86.4,93.2,100])hl(y,21.9,201.5,THIN);hl(106.6,21.9,201.5,8);for(let i=0;i<COLS;i++)vl(cx(i),69.3,115.7,THICK);
  sp('給油場所',83.9,133.4,65.8,3.9);put('給油の有無',167.3,65.7,3.4,{b:600,j:17.6});put('無し',189.3,65.7,3.7,{j:7.1});if(d.none)ring(189.3,65.7,5.2,2.9);
  ['1','2','3','計'].forEach((s,i)=>put(s,26.1,83.1+6.8*i,4));put('アド',26,109.4,2.9,{j:4.4});put('ブルー',25.9,113.1,2.9,{j:6.6});
  d.st.slice(0,COLS).forEach((s,i)=>{const x=cx(i+.5),n=[...s.n].length;put(s.p,x,71.6,2.8,{w:22.6});
    n===2?sp(s.n,x-4.4,x+4.4,76.6,3.7):n===3?sp(s.n,x-4.5,x+4.5,76.6,3.7):put(s.n,x,76.6,3.7,{w:22});
    const L=s.l.slice(0,TIMES).map(String);if(s.l.length>TIMES)L[TIMES-1]=s.l.slice(TIMES-1).join('＋');L.forEach((v,j)=>put(v,x,82.9+6.8*j,4.8,{...V,w:22}));if(s.l.length)put(s.sum,x,103.3,4.8,{...V,w:22});
    if(s.a)put(s.a,x,111.1,4.8,V);else if(!s.ad)hl(111.2,x-1.3,x+1.3,5)});

  /* アワーメーター */
  box(21.9,117.2,201.6,152.4);hl(124,21.9,201.6,MID);hl(130.6,21.9,201.6,THICK);hl(137.8,21.9,201.6,THIN);hl(145.1,21.9,201.6,THIN);
  for(const[x,w]of[[46.4,THICK],[79.1,THICK],[136,THICK],[168.7,THICK]])vl(x,124,152.4,w);vl(111.2,117.2,152.4,MID);vl(112,117.2,152.4,MID);
  put('ゲレンデ整備車輌 アワーメーター',65.2,120.6,3.8,{j:47.8});put('ウインチ稼働アワーメーター',156.7,120.6,3.6,{j:35.8});
  [[34.3,62.8,95.4,d.hm],[124,152.4,185.2,d.wm]].forEach(([x,a,b,M])=>{
    put('始業時（A）',x,134.2,3.3,{b:600,j:16.4});put('終業時（B）',x,141.4,3.3,{b:600,j:16.4});put('稼働時間（B-A）',x,148.7,3.3,{b:600,j:23.4});
    [a,b].forEach((X,i)=>{put(`第${i+1}出動`,X,127.3,3.4,{j:13.2});const m=M[i];if(!m)return;put(hr(m.a),X,134.1,5,V);put(hr(m.b),X,141.4,5,V);if(m.a!=null&&m.b!=null)put(hr(Math.round((m.b-m.a)*10)/10),X,148.7,5,V)})});

  /* 作業内容 */
  box(21.9,154.5,201.4,211.4);hl(160.8,21.9,201.4,THICK);for(const y of[167.1,173.5,179.8])hl(y,21.9,201.4,THIN);hl(186.1,21.9,201.4,THICK);for(const y of[192.3,198.6,204.9])hl(y,30.1,201.4,THIN);vl(30.1,160.8,211.4,THICK);vl(103.5,160.8,186.1,THIN);
  sp('作業内容',88.8,135,157.5,3.7);[...'作業内容備考'].forEach((c,i)=>put(c,26.1,189.9+3.56*i,3));
  for(let i=0;i<ROWS;i++){const y=164+6.33*i,w=d.work[i];put(i+1,26.1,y,3.7);for(const[s,x]of[['時',47.3],['分',63.9],['～',67.8],['時',84.4],['分',101]])put(s,x,y,3.4);
    if(w){const[a,b]=hms(w.a),[p,q]=hms(w.b);for(const[v,x]of[[a,39.5],[b,56],[p,76.6],[q,93.2]])put(v,x,y-.1,4.6,V);cell(w.t,105.3,200.2,y,4.2,6)}}
  para(d.note,[31.8,31.8,31.8,31.8],200.2,[189.2,195.5,201.8,208.1],3.9);

  /* 日常点検記録 */
  box(21.9,214.2,201.5,291.6);hl(221.1,21.9,201.5,MID);for(const y of[228.3,234.5,240.7,246.9,253,259.2,265.4])hl(y,21.9,201.5,THIN);hl(271.5,21.9,201.5,THICK);for(const y of[277.8,284.7])hl(y,21.9,201.5,THIN);
  vl(62.8,214.2,271.5,THIN);vl(111.6,214.2,271.5,THIN);for(const x of[70.6,127.6]){vl(x,214.2,271.5,MID);vl(x+.65,214.2,271.5,MID)}
  sp('日常点検記録',32.3,52.9,217.7,2.9);put('確認',67,217.7,2.9,{j:5.4});sp('補充／交換品',80.4,100.4,217.7,2.9);sp('数量',117,122.8,217.7,2.9);sp('整備内容',151,178.3,217.7,2.9);
  CHK.forEach((s,i)=>{const y=[224.8,231.5,237.6,243.8,250,256.1,262.3,268.5][i],c=d.chk[i]||{};
    i===1?sp(s,28.8,56.5,y,3):i===2?sp(s,28,57.2,y,3):i===7?(sp('各部',26.9,33,y,3),sp('グリスアップ',38.6,58,y,3)):put(s,42.5,y,3,{j:[31.3,0,0,32.4,37.2,37.2,37.2][i]});
    if(c.ok)tick(66.8,y);cell(c.p,72.8,110.8,y,3.6,5.6);cell(c.q,112.6,126.8,y,3.6,5.6);cell(c.w,129.8,200.4,y,3.6,5.6)});
  put('点検整備記録',22.8,274.7,3.7,{a:'l',j:22.8});put('：',47.9,274.7,3.7);para(d.rec,[51,24,24],200.2,[274.7,281.3,288.1],3.9);
}

async function render(d,see){ // 用紙1枚を画像にする。see:画面に出す画像も作る
  const c=document.createElement('canvas'),g=c.getContext('2d'),jpg=()=>new Promise(r=>c.toBlob(r,'image/jpeg',.92));c.width=W;c.height=H;draw(g,d);
  const o={see:see?await jpg():null,...(await gray(g)||{})};if(!o.data){o.data=o.see||await jpg();o.kind='/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode'}
  c.width=c.height=0;return o;
}
async function gray(g){ // 16段階の灰色にして圧縮する。文字の縁がにじまず、JPEGよりずっと小さい。使えない端末ではJPEGのままにする
  try{const w=W/2,b=new Uint8Array(w*H),N=438;
    for(let y=0;y<H;y+=N){const h=Math.min(N,H-y),p=g.getImageData(0,y,W,h).data;for(let i=0,j=y*w,n=W*h*4;i<n;i+=8)b[j++]=p[i]&240|p[i+4]>>4}
    return{data:await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate'))).blob(),kind:'/ColorSpace/DeviceGray/BitsPerComponent 4/Filter/FlateDecode'}}catch(e){return null}
}
function pdf(P){ // 用紙の画像を、A4のページにして1つのPDFにまとめる
  const parts=[],at=[];let n=0;const E=new TextEncoder(),add=x=>{const b=typeof x==='string'?E.encode(x):x;parts.push(b);n+=b.size??b.length},obj=(...x)=>{at.push(n);add(`${at.length} 0 obj\n`);x.forEach(add);add('\nendobj\n')},A4='595.28 0 0 841.89';
  add('%PDF-1.4\n');add(new Uint8Array([37,226,227,207,211,10]));
  obj('<</Type/Catalog/Pages 2 0 R>>');obj(`<</Type/Pages/Count ${P.length}/Kids[${P.map((_,i)=>`${3+3*i} 0 R`).join(' ')}]>>`);
  P.forEach((b,i)=>{const s=`q ${A4} 0 0 cm /I Do Q`;
    obj(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${5+3*i} 0 R>>>>/Contents ${4+3*i} 0 R>>`);obj(`<</Length ${s.length}>>\nstream\n${s}\nendstream`);
    obj(`<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}${b.kind}/Length ${b.data.size}>>\nstream\n`,b.data,'\nendstream')});
  const x=n;add(`xref\n0 ${at.length+1}\n0000000000 65535 f \n${at.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<</Size ${at.length+1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
  return new Blob(parts,{type:'application/pdf'});
}
return{WX,OTH,KIND,CHK,COLS,ROWS,render,pdf};
})();
