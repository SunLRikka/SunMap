"""只读取 SPT 的 AI 可走面，导出按高度分层的采样行，不保存场景、模型或原始网格。"""
import argparse
import array
import gzip
import json
import math
import pathlib
import struct
import sys

import UnityPy
from spt_doors import MAPS

STEP = 0.4


def scan(poly, spans):
    # 在世界坐标中水平切凸多边形，保留两端的实际高度。楼上楼下的区间可在同一行重叠。
    lo, hi = min(p[2] for p in poly), max(p[2] for p in poly)
    for z in range(math.ceil(lo), math.ceil(hi)):
        hits = []
        a, b, c = poly[-1]
        for x, y, t in poly:
            if (t > z) != (c > z):
                k = (z - c) / (t - c)
                hits.append((a + k * (x - a), b + k * (y - b)))
            a, b, c = x, y, t
        if len(hits) != 2:
            continue
        (a, b), (x, y) = sorted(hits)
        start, end = math.ceil(a), math.ceil(x) - 1
        if start > end:
            continue
        slope = (y - b) / (x - a)
        spans.extend((z, start, end, round(b + (start - a) * slope), round(b + (end - a) * slope)))


def sample(raw, spans):
    if struct.unpack_from("<7f", raw, len(raw) - 32) != (0, 0, 0, 1, 0, 0, 0):
        raise ValueError("场景导航网格需要额外变换")
    off = 4 + ((struct.unpack_from("<I", raw)[0] + 3) & ~3)
    count = struct.unpack_from("<I", raw, off)[0]
    off += 4
    for _ in range(count):
        length = struct.unpack_from("<I", raw, off)[0]
        off += 4
        header = struct.unpack_from("<4s6i", raw, off)
        if header[:2] != (b"VAND", 16):
            raise ValueError("导航数据布局已变")
        faces, vertices = header[5:7]
        start = off + 72
        points = [(x / STEP, y * 100, z / STEP)
                  for x, y, z in struct.iter_unpack("<3f", raw[start:start + vertices * 12])]
        start += vertices * 12
        for i in range(faces):
            *ids, flags, n = struct.unpack_from("<6H12xIB", raw, start + 32 * i)
            if not 3 <= n <= 6 or flags not in {1, 32}:
                raise ValueError("请核对新场景的通行区域")
            scan([points[j] for j in ids[:n]], spans)
        off += length + 16


def packed(spans):
    # 逐行增量编码。将水平距离、高程差分列，避免把连续路面也按逐格高度打包。
    rows = sorted(struct.iter_unpack("<5h", spans[2:]))
    out = array.array("h", spans[:2])
    cols = [array.array("h") for _ in range(5)]
    pz = px = py = 0
    for z, x, end, y, last in rows:
        cols[0].append(z - pz)
        cols[1].append(x - px)
        cols[2].append(end - x)
        cols[3].append(y - py)
        cols[4].append(last - y)
        pz, px, py = z, x, y
    for col in cols:
        out.extend(col)
    if sys.byteorder != "little":
        out.byteswap()
    return out.tobytes()


def main():
    args = argparse.ArgumentParser()
    args.add_argument("spt", type=pathlib.Path)
    args.add_argument("--check", action="store_true")
    opt = args.parse_args()
    base = pathlib.Path(__file__).resolve().parents[1] / "data" / "navigation"
    if json.loads((opt.spt / "SPT_Runtime/SPT_Data/configs/core.json").read_bytes())["compatibleTarkovVersion"] != "1.3.5.1.48982":
        raise ValueError("请先核对新构建的通行面")
    root = opt.spt / "EscapeFromTarkov_Data"
    names = next(x.read_typetree()["scenes"] for x in UnityPy.load((root / "globalgamemanagers").read_bytes()).objects
                 if x.type.name == "BuildSettings")
    seen = set()
    for i, name in enumerate(names):
        key = MAPS.get(name.partition("/Locations/")[2].partition("/")[0])
        if not key or "_ai." not in name.lower() or "dark_" in name:
            continue
        spans = array.array("h", [0x5355, round(STEP * 100)])
        for obj in UnityPy.load((root / f"sharedassets{i}.assets").read_bytes()).objects:
            if obj.type.name == "NavMeshData":
                sample(obj.get_raw_data(), spans)
        if len(spans) < 7 or key in seen:
            raise ValueError(f"{key} 导出异常")
        seen.add(key)
        file = base / (key + ".gz")
        body = packed(spans)
        if opt.check:
            if gzip.decompress(file.read_bytes()) != body:
                raise ValueError(f"{key} 采样需要更新")
        else:
            base.mkdir(exist_ok=True)
            file.write_bytes(gzip.compress(body, compresslevel=5, mtime=0))
        print(key, len(spans) // 5, file.stat().st_size, flush=True)
    if seen != set(MAPS.values()):
        raise ValueError("缺少场景")


if __name__ == "__main__":
    main()
