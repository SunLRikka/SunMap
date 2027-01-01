'use strict';

const path = require('node:path');
const { CLASS, detectRows, traderListBox, traderStatusBox } = require('./quest-shot-rows');
const { operationTabSelected, confirmOperationTab, operationListBox, parseOperationPage, recognizeOperation,
  selectedTrader } = require('./operation-shot');

// 局外截图只看已选行动页，或有商人选中条与选中任务的页面。其他画面不跑正文识别。
async function readOperationScreen(frame, read, readLines) {
  const { width, height, pixels } = frame;
  if (width < 640 || height < 480) return [];
  if (operationTabSelected(frame) && await confirmOperationTab(width, height, read)) {
    return parseOperationPage({ ...frame, lines:await readLines(operationListBox(width, height)) });
  }
  if (!selectedTrader(pixels, width, height)) return [];
  const selected = detectRows(pixels, width, height, traderListBox(width, height)).filter(r => r.cls === CLASS.selected);
  if (selected.length !== 1) return [];
  const badge = await read(traderStatusBox(width, height));
  if (!/进行中|已接受/.test(String(badge).replace(/\s/g, ''))) return [];
  const row = await recognizeOperation({ ...frame, selected:selected[0], badge, read });
  return row?.expiresAt ? [row] : [];
}

// 串行读取新截图，队列里只留文件名。跨档案、跨转生或已进入手动收图时放弃旧结果。
function createOperationWatch({ eligible, readImage, readText, readLines, publish, log }) {
  const pending = new Set();
  let tail = Promise.resolve();
  return (info, context) => {
    if (!eligible(context) || context.foreground !== true || context.popup || context.isInRaid ||
        context.isAutoScreenshot || !Number.isFinite(info.fileCreatedAt) || !/\.png$/i.test(info.file) ||
        path.basename(info.file) !== info.file || path.join(context.directory, info.file) !== info.path ||
        pending.size >= 16 || pending.has(info.path)) return;
    const active = () => eligible(context);
    pending.add(info.path);
    tail = tail.then(async () => {
      if (!active()) return;
      const image = await readImage(info);
      if (!image || image.isEmpty() || !active()) return;
      const frame = { ...image.getSize(), pixels:image.toBitmap(), takenAt:info.fileCreatedAt };
      const rows = await readOperationScreen(frame, box => active() ? readText(info.path, box) : '',
        box => active() ? readLines(info.path, box) : []);
      const operations = rows.filter(row => row?.trader && row.expiresAt > Date.now());
      if (!operations.length || !active()) return;
      const preview = image.resize({width:Math.min(1440,frame.width)}).toJPEG(87);
      publish({ mode:context.mode, prestigeEpoch:context.prestigeEpoch, operations,
        image:'data:image/jpeg;base64,' + preview.toString('base64') });
    }).catch(error => log(error.message)).finally(() => pending.delete(info.path));
    return tail;
  };
}

module.exports = { readOperationScreen, createOperationWatch };
