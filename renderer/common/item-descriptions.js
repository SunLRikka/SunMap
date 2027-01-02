import { readItemLabels } from './item-thumbnails.js';

let descriptions;
export function itemDescriptions() {
  return descriptions ||= readItemLabels('description').catch(() => ({}));
}
