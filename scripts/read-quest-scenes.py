"""只读场景字节，导出任务触发盒与救护车。使用 python -B，结果只写 stdout。"""
import gc
import json
import runpy
import struct
import sys
from pathlib import Path

import UnityPy

world = runpy.run_path(str(Path(__file__).with_name("read-spt-scenes.py")))["world"]
folders = dict(Custom="bigmap", shorline="shoreline", City="tarkovstreets",
               Shopping_Mall="interchange", Laboratory="laboratory", Woods="woods",
               Factory_Rework="factory4_day", Sandbox="sandbox", Icebreaker="icebreaker",
               Lighthouse="lighthouse", Labyrinth="labyrinth", Reserve_Base="rezervbase", Terminal="terminal")
types = {"ExperienceTrigger", "QuestTrigger", "PlaceItemTrigger", "TriggerFlareSuccess", "TriggerZone", "FlareShootDetectorZone", "TriggerWithId"}


def scan(data, level, location, scripts):
    assets = next(iter(UnityPy.load(data).files.values()))
    ext = [e.path.lower() for e in assets.externals]
    if "globalgamemanagers.assets" not in ext:
        return []
    file_id = ext.index("globalgamemanagers.assets") + 1
    objs = assets.objects
    rows = []

    def chain(go):
        tid = go.m_Component[0].component.path_id
        seen = set()
        while tid:
            if tid in seen:
                raise ValueError("cycle in transform")
            seen.add(tid)
            t = objs[tid].read()
            if not objs[t.m_GameObject.path_id].read().m_IsActive:
                return
            yield t
            if t.m_Father.file_id:
                raise ValueError("external parent")
            tid = t.m_Father.path_id

    for oid, o in objs.items():
        if o.type.name == "GameObject" and location == "tarkovstreets" and b"Gazel_med_off" in o.get_raw_data():
            go = o.read()
            ts = list(chain(go))
            if ts and not ts[-1].m_Father.path_id:
                rows.append(dict(car=go.m_Name, level=level, gameObject=oid, point=world(ts)))
        if o.type.name != "MonoBehaviour":
            continue
        b = o.get_raw_data()
        if len(b) < 36 or not b[12]:
            continue
        gid, f, sid = struct.unpack_from("<q4xiq", b, 4)
        if f != file_id or scripts.get(sid) not in types:
            continue
        go = objs[gid].read()
        ts = list(chain(go))
        if not ts or ts[-1].m_Father.path_id:
            continue
        n = struct.unpack_from("<I", b, 32)[0]
        tag = b[36:36+n].decode("utf8", errors="ignore") if 0 < n < 160 else ""
        for pair in go.m_Component:
            c = objs.get(pair.component.path_id)
            if not c or c.type.name != "BoxCollider":
                continue
            box = c.read()
            if not box.m_Enabled or not box.m_IsTrigger:
                continue

            def corner(x, y, z):
                from types import SimpleNamespace as NS
                vec = NS(**{k: getattr(box.m_Center, k) + v * getattr(box.m_Size, k) / 2
                            for k, v in zip("xyz", (x, y, z))})
                return world([NS(m_LocalPosition=vec, m_LocalScale=NS(x=1,y=1,z=1),
                                 m_LocalRotation=NS(x=0,y=0,z=0,w=1)), *ts])
            corners = [corner(x, y, z) for y in (-1, 1) for x, z in ((-1,-1),(-1,1),(1,1),(1,-1))]
            rows.append(dict(map=location, level=level, gameObject=gid, name=go.m_Name,
                             tag=tag, kind=scripts[sid], point=corner(0, 0, 0), corners=corners))
    return rows


def main():
    root = Path(sys.argv[1]).resolve(strict=True) / "EscapeFromTarkov_Data"
    names = next(o.read_typetree()["scenes"] for o in UnityPy.load((root / "globalgamemanagers").read_bytes()).objects
                 if o.type.name == "BuildSettings")
    scripts = {o.path_id: o.read().m_ClassName for o in UnityPy.load((root / "globalgamemanagers.assets").read_bytes()).objects
               if o.type.name == "MonoScript"}
    needles = [struct.pack("<q", i) + b"\x00\x00\x00\x00" for i, kind in scripts.items() if kind in types]
    rows = []
    for i, name in enumerate(names):
        if not name.startswith("Assets/Content/Locations/") or "Night_Quests" in name:
            continue
        location = folders.get(name.split("/")[3])
        if not location:
            continue
        data = (root / f"level{i}").read_bytes()
        if b"Gazel_med_off" not in data and not any(key in data for key in needles):
            continue
        rows.extend(scan(data, i, location, scripts))
        if i % 10 == 0 or len(data) > 10_000_000:
            gc.collect()
    json.dump(rows, sys.stdout, allow_nan=False)


if __name__ == "__main__":
    main()
