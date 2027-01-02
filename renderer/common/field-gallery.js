// 仅在打开图库管理和有对应 ID 的点位时查本地清单，其他地图交互不走 IPC。
export function galleryPhoto(marker,mapId,items) {
  if (!marker.fieldPointId || marker.fieldPhoto || marker.photo || marker.image ||
      marker.legacyImage || marker.wikiDetails?.images?.length) return null;
  return items?.find(item=>item.mapId===mapId && item.pointId===marker.fieldPointId) || null;
}

let refreshPhoto;
export function mountFieldPhoto(card,marker,mapId,api,wire) {
  if (!marker.fieldPointId || !mapId || marker.legacyImage || marker.wikiDetails?.images?.length) return;
  const figure=document.createElement('figure');
  figure.className='field-gallery-photo';
  figure.hidden=true;
  card.append(figure);
  let seq=0;
  async function render() {
    const token=++seq;
    const source=marker.fieldPhoto || marker.photo || marker.image;
    const result=source ? null : await api.fieldGallery('status').catch(()=>null);
    if (token!==seq || !figure.isConnected) return;
    figure.replaceChildren();
    figure.hidden=true;
    const item=galleryPhoto(marker,mapId,result?.images);
    const src=source || item?.src;
    if (typeof src!=='string' || !/^app:\/\/data\/[\w./-]+\.(png|jpe?g|webp)$/.test(src) ||
        src.includes('..')) return;
    const caption=source ? marker.label : '实测图库 · '+item.title;
    const label=document.createElement('figcaption');
    label.textContent=caption;
    const image=document.createElement('img');
    image.className='wiki-details-image';
    image.alt=caption;
    image.decoding='async';
    image.onload=()=>{ if (token===seq) figure.hidden=false; };
    image.onerror=()=>{ if (token===seq) figure.hidden=true; };
    wire(image,caption);
    figure.append(label,image);
    image.src=src;
  }
  refreshPhoto=()=>{ if (figure.isConnected) void render(); else refreshPhoto=null; };
  void render();
}

export function bindFieldGallery(group,api) {
  const install=group.querySelector('#field-gallery-install');
  const remove=group.querySelector('#field-gallery-remove');
  const status=group.querySelector('#field-gallery-status');
  let busy=false,installed=false;
  async function run(action) {
    if (busy) return;
    busy=install.disabled=remove.disabled=true;
    status.textContent=action==='status'?'正在读取本机图库…':action==='remove'?'正在删除…':'正在下载并校验，请稍候…';
    try {
      const result=await api.fieldGallery(action);
      if (!result) throw Error();
      installed=!!result.installed;
      install.textContent=installed?'更新图库':'安装图库';
      remove.hidden=!installed;
      status.textContent=result.error || (installed ?
        '已安装 '+result.images.length+' 张 · '+(result.bytes/1048576).toFixed(1)+' MiB' :
        action==='remove'?'已删除本机图库':'尚未安装');
      if (action!=='status') refreshPhoto?.();
    } catch {
      status.textContent='暂时无法访问图库，请重试。';
    } finally {
      busy=install.disabled=remove.disabled=false;
    }
  }
  group.addEventListener('toggle',()=>{ if(group.open) void run('status'); });
  install.addEventListener('click',()=>void run(installed?'update':'install'));
  remove.addEventListener('click',()=>void run('remove'));
}
