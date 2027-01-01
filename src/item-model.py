"""仅从用户选择的本机 SPT 读取静态物品。输出走管道，不启动游戏、不落盘。"""
from array import array
from io import BytesIO
from pathlib import Path
import json
import math
import re
import struct
import sys


def file_under(base, relative, limit):
    # 模组可以改写模板或依赖清单。目录穿越、网络路径和重解析点均不应读到安装目录外。
    if not re.fullmatch(r"[\w./ -]+", relative) or any(x in ("", ".", "..") for x in relative.split("/")):
        raise ValueError("path")
    path = (base / relative).resolve(strict=True)
    if not path.is_relative_to(base) or not path.is_file() or path.stat().st_size > limit << 20:
        raise ValueError("size")
    return path


def load_item(root, item_id):
    templates = next((p for p in ("SPT_Runtime/SPT_Data", "SPT_Data", "Aki_Data")
                      if (root / p / "database/templates/items.json").is_file()), None)
    if not templates:
        raise ValueError("templates")
    db = file_under(root, templates + "/database/templates/items.json", 128)
    with db.open(encoding="utf-8-sig") as f:
        items = json.load(f)
    base = (root / "EscapeFromTarkov_Data/StreamingAssets/Windows").resolve(strict=True)
    if not base.is_relative_to(root):
        raise ValueError("root")
    with file_under(base, "Windows.json", 32).open(encoding="utf-8-sig") as f:
        manifest = json.load(f)
    if item_id == "check":
        if not manifest or not items:
            raise ValueError("empty")
        return
    path = items[item_id]["_props"]["Prefab"]["path"].lower()
    if not path.startswith("assets/content/") or not path.endswith(".bundle"):
        raise ValueError("prefab")
    # 传字节流，避免加载器为找依赖遍历整个游戏目录。只取本体中的 Renderer。
    data = file_under(base, path, 64).read_bytes()
    env = UnityPy.load(data)
    renderers = [o for o in env.objects if o.type.name == "MeshRenderer"]
    if not renderers or len(renderers) > 160:
        raise ValueError("static")
    size = len(data)
    for dep in manifest[path]["Dependencies"]:
        if not dep.startswith(("assets/content/items/", "assets/content/weapons/", "assets/content/characters/")):
            continue
        if "/animations/" in dep:
            continue
        file = file_under(base, dep, 96)
        size += file.stat().st_size
        if size > 160 << 20:
            raise ValueError("dependencies")
        env.load_file(file.read_bytes(), name=dep)
    return renderers


def world_matrix(transform):
    # 预制件常有多层挂点。沿父级合成变换，排除同包的低模副本和未激活的弹壳等。
    rows = [(1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, 0)]
    for _ in range(48):
        obj = transform.m_GameObject.read()
        if (not obj.m_IsActive and transform.m_Father.m_PathID) or "_simple.generated" in obj.m_Name:
            return None
        q, s, p = transform.m_LocalRotation, transform.m_LocalScale, transform.m_LocalPosition
        x, y, z, w = q.x, q.y, q.z, q.w
        rot = ((1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)),
               (2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)),
               (2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)))
        rows = [tuple(a*s.x*i + b*s.y*j + c*s.z*k + offset
                      for i, j, k, offset in zip(*rows, (0, 0, 0, t)))
                for (a, b, c), t in zip(rot, (p.x, p.y, p.z))]
        if not transform.m_Father.m_PathID:
            return rows
        transform = transform.m_Father.read()
    raise ValueError("hierarchy")


def texture(ref, textures):
    mat = ref.read()
    tex = next(v.m_Texture for k, v in mat.m_SavedProperties.m_TexEnvs if k == "_MainTex")
    key = id(tex.deref())
    if key not in textures:
        t = tex.read()
        if len(textures) >= 12 or not 0 < t.m_Width * t.m_Height <= 4096**2:
            raise ValueError("texture")
        image = t.image
        image.thumbnail((1024, 1024))
        out = BytesIO()
        image.convert("RGB").save(out, format="JPEG", quality=90)
        textures[key] = out.getvalue()
    return list(textures).index(key)


def model(renderers):
    textures, meshes = {}, []
    lo, hi = [math.inf]*3, [-math.inf]*3
    count = 0
    for reader in renderers:
        r = reader.read()
        go = r.m_GameObject.read()
        if not r.m_Enabled or re.search(r"lod[_ ]?[1-9]|collider|muzzlejet", go.m_Name, re.I):
            continue
        parts = {x.component.type.name: x.component for x in go.m_Component}
        if "MeshFilter" not in parts:
            continue
        matrix = world_matrix(parts["Transform"].read())
        if not matrix:
            continue
        mesh = parts["MeshFilter"].read().m_Mesh.read()
        if re.search(r"lod[_ ]?[1-9]|collider", mesh.m_Name, re.I):
            continue
        count += mesh.m_VertexData.m_VertexCount
        if count > 200000:
            raise ValueError("vertices")
        h = MeshHandler(mesh)
        h.process()
        batches = []
        for i, tris in enumerate(h.get_triangles()):
            if not tris:
                continue
            index = texture(r.m_Materials[i], textures)
            faces = array("I", (j for tri in tris for j in tri))
            batches.append(struct.pack("<II", index, len(faces)) + faces.tobytes())
        vertices = array("f")
        for (x, y, z), normal, uv in zip(h.m_Vertices, h.m_Normals, h.m_UV0, strict=True):
            nx, ny, nz = normal[:3]
            for i, (a, b, c, t) in enumerate(matrix):
                v = a*x + b*y + c*z + t
                lo[i], hi[i] = min(lo[i], v), max(hi[i], v)
                vertices.append(v)
            vertices.extend(a*nx + b*ny + c*nz for a, b, c, t in matrix)
            vertices.extend((uv[0], 1-uv[1]))
        meshes.append(struct.pack("<II", len(vertices)//8, len(batches)) + vertices.tobytes() + b"".join(batches))
    radius = math.dist(lo, hi) / 2
    if not 0 < radius < 100:
        raise ValueError("bounds")
    center = [(a+b)/2 for a, b in zip(lo, hi)]
    # 与 item-3d-renderer.js 共用小端格式，贴图仅存一份。每段四字节对齐供 WebGL 直接上传。
    header = struct.pack("<4sII4f", b"SM3D", len(textures), len(meshes), *center, radius)
    images = [struct.pack("<I", len(buf)) + buf + bytes(-len(buf) % 4) for buf in textures.values()]
    return header + b"".join(images + meshes)


if __name__ == "__main__":
    try:
        import UnityPy
        from UnityPy.helpers.MeshHelper import MeshHandler
    except ImportError:
        sys.exit(2)
    try:
        item = load_item(Path(sys.argv[1]).resolve(strict=True), sys.argv[2])
        sys.stdout.buffer.write(model(item) if item else b"ready")
    except Exception:
        sys.exit(3)
