"""从 SPT 的森林节日场景生成浮桥中心线和集装箱平台的平面轮廓。"""
import json
from pathlib import Path
import runpy
import sys

import UnityPy
from UnityPy.helpers.MeshHelper import MeshHandler


def outline(points):
    # 多个箱顶连成一片，省去重叠内边。小船用船体碰撞网格，保留尖头。
    def half(rows):
        chain = []
        for x, z in rows:
            while len(chain) >= 2:
                (a, b), (c, d) = chain[-2:]
                if (c - a) * (z - b) - (d - b) * (x - a) > .06:
                    break
                chain.pop()
            chain.append((x, z))
        return chain[:-1]
    points = sorted(set(points))
    return half(points) + half(reversed(points))


def plan(root):
    world = runpy.run_path(str(Path(__file__).with_name("read-spt-scenes.py")))["world"]
    assets = next(iter(UnityPy.load((root / "level522").read_bytes()).files.values()))
    objs, shared = assets.objects, {}

    def chain(obj):
        tid = obj.m_Component[0].component.m_PathID
        while tid:
            t = objs[tid].read()
            yield t
            tid = t.m_Father.m_PathID

    def point(p):
        return round(p["x"], 2), round(p["z"], 2)

    def shape(oid):
        go = objs[oid].read()
        transforms = list(chain(go))
        mesh = next(objs[co.component.m_PathID].read().m_Mesh for co in go.m_Component
                    if objs[co.component.m_PathID].type.name in ("MeshCollider", "MeshFilter"))
        path = Path(assets.externals[mesh.m_FileID - 1].path).name
        if path not in shared:
            shared[path] = next(iter(UnityPy.load((root / path).read_bytes()).files.values())).objects
        model = shared[path][mesh.m_PathID].read()
        if oid == 1109:
            h = MeshHandler(model)
            h.process()
            return outline(point(world(transforms, v)) for v in h.m_Vertices)
        c, e = model.m_LocalAABB.m_Center, model.m_LocalAABB.m_Extent
        corners = [world(transforms, (c.x + i * e.x, c.y + j * e.y, c.z + k * e.z))
                   for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
        return outline(point(p) for p in sorted(corners, key=lambda p: p["y"])[-4:])

    # 由岸到湖依次为木板、三节栈桥、接驳木板和末节。高低不同的水下支撑不算可走桥面。
    bridge = [point(world(list(chain(objs[oid].read())))) for oid in (947, 589, 459, 87, 1013, 829)]
    for index, oid in ((0, 947), (-1, 829)):
        edge = sorted(shape(oid))
        a, b = edge[:2] if index == 0 else edge[-2:]
        bridge[index] = tuple(round((i + j) / 2, 2) for i, j in zip(a, b))
    deck = [p for oid in (1064, 1065, 1066, 1102, 1290, 1360) for p in shape(oid)]
    # 末节木板搭在箱门上，只有箱顶会在桥尾留一道假水沟。
    deck.extend(point(world(list(chain(objs[oid].read())))) for oid in (1104, 1163))
    platform = outline(deck)
    return dict(bridge=bridge, platform=platform, boat=shape(1109), container=shape(1361))


if __name__ == "__main__":
    target = Path(__file__).resolve().parents[1] / "renderer/common/woods-pontoon.js"
    layers = plan(Path(sys.argv[1]) / "EscapeFromTarkov_Data")
    text = "// scripts/build-woods-pontoon.py · SPT level522，森林节日浮桥世界坐标（x, z）。\n"
    text += "export const pontoon = {\n" + "".join(
        "  " + key + ": " + json.dumps(rows, separators=(",", ":")) + ",\n" for key, rows in layers.items()) + "};\n"
    if "--check" in sys.argv:
        if text != target.read_text(encoding="utf-8"):
            raise SystemExit("森林节日场景发生变化，请核对浮桥轮廓")
    else:
        target.write_text(text, encoding="utf-8", newline="\n")
