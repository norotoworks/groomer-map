#!/usr/bin/env python3
"""背景に使う航空写真のタイルを作る。

国土地理院「全国最新写真（シームレス）」から、スキー場のまわりだけを 1024px の WebP に組み直す。
読むのは、UN Smart Maps Group が Source Cooperative で公開している写し（PMTiles、512px のタイル）。
  https://maps.gsi.go.jp/development/ichiran.html
  https://source.coop/smartmaps/japan-seamlessphoto

使い方: python3 tools/build-photo.py [取ったタイルを残しておくフォルダー]
必要なもの: pillow, shapely
できるもの: photo/{z}_{x}_{y}.webp と photo.js（タイルの一覧）
"""
import bisect, concurrent.futures as cf, gzip, io, json, math, os, re, struct, sys, time, urllib.request
from PIL import Image
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

URL = 'https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/smartmaps/japan-seamlessphoto/pmtiles/seamlessphoto512.pmtiles'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = sys.argv[1] if len(sys.argv) > 1 else '/tmp/photo-tiles'
QUALITY = 38
NEAR = 60    # コースと索道から、この距離（m）までは最も細かい写真にする
FAR = 3600   # まわりの山は、中心からここまで


def read(a, n):
    for k in range(4):
        try:
            q = urllib.request.Request(URL, headers={'Range': f'bytes={a}-{a + n - 1}'})
            with urllib.request.urlopen(q, timeout=40) as r:
                return r.read()
        except OSError:
            if k == 3:
                raise
            time.sleep(1 + k)


class PMTiles:  # PMTiles v3 を、必要な所だけ読む
    def __init__(self):
        h = read(0, 16384)
        assert h[:7] == b'PMTiles'
        root, size, _, _, self.leaf, _, self.data = struct.unpack_from('<7Q', h, 8)
        self.zip = h[97] == 2
        self.root = self.directory(h[root:root + size])
        self.leaves = {}

    def directory(self, b):
        b, p = gzip.decompress(b) if self.zip else b, 0

        def num():
            nonlocal p
            r = k = 0
            while True:
                c = b[p]
                p += 1
                r |= (c & 127) << k
                k += 7
                if c < 128:
                    return r
        n, ids, a = num(), [], 0
        for _ in range(n):
            a += num()
            ids.append(a)
        run, size, at = [num() for _ in range(n)], [num() for _ in range(n)], []
        for i in range(n):
            q = num()
            at.append(at[-1] + size[i - 1] if q == 0 and i else q - 1)
        return ids, run, size, at

    def tile(self, z, x, y):
        t, d, s = (4 ** z - 1) // 3, self.root, (1 << z) >> 1
        while s:  # ヒルベルト曲線の順番
            rx, ry = int(bool(x & s)), int(bool(y & s))
            t += s * s * ((3 * rx) ^ ry)
            if not ry:
                if rx:
                    x, y = s - 1 - x, s - 1 - y
                x, y = y, x
            x, y, s = x & (s - 1), y & (s - 1), s >> 1
        while True:
            i = bisect.bisect_right(d[0], t) - 1
            run, size, at = d[1][i], d[2][i], d[3][i]
            if run:
                return read(self.data + at, size) if t < d[0][i] + run else None
            if at not in self.leaves:
                self.leaves[at] = self.directory(read(self.leaf + at, size))
            d = self.leaves[at]


src = open(f'{ROOT}/map-data.js', encoding='utf-8').read()
val = lambda k: json.loads(re.search(rf'^{k}:(.*?),?$', src, re.M).group(1))
LAT0, LON0, MX, MY = (val(k) for k in ('lat0', 'lon0', 'mx', 'my'))
pts = lambda l: list(zip(l[::2], l[1::2]))


def bounds(z, x, y):  # タイルの範囲（地図の座標、m）
    n = 2 ** z
    lon = lambda i: i / n * 360 - 180
    lat = lambda j: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * j / n))))
    return (lon(x) - LON0) * MX, (lat(y + 1) - LAT0) * MY, (lon(x + 1) - LON0) * MX, (lat(y) - LAT0) * MY


def cover(z, shape):  # 形にかかるタイル
    n = 2 ** z
    tx = lambda v: int((v / MX + LON0 + 180) / 360 * n)
    ty = lambda v: int((1 - math.asinh(math.tan(math.radians(v / MY + LAT0))) / math.pi) / 2 * n)
    a, b, c, d = shape.bounds
    return {(z, x, y) for x in range(tx(a), tx(c) + 1) for y in range(ty(d), ty(b) + 1) if box(*bounds(z, x, y)).intersects(shape)}


lines = [l for c in val('courses') for l in c[2]] + val('links') + [l[2] for l in val('lifts')]
near = unary_union([LineString(pts(l)).buffer(NEAR) for l in lines] + [Polygon(pts(val('area')))])
up = lambda T: {(z - 1, x // 2, y // 2) for z, x, y in T}
z16 = cover(16, near)
z15 = up(z16)
z14 = up(z15)
z13 = up(z14) | cover(13, box(-FAR, -FAR, FAR, FAR))
tiles = sorted(z13) + sorted(z14) + sorted(z15) + sorted(z16)

os.makedirs(CACHE, exist_ok=True)
os.makedirs(f'{ROOT}/photo', exist_ok=True)
need = [t for z, x, y in tiles for t in ((z + 1, 2 * x + i, 2 * y + j) for i in (0, 1) for j in (0, 1))]
need = [t for t in need if not os.path.exists('%s/%d_%d_%d.jpg' % (CACHE, *t))]
if need:
    pm = PMTiles()

    def fetch(t):
        b = pm.tile(*t)
        if b:
            open('%s/%d_%d_%d.jpg' % (CACHE, *t), 'wb').write(b)
    fetch(need[0])
    with cf.ThreadPoolExecutor(8) as ex:
        list(ex.map(fetch, need[1:]))


def make(t):
    z, x, y = t
    im = Image.new('RGB', (1024, 1024))
    for i in (0, 1):
        for j in (0, 1):
            im.paste(Image.open('%s/%d_%d_%d.jpg' % (CACHE, z + 1, 2 * x + i, 2 * y + j)), (i * 512, j * 512))
    f = io.BytesIO()
    im.save(f, 'WEBP', quality=QUALITY, method=6)
    open(f'{ROOT}/photo/{z}_{x}_{y}.webp', 'wb').write(f.getvalue())
    return len(f.getvalue())


if __name__ == '__main__':
    with cf.ProcessPoolExecutor() as ex:
        size = sum(ex.map(make, tiles))
    keep = {'%d_%d_%d.webp' % t for t in tiles}
    for f in os.listdir(f'{ROOT}/photo'):
        if f not in keep:
            os.remove(f'{ROOT}/photo/{f}')
    open(f'{ROOT}/photo.js', 'w', encoding='utf-8').write(
        '// 航空写真のタイルの一覧（tools/build-photo.py で作る）。国土地理院「全国最新写真（シームレス）」を加工して作成\n'
        f'window.PHOTO={{size:{size},tiles:{json.dumps(["%d_%d_%d" % t for t in tiles], separators=(",", ":"))}}};\n')
    print({z: sum(t[0] == z for t in tiles) for z in (13, 14, 15, 16)}, len(tiles), 'tiles', round(size / 1e6, 1), 'MB')
