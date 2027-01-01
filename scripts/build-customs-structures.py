"""从本机海关场景生成车体、活动房和门洞的平面轮廓。只保留经底图覆盖检查确认的缺项。"""
import json
import math
from pathlib import Path
import re
import runpy
import sys

import UnityPy
from UnityPy.helpers.MeshHelper import MeshHandler

# 场景与父对象 ID。已排除原图、锁房层画过的屋子。更新底图后用 verify-atlas 复查。
CABINS = {
    5: {31326},
    16: {2719, 7649},
    18: {3619},
    174: {4207, 4214, 13936, 13952, 15745, 15756, 15779, 15788},
}


def features(root, level, railcars, cabins):
    world = runpy.run_path(str(Path(__file__).with_name("read-spt-scenes.py")))["world"]
    assets = next(iter(UnityPy.load((root / f"level{level}").read_bytes()).files.values()))
    objs = assets.objects
    shared = {}

    def chain(go):
        tid = go.m_Component[0].component.m_PathID
        while tid:
            t = objs[tid].read()
            yield t
            tid = t.m_Father.m_PathID

    def component(go, kind):
        return next((objs[co.component.m_PathID].read() for co in go.m_Component
                     if objs[co.component.m_PathID].type.name == kind), None)

    def model(mesh):
        if not mesh.m_FileID:
            return objs[mesh.m_PathID].read()
        path = Path(assets.externals[mesh.m_FileID - 1].path).name
        if path not in shared:
            shared[path] = next(iter(UnityPy.load((root / path).read_bytes()).files.values())).objects
        return shared[path][mesh.m_PathID].read()

    def footprint(collider, transforms):
        mesh = model(collider.m_Mesh)
        c, e = mesh.m_LocalAABB.m_Center, mesh.m_LocalAABB.m_Extent
        def point(x, y):
            p = world(transforms, (x, y, c.z))
            return [round(p["x"], 3), round(p["z"], 3)]
        ring = [point(c.x + i * e.x, c.y + j * e.y) for i, j in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
        # 这批三种工棚的局部 Z 轴朝上，门在 -X 或 -Y 面。取外墙底部两根门柱，避免把窗当成门。
        h = MeshHandler(mesh)
        h.process()
        edge = [point(x, y) for x, y, z in h.m_Vertices if z < .5 and (
            abs(x - c.x + e.x) < .01 and abs(y - c.y) < e.y - .15 or
            abs(y - c.y + e.y) < .01 and abs(x - c.x) < e.x - .15)]
        if len(edge) != 2 or not .8 < math.dist(*edge) < 1.2:
            raise ValueError("活动房门洞发生变化，请重新核对")
        center = world(transforms, (c.x, c.y, c.z))
        return [round(center[k], 3) for k in "xyz"], ring, edge

    for oid, obj in sorted(objs.items()):
        if obj.type.name != "GameObject" or not re.search(rb"Vagon_|Locomotive|Custom_Container_", obj.get_raw_data()):
            continue
        go = obj.read()
        if re.fullmatch("Custom_Container_[234]_COLLIDER", go.m_Name):
            transforms = list(chain(go))
            parent = transforms[1].m_GameObject.m_PathID
            if parent in CABINS[level]:
                cabins.append([f"{level}:{parent}", *footprint(component(go, "MeshCollider"), transforms)])
            continue
        if level != 5 or not re.fullmatch("Vagon_(gondola_.*|hopper_black|tank|movable_doors_grey|shutted_closed)|Locomotive", go.m_Name):
            continue
        if not all(objs[t.m_GameObject.m_PathID].read().m_IsActive for t in chain(go)):
            continue
        lod = component(go, "LODGroup")
        if not lod:
            continue
        target = next(objs[objs[r.renderer.m_PathID].read().m_GameObject.m_PathID].read()
                      for r in lod.m_LODs[0].renderers if 'SHADOW' not in
                      objs[objs[r.renderer.m_PathID].read().m_GameObject.m_PathID].read().m_Name.upper())
        box = model(component(target, "MeshFilter").m_Mesh).m_LocalAABB
        c, e = box.m_Center, box.m_Extent
        transforms = list(chain(target))
        # 海关车体模型的本地 Z 轴指向车顶。侧翻的车和河面浮桥不作为在轨车辆绘制。
        def point(i, j):
            p = world(transforms, (c.x + i * e.x, c.y + j * e.y, c.z))
            return [round(p["x"], 2), round(p["z"], 2)]
        cx, cz = point(0, 0)
        if not (-372 < cx < 698 and -307 < cz < 237):
            continue
        if math.dist(point(-1, -1), point(1, -1)) < 2 or 120 < cx < 150 and -20 < cz < 24:
            continue
        railcars.append([oid, [point(i, j) for i, j in ((-1, -1), (-1, 1), (1, 1), (1, -1))]])


if __name__ == "__main__":
    target = Path(__file__).resolve().parents[1] / "renderer/common/customs-structures.js"
    spt = Path(sys.argv[1]).resolve(strict=True)
    db = spt / "SPT_Runtime/SPT_Data"
    if json.loads((db / "configs/core.json").read_bytes())["compatibleTarkovVersion"] != "1.3.5.1.48982":
        raise SystemExit("请先复核新场景的对象 ID 和碰撞边界")
    cars, cabins = [], []
    for level in CABINS:
        features(spt / "EscapeFromTarkov_Data", level, cars, cabins)
    if len(cars) != 36 or sorted(c[0] for c in cabins) != sorted(f"{lv}:{id}" for lv in CABINS for id in CABINS[lv]):
        raise SystemExit("场景对象变化，请先核对海关轨道车辆和活动房")
    def rows(records):
        return ",\n".join("  " + json.dumps(r, separators=(",", ":")) for r in records)
    data = ("// scripts/build-customs-structures.py · 世界坐标。车体为对象 ID、轮廓（x, z）。\n"
            "export const railcars = [\n" + rows(cars) + "\n];\n"
            "// 活动房为场景与父对象 ID、中心（x, y, z）、墙线与门洞（x, z）。\n"
            "export const cabins = [\n" + rows(cabins) + "\n];\n").encode()
    if "--check" in sys.argv:
        if target.read_bytes() != data:
            raise SystemExit("海关本地轮廓与场景不一致")
    else:
        target.write_bytes(data)
    print(f"海关轨道车辆 {len(cars)}，活动房 {len(cabins)}")
