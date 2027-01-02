"""从本地 SPT 提取原版技能、角色与商人图标。运行 python tools/export-profile-icons.py ../SPT [--check]。"""

import argparse
from io import BytesIO
import json
from pathlib import Path
import re
import struct
import subprocess

from PIL import Image
import UnityPy


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data/profile-icons'
MISSING = ROOT / 'renderer/common/missing-skill-icons.js'


def icon_table(blob, first, required):
    # Static Icons 用并排的字符串数组和 PPtr 数组存字典。按键定位，
    # 避免资源包更新后路径编号变化，或按图名误把技能增益当成技能本身。
    marker = struct.pack('<I', len(first)) + first.encode('ascii')
    for match in re.finditer(re.escape(marker), blob):
        pos = match.start()
        count, = struct.unpack_from('<I', blob, pos - 4)
        names = []
        for _ in range(count):
            size, = struct.unpack_from('<I', blob, pos)
            names.append(blob[pos+4:pos+4+size].decode('utf-8'))
            pos += (size + 7) // 4 * 4
        if not required.issubset(names):
            continue
        pointers, = struct.unpack_from('<I', blob, pos)
        if pointers != count or len(set(names)) != count:
            raise ValueError('Static Icons 映射不完整或重复')
        refs = {}
        for idx, name in enumerate(names):
            file_id, sprite_id = struct.unpack_from('<iq', blob, pos + 4 + idx * 12)
            if file_id:
                raise ValueError(f'{name} 引用了未加载的资源包')
            refs[name] = sprite_id
        return refs
    raise ValueError(f'找不到 {first} 对应的原版图标表')


def read_icons(source, skills):
    env = UnityPy.load(str(source / 'EscapeFromTarkov_Data/resources.assets'))
    sprites = {o.path_id: o for o in env.objects if o.type.name == 'Sprite'}
    static, = [o for o in env.objects if o.type.name == 'MonoBehaviour' and o.peek_name() == 'Static Icons']
    atlas, = [o for o in env.objects if o.type.name == 'SpriteAtlas' and o.peek_name() == 'Skill Icons']
    packed = {p.m_PathID for p in atlas.read().m_PackedSprites}
    blob = static.get_raw_data()
    skill_ids = icon_table(blob, 'Endurance', {'Strength', 'Attention', 'AimDrills', 'Crafting'})
    common = ('Experience', 'Loyalty', 'Standing', 'Skill')
    symbols = icon_table(blob, 'PickUp', set(common))
    icons = {key.lower(): sprites[symbols[key]] for key in common}
    for key, name in {'pmc': 'icon_profile_big', 'locked': 'SetLock', 'unlocked': 'SetUnLock',
                      'flea': 'icon_flea_market'}.items():
        icons[key], = [s for s in sprites.values() if s.peek_name() == name]
    missing = []
    for key in sorted(skills):
        if not re.fullmatch('[A-Za-z0-9]+', key):
            raise ValueError('无效的技能 ID')
        sprite_id = skill_ids.get(key)
        if not sprite_id:
            # 客户端没有给这些条目绑定主图。保留通用图标，避免挪用其他技能。
            missing.append(key)
            continue
        if sprite_id not in packed:
            raise ValueError(f'{key} 指向技能图集以外的资源')
        icons[key] = sprites[sprite_id]
    return icons, missing


def export(source, check):
    skills = json.loads(subprocess.check_output([
        'node', '-p', "JSON.stringify(Object.keys(require('./renderer/common/progress-data.js').skills))"
    ], cwd=ROOT))
    icons, missing = read_icons(source, skills)
    outputs = {}
    for key, obj in icons.items():
        image = obj.read().image
        if key in skills and image.size != (90, 90):
            raise ValueError(f'{key} 主图尺寸异常')
        # 仅转换文件格式。核对透明通道和全部原始像素，不重新绘制或缩放。
        buf = BytesIO()
        image.save(buf, format='WEBP', lossless=True, exact=True)
        path = OUT / (key + '.webp')
        pixels = Image.open(path if check else buf).convert('RGBA')
        if pixels.size != image.size or pixels.tobytes() != image.convert('RGBA').tobytes():
            raise ValueError(f'{key} 与 {obj.peek_name()} 原图像素不一致')
        outputs[path] = buf.getvalue()
        print(key, obj.peek_name(), image.size)
    js = '// 由 tools/export-profile-icons.py 从原版技能图标表生成。\n' + \
        'export const missingSkillIcons = ' + json.dumps(missing, indent=2) + ';\n'
    if check:
        if set(OUT.iterdir()) != set(outputs) or MISSING.read_text(encoding='utf-8') != js:
            raise ValueError('图标目录或未绑定主图的技能清单与 SPT 不一致')
    else:
        OUT.mkdir(exist_ok=True)
        for path, content in outputs.items():
            path.write_bytes(content)
        MISSING.write_bytes(js.encode('utf-8'))
    print(f'核验 {len(outputs)} 张图标，{len(skills)-len(missing)} 个技能主图，{len(missing)} 项共用技能图标')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('spt', type=Path)
    parser.add_argument('--check', action='store_true', help='只校验现有图标和映射')
    args = parser.parse_args()
    export(args.spt.resolve(), args.check)
