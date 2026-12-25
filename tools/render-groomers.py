"""雪上車を真上から見た絵（groomer-*.webp）を作る。

    pip install mitsuba numpy pillow shapely
    python tools/render-groomers.py            # 全部を作り直す
    python tools/render-groomers.py pb600 -q   # 一つだけ、粗く早く

単位は m。x は右、y は前、z は上。長さと幅は groomers.js の公式の諸元に合わせてある。
公式の寸法がない所（運転台の形、荷台の高さなど）は、おおよその形。メーカーのロゴは入れない。
"""
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

import mitsuba as mi
import numpy as np
from PIL import Image, ImageFilter
from shapely.geometry import LineString, Polygon

mi.set_variant("scalar_rgb")
T = mi.ScalarTransform4f
OUT = Path(__file__).resolve().parent.parent
W, H, PPM = 7.0, 10.0, 80  # 絵の範囲（m）と、1m あたりの px
CY = 0.0  # 絵の中心の y

# ---------- 形を作る ----------


class Model:
    def __init__(self):
        self.parts = defaultdict(list)

    def add(self, mat, v, f):
        self.parts[mat].append((np.asarray(v, float), np.asarray(f, int)))

    def box(self, mat, c, s, r=0.03, rot=0.0, tilt=0.0, n=3):
        """角を丸めた箱。c: 中心、s: 大きさ、rot: 上から見た回転、tilt: 前後の傾き（度）"""
        h = np.array(s, float) / 2
        r = min(r, *h)
        k = np.linspace(0, 1, n + 1)
        V, F, base = [], [], 0
        ax = [np.concatenate([-a + r * k, a - r + r * k]) for a in h]
        m = 2 * n + 2
        for d in range(3):
            u, w = (d + 1) % 3, (d + 2) % 3
            for sg in (-1, 1):
                p = np.zeros((m, m, 3))
                p[..., d] = sg * h[d]
                p[..., u], p[..., w] = np.meshgrid(ax[u], ax[w], indexing="ij")
                q = np.clip(p, -(h - r), h - r)
                e = p - q
                e /= np.maximum(np.linalg.norm(e, axis=-1, keepdims=True), 1e-9)
                V.append((q + r * e).reshape(-1, 3))
                i, j = np.meshgrid(range(m - 1), range(m - 1), indexing="ij")
                a = base + (i * m + j).ravel()
                t = [a, a + m, a + m + 1, a, a + m + 1, a + 1] if sg > 0 else [a, a + m + 1, a + m, a, a + 1, a + m + 1]
                F.append(np.stack(t, 1).reshape(-1, 3))
                base += m * m
        V = np.concatenate(V)
        V = V @ rotx(tilt).T @ rotz(rot).T + np.array(c, float)
        self.add(mat, V, np.concatenate(F))

    def loft(self, mat, secs, n=120, bottom=False):
        """高さごとの輪郭を下から順につないだ立体。secs: [(z, 輪郭)]"""
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        V = []
        for z, poly in secs:
            c = np.array([poly.centroid.x, poly.centroid.y])
            for t in a:
                e = np.array([np.cos(t), np.sin(t)])
                p = LineString([c, c + 20 * e]).intersection(poly.exterior)
                p = p if p.geom_type == "Point" else list(p.geoms)[-1]
                V.append([p.x, p.y, z])
        F = []
        for k in range(len(secs) - 1):
            for i in range(n):
                j = (i + 1) % n
                p, q, r, s = k * n + i, k * n + j, (k + 1) * n + i, (k + 1) * n + j
                F += [[p, q, s], [p, s, r]]
        for k, up in [(len(secs) - 1, True)] + ([(0, False)] if bottom else []):
            c = len(V)
            V.append([*secs[k][1].centroid.coords[0], secs[k][0]])
            F += [[c, k * n + i, k * n + (i + 1) % n] if up else [c, k * n + (i + 1) % n, k * n + i] for i in range(n)]
        self.add(mat, V, F)

    def tube(self, mat, pts, r, n=12):
        """折れ線に沿った丸い棒"""
        P = np.array(pts, float)
        V, F = [], []
        up = None
        for i, p in enumerate(P):
            d = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
            d /= np.linalg.norm(d)
            if up is None:
                up = np.cross(d, [1, 0, 0] if abs(d[0]) < 0.9 else [0, 1, 0])
            up = up - d * (up @ d)
            up /= np.linalg.norm(up)
            q = np.cross(d, up)
            V += [p + r * (np.cos(t) * up + np.sin(t) * q) for t in np.linspace(0, 2 * np.pi, n, endpoint=False)]
        for k in range(len(P) - 1):
            for i in range(n):
                j = (i + 1) % n
                F += [[k * n + i, k * n + j, (k + 1) * n + j], [k * n + i, (k + 1) * n + j, (k + 1) * n + i]]
        for k in (0, len(P) - 1):
            c = len(V)
            V.append(P[k])
            F += [[c, k * n + (i + 1) % n, k * n + i] if k == 0 else [c, k * n + i, k * n + (i + 1) % n] for i in range(n)]
        self.add(mat, V, F)

    def sweep(self, mat, prof, path):
        """断面 prof（前後, 高さ）を、上から見た線 path に沿って横へ伸ばす"""
        P = np.array(path, float)
        V, F, n = [], [], len(prof)
        for i, p in enumerate(P):
            a = P[i] - P[max(i - 1, 0)] if i else P[1] - P[0]
            b = P[min(i + 1, len(P) - 1)] - P[i] if i < len(P) - 1 else a
            a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
            d = (a + b) / np.linalg.norm(a + b)
            nrm = np.array([-d[1], d[0]]) / max(0.5, d @ a)
            V += [[*(p + nrm * u), z] for u, z in prof]
        for k in range(len(P) - 1):
            for i in range(n):
                j = (i + 1) % n
                F += [[k * n + i, (k + 1) * n + i, (k + 1) * n + j], [k * n + i, (k + 1) * n + j, k * n + j]]
        for k in (0, len(P) - 1):
            f = [[k * n, k * n + i, k * n + i + 1] for i in range(1, n - 1)]
            F += f if k == 0 else [x[::-1] for x in f]
        self.add(mat, V, F)


def rotz(d):
    c, s = np.cos(np.radians(d)), np.sin(np.radians(d))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def rotx(d):
    c, s = np.cos(np.radians(d)), np.sin(np.radians(d))
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def shape(wf, wr, yf, yr, bulge=0.0, r=0.15, side=0.0):
    """上から見た輪郭。wf, wr: 前と後ろの半幅、yf, yr: 前端と後端、bulge: 前の丸み、side: 横の丸み"""
    t = np.linspace(-1, 1, 25)
    front = [(wf * u, yf - bulge * u * u) for u in t[::-1]]
    left = [(-(wf + (wr - wf) * k) - side * 4 * k * (1 - k), yf - bulge + (yr - yf + bulge) * k) for k in np.linspace(0, 1, 13)[1:-1]]
    right = [(-x, y) for x, y in left[::-1]]
    p = Polygon(front + left + [(-wr, yr), (wr, yr)] + right).buffer(0)
    return p.buffer(-r, 24).buffer(r, 24)


# ---------- 共通の部品 ----------


def tracks(m, xi, xo, y0, y1, z=0.98, r=0.44, step=0.30):
    """履帯。xi, xo: 内側と外側の x"""
    # 前後の丸みを含む一周の線
    def at(s):
        L = y1 - y0
        if s < L:
            return y0 + s, z, 0.0
        s -= L
        q = np.pi * r
        if s < q:
            a = s / r
            return y1 + r * np.sin(a), z - r + r * np.cos(a), -np.degrees(a)
        s -= q
        return y0 - r * np.sin((s) / r), z - r + r * np.cos(s / r), np.degrees(s / r)

    L, w = y1 - y0, xo - xi
    n = round((L + 2 * np.pi * r * 0.42) / step)
    for sx in (-1, 1):
        for b in range(6):  # ベルト
            x = xi + w * (b + 0.5) / 6
            pts = []
            for a in np.linspace(-90, 0, 9):
                pts.append((y0 + r * np.sin(np.radians(a)), z - r + r * np.cos(np.radians(a))))
            for a in np.linspace(0, 90, 9):
                pts.append((y1 + r * np.sin(np.radians(a)), z - r + r * np.cos(np.radians(a))))
            V, F = [], []
            for y, zz in pts:
                V += [[sx * (x - w / 13), y, zz], [sx * (x + w / 13), y, zz]]
            for k in range(len(pts) - 1):
                F += [[2 * k, 2 * k + 1, 2 * k + 3], [2 * k, 2 * k + 3, 2 * k + 2]]
            m.add("rubber", V, F)
        for i in range(n):  # 横の桟
            s = -r * np.pi * 0.42 + (i + 0.5) * step
            if s < 0:
                a = s / r
                y, zz, t = y0 + r * np.sin(a), z - r + r * np.cos(a), -np.degrees(a)
            else:
                y, zz, t = at(s)
            if zz < 0.3:
                continue
            m.box("alu", (sx * (xi + xo) / 2, y, zz + 0.05 * np.cos(np.radians(t))), (w + 0.04, 0.085, 0.09), 0.02, tilt=t, n=2)
        # 転輪の影になる中身
        m.box("dark", (sx * (xi + xo) / 2, (y0 + y1) / 2, z - 0.42), (w * 0.8, y1 - y0 + 0.3, 0.5), 0.1)


def blade(m, half, wing, y, mat, back, hgt=1.12):
    """前のブレード。half: 中央の半幅、wing: 横の羽根の出"""
    t = np.linspace(0, 1, 9)
    face = [(0.36 - 0.62 * u + 0.52 * u * u * 1.35, 0.06 + hgt * u) for u in t]
    prof = face + [(a - 0.07, b) for a, b in face[::-1]]
    a = np.radians(24)
    c = [(-half - wing * np.cos(a), y + wing * np.sin(a)), (-half, y), (half, y), (half + wing * np.cos(a), y + wing * np.sin(a))]
    for k in range(3):
        p, q = np.array(c[k]), np.array(c[k + 1])
        e = (q - p) / np.linalg.norm(q - p) * 0.02
        m.sweep(mat, prof, [p + e, q - e])
        for z0, u in ((0.30, 0.3), (0.62, 0.6), (0.92, 0.88)):  # 裏の補強
            f = 0.36 - 0.62 * u + 0.52 * u * u * 1.35 - 0.12
            nrm = np.array([-(q - p)[1], (q - p)[0]]) / np.linalg.norm(q - p)
            P = [np.append(p + nrm * f + 4 * e, z0), np.append(q + nrm * f - 4 * e, z0)]
            m.tube(back, P, 0.05)
        n = round(np.linalg.norm(q - p) / 0.16)
        for i in range(n):  # 刃先
            s = p + (q - p) * (i + 0.5) / n
            nrm = np.array([-(q - p)[1], (q - p)[0]]) / np.linalg.norm(q - p)
            o = s + nrm * 0.41
            m.box("steel", (o[0], o[1], 0.05), (0.09, 0.13, 0.04), 0.012, rot=np.degrees(np.arctan2(*(q - p)[::-1])), n=2)


def tiller(m, half, y0, y1, cover, stripe=None):
    """後ろの仕上げ装置。y0: 前端、y1: 後端"""
    d = y0 - y1
    for s in (-1, 1):
        w = half - 0.05
        x = s * (0.05 + w / 2)
        m.box(cover, (x, y0 - d * 0.2, 0.52), (w - 0.04, d * 0.40, 0.42), 0.16, n=6)  # 刃を覆う箱
        m.box("dark", (s * (half + 0.0), y0 - d * 0.22, 0.45), (0.10, d * 0.46, 0.5), 0.04)
        if stripe:
            m.box(stripe, (x, y0 - d * 0.10, 0.70), (w * 0.72, 0.09, 0.07), 0.03)
        # 雪面をならすゴムの板。筋をつける櫛が後ろに並ぶ
        ya, yb = y0 - d * 0.40, y1
        V = [[s * 0.03, ya, 0.42], [s * half, ya, 0.42], [s * (half + 0.03), yb, 0.05], [s * 0.03, yb, 0.05]]
        m.add("flap", V, [[0, 1, 2], [0, 2, 3]] if s < 0 else [[0, 2, 1], [0, 3, 2]])
        n = round(w / 0.17)
        for i in range(n):
            X = s * (0.03 + w * (i + 0.5) / n)
            m.tube("comb", [(X, ya - (ya - yb) * 0.30, 0.335), (X, yb + 0.01, 0.075)], 0.030, 8)
    m.box("dark", (0, y0 - d * 0.16, 0.62), (0.34, d * 0.42, 0.4), 0.06)


def hitch(m, y0, y1, arm):
    """車体と仕上げ装置をつなぐ腕とシリンダー"""
    for s in (-1, 1):
        m.tube(arm, [(s * 0.62, y0 + 0.15, 0.75), (s * 0.34, y1 - 0.10, 0.66)], 0.075)
        m.tube("steel", [(s * 0.95, y0 + 0.10, 0.95), (s * 1.25, y1 - 0.12, 0.72)], 0.035)
        m.tube("dark", [(s * 0.95, y0 + 0.10, 0.95), (s * 1.10, (y0 + y1) / 2, 0.83)], 0.06)
        for k in range(2):
            m.tube("rubber", [(s * (0.14 + 0.09 * k), y0 + 0.1, 0.95), (s * (0.2 + 0.12 * k), (y0 + y1) / 2, 1.05), (s * (0.4 + 0.2 * k), y1 - 0.2, 0.72)], 0.024, 8)
    m.box("dark", (0, (y0 + y1) / 2, 0.62), (0.7, abs(y0 - y1) + 0.1, 0.16), 0.05)


def pusher(m, y0, y1, arm):
    """車体とブレードをつなぐ枠"""
    for s in (-1, 1):
        m.tube(arm, [(s * 0.95, y0 - 0.2, 0.55), (s * 0.52, y1, 0.55)], 0.085)
        m.tube("steel", [(s * 0.35, y0 - 0.1, 0.95), (s * 1.05, y1 + 0.02, 0.80)], 0.032)
        m.tube("dark", [(s * 0.35, y0 - 0.1, 0.95), (s * 0.72, (y0 + y1) / 2, 0.87)], 0.055)
    m.box(arm, (0, y1 - 0.06, 0.58), (1.5, 0.16, 0.34), 0.05)


def cabin(m, paint, low, mid, top, z=(0.98, 1.50, 2.52, 2.66, 2.74), roof=None, hatch=True, lamps=6):
    """運転台。low: 腰、mid: 窓の下、top: 屋根の輪郭（shape の引数）"""
    lo, mi_, to = shape(**low), shape(**mid), shape(**top)
    m.loft(paint, [(z[0], lo), (z[1] - 0.05, mi_), (z[1], mi_.buffer(-0.02))])
    m.loft("glass", [(z[1] - 0.01, mi_.buffer(-0.035)), (z[2], to.buffer(-0.035))])
    roof = roof or paint
    m.loft(roof, [(z[2] - 0.02, to.buffer(0.015)), (z[2] + 0.03, to.buffer(0.03)), (z[3] - 0.02, to.buffer(0.0)), (z[3] + 0.03, to.buffer(-0.06)), (z[4], to.buffer(-0.20)), (z[4] + 0.015, to.buffer(-0.42))])
    # 窓の柱
    def corner(p, sx, sy):
        P = np.array(p.exterior.coords)
        return P[np.argmax(P[:, 0] * sx * 1.0 + P[:, 1] * sy * 1.0)]
    for sx in (-1, 1):
        for sy, w in ((1, 0.045), (-1, 0.05)):
            a, b = corner(mi_, sx, sy), corner(to, sx, sy)
            m.tube("dark", [(*a, z[1] - 0.02), (*b, z[2] + 0.02)], w)
        P, Q = np.array(mi_.exterior.coords), np.array(to.exterior.coords)
        f = 0.42
        ya = mid["yr"] + (mid["yf"] - mid["yr"]) * f
        yb = top["yr"] + (top["yf"] - top["yr"]) * f
        xa, xb = P[np.abs(P[:, 1] - ya).argsort()[:8], 0].max(), Q[np.abs(Q[:, 1] - yb).argsort()[:8], 0].max()
        m.tube("dark", [(sx * xa, ya, z[1] - 0.02), (sx * xb, yb, z[2] + 0.02)], 0.04)
    yf, yr, w = top["yf"], top["yr"], top["wf"]
    # 屋根の前後の作業灯、回転灯、天窓
    m.box("black", (0, yf - 0.02, z[3] - 0.01), (w * 1.75, 0.20, 0.12), 0.05)
    for i in range(lamps):
        x = w * 0.78 * (2 * i / (lamps - 1) - 1)
        m.box("lamp", (x, yf + 0.085, z[3] - 0.01), (0.17, 0.05, 0.10), 0.02)
    for s in (-1, 1):
        m.box("black", (s * w * 0.72, yr + 0.05, z[3]), (0.22, 0.12, 0.12), 0.03)
        m.box("lamp", (s * w * 0.72, yr - 0.02, z[3]), (0.18, 0.04, 0.09), 0.015)
    if hatch:
        yc = (yf + yr) / 2 - 0.08
        m.box("black", (0, yc, z[4] + 0.005), (0.72, 0.62, 0.06), 0.03)
        m.box("glass", (0, yc, z[4] + 0.03), (0.60, 0.50, 0.04), 0.02)
    m.tube("beacon", [(w * 0.66, yr + 0.30, z[3]), (w * 0.66, yr + 0.30, z[4] + 0.17)], 0.085, 20)
    # サイドミラー
    for s in (-1, 1):
        x0 = mid["wf"] - 0.03
        m.tube("black", [(s * x0, mid["yf"] - 0.28, 1.9), (s * (x0 + 0.30), mid["yf"] - 0.05, 2.0)], 0.025, 8)
        m.box("black", (s * (x0 + 0.36), mid["yf"] - 0.03, 1.98), (0.26, 0.10, 0.42), 0.04, rot=s * -14)


def winch(m, frame, y=-1.45):
    """ウインチ。荷台の上で回る台、ロープを巻いた胴、前へ伸びた腕"""
    m.tube("dark", [(0, y, 1.25), (0, y, 1.42)], 0.80, 40)
    m.box(frame, (0, y - 0.10, 1.52), (1.42, 1.35, 0.20), 0.06)
    for s in (-1, 1):
        m.tube(frame, [(s * 0.50, y - 0.18, 1.95), (s * 0.58, y - 0.18, 1.95)], 0.50, 36)
        m.box(frame, (s * 0.60, y + 0.35, 1.95), (0.14, 0.9, 0.75), 0.05)
    m.tube("rope", [(-0.50, y - 0.18, 1.95), (0.50, y - 0.18, 1.95)], 0.40, 40)
    for i in range(16):
        x = -0.47 + 0.94 * i / 15
        a = np.linspace(-0.2, np.pi + 0.2, 16)
        m.tube("rope2", [(x, y - 0.18 + 0.41 * np.cos(t), 1.95 + 0.41 * np.sin(t)) for t in a], 0.012, 6)
    m.box("black", (0.35, y - 0.80, 1.80), (0.55, 0.30, 0.45), 0.06)
    tip = (0, y + 4.15, 3.10)
    m.tube(frame, [(0, y + 0.45, 2.30), (0, y + 1.1, 2.72), (0, y + 1.7, 2.98), tip], 0.125, 16)
    for s in (-1, 1):
        m.tube(frame, [(s * 0.55, y + 0.55, 2.2), (0, y + 1.7, 2.92)], 0.06)
    m.box("black", (0, tip[1] + 0.05, 3.08), (0.20, 0.50, 0.42), 0.08)
    m.tube("steel", [(-0.14, tip[1] + 0.10, 3.10), (0.14, tip[1] + 0.10, 3.10)], 0.15, 24)
    m.tube("rope2", [(0.0, y - 0.1, 2.36), (0, y + 1.7, 3.13), (0, tip[1] + 0.1, 3.27)], 0.022, 8)


def deck(m, y0, y1, w, z, side):
    """荷台。縞板と低い枠"""
    m.box("plate", (0, (y0 + y1) / 2, z), (2 * w, y0 - y1, 0.10), 0.02)
    n = round((y0 - y1) / 0.21)
    for i in range(n):
        m.box("plate2", (0, y1 + (i + 0.5) * (y0 - y1) / n, z + 0.055), (2 * w - 0.20, 0.05, 0.02), 0.008, n=1)
    for s in (-1, 1):
        m.box(side, (s * (w + 0.02), (y0 + y1) / 2, z + 0.06), (0.11, y0 - y1 + 0.05, 0.22), 0.04)
    m.box(side, (0, y1 + 0.02, z + 0.06), (2 * w + 0.12, 0.10, 0.22), 0.04)


# ---------- 機種 ----------


def pb(kind, w=False):
    """ピステンブーリー。kind: 300 か 600（400 と 600 は、上から見た寸法がほぼ同じ）"""
    m = Model()
    new = kind == 600
    xo = 2.103 if new else 2.08  # 履帯の外側 4,206 / 4,160 mm
    tracks(m, xo - 1.648, xo, -1.92, 2.28)
    # 車体（幅 2,500 mm）
    m.loft("dark", [(0.62, shape(1.12, 1.12, 2.62, -2.36, 0.05)), (1.06, shape(1.24, 1.24, 2.66, -2.40, 0.06)), (1.12, shape(1.22, 1.22, 2.62, -2.38, 0.06))])
    m.loft("red", [(1.10, shape(1.23, 1.23, 2.52, -0.42, 0.06)), (1.20, shape(1.21, 1.21, 2.50, -0.42, 0.06))])
    # 前の鼻先と前照灯
    m.box("red", (0, 2.70, 1.02), (2.10, 0.42, 0.34), 0.12, n=6)
    m.box("black", (0, 2.78, 1.12), (1.50, 0.30, 0.18), 0.05)
    for x in (-0.86, -0.62, 0.62, 0.86):
        m.box("lamp", (x, 2.90, 1.06), (0.18, 0.08, 0.16), 0.03)
    if new:
        cabin(m, "red", dict(wf=1.10, wr=1.18, yf=2.62, yr=0.50, bulge=0.26, r=0.20, side=0.02), dict(wf=1.12, wr=1.20, yf=2.60, yr=0.46, bulge=0.28, r=0.20, side=0.03), dict(wf=0.86, wr=0.98, yf=2.02, yr=0.62, bulge=0.12, r=0.18, side=0.02))
    else:
        cabin(m, "red", dict(wf=0.98, wr=1.10, yf=2.55, yr=0.62, bulge=0.34, r=0.26, side=0.03), dict(wf=1.00, wr=1.12, yf=2.52, yr=0.58, bulge=0.36, r=0.26, side=0.04), dict(wf=0.80, wr=0.92, yf=2.00, yr=0.72, bulge=0.20, r=0.24, side=0.03), lamps=4)
    # 機関室
    yb = 0.40 if new else 0.50
    m.box("red", (0, (yb - 0.36) / 2, 1.44), (2.30, yb + 0.36, 0.60), 0.10, n=5)
    for s in (-1, 1):
        for i in range(5 if new else 4):
            m.box("black", (s * 0.76, yb - 0.13 - 0.135 * i, 1.745), (0.56, 0.07, 0.03), 0.01, n=1)
    m.box("black", (0, (yb - 0.36) / 2, 1.735), (0.62, 0.52, 0.05), 0.03)
    m.tube("steel", [(1.02, -0.18, 1.5), (1.02, -0.18, 2.35)], 0.075, 24)
    m.tube("black", [(1.02, -0.18, 2.30), (1.02, -0.18, 2.36)], 0.055, 24)
    m.tube("black", [(-1.00, -0.15, 1.6), (-1.00, -0.15, 2.05)], 0.11, 24)
    # 荷台 1,920 x 2,120 mm
    deck(m, -0.34, -2.38, 0.96, 1.26, "red")
    for s in (-1, 1):
        m.box("lampr", (s * 0.95, -2.45, 1.20), (0.20, 0.05, 0.10), 0.02)
    if w:
        winch(m, "red")
    else:
        m.box("black", (0.0, -0.62, 1.50), (1.70, 0.36, 0.40), 0.06)  # 工具箱
    pusher(m, 2.75, 3.90, "red" if not new else "dark")
    blade(m, 1.98, 0.70, 3.80, "alub", "dark")
    half = 2.75 if new else 2.70  # 仕上げ幅 5,500 / 5,400 mm
    hitch(m, -2.38, -3.12, "red")
    tiller(m, half, -3.05, -4.52, "black", "red")
    return m


def df():
    """大原 DF430 / DF400。幅はブレードとロータなしで約 5 m、ロータは 6 m"""
    m = Model()
    xo = 2.48
    tracks(m, xo - 1.95, xo, -1.95, 2.30)
    m.loft("dark", [(0.62, shape(1.12, 1.12, 2.62, -2.36, 0.05)), (1.06, shape(1.27, 1.27, 2.66, -2.42, 0.05)), (1.12, shape(1.25, 1.25, 2.62, -2.40, 0.05))])
    m.loft("grey", [(1.10, shape(1.26, 1.26, 2.52, -0.50, 0.05)), (1.20, shape(1.24, 1.24, 2.50, -0.50, 0.05))])
    m.box("green", (0, 2.68, 1.02), (2.20, 0.42, 0.36), 0.12, n=6)
    m.box("black", (0, 2.78, 1.12), (1.40, 0.28, 0.20), 0.05)
    for x in (-0.90, -0.66, 0.66, 0.90):
        m.box("lamp", (x, 2.88, 1.08), (0.18, 0.08, 0.16), 0.03)
    cabin(m, "green", dict(wf=1.12, wr=1.18, yf=2.52, yr=0.52, bulge=0.14, r=0.14), dict(wf=1.14, wr=1.20, yf=2.50, yr=0.48, bulge=0.15, r=0.14), dict(wf=0.94, wr=1.02, yf=2.02, yr=0.62, bulge=0.07, r=0.14), hatch=False, lamps=6)
    m.box("grey", (0, 1.22, 2.76), (0.9, 0.62, 0.10), 0.05)
    m.box("green", (0, -0.03, 1.46), (2.36, 0.92, 0.62), 0.09, n=5)
    for i in range(6):
        m.box("black", (0, 0.32 - 0.13 * i, 1.775), (1.60, 0.065, 0.03), 0.01, n=1)
    m.tube("steel", [(-1.05, -0.25, 1.5), (-1.05, -0.25, 2.40)], 0.08, 24)
    m.tube("black", [(-1.05, -0.25, 2.35), (-1.05, -0.25, 2.41)], 0.06, 24)
    deck(m, -0.52, -2.40, 1.02, 1.26, "grey")
    m.box("grey", (0.0, -0.78, 1.50), (1.80, 0.36, 0.40), 0.06)
    for s in (-1, 1):
        m.box("lampr", (s * 1.0, -2.47, 1.20), (0.20, 0.05, 0.10), 0.02)
    pusher(m, 2.75, 3.90, "dark")
    blade(m, 2.12, 0.70, 3.80, "steelb", "dark")
    hitch(m, -2.40, -3.12, "grey")
    tiller(m, 3.0, -3.05, -4.52, "grey2", "green")
    return m


MODELS = {"pb300": lambda: pb(300), "pb300w": lambda: pb(300, True), "pb600": lambda: pb(600), "pb600w": lambda: pb(600, True), "df430": df}

# ---------- 色と光 ----------


def col(*c):
    return {"type": "rgb", "value": list(c)}


def mat(c, rough=0.45, metal=0.0, coat=0.0, spec=0.5):
    return {"type": "twosided", "bsdf": {"type": "principled", "base_color": col(*c), "roughness": rough, "metallic": metal, "clearcoat": coat, "clearcoat_gloss": 0.92, "specular": spec}}


MATS = {
    "red": mat((0.60, 0.012, 0.014), 0.34, coat=1.0),
    "green": mat((0.022, 0.30, 0.085), 0.34, coat=1.0),
    "grey": mat((0.34, 0.36, 0.37), 0.42, coat=0.5),
    "grey2": mat((0.11, 0.12, 0.125), 0.45),
    "black": mat((0.018, 0.018, 0.020), 0.42),
    "dark": mat((0.030, 0.031, 0.034), 0.55),
    "rubber": mat((0.012, 0.012, 0.013), 0.75),
    "flap": mat((0.030, 0.030, 0.032), 0.7),
    "comb": mat((0.20, 0.205, 0.21), 0.6),
    "alu": mat((0.62, 0.63, 0.65), 0.38, 0.85),
    "alub": mat((0.70, 0.71, 0.73), 0.34, 0.80),
    "steel": mat((0.52, 0.53, 0.55), 0.30, 0.9),
    "steelb": mat((0.26, 0.27, 0.28), 0.38, 0.5),
    "plate": mat((0.20, 0.205, 0.215), 0.42, 0.6),
    "plate2": mat((0.42, 0.43, 0.45), 0.36, 0.7),
    "rope": mat((0.24, 0.24, 0.24), 0.5, 0.5),
    "rope2": mat((0.55, 0.54, 0.52), 0.4, 0.7),
    "glass": mat((0.016, 0.042, 0.066), 0.08, spec=1.0),
    "lamp": mat((0.92, 0.90, 0.82), 0.25),
    "lampr": mat((0.70, 0.02, 0.02), 0.25),
    "beacon": mat((0.95, 0.30, 0.01), 0.2, coat=1.0),
}


def sky():
    """薄曇りの空。左前の高い所がやわらかく明るい"""
    h, w = 128, 256
    th = (np.arange(h) + 0.5) / h * np.pi
    ph = (np.arange(w) + 0.5) / w * 2 * np.pi
    P, Q = np.meshgrid(ph, th)
    d = np.stack([np.sin(Q) * np.sin(P), np.sin(Q) * np.cos(P), np.cos(Q)], -1)  # 起こしたあとの向き
    sun = np.array([-0.55, 0.50, 0.67])
    sun /= np.linalg.norm(sun)
    up = np.clip(d[..., 2], 0, 1)
    c = d @ sun
    L = 0.30 + 0.42 * (1 - up) ** 2 + 48.0 * np.exp((c - 1) / 0.006) + 1.1 * np.exp((c - 1) / 0.16)
    L[d[..., 2] < 0] = 0.55  # 雪面の照り返し
    img = np.stack([L * 0.98, L * 1.0, L * 1.05], -1).astype(np.float32)
    # 環境光の画像は y が上なので、z が上になるように起こす
    return {"type": "envmap", "bitmap": mi.Bitmap(img), "to_world": T() @ T().rotate([1, 0, 0], 90)}


def render(model, spp, ppm):
    w, h = round(W * ppm), round(H * ppm)
    scene = {
        "type": "scene",
        "integrator": {"type": "path", "max_depth": 5, "hide_emitters": True},
        "sensor": {
            "type": "orthographic", "near_clip": 0.1, "far_clip": 100,
            "to_world": T().look_at(origin=[0, CY, 20], target=[0, CY, 0], up=[0, 1, 0]) @ T().scale([W / 2, W / 2, 1]),
            "film": {"type": "hdrfilm", "width": w, "height": h, "pixel_format": "rgba", "rfilter": {"type": "gaussian"}},
            "sampler": {"type": "multijitter", "sample_count": spp},
        },
        "sky": sky(),
    }
    with tempfile.TemporaryDirectory() as tmp:
        for k, L in model.parts.items():
            f = f"{tmp}/{k}.ply"
            write_ply(f, L)
            scene["m_" + k] = {"type": "ply", "filename": f, "face_normals": True, "bsdf": MATS[k]}
        return np.array(mi.render(mi.load_dict(scene)), dtype=np.float32)


def write_ply(path, parts):
    n = np.cumsum([0] + [len(v) for v, _ in parts])
    V = np.concatenate([v for v, _ in parts]).astype("<f4")
    F = np.concatenate([f + k for (_, f), k in zip(parts, n)]).astype("<i4")
    rows = np.empty(len(F), dtype=[("n", "u1"), ("i", "<i4", 3)])
    rows["n"], rows["i"] = 3, F
    head = f"ply\nformat binary_little_endian 1.0\nelement vertex {len(V)}\nproperty float x\nproperty float y\nproperty float z\nelement face {len(F)}\nproperty list uchar int vertex_indices\nend_header\n"
    Path(path).write_bytes(head.encode() + V.tobytes() + rows.tobytes())


def finish(a, ppm):
    """色を整え、車の下にやわらかい影をつける"""
    al = np.clip(a[..., 3], 0, 1)
    c = a[..., :3] / np.maximum(al, 1e-4)[..., None] * 1.12
    c = np.clip(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0, 1)  # 明暗を写真らしく
    c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-6), 1 / 2.4) - 0.055)
    A = Image.fromarray((al * 255).astype(np.uint8))
    s = np.asarray(A.filter(ImageFilter.GaussianBlur(0.16 * ppm)), float) / 255 * 0.55
    out = al + s * (1 - al)
    rgb = c * (al / np.maximum(out, 1e-4))[..., None]
    return Image.fromarray((np.dstack([rgb, out]) * 255 + 0.5).astype(np.uint8), "RGBA")


if __name__ == "__main__":
    fast = "-q" in sys.argv
    for name in [a for a in sys.argv[1:] if a in MODELS] or MODELS:
        ppm = 48 if fast else PPM
        im = finish(render(MODELS[name](), 48 if fast else 144, ppm), ppm)
        f = Path("/tmp/r3d" if fast else OUT) / f"groomer-{name}.webp"
        im.save(f, quality=86, method=6)
        print(f, im.size, f.stat().st_size)
