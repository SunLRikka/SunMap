"""按门的场景交互 ID 对应开口与室内体积。构建方法见 docs/lock-rooms.md。"""

import argparse
import collections, pathlib, struct, math, itertools, gc, re, json
from importlib import import_module

from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
import UnityPy
from spt_doors import MAPS, door_fields

scene = import_module("read-spt-scenes")
args = argparse.ArgumentParser()
args.add_argument("spt", type=pathlib.Path)
args.add_argument("--check", action="store_true")
opt = args.parse_args()
base = pathlib.Path(__file__).resolve().parents[1] / "data"


def load(path):
    return json.loads(path.read_bytes().decode("utf-8-sig"))


if load(opt.spt / "SPT_Runtime/SPT_Data/configs/core.json").get("compatibleTarkovVersion") != "1.3.5.1.48982":
    raise ValueError("请先校验新构建的房间与门组件布局")
r = opt.spt / "EscapeFromTarkov_Data"
scripts = {
    x.path_id: x.read().m_ClassName
    for x in UnityPy.load((r / "globalgamemanagers.assets").read_bytes()).objects
    if x.type.name == "MonoScript"
}
names = next(
    x.read_typetree()["scenes"]
    for x in UnityPy.load((r / "globalgamemanagers").read_bytes()).objects
    if x.type.name == "BuildSettings"
)
anchors = load(base / "door-anchors.json")["maps"]
maps = {
    m["detail"]["key"]: m["detail"]
    for m in load(base / "maps-dump.json")["maps"]
    if not m["id"].startswith("halloween-")
}


def uint(raw, n):
    return struct.unpack_from("<I", raw, n)[0]


def string(raw, n):
    l = uint(raw, n)
    return raw[n + 4 : n + 4 + l].decode("utf8"), n + 4 + ((l + 3) & ~3)


# 1.3.5.1 的开关事件表和钥匙字符串变长，按 Unity 对齐后才是门 ID。
def doorid(raw):
    offset = 56
    for _ in range(uint(raw, 52)):
        _, offset = string(raw, offset + 4)
    _, offset = string(raw, offset + 4)
    return string(raw, offset + 12)[0]


def interaction_box(objects, raw):
    # 格栅等没有独立音频房间。交互触发体通常在门扇中间，门的原点却在铰链。
    actor = objects[uint(raw, 4)].read()
    components = [objects[c.component.path_id] for c in actor.m_Component]
    boxes = [o.read() for o in components if o.type.name == "BoxCollider"]
    if len(boxes) != 1 or not boxes[0].m_Enabled:
        return None
    chain = []
    tid = next(o.path_id for o in components if o.type.name == "Transform")
    while tid:
        chain.append(objects[tid].read())
        tid = chain[-1].m_Father.path_id
    p = boxes[0].m_Center
    return scene.world(chain, (p.x, p.y, p.z))


def specials(key):
    # 车辆、保险柜和 Kiba 外门开关不属于可用于任务寻路的房门，单独核验，不回填 door-anchors。
    # Scene 编号只适用于上面限定的 1.3.5.1，仍需核对建筑目录、实际启用状态、模板与三维位置。
    levels = {
        "shoreline": [30],
        "lighthouse": [191],
        "streets-of-tarkov": [359],
        "the-lab": [516],
        "interchange": [520],
    }
    allowed = {i: s for i, s in scripts.items() if s in ("Trunk", "DoorSwitch", "KeycardDoor")}
    result = []

    def collect(cls, mid, raw, anchor, chain):
        if not anchor["active"] or (cls == "KeycardDoor" and "safe_" not in anchor["path"].lower()):
            return
        at = list(anchor["position"].values())
        for lock in maps[key]["locks"]:
            pos = [lock["position"][a] for a in "xyz"]
            if math.dist(at, pos) >= 0.02:
                continue
            target, state = door_fields(raw)
            # SPT 的普通货车也可能挂着工厂钥匙占位。车辆还要通过中文 Wiki 同图用途校验。
            locations = guides.get(target, {}).get("locations", [])
            if (
                state == 1
                and target == lock["key"]["id"]
                and any(l["mapId"] == maps[key]["id"] for l in locations)
            ):
                result.append(dict(at=pos, key=target, level=lev, component=mid, special=cls))

    for lev in levels.get(key, []):
        assert MAPS[names[lev].split("/")[3]] == key
        scene.scan_scene((r / f"level{lev}").read_bytes(), allowed, lev, names[lev], collect)
    return result


def read(level, key):
    mp = maps[key]["id"]
    doors = {}
    # Door 和 SpatialAudioPortal 分属不同的 Unity 场景；只有门的交互 ID 可以跨文件配对。
    for lev, group in itertools.groupby(
        sorted(anchors[mp], key=lambda a: a["level"]), key=lambda a: a["level"]
    ):
        assets = next(iter(UnityPy.load((r / f"level{lev}").read_bytes()).files.values()))
        for door in group:
            raw = assets.objects[door["componentId"]].get_raw_data()
            door["trigger"] = interaction_box(assets.objects, raw)
            interaction_id = doorid(raw)
            if not interaction_id or interaction_id in doors:
                raise ValueError(f"重复或空白门 ID {key}, {lev}, {interaction_id}")
            doors[interaction_id] = door
        del assets
    gc.collect()
    assets = next(iter(UnityPy.load((r / f"level{level}").read_bytes()).files.values()))
    fi = [e.path.lower() for e in assets.externals].index("globalgamemanagers.assets") + 1
    o = assets.objects
    ts = {}
    mon = {}
    for oid, obj in o.items():
        if obj.type.name == "Transform":
            ts[uint(obj.get_raw_data(), 4)] = oid
        if obj.type.name == "MonoBehaviour":
            raw = obj.get_raw_data()
            gid, fileid, sid = struct.unpack_from("<q4xiq", raw, 4)
            if fi == fileid and raw[12] == 1:
                mon[oid] = (scripts[sid], gid, raw)

    def box(gid, collider, portal=False):
        chain = []
        tid = ts[gid]
        while tid:
            t = o[tid].read()
            if not o[t.m_GameObject.path_id].read().m_IsActive:
                return
            chain.append(t)
            tid = t.m_Father.path_id
        if collider not in o or o[collider].type.name != "BoxCollider":
            return
        b = o[collider].read()
        p = b.m_Center
        s = b.m_Size
        if not b.m_Enabled:
            return

        def pt(x=0, y=0, z=0):
            return [
                round(i, 4)
                for i in scene.world(
                    chain, (p.x + x * s.x / 2, p.y + y * s.y / 2, p.z + z * s.z / 2)
                ).values()
            ]

        if portal:
            # 不同预制件把门宽放在不同轴上，必须先走完整 Transform 链再区分高与宽。
            ends = [(pt(-1), pt(1)), (pt(y=-1), pt(y=1)), (pt(z=-1), pt(z=1))]
            p1, q = max(ends, key=lambda pair: math.dist(pair[0][::2], pair[1][::2]))
            l, u = max(ends, key=lambda pair: abs(pair[0][1] - pair[1][1]))
            return [pt(), min(l[1], u[1]), max(l[1], u[1]), [p1[::2], q[::2]]]
        l, u = pt(y=-1), pt(y=1)
        if math.hypot(l[0] - u[0], l[2] - u[2]) > 0.1:
            return
        return [
            pt(),
            min(l[1], u[1]),
            max(l[1], u[1]),
            [pt(x=a, z=b)[::2] for a, b in [(-1, -1), (-1, 1), (1, 1), (1, -1)]],
        ]

    rooms = {}
    portals = {}
    for mid, (k, g, raw) in mon.items():
        if k == "SpatialAudioRoom":
            areas = []
            for i in range(uint(raw, 40)):
                a = mon.get(uint(raw, 48 + i * 12))
                if a and a[0] == "AudioTriggerArea":
                    geom = box(a[1], uint(a[2], 36))
                    if geom:
                        areas.append(geom)
            rooms[mid] = [o[g].read().m_Name, areas]
        if k == "SpatialAudioPortal":
            title, off = string(raw, 40)
            col = uint(raw, off + 12)
            geom = box(g, col, True)
            if not geom:
                continue
            count = uint(raw, off + 184)
            if count > 20:
                raise ValueError((mid, count, off, len(raw)))
            refs = [uint(raw, off + 192 + i * 12) for i in range(count)]
            ref, _ = string(raw, off + 188 + count * 12)
            portals[mid] = [geom, refs, ref, title]
    return doors, rooms, portals


items = {v["id"]: v for v in load(base / "economy-dump.json")["items"]}
guides = load(base / "key-locations.json")["keys"]
public = re.compile("outdoor|corridor|coridor|hallway|stairs|staircase|mainhall|commonoutdoor", re.I)
labels = load(base / "custom_markers.json")["maps"]


def free_doors(key, doors, rooms, portals):
    # 只认门直接相连的房间，不能把隔墙最近的地名或 Unity 自动编号当作房号。
    room_labels = labels.get(maps[key]["id"], {}).get("roomLabels", [])
    lookup = collections.defaultdict(list)
    for pid, (geom, refs, ref, title) in portals.items():
        if ref and "window" not in (ref + title).lower():
            lookup[ref].append(pid)
    named = {}

    def room_name(i):
        if i in named:
            return named[i]
        name, areas = rooms[i]
        values = set()
        if not public.search(name):
            for label in room_labels:
                p = label["position"]
                if any(
                    low <= p["y"] <= high and Polygon(poly).contains(Point(p["x"], p["z"]))
                    for _, low, high, poly in areas
                ):
                    label_text = label["name"]
                    values.add(label_text + " 房" if label_text.isdigit() else label_text)
        chosen = next(iter(values)) if len(values) == 1 else None
        if not values:
            # 明确的房间用途可翻译。Room_1、Area_X 等内部代号不展示。
            token = re.sub(r"(?:_p?\d+| \(\d+\))+$", "", name.lower()).split("_")[-1]
            chosen = {
                "kitchen": "厨房", "bedroom": "卧室", "bathroom": "浴室", "toilet": "卫生间",
                "wc": "卫生间", "garage": "车库", "office": "办公室", "conference": "会议室",
                "storage": "储藏室", "warehouse": "仓库", "securityroom": "保安室",
                "cashiers": "售票处", "cafe": "咖啡厅", "shop": "商店", "restaurant": "餐厅",
                "pharmacy": "药房", "gym": "健身房", "library": "图书室", "dressingroom": "更衣室",
                "laundry": "洗衣房", "staircase": "楼梯间", "serverroom": "服务器室",
                "lockerroom": "更衣室", "classroom": "教室", "workshop": "工作间",
            }.get(token)
        named[i] = chosen
        return chosen

    result = []
    for id, door in doors.items():
        if door["requiresKey"] or not door["interactive"] or door["state"] not in {"open", "shut"}:
            continue
        anchor = [door[axis] for axis in "xyz"]
        record = dict(id=id, x=door["x"], y=door["y"], z=door["z"], open=door["state"] == "open",
                      level=door["level"], component=door["componentId"])
        if len(lookup[id]) == 1:
            geom, refs, _, _ = portals[lookup[id][0]]
            centre, low, high, edge = geom
            if math.dist(centre, anchor) < 2.5 and high - low > 1.2 and 0.4 < math.dist(*edge) < 4.5:
                record.update(edge=edge, abstractDoor=dict(x=centre[0], z=centre[2]))
                if len(refs) == 2 and all(i in rooms for i in refs):
                    names = {room_name(i) for i in refs} - {None}
                    if len(names) == 1:
                        record["room"] = names.pop()
        if "edge" not in record:
            trigger = door["trigger"]
            if trigger and math.dist(list(trigger.values()), anchor) < 1.1:
                record.update(abstractDoor=dict(x=trigger["x"], z=trigger["z"]))
        result.append(record)
    return result



def verified_containers(key):
    # 房内抽屉有时同位堆叠，必须一一对应到独立、激活的场景组件。场景号固定于上方校验的构建。
    levels = {
        "customs": [8, 11, 174],
        "shoreline": [28, 31],
        "woods": [166],
        "interchange": [52, 54],
        "the-lab": [74, 115],
        "reserve": [116],
        "lighthouse": [189],
        "streets-of-tarkov": [384, 385, 386, 387, 388, 389, 390, 391, 454, 455, 456, 457],
        "ground-zero": [504],
        "factory": [533],
        "the-labyrinth": [552],
    }
    source = {s: cls for s, cls in scripts.items() if cls == "LootableContainer"}
    by_template = collections.defaultdict(list)

    def collect(cls, mid, raw, anchor, chain):
        if not anchor["active"]:
            return
        # 带锁容器前面还可能序列化了钥匙 ID，最后一项才是容器模板。
        fields = re.findall(rb"\x18\x00\x00\x00([a-f0-9]{24})", raw)
        if fields:
            by_template[fields[-1].decode()].append(tuple(anchor["position"][a] for a in "xyz"))

    for lev in levels.get(key, []):
        assert MAPS[names[lev].split("/")[3]] == key
        scene.scan_scene((r / f"level{lev}").read_bytes(), source, lev, names[lev], collect)

    result = []
    for c in maps[key]["lootContainers"]:
        xyz = tuple(c["position"][axis] for axis in "xyz")
        entries = by_template[c["lootContainer"]["id"]]
        near = min(entries, key=lambda p: math.dist(xyz, p), default=None)
        if near and math.dist(xyz, near) <= 0.3:
            result.append(c)
            entries.remove(near)
    print(key, "容器与场景一致", len(result), "/", len(maps[key]["lootContainers"]), flush=True)
    return result


def assemble(key, level, doors, rooms, portals):
    m = maps[key]
    confirmed = verified_containers(key)
    lookup = collections.defaultdict(list)
    passages = collections.defaultdict(list)
    neighbours = collections.defaultdict(set)
    keyed = collections.defaultdict(set)
    for pid, (geom, refs, id, title) in portals.items():
        if id:
            lookup[id].append(pid)
        if len(refs) != 2 or not all(i in rooms for i in refs) or "window" in (id + title).lower():
            continue
        a, b = refs
        for i in refs:
            passages[i].append(pid)
        if doors.get(id, {}).get("keyId"):
            for i in refs:
                keyed[i].add(id)
            continue
        if (id and id not in doors) or any("outdoor" in rooms[i][0].lower() for i in refs):
            continue
        neighbours[a].add(b)
        neighbours[b].add(a)

    def group(i):
        result = set()
        todo = [i]
        while todo:
            cur = todo.pop()
            if cur in result:
                continue
            result.add(cur)
            todo.extend(neighbours[cur])
        return result

    shapes = {
        i: unary_union([Polygon(p) for _, lo, hi, p in areas if hi - lo > 1.3])
        for i, (_, areas) in rooms.items()
    }

    def chamber(refs, id):
        # 仅接纳可辨认的室内一侧，严禁按容器离门的半径或房间面积二选一。
        # 街区 Cardinal 同一把钥匙能开入口和卧室，两扇门分开核算。
        paired = {rooms[i][0]: i for i in refs}
        if key == "streets-of-tarkov":
            for inner, outer in (
                ("apart_hall", "hall_to_flat"),
                ("bedroom", "apart_hall"),
                ("kruglov_house_hall", "corridor_to_lift_p2"),
                ("kruglov_house_secret", "kruglov_house_predbannik"),
            ):
                if set(paired) == {inner, outer}:
                    return group(paired[inner])
        for a, b in (refs, refs[::-1]):
            own = group(a)
            other = group(b)
            if b in own or len(own) > 4 or any(public.search(rooms[i][0]) for i in own):
                continue
            if not (public.search(rooms[b][0]) or len(other) > 4):
                continue
            if any(doors[k]["keyId"] != doors[id]["keyId"] for k in keyed[a]):
                continue
            if shapes[a].area > 120:
                continue
            # 普通门只能证明开口，音频相通也可能隔着玻璃。通用规则只取本扇门直达的房间。
            return {a}
        return set()

    def contains(i, p):
        x, y, z = p
        if not shapes[i].contains(Point(x, z)):
            return False
        return any(lo <= y <= hi and Polygon(poly).contains(Point(x, z)) for _, lo, hi, poly in rooms[i][1])

    records = specials(key)
    plans = {}
    for id, door in doors.items():
        if not door.get("keyId") or not door["requiresKey"]:
            continue
        anchor = [door[k] for k in "xyz"]
        target = door["keyId"]
        hits = [
            l
            for l in m["locks"]
            if l["lockType"] != "trunk" and math.dist([l["position"][k] for k in "xyz"], anchor) < 0.02
        ]
        if len(hits) != 1:
            continue
        lock = hits[0]
        p = lock["position"]
        orig = lock["key"]["id"]
        record = dict(
            at=[p[k] for k in "xyz"], key=target, level=door["level"], component=door["componentId"]
        )
        if target != orig:
            # 只在原锁坐标、SPT 锁门组件、中文 Wiki 的同图开锁地点三方吻合时更新钥匙。
            if target not in items or not any(
                l["mapId"] == m["id"]
                and l.get("world")
                and math.dist([anchor[0], anchor[2]], [l["world"]["x"], l["world"]["z"]]) < 4
                for l in guides.get(target, {}).get("locations", [])
            ):
                continue
            item = items[target]
            record.update(
                originalKey=orig, correctedKey=dict(id=target, name=item["name"], shortName=item["short"])
            )
        records.append(record)
        if len(lookup[id]) != 1:
            trigger = door.get("trigger")
            if trigger and math.dist(list(trigger.values()), anchor) < 1.1:
                record.update(centre=[trigger["x"], trigger["z"]], trigger=True)
            continue
        pid = lookup[id][0]
        geom, refs, _, _ = portals[pid]
        if len(refs) != 2 or not all(i in rooms for i in refs):
            continue
        centre, low, high, edge = geom
        if math.dist(centre, anchor) > 1.5 or high - low < 1.2 or not 0.45 < math.dist(*edge) < 3.5:
            continue
        record.update(portal=pid, centre=centre[::2], edge=edge)
        chosen = chamber(refs, id)
        if not chosen:
            continue
        record["rooms"] = sorted(chosen)
        polygon = unary_union([shapes[i] for i in chosen])
        if polygon.is_empty or polygon.distance(Point(centre[::2])) > 0.75:
            continue
        # 不把另一个房间、楼层、或二次上锁房间的容器计入。原始坐标用于刷新快照后的反查。
        points = []
        for c in confirmed:
            xyz = [c["position"][axis] for axis in "xyz"]
            if abs(xyz[1] - centre[1]) > 2 or not polygon.contains(Point(xyz[::2])):
                continue
            if not any(contains(i, xyz) for i in chosen):
                continue
            if any(contains(i, xyz) for i in refs if i not in chosen):
                continue
            points.append([c["lootContainer"]["id"], *xyz])
        if points:
            record["containers"] = points
        # 卡迪纳尔二层原底图缺房，按同层完整包围体补画。其他图只在锁旁还原直达房间。
        paint = set(chosen)
        if key == "streets-of-tarkov" and "Cardinal" in id and centre[0] > 100 and centre[1] > 3:
            paint.update(i for i in refs if rooms[i][0] in {"hall_to_flat", "corridor_to_lift_p2"})
        for i in sorted(paint):
            shape = shapes[i]
            if i in plans or shape.is_empty or not 2 < shape.area < 405 or shape.geom_type != "Polygon":
                continue
            if not any(low <= centre[1] <= high for _, low, high, _ in rooms[i][1]):
                continue
            openings = [
                portals[pid][0][3]
                for pid in passages[i]
                if portals[pid][0][2] - portals[pid][0][1] >= 1.5 and math.dist(*portals[pid][0][3]) < 5
            ]
            plans[i] = dict(
                component=door["componentId"],
                level=door["level"],
                ring=[[round(x, 3), round(z, 3)] for x, z in shape.exterior.coords[:-1]],
                openings=openings,
            )
    output = dict(scene=level, doors=records, plans=plans)
    if key == "customs":
        # 「愿者上钩」对应 place_skier_12_2。三楼两台微波炉在厨房右上角，走廊到厨房是敞口，
        # 不能把隔壁卫生间的可开关门选作必经入口。只有地图与场景均匹配时才挂入口。
        geom, refs, ref, _ = portals[8019]
        assert not ref and set(refs) == {10599, 10067} and rooms[10599][0].endswith("_kitchen")
        assert contains(10599, [170.79, 6.88, 172])
        output["passages"] = [dict(
            objective="5b4796c086f7745877352c2c", at=[170.79, 6.88, 172],
            entrance=geom[0], ring=[[round(x, 3), round(z, 3)] for x, z in shapes[10599].exterior.coords[:-1]],
            openings=[geom[3]], name="315 房对面厨房右上角的微波炉",
        )]
    return output


out = {}
unlocked = {}
for i, n in enumerate(names):
    if "/Locations/" not in n or "Sound" not in n or "_dark" in n:
        continue
    key = MAPS.get(n.split("/")[3])
    if not key:
        continue
    data = read(i, key)
    plan = assemble(key, i, *data)
    unlocked[maps[key]["id"]] = free_doors(key, *data)
    out[maps[key]["id"]] = plan
    print(
        key,
        len(plan["doors"]),
        sum("portal" in v for v in plan["doors"]),
        len(plan["plans"]),
        sum(len(v.get("containers", [])) for v in plan["doors"]),
        flush=True,
    )
if set(out) != set(anchors):
    raise ValueError("场景缺失")
for file, payload in (("lock-rooms.json", out), ("free-doors.json", unlocked)):
    target = base / file
    body = json.dumps(dict(build="1.3.5.1.48982", maps=payload), ensure_ascii=False, separators=(",", ":")) + "\n"
    if opt.check:
        if target.read_text(encoding="utf8") != body:
            raise ValueError(f"{file} 快照需要更新")
    else:
        target.write_bytes(body.encode("utf8"))
