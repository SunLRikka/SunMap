"""只读本地游戏 PNG 的体力条，按输入顺序返回比例。未验证的分辨率或界面返回 null。"""
import concurrent.futures
import json
import sys
from PIL import Image


def stamina(filename):
    try:
        with Image.open(filename) as im:
            if im.size != (2560, 1440):
                return None
            # 1.4.0 的腿部体力条有绿、红两种颜色。整行必须由实心色和黑色余量构成，
            # 且上方有手臂条，避免把背包、转场黑屏当作耗尽。
            strip = im.crop((68, 1371, 263, 1384)).convert("RGB")
            arm = strip.crop((0, 0, 195, 1)).getcolors()
            leg = strip.crop((0, 12, 195, 13)).getcolors()
            if not any(c == (32, 111, 127) for _, c in arm):
                return None
            colors = {(31, 124, 102), (166, 14, 14)}
            if any(c not in colors and c != (0, 0, 0) for _, c in leg):
                return None
            return sum(n for n, c in leg if c in colors) / 195
    except (OSError, ValueError):
        return None


if __name__ == "__main__":
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        print(json.dumps(list(pool.map(stamina, json.load(sys.stdin.buffer)))))
