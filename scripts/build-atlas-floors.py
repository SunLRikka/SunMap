"""按 Tarkov Loot Map 的公开楼层配准与支撑高度，生成离线剖切预设。仅输出高度统计。"""
from collections import Counter
from io import BytesIO
import json
import math
from pathlib import Path
from urllib.request import urlopen
from PIL import Image

TARGET = Path(__file__).resolve().parents[1] / "renderer/common/atlas-floor-data.js"
MAPS = "factory streets ground_zero customs woods shoreline interchange reserve lighthouse terminal labs labyrinth icebreaker end_of_line"
CELL = 20


def fetch(url):
    with urlopen("https://tarkovlootmap.com/images/" + url, timeout=30) as r:
        if r.status != 200:
            raise ValueError(url)
        return r.read()


def summarize(key):
    root = "factory-floors/" if key == "factory" else f"map-floors/{key}/"
    reg = json.loads(fetch(root + "registration.json"))
    width = math.ceil((reg["xmax"] - reg["xmin"]) / CELL)
    height = math.ceil((reg["zmax"] - reg["zmin"]) / CELL)
    packed = None
    if key == "factory":
        packed = Image.open(BytesIO(fetch(root + "support.png"))).convert("L")
        reg["floors"] = [{"id": i} for i in ["basement", "first", "second", "third"]]
    levels = []
    for i, floor in enumerate(reg["floors"]):
        name = floor["id"]
        if packed:
            w, h = packed.width//2, packed.height//2
            x, y = i % 2 * w, i // 2 * h
            image = packed.crop((x, y, x+w, y+h))
        else:
            image = Image.open(BytesIO(fetch(root + name + "-height.png"))).convert("RGB")
        # 取约 2 米网格的样本。屋顶、道具、斜坡易抬高均值，用众数保留房间地板。
        pixels = image.resize((width * 10, height * 10), Image.Resampling.NEAREST).load()
        cells, global_heights = {}, Counter()
        for y in range(height):
            for x in range(width):
                samples = Counter()
                for j in range(y*10, y*10+10):
                    for k in range(x*10, x*10+10):
                        pixel = pixels[k, j]
                        if packed:
                            if pixel:
                                samples[(pixel-80)*2] += 1
                        else:
                            code = pixel[0]*256+pixel[1]
                            if code:
                                samples[round(reg["heightOrigin"]*20) + code - 1] += 1
                if samples:
                    cells[y*width+x] = samples.most_common(1)[0][0]
                    global_heights.update(samples)
        if not global_heights:
            raise ValueError((key, name))
        common = global_heights.most_common(1)[0][0]
        clearance = (1.45, 2.45, 2.18, 2.18)[i] if packed else 2.65
        dense = [cells.get(i) for i in range(width*height)] if len(cells) > width*height*.6 else cells
        levels.append([name, common, clearance, dense])
    print(key, width, height, [(name, y/20, len(cells)) for name, y, _, cells in levels])
    return {**{k: reg[k] for k in ("xmin", "xmax", "zmin", "zmax")}, "width": width, "height": height, "levels": levels}


if __name__ == "__main__":
    result = {key: summarize(key) for key in MAPS.split()}
    source = "// scripts/build-atlas-floors.py · Tarkov Loot Map 楼层高度统计，每格约 20 米，地板高度单位 5 厘米。\n"
    source += "export const atlasFloorData = {\n"
    for key, value in result.items():
        source += "  " + key + ": " + json.dumps(value, separators=(',', ':')) + ",\n"
    TARGET.write_bytes((source + "};\n").encode("utf8"))
