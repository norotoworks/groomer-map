{
'use strict';
const M=window.MAP,NP=window.NIPPO,$=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const framed=(()=>{try{return self!==top}catch(e){return true}})();
/* Androidの端末か。違うのは、言葉と入れ方、標高の基準、写真とファイルの選び方、戻るボタンだけ。iPhoneの動きは変えない */
const AND=/Android/.test(navigator.userAgent),TEL=AND?'スマホ':'iPhone';if(AND)document.documentElement.classList.add('and');
const toXY=(lat,lon)=>[(lon-M.lon0)*M.mx,(lat-M.lat0)*M.my];
const toLL=(x,y)=>[y/M.my+M.lat0,x/M.mx+M.lon0];
const pad=n=>String(n).padStart(2,'0');
const hm=t=>{const d=new Date(t);return d.getHours()+':'+pad(d.getMinutes())};
const day=t=>{const d=new Date(t);return `${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）`};
const bytes=v=>v<1e6?Math.ceil(v/1e3)+' KB':(v/1e6).toFixed(1)+' MB';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const span=ms=>{const m=Math.max(0,Math.round(ms/6e4));return m<60?m+'分':Math.floor(m/60)+'時間'+pad(m%60)+'分'};
const km=m=>(m/1000).toFixed(m<1e4?2:1),ha=a=>(a/1e4).toFixed(a<1e5?2:1);

const KINDS={thin:['薄','雪が薄い',0],ice:['氷','アイスバーン',0],hole:['穴','段差・穴',0],obst:['障','障害物',0],gun:['機','降雪機・ホース',0],winch:['ウ','ウインチ作業中',300],other:['他','その他',0],mark:['印','目印',0],gate:['門','ゲート',15]};
// 道を閉めるゲート。冬は雪に埋もれて見えないので、「このあたり」の円と、近づいたときの知らせを出す。場所は航空写真から読んだ目安で、現地で直せる（set.gates）。写真は公開せず、端末の中だけに置く（gpic-…）　c:コース　h:道の向き
const GATES=[{id:'g1',k:'gate',note:'青木',c:'青木',x0:2163.4,y0:-1625,h:[.162,-.987]}];
const SLIM={青木:'バックカントリーに出た人の出口になる道です。やまびこAから、道が曲がるあたりまでを圧雪します。終わりは、航空写真から読んだ目安です。','中間駅〜パラダイスの道':'パラダイスの端と旧ゴンドラ中間駅をつなぐ道と、駅の建物への道です。','別荘地の道つけ':'パラダイスの上にある、別荘地の中の道です。',やまびこCD間の道:'奥志賀公園栄線です。索道やパトロールの人も使う道です。',やまびこBC間の道:'BコースとCコースの間の道です。積もっていなければ、入りません。',やまびこへ上がる道:'奥志賀公園栄線のうち、山に入る車両がみんな通る所です。','日影ゴンドラ乗り場の道':'日影から、ゴンドラの乗り場へ曲がって入る道です。ピステン車が入ります。'}, // 細い道のコース。GPSのずれを見込んで、道から少し外れて走っても数える
  WNAME={'中間駅〜パラダイスの道':'旧ゴンドラ中間駅の道'};
/* いつ踏むか。圧雪している人に確かめたもので、コースごとに変えられる（cp.when）。毎日のほかは、担当や要請に入れた日だけ「残り」と割合に数える。2つ目は、いっしょに出す担当コース。3つ目は、要請の相手 */
const WHEN={day:'毎日',all:'みんなで踏む・毎日',pass:'毎日・担当なし',week:'週末だけ',snow:'降った時',req:'要請のとき',other:'担当外'},
  RARE={カンダハー西コース:['all'],カンダハー東コース:['all'],青木:['snow',/^やまびこ/,'','やまびこの担当'],'中間駅〜パラダイスの道':['snow',/^(水無|ブナ|パラダイス)/,'','ブナ林か、パラダイスの担当'],'別荘地の道つけ':['snow',/^パラダイス/,'','パラダイスの担当'],'日影ゴンドラ乗り場の道':['snow',/^日影/,'','日影の担当'],やまびこCD間の道:['day',/^やまびこゲレンデ[BC]/,'','やまびこB、Cの担当'],やまびこBC間の道:['snow',/^やまびこゲレンデ[BC]/,'','やまびこB、Cの担当'],水無ゲレンデAコース:['snow',/^(水無ゲレンデ[^A]|水無ゲレンデA（|ブナ|湯の峰ゲ)/,'','ブナ林の担当'],ユートピアAコース:['req',null,'会社'],'湯の峰（閉鎖）':['req',null,'会社'],やまびこへ上がる道:['pass'],上ノ平ゲレンデファミリーレーン:['pass',/^上ノ平ゲレンデ$/]};
const SPOTS=[{t:'旧ゴンドラ中間駅',x:36,y:738}]; // 建物の目印
const whenOf=c=>c.fr&&c.when==='pass'?'担当なし':WHEN[c.when]; // fr:毎日踏むかどうかも、担当も、決まっていない道
const STAT=['未着手','作業中','完了','圧雪しない'];
const ACC_MAX=25; // これより誤差が大きい測位では塗らない

/* ---------- 保存（IndexedDB。使えない環境ではメモリだけ） ---------- */
const db=await0();
function await0(){
  let h=null,wait=null;
  const open=()=>h?Promise.resolve(h):wait??=new Promise(r=>{try{const q=indexedDB.open('assetsu',1);
    q.onupgradeneeded=()=>{const d=q.result;d.createObjectStore('kv');d.createObjectStore('chunks',{keyPath:'id'}).createIndex('shift','shift')};
    q.onsuccess=()=>{h=q.result;h.onclose=()=>{h=null};r(h)};q.onerror=()=>r(null)}catch(e){r(null)}}).finally(()=>{wait=null});
  const once=(d,s,m,f)=>new Promise((r,x)=>{const t=d.transaction(s,m),q=f(Array.isArray(s)?n=>t.objectStore(n):t.objectStore(s));t.oncomplete=()=>r(q&&q.result);t.onerror=t.onabort=()=>x(t.error)});
  async function tx(s,m,f){ // ほかのアプリを開いている間に接続が切れることがあるので、一度だけつなぎ直す
    for(const last of[false,true]){const d=await open();if(!d)return;try{return await once(d,s,m,f)}catch(e){if(e?.name==='DataCloneError')return;if(last||e?.name==='QuotaExceededError'){if(m==='readwrite')saveFailed();return}if(h===d)h=null}}
  }
  const plain=c=>({id:c.id,shift:c.shift,run:c.run,w:c.w,g:c.g,p:c.p,t:c.t,s:c.s,...(c.e?{e:1}:{})});
  return{get:k=>tx('kv','readonly',s=>s.get(k)),set:(k,v)=>tx('kv','readwrite',s=>s.put(v,k)),setAll:L=>tx('kv','readwrite',s=>{for(const[k,v]of L)s.put(v,k)}),
    putChunk:c=>tx('chunks','readwrite',s=>s.put(plain(c))),putChunks:L=>tx('chunks','readwrite',s=>{for(const c of L)s.put(plain(c))}),
    delChunk:id=>tx('chunks','readwrite',s=>s.delete(id)),
    swap:(A,D,k,v)=>tx(['chunks','kv'],'readwrite',o=>{const c=o('chunks');for(const x of A)c.put(plain(x));for(const x of D)c.delete(x.id);if(k)o('kv').put(v,k)}), // A を入れて D を消す。k,v:一緒に保存する記録
    chunks:sh=>tx('chunks','readonly',s=>s.index('shift').getAll(sh))};
}
let warned=false;function saveFailed(){if(!warned){warned=true;toast('記録を保存できませんでした。空き容量を確認してください')}}

/* ---------- 状態 ---------- */
let set={w:5,cw:30,warn:50,sound:true,auto:true,mode:'auto',lum:5,photo:false,stands:[],me:'',no:'',words:{},say:{},row:null,mh:2,ew:1,oil:1,zc:true,lk:true}; // oil:オイル交換の目安が、直したあとの時間になっている印　 lk:作業中は「設定」と「車両」に鍵をかける　zc:SnowSatの区切りの線を、コースの範囲にも使う　ew:カンダハーの東と西が、入れ替えたあとの名前になっている印　mh:雪面からiPhoneまでの高さ(m)　auto:始業のアイドルが終わったら圧雪を始める　mode:昼夜の表示 auto/day/night　lum:夜の明るさ 1〜5　photo:背景を航空写真にする　stands:スタンド {n:名前,p:場所,ad:アドブルーもある}　me:日報に書く氏名　words:配車表の場所の言葉 {言葉:[コース]}　say:配車表の略語の呼び名 {言葉:呼び名}　row:配車表の自分の行 {n:氏名,k:同じ氏名の何人目か}
let cp={};        // コースごとの設定 {元の名前:{name,w,skip}}
let pins=[];      // 危険箇所
let hist=[];      // 終えた作業の要約
let shift=null;   // {id,start,stat:{},memo,demo}
let chunks=[],cur=null,ghost=null,lines=[]; // ghost:作業中の地図に重ねている線　lines:もらった線。自分の記録や集計には入れない
let groom=false,run=0,dist=0,runDist=0,extra=0,made=0; // made:途切れた所を推定でつないだ長さ
let gps=null,veh=null,lastPt=null,here=-1,muted=null,near=null,watch=null,lock=null,geoErr='';
let demo=null,real=null;
let tasks=[];     // 担当コースと要請 {id,type:'course'|'req',c:コース名,text,from,urgent,x,y,t,done}
let radio=[];     // 無線番号 {no,name,g:班やパトロール・会社,memo}
let areas={};     // 登録した圧雪範囲 {コースの名前か 'a…':{name,poly:[x,y,…],t}} と夏道 {'r…':{name,lines:[[x,y,…],…],t}}
let trav=0;       // 圧雪せずに走った距離
let ar=null,aim=null;    // カメラ画面／方向を示しているピンやタスクの id
let edit=null,past=null,pick=null,deep=null; // 範囲を描いている間／過去の走行を見ている間／走った線を選んでいる間／SnowSatの積雪を見ている間の状態
let zone=null; // SnowSatの区切りの線 {t:読み込んだ日時,z:[…]}（形は snow.js の zones）
let plus=null; // 追加データ {t:読み込んだ日時,c:[{k:コース,n:名前,w:いつ踏むか,z:踏む範囲 か L:道の線,…}],m:[目印],h:[崖],n:[雪を落とさない所],w:{配車表の言葉:[コース]},q:[道の呼び名 {t:名前,k:[コース],p:範囲,x・y:地図に出す位置}]}（形は snow.js の pack）。地図の画像がもとなので、公開せず、端末で読み込む
let docs=[]; // マニュアル。配られた資料の要点 [{n:名前,u:小さい説明,f:もとの資料,p:はじめのひとこと,s:[{h:見出し,g:紙のページ,l:[{t:文,n:紙の番号,b:見出し,q:言い方の見本 o か x,c:[コース]}]}]}]
let notes=[],days=[]; // 講習会で決まったこと {a:エリア,c:[コース],t:文,on:行事の言葉,s:出どころ}　予定 {id,d:'年-月-日',h:'9:00〜12:00',n:名前,c:[コース],m:メモ}
let snow={th:50,to:{},L:[]}; // SnowSatの積雪 th:信頼指数がこれより低い所は、目安とする　b:増減の基準にする日（L の t。0 は使わない。bp:追加データで決まったもの）　to:{スロープ:コース}（選び直したものだけ）　L:読み込んだ日 [{t,nt:時刻なし,r:行}]（新しい順）
const still=()=>edit||past||pick||deep; // 地図を自車に合わせて動かさない画面
const saveKV=(k,v)=>{if(!shift?.demo)db.set(k,v)};
const saveShift=()=>{if(shift&&!shift.demo)db.set('shift',shift)};

/* ---------- コースと塗りつぶしの格子 ---------- */
const CELL=2.5,GW=Math.round((M.x1-M.x0)/CELL),GH=Math.round((M.y1-M.y0)/CELL);
const owner=new Uint8Array(GW*GH),cov=new Uint8Array(GW*GH),slimM=new Uint8Array(GW*GH);
let C=[],labels=[];
function zoneC(){if(!zone||!set.zc)return{};const R=SN.ranges(zone.z,snow.L,snow.to),Y=zone.z.filter(z=>YU.some(([x,y])=>SN.within(z,x,y)));if(Y.length){for(const k in R){R[k]=R[k].filter(z=>!Y.includes(z));if(!R[k].length)delete R[k]}R.湯の峰ゲレンデ=R['湯の峰（閉鎖）']=Y}if(R.水無ゲレンデAコース)R['水無ゲレンデA（通路）']=R.水無ゲレンデAコース;return R}
const placed=p=>(n=>n?`踏む範囲と道 ${n}か所`:'')(p.c.filter(c=>c.z||c.L).length)+(p.n?.length?`${p.c.length?'、':''}雪を落とさない所 ${p.n.length}か所`:''),plusC=k=>plus?plus.c.filter(x=>x.k===k):[];
const zsig=R=>Object.entries(R).map(([k,Z])=>k+Z.map(z=>zone.z.indexOf(z))).join()+(zone?.t||'')+(set.zc?plus?.t||'':'');let zs0=''; // 範囲に使う、SnowSatの区切りの線 {コース:[線,…]}
const TOP={シュナイダーコース:[[-660,1307,-.969,.248]],チャレンジコース:[[-782,1571,-1,0]],湯の峰ゲレンデ:[[197,343,.417,.909],[382,258,.721,.693],[484,152,.851,.525]],水無ゲレンデAコース:[[78,500,1,0]],'水無ゲレンデA（通路）':[[78,500,-1,0]],やまびこゲレンデBコース:[[1842,-1270,-1,0]]}, // コースの中の、圧雪しない所との境目。点と、圧雪しない側への向き。圧雪している人に確かめた。シュナイダーは尾根の下、チャレンジは平らな所の先、湯の峰は閉鎖された上の斜面を入れない。水無Aは、通路と斜面の境目。やまびこBは、道路より下が非圧雪
  STEEP=/^(シュナイダー|チャレンジ|やまびこゲレンデB)/; // 境目の先の、圧雪しない斜面も破線で出すコース
const YU=[[300,262],[430,450]]; // 湯の峰の区切り。線の番号が違っていても、場所で見分ける
function halves(ls,[x,y,u,v]){ // 線を、境目より上と下に分ける
  const o=[[],[]],d=(a,b)=>(a-x)*u+(b-y)*v;for(const l of ls){let s=d(l[0],l[1])>0?1:0,c=[l[0],l[1]];for(let i=2;i<l.length;i+=2){const a=d(l[i-2],l[i-1]),b=d(l[i],l[i+1]);if((b>0?1:0)!==s){const t=a/(a-b),X=l[i-2]+t*(l[i]-l[i-2]),Y=l[i-1]+t*(l[i+1]-l[i-1]);o[s].push([...c,X,Y]);c=[X,Y];s=1-s}c.push(l[i],l[i+1])}o[s].push(c)}return o;
}
function buildC(){ // コース一覧。P:範囲の形 [輪,…]。登録した範囲（poly）、SnowSatの区切りの線（z）の順に使い、どちらもなければ線の幅で数える。登録した夏道も、線のコースとして入れる
  const ofLines=(key,name,lines)=>{
    let L=null,bl=0;
    for(const l of lines){let d=0;for(let k=2;k<l.length;k+=2)d+=Math.hypot(l[k]-l[k-2],l[k+1]-l[k-1]);if(d>bl){bl=d;L=l}}
    return{key,name,lines,main:L,line:pathOf(lines),mid:along(L,bl/2),len:bl};
  };
  const R=zoneC(),form=c=>{const X=set.zc?plusC(c.key).filter(x=>x.z).map(x=>x.z):[],Z=X.length?X:R[c.key]?.map(z=>own(TOP,c.key)?TOP[c.key].reduce((q,t)=>SN.clip(q,t),z):z),src=c.poly&&Z?areas[c.key]?.m||'b':'';
    if(c.poly&&src!=='d'){const G=src==='b'?Z:src?Z.filter(z=>z.thin):[];return{...c,P:[...facing([c.poly]),...G.flatMap(turned)],mix:G.length?G:null,pz:!!(G.length&&X.length),src}}if(!Z)return c; // src:登録した範囲と追加データの範囲の、どちらを使うか（d:追加データだけ　o:登録した範囲に、つなぎの細い道を足す　b:両方を合わせる。選ぶまでは b）。登録した範囲だけにすると、あとから追加データに入ったつなぎが出ずに、となりのコースと途切れてしまう
    return{...c,poly:undefined,src,z:Z,pz:!!X.length,P:Z.flatMap(z=>z.p),wide:Z.reduce((s,z)=>s+z.w*z.a,0)/Z.reduce((s,z)=>s+z.a,0),mid:c.mid&&Z.some(z=>SN.within(z,c.mid[0],c.mid[1]))?c.mid:[...Z.reduce((a,b)=>b.a>a.a?b:a).m,0]}};zs0=zsig(R);
  const own1=(k,L)=>plusC(k).find(x=>x.L)?.L||L; // 追加データに線が入っている道は、その線を使う（となりのコースまで届くように、端を延ばしたもの）
  const base=M.courses.map(([key,,L])=>{const lines=own1(key,L),[a,b]=STEEP.test(key)?halves(lines,TOP[key][0]):[lines];return form({...ofLines(key,key,a),poly:areas[key]?.poly,...(b?{low:b}:{})})}), // low:圧雪しない下部の線
    bare=(key,name,poly)=>({key,name,lines:[],main:null,mid:poly&&center(poly),len:0,poly});
  const mine=Object.entries(areas).filter(([k,a])=>k[0]==='a'&&a.poly).map(([,a])=>({p:[a.poly]})),had=Z=>{let n=0,m=0; // had:地図にないコースを、自分の範囲としてもう登録してあるか（6割より広く重なるか）
    for(const z of mine.length?Z:[]){const s=Math.sqrt(z.a*50);for(let x=z.b[0]+s/2;x<z.b[2];x+=s)for(let y=z.b[1]+s/2;y<z.b[3];y+=s)if(SN.within(z,x,y)){n++;if(mine.some(q=>SN.within(q,x,y)))m++}}return m>n*.6};
  for(const key of SN.add)if(R[key]&&!had(R[key]))base.push(form(bare(key,key,areas[key]?.poly)));
  const same=l=>Object.values(areas).some(a=>{let n=0,m=0;if(a.lines)for(let i=0;i<l.length;i+=2){n++;if(a.lines.some(q=>onLine(q,l[i],l[i+1])?.e<15))m++}return n&&m>n*.6}); // 同じ道を、自分で夏道に登録してあるか
  for(const[key,L]of M.ways)if(!same(L[0]))base.push({...ofLines(key,own(WNAME,key)?WNAME[key]:key,own1(key,L)),way:true});
  for(const x of plus?.c||[])if(!base.some(c=>c.key===x.k)){if(x.L)base.push({...ofLines(x.k,x.n||x.k,x.L),way:true});else if(x.z&&set.zc)base.push(form(bare(x.k,x.n||x.k,areas[x.k]?.poly)))}
  for(const[key,a]of Object.entries(areas))if(!base.some(c=>c.key===key)&&base.length<250)base.push(a.lines?{...ofLines(key,a.name,a.lines),own:true,road:true}:{...form(bare(key,a.name,a.poly)),own:true});
  C=base.map((c,i)=>{const X=plusC(c.key),x=k=>X.find(x=>x[k]!=null)?.[k],r=own(RARE,c.key)?RARE[c.key]:[],w=cp[c.key]?.when||x('w')||r[0]||'day',u=x('u');
    return{...c,i,total:0,done:0,pr:[],name:c.own?c.name:x('n')||c.name,slim:(own(SLIM,c.key)||!!c.way)&&!c.P,path:c.P?shape(solid(c)):c.line,when:own(WHEN,w)?w:'day',wh0:x('w')||r[0]||'day',n0:!!x('n')&&M.courses.some(m=>m[0]===c.key),goes:u?k=>u.includes(k):r[1]?k=>r[1].test(k):null,from:r[2]||'',early:(y=>y?.length&&y.every(k=>base.some(b=>b.key===k))?y:null)(x('y')),mate:x('m')||null,tip:x('t')||(own(SLIM,c.key)?SLIM[c.key]:''),wd:x('b')||null,full:x('f')||null,fr:!!x('fr'),who:x('h')||'',near:x('e')||'',by:x('p')||(u?.length?u.map(k=>base.find(b=>b.key===k)).filter(Boolean).map(sname).join('、')+'の担当':r[3]||(r[2]?r[2]+'からの要請':''))}});for(const c of C)c.dir=dirOf(c);
  const sp=[...SPOTS,...plus?.m||[]].map(s=>({...s,spot:true}));
  labels=[...sp,...(plus?.q||[]).filter(p=>p.x!=null).map(p=>({t:p.t,x:p.x,y:p.y,pl:true})),...C.map(c=>{const m=c.way&&c.main&&sp.some(s=>Math.hypot(s.x-c.mid[0],s.y-c.mid[1])<60)?along(c.main,c.len*.75):c.mid;return{c,x:m[0],y:m[1],...(c.way&&c.main&&c.len>300?{z:[.5,.42,.58,.34,.66,.26,.74,.18,.82].map(k=>along(c.main,c.len*k))}:{})}}),...M.lifts.filter(l=>l[0]).map(l=>{let d=0;for(let k=2;k<l[2].length;k+=2)d+=Math.hypot(l[2][k]-l[2][k-2],l[2][k+1]-l[2][k-1]);const m=along(l[2],d*.3);return{t:l[0],x:m[0],y:m[1],lift:true}})];
  layoutCourses();here=veh?courseAt(veh.x,veh.y):-1;ghosted();
}
const facing=(P,hole)=>P.map((p,i)=>{let a=0;for(let i=0,j=p.length-2;i<p.length;j=i,i+=2)a+=p[j]*p[i+1]-p[i]*p[j+1];if(a<0===!!hole?.[i])return p;const r=[];for(let i=p.length-2;i>=0;i-=2)r.push(p[i],p[i+1]);return r}), // 輪の向きを、外側の輪と、抜けている所の輪とで逆にそろえる
  turned=z=>facing(z.p,z.p.map((p,i)=>{let n=0;for(const[k,q]of z.p.entries())if(k!==i){let v=0;for(const t of[0,.3,.6]){const m=Math.floor(p.length/2*t)*2;if(wraps(q,p[m],p[m+1]))v++}if(v>1)n++}return n%2>0})),
  wraps=(p,x,y)=>{let w=0;for(let i=0,j=p.length-2;i<p.length;j=i,i+=2)if((p[i+1]>y)!==(p[j+1]>y)&&x<(p[j]-p[i])*(y-p[i+1])/(p[j+1]-p[i+1])+p[i])w+=p[i+1]>p[j+1]?1:-1;return w}, // 点のまわりを、輪が何回まわるか
  solid=c=>c.mix?[...c.P,...c.P.slice(1)]:c.P; // 塗る形。追加データの範囲を二重に入れて、登録した範囲の線が交わっていても、重なった所が抜けないようにする
const shape=P=>{const q=new Path2D();for(const p of P){q.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)q.lineTo(p[i],p[i+1]);q.closePath()}return q},rule=c=>c.z?'evenodd':'nonzero',areaC=c=>c.z?c.z.reduce((s,z)=>s+z.a,0)*1e4:polyArea(c.poly);
const belts=new WeakMap();
function belt(k,w){ // 線のコースを幅 w の帯にしたときの、ふちの線。枝分かれや曲がりの内側で、帯の中に入る所は描かない
  const o=belts.get(k.path);if(o&&Math.abs(o.w/w-1)<.01)return o.p;const r=w/2,p=new Path2D(),S=[];for(const l of k.lines)for(let i=2;i<l.length;i+=2)S.push([l[i-2],l[i-1],l[i]-l[i-2],l[i+1]-l[i-1]]);
  const inn=(x,y)=>S.some(([a,b,u,v])=>{const t=clamp(((x-a)*u+(y-b)*v)/(u*u+v*v||1),0,1);return Math.hypot(x-a-t*u,y-b-t*v)<r*.985});
  for(const l of k.lines){const n=l.length/2,L=[],R=[],dir=i=>{const u=l[i*2+2]-l[i*2],v=l[i*2+3]-l[i*2+1],m=Math.hypot(u,v)||1;return[u/m,v/m]},cap=(i,[u,v])=>Array.from({length:11},(_,j)=>{const t=Math.PI*(.5-(j+1)/12),a=Math.cos(t)*r,b=Math.sin(t)*r;return[l[i*2]+u*a-v*b,l[i*2+1]+v*a+u*b]});
    for(let i=0;i<n;i++){const a=dir(Math.max(0,i-1)),b=dir(Math.min(n-2,i)),m=Math.hypot(a[0]+b[0],a[1]+b[1])||1,f=r*Math.min(2,2/m),x=-(a[1]+b[1])/m*f,y=(a[0]+b[0])/m*f;L.push([l[i*2]+x,l[i*2+1]+y]);R.push([l[i*2]-x,l[i*2+1]-y])}
    const e=dir(n-2),s=dir(0),Q=[...L,...cap(n-1,e),...R.reverse(),...cap(0,[-s[0],-s[1]]),L[0]];let a=Q[0],i0=inn(...a);if(!i0)p.moveTo(...a);
    for(const q of Q.slice(1)){const h=Math.max(1,Math.ceil(Math.hypot(q[0]-a[0],q[1]-a[1])/(r/2))),z=a;for(let j=1;j<=h;j++){const b=[z[0]+(q[0]-z[0])*j/h,z[1]+(q[1]-z[1])*j/h],i1=inn(...b);
      if(i1!==i0){let u=a,v=b;for(let t=0;t<8;t++){const m=[(u[0]+v[0])/2,(u[1]+v[1])/2];if(inn(...m)===i0)u=m;else v=m}i0?p.moveTo(...v):p.lineTo(...u)}if(!i1)p.lineTo(...b);i0=i1;a=b}a=q}}
  belts.set(k.path,{w,p});return p}
const seams=new WeakMap();
function lowOf(L){ // 圧雪しない斜面の破線。どれかのコースの範囲に入る所は、途切れて見えないように引かない
  let r=seams.get(L);if(r)return r;const R=[];for(const l of L){let q=null;for(let i=2;i<l.length;i+=2){const x=l[i-2],y=l[i-1],X=l[i]-x,Y=l[i+1]-y,h=Math.max(1,Math.ceil(Math.hypot(X,Y)/3));for(let j=0;j<h;j++){const n=cellAt(x+X*(j+.5)/h,y+Y*(j+.5)/h);if(n>=0&&owner[n]){q=null;continue}if(!q)R.push(q=[x+X*j/h,y+Y*j/h]);q.push(x+X*(j+1)/h,y+Y*(j+1)/h)}}}
  const Q=R.filter(q=>lenOf(q)>40);r=pathOf(Q);r.n=Q.length; // コースのあいだに残る短い切れ端も引かない
  seams.set(L,r);return r}
let outP=null,outC=null;const outer=()=>outC===C?outP:(outC=C,outP=C.some(k=>k.z)?lowOf([M.area]):pathOf([M.area])); // スキー場の外周の破線。範囲どうしの境目を点線にしたので、コースを横切る所は引かない
function seamOf(k){ // 範囲のふちを、外に面した所 o と、ほかのコースに接する所 s:[{j:相手,d:重なっている,p}] に分ける。同じコースの中の継ぎ目は、どちらにも入れない
  let r=seams.get(k.path);if(r)return r;const me=k.i+1,o=new Path2D(),S=new Map(),D=2.2,at=(x,y)=>{const n=cellAt(x,y);return n<0?[0,0]:[owner[n],also.get(n)||0]},has=(a,i)=>a[0]===i||a[1]===i;
  const kind=(x,y,u,v)=>{const a=at(x+v*D,y-u*D),b=at(x-v*D,y+u*D),A=has(a,me),B=has(b,me);if(A&&B)return'-';const q=A?b:B?a:a[0]?a:b,t=q[0];if(!t)return'';const c=C[t-1];if(!c.P&&(c.road||!c.lines.some(l=>onLine(l,x,y)?.e<cwid(c)/2+1.5)))return'';return t+(has(A?a:b,t)?'d':'')}; // 両側 2.2 m のマスの持ち主で見分ける
  const inn=(r,x,y)=>!k.mix?false:r?wraps(k.P[0],x,y)!==0:k.mix.some(z=>SN.within(z,x,y)); // 登録した範囲と追加データの範囲を合わせたとき、もう片方の中に入るふちは引かない
  for(const[r,p]of k.P.entries()){const L=[],n=p.length;for(let i=0;i<n;i+=2){const x=p[i],y=p[i+1],X=p[(i+2)%n]-x,Y=p[(i+3)%n]-y,l=Math.hypot(X,Y);if(l<.01)continue;const h=Math.ceil(l/3);for(let j=0;j<h;j++)L.push({a:[x+X*j/h,y+Y*j/h],b:[x+X*(j+1)/h,y+Y*(j+1)/h],l:l/h,e:j===h-1,k:inn(r,x+X*(j+.5)/h,y+Y*(j+.5)/h)?'-':kind(x+X*(j+.5)/h,y+Y*(j+.5)/h,X/l,Y/l)})}
    if(L.length<2)continue;const z=L.findIndex((q,i)=>q.k!==L.at(i-1).k);if(z>0)L.push(...L.splice(0,z));
    const R=[];for(const q of L){const t=R.at(-1);if(t?.k===q.k){t.q.push(q);t.l+=q.l}else R.push({k:q.k,l:q.l,q:[q]})}
    for(let i=0;i<R.length;i++){const a=R.at(i-1),b=R[(i+1)%R.length];if(R.length>2&&R[i].l<7&&a.k===b.k)R[i].k=a.k} // 短い途切れは、前後にそろえる
    let was=null;for(const t of R){if(t.k==='-'){was=null;continue}let P=o;if(t.k){let s=S.get(t.k);if(!s)S.set(t.k,s={j:parseInt(t.k)-1,d:t.k.endsWith('d'),p:new Path2D()});P=s.p}if(was!==P)P.moveTo(...t.q[0].a);t.q.forEach((q,i)=>{if(q.e||i===t.q.length-1)P.lineTo(...q.b)});was=P}}
  seams.set(k.path,r={o,s:[...S.values()]});return r}
function polyArea(p){let a=0;for(let i=0,j=p.length-2;i<p.length;j=i,i+=2)a+=p[j]*p[i+1]-p[i]*p[j+1];return Math.abs(a/2)}
function center(p){let x=0,y=0,a=0;for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){const k=p[j]*p[i+1]-p[i]*p[j+1];a+=k;x+=(p[j]+p[i])*k;y+=(p[j+1]+p[i+1])*k}return Math.abs(a)<1?[p[0],p[1],0]:[x/3/a,y/3/a,0]}
function eachInside(P,f,odd){ // 範囲 [輪,…] の内側のマス。巻き数で判定するので、囲む線が交わっても抜けない　odd:区切りの線。内側の輪は、抜けている所とみる
  let y0=1e9,y1=-1e9;for(const p of P)for(let i=1;i<p.length;i+=2){y0=Math.min(y0,p[i]);y1=Math.max(y1,p[i])}
  const j0=clamp(Math.floor((y0-M.y0)/CELL),0,GH-1),j1=clamp(Math.floor((y1-M.y0)/CELL),0,GH-1);
  for(let j=j0;j<=j1;j++){const y=M.y0+(j+.5)*CELL,X=[];
    for(const p of P)for(let i=0,k=p.length-2;i<p.length;k=i,i+=2){const a=p[k+1],b=p[i+1];if((a<=y)!==(b<=y))X.push([p[k]+(y-a)/(b-a)*(p[i]-p[k]),b>a?1:-1])}
    X.sort((a,b)=>a[0]-b[0]);let w=0;
    for(let k=0;k<X.length-1;k++){w+=X[k][1];if(odd?!(w&1):!w)continue;const a=clamp(Math.ceil((X[k][0]-M.x0)/CELL-.5),0,GW),b=clamp(Math.ceil((X[k+1][0]-M.x0)/CELL-.5),0,GW);for(let i=a;i<b;i++)f(j*GW+i)}
  }
}
const cname=c=>cp[c.key]?.name||c.name||c.key,cut=n=>n.replace(/ゲレンデ(?=.)|(ゲレンデ|コース)$/g,''),sname=c=>cut(cname(c)),cwid=c=>cp[c.key]?.w||(c.road||c.slim?c.wd||6:set.cw);
/* 方面。コースの一覧は、この5つに分けて、この順に並べる。毎日でない所（降った時・要請のとき）は混ぜずに、最後の「要請」にまとめる。はじめの分け方と順は、圧雪している人に聞いた */
const DIR=[['やまびこ','やまびこ方面'],['上ノ平','上ノ平方面'],['林間','林間方面'],['日影<br>長坂','日影・長坂方面'],['柄沢','柄沢方面'],['要請','要請','降った時や、要請が来た時だけ踏む所']],
  DORD=Object.fromEntries([['やまびこゲレンデAコース','やまびこゲレンデBコース','やまびこゲレンデCコース','やまびこゲレンデDコース','やまびこゲレンデEコース','青木','やまびこCD間の道','やまびこBC間の道','やまびこへ上がる道'],
    ['小毛無ゲレンデAコース','小毛無ゲレンデBコース','ブナ林コース','水無ゲレンデA（通路）','水無ゲレンデBコース','水無ゲレンデAコース','湯の峰ゲレンデ','湯の峰（閉鎖）','中間駅〜パラダイスの道','上ノ平ゲレンデ','上ノ平ゲレンデファミリーレーン','パラダイスゲレンデ','別荘地の道つけ'],
    ['林間コース','林間コース（ショートカット）','シュナイダーコース','チャレンジコース','チャレンジ39度のカベ','ユートピアAコース','ユートピアBコース','カンダハー西コース','カンダハー東コース'],
    ['日影ゲレンデAコース','日影ゲレンデBコース','日影のカベ','日影ゴンドラ乗り場の道','伊勢宮ゲレンデ','長坂ゲレンデ','クマタカコース','牛首コース','黒鞍コース'],
    ['柄沢ゲレンデ','スカイラインコース','カモシカコース','タヌキコース','ウサギコース','キツネコース','グランプリコース','ジャンピングコース','向林コース','はちまんコース','柄沢連絡コース']].flatMap((L,g)=>L.map((k,i)=>[k,[g,i]])));
function dirOf(c,n=0){ // [方面,並び,…]。表にないコースは、近いコース（near）のすぐ後。それもなければ、いちばん近いコースの方面の最後
  if(own(DORD,c.key))return DORD[c.key];const p=c.near&&n<4&&C.find(q=>q.key===c.near);if(p){const[g,i,d=0]=dirOf(p,n+1);return[g,i+.1**(d+1),d+1]}
  let b=Infinity,g=0;if(c.mid)for(const q of C)if(own(DORD,q.key))for(const l of q.lines.length?q.lines:[q.mid])for(let i=0;i+1<l.length;i+=2){const d=(l[i]-c.mid[0])**2+(l[i+1]-c.mid[1])**2;if(d<b){b=d;g=DORD[q.key][0]}}return[g,99];
}
const dirs=L=>DIR.map(([s,t,m],i)=>({i,s,t,m,L:L.filter(c=>(c.when==='snow'||c.when==='req'?5:c.dir[0])===i).sort((a,b)=>(i===5?(a.when==='req')-(b.when==='req')||a.dir[0]-b.dir[0]:0)||a.dir[1]-b.dir[1]||a.i-b.i)})),byDir=L=>dirs(L).flatMap(g=>g.L), // 方面ごとに分ける
  dirOpts=v=>dirs(C).map(g=>g.L.length?`<optgroup label="${g.t}">${g.L.map(c=>`<option value="${esc(c.key)}"${c.key===v?' selected':''}>${esc(cname(c))}</option>`).join('')}</optgroup>`:'').join(''),
  dirBar=G=>`<nav id="dbar" aria-label="方面">${G.map(g=>`<button data-a="jump" data-v="${g.i}"${g.L.length?'':' disabled'}>${g.s}</button>`).join('')}</nav>`,dirHead=(g,x='')=>`<li class="dh" id="dir${g.i}"><b>${g.t}</b>${g.m?`<small>${g.m}</small>`:''}${x}</li>`,
  dirSub=(c,all)=>[lax(c)&&(all||cstat(c)!==3)?c.road?'夏道':whenOf(c):'',c.by,all===true&&goesNow(c)&&!inDuty(c.key)?'今日の担当に合う所':''].filter(Boolean).map(x=>`<i>${esc(x)}</i>`).join('').replace(/^(.+)$/,'<br><small class="sub">$1</small>');
const lax=c=>!!c.road||c.when!=='day',mineT=t=>t.type==='course'||t.type==='req'&&!!t.c&&C.some(c=>c.key===t.c&&lax(c)); // lax:入れた日だけ数えるコース（夏道は通り道、ほかは when の分）　mineT:そのコースを今日踏む、というタスクか
const skipped=(c,D)=>lax(c)?!(D?D.includes(c.key):tasks.some(t=>t.c===c.key&&(t.type==='course'||t.type==='req'))):!!cp[c.key]?.skip,cstat=c=>shift?.stat[c.key]??(skipped(c)?3:0); // D:終えた記録の担当コース
const fresh=c=>{const s=shift?.stat[c.key];return s!=null?s===0:guest(c)?tally(c)[2]>=c.total*HELP/100:!skipped(c)||worked(c)},guest=(c,D)=>!lax(c)&&(D?D.length>0&&!D.includes(c.key):!inDuty(c.key)&&tasks.some(t=>t.type==='course')),loose=c=>c.when==='pass'||c.when==='all',plain=c=>!c.P&&!c.road&&loose(c),worked=c=>!c.road&&!loose(c)&&c.when!=='other'&&tally(c)[2]>=c.total*.2; // fresh:踏み始めたら「作業中」にするか。担当に入れずに踏んだ道は、2割を超えたら　guest:担当を選んである日の、担当でないコース。道中で通っただけでは始めたことにせず、半分近く（HELP%）踏んだら、手伝ったとみる　loose:毎日踏むが、だれの担当でもない所　plain:そのうち、範囲がなく線だけの所。地図では、範囲のコースと同じ見た目の帯にする
const fullC=c=>cp[c.key]?.full||c.full||100,nearly=c=>fullC(c)<100&&pct(c)>=fullC(c); // nearly:100%にならないコースで、だいたい踏み終えたか
/* 2つのコースの範囲が重なる所は、どちらの担当も踏める所。c.pr:{a,b:2つのコース,n:広さ,d:踏んだ分}
   どちらかだけが今日の担当なら、そのコースの分にする。踏んでいない分は、相手が踏むこともあるので、広さに入れない。両方とも自分の担当の日だけは、全部を踏む分に入れる
   w:同じ道の上を通る、2つの道のコース。1台で踏む道なので、自分の分は、いつも全部を広さに入れる */
let dutyAt=null;const onDuty=k=>dutyAt?dutyAt.includes(k):inDuty(k); // dutyAt:終えた記録を数え直すときの、その日の担当コース
const tally=c=>{let num=c.done,den=c.total,cnt=c.done,low=0;for(const p of c.pr){const me=onDuty(c.key),it=onDuty(C[p.a===c.i?p.b:p.a].key);if(!me||it)cnt-=p.d;if(p.w){if(it&&!me){num-=p.d;den-=p.n}continue}if(!me)low+=p.n*.25;if(it&&!me){num-=p.d;den-=p.n}else if(!it||!me)den-=p.n-p.d}return[num,den,cnt,low]}; // [踏んだ分, 踏む広さ, 「作業中」にするかを決める分, その下限]　low:重なる所の端の車線を踏むと、車両の幅とGPSのずれで、相手の範囲にも少しかかる。その分だけでは始めたことにしない
const trod=c=>{const[,,n,low]=tally(c);return n>0&&n>=Math.max(low,c.slim?c.total*.2:c.z?Math.min(clamp(c.total*.025,80,240),c.total*.3):c.total*.025)},pct=c=>{const[n,d]=tally(c);return d>0?clamp(Math.round(n/d*100),trod(c)?1:0,100):0}; // trod:圧雪したとみるか。区切りの線で数えるコースは広さがまちまちなので、割合のほかに 0.05〜0.15 ha（幅5 mで100〜300 m）の間でも決める
function pathOf(ls){const p=new Path2D();for(const l of ls){p.moveTo(l[0],l[1]);for(let i=2;i<l.length;i+=2)p.lineTo(l[i],l[i+1])}return p}
function along(l,d){for(let i=2;i<l.length;i+=2){const dx=l[i]-l[i-2],dy=l[i+1]-l[i-1],s=Math.hypot(dx,dy);if(d<=s||i===l.length-2){const f=s?clamp(d/s,0,1):0;return[l[i-2]+dx*f,l[i-1]+dy*f,Math.atan2(dx,dy)]}d-=s}return[l[0],l[1],0]}
function eachCell(ax,ay,bx,by,r,f){
  const i0=clamp(Math.floor((Math.min(ax,bx)-r-M.x0)/CELL),0,GW-1),i1=clamp(Math.floor((Math.max(ax,bx)+r-M.x0)/CELL),0,GW-1);
  const j0=clamp(Math.floor((Math.min(ay,by)-r-M.y0)/CELL),0,GH-1),j1=clamp(Math.floor((Math.max(ay,by)+r-M.y0)/CELL),0,GH-1);
  const dx=bx-ax,dy=by-ay,q=dx*dx+dy*dy;
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
    const x=M.x0+(i+.5)*CELL-ax,y=M.y0+(j+.5)*CELL-ay,t=q?clamp((x*dx+y*dy)/q,0,1):0,e=(x-t*dx)**2+(y-t*dy)**2;
    if(e<=r*r)f(j*GW+i,e);
  }
}
function layoutCourses(){
  owner.fill(0);slimM.fill(0);also.clear();duos.clear();for(const c of C)c.pr=[];const best=new Float32Array(GW*GH).fill(1e9),near=L=>{const b=[1e9,1e9,-1e9,-1e9];for(const l of L)for(let k=0;k<l.length;k+=2){grow(b,l[k]-20,l[k+1]-20);grow(b,l[k]+20,l[k+1]+20)}slim.push(b)};
  slim=[];const line=(c,ok)=>{const r=c.slim?Math.max(8,cwid(c)/2):cwid(c)/2;if(c.slim)near(c.lines);for(const l of c.lines)for(let k=2;k<l.length;k+=2)eachCell(l[k-2],l[k-1],l[k],l[k+1],r,(n,e)=>{if(e<best[n]&&(!ok||ok(n))){best[n]=e;owner[n]=c.i+1}})};
  for(const c of C){c.total=0;if(!c.P&&!c.road&&!c.way)line(c)}
  const F=C.filter(c=>c.P).flatMap(c=>[...(Z=>Z?[{c,P:Z.flatMap(z=>z.p),r:c.pz?1:0,a:Z.reduce((s,z)=>s+z.a,0)*1e4}]:[])(c.z||c.mix),...(c.z?[]:[{c,P:c.P.slice(0,1),r:2,a:polyArea(c.poly)}])]).sort((a,b)=>a.r-b.r||b.a-a.a),B=F.some(f=>f.r<2)?owner.slice():null;
  for(const{c,P,r}of F){const me=c.i+1;eachInside(P,n=>{const o=owner[n];if(o&&o!==me){if(r===1&&C[o-1].pz||r===2&&also.get(n)===me)also.set(n,o);else if(r===2)also.delete(n)}owner[n]=me},r<2)} // 自分で登録した範囲、追加データの範囲、区切りの線の順に使う。同じものどうしが重なったら、小さいほうにする。追加データの範囲どうしが重なった所は、両方の担当が踏む所なので、also に入れて両方で数える
  if(B){const N=new Uint32Array(256),Q=new Uint32Array(256);for(let n=0;n<B.length;n++)if(B[n]){N[B[n]]++;if(owner[n]===B[n])Q[B[n]]++} // 区切りの線のないコースが、ほかのコースの範囲にほとんど入ってしまうときは、線の幅のほうを残す
    if(N.some((v,k)=>v&&Q[k]<v*.2))for(let n=0;n<B.length;n++)if(B[n]&&Q[B[n]]<N[B[n]]*.2)owner[n]=B[n]}
  best.fill(1e9);for(const c of C)if(!c.P&&!c.way&&c.when==='pass')line(c); // 担当の決まっていないコースは、となりのコースの範囲の中を通っていても、分けて数える
  const free=n=>!owner[n]||C[owner[n]-1].road||C[owner[n]-1].way;best.fill(1e9);for(const c of C)if(c.road||c.way)line(c,free); // 道がコースと重なる所は、コースとして数える
  for(const c of C)for(const z of c.z||c.mix||[])if(z.thin){near(z.p);eachInside(z.p,n=>{if(owner[n]===c.i+1)slimM[n]=1},true)}
  for(const h of plus?.h||[])eachInside(h.p,n=>{owner[n]=0;also.delete(n)},true); // 崖は、どのコースにも数えない
  for(let n=0;n<owner.length;n++)if(owner[n]){const c=C[owner[n]-1];c.total++;if(c.slim)slimM[n]=1}
  for(const[n,o]of also)if(slimM[n]||owner[n]===o||!C[owner[n]-1]?.pz)also.delete(n);else duo(n,o);
  const W=new Map();for(const c of C)if(c.way&&!c.P){const r=Math.max(8,cwid(c)/2);for(const l of c.lines)for(let k=2;k<l.length;k+=2)eachCell(l[k-2],l[k-1],l[k],l[k+1],r,n=>{const o=owner[n];if(!o||o===c.i+1||!C[o-1].way)return;const k=duoKey(n,c.i+1);let M=W.get(k);if(!M)W.set(k,M=new Map());M.set(n,c.i+1)})}
  for(const M of W.values())if(M.size*CELL*CELL>16*60)for(const[n,o]of M)if(!also.has(n))duo(n,o).w=1; // 同じ道の上を60 mより長くいっしょに通るコースは、どちらにも数える。交わるだけの所は、近いほうの分のまま
  recover();
}
let cells=0,slim=[];const also=new Map(),duos=new Map(),duoKey=(n,o)=>Math.min(o,owner[n])*1000+Math.max(o,owner[n]),slimC=new Set(); // slimM:細い道のマス。GPSのずれを見込んで、広めに数える　slim:細い道がある範囲　slimC:そのうち、走ったとみるマス
function stamp(ax,ay,bx,by,w){
  if(ax<M.x0||ax>M.x1||ay<M.y0||ay>M.y1){extra+=Math.hypot(bx-ax,by-ay)*w;return}
  eachCell(ax,ay,bx,by,w/2,n=>{if(!cov[n]){cov[n]=1;cells++;if(owner[n]&&!slimM[n]){C[owner[n]-1].done++;const o=also.get(n);if(o){C[o-1].done++;duos.get(duoKey(n,o)).d++}}}});
  if(slim.some(b=>ax>b[0]&&ax<b[2]&&ay>b[1]&&ay<b[3]))eachCell(ax,ay,bx,by,13,n=>{if(slimM[n]&&owner[n]&&!slimC.has(n)){slimC.add(n);C[owner[n]-1].done++;const o=also.get(n);if(o){C[o-1].done++;duos.get(duoKey(n,o)).d++}}});
}
function recover(){ // 記録した線から塗りつぶしと距離を計算し直す
  cov.fill(0);slimC.clear();cells=0;dist=0;extra=0;trav=0;made=0;for(const c of C)c.done=0;for(const p of duos.values())p.d=0;
  for(const k of chunks)if(k.e)made+=lenOf(k.p);
  for(const k of chunks)for(let i=2;i<k.p.length;i+=2){if(k.g===0){trav+=Math.hypot(k.p[i]-k.p[i-2],k.p[i+1]-k.p[i-1]);continue}stamp(k.p[i-2],k.p[i-1],k.p[i],k.p[i+1],k.w);dist+=Math.hypot(k.p[i]-k.p[i-2],k.p[i+1]-k.p[i-1])}
}
const area=()=>cells*CELL*CELL+extra;
function duo(n,o){also.set(n,o);C[o-1].total++;const k=duoKey(n,o);let p=duos.get(k);if(!p){const a=Math.min(o,owner[n])-1,b=Math.max(o,owner[n])-1;duos.set(k,p={a,b,n:0,d:0});C[a].pr.push(p);C[b].pr.push(p)}p.n++;return p} // マス n を、持ち主のほかに、コース o の分にも数える
const cellAt=(x,y)=>{const i=Math.floor((x-M.x0)/CELL),j=Math.floor((y-M.y0)/CELL);return i<0||j<0||i>=GW||j>=GH?-1:j*GW+i};
const courseAt=(x,y,was)=>{const n=cellAt(x,y);if(n<0)return-1;const o=owner[n]-1,a=(also.get(n)||0)-1;if(a<0)return o;const p=onDuty(C[o].key),q=onDuty(C[a].key);return p!==q?q?a:o:was===a?a:o}; // 両方の担当が踏む所は、今日の担当のほうを出す。どちらとも言えないときは、いままで走っていたほう（was）のままにする
const dem=Uint16Array.from({length:M.demN**2},(()=>{const b=atob(M.dem);return(_,i)=>b.charCodeAt(2*i)|b.charCodeAt(2*i+1)<<8})());
function elev(x,y){const n=M.demN,g=(M.x1-M.x0)/n,u=(x-M.x0)/g-.5,v=(M.y1-y)/g-.5,i=Math.floor(u),j=Math.floor(v);if(i<0||j<0||i>n-2||j>n-2)return null;const a=u-i,b=v-j,q=(J,I)=>dem[J*n+I]/10;return(q(j,i)*(1-a)+q(j,i+1)*a)*(1-b)+(q(j+1,i)*(1-a)+q(j+1,i+1)*a)*b}

/* ---------- 記録する線 ---------- */
let seq=0,clock=()=>Date.now();
function newChunk(x,y,on){cur={id:shift.id+'-'+pad(++seq).padStart(6,'0'),shift:shift.id,run,w:gwid(),g:on?1:0,p:[x,y],t:clock(),s:[0],bb:[x,y,x,y]};chunks.push(cur)}
const grow=(b,x,y)=>{b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y)};
const box=c=>{c.bb=[1e9,1e9,-1e9,-1e9];for(let i=0;i<c.p.length;i+=2)grow(c.bb,c.p[i],c.p[i+1]);return c};
function closeChunk(){if(cur){if(cur.p.length<4)chunks.splice(chunks.indexOf(cur),1);else if(!shift.demo)db.putChunk(cur)}cur=null}
function paint(x,y,on=true){ // on: 圧雪中。止めている間も走った跡として残す
  x=Math.round(x*10)/10;y=Math.round(y*10)/10;
  if(!cur){newChunk(x,y,on);return}
  const p=cur.p,ax=p[p.length-2],ay=p[p.length-1],d=Math.hypot(x-ax,y-ay);
  if(d<(on?1.5:5))return;
  p.push(x,y);cur.s.push(Math.round((clock()-cur.t)/1000));grow(cur.bb,x,y);cur.path=null;
  if(!on){trav+=d;drawLive(cur);if(p.length>=240){closeChunk();newChunk(x,y,on)}return}
  dist+=d;runDist+=d;stamp(ax,ay,x,y,cur.w);
  drawLive(cur);
  const c=courseAt(x,y);if(c>=0&&fresh(C[c])&&trod(C[c])){shift.stat[C[c].key]=1;saveShift();stale=true}
  if(p.length>=240){closeChunk();newChunk(x,y,on)}
}
setInterval(()=>{if(cur&&shift&&!shift.demo&&cur.p.length>3)db.putChunk(cur)},5000);

/* ---------- 途切れた区間 ---------- */
// ほかのアプリを開いている間は、iPhoneがこのアプリの測位を止める。戻ったときに、前後の位置から通った所を推定してつなぐ
let tail=null,gapQ=null; // tail:圧雪中に最後に測った位置 {x,y,t,v:それまでの速さ}　gapQ:つなぐかどうかを聞いている区間
const lenOf=p=>{let d=0;for(let i=2;i<p.length;i+=2)d+=Math.hypot(p[i]-p[i-2],p[i+1]-p[i-1]);return d};
const wait1=s=>s<60?`${Math.round(s)}秒`:`${Math.round(s/60)}分`,near1=d=>d<1000?`約${Math.max(10,Math.round(d/10)*10)} m`:`約${km(d)} km`;
function onLine(l,x,y){ // 線の上でいちばん近い所。d:始点からの道のり　o:右への離れ　e:離れ
  let b=null,s=0;
  for(let i=2;i<l.length;i+=2){const ax=l[i-2],ay=l[i-1],dx=l[i]-ax,dy=l[i+1]-ay,L=Math.hypot(dx,dy);if(!L)continue;
    const t=clamp(((x-ax)*dx+(y-ay)*dy)/L/L,0,1),ex=x-ax-dx*t,ey=y-ay-dy*t,e=Math.hypot(ex,ey);if(!b||e<b.e)b={d:s+L*t,e,o:(ex*dy-ey*dx)/L};s+=L}
  return b;
}
function route(a,b){ // a から b まで通った所。同じコースの中なら線に沿わせ、それ以外は近いときだけまっすぐ結ぶ
  const D=Math.hypot(b.x-a.x,b.y-a.y);let q=null;
  if(D>25)for(const c of C)for(const l of c.lines){const u=onLine(l,a.x,a.y),v=onLine(l,b.x,b.y);if(!u||!v)continue;
    if(Math.max(u.e,v.e)>cwid(c)/2+12||u.e-Math.abs(u.o)>8||v.e-Math.abs(v.o)>8||Math.abs(v.d-u.d)>D*1.6+30)continue; // コースの外や、線の端から先へはみ出した所では使わない
    if(!q||u.e+v.e<q.k)q={k:u.e+v.e,l,u,v}}
  if(!q&&D>200)return null;
  const n=Math.max(1,Math.round((q?Math.abs(q.v.d-q.u.d):D)/8));let P=[];
  for(let i=0;i<=n;i++){const f=i/n;if(!q){P.push([a.x+(b.x-a.x)*f,a.y+(b.y-a.y)*f]);continue}
    const[x,y,h]=along(q.l,q.u.d+(q.v.d-q.u.d)*f),o=q.u.o+(q.v.o-q.u.o)*f;P.push([x+Math.cos(h)*o,y-Math.sin(h)*o])}
  P[0]=[a.x,a.y];P[n]=[b.x,b.y];
  for(let k=0;k<3;k++)P=P.map((p,i)=>i&&i<n?[(P[i-1][0]+p[0]*2+P[i+1][0])/4,(P[i-1][1]+p[1]*2+P[i+1][1])/4]:p); // 線の角を丸める
  return P.flat().map(v=>Math.round(v*10)/10);
}
function tie(a,b,p){ // 推定した線を、圧雪した線として記録に加える（e を付けて、測った線と見分ける）
  const T=b.t-a.t,L=lenOf(p),s=[0];let d=0;for(let i=2;i<p.length;i+=2){d+=Math.hypot(p[i]-p[i-2],p[i+1]-p[i-1]);s.push(Math.round(T*d/(L||1)/1000))}
  const k=box({id:shift.id+'-'+pad(++seq).padStart(6,'0'),shift:shift.id,run:a.run,w:gwid(),g:1,e:1,p,t:a.t,s}),i=chunks.findIndex(q=>q.t>a.t),sh=shift;
  chunks.splice(i<0?chunks.length:i,0,k);if(!shift.demo)db.putChunk(k);recover();if(a.run===run)runDist+=L;
  for(const c of C)if(fresh(c)&&trod(c))shift.stat[c.key]=1;saveShift();stale=dirty=true;
  return()=>{if(shift!==sh)return;chunks=chunks.filter(q=>q!==k);if(!shift.demo)db.delChunk(k.id);recover();if(a.run===run)runDist-=L;stale=dirty=true;hud()};
}
function bridge(a,b){ // 圧雪中に測位が途切れて、また取れたとき
  const D=Math.hypot(b.x-a.x,b.y-a.y),T=(b.t-a.t)/1000;
  if(D<8){newChunk(a.x,a.y,true);return}if(D>T*8+30)return; // ほとんど動いていない／雪上車では動けない距離なので、測位の飛び
  const p=route(a,b),L=p&&lenOf(p),r=L/(Math.max(a.v,1)*T),when=`${hm(a.t)}〜${hm(b.t)}`;
  if(p&&T<=300&&(L<=60||r>=.45&&r<=1.9)){const u=tie(a,b,p);if(T>12)toast(`途切れた${wait1(T)}（${near1(L)}）を、推定の線でつなぎました`,u)}
  else if(p&&T<=1800&&L<=1500){gapQ={a,b:{x:b.x,y:b.y,t:b.t},p,L,when};dirty=true}
  else if(T>12)toast(`${when} は記録できませんでした`);
}
let ov0='';
function overHud(){ // 作業中は、重ねている線の名前。全画面の地図では、出している走行データの名前を、線の色と並べて出す
  const m=onMap(),L=m?shown():ghost&&shift&&!still()&&!ar&&!parked()?[ghost]:[],h=m||L.length?[m,night,...L.map(r=>r.n)].join('|'):'';if(h===ov0)return;ov0=h;stale=dirty=true;$('over').hidden=!h;if(!h)return;
  $('over').classList.toggle('none',!L.length);$('ooff').hidden=!L.length;$('oname').innerHTML=L.length?L.map((r,i)=>`<i style="background:${K.way[i]}"></i><span${i?'':' id="otext"'}>${esc(r.n)}</span>`).join(''):'<span id="otext">走行データを出す</span>';
  $('oname').setAttribute('aria-label',m?L.length?'地図に出す走行データを選び直す':'地図に出す走行データを選ぶ':'重ねた線の動きを見る');$('ooff').setAttribute('aria-label',m?'走行データを消す':'重ねた線を消す');
}
/* 作業中の地図に敷く、SnowSatの積雪の色。いちばん新しい日の平均を、色だけで薄く出す。はじめから出し、左上の札で消したり出したりする（set.sn が 0 なら消している）。細かい数字は、一覧とSnowSatの画面で見る */
let TN=null,tn0=''; // TN:計算したもの {k:もとにしたもの,Z,T,hid}　tn0:札に出しているもの
const canTint=()=>(big||!!shift&&!parked())&&!still()&&!ar&&snow.L.length>0; // 作業中の地図と、全画面の地図
function tintOf(){if(!canTint()||set.sn===0)return null;const k=[snow.L[0],zone,snow.th,C.length];if(!TN||k.some((v,i)=>v!==TN.k[i]))TN={k,...snowMap(0)};return TN}
function tintHud(){
  const q=canTint(),on=q&&set.sn!==0,d=q?shift?.demo?'見本':sd(snow.L[0].t):'',h=q?`${on}${night}${d}${big}`:'';if(h===tn0)return;tn0=h;stale=dirty=true;const b=$('tint');b.hidden=!q;if(!q)return;
  b.setAttribute('aria-pressed',on);$('tday').innerHTML=on?`積雪　${d}<small>平均 cm</small>`:'積雪の色を出す';$('tkey').hidden=!on;
  if(on)$('tkey').innerHTML=`<span>${K.n.map(c=>`<b style="background:${blend(c,K===PAL.day?'#1d2f41':'#120d08',K.ta[0])}"></b>`).join('')}</span><span>${NB.map(v=>`<em>${v}</em>`).join('')}</span>${big?'<small>斜線と「？」は目安</small>':''}`;
}
function tintLabels(put,F,t){ // 全画面の地図では、コースの名前に積雪の数字を付ける。確かな所、目安の所の順に、重ならないように出す　戻り値:数字のあるコース（名前だけをもう一度出さない）
  const L=[...t.Z.map(e=>[slope(e.q.n,e.c,e.z),e.z.m,e.q,e.c?.key]),...C.filter(k=>t.T.has(k.key)).map(k=>[cname0(k),k.mid,t.T.get(k.key),k.key])].filter(e=>e[2].d!==null).sort((a,b)=>b[2].ok-a[2].ok),B=besides(),f=`600 ${cam.s<.16?13:15}px ${F}`,S=new Set();g.font=f;
  for(const[n,p,q,k]of L){if(k)S.add(k);const[x,y]=toScr(p[0],p[1]),s=`${cam.s<.3?cut(n):n}　${cmOf(q.d)}${q.ok?'':'？'}`,h=g.measureText(s).width/2+8,X=beside(x,y,h,B);if(X!=null&&y>free[1]+8&&y<free[3]-8)put(s,X,y,f,q.ok?K.txt:K.txt2)}
  return S;
}
const blend=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*t+parseInt(b.slice(i,i+2),16)*(1-t)).toString(16).padStart(2,'0')).join(''); // 地図に重ねたときの見え方に、札の色をそろえる
$('tint').onclick=()=>{set.sn=set.sn===0?1:0;saveKV('set',set);tintHud()};
function drawTint(c,u,t,X){ // 色が濁らないように、暗い面を1枚敷いてから塗る。目安の所は薄くして、斜線を入れる
  const L=[...t.Z.map(e=>({q:e.q,P:zpath(e.z),r:'evenodd',g:Math.max(0,5-e.z.w*cam.s)})),...C.filter(k=>t.T.has(k.key)).map(k=>({q:t.T.get(k.key),P:k.path,r:k.P?rule(k):'',g:k.P?0:Math.max(cwid(k)*cam.s,5)}))].filter(o=>o.q.d!==null).sort((a,b)=>a.q.ok-b.q.ok);
  for(const{q,P,r,g}of L){const f=(col,a)=>{c.globalAlpha=a;c.fillStyle=c.strokeStyle=col;if(r)c.fill(P,r);if(g){c.lineWidth=g*u;c.stroke(P)}c.globalAlpha=1};f(X.under,1);f(K.n[nstep(q.d)],X.ta[q.ok?0:1]);if(!q.ok)f(hatch(u*2.2),.36)}
}
function gapHud(){const q=!!shift&&!still()&&!ar&&!parked()&&gapQ;$('gap').hidden=!q;if(q){$('gname').textContent=q.when;$('glen').textContent=`途切れ ${near1(q.L)}`}}
$('gyes').onclick=()=>{const q=gapQ;gapQ=null;const u=tie(q.a,q.b,q.p);hud();toast('推定の線でつなぎました',u)};
$('gno').onclick=()=>{gapQ=null;dirty=true;hud()};
const ends1=()=>chunks.filter(k=>k.g!==0).reduce((a,b)=>!a||endOf(b)>endOf(a)?b:a,null);
function goOn(){ // アプリが読み込み直されたとき、圧雪中だったなら止めずに続ける
  const on=shift.groom,k=ends1(),q=k&&{x:k.p.at(-2),y:k.p.at(-1),t:endOf(k),v:k.s?.at(-1)>9?lenOf(k.p)/k.s.at(-1):2.5,run:k.run},h=shift.tail,t=h&&!(q?.t>h.t)?h:q;delete shift.tail; // 隠れたときに残した位置と、最後の線の終わりの、新しい方から続ける
  const at=on>1&&on>(t?.t||0)?on:0; // at:圧雪を始めてから、まだ一度も測っていないときの、始めた時刻
  if(!on||!running()||shift.idle||!(at||t)||Date.now()-(at||t.t)>(set.auto?108e5:18e5))return shift.groom=false; // 自動で始める設定なら3時間、そうでなければ30分までは続ける
  if(at){run=at;runDist=0;return groom=true}
  tail=t;run=t.run;runDist=chunks.reduce((m,q)=>q.g!==0&&q.run===run?m+lenOf(q.p):m,0);return groom=true;
}

/* ---------- 高度の記録 ---------- */
// iPhoneの高度を、位置と時刻と一緒に残す。8mか数秒ごとに1つにまとめる。止まっている間も残し、始動と終業の場所での値を、日ごとのずれを直すのに使う
const ZN=7; // 1つ分の数：始動からの秒、x、y、高度、水平の誤差、高さの誤差（どれも10cm単位）、測った回数。秒は9時間を超えると負の数で残るので、読むときに &65535 で戻す
let zlog=[],zg=null,zs=0; // zg:まとめている途中　zs:保存した数
function endZ(){const n=zg.n,q=v=>Math.round(clamp(v/n*10,-32000,32000));zlog.push(Math.round(clamp((zg.t/n-shift.start)/1000,0,65535)),q(zg.x),q(zg.y),q(zg.z),q(zg.a),q(zg.q),n);zg=null}
function logZ(f){
  if(f.z==null||!(f.za>0)||f.za>60||f.acc>ACC_MAX)return;const t=clock();
  if(zg){const d=Math.hypot(f.x-zg.x0,f.y-zg.y0),s=(t-zg.t0)/1000;if(d>=8||s>=(d<3?30:6)||s<0)endZ()}
  zg??={x0:f.x,y0:f.y,t0:t,x:0,y:0,z:0,t:0,a:0,q:0,n:0};zg.x+=f.x;zg.y+=f.y;zg.z+=f.z;zg.t+=t;zg.a+=f.acc;zg.q+=f.za;zg.n++;
}
/* 高度の基準。iPhoneは海面からの高さを出すが、Androidは、地球をならした形（WGS84の楕円体）からの高さを出す決まりで、野沢温泉では41 m高くなる（EGM96で40.8〜41.1 m）。
   海面からの高さを出す端末があっても合うように、走りながら地図の標高と比べて、近いほうに決める（set.zo が 0 なら海面から）。記録には測ったままの値を残し、引く高さ（h）に入れておく */
const GEOID=41,offZ=()=>AND&&set.zo!==0?GEOID:0,hz=()=>set.mh+offZ();let zd=[],zt=0; // hz:測った値からこれを引くと、雪面の標高になる
function whichZ(f){ // 走っている間の4秒ごとの値を40回集めて、真ん中の値で決める。逆に直すのは、はっきり近いときだけ
  const t=clock();if(!AND||f.z==null||!(f.v>.8)||f.acc>12||t-zt<4000&&t>=zt)return;const e=elev(f.x,f.y);if(e==null)return;zt=t;zd.push(f.z-set.mh-e);if(zd.length<40)return;
  const m=zd.sort((a,b)=>a-b)[20];zd=[];if(offZ()?m<12:m>29){set.zo=offZ()?0:GEOID;saveKV('set',set)}
}
const packZ=()=>({v:1,h:hz(),d:Int16Array.from(zlog)});
function saveZ(){if(!shift||shift.demo||zlog.length===zs)return;zs=zlog.length;return db.set('alt-'+shift.id,packZ())}
setInterval(saveZ,60000);

/* ---------- 測位 ---------- */
/* 進む向き。iPhoneが出す向き（f.h）は、ゆっくり走っている間に大きく外れることがあり、外れたことも分からない。位置はなめらかに出るので、数メートル前にいた所から見た向きで決める */
function headBy(v,f){ // v.tr:少し前までにいた所　v.bk:バックで走った長さ　v.ok:走った線から向きを決めたことがある
  const T=v.tr??=[],l=T.at(-1);if(f.acc>60)return;
  const d=l?Math.hypot(f.x-l[0],f.y-l[1]):0,s=l?(f.t-l[2])/1000:0;
  if(!l||s>20||s<0||d>60){v.tr=[[f.x,f.y,f.t]];v.bk=0;if((!v.ok||d>60)&&f.h!=null&&f.v>.6)v.h=f.h;return} // 走り出しと、測位が長く途切れたあとは、そこから見直す
  const by=(x,y)=>{for(const q of T){q[0]+=x;q[1]+=y}l[2]=f.t};
  if(f.v<.5){by(f.x-l[0],f.y-l[1]);return} // 止まっている間の測位のゆれでは、向きを変えない
  if(d>Math.min(f.v*s*1.6+4,9*s+6)){const m=f.v*s*(v.bk?-1:1);by(f.x-l[0]-Math.sin(v.h)*m,f.y-l[1]-Math.cos(v.h)*m)} // 測位が横に飛んだ分は、前にいた所も一緒にずらす
  T.push([f.x,f.y,f.t]);if(T.length>90)T.shift();
  const L=clamp(f.acc*.7,3.5,15);let i=T.length-2;while(i>=0&&Math.hypot(f.x-T[i][0],f.y-T[i][1])<L)i--;if(i<0)return;
  const c=Math.atan2(f.x-T[i][0],f.y-T[i][1]);if(!v.ok){v.h=c;v.ok=true;return}
  let e=wrap(c-v.h);if(Math.abs(e)>2){v.bk=(v.bk||0)+d*(f.v>2?2:1);if(v.bk>25){v.h=c;v.bk=0;return}e=wrap(e+Math.PI)}else v.bk=0; // 後ろ向きに動き出したら、まずはバックとみて、車体の向きはそのままにする。長く続いたら、その場で向きを変えたとみる
  v.h=wrap(v.h+e*Math.min(.9,(1-Math.exp(-d/3))*(1+Math.abs(e))));
}
function feed(f){ // f:{x,y,acc,v,h,t,z:高度,za:高さの誤差}
  const old=veh;gps=f;geoErr='';
  if(!veh)veh={x:f.x,y:f.y,h:f.h??0,dx:f.x,dy:f.y,dh:f.h??0};
  veh.x=f.x;veh.y=f.y;headBy(veh,f);
  if(!old){cam.x=f.x;cam.y=f.y}
  if(shift){
    const gap=lastPt?(f.t-lastPt.t)/1000:0,jump=lastPt?Math.hypot(f.x-lastPt.x,f.y-lastPt.y):0;
    if(f.acc>ACC_MAX||gap>12||jump>60)closeChunk();
    if(parked()&&f.v<1){closeChunk();tail=null} // 止まっている間の測位のゆれは、走行として数えない
    else if(f.acc<=ACC_MAX){
      if(groom&&!cur&&tail)bridge(tail,f);
      if(!(cur&&f.v<1&&Math.hypot(f.x-cur.p.at(-2),f.y-cur.p.at(-1))<8))paint(f.x,f.y,groom); // 止まっているときの測位のゆれは、線にしない
      const v=tail?.v??2.5;tail=groom?{x:f.x,y:f.y,t:f.t,v:f.v>.6?v+(f.v-v)*.1:v,run}:null}
  }
  if(shift&&!shift.demo){whichZ(f);logZ(f)}
  lastPt=f;here=courseAt(f.x,f.y,here);checkPins();hud();fuelAt?.();dirty=true;
}
function onGeo(p){
  const c=p.coords,[x,y]=toXY(c.latitude,c.longitude);
  let v=c.speed;if(v==null||v<0){const l=lastPt,s=l?(p.timestamp-l.t)/1000:0;v=s>.3?Math.hypot(x-l.x,y-l.y)/s:0}
  const h=c.heading==null||isNaN(c.heading)||c.heading<0?null:c.heading*Math.PI/180;
  feed({x,y,acc:c.accuracy,v,h,t:p.timestamp,z:AND?c.altitude||null:c.altitude,za:AND?c.altitudeAccuracy||Math.max(4,c.accuracy*1.6):c.altitudeAccuracy}); // Androidには、高さの誤差を出さない端末がある
}
function onGeoErr(e){
  geoErr=e.code===1?'denied':'wait';hud();
}
function startGPS(){stopGPS();if(!navigator.geolocation){geoErr='none';hud();return}watch=navigator.geolocation.watchPosition(onGeo,onGeoErr,{enableHighAccuracy:true,maximumAge:0,timeout:20000})}
function stopGPS(){if(watch!=null)navigator.geolocation.clearWatch(watch);watch=null}
async function keepAwake(){try{if(navigator.wakeLock&&document.visibilityState==='visible'&&(!lock||lock.released))lock=await navigator.wakeLock.request('screen')}catch(e){lock=null}}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'){dirty=true;if(ar?.stream&&!ar.stream.active)openCam();outAt=0;if(shift&&!shift.demo){keepAwake();startGPS()}}
  else keepLast();
});
function keepLast(){if(!shift||shift.demo)return;if(cur&&cur.p.length>3)db.putChunk(cur);if(tail)shift.tail=tail;else delete shift.tail;saveShift();saveZ()} // 隠れている間に閉じられても、続きから始められるようにする
addEventListener('pagehide',keepLast);

/* ---------- SnowSatの公式画面を開く ---------- */
// ログインは、開いた画面で本人が行う。IDやパスワードは、このアプリでは扱わない
let outAt=0;
for(const a of document.querySelectorAll('.out'))a.onclick=e=>{const no=m=>{e.preventDefault();toast(m)};
  if(shift&&!shift.demo&&gps?.v>.8&&Date.now()-gps.t<6000)return no('走行中です。止まってから開いてください。'); // 開いている間は、走った所を記録できない
  if(navigator.onLine===false)return no('圏外です。電波のある所で開いてください。');
  keepLast();outAt=Date.now()};
const comeBack=()=>{if(!outAt||document.visibilityState!=='visible'||Date.now()-outAt<1500)return;outAt=0;if(shift&&!shift.demo){keepAwake();startGPS()}}; // 画面が切り替わったことが知らされなくても、戻って最初に触ったときに、測位を始め直す
addEventListener('focus',comeBack);addEventListener('pointerdown',comeBack,true);

/* ---------- 危険箇所への接近 ---------- */
let ac=null,beepAt=0,alH=0;
function unlock(){try{ac??=new(window.AudioContext||window.webkitAudioContext)();if(ac.state!=='running')ac.resume().catch(()=>{})}catch(e){}}
function beep(tones=[1180,1180,1180],type='square'){if(!set.sound||!ac||ac.state!=='running')return;tones.forEach((f,i)=>{const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+i*.22;o.type=type;o.frequency.value=f;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.35,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.16);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.18)})}
function checkPins(){
  let b=null,bd=1e9;
  for(const p of spots()){if(p.k==='mark')continue;const d=Math.hypot(p.x-veh.x,p.y-veh.y)-KINDS[p.k][2];if(d<set.warn&&d<bd){b=p;bd=d}}
  if(!b){near=null;muted=null}
  else{
    if(near!==b)beepAt=0;near=b;b.d=Math.max(0,bd);
    if(muted!==b.id&&Date.now()-beepAt>7000){beepAt=Date.now();beep()}
  }
  const show=near&&muted!==near.id;$('alert').hidden=!show;document.documentElement.classList.toggle('hz',!!show);
  const G=!!show&&near.k==='gate',th=$('apic');th.hidden=!G||!near.pic;if(G&&near.pic&&th.dataset.u!==near.pic){th.dataset.u=near.pic;th.firstChild.src=near.pic}
  if(show){$('atitle').textContent=KINDS[near.k][1]+(near.note?`：${near.note}`:'');$('anote').textContent=G?'柱は道の両側':'';$('adist').textContent=G&&near.d===0?'このあたりです':KINDS[near.k][2]&&near.d===0?'作業範囲（半径300m）の中です':`あと約 ${Math.round(near.d/5)*5} m`;$('swarn').firstChild.textContent=$('atitle').textContent;$('swarn').lastChild.textContent=[$('adist').textContent,$('anote').textContent].filter(Boolean).join('　')} // swarn:画面を開いていて地図の警告が隠れている間は、見出しの所に同じ警告を出す
  const h=show?$('alert').offsetHeight:0;if(h!==alH){alH=h;document.documentElement.style.setProperty('--al',h+'px');room()} // 右上のボタンを警告の下へずらす
}

/* ---------- 昼と夜の表示 ---------- */
const PAL={ // way:全画面の地図に重ねる線の色（1本目は ghost と同じ）　z:雪面が下がった所から上がった所まで7段階　n:積雪の少ない所から多い所まで5段階　nq:目安の所の斜線　none,under,ta:作業中の地図に積雪の色を敷くときの、値のない所の色、下に敷く暗い面、色の濃さ（確かな所、目安の所）　ns:雪を落とさない所の、×と縁、地、標識の丸、輪、結晶
  day:{bg:'#101a25',snow:'#e6eef4',rib:'#a9bece',edge:'#74899c',c1:'rgba(196,212,226,.3)',c2:'rgba(196,212,226,.14)',bound:'rgba(196,212,226,.4)',link:'rgba(150,176,200,.26)',road:'rgba(226,200,152,.62)',road0:'rgba(226,200,152,.34)',skip:'rgba(180,200,218,.5)',done:'rgba(206,222,234,.6)',doing:'rgba(112,166,208,.58)',todo:'rgba(104,142,174,.44)',poly:'rgba(214,230,242,.75)',duty:'#ff8d80',ghost:'#5fe3a1',way:['#5fe3a1','#ffb45e','#d3a6ff'],lift:'rgba(5,10,16,.9)',dark:'#0a121b',pyl:'#ffdc52',trav:'rgba(255,226,150,.75)',halo:'rgba(8,14,21,.86)',txt:'#f4f8fb',txt2:'#b8cad8',txt3:'#cfdce6',warn:'#ffc833',warnF:'rgba(255,200,51,.1)',mark:'#9fdcff',ns:['#fff','rgba(8,12,18,.66)','#fff','#e0261c','#1d3a52'],onW:'#1b1500',onS:'#12202e',red:'#d42f2b',off:'#76899a',beam:'rgba(255,244,208,.45)',beam0:'rgba(255,244,208,0)',accF:'rgba(238,245,250,.1)',acc:'rgba(238,245,250,.45)',editF:'rgba(255,141,128,.28)',sky0:'#0a121b',sky1:'#34526d',m2:'#3d6180',m1:'#284660',m0:'#1a3043',ridge:'rgba(222,235,245,.55)',tag:'rgba(13,21,30,.92)',tag2:'rgba(13,21,30,.74)',tint:'#3f586e',mul:'#d8dde2',z:['rgba(240,132,52,.96)','rgba(240,138,60,.76)','rgba(240,150,84,.5)','rgba(176,190,204,.26)','rgba(94,178,226,.5)','rgba(79,179,230,.76)','rgba(74,182,240,.96)'],n:['#6b2323','#b52b2b','#ff3d33','#2fdc3c','#3d57ff','#ffd223','#aa7f2a'],nq:'rgba(196,210,224,.62)',none:'rgba(158,172,186,.2)',under:'rgba(12,18,27,.56)',ta:[.6,.38],photo:{under:'rgba(12,18,27,.42)',ta:[.52,.36],mul:'#a4aeb8',done:'rgba(226,237,246,.5)',doing:'rgba(150,204,244,.42)',todo:'rgba(140,186,222,.3)',lift:'rgba(238,244,250,.8)'}},
  // 夜は青い光を使わず、面を暗くする。索道の線と支柱は、暗い地図でも見えるように明るい線で描く
  night:{bg:'#0b0805',snow:'#a98660',rib:'#7a5d40',edge:'#4a3623',c1:'rgba(200,150,100,.2)',c2:'rgba(200,150,100,.09)',bound:'rgba(200,150,100,.3)',link:'rgba(180,130,84,.16)',road:'rgba(190,132,76,.5)',road0:'rgba(190,132,76,.26)',skip:'rgba(180,136,96,.36)',done:'rgba(166,130,92,.5)',doing:'rgba(160,100,52,.46)',todo:'rgba(134,90,52,.34)',poly:'rgba(200,156,108,.6)',duty:'#dd5f45',ghost:'#a3b04a',way:['#a3b04a','#c8502e','#ecd5b0'],lift:'rgba(214,154,92,.55)',dark:'#050302',pyl:'#f0b464',trav:'rgba(206,146,84,.65)',halo:'rgba(6,4,2,.9)',txt:'#dfb083',txt2:'#ab835b',txt3:'#8d6b4a',warn:'#dd9230',warnF:'rgba(221,146,48,.08)',mark:'#d9b592',ns:['#ecd0aa','rgba(5,3,2,.66)','#dcb88c','#a82c1c','#2a1809'],onW:'#120a02',onS:'#140d06',red:'#a8382a',off:'#6b5440',car:'#dfb083',beam:'rgba(255,186,110,.2)',beam0:'rgba(255,186,110,0)',accF:'rgba(223,176,131,.07)',acc:'rgba(223,176,131,.35)',editF:'rgba(221,95,69,.26)',sky0:'#060403',sky1:'#2b1d12',m2:'#3a291b',m1:'#271b12',m0:'#18100a',ridge:'rgba(200,150,100,.5)',tag:'rgba(12,8,5,.92)',tag2:'rgba(12,8,5,.76)',tint:'#6b4c30',mul:'#6e6259',z:['rgba(207,68,44,.96)','rgba(207,74,52,.74)','rgba(200,84,62,.46)','rgba(168,132,98,.2)','rgba(154,162,58,.44)','rgba(154,162,58,.72)','rgba(160,170,56,.96)'],n:['#421613','#73211b','#b03a2c','#3f8a38','#3f4c9e','#b8922e','#6f5322'],nq:'rgba(184,144,106,.62)',none:'rgba(168,138,108,.13)',under:'rgba(9,7,4,.56)',ta:[.68,.42],photo:{under:'rgba(9,7,4,.44)',ta:[.62,.4],tint:'#7a4f28',mul:'#5c4a3a',done:'rgba(190,146,100,.5)',doing:'rgba(184,116,60,.44)',todo:'rgba(160,106,60,.32)',lift:'rgba(214,154,92,.7)'}}};
let K=PAL.day,night=false;
const LAT=36.9235*Math.PI/180,LON=138.4466; // 野沢温泉。日の出と日の入りの計算に使う
function sunAlt(t){ // 太陽の高さ（度）
  const R=Math.PI/180,n=t/864e5-10957.5,g=(357.528+.9856003*n)*R,l=(280.46+.9856474*n+1.915*Math.sin(g)+.02*Math.sin(2*g))*R,e=23.439*R;
  const ra=Math.atan2(Math.cos(e)*Math.sin(l),Math.cos(l)),de=Math.asin(Math.sin(e)*Math.sin(l)),ha=((18.697374558+24.06570982441908*n)%24*15+LON)*R-ra;
  return Math.asin(Math.sin(LAT)*Math.sin(de)+Math.cos(LAT)*Math.cos(de)*Math.cos(ha))/R;
}
function sunTimes(){const o=new Date().setHours(0,0,0,0);let up=0,dn=0;for(let m=1;m<1440;m++){const a=sunAlt(o+(m-1)*6e4)>-.83,b=sunAlt(o+m*6e4)>-.83;if(!a&&b)up=o+m*6e4;if(a&&!b)dn=o+m*6e4}return[up,dn]}
const DIM=[0,.18,.34,.5,.64]; // 夜の明るさ 5 段階。黒い幕を重ねて、iPhoneの最低の明るさより暗くできる
function applyMode(){
  const n=set.mode==='night'||(set.mode!=='day'&&sunAlt(Date.now())<-3);
  document.documentElement.style.setProperty('--dim',n?DIM[5-set.lum]:0);if(n===night&&document.documentElement.dataset.m)return;
  night=n;K=n?PAL.night:PAL.day;document.documentElement.dataset.m=n?'night':'day';document.querySelector('meta[name=theme-color]').content=n?'#17110b':'#26282b';stale=dirty=true;if(past?.z)zHud();if(deep)snowHud();if(shift||big){tintHud();overHud()}
}
const lightFields=()=>{const[u,d]=sunTimes();return`<div class="seg">${[['auto','自動'],['day','標準'],['night','夜']].map(([k,n])=>`<button data-a="mode" data-v="${k}" aria-pressed="${set.mode===k}">${n}</button>`).join('')}</div><p>${set.mode==='auto'?`日の入りのあと暗くなると「夜」に、朝明るくなると「標準」に変わります。今日の日の出は ${hm(u)}、日の入りは ${hm(d)} です。`:set.mode==='night'?'いつも夜の表示にします。':'いつも標準の表示にします。'}</p>
  <div class="fld"><span>夜の明るさ<small>${night?'いちばん暗いのは 1 です':'夜の表示のときに効きます'}</small></span>${stepper('lum',set.lum,'')}</div>
  <h3>地図の背景</h3><div class="seg">${[['','地形'],['1','航空写真']].map(([k,n])=>`<button data-a="photo" data-v="${k}" aria-pressed="${!!set.photo===!!k}">${n}</button>`).join('')}</div><p id="phinfo">${photoText()}</p>`};
function lightAct(a,v){if(a==='mode')set.mode=v;else if(a==='lum')set.lum=clamp(set.lum+ +v,1,5);else if(a==='photo'){setPhoto(!!v);return true}else return false;saveKV('set',set);applyMode();return true}
function lightSheet(){sheet('画面の明るさと背景',lightFields(),{short:true});act=(a,v)=>{if(lightAct(a,v))lightSheet()}}

/* ---------- 航空写真 ---------- */
// 国土地理院「全国最新写真（シームレス）」を加工したタイル（tools/build-photo.py）。はじめて選んだときに取り込み、あとは圏外でも出せる
const PHO=window.PHOTO,PSTORE='photo-1',TILE=new Map(PHO.tiles.map(k=>{const[z,x,y]=k.split('_').map(Number),n=2**z,lon=i=>i/n*360-180,lat=j=>Math.atan(Math.sinh(Math.PI*(1-2*j/n)))*180/Math.PI,[x0,y0]=toXY(lat(y+1),lon(x)),[x1,y1]=toXY(lat(y),lon(x+1));return[k,{k,z,x,y,b:[x0,y0,x1,y1],im:null,use:0}]}));
let have=null,getting=false,lost=false,uses=0,later=0; // have:端末に取り込んだ枚数　getting:取り込み中　lost:電波がなくて途中で止まった
const kidsOf=t=>[0,1].flatMap(i=>[0,1].map(j=>TILE.get(`${t.z+1}_${2*t.x+i}_${2*t.y+j}`))).filter(Boolean),roots=[...TILE.values()].filter(t=>t.z===13);
function tileImg(t){ // 読み込んであればその画像、まだなら読み込みを始めて null
  t.use=++uses;if(t.im||t.wait)return t.im;t.wait=true;const im=new Image();im.src=`photo/${t.k}.webp`;
  im.decode().then(()=>{t.im=im;const L=[...TILE.values()].filter(q=>q.im);if(L.length>40)L.sort((a,b)=>a.use-b.use).slice(0,L.length-40).forEach(q=>{q.im=null});clearTimeout(later);later=setTimeout(()=>{stale=dirty=true},60)},()=>{}).finally(()=>setTimeout(()=>{t.wait=false},t.im?0:5000));return null;
}
function drawPhoto(c,s,V){ // s:1m あたりの画素数　V:描く範囲。細かい写真がない所には、粗い写真を敷く
  const z=[13,14,15].find(z=>s*39135.76*Math.cos(LAT)/2**z<=1.35)??16,L=[],hit=b=>b[0]<V[2]&&b[2]>V[0]&&b[1]<V[3]&&b[3]>V[1];
  const full=t=>{if(!hit(t.b))return true;if(t.z<z){const K=kidsOf(t),F=K.map(full);if(K.length===4&&F.every(Boolean))return true}const im=tileImg(t);if(im)L.push([t,im]);return!!im};
  roots.forEach(full);if(!L.length)return false;L.sort((a,b)=>a[0].z-b[0].z);c.save();c.scale(1,-1);c.imageSmoothingQuality='high';const e=.6/s;
  for(const[{b},im]of L)c.drawImage(im,b[0],-b[3],b[2]-b[0]+e,b[3]-b[1]+e);
  for(const[op,col]of[['color',K.photo.tint],['multiply',K.photo.mul]])if(col){c.globalCompositeOperation=op;c.fillStyle=col;c.fillRect(V[0],-V[3],V[2]-V[0],V[3]-V[1])}
  c.restore();return true;
}
const photoText=()=>{const n=TILE.size,mb=bytes(PHO.size);return!self.caches||framed?'':getting?`写真を取り込んでいます。${have||0} / ${n}枚`:have>=n?'写真は取り込み済みで、圏外でも出ます。':lost?`電波のある所で、残りの${n-have}枚を取り込みます。`:have?`写真は${have} / ${n}枚まで取り込んであります。`:`はじめて選んだときに、写真（${mb}）を取り込みます。取り込んだあとは、圏外でも出ます。`};
function photoHud(){const b=$('photo');b.setAttribute('aria-pressed',!!set.photo);$('phl').textContent=set.photo&&getting?`${Math.floor((have||0)/TILE.size*100)}%`:'写真';if($('phinfo'))$('phinfo').textContent=photoText()}
async function getPhoto(){ // まだ端末にない写真を取り込む。粗いものから順に
  if(!self.caches||framed||getting)return;getting=true;lost=false;
  try{const c=await caches.open(PSTORE),old=new Set((await c.keys()).map(r=>r.url.split('/').pop().replace('.webp',''))),L=[...TILE.keys()].filter(k=>!old.has(k));have=TILE.size-L.length;photoHud();
    const one=async()=>{for(let k;set.photo&&!lost&&(k=L.shift());){const u=`photo/${k}.webp`;try{const r=await fetch(u,{cache:'no-cache'});if(!r.ok)throw 0;await c.put(u,r);have++;photoHud()}catch(e){lost=true}}};
    await Promise.all([1,2,3,4].map(one));
  }catch(e){lost=true}
  getting=false;photoHud();if(set.photo&&have>=TILE.size&&!lost)stale=dirty=true;
}
async function countPhoto(){if(!self.caches||framed)return;try{const c=await caches.open(PSTORE);have=(await c.keys()).filter(r=>TILE.has(r.url.split('/').pop().replace('.webp',''))).length}catch(e){}photoHud()}
function setPhoto(v){
  const first=v&&self.caches&&!framed&&!(have>=TILE.size);set.photo=v;saveKV('set',set);stale=dirty=true;photoHud();if(v)getPhoto();
  toast(!v?'背景を地形にしました':first?`航空写真を取り込みます（${bytes(PHO.size)}）`:'背景を航空写真にしました');
}
$('photo').onclick=()=>setPhoto(!set.photo);addEventListener('online',()=>{if(set.photo)getPhoto()});

/* ---------- 地図 ---------- */
const cv=$('map'),g=cv.getContext('2d'),base=document.createElement('canvas'),bg=base.getContext('2d');
const cam={x:0,y:300,s:.1,rot:0};let vw=0,vh=0,dpr=1,A=[0,0],free=[0,0,0,0],bc=null,dirty=true,stale=true,shot=false,follow=false,headUp=false,busy=false;
const terrain=new Image(),relief={};terrain.onload=()=>{stale=dirty=true};terrain.src='terrain.jpg';
function reliefOf(p){ // 地形の陰影を、配色に合わせて染める
  if(relief.p===p)return relief.c;const c=document.createElement('canvas'),x=c.getContext('2d');c.width=terrain.width;c.height=terrain.height;x.drawImage(terrain,0,0);
  for(const[op,col]of[['color',p.tint],['multiply',p.mul]]){x.globalCompositeOperation=op;x.fillStyle=col;x.fillRect(0,0,c.width,c.height)}relief.p=p;return relief.c=c;
}
const contours=M.contours.map(([z,ls])=>[z,pathOf(ls)]),linkP=pathOf(M.links),roadP=pathOf(M.roads),liftP=pathOf(M.lifts.map(l=>l[2]));
const FOOT=['ebar','pbar','zbar','nbar','lbar','abar','ibar','bar','start'],foot=()=>FOOT.map($).find(e=>!e.hidden)||$('bar');
/* 画面の大きさは、画面いっぱいに置いた地図の大きさで測る（下のバーと同じ基準になる）。iPhoneでは、開いた直後などに、知らせ（resize）が来ないまま、または知らせのあとから、高さが変わることがある。
   そこで、大きさが変わっていないかを自分でも見て、ずれていたら合わせ直す */
const sizeOf=()=>[cv.clientWidth||innerWidth,cv.clientHeight||innerHeight],spanOf=()=>{const F=foot(),T=$('top');return[...sizeOf(),T.hidden?0:T.offsetHeight,F.offsetWidth,F.offsetHeight].join()};
let spans='';const settle=()=>{if(spans&&spanOf()!==spans)resize()}; // spans:合わせたときの大きさ
setInterval(settle,1000);if(self.ResizeObserver){const o=new ResizeObserver(()=>requestAnimationFrame(settle));for(const e of[cv,$('top'),...FOOT.map($)])o.observe(e)}
for(const[t,n]of[[window,'pageshow'],[document,'visibilitychange'],[self.visualViewport,'resize']])t?.addEventListener(n,()=>{for(const ms of[0,120,400])setTimeout(settle,ms)});
// ホーム画面から開くと、iPhoneの側の都合で、ページの高さが画面より時計の所の分だけ短いことがある。下の端はアプリからは使えないので、そのぶん下のバーをよける余白をなくす
function cutOff(){if(document.activeElement?.matches?.('input,textarea,select'))return;const[W,H]=sizeOf(),s=self.screen||{},d=(W<H?Math.max(s.width,s.height):Math.min(s.width,s.height))-H;document.documentElement.classList.toggle('cut',!!navigator.standalone&&d>30&&d<110)}
let wholeAt=''; // はじめの画面の地図を動かしていないうちは、窓の大きさが変わるたびに、全体が入るように合わせ直す
const camKey=()=>[cam.x,cam.y,cam.s,cam.rot].join();
function resize(){
  const kept=wholeAt===camKey();cutOff();document.documentElement.classList.remove('bare');[vw,vh]=sizeOf();dpr=Math.min(2,devicePixelRatio||1);cv.width=vw*dpr;cv.height=vh*dpr;
  const F=foot(),T=$('top').hidden?0:$('top').offsetHeight,B=F.offsetHeight||(big?parseFloat(getComputedStyle($('mapf')).paddingBottom)||0:0);
  const side=vh<=520&&vw>vh,sw=side?F.offsetWidth:0;
  document.documentElement.style.setProperty('--under',T+'px');document.documentElement.style.setProperty('--barh',(side?0:B)+'px');document.documentElement.style.setProperty('--sidew',sw+'px');
  free=[0,T,vw-sw,vh-(side?0:B)];bezel(!$('start').hidden||!$('ibar').hidden);A=[(free[0]+free[2])/2,free[1]+(free[3]-free[1])*(shift&&!still()?.6:.5)];
  if(kept&&(big||!$('start').hidden))whole();stale=dirty=true;room();spans=spanOf();
}
/* はじめの画面では、地図を計器盤の窓にはめる。枠の絵は style.css の #mapf i で、ここでは窓の場所を決めて、まわりを金属の板でふさぐ */
let bz='';
function bezel(on){
  const f=$('mapf'),D=document.documentElement,[,,W,H]=free;f.hidden=!on;if(!on){D.classList.remove('home','low','mid','cmp','tiny','bare');return}
  const p=getComputedStyle(f),n=k=>parseFloat(p['padding'+k])||0,side=W<vw,x=n('Left')+16.5,y=Math.max(n('Top')-9,3)+17,a=W-x-15-(side?0:n('Right')),b=H-y-(side?n('Bottom')+18:19),k=[W,H,x,y,a,b].join();
  D.classList.add('home');D.classList.toggle('low',b<128);D.classList.toggle('mid',b<160);D.classList.toggle('cmp',b>=160&&b<188);D.classList.toggle('tiny',b<84);D.classList.toggle('bare',b<44);if(b<44){f.hidden=true;return}free=[x,y,x+a,y+b];if(bz===k)return;bz=k;
  D.style.setProperty('--wy',y+'px');D.style.setProperty('--wr',vw-x-a+'px');const at=(l,t,w,h)=>`left:${l}px;top:${t}px;width:${w}px;height:${h}px`,m=8;
  /* 下の板は、画面の下の端より先まで敷く。高さが変わって合わせ直すまでの間も、枠の下に地図がはみ出さない */f.innerHTML=[[0,0,W,y-m],[0,y-m,x-m,b+2*m],[x+a+m,y-m,W-x-a-m,b+2*m],[0,y+b+m,W,vh-y-b-m+200]].map(([l,t,w,h])=>`<b style="${at(l,t,w,h)};background-position:${-l}px ${-t}px"></b>`).join('')+`<i style="${at(x,y,a,b)}"></i>`;
}
function room(){ // 狭い画面に警告が出たら、拡大と縮小から順に隠して、シャットダウンと重ならないようにする
  const t=$('tools'),p=$('photo'),box=e=>e.getBoundingClientRect(),over=(a,q)=>a.width&&q.width&&q.bottom+6>a.top&&q.top<a.bottom&&q.right+4>a.left&&q.left<a.right;t.classList.remove('slim','gone');p.classList.remove('gone');if(over(box(p),box(foot())))p.classList.add('gone');
  const Q=['full','power','quick','photo'].map(i=>box($(i)));
  for(const c of['slim','gone']){if(!Q.some(q=>over(box(t),q)))break;if(c==='gone'&&over(box(t),Q.at(-1))){p.classList.add('gone');Q.pop();if(!Q.some(q=>over(box(t),q)))break}t.classList.add(c)} // 写真の切り替えは、画面の明るさの中からもできる
}
addEventListener('resize',resize);
const toScr=(x,y)=>{const u=(x-cam.x)*cam.s,v=-(y-cam.y)*cam.s,c=Math.cos(cam.rot),s=Math.sin(cam.rot);return[A[0]+u*c-v*s,A[1]+u*s+v*c]};
const toMap=(px,py)=>{const u=px-A[0],v=py-A[1],c=Math.cos(cam.rot),s=Math.sin(cam.rot);return[cam.x+(u*c+v*s)/cam.s,cam.y-(-u*s+v*c)/cam.s]};
function fit(b,m=24){const tw=$('tools').hidden?0:62,w=free[2]-free[0]-2*m-tw,h=free[3]-free[1]-2*m;cam.rot=0;cam.s=clamp(Math.min(w/(b[2]-b[0]),h/(b[3]-b[1])),.05,4);const dy=A[1]-(free[1]+free[3])/2;cam.x=(b[0]+b[2])/2+tw/2/cam.s;cam.y=(b[1]+b[3])/2-dy/cam.s;stale=dirty=true}
const reach=()=>Math.max(...[[0,0],[vw,0],[0,vh],[vw,vh]].map(p=>Math.hypot(p[0]-A[0],p[1]-A[1])));
function groove(c,k,px){ // 圧雪の筋（コーデュロイ）
  k.path??=pathOf([k.p]);c.lineJoin='round';c.lineCap='butt';
  if(k.e){c.setLineDash([k.w*.5,k.w*.32]);c.lineWidth=k.w;c.strokeStyle=K.snow;c.stroke(k.path);c.setLineDash([]);return} // 推定でつないだ所
  const s=(w,col)=>{c.lineWidth=k.w*w;c.strokeStyle=col;c.stroke(k.path)};
  if(px>5)s(1.1,K.edge);
  s(1,K.snow);
  if(px>8)for(const w of[.86,.62,.38,.14]){s(w,K.rib);s(w-.09,K.snow)}
}
function render(){
  const R=(reach()+90)*1.12,n=Math.min(3000,Math.ceil(R*2*dpr));if(base.width!==n)base.width=base.height=n;
  bc={x:cam.x,y:cam.y,s:cam.s,R:n/2/dpr};const s=cam.s*dpr,c=bg,r=n/2/s,V=[cam.x-r,cam.y-r,cam.x+r,cam.y+r];
  c.setTransform(1,0,0,1,0,0);c.fillStyle=K.bg;c.fillRect(0,0,n,n);
  c.setTransform(s,0,0,-s,n/2-cam.x*s,n/2+cam.y*s);
  if(terrain.width){c.save();c.scale(1,-1);c.imageSmoothingQuality='high';c.drawImage(reliefOf(K),-M.terrain,-M.terrain,2*M.terrain,2*M.terrain);c.restore()}
  const X=set.photo&&drawPhoto(c,s,V)?K.photo:K;shot=X!==K; // X:背景に合わせた色
  c.lineJoin=c.lineCap='round';const u=1/cam.s;
  if(!shot)for(const[z,p]of contours){const big=z%100===0;if(!big&&cam.s<.16)continue;c.lineWidth=(big?1.1:.7)*u;c.strokeStyle=big?K.c1:K.c2;c.stroke(p)}
  if(!shot&&terrain.width){const T=M.terrain,f=T*.3;for(const[x,y]of[[1,0],[-1,0],[0,1],[0,-1]]){if(!(x>0?V[0]<f-T:x?V[2]>T-f:y>0?V[1]<f-T:V[3]>T-f))continue;const q=c.createLinearGradient(-T*x,-T*y,(f-T)*x,(f-T)*y);q.addColorStop(0,K.bg);q.addColorStop(1,K.bg+'00');c.fillStyle=q;c.fillRect(x<0?T-f:-T-9,y<0?T-f:-T-9,x?f+9:2*T+18,y?f+9:2*T+18)}} // 地形の端を、地の色になじませる。全画面で引いて見たときに、切れ目の線が出ないように
  c.lineWidth=1.2*u;c.setLineDash([7*u,6*u]);c.strokeStyle=K.bound;c.stroke(outer());c.setLineDash([]);
  if(!C.some(k=>k.z)){c.strokeStyle=K.link;c.lineWidth=Math.max(10,3*u);c.stroke(linkP)} // コースをつなぐ道の目安。区切りの線があれば、実際の範囲でつながっているので出さない
  if(cam.s>=.3&&!pick?.map){c.strokeStyle=K.road0;c.lineWidth=1.3*u;c.stroke(roadP)} // 夏の地図にある道は、寄ったときだけ細く出す
  const mine=new Set(tasks.filter(t=>!t.done&&mineT(t)).map(t=>t.c));
  const sn=tintOf(),lane=k=>k.road,W=k=>Math.max(cwid(k),6*u); // sn:積雪の色を敷くとき、その中身　lane:道として描くもの（登録した夏道）　W:帯の幅。縮めた地図でも見えるようにする
  const inGap=(k,f)=>{const b=k.bb??=boundsOf(k),m=W(k);if(b[0]>V[2]+m||b[2]<V[0]-m||b[1]>V[3]+m||b[3]<V[1]-m)return;c.save();for(const q of C)if(q.P){const a=q.bb??=boundsOf(q);if(a[0]>b[2]+m||a[2]<b[0]-m||a[1]>b[3]+m||a[3]<b[1]-m)continue;for(const r of q.cut??=q.mix?[q.P.slice(0,1),q.P.slice(1)].map(shape):[q.path]){const p=new Path2D();p.rect(b[0]-2*m,b[1]-2*m,b[2]-b[0]+4*m,b[3]-b[1]+4*m);p.addPath(r);c.clip(p,'evenodd')}}f();c.restore()}; // 帯が、つながる先のコースの範囲に入る所は、色が二重にならないように切る
  const strip=k=>!k.P&&!k.road&&(k.way||plain(k)||!!B0),B0=C.some(k=>k.z),off=(k,st)=>st===3&&!loose(k); // strip:線だけでも、範囲のコースと同じ見た目の帯で描くもの　off:今日は踏まない所。少し薄くする
  const rim=(k,st,px)=>{const duty=mine.has(k.key)&&!past,E=k.P?seamOf(k):{o:belt(k,W(k)),s:[]},A=clamp((px-3)/6,0,1);c.globalAlpha=duty?1:off(k,st)?A*.7:A;if(sn&&duty){c.lineWidth=5.6*u;c.strokeStyle=K.halo;c.stroke(E.o)}c.lineWidth=(duty?3:1.4)*u;c.strokeStyle=duty?K.duty:K.poly;c.stroke(E.o);
    for(const{j,d,p}of E.s){const q=C[j],dj=mine.has(q.key)&&!past;if(q.P&&!d&&(dj!==duty?dj:j<k.i))continue; // となりのコースとの境目は、点線を1本だけ引く。今日の担当の側を優先する
      if(!duty)c.globalAlpha=A;for(const[w,g,h]of sn&&duty?[[7,8,K.halo],[3.6,8,K.duty]]:[duty?[3.6,8,K.duty]:[2.4,6.5,K.poly]]){c.setLineDash([.1*u,g*u]);c.lineWidth=w*u;c.strokeStyle=h;c.stroke(p)}c.setLineDash([])}
    c.globalAlpha=1};
  const one=k=>{const st=cstat(k),w=Math.max(cwid(k),4*u);if(k.low&&!k.poly){c.setLineDash([9*u,7*u]);c.lineWidth=1.7*u;c.strokeStyle=K.skip;c.stroke(lowOf(k.low));c.setLineDash([])}c.lineWidth=w;const duty=mine.has(k.key)&&!past;
    if(lane(k)){c.lineWidth=w+2.4*u;c.strokeStyle=K.halo;c.stroke(k.path);c.lineWidth=w;c.strokeStyle=st===2?X.done:st===1?X.doing:K.road;c.stroke(k.path)}
    else if(k.P){const px=k.z?k.wide*cam.s:99;c.globalAlpha=off(k,st)&&!sn?.5:1;c.fillStyle=sn?K.none:st===2?X.done:st===1?X.doing:X.todo;c.fill(k.path,rule(k)); // px:区切りの線の形の、画面での幅。縮めた地図で細くなる所は、同じ色で太らせ、縁取りは寄るにつれて出す
      if(px<4.5&&!duty){c.lineWidth=(4.5-px)*u;c.strokeStyle=c.fillStyle;c.stroke(k.path)}
      c.globalAlpha=1;if(!sn)rim(k,st,px);return}
    else if(strip(k)){inGap(k,()=>{c.globalAlpha=off(k,st)&&!sn?.5:1;c.lineWidth=W(k);c.strokeStyle=sn?K.none:st===2?X.done:st===1?X.doing:X.todo;c.stroke(k.path);c.globalAlpha=1;if(!sn)rim(k,st,W(k)*cam.s)});return}
    else if(st===3){c.setLineDash([3*u,7*u]);c.lineWidth=2*u;c.strokeStyle=K.skip;c.stroke(k.path);c.setLineDash([]);return}
    else{c.strokeStyle=sn?K.none:st===2?X.done:st===1?X.doing:X.todo;c.stroke(k.path)}
    if(duty&&!sn)mid(k)},mid=k=>{c.lineWidth=2.6*u;c.strokeStyle=K.duty;c.setLineDash([9*u,7*u]);c.stroke(k.path);c.setLineDash([])};
  if(deep)drawDeep(c,u);else if(!sn)C.forEach(one);else{ // コース、積雪の色、道、縁取りの順に重ねる
    for(const k of C)if(!lane(k))one(k);drawTint(c,u,sn,X);for(const k of C)if(lane(k)&&!sn.T.has(k.key))one(k);
    for(const k of C)if(k.P&&!lane(k))rim(k,cstat(k),k.z?k.wide*cam.s:99);else if(strip(k))inGap(k,()=>rim(k,cstat(k),W(k)*cam.s));else if(mine.has(k.key)&&!k.P&&!k.road)mid(k)}
  const hit=k=>k.bb[0]<V[2]&&k.bb[2]>V[0]&&k.bb[1]<V[3]&&k.bb[3]>V[1];
  if(!past&&!pick&&!deep)(onMap()?shown():ghost?[ghost]:[]).forEach((r,i)=>guide(c,r.ch.filter(hit),V,K.way[i]));
  if(past?.z?.R)drawZ(c);else if(past){const L=past.ch.filter(k=>{k.n=upTo(k,past.T);return hit(k)});guide(c,L.filter(k=>k.n*2<k.p.length).map(k=>k.n>1?{g:k.g,w:k.w,p:k.p.slice(k.n*2-2)}:k),V); // これから走る所は、細い線で先に見せる
    for(const k of L)if(k.n>1)track(c,k.n*2===k.p.length?k:{g:k.g,w:k.w,p:k.p.slice(0,k.n*2)})}
  else if(!deep)for(const k of pick?.ch||chunks)if(k.p.length>3&&hit(k))track(c,k);
  c.lineCap='round';c.strokeStyle=X.lift;c.lineWidth=1.6*u;c.stroke(liftP);
  stale=false;
}
function stepMarks(r,used,put,F){ // 通った所の順番を、入った位置に数字で出す。重なるときは、先に通った所を残す。帰り道の数字は、そこを再生しているときだけ出す
  const Z=r.st.findLastIndex(s=>s.g);r.st.forEach((s,i)=>{const[x,y]=toScr(s.x,s.y),R=i?10:11;if(Z>=0&&i>Z&&i!==r.si||x<free[0]-R||x>free[2]+R||y<free[1]-R||y>free[3]+R)return;const b=[x-R-1,y-R-1,x+R+1,y+R+1];if(i&&used.some(o=>o.n&&o[0]<b[2]&&o[2]>b[0]&&o[1]<b[3]&&o[3]>b[1]))return;used.push(Object.assign(b,{n:1}));
    g.beginPath();g.arc(x,y,R,0,7);g.fillStyle=s.g||!i?K.ghost:K.dark;g.fill();g.lineWidth=2;g.strokeStyle=s.g||!i?K.dark:K.ghost;g.stroke();g.fillStyle=s.g||!i?K.dark:K.ghost;g.font=`800 13px Fig,${F}`;g.fillText(i+1,x,y+.5);if(!i&&cam.s>=.22)put('はじめ',x,y-R-10,`700 13px ${F}`,K.ghost,true)});
}
function track(c,k){
  if(k.g!==0){groove(c,k,k.w*bc.s);return}
  k.path??=pathOf([k.p]);const u=1/bc.s;c.lineCap=c.lineJoin='round';c.lineWidth=1.8*u;c.strokeStyle=K.trav;c.setLineDash([2*u,5*u]);c.stroke(k.path);c.setLineDash([]);
}
function guide(c,L,V,col=K.ghost){ // 走った線を、進んだ向きの矢印が付いた細い線で描く。踏んだ面を塗ると、どう走ったのかが見えなくなるため
  const px=bc.s,u=1/px,G=L.filter(k=>k.g!==0&&k.p.length>3),gap=k=>(k.w||5)*.85*px,wide=k=>Math.max(1.1,Math.min(Math.max(2.6,.8*px),gap(k)*.42))*u; // gap:となりの線までの、画面での幅
  c.lineCap=c.lineJoin='round';const T=L.filter(k=>k.g===0&&k.p.length>3);for(const[w,q,a]of[[5,K.halo,.55],[2.2,col,.95]]){c.globalAlpha=a;c.lineWidth=w*u;c.strokeStyle=q;c.setLineDash([7*u,6*u]);for(const k of T){k.path??=pathOf([k.p]);c.stroke(k.path)}}c.setLineDash([]);c.globalAlpha=1;for(const k of G)k.path??=pathOf([k.p]); // T:移動の所。破線で描く
  c.strokeStyle=K.halo;for(const k of G)if(gap(k)>5){c.lineWidth=wide(k)+2.4*u;c.stroke(k.path)}
  c.strokeStyle=col;for(const k of G){c.lineWidth=wide(k);c.stroke(k.path)}
  c.beginPath();for(const k of[...G,...T]){const tr=k.g===0;if(!tr&&gap(k)<6)continue;const p=k.p,a=tr?6.5*u:clamp(gap(k)*.62,5.5,10)*u,step=(tr?96:78)*u;let d=step*.4;
    for(let i=2;i<p.length;i+=2){const dx=p[i]-p[i-2],dy=p[i+1]-p[i-1],m=Math.hypot(dx,dy);if(!m)continue;const ex=dx/m,ey=dy/m;
      for(;d<=m;d+=step){const x=p[i-2]+ex*d,y=p[i-1]+ey*d;if(x<V[0]||x>V[2]||y<V[1]||y>V[3])continue;c.moveTo(x+ex*a,y+ey*a);c.lineTo(x-ex*a*.7-ey*a*.8,y-ey*a*.7+ex*a*.8);c.lineTo(x-ex*a*.7+ey*a*.8,y-ey*a*.7-ex*a*.8);c.closePath()}d-=m}}
  c.lineWidth=3*u;c.strokeStyle=K.halo;c.stroke();c.fillStyle=col;c.fill();
}
function drawLive(k){ // 作り直さずに、伸びた分だけ描き足す
  if(!bc||stale||past||deep||pick?.ch)return;const i=Math.max(0,k.p.length-6);bg.save();track(bg,{w:k.w,g:k.g,p:k.p.slice(i)});bg.restore();dirty=true;
}
function frame(){
  const s=cam.s/bc.s;g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle=K.bg;g.fillRect(0,0,vw,vh);
  g.save();g.translate(A[0],A[1]);g.rotate(cam.rot);g.translate((bc.x-cam.x)*cam.s,-(bc.y-cam.y)*cam.s);g.drawImage(base,-bc.R*s,-bc.R*s,2*bc.R*s,2*bc.R*s);g.restore();
  pylons();cliffs();nosnow();
  // 名前
  const used=[],put=(t,x,y,f,col,must)=>{g.font=f;const w=g.measureText(t).width+8,h=18,b=[x-w/2,y-h/2,x+w/2,y+h/2];
    if(!must&&(b[0]<4||b[2]>vw-4||used.some(o=>o[0]<b[2]&&o[2]>b[0]&&o[1]<b[3]&&o[3]>b[1])))return false;used.push(b);
    g.lineWidth=4;g.strokeStyle=K.halo;g.strokeText(t,x,y);g.fillStyle=col;g.fillText(t,x,y);return true};
  g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  const F='-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif';
  if(edit)drawEdit();if(pick)drawPick();else if(shift?.rec&&!past&&!deep)drawRec();
  if(gapQ&&shift&&!still()){g.beginPath();trace(gapQ.p);g.setLineDash([9,7]);for(const[w,c]of[[7,K.halo],[3.4,K.warn]]){g.lineWidth=w;g.strokeStyle=c;g.stroke()}g.setLineDash([])}
  if(veh&&shift&&!past){const q=toScr(veh.dx,veh.dy);used.push([q[0]-46,q[1]-46,q[0]+46,q[1]+46])}
  const PP=past?past.z?[]:past.s.pins:deep?[]:spots();used.push([0,free[3]-40,250,free[3]]);
  for(const p of PP){const q=toScr(p.x,p.y);used.push([q[0]-19,q[1]-46,q[0]+19,q[1]])}
  if(cam.s>=.2)nsSigns(used);
  const on1=onMap()?shown():ghost?[ghost]:[],S=onMap()&&!deep?tintOf():null,nums=S?tintLabels(put,F,S):null;if(past?!past.z:on1.length===1&&!still())stepMarks(past||on1[0],used,put,F); // 何本も出すときは、数字が混ざるので出さない
  const Z=past?.z?.T;if(Z?.size)zLabels(put,F);
  if(deep)deepLabels(put,F);else for(const l of labels){if(l.c?Z?.has(l.c.key)||nums?.has(l.c.key)||follow&&!still()&&l.c.i===here||(l.c.road||l.c.way&&!plain(l.c))&&cam.s<.3:cam.s<(l.pl?.4:l.spot?.26:.22))continue;const q=toScr(l.x,l.y);if(l.z&&!nsName(l,q,used)||q[1]<free[1]||q[1]>free[3])continue;
    if(l.spot){spotMark(l,q);used.push([q[0]-10,q[1]-10,q[0]+10,q[1]+10]);put(l.t,q[0],q[1]+19,`600 13px ${F}`,K.txt2);continue}
    if(l.c){const t=cam.s<.16?sname(l.c):cname(l.c),off=lax(l.c)&&cstat(l.c)===3&&!plain(l.c);put((!past&&cstat(l.c)===2?'✓ ':'')+t,q[0],q[1],`600 ${cam.s<.16||off?13:15}px ${F}`,!past&&off?K.txt2:K.txt);if(l.c.who&&cam.s>=.22)put(l.c.who,q[0],q[1]+18,`500 12px ${F}`,K.txt2)}
    else{put(l.t,q[0],q[1],`${l.pl?600:500} 13px ${F}`,l.pl?K.txt:K.txt2);if(l.lift&&cam.s>=1)put('支柱の位置は目安',q[0],q[1]+16,`500 11px ${F}`,K.txt2)}}
  const V=past?!past.z&&past.at&&{...past.at,car:pastCar()}:veh&&shift?{x:veh.dx,y:veh.dy,h:veh.dh,on:groom,acc:gps?.acc,ok:gps&&(shift.demo||Date.now()-gps.t<10000)}:null;
  if(V)drawVeh(V,true);
  if(!past&&!deep)for(const t of tasks)if(t.x!=null&&!t.done)flag(t);
  for(const p of PP){const q=toScr(p.x,p.y);if(q[0]<-40||q[0]>vw+40||q[1]<-40||q[1]>vh+40)continue;const R=KINDS[p.k][2],G=p.k==='gate',far=G&&cam.s<.3;
    if(R&&R*cam.s>12){g.beginPath();g.arc(q[0],q[1],R*cam.s,0,7);g.fillStyle=K.warnF;g.fill();g.setLineDash([8,6]);g.lineWidth=2;g.strokeStyle=K.warn;g.stroke();g.setLineDash([])}
    if(G&&cam.s>.8){posts(p,q);g.textAlign='center';put('ゲートはこのあたり',q[0],q[1]+Math.max(R*cam.s,22)+13,`700 14px ${F}`,K.txt,true)}
    if(p.k==='mark'&&p.note){g.textAlign='center';put(p.note,q[0],q[1]+12,`700 14px ${F}`,K.txt,true)}
    g.save();g.translate(q[0],q[1]);if(far)g.scale(.62,.62);g.fillStyle=p.k==='mark'?K.mark:K.warn;g.strokeStyle=K.onW;g.lineWidth=2.5;g.beginPath();g.moveTo(0,0);g.lineTo(-8,-12);g.lineTo(-17,-12);g.lineTo(-17,-44);g.lineTo(17,-44);g.lineTo(17,-12);g.lineTo(8,-12);g.closePath();g.fill();g.stroke();g.fillStyle=K.onW;g.font=`800 19px ${F}`;g.fillText(KINDS[p.k][0],0,-27);g.restore()}
  if(V&&!past&&!deep){const t=aimed();if(t){const q=toScr(t.x,t.y),w=toScr(V.x,V.y);g.save();g.setLineDash([10,8]);g.lineCap='round';for(const[c,l]of[[K.halo,6],[K.mark,3]]){g.strokeStyle=c;g.lineWidth=l;g.beginPath();g.moveTo(...w);g.lineTo(...q);g.stroke()}g.restore()}}
  if(V)drawVeh(V);
  // 縮尺
  const u=[10,20,50,100,200,500,1000].find(v=>v*cam.s>56)||1000,L=u*cam.s,sx=$('mapf').hidden?14+parseFloat(getComputedStyle(foot()).paddingLeft||0)-10:free[0]+14,sy=free[3]-($('mapf').hidden?16:13);
  g.strokeStyle=K.halo;g.lineWidth=5;g.beginPath();g.moveTo(sx,sy);g.lineTo(sx+L,sy);g.stroke();g.strokeStyle=K.txt;g.lineWidth=2;g.stroke();
  g.textAlign='left';g.font=`600 13px ${F}`;g.lineWidth=4;g.strokeStyle=K.halo;const lt=u<1000?u+' m':'1 km';g.strokeText(lt,sx,sy-12);g.fillStyle=K.txt;g.fillText(lt,sx,sy-12);
  g.font=`500 10px ${F}`;g.lineWidth=3;g.fillStyle=K.txt3;['© OpenStreetMap contributors',...(shot?['写真：国土地理院']:[])].forEach((t,i)=>{g.strokeText(t,sx+L+10,sy-13*i);g.fillText(t,sx+L+10,sy-13*i)});
}
function pylons(){ // リフトの支柱。すぐ周りを走るので、まん中の点と、中が透ける輪にして、地面と踏んだ跡を隠さない。踏んだ線をかき足しても消えないように、地図の上に毎回かく
  const s=cam.s;if(s<=.35)return;const near=s>=1,r=near?3.8:3.2,R=Math.max(10,2*s),D=new Path2D,O=new Path2D,P=M.pylons;
  for(let i=0;i<P.length;i+=2){const[x,y]=toScr(P[i],P[i+1]);if(x<-R||x>vw+R||y<free[1]-R||y>vh+R)continue;D.moveTo(x+r,y);D.arc(x,y,r,0,7);O.moveTo(x+R,y);O.arc(x,y,R,0,7)}
  if(near)for(const[w,k]of[[4.4,K.halo],[2.2,K.pyl]]){g.lineWidth=w;g.strokeStyle=k;g.stroke(O)}
  g.lineWidth=3;g.strokeStyle=K.halo;g.stroke(D);g.fillStyle=K.pyl;g.fill(D);
}
const cliffP=new WeakMap();
function cliffs(){ // 崖（目安）。どの画面の地図にも、いちばん上に出す。外側の点線は、GPSのずれと読み取りの分
  const H=plus?.h;if(!H?.length)return;const u=1/cam.s;g.save();g.translate(A[0],A[1]);g.rotate(cam.rot);g.scale(cam.s,-cam.s);g.translate(-cam.x,-cam.y);g.lineJoin='round';
  for(const h of H){let P=cliffP.get(h);if(!P)cliffP.set(h,P=[shape(h.p),shape(h.q)]);const b=h.b,s=Math.max(5,8*u);
    g.fillStyle=K.warnF;g.fill(P[1],'evenodd');g.setLineDash([6*u,5*u]);g.lineWidth=1.5*u;g.strokeStyle=K.warn;g.stroke(P[1]);g.setLineDash([]);
    g.save();g.clip(P[0],'evenodd');g.lineWidth=2.2*u;g.beginPath();for(let x=b[0]-(b[3]-b[1]);x<b[2];x+=s){g.moveTo(x,b[1]);g.lineTo(x+b[3]-b[1],b[3])}g.stroke();g.restore();g.lineWidth=2.4*u;g.stroke(P[0])}
  g.restore()}
const NSP=new WeakMap(),NSI=`<svg class="nsi" viewBox="-16 -16 32 32" aria-hidden="true"><circle r="15" class="w"/><path class="f" d="M0 0L8.1 4.7M4.5 2.6l3.2 -1.1M4.5 2.6l0.7 3.3M0 0L0.0 9.4M0.0 5.2l2.6 2.2M0.0 5.2l-2.6 2.2M0 0L-8.1 4.7M-4.5 2.6l-0.7 3.3M-4.5 2.6l-3.2 -1.1M0 0L-8.1 -4.7M-4.5 -2.6l-3.2 1.1M-4.5 -2.6l-0.7 -3.3M0 0L-0.0 -9.4M-0.0 -5.2l-2.6 -2.2M-0.0 -5.2l2.6 -2.2M0 0L8.1 -4.7M4.5 -2.6l0.7 -3.3M4.5 -2.6l3.2 1.1"/><path class="r" d="M-9 -9L9 9"/><circle class="r" r="12.8"/></svg>`;
function nosnow(){ // 雪を落とさない所。コースの塗り、積雪の色、崖の斜線のどれとも見分けられるように、暗い地に白い×を並べて、白い線で囲む。どの画面の地図にも出す
  const H=plus?.n;if(!H?.length)return;const u=1/cam.s,Q=[[0,0],[vw,0],[0,vh],[vw,vh]].map(p=>toMap(...p)),X=Q.map(q=>q[0]),Y=Q.map(q=>q[1]),V=[Math.min(...X),Math.min(...Y),Math.max(...X),Math.max(...Y)],[c,c0]=K.ns,s=15*u,a=3.5*u;
  g.save();g.translate(A[0],A[1]);g.rotate(cam.rot);g.scale(cam.s,-cam.s);g.translate(-cam.x,-cam.y);g.lineJoin=g.lineCap='round';
  for(const h of H){const b=[Math.max(h.b[0],V[0]),Math.max(h.b[1],V[1]),Math.min(h.b[2],V[2]),Math.min(h.b[3],V[3])];if(b[0]>b[2]||b[1]>b[3])continue;let P=NSP.get(h);if(!P)NSP.set(h,P=shape(h.p));
    g.fillStyle=c0;g.fill(P,'evenodd');g.lineWidth=5.4*u;g.strokeStyle=K.halo;g.stroke(P);g.strokeStyle=c;
    if(cam.s>=.2){g.save();g.clip(P,'evenodd');g.beginPath();for(let j=Math.floor(b[1]/s);j*s<=b[3]+s;j++)for(let i=Math.floor(b[0]/s);i*s<=b[2]+s;i++){const x=(i+(j&1)/2)*s,y=j*s;g.moveTo(x-a,y-a);g.lineTo(x+a,y+a);g.moveTo(x-a,y+a);g.lineTo(x+a,y-a)}g.lineWidth=2*u;g.stroke();g.restore()}
    g.lineWidth=2.4*u;g.stroke(P)}
  g.restore()}
function nsName(l,q,used){ // 長い道の名前を出す所。まん中がほかの字や標識とぶつかる時は、線の上のほかの所にする。q をその場所に書き替える
  const w=g.measureText(cname(l.c)).width/2+12;for(const p of[[l.x,l.y],...l.z]){const[x,y]=toScr(p[0],p[1]),b=[x-w,y-10,x+w,y+10];if(b[0]<4||b[2]>vw-4||b[1]<free[1]||b[3]>free[3]||used.some(o=>o[0]<b[2]&&o[2]>b[0]&&o[1]<b[3]&&o[3]>b[1]))continue;q[0]=x;q[1]=y;return true}return false}
function nsSigns(used){ // 標識だけを出す。言葉は、押したときに出す
  const r=cam.s>=.6?15:11,[,,w,d,f]=K.ns;
  for(const h of plus?.n||[]){const S=h.s.map(p=>toScr(...p)).filter(([x,y])=>x>-r&&x<vw+r&&y>free[1]-r&&y<free[3]+r),P=S.filter((p,i)=>!S.slice(0,i).some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<r*2.6));
    for(const[x,y]of P){g.save();g.translate(x,y);g.scale(r/16,r/16);g.beginPath();g.arc(0,0,16.6,0,7);g.fillStyle=K.halo;g.fill();g.beginPath();g.arc(0,0,15,0,7);g.fillStyle=w;g.fill();g.lineCap='round';g.strokeStyle=f;g.lineWidth=1.9;g.stroke(FLAKE);g.strokeStyle=d;g.lineWidth=3.2;g.beginPath();g.moveTo(-9,-9);g.lineTo(9,9);g.stroke();g.beginPath();g.arc(0,0,12.8,0,7);g.stroke();g.restore();used.push([x-r-2,y-r-2,x+r+2,y+r+2])}}
}
const FLAKE=new Path2D('M0 0L8.1 4.7M4.5 2.6l3.2 -1.1M4.5 2.6l0.7 3.3M0 0L0.0 9.4M0.0 5.2l2.6 2.2M0.0 5.2l-2.6 2.2M0 0L-8.1 4.7M-4.5 2.6l-0.7 3.3M-4.5 2.6l-3.2 -1.1M0 0L-8.1 -4.7M-4.5 -2.6l-3.2 1.1M-4.5 -2.6l-0.7 -3.3M0 0L-0.0 -9.4M-0.0 -5.2l-2.6 -2.2M-0.0 -5.2l2.6 -2.2M0 0L8.1 -4.7M4.5 -2.6l0.7 -3.3M4.5 -2.6l3.2 1.1'),nsTap=(X,Y)=>{ // 押した所の、雪を落とさない所か崖。標識か、印の中を押したとき
  if(cam.s<.2)return null;const[x,y]=toMap(X,Y),by=p=>{const q=toScr(...p);return Math.hypot(q[0]-X,q[1]-Y)<24},n=(plus?.n||[]).find(h=>h.s.some(by))||(plus?.n||[]).find(h=>SN.within(h,x,y));if(n)return()=>openNs(n);
  const c=(plus?.h||[]).find(h=>SN.within({p:h.q},x,y)||by(h.m));return c?()=>openCliff(c):null};
const CLI='<svg class="nsi" viewBox="0 0 32 32" aria-hidden="true"><defs><clipPath id="clc"><path d="M9 7l15-1 3 11-6 9-14-2-2-10z"/></clipPath></defs><path class="c2" d="M7 3l20-1 4 16-8 12-20-3-2-14z"/><g clip-path="url(#clc)"><path class="c1" d="M-6 30L24 0M0 34L30 4M6 38L36 8M-12 26L18-4M-16 20L10-6M12 42L42 12"/></g><path class="c1" d="M9 7l15-1 3 11-6 9-14-2-2-10z"/></svg>';
function openCliff(h){ // 点線の外なら安全、とは読めないようにする
  sheet(h.t,`<div class="nsb">${CLI}<p><b>ここは崖です</b>斜線と点線の場所は目安で、実際の崖とずれることがあります。点線の外でも、必ず目で確かめてください。</p></div>`,{short:true})}
function openNs(h){ // 標識か印を押したとき。マニュアルに決まりがある所は、その文をそのまま出す
  const i=h.no?docs.findIndex(d=>(!h.d||d.n===h.d)&&d.s.some(s=>s.l.some(x=>x.n===h.no))):-1,x=i<0?null:docs[i].s.flatMap(s=>s.l).find(x=>x.n===h.no);
  sheet('雪を落とさない所',`<div class="nsb">${NSI}<p>${x?`<b>${esc(x.b||h.t)}</b>`:`<b>${esc(h.t)}</b>`}${h.r?`${esc(h.r)}ので、雪を落とさない所です。`:'雪を落とさない所です。'}</p></div>${x?`<h3>マニュアル　${esc(docs[i].n)}　${esc(x.n)}番</h3><p>${esc(x.t)}</p><button class="wide" data-a="man">マニュアルを開く</button>`:''}<p class="src">印の範囲は目安です。GPSの位置も、数メートルずれることがあります。</p>`,{short:true});
  act=()=>docSheet(i,h.no);
}
let nsAt=null; // いま、すぐ横にある所
$('ns').onclick=()=>{if(nsAt)openNs(nsAt)};
function nsHud(){ // そのすぐ横を走っている間だけ、画面の上にも同じ標識を出す。言葉は、押したときに出す
  const e=$('ns'),ok=shift&&!parked()&&veh&&(shift.demo||gps&&Date.now()-gps.t<1e4&&gps.acc<=35);let b=null,bd=1e9;
  if(ok)for(const h of plus?.n||[]){const m=h===nsAt?21:15;if(veh.x<h.b[0]-m||veh.x>h.b[2]+m||veh.y<h.b[1]-m||veh.y>h.b[3]+m)continue;const d=SN.within(h,veh.x,veh.y)?0:SN.near(h,veh.x,veh.y);if(d<m&&d<bd){bd=d;b=h}}
  nsAt=b;const t=b?`<button aria-label="${bd?'すぐ横':'ここ'}は、雪を落とさない所です。押すと、わけが出ます">${NSI}</button>`:'';if(e.dataset.h!==t){e.dataset.h=t;e.innerHTML=t;e.hidden=!t}
}
function spotMark(l,q){ // 建物とヘリポートの印
  g.save();g.translate(q[0],q[1]);g.lineWidth=2.4;g.strokeStyle=K.halo;g.fillStyle=K.txt2;g.beginPath();if(l.k==='H')g.arc(0,0,8.5,0,7);else g.rect(-5,-5,10,10);g.stroke();g.fill();if(l.k==='H'){g.fillStyle=K.onS;g.font='800 11px -apple-system,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('H',0,.5)}g.restore()}
function posts(p,q){ // 道の両側の柱。道の向きにそって、左右に1本ずつかく
  const s=cam.s,d=Math.max(4.2*s,15),l=Math.max(3.6*s,15),t=Math.max(.8*s,6);g.save();g.translate(q[0],q[1]);g.rotate(Math.atan2(p.h[0],p.h[1])+cam.rot);for(const k of[-1,1]){g.beginPath();g.roundRect(k*d-t/2,-l/2,t,l,1.5);g.fillStyle=K.warn;g.fill();g.lineWidth=2;g.strokeStyle=K.onW;g.stroke()}g.restore()}
const pastCar=()=>{const c=past.s.cars?.find(c=>c.eng.some(e=>e.on<=past.T&&(!e.off||e.off>=past.T)));return c&&fleet.find(m=>m.name===c.name)||{}};
function flag(t){const q=toScr(t.x,t.y);g.save();g.translate(q[0],q[1]);g.fillStyle=K.txt;g.strokeStyle=K.onS;g.lineWidth=2.5;g.beginPath();g.moveTo(0,0);g.lineTo(-7,-11);g.arc(0,-26,17,2.0,1.14);g.closePath();g.fill();g.stroke();g.fillStyle=t.urgent?K.red:K.onS;g.textAlign='center';g.font='800 17px -apple-system,"Hiragino Sans","Noto Sans JP",sans-serif';g.fillText('要',0,-26);g.restore()}
const vehK=()=>Math.max(cam.s,clamp(cam.s*2.6,6,8.5)); // 雪上車を描く大きさ（1m あたりの px）。地図を引いても小さくしすぎない
function drawVeh(v,beam){ // beam: 前照灯と誤差の円だけを描く
  const[x,y]=toScr(v.x,v.y),k=vehK(),ok=v.ok;
  if(beam&&v.acc*cam.s>10){g.beginPath();g.arc(x,y,v.acc*cam.s,0,7);g.fillStyle=K.accF;g.fill();g.strokeStyle=K.acc;g.lineWidth=1.2;g.stroke()}
  g.save();g.translate(x,y);g.rotate(v.h+cam.rot);
  if(beam&&ok){const b=g.createRadialGradient(0,-3*k,2,0,-3*k,18*k);b.addColorStop(0,K.beam);b.addColorStop(1,K.beam0);g.fillStyle=b;g.beginPath();g.moveTo(-1.5*k,-3*k);g.lineTo(-9*k,-19*k);g.lineTo(9*k,-19*k);g.lineTo(1.5*k,-3*k);g.fill()}
  if(beam){g.restore();return}
  const c=picture(v.car||mach,k*dpr,ok);g.translate(0,CABY*k); // 運転台（iPhone のある所）を GPS の位置に合わせる
  if(c){g.imageSmoothingQuality='high';g.drawImage(c,-PW/2*k,-PH/2*k,PW*k,PH*k)}
  else{const r=(X,Y,W,H,c)=>{g.fillStyle=c;g.beginPath();g.roundRect(X*k,Y*k,W*k,H*k,.3*k);g.fill()};r(-2.1,-2.7,4.2,5.1,K.dark);r(-1.2,-2.6,2.4,5,ok?K.red:K.off);r(-2.7,3,5.4,1.5,K.dark);r(-2.6,-4.4,5.2,.6,K.txt)} // 絵を読み込むまで
  g.restore();
}
/* 真上から見た雪上車の絵（tools/render-groomers.py で作った 7 x 10 m の画像） */
const PW=7,PH=10,CABY=1.4,PICS={},picId=m=>{const q=modelOf(m);return(q?.pic||(q?.mk==='oh'?'df430':'pb600'))+(q?.w&&m.ww?'w':'')};
function picture(m,px,ok){ // px: 1m あたりの画素数。半分ずつ縮めて、履帯の桟がちらつかないようにする
  const id=picId(m),p=PICS[id]??={v:{}};
  if(!p.im){p.im=new Image();p.im.onload=()=>{p.ok=dirty=true};p.im.src=`groomer-${id}.webp`}
  if(!p.ok)return null;let n=0;while(p.im.width/PW/2**(n+1)>=px&&n<4)n++;
  const key=n+(night?'n':'d')+(ok?1:0);if(p.v[key])return p.v[key];
  const half=c=>{const o=document.createElement('canvas');o.width=c.width>>1;o.height=c.height>>1;const x=o.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(c,0,0,o.width,o.height);return o};
  let c=p.im;for(let i=0;i<n;i++)c=half(c);
  const o=document.createElement('canvas'),x=o.getContext('2d');o.width=c.width;o.height=c.height;x.drawImage(c,0,0);
  for(const[op,f]of[!ok&&['saturation','#777'],K.car&&['multiply',K.car]].filter(Boolean)){x.globalCompositeOperation=op;x.fillStyle=f;x.fillRect(0,0,o.width,o.height)}
  x.globalCompositeOperation='destination-in';x.drawImage(c,0,0);return p.v[key]=o;
}
const turn=(a,b,f)=>{let d=(b-a)%(2*Math.PI);if(d>Math.PI)d-=2*Math.PI;if(d<-Math.PI)d+=2*Math.PI;return a+d*f};
let last=0,spin=false; // spin:地図の向きを、進む向きに合わせて回しているところ
function tick(t){
  requestAnimationFrame(tick);if(t-last<45)return;const dt=Math.min(.2,(t-last)/1000);last=t;
  if(demo&&!ar&&!parked())stepDemo(dt);
  if(past?.play)stepPast(dt);
  if(veh&&shift){const f=1-Math.exp(-dt*3.2),d=Math.hypot(veh.x-veh.dx,veh.y-veh.dy);
    if(d>.03||Math.abs(Math.sin((veh.h-veh.dh)/2))>.004){if(d>120){veh.dx=veh.x;veh.dy=veh.y}veh.dx+=(veh.x-veh.dx)*f;veh.dy+=(veh.y-veh.dy)*f;veh.dh=turn(veh.dh,veh.h,f);dirty=true}
    if(follow&&!busy&&!still()&&!ar){cam.x=veh.dx;cam.y=veh.dy;
      if(!headUp){if(Math.abs(Math.sin(cam.rot/2))>.002){cam.rot=turn(cam.rot,0,f);dirty=true}}
      else{const e=wrap(-veh.dh-cam.rot),a=Math.abs(e);spin=a>.16||spin&&a>.02;const m=(spin?1.1:.02)*dt;if(a>.002){cam.rot+=clamp(e*(1-Math.exp(-dt*2.6)),-m,m);dirty=true}} // 進む向きが上のとき、少しの蛇行では地図を回さない。9度より大きく向きが変わったら、合うまで回す
    }
  }
  if(ar){drawAR();return}
  if(!dirty)return;dirty=false;
  if(!bc||(stale&&!busy)||(!busy&&Math.abs(cam.s/bc.s-1)>.01)||cam.s/bc.s<.55||Math.hypot(cam.x-bc.x,cam.y-bc.y)*cam.s+reach()>bc.R*cam.s/bc.s)render();
  frame();$('needle').style.transform=`rotate(${cam.rot}rad)`;
}

/* 指での操作：移動・拡大・長押し */
const pt=new Map();let hold=0,moved=false,start0=null,pinch=null;
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);pt.set(e.pointerId,[e.clientX,e.clientY]);
  if(pt.size===1){moved=false;start0=[e.clientX,e.clientY];clearTimeout(hold);
    if(edit){edit.grab=grabAt(e.clientX,e.clientY);return}
    if(past||pick||deep)return;hold=setTimeout(()=>{if(pt.size===1&&!moved&&shift){moved=true;const[x,y]=toMap(...start0);openPins(x,y,true)}},650)}
  else{clearTimeout(hold);moved=true;const[a,b]=[...pt.values()];pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1]),s:cam.s};busy=true}});
cv.addEventListener('pointermove',e=>{const o=pt.get(e.pointerId);if(!o)return;const n=[e.clientX,e.clientY];
  if(pt.size===1){if(!moved&&Math.hypot(n[0]-start0[0],n[1]-start0[1])<9)return;if(!moved){moved=true;clearTimeout(hold);if(edit?.grab>=0)keepEdit();else if(!still())setFollow(false);if(past)past.free=true}
    if(edit?.grab>=0){const m=toMap(...n);edit.poly[edit.grab]=m[0];edit.poly[edit.grab+1]=m[1];pt.set(e.pointerId,n);editHud();return}
    const a=toMap(...o),b=toMap(...n);cam.x+=a[0]-b[0];cam.y+=a[1]-b[1];dirty=true;pt.set(e.pointerId,n)}
  else if(pt.size===2&&pinch){const ids=[...pt.keys()],q=ids.map(i=>pt.get(i)),m0=[(q[0][0]+q[1][0])/2,(q[0][1]+q[1][1])/2];pt.set(e.pointerId,n);const r=ids.map(i=>pt.get(i)),m1=[(r[0][0]+r[1][0])/2,(r[0][1]+r[1][1])/2];
    const a=toMap(...m0);cam.s=clamp(pinch.s*Math.hypot(r[0][0]-r[1][0],r[0][1]-r[1][1])/pinch.d,.05,9);if(!follow||still()){const b=toMap(...m1);cam.x+=a[0]-b[0];cam.y+=a[1]-b[1]}dirty=true}});
const up=e=>{if(!pt.delete(e.pointerId))return;clearTimeout(hold);if(pt.size<2){pinch=null;busy=false;dirty=true}
  if(edit){const gr=edit.grab;edit.grab=-1;if(e.type==='pointerup'&&!moved&&!pt.size&&!(gr>=0)){keepEdit();edit.poly.push(...toMap(e.clientX,e.clientY));editHud()}return}
  if(past)return;if(deep){if(e.type==='pointerup'&&!moved&&!pt.size)tapDeep(e.clientX,e.clientY);return}
  if(pick){if(e.type==='pointerup'&&!moved&&!pt.size)tapLine(e.clientX,e.clientY);return}
  if(e.type==='pointerup'&&!moved&&!pt.size){const h=spots().find(p=>{const q=toScr(p.x,p.y);return Math.abs(q[0]-e.clientX)<24&&e.clientY>q[1]-50&&e.clientY<q[1]+(p.k==='gate'?22:10)});if(h){h.k==='gate'?openGate(h):openPin(h);return}const f=tasks.find(t=>{if(t.x==null||t.done)return false;const q=toScr(t.x,t.y);return Math.abs(q[0]-e.clientX)<24&&e.clientY>q[1]-48&&e.clientY<q[1]+10});if(f){openTask(f);return}nsTap(e.clientX,e.clientY)?.()}};
cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
// 地図の印を押して画面が開いたとき、同じ指の「押した」が、下から出たボタンに届かないようにする
let tapAt=-1e9;cv.addEventListener('pointerup',()=>{if(!$('sheet').hidden)tapAt=performance.now()});
addEventListener('click',e=>{if(e.isTrusted&&performance.now()-tapAt<400){tapAt=-1e9;e.stopPropagation();e.preventDefault()}},true);
cv.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0016),e.clientX,e.clientY)},{passive:false});
for(const n of['gesturestart','dblclick','contextmenu'])document.addEventListener(n,e=>{if(!e.target.closest?.('pre,input,textarea'))e.preventDefault()});
function zoom(k,x,y){const a=x==null?null:toMap(x,y);cam.s=clamp(cam.s*k,.05,9);if(a&&(!follow||still())){const b=toMap(x,y);cam.x+=a[0]-b[0];cam.y+=a[1]-b[1]}dirty=true}
function setFollow(v){follow=v&&!!veh;$('follow').classList.toggle('on',follow);if(follow&&cam.s<.6)cam.s=3.2;dirty=true}
function upAs(v){headUp=!!v;spin=true;$('compass').classList.toggle('on',headUp)} // 選んだ向きは set.hu に覚えておき、次の作業もその向きで始める
$('zin').onclick=()=>zoom(1.6);$('zout').onclick=()=>zoom(1/1.6);
$('follow').onclick=()=>{if(still()){if(!past&&veh){cam.x=veh.x;cam.y=veh.y;dirty=true}else if(past?.at){past.free=false;cam.x=past.at.x;cam.y=past.at.y;dirty=true}return}if(!veh){toast(shift?'まだ位置を取得できていません':'作業を始めると自車の位置が出ます');return}setFollow(true)};
$('compass').onclick=()=>{if(still()||!shift){cam.rot=0;dirty=true;return}set.hu=!headUp;saveKV('set',set);upAs(set.hu);if(!headUp&&!follow)cam.rot=0;toast(headUp?'進む向きを上にします':'北を上にします');if(headUp)setFollow(true);stale=dirty=true};

/* ---------- 画面上部と下部 ---------- */
let nowAt=null; // いまいる場所の呼び名（無線で伝える名前）
function placeAt(x,y,was){ // いちばん近い範囲の名前。境目で行ったり来たりしないよう、3m以上近くなってから替える。ほかのコースにいるときは、範囲の中に入ったときだけ
  let b=null,bd=25;const k=here>=0?C[here].key:'';
  for(const p of plus?.q||[]){if(x<p.b[0]-25||x>p.b[2]+25||y<p.b[1]-25||y>p.b[3]+25)continue;let d=SN.within(p,x,y)?0:SN.near(p,x,y);if(d&&(k||!p.k.length)&&!p.k.includes(k))continue;if(p===was)d-=3;if(d<bd){bd=d;b=p}}
  return b;
}
function nameHud(c,q){ // コースの名前。呼び名のある道では、呼び名を大きく、コースの名前を小さく出す
  const e=$('cname'),h=q?`<small>${esc(c?cname(c):'コース外')}</small>${esc(q.t)}`:'';$('now').classList.toggle('pl',!!q);if(e.dataset.h!==h||!q){e.dataset.h=h;if(q)e.innerHTML=h;else e.textContent=c?cname(c):veh?'コース外':'位置を待っています'}
  e.style.fontSize=q?clamp(Math.floor(e.clientWidth/[...q.t].reduce((s,c)=>s+(c==='-'?.45:1),.1)),16,28)+'px':'';const H=$('top').offsetHeight;if(H&&Math.abs(H-free[1])>1)resize(); // 2段になった分、下のボタンもずらす
  hereHud();
}
function hereHud(){const r=$('rhere');if(!r)return;const t=!veh||!shift.demo&&(!gps||Date.now()-gps.t>10000)?'':nowAt?nowAt.t:here>=0?cname(C[here]):'';r.hidden=!t;r.lastChild.textContent=t} // 無線表を開いている間も、今いる場所を伝えられるようにする
let rough0=0;const rough=()=>!(gps?.acc>=400)?rough0=0:Date.now()-(rough0||=Date.now()); // 誤差が400 m以上のまま続いている時間。許可するときに「大まか」を選ぶと、こうなる
function hud(){
  nextTask();aimHud();recHud();gapHud();tintHud();overHud();nsHud();if(!shift)return;const w=!shift.demo&&(!gps||Date.now()-gps.t>10000);nowAt=veh&&!w&&gps?.acc<=35?placeAt(veh.x,veh.y,nowAt):null;const c=here>=0?C[here]:nowAt?.k.length&&C.find(c=>c.key===nowAt.k[0])||null; // 道の幅より測位がずれても、呼び名の道にいるとみなす
  const off=c&&lax(c)&&cstat(c)===3; // 担当に入れていない道など。残りがあるようには見せない
  $('cprog').style.visibility=c&&!off?'visible':'hidden';
  $('cbar').style.width=(c&&!off?Math.min(100,pct(c)/fullC(c)*100):0)+'%';$('cpct').textContent=!c?'':off?c.road?'夏道':c.when==='all'?trod(c)?`踏んだ分 ${pct(c)}%`:'みんなで踏む':whenOf(c):pct(c)+'%';$('now').classList.toggle('off',!!off);nameHud(c,nowAt);
  $('spd').textContent=gps&&!w?Math.round(gps.v*3.6):'–';const e=!veh?null:gps?.z!=null&&!w?gps.z-hz():elev(veh.x,veh.y);$('ele').textContent=e==null?'–':Math.round(e); // 測った雪面の高さ。測れないときは、地図の標高
  $('gps').textContent=gps&&!w?Math.round(gps.acc):'–';$('gpsbox').classList.toggle('bad',w||gps?.acc>10);
  $('main').classList.toggle('on',groom);$('mlabel').textContent=groom?'圧雪中':'圧雪を開始';
  $('msub').textContent=groom?`押すと停止　${km(runDist)} km`:`幅 ${gwid().toFixed(1)} m で塗る`;
  let n='';const D=parked()?null:dues(2).find(d=>(shift.ack?.[d.k]||0)<d.lv);
  if(parked()&&geoErr!=='denied'&&geoErr!=='none')n=''; // アイドル中と停止中は、下の画面だけにする
  else if(shift.demo)n='デモ走行中。入力は保存しません。<button data-a="enddemo">デモを終える</button>';
  else if(geoErr==='denied')n=(AND?`位置情報が許可されていません。Chromeの「⋮」→「設定」→「サイトの設定」→「位置情報」で、${location.host}を許可してください。変わらないときは、スマホの「設定」→「位置情報」で、Chromeの「正確な現在地情報を使用」をオンにします。`:'位置情報が許可されていません。iPhoneの「設定」→「プライバシーとセキュリティ」→「位置情報サービス」で「Safariのウェブサイト」を「使用中のみ」にし、「正確な位置情報」をオンにしてください。')+'<button data-a="regps">もう一度試す</button>';
  else if(geoErr==='none')n='この端末では位置情報を使えません。';
  else if(w)n='GPSの電波を待っています。';
  else if(AND&&rough()>2e4)n='大まかな位置しか届いていません。スマホの「設定」→「位置情報」で、Chromeの「正確な現在地情報を使用」をオンにしてください。';
  else if(gps.acc>ACC_MAX)n=`GPS誤差が大きいため、塗りつぶしを止めています。`;
  else if(veh.x<M.x0||veh.x>M.x1||veh.y<M.y0||veh.y>M.y1)n='野沢温泉スキー場の地図の外にいます。';
  $('notice').classList.toggle('later',!!shift.demo||!n); // 狭い画面では、警告を確認するまで出さない知らせ
  if(D)n=(n?`<p>${n}</p>`:'')+`<p><strong>${MK[D.k]}の${D.t}</strong><button data-a="due" data-v="${D.k}">確認した</button></p>`;
  if($('notice').dataset.h!==n){$('notice').dataset.h=n;$('notice').innerHTML=n;$('notice').hidden=!n}
}
setInterval(()=>{if(shift&&!shift.demo){hud();dirty=true}},3000);
setInterval(applyMode,60000);document.addEventListener('visibilitychange',applyMode);$('light').onclick=lightSheet;
$('notice').onclick=e=>{const a=e.target.dataset.a;if(a==='enddemo')endDemo();if(a==='due'){const k=e.target.dataset.v;(shift.ack??={})[k]=mstat(k).lv;saveShift();hud()}if(a==='regps'){geoErr='';startGPS();hud()}};
function setGroom(v){if(v===groom)return;if(groom&&cur&&gps?.acc<=ACC_MAX)paint(gps.x,gps.y);closeChunk();groom=v;run=Date.now();tail=null;if(v){runDist=0;lastPt=null;if(gps&&(shift.demo||Date.now()-gps.t<4000)&&gps.acc<=ACC_MAX)paint(gps.x,gps.y)}else if(gps&&gps.acc<=ACC_MAX)paint(gps.x,gps.y,false);if(shift){shift.groom=v&&run;saveShift()} // 始めた時刻を残す
  hud();dirty=true}
$('main').onclick=()=>{unlock();if(!shift)return;setGroom(!groom)};
function startGroom(m){if(groom)return;setGroom(true);const r=run;toast(m,()=>{if(groom&&run===r){setGroom(false);ungroom(r)}})}
function ungroom(r){ // r の回に圧雪した線を、走っただけの線に戻す。推定でつないだ線は消す。返すのは取り消し
  const sh=shift,L=chunks.filter(k=>k.run===r&&k.g!==0),E=L.filter(k=>k.e),M=L.filter(k=>!k.e);
  const put=(g,A,D)=>{for(const k of M)k.g=g;chunks=swapped(chunks,A,D);if(!sh.demo)db.swap([...M,...A],D);recover();stale=dirty=true;hud()};
  put(0,[],E);return()=>{if(shift===sh)put(1,E,[])};
}
const swapped=(L,A,D)=>{const x=new Set(D);return[...L.filter(k=>!x.has(k)),...A].sort((a,b)=>a.t-b.t)};
$('aok').onclick=()=>{if(near){muted=near.id;checkPins()}};$('apic').onclick=()=>{if(near?.k==='gate')openGate(near)};
let tt=0,undo=null;
function toast(m,u){$('ttext').textContent=m;undo=u||null;$('tundo').hidden=!u;$('toast').classList.toggle('low',!$('sheet').hidden||vh-foot().offsetHeight<96);$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,u?7000:3000)}
$('tundo').onclick=()=>{undo?.();$('toast').hidden=true};

/* ---------- エンジンと整備 ---------- */
// h,at:アワメーターと、稼働時間を足しはじめる時刻　rd:メーターを実際に読んだ時刻　g,o:前回のグリスアップとオイル交換のアワメーター
// no:無線番号　mo:機種　mn:車両リストでの機種の書き方　yr:年式　ww:ウインチ付き　w:圧雪の幅（なければ設定の標準）
// fk,fp:日報の用紙の「運転車両」と「－ 号車」の左に書くもの（なければ機種から決める）　wh:ウインチのアワメーター
const MACH={id:'v1',name:'',no:'',h:null,at:0,rd:null,g:null,o:null,ge:100,o1:250,o2:300,idle:20,log:[],mo:'',mn:'',yr:null,ww:false,w:null,memo:'',fk:null,fp:null,wh:null};
let fleet=[{...MACH}],home='v1',mach=fleet[0]; // 登録した車両の一覧／担当車両の id／いま乗る車両
const car=id=>fleet.find(m=>m.id===id)||fleet[0],cn=m=>m.name||'番号未登録の車両';
const carNo=s=>{const t=String(s).normalize('NFKC').trim();return/^\d+$/.test(t)?t+'号車':t}; // 数字だけなら「号車」をつける
function setFleet(d){fleet=d.list;home=d.home;mach=car(d.cur)}
const oilUp=L=>{for(const m of L)if(m.o1===200&&m.o2===250){m.o1=250;m.o2=300}}; // 30版で、オイル交換の目安を 200〜250 時間から 250〜300 時間に直した。自分で変えてある車両は、そのままにする
const SOON=10,FAST=20; // 整備を予告しはじめる残り時間（h）／デモでアイドルを進める倍率
const r1=v=>Math.round(v*10)/10,h1=v=>r1(v).toLocaleString('ja-JP',{minimumFractionDigits:1,maximumFractionDigits:1});
const num=s=>{const t=String(s).normalize('NFKC').replace(/[,、\s]|h$/gi,'');return/^\d{1,5}(\.\d+)?$/.test(t)?+t:null};
const saveFleet=()=>saveKV('fleet',{home,cur:mach.id,list:fleet}),saveMach=()=>{saveFleet();machHud();idleHud();hud()};
const eng=()=>shift?.eng?.at(-1)||null,running=()=>!!eng()&&!eng().off;
const parked=()=>!shift?null:shift.idle?shift.idle.k:running()?null:'off'; // 始業のアイドル start／終業のアイドル end／エンジン停止中 off
const inow=()=>shift?.demo&&shift.idle?shift.idle.t+(Date.now()-shift.idle.t)*FAST:Date.now();
const runMs=(L,from=0,now=inow())=>(L||[]).reduce((m,e)=>m+Math.max(0,(e.off||now)-Math.max(e.on,from)),0);
const legs=v=>shift?shift.eng.filter(e=>e.v===v):[]; // その車両で走った始動〜停止
const est=(m=mach)=>m.h==null?null:m.h+runMs(legs(m.id),m.at)/36e5;
const sd=t=>{const d=new Date(t);return`${d.getMonth()+1}/${d.getDate()}`};
const readAt=m=>m.rd??m.at,old=(m=mach)=>m.h!=null&&Date.now()-readAt(m)>2*864e5; // 2日より前に読んだ値には、ほかの人が乗った分が入っていないことがある
const hText=m=>{const h=est(m);return h==null?'アワメーター未登録':`${h1(h)} h${old(m)?`（${sd(readAt(m))}${m.at>readAt(m)||legs(m.id).length?'から推定':'の値'}）`:''}`};
const whoIs=m=>m.no?radio.filter(r=>norm(r.no)===norm(m.no)):[],carsOf=r=>fleet.filter(m=>m.no&&norm(m.no)===norm(r.no)); // 無線番号で、車両と人を結びつける
const carNum=m=>+(/^\d+/.exec(m.name)||[1e6])[0],carOrder=()=>[...fleet].sort((a,b)=>(b.id===home)-(a.id===home)||carNum(a)-carNum(b)); // 担当車両を先に、あとは番号の順
const useOf=v=>{let u=shift.use.find(x=>x.v===v);if(!u){const m=car(v);u={v,m0:m.h,m1:null,was:{h:m.h,at:m.at,rd:m.rd}};shift.use.push(u)}return u}; // 今日乗った車両ごとの、始動時と停止時のアワメーター
const used=()=>shift.use.filter(u=>legs(u.v).length),fuelOf=v=>shift.fuel.filter(f=>f.v===v),litres=L=>r1(L.reduce((m,x)=>m+(x.l||0),0));
const stands=()=>set.stands||[],fText=f=>[f.l&&f.l+' L',f.a&&`アドブルー ${f.a} L`].filter(Boolean).join('、'); // 給油の記録 {l:軽油,a:アドブルー,p:スタンド,t,v:車両}
function assign(i,v){ // 始動の記録を、別の車両のものに付け替える（選び間違いの直し）
  const e=shift.eng[i],o=e.v;if(o===v)return;const u=useOf(o),n=useOf(v),a=e.on,b=shift.eng[i+1]?.on??Infinity,hit=x=>x.v===o&&x.t>=a&&x.t<b;
  e.v=v;for(const x of[...shift.idles,...shift.fuel])if(hit(x))x.v=v;
  if(!legs(o).length){const m=car(o),k=car(v);if(u.typed&&!n.typed){k.h=m.h;k.at=m.at;k.rd=m.rd;n.m0=u.m0;n.typed=true}Object.assign(m,u.was);shift.use=shift.use.filter(x=>x!==u)}
  if(!e.off)n.m1=null;if(i===shift.eng.length-1)mach=car(v);
  shift.ack={};saveShift();saveMach();
}
const MK={g:'グリスアップ',o:'オイル交換'};
function mstat(k,m=mach){ // 整備までの残り。lv 0:まだ 1:もうすぐ 2:時期 3:オイル交換の上限を過ぎた
  const h=est(m);if(h==null||m[k]==null)return null;
  const u=r1(h-m[k]),r=r1((k==='g'?m.ge:m.o1)-u),x=r1(m.o2-u);
  if(r>0)return{u,lv:r<=SOON?1:0,t:`あと ${h1(r)} h`,p:u/(u+r)};
  if(k==='g')return{u,lv:2,t:r?`時期です（${h1(-r)} h 超過）`:'時期です',p:1};
  return x>0?{u,lv:2,t:`時期です（上限まで ${h1(x)} h）`,p:1}:{u,lv:3,t:`上限を ${h1(-x)} h 超過`,p:1};
}
const dues=(lv,m=mach)=>Object.keys(MK).map(k=>({k,...mstat(k,m)})).filter(d=>d.lv>=lv);
let sh=0;
function machHud(){
  const h=est(),no=myNo(),mine1=no?`<p><u>自分の無線</u><strong>${esc(no)}</strong></p>`:''; // 番号は人のもの。乗る車両を変えても同じ
$('scar').innerHTML=mach.name?`<span class="${mach.id===home?'':'off'}">${mach.id===home?'担当車両':'担当外'}</span><b>${esc(mach.name)}</b>${h==null?'':`<p><u>稼働時間${old()?`<small class="old">${sd(readAt(mach))}の値</small>`:''}</u><em>${h1(h)}<small>h</small></em></p>`}${mine1}<i>車両を変える</i>`:`<span>車両</span><b>未登録</b>${mine1}<i>${fleet.some(m=>m.name)?'車両を選ぶ':'番号を登録する'}</i>`;
  const A=askHud();$('sdata').classList.toggle('yet',!framed&&!plus);
  $('smach').innerHTML=A?`<span class="ask"><b>${A[0]}</b><small>${A[1]}</small></span>`:mach.g==null&&mach.o==null?'<span>アワメーターと前回の整備を入れると、グリスアップとオイル交換の時期を知らせます</span>'
    :Object.keys(MK).map(k=>{const s=mstat(k),[a,b]=(s?s.t:mach[k]==null?'前回が未登録':'–').split('（');return`<span class="lcd lv${s?.lv||0}"><span>${MK[k]}</span><b>${a.replace(/[\d,.]+/,'<em>$&</em>')}${b?`<small>（${b}</small>`:''}</b></span>`}).join('');
  planHud();const H=$('start').offsetHeight;if(H&&H!==sh){sh=H;resize()}
}
function endIdle(to=inow()){const i=shift.idle;if(!i)return;shift.idles.push({k:i.k,t:i.t,to:Math.round(to),v:eng().v});shift.idle=null}
function engineOn(){const t=Date.now();delete shift.we;shift.eng.push({on:t,v:mach.id});useOf(mach.id).m1=null;shift.idle={k:'start',t,d:mach.idle};saveShift();layout()}
function engineOff(){setGroom(false);const t=Math.round(inow());endIdle();if(running())eng().off=t;saveShift();layout()}
function goEnd(){ // 作業を終えて、終業のアイドルへ
  if(groom)shift.was=true;else delete shift.was; // 作業に戻るときは、圧雪も元に戻す
  aim=null;setGroom(false);if(shift.idle)endIdle();shift.we??=running()?Date.now():eng().off;
  if(running())shift.idle={k:'end',t:Date.now(),d:mach.idle};saveShift();closeSheet();layout();if(!running())closeForm();
}
/* まちがえて始動したとき */
const oops=()=>!!shift&&!shift.demo&&shift.eng.length<2&&!shift.fuel.length&&!shift.memo&&!shift.rec&&dist+trav<200&&!Object.values(shift.stat).includes(2); // 仕事の記録がまだないときだけ、取り消せるようにする
function homeSheet(){
  const e=eng(),m=Date.now()-e.on;
  sheet('はじめに戻る',`<p>まちがえてエンジンスタートを押したときに使います。${hm(e.on)} の始動とアイドルの記録を消すので、日報には残りません。</p>${m>36e5?`<p class="err">始動から${span(m)}たっています。本当に作業していたときは、消さずに日報を作ってください。</p>`:''}<button class="pri wide" data-a="home">始動を取り消して戻る</button><button class="wide" data-a="stay">このまま続ける</button>`,{short:true});
  act=a=>{closeSheet();if(a==='home'&&oops())goHome()};
}
function goHome(){
  const s=shift,on=groom,z=[...zlog];aim=null;setGroom(false);closeChunk();const L=chunks,n=seq;
  for(const k of L)db.delChunk(k.id);db.set('shift',null);if(zs)db.set('alt-'+s.id,null);leave();putBack();layout();
  toast('はじめの画面に戻りました。始動の記録は消しました',()=>{ // 戻したのがまちがいなら、続きから始める
    if(shift)return;closeSheet();const p=s.pl&&plans.find(p=>p.id===s.pl);if(p&&!p.used)usePlan(p);shift=s;chunks=L;seq=n;zlog=z;zs=0;recover();saveShift();db.putChunks(L);layout();whole();upAs(set.hu);goLive();if(on)setGroom(true)});
}
function offSheet(){ // 走行中の画面からのシャットダウン
  const g=shedNow();sheet('シャットダウン',`${g?`<p class="shd"><span>格納</span><b>${esc(shedName(g))}</b></p>`:''}<p>${groom?'圧雪の記録も一緒に止めます。':''}押した時刻が日報に残ります。</p><button class="pri wide act" data-a="idle">終業のアイドルを始める<small>${mach.idle}分を数えて、止める時刻を知らせます</small></button><button class="wide act" data-a="off">いまエンジンを止める<small>休憩や給油で止めるとき</small></button>${oops()?'<button class="wide act" data-a="home">まちがえて始めた<small>始動を取り消して、はじめの画面に戻ります</small></button>':''}`,{short:true});
  act=a=>{if(a==='home'){homeSheet();return}const was=groom,e=eng(),we=shift.we;
    if(a==='idle')goEnd();else{closeSheet();engineOff()}
    const s=shift,i=s.idle;toast(a==='idle'?'終業のアイドルを始めました':`${hm(e.off)} 停止を記録しました`,()=>{ // 押し間違いは、止める前の状態に戻す
      if(shift!==s||eng()!==e||s.idle!==i)return;s.idle=null;delete e.off;delete s.was;if(we)s.we=we;else delete s.we;closeSheet();saveShift();layout();if(veh)setFollow(true);if(was)setGroom(true)})};
}
/* タスクが残ったままシャットダウンを押したときは、終わったかどうかを先に確かめる。残したタスクは次の日に引き継ぐので、押し忘れもここで気づける */
function askDone(){
  const L=sorted().filter(t=>!t.done),left=()=>L.filter(t=>!t.done).length;if(!L.length){offSheet();return}
  const say=()=>{const n=left();$('offn').innerHTML=n?`<b>${n}件</b> 残っています。終わったものを押してください。残した分は、次の日に引き継ぎます。`:'すべて完了になりました。';$('offr').hidden=!n;$('offa').style.gridColumn=n?'':'1/-1';$('offa').innerHTML=n?`${n>1?'すべて':''}完了に<wbr>して進む`:'シャットダウンへ進む';for(const b of $('sbody').querySelectorAll('[data-a=t]'))b.setAttribute('aria-checked',!!L[b.dataset.v].done)};
  sheet('タスクは終わりましたか？',`<p id="offn" role="status"></p><ul class="list pick">${L.map((t,i)=>{const c=mineT(t)&&courseOf(t);return`<li><button class="row" role="checkbox" data-a="t" data-v="${i}"><span>${t.urgent?'<mark>急ぎ</mark>':''}${esc(ttitle(t))}${c&&trod(c)?`<br><small class="sub">${pct(c)}% 踏みました</small>`:''}</span>${CHK}</button></li>`}).join('')}</ul><div class="two kw"><button id="offr" data-a="rest">残したまま<wbr>進む</button><button class="pri" id="offa" data-a="all"></button></div>`,{short:true});say();
  act=(a,v)=>{if(a==='t'){setTask(L[v],!L[v].done);say();return}const D=L.filter(t=>!t.done),back=keepDay();if(a==='all')for(const t of D)setTask(t,true);offSheet();
    if(a==='all'&&D.length)toast(`${D.length>1?`${D.length}件`:ttitle(D[0])}を完了にしました`,()=>{back();if(!$('sheet').hidden&&$('shead').textContent==='シャットダウン')askDone()})};
}
$('power').onclick=()=>{unlock();askDone()};
function toWork(at){ // at:時間がたって、ひとりでに進むときの、アイドルが終わった時刻
  const i=shift.idle;endIdle(at);shift.ack=Object.fromEntries(dues(2).map(d=>[d.k,d.lv]));
  if(shift.demo&&!demo){demoRun();toast('見本：2時間ほど圧雪したあとの状態から始めます');return}
  saveShift();layout();if(veh&&!still()&&!ar)setFollow(true);
  if(set.auto)startGroom(at?`始業のアイドル ${i.d}分がたちました。圧雪を始めました`:'圧雪を始めました');
}
let ih=0,rung=0,bell=0; // rung:最後に鳴らした時刻　bell:圧雪をひとりでに始めた時刻。画面に触るか動き出すまで知らせる
const ring=()=>{rung=Date.now();beep([660,880,1100],'triangle')};
addEventListener('pointerdown',()=>{bell=0},true);
function idleHud(){
  const k=parked();if(!k)return;const i=shift.idle,now=inow(),e=eng(),end=i?i.t+i.d*6e4:0,left=i?Math.max(0,end-now):0,done=!!i&&!left,T=(id,t)=>{if($(id).textContent!==t)$(id).textContent=t};
  if(big&&i){const s=Math.ceil(left/1000);T('bleft',done?`${i.d}分たちました`:`${k==='start'?'始業':'終業'}のアイドル　残り ${Math.floor(s/60)}:${pad(s%60)}`)}
  $('ibar').classList.toggle('done',done);
  T('ittl',k==='off'?'エンジン停止中':done?`${i.d}分たちました`:k==='start'?'始業のアイドル':'終業のアイドル');
  T('icar',mach.name||'車両番号');$('icar').classList.toggle('sub',!!mach.name&&mach.id!==home);
  T('itime',k==='off'?`停止 ${hm(e.off)}`:`始動 ${hm(e.on)}`);
  $('iring').hidden=!i;$('ihero').className=i?'':'off';
  if(i){const s=Math.ceil(left/1000);T('icount',`${Math.floor(s/60)}:${pad(s%60)}`);$('ipb').style.strokeDashoffset=100-left/(i.d*600)}
  T('isub',k==='off'?`今日の稼働 ${span(runMs(legs(mach.id)))}`:done?(k==='end'?'エンジンを止めてください':`${hm(end)} に終了`)+(now-end>6e4?`（${span(now-end)}経過）`:''):shift.demo?`${hm(end)} まで（デモは${FAST}倍速）`:k==='start'&&set.auto?`${hm(end)} に圧雪開始`:`${hm(end)} まで`);
  const D=dues(1),dt=D.map(d=>`${MK[d.k]}　${d.t}`).join('\n');T('idue',dt);$('idue').hidden=!D.length;$('idue').className=D.some(d=>d.lv>1)?'due':'';
  const off=k==='off',fin=off&&!!shift.we,q=[...lackF(shift.f||{}),...(stands().length&&shift.fuel.some(f=>!f.p)?['給油したスタンド']:[])]; // fin:作業を終えて止めたとき。休憩で止めたときは、エンジンスタートを先に出す
  $('iplan').hidden=$('iwx').hidden=k!=='start';if(k==='start')for(const b of $('iwx').querySelectorAll('[aria-pressed]')){const on=!!shift.f?.wx?.includes(b.textContent);if((b.getAttribute('aria-pressed')==='true')!==on)b.setAttribute('aria-pressed',on)}
  $('inip').hidden=k!=='end';$('inip').classList.toggle('pri',!done);T('vnip',q.length?`まだ空いている所　${q.join('、')}`:'書いた内容を見直せます');
  $('igo').hidden=fin;$('iback').hidden=off&&!fin;$('iend').hidden=!off;$('iact').classList.toggle('off',off);$('iend').classList.toggle('big',fin);$('irep').classList.toggle('pri',fin);T('vrep',q.length?`未記入　${q.join('、')}`:'用紙で見て、印刷できます');
  const g=shedNow(),r0=k==='start'&&!g&&shedRow();$('igar').hidden=k!=='start';$('ifuel').hidden=k==='start';T('vgar',g?shedName(g):r0&&r0.b===''?'記入なし':'未入力');$('ished').hidden=k!=='end'||!g;T('vshed',shedName(g)); // 走り出す前は給油しないので、給油の所に格納場所を出す
  $('irec').hidden=!shift.rec||k==='start';if(shift.rec)T('irec',`${recName()}を記録中です。押すと登録へ進みます`);
  const du=tasks.filter(t=>t.type==='course'&&!t.done),rq=sorted().filter(t=>t.type==='req'&&!t.done),ur=rq.filter(t=>t.urgent).length;
  T('vduty',du.length?`${du.length} コース`:'選ぶ');T('nduty',du.map(ttitle).join('、'));T('vreq',rq.length?`${rq.length} 件${ur?`（急ぎ ${ur}）`:''}`:'追加する');T('nreq',rq.length?'押すと追加できます':'');
  const h=est(),f=litres(fuelOf(mach.id)),n=tasks.filter(t=>!t.done).length;
  T('vmeter',h==null?'未入力':h1(h)+' h');T('lmeter',old()?`${sd(readAt(mach))}の値`:'アワメーター');$('lmeter').className=old()?'old':'';T('vfuel',f?f+' L':fuelOf(mach.id).length?'記録あり':'未入力');T('vtask',n?`残り ${n}`:tasks.length?'完了':'なし');
  if(!$('igo').dataset.sure)T('igo',k==='start'?(done?(set.auto?'圧雪を始める':'作業へ進む'):set.auto?'アイドルを終えて圧雪へ':'アイドルを終えて作業へ'):k==='end'?'エンジンを止めた':'エンジンスタート');
  $('igo').classList.toggle('pri',done||k==='off');
  if(!$('iback').dataset.sure)T('iback',k==='start'?'エンジンを止める':k==='end'?'作業に戻る':'エンジンをかけ直す');
  $('ihome').hidden=!oops();T('ihome',k==='start'?'はじめに戻る':'始動を取り消す');$('idemo').hidden=!shift.demo;$('isnow').hidden=!!shift.demo;const H=$('ibar').offsetHeight;if(H!==ih&&!$('ibar').hidden){ih=H;resize()}
}
function sureBtn(b,msg,f){ // 途中でやめる操作は、二度押しで確かめる
  if(b.dataset.sure){clearTimeout(+b.dataset.sure);delete b.dataset.sure;f();return}
  b.textContent=msg;b.dataset.sure=setTimeout(()=>{delete b.dataset.sure;idleHud()},4000);
}
const idleLeft=()=>shift.idle?Math.max(0,shift.idle.t+shift.idle.d*6e4-inow()):0;
$('igo').onclick=e=>{unlock();const k=parked(),b=e.currentTarget,L=idleLeft(),f=k==='start'?toWork:k==='end'?engineOff:engineOn;
  if(L)sureBtn(b,`残り${span(Math.max(6e4,L))}。もう一度押すと終えます`,f);else{clearTimeout(+b.dataset.sure);delete b.dataset.sure;f()}};
$('iback').onclick=e=>{unlock();const k=parked(),b=e.currentTarget;
  if(k==='start')sureBtn(b,'もう一度押すと停止を記録します',engineOff);
  else if(k==='end'){const on=shift.was;delete shift.we;delete shift.was;shift.idle=null;saveShift();layout();if(veh)setFollow(true);if(on)startGroom('圧雪の続きを始めました')}
  else engineOn()};
$('irep').onclick=()=>{unlock();closeForm()};$('ifin').onclick=()=>{unlock();endForm()}; // エンジンを切ったあとの、2つの道
/* 天気。始業のアイドル中に押しておくと、日報に入る */
/* 天気の絵。圏外でも出るように、ここに線と面で持つ。色は style.css の --w… で、昼と夜の表示に合わせる */
const WPIC=(()=>{
  const cl=(x,y,s,k)=>`<path class="${k}" transform="translate(${x} ${y})scale(${s})" d="M8.2 21.5a7.2 7.2 0 0 1-.9-14.34A10.2 10.2 0 0 1 26.8 8.9a6.4 6.4 0 0 1-.6 12.6z"/>`; // 雲。幅34、高さ22ほど
  const rays=(x,y,a,b,L)=>L.map(d=>{const r=d*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return`M${(x+c*a).toFixed(1)} ${(y+s*a).toFixed(1)}L${(x+c*b).toFixed(1)} ${(y+s*b).toFixed(1)}`}).join('');
  const sun=(x,y,r,a,b,L)=>`<path class="s" d="${rays(x,y,a,b,L)}"/><circle class="su" cx="${x}" cy="${y}" r="${r}"/>`,moon=(x,y,s)=>`<path class="mo" transform="translate(${x} ${y})scale(${s})" d="M3.6-9.4A10 10 0 1 0 9.6 3.4 8.2 8.2 0 0 1 3.6-9.4z"/>`;
  const all=[0,45,90,135,180,225,270,315],big=n=>n?moon(19.5,20.5,1.35)+'<path class="mo" d="M31 7.5l1.1 2.9L35 11.5l-2.9 1.1L31 15.5l-1.1-2.9L27 11.5l2.9-1.1z"/>':sun(20,20,7.8,11.6,15.8,all),half=n=>n?moon(27.5,11.5,.88):sun(27,12.5,5.6,8.2,11.2,[225,270,315,0,45]);
  const flake=(x,y,r)=>[90,30,150].map(d=>{const a=d*Math.PI/180,c=(Math.cos(a)*r).toFixed(1),s=(Math.sin(a)*r).toFixed(1);return`M${(x- -c).toFixed(1)} ${(y- -s).toFixed(1)}L${(x-c).toFixed(1)} ${(y-s).toFixed(1)}`}).join(''),fl=L=>`<path class="fl" d="${L.map(q=>flake(...q)).join('')}"/>`,dr=(L,h=5)=>`<path class="dr" d="${L.map(([x,y])=>`M${x} ${y}l-${(h*.42).toFixed(1)} ${h}`).join('')}"/>`;
  const C1=cl(3.5,5.5,1,'c1'),up=cl(3.5,2,.98,'c1'),P={
    sun:big,part:n=>half(n)+cl(2,12,.94,'c1'),cloud:()=>cl(14.5,4.5,.72,'c2')+cl(2,11,.98,'c1'),
    fog:()=>cl(4.5,1,.92,'c1')+'<path class="fo" d="M7 27h26M11 32h22M7 37h18"/>',
    driz:()=>up+dr([[12.5,28.5],[21,28.5],[29,28.5]],3.2)+dr([[17,34],[25.5,34]],3.2),rain:()=>up+dr([[13,27.5],[21.5,27.5],[30,27.5]],9),
    ice:()=>up+dr([[12.5,27.5],[29,27.5]],8)+fl([[20,32,4]]),snow:()=>up+fl([[11,30,3.3],[20.5,34,3.3],[30,30,3.3]]),
    heavy:()=>cl(3.5,.5,.98,'c3')+fl([[9,27.5,3.5],[20,27.5,3.5],[31,27.5,3.5],[14.5,35.5,3.5],[25.5,35.5,3.5]]),
    srain:n=>half(n)+cl(2,8.5,.86,'c1')+dr([[11,31],[18.5,31],[26,31]],6),ssnow:n=>half(n)+cl(2,7.5,.86,'c1')+fl([[9.5,32.5,3.2],[18.5,35,3.2],[27.5,32.5,3.2]]),
    bolt:()=>cl(3.5,1,.98,'c3')+'<path class="bo" d="M22.5 20.5l-8 10.2h5.3L17 38.5l10-11.2h-5.6l3.7-6.8z"/>',
    bliz:()=>'<path class="fo" d="M4.5 12.5h17a4.3 4.3 0 1 0-4.3-4.3M4.5 20h26a4.3 4.3 0 1 0-4.3-4.3"/>'+fl([[9,29.5,4],[20.5,34.5,4],[31,28.5,4]])};
  return(k,n)=>`<svg class="wp" viewBox="0 0 40 40" aria-hidden="true">${(P[k]||P.cloud)(n)}</svg>`;
})();
const WXK=k=>k<2?'sun':k<3?'part':k<4?'cloud':k<50?'fog':k<60?'driz':k===66||k===67?'ice':k<70?'rain':k===75?'heavy':k<80?'snow':k<83?'srain':k<90?'ssnow':'bolt';
const WXJ={晴:'sun',曇:'cloud',雨:'rain',雪:'snow',吹雪:'bliz',霧:'fog'}; // 日報の天気の絵
$('iwx').innerHTML=`<button data-f>予報</button>${NP.WX.map(t=>`<button aria-pressed="false">${WPIC(WXJ[t])}<span>${t}</span></button>`).join('')}`;
$('iwx').onclick=e=>{const q0=e.target.closest('button'),t=q0?.textContent;if(!t||!shift)return;unlock();if('f'in q0.dataset){wxSheet();return}const f=shift.f??={},q=new Set(f.wx);if(!q.delete(t))q.add(t);f.wx=NP.WX.filter(t=>q.has(t));saveShift();idleHud()};
$('ibar').addEventListener('pointerdown',()=>{if(shift?.idle&&!idleLeft())shift.idle.ok=true});
$('ihome').onclick=()=>homeSheet();$('igar').onclick=$('ished').onclick=()=>{unlock();shedSheet()};$('irec').onclick=()=>endRec();$('inip').onclick=()=>editReport(summary());$('idemo').onclick=endDemo;$('itime').onclick=()=>timeSheet();$('icar').onclick=$('scar').onclick=()=>carSheet();$('imeter').onclick=()=>meterForm('h');$('itask').onclick=()=>{tab='task';menu()};$('iduty').onclick=()=>dutySheet(false,true);$('ireq').onclick=()=>reqForm(null,true);$('idue').onclick=()=>{tab='mach';menu()};$('smach').onclick=()=>{if(askHud()){setupSheet();return}tab='mach';menu()};
setInterval(()=>{
  const i=shift?.idle,end=i&&i.t+i.d*6e4;
  if(i&&!idleLeft()&&i.k==='start'&&set.auto&&inow()-end<108e5){bell=Date.now();ring();toWork(end)} // 3時間より長くたってから開いたときは、ひとりでには始めない
  else if(i&&!i.ok&&!idleLeft()){
    if(!i.rang){i.rang=Date.now();saveShift();if($('ibar').hidden||!$('sheet').hidden)toast(i.k==='start'?`始業のアイドル ${i.d}分がたちました`:`${i.d}分たちました。エンジンを止めてください`)}
    if(Date.now()-i.rang<9e4&&Date.now()-rung>8000)ring();
  }
  if(bell&&(Date.now()-bell>9e4||gps?.v>1))bell=0;if(bell&&Date.now()-rung>8000)ring();
  if(!$('ibar').hidden||big)idleHud();if(!$('sheet').hidden)sheetTime();
},250);
function sheetTime(){ // 入力している間も、アイドルの残りが見えるようにする
  const e=$('stime'),on=!!shift?.idle;if(e.hidden===on)e.hidden=!on;if(!on)return;const s=Math.ceil(idleLeft()/1000),t=s?`残り ${Math.floor(s/60)}:${pad(s%60)}`:`${shift.idle.d}分たちました`;if(e.textContent!==t)e.textContent=t;e.classList.toggle('done',!s)}

const numIn=(id,label,v,u)=>`<label for="${id}">${label}</label><div class="num"><input type="text" inputmode="decimal" autocomplete="off" id="${id}" maxlength="9" placeholder=" " value="${v}"><span>${u}</span></div>`;
function meterForm(k){ // k h:今のアワメーター　g,o:整備したときのアワメーター
  const h=est(),was=tab,back=()=>{if(was==='mach'&&from){tab='mach';menu(true)}else closeSheet()},from=!$('tabs').hidden&&!$('sheet').hidden,first=k!=='h'&&mach[k]==null,last=old()?`${sd(readAt(mach))} の ${h1(mach.h)} h`:'';
  sheet((k==='h'?'アワメーター':MK[k])+(mach.name?`　${mach.name}`:''),numIn('mv',k==='h'?'今の値':`${MK[k]}をしたときのアワメーター`,h==null||first||last?'':r1(h).toFixed(1),'h')+
    `<p id="minfo">${k==='h'?(h==null?'メーターの数字を入れてください。次からは、エンジンの稼働時間を足した推定値を出します。':last?`最後の記録は ${last} です。メーターを見て、今の値を入れてください。`:'推定値を入れてあります。メーターを見て、違えば直してください。'):first?'前回の整備のときの値を入れると、次の時期を計算します。':'今日した整備なら、そのまま記録してください。日報にも残ります。'}</p><button class="pri wide" data-a="ok">記録する</button>`,{short:true});
  let sure=null;
  act=(a,_,b)=>{const v=num($('mv').value),say=t=>{$('minfo').textContent=t;$('minfo').className='err'};
    if(v==null){say('数字で入れてください。例：3482.5');return}
    if(k==='h'){if(h!=null&&(v<mach.h-.05||v>h+Math.max(24,(inow()-readAt(mach))/36e5))&&sure!==v){sure=v;say(`${v<mach.h?'前回の記録':'推定値'} ${h1(v<mach.h?mach.h:h)} h と大きく違います。合っていれば、もう一度押してください。`);return}
      const n=inow();mach.h=v;mach.at=mach.rd=n;
      if(shift&&legs(mach.id).length){const u=useOf(mach.id),first=shift.idle?.k==='start'&&legs(mach.id).length===1;if(first||u.m0==null)u.m0=first?v:Math.max(0,r1(v-runMs(legs(mach.id),0,n)/36e5));u.typed=true;saveShift()}saveMach();back();return}
    if(h!=null&&v>h+.15){say(last?`最後に入れたアワメーター（${last}）より大きい値です。先に、今のアワメーターを入れてください。`:`今のアワメーター ${h1(h)} h より大きい値です。`);return}
    const o=mach[k],e={k,h:v,t:Date.now(),now:h!=null&&h-v<=1};mach[k]=v;mach.log=[e,...mach.log].slice(0,60);if(shift?.ack)delete shift.ack[k];saveMach();back();
    toast(`${MK[k]}を記録しました`,()=>{mach[k]=o;mach.log=mach.log.filter(x=>x!==e);saveMach();if(!$('sheet').hidden&&tab==='mach'&&!$('tabs').hidden)menu(true)})};
}
/* スタンドの場所。追加データの目印（「○○スタンド」の名前が合うもの）を使う。目印がなければ、前にそこで給油したときの場所（x,y）を使う。どちらも端末の中だけにある */
const stn=s=>s.normalize('NFKC').replace(/\s+/g,'').replace(/スタンド$/,''),stMark=q=>plus?.m?.find(m=>/スタンド$/.test(m.t)&&stn(m.t)===stn(q.n)),stAt=q=>(m=>m?[m.x,m.y]:q.x==null?null:[q.x,q.y])(stMark(q)),
  hereNow=()=>shift&&!shift.demo&&gps&&gps.acc<=50&&Date.now()-gps.t<6e4?gps:null,standList=()=>stands().map(({n,p,ad})=>({n,p,ad}));
function stNear(r=80){ // 今いる所から、いちばん近いスタンド。r m より遠ければ null
  const f=hereNow();if(!f)return null;let b=null,bd=r;for(const q of stands()){const a=stAt(q),d=a?Math.hypot(a[0]-f.x,a[1]-f.y):1e9;if(d<=bd){bd=d;b=q}}return b}
function stLearn(n,by){ // 給油を記録したときに、目印のないスタンドの場所を覚える。走りながらや、ほかのスタンドの目印の近くで入れたときは、そこで給油したとは言えないので覚えない　by:先に選んであったスタンド
  const f=hereNow(),S=stands(),q=S.find(q=>q.n===n);if(!f||!q||f.v>1.5)return;const far=o=>Math.hypot(o.x-f.x,o.y-f.y);
  let T=by&&by!==n?S.map(o=>{if(o.n!==by||stMark(o)||o.x==null)return o;const{x,y,...r}=o;return r}):S; // 先に選んだ所が違っていたら、その場所は忘れる
  if(!stMark(q)&&(q.x==null||far(q)>60)&&!S.some(o=>o!==q&&(m=>m&&far(m)<=80)(stMark(o))))T=T.map(o=>o.n===n?{...o,x:Math.round(f.x),y:Math.round(f.y)}:o);
  if(T.some((o,i)=>o!==S[i])){set.stands=T;saveKV('set',set)}}
let fuelAt=null; // 給油の画面を開いたあとに測位が届いたとき、近くのスタンドを選ぶ
/* 給油。スタンドを登録してあれば、どこで入れたかも選ぶ */
const fuelRows=(L,all)=>`<ul class="list">${L.map(f=>`<li class="fld"><span>${f.t?hm(f.t)+'　':''}${fText(f)}<small>${f.p?esc(f.p):stands().length?'<b class="lv2">スタンドを選んでいません</b>':''}</small></span><button data-a="fe" data-v="${all.indexOf(f)}">直す</button></li>`).join('')}</ul>`;
function fuelForm(o){ // o.L:記録の一覧　o.v,o.name:車両　o.e:直す記録（なければ追加）　o.t:追加する記録の時刻　o.rows:下に並べる記録　o.save:保存　o.edit:並べた記録を直す　o.done:終えたあと　o.list:一覧の画面　o.near:近くのスタンドを先に選ぶ
  const e=o.e,S=stands(),q0=o.near&&!e?stNear():null;let p=e?.p||q0?.n||'',by=q0?.n||'';const near=q=>q?stMark(q)?'今いる場所に近いスタンドを選んであります。':'前にここで給油したスタンドを選んであります。':'';
  sheet((e?'給油の記録を直す':'給油')+(o.name?`　${o.name}`:''),`${S.length?`<div class="stands" role="radiogroup" aria-label="スタンド">${S.map(q=>`<button role="radio" aria-checked="${q.n===p}" data-a="st" data-v="${esc(q.n)}"><b>${esc(q.n)}</b>${q.p&&q.p!==q.n?`<small>${esc(q.p)}</small>`:''}</button>`).join('')}</div><p id="fnear"${q0?'':' hidden'}>${near(q0)}</p>`:''}${numIn('fv','給油量',e?.l||'','L')}<div id="fad" hidden>${numIn('fa','アドブルー',e?.a||'','L')}</div><p id="minfo"></p><button class="pri wide" data-a="ok">記録する</button>${e?'<button class="danger wide" data-a="del">この記録を消す</button>':''}${S.length?'':'<button class="link wide" data-a="reg">スタンドを登録して、選べるようにする</button>'}${o.rows?.length?`<h3>今日の給油</h3>${fuelRows(o.rows,o.L)}`:''}`,{short:true});
  const see=()=>{$('fad').hidden=!(e?.a||S.find(q=>q.n===p)?.ad)},put=v=>{p=v;for(const q of $('sbody').querySelectorAll('.stands button'))q.setAttribute('aria-checked',q.dataset.v===v);see()},fv=$('fv');see();
  fuelAt=o.near&&!e&&S.length&&!p?()=>{if($('sheet').hidden||$('fv')!==fv||p){fuelAt=null;return}const q=stNear();if(q){by=q.n;put(q.n);$('fnear').textContent=near(q);$('fnear').hidden=false;fuelAt=null}}:null;
  act=(a,v,b)=>{
    if(a==='st'){put(v);$('fnear').hidden=true;if(!$('fv').value)$('fv').focus();return} // 選んだら、そのまま数字を打てるようにする
    if(a==='fe'){o.edit(o.L[v]);return}if(a==='reg'){standSheet();return}
    const was=structuredClone(o.L),st0=set.stands,end=m=>{o.save();o.done();const at=$('shead').textContent;toast(m,()=>{o.L.splice(0,o.L.length,...was);if(set.stands!==st0){set.stands=st0;saveKV('set',set)}o.save();if(!$('sheet').hidden&&$('shead').textContent===at)o.list()})};
    if(a==='del'){o.L.splice(o.L.indexOf(e),1);end('給油の記録を消しました');return}
    const[l,ad]=['fv','fa'].map(i=>{const t=$(i).value.trim();return $('fad').hidden&&i==='fa'||!t?0:num(t)});
    if(S.length&&!p){sayTo('スタンドを選んでください。');return}if(l==null||ad==null||!(l||ad)){sayTo('給油した量を数字で入れてください。例：180');return}
    const q=e||{t:o.t,v:o.v};q.l=l;if(p)q.p=p;if(ad)q.a=ad;else delete q.a;if(!e){o.L.push(q);if(o.near&&p)stLearn(p,by)}
    end(e?'給油の記録を直しました':`給油 ${fText(q)}${p?`（${p}）`:''}を記録しました`)};
}
function fuelSheet(e){ // 作業中の画面とアイドルの画面から
  const L=shift.fuel;fuelForm({L,v:mach.id,name:mach.name,e,near:true,t:Math.round(inow()),rows:e?[]:fuelOf(mach.id),save(){saveShift();idleHud()},edit:fuelSheet,done:e?()=>fuelSheet():closeSheet,list:()=>fuelSheet()});
}
$('fuelbtn').onclick=$('ifuel').onclick=()=>{unlock();fuelSheet()};
function standSheet(){ // スタンドの一覧
  const S=stands();
  sheet('スタンド',`${S.length?`<ul class="list">${S.map((q,i)=>`<li><button class="row" data-a="e" data-v="${i}"><span>${esc(q.n)}<br><small>${[q.p,q.ad&&'アドブルーあり'].filter(Boolean).map(esc).join('　')}</small></span><small>直す</small></button></li>`).join('')}</ul><p>日報の用紙には、この順に左から${NP.COLS}か所まで並びます。</p>`:'<p>登録すると、給油のときに場所を選べて、日報の用紙にも入ります。名前は、この'+TEL+'の中だけに保存されます。</p>'}${S.length?`<p>スタンドの近くで「給油」を押すと、そのスタンドが先に選ばれます。${(L=>L.length?`${L.map(q=>esc(q.n)).join('、')}は、次にそこで給油したときに場所を覚えます。`:'')(S.filter(q=>!stAt(q)))}</p>`:''}<div class="two"><button data-a="add">1か所ずつ追加</button><button data-a="paste">まとめて貼り付け</button></div>`,{});
  act=(a,i)=>a==='paste'?pasteSheet():standForm(S[i]);
}
function standForm(q){ // q:直すスタンド　なし:追加
  let ad=!!q?.ad;
  sheet(q?'スタンドを直す':'スタンドを追加',`<label for="sna">名前</label><input type="text" id="sna" maxlength="12" autocomplete="off" value="${esc(q?.n||'')}" placeholder="例：第1車庫"><label for="spl">場所</label><input type="text" id="spl" maxlength="16" autocomplete="off" value="${esc(q?.p||'')}" placeholder="なくても登録できます"><div class="fld"><span>アドブルーもある</span><button class="sw" role="switch" data-a="ad" aria-checked="${ad}" aria-label="アドブルーもある"></button></div><p id="minfo"></p><button class="pri wide" data-a="ok">保存</button>${q?'<button class="danger wide" data-a="del">このスタンドを消す</button>':''}`,{short:true});
  act=(a,_,b)=>{if(a==='ad'){ad=!ad;b.setAttribute('aria-checked',ad);return}
    const was=stands(),keep=L=>{set.stands=L;saveKV('set',set);standSheet()};
    if(a==='del'){keep(was.filter(x=>x!==q));toast('スタンドを消しました',()=>{keep(was)});return}
    const n=$('sna').value.normalize('NFKC').trim(),x={...q,n,p:$('spl').value.trim(),ad};if(!n){sayTo('名前を入れてください。');return}if(was.some(o=>o!==q&&o.n===n)){sayTo(`${n}はもう登録されています。`);return}
    if(q)for(const f of shift?.fuel||[])if(f.p===q.n)f.p=n;if(shift)saveShift();keep(q?was.map(o=>o===q?x:o):[...was,x])};
}
/* 始動と停止の時刻を直す */
const hhmm=t=>{const d=new Date(t);return pad(d.getHours())+':'+pad(d.getMinutes())};
const timeRows=()=>shift.eng.map((e,i)=>`<div class="times">${fleet.length>1?`<label class="tcar">車両<select data-car="${i}">${fleet.map(m=>`<option value="${m.id}"${m.id===e.v?' selected':''}>${esc(cn(m))}</option>`).join('')}</select></label>`:''}<label>始動<input type="time" data-e="${i}" data-k="on" value="${hhmm(e.on)}"></label>${e.off?`<label>停止<input type="time" data-e="${i}" data-k="off" value="${hhmm(e.off)}"></label>`:'<span>稼働中</span>'}</div>`).join('');
function readTimes(){ // 直した時刻を、元の時刻にいちばん近い日のものとして読む。問題があれば文章を返す
  const N=shift.eng.map(e=>({...e}));
  for(const q of $('sbody').querySelectorAll('input[type=time]')){const e=N[q.dataset.e],o=e[q.dataset.k];if(!q.value)return'時刻が空のところがあります。';if(q.value===hhmm(o))continue;
    const[H,m]=q.value.split(':'),c=[-1,0,1].map(d=>{const x=new Date(o);x.setDate(x.getDate()+d);return x.setHours(+H,+m,0,0)});e[q.dataset.k]=c.reduce((a,b)=>Math.abs(b-o)<Math.abs(a-o)?b:a)}
  let p=0;for(const e of N){if(e.on<p||(e.off&&e.off<e.on))return'始動と停止の順番が合いません。時刻を確かめてください。';p=e.off||e.on}
  if(p>inow()+6e4&&!shift.demo)return'今より先の時刻は入れられません。';
  N.forEach((e,i)=>{const o=shift.eng[i];for(const x of[shift.idle,...shift.idles])if(x&&x.t===o.on){x.t=e.on;if(x.to&&x.to<x.t)x.to=x.t}
    for(const x of shift.idles)if(x.to===o.off){x.to=e.off;if(x.t>x.to)x.t=x.to}});
  shift.eng=N;shift.start=N[0].on;if(shift.we&&eng().off&&shift.we>eng().off)shift.we=eng().off;saveShift();return'';
}
const bindCars=again=>{for(const q of $('sbody').querySelectorAll('[data-car]'))q.onchange=()=>{readTimes();assign(+q.dataset.car,q.value);again()}};
function timeSheet(){
  sheet('エンジンの時刻',timeRows()+'<p id="minfo">押し忘れたときは、実際の時刻に直してください。</p><button class="pri wide" data-a="ok">この時刻にする</button>',{short:true});bindCars(timeSheet);
  act=()=>{const e=readTimes();if(e){$('minfo').textContent=e;$('minfo').className='err';return}closeSheet();layout()};
}
/* 停止時のアワメーターと給油量。車両ごとに聞く */
const carFields=L=>L.map((u,i)=>{const m=car(u.v),o=old(m)&&u.m1==null,h=o?null:u.m1??est(m),F=fuelOf(u.v);
  return(L.length>1?`<h3>${esc(cn(m))}</h3>`:'')+numIn('mv'+i,'停止時のアワメーター',h==null?'':r1(h).toFixed(1),'h')+(o?`<p>最後の記録は ${sd(readAt(m))} の ${h1(u.m0??m.h)} h です。メーターを見て、今の値を入れてください。</p>`:h==null||u.m1!=null?'':'<p>推定値を入れてあります。メーターを見て、違えば直してください。</p>')+
    numIn('fv'+i,F.length?`追加の給油量（記録済み ${F.map(fText).join('、')}）`:'給油量','','L')+(stands().length?`<div class="fpl"><label for="fp${i}">給油したスタンド</label><select id="fp${i}"><option value="">選んでください</option>${stands().map(q=>`<option>${esc(q.n)}</option>`).join('')}</select></div>`:'')}).join('');
function readCars(L,say,sure){ // 問題がなければ、記録する関数を返す
  const P=[];
  for(const[i,u]of L.entries()){
    const m=car(u.v),pre=L.length>1?cn(m)+'：':'',ms=$('mv'+i).value.trim(),fs=$('fv'+i)?.value.trim(),v=ms?num(ms):null,f=fs?num(fs):null,w=runMs(legs(u.v))/36e5,off=legs(u.v).at(-1).off;
    if(ms&&v==null){say(pre+'アワメーターは数字で入れてください。例：3489.1');return null}if(fs&&f==null){say(pre+'給油量は数字で入れてください。例：180');return null}const fp=$('fp'+i)?.value||'';if(f&&$('fp'+i)&&!fp){say(pre+'スタンドを選んでください。');return null}
    if(v!=null&&u.m0!=null){if(v<u.m0-.05){say(`${pre}始動時の ${h1(u.m0)} h より小さい値です。`);return null}
      if(!u.typed&&v-u.m0-w>1){if(sure[u.v]!==ms){sure[u.v]=ms;say(`${pre}前回の記録（${sd(u.was.rd??u.was.at)} の ${h1(u.m0)} h）から、今日の稼働より ${h1(v-u.m0-w)} h 多く進んでいます。ほかの人が乗った分なら、もう一度押してください。始動時の値は、今日の稼働時間から計算します。`);return null}}
      else if(Math.abs(v-u.m0-w)>1&&sure[u.v]!==ms){sure[u.v]=ms;say(`${pre}エンジンの稼働は ${h1(w)} h ですが、アワメーターは ${h1(v-u.m0)} h 進んでいます。合っていれば、もう一度押してください。`);return null}}
    P.push(()=>{if(f)shift.fuel.push({l:f,t:off,v:u.v,...(fp?{p:fp}:{})});if(v!=null){if(u.m0!=null&&!u.typed&&v-u.m0-w>1)u.m0=r1(v-w);u.m1=v;m.h=v;m.at=m.rd=off}else if(m.h!=null){m.h=est(m);m.at=off}});
  }
  return()=>P.forEach(f=>f());
}
const sayTo=t=>{$('minfo').textContent=t;$('minfo').className='err'};
function closeForm(){ // 日報の前に、その日のエンジンの記録を確かめる
  const L=used();
  sheet('今日のエンジン',timeRows()+carFields(L)+`<label for="memo">メモ（雪質、積雪、申し送りなど）</label><textarea id="memo" maxlength="1000">${esc(shift.memo)}</textarea><p id="minfo"></p><button class="pri wide" data-a="ok">日報を作る</button><button class="wide" data-a="fin">日報はあとにして終了する<small>スタートに戻ります</small></button>`,{});
  $('memo').oninput=e=>{shift.memo=e.target.value;saveShift()};bindCars(closeForm);const sure={};
  act=a=>{const e=readTimes();if(e){sayTo(e);return}const f=readCars(L,sayTo,sure);if(f){f();finish(a!=='fin')}};
}
function endForm(){ // 終了。今日の記録を残して、はじめの画面に戻る。日報は、あとで「記録」から書ける
  const n=used().length,L=used().filter(u=>u.m1==null),sure={},F=L.map((u,i)=>{const m=car(u.v),h=est(m),seen=m.rd>=legs(u.v).at(-1).off; // seen:止めたあとに読んだ値を、もう入れてある
    return numIn('mv'+i,`${n>1?esc(cn(m))+'の、':''}停止時のアワメーター`,seen?r1(m.h).toFixed(1):'','h')+(seen?'':`<p>${h==null?'':`稼働時間からの推定では ${h1(h)} h です。`}空のままでも終われます。</p>`)}).join('');
  sheet('終了',`<p>今日の記録を残して、スタートに戻ります。日報は、あとで「記録」から書いて、印刷できます。</p>${F}<p id="minfo"></p><button class="pri wide" data-a="ok">終了してスタートに戻る</button><button class="wide" data-a="rep">日報に進む</button>`,{short:true});
  act=a=>{if(a==='rep'){closeForm();return}const f=readCars(L,sayTo,sure);if(f){f();finish(false)}};
}

/* 機種と諸元 */
const GR=window.GROOMERS,grOf=id=>GR.find(q=>q.id===id)||null,modelOf=m=>grOf(m.mo),gwid=(m=mach)=>m.w??set.w;
const MK2={pb:['ピステンブーリー','ピステンブーリー'],oh:['大原','大原鉄工所']},gname=(q,w)=>`${MK2[q.mk][0]} ${q.n}${q.w&&w?'　ウインチ付き':''}`;
const setWid=(m,v)=>{m.w=clamp(Math.round((gwid(m)+.1*v)*10)/10,2,8);closeChunk();saveMach()};
function setModel(m,id,w){ // 機種を決めると、圧雪の幅もその機種のティラーに合わせる
  const q=grOf(id),was=m.mo;m.mo=q?id:'';m.ww=!!(q?.w&&w);if(was!==m.mo)m.mn='';if(q?.til&&was!==id){m.w=Math.round(q.til[0]/100)/10;closeChunk()}dirty=true;
}
const mLabel=m=>m.mn||(modelOf(m)?gname(modelOf(m),m.ww):'');
function guess(s,y){ // 「PB400W」「DF430」のような書き方と年式から、機種とウインチの有無を決める。世代は年式からの推定
  const t=norm(s).replace(/[\s\-‐−]/g,'').replace(/^\(.*?\)/,''),b=/^(?:pb|ピステン(?:ブーリー)?)(300|400|600)(.*)$/.exec(t),d=/^(df\d{3}|sm31|キャリバー)/.exec(t);
  if(!b){const id=d&&(d[1]==='キャリバー'?'cal':d[1]);return grOf(id)?{id,ww:false}:null}
  const k=/^[a-z]*/.exec(b[2])[0],polar=/^(polar|ポーラ)/.test(b[2]),park=!polar&&k.includes('p'),ww=!polar&&k.includes('w')||/w$/.test(k);
  const id=b[1]==='300'?(polar?'pb300p':'pb300'):b[1]==='400'?(y&&y<2015?'pb400a':(park?['pb400p','pb400q']:['pb400f','pb400n'])[y>=2023?1:0]):/^e\+/.test(b[2])?'pb600e':polar?(y>=2020?'pb600pn':'pb600ps'):y&&y<2013?'pb600a':y>=2020?'pb600n':'pb600s';
  return{id,ww};
}
const mm=v=>(v/1000).toFixed(2)+' m',kg=v=>v.toLocaleString('ja-JP')+' kg';
const SPEC=[ // [項目, 補足, 値, 載っていないときに知らせるか]
  ['エンジン','',q=>q.eng,1],['最高出力','',q=>q.pt||q.kw&&`${q.kw} kW（${q.ps}馬力）${q.kn?`。${q.kn}`:''}`,1],['最大トルク','',q=>q.tq],
  ['全長','ブレードとティラー付き',q=>q.len&&mm(q.len),1],['全幅','履帯の外側',q=>q.trk&&mm(q.trk),1],['車体の幅','履帯なし',q=>q.body&&mm(q.body)],
  ['ブレードの幅','',q=>q.bl&&(q.bl[1]?`${mm(q.bl[0])}。両端をたたむと ${mm(q.bl[1])}`:mm(q.bl[0])),1],['ティラーの幅','後ろの圧雪装置',q=>q.til&&mm(q.til[0])+(q.til[1]?`。横のフラップを開くと ${mm(q.til[1])}`:''),1],
  ['全高','',(q,i)=>q.ht?.[i]&&mm(q.ht[i]),1],['最低地上高','',q=>q.clr&&q.clr/10+' cm'],
  ['車両重量','',(q,i)=>q.wt?.[i]?kg(q.wt[i])+' から（履帯付き）':q.bare?.[i]&&kg(q.bare[i])+'（履帯なし）',1],['作業時の重量','履帯、ブレード、ティラー付き',(q,i)=>q.ow?.[i]&&kg(q.ow[i])+' から'],
  ['最大総重量','',(q,i)=>q.gw?.[i]&&kg(q.gw[i]),1],['荷台の積載量',i=>i?'ウインチを外したとき':'',(q,i)=>q.pl?.[i]&&kg(q.pl[i])],['荷台の広さ','長さ × 幅',q=>q.plat&&q.plat.map(mm).join(' × ')],
  ['最高速度','',(q,i)=>q.sp?.[i]&&`${q.sp[i]} km/h${i&&q.wsp?`。ウインチ作業中は ${q.wsp} km/h`:''}`,1],
  ['燃料タンク','',q=>q.tank&&`${q.tank} L${q.tk2?`。追加タンク ${q.tk2} L はオプション`:''}`,1],['燃料の消費','',q=>q.fc&&`1時間に ${q.fc} L から`],['AdBlue','',q=>q.ad&&q.ad+' L'],
  ['ウインチの力','',(q,i)=>i&&q.win?.f,2],['ロープ','',(q,i)=>i&&q.win&&`${q.win.r}。切れる荷重は ${q.win.b} kN`],['ウインチの重さ','ロープと台を含む',(q,i)=>i&&q.win?.m]];
function specSheet(m,q=modelOf(m),w=m.ww,keep){ // 諸元を見る。m の機種でなければ、この車両の機種にもできる
  const mine=m.mo===q.id,i=q.w&&w?1:0,R=SPEC.map(([n,s,f,k])=>({n,s:s.call?s(i):s,v:f(q,i),k})),no=R.filter(o=>!o.v&&(o.k===1||o.k===2&&i)).map(o=>o.n),link=(t,u)=>`<li><a href="${u}" target="_blank" rel="noopener">${t}</a></li>`,L=(q.len||9000)/1000,W=q.trk?q.trk/1000:0;
  sheet(gname(q),`${q.pic?`<svg class="fig" viewBox="-.2 0 10.8 8" role="img" aria-label="${esc(gname(q,w))}を真上から見た絵"><image href="groomer-${q.pic}${i?'w':''}.webp" width="7" height="10" transform="translate(.8 7) rotate(-90)"/>
    ${q.len?`<path d="M${5.8-L/2} 7.15v.3M${5.8+L/2} 7.15v.3M${5.8-L/2} 7.3h${L}"/><text x="5.8" y="7.85">全長 ${mm(q.len)}</text>`:''}${W?`<path d="M.35 ${3.5-W/2}h.3M.35 ${3.5+W/2}h.3M.5 ${3.5-W/2}v${W}"/><text transform="translate(.28 3.5) rotate(-90)">全幅 ${mm(q.trk)}</text>`:''}</svg>`:''}
  ${q.w?`<div class="seg"><button data-a="w" data-v="" aria-pressed="${!i}">ウインチなし</button><button data-a="w" data-v="1" aria-pressed="${!!i}">ウインチ付き</button></div>`:''}
  ${mine?'':`<button class="pri wide" data-a="use">${esc(cn(m))}の機種にする</button>`}
  <dl class="spec">${R.filter(o=>o.v).map(o=>`<div><dt>${o.n}${o.s?`<small>${o.s}</small>`:''}</dt><dd>${o.v}</dd></div>`).join('')}</dl>
  ${no.length&&R.some(o=>o.v)?`<p>公式の資料に載っていなかった項目：${no.join('、')}</p>`:''}${q.note?`<p>${q.note}</p>`:''}
  ${q.x?`<h3>公式ではない情報</h3><ul class="src">${q.x.map(a=>link(...a)).join('')}</ul>`:''}
  ${mine?`<div class="fld"><span>圧雪の幅<small>${q.til?'ティラーの幅に合わせてあります':'地図で塗る幅です'}</small></span>${stepper('wid',gwid(m).toFixed(1),'m')}</div><label for="smemo">${esc(cn(m))}のメモ</label><textarea id="smemo" maxlength="500" placeholder="例：銘板の値、履帯の種類、買った年">${esc(m.memo)}</textarea>`:''}
  ${q.src.length?`<h3>出典</h3><ul class="src">${q.src.map(a=>link(...a)).join('')}</ul><p>年式や注文した装備で変わります。実際の車両の銘板と取扱説明書を優先してください。</p>`:''}
  <button class="wide" data-a="list">ほかの機種の諸元</button>`,{keep});
  if($('smemo'))$('smemo').oninput=e=>{m.memo=e.target.value;saveFleet()};
  act=(a,v)=>{if(a==='w'){if(mine){m.ww=!!v;saveMach();dirty=true}specSheet(m,q,!!v,true)}if(a==='wid'){setWid(m,+v);specSheet(m,q,w,true)}if(a==='list')specList(m);
    if(a==='use'){setModel(m,q.id,w);saveMach();specSheet(m);toast(`${cn(m)}の機種を登録しました`)}};
}
function specList(m){
  sheet('雪上車の諸元',Object.entries(MK2).map(([k,[,n]])=>`<h3>${n}</h3><ul class="list">${GR.filter(q=>q.mk===k).map(q=>`<li><button class="row" data-a="s" data-v="${q.id}"><span>${q.n}${q.id===m.mo?`<em class="tag">${esc(cn(m))}</em>`:''}<br><small>${q.s}</small></span></button></li>`).join('')}</ul>`).join(''),{});
  act=(a,v)=>specSheet(m,grOf(v),v===m.mo?m.ww:false);
}

/* 乗る車両を選ぶ */
const noText=m=>{const w=whoIs(m).map(r=>r.name).join('、');return!m.no?'':w?`担当 ${esc(w)}（無線 ${esc(m.no)}）`:`担当の人の無線 ${esc(m.no)}`}; // その車両を、いつも担当している人
function carSheet(){
  if(fleet.length===1&&!mach.name){carForm(mach);return}
  sheet('乗る車両',`${running()?`<p>選ぶと、${hm(eng().on)} の始動からの記録が、その車両のものになります。</p>`:''}<ul class="list pick">${carOrder().map(m=>{const D=dues(1,m);
    return`<li><button class="row" role="radio" aria-checked="${m===mach}" data-a="pick" data-v="${fleet.indexOf(m)}"><span>${esc(cn(m))}${m.id===home?'<em class="tag">担当</em>':''}<br><small>${mLabel(m)?esc(mLabel(m))+'　':''}${hText(m)}${D.map(d=>`　<b class="lv${d.lv}">${MK[d.k]} ${d.t}</b>`).join('')}${m.no?`<br>${noText(m)}`:''}</small></span><i><svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg></i></button></li>`}).join('')}</ul><div class="two"><button data-a="add">1台ずつ追加</button><button data-a="paste">まとめて貼り付け</button></div>`,{});
  act=(a,i)=>{if(a==='add')carForm();if(a==='paste')pasteSheet();if(a==='pick')pickCar(fleet[i])};
}
/* 車両ごとのアワメーターと無線番号の一覧 */
let fg=null; // 絞り込んでいる班
const carTeam=m=>whoIs(m)[0]?.g||'',lastFix=m=>{const D=dues(1,m),h=v=>h1(v)+' h';return(m.g==null&&m.o==null?'':`<small>${m.g===m.o?`前回の整備 ${h(m.o)}`:[m.o!=null&&`オイル ${h(m.o)}`,m.g!=null&&`グリス ${h(m.g)}`].filter(Boolean).join('　')}</small>`)+D.map(d=>`<small class="lv${d.lv}">${MK[d.k]} ${d.t}</small>`).join('')};
function fleetView(keep){
  const T=[...new Set(fleet.map(carTeam))].sort(byTeam);if(fg!=null&&!T.includes(fg))fg=null;
  const sec=g=>{const L=carOrder().filter(m=>carTeam(m)===g);return`<section><h3>${esc(g||'班の登録なし')}<small>${L.length}台</small></h3><ul>${L.map(m=>`<li><button class="row car" data-a="car" data-v="${fleet.indexOf(m)}"><span>${esc(cn(m))}${m.id===home?'<em class="tag">担当</em>':''}<small>${esc([mLabel(m)!==m.name&&mLabel(m),m.yr&&m.yr+'年式'].filter(Boolean).join('　')||(mLabel(m)?'':'機種の登録なし'))}</small>${whoIs(m).length?`<small>${esc(whoIs(m).map(r=>r.name).join('、'))}</small>`:''}${lastFix(m)}</span><b>${est(m)==null?'–':h1(est(m))}<small>${est(m)==null?'未登録':sd(readAt(m))+(m.at>readAt(m)||legs(m.id).length?' から推定':' の値')}</small></b><b>${esc(m.no||'–')}</b></button></li>`).join('')}</ul></section>`};
  sheet('車両の一覧',`${shift?.demo?'<p class="err">見本です。実際の名前や番号ではありません。</p>':''}${T.length>1?`<div class="chips">${[null,...T].map((g,i)=>`<button data-a="team" data-v="${i}" aria-pressed="${fg===g}">${g==null?'すべて':esc(g||'登録なし')}</button>`).join('')}</div>`:''}<div class="row car hd"><span>車両</span><span>アワメーター</span><span>無線</span></div><div id="rlist" class="one">${T.filter(g=>fg==null||g===fg).map(sec).join('')}</div><div class="two"><button data-a="add">1台ずつ追加</button><button data-a="paste">まとめて貼り付け</button></div>`,{keep});
  act=(a,v)=>{if(a==='team'){fg=[null,...T][v];fleetView()}if(a==='car')carForm(fleet[v],fleetView);if(a==='add')carForm();if(a==='paste')pasteSheet()};
}
function pickCar(m){
  if(!car(home).name&&m.name){closeSheet();toast(`${setHome(m).name}を担当車両にしました`);return}const o=mach;if(m===o){closeSheet();return}
  if(running())assign(shift.eng.length-1,m.id);
  else if(shift&&legs(o.id).length&&useOf(o.id).m1==null){leaveCar(m);return}
  else{mach=m;if(shift){shift.ack={};saveShift()}saveMach()}
  const s=shift,i=s&&running()?s.eng.length-1:-1;closeSheet();layout();toast(i>=0?`この始動を${cn(m)}の記録にしました`:`${cn(m)}に変えました`,o.name?()=>{if(shift!==s||mach!==m||!fleet.includes(o))return;if(i>=0)assign(i,o.id);else{mach=o;if(shift)saveShift();saveMach()}layout()}:null);
}
function leaveCar(to){ // 乗り換える前に、降りる車両のアワメーターと給油量を残す
  const L=[useOf(mach.id)],sure={};
  sheet(`${cn(mach)}を降りる`,carFields(L)+`<p id="minfo"></p><button class="pri wide" data-a="ok">記録して${esc(cn(to))}へ</button>`,{short:true});
  act=()=>{const f=readCars(L,sayTo,sure);if(!f)return;f();mach=to;shift.ack={};saveShift();saveMach();closeSheet();layout();toast(`${cn(to)}に乗り換えました`)};
}
function carForm(m,back){ // m:直す車両　なし:新しい車両　back:一覧から開いたとき、登録のあとに戻る所
  const live=!!m&&legs(m.id).length>0; // 今日乗っている車両のアワメーターは、アイドルの画面と「車両」から直す
  sheet(m?.name?'車両の登録を直す':m?'車両を登録':'車両を追加',`<label for="cno">車両番号</label><input type="text" id="cno" class="big" maxlength="20" autocomplete="off" value="${esc(m?.name||'')}" placeholder="例：5号車"><p>数字だけ入れると「5号車」のように登録します。</p>
  <label for="crn">いつも担当している人の無線番号</label><input type="text" id="crn" maxlength="16" autocomplete="off" value="${esc(m?.no||(m&&m.id===home&&!m.name?myNo():''))}" placeholder="例：12">
  <label for="cmo">機種</label><select id="cmo"><option value="">選ばない</option>${Object.entries(MK2).map(([k,[,n]])=>`<optgroup label="${n}">${GR.filter(q=>q.mk===k).map(q=>`<option value="${q.id}"${q.id===m?.mo?' selected':''}>${q.n}${q.kw||q.pt?`　${q.s}`:''}</option>`).join('')}</optgroup>`).join('')}</select>
  <div class="fld" id="cww"><span>ウインチ付き</span><button class="sw" role="switch" data-a="ww" aria-checked="${!!m?.ww}" aria-label="ウインチ付き"></button></div>${live?'':numIn('mv','アワメーター','','h')+`<p>${m?.h!=null?`いまの登録は ${sd(readAt(m))} の ${h1(m.h)} h です。変えないときは、空のままにします。`:'あとでも入れられます。'}</p>`}<p id="minfo"></p><button class="pri wide" data-a="ok">${m?'登録する':'追加して、この車両に乗る'}</button>${m?.name?'':'<button class="link wide" data-a="paste">車両リストをまとめて貼り付ける</button>'}`,{});
  let ww=!!m?.ww,sure=null;const see=()=>{$('cww').hidden=!grOf($('cmo').value)?.w};see();$('cmo').onchange=see;
  act=(a,_,b)=>{if(a==='ww'){ww=!ww;b.setAttribute('aria-checked',ww);return}if(a==='paste'){pasteSheet();return}
    const n=carNo($('cno').value),mo=$('cmo').value,no=$('crn').value.normalize('NFKC').trim(),ms=live?'':$('mv').value.trim(),h=ms?num(ms):null,t=Math.round(inow());
    if(!n){sayTo('車両番号を入れてください。');return}if(fleet.some(x=>x!==m&&x.name===n)){sayTo(`${n}はもう登録されています。`);return}
    if(ms&&h==null){sayTo('アワメーターは数字で入れてください。例：3482.5');return}
    if(m){if(h!=null&&m.h!=null&&h<m.h-.05&&sure!==ms){sure=ms;sayTo(`前の記録 ${h1(m.h)} h より小さい値です。合っていれば、もう一度押してください。`);return}
      const mineNo=m.id===home&&(!set.no||norm(set.no)===norm(m.no||''));m.name=n;m.no=no;if(mineNo&&!meR()&&no){set.no=no;saveKV('set',set)}setModel(m,mo,ww);if(h!=null){m.h=h;m.at=m.rd=t}saveMach();layout();if(back)back(true);else closeSheet();toast(`${n}を登録しました`);return}
    const{ge,o1,o2,idle}=mach,x={...MACH,id:'v'+Date.now(),name:n,no,h,at:t,rd:h==null?null:t,ge,o1,o2,idle,log:[]};setModel(x,mo,ww);fleet.push(x);saveMach();pickCar(x)};
}
function machTab(keep){
  const h=est(),k=parked(),st=(a,v,u)=>stepper(a,v,u),L=mach.log.slice(0,6),F=shift?fuelOf(mach.id):[];
  sheet('車両とエンジン',`${lockBar()}<div class="fld"><span>${esc(cn(mach))}${mach.id===home?'<em class="tag">担当</em>':''}<small>${fleet.length>1?`登録 ${fleet.length} 台`:'他の車両に乗る日は、ここで変えます'}</small></span><button data-a="car">${mach.name?'車両を変える':'番号を登録'}</button></div>${fleet.length>1?'<button class="wide" data-a="all">全車両のアワメーターと無線番号</button>':''}<div class="fld"><span>機種<small>${mLabel(mach)?esc(mLabel(mach))+(mach.yr?`　${mach.yr}年式`:''):'選ぶと、諸元が見られて地図の絵も変わります'}</small></span><button data-a="spec">${modelOf(mach)?'諸元を見る':'選ぶ'}</button></div>${mach.name?`<div class="fld"><span>この車両の担当<small>${mach.no?noText(mach).replace(/^担当(の人の)?/,'').trim():'未登録'}</small></span><button data-a="no">${mach.no?'直す':'登録'}</button></div>`:''}${shift?`<div class="fld"><span>エンジン<small>${running()?`${hm(eng().on)} 始動　今日の稼働 ${span(runMs(legs(mach.id)))}`:`${hm(eng().off)} 停止`}</small></span>${running()?'<button data-a="off">止める</button>':'<button data-a="on">始動する</button>'}</div><div class="fld"><span>給油<small>${F.length?F.map(f=>`${hm(f.t)} ${f.p?esc(f.p)+' ':''}${fText(f)}`).join('、'):'今日の記録はありません'}</small></span><button data-a="fuel">記録</button></div>`:''}
  <div class="fld"><span>アワメーター<small>${h==null?'未登録':old()?hText(mach):`${h1(h)} h${shift&&running()?'（推定）':''}`}</small></span><button data-a="h">${h==null?'登録':'直す'}</button></div>
  ${Object.keys(MK).map(k=>{const s=mstat(k);return`<div class="fld mt"><span>${MK[k]}<small>${mach[k]==null?'前回の値を入れると、時期を知らせます':`前回 ${h1(mach[k])} h${s?`　<b class="lv${s.lv}">${s.t}</b>`:''}`}</small></span><button data-a="${k}">${mach[k]==null?'前回を登録':'した'}</button>${s?`<i class="mb lv${s.lv}"><b style="width:${clamp(s.p*100,0,100)}%"></b></i>`:''}</div>`}).join('')}
  <h3>知らせる間隔</h3><div class="fld"><span>グリスアップ</span>${st('ge',mach.ge,'h')}</div><div class="fld"><span>オイル交換（時期）</span>${st('o1',mach.o1,'h')}</div><div class="fld"><span>オイル交換（上限）</span>${st('o2',mach.o2,'h')}</div><p>時期の ${SOON} h 前から予告します。</p>
  <div class="fld"><span>アイドルタイマー<small>始業と終業に使います</small></span>${st('idle',mach.idle,'分')}</div>
  ${mach.name?`<div class="two"><button data-a="no">番号と機種を直す</button>${mach.id===home?'':'<button data-a="home" data-lk>担当車両にする</button>'}${mach.id===home||shift?'':'<button class="danger" data-a="rm">この車両を消す</button>'}<button data-a="paste">まとめて貼り付け</button></div>`:'<button class="wide" data-a="paste">車両リストをまとめて貼り付ける</button>'}
  ${L.length?`<h3>整備の記録</h3><ul class="list">${L.map(e=>`<li class="fld"><span>${MK[e.k]}<small>${md(e.t)}に記録</small></span><strong>${h1(e.h)} h</strong></li>`).join('')}</ul>`:''}`,{tabs:true,keep,lock:true});
  let sure=false,sure2=false;
  act=(a,v,b)=>{
    if(a==='h'||a==='g'||a==='o'){meterForm(a);return}if(a==='fuel'){fuelSheet();return}if(a==='car'){carSheet();return}if(a==='all'){fg=null;fleetView();return}if(a==='paste'){pasteSheet();return}if(a==='no'){carForm(mach);return}if(a==='spec'){modelOf(mach)?specSheet(mach):specList(mach);return}
    if(a==='home'){pinMe();home=mach.id;homeBy(0);toast(`${cn(mach)}を担当車両にしました${myNo()?`。自分の無線は ${myNo()} のままです`:''}`)}
    if(a==='rm'){if(!sure2){sure2=true;b.textContent='もう一度押すと消えます';return}fleet=fleet.filter(m=>m!==mach);mach=car(home)}
    if(a==='on'){closeSheet();engineOn();return}
    if(a==='off'){if(!sure){sure=true;b.textContent='もう一度押す';return}closeSheet();engineOff();return}
    if(a==='ge')mach.ge=clamp(mach.ge+10*v,20,500);if(a==='o1'){mach.o1=clamp(mach.o1+10*v,50,1000);mach.o2=Math.max(mach.o2,mach.o1)}if(a==='o2')mach.o2=clamp(mach.o2+10*v,mach.o1,1000);
    if(a==='idle')mach.idle=clamp(mach.idle+5*v,5,60);saveMach();menu(true)};
}

/* ---------- 作業の開始と終了 ---------- */
function layout(){
  const m=still()||ar,p=!m&&parked();if(m||shift&&!p)big=false;if(!big)runs=[];$('top').hidden=$('bar').hidden=$('quick').hidden=$('power').hidden=!shift||!!m||!!p;$('ibar').hidden=!p||big;$('start').hidden=!!shift||!!m||big;$('ebar').hidden=!edit;$('pbar').hidden=!past||!!past.z;$('zbar').hidden=!past?.z;$('nbar').hidden=!deep;$('lbar').hidden=!pick;$('abar').hidden=$('ar').hidden=!ar;$('tools').hidden=!shift&&!m&&!big||!!ar||!!p&&!big;$('full').hidden=!!m||!!shift&&!p;$('fll').textContent=big?'戻る':'全画面';$('full').setAttribute('aria-label',big?'地図を小さく戻す':'地図を全画面にする');$('follow').hidden=!shift&&!m;$('bleft').hidden=!big||!shift?.idle;document.documentElement.classList.toggle('wide',big);$('notice').style.display=m?'none':'';
  if(!shift){nsHud();$('notice').hidden=$('alert').hidden=true;document.documentElement.classList.remove('hz');$('notice').dataset.h=''}machHud();idleHud();hud();resize();
  const s=SCENE.find(i=>!$(i).hidden)||'';if(s!==scene){if(scene&&s)lightUp(document.querySelectorAll(LCDS[s]||`#${s}>*`));scene=s}backOn()}
let big=false; // はじめの画面とアイドルの画面で、地図を全画面にしているか
$('full').onclick=()=>{unlock();const k=wholeAt===camKey();big=!big;if(big)loadRuns();layout();if(k||!big&&!shift)whole()}; // 全体を見ていたとき、はじめの画面に戻るときは、全体が入るように合わせ直す
let scene='';const SCENE=['ebar','pbar','zbar','nbar','lbar','abar','ibar','start','top'],LCDS={start:'#scar>*,#splan>*,#smach .lcd>*',ibar:'#iring>*,#iside>*,#iplan>*,#ibar .trio>*'}; // 画面が替わったら、新しい画面の液晶を点灯させる
function whole(){fit([-2300,-1850,2300,2350],14);wholeAt=camKey()}
function begin(pl){ // pl:配車表の担当で始めるかを、確かめてある。その配車表の id か、配車なしの空
  unlock();const e=pl==null&&notYet();if(e){askDay(e);return}autoPlan();const t=Date.now();shift={id:'s'+t,start:t,...(pl?{pl}:{}),stat:{},memo:'',eng:[{on:t,v:mach.id}],idle:{k:'start',t,d:mach.idle},idles:[],fuel:[],use:[]};useOf(mach.id);chunks=[];cur=null;seq=0;gps=veh=lastPt=tail=gapQ=zg=null;zlog=[];zs=0;groom=false;recover();clockIn(shift);saveShift();
  layout();whole();upAs(set.hu);goLive();navigator.storage?.persist?.().catch(()=>{});
  const s=shift;toast(`${hm(t)} 始動を記録しました`,()=>{if(shift===s&&oops())goHome()});
}
function leave(){shift=null;chunks=[];cur=null;groom=false;gps=veh=lastPt=near=tail=gapQ=zg=null;zlog=[];zs=0;here=-1;stopGPS();lock?.release?.().catch(()=>{});lock=null;setFollow(false);upAs(false);recover();layout();whole()}
function goLive(){startGPS();keepAwake();const w=setInterval(()=>{if(!shift||shift.demo)clearInterval(w);else if(veh){clearInterval(w);setFollow(true)}},300)}
async function finish(rep=true){ // rep:続けて日報を開く。false なら、はじめの画面に戻る
  const next=s=>{if(rep)openReport(s);else{closeSheet();toast(s.demo?'デモを終えました':'終了しました。日報は「記録」から書けます')}};
  act=null;aim=null;setGroom(false);closeChunk();shift.we??=eng().off;(shift.f??={}).name||=me();const s=summary();if(shift.demo){endDemo();next(s);return}
  saveFleet();hist.unshift(s);tasks=tasks.filter(t=>!t.done);for(const t of tasks)delete t.look;db.set('tasks',tasks);if(zg)endZ();await Promise.all([db.set('hist',hist),db.set('shift',null),saveZ()]);
  pins=pins.filter(p=>p.k!=='winch');db.set('pins',pins);
  for(const p of plans)delete p.pre;savePlans();leave();autoPlan(true);next(s);setTimeout(weighNew,1500);
}
/* 日報の画面からの戻り道。エンジンを切ったあとはスタートへ、アイドル中と作業中は、ひとつ前の画面へ */
const backTo=()=>!shift||parked()==='off'?'スタートに戻る':shift.idle?'アイドルに戻る':'作業に戻る';
function goBack(){if(parked()==='off'){endForm();return}closeSheet();if(still())closeMap()}
function coursesBy(E=shift.eng,F=C.filter(c=>cstat(c)===2),D){ // 車両ごとに、圧雪したコースの名前を走った順に並べる。通り抜けただけのコースは入れない　E:始動の記録　F:完了にしたコース　D:終えた記録の担当コース
  const o={};for(const k of chunks){if(k.g===0)continue;const m=o[(E.findLast(e=>e.on<=k.t)||E[0])?.v]??=new Map();
    for(let i=2;i<k.p.length;i+=2){const n=courseAt(k.p[i],k.p[i+1]);if(n>=0)m.set(n,(m.get(n)||0)+Math.hypot(k.p[i]-k.p[i-2],k.p[i+1]-k.p[i-1]))}}
  for(const v in o)o[v]=[...o[v]].filter(([n,d])=>trod(C[n])&&d>=Math.min(150,C[n].len/2)&&!(C[n].road&&skipped(C[n],D))&&!(C[n].when==='pass'&&skipped(C[n],D)&&C[n].done<C[n].total*.2)).map(([n])=>cname(C[n]));
  const all=Object.values(o).flat(),v0=E[0]?.v;for(const n of[...F.map(cname),...(D?[]:nameDone())])if(!all.includes(n))(o[v0]??=[]).push(n); // GPSが切れていても、完了にしたコースは入れる
  return o;
}
const nameDone=()=>tasks.filter(t=>t.type==='course'&&t.done&&!courseOf(t)).map(t=>kname(t.c)); // 地図に線がなく、名前だけで完了にした担当コース
const passed=(D,w='pass')=>C.filter(c=>c.when===w&&skipped(c,D)&&trod(c)&&(D||cstat(c)===3)).map(withP),withP=c=>`${cname(c)}（${pct(c)}%）`; // passed:担当の決まっていないコースのうち、通りがけに踏んだもの　D:終えた記録の担当コース　w:all なら、みんなで踏む所の、自分で踏んだ分
function summary(){const by=n=>C.filter(c=>cstat(c)===n&&!(n===1&&nearly(c))).map(c=>n===1?withP(c):cname(c)),most=C.filter(c=>cstat(c)===1&&nearly(c)).map(withP),pass=passed(),grp=passed(null,'all'),look=looks().filter(l=>l.r).map(l=>[cname(l.c),l.r[0],l.r[1]]);
  const I=shift.idle?[...shift.idles,{k:shift.idle.k,t:shift.idle.t,to:inow(),v:eng().v}]:shift.idles,last=hist.find(h=>!h.man)?.end||0,mt=m=>m.log.filter(e=>e.now&&e.t>last).map(({k,h})=>({k,h}));
  const ws=I.find(i=>i.k==='start')?.to??shift.start,we=shift.we??(running()?Date.now():eng().off),crs=coursesBy();
  return{id:shift.id,...(shift.pl?{pl:shift.pl}:{}),start:shift.start,end:shift.we&&eng().off||Date.now(),ws,we:Math.max(ws,we),demo:!!shift.demo,
    cars:[...used().map(u=>{const m=car(u.v),E=legs(u.v),rd=u.was?.rd??u.was?.at;return{v:u.v,name:m.name,kind:kindOf(m),pre:preOf(m),side:sideOf(m),ww:m.ww,crs:crs[u.v]||[],eng:E,idles:I.filter(i=>i.v===u.v),run:runMs(E),m0:u.m0,m1:u.m1,...(!u.typed&&u.m0!=null&&u.m1==null&&E[0].on-rd>2*864e5?{rd}:{}),fuel:fuelOf(u.v),maint:mt(m),due:dues(1,m).map(d=>`${MK[d.k]}　${d.t}`)}}),
      ...fleet.filter(m=>!legs(m.id).length&&mt(m).length).map(m=>({name:m.name,eng:[],maint:mt(m)}))],
    dist,trav,...(made>1?{made:Math.round(made)}:{}),...(shift.mend?{mend:shift.mend}:{}),area:area(),done:[...by(2),...nameDone()],doing:by(1),...(most.length?{most}:{}),...(pass.length?{pass}:{}),...(grp.length?{grp}:{}),...(look.length?{look}:{}),memo:shift.memo,f:shift.f??={},stands:standList(),cov:Object.fromEntries(C.filter(trod).map(c=>[c.key,pct(c)])),
    duty:uniq(tasks.filter(mineT).map(t=>t.c)),tasks:sorted().map(t=>({type:t.type,title:ttitle(t),...(t.type==='course'?{c:t.c}:{}),...(t.w?{w:1}:{}),from:t.from||'',urgent:!!t.urgent,done:t.done||null,pct:mineT(t)&&courseOf(t)?pct(courseOf(t)):null,...(!t.done&&t.type==='course'&&courseOf(t)&&nearly(courseOf(t))?{near:1}:{})})),
    pins:pins.map(p=>({k:p.k,note:p.note||'',t:p.t,x:p.x,y:p.y}))}}
function report(s){
  if(s.man)return manText(s);
  const ws=s.ws??s.start,we=s.we??s.end,L=[`圧雪日報${s.demo?'（見本）':''} ${day(s.start)}`],f=s.f||{};
  if(f.wx?.length||f.wo)L.push(`天気 ${[...f.wx||[],f.wo].filter(Boolean).join('、')}`);if(f.in||f.out)L.push(`勤務 ${noz(f.in)||'未入力'} 出勤、${noz(f.out)||'未入力'} 退勤`);
  for(const c of s.cars||[]){
    if(c.name)L.push(`車両 ${c.name}`);
    if(c.eng.length){
      L.push(...c.eng.map(e=>`エンジン ${hm(e.on)} 始動、${e.off?`${hm(e.off)} 停止（${span(e.off-e.on)}）`:'稼働中'}`));if(c.eng.length>1)L.push(`稼働の合計 ${span(c.run)}`);
      if(c.idles.length)L.push(`アイドル ${c.idles.map(i=>`${i.k==='end'?'終業':i.t===s.cars[0].eng[0]?.on?'始業':'始動後'} ${span(i.to-i.t)}`).join('、')}`);
      L.push(`アワメーター ${c.m1==null&&(c.m0==null||c.rd)?`未入力${c.rd?`（${sd(c.rd)} の記録は ${h1(c.m0)} h）`:''}`:`${c.m0==null?'始動時は未入力':h1(c.m0)} → ${c.m1==null?(c.eng.at(-1).off?'停止時は未入力':'稼働中'):h1(c.m1)+' h'}${c.m0!=null&&c.m1!=null?`（${h1(c.m1-c.m0)} h）`:''}`}`);
      const F=c.fuel,at=x=>hm(x.t)+(x.p?' '+x.p:'');L.push(`給油量 ${!F.length?'なし':F.length===1?`${fText(F[0])}（${at(F[0])}）`:`${litres(F)} L（${F.map(x=>`${at(x)} ${fText(x)}`).join('、')}）`}`)}
    if(c.maint.length)L.push(`整備 ${c.maint.map(e=>`${MK[e.k]}（${h1(e.h)} h）`).join('、')}`);if(c.due?.length)L.push(...c.due.map(d=>`次の整備 ${d}`));
    if(c.eng.length){const K=chkOf(s,c),n=K.filter(k=>k.ok).length,rec=perOf(s,c).rec?.trim();if(n)L.push(`日常点検 ${n}項目を確認`);L.push(...K.flatMap((k,i)=>k.p||k.q||k.w?[`・${NP.CHK[i]}　${[k.p,k.q,k.w].filter(Boolean).join('　')}`]:[]));if(rec)L.push(`点検整備記録：${rec}`)}L.push('')}
  L.push(`作業時間 ${hm(ws)}〜${hm(we)}（${span(we-ws)}）`,`圧雪距離 ${km(s.dist)} km、面積 約${ha(s.area)} ha${s.made?`（うち${near1(s.made)}は、途切れた所を推定でつないだ分）`:''}`);
  if(s.trav>50)L.push(`圧雪以外の移動 ${km(s.trav)} km`);
  const D=dutyOf(s),du=nipGroups(D.map(t=>t.c)).map(g=>{const E=D.filter(t=>g.k.includes(t.c)),ok=E.every(t=>t.done);return{n:g.n,ok,t:ok?`完了 ${hm(Math.max(...E.map(t=>t.done)))}`:E.every(t=>t.done||t.near)?'だいたい完了':`未完了${E.length<2&&E[0].pct?`（${E[0].pct}%）`:''}`}}),rq=(s.tasks||[]).filter(t=>t.type==='req');
  if(du.length)L.push('',`担当コース（完了 ${du.filter(g=>g.ok).length}/${du.length}）`,...du.map(g=>`・${g.n}　${g.t}`));
  else{const t=uniq(pairs([s]).map(x=>dutyText(s,x.c))).join('、');L.push('',`圧雪したコース：${t||'なし'}`)}
  if(rq.length)L.push('',`要請（完了 ${rq.filter(t=>t.done).length}/${rq.length}）`,...rq.map(t=>`・${t.urgent?'【急ぎ】':''}${t.title}${t.from?`（${t.from}）`:''}　${t.done?`完了 ${hm(t.done)}`:'未完了'}`));
  for(const[h,W]of[['危険箇所',s.pins.filter(p=>p.k!=='mark')],['目印',s.pins.filter(p=>p.k==='mark')]])if(W.length){L.push('',h);for(const p of W){const[a,o]=toLL(p.x,p.y),c=courseAt(p.x,p.y);L.push(`・${KINDS[p.k][1]}${p.note?`（${p.note}）`:''} ${c>=0?cname(C[c]):'コース外'} ${a.toFixed(5)}, ${o.toFixed(5)}`)}}
  if(s.memo)L.push('',`メモ：${s.memo}`);return L.join('\n')}

/* ---------- 下から出る画面 ---------- */
let tab='task',openC=null,filt=0,find1=null; // find1:右上の「探す」を押したときに、かき直す画面
function sheet(title,html,o={}){const was=!$('sheet').hidden&&$('shead').textContent;$('toast').hidden=true;$('shead').textContent=title;$('sbody').innerHTML=html;$('tabs').hidden=!o.tabs;$('sheet').classList.toggle('short',!!o.short);$('sheet').classList.toggle('tb',!!o.tabs);$('sheet').classList.toggle('dense',!!o.full);$('sbody').classList.toggle('lk',!!o.lock&&guarded()&&!freed);find1=o.find||null;$('sfind').hidden=!find1;$('sfind').setAttribute('aria-pressed',ropen);$('sheet').hidden=$('shade').hidden=false;sheetTime();if(!o.keep){$('sbody').scrollTop=0;dirTo=null}dirMark();if(was===false)backlight();else if(was!==title)backlight(1);backOn();
  const c=$('sbody').querySelector('.chips [aria-pressed=true]'),p=c?.parentNode;if(c)p.scrollLeft+=c.getBoundingClientRect().left-p.getBoundingClientRect().left-(p.clientWidth-c.offsetWidth)/2} // 選んである班が、横に隠れないようにする
/* 作業中の誤タッチ。車内の揺れで触れても変わらないように、「設定」と「車両」の＋－やスイッチに鍵をかける。止まっているアイドル中はかけない */
let freed=false; // 「変更する」を押して、鍵をあけてあるか。画面を閉じると、また鍵がかかる
const working=()=>!!shift&&!parked(),guarded=()=>set.lk&&working(),lockBar=()=>guarded()?`<div id="lkbar"><div><svg viewBox="0 0 24 24"><path d="M6 11h12v9H6z${freed?'M8.5 11V7.5a3.5 3.5 0 0 1 6.8-1.2':'M8.5 11V8a3.5 3.5 0 0 1 7 0v3'}"/></svg><span>${freed?'変更できます<small>閉じると鍵がかかります</small>':'鍵をかけています<small>触れても変わりません</small>'}</span><button data-a="unlk">${freed?'鍵をかける':'変更する'}</button></div></div>`:'';
/* ---------- 押した時の動き ---------- */
/* 黒い金属の物理ボタン（style.css で --key の付いたもの）は沈み、ガラスの中のタッチパネルのボタンは、押した所が光る。どれも見た目だけで、操作は待たせない。
   指を当ててすぐ離しても分かるように、短くても SINK の間は沈めておく。iPhoneで「視差効果を減らす」を選んでいる人には、動きを付けず、色だけ変える */
const SINK=110,calm=matchMedia('(prefers-reduced-motion:reduce)'),glow=document.body.appendChild(Object.assign(document.createElement('i'),{id:'glow'}));let pressed=null;
function touchLight(b,x,y){ // 押したボタンと同じ形の光を、上に重ねる。液晶の外へははみ出さない
  const r=b.getBoundingClientRect(),q=b.closest('#slcd')?.getBoundingClientRect(),l=Math.max(r.left,q?q.left:0),t=Math.max(r.top,q?q.top:0),w=Math.min(r.right,q?q.right:1e4)-l,h=Math.min(r.bottom,q?q.bottom:1e4)-t;if(w<=0||h<=0)return;
  glow.style.cssText=`left:${l}px;top:${t}px;width:${w}px;height:${h}px;border-radius:${getComputedStyle(b).borderRadius};--x:${x-l}px;--y:${y-t}px;--w:${w}px`;glow.className='on';
}
/* 動く一覧の中では、なぞり始めただけで光らないように、LAG だけ待つ。その前に離したら、そこで光らせる。動いている一覧を止めるために触れたとき（brake）は、押したことにならないので光らせない */
const LAG=70,inRoll=b=>{for(let e=b.parentElement;e&&e!==document.body;e=e.parentElement)if(e.scrollHeight>e.clientHeight+1&&/auto|scroll/.test(getComputedStyle(e).overflowY))return e;return null};
function release(now){
  const p=pressed;if(!p)return;pressed=null;if(p.key){setTimeout(()=>p.b.classList.remove('dn'),now?0:Math.max(0,SINK-performance.now()+p.t));return}
  if(p.wait){clearTimeout(p.wait);if(now)return;p.t=performance.now();p.lit()}
  if(now){glow.style.transition='opacity .07s';glow.className=''}else setTimeout(()=>{if(!pressed||pressed.key||pressed.wait)glow.className=''},Math.max(0,SINK-performance.now()+p.t));
}
addEventListener('pointerdown',e=>{
  release(true);const b=e.button?null:e.target.closest?.('#smach .lcd,button,.btn,summary,[data-a]');if(!b||b.disabled)return;const key=!!getComputedStyle(b).getPropertyValue('--key').trim();pressed={b,key,t:performance.now()};
  if(key){b.classList.add('dn');return}const p=pressed,L=inRoll(b),x=e.clientX,y=e.clientY;p.lit=()=>{p.wait=0;if(!(L===$('sbody')&&(brake||rubbed)))touchLight(b,x,y)};if(L)p.wait=setTimeout(p.lit,LAG);else p.lit();
},true);
addEventListener('pointerup',()=>release(),true);addEventListener('pointercancel',()=>release(true),true);addEventListener('blur',()=>release(true)); // 画面をなぞって動かし始めたときと、ほかのアプリへ移ったときは、すぐ戻す
/* 液晶の点灯。開いた時は、暗い所から明かりが入って文字が出る。中の切り替えは、一瞬だけ暗くする。その間も押せる */
function backlight(turn){if(calm.matches||!$('slit').animate)return;$('slit').animate(turn?[{opacity:.72},{opacity:0}]:[{opacity:1},{opacity:1,offset:.22},{opacity:.12,offset:.5},{opacity:.3,offset:.62},{opacity:0}],{duration:turn?130:270,easing:'ease-out'})}
function lightUp(L){if(calm.matches)return;L.forEach((e,i)=>e.animate?.([{opacity:0},{opacity:0,offset:.2},{opacity:.9,offset:.5},{opacity:.65,offset:.64},{opacity:1}],{duration:280,delay:Math.min(i*22,120),fill:'backwards',easing:'ease-out'}))}
function closeSheet(){if(!$('sheet').hidden&&HELLO.includes($('shead').textContent)&&!(AND&&$('shead').textContent===HELLO[1])&&!set.hi){set.hi=1;saveKV('set',set)}freed=false;$('sheet').hidden=$('shade').hidden=true;openC=null;act=null;stale=dirty=true;job?.terminate();job=null;backOn()} // 写真を読んでいる途中なら、やめる
$('sfind').onclick=()=>{if(!find1)return;ropen=!ropen;rq='';find1()};$('sclose').onclick=$('shade').onclick=closeSheet;addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet()});
let act=null;
/* Androidの「戻る」。画面が開いていれば、それを閉じる。何も開いていなければ、端末に任せる（アプリが裏に回るだけで、作業の記録は続きから始まる）。使えない古いChromeでは、何もしない */
let cw=null;const SHUT=[['sheet','sclose'],['abar','arclose'],['zbar','zclose'],['nbar','nclose'],['lbar','lcancel'],['ebar','ecancel'],['pbar','pclose']],topOne=()=>{const q=SHUT.find(([s])=>!$(s).hidden);return q?$(q[1]):big?$('full'):null};
function backOn(){if(!AND||!self.CloseWatcher)return;if(!topOne()){cw?.destroy();cw=null}else if(!cw)try{cw=new CloseWatcher;cw.onclose=()=>{cw=null;topOne()?.click();backOn()}}catch(e){}}
let rubbed=false,rolled=0,brake=false; // 揺れる車内で一覧を動かしている間や、止めようとして触れたときは、ボタンを押したことにしない。rubbed:指で動かした　rolled:指で動かした一覧が最後に動いた時刻　brake:動いている所に触れた
$('sbody').addEventListener('touchstart',()=>{brake=Date.now()-rolled<300;if(!brake)rubbed=false},{passive:true});$('sbody').addEventListener('touchmove',()=>{rubbed=true;dirTo=null},{passive:true});$('sbody').addEventListener('wheel',()=>{dirTo=null},{passive:true});$('sbody').addEventListener('scroll',()=>{if(rubbed)rolled=Date.now();dirMark()},{passive:true});
let dirTo=null; // 方面のボタンで動かした先。指で動かすまでは、そのボタンを選んだ形にしておく（最後の方面は、上まで届かないことがある）
function dirMark(){const B=$('dbar');if(!B)return;let n=dirTo;if(n==null){const y=B.getBoundingClientRect().bottom+24;for(const h of $('sbody').querySelectorAll('.dh'))if(h.getBoundingClientRect().top<y)n=h.id.slice(3)}for(const b of B.children)b.setAttribute('aria-current',b.dataset.v===n)}
$('sbody').addEventListener('click',e=>{if(brake){brake=false;return}const b=e.target.closest('[data-a]');if(!b||!act)return;if(b.dataset.a==='unlk'){freed=!freed;menu(true);return}if(b.dataset.a==='jump'){dirTo=b.dataset.v;$('sbody').scrollBy({top:$('dir'+dirTo).getBoundingClientRect().top-$('dbar').getBoundingClientRect().bottom,behavior:'smooth'});dirMark();return}
  if($('sbody').classList.contains('lk')&&b.matches('.step button,.sw,.seg button,[data-lk]')){toast('鍵をかけています。変えるときは「変更する」を押してください');return}
  act(b.dataset.a,b.dataset.v,b,e)});
$('tabs').onclick=e=>{const t=e.target.closest('[data-t]')?.dataset.t;if(t){tab=t;menu()}};
function menu(keep){
  const T=[['task','タスク','stask'],['course','コース','scourse'],['radio','無線','sradio'],['mach','車両'],['log','記録','slog'],['set','設定','smenu']]; // 絵は、はじめの画面のボタンと同じもの
  $('tabs').innerHTML=T.map(([k,n,i])=>`<button role="tab" data-t="${k}" aria-selected="${k===(tab==='redit'?'set':tab)}">${i?$(i).querySelector('svg').outerHTML:'<svg viewBox="0 0 24 24"><path d="M4.6 15.4h11.8a2.8 2.8 0 0 1 0 5.6H4.6a2.8 2.8 0 0 1 0-5.6zM6 15.4V7.6h5.8l3.2 4.6v3.2M6 11.6h8.6M20.2 11.4c1.6 2.8 1.7 6.4.2 9.4"/></svg>'}<span>${n}</span></button>`).join('');
  ({task:taskTab,course:courseTab,radio:radioTab,mach:machTab,log:logTab,set:setTab,redit:radioEdit})[tab](keep); // redit:「設定」の中の、無線番号を直す画面
}
const go=t=>()=>{rq='';rg=0;rp=null;ropen=false;tab=t;openC=null;menu()};
$('bmenu').onclick=go('task');$('ntask').onclick=go('task');$('stask').onclick=go('task');$('sradio').onclick=go('radio');$('scourse').onclick=go('course');$('slog').onclick=go('log');$('smenu').onclick=go('set');
const stepper=(a,v,u)=>`<div class="step"><button data-a="${a}" data-v="-1" aria-label="減らす">−</button><output>${v} ${u}</output><button data-a="${a}" data-v="1" aria-label="増やす">＋</button></div>`;
function courseTab(keep){
  const n=[0,0,0,0];C.forEach(c=>n[cstat(c)]++);const left=n[0]+n[1],show=dirs(C.filter(c=>filt===0||(filt===1?cstat(c)<2:filt===2?cstat(c)===2:!!polyOf(c)||!!c.own))),mark=c=>{const t=tasks.find(t=>t.c===c.key&&mineT(t));return t?`<mark class="now">${t.type==='course'?'担当':'要請あり'}</mark>`:''},reg=C.filter(c=>polyOf(c)||c.own).length;
  const F=shift?[[0,`すべて ${C.length}`],[1,`残り ${left}`],[2,`完了 ${n[2]}`],[3,`登録 ${reg}`]]:[[0,`すべて ${C.length}`],[3,`登録済み ${reg}`]];
  sheet(shift?`残り ${left} コース`:'コースと圧雪範囲',`${dirBar(show)}<div class="two"><button data-a="area">圧雪範囲を登録</button><button data-a="road">夏道を登録</button></div>${notes.length||days.length?`<div class="two">${notes.length?`<button data-a="notes">講習会の注意<small>${notes.length}件</small></button>`:''}<button data-a="days">大会・練習の予定${days.length?`<small>${soon(1)[0]?`次は ${md(soon(1)[0].t0)}`:'これからの予定はありません'}</small>`:''}</button></div>`:''}<button class="wide" data-a="snow">SnowSatの積雪<small>${snow.L[0]?`${when1(snow.L[0])} の分まで`:'CSVを読み込んで、一覧と地図で見る'}</small></button><div class="seg">${F.map(([i,t])=>`<button data-a="filt" data-v="${i}" aria-pressed="${filt===i}">${t}</button>`).join('')}</div>
  <ul class="list dl">${show.map(g=>g.L.length?dirHead(g)+g.L.map(c=>{const s=cstat(c),o=openC===c.i,H=o?hist.filter(h=>h.cov?.[c.key]&&inOwn(h,c)).slice(0,5):[],S=c.road&&(s===3||!shift)?'夏道':s===3&&lax(c)?whenOf(c):s===1&&nearly(c)?'だいたい完了':shift||s===3?STAT[s]:c.poly?'範囲を登録済み':c.P||c.slim?'':'範囲は未登録';return`<li><button class="row" data-a="open" data-v="${c.i}" aria-expanded="${o}"><span>${esc(sname(c))}${mark(c)}${dirSub(c)}</span>${S?`<span class="st s${shift||s===3?s:c.poly?2:0}">${S}</span>`:''}${s===3&&shift&&loose(c)&&trod(c)?`<span class="meter">${c.when==='all'?'自分で踏んだ分':'通りがけに'} ${pct(c)}%</span>`:s===3||!shift?'':`<span class="meter"><i><b style="width:${Math.min(100,pct(c)/fullC(c)*100)}%"></b></i>${pct(c)}%</span>`}</button>
  ${o?`<div class="det">${shift?`<div class="seg">${STAT.map((t,i)=>`<button data-a="stat" data-v="${i}" aria-pressed="${i===s}">${i===3?c.road?'通るだけ':lax(c)?'数えない':t:t}</button>`).join('')}</div>`:''}
  ${!c.road&&lax(c)?`<p><b>${whenOf(c)}</b>${WTXT[c.fr&&c.when==='pass'?'free':c.when]}${c.who?esc(c.who)+'です。':''}</p>${/^(other|all)$/.test(c.when)&&!inDuty(c.key)?'':`<button data-a="today">${inDuty(c.key)?'今日踏む所から外す':'今日踏む所に入れる'}</button>`}`:''}${c.tip&&!c.poly?`<p>${esc(c.tip)}</p>`:''}${noteBox(c.key)}${dayBox(c.key)}
  ${c.src?`<div class="fld"><span>踏む範囲<small>％はこの範囲で計算します</small></span><strong>${ha(fullA(c))} ha</strong></div><div class="seg" role="group" aria-label="使う範囲">${Object.entries(SRC).map(([k,[t]])=>`<button data-a="src" data-v="${k}" aria-pressed="${c.src===k}">${t}</button>`).join('')}</div><p>${SRC[c.src][1]}</p><div class="two"><button data-a="area" data-v="${c.i}">登録した範囲を直す</button><button class="danger" data-a="unarea">範囲の登録を消す</button></div>`
  :c.poly?`<div class="fld"><span>登録した範囲<small>％はこの範囲で計算します</small></span><strong>${ha(polyArea(c.poly))} ha</strong></div><div class="two"><button data-a="area" data-v="${c.i}">範囲を直す・作り直す</button><button class="danger" data-a="unarea">範囲の登録を消す</button></div>`
  :c.z?`<div class="fld"><span>${c.pz?'踏む範囲':'SnowSatの区切りの範囲'}<small>％はこの範囲で計算します</small></span><strong>${ha(areaC(c))} ha</strong></div><button data-a="area" data-v="${c.i}">自分で範囲を登録</button>`
  :c.slim&&!c.road?`<div class="fld"><span>${plain(c)?'コース':'道'}の長さ</span><strong>${len1(plain(c)?c.lines.reduce((m,l)=>m+lenOf(l),0):c.len)}</strong></div><div class="fld"><span>${plain(c)?'コース':'道'}の幅</span>${stepper('cw',cwid(c),'m')}</div><button data-a="area" data-v="${c.i}">圧雪範囲を登録</button>`
  :c.road?`<div class="fld"><span>夏道の長さ</span><strong>${len1(c.lines.reduce((m,l)=>m+lenOf(l),0))}</strong></div><div class="fld"><span>道の幅</span>${stepper('cw',cwid(c),'m')}</div><p>ふだんは通り道として扱います。担当コースに選んだ日だけ、残りのコースに数えます。</p>${c.own?'<button class="danger wide" data-a="unarea">夏道の登録を消す</button>':''}`
  :`<div class="fld"><span>コースの幅<small>範囲を登録するまでの仮の幅です</small></span>${stepper('cw',cwid(c),'m')}</div><button data-a="area" data-v="${c.i}">圧雪範囲を登録</button>`}
  ${GATES.filter(o=>o.c===c.key).map(o=>`<button class="gbtn" data-a="gate" data-v="${o.id}">${o.pic?`<img src="${o.pic}" alt="">`:'<em>門</em>'}<span>ゲートの写真と場所<small>${o.pic?'雪に埋もれると見えません':'写真は、まだ入っていません'}</small></span></button>`).join('')}
  ${c.low&&!c.poly&&lowOf(c.low).n?'<p>地図の破線の所は、圧雪しない斜面として、範囲に入れていません。境目が違うときは、範囲を登録すると、その形で数えます。</p>':''}
  ${H.length?`<div><span>過去の圧雪（車庫を出てからの流れ）</span><ul class="mini">${H.map(h=>`<li><button data-a="past" data-v="${hist.indexOf(h)}">${md(h.start)}<b>${h.cov[c.key]}%</b></button></li>`).join('')}</ul></div>`:''}
  ${(L=>L.length?`<div><span>もらった線</span><ul class="mini">${L.map(l=>`<li><button data-a="ln" data-v="${lines.indexOf(l)}">${esc(l.n)}</button></li>`).join('')}</ul></div>`:'')(o?lines.filter(l=>groupsOn(l.ch).some(g=>g.k.includes(c.key))).slice(0,8):[])}
  ${(Z=>Z.length?`<div><span>雪面の高さ（前の日との差の目安）</span><ul class="mini">${Z.map(h=>{const[d,e]=h.z[c.key];return`<li><button data-a="hz" data-v="${hist.indexOf(h)}">${md(h.start)}<b>${cmt(r5(d))} cm</b><small>${zword(d,e)}</small></button></li>`}).join('')}</ul></div>`:'')(o?hist.filter(h=>h.z?.[c.key]).slice(0,5):[])}
  ${(Z=>Z.length?`<div><span>SnowSatの積雪（${c.n0?esc(cname0(c)):'コース'}全体の平均）</span><ul class="mini">${Z.map(([i,q])=>`<li><button data-a="sn" data-v="${i}">${md(snow.L[i].t)}<b>${q.ok?'':'目安 '}${cmOf(q.d)}</b>${q.f?`<small>${q.f}</small>`:''}${q.dk?`<small>前より ${cmd(q.dd)}</small>`:''}</button></li>`).join('')}</ul></div>`:'')(o?snowOn(c):[])}
  ${c.road?'':`<details class="more" id="cmore"${setC===c.key?' open':''}><summary>いつ踏むか・完了の目安<small>${whenOf(c)}${fullC(c)<100?`、${fullC(c)}%`:''}</small></summary><div class="seg five">${Object.entries(WHEN).map(([k,t])=>`<button data-a="when" data-v="${k}" aria-pressed="${k===c.when}">${k==='pass'?'担当なし':k==='all'?'みんなで踏む':t}</button>`).join('')}</div><p>${c.when==='day'?'毎日、残りのコースに数えます。':c.when==='other'?'ほかの人が踏む所です。残りのコースには数えません。':c.when==='all'?'担当コースに散る前に、みんなで踏む所です。残りのコースには数えません。':`${whenOf(c)}の所は、担当や要請に入れた日だけ、残りのコースに数えます。`}</p><div class="fld"><span>完了の目安<small>${fullC(c)<100?'この割合から「だいたい完了」と出します':'木などで100%にならないコースで下げます'}</small></span>${stepper('full',fullC(c),'%')}</div></details>`}
  <label for="rename">名前</label><input type="text" id="rename" maxlength="30" value="${esc(cname(c))}">
  <button data-a="goto">地図で見る</button></div>`:''}</li>`}).join(''):'').join('')||'<li><p style="padding:18px 0">あてはまるコースはありません。</p></li>'}</ul>`,{tabs:true,keep,full:true});
  const c=C[openC];if($('rename'))$('rename').onchange=e=>{const v=e.target.value.trim();(cp[c.key]??={}).name=v&&v!==c.name?v:undefined;saveKV('cp',cp);menu(true);hud()};if($('cmore'))$('cmore').ontoggle=e=>{setC=e.target.open?c.key:''};
  let sure=false;
  act=(a,v,b)=>{
    if(a==='filt'){filt=+v;openC=null;menu()}
    if(a==='open'){openC=openC===+v?null:+v;menu(true)}
    const tell=(s,back)=>toast(s,()=>{back();if(onTab('course'))menu(true);hud()});
    if(a==='stat'&&+v!==cstat(c)){const back=keepDay(c.key);setStat(c,+v);menu(true);tell(`${cname(c)}を「${b.textContent}」にしました`,back)}
    if(a==='today'){const off=inDuty(c.key),back=keepDay();off?dropDuty(c.key):addDuty(c.key);saveTasks();menu(true);tell(`${cname(c)}を、今日踏む所${off?'から外しました':'に入れました'}`,back)}
    const k=c?.key,first=a==='when'||a==='full'||a==='cw'?(last1?.k===k+a&&Date.now()-last1.t<7e3?last1.back:keepDay(k)):null,back1=s=>{last1={k:k+a,t:Date.now(),back:first};if(working())tell(`${cname(C.find(q=>q.key===k))}の${s}`,()=>{last1=null;first()})}; // ＋－を続けて押したときは、はじめの値まで戻す
    if(a==='when'){(cp[k]??={}).when=v===c.wh0?undefined:v;delete cp[k].skip;saveKV('cp',cp);buildC();menu(true);hud();back1(`踏む日を「${b.textContent}」にしました`)}
    if(a==='full'){const n=clamp(fullC(c)+5*v,50,100);(cp[k]??={}).full=n===(c.full||100)?undefined:n;saveKV('cp',cp);menu(true);hud();back1(`完了の目安を ${n}% にしました`)}
    if(a==='notes')notesSheet();if(a==='days'||a==='dayon')daysSheet(a==='dayon'?c.key:'');
    if(a==='cw'){(cp[c.key]??={}).w=c.road||c.slim?clamp(cwid(c)+ +v,3,20):clamp(cwid(c)+5*v,5,150);saveKV('cp',cp);layoutCourses();menu(true);hud();back1(`幅を ${cp[k].w} m にしました`)}
    if(a==='area')areaSheet(v==null?null:C[v]);if(a==='road')areaSheet(null,true);
    if(a==='src'&&v!==c.src){const back=setSrc([c.key],v);menu(true);tell(`${cname(c)}の範囲を「${SRC[v][0]}」にしました`,back)}
    if(a==='unarea'){if(!sure){sure=true;b.textContent='もう一度押すと消えます';return}const k=c.key,o=areas[k],A=areas,T=tasks,n=cname(c);delete areas[k];saveKV('areas',areas);if(c.own){tasks=tasks.filter(t=>t.c!==k);saveKV('tasks',tasks)}openC=null;buildC();menu(true);hud();tell(`${n}の登録を消しました`,()=>{if(areas!==A)return;areas[k]=o;saveKV('areas',areas);if(c.own){tasks=T;saveKV('tasks',tasks)}buildC()})}
    if(a==='gate'){const y=$('sbody').scrollTop;openGate(GATES.find(o=>o.id===v),()=>{tab='course';openC=c.i;menu();$('sbody').scrollTop=y});return}
    if(a==='snow')openSnow();if(a==='sn')openSnow(+v,c);if(a==='past')openPast(+v,c);if(a==='ln')openLine(lines[v],c);if(a==='hz')openPast(+v,c).then(()=>{if(past)openZ(c)});
    if(a==='goto'){closeSheet();setFollow(false);fit(boundsOf(c),50)}
  };
}
let setC='',last1=null; // setC:「いつ踏むか」を開いているコース　last1:最後に変えた所と、変える前に戻す関数
const WTXT={all:'の所です。担当コースに散る前に、分かれて踏みます。踏んだ分は記録に残し、残りのコースには数えません。',pass:'の所です。通りがかった車両が踏みます。担当や要請に入れた日だけ、残りに数えます。',free:'の所です。踏む日に、今日踏む所に入れると、残りに数えます。',week:'踏む所です。土日に、いっしょに踏む担当コースを入れると、今日の分に足します。',snow:'踏む所です。今日の分に入れた日だけ、残りに数えます。',req:'踏む所です。今日の分に入れた日だけ、残りに数えます。',other:'の所です。隊の圧雪範囲と、完了の割合には入れません。'};
const md=t=>{const d=new Date(t);return`${d.getMonth()+1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）`};
function boundsOf(c){const b=[1e9,1e9,-1e9,-1e9];for(const l of c.P||c.lines)for(let i=0;i<l.length;i+=2)grow(b,l[i],l[i+1]);return b}
function setStat(c,v){
  if(!lax(c)){(cp[c.key]??={}).skip=v===3;saveKV('cp',cp)}
  if(shift){if(v===3&&!lax(c))delete shift.stat[c.key];else shift.stat[c.key]=v;saveShift()}
  for(const t of tasks)if(t.c===c.key&&mineT(t))t.done=v===2?(t.done||Date.now()):null;
  saveKV('tasks',tasks);stale=dirty=true;hud();
}

/* ---------- タスク（担当コースと要請） ---------- */
const courseOf=t=>t.c?C.find(c=>c.key===t.c):null,OFFMAP={クロスカントリーコース:'クロカンコース'},byName=()=>[...SN.add,...Object.keys(OFFMAP)].filter(k=>!C.some(c=>c.key===k)),known=k=>C.some(c=>c.key===k)||SN.add.includes(k)||own(OFFMAP,k),kname=k=>{const c=C.find(c=>c.key===k);return c?cname(c):own(OFFMAP,k)?OFFMAP[k]:k}; // byName:地図に線がなく、担当の名前としてだけ使うコース　OFFMAP:そのうち、長い名前を短くして出すもの
const ttitle=t=>t.type==='course'?kname(t.c):t.text;
const sorted=()=>[...tasks].sort((a,b)=>!!a.done-!!b.done||(a.done?a.done-b.done:0)||!!b.urgent-!!a.urgent||a.t-b.t);
const saveTasks=()=>{saveKV('tasks',tasks);stale=dirty=true;hud()};
function setTask(t,v){
  t.done=v?Date.now():null;
  if(mineT(t)&&shift&&courseOf(t)){shift.stat[t.c]=v?2:trod(courseOf(t))?1:0;saveShift()}
  saveTasks();
}
/* mate:いつもいっしょに踏むコース。そのどれかが担当に入ると、ひとりでに足す
   early:二人で分けて踏むコースのうち、早く終わった人が踏むコース。両方とも自分の担当の日（both）は、ふつうの担当として足す。片方だけの日は、それが終わったあとに、だれが踏んだかを聞く（looks） */
const keepDay=k=>{const T=tasks.map(t=>({...t})),s=shift,S=s&&{...s.stat},p=k&&JSON.stringify(cp[k]||null);return()=>{tasks=T;if(s&&shift===s){s.stat=S;saveShift()}if(k){if(p==='null')delete cp[k];else cp[k]=JSON.parse(p);saveKV('cp',cp);buildC()}saveTasks()}}; // 今日の分と、コース k の登録を、いまの形に戻す関数を返す。触れて変わったときの「取り消す」に使う
const onTab=k=>!$('sheet').hidden&&!$('tabs').hidden&&tab===k;
const inDuty=k=>tasks.some(t=>t.c===k&&mineT(t)),both=c=>c.early.every(k=>tasks.some(t=>t.type==='course'&&t.c===k)),goesNow=c=>c.early?both(c):c.mate?c.mate.some(k=>tasks.some(t=>t.type==='course'&&t.c===k)):!!c.goes&&tasks.some(t=>t.type==='course'&&t.c!==c.key&&c.goes(t.c)); // goesNow:今日の担当といっしょに踏む所か
const addDuty=(k,o)=>{if(tasks.some(t=>t.type==='course'&&t.c===k))return;tasks.push({id:'t'+Date.now()+k,type:'course',c:k,t:Date.now(),done:null,...o});if(shift?.stat[k]===3)delete shift.stat[k];for(const c of C)if(c.mate?.includes(k)||c.early?.includes(k)&&both(c))addDuty(c.key,{w:1})};
function dropDuty(k){tasks=tasks.filter(t=>!(t.c===k&&t.type==='course'));const c=C.find(c=>c.key===k);if(c&&lax(c)&&shift&&shift.stat[k]<2&&!worked(c))delete shift.stat[k];tasks=tasks.filter(t=>!(t.w&&!t.done&&!goesNow(courseOf(t)||{})))}
function joinWeek(t=Date.now()){const d=new Date(t).getDay();if(d&&d<6)return;for(const c of C)if(c.when==='week'&&goesNow(c)&&!inDuty(c.key))addDuty(c.key,{w:1})} // 週末だけ踏む所は、土日に、いっしょに踏む担当コースを入れたときに足す。w:ひとりでに足したもの
/* 担当の決まっていないコースは、となりのコースの担当の日に、だれも踏んでいないかを確かめる。答えは担当のタスクに残す（look）。r:[答え,時刻] */
const LOOK={o:'ほかの車両が踏んだ',p:'もう一人が踏んだ',m:'自分が踏んだ'},looks=()=>C.filter(c=>(c.early?!both(c):c.when==='pass'&&c.goes)&&!inDuty(c.key)).map(c=>{const t=tasks.find(t=>t.type==='course'&&(c.early?c.early.includes(t.c)&&(t.done||t.look?.[c.key]):c.goes(t.c)));return{c,t,r:t?.look?.[c.key]}}).filter(l=>l.t);
function setLook({c,t,r},v){t.look={...t.look,[c.key]:v?[v,Date.now()]:null};if(shift){if(v==='m')shift.stat[c.key]=2;else if(r?.[0]==='m'){if(!lax(c)&&trod(c))shift.stat[c.key]=1;else delete shift.stat[c.key]}saveShift()}saveTasks()}
const splits=()=>(plus?.s||[]).map(s=>({...s,T:s.c.map(k=>tasks.find(t=>t.type==='course'&&t.c===k&&!t.done&&!t.both))})).filter(s=>s.T.length>1&&s.T.every(Boolean)); // 二人で分けて踏むコースが、両方とも担当に入っているとき
function nextTask(){
  const L=sorted().filter(t=>!t.done),b=$('ntask'),was=b.hidden,A=looks().filter(l=>!l.r),q=!L[0]?.urgent&&A.find(l=>l.c.early)||!L.length&&A[0],t=!q&&L[0],g=shedNow();b.hidden=!tasks.length&&!g; // g:担当が全部終わったら、格納場所を出す
  const h=t?`<span>${t.urgent?'急ぎ':'次'}</span><strong>${esc(ttitle(t))}</strong><em>残り ${L.length}</em>`:q?`<span>確認</span><strong>${q.c.early?'早く終わったら':''}${esc((q.c.early?sname:cname)(q.c))}</strong><em>${L.length?`残り ${L.length}`:''}</em>`:g?`<span>格納</span><strong>${esc(shedName(g))}</strong><em>${tasks.length?'すべて完了':''}</em>`:'<span>タスク</span><strong>すべて完了</strong><em></em>';
  if(b.dataset.h!==h){b.dataset.h=h;b.innerHTML=h;b.classList.toggle('urgent',!!t?.urgent)}
  $('ntk').textContent=L.length||'';
  if(was!==b.hidden&&!$('top').hidden)resize();
}
const today0=()=>new Date().setHours(0,0,0,0);
function taskTab(keep){
  const L=sorted(),n=L.filter(t=>!t.done).length,Q=looks(),q=Q.filter(l=>!l.r).length,S=splits(),X=C.filter(c=>(c.when==='snow'||c.when==='week')&&goesNow(c)&&!inDuty(c.key)).length,U=L.some(t=>t.type==='course'&&(t.done||courseOf(t)&&trod(courseOf(t))))?[]:C.filter(c=>c.when==='all'&&!inDuty(c.key)); // U:担当コースを踏み始めるまで、一覧の最初に出す
  sheet(L.length?(n?`残り ${n} 件`:q?`確認 ${q} 件`:'すべて完了'):'今日のタスク',`<div class="two"><button data-a="duty">担当コースを選ぶ</button><button data-a="new">要請を追加</button></div>${canRead()?'<button class="wide" data-a="scan">配車表の写真から入れる</button>':''}${C.some(c=>c.when==='snow'||c.when==='week')?`<button class="wide" data-a="extra">降った時の分を足す<small>${X?`今日の担当に合う所が ${X}か所あります`:'道つけなど、雪が降った日だけ踏む所'}</small></button>`:''}
  ${S.map((s,i)=>`<div class="qbox"><p>${esc(s.n)}は、二人で踏む日が多い所です。自分の分だけにできます。</p><div class="trio">${s.T.map((t,j)=>`<button data-a="only" data-v="${i}:${j}">${esc((n=>n.startsWith(s.n)&&n.length>s.n.length?n.slice(s.n.length):n)(ttitle(t)))}だけ</button>`).join('')}<button data-a="only" data-v="${i}">両方</button></div></div>`).join('')}
  ${L.length?`<ul class="list">${U.length?`<li class="gh"><small>最初に、みんなで踏む所</small><b>${U.map(c=>esc(sname(c))).join('、')}</b>${shift&&U.some(trod)?`<small>自分で踏んだ分　${U.filter(trod).map(c=>`${esc(sname(c))} ${pct(c)}%`).join('、')}</small>`:''}</li>`:''}${L.map(t=>{const c=courseOf(t),i=tasks.indexOf(t),sub=[t.type==='course'?`担当コース${!c?'　地図には出ません':STEEP.test(c.key)&&c.low&&!c.poly?`　${/^シ/.test(c.key)?'上部だけ':/^や/.test(c.key)?'道路より上だけ':'平らな所だけ'}`:lax(c)&&!c.road?'　'+whenOf(c):''}`:`要請${t.from?'・'+t.from:''}`,t.type==='req'&&c?cname(c):'',t.done?`${hm(t.done)} 完了`:t.t<today0()?`${md(t.t)}から`:t.type==='req'?hm(t.t):'',...(!t.done&&c?[...dayOn(c.key).map(e=>`今日 ${e.h?e.h+' ':''}${e.n}`),notesOf(c.key).length?`注意 ${notesOf(c.key).length}件`:'']:[])].filter(Boolean).map(x=>`<i>${esc(x)}</i>`).join('');
    return`<li class="task${t.done?' done':''}"><button class="chk" data-a="chk" data-v="${i}" role="checkbox" aria-checked="${!!t.done}" aria-label="${esc(ttitle(t))}を完了にする"><svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg></button><button class="row" data-a="det" data-v="${i}"><span>${t.urgent&&!t.done?'<mark>急ぎ</mark>':''}${esc(ttitle(t))}<br><small class="sub">${sub}</small></span>${c&&mineT(t)&&shift?`<small>${pct(c)}%${!t.done&&nearly(c)?'<br>だいたい完了':''}</small>`:'<small></small>'}</button></li>`}).join('')}${Q.map((l,i)=>`<li class="qbox"><p><b>${esc(cname(l.c))}</b>${l.r?`${LOOK[l.r[0]]}（${hm(l.r[1])}）`:`${l.c.early?'二人のうち、早く終わった人が踏む所です。':'だれも踏んでいなければ踏む所です。'}${trod(l.c)?`ここまで、自分で ${pct(l.c)}% 踏みました。`:''}`}</p>${l.r?`<button class="link" data-a="look" data-v="${i}:">選び直す</button>`:`<div class="two"><button class="kw" data-a="look" data-v="${i}:${l.c.early?'p':'o'}">${LOOK[l.c.early?'p':'o'].replace('が','が<wbr>')}</button><button data-a="look" data-v="${i}:m">${LOOK.m}</button></div>`}</li>`).join('')}</ul>`
  :'<p>今日の担当コースと、パトロールや索道などから受けた要請をここに入れます。完了した時刻が日報に残ります。終わらなかったタスクは次の日に引き継ぎます。</p>'}${shedNow()?`<button class="wide" data-a="shed">格納　${esc(shedName(shedNow()))}<small>作業のあとに、車両を入れる所</small></button>`:''}${shift?'<div class="two"><button data-a="wx">この後の天気</button><button data-a="man">マニュアル</button></div>':''}`,{tabs:true,keep}); // はじめの画面のボタンは、作業中は押せないので、ここから開く
  act=(a,v)=>{if(a==='wx')wxSheet();if(a==='man')docsSheet();if(a==='shed')shedSheet();if(a==='duty')dutySheet();if(a==='scan')scanSheet();if(a==='extra')extraSheet();if(a==='new')reqForm();
    if(a==='look'){const[i,r]=v.split(':');setLook(Q[i],r);menu(true)}
    if(a==='only'){const[i,j]=v.split(':'),s=S[i],was=[...tasks];let say='';if(j==null)s.T.forEach(t=>t.both=1);else{const O=s.T.filter((_,k)=>k!=j);for(const t of O)dropDuty(t.c);const Y=C.filter(c=>c.early&&was.some(t=>t.w&&t.c===c.key)&&!inDuty(c.key));say=`${was.filter(t=>t.type==='course'&&!tasks.includes(t)&&!courseOf(t)?.early).map(t=>kname(t.c)).join('と')}を外しました${Y.length?`。${Y.map(sname).join('と')}は、早く終わった人が踏みます`:''}`}
      saveTasks();menu(true);if(say)toast(say,()=>{tasks=was;saveTasks();if(!$('sheet').hidden&&tab==='task')menu(true)})}
if(a==='chk'){const t=tasks[v],d=t.done,back=keepDay();setTask(t,!d);menu(true);toast(`${ttitle(t)}を${d?'未完了に戻しました':'完了にしました'}`,()=>{back();if(onTab('task'))menu(true)})}if(a==='det')openTask(tasks[v])};
}
/* 担当コースを選ぶ。「コース」と同じ、方面の順に並べる */
const CHK='<i><svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg></i>';
const lastDuty=()=>{const h=hist.find(h=>h.duty?.length);return h&&{h,K:h.duty.filter(k=>{const c=C.find(c=>c.key===k);return c?c.road||c.when==='day'||c.when==='pass':known(k)})}}; // 前回と同じにするとき、降った時や要請の分は入れない
function dutySheet(keep,idle){ // idle: アイドルの画面から開いたとき。終えたらアイドルの画面へ戻る
  const on=new Set(tasks.filter(t=>t.type==='course').map(t=>t.c)),prev=lastDuty(),L=dirs(C.filter(c=>on.has(c.key)||c.when!=='other'&&(cstat(c)!==3||lax(c)))),row=c=>`<li><button class="row" role="checkbox" aria-checked="${on.has(c.key)}" data-a="t" data-v="${c.i}"><span>${esc(sname(c))}${dirSub(c,true)}</span>${CHK}</button></li>`;
  sheet(`担当コース　${on.size}`,`${dirBar(L)}${prev?.K.length&&!on.size?`<button class="wide" data-a="prev">前回（${md(prev.h.start)}）と同じ ${prev.K.length} コースにする</button>`:''}${canRead()?'<button class="wide" data-a="scan">配車表の写真から入れる</button>':''}<ul class="list pick dl">${L.map(g=>{const A=g.L.filter(c=>c.when==='all'&&!on.has(c.key));return g.L.length?dirHead(g)+g.L.filter(c=>!A.includes(c)).map(row).join('')+(A.length?`<li class="gh"><span>${A.map(c=>esc(sname(c))).join('、')}</span><small>担当コースに散る前に、みんなで踏む所です。選ばなくても、踏んだ分は記録に残ります</small></li>`:''):''}).join('')}${byName().filter(k=>on.has(k)).map(k=>`<li><button class="row" role="checkbox" aria-checked="true" data-a="n" data-v="${esc(k)}"><span>${esc(kname(k))}　<small class="sub">地図には出ません</small></span>${CHK}</button></li>`).join('')}</ul><div class="stick"><button class="pri wide" data-a="ok">${idle?'決める':'タスクに戻る'}</button></div>`,{keep,full:true});
  act=(a,v)=>{if(a==='ok'){if(idle)closeSheet();else{tab='task';menu()}return}if(a==='scan'){scanSheet();return}
    const k=a==='t'?C[v].key:v,off=a==='n'||a==='t'&&on.has(k),back=off&&keepDay();
    if(a==='prev'){prev.K.forEach(k=>addDuty(k));joinWeek()}if(off)dropDuty(k);else if(a==='t'){addDuty(k);if(!lax(C[v]))joinWeek()}
    saveTasks();dutySheet(true,idle);if(off)toast(`${kname(k)}を外しました`,()=>{back();if(!$('sheet').hidden&&$('shead').textContent.startsWith('担当コース'))dutySheet(true,idle);else if(onTab('task'))menu(true)})};
}
function extraSheet(){ // いつもの担当に、降った時の分と、週末だけの分を足す
  const L=byDir(C.filter(c=>c.when==='snow'||c.when==='week')),on=L.filter(goesNow),off=L.filter(c=>!on.includes(c)),todo=on.filter(c=>c.when==='snow'&&!inDuty(c.key)),row=c=>`<li><button class="row" role="checkbox" aria-checked="${inDuty(c.key)}" data-a="t" data-v="${c.i}"><span>${esc(cname(c))}${c.tip||c.when==='week'?`<br><small class="sub">${c.when==='week'?`<i>${WHEN.week}</i>`:''}${c.tip?`<i>${esc(c.tip)}</i>`:''}</small>`:''}</span>${CHK}</button></li>`;
  sheet('降った時の分を足す',`<p>入れた日だけ、残りのコースに数えます。</p>${todo.length>1?`<button class="wide kw" data-a="all">今日の担当に合う<wbr> ${todo.length}か所を<wbr>まとめて入れる</button>`:''}<ul class="list pick">${on.length?`<li class="gh"><b>今日の担当に合う所</b></li>${on.map(row).join('')}<li class="gh"><b>そのほか</b></li>`:''}${off.map(row).join('')}</ul><button class="pri wide" data-a="ok">タスクに戻る</button>`,{keep:$('shead').textContent==='降った時の分を足す'});
  act=(a,v)=>{if(a==='ok'){tab='task';menu();return}if(a==='all')todo.forEach(c=>addDuty(c.key));const c=a==='t'&&C[v],off=c&&inDuty(c.key),back=off&&keepDay();if(c)off?dropDuty(c.key):addDuty(c.key);saveTasks();extraSheet();
    if(off)toast(`${cname(c)}を外しました`,()=>{back();if(!$('sheet').hidden&&$('shead').textContent==='降った時の分を足す')extraSheet();else if(onTab('task'))menu(true)})};
}
function reqForm(t,idle){
  const e=t||{type:'req',text:'',from:'',c:'',urgent:false,t:Date.now(),done:null};let u=!!e.urgent,pos=e.x!=null?[e.x,e.y]:null;
  const froms=[...new Set([...radio.map(r=>r.g),...radio.map(r=>r.name),...tasks.map(q=>q.from)].filter(Boolean))];
  const QK=t?[]:byDir(C.filter(c=>c.when==='req')); // 要請のときだけ踏むコースは、押すだけで入れられる
  sheet(t?'要請を直す':'要請を追加',`${QK.length?`<div class="quickc">${QK.map(c=>`<button data-a="q" data-v="${c.i}">${esc(cname(c))}</button>`).join('')}</div>`:''}<label for="rtx">内容</label><textarea id="rtx" maxlength="200" placeholder="例：降り場前の段差をならす">${esc(e.text)}</textarea>
  <label for="rfr">だれから</label><input type="text" id="rfr" maxlength="30" list="froms" value="${esc(e.from||'')}" placeholder="例：パトロール"><datalist id="froms">${froms.map(f=>`<option value="${esc(f)}">`).join('')}</datalist>
  <label for="rco">コース</label><select id="rco"><option value="">指定なし</option>${dirOpts(e.c)}</select>
  <div class="fld"><span>急ぎ<small>一覧と画面上部の先頭に出します</small></span><button class="sw" role="switch" data-a="u" aria-checked="${u}" aria-label="急ぎ"></button></div>
  ${veh||pos?`<div class="fld"><span>場所をつける<small>${pos?'つけてあります':'今いる場所を地図に出します'}</small></span><button class="sw" role="switch" data-a="p" aria-checked="${!!pos}" aria-label="場所をつける"></button></div>`:''}
  <p id="rerr" class="err" hidden>内容を入れてください。</p><button class="pri wide" data-a="save">保存</button>${idle?'<button class="wide" data-a="more">保存して、もう1件入れる</button>':''}`,{});
  act=(a,_,b)=>{
    if(a==='q'){const c=C[_];$('rtx').value=`${cname(c)}を圧雪`;$('rco').value=c.key;if(!$('rfr').value.trim()&&c.from)$('rfr').value=c.from;$('rerr').hidden=true;return}
    if(a==='u'){u=!u;b.setAttribute('aria-checked',u)}
    if(a==='p'){pos=pos?null:[veh?.x??e.x,veh?.y??e.y];b.setAttribute('aria-checked',!!pos)}
    if(a==='save'||a==='more'){const text=$('rtx').value.trim();if(!text){$('rerr').hidden=false;$('rtx').focus();return}
      Object.assign(e,{text,from:$('rfr').value.trim(),c:$('rco').value,urgent:u,x:pos?.[0],y:pos?.[1]});if(!t){e.id='t'+Date.now();e.t=Date.now();tasks.push(e)}saveTasks();if(a==='more')reqForm(null,true);else if(idle)closeSheet();else{tab='task';menu()}toast(t?'要請を直しました':'要請を追加しました')}
  };
}
function openTask(t){
  const c=courseOf(t);
  sheet(ttitle(t),`<p>${t.type==='course'?'担当コース':`要請　${esc(t.from||'')}　${md(t.t)} ${hm(t.t)}`}${c&&t.type==='req'?`<br>${esc(cname(c))}`:''}${t.done?`<br>${md(t.done)} ${hm(t.done)} に完了`:''}</p>
  <button class="pri wide" data-a="chk">${t.done?'未完了に戻す':'完了にする'}</button><div class="two">${c||t.x!=null?'<button data-a="map">地図で見る</button>':''}${t.type==='req'?'<button data-a="edit">内容を直す</button>':''}<button class="danger" data-a="del">タスクから外す</button></div>${t.x!=null&&shift?aimButtons(t.id):''}${c?dayBox(c.key)+noteBox(c.key):''}`,{short:true});
  act=a=>{if(aimAct(a,t.id))return;
    if(a==='chk'){setTask(t,!t.done);tab='task';menu()}if(a==='notes')notesSheet();if(a==='dayon')daysSheet(c.key);
    if(a==='edit')reqForm(t);
    if(a==='map'){closeSheet();setFollow(false);fit(t.x!=null?[t.x-150,t.y-150,t.x+150,t.y+150]:boundsOf(c),50)}
    if(a==='del'){tasks=tasks.filter(q=>q!==t);saveTasks();tab='task';menu();toast('タスクから外しました',()=>{tasks.push(t);saveTasks();if(!$('sheet').hidden&&tab==='task')menu(true)})}
  };
}

/* ---------- 配車表の写真 ---------- */
// 写真は、この端末の中だけで読む（read.js）。読むためのファイルは、はじめて使うときに取り込み、あとは圏外でも使える
const RSTORE='read-1',RF={js:['ocr/ort.wasm.min.js',142930],chars:['ocr/chars.json.gz',14596],wasm:['ocr/ort-wasm-simd.wasm.gz',2790686],det:['ocr/det.onnx.gz',3553428],rec:['ocr/rec.onnx.gz',7141165]},RSUM=Object.values(RF).reduce((s,f)=>s+f[1],0);
const canRead=()=>!framed&&!shift?.demo,tooOld=()=>!self.DecompressionStream||!self.WebAssembly?.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]));
let plans=[]; // 読み取った配車表 {id,day,at:出勤の時刻,rows:[{n:氏名,k:'休',v:車両の番号,t:場所,q:確かめる欄,g:写真での位置,b:格納の字}],me:自分の行（-1 はいない）,v:乗る車両,c:[コース] か null（場所の言葉が分からない）,used:入れた時刻}
let job=null;     // 読み取り中の Worker
const savePlans=()=>saveKV('plans',plans);
const VAR={冨:'富',增:'増',渕:'淵',渊:'淵',齊:'斉',齋:'斉',斎:'斉',髙:'高',﨑:'崎',嵜:'崎',澤:'沢',邊:'辺',邉:'辺',廣:'広',濱:'浜',嶋:'島',櫻:'桜',國:'国',眞:'真',會:'会'},kin=s=>[...String(s||'').normalize('NFKC').replace(/\s/g,'')].map(c=>VAR[c]||c).join(''),sur=s=>String(s||'').trim().split(/\s+/)[0]; // 字体の違う同じ名字を、同じとみなす
/* 「場所」の言葉とコースを結び付ける。「山DE」はやまびこDとE、「B-C」はBからC */
const flat=s=>String(s).normalize('NFKC').replace(/\(.*?\)|ゲレンデ|コース|[\s・.。]/g,'').replace(/日陰/g,'日影').replace(/唐沢/g,'柄沢').replace(/いせみや/g,'伊勢宮').replace(/こけなし/g,'小毛無').replace(/ぶな/g,'ブナ').replace(/^やま(?!びこ)/,'山').replace(/の/g,'ノ').replace(/([A-E])[ー‐‑–—―−~〜](?=[A-E])/g,'$1-'),FAM={山:'やまびこ',山びこ:'やまびこ',ヤマビコ:'やまびこ',小毛:'小毛無',尾根:'シュナイダー',林:'林間',ユート:'ユートピア',クロス:'クロカン',クロスカントリー:'クロカン'},ALT={ショートカット:['林間コース（ショートカット）'],林間ショートカット:['林間コース（ショートカット）'],水無A:['水無ゲレンデA（通路）','水無ゲレンデAコース'],ユートピア:['ユートピアBコース']}, // 「ユートピア」は、毎日踏むほうのB
  WAIT=/^(自宅)?(タイキ|たいき|待機)$/,CLK=/^\d{1,2}(:\d\d|時半?)$/,NONE=/^((自宅)?(タイキ|たいき|待機)|休|休み|車庫|整備|予備|除雪|ジャンプ台|\d{1,2}(:\d\d|時半?)|[ー\-一]|W|w|ウ[ィイ]ンチ)$/,WINCH=/^(W|w|ウ[ィイ]ンチ)$/; // WINCH:ウインチの班は、担当を自分たちで決める。コースは入れず、本人が日報で選ぶ　CLK:場所の前に書いてある時刻（7:00 ジャンプ台）
const offDay=r=>!!r&&(!!r.k||WAIT.test(flat(r.t||''))),halfOf=r=>r&&!offDay(r)&&{P:'午後休み',A:'午前休み'}[r.h]||'', // 待機の人は自宅にいて現場に出ないので、休みと同じに扱う
  offAt=(p,r)=>offDay(r)||!!r&&!!p?.at&&r.h===(parseInt(p.at)<12?'A':'P'); // その配車で休みか。2:30 出勤の表では、午前休みの人は出ないので「休み」。時刻が分からない表では、半日の休みだけでは決めない
/* 略語を、正式な呼び名に直して出す。分からない言葉は推測で直さず、書いてあるまま出して、呼び名を決めてもらう */
const PLACE=['やまびこ','小毛無','ブナ林','水無','湯の峰','上ノ平','パラダイス','林間','シュナイダー','チャレンジ','ユートピア','カンダハー','日影','牛首','黒鞍','伊勢宮','長坂','クマタカ','柄沢','スカイライン','カモシカ','タヌキ','ウサギ','キツネ','グランプリ','ジャンピング','向林','はちまん','青木','クロカンコース'],ABC=/^(.+?)([A-E](?:-?[A-E])*)$/,AE=/^[A-E](-?[A-E])*$/,SEP=/([\s、,，・･／/+&＋＆()（）]+)/;
const abcOf=s=>{const S=new Set();s.split('').forEach((c,i,A)=>{if(c!=='-'){S.add(c);return}for(let j=A[i-1].charCodeAt(0);j<=A[i+1].charCodeAt(0);j++)S.add(String.fromCharCode(j))});return[...S]}; // 「B-D」は、B、C、D
const baseOf=x=>{const f=flat(own(FAM,x)?FAM[x]:x==='ユ'?'ユートピア':x),L=PLACE.filter(n=>flat(n)===f),M=L.length||f.length<2?L:PLACE.filter(n=>flat(n).startsWith(f));return M.length===1?M[0]:null}; // 「チャレ」のような、はじめの2字以上が1つの名前だけに合うものも直す
function longWord(w){ // null:分からない
  if(own(set.say||{},w))return set.say[w];if(WINCH.test(w))return'ウインチ';if(AE.test(w))return longWord('やまびこ'+w); // 「BC」のように字だけなら、やまびこ
  if(!w||NONE.test(w))return null;const n=baseOf(w);if(n)return n;
  const d=/^(.+)方面$/.exec(w),dn=d&&longWord(d[1]);if(d)return dn?dn+'方面':null; // 「長坂・方面」は「長坂方面」
  const m=ABC.exec(w),b=m&&baseOf(m[1]),K=lookWord(w);if(b&&K?.length)return b+abcOf(m[2]).join('・');
  return K?.length===1?cut(kname(K[0])):null;
}
function placeParts(t){ // [{x:書いてある字,w:見比べる形,n:呼び名,s:区切り}]
  t=String(t||'').trim();const w=flat(t),n=/[()（）]/.test(t)?null:longWord(w);if(n||!SEP.test(t))return[{x:t,w,n}];
  return t.split(SEP).reduce((L,x,i)=>{const p=i%2?{x,s:true}:{x,w:flat(x),n:longWord(flat(x))},q=L.at(-2),j=!p.s&&(p.w==='方面'||AE.test(p.w))&&q?.n&&longWord(q.w+p.w);if(j){L.pop();Object.assign(q,{x:q.x+x,w:q.w+p.w,n:j})}else L.push(p);return L},[]); // 「山D、E」や「山 DE」は、続けて「山DE」と読む
}
const placeName=t=>placeParts(t).map((p,i,L)=>p.s?/^\s+$/.test(p.x)&&L[i-1].n&&L[i+1].n?'、':p.x:p.n||p.x).join('');
const placeHtml=t=>placeParts(t).reduce((o,p)=>{if(p.s&&/^[\s、,，]+$/.test(p.x)){if(CLK.test(o.at(-1)))o[o.length-1]+='\u00a0';else o.push('')}else o[o.length-1]+=p.n||p.x;return o},['']).filter(Boolean).map(x=>`<bdi>${esc(x)}</bdi>`).join(' '); // 名前ごとに分け、折り返すときは名前の間で折り返す。時刻は、うしろの場所と離さない
const oddWords=L=>{const M=new Map();for(const t of L)for(const p of placeParts(t))if(p.w&&!p.s&&!NONE.test(p.w)&&!/^([ -~]|夏道|林道|山頂|研修)$/.test(p.w)&&(!p.n||own(set.say||{},p.w)))M.set(p.w,p.x);return[...M]}; // 呼び名が分からない言葉と、呼び名を決めてもらった言葉 [見比べる形,書いてある字]
function lookWord(w,raw){ // null:分からない　[]:コースではない　raw:決めてもらった呼び名は使わない
  const W=set.words||{};if(own(W,w))return W[w].filter(known);if(NONE.test(w))return[];if(AE.test(w)&&!own(set.say||{},w))return lookWord('やまびこ'+w,raw);
  if(!raw&&own(set.say||{},w)){const K=lookWord(flat(set.say[w]),true);if(K?.length)return K}
  for(const T of[plus?.w||{},ALT]){const x=own(T,w)?w:own(T,FAM[w])?FAM[w]:'';if(!x)continue;const R=T[x].filter(k=>C.some(c=>c.key===k)),O=R.length?R:T[x].filter(known);if(O.length)return O}
  if(/.方面$/.test(w))return lookWord(w.slice(0,-2));const n=baseOf(w);return findWord(w,C.filter(c=>c.road||!lax(c)))??findWord(w,C)??(n&&flat(n)!==w?findWord(flat(n),C):null); // 毎日踏まない所は、ほかに合うコースがないときだけ
}
function findWord(w,D){
  const all=C.map(c=>({k:c.key,n:[flat(cname(c)),flat(c.key)]})),L=all.filter(c=>D.some(d=>d.key===c.k)),E=byName().map(k=>({k,n:[flat(k),flat(kname(k))]})),of=(L,x)=>L.filter(c=>c.n.includes(x)).map(c=>c.k),is=x=>[...of(L,x),...of(E,x)],z=FAM[w]||w,same=of(all,z),main=same.filter(k=>!/[(（]/.test(k)),bare=of(E,z);if(main.length)return main;if(bare.length)return bare;if(same.length)return same; // 「林間」は、かっこの付かないほうのコース。地図に線がなければ、名前だけで出す
  const m=ABC.exec(w);
  if(m){const b=FAM[m[1]]||(m[1]==='ユ'?'ユートピア':m[1]),R=abcOf(m[2]).map(c=>is(b+c)[0]);return R.every(Boolean)?R:null}
  const f=L.filter(c=>c.n.some(n=>n.startsWith(z))),g=f.filter(c=>c.n.some(n=>n.startsWith(z)&&/^([A-E]|東|西)$/.test(n.slice(z.length))));if(g.length)return g.map(c=>c.k);
  const s=f.flatMap(c=>c.n.filter(n=>n.startsWith(z))).sort((a,b)=>a.length-b.length)[0];if(z.length>1&&f.length>1&&f.every(c=>c.n.some(n=>n.startsWith(s))))return f.filter(c=>c.n.includes(s)).map(c=>c.k); // 「チャレ」は、「チャレンジ」と「チャレンジ39度のカベ」のうち、もとの名前のほう
  if(z.length>1&&f.length===1)return[f[0].k];const h=L.filter(c=>c.n.some(n=>n.includes(z)));if(z.length>2&&h.length===1)return[h[0].k];const x=z.length>1?E.filter(c=>c.n[0].includes(z)):[];return x.length===1?[x[0].k]:null;
}
function wordCourses(t){const w=flat(t);if(!w)return[];const a=lookWord(w);if(a)return withWays(a);const R=placeParts(t).filter(p=>p.w).map(p=>lookWord(p.w));return R.length&&R.every(Boolean)?withWays(R.flat()):null}
const withWays=K=>uniq([...K,...C.filter(c=>c.mate?.some(k=>K.includes(k))||c.way&&c.when==='day'&&c.goes&&K.some(c.goes)||allIn(c,K)).map(c=>c.key)]),allIn=(c,K)=>!!c.early&&c.early.every(k=>K.includes(k)); // 毎日踏む道は、いっしょに踏むコースの担当に付ける。二人で分けるコースを一人で踏むなら、早く終わった人の分も付ける
function readWords(){ // 読むときの候補にする言葉
  const AB='ABCDE',S=new Set(['タイキ','待機','自宅待機','パラ','スカ','ジャンプ台','チャレ','尾根','林','林間','車庫','整備','予備','除雪','クロス','クロカン','パーク','夏道','山頂','W','ウインチ','ウィンチ','方面','やまびこ','小毛','ファミリー','ブナ','ぶな','ぶな林','ユートピア','水無','日影','長坂','青木',...Object.keys(plus?.w||{}).map(k=>k.replace(/ノ/g,'の'))]),fam={};
  for(const n of[...C.flatMap(c=>[cname(c),c.key]),...byName()]){const w=n.normalize('NFKC').replace(/\(.*?\)|ゲレンデ|コース|\s/g,'');if(!/\p{L}/u.test(w)||w.length>12)continue;S.add(w);S.add(w.replace(/ノ/g,'の'));const m=/^(.+)([A-E]|東|西)$/.exec(w);if(m)(fam[m[1]]??=new Set()).add(m[2])}
  for(const[b,L]of Object.entries(fam))for(const n of[b,...Object.keys(FAM).filter(k=>FAM[k]===b)]){S.add(n);const A=[...AB].filter(c=>L.has(c));A.forEach((x,i)=>{S.add(n+x);A.slice(i+1).forEach((y,j)=>{S.add(n+x+y);S.add(`${n}${x}-${y}`);A.slice(i+j+2).forEach(z=>S.add(n+x+y+z))})})}
  [...AB].forEach((x,i)=>{S.add(x);[...AB].slice(i+1).forEach((y,j)=>{S.add(x+y);S.add(`${x}-${y}`);[...AB].slice(i+j+2).forEach(z=>S.add(x+y+z))})}); // やまびこは、「A」「BC」のように字だけで書く日もある
  for(const k of[...Object.keys(set.words||{}),...Object.keys(set.say||{})])S.add(k);return[...S];
}
const startOf=p=>onDay(p.day,p.at?p.at.padStart(5,'0'):''),close1=p=>startOf(p)+(p.at?20:24)*36e5,ran1=h=>!h.demo&&!h.man,again=t=>{const d=new Date(t).setHours(0,0,0,0);return hist.some(h=>ran1(h)&&h.start<t&&h.end>=d)}; // again:その日に、もう走っているか
const LEAD=4*36e5,open1=(p,t=Date.now())=>startOf(p)-(p.at?p.day===ymd(t)&&!again(t)?LEAD:36e5:0); // その日のはじめの出動は、出勤の4時間前から、その日の配車表で始める。前の日のうちと、同じ日の2回目からは、1時間前から。それより早ければ、配車のない出動とみて、次の分の車両とタスクを出さない
const planAt=t=>plans.filter(p=>t<close1(p)&&t>=startOf(p)-LEAD&&open1(p,t)<=t).sort((a,b)=>startOf(b)-startOf(a))[0],planOf=s=>s.pl&&plans.find(p=>p.id===s.pl)||planAt(s.start); // s.pl:時間より早くても、この配車表の分だと本人が選んだもの
/* はじめの画面に出す配車表。今日の分の作業を終えたら（休みの日と、始まりから8時間たったあとも）、読み込んである次の分に移る。次の分がなければ、今日の分のまま。車両と担当コースは、その分の時間が近づいてから入れる */
const ranOn=p=>{const a=startOf(p)-LEAD,z=close1(p);return hist.some(h=>ran1(h)&&(h.pl===p.id||h.start>=a&&h.start<z&&planOf(h)===p))},spent=p=>p.me===-1||offAt(p,mine(p))||Date.now()>startOf(p)+(p.at?8:20)*36e5||ranOn(p);
const nextPlan=()=>{const t=Date.now(),L=plans.filter(p=>t<close1(p)).sort((a,b)=>startOf(a)-startOf(b));return L.find(p=>!spent(p))||L.at(-1)};
const ripe=p=>!!p&&(shift?planOf(shift)===p:nextPlan()===p&&open1(p)<=Date.now()); // この配車表の車両と担当コースを、いま入れるか
const notYet=()=>{const t=Date.now(),p=canRead()&&nextPlan();return p&&p.me!=null&&p.day===ymd(t)&&!again(t)&&!spent(p)&&open1(p)>t&&(p.v||p.c?.length||isW(mine(p)))?p:null}; // 今日はじめての出動なのに、今日の配車表の時間より、ずっと早いとき
const dayName=p=>p.day===ymd(Date.now())?'今日':p.day===ymd(onDay(ymd(Date.now()),'12:00')+864e5)?'明日':md(onDay(p.day,'12:00')),planWhen=p=>`${dayName(p)}${p.at?`　${p.at} 出勤`:''}`,mine=p=>p.rows[p.me];
/* 配車表の出勤の時刻を、日報の勤務時間に入れる。f.ai:配車表から入れた時刻。手で直したり消したりした時刻は変えない */
const inAt=p=>{const r=mine(p);return!p.at||!r||offAt(p,r)?'':p.at.padStart(5,'0')}; // 休みの半日に当たる時刻は入れない
function planFor(s){ // その記録の勤務に当たる配車表。1枚の時刻は、その日のはじめの出動にだけ使う
  const O=(shift&&!shift.demo?[...hist,shift]:hist).filter(o=>o.id!==s.id&&!o.demo);if(s.man)return plans.filter(p=>p.day===s.day&&!O.some(o=>planAt(o.start)===p)).sort((a,b)=>startOf(a)-startOf(b))[0];
  const p=s.pl?null:planAt(s.start);return p&&!O.some(o=>o.start<s.start&&planOf(o)===p)?p:null;
}
function clockIn(s){ // 変えたら true
  if(!canRead()||s.demo)return false;const f=s.f??={};if(f.in?f.in!==f.ai:f.ai)return false;
  const p=planFor(s),t=p?inAt(p):'';if(t===(f.in||''))return false;if(t)f.in=f.ai=t;else{delete f.in;delete f.ai}return true;
}
function clockAll(p){ // 配車表を入れたとき。作業中のものと、その日に終えた、まだ印刷していない日報に入れる
  if(shift&&clockIn(shift))saveShift();const L=hist.filter(h=>!h.demo&&(h.man?h.day===p.day:planAt(h.start)===p)&&!Object.values(h.f?.per||{}).some(q=>q.out)).filter(clockIn);if(L.length){for(const h of L)if(h.man)manTime(h);hist.sort((a,b)=>b.start-a.start);saveKV('hist',hist)}
}
/* 格納：作業のあとに、車両を入れる車庫。配車表の右の端に、車庫の名前の頭の1字で書いてある */
const SHEDS=['上','北','柄'],shedName=(b,short)=>{ // 端末にある名前（コースとスタンド）から、頭の字が合うものを選ぶ。1つに決まらないときと、ほかの字は、推測で直さず、書いてあるまま出す
  if(!SHEDS.includes(b))return b||'';for(const L of[PLACE,stands().map(s=>s.n)]){const M=new Map();for(const n of L)if(n.startsWith(b)){const k=flat(n).replace(/車庫$/,'');if(!M.has(k)||/ノ/.test(n))M.set(k,n.replace(/車庫$/,''))}if(M.size)return M.size>1?b:[...M.values()][0]+(short?'':'車庫')}return b};
const shedRow=()=>{const p=shift&&canRead()&&planOf(shift),r=p&&mine(p);return r&&!offAt(p,r)?r:null},shedNow=()=>shift?shedRow()?.b||shift.b||'':''; // 配車表に書いていない日は、自分で選んだもの（shift.b）
const junk=(t,c)=>c<.65&&!/[ぁ-ヿ㐀-鿿]/.test(t)&&placeParts(t).every(q=>!q.n); // はっきり読めず、意味のある字が1つもないもの
const sameCrew=(a,b)=>{const N=Math.max(a.rows.length,b.rows.length);return N>3&&a.rows.filter(r=>b.rows.some(q=>kin(q.n)===kin(r.n)&&q.v===r.v&&!q.k===!r.k)).length>=.8*N},twin=(p,q)=>q.id!==p.id&&q.day===p.day&&(q.at===p.at||(!q.at||!p.at)&&sameCrew(p,q)); // 同じ配車表を読み直したもの
function splitShed(p){ // 39版までに読んだ配車表は、格納の字が場所の後ろに付いている。2人より多く付いていれば、分けて持つ
  if(p.rows.some(r=>'b'in r))return false;const X=p.rows.map(r=>/^(.*)[\s]([上北柄朽])$/.exec(r.t||''));if(X.filter(Boolean).length<3)return false;
  p.rows.forEach((r,i)=>{if(X[i]){r.t=X[i][1].trim();r.b=X[i][2].replace('朽','柄');if(junk(r.t,r.q?.includes('場所')?0:1))r.t=''}else if(!offDay(r))r.b=''});if(mine(p)&&!p.c?.length)p.c=wordCourses(mine(p).t);return true;
}
function shedSheet(){ // 自分の格納場所を選ぶ
  const r=shedRow(),v=shedNow(),set1=(b,w=shift.b)=>{const q=r?.b;if(r){if(b)r.b=b;else r.b='';r.q=r.q?.filter(x=>x!=='格納');delete shift.b;savePlans()}else if(b)shift.b=b;else delete shift.b;saveShift();idleHud();nextTask();return()=>{if(r){if(q==null)delete r.b;else r.b=q;savePlans()}if(w)shift.b=w;else delete shift.b;saveShift();idleHud();nextTask()}};
  sheet('格納場所',`<p>作業のあとに、車両を入れる所です。${r?.b?'配車表から入っています。':'配車表に書いてある日は、読み込むと入ります。'}</p><div class="opts one">${uniq([...SHEDS,...(v?[v]:[])]).map(b=>`<button data-a="b" data-v="${esc(b)}" aria-pressed="${b===v}">${esc(shedName(b))}</button>`).join('')}<button data-a="b" data-v="" aria-pressed="${!v}">記入なし</button></div>`,{short:true});
  act=(a,b)=>{if(b===v){closeSheet();return}const undo=set1(b);closeSheet();toast(b?`格納場所を、${shedName(b)}にしました`:'格納場所を、記入なしにしました',undo)};
}
const planText=p=>{const r=mine(p);return p.me===-1?'自分の行はありません':offAt(p,r)?'休み':[p.v&&carNo(p.v),p.c?.length?nipGroups(p.c).map(g=>g.n).join('、')||p.c.map(kname).join('、'):placeName(r.t)].filter(Boolean).join('　')||'車両とコースの記入なし'};
function planHud(){const p=canRead()&&nextPlan(),b=$('splan');b.hidden=!p;$('stext').hidden=!!p;$('sread').hidden=!canRead();dayHud();if(p)b.innerHTML=`<span>${dayName(p)}の担当${p.at&&!offAt(p,mine(p))?`　${p.at} 出勤`:''}${halfOf(mine(p))?`　${halfOf(mine(p))}`:''}${mine(p)?.b&&!offAt(p,mine(p))?`<i>格納 ${esc(shedName(mine(p).b,1))}</i>`:''}</span><b>${esc(planText(p))}</b>`}
function usePlan(p){ // 車両と担当コースを入れる。作業中は、担当コースだけ。返すのは、知らせる文章と取り消し
  const r=mine(p),rest=offAt(p,r),K=rest?[]:(p.c||[]).filter(known),was={tasks,cp:JSON.stringify(cp),stat:shift&&JSON.stringify(shift.stat),list:[...fleet],home,cur:mach.id,blank:fleet.find(m=>!m.name)},t=Date.now(),said=[],soon=!shift&&open1(p)>t,since=Math.max(today0(),...(shift?[]:hist.map(h=>ran1(h)&&h.end||0)));p.used=t;if(soon)p.pre={v:mach.id,tasks:structuredClone(tasks)};else delete p.pre;savePlans(); // soon:本人が選んで、時間より早く入れる　p.pre:入れる前の車両とタスク。始動を取り消したときに戻す
  if(p.v&&!rest&&!shift){const n=carNo(p.v);let m=fleet.find(x=>x.name===n);if(!m&&was.blank)(m=was.blank).name=n;if(!m){const{ge,o1,o2,idle}=mach;m={...MACH,id:'v'+t,name:n,at:t,ge,o1,o2,idle,log:[]};fleet=[...fleet,m]}mach=m;said.push(n)}
  if(K.length){tasks=tasks.filter(q=>q.type!=='course'||K.includes(q.c)||shift&&q.done||q.t>=since&&C.some(c=>c.key===q.c&&!c.road&&lax(c)));for(const k of K){if(!tasks.some(q=>q.type==='course'&&q.c===k))tasks.push({id:'t'+t+k,type:'course',c:k,t,done:null,...(C.some(c=>c.key===k&&(allIn(c,K)||c.mate?.some(q=>K.includes(q))))?{w:1}:{})});if(cp[k]?.skip)cp[k].skip=false;if(shift?.stat[k]===3)delete shift.stat[k]}joinWeek(onDay(p.day,'12:00'));said.push(K.length<3?K.map(kname).join('と'):`担当コース ${K.length}つ`)}else if(!rest&&isW(r)){tasks=tasks.filter(q=>q.type!=='course'||shift&&q.done||q.t>=since);said.push('ウインチ')} // 前の日の担当を残さない
  const put=()=>{if(shift)saveShift();saveKV('cp',cp);saveTasks();saveMach();layout()};put();
  return[(said.length?`配車表から、${said.join('と')}を入れました`:'配車表を入れました')+(r?.b&&!rest?`。格納は、${shedName(r.b)}です`:''),said.length?()=>{tasks=was.tasks;cp=JSON.parse(was.cp);if(shift&&was.stat)shift.stat=JSON.parse(was.stat);fleet=was.list;if(was.blank&&said[0]===was.blank.name)was.blank.name='';home=was.home;if(!shift)mach=car(was.cur);put()}:null];
}
function autoPlan(mute){ // 出勤の時間が近づいたら、始める前に入れる　mute:作業を終えた直後は、知らせを出さない
  if(!canRead()||shift||still())return;const p=nextPlan();if(p&&!p.used&&p.me!=null&&ripe(p)){const[m,u]=usePlan(p);if(u&&!mute)toast(m,u)}else planHud();
}
function askDay(p){ // 今日の配車表の時間より、ずっと早く始めるとき。配車のない出動なのか、配車表の時刻が違うのかは分からないので、確かめる
  sheet('どちらで始めますか？',`<p>今日の配車表は、<b>${esc(p.at)} 出勤</b>です。その時間より早いので、どちらの分で始めるかを選んでください。</p><button class="pri wide" data-a="plan">配車表の担当で始める<small>${esc(planText(p))}</small></button><button class="wide" data-a="none">配車なしで始める<small>${esc(cn(mach))}</small></button>`,{short:true});
  act=a=>{closeSheet();if(a==='plan')usePlan(p);begin(a==='plan'?p.id:'')};
}
function putBack(old){ // 時間より早く入れた車両とタスクを、入れる前に戻す　old:49版までは、今日の分を終えると次の日の分を先に入れていたので、はじめに開いたときに戻す
  const t=Date.now(),l=old&&hist.find(ran1),v=l?.cars?.filter(c=>c.v&&c.eng?.length).sort((a,b)=>b.eng.at(-1).on-a.eng.at(-1).on)[0]?.v;let n=0;
  for(const p of plans){const q=p.pre;if(!q)continue;delete p.pre;n=1;if(open1(p)<=t||ranOn(p))continue;
    mach=car(fleet.some(m=>m.id===v)?v:q.v);tasks=[...q.tasks.filter(o=>!l||o.type!=='course'||!(o.t>=l.end)),...tasks.filter(o=>o.type!=='course'&&!q.tasks.some(x=>x.id===o.id))];delete p.used}
  if(n){savePlans();saveTasks();saveMach()}
}
setInterval(()=>{if($('sheet').hidden)autoPlan()},30000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&$('sheet').hidden)autoPlan()});
async function readFiles(say){ // say:取り込んだ割合
  const c=await self.caches?.open(RSTORE).catch(()=>null),out={};let n=0;
  for(const[k,[u,z]]of Object.entries(RF)){
    let b=await c?.match(u).then(r=>r?.blob());
    if(!b){const r=await fetch(u,{cache:'no-cache'});if(!r.ok)throw 0;const R=r.body.getReader(),P=[];for(let m=0,q;!(q=await R.read()).done;){P.push(q.value);m+=q.value.length;say(Math.min(1,(n+m)/RSUM))}
      b=new Blob(P);await c?.put(u,new Response(b,{headers:{'Content-Type':r.headers.get('Content-Type')||'application/octet-stream'}})).catch(()=>{})}
    n+=z;if(k==='js')continue;const h=new Uint8Array(await b.slice(0,2).arrayBuffer());out[k]=await(h[0]===31&&h[1]===139?new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))):b).arrayBuffer(); // 配る側が、先に元に戻していることもある
  }
  self.caches?.keys().then(L=>L.forEach(n=>{if(n.startsWith('read-')&&n!==RSTORE)caches.delete(n)}));return out; // 前の版のファイルは消す
}
async function openPic(f,max){ // 写真を、長い辺が max までの大きさで開く
  const u=URL.createObjectURL(f),i=new Image();await new Promise((r,x)=>{i.onload=r;i.onerror=x;i.src=u}).finally(()=>URL.revokeObjectURL(u));const k=Math.min(1,max/Math.max(i.naturalWidth,i.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(i.naturalWidth*k);c.height=Math.round(i.naturalHeight*k);const q=c.getContext('2d');q.imageSmoothingQuality='high';q.drawImage(i,0,0,c.width,c.height);return c;
}
const runRead=(c,files,say)=>new Promise((ok,no)=>{const w=job=new Worker('read.js'),d=c.getContext('2d').getImageData(0,0,c.width,c.height),end=()=>{w.terminate();if(job===w)job=null};
  w.onerror=e=>{end();no(e)};w.onmessage=({data:m})=>{if(m.t==='step'){say(m.n);return}end();m.t==='done'?ok(m.r):no(m.m)};
  w.postMessage({px:d.data.buffer,w:c.width,h:c.height,files,ctx:{names:uniq(radio.map(r=>sur(r.name))),cars:uniq(fleet.map(m=>/^\d+/.exec(m.name)?.[0])),own:Object.fromEntries(uniq(radio.map(r=>sur(r.name))).map(n=>[n,uniq(radio.filter(r=>sur(r.name)===n).flatMap(r=>carsOf(r).map(m=>/^\d+/.exec(m.name)?.[0])))])),words:readWords()}},[d.data.buffer,...Object.values(files)])});
function dayOf(r){ // 写真の月日と曜日から、今日にいちばん近い日を決める。読めないときは、昼までなら今日、そのあとは明日とみなす
  const now=Date.now(),D=new Date(now),y=D.getFullYear(),wd=t=>'日月火水木金土'[new Date(t).getDay()],far=t=>Math.abs(t-now),on=A=>A.map(([a,b])=>new Date(a,b,r.d,12)).filter(d=>d.getDate()===r.d).map(d=>d.getTime()).sort((a,b)=>far(a)-far(b)),near=()=>on([-1,0,1].map(i=>[y,D.getMonth()+i]));let L=r.d?r.m?on([-1,0,1].map(i=>[y+i,r.m-1])):near():[];
  if(r.m&&r.d&&!(far(L[0])<30*864e5)){const N=near().filter(t=>far(t)<30*864e5&&(!r.w||wd(t)===r.w));if(N.length)return{day:ymd(N[0]),sure:false}} // 1か月より離れた日は、月の読み違い（「12」の1が薄いなど）とみて、近い月の同じ日にし、確かめてもらう
  if(!r.m&&r.w&&L.some(t=>wd(t)===r.w))L=L.filter(t=>wd(t)===r.w);
  return L.length?{day:ymd(L[0]),sure:!r.w||wd(L[0])===r.w}:{day:ymd(now+(D.getHours()>=11?864e5:0)),sure:false};
}
function ownRow(R){ // 自分の行。null:見つからないか、同じ名字の人が何人もいる
  const at=(n,k)=>R.map((r,i)=>i).filter(i=>kin(R[i].n)===n)[k]??null,s=kin(sur(me())),all=kin(me());if(set.row){const i=at(set.row.n,set.row.k);if(i!=null)return i}
  const L=R.map((r,i)=>i).filter(i=>{const n=kin(R[i].n);return n&&(n===s||s===all&&n.length>1&&all.startsWith(n))});return L.length===1?L[0]:null;
}
const fillMine=p=>{const r=mine(p);p.v=r&&!offDay(r)?r.v:'';p.c=r&&!offDay(r)?wordCourses(r.t):[]};
function draftOf(r,c){ // 読み取った結果と写真から、確かめる前の配車表を作る
  const k=Math.min(1,1800/Math.max(c.width,c.height)),W=c.width*k,H=c.height*k,b=document.createElement('canvas'),q=b.getContext('2d');[b.width,b.height]=(r.turn%2?[H,W]:[W,H]).map(Math.round);q.imageSmoothingQuality='high';q.translate(b.width/2,b.height/2);q.rotate(r.turn*Math.PI/2);q.drawImage(c,-W/2,-H/2,W,H);
  const d=dayOf(r),p={id:'d'+Date.now(),day:d.day,vague:!d.sure,at:r.at,cols:r.cols,pic:b,rows:r.rows.map(o=>({n:o.n,k:o.k,...(o.h?{h:o.h}:{}),v:/\d/.test(o.v)?o.v:'',t:junk(o.t,o.tc)?'':o.t,...(r.shed&&!o.k?{b:o.b||''}:{}),q:[(o.h||o.k)&&o.hc<.6&&'勤怠',o.nc<.7&&'氏名',o.vc<.75&&'車両',o.tc<.65&&'場所',r.shed&&!o.k&&o.bc<.65&&'格納'].filter(Boolean),g:[o.g.x*k,o.g.y*k,o.g.p*k,o.g.s,...(r.shed?[o.g.u]:[])]})),...(r.shed?{}:{nb:1})};p.me=ownRow(p.rows);fillMine(p); // nb:写真に、格納の欄が見つからなかった
  if(r.dim)p.dim=1;const o=(!p.at||p.dim)&&plans.find(q=>q.at&&q.day===p.day&&(!p.at||parseInt(q.at)===parseInt(p.at))&&sameCrew(p,q));if(o){p.at=o.at;p.hand=true}return p; // dim:時刻がはっきり読めなかった。同じ表を読み直したときは、前に入れた時刻を使う
}
function strip(p,i){ // 写真から、その人の氏名、車両、場所、格納を切り出して並べる
  const r=p.rows[i];if(!p.pic||!r?.g||!p.cols)return'';const[x,y,h,s,u]=r.g,S=64/(1.16*h),O=u==null?p.cols:[...p.cols,[u-.6,u+.6]],W=O.map(([a,b])=>(b-a)*h*S),c=document.createElement('canvas'),q=c.getContext('2d');c.width=Math.round(W.reduce((a,b)=>a+b)+8*(O.length-1));c.height=64;q.fillStyle='#888';q.fillRect(0,0,c.width,64);let X=0;
  O.forEach(([a],j)=>{q.save();q.beginPath();q.rect(X,0,W[j],64);q.clip();q.translate(X-a*h*S,32-.06*h*S);q.scale(S,S);q.rotate(-Math.atan(s));q.translate(-x,-y);q.drawImage(p.pic,0,0);q.restore();X+=W[j]+8});
  return`<img class="strip" src="${c.toDataURL('image/jpeg',.85)}" alt="写真のこの行">`;
}
const pickPic=(f,a)=>{f.removeAttribute('capture');if(a==='shot')f.setAttribute('capture','environment');f.click()}; // Androidの写真を選ぶ画面には、カメラが出ないことがあるので、撮るボタンを分ける
async function scanSheet(){
  const old=tooOld(),say=(t,e)=>{if($('minfo')){$('minfo').textContent=t;$('minfo').className=e?'err':''}},p=nextPlan();
  sheet('配車表の写真から入れる',`<p>日付、名前、車両、場所、格納を読み取ります。表の全体が入るように、上からまっすぐ撮ってください。違う所は、入れる前に直せます。</p><input type="file" id="rfile" accept="image/*" hidden aria-label="配車表の写真"><button class="pri wide" data-a="pick"${old?' disabled':''}>${AND?'写真を選ぶ':'写真を撮る・選ぶ'}</button>${AND?`<button class="wide" data-a="shot"${old?' disabled':''}>カメラで撮る</button>`:''}<div class="meter" id="rbar" hidden><i><b></b></i><span></span></div><p id="minfo" role="status">${old?`この${TEL}では、写真を読み取れません。${AND?'Chromeを新しくしてください。':'iOS 16.4以降が必要です。'}`:''}</p><p>写真と名前は、この${TEL}の中だけで読み取ります。外には送りません。</p>${p?'<button class="wide" data-a="see">入れてある配車表を見る</button>':''}`,{short:true});
  act=(a)=>{if(a==='pick'||a==='shot')pickPic($('rfile'),a);if(a==='see')openPlan(p)};
  if(!old&&!(await self.caches?.open(RSTORE).then(c=>c.keys()).catch(()=>[]))?.[4]&&$('minfo'))say(`はじめての1回だけ、読むためのファイル（${bytes(RSUM)}）を取り込みます。電波のある所で使ってください。そのあとは、圏外でも読めます。`);
  $('rfile').onchange=async e=>{
    const f=e.target.files[0],hold=on=>{for(const b of $('sbody').querySelectorAll('[data-a=pick],[data-a=shot]'))b.disabled=on},bar=n=>{if($('rbar')){$('rbar').hidden=false;$('rbar').querySelector('b').style.width=n*100+'%';$('rbar').lastChild.textContent=Math.floor(n*100)+'%'}};if(!f)return;let step='pic';hold(true);say('写真を開いています。');
    try{const c=await openPic(f,2600);step='get';const F=await readFiles(n=>{bar(n);say(`読むためのファイル（${bytes(RSUM)}）を取り込んでいます。`)});if(!$('rfile'))return;step='read';bar(0);say('写真を読んでいます。終わるまで、このままお待ちください。');
      const r=await runRead(c,F,bar);if(!$('rfile'))return;if(r){planSheet(draftOf(r,c));c.width=c.height=0;return}step='none'}catch(x){}
    if(!$('rfile'))return;hold(false);$('rbar').hidden=true;$('rfile').value='';
    say({pic:'この写真は開けませんでした。ほかの写真を選んでください。',get:'読むためのファイルを取り込めませんでした。電波のある所で、もう一度選んでください。',read:'読み取りの途中で止まりました。もう一度選んでください。',none:'配車表が見つかりませんでした。表の全体が入るように、明るい所で撮り直してください。'}[step],true)};
}
async function openPlan(p){ // 入れてある配車表を開く
  const b=await db.get('pic-'+p.id),pic=b?await openPic(new Blob([b],{type:'image/jpeg'}),1800).catch(()=>null):null;planSheet({...p,pic,rows:p.rows.map(r=>({...r}))});
}
function crewOf(p){ // 配車表の行の番号から、その人の無線番号の登録を引く表。パトロールと会社は別の人なので除く。同じ名字の人は、表で近くに並ぶ班の人とみなす
  const N=p.rows.map(o=>kin(o.n)),E=radio.filter(r=>![2,3].includes(teamAt(r.g))).sort((a,b)=>byTeam(a.g||'',b.g||'')||String(a.no).localeCompare(String(b.no),'ja',{numeric:true})),M=new Map(),L=[];
  const is=(n,r)=>{const s=kin(sur(r.name)),a=kin(r.name);return n===s||n.length>1&&a.startsWith(n)&&(n.length>s.length||s===a)},K=N.map(n=>n?E.filter(r=>is(n,r)):[]); // 「山田太」のように書いてあれば、下の名前でも見分ける
  K.forEach((c,i)=>{if(!c.length)return;const g={R:[i],E:new Set(c)};for(const q of L.filter(q=>c.some(e=>q.E.has(e)))){g.R.push(...q.R);q.E.forEach(e=>g.E.add(e));L.splice(L.indexOf(q),1)}g.R.sort((a,b)=>a-b);L.push(g)});
  for(const g of L)if(g.R.length===1&&g.E.size===1)M.set(g.R[0],[...g.E][0]);
  const sure=[...M],far=(i,e)=>Math.min(N.length,...sure.filter(([,r])=>(r.g||'')===(e.g||'')).map(([k])=>Math.abs(k-i)))+(carsOf(e).length?0:.5);
  for(const g of L){
    const C=E.filter(e=>g.E.has(e)),R=g.R;if(M.has(R[0])||R.length>5||C.length>5)continue;let best=1/0,win=[],n=0;
    (function go(x,used,s,m){if(s>best)return;if(x===R.length){n=s<best?1:n+1;if(s<best){best=s;win=m}return}for(const e of C)if(!used.includes(e)&&K[R[x]].includes(e))go(x+1,[...used,e],s+far(R[x],e),[...m,[R[x],e]]);go(x+1,used,s+1e3,m)})(0,[],0,[]);
    if(n===1||R.length===C.length)win.forEach(([i,e])=>M.set(i,e)); // 人数が合わず、班でも決まらないときは、間違えるより出さない
  }
  return M;
}
const crewRow=(p,i,no)=>{const r=p.rows[i],tag=i===p.me,off=offAt(p,r),h=halfOf(r);return`<b${off?' class="off"':''}>${esc(off?'休み':r.v||'–')}</b><span>${esc(r.n)}${tag?'<em class="tag">自分</em>':''}<small>${[no&&`<bdi>無線 ${esc(no)}</bdi>`,r.b&&!off&&`<bdi>格納 ${esc(shedName(r.b,1))}</bdi>`,h&&`<i>${h}</i>`,h&&off&&r.v&&`<bdi>車両 ${esc(r.v)}</bdi>`,r.q?.length&&`<i class="lv2">${r.q.join('と<wbr>')}を<wbr>確かめる</i>`].filter(Boolean).join('　')}</small></span><strong>${WAIT.test(flat(r.t))?'':placeHtml(r.t)||(off?'':noPlace(r))}</strong>`};
function planSheet(p,keep){ // 確かめて、直して、入れる
  const r=mine(p),W=crewOf(p),fresh=!plans.some(q=>q.id===p.id),n=p.v?carNo(p.v):'',known=n&&fleet.some(m=>m.name===n),off=offAt(p,r),miss=r&&!off&&!p.c,odd=oddWords(p.rows.map(o=>o.t)),ask=odd.filter(([w])=>!own(set.say||{},w));
  sheet('配車表を確かめる',`<div class="mhead"><label>日付<input type="date" id="wday" value="${p.day}"></label><label>出勤<input type="time" id="wat" value="${p.at?p.at.padStart(5,'0'):''}"></label></div><p id="wnote">${off?'':fresh&&(!p.at||p.dim)&&!p.hand?`<b class="lv2">出勤の時刻は、はっきり読めませんでした。</b>${p.at?'合っているか、確かめてください。日報の出勤の時刻にもなります。':'入れると、日報の出勤の時刻にもなります。'}`:r&&p.at&&!inAt(p)?'':'出勤の時刻は、日報にも入ります。違うときは直してください。'}</p>${p.vague?'<p><b class="lv2">写真の日付がはっきり読めませんでした。日付を確かめてください。</b></p>':''}
  <label for="wme">自分の行</label><select id="wme"><option value="">選んでください</option>${p.rows.map((o,i)=>`<option value="${i}"${i===p.me?' selected':''}>${esc(o.n)}${p.rows.some((x,j)=>j!==i&&x.n===o.n)?`（上から${p.rows.slice(0,i+1).filter(x=>x.n===o.n).length}人目）`:''}　${esc((offAt(p,o)?['休み',halfOf(o)]:[halfOf(o),o.v&&carNo(o.v),placeName(o.t)]).filter(Boolean).join(' '))}</option>`).join('')}<option value="-1"${p.me===-1?' selected':''}>自分の行はない</option></select>
  ${r?`${strip(p,p.me)}${r.q?.length?`<p><b class="lv2">${r.q.join('と')}の字がはっきり読めませんでした。写真と見比べてください。</b></p>`:''}${halfOf(r)?`<p>この日は<b>${halfOf(r)}</b>${off?`なので、${p.at} 出勤の配車では<b>休み</b>です`:'です'}。</p>`:off?'<p>この日は休みになっています。</p>':''}${off?'':`<div class="mycar"><label for="wca">車両の番号</label><span>担当コース</span><input type="text" inputmode="numeric" autocomplete="off" id="wca" maxlength="12" value="${esc(p.v)}" placeholder="なし"><button${miss?' class="ask"':''} data-a="crs">${miss?`「${esc(r.t)}」のコースを選ぶ`:p.c?.length?esc(p.c.map(kname).join('、')):'選ばない'}<small>${miss?'一度選ぶと、次からはひとりでに入ります':r.t?`写真の字　${esc(r.t)}`:'押すと選べます'}</small></button></div>${n&&!known?`<p>${esc(n)}は車両の一覧にないので、入れるときに追加します。</p>`:''}<label for="wsh">格納（作業のあとの車庫）</label><select id="wsh"><option value="">記入なし</option>${uniq([...SHEDS,...(r.b?[r.b]:[])]).map(b=>`<option value="${esc(b)}"${b===r.b?' selected':''}>${esc(shedName(b))}</option>`).join('')}</select>${fresh&&p.nb?'<p>写真に「格納」の欄が見つかりませんでした。書いてあるときは、ここで選んでください。</p>':''}`}`:''}<p id="minfo"></p>
  <h3>みんなの配車</h3><p>略語は、正式な呼び名に直して出しています。違う所は、その人を押すと直せます。</p>${odd.length?`<button class="wide" data-a="say">${ask.length?`${ask.map(([,x])=>`「${esc(x)}」`).join('')}の呼び名を決める<small>分からないので、書いてあるまま出しています</small>`:'決めた呼び名を直す'}</button>`:''}<ul class="list">${p.rows.map((o,i)=>`<li><button class="row crew" data-a="row" data-v="${i}">${crewRow(p,i,W.get(i)?.no)}</button></li>`).join('')}</ul>
  <div class="two">${p.pic?'<button data-a="pic">写真を見る</button>':''}${fresh?'<button data-a="again">写真を選び直す</button>':'<button class="danger" data-a="del">この配車表を消す</button>'}</div><div class="stick"><button class="pri wide" data-a="ok">この内容で入れる</button></div>`,{keep});
  const again=()=>planSheet(p,true),setCar=s=>{p.v=s.normalize('NFKC').trim().replace(/号車$/,'');const r=mine(p);if(r&&r.v!==p.v){r.v=p.v;r.q=r.q?.filter(x=>x!=='車両')}};let sure=false; // 自分の車両を直したら、みんなの配車と無線表にも出す
  $('wday').onchange=e=>{if(e.target.value){p.day=e.target.value;p.vague=false;again()}};$('wat').onchange=e=>{p.at=e.target.value.replace(/^0/,'');p.hand=true;again()};
  $('wme').onchange=e=>{const v=e.target.value;p.me=v===''?null:+v;if(p.me>=0&&v!==''){const s=kin(mine(p).n);set.row={n:s,k:p.rows.slice(0,p.me).filter(o=>kin(o.n)===s).length};saveKV('set',set)}fillMine(p);again()};
  if($('wca'))$('wca').onchange=e=>{setCar(e.target.value);again()};if($('wsh'))$('wsh').onchange=e=>{r.b=e.target.value;r.q=r.q?.filter(x=>x!=='格納');again()};
  act=(a,v,b)=>{
    if(a==='row')planRow(p,+v);if(a==='again')scanSheet();if(a==='say')saySheet(odd,()=>{if(!p.c?.length&&p.me>=0)fillMine(p);planSheet(p)});
    if(a==='pic'){const u=p.pic.toDataURL('image/jpeg',.85);sheet('配車表の写真',`<p>押すと大きくなります。</p><div class="paper" data-a="zoom"><img src="${u}" alt="配車表の写真"></div><button class="wide" data-a="back">戻る</button>`,{});act=(a,_,b,e)=>{if(a==='back')planSheet(p);if(a==='zoom')zoomAt(b,e)}}
    if(a==='crs')crsSheet(r.t&&!NONE.test(flat(r.t))?`「${r.t}」のコース`:'担当コース',p.c||[],K=>{p.c=K;const w=flat(r.t);if(w&&!NONE.test(w)&&String(lookWord(w))!==String(K)){(set.words??={})[w]=K;saveKV('set',set)}planSheet(p)});
    if(a==='del'){if(!sure){sure=true;b.textContent='もう一度押すと消えます';return}plans=plans.filter(q=>q.id!==p.id);savePlans();db.set('pic-'+p.id,null);if(shift&&clockIn(shift))saveShift();closeSheet();layout();toast('配車表を消しました')}
    if(a==='ok'){if($('wca'))setCar($('wca').value);if(p.me==null){sayTo('自分の行を選んでください。');$('wme').scrollIntoView({block:'center'});return}const t=Date.now();if(close1(p)<=t){sayTo('過ぎた日付です。日付と出勤の時刻を確かめてください。');$('wday').scrollIntoView({block:'center'});return}
      const{pic,vague,hand,nb,dim,...o}=p;delete o.used;for(const q of plans)if(twin(p,q)){db.set('pic-'+q.id,null);if(shift?.pl===q.id){shift.pl=o.id;saveShift()}if(hist.some(h=>h.pl===q.id)){for(const h of hist)if(h.pl===q.id)h.pl=o.id;saveKV('hist',hist)}}plans=[o,...plans.filter(q=>q.id!==p.id&&!twin(p,q))].sort((a,b)=>startOf(b)-startOf(a));for(const q of plans.splice(14))db.set('pic-'+q.id,null);savePlans();clockAll(o);
      if(fresh&&pic)pic.toBlob(async b=>{if(b)db.set('pic-'+o.id,await b.arrayBuffer())},'image/jpeg',.75);closeSheet();
      if(ripe(o)){const[m,u]=usePlan(o);toast(m+(shift&&o.v&&carNo(o.v)!==mach.name?`。車両は${cn(mach)}のままです`:''),u)}else{layout();toast(`${dayName(o)}の配車表を入れました${(o.v||o.c?.length)&&startOf(o)>t?`。${{今日:'出勤の時間が近づく',明日:'明日になる'}[dayName(o)]||'その日になる'}と、車両と担当コースが変わります`:''}`)}}
  };
}
function saySheet(L,back){ // 略語の呼び名を決める。空にすると、書いてあるまま出す
  const S=set.say||{};sheet('略語の呼び名',`<p>入れた呼び名は、配車表と無線表に出ます。次に読む配車表でも、同じ言葉をこの呼び名に直します。</p>${L.map(([w,x],i)=>`<label for="sy${i}">「${esc(x)}」</label><input type="text" id="sy${i}" maxlength="20" autocomplete="off" value="${esc(own(S,w)?S[w]:'')}" placeholder="呼び名を入れる">`).join('')}<div class="two"><button data-a="back">戻る</button><button class="pri" data-a="ok">決める</button></div>`,{short:true});
  act=a=>{if(a==='ok'){const N={...S};L.forEach(([w],i)=>{const v=$('sy'+i).value.trim();if(v)N[w]=v;else delete N[w]});set.say=N;saveKV('set',set)}back()};
}
function planRow(p,i){ // 1人分を直す
  const r=p.rows[i],DAY=['出勤','休み','午前休み','午後休み'],press=v=>{d=v;for(const b of $('wday4').children)b.setAttribute('aria-pressed',+b.dataset.v===d)};let d=offDay(r)?1:r.h==='A'?2:r.h==='P'?3:0;
  sheet(`${r.n||'名前なし'}の配車`,`${strip(p,i)}<label for="wn">氏名</label><input type="text" id="wn" maxlength="20" autocomplete="off" value="${esc(r.n)}"><h3>勤怠</h3><div class="opts four" id="wday4">${DAY.map((t,v)=>`<button data-a="k" data-v="${v}" aria-pressed="${v===d}">${t}</button>`).join('')}</div><label for="wv">車両</label><input type="text" inputmode="numeric" id="wv" maxlength="12" autocomplete="off" value="${esc(r.v)}"><label for="wt">場所</label><input type="text" id="wt" maxlength="30" autocomplete="off" value="${esc(r.t)}"><p id="wtn"></p><h3>格納</h3><div class="opts four" id="wshed">${['',...SHEDS].map(v=>`<button data-a="b" data-v="${v}">${v?esc(shedName(v,1)):'なし'}</button>`).join('')}</div><input type="text" id="wb" maxlength="12" autocomplete="off" aria-label="ほかの格納場所" placeholder="ほかの場所を書く" value="${esc(SHEDS.includes(r.b)?'':r.b||'')}"><div class="two"><button data-a="back">戻る</button><button class="pri" data-a="ok">直す</button></div>`,{short:true});
  let sb=r.b||'';const mark=()=>{for(const b of $('wshed').children)b.setAttribute('aria-pressed',b.dataset.v===sb)};mark();$('wb').oninput=e=>{sb=e.target.value.trim();mark()};
  const tell=()=>{const t=$('wt').value.trim(),n=placeName(t);$('wtn').textContent=t&&n!==t?`一覧と無線表には「${n}」と出ます。`:''};tell();$('wt').oninput=e=>{tell();if(WAIT.test(flat(e.target.value)))press(1)}; // 待機と書いたら休みにする
  act=(a,v)=>{if(a==='b'){sb=v;$('wb').value='';mark();return}if(a==='k'){press(+v);if(d!==1&&WAIT.test(flat($('wt').value)))$('wt').value='';return}if(a==='ok'){r.n=$('wn').value.trim();r.k=d===1?r.k||'休':'';if(d>1)r.h=d===2?'A':'P';else delete r.h;r.v=$('wv').value.normalize('NFKC').trim().replace(/号車$/,'');r.t=$('wt').value.trim();if(sb||'b'in r)r.b=sb;r.q=[];if(i===p.me)fillMine(p)}planSheet(p)};
}
function crsSheet(title,K,ok){ // コースを選んで返す
  const on=new Set(K),N=byName().filter(k=>on.has(k)),L=dirs(C.filter(c=>!cp[c.key]?.skip||on.has(c.key))),draw=keep=>sheet(title,`${dirBar(L)}<p>一覧にない場所は、「コース」の「圧雪範囲を登録」で名前をつけて登録すると、ここに出ます。</p><ul class="list pick dl">${L.map(g=>g.L.length?dirHead(g)+g.L.map(c=>`<li><button class="row" role="checkbox" aria-checked="${on.has(c.key)}" data-a="t" data-v="${c.i}"><span>${esc(sname(c))}${dirSub(c,1)}</span>${CHK}</button></li>`).join(''):'').join('')}${N.map(k=>`<li><button class="row" role="checkbox" aria-checked="${on.has(k)}" data-a="n" data-v="${esc(k)}"><span>${esc(kname(k))}　<small class="sub">地図には出ません</small></span><i><svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg></i></button></li>`).join('')}</ul><div class="stick"><button class="pri wide" data-a="ok">${on.size?`${on.size}つに決める`:'コースなしに決める'}</button></div>`,{keep,full:true});
  draw();act=(a,v)=>{if(a==='ok'){ok([...C.map(c=>c.key),...N].filter(k=>on.has(k)));return}const k=a==='n'?v:C[v].key;on.has(k)?on.delete(k):on.add(k);draw(true)};
}
function crewView(p){ // 作業中に見るだけの表
  const W=crewOf(p);sheet(`${dayName(p)}の配車`,`${p.at?`<p>${p.at} 出勤</p>`:''}<ul class="list">${p.rows.map((o,i)=>`<li class="row crew">${crewRow(p,i,W.get(i)?.no)}</li>`).join('')}</ul>`,{});act=()=>{};
}
$('sread').onclick=()=>scanSheet();$('splan').onclick=()=>{const p=nextPlan();if(p)openPlan(p)};

/* ---------- 無線番号 ---------- */
let rq='',rg=0,rp=null,ropen=false; // 探している文字／選んでいる区分（RK の番号）／選んだ配車表／探す所を開いているか
const norm=s=>String(s).normalize('NFKC').toLowerCase();
const team=s=>{const t=String(s||'').normalize('NFKC').replace(/^[【\[(〔]|[】\])〕:：]$/g,'').trim().slice(0,20);return/^[0-9a-z]{1,2}$/i.test(t)?t+'班':t}; // 「1」や「A」だけなら「班」をつける
const teamAt=g=>!g?9:/隊長/.test(g)?-1:/パトロール/.test(g)?2:/会社|社員|本社|事務所/.test(g)?3:/班$/.test(g)?0:1; // 隊長、班、そのほか、パトロール、会社の順に並べる
function radioPlan(){ // 無線表に車両と場所を出す配車表 p と、選べる表 L。作業中は、始動したときの表を使い、前の日に読んだ次の表を今日の配車と取り違えないようにする
  const t=Date.now(),L=canRead()?plans.filter(p=>t<close1(p)).sort((a,b)=>startOf(a)-startOf(b)):[];return{L,p:L.find(p=>p.id===rp)||(L.length?shift?planOf(shift):nextPlan():null)};
}
const noPlace=o=>o.q?.includes('場所')?'<i class="nf">場所を<wbr>確かめる</i>':o.v&&!o.t?'<i class="nf">場所の<wbr>記入なし</i>':''; // 車両があるのに、場所が空か、はっきり読めなかった人
const planChips=({L,p})=>L.length>1?`<div class="chips">${L.map(q=>`<button data-a="plan" data-v="${q.id}" aria-pressed="${q===p}">${planWhen(q)}</button>`).join('')}</div>`:'';
const byTeam=(a,b)=>teamAt(a)-teamAt(b)||a.localeCompare(b,'ja',{numeric:true}),teams=()=>[...new Set(radio.map(r=>r.g||''))].sort(byTeam);
const RK=['雪上車','パトロール','会社（社員）'],catOf=g=>({2:1,3:2})[teamAt(g)]||0; // 無線表の3つの区分。パトロールと会社のほかは、班の名前が何でも、班の登録がなくても、雪上車に出す
function radioRows(edit){ // 1人を1行に並べる。探しているときは、3つの区分をまとめて探す
  const{p}=radioPlan(),p0=p,W=new Map(p?[...crewOf(p)].map(([i,r])=>[r,p.rows[i]]):[]),no=s=>norm(s).replace(/の/g,'ノ'),q=ropen?no(rq).trim():'';
  const L=radio.map((r,i)=>({...r,i,o:W.get(r)})).filter(r=>q?no([r.no,r.name,r.g,r.memo,...carsOf(r).map(m=>m.name),...(r.o?offAt(p,r.o)?['休み',halfOf(r.o),r.o.t]:[carNo(r.o.v),r.o.t,placeName(r.o.t),halfOf(r.o),...(wordCourses(r.o.t)||[])]:[])].join(' ')).includes(q):catOf(r.g||'')===rg).sort((a,b)=>norm(a.no).localeCompare(norm(b.no),'ja',{numeric:true}));
  const sub=r=>[r.memo,!r.o&&carsOf(r).map(m=>m.name).join('、')].filter(Boolean).join('　'),job=o=>{const h=halfOf(o),p=[placeHtml(o.t),h&&`<i>${h}</i>`].filter(Boolean).join(' ');return offAt(p0,o)?`<i>休み</i>${h?`<span class="pl"><i>${h}</i></span>`:''}`:(o.v||o.t?`<i>${o.v?esc(carNo(o.v)):'–'}</i>`:h?'':'<i class="nf">記入なし</i>')+(p?`<span class="pl">${p}</span>`:'')+noPlace(o)},row=r=>`<b>${esc(r.no)}</b><span>${esc(r.name)}${sub(r)?`<small>${esc(sub(r))}</small>`:''}</span>${r.o?`<em>${job(r.o)}</em>`:''}`; // 配車表にいる人は、その日の車両と場所を並べる
  const S=teams().map(g=>[g,L.filter(r=>(r.g||'')===g)]).filter(e=>e[1].length);
  return S.map(([g,R])=>`<section>${S.length>1||!q&&!rg?`<h3>${esc(g||'班の登録なし')}<small>${R.some(r=>r.o)?`${dayName(p)}の配車`:`${R.length}件`}</small></h3>`:''}<ul>${R.map(r=>edit?`<li><button class="row rad" data-a="edit" data-v="${r.i}">${row(r)}</button></li>`:`<li class="row rad">${row(r)}</li>`).join('')}</ul></section>`).join('')||`<p>${q?`「${esc(rq)}」は見つかりません。`:`${RK[rg]}の番号は、まだ登録されていません。`}</p>`;
}
function radioList(edit,more=''){ // edit:押すと直せる　more:探す所に足すボタン
  const P=radioPlan();return`${shift?.demo?'<p class="err">見本です。実際の名前や番号ではありません。</p>':''}<div id="rkind"><div class="seg" id="rseg">${RK.map((k,i)=>`<button data-a="kind" data-v="${i}" aria-pressed="${rg===i&&!(ropen&&rq)}">${k}</button>`).join('')}</div></div>${ropen?`<div id="rfind"><input type="text" id="rqq" placeholder="${P.p?'名前、番号、コースで探す':'名前や番号で探す'}" aria-label="名前や番号で探す" value="${esc(rq)}">${planChips(P)}${more}</div>`:''}<div id="rlist"${edit?' class="ed"':''}>${radioRows(edit)}</div>`;
}
function radioFind(edit){if(!$('rqq'))return;$('rqq').oninput=e=>{rq=e.target.value;$('rlist').innerHTML=radioRows(edit);for(const b of $('rseg').children)b.setAttribute('aria-pressed',rg===+b.dataset.v&&!rq)}} // 入れた文字で、すぐ絞り込む
const radioKind=v=>{rg=+v;rq=''};
function radioShow(name,o,again){ // 見るだけの表。車内でスクロール中に触れても、何も開かず、書き換わらない。直す、足す、消すは「設定」から
  const{L,p=L[0]}=radioPlan(),n=radio.length,crew=p?`<button class="wide" data-a="crew">${dayName(p)}の配車を見る</button>`:'';
  sheet(name,n?radioList(false,crew):`<p>無線番号は、まだ登録されていません。番号、名前、班を登録すると、班ごとの表になります。パトロールと会社の番号も入れられます。</p>${crew}<button class="pri wide" data-a="reg">「設定」で登録する</button>`,n?{...o,full:true,find:()=>again()}:{short:!o.tabs,...o});radioFind();
  act=(a,v)=>{if(a==='crew')crewView(p);if(a==='kind'){radioKind(v);again()}if(a==='plan'){rp=v;again(true)}if(a==='reg'){tab='redit';menu()}};
}
const radioTab=keep=>radioShow('無線番号',{tabs:true,keep},menu);
function radioView(){ // 作業中の「無線」から
  radioShow('無線表',{},radioView);
  if(shift){const s=document.createElement('small');s.id='rhere';s.innerHTML='いま<b></b>';$('shead').append(s);hereHud()}
}
function radioEdit(keep){ // 「設定」から開く。行を押すと直せる
  const n=radio.length;
  sheet('無線番号を直す',`<p>${n?'直す人、消す人の行を押してください。':'番号、名前、班を登録すると、班ごとの表になります。パトロールと会社の番号も入れられます。'}名前と番号は、この${TEL}の中だけに保存されます。</p><div class="two"><button data-a="add">1件ずつ追加</button><button data-a="paste">まとめて貼り付け</button></div>${n?radioList(true):''}`,{tabs:true,keep,...(n?{full:true,find:()=>menu()}:{})});radioFind(true);
  act=(a,v)=>{if(a==='add')radioForm();if(a==='edit')radioForm(radio[v]);if(a==='paste')pasteSheet();if(a==='kind'){radioKind(v);menu()}if(a==='plan'){rp=v;menu(true)}};
}
$('radiobtn').onclick=$('iradio').onclick=()=>{rg=0;rp=null;ropen=false;rq='';radioView()};
function radioForm(r){
  const T=[...new Set([...teams().filter(g=>g&&teamAt(g)<2),'パトロール','会社'])];
  sheet(r?'無線番号を直す':'無線番号を追加',`<label for="rno">無線番号</label><input type="text" id="rno" maxlength="16" autocomplete="off" value="${esc(r?.no||'')}" placeholder="例：12"><label for="rna">名前</label><input type="text" id="rna" maxlength="40" autocomplete="off" value="${esc(r?.name||'')}">
  <label for="rte">班</label><input type="text" id="rte" maxlength="20" autocomplete="off" value="${esc(r?r.g||'':['','パトロール','会社'][rg])}" placeholder="例：1班"><div class="chips">${T.map(g=>`<button data-a="set" data-v="${esc(g)}">${esc(g)}</button>`).join('')}</div><label for="rme">メモ</label><input type="text" id="rme" maxlength="60" autocomplete="off" value="${esc(r?.memo||'')}">
  <p id="rerr" class="err" hidden>無線番号と名前を入れてください。</p><button class="pri wide" data-a="save">保存</button>${r?'<button class="danger wide" data-a="del">この番号を消す</button>':''}`,{short:true});
  act=(a,v)=>{
    if(a==='set'){$('rte').value=v;return}
    if(a==='save'){const n={no:$('rno').value.normalize('NFKC').trim(),name:$('rna').value.trim(),g:team($('rte').value),memo:$('rme').value.trim()};if(!n.no||!n.name){$('rerr').hidden=false;return}if(r)Object.assign(r,n);else radio.push(n);rg=catOf(n.g)}
    let gone=null;if(a==='del'){gone=r;radio=radio.filter(q=>q!==r)}
    rq='';saveKV('radio',radio);tab='redit';menu();if(gone)toast('番号を消しました',()=>{radio.push(gone);saveKV('radio',radio);if(!$('sheet').hidden&&tab==='redit')menu(true)});
  };
}
const isTeam=s=>/^(\S{1,12}班|パトロール|会社|社員|本社|事務所)$/.test(s);
function parseRadio(t){ // 1行に1人。列の順は問わない。番号のない「1班」などの行は、そこから下の班の名前とみなす
  let head='';const out=[];out.bad=0;
  for(const l of t.normalize('NFKC').split(/\r?\n/).map(l=>l.trim()).filter(Boolean)){
    const cells=/[\t,、]/.test(l),p=l.split(cells?/[\t,、]/:/\s+/).map(x=>x.trim()),full=p.filter(Boolean);
    if(full.length<2||full.every(isTeam)){head=team(full.join(' '));continue}
    let n=p.findIndex(x=>/^\d[\d\-.]*$/.test(x));if(n<0)n=p.findIndex(x=>/^\D{0,4}\d[\d\-.]*(番|ch)?$/i.test(x));
    if(n<0){if(!/番号|名前|氏名/.test(l))out.bad++;continue}
    const no=p.splice(n,1)[0];let g='',k=p.filter(Boolean).length>1?p.findIndex((x,i)=>isTeam(x)||i>0&&/^[0-9a-z]{1,2}$/i.test(x)):-1;if(k>=0)g=p.splice(k,1)[0];
    if(cells&&!p[0])p.shift();const name=cells?p.shift():p.join(' ');if(cells&&!g)g=p.shift()||'';
    out.push({no:no.slice(0,16),name:name.slice(0,40),g:team(g)||head,memo:cells?p.filter(Boolean).join(' ').slice(0,60):''});
  }
  return out;
}
/* 車両リスト。項目名の行の下に、1行に1台。表計算からのコピー（タブ区切り）とコンマ区切りを読む */
const COLS={name:/^(号車|車両|車両番号|番号)$/,mn:/^(機種|型式|車両番号等)$/,yr:/^年式$/,h:/^(最終)?アワ.?メ.?タ.?$/,no:/^(無線|無線番号|実呼称(no\.?)?)$/,who:/^(名前|氏名|担当者?)$/,g:/^班$/,memo:/^(メモ|備考)$/,gr:/^(前回の)?グリス(アップ)?$/,ol:/^(前回の)?オイル(交換)?$/}; // gr,ol:前回のグリスアップとオイル交換のときの、アワメーター
function parseCars(t){ // {at:アワメーターを読んだ日, cars, men, bad}。項目名の行がなければ null
  let col=null,at=null,cut=',',last={no:'',who:'',g:''};const cars=[],men=[],bad=[];
  for(const l of t.normalize('NFKC').replace(/[輌輛]/g,'両').split(/\r?\n/)){
    const c=l.split(col?cut:cut=l.includes('\t')?'\t':l.includes(',')?',':'、').map(x=>x.trim()),get=n=>col[n]==null?'':(c[col[n]]||'').slice(0,40);
    if(!col){
      const d=/(\d{4}|令和\s*\d+)\s*[年\/.-]\s*(\d{1,2})\s*[月\/.-]\s*(\d{1,2})/.exec(l),k={};
      if(d){const y=/^令和/.test(d[1])?2018+ +d[1].slice(2):+d[1],x=new Date(y,d[2]-1,+d[3],12).getTime();if(y>2015&&x<Date.now()+864e5)at=Math.min(x,Date.now())}
      c.forEach((x,i)=>{const w=x.replace(/\s/g,'').toLowerCase();for(const n in COLS)if(k[n]==null&&COLS[n].test(w)){k[n]=i;break}});
      if(k.h!=null&&(k.name!=null||k.mn!=null))col=k;continue}
    if(c.filter(Boolean).length<3)continue;
    const mn=get('mn').replace(/^\(.*?\)\s*/,'').slice(0,20),name=carNo(get('name')||mn).slice(0,20),hs=get('h'),h=hs?num(hs):null,y=/^(19|20)\d\d$/.test(get('yr'))?+get('yr'):null,G={長:'隊長',副:'副隊長'}[get('g')]||team(get('g'))||last.g;
    if(hs?h==null:!/\d/.test(get('no'))){if(hs)bad.push(l.trim());continue}
    let no=get('no').slice(0,16),who=get('who').replace(/^\(.*?\)\s*/,'').replace(/\s+/g,' ');if(!no&&!who){no=last.no;who=last.who}else if(!who&&no===last.no)who=last.who; // 結合したセルは、上の行の続きとみなす
    last={no,who,g:G};
    if(name)cars.push({name,mn,yr:y,h,no,gr:num(get('gr')),ol:num(get('ol'))});
    if(no&&who){const o=men.find(p=>p.no===no&&p.name===who),me=get('memo');if(!o)men.push({no,name:who,g:G,memo:me});else if(G!==o.g){if(!o.memo&&/隊長/.test(o.g))o.memo=o.g;o.g=G}}
  }
  return col&&{at,cars:cars.filter((c,i)=>cars.findIndex(x=>x.name===c.name)===i),men,bad};
}
function parseStands(t){ // 「スタンド」の行の下に、1行に1か所。「名前,場所,アドブルー」の順。なければ null
  const L=t.normalize('NFKC').split(/\r?\n/).map(l=>l.trim()),i=L.findIndex(l=>/^(スタンド|給油所|給油場所)$/.test(l));if(i<0)return null;const out=[];
  for(const l of L.slice(i+1)){if(!l&&!out.length)continue;const c=l.split(/[\t,、]/).map(x=>x.trim());if(!/[\p{L}\p{N}]/u.test(c[0])||c[0].length>12||c.length>4)break;if(!out.some(o=>o.n===c[0]))out.push({n:c[0],p:(c[1]||'').slice(0,16),ad:/アドブルー|adblue|尿素/i.test(c.slice(2).join())})}
  return out.length?out.slice(0,12):null;
}
/* 追加データの中の一覧。今ある登録は変えずに、ないものと空いている所だけを足す。返すのは、知らせる文章と取り消し */
function addLists(L){
  const was=JSON.stringify({fleet,radio}),st0=set.stands,h0=home,c0=mach.id,id=Date.now(),n={v:0,r:0,s:0,m:0};
  for(const t of L){
    const S=parseStands(t);if(S){const A=stands(),N=S.filter(q=>!A.some(o=>o.n===q.n)).slice(0,12-A.length);if(N.length){set.stands=[...A,...N];n.s+=N.length}continue}
    const d=parseCars(t),at=d?.at??Date.now();
    d?.cars.forEach((r,i)=>{let m=fleet.find(x=>x.name===r.name);if(!m){const{ge,o1,o2,idle}=mach;m={...MACH,id:`v${id}-${i}`,name:r.name,ge,o1,o2,idle,log:[]};fleet=[...fleet,m];n.v++}
      const q=guess(r.mn,r.yr);if(q&&!m.mo)setModel(m,q.id,q.ww);m.mn||=r.mn;m.yr||=r.yr;m.no||=r.no;if(m.h==null&&r.h!=null){m.h=r.h;m.at=m.rd=at}n.m+=kept1(m,r)});
    for(const r of d?d.men:parseRadio(t))if(!radio.some(q=>norm(q.no)===norm(r.no)||bare(q.name)===bare(r.name))){radio=[...radio,{...r}];n.r++}
  }
  const put=()=>{if(shift)saveShift();saveKV('radio',radio);saveKV('set',set);saveMach();layout();dirty=true};put();
  return{say:[n.v&&`車両 ${n.v}台`,n.r&&`無線番号 ${n.r}件`,n.s&&`スタンド ${n.s}か所`,n.m&&`前回のオイル交換とグリスアップ ${n.m}台`].filter(Boolean),undo(){const o=JSON.parse(was);setFleet({list:o.fleet,home:h0,cur:c0});radio=o.radio;set.stands=st0;put()}};
}
function setHome(m){ // 担当車両を決める。番号を入れずに始めた記録があれば、その車両のものにする
  const b=fleet.find(x=>!x.name);if(b&&b!==m){const keep=b.h!=null&&(m.h==null||readAt(b)>readAt(m))?{h:b.h,at:b.at,rd:b.rd}:{};Object.assign(b,{...m,...keep,id:b.id,log:[...b.log,...m.log]});fleet=fleet.filter(x=>x!==m);if(mach===m)mach=b;m=b;
    const u=shift?.use.find(u=>u.v===b.id);if(u&&u.m0==null&&b.h!=null){u.m0=b.h;u.was={h:b.h,at:b.at,rd:b.rd};saveShift()}} // 作業中なら、始動時の値もその車両のものにする
  home=m.id;if(!shift)mach=m;pinMe();saveMach();layout();return m;
}
function homeBy(on){if(on)set.hw=home;else delete set.hw;saveKV('set',set)} // 名前から決めた担当車両は、名前を選び直したら決め直す。手で選んだ担当車両は、そのまま残す
function noHome(){let b=fleet.find(m=>!m.name);if(!b)fleet.push(b={...MACH,id:'v'+Date.now(),log:[]});home=b.id;mach=b;saveMach()} // 担当車両を、まだ決めていない形に戻す
function mineSheet(t,{p,all,back}={}){ // t:入ったもの　追加データを入れたあと、まだ担当車両がないときに選んでもらう。無線表があれば、先に人を選ぶ　p:車両が何台もある人　all:人は決まっていて、車両だけを選ぶ　back:選んだあとに戻る所
  if(!p&&!all&&crewed()){whoSheet({t,back});return}
  const L=carOrder().filter(m=>m.name&&(!p||carsOf(p).includes(m))),T=uniq(L.map(carTeam)).sort(byTeam),row=m=>`<li><button class="row" data-a="m" data-v="${m.id}"><span>${esc(m.name)}<small>${esc([whoIs(m).map(r=>r.name).join('、'),mLabel(m)!==m.name&&mLabel(m)].filter(Boolean).join('　'))}</small></span><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></li>`;
  sheet('担当車両を選ぶ',`${p?`<p>${esc(p.name)}（無線 ${esc(p.no)}）の車両は、${L.length}台あります。</p><p><b>いつも乗る車両を押してください。</b></p>`:all?'<p><b>いつも乗る車両を押してください。</b>アワメーターと、オイルやグリスの時期が出ます。自分の無線番号は変わりません。</p>':`${t?`<p>${esc(t)}が入りました。</p>`:''}<p><b>自分の担当車両を押してください。</b>無線番号と、日報の氏名も決まります。</p>`}${[...T,...L.some(m=>!carTeam(m))?['']:[]].map(g=>`<h3>${esc(g||'班の登録なし')}</h3><ul class="list how">${L.filter(m=>carTeam(m)===g).map(row).join('')}</ul>`).join('')}<button class="link wide" data-a="no">あとで選ぶ</button>`,{});
  act=(a,v)=>{const m=a==='m'&&setHome(car(v)),w=m&&whoIs(m)[0];if(m)homeBy(!!p);if(back)back();else closeSheet();if(m)toast(`${m.name}${w&&kin(w.name)===kin(me())?`（${w.name}）`:''}を担当にしました`)};
}
const bare=s=>norm(s).replace(/\s/g,''),teamCount=L=>{const n={};for(const r of L)n[r.g||'班なし']=(n[r.g||'班なし']||0)+1;return Object.entries(n).sort((a,b)=>byTeam(a[0],b[0])).map(e=>`${e[0]} ${e[1]}`).join('、')};
function addMen(L){ // 同じ番号で同じ人なら書き足す。名字だけで登録してあった人も同じ人とみなす
  let up=0;for(const r of L){const S=radio.filter(q=>norm(q.no)===norm(r.no)),k=bare(r.name),o=S.find(q=>bare(q.name)===k)||S.find(q=>k.includes(bare(q.name))||bare(q.name).includes(k));if(o){Object.assign(o,{...r,g:r.g||o.g,memo:r.memo||o.memo});up++}else radio.push({...r})}return up;
}
const kept1=(m,r)=>{let n=0;for(const[k,v]of[['g',r.gr],['o',r.ol]])if(v!=null&&!(m[k]>=v)){m[k]=v;n=1}return n}; // 前回の整備の値を入れる。あとにした整備を、もう記録してあれば変えない
function addCars(d,mine,join){ // mine:担当車両の番号　join:いまの担当車両の記録を、その車両に引き継ぐ。あとから入れたアワメーターを残した車両を返す
  const at=d.at??Date.now(),blank=fleet.find(m=>!m.name),own=car(home),id=Date.now(),kept=[];
  if(!fleet.some(m=>m.name===mine)){if(blank)blank.name=mine;else if(join)own.name=mine}
  d.cars.forEach((r,i)=>{let m=fleet.find(x=>x.name===r.name);
    if(!m){const{ge,o1,o2,idle}=mach;m={...MACH,id:`v${id}-${i}`,name:r.name,ge,o1,o2,idle,log:[]};fleet.push(m)}
    const q=guess(r.mn,r.yr);if(q&&!m.mo)setModel(m,q.id,q.ww);if(r.mn)m.mn=r.mn;if(r.yr)m.yr=r.yr;if(r.no)m.no=r.no;kept1(m,r);
    if(r.h==null)return;const u=shift?.use.find(u=>u.v===m.id);
    if(m.h!=null&&(u?.typed||readAt(m)>=at&&m.h>=r.h)){if(m.h>r.h+.05)kept.push(m.name);return} // メーターは戻らないので、あとから入れた値でも一覧より小さければ、試しに入れたものとみなす
    m.h=r.h;m.at=m.rd=at;if(u){u.m0=r.h;u.was={h:r.h,at,rd:at}}});
  const was=home;home=fleet.find(m=>m.name===mine).id;if(!shift&&(home!==was||!mach.name))mach=car(home);return kept;
}
function pasteSheet(){ // 無線番号だけの一覧、車両リスト、スタンドの一覧を、ここに貼り付ける
  const clip=!!navigator.clipboard?.readText,own=car(home);
  sheet('まとめて貼り付け',`${shift?.demo?'<p class="err">デモの間に登録した内容は、デモを終えると消えます。</p>':''}<p>コピーした一覧を貼り付けます。${AND?'許可を聞かれたら、「許可」を':'「ペースト」と出たら、それも'}押してください。名前と番号は、この${TEL}の中だけに保存されます。</p>${clip?'<button class="wide" data-a="clip">コピーした文章を貼り付ける</button>':''}
  <textarea id="rpa" style="min-height:150px" aria-label="一覧" placeholder="ここを長押しして貼り付けることもできます"></textarea><p id="rcount" role="status">まだ貼り付けていません。</p>
  <div id="rhome" hidden><label for="rcar">担当車両</label><select id="rcar"></select><div class="fld" id="rjoin" hidden><span>「${esc(own.name)}」の記録を引き継ぐ<small>いまの担当車両と同じ車両のとき</small></span><button class="sw" role="switch" data-a="join" aria-checked="true" aria-label="いまの担当車両の記録を引き継ぐ"></button></div></div>
  <button class="pri wide" data-a="ok">登録する</button>
  <details class="how2"><summary>一覧の書き方</summary><p>無線番号だけなら、1行に1人、「番号　名前　班」の順で入れます。班の名前だけの行を入れると、その下の人はその班になります。</p><p>車両リストは、1行目に項目名を、次の行から1行に1台を、コンマで区切って入れます。表計算からのコピーも使えます。</p><pre>2026/12/1
車両,機種,年式,アワメーター,無線,名前,班
3,DF430,2015,1234.5,12,見本A,1班</pre><p>項目名に「グリスアップ」と「オイル交換」を足すと、前回したときのアワメーターも入ります。</p><p>スタンドは、1行目に「スタンド」、次の行から1行に1か所を、名前、場所、アドブルーの順で入れます。</p><pre>スタンド
第1車庫,見本の場所,アドブルー
山頂,見本の場所</pre></details>`,{});
  let d=null,st=null,join=true;const say=(t,e)=>{$('rcount').textContent=t;$('rcount').className=e?'err':''},J=()=>{const v=$('rcar').value;$('rjoin').hidden=!d||!own.name||!v||fleet.some(m=>m.name===v)||d.cars.some(c=>c.name===own.name)};
  const tell=()=>{const L=d.cars;say(`車両 ${L.length}台、無線番号 ${d.men.length}件${d.men.length?`（${teamCount(d.men)}）`:''}を読み取りました。${L.length?`アワメーターは${d.at?` ${sd(d.at)} `:'今日'}の値として入れます。`:''}${d.bad.length?`読み取れない行が ${d.bad.length} 行あります。`:''}`);};
  const see=()=>{const t=$('rpa').value;st=parseStands(t);d=!st&&t.trim()?parseCars(t):null;$('rhome').hidden=!d?.cars.length;if(st){say(`スタンド ${st.length}か所を読み取りました（${st.map(q=>q.n).join('、')}）。`);return}
    if(d){const L=d.cars,o=$('rcar').value||own.name;$('rcar').innerHTML=`<option value="">選んでください</option>${L.map(c=>`<option value="${esc(c.name)}"${c.name===o?' selected':''}>${esc([c.name,c.mn!==c.name?c.mn:'',d.men.find(p=>p.no===c.no)?.name].filter(Boolean).join('　'))}</option>`).join('')}`;J();
      tell();return}
    const M=parseRadio(t);say(M.length?`${M.length}件を読み取りました（${teamCount(M)}）${M.bad?`。番号が見つからない行が ${M.bad} 行あります`:''}`:t.trim()?'読み取れる行がありません。番号と名前の間を空けてください。':'まだ貼り付けていません。',!!t.trim()&&!M.length)};
  $('rpa').oninput=see;$('rcar').onchange=()=>{J();tell()};
  act=(a,_,b)=>{
    if(a==='clip'){navigator.clipboard.readText().then(t=>{if(!$('rpa'))return;$('rpa').value=t;see();$('rcount').scrollIntoView({block:d?'start':'nearest'})}).catch(()=>{say(`下の欄を長押しして、「${AND?'貼り付け':'ペースト'}」を選んでください。`,true);$('rpa')?.focus()});return}
    if(a==='join'){join=!join;b.setAttribute('aria-checked',join);return}
    if(st){const was=stands(),keep=L=>{set.stands=L;saveKV('set',set);standSheet()};keep(st.map(q=>{const o=was.find(o=>o.n===q.n);return o?.x!=null?{...q,x:o.x,y:o.y}:q}));toast(`スタンド ${st.length}か所を登録しました`,()=>keep(was));return}
    const was=JSON.stringify({fleet,radio}),h0=home,c0=mach.id,use=JSON.stringify(shift?.use||null),undo=()=>{const o=JSON.parse(was);if(shift&&use!=='null')shift.use=JSON.parse(use);setFleet({list:o.fleet,home:h0,cur:c0});radio=o.radio;done();if(!$('sheet').hidden&&!$('tabs').hidden)menu(true)};
    const done=()=>{if(shift)saveShift();saveKV('radio',radio);if(car(home).name)pinMe();saveMach();layout();dirty=true};
    if(d?.cars.length){const mine=$('rcar').value;if(!mine){say('担当車両を選んでください。',true);$('rcar').focus();return}
      const K=addCars(d,mine,join&&!$('rjoin').hidden);addMen(d.men);done();rg=0;fg=null;tab='mach';menu();toast(`車両 ${d.cars.length}台と無線番号 ${d.men.length}件を登録しました${K.length?`。${K.slice(0,2).join('と')}${K.length>2?`など ${K.length}台`:''}のアワメーターは、あとから入れた値を残しました`:''}`,undo);return}
    const L=d?d.men:parseRadio($('rpa').value);if(!L.length){say('読み取れる行がありません。番号と名前の間を空けてください。',true);return}
    const up=addMen(L);rg=0;rq='';done();tab='redit';menu();toast(`${L.length-up}件を追加${up?`、${up}件を更新`:''}しました`,undo)};
}

/* ---------- 圧雪範囲の登録 ---------- */
/* 自分で登録した範囲と、追加データの範囲の両方があるコース。areas[コース].m に、使うほうを残す（なければ b） */
const SRC={d:['追加データ','追加データの範囲だけを使っています。自分で登録した範囲は、消えずに残っています。'],o:['自分の登録','自分で登録した範囲を使っています。となりのコースへ続く細い道は、追加データの分も足しています。'],b:['両方','自分で登録した範囲と、追加データの範囲を合わせています。']},
  polyOf=c=>c?.poly||(c?.src?areas[c.key]?.poly:null),fullA=c=>{if(c.z)return areaC(c);let n=0;eachInside(solid(c),()=>n++);return n*CELL*CELL};
function setSrc(K,m){const A=areas,was=K.map(k=>[k,A[k]]),put=()=>{saveKV('areas',A);buildC();hud();stale=dirty=true};for(const k of K)A[k]={...A[k],m};put();return()=>{if(areas!==A)return;for(const[k,o]of was)A[k]=o;put()}}
const TWO='範囲が2つあります',twoSrc=()=>C.filter(c=>c.src&&!areas[c.key]?.m);
function srcSheet(back){ // 追加データを入れたときに、1回だけ聞く
  const L=twoSrc();if(!L.length)return false;const n=L.map(c=>esc(sname(c))).join('、');
  sheet(TWO,`<p><b>${n}</b>には、前に自分で登録した範囲と、追加データの範囲の両方があります。</p><p>追加データの範囲は、木や建物をよけた細かい形で、となりのコースとそろえてあります。</p><button class="pri wide" data-a="d">追加データの範囲を使う</button><button class="wide" data-a="b">両方を合わせて使う</button><p>どちらでも、登録した範囲は消えません。「コース」でコースを押すと、いつでも変えられます。</p>`,{short:true});
  act=m=>{const r=setSrc(L.map(c=>c.key),m);back?back():closeSheet();toast(`範囲を「${SRC[m][0]}」にしました`,()=>{r();redraw()})};return true}
function areaSheet(c,road){ // 登録のしかたを選ぶ　road:夏道
  const run=shift&&!parked(),rec=shift?.rec,data=shift&&chunks.some(k=>k.p.length>3)||hist.some(h=>!h.man);
  const row=(a,n,d,ok)=>`<li><button class="row" data-a="${a}" ${ok?'':'disabled'}><span>${n}<small>${d}</small></span><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></li>`;
  const idle='作業中に使えます。エンジンスタートのあと、アイドルを終えてから押してください',busy=rec?`いま${esc(recName())}を記録中です。先に終えてください`:'';
  if(road)sheet('夏道を登録',`<ul class="list how">${row('map','地図の道から選ぶ','夏の地図にある道を押して選びます',true)}
  ${row('drive','これから走って登録',busy||(run?'ここから走った線を、夏道として記録します':idle),run&&!rec)}
  ${row('line','走った線から登録',data?'今回や過去の走行から、道にする線を選びます':'走行データがまだありません',data)}</ul>`,{short:true});
  else sheet(c?`${cname(c)}の範囲`:'新しい圧雪範囲',`<ul class="list how">${row('drive','これから走って登録',busy||(run?'ここから走った線を記録します。端から塗っても、ふちを一周しても登録できます':idle),run&&!rec)}
  ${row('line','走った線から登録',data?'今回や過去の走行から、範囲に入れる線を選びます':'走行データがまだありません',data)}
  ${row('draw',polyOf(c)?'指で直す':'指で描いて登録',polyOf(c)?'登録した範囲の角を動かします':c?.z?'SnowSatの区切りの線を、下書きにします':'地図をタップして、範囲の角を決めます',true)}</ul>`,{short:true});
  act=a=>{if(a==='drive')startRec(c,road);if(a==='line')openPick(c,{road});if(a==='draw')startEdit(c);if(a==='map')openRoads()};
}
function startEdit(c,shape){ // shape: 走った線から作った形
  closeSheet();const mine=polyOf(c),made=!!shape||!!mine;
  edit={c,key:c?c.key:null,name:c?cname(c):'新しい範囲',poly:[...(shape||mine||[])],undo:[],grab:-1,draft:!made&&!!(c?.main||c?.z)};
  if(edit.draft)edit.poly=c.z?rim(c):ribbon(c);
  editHud();layout();if(edit.poly.length)fit(boundsOf({P:[edit.poly]}),44);else if(veh&&follow){cam.x=veh.x;cam.y=veh.y;cam.rot=0;cam.s=Math.max(cam.s,1)}
}
function ribbon(c){ // コース線の幅から、手直し用の下書きを作る
  const w=cwid(c)/2,pick=l=>{const n=Math.max(2,Math.round(c.len/90)),o=[];for(let i=0;i<=n;i++)o.push(l[Math.round(i*(l.length-1)/n)]);return o};
  return[...pick(lane(c.main,-w)),...pick(lane(c.main,w)).reverse()].flat();
}
function rim(c){ // SnowSatの区切りの線から、手直し用の下書きを作る。指で直せるくらいまで、角を減らす
  const p=c.P.reduce((a,b)=>polyArea(b)>polyArea(a)?b:a),T=[];for(let i=0;i<p.length;i+=2)T.push([p[i],p[i+1]]);let e=1,Q=thin(T,e);while(Q.length>40&&e<4||Q.length>160)Q=thin(T,e*=1.3);return Q.flat();
}
const keepEdit=()=>{edit.undo.push([...edit.poly]);if(edit.undo.length>200)edit.undo.shift()};
function grabAt(x,y){let b=-1,bd=26;for(let i=0;i<edit.poly.length;i+=2){const q=toScr(edit.poly[i],edit.poly[i+1]),d=Math.hypot(q[0]-x,q[1]-y);if(d<bd){bd=d;b=i}}return b}
function editHud(){
  const n=edit.poly.length/2;$('ename').textContent=edit.name;
  $('einfo').textContent=n<3?'範囲の角を順にタップします。3か所以上必要です。':`${ha(polyArea(edit.poly))} ha　${edit.draft?'下書きです。角を指で動かして直します。':'角を動かすか、タップで足します。'}`;
  $('eundo').disabled=!edit.undo.length;$('eclear').disabled=!n;$('esave').disabled=n<3;dirty=true;refoot();
}
const refoot=settle; // 文章の行数が変わって下の画面の高さが変わったとき
function drawEdit(){
  const p=edit.poly;if(!p.length)return;const Q=[];for(let i=0;i<p.length;i+=2)Q.push(toScr(p[i],p[i+1]));
  g.beginPath();Q.forEach((q,i)=>i?g.lineTo(...q):g.moveTo(...q));if(Q.length>2){g.closePath();g.fillStyle=K.editF;g.fill()}g.lineJoin='round';g.strokeStyle=K.onS;g.lineWidth=6;g.stroke();g.strokeStyle=K.txt;g.lineWidth=3;g.stroke();
  const r=Q.length>60?4:Q.length>24?6:9;Q.forEach((q,i)=>{g.beginPath();g.arc(q[0],q[1],r,0,7);g.fillStyle=i===Q.length-1?K.red:K.txt;g.fill();g.lineWidth=2;g.strokeStyle=K.onS;g.stroke()});
}
function closeMap(){edit=past=pick=deep=null;cam.rot=0;layout();if(shift&&!parked()&&veh)setFollow(true);else whole()} // 地図だけの画面から戻る
$('eundo').onclick=()=>{edit.poly=edit.undo.pop()||[];editHud()};
$('eclear').onclick=()=>{keepEdit();edit.poly=[];edit.draft=false;editHud()};
$('eline').onclick=()=>openPick(edit.c);
$('ecancel').onclick=()=>{const e=edit;closeMap();if(e.undo.length)toast('範囲の登録をやめました',()=>{if(still())return;edit=e;editHud();layout();fit(boundsOf({P:[e.poly]}),44)})};
$('esave').onclick=()=>saveArea(edit.c,edit.poly);
function putArea(key,name,P){
  const A=areas,o=A[key],two=C.some(c=>c.key===key&&(c.src||c.z));A[key]={...o,...(key[0]==='a'&&!o?{name}:{}),poly:P,t:Date.now(),...(two?{m:o?.m==='b'?'b':'o'}:{})};saveKV('areas',A);closeSheet();closeMap();buildC();hud();
  toast(`${name}の範囲を登録しました（${ha(polyArea(P))} ha）`,()=>{if(areas!==A)return;if(o)A[key]=o;else delete A[key];saveKV('areas',A);buildC();hud();stale=dirty=true});
}
function saveArea(c,poly){
  const P=poly.map(v=>Math.round(v*10)/10);if(c){putArea(c.key,cname(c),P);return}
  const n={};let all=0;eachInside([P],k=>{all++;if(owner[k])n[owner[k]-1]=(n[owner[k]-1]||0)+1}); // 重なっているコースを、登録先の候補に出す
  const L=Object.entries(n).filter(e=>e[1]>all*.1).sort((a,b)=>b[1]-a[1]).map(e=>C[e[0]]),first=L[0]&&!L[0].poly&&n[L[0].i]>all*.5?L[0].i:'';
  sheet('範囲を登録',`<p>${ha(polyArea(P))} ha</p>${L.length?`<label for="ato">登録先</label><select id="ato"><option value="">新しい範囲</option>${L.map(k=>`<option value="${k.i}" ${first===k.i?'selected':''}>${esc(cname(k))}${polyOf(k)?'（前に登録した範囲と入れ替え）':''}</option>`).join('')}</select>`:''}
  <div id="anew"><label for="ana">名前</label><input type="text" id="ana" maxlength="30" placeholder="例：第2リフト降り場"></div><p id="rerr" class="err" hidden>名前を入れてください。</p><button class="pri wide" data-a="save">登録</button>`,{short:true});
  const to=()=>$('ato')?.value||'',show=()=>{$('anew').hidden=to()!=='';$('rerr').hidden=true};show();if($('ato'))$('ato').onchange=show;
  act=()=>{if(to()!==''){const k=C[to()];putArea(k.key,cname(k),P);return}const name=$('ana').value.trim();if(!name){$('rerr').hidden=false;return}putArea('a'+Date.now(),name,P)};
}

function saveRoad(S){
  const near=(x,y)=>{const n=courseAt(x,y);if(n>=0&&!C[n].road)return C[n];let b=null,bd=200; // 道の端に近いコース
    for(const c of C)if(!c.road)for(const l of c.P||c.lines)for(let i=2;i<l.length;i+=2){const ax=l[i-2],ay=l[i-1],dx=l[i]-ax,dy=l[i+1]-ay,t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1),0,1),d=Math.hypot(x-ax-t*dx,y-ay-t*dy);if(d<bd){bd=d;b=c}}return b};
  const l=S.lines[0],N=uniq([near(l[0],l[1]),near(l.at(-2),l.at(-1))].filter(Boolean).map(c=>short(cname(c)))),base=`${N.join('〜')}${N.length?'の':''}夏道`,has=n=>C.some(c=>cname(c)===n);let name=base;for(let i=2;has(name);i++)name=`${base}${i}`;
  sheet('夏道を登録',`<p>${len1(S.len)}</p><label for="ana">名前</label><input type="text" id="ana" maxlength="30" value="${esc(name)}"><p id="rerr" class="err" hidden>名前を入れてください。</p><button class="pri wide" data-a="save">登録</button>`,{short:true});
  act=()=>{const name=$('ana').value.trim(),A=areas,k='r'+Date.now();if(!name){$('rerr').hidden=false;return}
    A[k]={name,lines:S.lines,t:Date.now()};saveKV('areas',A);closeSheet();closeMap();buildC();hud();
    toast(`「${name}」を登録しました（${len1(S.len)}）`,()=>{if(areas!==A)return;delete A[k];tasks=tasks.filter(t=>t.c!==k);saveKV('areas',A);saveKV('tasks',tasks);buildC();hud();stale=dirty=true})};
}

/* ---------- 走った線から範囲を作る ---------- */
const TURN=20,CLOSE=6; // 折り返しを見つける長さ（m）／この倍までの塗り残しは、範囲の中とみなす（m）
function reachOf(c,r,m=new Uint8Array(GW*GH)){ // コースから r m 以内のマス
  const set=n=>{m[n]=1};if(c.P)eachInside(solid(c),set,!!c.z);else r+=cwid(c)/2;
  for(const l of c.P?c.P.map(p=>[...p,p[0],p[1]]):c.lines)for(let k=2;k<l.length;k+=2)eachCell(l[k-2],l[k-1],l[k],l[k+1],r,set);
  return m;
}
function strands(ch,c,all){ // 走行の記録を、折り返しとコースの境目で切り、1本ずつ選べる線にする。線の k は、走ったコースの番号（外は -1）
  // all:圧雪した線を直すとき。どのコースでもよいので、コースに近いマスを渡す。続けて走ったまとまりごとに {src:元の記録, L:[線]} を返し、線には点ごとの時刻 T も持たせる
  const J=[],out=[],far=all||c&&reachOf(c,50);
  for(const k of ch){const e=J.at(-1),on=k.g!==0,T=all&&Array.from({length:k.p.length/2},(_,i)=>k.t+(k.s?.[i]||0)*1000);
    if(e&&e.run===k.run&&e.g===on&&e.w===k.w&&!e.e&&!k.e&&Math.hypot(e.p.at(-2)-k.p[0],e.p.at(-1)-k.p[1])<1){const z=all&&(e.p.at(-2)!==k.p[0]||e.p.at(-1)!==k.p[1])?0:1;for(let i=2*z;i<k.p.length;i++)e.p.push(k.p[i]);if(all){for(let i=z;i<T.length;i++)e.T.push(T[i]);e.src.push(k)}}
    else J.push({run:k.run,g:on,w:k.w,...(k.e?{e:1}:{}),p:[...k.p],T,src:[k],L:[]})}
  for(const G of J){
    const{p,T,src,L,...o}=G,n=p.length/2,D=[0],B=[],cut=new Set();for(let i=1;i<n;i++)D[i]=D[i-1]+Math.hypot(p[2*i]-p[2*i-2],p[2*i+1]-p[2*i-1]);
    for(let i=0,a=0,b=0;i<n;i++){ // 前後 20 m の向きの差
      while(a<i&&D[i]-D[a+1]>=TURN)a++;while(b<n-1&&D[b]-D[i]<TURN)b++;
      B[i]=D[i]-D[a]<TURN||D[b]-D[i]<TURN?0:Math.abs(turn(0,Math.atan2(p[2*b]-p[2*i],p[2*b+1]-p[2*i+1])-Math.atan2(p[2*i]-p[2*a],p[2*i+1]-p[2*a+1]),1));
    }
    if(!o.e)for(let i=1;i<n-1;i++)if(B[i]>1.75){let top=i,j=i;while(j<n&&B[j]>1.75){if(B[j]>B[top])top=j;j++}cut.add(top);i=j}
    const on=[];for(let i=0;i<n;i++){const k=cellAt(p[2*i],p[2*i+1]),z=k<0?-1:owner[k]-1;on[i]=all?+(k>=0&&!!far[k]):c&&k>=0&&z<0&&far[k]?c.i:z} // on:点ごとのコース。コースのすぐ外は、登録するコースに含める
    if(!o.e)for(let i=0,j;i<n;i=j){j=i+1;while(j<n&&on[j]===on[i])j++;if((i||j<n)&&D[j-1]-D[i]<TURN)on.fill(i?on[i-1]:on[j],i,j);else if(i&&on[i]!==on[i-1])cut.add(i)}
    let a=0;for(const b of[...cut,n-1].sort((x,y)=>x-y)){
      if(all&&b<n-1&&Math.min(D[b]-D[a],D[n-1]-D[b])<3)continue; // 切れ端は、続きの線に含める
      const q={...o,p:p.slice(2*a,2*b+2),len:D[b]-D[a],k:on[(a+b)>>1],own:all?!!on[(a+b)>>1]:!c||on[(a+b)>>1]===c.i,on:false};if(all)L.push({...q,T:T.slice(a,b+1)});else if(q.len>=3)out.push(q);a=b}
  }
  return all?J:out;
}
const share=(q,m)=>{let k=0;for(let i=0;i<q.p.length;i+=2){const n=cellAt(q.p[i],q.p[i+1]);if(n>=0&&m[n])k++}return k/(q.p.length/2)}; // 線のうち、マス m に入っている割合
const lay=(q,r,m)=>{for(let i=2;i<q.p.length;i+=2)eachCell(q.p[i-2],q.p[i-1],q.p[i],q.p[i+1],r,n=>{m[n]=1})}; // 線から r m 以内のマスに印をつける
function spread(F,near){ // near:選んだ線の近くのマス。隣に続く線を、広がらなくなるまで足す
  for(let more=true;more;){more=false;for(const q of F)if(!q.on&&share(q,near)>=.6){q.on=true;lay(q,q.w/2+8,near);more=true}}
}
function choose(L,c){ // コースの中を圧雪した線と、その隣に続く線をはじめから選んでおく
  const G=L.filter(q=>q.g&&q.own),seed=reachOf(c,10),near=new Uint8Array(GW*GH);
  for(const q of G)if(share(q,seed)>=.5){q.on=true;lay(q,q.w/2+8,near)}
  spread(G,near);
}
const gap=(a,b)=>Math.hypot(a.p.at(-2)-b.p[0],a.p.at(-1)-b.p[1]),loops=L=>gap(L.at(-1),L[0])<=40&&L.reduce((m,q)=>m+q.len,0)>3*gap(L.at(-1),L[0])+60; // 線の終わりから次の線までの長さ／一周して戻ったか
function sweep(L){ // 選んだ線を圧雪の幅で塗り、すき間を埋めて、外側の輪郭を返す
  const S=[],on=L.filter(q=>q.on);if(!on.length)return null;
  for(const q of on)for(let i=2;i<q.p.length;i+=2)S.push([q.p[i-2],q.p[i-1],q.p[i],q.p[i+1],q.w/2+CLOSE]);
  const tie=(a,b)=>S.push([a.p.at(-2),a.p.at(-1),b.p[0],b.p[1],Math.min(a.w,b.w)/2+CLOSE]);
  for(let i=1;i<L.length;i++)if(L[i].on&&L[i-1].on&&gap(L[i-1],L[i])<=30)tie(L[i-1],L[i]); // 続けて走った線の切れ目をつなぐ
  const a=on[0],z=on.at(-1);if(L.indexOf(z)-L.indexOf(a)===on.length-1&&loops(on))tie(z,a); // 一周して戻ったら、輪を閉じる
  const b=[1e9,1e9,-1e9,-1e9];for(const s of S){grow(b,s[0],s[1]);grow(b,s[2],s[3])}
  const pd=Math.max(...on.map(q=>q.w))/2+CLOSE+4,x0=b[0]-pd,y0=b[1]-pd,W=b[2]+pd-x0,H=b[3]+pd-y0,q=Math.max(1,Math.sqrt(W*H/1.2e6)),nx=Math.ceil(W/q),ny=Math.ceil(H/q),m=new Uint8Array(nx*ny);
  for(const[ax,ay,bx,by,r]of S){const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy,i0=Math.max(0,Math.floor((Math.min(ax,bx)-r-x0)/q)),i1=Math.min(nx-1,Math.ceil((Math.max(ax,bx)+r-x0)/q)),j1=Math.min(ny-1,Math.ceil((Math.max(ay,by)+r-y0)/q));
    for(let j=Math.max(0,Math.floor((Math.min(ay,by)-r-y0)/q));j<=j1;j++)for(let i=i0;i<=i1;i++){if(m[j*nx+i])continue;const x=x0+(i+.5)*q-ax,y=y0+(j+.5)*q-ay,t=l?clamp((x*dx+y*dy)/l,0,1):0;if((x-t*dx)**2+(y-t*dy)**2<=r*r)m[j*nx+i]=1}}
  const flood=(st,from,to)=>{let k=0;m[st]=to;const Q=[st];while(Q.length){const n=Q.pop(),i=n%nx;k++;for(const e of[i?n-1:-1,i<nx-1?n+1:-1,n-nx,n+nx])if(e>=0&&e<m.length&&m[e]===from){m[e]=to;Q.push(e)}}return k};
  flood(0,0,2);let hole=0;const f=new Float32Array(m.length);for(let n=0;n<m.length;n++){if(!m[n])hole++;f[n]=m[n]===2?0:1e9;m[n]=m[n]===2?0:1} // 囲まれた内側は範囲に入れる
  const pass=(n,o,c)=>{if(f[o]+c<f[n])f[n]=f[o]+c},R2=Math.SQRT2; // 広げた分だけ、外側から戻す
  for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++){const n=j*nx+i;pass(n,n-1,1);pass(n,n-nx,1);pass(n,n-nx-1,R2);pass(n,n-nx+1,R2)}
  for(let j=ny-2;j>0;j--)for(let i=nx-2;i>0;i--){const n=j*nx+i;pass(n,n+1,1);pass(n,n+nx,1);pass(n,n+nx+1,R2);pass(n,n+nx-1,R2)}
  for(let n=0;n<m.length;n++)if(f[n]<=CLOSE/q+.5)m[n]=0;
  let big=0,at=-1,sum=0;for(let n=0;n<m.length;n++)if(m[n]===1){const k=flood(n,1,3);sum+=k;if(k>big){big=k;at=n}}if(at<0)return null;
  flood(at,3,4);
  // いちばん大きいまとまりの縁をたどる。at は最下段の左端なので、その下の辺から始める
  const inn=(i,j)=>i>=0&&j>=0&&i<nx&&j<ny&&m[j*nx+i]===4,T=[];let i=at%nx,j=(at-at%nx)/nx,dir=0;const si=i,sj=j; // 格子の角 (i,j) から dir（0:右 1:上 2:左 3:下）へ進む。内側は左
  do{const[u,v]=[[1,0],[0,1],[-1,0],[0,-1]][dir];T.push([x0+(i+u/2)*q,y0+(j+v/2)*q]);i+=u;j+=v;
    const L=[[i,j],[i-1,j],[i-1,j-1],[i,j-1]][dir],R=[[i,j-1],[i,j],[i-1,j],[i-1,j-1]][dir];if(inn(...R))dir=(dir+3)%4;else if(!inn(...L))dir=(dir+1)%4}while((i!==si||j!==sj||dir!==0)&&T.length<4e5);
  let e=q*.9,P=thin(T,e);while(P.length>60&&e<3||P.length>160)P=thin(T,e*=1.3);
  return{poly:P.flat(),n:on.length,hole:hole*q*q,rest:(sum-big)*q*q};
}
function thin(T,e,open){ // 輪郭の点を、ずれが e m に収まるように減らす　open:閉じていない線
  let far=0,fd=-1;T.forEach((p,i)=>{const d=Math.hypot(p[0]-T[0][0],p[1]-T[0][1]);if(d>fd){fd=d;far=i}});
  const z=T.length-1,keep=new Set([0,open?z:far]),P=open?T:[...T,T[0]],St=open?[[0,z]]:[[0,far],[far,z+1]];
  while(St.length){const[a,b]=St.pop(),[ax,ay]=P[a],dx=P[b][0]-ax,dy=P[b][1]-ay,l=dx*dx+dy*dy;let w=-1,wd=e;
    for(let i=a+1;i<b;i++){const x=P[i][0]-ax,y=P[i][1]-ay,t=l?clamp((x*dx+y*dy)/l,0,1):0,d=Math.hypot(x-t*dx,y-t*dy);if(d>wd){wd=d;w=i}}
    if(w>0){keep.add(w);St.push([a,w],[w,b])}}
  return[...keep].sort((a,b)=>a-b).map(i=>T[i]);
}
function wayOf(L){ // 選んだ線をつないで、道の線にする。同じ所を何度通っても1本にまとめる
  const on=L.filter(q=>q.on),m=new Uint8Array(GW*GH),P=[];if(!on.length)return null;
  for(const q of[...on].sort((a,b)=>b.len-a.len)){
    const n=q.p.length/2,out=[];for(let i=0;i<n;i++){const k=cellAt(q.p[2*i],q.p[2*i+1]);out[i]=k<0||!m[k]}
    for(let i=0,j;i<n;i=j){j=i+1;while(j<n&&out[j]===out[i])j++;if(!out[i])continue;const p=q.p.slice(2*Math.max(0,i-1),2*Math.min(n,j+1));if(lenOf(p)>=15||!P.length)P.push(p)}
    lay(q,8,m);
  }
  const rev=p=>{const o=[];for(let i=p.length-2;i>=0;i-=2)o.push(p[i],p[i+1]);return o},far=(a,b)=>Math.hypot(a.at(-2)-b[0],a.at(-1)-b[1]);
  for(let more=true;more;){more=false; // 端が近い線どうしを、1本につなぐ
    for(let i=0;i<P.length&&!more;i++)for(let j=i+1;j<P.length;j++){const a=P[i],b=P[j],[x,y]=[[a,b],[b,a],[a,rev(b)],[rev(a),b]].reduce((s,t)=>far(...t)<far(...s)?t:s);if(far(x,y)>12)continue;P[i]=[...x,...y.slice(far(x,y)<.1?2:0)];P.splice(j,1);more=true;break}}
  const lines=P.map(p=>{const T=[];for(let i=0;i<p.length;i+=2)T.push([p[i],p[i+1]]);return thin(T,1.5,true).flat().map(v=>Math.round(v*10)/10)}).sort((a,b)=>lenOf(b)-lenOf(a)).slice(0,60);
  return{lines,n:on.length,len:lines.reduce((m,l)=>m+lenOf(l),0)};
}
const form=P=>P.road?wayOf(P.L):sweep(P.L);
const dayLines=async s=>(s?await chunksOf(s):chunks).filter(k=>k.p.length>3&&!k.e).sort((a,b)=>a.t-b.t);
async function openPick(c,o={}){ // o.h: 見ていた過去の記録　o.from: この時刻から後に走った線を使う　o.road: 夏道として登録する
  const src=[...(shift&&chunks.some(k=>k.p.length>3)?[null]:[]),...hist.filter(h=>!h.man)];if(!src.length){toast('走行データがまだありません');return}
  const P={c,road:!!o.road,name:o.road?'新しい夏道':c?cname(c):'新しい範囲',src,i:-1,from:o.from,L:[],ch:null,shape:null};
  let i=o.h?src.indexOf(o.h):0;
  if(!o.h&&!o.from&&c)for(let k=0;k<src.length;k++){if(src[k]&&!src[k].cov?.[c.key])continue;await loadPick(P,k);if(P.shape){i=k;break}} // コースを走った、いちばん新しい記録から始める
  if(P.i!==i)await loadPick(P,i);
  closeSheet();edit=past=null;pick=P;setFollow(false);pickHud();layout();
  fitPick(c&&!P.L.some(q=>q.on)&&boundsOf(c));
}
function fitPick(b){ // 選んである線（なければ、すべての線）が入るように、地図を合わせる
  const L=pick.L.filter(q=>q.on);if(!b){b=[1e9,1e9,-1e9,-1e9];for(const q of L.length?L:pick.L)for(let k=0;k<q.p.length;k+=2)grow(b,q.p[k],q.p[k+1])}
  if(b[2]>=b[0])fit([b[0]-15,b[1]-15,b[2]+15,b[3]+15],30);
}
async function loadPick(P,i){
  P.want=i;const s=P.src[i],ch=await dayLines(s);if(P.want!==i)return;P.i=i;P.ch=s?ch:null;
  const now=P.from&&!s,L=P.L=strands(now?ch.filter(k=>k.t>=P.from):ch,P.c);
  if(now){ // 記録した線は、はじめから選んでおく。登録するコースから離れた、ほかのコースとコースの外は選ばない
    const c=P.c,near=c&&reachOf(c,60),far=c&&reachOf(c,120),ok=q=>!c||q.k===c.i||share(q,q.k<0?far:near)>=.5;
    const round=L.length&&loops(L)&&L.filter((q,i)=>i&&q.k===L[i-1].k).length<3,all=round||!L.some(ok);for(const q of L)q.on=all||ok(q); // round:ふちを一周しただけのとき。折り返しがほとんどない
  }else if(P.c)choose(L,P.c);else if(!s&&!P.road){const r=L.filter(q=>q.g).at(-1)?.run;for(const q of L)q.on=q.g&&q.run===r}
  for(const q of L)q.pre=q.on;P.shape=form(P);
}
function openRoads(){ // 夏の地図にある道から選ぶ
  const m=new Uint8Array(GW*GH);for(const c of C)if(c.road)reachOf(c,5,m); // 登録してある道は出さない
  closeSheet();edit=past=null;pick={road:true,map:true,name:'新しい夏道',src:[],i:0,L:M.roads.map(p=>({p,w:6,len:lenOf(p),k:-1,on:false,pre:false})).filter(q=>share(q,m)<.9),ch:null,shape:null};
  setFollow(false);pickHud();layout();stale=true;if(shift&&veh){cam.x=veh.x;cam.y=veh.y;cam.rot=0;cam.s=.35}else whole();
}
const byCourse=P=>{const G=new Map();for(const q of P.L){const e=G.get(q.k)||{k:q.k,L:[]};G.set(q.k,e);e.L.push(q)}return[...G.values()].sort((a,b)=>(b.k===P.c?.i)-(a.k===P.c?.i)||(a.k<0)-(b.k<0))}; // 線を、走ったコースごとにまとめる
async function dayPick(d){const P=pick;await loadPick(P,(P.want??P.i)+d);if(pick!==P)return;stale=true;pickHud()}
function pickHud(){
  const m=!!pick.mend;$('lbar').classList.toggle('mend',m);for(const i of['lprev','lnext','lfix'])$(i).hidden=m;$('lbar').setAttribute('aria-label',m?pick.name:pick.map?'地図の道から夏道を登録':`走った線から${pick.road?'夏道':'圧雪範囲'}を登録`);$('lsave').textContent=m?'この通りに直す':pick.road?'この道で保存':'この範囲で保存';
  const G=m||pick.map?[]:byCourse(pick),many=G.length>1;$('lcs').hidden=!many;$('lbar').classList.toggle('map',!!pick.map);if(m){mendHud();return}
  const P=pick,S=P.shape,s=P.src[P.i],all=P.L.length&&P.L.every(q=>q.on),how=`線${many?'か、下のコース名':''}を押して、入れる・外すを選べます。`;
  if(many)$('lcs').innerHTML=G.map(({k,L})=>{const n=L.filter(q=>q.on).length;return`<button data-k="${k}" aria-pressed="${n>0}">${k<0?'コースの外':esc(short(cname(C[k])))}<small>${n&&n<L.length?n+'/':''}${L.length}本</small></button>`}).join('');
  $('lname').textContent=P.name;$('lday').textContent=s?md(s.start):'今回の作業';$('lprev').disabled=P.i>=P.src.length-1;$('lnext').disabled=P.i<=0;
  $('linfo').innerHTML=P.road?S?`<b>${S.n}本　${len1(S.len)}</b><small>${P.map?'続きの道も押すと、つないで登録します。':how}</small>`:P.map?'<b>道を選んでください</b><small>細い線が、夏の地図にある道です。使う道を押してください。</small>':`<b>線を選んでください</b><small>${P.L.length?`夏道にする線${many?'か、下のコース名':''}を押してください。`:'この日の走行データはありません。'}</small>`
    :S?`<b>${S.n}本　${ha(polyArea(S.poly))} ha</b><small>${S.rest>50?`離れた所にある ${ha(S.rest)} ha は入りません。${many?'いらないコースは、下の名前を押して外せます。':'分けて登録してください。'}`:!many&&S.hole>400?'囲まれた内側も範囲に入ります。':how}</small>`
    :`<b>線を選んでください</b><small>${P.L.length?`範囲に入れる線${many?'か、下のコース名':''}を押してください。`:'この日の走行データはありません。'}</small>`;
  $('lall').textContent=all||P.map?'全部外す':'全部選ぶ';$('lall').disabled=P.map?!S:!P.L.length;$('lfix').hidden=P.road;$('lfix').disabled=$('lsave').disabled=!S;dirty=true;refoot();
}
function tapLine(x,y){
  const[mx,my]=toMap(x,y);let b=null,bd=24/cam.s;
  for(const q of pick.mend?pick.L.filter(seen):pick.L)for(let i=2;i<q.p.length;i+=2){const ax=q.p[i-2],ay=q.p[i-1],dx=q.p[i]-ax,dy=q.p[i+1]-ay,t=clamp(((mx-ax)*dx+(my-ay)*dy)/(dx*dx+dy*dy||1),0,1),d=Math.hypot(mx-ax-t*dx,my-ay-t*dy);if(d<bd){bd=d;b=q}}
  if(!b)return;b.on=!b.on;if(pick.mend)mendView();else pick.shape=form(pick);pickHud();
}
$('lcs').onclick=e=>{ // コースごとに、まとめて外す・入れる。入れるときは、はじめの選び方に戻す
  const b=e.target.closest('button');if(!b)return;const L=pick.L.filter(q=>q.k===+b.dataset.k),on=!L.some(q=>q.on),pre=L.some(q=>q.pre);
  for(const q of L)q.on=on&&(!pre||q.pre);pick.shape=form(pick);pickHud();fitPick();
};
function trace(p){for(let i=0;i<p.length;i+=2){const q=toScr(p[i],p[i+1]);i?g.lineTo(...q):g.moveTo(...q)}}
function drawPick(){
  if(pick.mend){drawMend();return}
  g.lineJoin=g.lineCap='round';const line=(on,w,c)=>{g.beginPath();for(const q of pick.L)if(q.on===on)trace(q.p);g.lineWidth=w;g.strokeStyle=c;g.stroke()};
  const area=pick.shape?.poly;if(area){g.beginPath();trace(area);g.closePath();g.fillStyle=K.editF;g.fill()}
  const w=clamp(cam.s*2,1,2.6)*(pick.road?1.5:1);line(false,w+2,K.halo);line(false,w*.7,K.txt3);line(true,w+2,K.onS);line(true,w,K.duty); // 引いて見るときは細くして、範囲の縁を隠さない
  if(area){g.beginPath();trace(area);g.closePath();g.lineWidth=5;g.strokeStyle=K.onS;g.stroke();g.lineWidth=2.6;g.strokeStyle=K.txt;g.stroke()}
}
function drawRec(){ // 記録している線を、走りながら見せる
  g.lineJoin=g.lineCap='round';g.beginPath();for(const k of chunks)if(k.t>=shift.rec.t)trace(k.p);g.lineWidth=7;g.strokeStyle=K.onS;g.stroke();g.lineWidth=3.6;g.strokeStyle=K.duty;g.stroke();
}
$('lprev').onclick=()=>dayPick(1);$('lnext').onclick=()=>dayPick(-1);
$('lall').onclick=()=>{if(pick.mend){mendAll();return}const v=!pick.map&&!pick.L.every(q=>q.on);for(const q of pick.L)q.on=v;pick.shape=form(pick);pickHud()};
$('lfix').onclick=()=>{const P=pick;pick=null;startEdit(P.c,P.shape.poly)};
$('lcancel').onclick=()=>{const P=pick;if(P.mend){closeMend(P);return}closeMap();if(P.shape)toast(`${P.road?'夏道':'範囲'}の登録をやめました`,()=>{if(still())return;pick=P;setFollow(false);pickHud();layout();stale=true;fitPick()})};
$('lsave').onclick=()=>pick.mend?saveMend():pick.road?saveRoad(pick.shape):saveArea(pick.c,pick.shape.poly);
function markLine(){closeChunk();if(gps&&(shift.demo||Date.now()-gps.t<4000)&&gps.acc<=ACC_MAX)paint(gps.x,gps.y,groom)} // ここで線を切る
const recName=()=>shift.rec.key?`${shift.rec.name}の範囲`:shift.rec.name;
function startRec(c,road){
  closeSheet();shift.rec={key:c?.key??null,name:road?'新しい夏道':c?cname(c):'新しい範囲',...(road?{road}:{}),t:clock()};markLine();saveShift();layout();if(veh)setFollow(true);
  toast('ここから走った線を記録します');
}
async function endRec(){
  const r=shift.rec;markLine();if(!chunks.some(k=>k.t>=r.t&&k.p.length>3)){delete shift.rec;saveShift();layout();toast('走った線がないため、記録をやめました');return}
  await openPick(C.find(c=>c.key===r.key),{from:r.t,road:r.road});delete shift.rec;saveShift();
}
function recHud(){
  const r=!still()&&!ar&&!parked()&&shift?.rec;$('rec').hidden=!r;if(!r)return;
  let d=0;for(const k of chunks)if(k.t>=r.t)for(let i=2;i<k.p.length;i+=2)d+=Math.hypot(k.p[i]-k.p[i-2],k.p[i+1]-k.p[i-1]);
  $('rname').textContent=recName();$('rlen').textContent=`記録中　${len1(d)}`;
}
$('rend').onclick=()=>endRec();

/* ---------- 走った線を、あとから圧雪した線に直す ---------- */
// 「圧雪を開始」を押さずに走った線も記録に残っているので、あとから圧雪にできる。逆に、圧雪した線から外すこともできる
// 選ぶ線 {g:いま圧雪かどうか, on:直したあと, pre:はじめに選んであったか, p, T:点ごとの時刻, link:途切れた所をつなぐ推定の線なら、前と後の線}
const len1=d=>d<1000?Math.round(d)+' m':km(d)+' km',lenAll=L=>len1(L.reduce((m,q)=>m+q.len,0));
const seen=q=>!q.link||q.link.every(x=>x.on); // つなぐ線は、前と後の両方が圧雪のときだけ使う
function mendOf(ch,from=0,D){ // コースの中や、その隣を走っただけの線は、はじめから選んでおく。もう圧雪してある所を通った線と、from（前に直した時刻）より前の線は選ばない
  const all=new Uint8Array(GW*GH),done=new Uint8Array(GW*GH),near=new Uint8Array(GW*GH);for(const c of C)if(!lax(c)||loose(c)||!skipped(c,D))reachOf(c,40,all);
  const G=strands(ch,null,all),L=G.flatMap(q=>q.L);for(const q of L){q.on=q.g;if(q.g){lay(q,q.w/2,done);lay(q,q.w/2+8,near)}}
  const rest=q=>{const b=box({p:q.p}).bb;return Math.hypot(b[2]-b[0],b[3]-b[1])<12&&q.T.at(-1)-q.T[0]>6e4}; // 止まっていた間のゆれ
  const F=L.filter(q=>!q.g&&q.T[0]>=from&&share(q,done)<.5&&!rest(q));for(const q of F)if(q.own){q.on=true;lay(q,q.w/2+8,near)}
  spread(F,near);
  for(let i=1;i<G.length;i++){ // 測位が途切れた所。短くて無理のない所は、はじめからつなぐ
    const A=G[i-1].L.at(-1),B=G[i].L[0],a={x:A.p.at(-2),y:A.p.at(-1)},b={x:B.p[0],y:B.p[1]},D=Math.hypot(b.x-a.x,b.y-a.y),t=A.T.at(-1),s=Math.max(0,B.T[0]-t)/1000;
    if(D<8||D>s*8+30||s>1800)continue; // ほとんど離れていない／測位の飛び／長く途切れた所
    const p=route(a,b),l=p&&lenOf(p);if(!p||l>1500)continue;
    const w=(t-A.T[0])/1000,r=l/((w>9?Math.max(A.len/w,1):2.5)*s),T=[t];let d=0;for(let k=2;k<p.length;k+=2){d+=Math.hypot(p[k]-p[k-2],p[k+1]-p[k-1]);T.push(t+s*1000*d/(l||1))}
    L.push({run:A.run,w:A.w,g:false,e:1,link:[A,B],p,T,len:l,on:s<=300&&(l<=60||r>=.45&&r<=1.9)&&!(A.g&&B.g)});
  }
  for(const q of L)q.pre=q.on;return{G,L};
}
async function openMend(s,back){ // s:終えた記録。なければ今の作業　back:終えたあとに戻る画面
  if(!s)markLine();const ch=(s?await chunksOf(s):chunks.filter(k=>k!==cur)).filter(k=>k.p.length>3).sort((a,b)=>a.t-b.t);
  if(!ch.length){toast('走った線の記録がありません');return}
  closeSheet();edit=past=null;pick={mend:true,s,sh:shift,ch0:ch,at:Date.now(),name:mendName(ch.some(k=>k.g===0)),back,...mendOf(ch,(s||shift).mend,s&&(s.duty||[]))};
  showMend();
}
const mendName=t=>t?'走った線を圧雪にする':'圧雪した線を直す';
function showMend(){
  setFollow(false);mendView();pickHud();layout();const N=pick.L.filter(q=>q.on&&!q.g),b=[1e9,1e9,-1e9,-1e9];for(const q of N.length?N:pick.L)for(let i=0;i<q.p.length;i+=2)grow(b,q.p[i],q.p[i+1]);
  fit([b[0]-20,b[1]-20,b[2]+20,b[3]+20],30);
}
function mendView(){ // 地図の圧雪の筋を、直したあとの形で見せる
  pick.ch=pick.L.filter(q=>seen(q)&&(q.on||!q.e)).map(q=>{q.v??=box({w:q.w,p:q.p,...(q.e?{e:1}:{})});q.v.g=q.on?1:0;return q.v});stale=true;
}
const mended=P=>{const S=P.L.filter(seen);return[S.filter(q=>q.on&&!q.g),S.filter(q=>!q.on&&q.g)]}; // [圧雪にする線, 外す線]
function mendHud(){
  const P=pick,[up,dn]=mended(P),own=P.L.filter(q=>!q.link),all=own.every(q=>q.on);
  $('lname').textContent=P.name;$('lday').textContent=P.s?`${md(P.s.start)} ${hm(P.s.start)}〜`:'今回の作業';
  $('linfo').innerHTML=up.length||dn.length?`<b>${[up.length&&`圧雪にする ${lenAll(up)}`,dn.length&&`${up.length?'':'圧雪から'}外す ${lenAll(dn)}`].filter(Boolean).join('、')}</b><small>線をタップして、入れる・外すを選べます。${up.some(q=>q.e)?'点線は、途切れた所の推定です。':''}</small>`
    :'<b>直す線を選んでください</b><small>線をタップすると、圧雪にするか外すかが変わります。</small>';
  $('lall').textContent=all?'元に戻す':'全部選ぶ';$('lall').disabled=all&&own.every(q=>q.g);$('lsave').disabled=!(up.length||dn.length);dirty=true;refoot();
}
function mendAll(){ // 全部選んだあとは、はじめの選び方に戻す。はじめから全部選んであったときは、直す前に戻す
  const L=pick.L.filter(q=>!q.link),all=L.every(q=>q.on),pre=L.every(q=>q.pre);
  if(all)for(const q of pick.L)q.on=q.link||!pre?q.pre:q.g;else for(const q of L)q.on=true;mendView();pickHud();
}
function drawMend(){ // 変える線だけを色で示す
  const w=clamp(cam.s*2,1.2,2.8),line=(f,lw,c,dash)=>{for(const e of[false,true]){g.beginPath();for(const q of pick.L)if(!!q.e===e&&seen(q)&&f(q))trace(q.p);g.setLineDash(e||dash?[7,7]:[]);g.lineWidth=lw;g.strokeStyle=c;g.stroke()}g.setLineDash([])};
  g.lineJoin=g.lineCap='round';const off=q=>!q.on&&!q.g,dn=q=>!q.on&&q.g,up=q=>q.on&&!q.g;
  line(off,w+2,K.halo);line(off,w*.8,K.trav);line(dn,w+2.4,K.halo);line(dn,w,K.warn,true);line(up,w+2,K.onS);line(up,w,K.duty);
}
function closeMend(P){ // 直さずに戻る
  const moved=P.L.some(q=>q.on!==q.pre);closeMap();P.back?.();
  if(moved)toast('線を直すのをやめました',()=>{if(edit||pick||shift!==P.sh)return;closeSheet();past=null;pick=P;showMend()});
}
function recut(P,id){ // 直した線を含むまとまりだけを、記録の形に作り直す
  const add=[],del=[];let n=P.s?P.ch0.reduce((m,k)=>Math.max(m,+k.id.split('-').at(-1)||0),0):seq;
  const put=(o,p,T,x)=>{for(let i=1;i<T.length;i++)T[i]=Math.max(T[i],T[i-1]);for(let a=0;a<T.length-1;a+=119){const t=T.slice(a,a+120);add.push(box({id:`${id}-${pad(++n).padStart(6,'0')}`,shift:id,run:o.run,w:o.w,...x,p:p.slice(2*a,2*a+2*t.length),t:Math.round(t[0]),s:t.map(v=>Math.round((v-t[0])/1000))}))}};
  P.G.forEach((G,i)=>{
    const L=G.L,A=P.G[i-1]?.L.at(-1),B=P.G[i+1]?.L[0],z=L.at(-1),close=(a,b)=>Math.hypot(a.p.at(-2)-b.p[0],a.p.at(-1)-b.p[1])<8;
    if(!L.some(q=>q.on!==q.g))return;del.push(...G.src);if(G.e)return;
    for(let a=0,b;a<L.length;a=b){
      const p=[...L[a].p],T=[...L[a].T];for(b=a+1;b<L.length&&L[b].on===L[a].on;b++){for(let k=2;k<L[b].p.length;k++)p.push(L[b].p[k]);for(let k=1;k<L[b].T.length;k++)T.push(L[b].T[k])}
      if(L[a].on&&!a&&!L[0].g&&A?.on&&A.g&&close(A,L[0])){p.unshift(A.p.at(-2),A.p.at(-1));T.unshift(A.T.at(-1))} // ボタンを押した前後の、数 m のすき間を埋める
      if(L[a].on&&b===L.length&&!z.g&&B?.on&&close(z,B)){p.push(B.p[0],B.p[1]);T.push(B.T[0])}
      put(G,p,T,{g:L[a].on?1:0});
    }
  });
  for(const q of P.L)if(q.link&&q.on&&seen(q))put(q,q.p,q.T,{g:1,e:1});
  if(!P.s)seq=n;return{add,del};
}
function saveMend(){
  const P=pick,s=P.s,sh=shift,[up,dn]=mended(P),{add,del}=recut(P,(s||sh).id),back=()=>{closeSheet();closeMap();P.back?.()};let rev; // rev:取り消し
  if(s){ // 終えた記録。日報の距離とコースも数え直す
    const{_c,_z,_d,...rec}=s,was=structuredClone(rec),put=(A,D)=>{P.ch0=swapped(P.ch0,A,D);if(s._c)s._c=P.ch0;else db.swap(A,D,'hist',hist);if(set.ov?.id===s.id)ghosted(P.ch0)};
    recount(s,swapped(P.ch0,add,del));s.mend=P.at;unprint(s);put(add,del);
    rev=()=>{if(!hist.includes(s))return;for(const k in s)if(k[0]!=='_')delete s[k];Object.assign(s,was);put(del,add);back()};
  }else{
    const st={...sh.stat},m=sh.mend,b4=C.map(trod),put=(A,D)=>{runDist=chunks.reduce((m,k)=>k.g!==0&&k.run===run?m+lenOf(k.p):m,0);if(!sh.demo)db.swap(A,D,'shift',sh);stale=dirty=true;hud()};
    sh.mend=P.at;chunks=swapped(chunks,add,del);recover();for(const c of C)if(trod(c)?fresh(c):cstat(c)===1&&b4[c.i]){if(!trod(c)&&skipped(c))delete sh.stat[c.key];else sh.stat[c.key]=trod(c)?1:0}put(add,del);
    rev=()=>{if(shift!==sh)return;sh.stat=st;if(m)sh.mend=m;else delete sh.mend;chunks=swapped(chunks,del,add);recover();put(del,add);if(P.back)back()};
  }
  back();toast([up.length&&`走った線 ${lenAll(up)} を圧雪にしました`,dn.length&&`${lenAll(dn)} を圧雪から外しました`].filter(Boolean).join('。'),rev);
}
function recount(s,ch){ // 線を直した記録の、距離、面積、コースの進み具合を数え直す。いま動いている作業の数は、あとで元に戻す
  const keep=chunks,bare=t=>t.replace(/（\d+%）$/,''),F=C.filter(c=>s.done.includes(cname(c))),was=new Set([...s.doing,...s.most||[]].map(bare)),E=(s.cars||[]).flatMap((c,v)=>(c.eng||[]).map(e=>({on:e.on,v}))).sort((a,b)=>a.on-b.on);
  dutyAt=s.duty||[];chunks=ch;recover();const crs=coursesBy(E,F,s.duty||[]),on=C.filter(c=>!F.includes(c)&&(trod(c)?(guest(c,s.duty||[])?tally(c)[2]>=c.total*HELP/100:!skipped(c,s.duty||[])||worked(c))||was.has(cname(c)):was.has(cname(c))&&!s.cov?.[c.key])),most=on.filter(nearly).map(withP),pass=passed(s.duty||[]),grp=passed(s.duty||[],'all');
  Object.assign(s,{dist,trav,area:area(),doing:[...on.filter(c=>!nearly(c)).map(withP),...s.doing.filter(t=>!C.some(c=>cname(c)===bare(t)))],cov:Object.fromEntries(C.filter(trod).map(c=>[c.key,pct(c)]))});
  if(most.length)s.most=most;else delete s.most;if(pass.length)s.pass=pass;else delete s.pass;if(grp.length)s.grp=grp;else delete s.grp;
  if(made>1)s.made=Math.round(made);else delete s.made;(s.cars||[]).forEach((c,v)=>{if(c.eng?.length)c.crs=crs[v]||[]});
  for(const t of s.tasks||[]){const c=t.type==='course'&&C.find(c=>cname(c)===t.title);if(c){t.pct=pct(c);if(!t.done&&nearly(c))t.near=1;else delete t.near}}
  dutyAt=null;chunks=keep;recover();
}

/* ---------- 過去の走行 ---------- */
const chunksOf=async h=>(h._c||(await db.chunks(h.id))||[]).map(box);
const upTo=(k,T)=>{if(!k.s)return k.t<=T?k.p.length/2:0;let n=0;while(n<k.s.length&&k.t+k.s[n]*1000<=T)n++;return n};
const endOf=k=>k.t+(k.s?k.s[k.s.length-1]*1000:0);
async function openPast(i,c){
  if(hist[i].man){openReport(hist[i],true);return}
  const s=hist[i],[ck,alt]=await Promise.all([chunksOf(s),altOf(s)]),ch=ck.filter(k=>k.p.length>3).sort((a,b)=>a.t-b.t);
  if(!ch.length){openReport(s,true);toast('走行データがないため、日報だけを開きます');return}
  showPast({i,s,all:ch,alt:alt?.d?.length?alt:null},c);
}
const openLine=(l,c)=>showPast({l,s:{id:l.id,start:0,cars:[],pins:[],done:[]},all:l.ch,alt:null},c); // もらった線
const SPD=[10,30,60,120,300,600]; // 再生の速さ
function showPast(p,c){ // 走った所を再生する画面　all:その日の線の全部　ch:見ている分　G:担当のまとまり　f:まとまりに絞っているとき、そのまとまり　st:通った所の順　u:再生の位置(ms)　T:その時刻
  closeSheet();setFollow(false);edit=pick=deep=null;past=Object.assign(p,{play:false,at:null,G:splitRun(p.all,p.l?groupsOn(p.all):groupsOf(p.s))});
  $('pz').hidden=!p.alt;$('prep').hidden=$('pmend').hidden=$('parea').hidden=!!p.l;$('pdel').hidden=!p.l;
  $('pcs').hidden=p.G.length<2;$('pcs').innerHTML=[null,...p.G].map((g,i)=>`<button data-i="${i-1}">${g?esc(g.n):'全部'}</button>`).join('');
  pastC(c,true);
}
function pastC(c,first){ // 見る担当を選ぶ。null は全部
  const p=past;p.c=c||null;p.f=c&&p.G.length>1&&p.G.find(g=>g.k.includes(c.key))||null;p.ch=p.f?.ch||p.all;p.st=stepsOf(p.ch,p.G,p.f?.from);p.si=-2;p.k=LINES.clock(p.ch);p.play=p.free=false;p.u=p.l||!first?0:p.k.len;p.T=LINES.tOf(p.k,p.u);p.x=SPD.find(x=>p.k.len/1e3/x<=75)||SPD.at(-1);p.m=LINES.long(p.ch);
  $('pstep').hidden=p.st.length<2;$('pstep').innerHTML=p.st.map((s,i)=>`<button data-i="${i}"${s.g?' class="own"':''}><i>${i+1}</i>${esc(s.n)}</button>`).join('');
  const j=p.G.indexOf(p.f);for(const b of $('pcs').children)b.setAttribute('aria-pressed',+b.dataset.i===j);const on=$('pcs').querySelector('[aria-pressed=true]');if(on)$('pcs').scrollLeft=on.offsetLeft-60;
  pastHud();layout();pastFit();
}
function pastFit(){const p=past,b=[1e9,1e9,-1e9,-1e9];if(p.c&&!p.G.some(g=>g.k.includes(p.c.key)))b.splice(0,4,...boundsOf(p.c));else for(const k of p.ch){grow(b,k.bb[0],k.bb[1]);grow(b,k.bb[2],k.bb[3])}fit([b[0]-20,b[1]-20,b[2]+20,b[3]+20],30)}
function altAt(p){ // 再生している時刻の標高。iPhoneの高度から、付けた高さを引いた値
  const{d,h,o=0}=p.alt,t=(p.T-p.s.start)/1000+o;let a=0,b=d.length/ZN-1;while(a<b){const m=a+b+1>>1;if((d[m*ZN]&65535)<=t)a=m;else b=m-1} // o:見本の記録だけ、時刻のはじまりが違う
  if(a+1<d.length/ZN&&Math.abs((d[(a+1)*ZN]&65535)-t)<Math.abs((d[a*ZN]&65535)-t))a++;return Math.abs((d[a*ZN]&65535)-t)>60?'標高 –':`標高 ${Math.round(d[a*ZN+3]/10-h)} m`;
}
const mins=u=>u<6e4?`${Math.floor(u/1e3)}秒`:u<36e5?`${Math.floor(u/6e4)}分`:`${Math.floor(u/36e5)}時間${Math.floor(u/6e4)%60}分`;
function pastHud(){
  const p=past;let last=null;for(const k of p.ch){const n=upTo(k,p.T);if(n>0)last=[k,n]}
  if(last){const[k,n]=last,j=Math.max(0,n-2);let x=k.p[2*n-2],y=k.p[2*n-1];
    if(p.play&&k.s&&n<k.s.length){const b=k.t+k.s[n]*1000,a=Math.max(k.t+k.s[n-1]*1000,b-12e3),f=b>a?clamp((p.T-a)/(b-a),0,1):0;x+=(k.p[2*n]-x)*f;y+=(k.p[2*n+1]-y)*f}
    const dx=n>1?k.p[2*n-2]-k.p[2*j]:(k.p[2]-k.p[0]),dy=n>1?k.p[2*n-1]-k.p[2*j+1]:(k.p[3]-k.p[1]);p.at={x,y,h:Math.atan2(dx,dy),on:k.g!==0,ok:true,acc:0}}
  const all=!p.f&&!p.l;$('pday').textContent=p.l?p.l.n:day(p.s.start).slice(5);$('ptime').textContent=p.l?mins(p.u):hm(p.T);$('palt').textContent=p.l?`／ ${mins(p.k.len)}`:p.alt?altAt(p):'';
  $('psum').innerHTML=[p.f?esc(p.f.n)+'の分':p.l?'':esc(namesOf(p.G)).replace(/、/g,'、</span><span>'),`圧雪 ${km(all?p.s.dist:p.m)} km`,p.l?'もらった線':p.f?`約${mins(Math.max(6e4,p.k.len))}`:''].filter(Boolean).map(t=>`<span>${t}</span>`).join('　');
  const si=p.st.findLastIndex(s=>s.t<=p.T+500);if(si!==p.si){const B=[...$('pstep').children];B.forEach((b,i)=>b.setAttribute('aria-current',i===si));$('pstep').scrollLeft=p.si<-1||!B[si]?0:B[si].offsetLeft-60;p.si=si} // 開いたときは、1番から見せる
  $('prange').value=Math.round(p.u/(p.k.len||1)*1000);$('pspeed').innerHTML=`<b>×${p.x}</b><small>速さ</small>`;$('pplay').setAttribute('aria-label',p.play?'止める':'再生');$('pplay').innerHTML=p.play?'<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>':'<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>';
  $('pprev').disabled=!nextOne(1);$('pnext').disabled=!nextOne(-1);const on=isOver();$('pghost').setAttribute('aria-pressed',on);$('pghost').textContent=on?'重ねるのをやめる':'地図に重ねる';dirty=true;
}
function stepPast(dt){
  const p=past;p.u=Math.min(p.k.len,p.u+dt*1e3*p.x);p.T=LINES.tOf(p.k,p.u); // 止まっていた時間は飛ばす
  for(const k of p.ch){const n=upTo(k,p.T);if(n>(k.n||0)&&bc&&!stale){const i=Math.max(0,(k.n||1)-2);if(n-i>1){bg.save();track(bg,{w:k.w,g:k.g,p:k.p.slice(2*i,2*n)});bg.restore()}k.n=n}}
  if(p.u>=p.k.len)p.play=false;pastHud();
  if(p.at&&!pt.size&&!p.free){const q=toScr(p.at.x,p.at.y);if(q[0]<free[0]+26||q[0]>free[2]-26||q[1]<free[1]+26||q[1]>free[3]-26)p.pan=true;if(p.pan){const f=Math.min(1,dt*5);cam.x+=(p.at.x-cam.x)*f;cam.y+=(p.at.y-cam.y)*f;if(Math.hypot(q[0]-A[0],q[1]-A[1])<50)p.pan=false}} // 印が画面の端に来たら、地図を動かす
}
$('pplay').onclick=()=>{const p=past;if(!p.play&&p.u>=p.k.len){p.u=0;p.T=LINES.tOf(p.k,0);stale=true}p.play=!p.play;p.free=false;pastHud()};
$('prange').oninput=e=>{const p=past;p.play=false;p.u=p.k.len*e.target.value/1000;p.T=LINES.tOf(p.k,p.u);stale=true;pastHud()};
$('pspeed').onclick=()=>{past.x=SPD[(SPD.indexOf(past.x)+1)%SPD.length];pastHud()};
$('pcs').onclick=e=>{const b=e.target.closest('button'),g=b&&past.G[+b.dataset.i];if(b)pastC(g?C.find(c=>c.key===g.k[0]):null)};
$('pstep').onclick=e=>{const b=e.target.closest('button');if(!b)return;const p=past,s=p.st[+b.dataset.i],q=toScr(s.x,s.y);p.u=LINES.uOf(p.k,s.t);p.T=s.t;p.free=false;if(q[0]<free[0]+30||q[0]>free[2]-90||q[1]<free[1]+30||q[1]>free[3]-30){cam.x=s.x;cam.y=s.y}stale=true;pastHud()}; // 通った所を押すと、そこに入った時刻へ飛ぶ
function nextOne(d){ // となりの記録。手入力の日報は、走行を再生できないので飛ばす
  if(past.l){const l=lines[lines.indexOf(past.l)+d];return l&&(()=>openLine(l,past.f))}
  for(let i=past.i+d;hist[i];i+=d)if(!hist[i].man&&(!past.c||inOwn(hist[i],past.c)))return()=>openPast(i,past.c);return null; // コースの「過去の圧雪」から開いたときは、そのコースを踏んだ日だけをたどる
}
$('pprev').onclick=()=>nextOne(1)?.();$('pnext').onclick=()=>nextOne(-1)?.();
$('parea').onclick=()=>openPick(past.c,{h:past.s});
$('pmend').onclick=()=>{const{s,c}=past;openMend(s,()=>openPast(hist.indexOf(s),c))};
$('prep').onclick=()=>openReport(past.s,true);
$('pclose').onclick=()=>{past=null;cam.rot=0;layout();if(shift&&veh)setFollow(true);else whole()};

/* ---------- 走った線を重ねる・渡す・もらう ---------- */
/* 1回の走行は、1本の流れとして残す。車庫を出て、担当コースに着き、踏み終えて戻るまでを、移動も入った1本の線で見せて、そのまま渡せるようにする。道中で通ったほかのコースは、そのコースの履歴にはしない。
   ownOf:その日に踏んだコース。担当を選んだ日は担当コースで、ほかのコースは半分近く（HELP%）踏んだときだけ入れる。担当を選んでいない日は、広く踏んだコース */
const HELP=40,odd=c=>!!c.road||c.slim||/^(pass|other)$/.test(c.when);
function ownOf(h){
  const v=c=>h.cov?.[c.key]||0,m=c=>v(c)*c.total,W=C.filter(c=>v(c)&&!odd(c)),top=Math.max(0,...W.map(m)),D=(h.duty||[]).map(k=>C.find(c=>c.key===k)).filter(c=>c&&v(c));
  return uniq([...D,...C.filter(c=>h.done?.includes(cname(c))||c.when==='all'&&v(c)>=20),...W.filter(c=>D.length?v(c)>=HELP&&m(c)>=top*.3:m(c)===top||v(c)>=20&&m(c)>=top*.15)]);
}
const inOwn=(h,c)=>ownOf(h).includes(c)||lax(c)&&!c.road&&(h.cov?.[c.key]||0)>=20, // 降った時だけの所や、だれの担当でもない所は、いつ踏んだかが分かるように、道中で踏んだ日も出す
  groupsBy=L=>nipGroups(L.map(c=>c.key)).map(g=>({k:g.k,n:g.k.length>1?g.n:cut(kname(g.k[0]))})),groupsOf=h=>groupsBy(ownOf(h)),namesOf=G=>G.length>2?`${G[0].n}、${G[1].n}ほか`:G.map(g=>g.n).join('、'); // 組で受け持つコースは、まとめて1つの担当にする
function groupsOn(ch){ // もらった線には担当が入っていないので、広く踏んだコースを担当とみる
  const M=new Map();let w=5;const add=(i,d,own)=>{let q=M.get(i);if(!q)M.set(i,q=[0,0]);q[own]+=d};
  for(const k of ch)if(k.g!==0){w=k.w||w;for(let i=2;i<k.p.length;i+=2){const d=Math.hypot(k.p[i]-k.p[i-2],k.p[i+1]-k.p[i-1]),n=cellAt(k.p[i],k.p[i+1]);if(n<0||!owner[n])continue;add(owner[n]-1,d,1);const a=also.get(n);if(a)add(a-1,d,0)}}
  const L=[...M].map(([i,[b,a]])=>({c:C[i],d:a+b,own:a>=(a+b)*.2})).filter(q=>q.own),W=L.filter(q=>!odd(q.c)),R=W.length?W:L,top=Math.max(0,...R.map(q=>q.d)); // 両方の担当が踏む所を通っただけのコースは入れない
  return groupsBy(R.filter(q=>q.d===top||q.d>=top*.15&&q.d*w>=q.c.total*CELL*CELL*.2).map(q=>q.c));
}
const legAt=G=>{const M=new Map(G.flatMap((g,i)=>g.k.map(k=>[k,i])));return(x,y)=>{const n=cellAt(x,y);if(n<0||!owner[n])return-1;const o=owner[n]-1,a=(also.get(n)||0)-1;return M.get(C[o].key)??(a<0?undefined:M.get(C[a].key))??G.length+o}}; // そこの番号。担当のまとまりは 0 から、ほかのコースはその後
function splitRun(ch,G){ // 担当が2つ以上の日は、まとまりごとに分けて見ることもできる。まとまりの外にいる間は、次に入るまとまりへの道中とみるので、線は切れない　戻り値:[{k,n,from:その前に踏んでいた担当,ch:線}…] 走った順
  if(G.length<2)return G.map(g=>({...g,ch}));const at=legAt(G),V=LINES.visits(ch,(x,y)=>{const i=at(x,y);return i<G.length?i:-1},80,G.length),R=G.map(()=>[]);let a=-Infinity;
  V.forEach((v,i)=>{const b=i<V.length-1?v.b:Infinity;R[v.n].push([a,b]);a=b});const L=G.map((g,i)=>({...g,from:G[V[V.findIndex(v=>v.n===i)-1]?.n]?.n||'',ch:LINES.slice(ch,R[i])})).filter(g=>g.ch.length).sort((a,b)=>a.ch[0].t-b.ch[0].t);return L.length>1?L:L.map(g=>({...g,ch}));
}
function stepsOf(ch,G,from){ // 通った所を、走った順に並べる　from:分けた線のとき、その前に踏んでいた担当　戻り値:[{t:入った時刻,x,y:入った位置,n:名前,g:担当のまとまりか}]
  if(!ch.length)return[];const a=ch[0],z=ch.at(-1),[x,y]=a.p,[u,v]=z.p.slice(-2),shed=(x,y)=>(plus?.m||[]).find(s=>/車庫$/.test(s.t)&&Math.hypot(s.x-x,s.y-y)<150)?.t,p=shed(x,y),q=shed(u,v),
    S=LINES.visits(ch,legAt(G),40,G.length).map(v=>({t:v.a,x:v.x,y:v.y,g:v.n<G.length,n:v.n<G.length?G[v.n].n:sname(C[v.n-G.length])}));
  if(p||!S.length||S[0].t-a.t>2e4)S.unshift({t:a.t,x,y,n:p||(from?`${from}から`:'出発')});if(q&&S.length>1)S.push({t:endOf(z),x:u,y:v,n:q});return S;
}
// 記録の線も、もらった線も、作業中の地図に重ねられる　set.ov:{id:記録か、もらった線の番号,c:担当のまとまりに絞るとき、その中のコース（なければ全部）}
const onC=(c,x,y)=>{const n=cellAt(x,y);return n>=0&&(owner[n]-1===c.i||also.get(n)-1===c.i)},only=(ch,c)=>LINES.cut(ch,(x,y)=>onC(c,x,y));
const isOver=()=>!!past&&set.ov?.id===past.s.id&&(past.f?past.f.k.includes(set.ov.c):!set.ov.c||past.G.length<2),lineOf=id=>lines.find(l=>l.id===id);
let gq=0;
async function ghosted(known){ // set.ov の線を、地図に描ける形にする
  const my=++gq,o=set.ov,l=o&&lineOf(o.id),s=o&&!l&&hist.find(h=>h.id===o.id),all=l?l.ch:s?(known||await chunksOf(s)).filter(k=>k.p.length>3).sort((a,b)=>a.t-b.t):null;if(my!==gq)return;
  ghost=all?.length?{id:o.id,...oneRun(all,l,s,o.c)}:null;stale=dirty=true;overHud();
}
function oneRun(all,l,s,c){ // 地図に重ねるための形　c:担当のまとまりに絞るとき、その中のコース
  const G=splitRun(all,l?groupsOn(all):groupsOf(s)),g=c&&G.length>1&&G.find(g=>g.k.includes(c))||null,ch=g?g.ch:all;
  return{c:g?g.k[0]:'',ch,st:stepsOf(ch,G,g?.from),n:l?(g?`${g.n}　${l.n}`:l.n):`${g?g.n:namesOf(G)||'走った線'}　${sd(s.start)}`};
}
function overlay(o){const was=set.ov||null,put=v=>{set.ov=v;saveKV('set',set);return ghosted()};put(o);return()=>put(was)} // 重ねる線を替える。null でやめる　戻り値:元に戻す
$('pghost').onclick=()=>{
  const p=past;if(isOver()){const back=overlay(null);pastHud();toast('重ねるのをやめました',()=>{back();if(past)pastHud()});return}
  const back=overlay({id:p.s.id,c:p.f?.k[0]||''}),n=p.f?`${p.f.n}の線`:'線';if(shift&&!parked()){closeMap();toast(`${n}を重ねました。数mずれることがあります`,back)}else{pastHud();toast(`作業中の地図に、${n}を重ねます`,()=>{back();if(past)pastHud()})}
};
/* 全画面の地図（はじめの画面とアイドルの画面）に出す走行データ。選んだものは覚えておき、次に全画面にしたときも出す　set.fl:[記録か、もらった線の番号]　作業中の地図に重ねている線（ghost）は、ここでも1本目に出す */
const RMAX=3;let runs=[],rq1=0; // runs:地図に描ける形にしたもの
const onMap=()=>big&&!still()&&!ar,shown=()=>[...(ghost?[ghost]:[]),...runs.filter(r=>r.id!==ghost?.id)].slice(0,RMAX);
async function loadRuns(){
  const my=++rq1,was=runs,R=[];
  for(const id of set.fl||[]){const o=was.find(r=>r.id===id);if(o){R.push(o);continue}const l=lineOf(id),s=l?null:hist.find(h=>h.id===id),ch=l?l.ch:s?(await chunksOf(s)).filter(k=>k.p.length>3).sort((a,b)=>a.t-b.t):null;if(my!==rq1)return;if(ch?.length)R.push({id,...oneRun(ch,l,s,'')})}
  if(!big)return;runs=R;stale=dirty=true;overHud();
}
const inView=r=>r.ch.some(k=>{for(let i=0;i<k.p.length;i+=6){const q=toScr(k.p[i],k.p[i+1]);if(q[0]>free[0]+12&&q[0]<free[2]-70&&q[1]>free[1]+12&&q[1]<free[3]-12)return true}return false});
function pickRuns(L){ // L:出す記録と線の番号。全部を入れ替える　戻り値:元に戻す
  const was=[set.fl,set.ov],put=(f,o)=>{set.fl=f;saveKV('set',set);const p=o===set.ov?null:overlay(o);return Promise.all([p,loadRuns()])};
  return[put(L,set.ov&&!L.includes(set.ov.id)?null:set.ov),()=>put(...was)];
}
function runSheet(){ // 出す走行データを選ぶ。押すと、すぐ地図に出る
  const H=hist.filter(h=>!h.man),on=new Set(shown().map(r=>r.id)),sub=L=>`<small class="sub">${L.filter(Boolean).map(x=>`<i>${x}</i>`).join('')}</small>`,ov=id=>set.ov?.id===id?'作業中の地図にも出ます':'';
  const row=(id,t,s)=>`<li><button class="row" role="checkbox" aria-checked="${on.has(id)}" data-a="t" data-v="${esc(id)}"><span>${t}<br>${s}</span>${CHK}</button></li>`;
  sheet('走行データを出す',`${H.length||lines.length?`<p>選んだ走行の線を、全画面の地図に出します。${RMAX}つまで選べます。</p>`:`<p>走行データは、まだありません。圧雪の作業を終えると、ここに並びます。</p>`}${H.length?`<ul class="list pick">${H.map(h=>row(h.id,`${esc(namesOf(groupsOf(h))||'走った線')}　${md(h.start)}`,sub([`${hm(h.start)}〜${hm(h.end)}`,esc((h.cars||[]).filter(rode(h)).map(c=>c.name).filter(Boolean).join('、')),`${km(h.dist)} km`,ov(h.id)]))).join('')}</ul>`:''}${lines.length?`<h3>もらった線</h3><ul class="list pick">${lines.map(l=>row(l.id,esc(l.n),sub([`圧雪 ${km(LINES.long(l.ch))} km`,ov(l.id)]))).join('')}</ul>`:''}<div class="stick"><button class="pri wide" data-a="ok">地図を見る</button></div>`,{});
  act=async(a,v,b)=>{
    if(a==='ok'){closeSheet();return}const add=!on.has(v);if(add&&on.size>=RMAX){toast(`一度に出せるのは${RMAX}つまでです。先に、どれかを外してください`);return}
    add?on.add(v):on.delete(v);b.setAttribute('aria-checked',add);const keep=[...new Set([...shown().map(r=>r.id),...(set.fl||[])])].filter(id=>on.has(id));await pickRuns(add?[...keep.filter(id=>id!==v),v]:keep)[0];
    const r=add&&shown().find(r=>r.id===v);if(r&&!inView(r)){const q=[1e9,1e9,-1e9,-1e9];for(const k of r.ch){grow(q,k.bb[0],k.bb[1]);grow(q,k.bb[2],k.bb[3])}fit([q[0]-20,q[1]-20,q[2]+20,q[3]+20],40)} // いまの地図に入っていないときだけ、見える所へ動かす
  };
}
$('ooff').onclick=()=>{if(onMap()){const back=pickRuns([])[1];toast('走行データを消しました',back);return}const back=overlay(null);toast('重ねた線を消しました',back)};
$('oname').onclick=()=>{if(onMap()){runSheet();return}const o=ghost,c=C.find(c=>c.key===o?.c),l=o&&lineOf(o.id),i=hist.findIndex(h=>h.id===o?.id);if(l)openLine(l,c);else if(i>=0)openPast(i,c)};
$('pgive').onclick=()=>{ // 選んでいる線だけを、ファイルにして渡す
  const p=past;if(p.play){p.play=false;pastHud()}
  sheet('線をファイルで渡す',`<p>${p.f?`<b>${esc(p.f.n)}</b>の分を`:p.l?'この線を':'この日の走行を'}、移動も入れて渡します（圧雪 ${km(p.m)} km）。${!p.f&&p.G.length>1?'担当ごとに分けて渡すときは、前の画面で選んでください。':''}</p>
  <label for="ltitle">線の名前（もらった人の画面に出ます）</label><input type="text" id="ltitle" maxlength="40" value="${esc(p.l?p.l.n:`${p.f?p.f.n:namesOf(p.G)||'走った線'}　${sd(p.s.start)}`)}">
  <button class="pri wide" data-a="ok">ファイルにして渡す</button>
  <p>入るのは、この名前と、走った線と、動きの速さだけです。何時に走ったか、日報、車両、氏名は入りません。隊の外の人には渡さないでください。</p>
  <p>もらった人は、はじめの画面の「追加データ」でこのファイルを選ぶと、雪上車の動きを見たり、自分の地図に重ねたりできます。</p>`,{short:true});
  act=async()=>{const n=$('ltitle').value.replace(/\s+/g,' ').trim()||'走った線';if(await giveFile(new File([LINES.pack(p.ch,n)],`雪上車の線_${n.replace(/[\\/:*?"<>|\s]+/g,'-')}.json`,{type:'application/json'}),()=>$('pgive').click())){closeSheet();toast('線のファイルを作りました')}};
};
const saveLines=()=>saveKV('lines',lines.map(({id,n,ch})=>({id,n,ch:ch.map(({t,g,w,e,p,s})=>({t,g,w,...(e?{e}:{}),p,s}))}))),lineSig=l=>l.ch.map(k=>[k.p.length,k.p[0],k.p[1]].join()).join(';');
function keepLines(N){ // もらった線を入れる。同じ線は、名前だけを新しくする　戻り値:{L:入れた線,undo}
  const was=lines,L=N.map((o,i)=>({id:'l'+Date.now()+i,...o})),S=new Map(L.map(l=>[lineSig(l),l]));for(const l of was){const q=S.get(lineSig(l));if(q)q.id=l.id}
  lines=[...S.values(),...was.filter(l=>!S.has(lineSig(l)))];saveLines();ghosted();navigator.storage?.persist?.().catch(()=>{});return{L:[...S.values()],undo:()=>{lines=was;saveLines();ghosted()}};
}
function dropLine(l){const was=lines,ov=set.ov?.id===l.id&&overlay(null);lines=lines.filter(q=>q!==l);saveLines();ghosted();return()=>{lines=was;saveLines();ov?ov():ghosted()}}
const lineRows=()=>`<ul class="list" id="llist">${lines.map((l,i)=>`<li class="lg"><button class="row" data-a="ln" data-v="${i}"><span>${esc(l.n)}<br><small class="sub"><i>圧雪 ${km(LINES.long(l.ch))} km</i><i>動いた時間 ${mins(LINES.clock(l.ch).len)}</i></small></span></button><button class="danger" data-a="lx" data-v="${i}">消す</button></li>`).join('')}</ul>`;
$('pdel').onclick=()=>{const l=past.l,back=dropLine(l);closeMap();toast(`「${l.n}」を消しました`,back)};

/* ---------- 雪面の高さを、前の日と比べる ---------- */
// 計算は height.js。コースごとの差は、終えた記録の z {コース:[差,誤差(cm),比べた日の始動]} に、地図の色は dif-<記録の番号> に残し、次からは計算し直さない
const ZV=1,altOf=async h=>h.man?null:h._z||await db.get('alt-'+h.id); // ZV:計算のしかたの版。変えたら上げる　_z:デモの記録の高度
const before=s=>{const d=new Date(s.start).setHours(0,0,0,0);return hist.filter(h=>!h.man&&h!==s&&h.start<d&&d-h.start<30*864e5).sort((a,b)=>b.start-a.start).slice(0,12)}; // 前の日までの記録を、新しい順に
let zq=Promise.resolve();
const weigh=s=>zq=zq.catch(()=>{}).then(()=>weigh1(s)).catch(()=>null); // 1件ずつ順に計算する
async function weigh1(s){ // コースごとに、同じ所を走った直近の日を探して比べる
  const P=before(s),from=P.map(h=>h.id).join(),old=s._d||(s.demo?null:await db.get('dif-'+s.id));if(old?.v===ZV&&old.from===from)return old;
  const a=await altOf(s);if(!a?.d?.length)return null;
  const cs=C,env={elev,courseAt},B=HT.read(a,env),R={v:ZV,from,C:[],m:null},m=[],day0=t=>new Date(t).setHours(0,0,0,0);
  const left=B?new Map([...HT.cover(B)].filter(([,g])=>g.size>=25)):new Map(),order=[...left.keys()];
  for(const h of P){if(!left.size)break;const b=await altOf(h),A=b?.d?.length?HT.read(b,env):null;if(!A)continue;
    const cv=HT.cover(A),hit=[...left].filter(([k,g])=>{const q=cv.get(k);let n=0;if(q)for(const c of g)n+=q.has(c);return n>=Math.max(25,g.size*.25)}).map(([k])=>k);if(!hit.length)continue; // 重なりが少ない日は飛ばす
    const r=await HT.compare(A,B,Math.round((day0(s.start)-day0(h.start))/864e5));
    for(const k of hit){const q=r.C.get(k);left.delete(k);R.C.push([cs[k].key,Math.round(q.d*100),Math.max(1,Math.round(q.se*100)),h.start,k])}
    for(let i=0;i<r.cells.length;i+=4)if(hit.includes(r.cells[i+3]))m.push(r.cells[i],r.cells[i+1],Math.round(clamp(r.cells[i+2],-300,300)*100),order.indexOf(r.cells[i+3]))}
  for(const k of left.keys())R.C.push([cs[k].key,null,null,null,k]);
  R.C=R.C.sort((a,b)=>order.indexOf(a[4])-order.indexOf(b[4])).map(q=>q.slice(0,4));R.m=Int16Array.from(m); // m:[x,y,差(cm),Cの中の番号,…]
  if(!hist.includes(s))return null;
  const z=Object.fromEntries(R.C.filter(q=>q[1]!=null).map(([k,...v])=>[k,v]));if(Object.keys(z).length)s.z=z;else delete s.z;if(s.demo)s._d=R;else{db.set('dif-'+s.id,R);saveKV('hist',hist)}
  return R;
}
const weighNew=()=>{const s=hist.find(h=>!h.man);if(s&&!s.z&&Date.now()-s.end<3*864e5)weigh(s)}; // 終えたばかりの記録は、開く前に計算しておく
const r5=v=>Math.round(v/5)*5,cmt=v=>(v>0?'+':v<0?'−':'')+Math.abs(v),zword=(d,e)=>{const z=Math.abs(d)/e,w=d>0?'上がった':'下がった';return z>=2?w:z>=1?w+'見込み':Math.abs(d)<10&&e<=10?'ほぼ同じ':'はっきりしない'}; // 差が誤差の2倍を超えたら言い切る
const zstep=v=>{const a=Math.abs(v);return a<10?0:Math.sign(v)*(a<30?1:a<50?2:3)};
async function openZ(c){ // c:はじめに寄せるコース
  const p=past;p.z={R:null};zHud();layout();const R=await weigh(p.s);if(past!==p||!p.z)return;p.z={R:R||{C:[],m:[]}};zHud();layout();zFit(c);
}
function zFit(c){const m=past.z.R.m,b=[1e9,1e9,-1e9,-1e9];if(c)b.splice(0,4,...boundsOf(c));else for(let i=0;i<m.length;i+=4)grow(b,m[i],m[i+1]);if(b[0]<b[2])fit([b[0]-15,b[1]-15,b[2]+15,b[3]+15],26);dirty=true}
function zHud(){
  const R=past.z.R,L=(R?.C||[]).map(([k,d,e,at])=>({c:C.find(c=>c.key===k),d,e,at})).filter(q=>q.c),on=L.filter(q=>q.d!=null),D=[...new Set(on.map(q=>q.at))],one=D.length===1;
  $('zday').textContent=md(past.s.start);$('zsub').textContent=!R?'前の日の記録と比べています。':on.length?one?`${md(D[0])}と比べた目安`:'前に同じ所を走った日と比べた目安':'比べられる前の日の記録が、まだありません。同じコースの高度が2日分たまると、ここに出ます。';
  $('zlist').innerHTML=L.map(({c,d,e,at})=>{if(d==null)return on.length?`<li><button class="zr" data-k="${c.i}"><span>${esc(sname(c))}<small>前の記録なし</small></span></button></li>`:'';
    const w=zword(d,e),q=v=>clamp(50+v/2,0,100),s=/^上|^下/.test(w)?d>0?'u':'d':'';return`<li><button class="zr" data-k="${c.i}"><span>${esc(sname(c))}<small>${w}${one?'':`　${md(at)}と`}</small></span><i class="zb" aria-hidden="true"><b style="left:${q(d-e)}%;right:${100-q(d+e)}%"></b><u class="${s}" style="left:${q(d)}%"></u></i><strong>${cmt(r5(d))}<small>±${Math.max(5,r5(e))} cm</small></strong></button></li>`}).join('');
  $('zlist').hidden=$('zkey').hidden=$('znote').hidden=!on.length;$('zkey').querySelectorAll('i').forEach((e,i)=>{e.style.background=K.z[i]});past.z.T=new Map(on.map(q=>[q.c.key,q]));stale=dirty=true;
}
$('zlist').onclick=e=>{const b=e.target.closest('[data-k]');if(b)zFit(C[b.dataset.k])};
$('pz').onclick=()=>openZ(past.c);$('zclose').onclick=()=>{past.z=null;layout();pastHud();const b=[1e9,1e9,-1e9,-1e9];for(const k of past.all){grow(b,k.bb[0],k.bb[1]);grow(b,k.bb[2],k.bb[3])}fit([b[0]-20,b[1]-20,b[2]+20,b[3]+20],30)};
function zLabels(put,F){ // 比べた所の名前と差を、はっきりした所から順に、重ならない高さを探して出す
  const B=besides(),f=`600 ${cam.s<.16?13:15}px ${F}`;g.font=f;
  for(const q of[...past.z.T.values()].sort((a,b)=>Math.abs(b.d)/b.e-Math.abs(a.d)/a.e)){const l=labels.find(l=>l.c===q.c);if(!l)continue;const[x,y0]=toScr(l.x,l.y),t=`${cam.s<.3?cut(cname0(q.c)):cname(q.c)}　${cmt(r5(q.d))} cm`,h=g.measureText(t).width/2+8;
    for(const d of[0,-20,20,-40,40]){const y=y0+d,X=beside(x,y,h,B);if(X==null||y<free[1]+8||y>free[3]-8)continue;if(put(t,X,y,f,Math.abs(q.d)<q.e?K.txt2:K.txt))break}}
}
function drawZ(c){ // 升目を1画素にした絵を作り、引き伸ばして描く。なめらかにつながり、継ぎ目も出ない。はっきりしないコースは薄くする
  const z=past.z,m=z.R.m,S=HT.CELL;if(!m.length)return;
  if(z.p!==K){const b=[1e9,1e9,-1e9,-1e9];for(let i=0;i<m.length;i+=4)grow(b,m[i],m[i+1]);const A=z.R.C.map(([,d,e])=>d==null?0:Math.abs(d)<e?.6:1),w=Math.round((b[2]-b[0])/S)+3,h=Math.round((b[3]-b[1])/S)+3,cv=document.createElement('canvas'),x=cv.getContext('2d');cv.width=w;cv.height=h;
    for(let i=0;i<m.length;i+=4){x.globalAlpha=A[m[i+3]];x.fillStyle=K.z[zstep(m[i+2])+3];x.fillRect(Math.round((m[i]-b[0])/S)+1,h-2-Math.round((m[i+1]-b[1])/S),1,1)}Object.assign(z,{p:K,cv,b:[b[0]-1.5*S,b[1]-1.5*S,w*S,h*S]})}
  c.save();c.scale(1,-1);c.imageSmoothingEnabled=true;c.drawImage(z.cv,z.b[0],-z.b[1]-z.b[3],z.b[2],z.b[3]);c.restore();
}

/* ---------- SnowSatの積雪 ---------- */
// 本人がSnowSatの画面から保存したCSVを、端末の中で読む（計算は snow.js）。中身はこのiPhoneの中だけに残し、控えのファイルにも入れない
const SN=window.SNOW,saveSnow=()=>{TN=null;tn0='';saveKV('snow',snow);rezone();tintHud()},when1=e=>md(e.t)+(e.nt?'':hm(e.t)),cmd=v=>`${Math.round(v)?cmt(Math.round(v)):'±0'} cm`,cmOf=v=>`${Math.round(v)<0?'−':''}${Math.abs(Math.round(v))} cm`;
function rezone(){if(zsig(zoneC())===zs0)return;openC=null;buildC();hud();stale=dirty=true} // 区切りの線や、番号の決まり方が変わったら、コースの範囲を作り直す
const spot=n=>{const k=own(snow.to,n)?snow.to[n]:SN.guess(n);return k?C.find(c=>c.key===k)||null:null}; // スロープを出す、地図のコース
const baseI=()=>snow.b?snow.L.findIndex(e=>e.t===snow.b):-1; // 基準の日が、何番目の記録か
function snowOf(i,b){ // i 番目の日の、コースごとの積雪と差。b:基準の日と比べる
  const T=new Map();for(const q of SN.rows(snow.L,i,snow.th,b)){const c=spot(q.n);if(c)T.set(c.key,[...(T.get(c.key)||[]),q])}
  for(const[k,Q]of T){const j=SN.join(Q);if(j)T.set(k,j);else T.delete(k)}return T;
}
const snowOn=c=>{const o=[],bi=baseI();for(let i=0;i<Math.min(60,snow.L.length)&&o.length<5;i++){const q=snowOf(i).get(c.key),r=q&&i<bi?snowOf(i,bi).get(c.key):null;if(q)o.push([i,r&&r.dd!==null?{...q,f:`${sd(snow.b)}から ${r.dk?'':'目安 '}${cmd(r.dd)}`}:q])}return o}; // 1つのコースの、新しい5日分
const NB=[0,20,40,80,160,320],DB=[3,10,30],BB=[0,10,30,60,100,200],nstep=v=>NB.filter(b=>v>=b).length,bstep=v=>BB.filter(b=>Math.round(v)>=b).length,dstep=v=>Math.sign(v)*DB.filter(b=>Math.abs(v)>=b).length; // 色の境目(cm)
const deepOf=q=>{const v=q?deep.m==='d'?q.d:q.dd:null;return v===null?null:{v,ok:deep.m==='d'?q.ok:q.dk,col:deep.m==='d'?K.n[nstep(v)]:deep.m==='b'?K.n[bstep(v)]:K.z[dstep(v)+3]}},deepAt=k=>deepOf(deep.T.get(k.key));
const ZP=new WeakMap(),zpath=z=>{let p=ZP.get(z);if(!p)ZP.set(z,p=shape(z.p));return p}; // 区切りの線の形
const cname0=c=>c.n0&&!cp[c.key]?.name?c.key:cname(c),slope=(n,c,z)=>c?cname0(c):SN.off(n)||z?.n||(SN.num(n)&&!z?'コースは未設定':n); // スロープの呼び名
function snowMap(i,b){ // 地図に出すもの。区切りの線があるスロープはその形（Z）、ないスロープはアプリのコース（T）に出す　hid:線の形で出すので、描かないコース
  const P=zone?SN.pair(snow.L[i].r,zone.z):new Map(),Z=[],T=new Map();
  for(const q of SN.rows(snow.L,i,snow.th,b)){const z=P.get(q.n),c=spot(q.n);if(z)Z.push({id:'#'+q.n,z,c,q});else if(c)T.set(c.key,[...(T.get(c.key)||[]),q])}
  for(const[k,Q]of T){const j=SN.join(Q);if(j)T.set(k,j);else T.delete(k)}
  return{Z,T,hid:new Set([...Z.map(e=>e.c?.key),...(zone?.z||[]).map(z=>SN.guess(z.k))].filter(k=>k&&!T.has(k))),bare:(zone?.z||[]).filter(z=>!Z.some(e=>e.z===z))};
}
const zoneOf=n=>deep?.Z.find(e=>e.q.n===n),lineFor=n=>zoneOf(n)?.z||(zone?.z.find(z=>z.k&&z.k===SN.key(n)));
function openSnow(i=0,c){
  if(!snow.L.length){snowSheet();return}
  closeSheet();edit=past=pick=null;deep={i:clamp(i,0,snow.L.length-1),m:deep?.m||(i<baseI()?'b':'d'),fold:!!deep?.fold};cam.rot=0;setFollow(false);snowHud();layout();if(!c){snowFit();return}
  const E=deep.Z.filter(e=>e.c===c);deep.sel=E[0]?.id||c.key;snowHud();snowFit(E.length?E:[{c}]);
}
function snowFit(E){const b=[1e9,1e9,-1e9,-1e9];for(const e of E||[...deep.Z,...C.filter(k=>deep.T.has(k.key)).map(c=>({c}))]){const q=e.z?e.z.b:boundsOf(e.c);grow(b,q[0],q[1]);grow(b,q[2],q[3])}if(b[0]<b[2])fit([b[0]-20,b[1]-20,b[2]+20,b[3]+20],E?46:22);else whole();dirty=true}
function snowHud(){
  const bi=baseI(),B0=snow.L[bi];if(deep.m==='b'&&!B0)deep.m='d'; // B0:基準の日
  const e=snow.L[deep.i],m=deep.m,ob=m==='b',late=deep.i<bi,ok=q=>m==='d'?q.ok:q.dk,R=SN.rows(snow.L,deep.i,snow.th,ob?bi:undefined).sort((a,b)=>(m!=='d'?!!b.p-!!a.p:0)||SN.byNum(a,b)),D=[...new Set(R.filter(q=>q.p).map(q=>q.p.e))],none=m==='c'&&!D.length||ob&&!(late&&D.length);
  Object.assign(deep,snowMap(deep.i,ob?bi:undefined));$('nday').textContent=when1(e);const nb=$('nseg').children[1];nb.hidden=!B0;if(B0)nb.textContent=`${sd(B0.t)}から`;
  $('nsub').textContent=shift?.demo?'見本の数字です。実際の積雪ではありません':m==='d'?B0===e?'平均の積雪。この日が増減の基準です':'SnowSatの積雪（平均）':ob?B0===e?'この日が基準です。次の日からのCSVを読み込むと、ここからの増減が出ます':!late?`増減の基準の日（${sd(B0.t)}）より前の積雪です`:none?'基準の日と同じコースがありません':`${when1(B0)} からの増減`:none?'別の日のCSVも読み込むと、ここに差が出ます':D.length===1?`${md(D[0].t)===md(e.t)?`${hm(D[0].t)} `:md(D[0].t)}との差`:'前回との差';
  $('nprev').disabled=deep.i>=snow.L.length-1;$('nnext').disabled=!deep.i;for(const b of $('nseg').children)b.setAttribute('aria-pressed',b.dataset.v===m);
  $('nlist').innerHTML=none?'':R.map(q=>{const c=spot(q.n),e=zoneOf(q.n),at=c||e,on=ok(q),v=m==='d'?q.d:q.dd,no=SN.num(q.n),nm=cut(slope(q.n,c,e?.z)),far=ob&&q.p&&q.p.e!==B0?sd(q.p.e.t):'',col=at&&v!==null?m==='d'?K.n[nstep(v)]:ob?K.n[bstep(v)]:K.z[dstep(v)+3]:'';
    return`<li><button class="nr${at&&(e?.id||c.key)===deep.sel?' sel':''}" data-n="${esc(q.n)}"><i class="${col?on?'':'g':'x'}"${col?` style="background:${col}"`:''}></i><em>${no?esc(/^\s*(\d+(_\d+)?)/.exec(q.n)[1]):''}</em><span>${esc(nm)}<small>${q.c===null?'信頼指数なし':`信頼指数 ${q.c}%`}${ob&&q.p?`（${sd(q.p.e.t)}は ${q.p.c===null?'なし':q.p.c+'%'}）`:''}${at?'':'　押して選ぶ'}</small></span>${v===null?`<strong class="q">${q.d===null?'値なし':ob?'基準の値なし':'前の値なし'}</strong>`:`<strong${on?'':' class="g"'}>${on?'':'<i>目安</i>'}${m==='d'?cmOf(v):cmd(v)}${m==='c'&&D.length>1?`<small>${md(q.p.e.t)}と</small>`:far?`<small>${far}から</small>`:''}</strong>`}</button></li>`}).join('')+`<li><p>${m==='d'?`数字は、コース全体の平均です。「目安」は、信頼指数が${snow.th}%より低い所と、値がマイナスの所です。マイナスになるのは、雪がほとんどない所や、測量のあとに地形が変わった所です。`:ob?`数字は、${sd(B0.t)}からの増減です。「目安」は、この日か${sd(B0.t)}の信頼指数が、${snow.th}%より低い所です。`:`数字は、同じコースの前回との差です。「目安」は、どちらかの日の信頼指数が、${snow.th}%より低い所です。`}目安の所には、地図で斜線と「？」を付けます。</p></li>`;
  const[P,B,w]=m!=='c'?[K.n,ob?BB:NB,['少ない','多い']]:[K.z,[-30,-10,-3,3,10,30],['減った','増えた']];
  $('nkey').innerHTML=`<span>${w[0]}</span><div style="--n:${P.length}"><p>${P.map(c=>`<i style="background:${c}"></i>`).join('')}</p><p>${B.map(b=>`<em>${m==='c'?cmt(b):b}</em>`).join('')}</p></div><span>${w[1]}</span>${R.some(q=>(m==='d'?q.d:q.dd)!==null&&!ok(q))?`<small><i></i>斜線と「？」は目安（信頼指数が${snow.th}%より低い所など）</small>`:''}`;
  $('nbar').classList.toggle('fold',deep.fold);$('nlist').hidden=$('nkey').hidden=none;$('nfold').innerHTML=deep.fold?'一覧を<br>出す':'一覧を<br>隠す';$('nfold').setAttribute('aria-expanded',!deep.fold);$('nfold').disabled=none;stale=dirty=true;
}
const snowNew=()=>{snowHud();layout()}; // 下の画面の高さも変わるとき
$('nseg').onclick=e=>{const v=e.target.closest('button')?.dataset.v;if(v&&v!==deep.m){deep.m=v;$('nlist').scrollTop=0;snowNew()}};
$('nprev').onclick=()=>{deep.i++;snowNew()};$('nnext').onclick=()=>{deep.i--;snowNew()};$('nclose').onclick=closeMap;$('nfold').onclick=()=>{deep.fold=!deep.fold;snowNew();snowFit()};
$('nset').onclick=()=>snowSet();$('nadd').onclick=()=>takeSnow();
$('nlist').onclick=e=>{const n=e.target.closest('[data-n]')?.dataset.n;if(n==null)return;const c=spot(n),k=zoneOf(n)||(c&&{id:c.key,c});if(k){deep.sel=k.id;snowHud();snowFit([k])}else spotSheet(n,closeSheet)};
function tapDeep(x,y){ // 地図のコースを押すと、一覧のその行を出す
  const[mx,my]=toMap(x,y),near=l=>{let d=1e9;for(let i=2;i<l.length;i+=2){const ax=l[i-2],ay=l[i-1],dx=l[i]-ax,dy=l[i+1]-ay,t=clamp(((mx-ax)*dx+(my-ay)*dy)/(dx*dx+dy*dy||1),0,1);d=Math.min(d,Math.hypot(mx-ax-t*dx,my-ay-t*dy))}return d};
  const on=C[courseAt(mx,my)];let b=deep.Z.filter(e=>SN.within(e.z,mx,my)).sort((a,b)=>a.z.a-b.z.a)[0]?.id||(on&&deep.T.has(on.key)?on.key:null),bd=26/cam.s;
  if(!b){for(const e of deep.Z){const d=SN.near(e.z,mx,my);if(d<bd){bd=d;b=e.id}}for(const k of C)if(deep.T.has(k.key))for(const l of k.P||k.lines){const d=near(l);if(d<bd){bd=d;b=k.key}}}
  if(!b)return;deep.sel=b;snowHud();$('nlist').querySelector('.sel')?.scrollIntoView({block:'nearest'});
}
function drawDeep(c,u){ // 積雪か増減で、コースを塗る。目安の所は、色の上に斜線か点線を入れる。値のない所は細い線だけ
  for(const z of deep.bare){c.lineWidth=1.2*u;c.strokeStyle=K.skip;c.stroke(zpath(z))}
  const L=C.filter(k=>!deep.hid.has(k.key)).map(k=>[k,deepAt(k)]).sort((a,b)=>!!a[1]-!!b[1]||(a[1]?.ok||0)-(b[1]?.ok||0));
  for(const[k,q]of L){const w=Math.max(cwid(k),8*u),sel=q&&k.key===deep.sel;
    if(!q){c.lineWidth=1.4*u;c.strokeStyle=K.skip;if(!k.road||cam.s>.3)c.stroke(k.path);continue}
    if(k.P){c.fillStyle=q.col;c.fill(k.path,rule(k));if(!q.ok){c.fillStyle=hatch(u);c.fill(k.path,rule(k))}c.lineWidth=(sel?3.4:1.6)*u;c.strokeStyle=sel?K.txt:q.ok?K.poly:K.nq;if(!q.ok)c.setLineDash([5*u,6*u]);c.stroke(k.path);c.setLineDash([]);continue}
    const s=(W,col)=>{c.lineWidth=W;c.strokeStyle=col;c.stroke(k.path)};
    if(sel)s(w+6*u,K.txt);s(w+3*u,K.halo);s(w,q.col);if(!q.ok){c.lineCap='butt';c.setLineDash([3*u,7*u]);s(w,K.nq);c.setLineDash([]);c.lineCap='round'}}
  drawZones(c,u);
}
const HATCH=new Map();
function hatch(u){ // 斜線の模様。地図を広げても縮めても、同じ細かさに見せる
  let p=HATCH.get(K);if(!p){const v=document.createElement('canvas'),x=v.getContext('2d');v.width=v.height=16;x.strokeStyle=K.nq;x.lineWidth=2.4;for(const d of[-16,0,16]){x.moveTo(d-2,18);x.lineTo(d+18,-2)}x.stroke();p=bg.createPattern(v,'repeat');HATCH.set(K,p)}
  p.setTransform(new DOMMatrix([u/2,0,0,-u/2,0,0]));return p;
}
function drawZones(c,u){ // 区切りの線の形を塗る。細い所も見えるように、縮めた地図では少し太らせる。目安の所は色の上に斜線、値のない所は細い線だけ
  const s=(P,w,col)=>{c.lineWidth=w*u;c.strokeStyle=col;c.stroke(P)},L=deep.Z.map(e=>({P:zpath(e.z),q:deepOf(e.q),g:Math.max(0,6-e.z.w*cam.s),sel:e.id===deep.sel})).sort((a,b)=>a.sel-b.sel||(a.q?.ok||0)-(b.q?.ok||0));
  for(const{P,q,g}of L)if(q)s(P,g+3,K.halo);
  for(const{P,q,g,sel}of L){
    if(!q){s(P,1.2,K.skip);continue}
    const f=col=>{c.fillStyle=col;c.fill(P,'evenodd');if(g)s(P,g,col)};
    if(sel){const o=new Path2D();o.rect(-1e5,-1e5,2e5,2e5);o.addPath(P);c.save();c.clip(o,'evenodd');s(P,g+9,K.txt);s(P,g+4,K.halo);c.restore()} // 選んだ印は、形の外側だけに描く
    f(q.col);if(!q.ok)f(hatch(u));if(!sel&&!g)s(P,1.5,K.halo)
  }
}
const besides=()=>['tools','photo','light','full'].map(i=>$(i).getBoundingClientRect()).filter(r=>r.width),beside=(x,y,h,B)=>{const R=Math.min(vw,...B.filter(r=>r.top<y+12&&r.bottom>y-12).map(r=>r.left));return x>0&&x<R+h?Math.max(h,Math.min(x,R-h)):null}; // 地図の字の横の位置。右のボタンに隠れないように、左へ寄せる
function deepLabels(put,F){ // 選んだコース、確かな所、目安の所の順に、重ならないように名前と値を出す。目安には「？」を付ける
  const L=[...C.map(k=>[k.key,cname0(k),k.mid,deepAt(k)]),...deep.Z.map(e=>[e.id,slope(e.q.n,e.c,e.z),e.z.m,deepOf(e.q)])].filter(e=>e[3]).sort((a,b)=>(b[0]===deep.sel)-(a[0]===deep.sel)||b[3].ok-a[3].ok),B=besides(),f=`600 ${cam.s<.16?13:15}px ${F}`;g.font=f;
  for(const[id,n,p,q]of L){const[x,y]=toScr(p[0],p[1]),t=`${cam.s<.3?cut(n):n}　${deep.m==='d'?cmOf(q.v):cmd(q.v)}${q.ok?'':'？'}`,h=g.measureText(t).width/2+8,X=beside(x,y,h,B);
    if(X!=null&&y>free[1]+8&&y<free[3]-8)put(t,X,y,f,q.ok?K.txt:K.txt2,id===deep.sel)}
}
/* CSVの読み込み */
const SNHOW=`<details class="more"><summary>SnowSatから保存する手順</summary><ol class="how"><li>SnowSatの「サマリー」で、「Zを開く」を押す</li><li>「テーブル」を押す</li><li>表の上に4つ並ぶボタンの、右端（矢印の付いたもの）を押す</li>${AND?'<li>CSVのファイルが、スマホの「ダウンロード」に入る</li>':'<li>「“ファイル”に保存」を選ぶ。見えないときは、下の段を広げる</li>'}<li>このアプリに戻り、保存したファイルを選ぶ</li></ol></details>`;
function snowSheet(){ // はじめて使うとき
  sheet('SnowSatの積雪',`<p>SnowSatから保存したCSVを選ぶと、コースごとの積雪を一覧と地図で見られます。別の日のCSVも読み込むと、前回からの増減も出ます。</p><p>「CSVを選ぶ」のあとに${AND?'':'「ファイルを選択」を押し、'}「ダウンロード」などに保存したCSVを選んでください。いくつか一緒に選べます。${zone?`区切りの線（${zone.z.length}か所）は、読み込んであります。`:''}</p>${SNHOW}<p id="minfo" role="status"></p><button class="pri wide" data-a="pick">CSVを選ぶ</button><p>読み込んだ数字は、この${TEL}の中だけに残します。外へは送りません。</p>`,{short:true});
  act=()=>takeSnow();
}
const sayS=t=>{if($('minfo')&&!$('sheet').hidden)sayTo(t);else toast(t)};
function takeSnow(){if(framed||shift?.demo){sayS('見本では読み込めません。デモを終えてから使えます');return}$('nfile').value='';$('nfile').click()}
async function takeFiles(L,home){ // どの種類のファイルかを見分けて入れる　home:「追加データ」の画面から選んだとき
  const F=[...L].slice(0,60),G=[],bad=[],R=[];let z=null; // R:走った線
  let pk=null;for(const f of F){let r=null;try{const t=f.size<2e7?SN.decode(await f.arrayBuffer()):'',w=LINES.parse(t);if(w){w.bad?bad.push(f.name):R.push(w);continue}const p=await takePack(t);if(p){pk=p;continue}const l=SN.zones(t,toXY);if(l){z=l;continue}r=SN.parse(t)}catch(x){}if(r)G.push({n:f.name,at:f.lastModified,...SN.when(f.name),r});else bad.push(f.name)}
  if(!F.length)return;const ln=R.length?keepLines(R):null,back=z&&keepZone(z);
  if(ln&&!pk&&!G.length&&!z){const n=ln.L.length,say=`${n>1?`${n}本の線`:`「${ln.L[0].n}」`}を入れました${bad.length?`。${bad.length}つは読めませんでした`:''}`;if(n===1){openLine(ln.L[0]);toast(say,()=>{if(past?.l)closeMap();ln.undo()})}else{home?redraw():dataSheet();toast(say,()=>{ln.undo();redraw()})}return}
  if(pk&&!G.length&&!z){if(home){packed(pk);return}if(deep)snowNew();else if(!$('sheet').hidden)snowSheet();toast(pk.say,async()=>{await pk.undo();if(deep)snowNew()});return}
  if(!G.length){if(z){if(snow.L.length)openSnow(deep?.i);else snowSheet();toast(`区切りの線を読み込みました（${z.length}か所）`,()=>{back();if(deep)snowNew();else if(!$('sheet').hidden&&$('shead').textContent==='SnowSatの積雪')snowSheet()})}else if(home)toast('追加データのファイルではありません。別のファイルを選んでください');else sayS('SnowSatの積雪のCSVとして読めませんでした。SnowSatで保存したCSVか、確かめてください');return}
  if(G.some(g=>!g.t))whenSheet(G,bad,back);else keepSnow(G,bad,back);
}
for(const i of['nfile','xfile'])$(i).onchange=e=>takeFiles(e.target.files,i==='xfile').finally(()=>{$(i).value=''}); // 空に戻しておくと、同じファイルをもう一度選べる
const putZone=z=>{zone=z;saveKV('zone',z);rezone()};
function keepZone(z){const old=zone;putZone({t:Date.now(),z});navigator.storage?.persist?.().catch(()=>{});return()=>putZone(old)} // 戻り値:取り消す
const dtl=t=>{const d=new Date(t);return`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`};
function whenSheet(G,bad,back){ // ファイル名から日付が分からないとき
  const U=G.filter(g=>!g.t);sheet('いつの積雪か',`<p>ファイル名に日付がないので、いつの積雪かを入れてください。</p>${U.map((g,i)=>`<label for="nw${i}">${esc(g.n)}</label><input type="datetime-local" id="nw${i}" value="${dtl(g.at||Date.now())}">`).join('')}<p id="minfo" role="status"></p><button class="pri wide" data-a="ok">読み込む</button>`,{short:true});
  act=()=>{const T=U.map((g,i)=>new Date($('nw'+i).value).getTime());if(T.some(t=>!(t>0))){sayTo('日付と時刻を入れてください。');return}U.forEach((g,i)=>{g.t=T[i]});keepSnow(G,bad,back)};
}
function keepSnow(G,bad,back){ // 同じ日時の分は、新しいファイルに置き換える
  const old=snow.L,N=[...new Map(G.map(({t,nt,r})=>[t,{t,...(nt?{nt}:{}),r}])).values()],re=N.filter(e=>old.some(o=>o.t===e.t)).length;
  snow.L=[...N,...old.filter(o=>!N.some(e=>e.t===o.t))].sort((a,b)=>b.t-a.t).slice(0,400);saveSnow();navigator.storage?.persist?.().catch(()=>{});
  const top=N.sort((a,b)=>b.t-a.t)[0],k=snow.L.indexOf(top);if(deep?.m==='d'&&k<baseI())deep.m='b';openSnow(k); // 基準の日より新しい分を読んだら、基準からの増減を出す
  toast(`${N.length>1?`${N.length}日分の積雪`:`${when1(top)} の積雪`}${back?'と、区切りの線':''}を${re===N.length?'読み込み直しました':'読み込みました'}${bad.length?`。${bad.length}つは読めませんでした`:''}`,()=>{snow.L=old;saveSnow();back?.();if(deep){if(old.length){deep.i=0;snowNew();snowFit()}else closeMap()}});
}
function snowSet(keep){
  const N=[...new Set(snow.L.flatMap(e=>e.r.map(r=>r[0])))].map(n=>({n})).sort(SN.byNum);
  sheet('SnowSatの積雪の設定',`<div class="fld"><span>信頼指数の境目<small>これより低い所は「目安」とし、地図では斜線を入れます</small></span>${stepper('th',snow.th,'%')}</div>
  <p>雪が少ない所や、測量のあとに地形が変わった所では、値がマイナスになることがあります。同じコースを別の日と比べた差なら、地形のずれは打ち消されます。</p>
  <h3>地図のコース</h3><p>名前の先頭の番号から決めています。違うときは、押して選び直してください。</p><ul class="list">${N.map((q,i)=>{const c=spot(q.n),z=lineFor(q.n);return`<li><button class="row" data-a="to" data-v="${i}"><span>${esc(q.n)}</span><small>${esc(c?cname(c):SN.off(q.n)||z?.n||'')}${z?'（区切りの線）':c?'':'（地図に出さない）'}</small></button></li>`}).join('')}</ul>
  <h3>コースの区切りの線</h3>${zone?`<p>${zone.z.length}か所の線を、${md(zone.t)}に読み込んであります。線があるスロープは、地図でその形に色を付けます。</p><div class="fld"><span>コースの範囲にも使う<small>完了の割合を、この形の広さで数えます。アプリの地図にないコースも加わります。自分で登録した範囲は、そのまま使います</small></span><button class="sw" role="switch" data-a="zc" aria-checked="${set.zc}" aria-label="コースの範囲にも使う"></button></div><div class="two"><button data-a="zin">入れ替える</button><button class="danger" data-a="zdel">線を消す</button></div>`:`<p>スロープの形を書いた線のファイルを読み込むと、地図でSnowSatと同じ区切りに色を付けます。</p><button class="wide" data-a="zin">線のファイルを選ぶ</button>`}
  <h3>増減の基準にする日</h3><p>この日の値を0として、そのあとの増減を「${sd(baseI()<0?Date.now():snow.b)}から」のボタンで見られます。地形のずれも打ち消されます。</p><select id="nbase" aria-label="増減の基準にする日"><option value="0">基準を使わない</option>${snow.L.map(e=>`<option value="${e.t}"${e.t===snow.b?' selected':''}>${when1(e)}</option>`).join('')}</select>
  <h3>読み込んだ日</h3><ul class="list" id="ndays">${snow.L.map((e,i)=>`<li class="nd"><input type="datetime-local" data-i="${i}" value="${dtl(e.t)}" aria-label="積雪の日時"><button class="danger" data-a="del" data-v="${i}">消す</button></li>`).join('')}</ul>`,{keep});
  const again=()=>{if(deep){if(!snow.L.length){closeMap();closeSheet();return}deep.i=Math.min(deep.i,snow.L.length-1);snowHud()}snowSet(true)};
  $('ndays').onchange=e=>{const i=e.target.dataset.i,t=new Date(e.target.value).getTime(),x=snow.L[i];if(!(t>0)||snow.L.some(o=>o!==x&&o.t===t)){e.target.value=dtl(x.t);toast(t>0?'同じ日時の積雪が、もうあります':'日付と時刻を入れてください');return}if(snow.b===x.t)snow.b=t;x.t=t;delete x.nt;snow.L.sort((a,b)=>b.t-a.t);saveSnow();if(deep)deep.i=snow.L.indexOf(x);again()};
  $('nbase').onchange=e=>{const v=+e.target.value;snow.b=v;delete snow.bp;saveSnow();if(deep&&v)deep.m=deep.i<baseI()?'b':deep.m;again();toast(v?`${sd(v)}を、増減の基準にしました`:'基準を使わないようにしました')};
  act=(a,v)=>{
    if(a==='th'){snow.th=clamp(snow.th+10*v,10,100);saveSnow();again()}
    if(a==='to')spotSheet(N[v].n,()=>again());if(a==='zin')takeSnow();
    if(a==='zc'){set.zc=!set.zc;saveKV('set',set);rezone();if(deep)snowHud();snowSet(true)}
    if(a==='zdel'){const old=zone;putZone(null);again();toast('区切りの線を消しました',()=>{putZone(old);if(deep)again();else if(!$('sheet').hidden)menu(true)})}
    if(a==='del'){const old=snow.L,x=old[v];snow.L=old.filter(e=>e!==x);saveSnow();again();toast(`${when1(x)} の積雪を消しました`,()=>{snow.L=[...snow.L,x].sort((a,b)=>b.t-a.t);saveSnow();if(deep)again();else if(!$('sheet').hidden)menu(true)})}
  };
}
function spotSheet(n,back){ // スロープを、地図のどのコースに出すか
  const now=spot(n)?.key||'',z=lineFor(n),nm=SN.off(n)||z?.n,G=SN.guess(n),O=['',...(z&&G&&!C.some(c=>c.key===G)?[G]:[]),...C.map(c=>c.key)]; // G:番号のとおりのコース。ほかのコースに変えたあとは一覧から消えているので、足して戻せるようにする
  sheet(`「${n}」のコース`,`<p>${z?`SnowSatの「${esc(n)}」${nm?`（${esc(nm)}）`:''}は、地図では区切りの線の形に出します。ここでは、アプリのどのコースのことかを選びます。`:`SnowSatの「${esc(n)}」${nm?`（${esc(nm)}）`:''}を、地図のどのコースに出すかを選びます。`}</p><ul class="list pick">${O.map((k,i)=>`<li><button class="row" role="radio" aria-checked="${k===now}" data-a="t" data-v="${i}"><span>${k?esc(kname(k)):z?'どのコースでもない':'地図に出さない'}</span><i><svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg></i></button></li>`).join('')}</ul>`,{});
  act=(a,v)=>{if(O[v]===(SN.guess(n)||''))delete snow.to[n];else snow.to[n]=O[v];saveSnow();back();if(deep)snowNew()};
}

/* ---------- 追加データ（踏む範囲、注意、予定） ---------- */
// 講習会で決まったこと、行事の予定、踏む範囲、崖は、隊の中だけの情報なので公開しない。1つのファイルにして、使う人が自分の端末で読み込む（形は snow.js の pack）
const notesOf=k=>notes.filter(n=>n.c.includes(k)),evTime=e=>{const m=/^(\d{1,2}):(\d\d)/.exec(e.h);return onDay(e.d,m?`${m[1].padStart(2,'0')}:${m[2]}`:'12:00')},evText=e=>[e.h,e.n].filter(Boolean).join(' ');
const soon=(n,k)=>{const d=ymd(Date.now());return days.filter(e=>e.d>=d&&(!k||e.c.includes(k))).sort((a,b)=>evTime(a)-evTime(b)).slice(0,n||1e3).map(e=>({...e,t0:onDay(e.d,'12:00')}))}; // これからの予定　n:いくつまで　k:コース
const dayOn=k=>soon(0,k).filter(e=>e.d===ymd(Date.now())),evNotes=e=>notes.filter(n=>n.on&&(e.n+e.m).includes(n.on)); // evNotes:その行事の日に守ること
const noteLi=n=>`<li>${n.on?`<em>${esc(n.on)}の日</em>`:''}${esc(n.t)}</li>`;
function noteBox(k){const L=notesOf(k),box=(n,H)=>H.length?`<div class="notes"><span>${n}</span><ul>${H.join('')}</ul></div>`:'';return box('講習会で決まったこと',L.map(noteLi))+docs.map(d=>box(esc(d.n),d.s.flatMap(s=>s.l).filter(x=>x.c.includes(k)).map(x=>`<li>${x.b?`<b>${esc(x.b)}</b>`:''}${esc(x.t)}</li>`))).join('')}
/* マニュアル。隊の中の資料なので、このアプリには入れず、追加データのファイルから読み込む */
function docsSheet(){ // 一覧
  const some=docs.length||notes.length;
  sheet('マニュアル',`${some?'<p>アプリの使い方と、配られた資料、講習会で決まったことの要点です。</p>':''}<ul class="list how">${[['u','アプリの使い方','はじめの設定、1日の流れ、困ったとき'],...docs.map((d,i)=>['d'+i,d.n,d.u]),...(notes.length?[['n','講習会で決まったこと','コースごとの注意']]:[])].map(([k,n,u])=>`<li><button class="row" data-a="o" data-v="${k}"><span>${esc(n)}${u?`<small>${esc(u)}</small>`:''}</span><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></li>`).join('')}</ul>${some?'':'<p>隊で配られた資料の要点と、講習会で決まったことは、「雪上車の追加データ」を入れると、ここに並びます。</p><button class="pri wide" data-a="dat">追加データを入れる</button>'}`,{});
  act=(a,v)=>{if(a==='dat')dataSheet();else if(v==='u')howSheet(docsSheet);else if(v==='n')notesSheet(docsSheet);else docSheet(+v.slice(1))};
}
const manLi=x=>`<li class="${x.q?'say '+x.q:x.n||x.b?'':'dot'}">${x.n?`<i>${esc(x.n)}</i>`:''}<span>${x.b?`<b>${esc(x.b)}</b>`:''}${esc(x.t)}</span></li>`;
/* アプリの使い方。中身は howto.js。追加データがなくても、圏外でも読める */
if(AND)for(const s of HOWTO)for(const q of s.l){if(q.d)[q.b,q.t]=q.d;q.b=q.b.replace(/iPhone/g,TEL);q.t=q.t.replace(/iPhone/g,TEL)} // d:Androidのときの見出しと文
const HOWGO={setup:()=>setupSheet(),plan:()=>scanSheet(),data:()=>dataSheet(),radio:()=>{tab='radio';menu()},mach:()=>{tab='mach';menu()},log:()=>{tab='log';menu()},set:()=>{tab='set';menu()},snow:()=>snow.L.length?openSnow():dataSheet(),demo:()=>{closeSheet();startDemo()}},
  howOk=k=>!(framed&&/setup|demo|plan/.test(k)||shift&&/setup|demo|plan|snow/.test(k)||k==='plan'&&!canRead()); // 作業中に押すと困るものは出さない
function howSheet(back,open=-1){ // back:戻る所　open:はじめから開いておく項目
  const ic=k=>$(k)?.querySelector('svg')?.outerHTML||'',li=x=>x.i?`<li class="ic"><i>${x.n||''}</i><span><b>${ic(x.i)}${esc(x.b)}</b>${esc(x.t)}</span></li>`:manLi(x);
  sheet('アプリの使い方',`<p>知りたい所を押すと開きます。圏外でも読めます。</p>${HOWTO.map((s,k)=>`<details class="more man1"${k===open?' open':''}><summary>${esc(s.h)}${s.u?`<small>${esc(s.u)}</small>`:''}</summary>${s.p?`<figure class="hpic"><img src="${s.p}" alt="${esc(s.h)}" width="520" height="1125" loading="lazy">${s.m.map(([n,x,y])=>`<b style="left:${x}%;top:${y}%">${n}</b>`).join('')}</figure>`:''}<ul class="man">${s.l.filter(x=>AND||!x.and).map(li).join('')}</ul>${(s.a||[]).filter(([k])=>howOk(k)).map(([k,t])=>`<button class="wide" data-a="go" data-v="${k}">${esc(t)}</button>`).join('')}</details>`).join('')}<button class="wide" data-a="back">${back===docsSheet?'マニュアルの一覧に戻る':'戻る'}</button>`,{});
  act=(a,v)=>{if(a==='go')HOWGO[v]();else back()};
}
function docSheet(i,at){ // at:はじめに見せる番号
  const d=docs[i],few=d.s.length<6,li=x=>at&&x.n===at?manLi(x).replace('<li','<li id="mat"'):manLi(x),on=at?d.s.findIndex(s=>s.l.some(x=>x.n===at)):0; // few:短い資料は、はじめから全部ひらいておく
  sheet(d.n,`${d.p?`<p>${esc(d.p)}</p>`:''}${d.s.map((s,k)=>few&&d.s.length<5||few&&s.l.length<4?`<h3>${esc(s.h)}</h3><ul class="man">${s.l.map(li).join('')}</ul>`:`<details class="more man1"${k===on?' open':''}><summary>${esc(s.h)}<small>${s.g?`${esc(s.g)}ページ`:`${s.l.length}件`}</small></summary><ul class="man">${s.l.map(li).join('')}</ul></details>`).join('')}<p class="src">${d.f?`もとの資料　${esc(d.f)}<br>`:''}要点だけを短くまとめたものです。細かい所は、紙の資料で確かめてください。</p><button class="wide" data-a="back">マニュアルの一覧に戻る</button>`,{});$('mat')?.scrollIntoView({block:'center'});
  act=()=>docsSheet();
}
function dayBox(k){const L=soon(3,k);return L.length?`<div><span>予定</span><ul class="mini">${L.map(e=>`<li><button data-a="dayon">${md(e.t0)}<b>${esc(e.h)}</b><small>${esc(e.n)}</small></button></li>`).join('')}</ul></div>`:''}
function dayHud(){ // はじめの画面。予定のある日は、題名の所に出す
  const L=shift?[]:dayOn(),b=$('sday');b.hidden=!L.length;$('sname').hidden=!!L.length;if(L.length)b.innerHTML=`<small>今日の予定${L.length>1?`（ほか ${L.length-1}件）`:''}${L[0].h?'　'+esc(L[0].h):''}</small><b>${esc(L[0].n)}</b>`;
}
$('sday').onclick=()=>daysSheet();
function notesSheet(back){ // back:開いた所へ戻る
  const all=n=>n.c.includes('*'),A=uniq(notes.filter(n=>!all(n)).map(n=>n.a)),box=L=>`<div class="notes"><ul>${L.map(noteLi).join('')}</ul></div>`; // *:全部のコースで守ること
  sheet('講習会で決まったこと',`${plus?.from?`<p>${esc(plus.from)}</p>`:''}${notes.some(all)?`<h3>全部のコース</h3>${box(notes.filter(all))}`:''}${A.map(a=>`<h3>${esc(a)}</h3>${box(notes.filter(n=>n.a===a&&!all(n)))}`).join('')}<button class="wide" data-a="back">${back?'マニュアルの':'コースの'}一覧に戻る</button>`);
  act=()=>{if(back)back();else{tab='course';menu()}};
}
const saveDays=()=>{saveKV('days',days);dayHud()};
function daysSheet(k=''){ // k:このコースの予定だけ
  const L=soon(0,k),all=soon().length,M=uniq(L.map(e=>e.d.slice(0,7))),now=ymd(Date.now());
  sheet(k?`${kname(k)}の予定`:'大会・練習の予定',`<button class="wide" data-a="add">予定を足す</button>${k&&all>L.length?`<button class="wide" data-a="all">すべての予定を見る（${all}件）</button>`:''}
  ${M.map(m=>`<h3>${+m.slice(0,4)}年 ${+m.slice(5)}月</h3><ul class="list">${L.filter(e=>e.d.startsWith(m)).map(e=>`<li><button class="row" data-a="e" data-v="${esc(e.id)}"><span>${md(e.t0)}${e.d===now?'<mark class="now">今日</mark>':''}<br><small class="sub">${[e.h,e.n,e.m].filter(Boolean).map(x=>`<i>${esc(x)}</i>`).join('')}</small>${evNotes(e).map(n=>`<small class="sub warn">${esc(n.t)}</small>`).join('')}</span><small>直す</small></button></li>`).join('')}</ul>`).join('')||'<p>これからの予定はありません。大会や練習の日を入れておくと、その日のはじめの画面と、コースやタスクの画面に出ます。</p>'}<button class="wide" data-a="back">コースの一覧に戻る</button>`);
  act=(a,v)=>{if(a==='back'){tab='course';menu()}if(a==='all')daysSheet();if(a==='add')dayForm(null,k);if(a==='e'){const y=$('sbody').scrollTop;dayForm(days.find(e=>e.id===v),k,y)}};
}
function dayForm(e,k='',y=0,o){ // e:直す予定　y:戻ったときの、一覧の位置　o:続けて入れるときの、前の内容
  const f=e||o||{d:'',h:'',n:'',c:k?[k]:[],m:''},K=[...f.c],back=()=>{daysSheet(k);$('sbody').scrollTop=y},chips=()=>K.map((c,i)=>`<button data-a="un" data-v="${i}">${esc(kname(c))}　×</button>`).join('');
  sheet(e?'予定を直す':'予定を足す',`<label for="dd">日付</label><input type="date" id="dd" value="${f.d}"><label for="dh">時間</label><input type="text" id="dh" maxlength="30" autocomplete="off" value="${esc(f.h)}" placeholder="例：9:00〜12:00"><label for="dn">名前</label><input type="text" id="dn" maxlength="60" autocomplete="off" value="${esc(f.n)}" placeholder="例：スキー大会">
  <label for="dc">コース</label><div class="quickc" id="dk">${chips()}</div><select id="dc"><option value="">コースを選んで足す</option>${dirOpts()}</select>
  <label for="dm">メモ</label><input type="text" id="dm" maxlength="200" autocomplete="off" value="${esc(f.m||'')}"><p id="minfo" role="status"></p><button class="pri wide" data-a="ok">保存</button>${e?'<button class="danger wide" data-a="del">この予定を消す</button>':'<button class="wide" data-a="next">保存して、次の日も入れる</button>'}<button class="link wide" data-a="back">やめる</button>`);
  $('dc').onchange=x=>{const v=x.target.value;if(v&&!K.includes(v))K.push(v);x.target.value='';$('dk').innerHTML=chips()};
  act=(a,v)=>{if(a==='back'){back();return}if(a==='un'){K.splice(v,1);$('dk').innerHTML=chips();return}
    const was=days;if(a==='del'){days=days.filter(q=>q!==e);const x=set.dayx;if(!/^u\d+$/.test(e.id)){set.dayx=[...x||[],e.id].slice(-500);saveKV('set',set)}saveDays();back();toast('予定を消しました',()=>{days=was;set.dayx=x;saveKV('set',set);saveDays();if(!$('sheet').hidden)back()});return}
    const d=$('dd').value,n=$('dn').value.trim();if(!/^20\d\d-\d\d-\d\d$/.test(d)||!n){sayTo(!n?'名前を入れてください。':'日付を選んでください。');return}
    const N={id:e?.id||'u'+Date.now(),d,h:$('dh').value.trim(),n,c:[...K],m:$('dm').value.trim(),u:1};days=[...days.filter(q=>q!==e),N];saveDays(); // u:自分で入れたか、直したもの
    if(a==='next'){const t=new Date(onDay(d,'12:00'));t.setDate(t.getDate()+1);dayForm(null,k,y,{...N,d:ymd(t.getTime())});toast(`${md(onDay(d,'12:00'))}を入れました`);return}
    back();toast(e?'予定を直しました':'予定を足しました')};
}
/* ファイルを読む。取り消しと、知らせる文章を返す。追加データでなければ null */
async function takePack(t){
  const P=SN.pack(t,toXY);if(!P)return null;const Z=SN.zones(t,toXY),gone=set.dayx||[],G=[],was={plus,notes,days,docs,zone,zc:set.zc,pic:[],sn:{b:snow.b,bp:snow.bp,L:snow.L}};
  for(const o of GATES){const v=P.pics[o.id];if(typeof v==='string')try{const u=Uint8Array.from(atob(v.replace(/^data:[^,]*,/,'')),c=>c.charCodeAt(0));if(u[0]===255&&u[1]===216)G.push([o.id,u.buffer])}catch(e){}}
  const put=()=>{saveKV('plus',plus);saveKV('notes',notes);saveKV('days',days);saveKV('docs',docs);saveKV('zone',zone);saveKV('set',set);saveSnow();gatePics().then(()=>{dirty=true;if(veh)checkPins()});dayHud()};
  plus={t:Date.now(),c:P.c,m:P.m,h:P.h,n:P.n,w:P.w,s:P.s,q:P.q,from:P.from};if(Z)zone={t:Date.now(),z:Z};if(P.c.length)set.zc=true;
  if(P.docs.length)docs=P.docs;if(P.notes.length)notes=P.notes;const own1=days.filter(e=>e.u),ids=new Set(own1.map(e=>e.id));if(P.days.length)days=[...own1,...P.days.filter(e=>!ids.has(e.id)&&!gone.includes(e.id))]; // 自分で足した予定と直した予定は残し、消した予定は戻さない
  for(const[k,b]of G){const o=await db.get('gpic-'+k);was.pic.push([k,o||null]);if(!o)await db.set('gpic-'+k,b)} // 写真は、まだ入っていないときだけ入れる
  const S=P.snow.filter(e=>!snow.L.some(o=>o.t===e.t)),q=P.snow.find(e=>e.base);if(S.length)snow.L=[...S.map(({base,...e})=>e),...snow.L].sort((a,b)=>b.t-a.t).slice(0,400);if(q&&(snow.b==null||snow.bp)){snow.b=q.t;snow.bp=1} // 積雪は、まだ入っていない日だけ足す。自分で決めた基準の日は変えない
  put();const R=P.lists.length?addLists(P.lists):null;navigator.storage?.persist?.().catch(()=>{});
  const A=[placed(P),P.notes.length&&`注意 ${P.notes.length}件`,P.days.length&&`予定 ${P.days.length}日`,P.docs.length&&`マニュアル ${P.docs.length}つ`].filter(Boolean),N=[...(S.length?[`積雪（${S.map(e=>sd(e.t)).reverse().join('、')}）`]:[]),...(R?.say||[])]; // N:新しく足した積雪と、一覧の分
  return{all:[...A,...N].join('、'),say:N.length?`追加データを読み込みました。${N.join('、')}を足しました`:`追加データを読み込みました（${A.join('、')}）`,undo:async()=>{R?.undo();({plus,notes,days,docs,zone}=was);set.zc=was.zc;Object.assign(snow,was.sn);for(const[k,b]of was.pic)await db.set('gpic-'+k,b);put()}};
}
function dropPack(){const was={plus,notes,days,docs};plus=null;notes=[];docs=[];days=days.filter(e=>e.u);const put=()=>{saveKV('plus',plus);saveKV('notes',notes);saveKV('days',days);saveKV('docs',docs);rezone();dayHud();machHud()};put();return()=>{({plus,notes,days,docs}=was);put()}}
function packed(r){ // 入れたことを知らせて、担当車両がまだなら、続けて選んでもらう
  pinMe();const hi=!$('sheet').hidden&&$('shead').textContent===HELLO[0],back=hi?()=>setupSheet():null,R=meR(),V=R&&!car(home).name?carsOf(R):[];if(V.length===1){setHome(V[0]);homeBy(1)}
  const ask=!car(home).name&&(crewed()?!R||V.length>1:fleet.some(m=>m.name))||crewed()&&!me();if(ask)mineSheet(V.length>1?'':r.all,{p:V.length>1?R:null,back});else if(hi)setupSheet();else if(!srcSheet(!$('sheet').hidden&&$('shead').textContent==='追加データ'?()=>dataSheet(true):null))redraw();machHud();
  toast(ask||hi?'追加データを読み込みました':r.say,async()=>{await r.undo();if(!$('sheet').hidden){if(hi)setupSheet();else if(ask)closeSheet();else redraw()}machHud()});
}
const redraw=()=>{if($('sheet').hidden)return;const t=$('shead').textContent;if(t==='追加データ'||t===TWO)dataSheet(true);else if(t==='マニュアル')docsSheet();else if(t===HELLO[0])setupSheet(true);else menu(true)};
const KEEP=AND?'LINEで届いたファイルを長押しして「転送」を押し、「他のアプリ」から「Files」か「ドライブ」を選んで保存します。':'LINEで届いたファイルを押し、共有のボタンから「“ファイル”に保存」を選びます。'; // LINEで届いたファイルを、端末に残す手順
const LNHOW=`<details class="more"><summary>走った線を渡す・もらう</summary><ol class="how"><li>渡す人は「記録」で日を選び、渡したいコースを押して「ファイルで渡す」を押します。</li>${AND?`<li>「送る」を押して、LINEなどを選びます。</li><li>もらった人は、${KEEP}そのあと、上のボタンで選びます。</li>`:'<li>LINEなどで送るか、「“ファイル”に保存」を選びます。</li><li>もらった人は、届いたファイルを「“ファイル”に保存」してから、上のボタンで選びます。</li>'}</ol></details>`;
function dataSheet(keep){ // 隊でもらうファイルと、SnowSatのCSVを、まとめて入れる所
  const fld=(n,t,b)=>`<div class="fld"><span>${n}<small>${t}</small></span>${b}</div>`;
  sheet('追加データ',`<button class="pri wide" data-a="px">ファイルを選んで入れる</button><p>隊でもらう「雪上車の追加データ」と、SnowSatから保存した積雪（CSV）を入れられます。他の人が走った線のファイルも、ここから入れます。種類は、ひとりでに見分けます。いくつか一緒に選べます。</p>${SNHOW}${LNHOW}<h3>入っているもの</h3>
  ${fld('雪上車の追加データ',plus?`${md(plus.t)}に読み込みました。${[placed(plus),notes.length&&`講習会の注意 ${notes.length}件`,days.length&&`予定 ${days.length}日`,docs.length&&`マニュアル ${docs.length}つ`].filter(Boolean).join('、')}が入っています。${plus.n?'':'「雪を落とさない所」の印は、新しいファイルをもう一度入れると出ます。'}`:'まだ入っていません。踏む範囲、崖、注意、予定、マニュアル、車両、無線番号などが、1つのファイルで入ります。',plus&&!guarded()?'<button class="danger" data-a="pdel">消す</button>':'')}
  ${fld('SnowSatの積雪',snow.L.length?`${snow.L.slice(0,3).map(when1).join('、')}${snow.L.length>3?` ほか${snow.L.length-3}回分`:''}`:'まだ入っていません',snow.L.length?'<button data-a="snow">見る</button>':'')}
  ${fld('大会・練習の予定',days.length?`${soon().length}件`:'手で入れることもできます',`<button data-a="pday">${days.length?'見る・足す':'入れる'}</button>`)}
  <div class="fld"><span>他の人が走った線<small>${lines.length?'名前を押すと、雪上車の動きを見たり、地図に重ねたりできます':'まだ入っていません'}</small></span></div>${lines.length?lineRows():''}
  <p>入れたものは、この${TEL}の中だけに残り、公開されません。隊の外の人には、ファイルを渡さないでください。</p>`,{keep});
  act=(a,v)=>{
    if(a==='px'){if(framed||shift?.demo){toast('見本では読み込めません');return}$('xfile').value='';$('xfile').click()}
    if(a==='ln')openLine(lines[v]);if(a==='lx'){const l=lines[v],back=dropLine(l);dataSheet(true);toast(`「${l.n}」を消しました`,()=>{back();redraw()})}
    if(a==='snow')openSnow();if(a==='pday')daysSheet();if(a==='pdel'){const back=dropPack();dataSheet(true);toast('追加データを消しました',()=>{back();redraw()})}
  };
}
$('sdata').onclick=()=>dataSheet();$('sdoc').onclick=()=>docsSheet();$('swx').onclick=()=>wxSheet();

/* ---------- この後の天気 ---------- */
// 予報は Open-Meteo（CC BY 4.0）から取る。送るのは、下の決まった3か所の位置だけで、この端末の位置や記録は送らない
const WXP=[{n:'山頂',y:36.898,x:138.486,h:1640},{n:'上ノ平',y:36.921,x:138.477,h:1230},{n:'ふもと',y:36.92,x:138.452,h:620}], // 上ノ平は、日影ゴンドラの山頂駅
  WXH=36e5,
  WXU=`https://api.open-meteo.com/v1/forecast?latitude=${WXP.map(p=>p.y)}&longitude=${WXP.map(p=>p.x)}&elevation=${WXP.map(p=>p.h)}&hourly=temperature_2m,snowfall,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m&wind_speed_unit=ms&timeformat=unixtime&timezone=Asia%2FTokyo&forecast_hours=37`;
let wx=null,wxi=0,wxb=null; // wx:取ってある予報 {t:取った時刻,p:[場所ごとに [{t,k:天気,s:雪 cm,r:雨や雪 mm,c:気温,w:風,g:突風,d:風向}]]}　wxi:見ている場所　wxb:取りに行っているところ
const WXC=k=>k==null?'–':k<2?'晴れ':k<3?'薄曇り':k<4?'くもり':k<50?'霧':k<60?'霧雨':k===66||k===67?'凍る雨':k<70?'雨':k===75?'強い雪':k<80?'雪':k<83?'にわか雨':k<90?'にわか雪':'雷',WXD=d=>d==null?'':['北','北東','東','南東','南','南西','西','北西'][Math.round(d/45)%8],deg=v=>`${Math.round(v)<0?'−':''}${Math.abs(Math.round(v))}`;
function wxRead(j){ // 数字だけを受け取る。降った量と天気は、その時刻までの1時間の分なので、1つ前の時刻に付ける
  const P=(Array.isArray(j)?j:[j]).map(o=>{const h=o?.hourly||{},v=(k,i)=>{const x=h[k]?.[i];return typeof x==='number'&&isFinite(x)?x:null};return(Array.isArray(h.time)?h.time:[]).slice(0,-1).map((t,i)=>({t:t*1e3,k:v('weather_code',i+1),s:v('snowfall',i+1),r:v('precipitation',i+1),c:v('temperature_2m',i),w:v('wind_speed_10m',i),g:v('wind_gusts_10m',i),d:v('wind_direction_10m',i)})).filter(e=>e.t>0&&e.c!=null)});
  return P.length===WXP.length&&P.every(L=>L.length)?P:null;
}
const wxPic=(k,t)=>k==null?'':WPIC(WXK(k),sunAlt(t+18e5)<-.83); // 日が出ていない時間は、月の絵にする
const wxSample=()=>{const t=Math.floor(Date.now()/WXH)*WXH;return{t:Date.now(),demo:1,p:WXP.map((_,q)=>[...Array(36)].map((_,i)=>{const s=Math.round(Math.max(0,Math.sin((i-1)/5))*[17,13,9][q])/10;return{t:t+i*WXH,k:s>.3?73:s?71:3,s,r:s,c:[-8,-5,-2][q]-2*Math.sin(i/7),w:[5,3,2][q]+4*Math.max(0,Math.sin(i/6)),g:null,d:315}}))}},wxNow=()=>framed||shift?.demo?wxSample():wx,wxRows=(W,i)=>W.p[i].filter(e=>e.t+WXH>Date.now());
function wxGet(){ // 取れたら true
  return wxb||=(async()=>{await null;const c=new AbortController(),k=setTimeout(()=>c.abort(),15e3);try{const r=await fetch(WXU,{signal:c.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'}),p=r.ok?wxRead(await r.json()):null;if(!p)return false;wx={t:Date.now(),p};db.set('wx',wx);return true}catch(e){return false}finally{clearTimeout(k);wxb=null;wxBtn()}})();
}
function wxBtn(){const W=wxNow(),e=W&&Date.now()-W.t<6*WXH&&wxRows(W,0)[0];$('vwx').textContent=e?`山頂 ${deg(e.c)}℃`:'';const h=e?wxPic(e.k,e.t):'',p=$('wpic');if(p.dataset.h!==h){p.dataset.h=h;p.innerHTML=h}$('swx').setAttribute('aria-label',e?`天気。山頂は今、${WXC(e.k)}、${deg(e.c)}℃`:'天気')} // はじめの画面のボタンに、山頂の今を出す
const wxAuto=()=>{if(wx&&!framed&&!shift?.demo&&document.visibilityState==='visible'&&Date.now()-wx.t>WXH)wxGet();else wxBtn()}; // 一度でも天気を開いた人だけ、1時間ごとに取り直す
db.get('wx').then(v=>{if(v?.p){const old=v.p.length===2;wx=old?{...v,p:[v.p[0],[],v.p[1]]}:v;if(old&&!framed)wxGet()}wxAuto()}).catch(()=>{});setInterval(wxAuto,6e5);document.addEventListener('visibilitychange',wxAuto);
function wxSheet(keep){
  const W=wxNow(),live=()=>!$('sheet').hidden&&$('shead').textContent==='この後の天気',R=W?wxRows(W,wxi).slice(0,24):[],T=R.slice(0,12),s1=v=>v.toFixed(1),sum=k=>T.reduce((s,e)=>s+(e[k]||0),0),top=T.reduce((a,e)=>(e.w??-1)>(a?.w??-1)?e:a,null),lo=Math.min(...T.map(e=>e.c)),hi=Math.max(...T.map(e=>e.c)),snowy=sum('s')>=.05||sum('r')<.1,D=uniq(R.map(e=>md(e.t))),gust=R.some(e=>e.g!=null),wait=!!wxb,ask=(re)=>{if(framed||shift?.demo){toast('見本の数字です。本物の予報は、アプリで見られます');return}const p=wxGet();wxSheet(true);p.then(ok=>{if(!live())return;wxSheet(true);if(!ok)toast(re||!wx?'予報を取れませんでした。電波のある所で、もう一度押してください':'新しい予報を取れなかったので、前に取ったものを出しています')})};
  sheet('この後の天気',`<div class="seg wxs">${WXP.map((p,i)=>`<button data-a="p" data-v="${i}" aria-pressed="${i===wxi}">${p.n}<small>約${p.h.toLocaleString()} m</small></button>`).join('')}</div>
  ${T.length?`<h3>これから${T.length}時間</h3><ol class="wxn">${R.filter((e,i)=>i<13&&i%3===0).map((e,i)=>`<li><b>${i?`${new Date(e.t).getHours()}時`:'今'}</b>${wxPic(e.k,e.t)}<span>${WXC(e.k)}</span></li>`).join('')}</ol><dl class="sum wx"><div><dt>${snowy?'雪':'雨'}</dt><dd>${snowy?Math.round(sum('s')*(sum('s')<3?10:1))/(sum('s')<3?10:1):s1(sum('r'))}<small>${snowy?'cm':'mm'}</small></dd></div><div><dt>気温</dt><dd>${deg(lo)}${deg(lo)===deg(hi)?'':`〜${deg(hi)}`}<small>℃</small></dd></div><div><dt>風（最大）</dt><dd>${top?.w==null?'–':Math.round(top.w)}<small>m/s ${WXD(top?.d)}</small></dd></div></dl>
  <table class="wxt"><thead><tr><th>時刻</th><th>天気</th><th>雪 cm</th><th>気温 ℃</th><th>風 m/s</th></tr></thead>${D.map(d=>`<tbody><tr class="d"><th colspan="5">${d}</th></tr>${R.filter(e=>md(e.t)===d).map(e=>`<tr><th>${new Date(e.t).getHours()}時</th><td class="wc"><div>${wxPic(e.k,e.t)}<span>${WXC(e.k)}</span></div></td><td class="sn"><i style="width:${Math.min(100,(e.s||0)*25)}%"></i><b>${e.s>=.05?s1(e.s):e.r>=.1?`<small>雨 ${s1(e.r)} mm</small>`:'<small>–</small>'}</b></td><td>${deg(e.c)}</td><td><small>${WXD(e.d)}</small> ${e.w==null?'–':Math.round(e.w)}${e.g!=null?`<small>（${Math.round(e.g)}）</small>`:''}</td></tr>`).join('')}</tbody>`).join('')}</table><p>雪は、その時刻からの1時間に積もる深さです。${gust?'風の（　）は、瞬間の強さです。':''}</p>`:`<p>${wait?'予報を取っています。':'まだ予報がありません。電波のある所で「予報を取る」を押してください。'}</p>`}
  <button class="wide${T.length?'':' pri'}" data-a="re"${wait?' disabled':''}>${wait?'取っています':T.length?'予報を取り直す':'予報を取る'}</button>
  <p>${W?.demo?'見本の数字です。':wx?`${sd(wx.t)} ${hm(wx.t)}に取った予報です。`:''}数字は計算で出した予報で、実際とは違うことがあります。</p>
  <a class="btn wide out" href="https://tenki.jp/leisure/3/23/150/90713/1hour.html" target="_blank" rel="noopener noreferrer">ほかの予報を見る（tenki.jp）</a>
  <p class="src">天気のデータは <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo.com</a>（CC BY 4.0）。取るときに送るのは、スキー場の決まった3か所の位置だけです。今いる場所や記録は送りません。</p>`,{keep});
  act=(a,v)=>{if(a==='p'){wxi=+v;wxSheet(true)}if(a==='re')ask(true)};
  if(!keep&&!wxb&&!framed&&!shift?.demo&&(!wx||Date.now()-wx.t>WXH))ask();
}

function logTab(keep){
  const s=shift&&summary();
  sheet(shift?'今回の作業':'過去の記録',(s?`<dl class="sum"><div><dt>作業時間</dt><dd>${Math.floor((s.we-s.ws)/36e5)}:${pad(Math.floor((s.we-s.ws)/6e4)%60)}</dd></div><div><dt>圧雪距離</dt><dd>${km(s.dist)}<small>km</small></dd></div><div><dt>面積</dt><dd>${ha(s.area)}<small>ha</small></dd></div></dl>
  <label for="memo">メモ（雪質、積雪、申し送りなど）</label><textarea id="memo" maxlength="1000">${esc(shift.memo)}</textarea>
  <div class="two"><button data-a="rep">日報を見る</button><button data-a="undo" ${chunks.some(k=>k.g!==0)?'':'disabled'}>直前の圧雪を消す</button></div>${mendBtn(s)}
  ${parked()==='end'?'':running()?'<button class="pri" style="width:100%;min-height:60px" data-a="fin">作業を終える</button>':'<div class="two"><button class="pri" data-a="go">日報に進む</button><button data-a="end">終了<small>スタートに戻る</small></button></div>'}<h3>過去の記録</h3>`:'')+
  `<div class="two"><button data-a="man">日報を手入力</button><button data-a="bulk" ${hist.length?'':'disabled'}>まとめて印刷</button></div>`+
  (hist.length?`<ul class="list">${hist.map((h,i)=>`<li class="lg"><button class="row" data-a="h" data-v="${i}"><span>${day(h.start)}<br><small class="sub">${[h.man?'手入力':`${hm(h.start)}〜${hm(h.end)}`,h.man?'':esc(namesOf(groupsOf(h))),esc((h.cars||[]).filter(rode(h)).map(c=>c.name).filter(Boolean).join('、')),...(h.man?[]:[`完了 ${h.done.length} コース`,`${km(h.dist)} km`])].filter(Boolean).map(x=>`<i>${x}</i>`).join('')}</small></span></button><button data-a="nip" data-v="${i}">日報</button></li>`).join('')}</ul>`:'<p>作業を終えると、日ごとの走行データがここに残り、地図で再生できます。データはこの'+TEL+'の中だけに保存されます。</p>')+(lines.length?`<h3>もらった線</h3>${lineRows()}`:'')+(ghost?`<button class="wide" data-a="unghost">地図に重ねている線（${esc(ghost.n)}）を消す</button>`:''),{tabs:true,keep});
  if($('memo'))$('memo').oninput=e=>{shift.memo=e.target.value;saveShift()};
  let sure=false;
  act=(a,v,b)=>{
    if(a==='rep')openReport(summary());if(a==='nip')openReport(hist[v],true);if(a==='h')openPast(+v);if(a==='man')manualSheet();if(a==='bulk')bulkSheet();if(a==='mend')openMend();
    if(a==='unghost'){const back=overlay(null);closeSheet();toast('重ねた線を消しました',back)}if(a==='ln')openLine(lines[v]);if(a==='lx'){const l=lines[v],back=dropLine(l),again=()=>{if(onTab('log'))menu(true)};menu(true);toast(`「${l.n}」を消しました`,()=>{back();again()})}
    if(a==='undo'){const on=groom;setGroom(false);const back=ungroom(chunks.filter(k=>k.g!==0).at(-1)?.run);closeSheet();toast(on?'圧雪を止めて、直前の分を消しました':'直前の圧雪を消しました',back)}
    if(a==='fin'){if(!sure){sure=true;b.textContent=`もう一度押すと${shift.idle?'':'圧雪を止めて、'}${mach.idle}分のアイドルへ進みます`;return}goEnd()}if(a==='go')closeForm();if(a==='end')endForm();
  };
}
/* ---------- 日報。用紙と同じ形にして、印刷と保存ができるようにする ---------- */
// 記録の f に、用紙へ書く内容を持つ {wx:天気,wo:天気のほか,in:出勤,out:退勤,name:氏名,oth:圧雪車以外の車両,per:{車両:{kind,pre,work:作業内容,chk:点検,rec:点検整備記録,w0,w1:ウインチのアワメーター}}}
const live=s=>!!shift&&s.id===shift.id,rode=s=>c=>s.man||c.eng.length>0; // rode:その記録で運転した車両だけを選ぶ
const unprint=s=>{for(const p of Object.values(s.f?.per||{}))delete p.out};
const mendBtn=(x,v='',n='')=>x.dist+x.trav>50?`<button class="wide" data-a="mend" data-v="${v}">${mendName(x.trav>50)}${n}${x.trav>50?`<small>圧雪を押さずに走った ${len1(x.trav)} が残っています</small>`:''}</button>`:'';
function keepRec(s){ // 直した日報は、まだ印刷していない扱いに戻す
  if(live(s)){saveShift();return}unprint(s);
  if(s.man){manTime(s);if(!hist.includes(s))hist.push(s);hist.sort((a,b)=>b.start-a.start)}saveKV('hist',hist);
}
/* ---------- はじめの設定 ---------- */
/* はじめて開いた人に、追加データ、自分の名前、担当車両を順に入れてもらう。記録か登録が1つでもある人には、ひとりでには出さない */
const HELLO=['はじめの設定','ホーム画面に入れる'],inSaf=()=>AND?matchMedia('(display-mode:browser)').matches:navigator.standalone===false; // ブラウザーで開いているところ。iPhoneでは、ホーム画面のアプリと、記録の入れ物が別になる。Androidでは同じ
const used0=()=>!!(me()||set.no||hist.length||shift||radio.length||plus||docs.length||notes.length||days.length||snow.L.length||lines.length||tasks.length||pins.length||plans.length||Object.keys(areas).length||stands().length||fleet.some(m=>m.name||m.h!=null||m.g!=null||m.o!=null));
function hello(){if(framed||set.hi||used0())return;if(inSaf())homeHow();else setupSheet()}
function askHud(){ // はじめの画面の帯で、まだ入っていないものを知らせる
  if(framed||shift||mach.g!=null||mach.o!=null)return null; // 整備の時期が出ているときは、隠さない
  if(!me()&&!car(home).name)return['はじめの設定をする',plus?'自分の名前を選びます':'自分の名前と追加データ'];
  return plus?null:['追加データを入れる','踏む範囲、注意、マニュアルが一度に入ります'];
}
function setupSheet(keep){
  const H=car(home),n=me(),no=myNo(),V=fleet.filter(m=>m.name),K='<svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg>',ready=!!plus&&!!n,next=ready?3:!plus?0:1;
  const step=(k,on,h,t,b,x='')=>`<li class="${on?'ok':k===next?'go':''}"><i>${on?K:k+1}</i><div><b>${h}</b><p>${t}</p></div>${b?`<button class="${!on&&k===next?'pri':''}" data-a="${b[0]}">${b[1]}</button>`:''}${x}</li>`;
  sheet(HELLO[0],`<p class="${ready?'rdy':''}">${ready?'準備ができました。':'3つ決めると、すぐに使えます。あとからでも直せます。'}</p><ol class="fst">
  ${step(0,!!plus,'追加データ',plus?`${md(plus.t)}に入れました。${[V.length>1&&`車両 ${V.length}台`,radio.length&&`無線番号 ${radio.length}件`].filter(Boolean).join('、')}`:'隊で配られたファイル「雪上車の追加データ」です。踏む範囲、注意、マニュアル、車両、無線番号が一度に入ります。',plus?null:['px','ファイルを選んで入れる'],plus?'':'<details class="more"><summary>ファイルが見つからないとき</summary><p>'+KEEP+'そのあと、上のボタンで選びます。</p></details>')}
  ${step(1,!!n,'自分の名前',n?`${esc(n)}${no?`　無線 ${esc(no)}`:''}`:crewed()?'一覧から自分を選びます。無線番号と担当車両も決まります。':'日報の氏名と、無線番号です。追加データを先に入れると、一覧から選べます。',['me',n?'変える':crewed()?'名前を選ぶ':'入力する'])}
  ${step(2,!!H.name,'担当車両',H.name?`${esc(H.name)}${mLabel(H)&&mLabel(H)!==H.name?`　${esc(mLabel(H))}`:''}`:'アワメーターと、オイルやグリスの時期が出ます。決まった車両がない人は、あとで構いません。',['car',H.name?'変える':V.length?'選ぶ':'入力する'])}</ol>
  ${ready?'<button class="pri wide" data-a="end">始める</button>':''}<button class="wide" data-a="how">アプリの使い方を見る</button>${ready?'':`<button class="link wide" data-a="end">${n?'追加データは、あとで入れる':'あとで設定する'}</button>`}${used0()?'':'<button class="link wide" data-a="old">前の'+TEL+'の控えを読み込む</button>'}`,{keep});
  const back=()=>setupSheet();
  act=a=>{if(a==='px'){$('xfile').value='';$('xfile').click()}if(a==='me')whoSheet({back});if(a==='car'){if(V.length>1||V.length&&!H.name)mineSheet('',{all:1,back});else carForm(H,back)}if(a==='how')howSheet(back,1);if(a==='old')unpackSheet();if(a==='end'){closeSheet();machHud();navigator.storage?.persist?.().catch(()=>{})}};
}
function homeHow(){ // Safariで開いた人に、先にホーム画面へ入れてもらう
  if(AND){homeAnd();return}
  const S=p=>`<svg viewBox="0 0 24 24">${p}</svg>`,L=[[S('<path d="M12 15V3.500M8 7l4-3.800L16 7M7.500 10H5.500v10.500h13V10h-2"/>'),'共有のボタンを押す','見当たらないときは、「…」の中にあります。'],[S('<rect x="3.500" y="3.500" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>'),'「ホーム画面に追加」を選ぶ','ないときは「その他」の中です。雪上車の絵が出てから「追加」を押します。'],['<img src="icon-180.png?v=14" alt="">','ホーム画面の「雪上車」から開く','名前と追加データは、開いたあとに入れます。']];
  sheet(HELLO[1],`${/\bLine\//.test(navigator.userAgent)?'<p class="err">いまは、LINEの中で開いています。メニューから、Safariで開き直してください。</p>':''}<p>このアプリは、iPhoneのホーム画面に入れて使います。</p><ol class="fst">${L.map(([i,h,t])=>`<li><i class="pc">${i}</i><div><b>${h}</b><p>${t}</p></div></li>`).join('')}</ol><p><b>もう入れてある人は、ホーム画面の「雪上車」から開いてください。</b>記録はそちらにあり、Safariとは別です。</p><button class="link wide" data-a="stay">このままSafariで使う</button>`,{});
  act=()=>setupSheet();
}
/* Androidの入れ方。Chromeから「入れられる」と知らせが来たら（inst）、押すだけのボタンも出す */
let inst=null;
if(AND){addEventListener('beforeinstallprompt',e=>{e.preventDefault();inst=e;if(!$('sheet').hidden&&$('shead').textContent===HELLO[1])homeAnd()});addEventListener('appinstalled',()=>{inst=null;if(!$('sheet').hidden&&$('shead').textContent===HELLO[1])homeAnd(1)})}
function homeAnd(ok){ // ok:入ったあと
  const U=navigator.userAgent,line=/\bLine\//.test(U),other=!line&&/SamsungBrowser|Firefox|EdgA|OPR/.test(U),S=p=>`<svg viewBox="0 0 24 24">${p}</svg>`,
    L=[[S('<path d="M12 5.500v.01M12 12v.01M12 18.500v.01" stroke-width="3.400"/>'),'右上の「⋮」を押す','アドレスの右にある、点が縦に3つのボタンです。'],[S('<rect x="6" y="2.500" width="12" height="19" rx="2.500"/><path d="M12 7v7M9 11.300l3 3 3-3M9.500 18h5"/>'),'「インストールしてショートカットを作成」を選ぶ','「ホーム画面に追加」と出るスマホもあります。次の画面で「インストール」を押します。'],['<img src="icon-180.png?v=14" alt="">','ホーム画面の「雪上車」から開く','名前と追加データは、開いたあとに入れます。']];
  sheet(HELLO[1],`${line?'<p class="err">いまは、LINEの中で開いています。右上のメニューから「他のアプリで開く」を選び、Chromeで開き直してください。</p>':other?'<p class="err">Chromeで開き直してください。入れ方は、Chromeの画面で説明しています。</p>':''}${ok?'<p class="rdy">ホーム画面に入りました。</p><p>これからは、ホーム画面の「雪上車」から開いてください。</p>':`<p>このアプリは、スマホのホーム画面に入れて使います。</p>${inst?'<button class="pri wide" data-a="inst">ホーム画面に入れる</button><p>押しても入らないときは、次の順に入れます。</p>':''}<ol class="fst">${L.map(([i,h,t])=>`<li><i class="pc">${i}</i><div><b>${h}</b><p>${t}</p></div></li>`).join('')}</ol><p>もう入れてある人は、ホーム画面の「雪上車」から開いてください。</p>`}<p><b>記録は、Chromeの中に残ります。</b>Chromeの「閲覧履歴データの削除」で「Cookie とサイトデータ」を消すと、このアプリの記録も消えます。</p>${ok?'':'<button class="link wide" data-a="stay">このままChromeで使う</button>'}`,{});
  act=async a=>{if(a==='stay')setupSheet();if(a==='inst'&&inst){const q=inst;inst=null;try{await q.prompt();if((await q.userChoice).outcome==='accepted'){if(!$('sheet').hidden&&$('shead').textContent===HELLO[1])homeAnd(1);return}}catch(e){}if(!$('sheet').hidden&&$('shead').textContent===HELLO[1])homeAnd()}};
}
/* 自分の名前と無線番号。番号は人のものなので、乗る車両や担当車両が変わっても変わらない */
function meR(){ // 無線表の中の自分。名前で探し、同じ名字の人が何人もいるときは、残してある番号の人
  const a=me(),k=kin(a),s=kin(sur(a)),L=radio.filter(r=>!catOf(r.g||''));if(!k)return null;
  const S=L.filter(r=>kin(r.name)===k),T=S.length?S:L.filter(r=>kin(sur(r.name))===k||kin(r.name)===s);return T.length<2?T[0]||null:T.find(r=>norm(r.no)===norm(set.no||''))||null;
}
const myNo=()=>{const r=meR();if(r||set.no)return r?.no||set.no;const h=car(home);return h.no&&(!me()||!whoIs(h).length)?h.no:''}; // どちらも分からないときだけ、担当車両の番号。ほかの人の番号だと分かっているときは、出さない
const crewed=()=>radio.some(r=>!catOf(r.g||'')); // 無線表に、雪上車の人がいる
const whoText=()=>myNo()?`${myNo()}　${me()}`:'選ぶと、はじめの画面に出ます';
function pinMe(){ // 自分が誰かを、担当車両とは別に残す。36版までは担当車両から決めていたので、はじめの1回は、配車表で選んだ自分の行と、日報にいちばん多い氏名を手がかりにする
  if(framed||shift?.demo)return;const was=`${set.me}/${set.no}`;
  if(!set.me){
    const N=hist.filter(h=>!h.demo&&h.f?.name).map(h=>h.f.name),n=x=>N.filter(y=>y===x).length,L=uniq([...uniq(N).sort((a,b)=>n(b)-n(a)),me()]),k=set.row?.n,P=k?radio.filter(r=>!catOf(r.g||'')&&kin(sur(r.name))===k):[];
    set.me=(k&&L.find(x=>kin(sur(x))===k))||(P.length===1?P[0].name:'')||L[0]||'';
  }
  set.no=myNo();if(was!==`${set.me}/${set.no}`)saveKV('set',set);
}
function whoSheet(o={}){ // 自分を選ぶ。o.t:追加データを入れたあと、はじめて選ぶときに出す文　o.back:選んだあとに戻る所
  const L=radio.map((r,i)=>({...r,i})).filter(r=>!catOf(r.g||'')),c=o.t?-1:radio.indexOf(meR()),row=r=>`<li><button class="row" role="radio" aria-checked="${r.i===c}" data-a="who" data-v="${r.i}"><span>${esc(r.name)}<br><small>${esc(['無線 '+r.no,carsOf(r).map(m=>m.name).join('、')].filter(Boolean).join('　'))}</small></span><i><svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg></i></button></li>`;
  sheet(L.length?'自分の名前を選ぶ':'自分の名前を入れる',`${o.t?`<p>${o.back?'追加データ':esc(o.t)}が入りました。</p><p><b>自分の名前を押してください。</b>無線番号、日報の氏名、担当車両が決まります。</p>`:'<p>無線番号は、乗る車両が変わっても、このままです。日報の氏名にも、この名前が入ります。</p>'}${[...new Set(L.map(r=>r.g||''))].sort(byTeam).map(g=>`<h3>${esc(g||'班の登録なし')}</h3><ul class="list pick">${L.filter(r=>(r.g||'')===g).map(row).join('')}</ul>`).join('')}${L.length?'<h3>一覧にないとき</h3>':''}<label for="wna">名前</label><input type="text" id="wna" maxlength="40" autocomplete="off" value="${c<0?esc(me()):''}"><label for="wno">無線番号</label><input type="text" id="wno" maxlength="16" autocomplete="off" value="${c<0?esc(myNo()):''}" placeholder="例：12"><p id="minfo"></p><button class="wide" data-a="ok">この名前と番号にする</button>${o.t?'<button class="link wide" data-a="no">あとで選ぶ</button>':''}`,{});
  act=(a,v)=>{
    if(a==='no'){if(o.back)o.back();else closeSheet();return}const r=a==='who'?radio[v]:{name:$('wna').value.trim(),no:$('wno').value.normalize('NFKC').trim()};if(!r.name){sayTo('名前を入れてください。');return}
    set.me=r.name;set.no=r.no;set.no=r.no||meR()?.no||'';if(set.row&&kin(sur(r.name))!==set.row.n)delete set.row;saveKV('set',set);
    const O=carsOf(r),again=!shift&&set.hw===home&&!O.some(m=>m.id===home),ride=again&&mach.id!==home?mach:null;if(again&&O.length!==1){noHome();homeBy(0)}
    const V=car(home).name&&!again?[]:O,m=V.length===1?setHome(V[0]):null;if(m)homeBy(1);if(ride){mach=ride;saveMach();layout()}machHud(); // ride:今日だけ乗ると決めた車両は、そのまま
    if(V.length>1){mineSheet('',{p:r,back:o.back});return}
    if(o.back)o.back();else closeSheet();toast(`${r.name}${set.no?`（無線 ${set.no}）`:''}にしました${m?`。担当は${m.name}です`:''}`)};
}
const me=()=>set.me||whoIs({no:set.no||car(home).no})[0]?.name||'',noz=t=>(t||'').replace(/^0(?=\d)/,''),uniq=A=>[...new Set(A.filter(Boolean))];
const carOf=c=>fleet.find(m=>m.id===c.v)||fleet.find(m=>m.name===c.name),perOf=(s,c)=>s.f?.per?.[c.v||c.name||'-']||{};
const sideOf=m=>({sm31:'SM',cal:'キャリバー'})[m?.mo]||''; // 圧雪車ではない車両
const kindOf=m=>{if(m?.fk!=null)return m.fk;const t=norm(m?.mn||''),k=sideOf(m)?'':modelOf(m||{})?.mk;return/プリ|prin|leit/.test(t)?'プリ':k==='pb'||/^(pb|ピステン)/.test(t)?'PB':k==='oh'||/^(df|大原)/.test(t)?'大':''};
const preOf=m=>m?.fp??/\d{3}/.exec(m?.mn||(m&&modelOf(m)?.n)||'')?.[0]??'';
const short=n=>n.replace(/ゲレンデ|コース/g,'')||n; // 用紙の欄に入るように、「やまびこゲレンデDコース」は「やまびこD」と書く
/* 日報に書くコースの名前。選んだ担当だけを、配車表と同じ大きさの呼び名でまとめる。追加データで分かれたコースは元の呼び名に、やまびこのDとEは「やまびこD・E」にする。
   ひとりでに足した所（w）と、ほかの担当にふくまれる所、通っただけの所は書かない */
const LET=/^(.+?)([A-E]|東|西)(?:（.*）)?$/,keyOf=t=>C.find(c=>cname(c)===t||c.key===t)?.key||Object.keys(OFFMAP).find(k=>OFFMAP[k]===t)||t;
function nipName(k){ // {n:名前,b:まとめるときの名前,l:A〜Eか東西,own:まとめた名前そのもの}
  const p=(plus?.s||[]).find(s=>s.c.includes(k));if(p)return{n:p.n,b:p.n,own:true};
  const n=own(OFFMAP,k)?OFFMAP[k]:short(kname(k)).replace(/レーン$/,''),m=LET.exec(n);if(m&&PLACE.includes(m[1]))return{n:m[1]+m[2],b:m[1],l:m[2]};
  const b=PLACE.find(p=>n.startsWith(p))||n;return{n,b,own:n===b};
}
const letters=b=>uniq(C.filter(c=>c.when==='day'||c.when==='all').map(c=>nipName(c.key)).filter(x=>x.b===b).map(x=>x.l)), // その呼び名の、毎日踏む分。ぜんぶ選んであれば、呼び名だけにする
  under=(c,K)=>{const L=c.early||c.mate;if(L)return L.some(k=>K.includes(k));if(c.goes&&K.some(k=>k!==c.key&&c.goes(k)))return true;const h=/^(.+)の担当$/.exec(c.by||'')?.[1].split('、');return!!h&&K.some(k=>k!==c.key&&h.some(n=>n===short(kname(k))||n===nipName(k).b))};
function nipGroups(K){ // [{n:日報に書く名前,k:[コース]}]
  const G=new Map();for(const k of uniq(K)){const c=C.find(c=>c.key===k),x=nipName(k);if(c&&under(c,K)&&!(lax(c)&&PLACE.includes(x.n)))continue;G.has(x.b)||G.set(x.b,[]);G.get(x.b).push({...x,k})}
  return[...G].map(([b,L])=>{const S=uniq(L.map(x=>x.l)).sort(),D=letters(b);return{n:L.some(x=>x.own)?b:L.every(x=>x.l)?D.length&&D.every(l=>S.includes(l))?b:b+S.join('・'):L.length>1?b:L[0].n,k:L.map(x=>x.k)}});
}
const dutyOf=s=>(s.tasks||[]).filter(t=>t.type==='course'&&!t.w).map(t=>({...t,c:t.c||(s.duty||[]).find(k=>kname(k)===t.title)||keyOf(t.title)})); // 前の版の記録には、コースの名前だけが入っている
const isW=r=>!!r&&!offDay(r)&&placeParts(r.t).some(q=>WINCH.test(q.w)),winchDay=s=>{const p=!s.demo&&planOf(s);return!!p&&!offAt(p,mine(p))&&isW(mine(p))}; // ウインチの班の日は、担当を配車表から決められない。踏んだコースで埋めずに空けておき、本人に選んでもらう
function dutyText(s,c){ // c:車両。1回の出動で乗り換えた日は、その担当を踏んだ車両に書く
  const T=dutyOf(s),L=pairs([s]).map(x=>x.c),G=nipGroups(T.map(t=>t.c)),on=(q,g)=>(q.crs||[]).some(n=>g.k.includes(keyOf(n)));
  if(!G.length&&winchDay(s))return'';if(!G.length)return nipGroups((c.crs??[...s.grp||[],...s.done,...s.most||[],...s.doing,...s.pass||[]].map(t=>t.replace(/（\d+%）$/,''))).map(keyOf)).map(g=>g.n).join('、'); // 担当を選んでいない日は、踏んだコース
  return G.filter(g=>L.length<2||(L.some(q=>on(q,g))?on(c,g):c===L[0])).map(g=>g.n).join('、');
}
const NOCAR={name:'',eng:[],idles:[],fuel:[],maint:[],m0:null,m1:null};
const sameDay=s=>s.demo?[s]:[...hist.filter(h=>h.id!==s.id&&new Date(h.start).toDateString()===new Date(s.start).toDateString()),s].sort((a,b)=>a.start-b.start);
function pairs(R){ // 記録と車両の組。用紙は車両ごとに書く
  const A=R.flatMap(s=>{const L=(s.cars||[]).filter(rode(s));return(L.length?L:[NOCAR]).map(c=>({s,c}))}),B=A.filter(x=>!(x.c.side??sideOf(carOf(x.c))));return B.length?B:A;
}
function workOf(s,c){ // 直していなければ、作業の時刻と担当コースを1行にまとめる
  const W=perOf(s,c).work;if(W)return W;if(s.man)return[{a:'',b:'',t:''}];const L=pairs([s]).map(x=>x.c),i=L.indexOf(c),a=i>0?c.idles.find(q=>q.k==='start')?.to??c.eng[0].on:s.ws??s.start,b=i<L.length-1&&c.eng.at(-1)?.off||(s.we??s.end);
  return[{a:hhmm(a),b:hhmm(b),t:dutyText(s,c)}];
}
function chkOf(s,c){ // 日常点検。アプリで記録したグリスアップとオイル交換は、はじめから入れておく
  const K=perOf(s,c).chk||{},was=k=>c.maint?.find(e=>e.k===k),pre=(k,t)=>was(k)?{ok:true,w:`${t}（${h1(was(k).h)} h）`}:{};
  return NP.CHK.map((_,i)=>({...(i===0?pre('o','オイル交換'):i===7?pre('g','グリスアップ'):{}),...K[i]}));
}
const lackF=f=>[!(f.wx?.length||f.wo)&&'天気',!(f.in&&f.out)&&'勤務時間',!(f.name||me())&&'氏名'].filter(Boolean);
function lack(s){ // 用紙でまだ空いている所
  const o=lackF(s.f||{});for(const{c}of pairs([s])){if(stands().length&&(c.fuel||[]).some(f=>!f.p))o.push('給油したスタンド');if(!c.name)o.push('車両');if(!(live(s)&&!c.eng.at(-1)?.off)&&(c.m0==null||c.m1==null||c.rd))o.push('アワメーター');if(!workOf(s,c).some(w=>w.t))o.push('作業内容')}return uniq(o);
}
function groups(R){ // 同じ日に同じ車両で2回出たら、第1出動と第2出動として1枚にまとめる
  const G=[];for(const x of pairs(R)){const g=G.findLast(g=>g[0].c.name===x.c.name);if(g&&g.length<2)g.push(x);else G.push([x])}return G;
}
const pagesOf=R=>groups(R).map(L=>pageOf(L,R));
function pageOf(L,R){ // 用紙1枚に書く内容　R:同じ日の記録すべて
  const side=uniq(R.flatMap(s=>(s.cars||[]).filter(rode(s)).map(c=>c.side??sideOf(carOf(c))))),s=L[0].s,d=new Date(s.start),F=L.map(x=>x.s.f||{}),P=L.map(x=>perOf(x.s,x.c)),c=L[0].c,st=(L.findLast(x=>x.s.stands?.length)?.s.stands||stands()).slice(0,NP.COLS),fu=L.flatMap(x=>x.c.fuel||[]),W=L.flatMap(x=>workOf(x.s,x.c)),K=L.map(x=>chkOf(x.s,x.c)),all=(i,k)=>uniq(K.map(q=>q[i][k])).join('、');
  return{demo:!!s.demo,y:String(d.getFullYear()).slice(2),m:d.getMonth()+1,d:d.getDate(),w:'日月火水木金土'[d.getDay()],wx:uniq(F.flatMap(f=>f.wx||[])),wo:uniq(F.map(f=>f.wo)).join('、'),
    duty:F.map(f=>[f.in,f.out]),name:F.map(f=>f.name).find(Boolean)||me(),oth:uniq([...side,...F.flatMap(f=>f.oth||[])]),
    kind:P.map(p=>p.kind).find(k=>k!=null)??c.kind??kindOf(carOf(c)),pre:P.map(p=>p.pre).find(k=>k!=null)??c.pre??preOf(carOf(c)),no:c.name.replace(/号車$/,''),
    st:st.map(q=>{const E=fu.filter(f=>f.p===q.n),a=r1(E.reduce((m,f)=>m+(f.a||0),0));return{...q,l:E.filter(f=>f.l).map(f=>f.l),sum:litres(E),a}}),none:!fu.length,
    hm:L.map(x=>({a:x.c.rd?null:x.c.m0,b:x.c.m1})),wm:P.map(p=>({a:p.w0,b:p.w1})),work:W.slice(0,NP.ROWS),
    note:[...uniq(L.map(x=>x.s.memo?.trim())),...W.slice(NP.ROWS).map(w=>`${noz(w.a)}〜${noz(w.b)} ${w.t}`),...fu.filter(f=>!st.some(q=>q.n===f.p)).map(f=>`給油 ${f.p?f.p+' ':''}${fText(f)}`)].join('\n'),
    chk:NP.CHK.map((_,i)=>({ok:K.some(q=>q[i].ok),p:all(i,'p'),q:all(i,'q'),w:all(i,'w')})),rec:uniq(P.map(p=>p.rec?.trim())).join('\n')};
}
let pics=[],pno=0; // 表示中の用紙の画像／描いている間に別の画面へ移ったかを見分ける番号
async function openReport(s,old){ // old:「記録」から開いたとき。削除もできる
  const t=report(s),R=sameDay(s),miss=lack(s),my=++pno,M=R.filter(x=>!x.man),mb=f=>M.filter(x=>f===(!x.mend&&x.trav>1e3&&x.trav>x.dist)).map(x=>mendBtn(x,R.indexOf(x),M.length>1?`（${hm(x.start)}〜）`:'')).join('');let file=null,sure=false; // mb(true):圧雪の押し忘れらしい記録。上に出す
  sheet(s.demo?'日報（見本）':'日報',`${miss.length?`<p class="lack">まだ空いている所　<b>${miss.join('、')}</b></p>`:''}${mb(true)}<div class="paper" id="paper" data-a="zoom"><p>用紙を描いています</p></div>
  <p>${live(s)?'作業の途中の日報です。':'「記録」に残してあるので、あとからでも直せて、印刷できます。'}用紙を押すと大きくなります。<span class="nite">夜の表示なので暗くしています。印刷は白い紙に黒です。</span></p>${mb(false)}
  <details class="more"><summary>文章の日報</summary><pre id="rtext">${esc(t)}</pre><div class="two"><button data-a="copy">文章をコピー</button>${navigator.share&&!framed?'<button data-a="share">文章を送る</button>':''}</div></details>${old?'<button class="danger wide" data-a="del">この記録を削除</button>':''}
  <div class="trio stick"><button data-a="home">${backTo().replace('に','に<wbr>')}</button><button data-a="edit">${miss.length?'書き足す':'書き直す'}</button><button class="pri" data-a="out" disabled>印刷・保存</button></div>`,{});
  act=async(a,_,b,e)=>{if(a==='home'){goBack();return}
    if(a==='edit')editReport(s,old);if(a==='mend'){const x=R[_];openMend(live(x)?null:x,()=>openReport(live(s)?summary():s,old))}
    if(a==='zoom'&&file)zoomAt(b,e);
    if(a==='out'&&await giveFile(file,()=>openReport(s,old))){markOut(groups(R));if(AND){openReport(s,old);toast('印刷・保存済みにしました')}}
    if(a==='copy'){try{await navigator.clipboard.writeText(t);toast('日報をコピーしました')}catch(e){const r=document.createRange();r.selectNodeContents($('rtext'));getSelection().removeAllRanges();getSelection().addRange(r);toast('文章を選択しました。コピーしてください')}}
    if(a==='share')navigator.share({text:t}).catch(()=>{});
    if(a==='del'){if(!sure){sure=true;b.textContent=s.man?'もう一度押すと消えます':'もう一度押すと、走行データも消えます';return}if(!shift?.demo){for(const k of(await db.chunks(s.id))||[])db.delChunk(k.id);if(!s.man)for(const k of['alt-','dif-'])db.set(k+s.id,null)}hist=hist.filter(h=>h!==s);saveKV('hist',hist);if(set.ov?.id===s.id)overlay(null);past=null;layout();if(shift&&veh)setFollow(true);else whole();tab='log';menu()}
  };
  await new Promise(r=>setTimeout(r,40)); // 先に画面を出してから描く
  const B=[];for(const d of pagesOf(R)){B.push(await NP.render(d,true));if(my!==pno||!$('paper'))return}
  file=new File([NP.pdf(B)],`圧雪車日報_${ymd(s.start)}.pdf`,{type:'application/pdf'});
  pics.forEach(u=>URL.revokeObjectURL(u));pics=B.map(b=>URL.createObjectURL(b.see));$('paper').innerHTML=pics.map((u,i)=>`<img src="${u}" alt="日報の用紙${B.length>1?` ${i+1}枚目`:''}">`).join('');$('sbody').querySelector('[data-a=out]').disabled=false;
}
function zoomAt(b,e){ // 押した所が真ん中に来るように、紙の大きさを切り替える
  const r=b.getBoundingClientRect(),x=(e.clientX-r.left+b.scrollLeft)/b.scrollWidth,y=(e.clientY-r.top)/r.height;b.classList.toggle('big');b.scrollLeft=x*b.scrollWidth-b.clientWidth/2;const B=$('sbody');B.scrollTop+=b.getBoundingClientRect().top+y*b.offsetHeight-e.clientY;
}
/* Androidの共有の画面には、端末への保存が出ないことがあるので、先に選んでもらう。Chromeは .json の共有を断るので、送るときだけ中身が同じ .txt にする（読む側は中身で見分ける） */
function wayOut(f,back){
  const pdf=/\.pdf$/.test(f.name),T=/\.json$/.test(f.name)?new File([f],f.name.replace(/json$/,'txt'),{type:'text/plain'}):f,can=navigator.canShare?.({files:[T]});
  return new Promise(ok=>{sheet('保存・送る',`<p>${esc(f.name)}（${bytes(f.size)}）</p><button class="wide" data-a="s">スマホに保存する<small>「ダウンロード」に入ります${pdf?'。開くと、メニューから印刷できます':''}</small></button>${can?`<button class="wide" data-a="g">送る<small>LINE、メール、ドライブ${pdf?'、プリンターのアプリ':''}などを選びます</small></button>`:''}<button class="link wide" data-a="b">戻る</button>`,{short:true});
    act=async a=>{if(a==='b'){ok(false);back();return}if(a==='s')saveFile(f);if(a==='g')try{await navigator.share({files:[T]})}catch(e){if(e.name==='AbortError')return;saveFile(f)}ok(true)}});
}
async function giveFile(f,back){ // 共有の画面を出す。印刷、「ファイル」への保存、送信はそこから選べる。やめたときは false　back:Androidで、選ぶ画面から戻る所
  if(framed){toast('印刷と保存は、公開ページで開いたときに使えます');return false}
  if(AND)return wayOut(f,back);
  if(navigator.canShare?.({files:[f]}))try{await navigator.share({files:[f]});return true}catch(e){if(e.name!=='NotAllowedError')return false}
  saveFile(f);return true;
}
function markOut(G,at=Date.now()){ // 印刷や保存をした用紙に印をつける
  if(shift?.demo)return;for(const{s,c}of G.flat())if(hist.includes(s)){const p=((s.f??={}).per??={})[c.v||c.name||'-']??={};if(at)p.out=at;else delete p.out}saveKV('hist',hist);
}
function saveFile(f){const u=URL.createObjectURL(f),l=document.createElement('a');l.href=u;l.download=f.name;l.click();setTimeout(()=>URL.revokeObjectURL(u),6e4)}
/* 手入力の日報。GPSの記録がなくても、用紙の項目を入れるだけで作れる */
// man:手入力の印　day:日付。運転した車両は1台で、エンジンの始動と停止は持たない
const ymd=t=>{const d=new Date(t);return`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`},onDay=(d,t)=>new Date(`${d}T${t||'00:00'}:00`).getTime();
const manCar=(m,o={})=>({v:m?.id,name:m?.name||'',kind:kindOf(m),pre:preOf(m),side:sideOf(m),ww:!!m?.ww,crs:[],eng:[],idles:[],run:0,m0:null,m1:null,fuel:[],maint:[],due:[],...o});
const manual=(d,m)=>{const s={id:'m'+Date.now(),man:true,day:d,cars:[manCar(m)],dist:0,trav:0,area:0,done:[],doing:[],memo:'',f:{name:me()},stands:standList(),cov:{},duty:[],tasks:[],pins:[]};clockIn(s);manTime(s);return s};
function manTime(s){ // 書いた時刻から、同じ日の中での順番を決める
  const W=(perOf(s,s.cars[0]).work||[]).filter(w=>w.a||w.b),a=W[0]?.a||s.f?.in,b=W.at(-1)?.b||s.f?.out||a;
  s.start=s.ws=a?onDay(s.day,a):Math.max(onDay(s.day)-1e3,...hist.filter(h=>h!==s&&ymd(h.start)===s.day&&(!h.man||h.id<s.id)).map(h=>h.start))+1e3; // 時刻がないうちは、書いた順
  s.end=s.we=Math.max(s.start,onDay(s.day,b)+(a&&b&&b<a?864e5:0));
}
function manualSheet(){ // 入口。書きかけがあれば、続きも選べる
  const L=hist.filter(h=>h.man&&lack(h).length).slice(0,3),go=()=>editReport(manual(ymd(Date.now()),car(home)),true);if(!L.length){go();return}
  sheet('日報の手入力',`<button class="pri wide" data-a="new">新しく書く</button><h3>書きかけの日報</h3><ul class="list">${L.map(h=>`<li><button class="row" data-a="e" data-v="${hist.indexOf(h)}"><span>${day(h.start)}　${esc(h.cars[0].name)}<br><small>空いている所　${lack(h).join('、')}</small></span><small>続きを書く</small></button></li>`).join('')}</ul>`,{short:true});
  act=(a,v)=>a==='new'?go():editReport(hist[v],true);
}
$('sman').onclick=()=>manualSheet();
const others=(s,c)=>hist.filter(h=>h!==s&&ymd(h.start)===s.day&&(h.cars||[]).filter(rode(h)).some(x=>x.name===c.name));
function manHead(s,c){ // 日付と車両
  const F=carOrder().filter(m=>m.name),own=!F.some(m=>m.id===c.v),O=c.name&&!hist.includes(s)?others(s,c):[];
  return`<div class="mhead"><label>日付<input type="date" id="mday" value="${s.day}" max="${ymd(Date.now()+864e5)}"></label>${F.length?`<label>車両<select id="mcar">${F.map(m=>`<option value="${m.id}"${m.id===c.v?' selected':''}>${esc(m.name)}</option>`).join('')}<option value=""${own?' selected':''}>番号を入れる</option></select></label>`:''}</div>${own?`<label for="mno">車両番号</label><input type="text" id="mno" maxlength="20" autocomplete="off" value="${esc(c.name)}" placeholder="例：5号車">`:''}
  ${O.length?`<p class="lack">この日の${esc(c.name)}の日報は、もうあります。続けて書くと、同じ用紙の2回目の出動になります。</p><button class="wide" data-a="dup" data-v="${hist.indexOf(O[0])}">今ある日報を直す</button>`:''}`;
}
function manBind(s,c,again){
  const kept=()=>hist.includes(s)?keepRec(s):manTime(s); // 日付と車両を選んだだけでは、まだ記録に残さない
  const swap=n=>{const p=s.f.per?.[c.v||c.name||'-']||{},x={...n,fuel:c.fuel,m0:c.m0,m1:c.m1};delete p.kind;delete p.pre;s.f.per={[x.v||x.name||'-']:p};s.cars=[x];kept();again()};
  const on=(id,f)=>{const e=$(id);if(e)e.onchange=()=>{if(id==='mday'&&!e.value)return;e.onchange=null;f(e.value)}}; // 画面を作り直すので、同じ欄からは一度だけ受け取る
  on('mday',v=>{s.day=v;clockIn(s);kept();again()});on('mcar',v=>swap(manCar(fleet.find(m=>m.id===v))));
  on('mno',v=>{const n=carNo(v),m=n&&fleet.find(m=>m.name===n);swap(m?manCar(m):manCar(null,{name:n}))});
}
function lastHour(s,c){ // この日報より前の、いちばん新しい終業時のアワメーター
  const m=carOf(c),L=hist.filter(h=>h!==s&&h.start<=s.start).flatMap(h=>(h.cars||[]).filter(x=>c.name&&x.name===c.name&&x.m1!=null).map(x=>({h:x.m1,t:h.end})));
  if(m?.h!=null&&!legs(m.id).length&&ymd(readAt(m))<=s.day)L.push({h:m.h,t:readAt(m)});return L.reduce((a,b)=>!a||b.t>a.t||b.t===a.t&&b.h>a.h?b:a,null);
}
function manMeter(s){ // 終業時の値が車両の記録より新しければ、整備の時期の計算にも使う
  const c=s.cars[0],m=carOf(c);if(!m||shift||c.m1==null)return;const mine=c.put!=null&&m.h===c.put,t=Math.min(s.end,Date.now());
  if(mine||m.h==null||(c.m1>=m.h&&ymd(readAt(m))<=s.day)){m.h=c.put=c.m1;m.at=m.rd=Math.max(t,mine?0:m.h==null?0:Math.min(readAt(m),Date.now()));saveMach();saveKV('hist',hist)}
}
function twice(s,c){const m=carOf(c),n=manual(s.day,m);if(!m)n.cars=[manCar(null,{name:c.name})];n.f.name=s.f.name;if(c.m1!=null)n.cars[0].m0=c.m1;keepRec(n);editReport(n,true)}
function pickCourses(t,done,back){ // 作業内容に書くコースを選ぶ。一覧にない言葉は、そのまま残す
  const X=dirs(C.filter(c=>c.when!=='other'&&(cstat(c)!==3||lax(c)))).map(g=>({...g,L:g.L.map(c=>nipName(c.key))})),A=X.flatMap(g=>g.L),full=x=>x.own||x.l||/ファミリー$/.test(x.n),one=new Set(A.filter(x=>x.own).map(x=>x.b)),has=new Set(A.filter(full).map(x=>x.b)),seen=new Set(); // 間の道、カベ、連絡などの細かい名前は並べず、呼び名だけにする
  const G=X.map(g=>({...g,L:g.L.map(x=>full(x)?x.l&&one.has(x.b)?null:x:has.has(x.b)?null:{n:x.b,b:x.b,own:true}).filter(x=>x&&!seen.has(x.n)&&seen.add(x.n))})).filter(g=>g.L.length),I=new Map(G.flatMap(g=>g.L).map(x=>[x.n,x])),N=[...I.keys()];
  const open=x=>{if(I.has(x))return[x];const m=/^(.+?)([A-E東西](?:・[A-E東西])*)$/.exec(x),L=(m?m[2].split('・').map(l=>m[1]+l):letters(x).map(l=>x+l));return L.length&&L.every(n=>I.has(n))?L:[x]},on=new Set(t.split(/[、,]\s*/).map(x=>x.trim()).filter(Boolean).flatMap(open)); // open:「やまびこD・E」はDとEに、「小毛無」はAとBに分ける
  const join=()=>{const M=new Map();for(const n of on){const x=I.get(n),b=x?.l?x.b:n;M.has(b)||M.set(b,[]);if(x?.l)M.get(b).push(x.l)}return[...M].map(([b,L])=>{const D=letters(b);return!L.length||D.length&&D.every(l=>L.includes(l))?b:b+L.sort().join('・')}).join('、')};
  sheet('作業内容のコース',`<ul class="list pick dl">${G.map(g=>dirHead(g)+g.L.map(x=>`<li><button class="row" role="checkbox" aria-checked="${on.has(x.n)}" data-a="t" data-v="${N.indexOf(x.n)}"><span>${esc(x.n)}</span>${CHK}</button></li>`).join('')).join('')}</ul><div class="two stick"><button data-a="no">やめる</button><button class="pri" data-a="ok">決める</button></div>`,{});
  act=(a,v,b)=>{if(a==='t'){if(!on.delete(N[v]))on.add(N[v]);b.setAttribute('aria-checked',on.has(N[v]))}if(a==='no')back();if(a==='ok')done(join())};
}
function manText(s){ // 文章の日報
  const f=s.f||{},c=s.cars[0],P=perOf(s,c),F=c.fuel||[],K=chkOf(s,c),n=K.filter(k=>k.ok).length,L=[`圧雪日報 ${day(s.start)}`];
  if(f.wx?.length||f.wo)L.push(`天気 ${[...f.wx||[],f.wo].filter(Boolean).join('、')}`);if(f.in||f.out)L.push(`勤務 ${noz(f.in)||'未入力'} 出勤、${noz(f.out)||'未入力'} 退勤`);if(f.name)L.push(`氏名 ${f.name}`);
  if(c.name)L.push(`車両 ${c.name}`);if(f.oth?.length)L.push(`ほかに運転した車両 ${f.oth.join('、')}`);
  L.push(`アワメーター ${c.m0==null?'始業時は未入力':h1(c.m0)} → ${c.m1==null?'終業時は未入力':h1(c.m1)+' h'}${c.m0!=null&&c.m1!=null?`（${h1(c.m1-c.m0)} h）`:''}`,`給油量 ${F.length?F.map(x=>`${x.p?x.p+' ':''}${fText(x)}`).join('、'):'なし'}`);
  const W=workOf(s,c).filter(w=>w.a||w.b||w.t);if(W.length)L.push('','作業内容',...W.map(w=>`・${w.a||w.b?`${noz(w.a)}〜${noz(w.b)}　`:''}${w.t}`));
  if(n)L.push('',`日常点検 ${n}項目を確認`);L.push(...K.flatMap((k,i)=>k.p||k.q||k.w?[`・${NP.CHK[i]}　${[k.p,k.q,k.w].filter(Boolean).join('　')}`]:[]));if(P.rec?.trim())L.push(`点検整備記録：${P.rec.trim()}`);if(s.memo?.trim())L.push('',`備考：${s.memo.trim()}`);
  return L.join('\n');
}
/* まとめて印刷。日と車両ごとの用紙から選んで、1つのPDFにする */
function bulkSheet(){
  const D=new Map();for(const h of hist){const k=ymd(h.start);D.has(k)||D.set(k,[]);D.get(k).push(h)}
  const A=[...D.values()].flatMap(R=>{R.sort((a,b)=>a.start-b.start);return groups(R).map(L=>({R,L}))}),out=x=>x.L.every(({s,c})=>perOf(s,c).out),on=new Set(A.filter(x=>!out(x))),mon=x=>ymd(x.L[0].s.start).slice(0,7);
  const Q=[['まだの分',x=>!out(x)],...uniq(A.map(mon)).slice(0,6).map(m=>[`${+m.slice(5)}月`,x=>mon(x)===m]),['すべて',()=>true],['外す',()=>false]].map(([n,f])=>({n,L:A.filter(f)})).filter(q=>q.L.length||q.n==='外す');
  let file=null;
  const row=(x,i)=>{const{s,c}=x.L[0],q=uniq(x.L.flatMap(y=>lack(y.s)));return`<li><button class="row" role="checkbox" aria-checked="${on.has(x)}" data-a="t" data-v="${i}"><span>${md(s.start)}　${esc(c.name||'車両の番号なし')}<br><small class="sub">${[x.L.map(y=>y.s.man?'手入力':`${hm(y.s.start)}〜${hm(y.s.end)}`).join('、'),out(x)?'印刷・保存済み':'',q.length?`<b class="lv2">空いている所　${q.join('、')}</b>`:''].filter(Boolean).map(t=>`<i>${t}</i>`).join('')}</small></span><i><svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg></i></button></li>`};
  sheet('まとめて印刷',`<div class="chips">${Q.map((q,i)=>`<button data-a="q" data-v="${i}">${q.n}${q.L.length?` ${q.L.length}`:''}</button>`).join('')}</div><ul class="list pick">${A.map(row).join('')}</ul><div class="stick"><p id="binfo" role="status"></p><button class="pri wide" data-a="go"></button></div>`,{});
  const B=$('sbody').querySelector('[data-a=go]'),I=$('binfo'),see=()=>{pno++;file=null;for(const b of $('sbody').querySelectorAll('[data-a=t]'))b.setAttribute('aria-checked',on.has(A[b.dataset.v]));B.disabled=!on.size;B.textContent=on.size?`${on.size}枚を1つのPDFにする`:'日報を選んでください';I.textContent='古い日から順に並べます。'};see();
  act=async(a,v,b)=>{
    if(a==='t'){const x=A[v];if(!on.delete(x))on.add(x);see()}if(a==='q'){on.clear();for(const x of Q[v].L)on.add(x);see()}
    if(a!=='go')return;
    if(file){const L=[...on];if(await giveFile(file,bulkSheet)){markOut(L.flatMap(x=>x.L));bulkSheet();if(!shift?.demo)toast(`${L.length}枚を印刷・保存済みにしました`,()=>{markOut(L.flatMap(x=>x.L),0);if($('binfo'))bulkSheet()})}return}
    const L=A.filter(x=>on.has(x)).sort((x,y)=>x.R[0].start-y.R[0].start),P=[],my=++pno;B.disabled=true; // 並べ替えは日ごと。同じ日の中の順番は変えない
    for(const x of L){B.textContent=`${P.length+1} / ${L.length} 枚目を描いています`;await new Promise(r=>setTimeout(r,20));P.push(await NP.render(pageOf(x.L,x.R)));if(my!==pno||!$('binfo'))return}
    const d=[L[0],L.at(-1)].map(x=>ymd(x.R[0].start));file=new File([NP.pdf(P)],`圧雪車日報_${uniq(d).join('_')}_${L.length}枚.pdf`,{type:'application/pdf'});
    I.textContent=`${L.length}枚のPDFができました（${bytes(file.size)}）。`;B.textContent='印刷・保存';B.disabled=false;
  };
}
let nck=-1; // 開いている点検の項目
function editReport(s,old){const T=pairs(sameDay(s)),k=x=>x.s.id===s.id;nck=-1;nipForm(T,Math.max(0,live(s)?T.findLastIndex(k):T.findIndex(k)),old)}
function nipForm(T,i,old,keep){ // 用紙に書く内容を入れる。並びは用紙と同じ　T:同じ日の記録と車両の組　i:いま直している組
  const{s,c}=T[i],f=s.f??={},P=(f.per??={})[c.v||c.name||'-']??={},m=carOf(c),L=live(s),save=()=>keepRec(s),again=(keep=true)=>{const N=pairs(sameDay(L?summary():s)),k=N.findIndex(x=>x.s.id===s.id&&(s.man||x.c.name===c.name));nipForm(N,k<0?Math.min(i,N.length-1):k,old,keep)};
  const prev=hist.find(h=>h!==s&&h.f?.in&&h.f?.out),kind=P.kind??c.kind??kindOf(m),pre=P.pre??c.pre??preOf(m),W=workOf(s,c),K=chkOf(s,c),F=L?fuelOf(c.v):c.fuel||[],memo=L?shift.memo:s.memo||'',rq=(s.tasks||[]).filter(t=>t.type==='req'&&t.done).map(t=>`要請 ${t.title}${t.from?`（${t.from}）`:''}`).filter(t=>!memo.includes(t));
  if(L&&c.ww&&P.w0===undefined&&m?.wh!=null)P.w0=m.wh;
  const opts=(a,A,on)=>`<div class="opts">${A.map((t,k)=>`<button data-a="${a}" data-v="${k}" aria-pressed="${!!on(t)}">${a==='wx'?WPIC(WXJ[t]):''}${t}</button>`).join('')}</div>`,tm=(id,l,v)=>`<label>${l}<input type="time" id="${id}" value="${v||''}"></label>`,nu=(id,l,v)=>`<label>${l}<input type="text" inputmode="decimal" autocomplete="off" id="${id}" maxlength="9" value="${v==null?'':v.toFixed(1)}"></label>`,tx=(id,l,v,n,o='')=>`<label for="${id}">${l}</label><input type="text" id="${id}" maxlength="${n}" autocomplete="off" value="${esc(v||'')}" ${o}>`;
  const M=s.man?manHead(s,c):'',last=s.man&&c.m0==null&&lastHour(s,c);
  sheet(s.man?'日報の手入力':'日報の記入',`${L?'<p>入れた内容は、そのつど残ります。途中で閉じても消えません。</p>':''}${T.length>1&&(!s.man||hist.includes(s))?`<div class="chips">${T.map((x,k)=>`<button data-a="t" data-v="${k}" aria-pressed="${k===i}">${x.s.man&&!workOf(x.s,x.c)[0].a?`${k+1}回目`:hm(x.s.start)+'〜'}　${esc(x.c.name||'車両')}</button>`).join('')}</div>`:''}${M}
  <h3>天気</h3>${opts('wx',NP.WX,t=>f.wx?.includes(t))}<input type="text" id="nwo" maxlength="10" autocomplete="off" value="${esc(f.wo||'')}" placeholder="ほかに書くこと（例：強風）" aria-label="天気のほかに書くこと">
  <h3>勤務時間</h3><div class="times">${tm('nin','出勤',f.in)}${tm('nout','退勤',f.out)}</div>${f.in&&f.in===f.ai?'<p id="nai">出勤は、配車表の時刻です。違うときは直してください。</p>':''}${prev&&!(f.in&&f.out)?`<button class="wide" data-a="same">前回と同じ　${noz(prev.f.in)}〜${noz(prev.f.out)}</button>`:''}
  ${tx('nna','氏名',f.name||me(),40)}
  <h3>圧雪車以外に運転した車両</h3>${opts('oth',NP.OTH,t=>f.oth?.includes(t))}
  <h3>運転車両${c.name&&!s.man?`　${esc(c.name)}`:''}</h3>${opts('kind',NP.KIND,t=>t===kind)}${tx('npr','「－ 号車」の左に書くもの',pre,8)}
  <h3>給油</h3>${F.length?fuelRows(F,L?shift.fuel:F):'<p>この日の給油の記録はありません。用紙では「無し」に丸をつけます。</p>'}<button class="wide" data-a="fadd">給油を追加</button>
  <h3>アワメーター</h3>${L?`<p>始業時 ${c.m0==null?'未入力':h1(c.m0)+' h'}。終業時の値は、エンジンを止めたあと、終えるときに入れます。</p>`:`<div class="times">${nu('nm0','始業時',c.rd?null:c.m0)}${nu('nm1','終業時',c.m1)}</div>${last?`<button class="wide" data-a="last">始業時に、前回の ${h1(last.h)} h（${sd(last.t)}）を入れる</button>`:''}`}
  ${c.ww||P.w0!=null||P.w1!=null?`<h3>ウインチのアワメーター</h3><div class="times">${nu('nw0','始業時',P.w0)}${nu('nw1','終業時',P.w1)}</div>`:''}<p id="minfo"></p>
  <h3>作業内容</h3>${W.map((w,k)=>`<div class="work"><div class="times">${tm('wa'+k,'開始',w.a)}${tm('wb'+k,'終了',w.b)}</div><input type="text" id="wt${k}" maxlength="120" autocomplete="off" value="${esc(w.t)}" aria-label="${k+1}行目の作業内容" placeholder="例：コースの名前"><div class="two"><button data-a="wc" data-v="${k}">コースから選ぶ</button>${W.length>1?`<button class="link" data-a="wdel" data-v="${k}">この行を消す</button>`:''}</div></div>`).join('')}${W.length<NP.ROWS?'<button class="wide" data-a="wadd">行を足す</button>':''}
  <label for="nme">作業内容備考</label><textarea id="nme" maxlength="1000" placeholder="雪質、積雪、申し送りなど">${esc(memo)}</textarea>${rq.length?`<button class="wide" data-a="req">終えた要請 ${rq.length}件を書き足す</button>`:''}
  <h3>日常点検</h3><button class="wide" data-a="call">${K.every(k=>k.ok)?'確認の印をすべて外す':'すべて確認した'}</button><ul class="list">${NP.CHK.map((n,k)=>{const q=K[k],d=[q.p,q.q,q.w].filter(Boolean).join('　');return`<li><div class="task"><button class="chk" data-a="ck" data-v="${k}" role="checkbox" aria-checked="${!!q.ok}" aria-label="${n}を確認した"><svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg></button><button class="row" data-a="cd" data-v="${k}" aria-expanded="${nck===k}"><span>${n}${d?`<br><small>${esc(d)}</small>`:''}</span><small>${nck===k?'閉じる':'記入'}</small></button></div>${nck===k?`<div class="det">${tx('cp','補充・交換品',q.p,30)}${tx('cq','数量',q.q,12)}${tx('cw','整備内容',q.w,60)}</div>`:''}</li>`}).join('')}</ul>
  <label for="nre">点検整備記録</label><textarea id="nre" maxlength="400">${esc(P.rec||'')}</textarea>
  ${s.man&&hist.includes(s)&&T.filter(x=>x.c.name===c.name).length<2?'<button class="wide" data-a="twice">同じ日の2回目の出動を足す</button>':''}
  <div class="two stick"><button data-a="home">${backTo()}</button><button class="pri" data-a="view">用紙で見る</button></div>`,{keep});if(s.man)manBind(s,c,again);
  const on=(id,fn)=>{const e=$(id);if(e)e.oninput=()=>{fn(e.value);save()}},own=()=>P.work??=structuredClone(W),chk=k=>(P.chk??={})[k]??={},forCar=(k,v)=>{if(m&&!s.demo){m[k]=v;saveFleet()}};
  on('nwo',v=>{f.wo=v.trim()});on('nin',v=>{f.in=v;$('nai')?.remove()});on('nout',v=>{f.out=v});on('nna',v=>{f.name=v.trim()});$('nna').onchange=()=>{const a=me();if(s.demo||!f.name||f.name===a)return;if(a&&kin(f.name)!==kin(a)){toast('この日報の氏名だけを変えました。いつもの氏名は「設定」で変えられます');return}set.me=f.name;pinMe();machHud()}; // 人の日報を書いても、自分の名前と無線番号は変えない
  on('npr',v=>{P.pre=v.trim();forCar('fp',P.pre)});
  on('nme',v=>{if(L)shift.memo=v;s.memo=v});on('nre',v=>{P.rec=v});W.forEach((_,k)=>{on('wa'+k,v=>{own()[k].a=v});on('wb'+k,v=>{own()[k].b=v});on('wt'+k,v=>{own()[k].t=v})});for(const[id,k]of[['cp','p'],['cq','q'],['cw','w']])on(id,v=>{chk(nck)[k]=v});
  const hour=(id,put)=>{const e=$(id);if(e)e.onchange=()=>{const t=e.value.trim(),v=t?num(t):null;if(t&&v==null){sayTo('アワメーターは数字で入れてください。例：3482.5');return}put(v);save();const bad=(a,b)=>a!=null&&b!=null&&b<a;$('minfo').textContent=bad(c.m0,c.m1)||bad(P.w0,P.w1)?'終業時の値が、始業時より小さくなっています。':'';$('minfo').className='err'}};
  hour('nm0',v=>{c.m0=v;delete c.rd});hour('nm1',v=>{if(m&&!s.demo&&v!=null&&c.m1!=null&&m.h===c.m1){m.h=v;saveFleet()}c.m1=v});hour('nw0',v=>{P.w0=v});hour('nw1',v=>{P.w1=v;if(v!=null&&!(s.man&&v<m?.wh))forCar('wh',v)}); // 車両の最後の値がこの記録のものなら、一緒に直す
  const fuel=e=>fuelForm({L:L?shift.fuel:c.fuel??=[],v:c.v,name:c.name,e,near:!!L&&!eng()?.off,t:L?Math.round(inow()):s.man?0:c.eng.at(-1)?.off??s.end,save,edit:fuel,done:again,list:again});
  act=(a,v,b)=>{
    if(a==='home'){if(s.man&&hist.includes(s))manMeter(s);goBack();return}if(a==='t'){nck=-1;nipForm(T,+v,old)}if(a==='view'){if(s.man)manMeter(s);openReport(L?summary():s,old||s.man)}if(a==='wc')pickCourses(W[v].t,t=>{own()[v].t=t;save();again()},()=>again());if(a==='last'){c.m0=last.h;if(c.ww&&P.w0==null&&m?.wh!=null)P.w0=m.wh;save();again()}if(a==='twice')twice(s,c);if(a==='dup')editReport(hist[v],old);
    if(a==='fadd')fuel();if(a==='fe')fuel((L?shift.fuel:c.fuel)[v]);
    if(a==='wx'||a==='oth'){const A=a==='wx'?NP.WX:NP.OTH,q=new Set(f[a]);if(!q.delete(A[v]))q.add(A[v]);f[a]=A.filter(t=>q.has(t));save();b.setAttribute('aria-pressed',q.has(A[v]))}
    if(a==='kind'){const t=NP.KIND[v],x=b.getAttribute('aria-pressed')==='true'?'':t;P.kind=x;forCar('fk',x);save();for(const q of b.parentNode.children)q.setAttribute('aria-pressed',q===b&&!!x)}
    if(a==='same'){f.in=prev.f.in;f.out=prev.f.out}if(a==='wadd')own().push({a:P.work.at(-1)?.b||'',b:'',t:''});if(a==='wdel')own().splice(+v,1);if(a==='req'){const t=[$('nme').value.trim(),...rq].filter(Boolean).join('\n');if(L)shift.memo=t;s.memo=t}
    if(a==='ck')chk(v).ok=!K[v].ok;if(a==='call'){const x=!K.every(k=>k.ok);NP.CHK.forEach((_,k)=>{chk(k).ok=x})}if(a==='cd')nck=nck===+v?-1:+v;
    if(['same','wadd','wdel','req','ck','call','cd'].includes(a)){save();again()}
  };
}
const VER=50; // いま動いている版。公開するときに、sw.js の V と同じ数字になっているかを確かめる
const newer=async()=>{try{const n=Math.max(0,...(await caches.keys()).map(k=>+(/^assetsu-(\d+)$/.exec(k)?.[1]||0)));return n>VER?n:0}catch(e){return 0}}; // もう届いていて、次に開いた時に入れ替わる版
function setTab(keep){
  const sw=(a,v,n)=>`<button class="sw" role="switch" data-a="${a}" aria-checked="${v}" aria-label="${n}"></button>`;
  sheet('設定',`${lockBar()}<h3>画面の明るさ</h3>${lightFields()}<h3>圧雪と警告</h3><div class="fld"><span>圧雪の幅<small>${mach.name?esc(mach.name)+'の':''}ティラーの幅に合わせます</small></span>${stepper('w',gwid().toFixed(1),'m')}</div>
  <div class="fld"><span>危険箇所を知らせる距離</span>${stepper('warn',set.warn,'m')}</div>
  <div class="fld"><span>${TEL}の高さ<small>雪面から、付けてある所までの高さです。高度の記録から引きます</small></span>${stepper('mh',set.mh.toFixed(1),'m')}</div>
  <div class="fld"><span>警告音</span>${sw('sound',set.sound,'警告音')}</div>
  <div class="fld"><span>アイドルのあと、自動で圧雪を開始<small>始業のアイドルの時間が終わると、そのまま圧雪中にします</small></span>${sw('auto',set.auto,'アイドルのあと、自動で圧雪を開始')}</div>
  <div class="fld"><span>作業中は、鍵をかける<small>走っている間は、「設定」と「車両」の＋－やスイッチに触れても変わりません。「変更する」を押すと、変えられます</small></span>${sw('lk',set.lk,'作業中は、鍵をかける')}</div>
  <h3>無線番号</h3><div class="fld"><span>自分の無線番号<small id="swho">${esc(whoText())}</small></span><button data-a="who">${myNo()?'変える':'選ぶ'}</button></div><div class="fld"><span>無線番号の登録<small>${radio.length?`${radio.length}件。直す、追加する、消すときは、ここから開きます`:'番号、名前、班を入れると、無線表になります'}</small></span><button data-a="rad">${radio.length?'直す':'登録'}</button></div>
  <h3>日報</h3><label for="sme">氏名</label><input type="text" id="sme" maxlength="40" autocomplete="off" value="${esc(me())}"><div class="fld"><span>スタンド<small>${stands().length?esc(stands().map(q=>q.n).join('、')):'登録すると、給油のときに選べます'}</small></span><button data-a="st">${stands().length?'直す':'登録'}</button></div>
  ${shift&&!shift.demo?`<div class="fld"><span>画面を消さない</span><strong>${lock&&!lock.released?'有効':'使えません'}</strong></div>`:''}
  <h3>記録の控えと引っ越し</h3><p>日報、走行データ、登録内容を1つのファイルにします。${AND?'スマホを替えるとき':'iPhoneを替えるときや、ホーム画面に入れ直すとき'}に使います。${AND?'Chromeの「閲覧履歴データの削除」で「Cookie とサイトデータ」を消すと、このアプリの記録も消えます。':''}</p>
  <div class="two"><button data-a="out">ファイルに保存</button><button data-a="in">ファイルから読む</button></div>
  <details class="more"><summary>登録内容だけを文章で移す</summary><p>タスク、無線番号、圧雪範囲、夏道、ピン、車両、整備の記録、スタンド、設定が入ります。日報と走行データは入りません。</p><div class="two"><button data-a="exp">コピー</button><button data-a="imp">貼り付け</button></div></details>
  <h3>使う前に</h3><p>${TEL}のGPSには数メートルの誤差があります。隣の列との重なり合わせや、衝突の回避には使えません。ほかのアプリを開いている間は、${TEL}の決まりで位置の記録が止まります。戻ると記録を再開し、途切れた所は前後の位置から推定した線でつなぎます。</p>
  <p>タスク、危険箇所、走行データが、ひとりでにほかの人へ送られることはありません。走った線だけは、「記録」から選んで、ファイルで渡せます。</p>
  <h3>地図のデータ</h3><p>コース、リフト、支柱は © OpenStreetMap contributors（ODbL）、Overture Maps経由。地形は SRTM（Terrain Tiles）。実際のコースと違うことがあります。</p><p>航空写真は、国土地理院「<a href="https://maps.gsi.go.jp/development/ichiran.html#seamlessphoto" target="_blank" rel="noopener">全国最新写真（シームレス）</a>」を加工して作成しました。写真は雪のない時期のもので、今の建物や索道と違うことがあります。</p><p>配車表の写真は、PP-OCRv6（PaddleOCR、Apache License 2.0）と ONNX Runtime（MIT License）で、この${TEL}の中だけで読み取ります。</p><div class="ver"><p><span>バージョン ${VER}</span><span>ノロトワークス</span></p><p id="vnew" role="status" hidden></p></div>`,{tabs:true,keep,lock:true});
  newer().then(n=>{const e=$('vnew');if(n&&e){e.textContent=`新しい版（${n}）が届いています。アプリを閉じて開き直すと、入れ替わります。`;e.hidden=false}});
  $('sme').oninput=e=>{set.me=e.target.value.trim();saveKV('set',set);machHud();$('swho').textContent=whoText()};
  act=async(a,v)=>{
    if(lightAct(a,v)){menu(true);return}if(a==='st'){standSheet();return}if(a==='who'){whoSheet({back:()=>menu()});return}if(a==='rad'){rg=0;rp=null;ropen=false;rq='';tab='redit';menu();return}
    if(a==='imp'){importSheet();return}if(a==='out'){packSheet();return}if(a==='in'){unpackSheet();return}
    if(a==='exp'){const t=JSON.stringify(regist());try{await navigator.clipboard.writeText(t);toast('登録内容をコピーしました')}catch(e){sheet('登録内容',`<p>下の文章をすべて選んでコピーしてください。</p><textarea id="xp" readonly style="min-height:220px">${esc(t)}</textarea>`,{});$('xp').select()}return}
    if(a==='w')setWid(mach,v);
    if(a==='warn')set.warn=clamp(set.warn+10*v,20,300);if(a==='mh')set.mh=clamp(Math.round(set.mh*10+ +v)/10,0,5);
    if(a==='auto')set.auto=!set.auto;if(a==='lk')set.lk=!set.lk;
    if(a==='sound'){set.sound=!set.sound;unlock();if(set.sound)setTimeout(()=>beep(),150)}
    saveKV('set',set);menu(true);hud()};
}
const b64=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)},un64=t=>new Int16Array(Uint8Array.from(atob(t),c=>c.charCodeAt(0)).buffer);
const regist=()=>({app:'assetsu',v:1,set,cp,tasks,radio,areas,pins,days:days.filter(e=>e.u),fleet:{home,cur:mach.id,list:fleet}});
async function packSheet(){ // 日報と走行データも入れて、1つのファイルにする
  const my=++pno;let f=null;
  sheet('ファイルに保存','<p id="pinfo" role="status">記録を集めています。</p><button class="pri wide" data-a="ok" disabled>保存・送る</button><p>'+(AND?'次の画面で、保存するか送るかを選びます。':'保存先は、次に出る画面の「“ファイル”に保存」で選べます。')+'無線表の名前や番号も入るので、ほかの人に渡すときは気をつけてください。'+(snow.L.length||zone||plus?`SnowSatの積雪${zone?'と区切りの線':''}${plus?'、追加データの範囲':''}は、外へ出さないように、入れません。`:'')+(lines.length?'もらった線も入りません。':'')+'</p>',{short:true});
  act=async()=>{if(!f)return;if(framed)toast('保存は、公開ページで開いたときに使えます');else if(await giveFile(f,packSheet)){closeSheet();toast('ファイルを保存しました')}};
  const P=[JSON.stringify({...regist(),v:2,hist:hist.map(({_c,_z,_d,...h})=>h)}).slice(0,-1),',"chunks":['];let n=0;
  for(const h of hist){const L=h.man?[]:h._c||(await db.chunks(h.id))||[];if(my!==pno||!$('pinfo'))return;for(const k of L)P.push((n++?',':'')+JSON.stringify({id:k.id,shift:k.shift,run:k.run,w:k.w,g:k.g,p:k.p,t:k.t,s:k.s,e:k.e}))}
  P.push('],"alt":{');n=0;for(const h of hist.filter(h=>!h.man).slice(0,40)){const a=await db.get('alt-'+h.id);if(my!==pno||!$('pinfo'))return;if(a?.d?.length)P.push(`${n++?',':''}"${h.id}":${JSON.stringify({h:a.h,d:b64(a.d)})}`)} // 高度は、新しい40日分
  P.push('},"gpic":{');n=0;for(const o of GATES){const b=await db.get('gpic-'+o.id);if(my!==pno||!$('pinfo'))return;if(b)P.push(`${n++?',':''}"${o.id}":"${b64(new Uint8Array(b))}"`)} // ゲートの写真
  P.push('}}');f=new File(P,`雪上車の記録_${ymd(Date.now())}.json`,{type:'application/json'});
  $('pinfo').textContent=`日報 ${hist.length}件と、登録内容が入ります（${bytes(f.size)}）。${shift?'今の作業は、終えたあとに入ります。':''}`;$('sbody').querySelector('[data-a=ok]').disabled=false;
}
function unpackSheet(){
  sheet('ファイルから読む',`<p>「ファイルに保存」で作ったファイルを選びます。日報と走行データは、今ある分に足します。登録内容は、ファイルの内容に置き換わります。</p><p>隊でもらった「雪上車の追加データ」も、ここで選べます。</p><input type="file" id="ifile" aria-label="記録のファイル"><p id="minfo" role="status"></p><button class="pri wide" data-a="ok" disabled>読み込む</button>`,{short:true});
  let d=null;const B=$('sbody').querySelector('[data-a=ok]');
  $('ifile').onchange=async e=>{const f=e.target.files[0];d=null;B.disabled=true;if(!f)return;$('minfo').className='';$('minfo').textContent='読んでいます。';const t=await f.text().catch(()=>''),x=(()=>{try{return readAll(t)}catch(e){return null}})();if(!$('ifile'))return;
    if(!x){const w=LINES.parse(t);if(w&&!w.bad){const r=keepLines([w]);openLine(r.L[0]);toast(`「${w.n}」を入れました`,()=>{if(past?.l)closeMap();r.undo()});return}const r=await takePack(t).catch(()=>null);if(r){tab='set';menu();packed(r);return}}
    if(!x){sayTo('雪上車の記録のファイルではありません。別のファイルを選んでください。');return}d=x;const n=x.hist.filter(h=>hist.some(o=>o.id===h.id)).length;
    $('minfo').textContent=`日報 ${x.hist.length}件${n?`（うち ${n}件はこの${TEL}にもあり、そのまま残します）`:''}、無線番号 ${x.reg.radio.length}件、車両 ${x.reg.fleet.list.length}台が入っています。`;B.disabled=false};
  act=async()=>{if(!d)return;const q=d;d=null;B.disabled=true;B.textContent='読み込んでいます';const have=new Set(hist.map(h=>h.id)),H=q.hist.filter(h=>!have.has(h.id)),ids=new Set(H.map(h=>h.id)),K=q.chunks.filter(k=>ids.has(k.shift));
    if(!shift?.demo)for(let i=0;i<K.length;i+=200)await db.putChunks(K.slice(i,i+200));
    if(!shift?.demo)for(const[k,a]of Object.entries(q.alt))if(ids.has(k))await db.set('alt-'+k,a);
    if(!shift?.demo){for(const[k,b]of Object.entries(q.gpic))await db.set('gpic-'+k,b);await gatePics()}
    hist=[...hist,...H].sort((a,b)=>b.start-a.start);saveKV('hist',hist);useReg(q.reg);navigator.storage?.persist?.().catch(()=>{});tab='log';menu();toast(`日報 ${H.length}件と登録内容を読み込みました`)};
}
function readAll(t){ // 日報と走行データの入ったファイル。登録内容と同じく、決まった形のものだけを受け取る
  const reg=readBackup(t);if(!reg)return null;const d=JSON.parse(t),N=v=>typeof v==='number'&&isFinite(v),n=(v,o=0)=>N(v)?v:o,z=v=>N(v)?v:null,S=(v,k=200)=>typeof v==='string'?v.slice(0,k):'',A=v=>Array.isArray(v)?v.filter(o=>o&&typeof o==='object'):[],T=(v,k=60)=>Array.isArray(v)?v.filter(x=>typeof x==='string').map(x=>x.slice(0,k)):[],tm=v=>/^\d{2}:\d{2}$/.test(v)?v:'',opt=(o,k,f)=>k in o?{[k]:f(o[k])}:{};
  const fuel=o=>({l:n(o.l),t:n(o.t),...(o.p?{p:S(o.p,12)}:{}),...(N(o.a)?{a:o.a}:{}),...(o.v?{v:S(o.v,20)}:{})}),
    per=o=>({...opt(o,'kind',v=>S(v,4)),...opt(o,'pre',v=>S(v,8)),...(Array.isArray(o.work)?{work:A(o.work).slice(0,12).map(w=>({a:tm(w.a),b:tm(w.b),t:S(w.t,120)}))}:{}),...(o.chk&&typeof o.chk==='object'?{chk:Object.fromEntries(NP.CHK.flatMap((_,i)=>o.chk[i]?[[i,{...opt(o.chk[i],'ok',v=>!!v),...opt(o.chk[i],'p',v=>S(v,30)),...opt(o.chk[i],'q',v=>S(v,12)),...opt(o.chk[i],'w',v=>S(v,60))}]]:[]))}:{}),...opt(o,'rec',v=>S(v,400)),...opt(o,'w0',z),...opt(o,'w1',z),...(N(o.out)?{out:o.out}:{})}),
    form=o=>({...opt(o,'wx',v=>T(v,4)),...opt(o,'wo',v=>S(v,10)),...opt(o,'in',tm),...opt(o,'out',tm),...opt(o,'name',v=>S(v,40)),...opt(o,'oth',v=>T(v,8)),per:Object.fromEntries(Object.entries(o.per||{}).filter(([k,v])=>k!=='__proto__'&&v&&typeof v==='object').map(([k,v])=>[S(k,20),per(v)]))}),
    carR=o=>({...(o.v?{v:S(o.v,20)}:{}),name:S(o.name,20),...opt(o,'kind',v=>S(v,4)),...opt(o,'pre',v=>S(v,8)),...opt(o,'side',v=>S(v,8)),ww:!!o.ww,...(Array.isArray(o.crs)?{crs:T(o.crs)}:{}),eng:A(o.eng).filter(e=>N(e.on)).map(e=>({on:e.on,...(N(e.off)?{off:e.off}:{}),...(e.v?{v:S(e.v,20)}:{})})),idles:A(o.idles).map(i=>({k:i.k==='end'?'end':'start',t:n(i.t),to:n(i.to),...(i.v?{v:S(i.v,20)}:{})})),run:n(o.run),m0:z(o.m0),m1:z(o.m1),...(N(o.rd)?{rd:o.rd}:{}),...(N(o.put)?{put:o.put}:{}),fuel:A(o.fuel).map(fuel),maint:A(o.maint).filter(e=>own(MK,e.k)&&N(e.h)).map(e=>({k:e.k,h:e.h})),due:T(o.due,80)});
  const H=A(d.hist).filter(o=>typeof o.id==='string'&&/^[sm]\d+$/.test(o.id)&&N(o.start)&&N(o.end)).slice(0,3000).map(o=>({id:o.id,...(o.man&&/^\d{4}-\d{2}-\d{2}$/.test(o.day)?{man:true,day:o.day}:{}),start:o.start,end:o.end,ws:n(o.ws,o.start),we:n(o.we,o.end),...('demo'in o?{demo:false}:{}),...(Array.isArray(o.cars)?{cars:A(o.cars).map(carR)}:{}),dist:n(o.dist),trav:n(o.trav),...(N(o.made)?{made:o.made}:{}),...(N(o.mend)?{mend:o.mend}:{}),area:n(o.area),done:T(o.done),doing:T(o.doing),...opt(o,'most',v=>T(v,80)),...opt(o,'pass',v=>T(v,80)),...opt(o,'grp',v=>T(v,80)),...(Array.isArray(o.look)?{look:o.look.filter(l=>Array.isArray(l)&&typeof l[0]==='string'&&own(LOOK,l[1])&&N(l[2])).slice(0,20).map(l=>[S(l[0],60),l[1],l[2]])}:{}),memo:S(o.memo,1000),...(o.f&&typeof o.f==='object'?{f:form(o.f)}:{}),
    stands:A(o.stands).map(q=>({n:S(q.n,12),p:S(q.p,16),ad:!!q.ad})).filter(q=>q.n),cov:Object.fromEntries(Object.entries(o.cov||{}).filter(([k,v])=>k!=='__proto__'&&N(v))),duty:T(o.duty),
    tasks:A(o.tasks).map(t=>({type:t.type==='req'?'req':'course',title:S(t.title),...(t.c?{c:S(t.c,60)}:{}),...(t.w?{w:1}:{}),from:S(t.from,30),urgent:!!t.urgent,done:z(t.done),pct:z(t.pct),...(t.near?{near:true}:{})})),pins:A(o.pins).filter(p=>own(KINDS,p.k)&&N(p.x)&&N(p.y)).map(p=>({k:p.k,note:S(p.note,40),t:n(p.t),x:p.x,y:p.y}))})).filter(h=>!h.man||h.cars?.length);
  if(!d.set?.ew)for(const h of H)swapEW(h.cov);
  const K=A(d.chunks).filter(k=>typeof k.id==='string'&&typeof k.shift==='string'&&N(k.t)&&N(k.w)&&Array.isArray(k.p)&&k.p.length>3&&k.p.length%2===0&&k.p.every(N)).map(k=>({id:S(k.id,40),shift:S(k.shift,30),run:n(k.run),w:clamp(k.w,1,12),g:k.g===0?0:1,p:k.p,t:k.t,...(Array.isArray(k.s)&&k.s.length===k.p.length/2&&k.s.every(N)?{s:k.s}:{}),...(k.e?{e:1}:{})}));
  const Z={};for(const[k,o]of Object.entries(d.alt&&typeof d.alt==='object'?d.alt:{}))if(/^s\d+$/.test(k)&&typeof o?.d==='string')try{const a=un64(o.d);if(a.length&&a.length%ZN===0)Z[k]={v:1,h:clamp(n(o.h,2),0,60),d:a}}catch(e){}
  const G={};for(const o of GATES){const t=d.gpic?.[o.id];if(typeof t==='string'&&t.length<6e6)try{const u=Uint8Array.from(atob(t),c=>c.charCodeAt(0));if(u[0]===255&&u[1]===216)G[o.id]=u.buffer}catch(e){}}
  return{reg,hist:H,chunks:K,alt:Z,gpic:G};
}
function useReg({days:D,...d}){({set,cp,tasks,radio,areas,pins}=d);if(D){const I=new Set(D.map(e=>e.id)),G=set.dayx||[];days=[...D,...days.filter(e=>!e.u&&!I.has(e.id)&&!G.includes(e.id))];saveDays()}photoHud();if(set.photo)getPhoto();if(shift&&!d.fleet.list.some(m=>m.id===mach.id))d.fleet.list.push(mach);setFleet(d.fleet);for(const[k,v]of Object.entries(d))saveKV(k,v);applyMode();setGates();pinMe();buildC();machHud();hud()}
function readBackup(t){ // 決まった形のものだけを受け取る
  let d;try{d=JSON.parse(t)}catch(e){return null}if(!d||d.app!=='assetsu')return null;
  const N=v=>typeof v==='number'&&isFinite(v),S=(v,n)=>String(v??'').slice(0,n),A=v=>Array.isArray(v)?v.filter(o=>o&&typeof o==='object'):[],O=v=>v&&typeof v==='object'?Object.entries(v).filter(([k,o])=>k!=='__proto__'&&o&&typeof o==='object'):[],time=v=>N(v)?v:Date.now();
  const lim={w:[2,8],cw:[10,100],warn:[20,300],mh:[0,5]},st={...set};for(const k in lim)if(N(d.set?.[k]))st[k]=clamp(d.set[k],...lim[k]);for(const k of['sound','auto','photo','zc'])if(typeof d.set?.[k]==='boolean')st[k]=d.set[k];if(['auto','day','night'].includes(d.set?.mode))st.mode=d.set.mode;if(N(d.set?.lum))st.lum=clamp(Math.round(d.set.lum),1,5);
  if(Array.isArray(d.set?.stands))st.stands=A(d.set.stands).map(o=>({n:S(o.n,12).trim(),p:S(o.p,16),ad:!!o.ad,...(N(o.x)&&N(o.y)?{x:o.x,y:o.y}:{})})).filter((o,i,L)=>o.n&&L.findIndex(x=>x.n===o.n)===i).slice(0,12);if(typeof d.set?.me==='string')st.me=S(d.set.me,40);st.no=S(d.set?.no,16);
  {const G=Object.fromEntries(GATES.map(o=>[o.id,d.set?.gates?.[o.id]]).filter(([,p])=>p&&N(p.x)&&N(p.y)).map(([k,p])=>[k,{x:p.x,y:p.y,t:time(p.t),...(N(p.a)?{a:clamp(Math.round(p.a),1,99)}:{})}]));if(d.set?.gates)st.gates=G}
  if(d.set?.words)st.words=Object.fromEntries(Object.entries(d.set.words).filter(([k,v])=>k!=='__proto__'&&Array.isArray(v)).slice(0,200).map(([k,v])=>[S(k,30),v.filter(x=>typeof x==='string').slice(0,40).map(x=>S(x,60))]));if(d.set?.say&&typeof d.set.say==='object')st.say=Object.fromEntries(Object.entries(d.set.say).filter(([k,v])=>k!=='__proto__'&&typeof v==='string'&&v.trim()).slice(0,200).map(([k,v])=>[S(k,30),S(v,20)]));if(Array.isArray(d.set?.dayx))st.dayx=d.set.dayx.filter(x=>typeof x==='string').slice(-500).map(x=>S(x,80));if(typeof d.set?.row?.n==='string'&&N(d.set.row.k))st.row={n:S(d.set.row.n,20),k:d.set.row.k};
  const one=(q,i)=>{const m={...MACH,id:S(q.id,20)||'v'+(i+1),log:[]};for(const k of['h','g','o'])m[k]=N(q[k])&&q[k]>=0?q[k]:null;m.at=time(q.at);m.name=S(q.name,20);m.no=S(q.no,16);m.rd=N(q.rd)?q.rd:null;m.mo=grOf(q.mo)?q.mo:'';m.mn=S(q.mn,20);m.yr=N(q.yr)?q.yr:null;m.ww=!!q.ww;m.w=N(q.w)?clamp(q.w,2,8):null;m.memo=S(q.memo,500);m.fk=q.fk===''||NP.KIND.includes(q.fk)?q.fk:null;m.fp=typeof q.fp==='string'?S(q.fp,8):null;m.wh=N(q.wh)&&q.wh>=0?q.wh:null;for(const[k,a,b]of[['ge',20,500],['o1',50,1000],['o2',50,1000],['idle',5,60]])if(N(q[k]))m[k]=clamp(q[k],a,b);m.o2=Math.max(m.o1,m.o2);
    m.log=A(q.log).filter(e=>own(MK,e.k)&&N(e.h)).slice(0,60).map(e=>({k:e.k,h:e.h,t:time(e.t),now:!!e.now}));return m};
  let fl=A(d.fleet?.list||(d.mach?[d.mach]:[])).slice(0,99).map(one);fl=fl.filter((m,i)=>fl.findIndex(x=>x.id===m.id)===i);const has=id=>fl.some(m=>m.id===id);
  if(!d.set?.oil)oilUp(fl);if(!fl.length)fl=fleet;if(shift)for(const u of shift.use)if(!has(u.v))fl=[...fl,car(u.v)]; // 作業中の車両は残す
  const hm0=has(d.fleet?.home)?d.fleet.home:fl[0].id,fd={list:fl,home:hm0,cur:shift?mach.id:has(d.fleet?.cur)?d.fleet.cur:hm0};
  const R={set:st,fleet:fd,
    cp:Object.fromEntries(O(d.cp).map(([k,o])=>[S(k,60),{...(o.name?{name:S(o.name,30)}:{}),...(N(o.w)?{w:clamp(o.w,3,150)}:{}),skip:!!o.skip,...(own(WHEN,o.when)?{when:o.when}:{}),...(N(o.full)?{full:clamp(Math.round(o.full),50,100)}:{})}])),
    tasks:A(d.tasks).filter(o=>o.type==='req'||(o.type==='course'&&o.c)).map((o,i)=>({id:'t'+Date.now()+i,type:o.type,c:S(o.c,60),text:S(o.text,200),from:S(o.from,30),urgent:!!o.urgent,...(N(o.x)&&N(o.y)?{x:o.x,y:o.y}:{}),t:time(o.t),done:N(o.done)?o.done:null,...(o.w?{w:1}:{}),...(o.both?{both:1}:{}),...(o.look&&typeof o.look==='object'?{look:Object.fromEntries(O(o.look).filter(([,v])=>own(LOOK,v[0])&&N(v[1])).slice(0,20).map(([k,v])=>[S(k,60),[v[0],v[1]]]))}:{})})),
    radio:A(d.radio).map(o=>({no:S(o.no,16),name:S(o.name,40),g:S(o.g,20),memo:S(o.memo,60)})).filter(o=>o.no&&o.name),
    areas:Object.fromEntries(O(d.areas).map(([k,o])=>{const P=(v,n)=>Array.isArray(v)&&v.length>=n&&v.length%2===0&&v.every(N),L=Array.isArray(o.lines)&&o.lines.length>0&&o.lines.length<=60&&o.lines.every(l=>P(l,4)),f=P(o.poly,6)?{poly:o.poly}:L&&{lines:o.lines};return f&&[S(k,60),{...(o.name?{name:S(o.name,30)}:{}),...f,t:time(o.t),...(own(SRC,o.m)?{m:o.m}:{})}]}).filter(Boolean)),
    pins:A(d.pins).filter(o=>own(KINDS,o.k)&&N(o.x)&&N(o.y)).map((o,i)=>({id:'p'+Date.now()+i,k:o.k,x:o.x,y:o.y,t:time(o.t),note:S(o.note,40)})),
    ...(Array.isArray(d.days)?{days:A(d.days).filter(o=>/^20\d\d-\d\d-\d\d$/.test(o.d)&&typeof o.n==='string'&&o.n.trim()).slice(0,500).map((o,i)=>({id:S(o.id,80)||'u'+Date.now()+i,d:o.d,h:S(o.h,30),n:S(o.n,60),c:(Array.isArray(o.c)?o.c:[]).filter(x=>typeof x==='string').slice(0,60).map(x=>S(x,60)),m:S(o.m,200),u:1}))}:{})};
  if(!d.set?.ew)moveEW({...R,hist:[]});return R;
}
function importSheet(){
  sheet('貼り付けて読み込む',`<p>「登録内容をコピー」で写した文章を貼り付けます。今の登録内容は置き換わります。</p><textarea id="ipa" style="min-height:180px"></textarea><p id="iinfo"></p><button class="pri wide" data-a="ok">読み込む</button>`,{});
  let ready=null;$('ipa').oninput=()=>{ready=null};
  act=(a,_,b)=>{const d=ready||readBackup($('ipa').value.trim());if(!d){$('iinfo').textContent='読み込める文章ではありません。コピーした文章を最初から最後まで貼り付けてください。';return}
    if(!ready){ready=d;$('iinfo').textContent=`タスク${d.tasks.length}件、無線番号${d.radio.length}件、車両${d.fleet.list.length}台、圧雪範囲${Object.values(d.areas).filter(a=>a.poly).length}件、夏道${Object.values(d.areas).filter(a=>a.lines).length}件、危険箇所${d.pins.length}件`;b.textContent='今の登録内容と置き換える';return}
    useReg(d);closeSheet();toast('登録内容を読み込みました')};
}
function openPins(x,y,far){
  const G=GATES.find(o=>Math.hypot(o.x-x,o.y-y)<150);
  sheet(far?'長押しした場所にピンを立てる':'今いる場所にピンを立てる',`${G?`<button class="wide gfix" data-a="gate">ゲート（${G.note}）の印を、${far?'長押しした場所':'今いる場所'}に移す</button>`:''}<div class="pins">${Object.entries(KINDS).filter(([k])=>k!=='gate').map(([k,[c,n]])=>`<button data-a="add" data-v="${k}"><em class="k-${k}">${c}</em>${n}</button>`).join('')}</div>${far?'':'<p>ほかの場所に置くときは、地図を長押しします。</p>'}`,{short:true});
  act=(a,k)=>{if(a==='gate'){if(far||gateOk()){fixGate(G,x,y,far?null:gps.acc);closeSheet()}return}const p={id:'p'+Date.now(),k,x,y,t:Date.now()};pins.push(p);saveKV('pins',pins);muted=p.id;closeSheet();if(k==='mark')openPin(p);else toast(`「${KINDS[k][1]}」のピンを立てました`,()=>rmPin(p))};
}
function rmPin(p){pins=pins.filter(q=>q!==p);saveKV('pins',pins);if(veh)checkPins();dirty=true}
$('bpin').onclick=()=>{unlock();if(!veh){toast('まだ位置を取得できていません。地図の長押しで置けます');return}openPins(veh.x,veh.y)};
function openPin(p){const c=courseAt(p.x,p.y);
  sheet(KINDS[p.k][1],`<p>${c>=0?esc(cname(C[c])):'コース外'}　${md(p.t)} ${hm(p.t)}${veh?`<br>今いる場所から ${dtext(Math.hypot(p.x-veh.x,p.y-veh.y))}`:''}</p><label for="pnote">${p.k==='mark'?'名前':'メモ'}</label><input type="text" id="pnote" maxlength="40" value="${esc(p.note||'')}" placeholder="${p.k==='mark'?'例：第3水銀灯':'例：左側に岩'}">${shift?aimButtons(p.id):''}<button class="danger wide" data-a="del">このピンを消す</button>`,{short:true});
  $('pnote').oninput=e=>{p.note=e.target.value;saveKV('pins',pins)};
  act=a=>{if(aimAct(a,p.id))return;rmPin(p);closeSheet();toast('ピンを消しました',()=>{pins.push(p);saveKV('pins',pins);dirty=true})};
}

/* ---------- ゲート ---------- */
const spots=()=>[...pins,...GATES];
function setGates(){for(const o of GATES){const p=set.gates?.[o.id];o.fix=p||null;o.x=p?p.x:o.x0;o.y=p?p.y:o.y0}dirty=true}
async function gatePics(){for(const o of GATES){const b=await db.get('gpic-'+o.id);if(o.pic)URL.revokeObjectURL(o.pic);o.pic=b?URL.createObjectURL(new Blob([b],{type:'image/jpeg'})):null}}
const gateOk=()=>{if(shift?.demo||!gps||Date.now()-gps.t>6000){toast('今いる場所が、まだ分かりません');return false}if(gps.acc>15){toast(`GPSの誤差が大きいため、直せません（今は約${Math.round(gps.acc)} m）`);return false}return true};
function fixGate(o,x,y,acc){
  const was=set.gates?.[o.id],put=p=>{const G={...set.gates};if(p)G[o.id]=p;else delete G[o.id];set.gates=G;saveKV('set',set);setGates();if(veh)checkPins()};
  put(x==null?null:{x:Math.round(x*10)/10,y:Math.round(y*10)/10,t:Date.now(),...(acc!=null?{a:Math.max(1,Math.round(acc))}:{})});if(veh&&near===o)muted=o.id;if(veh)checkPins();toast(x==null?'ゲートの印を、はじめの場所に戻しました':'ゲートの印を移しました',()=>put(was));
}
function openGate(o,back){ // 写真と場所。back:コースの画面から開いたとき
  const f=o.fix,d=shift&&veh?Math.hypot(o.x-veh.x,o.y-veh.y):null;
  sheet(`ゲート（${o.note}）`,`${o.pic?`<div class="gpic" data-a="zoom"><img src="${o.pic}" alt="ゲートの写真"></div>`:'<p class="ask gno">写真がまだ入っていません。雪が積もる前の写真を入れておくと、圏外でも見られます。</p>'}
  <p><b>柱は道の両側にあり、雪に埋もれると見えません。</b>${f?`印は、${md(f.t)} ${hm(f.t)} に${f.a?`現地で合わせた場所です（GPSの誤差は約${f.a} m）。`:'地図で移した場所です。'}`:'印は、航空写真から読んだ場所です。10〜20 mほどずれることがあります。'}${d!=null?`今いる場所から${dtext(d)}です。`:''}</p>
  ${shift?aimButtons(o.id):''}${shift?`<button class="wide" data-a="here">今いる場所を、ゲートの場所にする<small>柱の間を通るときに押すと、印が合います</small></button>`:''}
  <input type="file" id="gfile" accept="image/*" hidden aria-label="ゲートの写真"><button class="wide" data-a="pick">${o.pic?'写真を替える':'写真を入れる'}<small>${AND?'選んだ写真は、このスマホ':'撮るか、選びます。このiPhone'}の中だけに残ります</small></button>${AND?'<button class="wide" data-a="shot">カメラで撮る</button>':''}<p id="minfo" role="status" hidden></p>
  ${f?'<button class="wide" data-a="reset">印を、はじめの場所に戻す</button>':''}${o.pic?'<button class="danger wide" data-a="del">写真を消す</button>':''}${back?'<button class="wide" data-a="back">戻る</button>':''}`,{short:true});
  const keep=async b=>{await db.set('gpic-'+o.id,b);await gatePics();dirty=true;if(veh)checkPins()};let sure=false;
  $('gfile').onchange=async e=>{const f=e.target.files[0];if(!f)return;const say=t=>{const m=$('minfo');if(m){m.hidden=false;m.textContent=t}};say('写真を開いています。');
    try{const c=await openPic(f,1600),b=await new Promise(r=>c.toBlob(r,'image/jpeg',.82));c.width=c.height=0;if(!b)throw 0;await keep(await b.arrayBuffer());if(!$('gfile'))return;openGate(o,back);toast('写真を入れました')}catch(x){say('この写真は開けませんでした。別の写真を選んでください。')}};
  act=async(a,v,b,e)=>{
    if(aimAct(a,o.id))return;if(a==='zoom')zoomAt(b,e);if(a==='pick'||a==='shot')pickPic($('gfile'),a);if(a==='back')back();
    if(a==='here'){if(!gateOk())return;const D=Math.hypot(gps.x-o.x,gps.y-o.y);if(D>150&&!b.dataset.sure){b.dataset.sure=1;b.textContent=`今の印から${dtext(D)}離れています。もう一度押すと移します`;return}fixGate(o,gps.x,gps.y,gps.acc);closeSheet()}
    if(a==='reset'){fixGate(o);openGate(o,back)}
    if(a==='del'){if(!sure){sure=true;b.textContent='もう一度押すと消えます';return}const old=await db.get('gpic-'+o.id);await keep(null);openGate(o,back);toast('写真を消しました',()=>keep(old))}
  };
}

/* ---------- 方向の案内（地図の上） ---------- */
const D2=Math.PI/180,wrap=a=>{a=(a+Math.PI)%(2*Math.PI);return a<0?a+Math.PI:a-Math.PI};
const dtext=d=>d<1000?`約${d<100?Math.max(5,Math.round(d/5)*5):Math.round(d/10)*10} m`:`約${(d/1000).toFixed(1)} km`;
const pname=p=>p.type?ttitle(p):p.k==='mark'&&p.note?p.note:KINDS[p.k][1]+(p.note?`（${p.note}）`:'');
const aimed=()=>aim?spots().find(p=>p.id===aim)||tasks.find(t=>t.id===aim&&t.x!=null&&!t.done)||null:null;
const bearing=(p,o)=>Math.atan2(p.x-o.x,p.y-o.y);
const WAY=['正面','右前','右','右後ろ','後ろ','左後ろ','左','左前'],way=r=>WAY[(Math.round(r/(45*D2))+8)%8];
function aimHud(){
  const t=shift&&veh&&!ar&&!still()?aimed():null;if($('aim').hidden!==!t)$('aim').hidden=!t;if(!t)return;
  const d=Math.hypot(t.x-veh.x,t.y-veh.y),r=wrap(bearing(t,veh)-veh.h);
  $('aarrow').style.transform=`rotate(${r}rad)`;$('aname').textContent=pname(t);$('away').textContent=d<12?'すぐ近く':`${way(r)}　${dtext(d)}`;
}
const aimButtons=id=>`<div class="two"><button data-a="aim">${aim===id?'方向の案内をやめる':'地図で方向を示す'}</button><button data-a="ar">カメラで見る</button></div>`;
function aimAct(a,id){
  if(a==='aim'){aim=aim===id?null:id;closeSheet();hud();if(aim){setFollow(true);toast('進む向きに対する方向と距離を出します')}return true}
  if(a==='ar'){aim=id;closeSheet();openAR();return true}
  return false}
$('astop').onclick=()=>{aim=null;hud();dirty=true};

/* ---------- カメラ画面 ---------- */
// 端末の姿勢（ジャイロ）で滑らかに動かし、向きのずれだけを方位計か「正面に合わせる」で直す。
const DECL=-8.5*D2;           // 野沢温泉の磁気偏角（WMM2025、2026年12月）。Safariの方位は磁北が基準
const VIEW=64*D2;             // 映像の長い辺の画角。機種で少し違う
const ac2=$('arc'),a2=ac2.getContext('2d'),vid=$('arv');
async function openAR(){
  if(!veh){toast('まだ位置を取得できていません');return}
  // 許可の確認は、押した操作の中で呼ぶ必要がある
  let ask=null;try{ask=window.DeviceOrientationEvent?.requestPermission?.()}catch(e){}
  setFollow(false);ar={R:null,off:null,hand:false,acc:null,yaw:veh.h,pitch:.02,stream:null,course:true,lift:false,hz:null,hit:[],t:Date.now()};if(demo&&gps)gps.v=0;
  layout();arHud();
  addEventListener('deviceorientation',sense);addEventListener('deviceorientationabsolute',sense);
  openCam();
  if(ask)ask.then(r=>{if(r!=='granted'&&ar){ar.nosense=true;arHud()}},()=>{if(ar){ar.nosense=true;arHud();viaClaude()}});
  setTimeout(()=>{if(ar&&!ar.R){ar.nosense=true;arHud()}},2500);
}
async function openCam(){
  try{const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
    if(!ar){s.getTracks().forEach(t=>t.stop());return}
    ar.stream=s;vid.srcObject=s;vid.hidden=false;await vid.play().catch(()=>{});
  }catch(e){if(ar){ar.nocam=e?.name==='NotAllowedError'?'denied':'none';if(framed)viaClaude()}}
  if(ar)arHud();
}
let asked=false;
async function viaClaude(){ // Claude の画面の中で開いたときだけ使う許可の窓口
  if(!framed||asked||!window.claude?.use)return;asked=true;
  try{const p=await Promise.race([window.claude.use('permissions'),new Promise(r=>setTimeout(()=>r(null),4000))]);if(!p||!ar)return;
    const w=[];for(const k of['camera','motion'])if(!['unavailable','granted','denied'].includes(await p.state(k)))w.push(k);if(w.length)await p.request(w)}catch(e){}
}
function closeAR(){
  removeEventListener('deviceorientation',sense);removeEventListener('deviceorientationabsolute',sense);
  ar?.stream?.getTracks().forEach(t=>t.stop());vid.srcObject=null;vid.hidden=true;ar=null;layout();if(shift&&veh)setFollow(true);
}
function sense(e){
  if(!ar||e.alpha==null||e.beta==null)return;
  if(e.type==='deviceorientation'&&ar.abs)return;if(e.type==='deviceorientationabsolute')ar.abs=true;
  const a=e.alpha*D2,b=e.beta*D2,c=e.gamma*D2,cA=Math.cos(a),sA=Math.sin(a),cB=Math.cos(b),sB=Math.sin(b),cG=Math.cos(c),sG=Math.sin(c);
  const N=[cA*cG-sA*sB*sG,-cB*sA,cA*sG+cG*sA*sB, cG*sA+cA*sB*sG,cA*cB,sA*sG-cA*cG*sB, -cB*sG,sB,cB*cG]; // 列が端末の右・上・手前
  ar.R=ar.R?ar.R.map((v,i)=>v+(N[i]-v)*.4):N;if(ar.nosense){ar.nosense=false;arHud()}
  if(ar.hand)return;
  let t=null;const h=e.webkitCompassHeading;
  if(typeof h==='number'&&!isNaN(h)){const q=e.webkitCompassAccuracy;ar.acc=typeof q==='number'?q:null;
    if((q==null||q>=0)&&Math.abs(N[6])<.35)t=wrap(h*D2+DECL-Math.atan2(N[1]-N[2],N[4]-N[5]))} // 寝かせても立てても「向いている方向」
  else if(e.absolute)t=DECL;
  if(t!=null)ar.off=ar.off==null?t:ar.off+wrap(t-ar.off)*.04;
}
const heading=()=>ar.R?Math.atan2(-ar.R[2],-ar.R[5])+(ar.off??veh.h-Math.atan2(-ar.R[2],-ar.R[5])):ar.yaw;
function cam3(E,N,U){ // 東・北・上の向きを、画面の右・上・奥行きにする
  if(!ar.R){const s=Math.sin(ar.yaw),c=Math.cos(ar.yaw),q=Math.sin(ar.pitch),k=Math.cos(ar.pitch);return[E*c-N*s,-E*s*q-N*c*q+U*k,E*s*k+N*c*k+U*q]}
  const o=ar.off??0,c=Math.cos(o),s=Math.sin(o),e=E*c-N*s,n=E*s+N*c,m=ar.R,x=m[0]*e+m[3]*n+m[6]*U,y=m[1]*e+m[4]*n+m[7]*U,z=m[2]*e+m[5]*n+m[8]*U;
  const w=((screen.orientation?.angle??window.orientation??0))*D2,C=Math.cos(w),S=Math.sin(w);return[x*C-y*S,x*S+y*C,-z]}
const relOf=t=>wrap(bearing(t,{x:veh.x,y:veh.y})-heading());
function horizon(){ // 自分の位置から見える稜線を、近・中・遠に分けて求める
  const o={x:veh.x,y:veh.y},eye=(elev(o.x,o.y)??0)+2.8,B=[[60,450],[450,1400],[1400,5600]],n=240,L=B.map(()=>new Float32Array(n).fill(-9));
  for(let i=0;i<n;i++){const a=i/n*2*Math.PI,s=Math.sin(a),c=Math.cos(a);
    B.forEach(([d0,d1],b)=>{for(let d=d0;d<d1;d+=d<450?30:d<1400?45:70){const z=elev(o.x+s*d,o.y+c*d);if(z==null)break;const t=(z-eye)/d;if(t>L[b][i])L[b][i]=t}})}
  return{...o,eye,L,n,seen:new Map()};
}
function hidden(H,x,y,z){const k=x+','+y;let v=H.seen.get(k);if(v==null){const D=Math.hypot(x-H.x,y-H.y),t=(z-H.eye)/D;v=false;for(let d=50;d<D-50&&!v;d+=35){const e=elev(H.x+(x-H.x)*d/D,H.y+(y-H.y)*d/D);if(e!=null&&(e-H.eye)/d>t+.012)v=true}H.seen.set(k,v)}return v}
const ends=M.lifts.filter(l=>l[0]&&l[1]!=='magic_carpet').flatMap(([n,,l])=>{const a=[l[0],l[1]],b=l.slice(-2),up=(elev(...b)??0)>(elev(...a)??0);return[[up?a:b,'乗り場'],[up?b:a,'降り場']].map(([p,w])=>({n:`${n} ${w}`,x:p[0],y:p[1]}))});
function drawAR(){
  const g=a2,[W,Y]=sizeOf(),q=Math.min(2,devicePixelRatio||1);if(ac2.width!==Math.round(W*q)||ac2.height!==Math.round(Y*q)){ac2.width=Math.round(W*q);ac2.height=Math.round(Y*q)}
  g.setTransform(q,0,0,q,0,0);g.clearRect(0,0,W,Y);
  const real=!!ar.stream&&vid.videoWidth>0,vW=real?vid.videoWidth:W,vH=real?vid.videoHeight:Y,f=Math.max(vW,vH)/2/Math.tan(VIEW/2)*Math.max(W/vW,Y/vH);
  const cx=real?W/2:(free[0]+free[2])/2,cy=real?Y/2:(free[1]+free[3])/2,at=(E,N,U)=>{const v=cam3(E,N,U);return v[2]>.05*Math.hypot(...v)?[cx+f*v[0]/v[2],cy-f*v[1]/v[2]]:null};
  if(!ar.hz||Math.hypot(ar.hz.x-veh.x,ar.hz.y-veh.y)>25)ar.hz=horizon();const H=ar.hz,az=heading();
  const F='-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif';
  if(!real){const k=g.createLinearGradient(0,0,0,Y);k.addColorStop(0,K.sky0);k.addColorStop(.75,K.sky1);g.fillStyle=k;g.fillRect(0,0,W,Y)}
  // 稜線。カメラがないときは地形を塗って景色にする
  const u=cam3(0,0,1),dn=[-u[0]*3000,u[1]*3000];
  for(const[b,col]of[[2,K.m2],[1,K.m1],[0,K.m0]]){
    const P=[];for(let j=-40;j<=40;j++){const i=Math.round(az/(2*Math.PI)*H.n)+j,m=((i%H.n)+H.n)%H.n,a=i/H.n*2*Math.PI;let t=H.L[b][m];if(real)t=Math.max(H.L[0][m],H.L[1][m],H.L[2][m]);if(t<-8)continue;const p=at(Math.sin(a),Math.cos(a),t);if(p)P.push(p)}
    if(P.length<2)continue;g.beginPath();P.forEach((p,i)=>i?g.lineTo(...p):g.moveTo(...p));g.lineJoin='round';
    if(real){g.strokeStyle='rgba(10,20,34,.45)';g.lineWidth=4;g.stroke();g.strokeStyle='rgba(238,245,250,.75)';g.lineWidth=1.6;g.stroke();break}
    g.strokeStyle=K.ridge;g.lineWidth=1.5;g.stroke();const e=P.at(-1),o=P[0];g.lineTo(e[0]+dn[0],e[1]+dn[1]);g.lineTo(o[0]+dn[0],o[1]+dn[1]);g.closePath();g.fillStyle=col;g.fill();
  }
  // ラベル
  const X=free[2];
  const me={x:veh.x,y:veh.y},T=[],add=(t,o)=>{const d=Math.hypot(t.x-me.x,t.y-me.y);if(d<o.min||d>o.max)return;const z=(elev(t.x,t.y)??H.eye-2.8)+o.up;T.push({t,d,z,...o,n:o.n,hid:hidden(H,t.x,t.y,z)})};
  const A1=arTarget();
  for(const p of spots())add(p,{kind:0,min:4,max:p.k==='gate'&&p!==A1?800:6000,up:1,n:pname(p),pin:p});
  for(const t of tasks)if(t.x!=null&&!t.done)add(t,{kind:0,min:4,max:6000,up:1,n:ttitle(t),pin:t});
  if(ar.course)for(const c of C)if(c.i!==here&&cstat(c)!==3)add({x:c.mid[0],y:c.mid[1]},{kind:1,min:60,max:1800,up:0,n:cname(c)});
  if(ar.lift)for(const l of ends)add(l,{kind:2,min:30,max:1800,up:4,n:l.n});
  T.sort((a,b)=>(b.pin===A1)-(a.pin===A1)||a.kind-b.kind||a.d-b.d);
  const used=[[0,free[3],W,Y],[0,0,W,Math.max(8,$('stack').getBoundingClientRect().top+($('alert').hidden?8:$('alert').offsetHeight+6))]],side=[[],[]];ar.hit=[];
  g.textAlign='center';g.textBaseline='middle';let shown=0;const out=[];
  for(const o of T){
    const p=at(o.t.x-me.x,o.t.y-me.y,o.z-H.eye),r=wrap(bearing(o.t,me)-az);
    if(!p||p[0]<14||p[0]>X-14){if(o.kind===0)side[r>0?1:0].push({o,r:Math.abs(r)});continue}
    if(o.kind&&shown>=9)continue;
    const ds=dtext(o.d)+(o.hid?' 尾根の裏':''),big=o.kind===0;g.font=`700 ${big?17:15}px ${F}`;const n=o.n.length>16?o.n.slice(0,15)+'…':o.n,w=Math.max(g.measureText(n).width,g.measureText(ds).width)+20+(big?40:0),h=big?50:42;
    const x=clamp(p[0],w/2+6,X-w/2-6);let y=clamp(p[1],used[1][3]+h+16,free[3]-20)-16-h/2,ok=false;
    for(let k=0;k<7;k++){const bx=[x-w/2,y-h/2,x+w/2,y+h/2];if(bx[1]<used[1][3])break;if(!used.some(z=>z[0]<bx[2]&&z[2]>bx[0]&&z[1]<bx[3]&&z[3]>bx[1])){ok=true;used.push([bx[0]-3,bx[1]-3,bx[2]+3,bx[3]+3]);break}y-=h+6}
    if(!ok){if(!big)continue;y=clamp(p[1],used[1][3]+h+16,free[3]-20)-16-h/2}
    if(o.kind)shown++;out.push({o,p,x,y,w,h,n,ds,big});
  }
  for(const pass of[0,1])for(const{o,p,x,y,w,h,n,ds,big}of pass?out:out.reverse()){ // 先に線、あとから札
    const on=o.pin&&o.pin===A1,col=!big?K.snow:o.pin.type?K.txt:o.pin.k==='mark'?K.mark:K.warn,py=clamp(p[1],y+h/2,free[3]-4);
    g.globalAlpha=o.hid&&!on?.66:1;
    if(!pass){g.strokeStyle=K.halo;g.lineWidth=5;g.beginPath();g.moveTo(clamp(p[0],x-w/2+8,x+w/2-8),y+h/2);g.lineTo(p[0],py);g.stroke();g.strokeStyle=col;g.lineWidth=2.2;if(o.hid)g.setLineDash([4,5]);g.stroke();g.setLineDash([]);
    g.beginPath();g.arc(p[0],py,big?6:4,0,7);g.fillStyle=col;g.fill();g.lineWidth=2;g.strokeStyle=K.dark;g.stroke();g.globalAlpha=1;continue}
    g.beginPath();g.roundRect(x-w/2,y-h/2,w,h,9);g.fillStyle=big?K.tag:K.tag2;g.fill();if(on){g.lineWidth=3;g.strokeStyle=col;g.stroke()}
    let tx=x;if(big){tx=x+20;g.fillStyle=col;g.beginPath();g.roundRect(x-w/2+8,y-17,34,34,7);g.fill();g.fillStyle=K.onS;g.font=`800 18px ${F}`;g.fillText(o.pin.type?'要':KINDS[o.pin.k][0],x-w/2+25,y);ar.hit.push([x-w/2,y-h/2,x+w/2,y+h/2,o.pin.id])}
    g.fillStyle=K.txt;g.font=`700 ${big?17:15}px ${F}`;g.fillText(n,tx,y-h*.2);g.fillStyle=K.txt2;g.font=`600 14px ${F}`;g.fillText(ds,tx,y+h*.24);g.globalAlpha=1;
  }
  // 画面の外にあるピンは、左右の端に矢印で出す
  side.forEach((S,i)=>{S.sort((a,b)=>(b.o.pin===A1)-(a.o.pin===A1)||a.r-b.r).slice(0,3).forEach(({o,r},k)=>{
    const n=o.n.length>8?o.n.slice(0,7)+'…':o.n,on=o.pin===A1;g.font=`700 15px ${F}`;const l2=`${i?'右':'左'}へ${Math.round(r/D2)}°`,w=Math.max(g.measureText(n).width,g.measureText(l2).width)+40,y=free[3]-34-k*56,x=i?X-w-6:6,col=o.pin.type?K.txt:o.pin.k==='mark'?K.mark:K.warn;
    g.beginPath();g.roundRect(x,y-24,w,48,9);g.fillStyle=K.tag;g.fill();if(on){g.lineWidth=3;g.strokeStyle=col;g.stroke()}
    const ax=i?X-20:20,s=i?1:-1;g.fillStyle=col;g.beginPath();g.moveTo(ax+8*s,y);g.lineTo(ax-6*s,y-11);g.lineTo(ax-6*s,y+11);g.fill();
    const tx=i?x+(w-26)/2:x+26+(w-26)/2;g.fillStyle=K.txt;g.fillText(n,tx,y-9);g.fillStyle=K.txt2;g.font=`600 14px ${F}`;g.fillText(l2,tx,y+11);ar.hit.push([x,y-24,x+w,y+24,o.pin.id])})});
  if(Date.now()-(ar.h||0)>200){ar.h=Date.now();arHud()}
}
function arTarget(){const a=aimed();if(a)return a;let b=null,bd=1e9;for(const p of spots()){const d=Math.hypot(p.x-veh.x,p.y-veh.y);if(d<bd&&(p.k!=='gate'||d<800)){b=p;bd=d}}return b}
function arHud(){
  if(!ar)return;const t=arTarget(),set=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v};
  if(t){const r=relOf(t),k=Math.round(Math.abs(r)/D2);set('arname',pname(t));set('arway',`${k<6?'正面':(r>0?'右':'左')+'へ '+k+'°'}　${dtext(Math.hypot(t.x-veh.x,t.y-veh.y))}`);$('arrow2').style.transform=`rotate(${r}rad)`}
  else{set('arname','ピンはまだありません');set('arway','地図の長押しか「ピン」で立てられます')}
  $('arrow2').style.visibility=t?'':'hidden';
  const cam=!!ar.stream,sen=!!ar.R,lost=ar.nosense&&!sen;
  set('arinfo',lost&&ar.nocam?`この画面ではカメラと方位を使えないため、地形から描いた景色です。指で左右に動かせます。`:ar.nocam?'カメラを使えないため、地形から描いた景色です。':lost?'方位を使えません。映像を左右になぞって、稜線の線を実際の山に合わせてください。':
    sen&&!ar.hand&&(ar.off==null||ar.acc>20)?'方位の精度が低いです。車の正面に向けて「正面に合わせる」を押してください。':cam&&sen?'ずれるときは、映像を左右になぞって直せます。':'準備しています。');
  $('arwarn').hidden=!(gps?.v>.8);$('arcourse').setAttribute('aria-pressed',ar.course);$('arlift').setAttribute('aria-pressed',ar.lift);
  $('arfix').hidden=!sen;$('arfix').textContent=ar.hand?'方位計に戻す':'正面に合わせる';refoot();
}
$('arbtn').onclick=()=>{unlock();openAR()};$('arclose').onclick=closeAR;
$('arcourse').onclick=()=>{ar.course=!ar.course;arHud()};$('arlift').onclick=()=>{ar.lift=!ar.lift;arHud()};
$('arfix').onclick=()=>{if(ar.hand){ar.hand=false;ar.off=null}else{ar.off=wrap(veh.h-Math.atan2(-ar.R[2],-ar.R[5]));ar.hand=true}arHud()};
{let p0=null,far=false;const c=ac2;
  c.addEventListener('pointerdown',e=>{c.setPointerCapture(e.pointerId);p0=[e.clientX,e.clientY];far=false});
  c.addEventListener('pointermove',e=>{if(!p0||!ar)return;const dx=e.clientX-p0[0],dy=e.clientY-p0[1];if(!far&&Math.hypot(dx,dy)<9)return;far=true;const k=VIEW/Math.max(innerWidth,innerHeight);
    if(ar.R){ar.off=wrap((ar.off??0)-dx*k);ar.hand=true}else{ar.yaw=wrap(ar.yaw-dx*k);ar.pitch=clamp(ar.pitch+dy*k,-.7,.7)}p0=[e.clientX,e.clientY]});
  const end=e=>{if(p0&&!far&&ar&&e.type==='pointerup'){const h=ar.hit.find(b=>e.clientX>b[0]&&e.clientX<b[2]&&e.clientY>b[1]&&e.clientY<b[3]);if(h){aim=h[4];arHud()}}p0=null};c.addEventListener('pointerup',end);c.addEventListener('pointercancel',end)}

/* ---------- デモ走行 ---------- */
const find=n=>C.find(c=>c.key===n);
function lane(line,off){ // コース線を滑らかにして横に off メートルずらす
  let L=0;for(let i=2;i<line.length;i+=2)L+=Math.hypot(line[i]-line[i-2],line[i+1]-line[i-1]);
  const P=[];for(let d=0;d<=L;d+=8){let x=0,y=0,n=0;for(let e=-40;e<=40;e+=8){const q=along(line,clamp(d+e,0,L));x+=q[0];y+=q[1];n++}P.push([x/n,y/n])}
  return P.map((p,i)=>{const a=P[Math.max(0,i-2)],b=P[Math.min(P.length-1,i+2)],dx=b[0]-a[0],dy=b[1]-a[1],h=Math.hypot(dx,dy)||1;return[p[0]+dy/h*off,p[1]-dx/h*off]})}
function startDemo(){ // 最初はエンジンスタートとアイドルから
  unlock();real={set:{...set},cp,pins,hist,tasks,radio,areas,snow,zone,plus,notes,days,docs,lines,fleet:{home,cur:mach.id,list:fleet}};const t=Date.now();ghost=zone=plus=null;notes=[];days=[];docs=[];lines=[];demo=null;
  setFleet({home:'v1',cur:'v1',list:[{...MACH,name:'2号車',no:'12',mo:'pb600s',w:5.5,h:3482.5,at:t,g:3392,o:3220,log:[{k:'g',h:3392,t:t-12*864e5},{k:'o',h:3220,t:t-29*864e5}]},
    {...MACH,id:'v2',name:'5号車',no:'21',mo:'df430',w:6,h:6120.4,at:t-2*864e5,g:6058,o:6011,log:[]}]});
  set={...set,me:'',no:'',row:null,ov:null,stands:[['第1車庫','見本の場所A',1],['第2車庫','見本の場所B'],['中腹','見本の場所C',1],['山頂','見本の場所D']].map(([n,p,ad])=>({n,p,ad:!!ad}))};
  shift={id:'demo',start:t,stat:{},memo:'上部は新雪15cm、下部は締まっている。',demo:true,b:'上',eng:[{on:t,v:'v1'}],idle:{k:'start',t,d:mach.idle},idles:[],fuel:[],use:[]};useOf('v1');
  chunks=[];cur=null;seq=0;pins=[];hist=[];tasks=[];areas={};cp=structuredClone(cp);gps=veh=lastPt=tail=gapQ=null;
  demoHist();demoLists(t);demoSnow();buildC();{const c=find('長坂ゲレンデ');lines=[{id:'l0',...LINES.parse(LINES.pack(only(hist[1]._c,c),'長坂　他の人の線（見本）'))}]}groom=false;layout();whole();
}
function demoRun(){ // 圧雪を2時間ほど進めた状態を作る
  const t=Date.now(),t0=t-138*6e4;
  Object.assign(shift,{start:t0,eng:[{on:t0,v:mach.id}],idles:[{k:'start',t:t0,to:t0+20*6e4,v:mach.id}],idle:null,fuel:[{l:120,t:t-51*6e4,v:mach.id,p:'中腹'}]});mach.at=t0;mach.h=useOf(mach.id).m0;chunks=[];cur=null;seq=0;
  const w=gwid()-.4,lay=(c,n0,n1)=>{for(let k=n0;k<n1;k++){run=k+1;const l=lane(c.main,-cwid(c)/2+w/2+k*w);if(k%2)l.reverse();for(const q of l)paint(...q);closeChunk()}};
  const pa=find('パラダイスゲレンデ'),ue=find('上ノ平ゲレンデ'),n=Math.ceil(cwid(pa)/w);
  {let T=t-115*6e4;clock=()=>T+=2600;lay(pa,0,n);T+=6e5;lay(ue,0,2);clock=()=>Date.now()}
  setStat(pa,2);{const k=tasks.find(k=>k.c===pa.key&&k.type==='course');if(k)k.done=t-49*6e4;const r=tasks.find(k=>k.id==='k5');if(r)r.done=t-52*6e4}
  const path=[];for(let k=2;k<Math.ceil(cwid(ue)/w);k++){const l=lane(ue.main,-cwid(ue)/2+w/2+k*w);if(k%2)l.reverse();path.push(...l)}
  demo={path,i:Math.round(ue.len/8*.42),f:0,e:0};const a=path[demo.i+17],b=path[demo.i+3];
  pins=[{id:'d1',k:'thin',x:a[0]+5,y:a[1],t:t-40*6e4,note:''},{id:'d2',k:'gun',x:b[0]-34,y:b[1]+20,t:t-90*6e4,note:''},{id:'d3',k:'mark',x:ue.main.at(-2)-60,y:ue.main.at(-1)+40,t:t-3*864e5,note:'燃料置き場（見本）'}];
  groom=true;run=t;runDist=0;const p=path[demo.i],q=path[demo.i+1];
  for(let i=Math.max(0,demo.i-60);i<demo.i;i++)paint(...path[i]);
  feed({x:p[0],y:p[1],acc:4,v:3,h:Math.atan2(q[0]-p[0],q[1]-p[1]),t:Date.now()});
  layout();upAs(true);cam.s=3.2;cam.rot=-veh.h;setFollow(true);hud();
}
function demoLists(t){
  const u=toXY(36.9216,138.4779);
  tasks=[{id:'k1',type:'req',text:'ゴンドラ降り場前の段差をならす',from:'索道 上ノ平',c:'上ノ平ゲレンデ',urgent:true,x:u[0],y:u[1],t:t-25*6e4,done:null},
    ...['パラダイスゲレンデ','上ノ平ゲレンデ','上ノ平ゲレンデファミリーレーン'].map((c,i)=>({id:'k'+(i+2),type:'course',c,t:t-120*6e4+i,done:null})),
    {id:'k5',type:'req',text:'コース脇のネット前に雪を寄せる',from:'パトロール',c:'パラダイスゲレンデ',urgent:false,t:t-95*6e4,done:null}];
  radio=[['11','見本A','1班','班長'],['12','見本B','1班'],['13','見本C','1班'],['14','見本D','1班'],['21','見本E','2班','班長'],['22','見本F','2班'],['23','見本G','2班'],['1','本部','パトロール'],['2','上ノ平','パトロール'],['3','長坂','パトロール'],['51','事務所','会社'],['52','索道','会社'],['53','整備工場','会社']].map(([no,name,g,memo=''])=>({no,name,g,memo}));
}
function demoEngine(ago,start,end){const on=start-20*6e4,off=end+20*6e4,m1=[3482.5,6120.4,3475.9][ago-1];
  return{ws:start,we:end,demo:true,cars:[{name:ago===2?'5号車':'2号車',eng:[{on,off}],run:off-on,idles:[{k:'start',t:on,to:start},{k:'end',t:end,to:off}],m0:r1(m1-(off-on)/36e5),m1,fuel:[{l:[165,140,150][ago-1],t:off,p:['中腹','第2車庫','第1車庫'][ago-1],...(ago===1?{a:8}:{})}],maint:[],due:[]}],
    f:{wx:[['晴'],['雪'],['曇','雪']][ago-1],in:hhmm(on-30*6e4),out:hhmm(off+20*6e4),name:'見本B',oth:[],per:{[ago===2?'5号車':'2号車']:{chk:Object.fromEntries(NP.CHK.map((_,i)=>[i,{ok:true}]))}}},stands:stands()}}
function demoAlt(ago){ // 見本の高度。雪面の起伏と前の日からの変化に、iPhoneのゆっくりしたずれを混ぜる
  const L=[],g=find('長坂ゲレンデ').main,q=(t,x,y)=>{const c=courseAt(x,y),w=Math.sin(x/53+y/71)+Math.cos(x/47-y/61),d=ago===1?({上ノ平ゲレンデ:.8,パラダイスゲレンデ:-.7}[C[c]?.key]||0)+.2*w:0,e=.25*Math.sin(t/1500+2*ago)+.12*Math.sin(t/420+ago)+ago*.8+.12*Math.sin(t*7.3);
    L.push(...[t,x*10,y*10,((elev(x,y)||0)+5+1.2*Math.sin(x/37)*Math.cos(y/41)+d+e)*10,40,40,3].map(Math.round))},stay=t=>{for(let i=0;i<40;i++)q(t+i*30,g[0]+90,g[1]-60)};
  stay(0);let T=0;for(const k of chunks)for(let i=0;i<k.p.length;i+=2)q(T=1200+(k.t-chunks[0].t)/1000+k.s[i/2],k.p[i],k.p[i+1]);stay(T+60);return{h:2,o:1200,d:Int16Array.from(L)};
}
function demoHist(){ // 見本の過去3日分
  const D=[[1,17,[['上ノ平ゲレンデ',7],['パラダイスゲレンデ',7]]],[2,18,[['長坂ゲレンデ',7],['日影ゲレンデAコース',7],['上ノ平ゲレンデ',7],['パラダイスゲレンデ',7]]],[3,17,[['やまびこゲレンデAコース',7],['やまびこゲレンデBコース',5]]]],w=gwid()-.4,keep=shift;
  for(const[ago,h,cs]of D){const d=new Date();d.setDate(d.getDate()-ago);let T=d.setHours(h,10,0,0);const start=T;clock=()=>T;chunks=[];cur=null;seq=0;shift={id:'demo-'+ago,start,stat:{},memo:'',demo:true};
    for(const[k,n]of cs){const c=find(k);if(cur){closeChunk();}
      for(let i=0;i<n;i++){const l=lane(c.main,-cwid(c)/2+w/2+i*w);if(i%2)l.reverse();
        const e=chunks.at(-1);if(!i&&e){const a=e.p.slice(-2),D=Math.hypot(a[0]-l[0][0],a[1]-l[0][1]),m=Math.ceil(D/20);for(let j=0;j<=m;j++){T+=5000;paint(a[0]+(l[0][0]-a[0])*j/m,a[1]+(l[0][1]-a[1])*j/m,false)}closeChunk()}
        for(const q of l){T+=2600;paint(...q)}closeChunk();T+=25000}}
    recover();const done=cs.filter(([k])=>pct(find(k))>=90).map(([k])=>k);
    hist.push({id:shift.id,start,end:T,dist,trav,area:area(),done,doing:cs.map(c=>c[0]).filter(k=>!done.includes(k)).map(k=>`${k}（${pct(find(k))}%）`),memo:'',...demoEngine(ago,start,T),cov:Object.fromEntries(C.filter(trod).map(c=>[c.key,pct(c)])),duty:cs.map(c=>c[0]),tasks:[],pins:[],_c:chunks,_z:demoAlt(ago)})}
  clock=()=>Date.now();chunks=[];cur=null;seq=0;dist=trav=0;shift=keep;
}
function demoSnow(){ // 見本の積雪。数字はすべて作ったもので、実際の積雪ではない
  const day=(n,q)=>{const d=new Date();d.setDate(d.getDate()-n);return{t:d.setHours(16,0,0,0),r:q.map(([k,d,a,c])=>[String(k),d,a,Math.round(d*a*100),c])}};
  snow={th:50,to:{},L:[day(1,[[1,152,5,86],[3,128,4,74],[7,96,3,81],[8,164,20,92],[10,118,12,88],[13,58,3,66],[16,-6,4,71],[19,33,2,58],[27,71,5,63],[29,14,9,77],[33,36,4,84],[35,47,7,24]]),day(2,[[1,149,5,83],[3,129,4,70],[7,82,3,78],[8,150,20,90],[10,121,12,85],[13,61,3,60],[16,-14,4,68],[19,34,2,31],[27,66,5,59],[29,27,9,75],[33,42,4,82],[35,51,7,40]])]};
}
function stepDemo(dt){
  const d=demo;let m=3.1*2*dt;d.e+=dt;
  while(m>0){const p=d.path[d.i],q=d.path[d.i+1];if(!q){d.i=0;closeChunk();lastPt=null;break}const L=Math.hypot(q[0]-p[0],q[1]-p[1])||.01,r=L-d.f;if(m<r){d.f+=m;m=0}else{m-=r;d.i++;d.f=0}}
  if(d.e<.5)return;d.e=0;const p=d.path[d.i],q=d.path[d.i+1]||p,L=Math.hypot(q[0]-p[0],q[1]-p[1])||.01,f=d.f/L;
  feed({x:p[0]+(q[0]-p[0])*f,y:p[1]+(q[1]-p[1])*f,acc:4,v:3.1+Math.sin(Date.now()/4000)*.3,h:Math.atan2(q[0]-p[0],q[1]-p[1]),t:Date.now()});
}
function endDemo(){demo=null;aim=null;if(ar)closeAR();edit=past=pick=deep=ghost=null;groom=false;cur=null;shift=null;chunks=[];({set,cp,pins,hist,tasks,radio,areas,snow,zone,plus,notes,days,docs,lines}=real);setFleet(real.fleet);gps=veh=lastPt=near=tail=gapQ=null;here=-1;upAs(false);setFollow(false);buildC();layout();whole()}
$('sgo').onclick=()=>framed?startDemo():begin();$('sdemo').onclick=startDemo;

/* ---------- 起動 ---------- */
/* 24版で、地図のカンダハーの東と西の名前を、スキー場のマップに合わせて入れ替えた。前の版の記録のうち、場所に付くもの（範囲、幅、走った割合、高さの差）は、名前を替えて同じ場所に残す。
   担当コースのように、人が名前で選んだものは、そのままにする */
const EW=['カンダハー東コース','カンダハー西コース'];
function swapEW(o){if(!o)return;const V=EW.map(k=>own(o,k)?[o[k]]:null);EW.forEach((k,i)=>{const v=V[1-i];if(v)o[k]=v[0];else delete o[k]})}
function moveEW({cp,areas,hist}){
  swapEW(cp);swapEW(areas);for(const h of hist)swapEW(h.cov),swapEW(h.z);
  EW.forEach((k,i)=>{const n=cp[k]?.name;if(n&&(n===k||n.includes('西東'[i])&&!n.includes('東西'[i])))delete cp[k].name}); // 逆の向きの名前を自分で付けていたら、消して元の名前に戻す
}
async function turnEW(){
  moveEW({cp,areas,hist});set.ew=1;const D=[];
  for(const h of hist)if(!h.man){const k='dif-'+h.id,R=await db.get(k);if(R?.C?.some(q=>EW.includes(q[0]))){for(const q of R.C)if(EW.includes(q[0]))q[0]=EW[1-EW.indexOf(q[0])];D.push([k,R])}}
  await db.setAll([['set',set],['cp',cp],['areas',areas],['hist',hist],...D]);
}
(async()=>{
  requestAnimationFrame(tick);
  const[s,c,p,h,o,tk,ra,ar,fl,ma,pl,sn,zo,px,nt,dy,dc,ln]=await Promise.all(['set','cp','pins','hist','shift','tasks','radio','areas','fleet','mach','plans','snow','zone','plus','notes','days','docs','lines'].map(k=>db.get(k)));if(dc)docs=dc;if(Array.isArray(ln))lines=ln.map(l=>({...l,ch:l.ch.map(box)}));if(zo)zone=zo;if(px)plus=px;if(nt)notes=nt;if(dy)days=dy;if(pl)plans=pl;if(sn)snow={...snow,...sn};
  if(s)set={...set,...s};applyMode();if(c)cp=c;if(p)pins=p;if(h)hist=h;if(tk)tasks=tk;if(ra)radio=ra;if(ar)areas=ar;if(fl)setFleet({...fl,list:fl.list.map(m=>({...MACH,...m}))});else if(ma)setFleet({home:'v1',cur:'v1',list:[{...MACH,...ma}]});
  setGates();gatePics().then(()=>{if(veh)checkPins()});
  if(!s?.ew&&(s||c||h||ar))await turnEW(); // 前の版から使っているとき
  if(s?!s.oil:fl||ma){oilUp(fleet);saveKV('set',set);saveFleet()}
  pinMe();buildC();if(plans.filter(splitShed).length)savePlans();countPhoto().then(()=>{if(set.photo)getPhoto()});
  if(framed){$('sdemo').hidden=true;$('stext').textContent='この画面ではGPSを使えないため、見本の車両と走行で動きます。';layout();whole();return}
  if(o){shift=o;shift.eng??=[{on:shift.start}];shift.idles??=[];shift.fuel??=[];shift.use??=[];for(const x of[...shift.eng,...shift.idles,...shift.fuel])x.v??=mach.id;useOf(eng().v);chunks=((await db.chunks(o.id))||[]).map(box);seq=chunks.reduce((m,k)=>Math.max(m,+k.id.split('-')[1]),0);zlog=[...(await db.get('alt-'+o.id))?.d||[]];zs=zlog.length;recover();layout();whole();upAs(set.hu);goLive();const was=shift.groom,on=goOn();hud();if(on)toast('圧雪の記録を続けています',()=>setGroom(false));else toast(`前回の作業の続きから始めます${was?'。圧雪は止めてあります':''}`)}
  else{putBack(true);layout();whole();autoPlan();setTimeout(weighNew,4000);hello()}
  if('serviceWorker'in navigator&&location.protocol==='https:'||location.hostname==='localhost'){
    const sw=navigator.serviceWorker,had=!!sw?.controller,reg=()=>sw?.register('sw.js').catch(()=>{});if(document.readyState==='complete')reg();else addEventListener('load',reg,{once:true}); // 圏外の用意は、画面とアイコンの絵が届いてから始める
    sw?.addEventListener('controllerchange',()=>{if(had&&!shift&&!still()&&$('sheet').hidden)location.reload()}); // 始める前の画面にいるときだけ、新しい版に切り替える
  }
})();
window.__app={me,myNo,shedName,shedNow,setTask,nextTask,used0,setupSheet,homeHow,howSheet,openLine,openPast,ghosted,overlay,keepLines,only,ownOf,groupsOf,groupsOn,splitRun,stepsOf,get ghost1(){return ghost},get lines(){return lines},readAll,elev,weigh,zword,get zlog(){return zlog},crewOf,radioPlan,wordCourses,placeName,oddWords,readWords,dayOf,ownRow,draftOf,planSheet,get plans(){return plans},get wx(){return wx},set wx(v){wx=v},wxRead,wxGet,wxSheet,dataSheet,docsSheet,cutOff,WXU,get s(){return{set,cp,seq,run,made,runDist,mach,fleet,home,real,ar,aim,tasks,radio,areas,edit,past,pick,deep,snow,zone,trav,ghost,shift,chunks,pins,hist,groom,dist,area:area(),gps,veh,here,cells,cam,C,follow,near,plus,notes,days,docs}},lookWord,takePack,usePlan,trod,skipped,nearly,looks,cname,nipGroups,pct,polyArea,readBackup,toScr,sense,cam3,addLists,setHome,relOf,est,mstat,parked,report,summary,parseRadio,parseStands,pagesOf,sameDay,lack,strands,choose,sweep,mendOf,recut,patch(f){f({shift,mach});saveShift();layout()}};
}
