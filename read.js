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
  let t='',s=0,n=0,l=0;const at=[];for(let i=0;i<T;i++){let m=0,k=i*N;for(let c=1;c<N;c++)if(p[k+c]>p[k+m])m=c;if(m&&m!==l){t+=chars[m];at.push([chars[m],i,p[k+m]]);s+=p[k+m];n++}l=m}
  return{s:t,c:n?s/n:0,p,T,N,tall,at};
}
/* 手書きで見分けにくい字。候補の言葉と比べるときは、似た字に読めていても合っているとみなす */
const LIKE={1:'lI|L',':':'.;：；・1',ア:'了マ',イ:'亻ィ1',ウ:'ワう',エ:'工ェユ',オ:'才',カ:'力刀',キ:'牛千午斗',ク:'ワタ久7ケ',グ:'クワ',ケ:'ク',コ:'ユ口コ',ゴ:'コ',サ:'廾',シ:'ツミ三',ジ:'ヅツシ三液減浅流冷波沈注',ス:'入又ヌ久ズ2人下',ダ:'タ夕グ',タ:'夕ダクヌ多',チ:'千于F手',ャ:'+十ヤやカ',ツ:'ッシ',ト:'卜',ド:'卜ト',ナ:'+十',ニ:'二',ヌ:'又',の:'四ノaoO八ハ',ノ:'の',ハ:'八',パ:'八ハバ',バ:'八ハパ',ピ:'ビヒ',ビ:'ピヒ',フ:'7ブ',ブ:'フ7',ぶ:'ふ3ろ',な:'矣E段家F#分たK',プ:'フ7',マ:'了',ユ:'コ',ラ:'う之フ3三つろ)）>57',リ:'り',ル:'儿',レ:'しLlV七ノ',ロ:'口0日2上',ン:'ソ',ー:'一-—',一:'ー-—',上:'土',平:'乎半干t',台:'合右石治始',小:'ハ',毛:'モ',山:'凵',A:'a4',B:'8',C:'(',D:'O0',E:'F三',W:'wVvnNいひ'},PAIR={イキ:'件仟什付仕',イス:'仏仅亿仇',タイ:'外',ハ゜:'パ',ャレ:'以叫似ル'},CUT={パ:[['1lI|/(（Cノ','1lI|/い','°゜0oO。○'],['ハ八い','°゜0oO。○'],['1lI|/ノ','9°゜0']],ぶ:[['3ろ）)ふ','.#、：，,:゛゙']],ク:[['1lI|ノ','7フワ']]}; // CUT:1字が、いくつかの字に分かれて見えるもの。「パ」が「11°」に、「ぶ」が「3.」に、「ク」が「17」に見える
const CRAM={ジャンプ台:[['2之二三ン','7フ','°゜℃%oO0','台oO0S日白合'],['2之二三ン','7フ','°゜℃%台']]}; // せまい所に詰めて書くと、いくつかの字が1字に見えるもの
const MARK={休:'体沐#升井',P:'pρ尸户戸マアァ7フ又ヌ了？?',A:'a4人八入∧H',タ:'夕ダク',イ:'亻ィ1',キ:'牛千午',待:'侍持',機:'械桟'}; // 勤怠の欄の印。「P」は、輪が閉じていないと「マ」や「7」に見える
const SHED={上:'土止ニ二工エ士±⊥1',北:'比化此壮兆地牝批业',柄:'朽杤栖枘桥杭桐梢構根柏柚栃杯枚術柿材村'}; // 格納の欄の字。車庫の頭の1字が書いてある
function forms(w,K=LIKE){ // 言葉を、1字ごとの候補の並びにする。続け字で1字に見えるものは、別の並びにする
  const one=c=>[c,K[c]||''],o=[[...w].map(one)],put=(k,A)=>{const i=w.indexOf(k);if(i>=0)o.push([...[...w.slice(0,i)].map(one),...A.map(s=>['',s]),...[...w.slice(i+k.length)].map(one)])};if(/.[ャュョ]./.test(w))o.push([...w.replace(/[ャュョ]/,'')].map(one));for(const k in PAIR)put(k,[PAIR[k]]);for(const A of CRAM[w]||[])o.push(A.map(s=>['',s]));for(const k in CUT)for(const A of CUT[k])put(k,A);
  return o.map(L=>L.map(([c,s])=>[...(ids.has(c)&&c?[[ids.get(c),1]]:[]),...[...s].filter(x=>ids.has(x)).map(x=>[ids.get(x),.5])]));
}
const FORM=new Map(),formOf=(w,K)=>{const k=(K===MARK?'*':K===SHED?'#':'')+w;let F=FORM.get(k);if(!F)FORM.set(k,F=forms(w,K).filter(f=>f.every(k=>k.length)));return F},score=(q,w,K)=>Math.max(-1e9,...formOf(w,K).map((f,i)=>ctc(q,f)-(i?.7:0)));
const SEP=/[、,，.・／/&＆+＋\s]/,PEN=/^[\x21-\x7e、。，．・･ー一丨丶ノン〃゛゜°´｀’”／]{1,3}$/;
function two(q,W){ // 1つの枠に言葉が2つあるとみて、いちばんありそうな組を選ぶ。A:t コマ目までで1つ目が終わる確からしさ　B:t コマ目からが2つ目である確からしさ
  const T=q.T,N=q.N,r={T,N,p:new Float32Array(T*N)},A=[],B=[],gap=[];for(let t=0;t<T;t++)r.p.set(q.p.subarray((T-1-t)*N,(T-t)*N),t*N);
  for(let t=0;t<T;t++){let v=q.p[t*N];for(const c of'、,，.・／/')if(ids.has(c))v+=q.p[t*N+ids.get(c)];gap.push(Math.log(Math.max(v,1e-9)));A.push([]);B.push([])}
  W.forEach((w,i)=>{const F=formOf(w).slice(0,4),one=(q,L,back)=>F.forEach((f,j)=>{const e=[];ctc(q,back?[...f].reverse():f,e);e.forEach((v,t)=>{const o=L[back?T-1-t:t];o[i]=Math.max(o[i]??-1e9,v-(j?.7:0)+pri(w))})});one(q,A);one(r,B,true)});
  const top=L=>{let b=0;for(let i=1;i<L.length;i++)if(L[i]>L[b])b=i;return b},a=A.map(top),b=B.map(top),sure=(L,i)=>1/L.reduce((s,v)=>s+Math.exp(v-L[i]),0);let best=null;
  for(let t=1;t<T-2;t++){let g=0;for(let u=t+1;u<T-1&&u<t+T*.4;g+=gap[u++]){const v=A[t][a[t]]+g+B[u][b[u]];if(!best||v>best.v)best={v,w:[W[a[t]],W[b[u]]],c:sure(A[t],a[t])*sure(B[u],b[u])}}}
  return best;
}
function ctc(q,F,E){ // 写真の文字が、並び F である確からしさ（CTC の前向き計算）　E:コマごとに、そこまでで終わる確からしさも入れる
  const L=[[[0,1]]];for(const k of F)L.push(k,L[0]);
  const S=L.length,lp=(t,s)=>{let v=0;for(const[k,m]of L[s])v+=m*q.p[t*q.N+k];return Math.log(Math.max(v,1e-9))},add=(a,b)=>{const m=Math.max(a,b);return m<-1e8?m:m+Math.log1p(Math.exp(-Math.abs(a-b)))};let a=new Float64Array(S).fill(-1e9);a[0]=lp(0,0);if(S>1)a[1]=lp(0,1);E?.push(add(a[S-1],a[S-2]));
  for(let t=1;t<q.T;t++){const b=new Float64Array(S);for(let s=0;s<S;s++){let v=a[s];if(s)v=add(v,a[s-1]);if(s>2&&s%2&&L[s][0][0]!==L[s-2][0][0])v=add(v,a[s-2]);b[s]=v+lp(t,s)}a=b;E?.push(add(a[S-1],a[S-2]))}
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
  const K=L.filter(q=>!q.tall&&KAN.test(q.s)&&!/^休$|機|^待$/.test(q.s));
  for(const a of K)for(const b of K){ // 字の間が空いた名前は、1字ずつに分かれることがある
    if(a===b||a.off||b.off||a.s.length+b.s.length>4||HEAD.test(a.s)||HEAD.test(b.s))continue;const h=Math.max(a.h,b.h),dx=b.x-a.x,dy=b.y-a.y-dx*Math.tan((a.a+b.a)/2),g=dx-(a.w+b.w)/2;
    if(dx>0&&g<1.4*h&&g>-.5*h&&Math.abs(dy)<.4*h&&Math.min(a.h,b.h)>.6*h){const q={x:(a.x-a.w/2+b.x+b.w/2)/2,y:(a.y+b.y)/2,w:dx+(a.w+b.w)/2,h,a:Math.atan2(b.y-a.y,dx)};Object.assign(a,q,await read(q));b.off=true}}
  const P=K.filter(q=>!q.off&&!HEAD.test(q.s)&&KAN.test(q.s)),known=new Set((ctx.names||[]).map(base));let best=null;
  for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++){const a=P[i],b=P[j],dy=b.y-a.y;if(Math.abs(dy)<a.h*.8)continue;const k=(b.x-a.x)/dy;if(Math.abs(k)>.45)continue;
    const I=P.filter(q=>Math.abs(q.x-a.x-k*(q.y-a.y))<.45*q.h),v=I.reduce((s,q)=>s+q.c+(known.has(base(q.s))?1:0),0);if(!best||v>best.v)best={v,I}}
  if(!best||best.I.length<4)return null;
  const N=best.I.sort((a,b)=>a.y-b.y),h=med(N.map(q=>q.h));return N.filter((q,i)=>!N.some((r,j)=>j!==i&&Math.abs(r.y-q.y)<.5*h&&(r.c>q.c||r.c===q.c&&j<i)));
}
const SURE=/^(パラ(ダイス)?|スカ(イライン)?)$/; // 読みちがえが少ないので、ほかの言葉よりはっきり合っていれば、確かめてもらわない所。うしろに読めていない字が残っている時は、確かめてもらう
const pri=w=>/^[A-E](-?[A-E])*$/.test(w)?-2.5:0; // 「DE」だけより「山DE」と書いてあることが多いので、迷うときは、前に字のあるほうをとる
async function word(q,W,ink,dual){ // 候補の言葉の中から選ぶ。どれとも合わないときは、読んだ字のまま返す　dual:言葉が2つ並んでいることもある
  if(q.w>1.7*q.h||q.s.length>2)W=W.filter(w=>w!=='W'); // 「W」は1字だけのとき
  const all=v=>W.map(w=>[w,score(v,w)]),sum=new Map(all(q)),V=[q],fair=n=>soft([...sum].map(([w,v])=>[w,v/n+pri(w)]));let S=fair(1);
  if(S[0]?.[1]<.97||sum.get(S[0]?.[0])<greedy(q)-3)for(const[a,b,c]of[[1.06,.86,0],[1.1,1.16,0],[1.04,1,.07],[1.04,1,-.07]]){const r={...q,w:q.w*a,h:q.h*b,y:q.y+c*q.h},v={...r,...await read(r)};V.push(v);for(const[w,x]of all(v))sum.set(w,sum.get(w)+x)} // 迷うときは、切り取り方を変えて読み直す
  const n=V.length;S=fair(n);const g=V.reduce((s,v)=>s+greedy(v),0)/n,b=S[0],far=b?(g-sum.get(b[0])/n)/Math.max(1,b[0].length,q.s.length):1e9; // far:読んだ字との、1字あたりの差
  if(b)for(const s of S.slice(1,4))if(s[0].replace(/ノ/g,'の')===b[0].replace(/ノ/g,'の'))b[1]+=s[1]; // 「上の平」と「上ノ平」は同じ
  if(b&&S[1]&&/^[ァ-ヶー]+$/.test(b[0]+S[1][0])&&(b[0].startsWith(S[1][0])||S[1][0].startsWith(b[0])))b[1]+=S[1][1]; // 「パラ」と「パラダイス」で迷っても、同じ所
  if(dual&&(far>1||b&&q.s.length>b[0].length+1)&&q.w>1.7*q.h){const D=V.map(v=>two(v,W)).filter(Boolean),K=new Map();for(const d of D){const k=d.w.join(' '),e=K.get(k)||{k,n:0,v:0,c:0,l:d.w.join('').length};e.n++;e.v+=d.v;e.c+=d.c;K.set(k,e)}
    const e=[...K.values()].sort((a,b)=>b.n-a.n||b.v/b.n-a.v/a.n)[0],f=e&&(g-e.v/e.n)/Math.max(e.l,q.s.length);const more=e?e.v/e.n-sum.get(b[0])/n:0,long=q.s.length>b[0].length+1&&f<.3;if(e&&e.n*2>n&&f<1.3&&more>(long?1:4))return{s:e.k,c:e.c/e.n*Math.min(more>4?1:.6,Math.exp(1-f)),far:f,top:S.slice(0,3)}} // 1つの言葉とみるより、はっきり合うときだけ。差が小さいときは、確かめてもらう
  const rest=dual&&b&&q.s.length>Math.max(...formOf(b[0]).map(f=>f.length))+1; // 言葉のほかに、読めていない字が残っている
  if(b&&far<1.7&&!rest&&b[1]>.5&&SURE.test(b[0]))return{s:b[0],c:Math.max(.9,b[1]),far,top:S.slice(0,3)};
  return{s:b&&far<ink?b[0]:kata(q.s),c:b&&far<ink?b[1]*Math.min(rest?.6:1,Math.exp(1.2-far)):Math.min(q.c>.85&&/[^\d\W]|[぀-鿿]/.test(q.s)&&!/\d/.test(q.s)?.7:.5,q.c),far,top:S.slice(0,3)};
}
const uniq1=A=>[...new Set(A)].filter(Boolean);
async function timed(q,W){ // 「7:00 ジャンプ台」のように、時刻のうしろに場所が続く書き方。時刻の終わりで切って、別々に読む。「パラ」が数字に見えることもあるので、言葉として読めた時は使わない　戻り値:[時刻, 場所]
  if(q.tall||q.w<2.2*q.h||!/\d.*[\d時]/.test(q.s))return null;const a=await word(q,W,2.6,true);if(a.c>=.65&&a.s.split(' ').every(w=>W.includes(w)))return null;
  const T=/^\D?\d{1,2}(.?[0-5][05]|時半?)$/,C=[],cut=(u,v,w=0)=>({...q,x:q.x+((u+v)/2-.5)*q.w*Math.cos(q.a),y:q.y+((u+v)/2-.5)*q.w*Math.sin(q.a),w:(v-u)*q.w+w,tall:false});
  for(const[a,b,c]of[[1,1,0],[1.06,.86,0],[1.1,1.16,0],[1.04,1,.07],[1.04,1,-.07]]){const r={...q,w:q.w*a,h:q.h*b,y:q.y+c*q.h},v=await read(r),A=v.at;let k=0,t='';A.forEach((e,i)=>{t+=e[0].normalize('NFKC');if(i>1&&i<A.length-1&&T.test(t))k=i});if(k)C.push((((A[k][1]+A[k+1][1])/2+.5)/v.T-.5)*a+.5)}
  if(C.length<2)return null;const m=med(C),e=.16*q.h/q.w,V=[];for(const[d,b]of[[0,1],[e,1],[-e,1],[0,.86],[0,1.14],[e/2,1.06]]){const v=await read({...cut(0,clamp(m+d,.1,.9)),h:q.h*b}),s=v.s.normalize('NFKC');V.push([/^\D?(\d{1,2}\s*[:;.,・]\s*[0-5][05]|\d{1,2}時半?)\D?$/.test(s)?HM(s):'',v,/時/.test(s)])}
  const t=uniq1(V.map(e=>e[0])).find(t=>V.filter(e=>e[0]===t).length>1&&V.filter(([u,v,j])=>u===t||!j&&greedy(v)-score(v,t)<1.8).length>4);if(!t)return null;const Z=[];
  for(const d of[0,e,-e]){const r=cut(clamp(m+d,.1,.9),1),v={...r,...await read(r)};if(!v.s)continue;Z.push(await word(v,W,2.6,true))}
  const on=u=>u.s.split(' ').every(w=>W.includes(w)),n=u=>Z.filter(v=>v.s===u.s).length,z=Z.sort((a,b)=>on(b)-on(a)||n(b)-n(a)||b.c-a.c)[0];if(!z)return null; // 切る所を少しずらしても、同じ場所に読めた時だけ、確かとする
  return[{s:t,c:.9,t:true},{...z,c:n(z)>1?z.c:Math.min(.5,z.c)}];
}
async function parts(q,W){ // 「、」や「・」で区切って並べてあるときは、そこで枠を分ける　word:分ける前に、もう言葉として読めているもの
  const dot=/[、,，・･&＆]/,I=q.tall?[]:q.at.filter(([c,t,p],i,A)=>dot.test(c)&&p>.4&&i&&i<A.length-1).map(e=>(e[1]+.5)/q.T);if(!I.length)return[q];
  const E=[0,...I,1],m=.7/q.T,o=[];for(let i=0;i<=I.length;i++){const a=E[i]+(i?m:0),b=E[i+1]-(i<I.length?m:0),d=((a+b)/2-.5)*q.w,r={x:q.x+d*Math.cos(q.a),y:q.y+d*Math.sin(q.a),w:(b-a)*q.w,h:q.h,a:q.a};if(r.w<.35*q.h)continue;const v=await read(r),C=q.at.filter(e=>!dot.test(e[0])&&e[1]/q.T>=a-.5/q.T&&e[1]/q.T<=b),t=C.map(e=>e[0]).join('');if(v.s||t)o.push({...r,...v,...(W.includes(t)?{word:t,wc:C.reduce((s,e)=>s+e[2],0)/C.length}:{})})}
  return o.length?o:[q];
}
async function mark(q,W=['休','P','A','タイキ','待機'],K=MARK){ // 勤怠や格納の欄の印を選ぶ。切り取り方を変えて何度か読み、どれとも合わなければ ''
  const sum=new Map(W.map(w=>[w,0]));let g=0,n=0;
  for(const[a,b,c]of[[1,1,0],[1.5,1.12,0],[1.15,.9,.05],[1.25,1.05,-.06]]){const r={...q,w:q.w*a,h:q.h*b,y:q.y+c*q.h},v=await read(r);if(!v.s)continue;n++;g+=greedy(v);for(const w of W)sum.set(w,sum.get(w)+score(v,w,K))}
  if(!n)return{s:'',c:0};const S=soft([...sum].map(([w,v])=>[w,v/n])),far=(g-sum.get(S[0][0]))/n/S[0][0].length;return{s:far<1.9?S[0][0]:'',c:S[0][1]*Math.min(1,Math.exp(1.2-far)),far};
}
function ink(q){ // その枠の中に、何か書いてあるか。紙より暗い点のかたまりを探す。表の罫線は数えない
  const N=clamp(Math.round(q.h/1.9),24,64),V=[],c=Math.cos(q.a||0),s=Math.sin(q.a||0);for(let j=0;j<N;j++)for(let i=0;i<N;i++){const u=((i+.5)/N-.5)*.84*q.w,v=((j+.5)/N-.5)*.84*q.h,o=(clamp(Math.round(q.y+u*s+v*c),0,im.h-1)*im.w+clamp(Math.round(q.x+u*c-v*s),0,im.w-1))*4;V.push(.3*im.px[o]+.6*im.px[o+1]+.1*im.px[o+2])}
  const bg=[...V].sort((a,b)=>a-b)[Math.floor(V.length*.7)],D=V.map(v=>v<.8*bg);for(let k=0;k<N;k++){let a=0,b=0;for(let i=0;i<N;i++){a+=D[k*N+i];b+=D[i*N+k]}for(let i=0;i<N;i++){if(a>.6*N)D[k*N+i]=false;if(b>.8*N)D[i*N+k]=false}}
  for(let k=0;k<D.length;k++){if(!D[k])continue;D[k]=false;const Q=[k];let n=0,x0=N,x1=0,y0=N,y1=0;while(Q.length){const e=Q.pop(),x=e%N,y=(e-x)/N;n++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);for(let b=-1;b<2;b++)for(let a=-1;a<2;a++){const X=x+a,Y=y+b;if(X>=0&&X<N&&Y>=0&&Y<N&&D[Y*N+X]){D[Y*N+X]=false;Q.push(Y*N+X)}}}
    if(n>.008*V.length&&y1-y0>.22*N&&x1-x0>.06*N&&!((x0<2||x1>N-3)&&x1-x0<.14*N))return true} // 端に沿った細い縦のかたまりは罫線
  return false;
}
function boxed(q){ // 時刻を四角で囲んであるとき、囲みのたて線を「1」と読んでいないか（「2:30」が「12:30」になる）。いちばん左の字が「1」の形でなく、その左に、字より長いたて線があれば true
  const h=q.h,x0=-q.w/2-1.05*h,k=Math.min(1.5,640/(q.w+1.3*h)),W=Math.round((q.w+1.3*h)*k),H=Math.round(2.5*h*k),c=Math.cos(q.a),s=Math.sin(q.a),V=new Float32Array(W*H),C=new Float32Array(W*H),I=new Float64Array((W+1)*(H+1)),D=new Uint8Array(W*H),S=[];
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){const u=x0+(i+.5)/k,v=((j+.5)/H-.5)*2.5*h,o=(clamp(Math.round(q.y+u*s+v*c),0,im.h-1)*im.w+clamp(Math.round(q.x+u*c-v*s),0,im.w-1))*4,a=im.px[o],b=im.px[o+1],d=im.px[o+2],n=j*W+i;V[n]=.3*a+.6*b+.1*d;C[n]=(Math.max(a,b,d)-Math.min(a,b,d))/Math.max(a,b,d,1);I[(j+1)*(W+1)+i+1]=V[n]+I[j*(W+1)+i+1]+I[(j+1)*(W+1)+i]-I[j*(W+1)+i]}
  const e=Math.max(3,Math.round(.45*h*k)),cm=med(C);for(let j=0;j<H;j++)for(let i=0;i<W;i++){const a=Math.max(0,i-e),b=Math.min(W,i+e+1),y=Math.max(0,j-e),z=Math.min(H,j+e+1),m=(I[z*(W+1)+b]-I[y*(W+1)+b]-I[z*(W+1)+a]+I[y*(W+1)+a])/((b-a)*(z-y));D[j*W+i]=V[j*W+i]<.9*m?1:0} // まわりの明るさと比べて、線のある所を拾う。影やしわは拾わない
  const E=D.map((d,n)=>d||C[n]>cm+.05?1:0); // 色の付いた線は、薄くても拾う
  for(let t=0;t<D.length;t++){if(!D[t])continue;D[t]=0;const Q=[t],b={n:0,x0:W,x1:0,y0:H,y1:0};while(Q.length){const e=Q.pop(),x=e%W,y=(e-x)/W;b.n++;b.x0=Math.min(b.x0,x);b.x1=Math.max(b.x1,x);b.y0=Math.min(b.y0,y);b.y1=Math.max(b.y1,y);for(let v=-1;v<2;v++)for(let u=-1;u<2;u++){const X=x+u,Y=y+v;if(X>=0&&X<W&&Y>=0&&Y<H&&D[Y*W+X]){D[Y*W+X]=0;Q.push(Y*W+X)}}}
    b.w=b.x1-b.x0+1;b.h=b.y1-b.y0+1;if(b.n>.3*h*k&&b.h>.25*h*k&&b.y0<H/2&&b.y1>H/2&&b.h<.95*h*k&&b.w<1.5*h*k)S.push(b)}
  const N=S.filter(b=>(b.x0+b.x1)/2/k+x0>-.42*q.w&&(b.x0+b.x1)/2/k+x0<.5*q.w);if(N.length<2)return false;const dh=med(N.map(b=>b.h)),g=S.filter(b=>b.h>.6*dh&&b.h<1.3*dh&&b.x1/k+x0>-.5*q.w).sort((a,b)=>a.x0-b.x0)[0];if(!g||g.w<.42*g.h)return false;
  let L=new Uint16Array(g.x0),top=0;for(let j=0;j<H;j++){const M=new Uint16Array(g.x0);for(let i=0;i<g.x0;i++)if(E[j*W+i]){M[i]=1+Math.max(L[i],L[i-1]||0,L[i+1]||0);top=Math.max(top,M[i])}L=M} // 少し傾いていても、上から下へ続いている線の長さ
  self.dbgBox?.({k,h:h*k,dh,g,top,W,H,cm});return top>1.3*dh;
}
const HM=t=>{t=t.normalize('NFKC');const m=/(?<!\d)(\d{1,2})\s*[:;.,・'’]\s*([0-5]\d)/.exec(t)||/(?<!\d)(\d{1,2})([0-5]\d)\s*(?=時)/.exec(t),h=m||/(?<!\d)(\d{1,2})\s*時\s*(半)?/.exec(t);return h&&+h[1]<24&&!(m&&h[2]%5)?`${+h[1]}:${m?h[2]:h[2]?'30':'00'}`:''};
async function bent(q,V){ // 「2:90」のように、ありえない分に読めたとき。その字の所で、0から5のうち、はっきりいちばんありそうな数字をとる
  const S=new Map();let n=0,key='';for(const[a,b,c]of V){const v=await read({...q,w:q.w*a,h:q.h*b,y:q.y+c*q.h}),m=/(?<!\d)(\d{1,2})\s*[:：;.,・]\s*[6-9]([05])(?!\d)/.exec(v.s),k=m&&+m[1]<24?m[1]+':?'+m[2]:'';if(!k||key&&k!==key)continue;key=k;n++;const i=v.at[m.index+m[0].length-2][1];for(const d of'012345')S.set(d,(S.get(d)||0)+Math.log(Math.max(v.p[i*v.N+ids.get(d)],1e-7)))}
  if(n<V.length-1)return'';const A=[...S].sort((a,b)=>b[1]-a[1]);return(A[0][1]-A[1][1])/n>1.5?key.replace('?',A[0][0]):'';
}
async function clock(L){ // 出勤の時刻。頭に「?」が付くのは、確かめてもらう時刻。表の上の「時 出勤」の前にある。何度か読んで、同じ時刻になったときだけ返す　L:表より上の、字のある枠（左から）
  const vote=async(q,V,f)=>{const o=[];for(const[a,b,c]of V){const r={...q,w:q.w*a,h:q.h*b,y:q.y+c*q.h},t=HM(f((await read(r)).s));if(t)o.push(t)}const t=o.find(t=>o.filter(u=>u===t).length*2>V.length);return t||''},V=[[1,1,0],[1.05,.88,0],[1.08,1.15,0],[1.03,1,.06],[1.03,1,-.06]];
  const D=L.find(q=>/日/.test(q.s)),x0=D?D.x+D.w*.2:-1e9,F=L.filter(q=>q.x>(D?D.x:L[0].x)&&/[出勤]/.test(q.s)&&!/勤怠/.test(q.s)),E=F.find(q=>/出/.test(q.s))||F.at(-1),near=E?L.filter(q=>q!==E&&q!==D&&q.x>x0&&q.x<E.x&&Math.abs(q.y-E.y-(q.x-E.x)*Math.tan(E.a))<1.1*E.h&&/\d/.test(q.s)):L.filter(q=>q!==D&&q.x>x0&&/\d\s*[:;.：]\s*\d/.test(q.s));
  let dim='';for(const q of[E,...near].filter(q=>q&&/\d/.test(q.s))){const f=s=>q!==E&&/^\D{0,1}\d{1,4}\D{0,1}$/.test(s.normalize('NFKC'))?s+'時':s,t=HM(f(q.s)),v=t&&q.c>.86?t:await vote(q,V,f);if(!v){dim||=await bent(q,V);continue}
    const l=[];for(const e of[.45,.7,.95]){const r={...q,w:q.w+e*q.h,x:q.x-e*q.h/2*Math.cos(q.a),y:q.y-e*q.h/2*Math.sin(q.a)};l.push(HM(f((await read(r)).s)))}const u=l.find(t=>t&&t!==v&&l.filter(x=>x===t).length>1); // 「16:00」の1が離れていて、「6:00」だけを囲むことがある。左へ広げて読み直す
    const z=!u||u.length<v.length?v:u.endsWith(v)?u:'';return/^1\d:/.test(z)&&boxed(q)?z.slice(1):z} // 「3」や「300」だけの枠は、続く「時」を補って読む
  if(dim)return'?'+dim;if(!E)return'';const w=4.6*E.h,q={x:E.x-(E.w/2+w/2-.2*E.h)*Math.cos(E.a),y:E.y-(E.w/2+w/2-.2*E.h)*Math.sin(E.a),w,h:1.25*E.h,a:E.a}; // 薄くて見つからなかったときは、あるはずの場所を読む
  return ink(q)&&!/\d/.test(E.s)?vote(q,V.slice(0,3),s=>/時/.test(s)?s:s+'時'):'';
}
const KANA={口:'ロ',夕:'タ',力:'カ',工:'エ',二:'ニ',八:'ハ',卜:'ト',千:'チ',一:'ー',了:'ア',才:'オ',又:'ヌ'},kata=s=>[...s].map((c,i,A)=>KANA[c]&&[A[i-1],A[i+1]].some(x=>/[ァ-ヶー]/.test(x||''))?KANA[c]:c).join(''); // 片仮名にはさまれた、形の同じ漢字を直す
const NUM=[...Array(99)].map((_,i)=>String(i+1)),BAR=/^[一ー\-—_~ 　]*$/;
async function car(v,cars,own=[],miss){ // 車両の番号　own:その人がいつも乗る車両。いつもの番号と読めたら確かとし、違う番号は、何度読んでも同じときだけ確かとする。「18」が「14」に見えることがある
  const all=v=>new Map([...NUM.map(w=>[w,score(v,w)+(cars.size>7?cars.has(w)?1.5:-1.5:0)]),...['一','ー','-','—'].map(w=>[w,score(v,w)])]),is=w=>/\d/.test(w)?w:'ー',one=v=>{const m=all(v),S=soft([...m]),g=greedy(v);return{v,m,g,w:is(S[0][0]),p:S[0][1],far:g-score(v,S[0][0])}},a=one(v);if(a.far>=4)return null;
  const c=a.p*Math.min(miss||a.g<-.4?.7:1,Math.exp(1-a.far));if(a.w==='ー'||c>=(own.includes(a.w)?.75:own.length?.97:.9))return{w:a.w,c};
  const R=[a];for(const[x,y,d]of[[1.08,.88,0],[1.12,1.14,0],[1.06,1,.07],[1.06,1,-.07],[1.25,1,0]]){const r={...v,w:v.w*x,h:v.h*y,y:v.y+d*v.h};R.push(one({...r,...await read(r)}))} // 切り取り方を変えて、読み直す
  const n=R.length,av=f=>R.reduce((s,r)=>s+f(r),0)/n,g=av(r=>r.g),M=[...a.m.keys()].map(w=>[w,av(r=>Math.max(r.m.get(w),r.g-14))]),S=soft(M),w=is(S[0][0]),p=S[0][1],k=R.filter(r=>r.w===w).length,far=g-av(r=>score(r.v,S[0][0])),po=Math.max(0,...S.filter(e=>own.includes(e[0])).map(e=>e[1]));
  if(own.includes(w)?k>=n-2&&p>.6&&far<1.6:w!=='ー'&&k===n&&far<1.2&&p>.99&&po<1e-3&&g>-.3)return{w,c:.9};
  const u=soft(M.map(([w,v])=>[w,v+(own.includes(w)?5:0)]))[0][0];return{w:is(u),c:Math.min(.7,Math.max(1,k)/n)};
}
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
  const nw=med(N.map(q=>q.w)),nh=med(N.map(q=>q.h)),R=N.map(q=>({q,k:'',h:'',hc:1,V:[],P:[],M:[]})),rest=L.filter(q=>!q.off&&!has(q)&&q.w>.3*pt(q.y)&&q.h<2.2*pt(q.y)).map(q=>({q,...at(q)})),num=t=>/^[0-9０-９一ー\-—]{1,3}$/.test(t),dg=rest.filter(o=>o.r>=0&&o.u>1&&/\d/.test(o.q.s)&&num(o.q.s)).map(o=>o.u).sort((a,b)=>a-b),cv=med(dg.map(u=>dg.filter(x=>Math.abs(x-u)<.6)).sort((a,b)=>b.length-a.length||a[0]-b[0])[0]||[])||3.2; // cv:車両の番号がいちばん多く並ぶ列
  for(const o of rest){if(o.r<0)continue;const r=R[o.r];if(o.u<-1.2&&/休/.test(o.q.s)&&o.u>-4||o.u<-.3&&/休./.test(o.q.s)){r.k='休';r.u=o.u<-1.8?o.u:null}else if(Math.abs(o.u-cv)<1&&o.l<cv){const g=pt(o.q.y);if(o.q.h>1.5*g){const y=o.q.y-sl(o.q.y)*o.u*g;for(const x of R)if(Math.abs(x.q.y+.14*g-y)<o.q.h/2-.2*g)x.tall=true}else r.V.push(o.q)}else if(o.l>cv+.5)r.P.push(o);else if(o.u<-1.2&&o.u>-3.2&&!HEAD.test(o.q.s))r.M.push(o)}
  /* 右端の「格納」の欄。見出しの場所から決め、見出しが読めないときは、車庫の字が縦に並ぶ所を探す。gx:その高さでの欄の中心 */
  const uo=q=>(q.x-xn(q.y))/pt(q.y),gh=L.filter(q=>!q.tall&&/[格納]/.test(q.s)&&q.y<N[0].y).map(q=>{const T=q.at.filter(e=>'格納'.includes(e[0])).map(e=>(e[1]+.5)/q.T);return{x:q.x+((T[0]+T.at(-1))/2-.5)*q.w,y:q.y}}).find(q=>uo(q)>cv+5),one=rest.filter(o=>o.r>=0&&o.u>cv+5&&o.q.w<1.9*pt(o.q.y)),sat=one.filter(o=>/^[上土北比柄朽]$/.test(o.q.s)),gu=gh?uo(gh):(u=>u.length>3?med(u):NaN)(med(sat.map(a=>a.u))>0?sat.filter(o=>Math.abs(o.u-med(sat.map(a=>a.u)))<.6).map(o=>o.u):[]);let gx=null;
  if(gu>0){const I=one.filter(o=>Math.abs(o.u-gu)<.9&&o.q.s.length<3).map(o=>[o.q.y,o.q.x-xn(o.q.y)]),f=I.length>3?fit([...I,...(gh?[[gh.y,gh.x-xn(gh.y)]]:[])],p0*.1):y=>gu*pt(y);gx=y=>xn(y)+f(y)}
  if(gx)for(const r of R){const P=[];r.B=[];for(const o of r.P){const q=o.q,p=pt(q.y),g=(gx(q.y)-xn(q.y))/p,e=o.l+q.w/p;if(o.l>g-.78){r.B.push(q);continue}if(e<g-.35){P.push(o);continue}
    const part=(a,b)=>{const d=(a+b-o.l-e)/2*p,c={x:q.x+d*Math.cos(q.a),y:q.y+d*Math.sin(q.a),w:(b-a)*p,h:q.h,a:q.a};return read(c).then(v=>({...c,...v}))};if((g-.54-o.l)*p>.4*q.h)P.push({...o,q:await part(o.l,g-.54)});r.B.push(await part(g-.5,Math.min(e+.06,g+.64)))}r.P=P} // 場所の字と格納の字が、1つの枠にまとまっているときは、欄の境で切る
  const kh=L.find(q=>/勤怠/.test(q.s)&&q.y<N[0].y&&!q.tall),kt=kh?.at.filter(e=>'勤怠'.includes(e[0])).map(e=>(e[1]+.5)/kh.T),uk=med(R.filter(r=>r.u).map(r=>r.u))||(kh?(kh.x+((kt[0]+kt.at(-1))/2-.5)*kh.w-xn(kh.y))/pt(kh.y):0)||-2.3,cars=new Set(ctx.cars||[]),known=ctx.names||[],W=ctx.words||[],far=[1e9,-1e9];let n=0; // far:場所の欄で、字のある幅
  for(const r of R){
    const q=r.q,y=q.y,p=pt(y),s=sl(y);r.g={x:xn(y),y,p,s};
    if(!r.k&&r.V.every(v=>BAR.test(v.s))&&!r.P.length){const c={x:xn(y)+uk*p,y:y+s*uk*p,w:1.2*p,h:1.02*p,a:Math.atan(s)},v=await read(c);if(/休/.test(v.s)&&v.c>.5)r.k='休'} // 何も見つからない行は、勤怠の欄を読む
    if(!r.k){const c={x:xn(y)+uk*p,y:y+s*uk*p,w:p,h:p,a:Math.atan(s)},wet=ink(c),b=r.M.map(o=>({...o,d:Math.abs(o.u-uk)})).filter(o=>o.d<(wet?.62:.4)&&o.q.h<1.7*p).sort((a,b)=>a.d-b.d)[0]?.q,m=b||wet?await mark(b||c):null; // 半日の休みと待機の印。字の枠が見つからなくても、書いた跡があれば読む
      if(m?.s&&(b||m.c>.6)){if(m.s==='P'||m.s==='A'){r.h=m.s;r.hc=m.c}else if(m.c>.6)r.k=m.s==='休'?'休':'待機'}
      if(b&&!r.k&&!r.h&&!r.P.length&&r.V.every(v=>BAR.test(v.s))){r.k='休';r.hc=.5}} // 車両も場所もなく、勤怠の欄に何か書いてあるのに読めない行は、休みとみて確かめてもらう
    const hit=t=>known.find(k=>k===t)||known.find(k=>base(k)===base(t)),same=hit(q.s);
    if(same){r.n=same;r.nc=1}
    else if(!known.length||q.c>.93&&q.s.length>1){r.n=q.s;r.nc=q.c} // はっきり読めた名前は、一覧になくてもそのまま使う
    else{let w=await word(q,known,2.2);
      if(!known.includes(w.s)){const c={...q,x:xn(y),w:nw,h:nh},v={...c,...await read(c)},z=hit(v.s);w=z?{s:z,c:.9}:await word(v,known,2.2);if(!known.includes(w.s)){const F=known.map(k=>[k,near(k,q.s,v.s)]).sort((a,b)=>b[1]-a[1]);w=F[0][1]>=.5&&F[0][1]>(F[1]?.[1]||0)?{s:F[0][0],c:.55}:{s:v.c>q.c&&KAN.test(v.s)?v.s:q.s,c:v.s===q.s?q.c:Math.min(.5,q.c)}}} // 氏名の一部しか囲めていないときは、列の幅で読み直す
      r.n=w.s;r.nc=w.c}
    if(!r.V.length&&!r.k){const d=cv*p,c={x:xn(y)+d,y:y+s*d+.14*p,w:1.5*p,h:1.02*p,a:Math.atan(s)},v={...c,...await read(c)};if(r.P.length||r.tall?/[\dlIL|]/.test(v.s)&&v.c>.4:/\d/.test(v.s)&&v.c>.7)r.V.push({...v,miss:true});else if((r.P.length||r.tall&&!BAR.test(v.s))&&ink(c))r.vc0=.5} // 見つからなかった欄は、あるはずの場所を読む
    r.v='';r.vc=r.V.length?.5:r.vc0||1;
    for(const v of r.V){const x=await car(v,cars,(ctx.own||{})[r.n],v.miss);if(x&&(!r.v||x.c>r.vc)){r.v=x.w;r.vc=x.c}} // miss:あるはずの場所を読んだもの
    r.P.sort((a,b)=>a.l-b.l);const T=[];for(const o of r.P){if(o.q.c<.35&&o.q.s.length<2)continue;const z=await timed(o.q,W);for(const q of z||await parts(o.q,W)){const w=z?q:q.word?{s:q.word,c:q.wc}:await word(q,W,2.6,true);if(!w.s||!w.t&&!W.includes(w.s)&&FOOT.test(w.s))continue;w.o=o.q;T.push(w);far[0]=Math.min(far[0],o.l);far[1]=Math.max(far[1],o.l+o.q.w/p)}}
    const on=w=>w.s.split(' ').every(s=>W.includes(s));if(T.some(on))for(let i=T.length;i--;){const{o}=T[i];if(!on(T[i])&&o.h<.75*p&&o.w<1.05*p&&PEN.test(o.s)&&!/[A-Z]|\d.|.\d|^.[-ー一].$/.test(o.s)&&(o.c<.5||!/\d/.test(o.s)))T.splice(i,1)} // 場所の横の、読めないほど小さい線や点は、字ではなく、ペンの跡とみる。大文字や「2-3」のような字は残して、確かめてもらう
    r.t=T.map(w=>w.s).join(' ');r.tc=T.length?Math.min(...T.map(w=>w.c)):1;
    if(r.k&&r.tc<.6){r.t='';r.tc=1}if(!r.k&&/^(自宅)?(タイキ|待機)$/.test(r.t))r.k='待機';
    if(r.k){if(r.vc<.9||r.v==='ー')r.v='';if(!r.v)r.vc=1} // 休みと待機の人に、車両の番号は無い
    r.b='';r.bc=1;if(gx){const x=gx(y),cy=y+s*(x-xn(y))+.14*p,b=r.B.filter(q=>Math.abs(q.y-cy)<.62*p&&!/[格納]/.test(q.s)).sort((a,b)=>Math.abs(a.y-cy)-Math.abs(b.y-cy))[0];r.g.u=(x-xn(y))/p; // 字の枠が見つからない欄は、空とみる。罫線の重なりが「上」に見えるので、枠のない所は読まない
      if(!r.k&&b){const m=await mark(b,['上','北','柄'],SHED);if(m.s){r.b=m.s;r.bc=m.c}else if(b.s){r.b=b.s.slice(0,2);r.bc=.5}}} // 決まった字のどれとも合わないときは、読んだ字のまま出して、確かめてもらう
    say('step',{n:.85+.15*++n/R.length});
  }
  if(far[1]>far[0])for(const r of R)if(!r.t&&!r.k&&r.V.length&&r.tc===1){const{x,y,p,s}=r.g,d=(far[0]+1)*p;if(ink({x:x+d,y:y+s*d+.14*p,w:2*p,h:1.02*p,a:Math.atan(s)}))r.tc=.5} // 場所を読めていないのに、書いた跡があるときは、確かめてもらう
  const top=N[0].y-.55*pt(N[0].y),HL=L.filter(q=>q.y-sl(q.y)*(q.x-xn(q.y))<top&&!q.tall).sort((a,b)=>a.x-b.x),H=HL.filter(q=>/[\d月日時]/.test(q.s.normalize('NFKC'))).map(q=>q.s).join(' ').normalize('NFKC').replace(/[(|lI\/!\\\[]\s*(?=[0-2]\s*月)/g,'1').replace(/(月\s*)[(|lI\/!\\\[]\s*(?=\d\s*日)/g,(m,a)=>a+'1'),at0=await clock(HL),mo=/(\d{1,2})\s*月/.exec(H),d=/(\d{1,2})\s*日/.exec(H),wd=/日[^月火水木金土日\d]{0,4}([月火水木金土日])/.exec(H);
  return{m:mo?+mo[1]:null,d:d&&+d[1]>0&&+d[1]<32?+d[1]:null,w:wd?wd[1]:'',at:at0.replace('?',''),dim:at0[0]==='?',cols:[[-nw/2/p0-.3,nw/2/p0+.3],[cv-1,cv+1],far[1]>far[0]?[far[0]-.3,Math.min(far[1]+.3,far[0]+7)]:[cv+2,cv+7]],shed:!!gx,rows:R.map(({n,nc,k,h,hc,v,vc,t,tc,b,bc,g})=>({n,nc,k,h,hc,v,vc,t,tc,b,bc,g})),head:H}; // cols:氏名、車両、場所の欄の範囲（行の間隔を 1 とする）
}
