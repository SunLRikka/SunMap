export function updateProgress(progress) {
  const { layer, got = 0, total = 0, speed = 0 } = progress || {};
  if (layer === 'verify') return { active: false, button: '校验中…', text: '校验本地文件并重建更新包…' };
  // 只有签名清单和增量链确定后才知道实际要传输的字节数。
  if (layer !== 'full' && layer !== 'delta') {
    return { active: false, button: '检查中…', text: '正在检查增量更新…' };
  }
  const size = total >= 1048576 ? 1048576 : 1024;
  const unit = size === 1048576 ? ' MB' : ' KB';
  const fmt = n => (n / size).toFixed(1);
  return {
    active: true,
    button: total ? '下载中 ' + Math.floor(got / total * 100) + '%' : '下载中…',
    text: '正在下载' + (layer === 'delta' ? '增量包' : '完整包') +
      '（' + fmt(got) + (total ? ' / ' + fmt(total) : '') + unit + '）' +
      (speed > 0 ? ' · ' + fmt(speed) + unit + '/s' : ''),
  };
}
