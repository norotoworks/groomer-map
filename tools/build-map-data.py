import json,math,base64,numpy as np
from collections import Counter
from PIL import Image
from scipy.ndimage import gaussian_filter,map_coordinates
from skimage import measure
import shapely.wkt as W, shapely.ops as O
from shapely.geometry import LineString,Polygon,Point,box
LAT0,LON0=36.9145,138.4690
p=math.radians(LAT0)
MY=111132.92-559.82*math.cos(2*p)+1.175*math.cos(4*p); MX=111412.84*math.cos(p)-93.5*math.cos(3*p)
xy=lambda lon,lat:((lon-LON0)*MX,(lat-LAT0)*MY)
X0,X1,Y0,Y1=-2700,2700,-2700,2700
# DEM
xs,ys=range(14490,14497),range(6378,6386)
D=np.zeros((256*len(ys),256*len(xs)))
for i,x in enumerate(xs):
    for j,y in enumerate(ys):
        a=np.asarray(Image.open(f'dem/{x}_{y}.png').convert('RGB')).astype(float)
        D[j*256:j*256+256,i*256:i*256+256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
def grid(n,X0=-2700,X1=2700,Y0=-2700,Y1=2700):
    s=(X1-X0)/n
    gx=X0+(np.arange(n)+.5)*s; gy=Y1-(np.arange(n)+.5)*s
    lon=LON0+gx/MX; lat=np.radians(LAT0+gy/MY)
    px=((lon+180)/360*2**14-xs[0])*256-.5
    py=((1-np.arcsinh(np.tan(lat))/math.pi)/2*2**14-ys[0])*256-.5
    A,B=np.meshgrid(py,px,indexing='ij')
    return map_coordinates(D,[A,B],order=1),s
print('dem',D.min(),D.max())
T=4500; N=1500; E,s=grid(N,-T,T,-T,T); E=gaussian_filter(E,14/s)
gy,gx=np.gradient(E,s); gy=-gy
az,alt=math.radians(315),math.radians(42)
sl=np.arctan(1.5*np.hypot(gx,gy)); asp=np.arctan2(-gx,-gy)
h=np.sin(alt)*np.cos(sl)+np.cos(alt)*np.sin(sl)*np.cos(az-asp)
h=np.clip(h,0,1); lo,hi=np.percentile(h,[1,99]); h=np.clip((h-lo)/(hi-lo),0,1)
c0,c1,c2=np.array([15,28,46]),np.array([30,53,80]),np.array([62,93,126])
t=h[...,None]; rgb=np.where(t<.55,c0+(c1-c0)*t/.55,c1+(c2-c1)*(t-.55)/.45)
Image.fromarray(rgb.astype('uint8')).save('terrain.jpg',quality=80)
# contours
C=[]
EE=E; a=round((T-2700)/s); In=E[a:N-a,a:N-a]
for lv in range(int(E.min()//20*20)+20,int(E.max()),20):
    ls=[]; big=lv%100==0; o=T if big else T-a*s
    for c in measure.find_contours(E if big else In,lv):
        pts=[(-o+(q[1]+.5)*s,o-(q[0]+.5)*s) for q in c]
        l=LineString(pts)
        if l.length<150: continue
        l=l.simplify(2.5); ls.append([round(v) for q in l.coords for v in q])
    C.append([lv,ls])
G,gs=grid(135); G=gaussian_filter(G,.4)
dem=base64.b64encode(np.round(G*10).astype('<u2').tobytes()).decode()
# osm
fix=lambda n:n and n.replace('日陰','日影').replace('上の平','上ノ平').replace('ユートピアA コース','ユートピアAコース').replace('奥志賀公園栄線','')
inf=json.load(open('ov_infrastructure.json')); lu=json.load(open('ov_land_use.json'))
line=lambda g:[round(v,1) for q in g.simplify(3e-6).coords for v in xy(*q[:2])]
EW={'カンダハー東コース':'カンダハー西コース','カンダハー西コース':'カンダハー東コース'} # 元のデータの名前は、実際の東西と逆
lifts=[];pyl=[];co={};un=[];area=None
for r in inf:
    if r['subtype']!='aerialway': continue
    g=W.loads(r['geometry'])
    if g.centroid.x<138.44: continue
    if r['class']=='pylon': pyl+= [round(v,1) for v in xy(g.x,g.y)]
    elif g.geom_type=='LineString': lifts.append([fix((r['names'] or {}).get('primary')) or '',r['class'],line(g)])
for r in lu:
    if r['subtype']!='winter_sports': continue
    g=W.loads(r['geometry'])
    if g.centroid.x<138.44: continue
    if r['class']=='winter_sports': area=[round(v) for q in g.exterior.simplify(2e-5).coords for v in xy(*q[:2])]
    elif r['class']=='downhill':
        n=fix((r['names'] or {}).get('primary')); n=EW.get(n,n)
        d=dict(r['source_tags'])['piste:difficulty']
        if n: co.setdefault(n,[d,[]])[1].append(g)
        else: un.append(line(g))
courses=[]
for n,(d,gs_) in co.items():
    m=O.linemerge(gs_) if len(gs_)>1 else gs_[0]
    L=list(m.geoms) if m.geom_type!='LineString' else [m]
    courses.append([n,d,[line(g) for g in L]])
# 夏道：コースのまわりの道を、交差点とコースを横切る所で切って、押して選べる長さにする
def summer_roads(rows,courses,links,area):
    pts=lambda l:[tuple(l[i:i+2]) for i in range(0,len(l),2)]
    CL=[LineString(pts(l)) for c in courses for l in c[2]]+[LineString(pts(l)) for l in links]; around=lambda r:O.unary_union([l.buffer(r) for l in CL])
    hug,own=around(60),around(13); reg=O.unary_union([around(230),Polygon(pts(area)).buffer(0)]).intersection(box(-2690,-2690,2690,2690))
    R=[r for r in rows if r['subtype']=='road' and r['class'] in('track','unclassified','tertiary','secondary','service') and r.get('subclass') not in('parking_aisle','driveway')]
    con=Counter(q['connector_id'] for r in R for q in r['connectors']); out=[]
    for r in R:
        g=LineString([xy(*c[:2]) for c in W.loads(r['geometry']).coords]); L=g.length
        if not g.intersects(reg): continue
        cut=[q['at']*L for q in r['connectors'] if con[q['connector_id']]>1 and 0<q['at']<1]
        for l in CL:
            x=g.intersection(l)
            for p in getattr(x,'geoms',[x]):
                if p.geom_type=='Point' and not p.is_empty: cut.append(g.project(p))
                elif p.geom_type=='LineString' and not p.is_empty: cut+=[g.project(Point(p.coords[0])),g.project(Point(p.coords[-1]))]
        e=[0]
        for a in sorted(cut):
            if a-e[-1]>120 and L-a>120: e.append(a)
        for a,b in zip(e,e[1:]+[L]):
            h=O.substring(g,a,b).intersection(reg)
            for k in getattr(h,'geoms',[h]):
                if k.geom_type!='LineString' or k.length<40: continue
                f=k.intersection(hug).length/k.length # 駐車場や村の中の短い道は、コースに沿うものだけにする
                if r['class']=='service' and (k.length<100 or f<.5) or k.length<120 and f<.3: continue
                if k.intersection(own).length/k.length>.8: continue # コースとほぼ同じ所を通る道は、コースとして出ている
                out.append([round(v) for p in k.simplify(1.5).coords for v in p])
    return out
el=lambda x,y:G[min(134,max(0,int((Y1-y)/gs))),min(134,max(0,int((x-X0)/gs)))]
courses.sort(key=lambda c:-max(el(*l[i:i+2]) for l in c[2] for i in range(0,len(l),2)))
def renew(courses,links,rows): # 実際に圧雪している人に確かめて、直したところ。順番は変えない
    C={c[0]:c for c in courses}; P=lambda l:list(zip(l[::2],l[1::2])); F=lambda q:[v for p in q for v in p]
    at=lambda l,x,y:min(range(len(l)),key=lambda i:math.hypot(l[i][0]-x,l[i][1]-y))
    # 湯の峰は、ブナ林から水無へ続く下のふちだけを圧雪する。上の斜面は閉鎖されている（元のデータの「水無A」は、閉鎖された斜面を通る線）
    b=C['ブナ林コース'][2][0]; i=at(P(b),541.8,-15.2); C['ブナ林コース'][2][0]=F(P(b)[:i+1])
    b,a=P(C['水無ゲレンデBコース'][2][0]),P(C['水無ゲレンデAコース'][2][0]); i=at(b,180.5,307.3); j=at(a,211.2,601.7)
    yu=['湯の峰ゲレンデ','',[F([(541.8,-15.2),(525,60),(484,125)]+b[1:i+1])]]; C['水無ゲレンデBコース'][2][0]=F(b[i:]); shut=[F(a[:j+1])]
    # 水無Aは、元のデータで名前のない線のほう。中間駅へ上がる道と、中間駅の前を通る線は、つなぎの線に残す
    m=[P(l) for l in links]; u=next(l for l in m if at(l,-341.1,549.6)==len(l)-1 and math.hypot(l[0][0]-87.3,l[0][1]-523.9)<2); v=next(l for l in m if math.hypot(l[0][0]-130.8,l[0][1]-322.1)<2 and math.hypot(l[-1][0]-24.2,l[-1][1]-726.1)<2); k=at(v,87.3,523.9)
    C['水無ゲレンデAコース'][2][0]=F(v[:k+1]+u[1:]); links=[F(l) for l in m if l is not u and l is not v]+[F(v[k:]),F(a[j:])]
    # 青木：やまびこAから場外へ出る道（奥志賀公園栄線）のうち、バックカントリーに出た人の出口として圧雪する所。終わりは、道が曲がるあたりの目安
    g=max((W.loads(r['geometry']) for r in rows if '奥志賀公園栄線' in str(r['names'])),key=lambda g:g.length); l=LineString([xy(*c[:2]) for c in g.coords])
    ao=['青木','',[[round(q,1) for c in O.substring(l,l.project(Point(2131,-1391.9)),l.project(Point(2004.8,-2054.5))).coords for q in c]]]
    n=max(k for k,c in enumerate(courses) if 'やまびこ' in c[0])+1; courses.insert(n,ao); courses.insert(courses.index(C['ブナ林コース'])+1,yu); return courses,links,shut
def refine(courses,shut,rows): # 毎日踏む所と、降った時や要請の時だけ踏む所を、圧雪している人に確かめて分けたところ。順番は変えない
    C={c[0]:c for c in courses}; P=lambda l:list(zip(l[::2],l[1::2])); F=lambda q:[v for p in q for v in p]
    at=lambda l,x,y:min(range(len(l)),key=lambda i:math.hypot(l[i][0]-x,l[i][1]-y)); add=lambda n,q:courses.insert(courses.index(C[n]),q)
    R={r['id'][:8]:[tuple(round(v,1) for v in xy(*c[:2])) for c in W.loads(r['geometry']).coords] for r in rows if r['subtype']=='road'}
    def cut(k,a,b): # 道の線のうち、a から b まで
        l=R[k]; i,j=at(l,*a),at(l,*b); return l[i:j+1] if i<=j else l[j:i+1][::-1]
    def part(k,a,b): # 道の線のうち、a から b にいちばん近い所まで
        l=LineString(R[k]); return [(round(x,1),round(y,1)) for x,y in O.substring(l,l.project(Point(a)),l.project(Point(b))).coords]
    add('湯の峰ゲレンデ',['湯の峰（閉鎖）','',shut])
    # 水無Aは、中間駅へ上がる通路が毎日、斜面が降った時
    a=P(C['水無ゲレンデAコース'][2][0]); k=at(a,87.3,523.9); C['水無ゲレンデAコース'][2][0]=F(a[k:]); add('水無ゲレンデAコース',['水無ゲレンデA（通路）','',[F(a[:k+1]+[(83,582.6)])]])
    # ファミリーは、木の間の広い所（スノーパーク）ではなく、その東の道路のほうを通る
    f=C['上ノ平ゲレンデファミリーレーン']; l=P(f[2][0]); f[2][0]=F(l[:at(l,1121.2,193.1)+1]+part('50cc79f4',(1138,438),(1046,571))+part('5940e6f4',(1046,571),(768,722))[1:])
    return courses,[
        ['中間駅〜パラダイスの道',[F(cut('0c31af8b',(83,582.6),(-113.1,1229))),F([(80,597),(72.3,605.5),(65.9,620.4),(59.5,636),(50.9,657.7),(40.3,682.3),(33.9,695),(26.4,705.7),(17.9,716.4),(13.6,726),(13.6,733.5)])]], # 2本目は、駅の建物への道。航空写真から読んだ
        ['別荘地の道つけ',[F(cut('fec486ca',(244.8,1136.9),(327.7,1246.6))+cut('732cd808',(327.7,1246.6),(343.9,1248.4))[1:]+cut('889ebcdc',(343.9,1248.4),(361.9,1227.3))[1:]+cut('889ebcdc',(444.5,1189.4),(470.7,1210.9))+cut('5940e6f4',(470.7,1210.9),(489.1,1123.9))[1:]),F(cut('9d47509c',(327.7,1246.6),(337,1328.9))),F(cut('55b02f38',(577.3,1056.5),(716.9,1141.5)))]],
        ['やまびこCD間の道',[F(cut('4aa8e65a',(1893.7,-990.2),(1313.4,-1105)))]], # 奥志賀公園栄線
        ['やまびこBC間の道',[F(cut('4aa8e65a',(1843.2,-1271),(1892.7,-1009.8)))]],
        ['やまびこへ上がる道',[F(part('4aa8e65a',(1130,-950),(1284,-1115.7)))]], # 同じ道の、Dコースの下から先
        ['日影ゴンドラ乗り場の道',[F(cut('6cc645b0',(-1450.2,1234.4),(-1293.2,1247.4))+cut('4fe04aea',(-1293.2,1247.4),(-1354.7,1265.4))[1:])]]]
rows=json.load(open('ov_segment.json')); courses,un,shut=renew(courses,un,rows); courses,ways=refine(courses,shut,rows) # ways:道のコース
roads=summer_roads(rows,courses+[[k,'',L] for k,L in ways],un,area)
allx=[v for c in courses for l in c[2] for v in l[::2]]; ally=[v for c in courses for l in c[2] for v in l[1::2]]
print('extent',min(allx),max(allx),min(ally),max(ally),'area',min(area[::2]),max(area[::2]),min(area[1::2]),max(area[1::2]))
print(len(courses),[c[0] for c in courses],len(un),len(lifts),len(pyl)//2)
M=dict(terrain=T,lat0=LAT0,lon0=LON0,mx=round(MX,3),my=round(MY,3),x0=X0,x1=X1,y0=Y0,y1=Y1,area=area,courses=courses,links=un,ways=ways,lifts=lifts,pylons=pyl,contours=C,demN=135,dem=dem,roads=roads)
s_='// 地図データ。コース・リフト・支柱・夏道: © OpenStreetMap contributors (ODbL), Overture Maps 2026-12-16.0 経由。標高: SRTM (Terrain Tiles)\n// 座標は (lon0,lat0) を原点とする東向き x・北向き y のメートル\nwindow.MAP={\n'+',\n'.join(f'{k}:{json.dumps(v,ensure_ascii=False,separators=(",",":"))}' for k,v in M.items())+'\n};\n'
open('map-data.js','w').write(s_); print(len(s_)//1024,'KB')
