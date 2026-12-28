// 雪面の高さを、前の日と比べる計算
// iPhoneの高度は、日によっても、同じ日の中でも、ゆっくりずれる。2日分をまとめて最小二乗法で解き、ずれを取り除いてから比べる
// ・同じ日に同じ所を何度も通ったときの違いから、ずれの大きさと、変わる速さを見積もる
// ・始業と終業に止めていた場所が両方の日で同じなら、そこの高さは変わらないとみなして、基準にする
// ・水平の位置のずれと、位置に対する高度の遅れも、斜面では高さの違いになるので、一緒に解く
// 出てくる誤差は1シグマ（3回に2回はその幅に入る）。高さの変化は1日に50cmくらいまでという見込みを入れてあるので、測位が悪い日は、差が0に近づいて誤差が大きく出る
const HT=(()=>{
const CELL=8,PARK=-1,OUT=-2,N7=7; // 8m四方を同じ場所とみなす　PARK:止めていた場所　OUT:コースの外
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),key=(x,y)=>(Math.floor(x/CELL)+4096)*8192+Math.floor(y/CELL)+4096,cx=c=>(Math.floor(c/8192)-4096+.5)*CELL,cy=c=>(c%8192-4096+.5)*CELL;
const med=L=>{const a=Float64Array.from(L).sort();return a.length?a[a.length>>1]:NaN};
let at=0;const rest=async()=>{if(performance.now()-at>14){await new Promise(r=>setTimeout(r));at=performance.now()}}; // 画面が止まらないように、少しずつ計算する

function read(log,env){ // 1日分の記録（app.js の「高度の記録」の形）を、計算に使う形にする。r:測った雪面の高さから、地図の標高を引いた値
  const D=log.d,I=[];for(let i=0;i+N7<=D.length;i+=N7)if(D[i+4]<=150&&D[i+5]<=300)I.push(i);I.sort((a,b)=>(D[a]&65535)-(D[b]&65535));
  const o={n:0};for(const k of['t','x','y','r','ex','ey','w','q','gx','gy','err','rw','va'])o[k]=new Float64Array(I.length);for(const k of['c','k','j','se','pl'])o[k]=new Int32Array(I.length);const E=[],H=[];
  for(const i of I){const x=D[i+1]/10,y=D[i+2]/10,e=env.elev(x,y);if(e==null)continue;const n=o.n++;o.t[n]=D[i]&65535;o.x[n]=x;o.y[n]=y;o.r[n]=D[i+3]/10-log.h-e;E.push(e);H.push(D[i+4]/10);o.va[n]=D[i+5]/10;o.c[n]=key(x,y);o.k[n]=env.courseAt(x,y);if(o.k[n]<0)o.k[n]=OUT;
    const g=(a,b)=>(env.elev(x+a,y+b)??e)-(env.elev(x-a,y-b)??e);o.ex[n]=g(10,0)/20;o.ey[n]=g(0,10)/20}
  const n=o.n;if(n<40)return null;for(const k in o)if(k!=='n')o[k]=o[k].subarray(0,n);
  for(let i=0;i<n;i++){const a=Math.max(0,i-2),b=Math.min(n-1,i+2),s=o.t[b]-o.t[a];o.w[i]=s>1&&s<60?clamp((E[b]-E[a])/s,-3,3):0}
  o.ha=med(H);o.park=[[1,0],[-1,n-1]].map(([d,s],j)=>{ // 始業と終業に止めていた場所
    const L=[];for(let i=s;L.length<8&&i>=0&&i<n;i+=d)L.push(i);const x=med(L.map(i=>o.x[i])),y=med(L.map(i=>o.y[i]));let i=s;while(i>=0&&i<n&&Math.hypot(o.x[i]-x,o.y[i]-y)<15)i+=d;
    if(Math.abs(o.t[clamp(i-d,0,n-1)]-o.t[s])<90||i<0||i>=n)return null;const V=[];for(let q=s;q!==i;q+=d){o.k[q]=PARK;o.se[q]=j;V.push(o.va[q])}return{x,y,va:med(V)}});
  return o;
}
// ここから下の o.j は、比べる2日に出てくるコースだけに振り直した番号
function level(D){ // まわりの升目の高さから傾きを出して、升目の真ん中での値に直す。g:雪面の傾き
  const S=new Map();for(const o of D)for(let i=0;i<o.n;i++){const s=S.get(o.c[i])||[0,0];s[0]+=o.u[i];s[1]++;S.set(o.c[i],s)}
  const at=c=>{const s=S.get(c);return s?s[0]/s[1]:null},sl=(m,a,b)=>clamp(a!=null&&b!=null?(a-b)/2:a!=null?a-m:b!=null?m-b:0,-4,4);
  for(const o of D)for(let i=0;i<o.n;i++){const c=o.c[i],m=at(c),park=o.j[i]===PARK,sx=park?0:sl(m,at(c+8192),at(c-8192)),sy=park?0:sl(m,at(c+1),at(c-1)),x=o.x[i]/CELL,y=o.y[i]/CELL;
    o.q[i]=o.r[i]-sx*(x-Math.floor(x)-.5)-sy*(y-Math.floor(y)-.5);o.gx[i]=o.ex[i]+sx/CELL;o.gy[i]=o.ey[i]+sy/CELL}
}
function habit(D){ // 同じ日に同じ所を通ったときの違いから、ずれの大きさ s(m)、変わる速さ tau(秒)、細かいばらつき n(m) を見積もる
  const E=[45,120,240,480,900,1500,2400,3600,5400,1/0],B=E.map(()=>[[],0]);
  for(const o of D){const G=new Map();for(let i=0;i<o.n;i++)if(o.j[i]!==PARK){const a=G.get(o.c[i]);a?a.push(i):G.set(o.c[i],[i])}
    for(const L of G.values()){const st=Math.ceil(L.length/14);for(let a=0;a<L.length;a+=st)for(let b=a+st;b<L.length;b+=st){const d=o.t[L[b]]-o.t[L[a]],k=E.findIndex(e=>d<e);B[k][0].push((o.q[L[a]]-o.q[L[b]])**2/2);B[k][1]+=d}}}
  const T=D.reduce((s,o)=>s+o.t[o.n-1]-o.t[0],0),V=B.filter(b=>b[0].length>=20).map(b=>{const t=b[1]/b[0].length;return[t,med(b[0])/.455,clamp(T/t/2,1,60)/4]});let best={s:2.5,tau:1500,n:.4,e:1/0};if(V.length<3)return best; // .455:散らばりの中央値と平均の比　長い時間をかけて動くずれは、1日に数回しか確かめられないので、その分だけ重みを下げて、見込み（2.5m、25分）に寄せる
  for(const s of[.2,.3,.5,.8,1.2,1.7,2.3,3,4,5.5,7.5])for(const tau of[200,400,700,1200,2000,3500,6000])for(const n of[.1,.15,.2,.3,.4,.6,.8,1.2]){let e=Math.log(s/2.5)**2+Math.log(tau/1500)**2;
    for(const[t,g,w]of V)e+=w*Math.log((n*n+s*s*(1-Math.exp(-t/tau)))/(g+1e-4))**2;if(e<best.e)best={s,tau,n,e}}
  return best;
}
const spot=(o,i,d)=>o.j[i]===PARK?-1-o.pl[i]:o.j[i]===OUT?o.c[i]*2+d+1e9:o.c[i]; // 同じ高さとみなす組。コースの外は、日ごとに別の場所として、その日のずれを見るためだけに使う
async function fit(D,J,H,P){
  const T=D.map(o=>o.t[o.n-1]-o.t[0]),dt=Math.max(60,(T[0]+T[1])/520),dh=Math.max(300,(T[0]+T[1])/150),K=T.map(t=>Math.ceil(t/dt)+2),Q=T.map(t=>Math.ceil(t/dh)+2);let n=0;
  const of=k=>{const o=n;n+=k;return o},oe=K.map(of),ox=Q.map(of),oy=Q.map(of),ob=of(1),oc=of(1),oj=of(J),ol=of(1),os=of(4),A=Array.from({length:n},(_,i)=>new Float64Array(i+1)),b=new Float64Array(n); // A:左下だけを持つ
  const pri=(i,s)=>{A[i][i]+=1/(s*s)},ou=(p,m,s,tau,dt)=>{const f=Math.exp(-dt/tau),q=1/(s*s*(1-f*f));for(let i=0;i<m;i++){A[p+i][p+i]+=q*(i&&i<m-1?1+f*f:1);if(i)A[p+i][p+i-1]-=q*f}}; // ゆっくり動くずれの見込み
  for(const d of[0,1]){ou(oe[d],K[d],H.s,H.tau,dt);ou(ox[d],Q[d],P.sh[d],900,dh);ou(oy[d],Q[d],P.sh[d],900,dh)}
  pri(ob,6);pri(oc,P.sc);for(let j=0;j<J;j++)pri(oj+j,P.sd);pri(ol,2);for(let s=0;s<4;s++)pri(os+s,P.sp[s]);
  const vb=2*H.s*H.s/H.tau*dt/6,O=new Map(); // vb:つなぎ目の間でのずれの動き。続けて測った値に同じだけ入るので、数の分だけ重みを下げる
  D.forEach((o,d)=>{const N=new Float64Array(K[d]+1),t0=o.t[0];for(let i=0;i<o.n;i++)N[(o.t[i]-t0)/dt|0]++;
    for(let i=0;i<o.n;i++){const k=o.j[i],U=(o.t[i]-t0)/dt,a=U|0,f=U-a,w=o.rw[i]*Math.min(1,(8/o.va[i])**2)/(H.n*H.n+vb*N[a]),X=[oe[d]+a,1-f,oe[d]+a+1,f],c=spot(o,i,d);
      if(k===PARK)X.push(os+2*d+o.se[i],1);else{const U=(o.t[i]-t0)/dh,a=U|0,f=U-a,g=-o.gx[i],m=-o.gy[i];X.push(ox[d]+a,g*(1-f),ox[d]+a+1,g*f,oy[d]+a,m*(1-f),oy[d]+a+1,m*f)}
      if(d){X.push(ob,1);if(k>=0)X.push(oc,1,oj+k,1)}if(o.w[i])X.push(ol,-o.w[i]);const L=O.get(c);L?L.push(w,o.q[i],X):O.set(c,[w,o.q[i],X])}});
  const v=new Float64Array(n);let m=0;
  for(const L of O.values()){if(L.length<6)continue;const I=[];let W=0,Y=0; // 場所ごとの高さは、先に消去する
    for(let i=0;i<L.length;i+=3){const w=L[i],y=L[i+1],X=L[i+2];for(let p=0;p<X.length;p+=2){const a=X[p],g=X[p+1]*w,R=A[a];if(!v[a])I.push(a);v[a]+=g||1e-300;b[a]+=g*y;for(let q=0;q<X.length;q+=2)if(X[q]<=a)R[X[q]]+=g*X[q+1]}W+=w;Y+=w*y}
    const U=[...new Set(I)];for(const a of U){const g=v[a]/W,R=A[a];b[a]-=g*Y;for(const c of U)if(c<=a)R[c]-=g*v[c]}for(const a of U)v[a]=0;if(!(++m&63))await rest()}
  for(let j=0;j<n;j++){const R=A[j];for(let i=0;i<=j;i++){const S=A[i];let s=R[i];for(let k=0;k<i;k++)s-=R[k]*S[k];R[i]=i<j?s/S[i]:Math.sqrt(Math.max(s,1e-10))}if(!(j&7))await rest()} // コレスキー分解
  const fw=x=>{for(let i=0;i<n;i++){const R=A[i];let s=x[i];for(let k=0;k<i;k++)s-=R[k]*x[k];x[i]=s/R[i]}return x},x=fw(b);for(let i=n-1;i>=0;i--){const R=A[i],v=x[i]/=R[i];for(let k=0;k<i;k++)x[k]-=R[k]*v}
  const d=[],se=[];for(let j=0;j<J;j++){d.push(x[oc]+x[oj+j]);const v=new Float64Array(n);v[oc]=v[oj+j]=1;fw(v);se.push(Math.sqrt(v.reduce((s,q)=>s+q*q,0)));await rest()}
  D.forEach((o,k)=>{const t0=o.t[0];for(let i=0;i<o.n;i++){const U=(o.t[i]-t0)/dt,a=U|0,f=U-a;let e=x[oe[k]+a]*(1-f)+x[oe[k]+a+1]*f+(k?x[ob]:0)-x[ol]*o.w[i];
    if(o.j[i]===PARK)e+=x[os+2*k+o.se[i]];else{const U=(o.t[i]-t0)/dh,a=U|0,f=U-a;e-=o.gx[i]*(x[ox[k]+a]*(1-f)+x[ox[k]+a+1]*f)+o.gy[i]*(x[oy[k]+a]*(1-f)+x[oy[k]+a+1]*f)}o.err[i]=e}});
  return{d,se,dt,lag:x[ol]};
}
/* A:前の日　B:比べる日（どちらも read の結果）　days:間の日数
   返すもの：C コースの番号 → {d:差(m), se:誤差(m), n:両方の日に通った升目の数}　cells [x,y,差(m),コースの番号,…] */
async function compare(A,B,days=1){
  const D=[A,B],U=[...new Set([...A.k,...B.k])].filter(k=>k>=0),J=U.length,ix=new Map(U.map((k,j)=>[k,j]));for(const o of D)for(let i=0;i<o.n;i++)o.j[i]=o.k[i]<0?o.k[i]:ix.get(o.k[i]);
  const up=Math.min(3,Math.sqrt(Math.max(1,days))),P={sc:.35*up,sd:.35*up,sp:[],sh:D.map(o=>clamp(o.ha/3,1,3))};at=performance.now();
  const G=[...A.park,...B.park],id=G.map((p,i)=>p?G.findIndex(q=>q&&Math.hypot(p.x-q.x,p.y-q.y)<20):-1);G.forEach((p,i)=>P.sp.push(p?.3+Math.max(0,p.va-5)*.25:1)); // 誤差が大きく出ている所（車庫の中など）は、基準としての重みを下げる
  D.forEach((o,d)=>{o.u=Float64Array.from(o.r);o.rw.fill(1);o.err.fill(0);for(let i=0;i<o.n;i++)if(o.j[i]===PARK)o.pl[i]=id[2*d+o.se[i]]});
  let H,F,m;for(let k=0;k<3;k++){ // 傾きと、外れた値の重みを直しながら、3回くり返す
    level(D);H=k?{...H,n:clamp(m,.1,1.5)}:habit(D);await rest();F=await fit(D,J,H,P);
    const S=new Map(),R=[],own=(o,d,i)=>o.q[i]-o.err[i]-(d&&o.j[i]>=0?F.d[o.j[i]]:0);D.forEach((o,d)=>{for(let i=0;i<o.n;i++){const c=spot(o,i,d),s=S.get(c)||[0,0];s[0]+=own(o,d,i);s[1]++;S.set(c,s);o.u[i]=o.r[i]-o.err[i]-(d&&o.j[i]>=0?F.d[o.j[i]]:0)}});
    D.forEach((o,d)=>{for(let i=0;i<o.n;i++){const s=S.get(spot(o,i,d)),e=s[1]>1?(own(o,d,i)-s[0]/s[1])*Math.sqrt(s[1]/(s[1]-1)):0;o.rw[i]=e;if(s[1]>1)R.push(Math.abs(e))}});
    m=med(R)*1.48||.3;for(const o of D)for(let i=0;i<o.n;i++)o.rw[i]=1/(1+(o.rw[i]/(3*m))**2);await rest()}
  // 場所ごとの差。まわり（標準偏差12m）でならし、測った回数が少ない所ほど、コース全体の差に寄せる
  const L=D.map(o=>{const M=new Map();for(let i=0;i<o.n;i++){if(o.j[i]<0)continue;const a=M.get(o.c[i]),v=[o.q[i]-o.err[i],o.rw[i],o.t[i]/60|0,o.j[i]];a?a.push(v):M.set(o.c[i],[v])}return M}),n=new Array(J).fill(0),cells=[],Z=[];
  for(const[c,a]of L[0]){const b=L[1].get(c);if(!b||a[0][3]!==b[0][3])continue;const k=a[0][3],mean=l=>{let s=0,w=0;for(const q of l){s+=q[0]*q[1];w+=q[1]}return s/w};n[k]++;Z.push([c,k,mean(b)-mean(a)-F.d[k]])}
  const V=new Map(Z.map(z=>[z[0],z]));let i=0;
  for(const[c,k]of Z){const T=[new Map(),new Map()];let s=0,W=0;for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++){const z=V.get(c+a*8192+b);if(!z||z[1]!==k)continue;const g=Math.exp(-(a*a+b*b)*CELL*CELL/288);s+=g*z[2];W+=g;for(const d of[0,1]){const l=L[d].get(z[0]);for(const q of l)T[d].set(q[2],(T[d].get(q[2])||0)+g*q[1]/l.length)}}
    let e=0;for(const t of T){let a=0,b=0;for(const g of t.values()){a+=g;b+=g*g}e+=b/(a*a)*m*m}const v=(.3*up)**2;cells.push(cx(c),cy(c),F.d[k]+s/W*v/(v+e),U[k]);if(!(++i&63))await rest()} // e:ならした値の、測り方によるばらつき　v:コースの中での変化の大きさの見込み（1日で30cm）
  return{C:new Map(U.map((k,j)=>[k,{d:F.d[j],se:F.se[j]*1.2,n:n[j]}])),cells,H,m,lag:F.lag}; // 誤差は、ずれの性質の見積もり違いを見込んで2割増しにする
}
const cover=o=>{const M=new Map();for(let i=0;i<o.n;i++)if(o.k[i]>=0)(M.get(o.k[i])||M.set(o.k[i],new Set()).get(o.k[i])).add(o.c[i]);return M}; // コースごとに、測った升目
return{read,compare,cover,CELL};
})();
