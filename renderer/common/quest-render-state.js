const sorted = values => [...(values || [])].sort();

export function roomQuestRenderSignature(room, peers) {
  const plans = peers.map(peer => [
    peer.id, peer.pos?.map || peer.map || '', peer.plan?.map || '', sorted(peer.plan?.hidden), sorted(peer.plan?.carried),
  ]).sort(([a], [b]) => a.localeCompare(b));
  const shared = Object.entries(room?.quests || {}).map(([id, tasks]) => [id, sorted(tasks)])
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([room?.status === 'online' && room.caps?.includes('quests'),
    sorted(room?.selfQuests), shared, plans]);
}

export function questListRenderSignature(state, filters, ...sets) {
  return JSON.stringify([state, filters, sets.map(sorted)]);
}
