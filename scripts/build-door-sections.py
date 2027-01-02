"""从本机 SPT 只读提取缺少门沿的实体门扇与储备站岗哨剖面。"""
import argparse
from copy import copy
from collections import defaultdict
from functools import lru_cache
import gc
from importlib import import_module
import json
import math
from pathlib import Path
import struct

import UnityPy
from UnityPy.helpers.MeshHelper import MeshHandler

world = import_module("read-spt-scenes").world
data = Path(__file__).resolve().parents[1] / "data"


def load(path):
    return json.loads(path.read_bytes().decode("utf-8-sig"))


def scene(path):
    return next(iter(UnityPy.load(path.read_bytes()).files.values()))


@lru_cache(maxsize=2)
def shared(path):
    return scene(path).objects


def components(objects, go):
    return [objects[c.component.path_id] for c in go.m_Component]


def transforms(objects, go):
    tid = go.m_Component[0].component.path_id
    while tid:
        t = objects[tid].read()
        yield t
        tid = t.m_Father.path_id


def collider(root, assets, go):
    # 交互盒常在把手附近。只认实体碰撞体，不取受击盒、阴影、玻璃和交互触发盒。
    objects = assets.objects
    found = []
    for child in next(transforms(objects, go)).m_Children:
        target = objects[objects[child.path_id].read().m_GameObject.path_id].read()
        name = target.m_Name.lower()
        if not target.m_IsActive or "collider" not in name or "ballistic" in name:
            continue
        for obj in components(objects, target):
            if obj.type.name != "MeshCollider":
                continue
            obj = obj.read()
            if not obj.m_Enabled or obj.m_IsTrigger or not obj.m_Mesh.path_id:
                continue
            found.append((obj.m_Mesh, tuple(transforms(objects, target))))
    if len(found) != 1:
        return None
    ref, chain = found[0]
    if ref.file_id:
        objects = shared(root / Path(assets.externals[ref.file_id-1].path).name)
    return objects[ref.path_id].read(), chain


def closed_pose(chain, gid, raw):
    # 已开启的门扇在墙边。只给角度和局部铰链旋转一致、关门角为零的模型复位。
    # 同款左右门的铰链轴相反，校验旋转量后直接用父坐标系，避免误用世界坐标的正负号。
    def number(offset):
        return struct.unpack_from("<I", raw, offset)[0]
    def skip(offset):
        return offset+4+((number(offset)+3) & ~3)
    offset = 56
    for _ in range(number(52)):
        offset = skip(offset+4)
    offset = skip(skip(offset+4)+12)
    angle, shut = struct.unpack_from("<ff",raw,offset)
    opened = struct.unpack_from("<f",raw,offset+56)[0]
    if number(offset+92) != 4 or angle != opened or shut != 0:
        return None
    result = list(chain)
    i = next(i for i,t in enumerate(chain) if t.m_GameObject.path_id == gid)
    rot = chain[i].m_LocalRotation
    amount = math.degrees(2*math.atan2(abs(rot.z),abs(rot.w)))
    if abs(rot.x)+abs(rot.y) > .001 or abs(amount-abs(angle)) > .03:
        return None
    result[i] = copy(chain[i])
    result[i].m_LocalRotation = type(rot)(0,0,0,1)
    return result


def door_edge(mesh, chain, at):
    box = mesh.m_LocalAABB
    c, r = box.m_Center, box.m_Extent
    def end(axis, sign):
        local = [getattr(c, k) + (sign * getattr(r, k) if k == axis else 0) for k in "xyz"]
        return tuple(world(chain, local).values())
    axes = [(end(k,-1), end(k,1)) for k in "xyz"]
    width, depth, height = sorted(axes, key=lambda e: math.dist(e[0][::2],e[1][::2]), reverse=True)
    edge = [p[::2] for p in width]
    if not (.48 <= math.dist(*edge) <= 3.4 and math.dist(*depth) <= .45 and
            abs(height[0][1]-height[1][1]) > 1.35 and abs(width[0][1]-width[1][1]) < .08):
        return None
    if min(math.dist(p, at[::2]) for p in edge) > .35:
        return None
    return [[round(k,4) for k in p] for p in edge]


def tower_plan(mesh, chain, y):
    # 按岗哨门下沿附近的平台截取地板和窗台下方的墙，保留楼梯开口和护栏。
    h = MeshHandler(mesh)
    h.process()
    points = [tuple(world(chain, p).values()) for p in h.m_Vertices]
    deck, walls = [], set()
    cut = y-.45
    for sub in h.get_triangles():
        for face in sub:
            tri = [points[i] for i in face]
            if all(abs(p[1] - (y-1.05)) < .06 for p in tri):
                deck.append([[round(v,3) for v in p[::2]] for p in tri])
            hits = []
            for a,b in zip(tri,tri[1:]+tri[:1]):
                if (a[1] > cut) != (b[1] > cut):
                    t = (cut-a[1])/(b[1]-a[1])
                    hits.append(tuple(round(a[k]+t*(b[k]-a[k]),3) for k in (0,2)))
            if len(hits)==2 and math.dist(*hits)>.005:
                walls.add(tuple(sorted(hits)))
    if not deck or not walls:
        raise ValueError("岗哨平台或墙体未匹配")
    elevation = max(p[1] for p in points if abs(p[1] - (y-1.05)) < .06)
    return dict(deck=deck, walls=sorted(walls), elevation=round(elevation,3))


def build(root):
    build_id = load(root / "SPT_Runtime/SPT_Data/configs/core.json")["compatibleTarkovVersion"]
    if build_id != "1.3.5.1.48982":
        raise ValueError("请先核对新版场景组件和门洞")
    root = root / "EscapeFromTarkov_Data"
    levels = defaultdict(list)
    result = defaultdict(dict)
    for file in ("free-doors.json", "lock-rooms.json"):
        source = load(data / file)
        if source["build"] != build_id:
            raise ValueError("门和场景快照版本不同")
        for mid, group in source["maps"].items():
            for d in group["doors"] if isinstance(group,dict) else group:
                if d.get("edge") or d.get("special"):
                    continue
                at = d["at"] if "at" in d else [d[k] for k in "xyz"]
                levels[d["level"]].append((mid,d["component"],at,d.get("open")))
    for level, records in sorted(levels.items()):
        assets = scene(root / f"level{level}")
        objects = assets.objects
        for mid, component, at, is_open in records:
            raw = objects[component].get_raw_data()
            gid = struct.unpack_from("<q",raw,4)[0]
            go = objects[gid].read()
            chain = tuple(transforms(objects,go))
            if math.dist(tuple(world(chain).values()), at) > .03:
                raise ValueError("门轴位置已变，请先重建门快照")
            physical = collider(root,assets,go)
            if physical and is_open:
                pose = closed_pose(physical[1],gid,raw)
                if not pose:
                    continue
                physical = (physical[0],pose)
            edge = physical and door_edge(*physical,at)
            if not edge:
                continue
            row = dict(at=at,edge=edge)
            if mid == "5704e5fad2720bc05b8b4567" and go.m_Name == "Reserve_Tower_Door":
                tower = objects[chain[1].m_GameObject.path_id].read()
                if tower.m_Name == "Reserve_Tower":
                    row["tower"] = tower_plan(*collider(root,assets,tower),at[1])
            result[mid][f"{level}/{component}"] = row
        del assets, objects
        gc.collect()
    print("缺少门沿",sum(map(len,levels.values())),"已核对实体",sum(map(len,result.values())),
          "岗哨",sum("tower" in row for group in result.values() for row in group.values()))
    return dict(build=build_id,maps=result)


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("spt",type=Path)
    args.add_argument("--check",action="store_true")
    opt = args.parse_args()
    target = data / "door-sections.json"
    body = (json.dumps(build(opt.spt),sort_keys=True,separators=(",",":"))+"\n").encode()
    if opt.check:
        if target.read_bytes()!=body:
            raise SystemExit("门扇或剖面与源场景不一致")
    else:
        target.write_bytes(body)
