"""只读 SPT 5.0 的 Unity 场景。只向 stdout 输出 JSON，不加载游戏或插件。"""
import collections
import gc
import json
import re
import struct
import sys
from pathlib import Path

import UnityPy


def cross(u, v):
    x, y, z = u
    a, b, c = v
    return y*c-z*b, z*a-x*c, x*b-y*a


def world(transforms, local=(0., 0., 0.)):
    # Transform 链从叶到根。仅相加 localPosition 会错放旋转、缩放过的活动预制体。
    v = local
    for t in transforms:
        s, r, b = t.m_LocalScale, t.m_LocalRotation, t.m_LocalPosition
        v = [s.x*v[0], s.y*v[1], s.z*v[2]]
        q = (r.x, r.y, r.z)
        dv = cross(q, [c+r.w*x for c, x in zip(cross(q, v), v)])
        v = [x+2*y+z for x, y, z in zip(v, dv, (b.x, b.y, b.z))]
    return dict(zip("xyz", (round(x, 5) for x in v)))


def scan_scene(data, scripts, level, name, doors=None):
    env = UnityPy.load(data)
    assets = next(iter(env.files.values()))
    files = [e.path.lower() for e in assets.externals]
    if doors is not None and "globalgamemanagers.assets" not in files:
        return
    script_file = files.index("globalgamemanagers.assets") + 1
    objs = assets.objects
    transform = {}
    mono = {}
    counts = collections.Counter()
    for oid, obj in objs.items():
        if obj.type.name == "Transform":
            # m_GameObject PPtr，等确有目标才解析完整的父链。
            transform[struct.unpack_from("<q", obj.get_raw_data(), 4)[0]] = oid
        if obj.type.name != "MonoBehaviour":
            continue
        raw = obj.get_raw_data()
        gid, file_id, sid = struct.unpack_from("<q4xiq", raw, 4)
        if file_id == script_file and sid in scripts:
            cls = scripts[sid]
            mono[oid] = (cls, gid)
            counts[cls] += 1

    def chain(gid):
        tid = transform[gid]
        seen = set()
        while tid:
            if tid in seen or objs[tid].type.name != "Transform":
                raise ValueError(f"level{level}: bad transform {tid}")
            seen.add(tid)
            t = objs[tid].read()
            yield t
            if t.m_Father.file_id:
                raise ValueError("external parent")
            tid = t.m_Father.path_id

    def anchor(gid):
        ts = list(chain(gid))
        nodes = [objs[t.m_GameObject.path_id].read() for t in reversed(ts)]
        return dict(gid=gid, path="/".join(n.m_Name for n in nodes), position=world(ts),
                    active=all(n.m_IsActive for n in nodes))

    def enabled(mid):
        return objs[mid].get_raw_data()[12] == 1

    def references(raw, offset):
        n, = struct.unpack_from("<i", raw, offset)
        if n < 0 or offset + 4 + 12*n > len(raw):
            raise ValueError(f"level{level}: unknown list layout")
        return [struct.unpack_from("<iq", raw, offset+4+12*j) for j in range(n)]

    if doors is not None:
        for mid, (cls, gid) in mono.items():
            if enabled(mid):
                doors(cls, mid, objs[mid].get_raw_data(), anchor(gid), chain(gid))
        return

    zones = {}
    for mid, (cls, gid) in mono.items():
        if cls != "BotZone" or not enabled(mid):
            continue
        raw = objs[mid].get_raw_data()
        # 当前 BotZone 的首个 PPtr 数组为该区可用的 PatrolWay，排除孤立和禁用的旧对象。
        for file_id, way in references(raw, 52):
            if file_id == 0 and way in mono and mono[way][0].startswith("PatrolWay"):
                zones[way] = gid

    result = dict(level=level, scene=name, trees=[], poi=[], ways=[], checks=[], counts={
        k: v for k, v in counts.items() if k.startswith(("Patrol", "BotZone", "AIPlaceInfoLogic"))
        or k in ("SpawnPointMarker", "ChristmasTreePoI", "KojaniyTargetLoot", "EventEnvironment")})
    for mid, (cls, gid) in mono.items():
        if cls == "TreeInteractive":
            # 灯串、礼物、AI 兴趣点、树木分组均不代表树根。要求松树模型下有真实树碰撞组件。
            ts = list(chain(gid))
            for t in ts:
                root = t.m_GameObject.path_id
                if re.fullmatch(r"Christmas_Pine_\d+( \(\d+\))?", objs[root].read().m_Name, re.I):
                    item = anchor(root)
                    if item["path"].startswith("NewYear_Event/"):
                        result["trees"].append(item)
                    break
        elif cls == "ChristmasTreePoI":
            result["poi"].append(anchor(gid))
        elif cls in ("PatrolWay", "PatrolWayWithName") and mid in zones and enabled(mid):
            way = anchor(gid)
            if not way["active"]:
                continue
            raw = objs[mid].get_raw_data()
            refs = references(raw, 36)
            tag = ""
            if cls == "PatrolWayWithName":
                offset = 48 + 12*len(refs)
                n, = struct.unpack_from("<i", raw, offset)
                if n < 0 or offset + 4 + ((n+3)//4)*4 != len(raw):
                    raise ValueError(f"level{level}: unknown PatrolWayWithName layout")
                tag = raw[offset+4:offset+4+n].decode("utf8")
            zone = objs[zones[mid]].read().m_Name
            points = []
            for fid, pid in refs:
                if fid or pid not in mono or mono[pid][0] != "PatrolPoint" or not enabled(pid):
                    break
                pt = anchor(mono[pid][1])
                if not pt["active"] or not pt["path"].startswith(way["path"]+"/"):
                    break
                points.append(pt)
            if points and len(points) == len(refs):
                result["ways"].append(dict(**way, zone=zone, tag=tag, component=cls, points=points))
        elif cls in ("ExperienceTrigger", "PlaceItemTrigger", "Door", "KeycardDoor") or cls.endswith("ExfiltrationPoint"):
            raw = objs[mid].get_raw_data()[32:]
            strings = [b.decode("ascii") for b in re.findall(rb"[a-zA-Z0-9][ -~]{2,}", raw)]
            if cls in ("Door", "KeycardDoor"):
                strings = [s for s in strings if re.fullmatch("[a-f0-9]{24}", s)]
            if strings:
                result["checks"].append(dict(kind=cls, ids=strings, position=world(chain(gid))))
    return result


def main():
    root = Path(sys.argv[1]).resolve(strict=True) / "EscapeFromTarkov_Data"
    # 避免把目录或文件路径交给 Unity 加载器进行依赖发现。
    def read(file):
        return (root / file).read_bytes()

    settings = UnityPy.load(read("globalgamemanagers"))
    names = next(x.read_typetree()["scenes"] for x in settings.objects if x.type.name == "BuildSettings")
    assets = UnityPy.load(read("globalgamemanagers.assets"))
    if "--doors" in sys.argv:
        from spt_doors import export_doors
        export_doors(root, names, assets, scan_scene, read)
        return
    scripts = {x.path_id: x.read().m_ClassName for x in assets.objects if x.type.name == "MonoScript"}
    out = []
    for i, name in enumerate(names):
        if "/Locations/" not in name:
            continue
        data = read("level"+str(i))
        if (re.search(r"(_ai[_.]|_design_?main\.)", name, re.I) or b"Christmas_Pine_" in data
                or b"door_" in data and re.search(rb"\x18\x00\x00\x00[a-f0-9]{24}", data)):
            out.append(scan_scene(data, scripts, i, name))
            gc.collect()
    json.dump(dict(levels=len(names), locations=sum("/Locations/" in n for n in names),
                   unityPy=UnityPy.__version__, scenes=out), sys.stdout, allow_nan=False)


if __name__ == "__main__":
    main()
