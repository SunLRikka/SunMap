"""离线验证，仅使用公开物品快照、临时目录和模拟响应。"""
from argparse import Namespace
from importlib.util import module_from_spec, spec_from_file_location
from io import BytesIO
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

root = Path(__file__).resolve().parents[1]
spec = spec_from_file_location('art', root / 'tools/fetch-item-art.py')
art = module_from_spec(spec)
spec.loader.exec_module(art)
first, second, third = ('a'*24, 'b'*24, 'c'*24)
sample = (art.ART / '635a758bfefc88a93f021b8a.webp').read_bytes()


def options(**kwargs):
    return Namespace(**dict({'limit': 0, 'large': False, 'after': None}, **kwargs))


def stub(iid):
    return dict(id=iid, w=2, h=1, name='相同', nameEn='same', cat='food', bg='default')


class ArtTests(unittest.TestCase):
    def setUp(self):
        scratch = root / 'test-artifacts/next-map'
        scratch.mkdir(parents=True, exist_ok=True)
        temp = tempfile.TemporaryDirectory(dir=scratch)
        self.addCleanup(temp.cleanup)
        self.dir = Path(temp.name)
        self.icons = self.dir / 'icons'
        self.icons.mkdir()
        paths = patch.multiple(art, ART=self.dir, ICONS=self.icons)
        paths.start()
        self.addCleanup(paths.stop)

    def test_validate(self):
        self.assertEqual(art.decode(sample).getbbox(), (87, 129, 953, 395))
        self.assertFalse(art.matches(dict(w=1, h=1), art.decode(sample)))
        for bad in (b'overload limit', sample[:-1], sample[:20] + bytes(len(sample)-20)):
            with self.assertRaises((ValueError, OSError)):
                art.decode(bad)
        for alpha in (0, 255):
            encoded = BytesIO()
            Image.new('RGBA', (512, 512), (80, 80, 80, alpha)).save(encoded, format='WEBP')
            with self.assertRaises(ValueError):
                art.decode(encoded.getvalue())

    def test_duplicate_and_resume(self):
        items = [stub(iid) for iid in (first, second, third)]
        for iid in (first, second, third):
            for suffix in ('-icon.webp', '-grid.webp'):
                (self.icons / (iid + suffix)).write_bytes(b'same')
        (self.icons / (third + '-grid.webp')).write_bytes(b'different')
        with patch.object(art, 'download', return_value=sample) as fetch:
            art.sync(items, options())
            fetch.assert_not_called()
            art.sync(items, options(limit=1))
            fetch.assert_called_once_with(first, False)
            self.assertEqual((self.dir / (second + '.webp')).read_bytes(), sample)
            self.assertFalse((self.dir / (third + '.webp')).exists())
            art.sync(items, options(limit=1, after=first))
            self.assertEqual(fetch.call_args.args[0], third)
            art.sync(items, options(limit=1))
            self.assertEqual(fetch.call_count, 2)
        self.assertFalse(list(self.dir.glob('*.part')))

    def test_unchanged_on_failure(self):
        p = self.dir / (first + '.webp')
        old = BytesIO()
        art.decode(sample).resize((127, 64)).save(old, format='WEBP', lossless=True)
        p.write_bytes(old.getvalue())
        with patch.object(art, 'download', side_effect=RuntimeError('暂停')) as fetch:
            with self.assertRaises(RuntimeError):
                art.sync([stub(first), stub(second)], options(limit=2))
            self.assertEqual(fetch.call_count, 1)
        lossy = BytesIO()
        art.decode(sample).save(lossy, format='WEBP', quality=75)
        with patch.object(art, 'download', return_value=lossy.getvalue()):
            art.sync([stub(first)], options(limit=1))
        self.assertEqual(p.read_bytes(), old.getvalue())

    def test_limit_and_interval_include_misses(self):
        with patch.object(art, 'download', side_effect=[None, sample]) as fetch, \
                patch.object(art.time, 'sleep') as wait:
            art.sync([stub(first), stub(second), stub(third)], options(limit=2))
            wait.assert_called_once_with(5)
            self.assertEqual(fetch.call_count, 2)
            self.assertEqual(list(self.dir.glob('*.webp')), [self.dir / (second + '.webp')])

    def test_trusted_sources(self):
        with patch.object(art, 'HTTPSConnection') as connect:
            with self.assertRaises(ValueError):
                art.download('../invalid', False)
            connect.assert_not_called()
            conn = connect.return_value
            response = conn.getresponse.return_value
            response.getheader.return_value = None
            response.status = 302
            with self.assertRaises(RuntimeError):
                art.download(first, False)
            connect.assert_called_once_with('assets.tarkov.dev', timeout=20)
            self.assertEqual(conn.request.call_args.args, ('GET', f'/{first}-512.webp'))
            conn.close.assert_called_once()
            response.status = 200
            response.headers.get_content_type.return_value = 'image/webp'
            response.read.return_value = b'overload limit'
            with self.assertRaises(RuntimeError):
                art.download(first, True)
            response.getheader.return_value = '30'
            with self.assertRaises(RuntimeError):
                art.download(first, True)

    def test_shared_target(self):
        with patch.object(art, 'aliases', return_value={second:first}), patch.object(art, 'download', return_value=sample) as fetch:
            art.sync([stub(first), stub(second)], options(limit=2))
            fetch.assert_called_once_with(first, False)
            self.assertEqual([f.name for f in self.dir.glob('*.webp')], [first + '.webp'])


if __name__ == '__main__':
    unittest.main()
