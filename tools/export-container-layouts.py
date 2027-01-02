"""从本机已安装游戏的 UI 读取分仓坐标，按 SPT 模板关联物品，仅输出数值资料。

python tools/export-container-layouts.py --game <游戏 build> --spt <SPT 根目录> --items <regular/items 缓存> [--check]
需 UnityPy。--items 与 fetch-economy 使用同一来源，须包含当前装备。
"""
import argparse
import json
import math
from pathlib import Path

import UnityPy

DATA = Path(__file__).resolve().parents[1] / 'data'
CELL = 63
# 同名不同配色可能换了整个排版。仅补 SPT 快照之后新增的物品，仍须逐个通过分仓尺寸校验。
NEW_LAYOUTS = {
    '69d009aacebd777150054f78': 'sprofi_mk2',  # MK2 突击型
    '6afc3ffc581a8ea8a30ce648': 'fcpc_black',
    '6afc40287cd65848c80f28f5': 'fcpc_green',
    '6b0983120b4d315df70a640a': 'fcpc_multicam',
    '6b06bec8601955f7110bbc45': 'tenspeed_sf',
    '6b18401b404465091a087936': 'tv110_povodyr',
}


def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def grid_views(game):
    env = UnityPy.load(str(game / 'EscapeFromTarkov_Data/resources.assets'))
    groups = {}
    for obj in env.objects:
        if obj.type.name != 'GameObject' or not (obj.peek_name() or '').lower().startswith('gridview'):
            continue
        rect = obj.read().m_Component[0].component.read()
        if not rect.m_Father.path_id:
            continue
        name = rect.m_Father.read().m_GameObject.read().m_Name
        if any((anchor.x, anchor.y) != (0, 1) for anchor in (rect.m_AnchorMin, rect.m_AnchorMax, rect.m_Pivot)):
            continue
        pos, size = rect.m_AnchoredPosition, rect.m_SizeDelta
        groups.setdefault(name, []).append((pos.x, -pos.y, round(size.x / CELL), round(size.y / CELL)))
    for name, rects in groups.items():
        left, top = min(r[0] for r in rects), min(r[1] for r in rects)
        groups[name] = sorted([[round(x-left), round(y-top), w, h] for x, y, w, h in rects],
                              key=lambda r: (r[1], r[0]))
    return groups


def catalog(args, templates):
    raw = load(args.items)['data']['items']
    source = {it['id']: it['properties'] for it in (raw.values() if isinstance(raw, dict) else raw)}
    views = grid_views(args.game)
    layouts, by_id, penalties = {}, {}, {}
    for item in load(DATA / 'economy-dump.json')['items']:
        if item.get('propsType') not in ('ItemPropertiesChestRig', 'ItemPropertiesBackpack', 'ItemPropertiesContainer'):
            continue
        key = item['id']
        props = source[key]
        sizes = sorted((g['width'], g['height']) for g in props['grids'])
        if not sizes or sum(w*h for w, h in sizes) != props['capacity']:
            raise ValueError(f'{key} 分仓容量不一致')
        if item['propsType'] == 'ItemPropertiesBackpack':
            penalties[key] = {k: props[k] for k in ('speedPenalty', 'turnPenalty', 'ergoPenalty') if k in props}
        if len(sizes) == 1:
            w, h = sizes[0]
            name = f'{w}x{h}'
            rects = [[0, 0, w, h]]
        else:
            tpl = templates.get(key, {}).get('_props', {})
            name = tpl.get('RigLayoutName') or tpl.get('GridLayoutName') or NEW_LAYOUTS[key]
            rects = views[name]
            if sorted((r[2], r[3]) for r in rects) != sizes:
                if key == '6a7b44d6609e0bad000de84d':
                    # 新版同名预制体改给了复合迷彩款，丛林绿仍是 SPT 记录的十仓版。
                    name = 'tenspeed_sf_green'
                    rects = grid_views(args.spt)['tenspeed_sf']
                elif name == 'Theta':
                    # 现有预制体含六区，SPT 和行情数据均为两区，只列已核实的尺寸。
                    rects = [[None, None, w, h] for w, h in reversed(sizes)]
            if sorted((r[2], r[3]) for r in rects) != sizes:
                raise ValueError(f'{key} {name} 分仓与游戏布局不一致')
        if layouts.setdefault(name, rects) != rects:
            raise ValueError(f'{key} {name} 重名布局')
        by_id[key] = name
    return {'layouts': layouts, 'byId': by_id, 'backpacks': penalties}


def story_stats(templates):
    stories = load(DATA / 'storylines.json')['storylines']
    variants = load(DATA / 'storylines-branches.json')['variants']
    ids = {it['id'] for s in stories for page in [s, *variants.get(s['id'], [])]
           for step in page['steps'] for it in step.get('items', []) if it.get('id')}
    ids.difference_update(it['id'] for it in load(DATA / 'economy-dump.json')['items'])
    ids.difference_update(load(DATA / 'task-items.json')['items'])
    result = {}
    for key in sorted(ids):
        props = templates[key]['_props']
        if not math.isfinite(props['Weight']) or props['Weight'] < 0:
            raise ValueError(f'{key} 重量异常')
        result[key] = dict(w=props['Width'], h=props['Height'], weight=props['Weight'])
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ('game', 'spt', 'items'):
        parser.add_argument('--' + arg, type=Path, required=True)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    templates = load(args.spt / 'SPT_Runtime/SPT_Data/database/templates/items.json')
    storage, stats = catalog(args, templates), story_stats(templates)
    for name, data in [('container-layouts', storage), ('story-item-stats', stats)]:
        path = DATA / (name + '.json')
        if args.check:
            if data != load(path):
                raise ValueError(f'{name} 与本机资源不一致')
        else:
            path.write_text(json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n',
                            encoding='utf-8', newline='\n')
    print(f"containers={len(storage['byId'])} layouts={len(storage['layouts'])} story={len(stats)}")


if __name__ == '__main__':
    main()
