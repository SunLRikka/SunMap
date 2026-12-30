"""从项目自带头像生成角色任务列表的亮度模板，不需要玩家截图。"""
import json
from pathlib import Path

from PIL import Image


root = Path(__file__).resolve().parents[1]
portraits = {}
for slug in ('prapor', 'therapist', 'fence', 'skier', 'peacekeeper', 'mechanic', 'ragman', 'jaeger', 'ref'):
    with Image.open(root / 'data' / 'trader-portraits' / f'{slug}.webp') as image:
        sample = image.convert('L').resize((8, 8), Image.Resampling.BOX)
        portraits[slug] = list(sample.tobytes())

target = root / 'src' / 'operation-portraits.json'
target.write_bytes((json.dumps(portraits, separators=(',', ':')).replace('],"', '],\n"') + '\n').encode())
