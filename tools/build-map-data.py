import json,math,base64,numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter,map_coordinates
from skimage import measure
import shapely.wkt as W, shapely.ops as O
from shapely.geometry import LineString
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
        a=np.asarray(Image.open(f'/tmp/dem/{x}_{y}.png').convert('RGB')).astype(float)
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
Image.fromarray(rgb.astype('uint8')).save('/home/user/app/terrain.jpg',quality=80)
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
        n=fix((r['names'] or {}).get('primary'))
        d=dict(r['source_tags'])['piste:difficulty']
        if n: co.setdefault(n,[d,[]])[1].append(g)
        else: un.append(line(g))
courses=[]
for n,(d,gs_) in co.items():
    m=O.linemerge(gs_) if len(gs_)>1 else gs_[0]
    L=list(m.geoms) if m.geom_type!='LineString' else [m]
    courses.append([n,d,[line(g) for g in L]])
el=lambda x,y:G[min(134,max(0,int((Y1-y)/gs))),min(134,max(0,int((x-X0)/gs)))]
courses.sort(key=lambda c:-max(el(*l[i:i+2]) for l in c[2] for i in range(0,len(l),2)))
allx=[v for c in courses for l in c[2] for v in l[::2]]; ally=[v for c in courses for l in c[2] for v in l[1::2]]
print('extent',min(allx),max(allx),min(ally),max(ally),'area',min(area[::2]),max(area[::2]),min(area[1::2]),max(area[1::2]))
print(len(courses),[c[0] for c in courses],len(un),len(lifts),len(pyl)//2)
M=dict(terrain=T,lat0=LAT0,lon0=LON0,mx=round(MX,3),my=round(MY,3),x0=X0,x1=X1,y0=Y0,y1=Y1,area=area,courses=courses,links=un,lifts=lifts,pylons=pyl,contours=C,demN=135,dem=dem)
s_='// 地図データ。コース・リフト・支柱: © OpenStreetMap contributors (ODbL), Overture Maps 2026-12-16.0 経由。標高: SRTM (Terrain Tiles)\n// 座標は (lon0,lat0) を原点とする東向き x・北向き y のメートル\nwindow.MAP={\n'+',\n'.join(f'{k}:{json.dumps(v,ensure_ascii=False,separators=(",",":"))}' for k,v in M.items())+'\n};\n'
open('/home/user/app/map-data.js','w').write(s_); print(len(s_)//1024,'KB')
