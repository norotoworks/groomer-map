/* SnowSatから保存したCSV（スロープごとの平均積雪）を読んで、前の記録と比べる。画面と保存は app.js。
   読んだ中身は端末の中だけに置く。スロープの名前や数字、区切りの線を、このファイルや見本に書かない */
window.SNOW=(()=>{
'use strict';
// スロープ名の先頭の数字は、スキー場の公式のコース番号と同じ。番号から、アプリのコースを決める
const NUM={1:'やまびこゲレンデAコース',2:'やまびこゲレンデBコース',3:'やまびこゲレンデCコース',4:'やまびこゲレンデDコース',5:'やまびこゲレンデEコース',6:'小毛無ゲレンデAコース',7:'小毛無ゲレンデBコース',8:'上ノ平ゲレンデ',9:'上ノ平ゲレンデファミリーレーン',10:'パラダイスゲレンデ',11:'湯の峰ゲレンデ',13:'水無ゲレンデAコース',14:'水無ゲレンデBコース',15:'ブナ林コース',16:'シュナイダーコース',17:'チャレンジコース',19:'ユートピアAコース',22:'牛首コース',23:'黒鞍コース',24:'カンダハー西コース',25:'カンダハー東コース',26:'スカイラインコース',27:'グランプリコース',28:'ジャンピングコース',29:'日影ゲレンデAコース',31:'日影のカベ',32:'伊勢宮ゲレンデ',33:'長坂ゲレンデ',34:'向林コース',35:'柄沢ゲレンデ',36:'はちまんコース',37:'林間コース（ショートカット）',39:'クマタカコース',40:'キツネコース',41:'柄沢連絡コース',42:'カモシカコース',43:'タヌキコース',44:'ウサギコース'};
const ADD={18:'チャレンジ39度のカベ',20:'ユートピアBコース',21:'林間コース',30:'日影ゲレンデBコース'}; // 地図のデータに線がないコース。区切りの線を読み込んだときだけ、その形で加える
const OFF={...ADD,12:'湯の峰ゲレンデBコース',38:'長坂連絡コース'};Object.assign(NUM,ADD); // OFF:アプリの地図に線がないコースの名前
const num=n=>+/^\s*0*(\d{1,3})(?!\d)/.exec(n)?.[1]||0,guess=n=>NUM[num(n)]||null,off=n=>OFF[num(n)]||'';
const key=n=>{const m=/^\s*0*(\d{1,3})(?:_(\d{1,2})(?![\dA-Za-z]))?(?!\d)/.exec(n);return m?m[1]+(m[2]?'_'+m[2]:''):''}; // 「39_1」と「39_2」のように分かれているものは、別のスロープとして扱う

function split(t,s){ // CSVを行と列に分ける。" で囲んだ中の区切りと改行は、そのまま読む
  const R=[];let r=[],v='',q=false;
  for(let i=0;i<t.length;i++){const c=t[i];
    if(q){if(c!=='"')v+=c;else if(t[i+1]==='"'){v+='"';i++}else q=false}
    else if(c==='"'&&!v.trim()){v='';q=true}
    else if(c===s){r.push(v);v=''}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&t[i+1]==='\n')i++;r.push(v);R.push(r);r=[];v=''}
    else v+=c}
  if(v||r.length){r.push(v);R.push(r)}return R.filter(r=>r.some(v=>v.trim()));
}
const COL={n:/スロープ|コース|slope|piste/i,d:/積雪|snow ?(depth|height)|schneeh/i,a:/surface|面積|area|fl(ä|ae)che/i,v:/雪量|volum/i,c:/信頼|confid|vertrau/i};
function parse(t){ // [[スロープ,平均積雪cm,面積ha,雪量m³,信頼指数%],…]。積雪の表でなければ null。「傾向」の列は、意味を確かめられていないので読まない
  t=String(t).replace(/^\uFEFF/,'');const h=t.split(/[\r\n]/,1)[0],s=['\t',';',','].map(s=>[s,h.split(s).length]).sort((a,b)=>b[1]-a[1])[0][0],R=split(t,s),H=(R.shift()||[]).map(v=>v.trim()),I={};
  for(const k in COL)I[k]=H.findIndex(v=>COL[k].test(v));if(I.d<0)return null;if(I.n<0)I.n=I.d?0:1;
  const u=/\(\s*cm\s*\)|（\s*cm\s*）/i.test(H[I.d])?1:100,N=v=>{v=String(v??'').normalize('NFKC').replace(/[−–‐]/g,'-').replace(/[\s%]/g,'');if(s!==',')v=v.replace(',','.');return v&&isFinite(v)?+v:null},M=new Map();
  for(const r of R){const n=(r[I.n]||'').trim().slice(0,40),d=N(r[I.d]),c=N(r[I.c]);if(n)M.set(n,[n,d===null||Math.abs(d*u)>3000?null:Math.round(d*u*10)/10,N(r[I.a]),N(r[I.v]),c===null?null:Math.min(100,Math.max(0,c))])}
  const L=[...M.values()].slice(0,300);return L.some(r=>r[1]!==null)?L:null;
}
function decode(b){ // UTF-8 で読めなければ、表計算ソフトで保存し直したもの（Shift_JIS）とみて読む
  const u=new Uint8Array(b);if(u[0]===255&&u[1]===254)return new TextDecoder('utf-16le').decode(u);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(u)}catch(e){return new TextDecoder('shift_jis').decode(u)}
}
function when(s){ // ファイル名の日時。時刻がなければ nt、日付もなければ null
  const m=/(20\d\d)\D?(0[1-9]|1[0-2])\D?(0[1-9]|[12]\d|3[01])(?!\d)(?:日?[-_ T.]{0,2}([01]?\d|2[0-3])[-_.:時h]([0-5]\d)(?!\d)(?:[-_.:][0-5]\d(?!\d))?分?[-_ ]?(午前|午後|am|pm)?)?/i.exec(String(s).normalize('NFKC'));if(!m)return null;
  let h=+(m[4]||0);if(/午後|pm/i.test(m[6])&&h<12)h+=12;if(/午前|am/i.test(m[6])&&h===12)h=0;
  const d=new Date(+m[1],m[2]-1,+m[3],h,+(m[5]||0));return d.getDate()!==+m[3]?null:{t:d.getTime(),...(m[4]?{}:{nt:1})};
}
const sure=(c,th)=>c!==null&&c>=th; // 信頼指数が境目より低い所や、指数のない所は、目安とする
function rows(L,i,th,b){ // i 番目の記録の行と、同じスロープがある直近の前の記録との差。b:基準にする記録の番号（その日にないスロープは、それより前でいちばん近い日を使う）　ok,dk:信頼指数が境目より高く、数字をそのまま見てよいか
  return L[i].r.map(([n,d,a,v,c])=>{let p=null;if(d!==null)for(let j=b??i+1;j<L.length&&!p;j++){const q=L[j].r.find(q=>q[0]===n&&q[1]!==null);if(q)p={e:L[j],d:q[1],c:q[4]}}
    return{n,d,a,v,c,ok:d!==null&&d>=0&&sure(c,th),p,dd:p?Math.round((d-p.d)*10)/10:null,dk:!!p&&sure(c,th)&&sure(p.c,th)}});
}
function join(Q){ // 1つのコースが、いくつかのスロープに分かれているとき。広さで重みをつけた平均にする。1つでも目安なら、全体も目安にする
  Q=Q.filter(q=>q.d!==null);if(!Q.length)return null;const mean=(k,L)=>{let s=0,w=0;for(const q of L){const g=q.a>0?q.a:1;s+=q[k]*g;w+=g}return s/w},D=Q.filter(q=>q.p);
  return{d:mean('d',Q),ok:Q.every(q=>q.ok),dd:D.length?mean('dd',D):null,dk:D.length===Q.length&&D.every(q=>q.dk)};
}
/* 区切りの線。スロープごとの形を書いたファイル（GeoJSON）で、使う人が自分の端末で読み込む。線はこのアプリに入れない */
const areaOf=p=>{let a=0;for(let i=0,j=p.length-2;i<p.length;j=i,i+=2)a+=p[j]*p[i+1]-p[i]*p[j+1];return Math.abs(a/2)};
function near(z,x,y){ // 点から、いちばん近い線までの長さ(m)
  let d=1e9;for(const p of z.p)for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){const ax=p[j],ay=p[j+1],dx=p[i]-ax,dy=p[i+1]-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));d=Math.min(d,Math.hypot(x-ax-t*dx,y-ay-t*dy))}return d;
}
function within(z,x,y){let r=false;for(const p of z.p)for(let i=0,j=p.length-2;i<p.length;j=i,i+=2)if((p[i+1]>y)!==(p[j+1]>y)&&x<(p[j]-p[i])*(y-p[i+1])/(p[j+1]-p[i+1])+p[i])r=!r;return r} // 抜けている所は、外とみる
function wide(z){ // 名前と値を置く所。横と縦に切ってみて、線からいちばん離れた所を探す
  let q=[z.p[0][0],z.p[0][1],-1e9];const b=z.b,at=(x,y)=>{const d=within(z,x,y)?near(z,x,y):-1;if(d>q[2])q=[x,y,d]};
  for(let k=0;k<24;k++)for(const o of[0,1]){const v=b[1-o]+(b[3-o]-b[1-o])*(k+.5)/24,X=[];
    for(const p of z.p)for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){const a=p[j+1-o],c=p[i+1-o];if((a>v)!==(c>v))X.push(p[j+o]+(v-a)/(c-a)*(p[i+o]-p[j+o]))}
    X.sort((a,b)=>a-b);for(let i=0;i+1<X.length;i+=2){const m=(X[i]+X[i+1])/2;if(o)at(v,m);else at(m,v)}}
  for(let s=q[2]/2;s>.5;s/=2)for(let o=null;o!==q;){o=q;for(let k=0;k<8;k++)at(o[0]+s*Math.cos(k*Math.PI/4),o[1]+s*Math.sin(k*Math.PI/4))}
  return[Math.round(q[0]),Math.round(q[1])];
}
function signs(z){ // 標識を立てる所。長い範囲では、およそ65 mごとに、その高さ（か横の位置）での真ん中
  const b=z.b,o=b[3]-b[1]>b[2]-b[0]?1:0,l=b[2+o]-b[o],n=Math.max(1,Math.round(l/65)),S=[];if(n<2)return[[z.m[0],z.m[1]]];
  for(let k=0;k<n;k++){const v=b[o]+l*(k+.5)/n,X=[];for(const p of z.p)for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){const a=p[j+o],c=p[i+o];if((a>v)!==(c>v))X.push(p[j+1-o]+(v-a)/(c-a)*(p[i+1-o]-p[j+1-o]))}
    X.sort((a,b)=>a-b);let w=0,m=null;for(let i=0;i+1<X.length;i+=2)if(X[i+1]-X[i]>w){w=X[i+1]-X[i];m=(X[i]+X[i+1])/2}if(m!=null)S.push((o?[m,v]:[v,m]).map(q=>Math.round(q*10)/10))}
  return S;
}
const read=t=>{try{return JSON.parse(String(t).replace(/^\uFEFF/,''))}catch(e){return null}};
function geo(xy){ // 面の形（Polygon か MultiPolygon）を {a:広さha,w:平均の幅m,p:[輪,…],b:範囲,m:名前を置く所} にする。輪は[x,y,x,y,…]。面でなければ null
  let all=0;
  const ring=q=>{if(!Array.isArray(q))return null;const r=[];for(const c of q){const[x,y]=xy(+c?.[1],+c?.[0]);if(!(Math.abs(x)<3e4&&Math.abs(y)<3e4))return null;r.push(Math.round(x*10)/10,Math.round(y*10)/10)}
    const n=r.length;if(n>2&&r[0]===r[n-2]&&r[1]===r[n-1])r.length=n-2;all+=r.length;return r.length>5&&all<4e5?r:null};
  return g=>{const z={a:0,w:0,p:[]};let len=0;
    for(const s of g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'&&Array.isArray(g.coordinates)?g.coordinates:[]){const R=(Array.isArray(s)?s:[]).map(ring);if(!R[0])continue;R.forEach((r,i)=>{if(!r)return;z.p.push(r);z.a+=areaOf(r)*(i?-1:1)/1e4;for(let i=0,j=r.length-2;i<r.length;j=i,i+=2)len+=Math.hypot(r[i]-r[j],r[i+1]-r[j+1])})}
    if(!(z.a>.001))return null;z.w=Math.round(2e5*z.a/len)/10;z.a=Math.round(z.a*1e3)/1e3;z.b=[1e9,1e9,-1e9,-1e9];for(const p of z.p)for(let i=0;i<p.length;i+=2){z.b=[Math.min(z.b[0],p[i]),Math.min(z.b[1],p[i+1]),Math.max(z.b[2],p[i]),Math.max(z.b[3],p[i+1])]}z.m=wide(z);return z}
}
function zones(t,xy){ // [{k:番号,o:ほかにありうる番号,n:名前,…geo の形}]。線のファイルでなければ null
  const j=read(t),O=[],G=geo(xy);
  for(const f of(Array.isArray(j?.features)?j.features:[]).slice(0,400)){const q=f?.properties||{},z=G(f?.geometry);if(z)O.push({k:key(String(q.no??'')),o:(Array.isArray(q.or)?q.or:[]).map(v=>key(String(v))).filter(Boolean),n:String(q.name??'').trim().slice(0,40),...z})}
  return O.length?O:null;
}
/* 追加データ。区切りの線のファイルに、踏む範囲、道、目印、崖、雪を落とさない所、配車表の言葉、注意、予定、写真、車両と無線番号とスタンドの一覧、配られた資料の要点、積雪のCSVを足したもの（plus,notes,days,pics,lists,docs,snow）。
   隊の中だけの情報なので、使う人が自分の端末で読み込む。このアプリには入れない。形の決まったものだけを受け取り、違えば null */
function pack(t,xy){
  const j=read(t),q=j?.plus;if(!q||typeof q!=='object')return null;const G=geo(xy),L=v=>Array.isArray(v)?v.filter(o=>o&&typeof o==='object'):[],T=(v,n=60)=>typeof v==='string'?v.trim().slice(0,n):'',N=(v,a,b)=>typeof v==='number'&&v>=a&&v<=b?v:null,K=v=>(Array.isArray(v)?v:[]).map(v=>T(v)).filter(Boolean).slice(0,60);
  const pt=c=>{const[x,y]=Array.isArray(c)?xy(+c[1],+c[0]):[NaN];return Math.abs(x)<3e4&&Math.abs(y)<3e4?[Math.round(x*10)/10,Math.round(y*10)/10]:null},line=l=>{const p=(Array.isArray(l)?l:[]).slice(0,5e3).map(pt);return p.length>1&&p.every(Boolean)?p.flat():null};
  const c=L(q.courses).slice(0,200).map(o=>{const z=o.area?G(o.area):null,l=(Array.isArray(o.lines)?o.lines:[]).slice(0,60).map(line).filter(Boolean),r={k:T(o.key)};if(!r.k)return null;
    for(const[a,v]of[['n',T(o.name)],['w',T(o.when,8)],['h',T(o.who,30)],['t',T(o.text,200)],['u',o.with?K(o.with):null],['y',o.early?K(o.early):null],['m',o.mate?K(o.mate):null],['e',T(o.near)],['p',T(o.by,30)],['b',N(o.width,3,40)],['f',N(o.full,30,100)],['fr',o.free===true?1:null]])if(v!==''&&v!==null)r[a]=v;
    if(z)r.z={k:'',o:[],n:'',...z,...(o.thin?{thin:1}:{})};else if(l.length)r.L=l;return r}).filter(Boolean);
  const m=L(q.marks).slice(0,60).map(o=>{const p=pt(o.at);return p&&T(o.name)?{t:T(o.name),x:p[0],y:p[1],k:T(o.kind,4)}:null}).filter(Boolean),h=L(q.cliffs).slice(0,60).map(o=>{const a=G(o.area),b=G(o.edge)||a;return a?{t:T(o.name)||'崖（目安）',p:a.p,q:b.p,b:b.b,m:a.m}:null}).filter(Boolean);
  const ns=L(q.nosnow).slice(0,60).map(o=>{const a=G(o.area);return a?{t:T(o.name),r:T(o.why,40),no:T(o.no,8),d:T(o.doc,20),p:a.p,b:a.b,s:signs(a)}:null}).filter(Boolean); // 雪を落とさない所　r:わけ　d,no:マニュアルの資料の名前と番号
  const pl=L(q.places).slice(0,200).map(o=>{const a=G(o.area),p=o.at?pt(o.at):null;return a&&T(o.name)?{t:T(o.name),k:K(o.courses),p:a.p,b:a.b,...(p?{x:p[0],y:p[1]}:{})}:null}).filter(Boolean); // 道の呼び名
  const w={};for(const[k,v]of Object.entries(q.words&&typeof q.words==='object'?q.words:{}).slice(0,300))if(K(v).length)w[T(k,20)]=K(v);
  const D=/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  return{c,m,h,n:ns,w,q:pl,s:L(q.pairs).slice(0,30).map(o=>({n:T(o.name),c:K(o.courses)})).filter(o=>o.n&&o.c.length>1),from:T(q.from),
    notes:L(j.notes).slice(0,500).map(o=>({a:T(o.area,30),c:K(o.courses),t:T(o.text,400),...(T(o.on)?{on:T(o.on)}:{})})).filter(o=>o.t),
    days:L(j.days).slice(0,1e3).filter(o=>D.test(o.date)&&T(o.name)).map(o=>({id:T(o.id)||`p${o.date}-${T(o.name)}`,d:o.date,h:T(o.hours,30),n:T(o.name),c:K(o.courses),m:T(o.memo,200)})),
    docs:L(j.docs).slice(0,20).map(d=>({n:T(d.name,20),u:T(d.sub,30),f:T(d.from,90),p:T(d.lead,120),s:L(d.parts).slice(0,40).map(s=>({h:T(s.head,40),g:T(s.page,12),l:L(s.items).slice(0,80).map(o=>({t:T(o.text,400),n:T(o.no,8),b:T(o.head,60),q:o.say==='o'||o.say==='x'?o.say:'',c:K(o.courses)})).filter(o=>o.t)})).filter(s=>s.l.length)})).filter(d=>d.n&&d.s.length),
    snow:L(j.snow).slice(0,60).map(o=>{const r=typeof o.csv==='string'&&o.csv.length<4e5?parse(o.csv):null,w=when(T(o.file,90));return r&&w?{...w,r,base:o.base===true}:null}).filter(Boolean),
    lists:(Array.isArray(j.lists)?j.lists:[]).filter(t=>typeof t==='string'&&t.length<4e4).slice(0,12),
    pics:Object.fromEntries(Object.entries(j.pics&&typeof j.pics==='object'?j.pics:{}).filter(([,v])=>typeof v==='string'&&v.length<8e6).slice(0,20))};
}
function pair(R,Z){ // 記録の行と線を結ぶ。番号が同じものを、面積でも確かめる。番号がはっきりしない線は、面積がほぼ同じときだけ使う
  const L=[],M=new Map(),U=new Set();
  for(const r of R){const k=key(r[0]);Z.forEach((z,i)=>{const on=!!k&&z.k===k,or=!!k&&z.o.includes(k),e=r[2]>0?Math.abs(Math.log(z.a/r[2])):on?0:9;if(z.k&&!on&&!or)return;if(e<=(on?z.o.length?.06:.3:or?.06:.015))L.push([e+(on?0:or?.004:1),r[0],i])})}
  for(const[,n,i]of L.sort((a,b)=>a[0]-b[0]))if(!M.has(n)&&!U.has(i)){M.set(n,Z[i]);U.add(i)}return M;
}
function ranges(Z,L,to){ // 区切りの線を、アプリのコースごとにまとめる {コース:[線,…]}　L:読み込んだ日　to:選び直したコース
  const N=new Map(),U=new Set(); // N:CSVの面積で確かめられたスロープ名　U:その番号
  for(const e of L.slice(0,40))for(const[n,z]of pair(e.r,Z))if(!N.has(z)&&!U.has(key(n))){N.set(z,n);U.add(key(n))}
  const left=Z.filter(z=>N.has(z)&&z.k&&!U.has(z.k)).map(z=>z.k); // 推定の番号が違っていて、余った番号
  const at=z=>{const n=N.get(z);if(n!==undefined)return Object.prototype.hasOwnProperty.call(to,n)?to[n]:guess(n);if(!U.has(z.k))return guess(z.k);
    const i=left.findIndex(k=>z.o.includes(k));return i<0?null:guess(left.splice(i,1)[0])}; // 番号をほかの線に取られたら、余った番号にする
  const R={};for(const z of Z){const c=at(z);if(c)(R[c]??=[]).push(z)}return R;
}
function clip(z,[x,y,u,v]){ // 線で切って、(u,v) の向きと反対の側だけを残す
  const d=(a,b)=>(a-x)*u+(b-y)*v,q={...z,p:[],a:0,b:[1e9,1e9,-1e9,-1e9]};let len=0;
  z.p.forEach((p,k)=>{const r=[],s=z.p.some((o,j)=>j!==k&&within({p:[o]},p[0],p[1]))?-1:1;for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){const a=d(p[j],p[j+1]),b=d(p[i],p[i+1]);if((a>0)!==(b>0)){const t=a/(a-b);r.push(p[j]+t*(p[i]-p[j]),p[j+1]+t*(p[i+1]-p[j+1]))}if(b<=0)r.push(p[i],p[i+1])}
    if(r.length<6)return;q.p.push(r);q.a+=s*areaOf(r)/1e4;for(let i=0,j=r.length-2;i<r.length;j=i,i+=2){len+=Math.hypot(r[i]-r[j],r[i+1]-r[j+1]);q.b=[Math.min(q.b[0],r[i]),Math.min(q.b[1],r[i+1]),Math.max(q.b[2],r[i]),Math.max(q.b[3],r[i+1])]}});
  if(!(q.a>.001))return z;q.w=Math.round(2e5*q.a/len)/10;q.a=Math.round(q.a*1e3)/1e3;q.m=wide(q);return q;
}
const byNum=(a,b)=>(num(a.n)||999)-(num(b.n)||999)||a.n.localeCompare(b.n,'ja',{numeric:true});
return{num,key,guess,off,zones,pack,pair,ranges,clip,near,within,parse,decode,when,rows,join,byNum,keys:Object.values(NUM),add:Object.values(ADD)};
})();
