import { guideEditor, positionBox } from './common/guide-editor.js';

const finish = patch => window.api.finishGuidePreview(patch);
const data = await window.api.guidePreviewData();
if (data) {
  const { config, target: { area, pos, work } } = data;
  const stage = document.querySelector('#radar-stage');
  const radar = document.querySelector('#radar-disc');
  const card = document.querySelector('#mini-guide');
  const screenBox = { ...area, x: 0, y: 0 };
  positionBox(stage, screenBox);
  radar.style.borderRadius = config.miniShape === 'square' ? '8px' : '50%';
  radar.style.opacity = config.miniOpacity;
  card.style.opacity = globalThis.radarGuideOpacity(config);
  for (const [i, field] of ['Prev', 'Next', 'Point', 'Inspect'].entries()) {
    card.querySelectorAll('button')[i].hidden = config['miniGuide' + field] === false;
  }
  function paint(cfg) {
    const position = cfg.miniPos || pos;
    const box = { x: position.x - area.x, y: position.y - area.y, width: cfg.miniSize, height: cfg.miniSize };
    positionBox(radar, box);
    stage.style.setProperty('--radar-unit', box.width / 100 + 'px');
    positionBox(card, globalThis.radarGuideRect(box, screenBox, cfg));
  }
  guideEditor({ host: document.body, stage, card, config, finish, radar, paint, activeB:data.activeB,
    work: { ...work, originX: area.x, originY: area.y } });
}
