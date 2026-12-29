/* SnowSatから保存したCSV（スロープごとの平均積雪）を読んで、前の記録と比べる。画面と保存は app.js。
   読んだ中身は端末の中だけに置く。スロープの名前や数字を、このファイルや見本に書かない */
window.SNOW=(()=>{
'use strict';
// スロープ名の先頭の数字は、スキー場の公式のコース番号と同じ。番号から、アプリのコースを決める
const NUM={1:'やまびこゲレンデAコース',2:'やまびこゲレンデBコース',3:'やまびこゲレンデCコース',4:'やまびこゲレンデDコース',5:'やまびこゲレンデEコース',6:'小毛無ゲレンデAコース',7:'小毛無ゲレンデBコース',8:'上ノ平ゲレンデ',9:'上ノ平ゲレンデファミリーレーン',10:'パラダイスゲレンデ',13:'水無ゲレンデAコース',14:'水無ゲレンデBコース',15:'ブナ林コース',16:'シュナイダーコース',17:'チャレンジコース',19:'ユートピアAコース',22:'牛首コース',23:'黒鞍コース',
  24:'カンダハー東コース',25:'カンダハー西コース', // 番号の名前は24が西、25が東。地図のデータでは西側の線に「東」と付いているので、場所に合わせて結ぶ
  26:'スカイラインコース',27:'グランプリコース',28:'ジャンピングコース',29:'日影ゲレンデAコース',31:'日影のカベ',32:'伊勢宮ゲレンデ',33:'長坂ゲレンデ',34:'向林コース',35:'柄沢ゲレンデ',36:'はちまんコース',39:'クマタカコース',40:'キツネコース',41:'柄沢連絡コース',42:'カモシカコース',43:'タヌキコース',44:'ウサギコース'};
const OFF={12:'湯の峰ゲレンデBコース',18:'チャレンジ39°のカベ',20:'ユートピアBコース',21:'林間コース',30:'日影ゲレンデBコース',38:'長坂連絡コース'}; // アプリの地図に線がないコース
const num=n=>+/^\s*0*(\d{1,3})(?!\d)/.exec(n)?.[1]||0,guess=n=>NUM[num(n)]||null,off=n=>OFF[num(n)]||'';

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
const sure=(c,th)=>c!==null&&c>=th; // 信頼指数が境目より低い所や、指数のない所は、はっきりしないとする
function rows(L,i,th){ // i 番目の記録の行と、同じスロープがある直近の前の記録との差。ok,dk:はっきりしているか
  return L[i].r.map(([n,d,a,v,c])=>{let p=null;if(d!==null)for(let j=i+1;j<L.length&&!p;j++){const q=L[j].r.find(q=>q[0]===n&&q[1]!==null);if(q)p={e:L[j],d:q[1],c:q[4]}}
    return{n,d,a,v,c,ok:d!==null&&d>=0&&sure(c,th),p,dd:p?Math.round((d-p.d)*10)/10:null,dk:!!p&&sure(c,th)&&sure(p.c,th)}});
}
function join(Q){ // 1つのコースが、いくつかのスロープに分かれているとき。広さで重みをつけた平均にする。1つでもはっきりしなければ、全体もそうする
  Q=Q.filter(q=>q.d!==null);if(!Q.length)return null;const mean=(k,L)=>{let s=0,w=0;for(const q of L){const g=q.a>0?q.a:1;s+=q[k]*g;w+=g}return s/w},D=Q.filter(q=>q.p);
  return{d:mean('d',Q),ok:Q.every(q=>q.ok),dd:D.length?mean('dd',D):null,dk:D.length===Q.length&&D.every(q=>q.dk)};
}
const byNum=(a,b)=>(num(a.n)||999)-(num(b.n)||999)||a.n.localeCompare(b.n,'ja',{numeric:true});
return{num,guess,off,parse,decode,when,rows,join,byNum,keys:Object.values(NUM)};
})();
