"""python -B scripts/read-spt-scenes.py <SPT> --doors [--check]。只读安装目录。"""
import collections
import gc
import json
import math
from pathlib import Path
import re
import struct
import sys

MAPS = dict(Custom="customs", shorline="shoreline", Woods="woods", Shopping_Mall="interchange",
            Laboratory="the-lab", Reserve_Base="reserve", Lighthouse="lighthouse", City="streets-of-tarkov",
            Sandbox="ground-zero", Factory_Rework="factory", Labyrinth="the-labyrinth",
            Terminal="terminal", Icebreaker="icebreaker")
COMPONENTS = {"Door", "KeycardDoor", "WorldInteractiveObject", "SlidingDoor", "Trunk"}
# Trunk 也用于保险柜、无人机和舱盖。只按确认的车辆预制体计数，不把所有 Trunk 算成车门。
VEHICLE = re.compile(r"(?:^|/)(?:ACar|BMW5?|BMV|Cargo_Gazel|Cruze|Encashment_car|Focus|Ford|Gaz|Gazel|"
                     r"Gelik|Hyundai|Kamaz|Koyoto|Logan|Mercedes|Postal_van|Priora|Pussan|Sand_Cruiser|"
                     r"Sianna|Skoda|Solaris|Subaru|Tacoma|Tiger|Tractor|UAZ|Ural|VAZ|Volkswagen|Car|Vehicle)"
                     r"(?:[ _/]|$)", re.I)


def yaw(chain):
    # Unity 的世界朝向是父四元数左乘局部旋转，取正 Z 轴水平投影的方位角。
    x, y, z, w = 0, 0, 0, 1
    for t in chain:
        q = t.m_LocalRotation
        x, y, z, w = (q.w*x+q.x*w+q.y*z-q.z*y, q.w*y-q.x*z+q.y*w+q.z*x,
                      q.w*z+q.x*y-q.y*x+q.z*w, q.w*w-q.x*x-q.y*y-q.z*z)
    dx, dz = 2*(x*z+w*y), 1-2*(x*x+y*y)
    return round(math.degrees(math.atan2(dx, dz)), 4) if math.hypot(dx, dz) > 1e-6 else None


def door_fields(raw):
    def number(i):
        return struct.unpack_from("<I", raw, i)[0]

    def string(i):
        length = number(i)
        if length > 256 or i+4+length > len(raw):
            raise ValueError("未知 SPT 门字段布局")
        return raw[i+4:i+4+length].decode("utf8"), i+4+((length+3) & ~3)

    # 1.3.5.1 的开关事件表是变长的。按 Unity 对齐跳过每一项，避免把事件名当钥匙。
    offset = 56
    for _ in range(number(52)):
        _, offset = string(offset+4)
    key, offset = string(offset+4)
    _, offset = string(offset+12)  # 场景交互 ID
    state = number(offset+92)
    if (key and not re.fullmatch("[a-f0-9]{24}", key)) or state not in (1, 2, 4, 6, 32):
        raise ValueError("无法确认门状态或钥匙")
    return key, state


def export_doors(root, names, assets, scan_scene, read):
    project = Path(__file__).resolve().parents[1]
    target = (project / "data/door-anchors.json").resolve()
    if target.parent != project / "data" or target.is_relative_to(root.parent):
        raise ValueError("只可写入项目 data 目录")
    core = root.parent / "SPT_Runtime/SPT_Data/configs/core.json"
    build = json.loads(core.read_bytes())["compatibleTarkovVersion"]
    if build != "1.3.5.1.48982":
        raise ValueError("需重新核对 SPT 场景布局")
    ids = {m["detail"]["key"]: m["id"] for m in json.loads((project / "data/maps-dump.json").read_bytes())["maps"]
           if not m["id"].startswith("halloween-")}
    scripts = {}
    for obj in assets.objects:
        if obj.type.name == "MonoScript":
            script = obj.read()
            if script.m_Namespace == "EFT.Interactive" and script.m_ClassName in COMPONENTS:
                scripts[obj.path_id] = script.m_ClassName
    if not {"Door", "KeycardDoor", "Trunk"} <= set(scripts.values()):
        raise ValueError("缺少交互组件")
    excluded = collections.Counter()
    scenes, maps, seen = {}, {}, set()

    def collect(cls, mid, raw, anchor, chain):
        if not anchor["active"]:
            return
        path = anchor["path"]
        leaf = path.split("/")[-1]
        if VEHICLE.search(path):
            excluded["vehicleTrunks" if re.search("trunk|tunk", leaf, re.I) else "carDoors"] += 1
            return
        if cls == "Trunk" or re.search(r"^(safe_|gun_safe|Valberg|scontainer|Biotoilet)", leaf, re.I):
            excluded["nonRoom"] += 1
            return
        key, state = door_fields(raw)
        # 锁定但没有钥匙 ID 的门可能由开关、任务或脚本控制，不能作为普通门穿过。
        if (state == 1 and not key) or state not in (1, 2, 4) or (cls == "KeycardDoor" and not key):
            excluded["special"] += 1
            return
        pos = anchor["position"]
        identity = (map_id, *pos.values())
        if identity in seen:
            raise ValueError(f"重复门点 {level}/{mid}")
        seen.add(identity)
        scenes[level] = name
        maps.setdefault(map_id, []).append(dict(**pos, yaw=yaw(chain), component=cls, interactive=True,
                                               requiresKey=bool(key), **({"keyId": key} if key else {}),
                                               state={1: "locked", 2: "shut", 4: "open"}[state],
                                               level=level, componentId=mid))

    for level, name in enumerate(names):
        folder = name.partition("/Locations/")[2].partition("/")[0]
        if folder not in MAPS or "Laboratory_dark_" in name:
            continue
        map_id = ids[MAPS[folder]]
        data = read("level"+str(level))
        if any(struct.pack("<q", sid) in data for sid in scripts):
            scan_scene(data, scripts, level, name, collect)
            if level % 10 == 0:
                gc.collect()
    result = dict(source="SPT EscapeFromTarkov_Data / EFT.Interactive", build=build, excluded=excluded,
                  scenes=scenes, maps=maps)
    content = json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace(
        '{"x":', '\n{"x":') + "\n"
    if "--check" in sys.argv:
        if target.read_text(encoding="utf8") != content:
            raise ValueError("门点与只读场景不一致")
    else:
        target.write_bytes(content.encode("utf8"))
    print(len(maps), "maps", len(seen), "doors", dict(excluded))
