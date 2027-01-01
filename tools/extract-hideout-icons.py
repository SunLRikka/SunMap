"""Extract the installed game UI sprites used by all facility pickers."""
import json
from pathlib import Path
import sys
import UnityPy

root = Path(__file__).resolve().parents[1]
assets = Path(sys.argv[1]) / 'EscapeFromTarkov_Data' / 'resources.assets'
sprites = {obj.peek_name(): obj for obj in UnityPy.load(str(assets)).objects if obj.type.name == 'Sprite'}
overrides = {
    'lavatory': 'icon_watercloset', 'generator': 'icon_generators', 'water-collector': 'icon_rain_collector',
    'nutrition-unit': 'icon_kitchen', 'rest-space': 'icon_restplace', 'hall-of-fame': 'icon_placeoffame_new',
    'air-filtering-unit': 'AirFilteringUnit', 'solar-power': 'icon_solarpower', 'booze-generator': 'icon_boozegen',
    'bitcoin-farm': 'icon_bitcoinfarm', 'christmas-tree': 'icon_christmas_illumination',
    'defective-wall': 'icon_wall', 'weapon-rack': 'icon_weapon_stand', 'gear-rack': 'icon_equipment_presets-stand',
    'cultist-circle': 'Icon_Cultist Zone',
}
modules = json.loads((root / 'data/market-dump.json').read_bytes())['hideout']['modules']
images = {}
for row in modules:
    key = row['normalizedName']
    src = overrides.get(key, 'icon_' + key.replace('-', '_'))
    name = 'christmas-tree' if key == 'christmas-tree' else row['id']
    if not name.isalnum() and name != 'christmas-tree':
        raise ValueError(name)
    images[name] = sprites[src].read().image
for name, img in images.items():
    img.save(root / 'data/hideout-icons' / (name + '.webp'), lossless=True)
print('facilities', len(images))
