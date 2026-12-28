"""Use the same local cache and request budget as SunMap's Node maintenance tools."""

from pathlib import Path
import subprocess

READER = Path(__file__).resolve().parent / 'lib' / 'wiki-fetch.js'


def wiki_read(url):
    result = subprocess.run(['node', str(READER), url], stdout=subprocess.PIPE, timeout=90)
    if result.returncode == 4:
        raise FileNotFoundError(url)
    result.check_returncode()
    return result.stdout
