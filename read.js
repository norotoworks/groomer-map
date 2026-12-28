/* 配車表の写真を読む。画面とは別の所（Worker）で動かし、終わったら閉じて、使ったメモリーを空ける。
   文字の検出と認識は PP-OCRv6（PaddleOCR、Apache License 2.0）、計算は ONNX Runtime Web（MIT License）。写真はこの端末の中だけで読み、どこにも送らない */
importScripts('ocr/ort.wasm.min.js');
const say=(t,o)=>postMessage({t,...o}),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let im,det,rec,chars,ids;
onmessage=async e=>{
  const{px,w,h,files,ctx}=e.data;
  try{
    ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths={'ort-wasm-simd.wasm':URL.createObjectURL(new Blob([files.wasm],{type:'application/wasm'}))};
    const o={executionProviders:['wasm'],enableMemPattern:false};
    chars=['',...JSON.parse(new TextDecoder().decode(files.chars))];ids=new Map(chars.map((c,i)=>[c,i]));im={px:new Uint8ClampedArray(px),w,h};
    det=await ort.InferenceSession.create(new Uint8Array(files.det),o);say('step',{n:.1});
    let B=await find();say('step',{n:.25});
    rec=await ort.InferenceSession.create(new Uint8Array(files.rec),o);
    const turn=await side(B);if(turn){rotate(turn);B=await find()}await det.release();say('step',{n:.35});
    const L=[];for(let i=0;i<B.length;i++){L.push({...B[i],...await read(B[i])});if(i%4===0)say('step',{n:.35+.5*i/B.length})}
    const r=await table(L,ctx||{});if(r)r.turn=turn;say('done',{r,...(ctx?.raw?{raw:L.map(({p,...q})=>q)}:{})});
  }catch(err){say('fail',{m:String(err?.message||err)})}
};
/* ---- 文字のある所を探す ---- */
const SIDE=1696;
async function find(){
  const k=Math.min(1,SIDE/Math.max(im.w,im.h)),W=Math.max(32,Math.round(im.w*k/32)*32),H=Math.max(32,Math.round(im.h*k/32)*32),x=new Float32Array(3*W*H),M=[.485,.456,.406],S=[.229,.224,.225],sx=im.w/W,sy=im.h/H;
  for(let j=0;j<H;j++){const y0=Math.floor(j*sy),y1=Math.max(y0+1,Math.min(im.h,Math.round((j+1)*sy)));
    for(let i=0;i<W;i++){const x0=Math.floor(i*sx),x1=Math.max(x0+1,Math.min(im.w,Math.round((i+1)*sx)));let r=0,g=0,b=0,n=0;
      for(let v=y0;v<y1;v++)for(let u=x0,q=(v*im.w+u)*4;u<x1;u++,q+=4){r+=im.px[q];g+=im.px[q+1];b+=im.px[q+2];n++}
      const o=j*W+i;[b,g,r].forEach((v,c)=>{x[c*W*H+o]=(v/n/255-M[c])/S[c]})}} // 青、緑、赤の順
  const out=Object.values(await det.run({[det.inputNames[0]]:new ort.Tensor('float32',x,[1,3,H,W])}))[0].data,seen=new Uint8Array(W*H),B=[];
  for(let s=0;s<W*H;s++){if(seen[s]||out[s]<=.3)continue;
    const Q=[s],E=[];let sum=0,n=0;seen[s]=1;
    while(Q.length){const a=Q.pop(),i=a%W,j=(a-i)/W;sum+=out[a];n++;let edge=false;
      for(const[u,v]of[[i-1,j],[i+1,j],[i,j-1],[i,j+1]]){if(u<0||v<0||u>=W||v>=H){edge=true;continue}const b=v*W+u;if(out[b]<=.3){edge=true;continue}if(!seen[b]){seen[b]=1;Q.push(b)}}
      if(edge)E.push([i+.5,j+.5])}
    if(n<12||sum/n<.5)continue;const q=rect(E);if(Math.min(q.w,q.h)<3)continue;
    const d=q.w*q.h*1.6/(2*(q.w+q.h));q.w+=2*d;q.h+=2*d;B.push({x:q.x*sx,y:q.y*sy,w:q.w*sx,h:q.h*sy,a:Math.atan2(q.uy*sy,q.ux*sx)})}
  return B;
}
function rect(P){ // 点を囲む、いちばん小さい四角。横に近い向きを幅にする
  P.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const half=L=>{const o=[];for(const p of L){while(o.length>1&&(o.at(-1)[0]-o.at(-2)[0])*(p[1]-o.at(-2)[1])-(o.at(-1)[1]-o.at(-2)[1])*(p[0]-o.at(-2)[0])<=0)o.pop();o.push(p)}o.pop();return o};
  const H=[...half(P),...half([...P].reverse())];let b=null;if(H.length<3)return{w:0,h:0};
  H.forEach((p,i)=>{const q=H[(i+1)%H.length],l=Math.hypot(q[0]-p[0],q[1]-p[1]);if(!l)return;let ux=(q[0]-p[0])/l,uy=(q[1]-p[1])/l,a=1e9,c=-1e9,d=1e9,e=-1e9;for(const[x,y]of H){const s=x*ux+y*uy,t=y*ux-x*uy;a=Math.min(a,s);c=Math.max(c,s);d=Math.min(d,t);e=Math.max(e,t)}
    if(!b||(c-a)*(e-d)<b.k){const s=(a+c)/2,t=(d+e)/2;b={k:(c-a)*(e-d),x:s*ux-t*uy,y:s*uy+t*ux,w:c-a,h:e-d,ux,uy}}});
  if(Math.abs(b.ux)<Math.abs(b.uy)){[b.w,b.h]=[b.h,b.w];[b.ux,b.uy]=[b.uy,-b.ux]}if(b.ux<0){b.ux*=-1;b.uy*=-1}
  if(Math.abs(b.uy)>.2&&b.w<1.8*b.h){const X=H.map(p=>p[0]),Y=H.map(p=>p[1]),a=Math.min(...X),c=Math.max(...X),d=Math.min(...Y),e=Math.max(...Y);b={x:(a+c)/2,y:(d+e)/2,w:c-a,h:e-d,ux:1,uy:0}} // 1字だけの枠は、傾きが決まらない
  return b;
}
/* ---- 写真の向き ---- */
async function side(B){ // 横向きや逆さまに撮れた写真を、どれだけ回せばよいか（右に 90 度を何回か）
  const T=B.filter(q=>Math.max(q.w,q.h)>1.8*Math.min(q.w,q.h)),up=T.filter(q=>q.w>q.h),v=up.length<T.length/2,S=(v?T.filter(q=>q.h>q.w):up).sort((a,b)=>b.w*b.h-a.w*a.h).slice(0,9);if(S.length<3)return 0;
  const go=async t=>{let s=0;for(const q of S){const r=await read(v?{...q,w:q.h,h:q.w,a:q.a+t*Math.PI/2}:{...q,a:q.a+t*Math.PI/2},true);s+=r.c*Math.min(3,r.s.length)}return s/S.length};
  if(v)return await go(1)>await go(-1)?3:1;
  const a=await go(0);return a>1.6||a>=await go(2)?0:2;
}
function rotate(t){const{px,w,h}=im,s=new Uint32Array(px.buffer),W=t===2?w:h,H=t===2?h:w,o=new Uint32Array(W*H);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const u=t===1?h-1-y:t===2?w-1-x:y,v=t===1?x:t===2?h-1-y:w-1-x;o[v*W+u]=s[y*w+x]}im={px:new Uint8ClampedArray(o.buffer),w:W,h:H}}
/* ---- 文字を読む ---- */
function crop(q,W){ // 傾きを直して、高さ 48 の絵にする
  const x=new Float32Array(3*48*W),c=Math.cos(q.a),s=Math.sin(q.a),n=clamp(Math.round(q.h/48),1,3),m=1/n;
  for(let j=0;j<48;j++)for(let i=0;i<W;i++){let R=0,G=0,B=0;
    for(let b=0;b<n;b++)for(let a=0;a<n;a++){const u=((i+(a+.5)*m)/W-.5)*q.w,v=((j+(b+.5)*m)/48-.5)*q.h,X=clamp(q.x+u*c-v*s-.5,0,im.w-1.001),Y=clamp(q.y+u*s+v*c-.5,0,im.h-1.001),x0=X|0,y0=Y|0,f=X-x0,g=Y-y0,o=(y0*im.w+x0)*4,r=o+im.w*4,A=(1-f)*(1-g),C=f*(1-g),D=(1-f)*g,E=f*g,P=im.px;
      R+=P[o]*A+P[o+4]*C+P[r]*D+P[r+4]*E;G+=P[o+1]*A+P[o+5]*C+P[r+1]*D+P[r+5]*E;B+=P[o+2]*A+P[o+6]*C+P[r+2]*D+P[r+6]*E}
    const k=j*W+i,z=2/255*m*m;x[k]=B*z-1;x[48*W+k]=G*z-1;x[96*W+k]=R*z-1}
  return x;
}
async function read(q,as){ // as:枠の向きのまま読む
  const tall=!as&&q.h>q.w*1.5,b=tall?{...q,w:q.h,h:q.w,a:q.a-Math.PI/2}:q,W=clamp(Math.ceil(48*b.w/b.h),48,1600),o=Object.values(await rec.run({[rec.inputNames[0]]:new ort.Tensor('float32',crop(b,W),[1,3,48,W])}))[0],[,T,N]=o.dims,p=o.data;
  let t='',s=0,n=0,l=0;for(let i=0;i<T;i++){let m=0,k=i*N;for(let c=1;c<N;c++)if(p[k+c]>p[k+m])m=c;if(m&&m!==l){t+=chars[m];s+=p[k+m];n++}l=m}
  return{s:t,c:n?s/n:0,p,T,N,tall};
}
/* 手書きで見分けにくい字。候補の言葉と比べるときは、似た字に読めていても合っているとみなす */
const LIKE={ア:'了マ',イ:'亻ィ1',ウ:'ワう',エ:'工ェユ',オ:'才',カ:'力刀',キ:'牛千午斗',ク:'ワタ久7ケ',グ:'クワ',ケ:'ク',コ:'ユ口コ',ゴ:'コ',サ:'廾',シ:'ツミ三',ジ:'ヅツシ',ス:'入又ヌ久ズ',ダ:'タ夕グ',タ:'夕ダクヌ多',チ:'千于',ツ:'ッシ',ト:'卜',ド:'卜ト',ナ:'+十',ニ:'二',ヌ:'又',の:'四ノ',ノ:'の',ハ:'八',パ:'八ハバ',バ:'八ハパ',ピ:'ビヒ',ビ:'ピヒ',フ:'7ブ',ブ:'フ7',プ:'フ',マ:'了',ユ:'コ',ラ:'う之フ3三',リ:'り',ル:'儿',レ:'し',ロ:'口0',ン:'ソ',ー:'一-—',一:'ー-—',上:'土',平:'乎半',小:'ハ',毛:'モ',山:'凵',A:'a4',B:'8',C:'(',D:'O0',E:'F三'},PAIR={イキ:'件仟什付仕',イス:'仏仅亿仇',タイ:'外',ハ゜:'パ'};
function forms(w){ // 言葉を、1字ごとの候補の並びにする。続け字で1字に見えるものは、別の並びにする
  const one=c=>[c,LIKE[c]||''],o=[[...w].map(one)];for(const k in PAIR){const i=w.indexOf(k);if(i>=0)o.push([...[...w.slice(0,i)].map(one),['',PAIR[k]],...[...w.slice(i+k.length)].map(one)])}
  return o.map(L=>L.map(([c,s])=>[...(ids.has(c)&&c?[[ids.get(c),1]]:[]),...[...s].filter(x=>ids.has(x)).map(x=>[ids.get(x),.5])]));
}
const FORM=new Map(),score=(q,w)=>{let F=FORM.get(w);if(!F)FORM.set(w,F=forms(w));return Math.max(...F.map((f,i)=>f.some(k=>!k.length)?-1e9:ctc(q,f)-(i?.7:0)))};
function ctc(q,F){ // 写真の文字が、並び F である確からしさ（CTC の前向き計算）
  const L=[[[0,1]]];for(const k of F)L.push(k,L[0]);
  const S=L.length,lp=(t,s)=>{let v=0;for(const[k,m]of L[s])v+=m*q.p[t*q.N+k];return Math.log(Math.max(v,1e-9))},add=(a,b)=>{const m=Math.max(a,b);return m<-1e8?m:m+Math.log1p(Math.exp(-Math.abs(a-b)))};let a=new Float64Array(S).fill(-1e9);a[0]=lp(0,0);if(S>1)a[1]=lp(0,1);
  for(let t=1;t<q.T;t++){const b=new Float64Array(S);for(let s=0;s<S;s++){let v=a[s];if(s)v=add(v,a[s-1]);if(s>2&&s%2&&L[s][0][0]!==L[s-2][0][0])v=add(v,a[s-2]);b[s]=v+lp(t,s)}a=b}
  return S>1?add(a[S-1],a[S-2]):a[0];
}
/* ---- 表の行に分ける ---- */
const KAN=/^(?![一二三十]$)[\u3400-\u9fff\uf900-\ufaff々ヶ]{1,5}$/,HEAD=/^(副?隊長|班長|整備|休|氏?名?|勤怠|食事|備?考|格納?|作業.*|.?班|[月火水木金土日年時他所場]|寮.*|段取.*|した人)$/,FOOT=/^(場|所|他|備?考|時|段取.*|した人|格納?|食事|勤怠|出勤)$/,ALT={冨:'富',増:'增',渕:'淵',渊:'淵',齊:'斉',齋:'斉',斎:'斉',髙:'高',﨑:'崎',澤:'沢',邊:'辺',邉:'辺',廣:'広',濱:'浜',龍:'竜',嶋:'島',櫻:'桜',櫛:'櫛'},base=t=>[...t].map(c=>ALT[c]||c).join('');
const near=(k,...T)=>Math.max(...T.map(t=>{const a=[...base(k)],b=[...base(t)];return a.length===b.length&&a.length>1?a.filter((c,i)=>c===b[i]).length/a.length:0})); // 同じ位置の字が、どれだけ同じか
const med=A=>{const s=[...A].sort((a,b)=>a-b);return s.length?s[s.length>>1]:NaN};
function fit(P,w=1e9){ // 点 (y, 値) に合う直線。外れた点は除いてやり直す
  let L=P,o=[med(P.map(p=>p[1])),0];
  for(let k=0;k<4;k++){const n=L.length,my=L.reduce((s,p)=>s+p[0],0)/n,mv=L.reduce((s,p)=>s+p[1],0)/n,d=L.reduce((s,p)=>s+(p[0]-my)**2,0),b=d>1?L.reduce((s,p)=>s+(p[0]-my)*(p[1]-mv),0)/d:0;o=[mv-b*my,b];
    const r=P.map(p=>Math.abs(p[1]-o[0]-o[1]*p[0])),t=Math.max(w,2.5*med(r));L=P.filter((p,i)=>r[i]<=t);if(L.length<3)break}
  return y=>o[0]+o[1]*y;
}
const soft=A=>{const m=Math.max(...A.map(a=>a[1])),z=A.reduce((s,a)=>s+Math.exp(a[1]-m),0);return A.map(([w,v])=>[w,Math.exp(v-m)/z]).sort((a,b)=>b[1]-a[1])};
const greedy=q=>{let s=0;for(let i=0;i<q.T;i++){let m=0;for(let c=0;c<q.N;c++)m=Math.max(m,q.p[i*q.N+c]);s+=Math.log(m)}return s}; // いちばん読みやすい字を並べたときの確からしさ
async function names(L,ctx){ // 氏名の列を探す。漢字だけの枠が、縦にいちばん多く並ぶ所
  const K=L.filter(q=>!q.tall&&KAN.test(q.s)&&q.s!=='休');
  for(const a of K)for(const b of K){ // 字の間が空いた名前は、1字ずつに分かれることがある
    if(a===b||a.off||b.off||a.s.length+b.s.length>4||HEAD.test(a.s)||HEAD.test(b.s))continue;const h=Math.max(a.h,b.h),dx=b.x-a.x,dy=b.y-a.y-dx*Math.tan((a.a+b.a)/2),g=dx-(a.w+b.w)/2;
    if(dx>0&&g<1.4*h&&g>-.5*h&&Math.abs(dy)<.4*h&&Math.min(a.h,b.h)>.6*h){const q={x:(a.x-a.w/2+b.x+b.w/2)/2,y:(a.y+b.y)/2,w:dx+(a.w+b.w)/2,h,a:Math.atan2(b.y-a.y,dx)};Object.assign(a,q,await read(q));b.off=true}}
  const P=K.filter(q=>!q.off&&!HEAD.test(q.s)&&KAN.test(q.s)),known=new Set((ctx.names||[]).map(base));let best=null;
  for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++){const a=P[i],b=P[j],dy=b.y-a.y;if(Math.abs(dy)<a.h*.8)continue;const k=(b.x-a.x)/dy;if(Math.abs(k)>.45)continue;
    const I=P.filter(q=>Math.abs(q.x-a.x-k*(q.y-a.y))<.45*q.h),v=I.reduce((s,q)=>s+q.c+(known.has(base(q.s))?1:0),0);if(!best||v>best.v)best={v,I}}
  if(!best||best.I.length<4)return null;
  const N=best.I.sort((a,b)=>a.y-b.y),h=med(N.map(q=>q.h));return N.filter((q,i)=>!N.some((r,j)=>j!==i&&Math.abs(r.y-q.y)<.5*h&&(r.c>q.c||r.c===q.c&&j<i)));
}
async function word(q,W,ink){ // 候補の言葉の中から選ぶ。どれとも合わないときは、読んだ字のまま返す
  const all=v=>W.map(w=>[w,score(v,w)]),sum=new Map(all(q)),V=[q];let S=soft([...sum]);
  if(S[0]?.[1]<.97||sum.get(S[0]?.[0])<greedy(q)-3)for(const[a,b,c]of[[1.06,.86,0],[1.1,1.16,0],[1.04,1,.07],[1.04,1,-.07]]){const r={...q,w:q.w*a,h:q.h*b,y:q.y+c*q.h},v={...r,...await read(r)};V.push(v);for(const[w,x]of all(v))sum.set(w,sum.get(w)+x)} // 迷うときは、切り取り方を変えて読み直す
  const n=V.length;S=soft([...sum].map(([w,v])=>[w,v/n]));const g=V.reduce((s,v)=>s+greedy(v),0)/n,b=S[0],far=b?(g-sum.get(b[0])/n)/Math.max(1,b[0].length,q.s.length):1e9; // far:読んだ字との、1字あたりの差
  return{s:b&&far<ink?b[0]:kata(q.s),c:b&&far<ink?b[1]*Math.min(1,Math.exp(1.2-far)):Math.min(q.c>.85?.7:.5,q.c),far,top:S.slice(0,3)};
}
const KANA={口:'ロ',夕:'タ',力:'カ',工:'エ',二:'ニ',八:'ハ',卜:'ト',千:'チ',一:'ー',了:'ア',才:'オ',又:'ヌ'},kata=s=>[...s].map((c,i,A)=>KANA[c]&&[A[i-1],A[i+1]].some(x=>/[ァ-ヶー]/.test(x||''))?KANA[c]:c).join(''); // 片仮名にはさまれた、形の同じ漢字を直す
const NUM=[...Array(99)].map((_,i)=>String(i+1));
async function gaps(N,ctx){ // 氏名の行が抜けていたら、あるはずの場所を読む。上と下も、続きがないかを確かめる
  const K=ctx.names||[],g=N.slice(1).map((q,i)=>q.y-N[i].y),p0=med([...g].sort((a,b)=>a-b).slice(0,Math.ceil(g.length*.7))),xn=fit(N.map(q=>[q.y,q.x]),3),w=med(N.map(q=>q.w)),h=med(N.map(q=>q.h)),a=med(N.filter(q=>q.w>1.5*q.h).map(q=>q.a))||0,add=[];
  const at=async y=>{const c={x:xn(y),y,w,h,a},v={...c,...await read(c)};if(!v.s)return null;if(K.length){const u=await word(v,K,1.7);if(K.includes(u.s)&&u.c>.6)return{...v,s:u.s,c:u.c}}return KAN.test(v.s)&&!HEAD.test(v.s)&&v.c>.8?v:null};
  for(let i=0;i+1<N.length;i++){const d=N[i+1].y-N[i].y,L=i?N[i].y-N[i-1].y:0,p=L&&L<1.3*p0&&L>.7*p0?L:p0,n=Math.round(d/p);if(n<2||n>6)continue;for(let k=1;k<n;k++){const v=await at(N[i].y+d*k/n);if(v)add.push(v)}}
  for(const s of[-1,1]){let e=s<0?N[0]:N.at(-1);for(let k=0;k<4;k++){const f=s<0?N[1].y-N[0].y:N.at(-1).y-N.at(-2).y,v=await at(e.y+s*(f<1.3*p0&&f>.7*p0?f:p0));if(!v||!K.some(n=>base(n)===base(v.s)))break;add.push(v);e=v}}
  return[...N,...add].sort((a,b)=>a.y-b.y);
}
async function table(L,ctx){
  let N=await names(L,ctx);if(!N)return null;N=await gaps(N,ctx);
  const xn=fit(N.map(q=>[q.y,q.x]),3),D=N.slice(1).map((q,i)=>[(q.y+N[i].y)/2,q.y-N[i].y]),p0=med(D.map(d=>d[1]).sort((a,b)=>a-b).slice(0,Math.ceil(D.length*.7))),pt=fit(D.map(([y,d])=>[y,d/Math.max(1,Math.round(d/p0))]),p0*.12),sl=fit(N.filter(q=>q.w>1.5*q.h).map(q=>[q.y,Math.tan(q.a)]),.012); // 列の位置、行の間隔、行の傾き
  const has=q=>N.some(n=>n===q||Math.abs(n.x-q.x)<.5*n.w&&Math.abs(n.y-q.y)<.4*n.h),at=q=>{const d=q.x-xn(q.y),y=q.y-sl(q.y)*d;let r=-1,b=.62;N.forEach((n,i)=>{const e=Math.abs(y-n.y-.14*pt(n.y))/pt(n.y);if(e<b){b=e;r=i}});return{r,u:d/pt(q.y),l:(d-q.w/2)/pt(q.y)}};
  const nw=med(N.map(q=>q.w)),nh=med(N.map(q=>q.h)),R=N.map(q=>({q,k:'',V:[],P:[]})),rest=L.filter(q=>!q.off&&!has(q)&&q.w>.3*pt(q.y)&&q.h<2.2*pt(q.y)).map(q=>({q,...at(q)})),num=t=>/^[0-9０-９一ー\-—]{1,3}$/.test(t),dg=rest.filter(o=>o.r>=0&&o.u>1&&/\d/.test(o.q.s)&&num(o.q.s)).map(o=>o.u).sort((a,b)=>a-b),cv=med(dg.map(u=>dg.filter(x=>Math.abs(x-u)<.6)).sort((a,b)=>b.length-a.length||a[0]-b[0])[0]||[])||3.2; // cv:車両の番号がいちばん多く並ぶ列
  for(const o of rest){if(o.r<0)continue;const r=R[o.r];if(o.u<-1.2&&/休/.test(o.q.s)&&o.u>-4||o.u<-.3&&/休./.test(o.q.s)){r.k='休';r.u=o.u<-1.8?o.u:null}else if(Math.abs(o.u-cv)<1&&o.l<cv)r.V.push(o.q);else if(o.l>cv+.5)r.P.push(o)}
  const uk=med(R.filter(r=>r.u).map(r=>r.u))||-2.3,cars=new Set(ctx.cars||[]),known=ctx.names||[],W=ctx.words||[],far=[1e9,-1e9];let n=0; // far:場所の欄で、字のある幅
  for(const r of R){
    const q=r.q,y=q.y,p=pt(y),s=sl(y);r.g={x:xn(y),y,p,s};
    if(!r.k&&!r.V.length&&!r.P.length){const c={x:xn(y)+uk*p,y:y+s*uk*p,w:1.2*p,h:1.02*p,a:Math.atan(s)},v=await read(c);if(/休/.test(v.s)&&v.c>.5)r.k='休'} // 何も見つからない行は、勤怠の欄を読む
    const hit=t=>known.find(k=>k===t)||known.find(k=>base(k)===base(t)),same=hit(q.s);
    if(same){r.n=same;r.nc=1}
    else if(!known.length||q.c>.93&&q.s.length>1){r.n=q.s;r.nc=q.c} // はっきり読めた名前は、一覧になくてもそのまま使う
    else{let w=await word(q,known,2.2);
      if(!known.includes(w.s)){const c={...q,x:xn(y),w:nw,h:nh},v={...c,...await read(c)},z=hit(v.s);w=z?{s:z,c:.9}:await word(v,known,2.2);if(!known.includes(w.s)){const F=known.map(k=>[k,near(k,q.s,v.s)]).sort((a,b)=>b[1]-a[1]);w=F[0][1]>=.5&&F[0][1]>(F[1]?.[1]||0)?{s:F[0][0],c:.55}:{s:v.c>q.c&&KAN.test(v.s)?v.s:q.s,c:v.s===q.s?q.c:Math.min(.5,q.c)}}} // 氏名の一部しか囲めていないときは、列の幅で読み直す
      r.n=w.s;r.nc=w.c}
    if(!r.V.length&&r.k!=='休'){const d=cv*p,c={x:xn(y)+d,y:y+s*d+.14*p,w:1.5*p,h:1.02*p,a:Math.atan(s)},v={...c,...await read(c)};if(/\d/.test(v.s)&&v.c>.7)r.V.push({...v,miss:true})} // 見つからなかった欄は、あるはずの場所を読む
    r.v='';r.vc=r.V.length?.5:1;
    for(const v of r.V){const S=soft([...NUM.map(w=>[w,score(v,w)+(cars.size>7?cars.has(w)?1.5:-1.5:0)]),...['一','ー','-','—'].map(w=>[w,score(v,w)])]);const g=greedy(v),far=g-score(v,S[0][0]);if(far<4&&(!r.v||S[0][1]>r.vc)){r.v=/\d/.test(S[0][0])?S[0][0]:'ー';r.vc=S[0][1]*Math.min(1,Math.exp(1-far))}}
    r.P.sort((a,b)=>a.l-b.l);const T=[];for(const o of r.P){if(o.q.c<.35&&o.q.s.length<2)continue;const w=await word(o.q,W,2.6);if(!W.includes(w.s)&&FOOT.test(w.s))continue;T.push(w);far[0]=Math.min(far[0],o.l);far[1]=Math.max(far[1],o.l+o.q.w/p)}
    r.t=T.map(w=>w.s).join(' ');r.tc=T.length?Math.min(...T.map(w=>w.c)):1;
    if(r.k==='休'&&r.tc<.6){r.t='';r.tc=1}
    if(r.k==='休'||/^(タイキ|待機)$/.test(r.t)){if(r.vc<.9||r.v==='ー')r.v='';if(!r.v)r.vc=1} // 休みと待機の人に、車両の番号は無い
    say('step',{n:.85+.15*++n/R.length});
  }
  const top=N[0].y-.55*pt(N[0].y),H=L.filter(q=>q.y-sl(q.y)*(q.x-xn(q.y))<top&&!q.tall&&/[\d月日時]/.test(q.s.normalize('NFKC'))).sort((a,b)=>a.x-b.x).map(q=>q.s).join(' ').normalize('NFKC'),mo=/(\d{1,2})\s*月/.exec(H),d=/(\d{1,2})\s*日/.exec(H),wd=/日[^月火水木金土日\d]{0,4}([月火水木金土日])/.exec(H),tm=/(\d{1,2})\s*[:;.]?\s*([0-5]\d)\s*時/.exec(H)||/(\d{1,2})\s*[:;.]\s*([0-5]\d)/.exec(H);
  return{m:mo?+mo[1]:null,d:d&&+d[1]>0&&+d[1]<32?+d[1]:null,w:wd?wd[1]:'',at:tm&&+tm[1]<24&&+tm[2]<60?`${+tm[1]}:${tm[2]}`:'',cols:[[-nw/2/p0-.3,nw/2/p0+.3],[cv-1,cv+1],far[1]>far[0]?[far[0]-.3,Math.min(far[1]+.3,far[0]+7)]:[cv+2,cv+7]],rows:R.map(({n,nc,k,v,vc,t,tc,g})=>({n,nc,k,v,vc,t,tc,g})),head:H}; // cols:氏名、車両、場所の欄の範囲（行の間隔を 1 とする）
}
