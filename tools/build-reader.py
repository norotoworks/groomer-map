"""配車表の写真を読むための部品（ocr/）を作る。

    pip install onnx numpy
    python tools/build-reader.py

文字を探す部品と読む部品は PP-OCRv6 small（PaddleOCR、Apache License 2.0）、計算は ONNX Runtime Web（MIT License）。
iPhoneで取り込む量を減らすために、読む部品から日本語で使わない字を外し、重みを半精度で保存して、gzip で縮める。
ONNX Runtime Web は、共有メモリーを使わない版が入っている最後の 1.18.0 を使う（GitHub Pages では共有メモリーを使えないため）。
作り直したときは、app.js の RSTORE の数字を上げ、最後に出る大きさを RF に写す。
"""
import gzip, hashlib, io, json, pathlib, tarfile, urllib.request
import numpy as np, onnx
from onnx import TensorProto, helper, numpy_helper

OUT = pathlib.Path(__file__).resolve().parent.parent / 'ocr'
NPM = 'https://registry.npmjs.org/'
MODEL = NPM + '@img-text-selection/model-ppocrv6-small/-/model-ppocrv6-small-1.1.0.tgz'  # 公式の ONNX をそのまま配っているもの
ORT = NPM + 'onnxruntime-web/-/onnxruntime-web-1.18.0.tgz'
SHA = {'det.onnx': 'd73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e',
       'rec.onnx': '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634'}
EXTRA = '〜−－—–･髙﨑栁濵槗𠮷'  # Windows の日本語（cp932）にない字のうち、名前などで使うもの


def package(url, names):
    with urllib.request.urlopen(url) as r:
        tar = tarfile.open(fileobj=io.BytesIO(r.read()))
    return {n: tar.extractfile('package/' + n).read() for n in names}


def japanese(c):
    if len(c) != 1:
        return False
    try:
        c.encode('cp932')
        return True
    except UnicodeEncodeError:
        return c in EXTRA


def slim(model):
    """何もしない節（Identity）と、使わない値を外す。"""
    g = model.graph
    del g.value_info[:]
    outputs, alias = {o.name for o in g.output}, {}
    for n in list(g.node):
        n.name = n.doc_string = ''
        if n.op_type == 'Identity' and n.output[0] not in outputs:
            alias[n.output[0]] = n.input[0]
            g.node.remove(n)
    for n in g.node:
        for i, x in enumerate(n.input):
            while x in alias:
                x = alias[x]
            n.input[i] = x
    used = {x for n in g.node for x in n.input} | outputs
    for t in list(g.initializer):
        if t.name not in used:
            g.initializer.remove(t)


def cut(model, count, index):
    """最後の層から、残す字の列だけを取り出す。"""
    g, done = model.graph, 0
    for t in g.initializer:
        if t.name in ('linear_8.w_0', 'linear_8.b_0'):
            a = numpy_helper.to_array(t)
            assert a.shape[-1] == count, a.shape
            t.CopyFrom(numpy_helper.from_array(np.take(a, index, -1), t.name))
            done += 1
    assert done == 2
    shape = g.output[0].type.tensor_type.shape
    del shape.dim[2:]
    shape.dim.add().dim_value = len(index)


def half(model):
    """重みを半精度で持ち、使うときに単精度へ戻す。"""
    g, casts = model.graph, []
    for t in list(g.initializer):
        if t.data_type != TensorProto.FLOAT or np.prod(t.dims) < 256:
            continue
        a = numpy_helper.to_array(t).astype(np.float16)
        g.initializer.remove(t)
        g.initializer.append(numpy_helper.from_array(a, t.name + '_h'))
        casts.append(helper.make_node('Cast', [t.name + '_h'], [t.name], to=TensorProto.FLOAT))
    for c in casts[::-1]:
        g.node.insert(0, c)


def main():
    OUT.mkdir(exist_ok=True)
    m = package(MODEL, ['det.onnx', 'rec.onnx', 'dictionary.json'])
    for n, h in SHA.items():
        assert hashlib.sha256(m[n]).hexdigest() == h, n
    chars = json.loads(m['dictionary.json'])
    chars = chars if isinstance(chars, list) else list(chars.values())[0]
    keep = [i for i, c in enumerate(chars) if japanese(c)]
    det, rec = onnx.load_from_string(m['det.onnx']), onnx.load_from_string(m['rec.onnx'])
    for model in (det, rec):
        slim(model)
    cut(rec, len(chars) + 2, [0] + [i + 1 for i in keep] + [len(chars) + 1])  # 先頭は「字なし」、最後は空白
    for model in (det, rec):
        half(model)
    w = package(ORT, ['dist/ort.wasm.min.js', 'dist/ort-wasm-simd.wasm'])
    files = {'ort-wasm-simd.wasm': w['dist/ort-wasm-simd.wasm'], 'det.onnx': det.SerializeToString(), 'rec.onnx': rec.SerializeToString(),
             'chars.json': json.dumps(''.join(chars[i] for i in keep) + ' ', ensure_ascii=False).encode()}
    (OUT / 'ort.wasm.min.js').write_bytes(w['dist/ort.wasm.min.js'])
    for n, b in files.items():
        (OUT / (n + '.gz')).write_bytes(gzip.compress(b, 9, mtime=0))
    for f in sorted(OUT.iterdir()):
        print(f.name, f.stat().st_size)


if __name__ == '__main__':
    main()
