// 走った線の計算：通った所を順に並べる、担当ごとに分ける、止まっていた時間を飛ばして再生する、渡すファイルを読み書きする（画面は app.js）
// 線は {t:はじまりの時刻(ms),g:0なら移動だけ,w:幅(m),p:[x,y,…],s:[はじまりからの秒,…]}
window.LINES=(()=>{
const BACK=60,REST=12,num=v=>typeof v==='number'&&isFinite(v),r1=v=>Math.round(v*10)/10; // BACK:コースの外に出ても、この秒数までに戻れば続きとみる（旋回や切り返し）　REST:これより長く点がないときは、止まっていたとみて飛ばす
function secs(k){ // 点ごとの秒。秒を残していない古い記録は、時速10kmほどで走ったとみる
  if(k.s)return k.s;let m=0;const s=[0];for(let i=2;i<k.p.length;i+=2)s.push((m+=Math.hypot(k.p[i]-k.p[i-2],k.p[i+1]-k.p[i-1]))/2.8);return s;
}
const len=k=>{let m=0;for(let i=2;i<k.p.length;i+=2)m+=Math.hypot(k.p[i]-k.p[i-2],k.p[i+1]-k.p[i-1]);return m},long=ch=>ch.reduce((m,k)=>k.g===0?m:m+len(k),0);
const bbox=k=>{const b=k.bb=[1e9,1e9,-1e9,-1e9];for(let i=0;i<k.p.length;i+=2){b[0]=Math.min(b[0],k.p[i]);b[1]=Math.min(b[1],k.p[i+1]);b[2]=Math.max(b[2],k.p[i]);b[3]=Math.max(b[3],k.p[i+1])}return k};
function cut(ch,inside){ // 圧雪した線のうち、inside(x,y) の中を走った所
  const out=[];
  for(const k of ch){if(k.g===0)continue;const n=k.p.length/2,s=secs(k);let a=-1,b=-1;
    const put=()=>{if(a>=0&&b-a>1){const i=Math.max(0,a-2),j=Math.min(n-1,b+2),q=bbox({t:k.t+s[i]*1e3,g:1,w:k.w,...(k.e?{e:1}:{}),p:k.p.slice(2*i,2*j+2),s:s.slice(i,j+1).map(v=>v-s[i])});if(len(q)>=15)out.push(q)}a=-1};
    for(let i=0;i<n;i++)if(inside(k.p[2*i],k.p[2*i+1])){if(a<0)a=i;b=i}else if(a>=0&&s[i]-s[b]>BACK)put();
    put()}
  return out.sort((a,b)=>a.t-b.t);
}
function visits(ch,at,min,keep){ // 線が通った所を、走った順に並べる。at(x,y):そこの番号（どこでもなければ -1）　min:中を走った長さ（m）がこれより短い所は、通り抜けとみて飛ばす　keep:これより小さい番号は、いちばん長い1回を残す　戻り値:[{n:番号,a:入った時刻,b:出た時刻,m:中を走った長さ,x,y:入った位置}]
  let V=[];for(const k of ch){const s=secs(k),p=k.p;let was=-1;
    for(let i=0;i<s.length;i++){const n=at(p[2*i],p[2*i+1]),t=k.t+s[i]*1e3,v=V.at(-1);if(n>=0){const m=n===was?Math.hypot(p[2*i]-p[2*i-2],p[2*i+1]-p[2*i-1]):0;if(v?.n===n){v.b=t;v.m+=m}else V.push({n,a:t,b:t,m,x:p[2*i],y:p[2*i+1]})}was=n}}
  const top=new Map();for(const v of V)if(v.n<keep&&v.m>=15&&!(top.get(v.n)?.m>=v.m))top.set(v.n,v);
  const join=L=>{const W=[];for(const v of L){const u=W.at(-1);if(u?.n===v.n){u.b=v.b;u.m+=v.m}else W.push(v)}return W};V=join(V.filter(v=>v.m>=min||top.get(v.n)===v));
  for(let i=1;i<V.length-1;i++){const v=V[i],u=V[i-1],own=u.n<keep;if(u.n===V[i+1].n&&v.n>=keep&&v.b-v.a<(own?18e4:6e4)&&v.m<(own?250:120)){V.splice(i,1);V=join(V);i=Math.max(0,i-2)}} // 旋回や切り返しで、となりへ少しはみ出しただけの所
  return V;
}
function slice(ch,R){ // 時刻の範囲 R:[[はじめ,おわり]…] の分を切り出す。移動だけの所も入れる
  const out=[];for(const k of ch){const s=secs(k),n=s.length;for(const[a,b]of R){let i=0,j=n-1;while(i<n&&k.t+s[i]*1e3<a)i++;while(j>=0&&k.t+s[j]*1e3>b)j--;if(j>i)out.push(i===0&&j===n-1?k:bbox({t:k.t+s[i]*1e3,g:k.g===0?0:1,w:k.w,...(k.e?{e:1}:{}),p:k.p.slice(2*i,2*j+2),s:s.slice(i,j+1).map(v=>v-s[i])}))}}
  return out.sort((a,b)=>a.t-b.t);
}
function clock(ch){ // 再生の時計。動いていた時間だけをつなぐ　L:[はじまり,おわり,再生でのはじまり]（ms）　len:全体の長さ（ms）
  const R=[];for(const k of ch){const s=secs(k);for(let i=1;i<s.length;i++){let a=k.t+s[i-1]*1e3;const b=k.t+s[i]*1e3;if(b-a>REST*1e3)a=b-1e3;if(b>a)R.push([a,b])}}
  R.sort((a,b)=>a[0]-b[0]);const L=[];for(const[a,b]of R){const q=L.at(-1);if(q&&a<=q[1]+50)q[1]=Math.max(q[1],b);else L.push([a,b])}
  let u=0;for(const q of L){q.push(u);u+=q[1]-q[0]}return{L,len:u};
}
const tOf=(c,u)=>{const q=c.L.findLast(q=>q[2]<=u)||c.L[0];return q?Math.min(q[1],q[0]+Math.max(0,u-q[2])):0},uOf=(c,t)=>{let u=0;for(const[a,b,v]of c.L){if(t<a)break;u=v+Math.min(t,b)-a}return u}; // 再生の位置と、時刻の行き来
const ORG=[36.9145,138.469]; // 座標の原点。地図のデータと同じ
function pack(ch,n){ // 渡すファイル。入れるのは、線と、動いていた時間だけを0からつないだ秒だけ。何時に走ったか、いつ休んだかは分からない
  const S=ch.filter(k=>k.p.length>3).sort((a,b)=>a.t-b.t),q=clock(S);
  return JSON.stringify({app:'assetsu-line',v:1,o:ORG,n,ch:S.map(k=>{const s=secs(k),p=k.p,m=s.length,K=[0],dir=(i,j)=>Math.atan2(p[2*j]-p[2*i],p[2*j+1]-p[2*i+1]),u=i=>Math.round(uOf(q,k.t+s[i]*1e3)/1e3);
    for(let i=1;i<m-1;i++){const a=K.at(-1),d=Math.hypot(p[2*i]-p[2*a],p[2*i+1]-p[2*a+1]),e=Math.abs(Math.sin((dir(i,i+1)-dir(a,i))/2));if(d>=6||d>=1.4&&e>.09)K.push(i)} // 曲がり方が分かるだけの点に減らす
    if(m>1)K.push(m-1);const u0=u(0);return{t:u0,g:k.g===0?0:1,w:r1(k.w||5),...(k.e?{e:1}:{}),p:K.flatMap(i=>[r1(p[2*i]),r1(p[2*i+1])]),s:K.map(i=>u(i)-u0)}})});
}
function parse(t){ // 決まった形のものだけを受け取る。線のファイルでなければ null、読めないものは {bad:true}
  let o;try{o=JSON.parse(t)}catch(e){return null}if(!o||o.app!=='assetsu-line')return null;
  if(!Array.isArray(o.ch)||!Array.isArray(o.o)||!(Math.abs(o.o[0]-ORG[0])<1e-6)||!(Math.abs(o.o[1]-ORG[1])<1e-6))return{bad:true};
  let N=0;const ch=[];
  for(const k of o.ch.slice(0,4000)){if(!k||!num(k.t)||!Array.isArray(k.p)||!Array.isArray(k.s))continue;const p=[],s=[];let u=0;
    for(let i=0;i<k.s.length&&N<9e4;i++){const x=k.p[2*i],y=k.p[2*i+1],v=k.s[i];if(!num(x)||!num(y)||!num(v)||Math.abs(x)>2e4||Math.abs(y)>2e4)continue;p.push(r1(x),r1(y));s.push(u=Math.max(u,Math.min(864e2,v)));N++}
    if(p.length>3)ch.push(bbox({t:Math.max(0,Math.min(1728e2,k.t))*1e3,g:k.g===0?0:1,w:num(k.w)?Math.max(2,Math.min(8,k.w)):5,...(k.e?{e:1}:{}),p,s}))}
  if(!ch.some(k=>k.g))return{bad:true};
  return{n:String(o.n??'').replace(/\s+/g,' ').trim().slice(0,40)||'もらった線',ch:ch.sort((a,b)=>a.t-b.t)};
}
return{cut,visits,slice,clock,tOf,uOf,pack,parse,long};
})();
