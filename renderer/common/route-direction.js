export function routeMode(value) {
  return value==='direction' ? 'direction' : 'terrain';
}

// 箭头随镜头转向，里程按世界平面计算，避免随缩放或透视发生变化。
export function directionCue(a,b,from,to) {
  return {
    x:(a.x+b.x)/2, y:(a.y+b.y)/2,
    angle:Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI,
    meters:Math.round(Math.hypot(to.x-from.x,to.z-from.z)),
  };
}

export function appendDirection(fragment,a,b,from,to) {
  const cue=directionCue(a,b,from,to);
  const svg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
  const group=svg('g'), arrow=svg('path'), label=svg('text');
  group.setAttribute('class','route-direction');
  group.setAttribute('transform','translate('+cue.x+' '+cue.y+')');
  arrow.setAttribute('d','M-7 -6 L8 0 L-7 6 L-3 0 Z');
  arrow.setAttribute('transform','rotate('+cue.angle+')');
  label.setAttribute('y','-12');
  label.textContent=cue.meters+' 米';
  group.appendChild(arrow);
  group.appendChild(label);
  fragment.appendChild(group);
}
