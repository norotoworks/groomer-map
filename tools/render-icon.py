"""ホーム画面のアイコン（icon-*.png）を作る。夜の雪面を、ライトをつけて走る雪上車の絵。

    pip install mitsuba numpy pillow shapely
    python tools/render-icon.py       # 作り直す
    python tools/render-icon.py -q    # 粗く早く。/tmp/icon-draft.png に出す

車の形は render-groomers.py のピステンブーリー600を使う。メーカーのロゴは入れない。
単位は m。x は右、y は前、z は上。
"""
import importlib.util
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("groomers", HERE / "render-groomers.py")
rg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rg)
mi, T = rg.mi, rg.T
SIZE, SPP = 720, 80  # 描く大きさと、1px あたりの光線の数

# ---------- 車と雪面 ----------


def lamp(m, x, y, z, r, n=32):
    """前を向いた丸いライト"""
    m.tube("black", [(x, y - 0.13, z), (x, y - 0.01, z)], r + 0.035, n)
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    V = np.array([(x, y, z)] + [(x + r * np.cos(k), y, z + r * np.sin(k)) for k in t], float)
    i = np.arange(n)
    m.add("lamp", V, np.stack([0 * i, i + 1, (i + 1) % n + 1], 1))


def groomer():
    """ブレードは、小さく見たときに車体が隠れないように、実物より低く、狭くする"""
    old = rg.blade
    rg.blade = lambda m, half, wing, y, mat, back, hgt=1.12: old(m, half - 0.10, wing, y, mat, back, 0.86)
    m = rg.pb(600)
    rg.blade = old
    for k in range(4):
        lamp(m, 0.74 * (2 * k / 3 - 1), 2.26, 2.82, 0.125)
    for x in (-0.78, 0.78):
        lamp(m, x, 2.98, 1.13, 0.135)
    return m


def noise(x, y, seed, k):
    r = np.random.default_rng(seed)
    p = r.uniform(0, 6.28, (k, 2))
    a = r.uniform(0, 6.28, k)
    f = 2 ** r.uniform(-1.5, 1.2, k)
    return sum(np.sin((np.cos(a[i]) * x + np.sin(a[i]) * y) * f[i] + p[i, 0]) / f[i] ** 0.8 for i in range(k)) / k


def snow(n=520):
    """前はまだ圧雪していない雪、後ろには圧雪の筋"""
    X, Y = np.meshgrid(np.linspace(-26, 26, n), np.linspace(-60, 18, n))
    Z = 0.06 * noise(X, Y, 3, 14) * (Y > 4.6)
    Z = Z + np.where((Y < -4.5) & (np.abs(X) < 2.75), 0.035 * np.cos(X * 2 * np.pi / 0.42), 0)
    a = (np.arange(n - 1)[:, None] * n + np.arange(n - 1)[None]).ravel()
    F = np.concatenate([np.stack([a, a + 1, a + n + 1], 1), np.stack([a, a + n + 1, a + n], 1)])
    return np.stack([X, Y, Z], -1).reshape(-1, 3), F


# ---------- 光とカメラ ----------


def night():
    """夜空と、低い所の弱い月明かり"""
    h, w = 64, 128
    P, Q = np.meshgrid((np.arange(w) + 0.5) / w * 2 * np.pi, (np.arange(h) + 0.5) / h * np.pi)
    d = np.stack([np.sin(Q) * np.sin(P), np.sin(Q) * np.cos(P), np.cos(Q)], -1)
    u = np.clip(d[..., 2], 0, 1)[..., None]
    c = np.array([0.045, 0.08, 0.20]) * (1 - u) ** 3 + np.array([0.010, 0.024, 0.080]) * (1 - (1 - u) ** 3)
    c = np.where(d[..., 2:3] < 0, np.array([0.05, 0.065, 0.11]), c)
    moon = np.array([0.80, -0.50, 0.36])
    moon /= np.linalg.norm(moon)
    c = c + np.array([12, 17, 32]) * np.exp((d @ moon - 1) / 0.012)[..., None]
    return {"type": "envmap", "bitmap": mi.Bitmap(c.astype(np.float32)), "to_world": T() @ T().rotate([1, 0, 0], 90)}


def spot(o, t, power, angle):
    return {"type": "spot", "to_world": T().look_at(origin=o, target=t, up=[0, 0, 1]), "intensity": rg.col(*power), "cutoff_angle": angle, "beam_width": angle * 0.45}


def render(size, spp):
    dull = rg.mat((0.20, 0.235, 0.29), 0.34, 0.6)  # 夜の色に合わせた、暗い金属
    mats = {**rg.MATS, "alub": dull, "steelb": dull}
    glow = {"lamp": (30, 26, 17), "beacon": (9, 3.2, 0.3), "lampr": (3, 0.1, 0.1)}
    scene = {
        "type": "scene",
        "integrator": {"type": "path", "max_depth": 6, "hide_emitters": True},
        "sky": night(),
        "sensor": {
            "type": "perspective", "fov": 26.6,
            "to_world": T().look_at(origin=[-5.6, 12.6, 3.6], target=[0.16, 0.25, 1.36], up=[0, 0, 1]),
            "film": {"type": "hdrfilm", "width": size, "height": size, "pixel_format": "rgba", "rfilter": {"type": "gaussian"}},
            "sampler": {"type": "multijitter", "sample_count": spp},
        },
        "head0": spot([-0.55, 3.0, 2.8], [-1.32, 13, -0.8], (66, 58, 40), 34),
        "head1": spot([0.55, 3.0, 2.8], [1.32, 13, -0.8], (66, 58, 40), 34),
        "fill": spot([-10, 14, 10], [0, 1, 1], (330, 370, 520), 16),  # 車体の色が見えるように、左前から弱く照らす
    }
    with tempfile.TemporaryDirectory() as tmp:
        for k, L in groomer().parts.items():
            rg.write_ply(f"{tmp}/{k}.ply", L)
            scene["m_" + k] = {"type": "ply", "filename": f"{tmp}/{k}.ply", "face_normals": True, "bsdf": mats[k]}
            if k in glow:
                scene["m_" + k]["emitter"] = {"type": "area", "radiance": rg.col(*glow[k])}
        rg.write_ply(f"{tmp}/snow.ply", [snow()])
        scene["snow"] = {"type": "ply", "filename": f"{tmp}/snow.ply", "face_normals": False, "bsdf": rg.mat((0.86, 0.90, 0.96), 0.75, spec=0.2)}
        return np.array(mi.render(mi.load_dict(scene)), dtype=np.float32)


# ---------- 背景と仕上げ ----------


def backdrop(n):
    """星空と、遠くの山"""
    stops = [(0, (0.006, 0.016, 0.065)), (0.30, (0.016, 0.05, 0.17)), (0.50, (0.08, 0.17, 0.44)), (1, (0.08, 0.17, 0.44))]
    y = np.linspace(0, 1, n)
    bg = np.stack([np.interp(y, [s[0] for s in stops], [s[1][k] for s in stops]) for k in range(3)], -1)
    bg = bg[:, None, :].repeat(n, 1).astype(np.float32)
    r = np.random.default_rng(5)
    k = max(1, n // 230)
    for _ in range(26):
        x, y = r.integers(4, n - 6), int(r.uniform(0.03, 0.22) * n)
        bg[y : y + k, x : x + k] += np.array([0.8, 0.9, 1.1]) * r.uniform(0.3, 1) ** 2
    r = np.random.default_rng(11)
    x = np.linspace(0, 1, n)
    top = np.interp(x, [0, 0.14, 0.30, 0.70, 0.88, 1], [0.30, 0.17, 0.31, 0.26, 0.115, 0.24])
    for o in range(5):
        c = 5 * 2**o
        top += 0.012 / 2**o * np.interp(x * c, np.arange(c + 2), r.uniform(-1, 1, c + 2))
    Y = np.arange(n)[:, None] - top[None] * n
    a = np.clip(Y / 1.5 + 0.5, 0, 1)[..., None]
    d = np.clip(Y / (n * 0.35), 0, 1)[..., None]
    return bg * (1 - a) + (np.array([0.030, 0.075, 0.21], np.float32) * (1 - d) + np.array([0.07, 0.15, 0.38], np.float32) * d) * a


def resize(a, m):
    f = Image.BILINEAR if m > len(a) else Image.BOX
    return np.stack([np.asarray(Image.fromarray(a[..., k].astype(np.float32)).resize((m, m), f)) for k in range(3)], -1)


def blur(a, r):
    k = np.exp(-0.5 * (np.arange(-int(3 * r) - 1, int(3 * r) + 2) / max(r, 0.3)) ** 2)
    k /= k.sum()
    p = len(k) // 2
    for ax in (0, 1):
        q = np.pad(a, [(p, p) if i == ax else (0, 0) for i in range(3)], mode="edge")
        a = np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), ax, q)
    return a


def finish(a):
    """背景を重ね、ライトをにじませて、明暗を写真らしくする"""
    n = len(a)
    c = a[..., :3] + backdrop(n) * (1 - a[..., 3:4])
    h = np.maximum(c - 1.2, 0)
    h = h / (1 + h / 6)
    for r, w in ((0.012, 0.7), (0.04, 0.5), (0.13, 0.36)):
        m = min(n, max(48, int(4 / r)))  # 大きなにじみは、縮めてからぼかす
        c = c + resize(blur(resize(h, m), r * m), n) * w
    c = np.maximum(c, 0)
    c = np.clip(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0, 1)
    c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-6), 1 / 2.4) - 0.055)
    return Image.fromarray((c * 255 + 0.5).astype("uint8"))


if __name__ == "__main__":
    if "-q" in sys.argv:
        finish(render(400, 32)).save("/tmp/icon-draft.png")
        sys.exit()
    im = finish(render(SIZE, SPP))
    for n in (180, 192, 512):
        o = im.resize((n, n), Image.LANCZOS)
        if n < 300:
            o = o.filter(ImageFilter.UnsharpMask(radius=0.8, percent=60, threshold=2))
        f = rg.OUT / f"icon-{n}.png"
        o.save(f, compress_level=9)
        print(f, f.stat().st_size)
