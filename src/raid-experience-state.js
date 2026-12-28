'use strict';

const ROOM_COLOR = /^#[0-9a-f]{6}$/;
function normalizeTeamColor(value) {
  const color = typeof value === 'string' ? value.toLowerCase() : '';
  return color !== '#00ff00' && ROOM_COLOR.test(color) ? color : null;
}

function normalizePeerColors(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const entries = Object.entries(value).slice(0, 256);
  return Object.fromEntries(entries.flatMap(([id, raw]) => {
    const color = normalizeTeamColor(raw);
    return /^[\w.:-]{1,104}$/.test(id) && color ? [[id, color]] : [];
  }));
}

const { normalizeLocalRoute } = require('../server/protocol');

function createDoublePress({ now = Date.now, windowMs = 500, enabled, trigger, firstPress }) {
  let held = false;
  let first = null;
  return {
    keydown(event = {}) {
      if (held) return;
      held = true;
      if (event.altKey || event.ctrlKey || event.metaKey || !enabled()) { first = null; return; }
      const at = now();
      if (first !== null && at - first <= windowMs) { first = null; trigger(); }
      else { first = at; firstPress?.(); }
    },
    keyup() { held = false; },
    reset() { first = null; held = false; },
  };
}

module.exports = { normalizeLocalRoute, normalizeTeamColor, normalizePeerColors, createDoublePress };
