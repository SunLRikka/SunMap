"""按需补齐物品的透明 WebP 原图。仅供维护者手动运行（Python + Pillow、Node）。

python -B tools/fetch-item-art.py                  # 只从本地复用，默认零请求
python -B tools/fetch-item-art.py --limit 10       # 本地优先，最多 10 次串行 CDN 请求
python -B tools/fetch-item-art.py --limit 1 --id 635a758bfefc88a93f021b8a --8x
python -B tools/fetch-item-art.py --spt ../SPT --id 6a91b5142f7e57600b0a4ccc  # 老兵浅浮雕，需 UnityPy
可用 --after 上次输出的游标接着查缺。--hideout 优先处理设施材料，不访问中文 Wiki。
"""
import argparse
from collections import defaultdict
from functools import lru_cache
from hashlib import sha256
from http.client import HTTPSConnection
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import tempfile
import time

from PIL import Image, ImageChops, ImageStat

ROOT = Path(__file__).resolve().parents[1]
ICONS = ROOT / 'data/item-icons'
ART = ROOT / 'data/item-art'
ALIAS_PATH = ROOT / 'tools/item-art-aliases.json'
ITEM_ID = re.compile('(?:[0-9a-f]{24}|customdogtags12345678910)')
MAX_BYTES = 1024 * 1024
VETERAN = '6a91b5142f7e57600b0a4ccc'
MAX_GROWTH = 12 * MAX_BYTES


def decode(raw):
    # RIFF 长度正确也可能是截断、动画、全透明或伪装的网格图，必须实际解码。
    if not (30 <= len(raw) <= MAX_BYTES and raw[:4] == b'RIFF'
            and int.from_bytes(raw[4:8], 'little') + 8 == len(raw)
            and raw[8:12] == b'WEBP' and raw[12:16] in (b'VP8X', b'VP8L')):
        raise ValueError('不是完整透明 WebP')
    with Image.open(BytesIO(raw), formats=['WEBP']) as im:
        if im.mode != 'RGBA' or im.n_frames != 1 or max(im.size) > 4096 or im.width * im.height > 8_000_000:
            raise ValueError('尺寸、透明通道或帧数无效')
        im.load()
        if im.getchannel('A').getextrema() != (0, 255):
            raise ValueError('缺少透明背景或不透明主体')
        return im.copy()


def matches(item, image):
    # 每格 64px，相邻格共用一条边。部分预设的旧图被挂在不同尺寸的物品上。
    if not item.get('w') or not item.get('h'):
        # 剧情专用道具没有仓库占格数据。
        return max(image.size) >= 512
    w, h = 63 * item['w'] + 1, 63 * item['h'] + 1
    return max(image.size) >= 512 and abs(image.width * h / (image.height * w) - 1) < .03


def local_image(item):
    # 少数缺图时的 -grid 实际是检视图。只有透明且与独立无字缩略图吻合才复用。
    iid = item['id']
    icon = ICONS / (iid + '-icon.webp')
    grid = ICONS / (iid + '-grid.webp')
    if not icon.is_file():
        return
    raw = icon.read_bytes()
    if raw[12:16] not in (b'VP8X', b'VP8L'):
        return
    try:
        thumb = decode(raw)
        if matches(item, thumb):
            return raw
        if not grid.is_file():
            return
        raw = grid.read_bytes()
        image = decode(raw)
        if matches(item, image):
            small = image.resize(thumb.size, Image.Resampling.LANCZOS)
            diff = ImageChops.difference(small.convert('RGBa'), thumb.convert('RGBa'))
            if max(ImageStat.Stat(diff).mean) < 8:
                return raw
    except (ValueError, OSError):
        return


def groups(items):
    # 多个赛季物资箱有不同 ID。名称和属性相同仍不足以认定共图，须两份原文件都逐字节一致。
    buckets = defaultdict(list)
    for i in items:
        fields = tuple(i.get(k) for k in ('name', 'nameEn', 'cat', 'w', 'h', 'bg'))
        buckets[fields if all(fields) else i['id']].append(i)
    result = []
    for batch in buckets.values():
        if len(batch) == 1:
            result.append(batch)
            continue
        by_image = defaultdict(list)
        for i in sorted(batch, key=lambda it: it['id']):
            files = [ICONS / (i['id'] + suffix) for suffix in ('-icon.webp', '-grid.webp')]
            if all(f.is_file() and f.stat().st_size for f in files):
                key = tuple(sha256(f.read_bytes()).digest() for f in files)
                by_image[key].append(i)
            else:
                result.append([i])
        result.extend(by_image.values())
    return sorted(result, key=lambda batch: (-len(batch), batch[0]['id']))


@lru_cache(maxsize=1)
def source_names():
    # 预设可能用另一物品的 ID 或内部英文名。只用本地快照明确关联的资源。
    result = {}
    for mode in ('pvps', 'pve', 'regular'):
        file = ROOT / 'build/upstream' / (mode+'-items.json')
        if not file.is_file():
            continue
        items = json.loads(file.read_bytes())['data']['items']
        for item in items.values() if isinstance(items, dict) else items:
            if isinstance(item, dict) and item.get('id'):
                result[item['id']] = (item.get('image512pxLink'), item.get('image8xLink'))
    return result


def asset_name(iid, large):
    if not ITEM_ID.fullmatch(iid) or iid == VETERAN:
        raise ValueError('无效或仅限本地导入的物品 ID')
    suffix = '8x' if large else '512'
    link = source_names().get(iid, (None, None))[int(large)]
    if not link:
        return f'{iid}-{suffix}.webp'
    match = re.fullmatch(r'https://assets\.tarkov\.dev/([A-Za-z0-9_-]{1,80})-'+suffix+r'\.webp', link)
    if not match or match[1] == VETERAN:
        raise ValueError('无效的物品原图地址')
    return f'{match[1]}-{suffix}.webp'


def download(iid, large):
    name = asset_name(iid, large)
    # 仅允许固定 CDN 的文件名。不跟随重定向，不重试。
    conn = HTTPSConnection('assets.tarkov.dev', timeout=20)
    try:
        conn.request('GET', '/'+name, headers={'User-Agent': 'SunMap item art maintenance'})
        response = conn.getresponse()
        if response.getheader('Retry-After') is not None:
            raise RuntimeError('CDN 限流，停止本批')
        if response.status == 404:
            return None
        if response.status != 200 or response.headers.get_content_type() != 'image/webp':
            raise RuntimeError(f'CDN HTTP {response.status} 或非 WebP，停止本批')
        body = response.read(MAX_BYTES + 1)
        if re.search(rb'overload\s+limit', body[:65536], re.I):
            raise RuntimeError('CDN 限流，停止本批')
        return body
    finally:
        conn.close()


def write_image(path, raw):
    with tempfile.NamedTemporaryFile(dir=ART, suffix='.part', delete=False) as part:
        tmp = Path(part.name)
    try:
        tmp.write_bytes(raw)
        tmp.replace(path)
        if path.read_bytes() != raw:
            raise OSError('原图写入校验失败')
    finally:
        tmp.unlink(missing_ok=True)


def aliases():
    if not ALIAS_PATH.exists():
        return {}
    result = json.loads(ALIAS_PATH.read_bytes())
    for key, value in result.items():
        if not ITEM_ID.fullmatch(key) or not ITEM_ID.fullmatch(value) or value in result:
            raise ValueError('无效共图索引')
    return result


def deduplicate():
    # 仅合并本次新入库且逐字节完全相等的图片，已有发布路径仍可离线加载。
    names = subprocess.check_output(['git','ls-files','--others','--exclude-standard','--','data/item-art'], cwd=ROOT).decode().splitlines()
    mapping = aliases()
    first = {}
    copies = {}
    for name in sorted(names):
        path = ROOT / name
        if path.parent != ART or not ITEM_ID.fullmatch(path.stem) or path.suffix != '.webp':
            continue
        body = path.read_bytes()
        decode(body)
        target = first.setdefault(sha256(body).digest(),path)
        if target != path and target.read_bytes() == body and path.stem not in mapping.values():
            copies[path] = target
            mapping[path.stem] = target.stem
    if not copies:
        return
    content = json.dumps(mapping, sort_keys=True, indent=2)+'\n'
    ALIAS_PATH.write_bytes(content.encode())
    if aliases() != mapping:
        raise IOError('共图索引写入失败')
    for path,target in copies.items():
        if path.read_bytes() != target.read_bytes():
            raise IOError('原图已变动')
        path.unlink()
    print('合并重复原图',len(copies))


def veteran_front(sheet):
    # 上排是底板与徽章，下排是背面。各块贴图最外一圈含相邻 UV 的采样边。
    if sheet.size != (2048, 2048) or sheet.mode != 'RGBA':
        raise ValueError('老兵浅浮雕贴图布局已变更')
    front = Image.new('RGBA', (1024, 1024))
    for x in (0, 1024):
        front.alpha_composite(sheet.crop((x+1, 1, x+1023, 1023)), (1, 1))
    buf = BytesIO()
    front.save(buf, format='WEBP', lossless=True)
    raw = buf.getvalue()
    decode(raw)
    return raw


def veteran_from_spt(root):
    # 只读取已核对布局的本机包。其余模型的颜色贴图无法直接用作物品图。
    import UnityPy
    name = 'item_barter_flyers_leagues_rank_03'
    base = root.resolve(strict=True)
    folder = base / 'EscapeFromTarkov_Data/StreamingAssets/Windows/assets/content/items/barter/item_barter_flyers_leagues'
    bundle = (folder / (name+'.bundle')).resolve(strict=True)
    if not bundle.is_relative_to(base) or not bundle.is_file() or bundle.stat().st_size > 64 * MAX_BYTES:
        raise ValueError('SPT 素材包路径或大小异常')
    env = UnityPy.load(bundle.read_bytes())
    for obj in env.objects:
        if obj.type.name == 'Texture2D':
            texture = obj.read()
            if texture.m_Name == name+'_D' and (texture.m_Width, texture.m_Height) == (2048, 2048):
                return veteran_front(texture.image)
    raise ValueError('SPT 内未找到对应的老兵浅浮雕原图')


def sync(items, args):
    shared = aliases()
    # 共图只请求主 ID，且每个目标文件只写一次。
    owners = {i['id']: i for i in items}
    ids = set(shared.get(iid, iid) for iid in owners)
    if not ids.issubset(owners):
        catalog = art_catalog()
        owners.update({i['id']: i for i in catalog if i['id'] in ids})
    queue = groups(owners[iid] for iid in sorted(ids))
    if args.after:
        index = next((n for n, g in enumerate(queue) if g[0]['id'] == args.after), None)
        if index is None:
            raise ValueError('游标无效')
        queue = queue[index+1:]
    calls = saved = growth = 0
    for batch in queue:
        item = batch[0]
        iid = item['id']
        # 此 ID 的 CDN 历史资源内容错误，不允许网络源覆盖本机模型的正面素材。
        if iid == VETERAN:
            if getattr(args, 'spt', None):
                raw = veteran_from_spt(args.spt)
                path = ART / (iid+'.webp')
                old = path.read_bytes() if path.is_file() else b''
                if raw != old and (not old or max(decode(old).size) <= 1024):
                    write_image(path, raw)
                    saved += 1
                    growth += len(raw) - len(old)
            continue
        target = 8 * (63 * max(item['w'], item['h']) + 1) if args.large else 512
        pending = []
        raw = None
        for i in batch:
            path = ART / (shared.get(i['id'],i['id']) + '.webp')
            old = path.read_bytes() if path.is_file() else b''
            size = decode(old).size if old else (0, 0)
            if max(size) >= target:
                raw = old
            else:
                pending.append((path, old, size))
        if not pending:
            continue
        if not raw:
            raw = local_image(item)
            # 缩略图有时源于二次有损压缩。它无法升级无损原图时，仍应允许显式查缺。
            if raw and raw[12:16] != b'VP8L' and any(old[12:16] == b'VP8L' for _, old, _ in pending):
                raw = None
        if args.large and raw and max(decode(raw).size) < target:
            raw = None
        if not raw:
            if calls == args.limit:
                # 有请求额度时，游标不能跨过未查的 ID。纯离线模式继续扫本地。
                if args.limit:
                    break
                continue
            if calls:
                time.sleep(5)
            calls += 1
            raw = download(iid, args.large)
            if raw is None:
                print(f'404 --after {iid}', flush=True)
                continue
        image = decode(raw)
        if not matches(item, image) or max(image.size) < target:
            print(f'尺寸不符 --after {iid}', flush=True)
            continue
        previous = saved
        for path, old, size in pending:
            if image.width < size[0] or image.height < size[1]:
                continue
            # 不把已有无损原图换成有损版本。需要更大尺寸时可单独取 8x。
            if old[12:16] == b'VP8L' and raw[12:16] != b'VP8L':
                continue
            extra = max(0, len(raw) - len(old))
            if growth + extra > MAX_GROWTH:
                print('本批增长已达限额，重新运行可从已有文件续补')
                print(f'requests={calls} saved={saved} growth={growth}')
                return
            if (path.read_bytes() if path.exists() else b'') != old:
                raise RuntimeError('维护期间原图已被修改，停止本批')
            write_image(path, raw)
            saved += 1
            growth += extra
        print(f'{image.width}x{image.height} saved={saved-previous} --after {iid}', flush=True)
    print(f'requests={calls} saved={saved} growth={growth}')


def art_catalog():
    return json.loads(subprocess.check_output(['node', str(ROOT / 'tools/fetch-item-icons.js'), '--art-catalog'], cwd=ROOT))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--limit', type=int, default=0, choices=range(33))
    parser.add_argument('--id', action='append')
    parser.add_argument('--after')
    parser.add_argument('--8x', dest='large', action='store_true')
    parser.add_argument('--hideout', action='store_true')
    parser.add_argument('--spt', type=Path, help='从本机 SPT 素材包提取已核对的老兵浅浮雕')
    parser.add_argument('--deduplicate', action='store_true', help='合并新加入的重复图片')
    args = parser.parse_args()
    items = art_catalog()
    valid = {i['id']: i for i in items if ITEM_ID.fullmatch(i['id'])}
    if args.id:
        if any(i not in valid for i in args.id):
            parser.error('物品 ID 无效或未收录')
        valid = {iid: valid[iid] for iid in args.id}
    if args.hideout:
        facilities = json.loads((ROOT / 'data/market-dump.json').read_text(encoding='utf8'))['hideout']['modules']
        ids = {r.get('item') for f in facilities for l in f['levels'] for r in l.get('requirements', [])}
        valid = {iid: i for iid, i in valid.items() if iid in ids}
    if args.large and (args.limit != 1 or len(valid) != 1):
        parser.error('--8x 仅支持单个 --id、--limit 1')
    if args.large and not all(i.get('w') and i.get('h') for i in valid.values()):
        parser.error('--8x 需要物品占格数据')
    ART.mkdir(exist_ok=True)
    try:
        if args.deduplicate:
            deduplicate()
        else:
            sync(valid.values(), args)
    finally:
        # 中断或限流也必须把已成功的原图纳入离线清单。
        subprocess.run(['node', str(ROOT / 'tools/fetch-item-icons.js'), '--art-manifest'], check=True)
    shared = aliases()
    files = [p for iid in valid if (p := ART / (shared.get(iid,iid) + '.webp')).is_file()]
    hd = sum(max(decode(f.read_bytes()).size) >= 512 for f in files)
    print(f'scope={len(valid)} art={len(files)} hd={hd} missing_hd={len(valid)-hd} '
          f'bytes={sum(f.stat().st_size for f in set(files))}')


if __name__ == '__main__':
    main()
