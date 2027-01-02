import { setupItemPresentation } from './common/item-presentation.js';
import { bindFieldGallery, mountFieldPhoto } from './common/field-gallery.js';
import { mascotActive, traderPortraitUrl } from './common/mascot-portraits.js';
setupItemPresentation(openReferenceImage);
import { mixedReview } from './common/mixed-review.js';
import { teamLayers, playerRows, otherTeamIds, syncTeamPicker } from './common/team-layers.js';
import { questFolds } from './common/quest-legend.js';
import { noticeTarget } from './common/quest-notice-target.js';
import { carryRequests } from './common/carry-request.js';
import { bindLeaderQuests, eligiblePeers, editTargets } from './common/leader-quests.js';
import { bindCarryRequest } from './common/carry-request-ui.js';
import { localPreparations } from './common/squad-needs.js';
import { fillDiscardHint } from './common/discard-limits.mjs';
import { carryTile, closeCarryPopup } from './common/carry-grid.js';
import { renderCarryOffers, supplyKinds } from './common/carry-offers.js';
import { bindMapChoice } from './common/map-choice.js';
import { bindCarryClearance } from './common/carry-clearance.js';
import { carryMemberRoles, carryOwner } from './common/carry-members.js';
import { renderRouteMarks } from './common/map-member-marks.js';
import { fleaSearchTerm, fleaCopyHint } from './common/flea-search.js';
import { keyRouteStep, doorFor, addRouteKeys } from './common/key-route.js';
import { loadLootSources, lootGroups } from './common/loot-sources.js';
import { containersAt, roomLootLines, roomLootNote } from './common/key-room-loot.js';
import { createLootRoute } from './common/loot-route.js';
import { compactCarryGroup, carryPreview, carryHelpContext, carryHelp, carryAssistChoices, carryAssistToggle, carryShortage, carryStatusText, personalCarryStatus, keyUsers, carriedCount, setCarriedCount, carrySatisfied, selectedCarry, hasKeyChoice, keyChoiceState, teamEntrance, setCarryOnly, keyFleaHint, carryTaskLabel, carryFleaLabel } from './common/quest-carry-view.js';
import { updateRaidClock } from './common/raid-clock.js';
import { jsonTransfer } from './common/json-transfer.mjs';
import { prepareStorylines, storyQuestRows, currentStoryStages, storyCarryForMap, storyStageId, storyCarryLimit, storySelection } from './common/story-quests.js';
import { stageMaps } from './common/story-stage-maps.js';
import { storyGearForStep, storyGearMapIds } from './common/story-gear.js';
import { roomQuestRenderSignature, questListRenderSignature, canReuseQuestRows, questFilterRows, rememberObjectiveGroups } from './common/quest-render-state.js';
import { directoryError } from './common/tutorials.js';
import { initGameInputUI } from './common/game-input-ui.js';
import { ITEM_SEARCH_KEYS, queryTokens, matchFields } from './common/item-search.js';
import { bindUpdateMirrors } from './common/update-mirrors-ui.js';
import { tacticalCard } from './common/tactical-overlay.js';
import { zoneLabel } from './common/zone-names.js';
import { appendWikiButtons, taskWikiHint, taskWikiOptions, wikiLinks } from './common/wiki-links.js';
import { taskBriefGuide, demandRowsHtml } from './common/quest-briefs.js';
import { bindNameSchemes } from './common/name-schemes-ui.js';
import { appendBossDetails, bossWikiMediaUrl, findBossDetails, loadBossDetails } from './common/boss-wiki-details.js';
'use strict';

import { loadMapsWithPass, DOCUMENT_GROUPS as PASS_GROUPS, passRowParents, passVideo } from './common/pass-documents.js';
import { appendPassPoint } from './common/pass-point-card.js';
import { mountSquadPreview } from './common/squad-preview.js';
import { mountFieldReview } from './common/field-review.js';
import { MapView, MARKER_GROUPS, makeProjection, isNewLocation, pickFloorLayer, rightPinSignature, bossGroupKey } from './common/map-view.js';
import { bindSettingsPreview } from './common/settings-preview.js';
import { mountHandbook } from './common/settings-handbook.js';
import { bindSettingsDiscovery, revealSetting } from './common/settings-discovery.js';
import { operationLocations, mapQuestLocations, questExitContext, questExitIds, taskWithExitTargets } from './common/quest-locations.js';
import { participationState, optionalObjective, requiredMaps, questNumbers, roomQuestNumbers, roomQuestNumberQuery, compactObjectiveModel, questLocationGroups, questPanelWidth, filterTasks, groupTasks, taskLocation, taskSummary, typeLabel, otherMapsWithLocation, formatBringKeys, peerQuestIndex } from './common/quest-filter.js';
import { questCounts, countLabel, countHint } from './common/quest-counts.js';
import { peersSignature, peerInitial, sortPeers, peerLabel, roomHint as roomHintFor, pruneRoomToOnline } from './common/room.js';
import { paintMemberPreview, roomFieldError } from './common/room-preview.js';
import { joinedInvite, loopbackHost, parseInvite, memberSharing } from './common/room-setup.js';
import { mountToolbar, renderRoster } from './common/map-controls.js';
let paintToolbar;
import { editMapGuide } from './common/guide-editor.js';
import { saveHotkey, LIVE_FIELDS, liveEventFor, readLiveValue, patchFor, setPath, fieldOf, paintThresholdAmount, paintBackpackSettings, paintExtractPreferences, paintFieldSettings, showSettingsPage, normalizeMemberMark } from './common/settings-live.js';
import { floorLabel, currentFloor } from './common/floor-names.js';
import { planRoute, extractForFaction, quickObjective, completionBlocker, atSharedObjective, routeCompletionLabel } from './common/route-planner.js';
import { extractSwitchStop } from './common/extract-switch-links.js';
import { cameraEntries, mountCameraGuide } from './common/customs-camera-guide.js';
import { cameraPath } from './common/customs-camera-route.js';
import { isRoutePoint } from './common/route-planner-contract.js';
import { bindEntrancePicker, withEntrance } from './common/route-entrance.js';
import { attachEntrances } from './common/door-anchors.js';
import { routeMode } from './common/route-direction.js';
import { bindLegendNavigation, fixedLegendGroup, markerKey, markerName, markerArrivalBlocker } from './common/legend-navigation.js';
import { DOLL_CATEGORIES, taskSpawnKey } from './common/fieldfix-contract.js';
import { shortLocation, orderGuideSpots, indexGuidePoints, mountGuidePoints, compactPointButtons, candidatePoints, candidateGroups, candidatePicker, mountCandidates } from './common/quest-guide-points.js';
import { buildKeyMenu, lockToggleKey, nearestTaskGuide, spawnJump } from './common/wiki-guides.js';
import { buildLockMenu, lockBatch } from './common/lock-legend.js';
import { mountDoorEditor, updatedDoorNames } from './common/free-doors.js';
import { tasksForMode, mapBringList } from './common/quest-filter.js';
import { markerPin } from './common/label-grid.js';
import { dollCategoryForObjective, dollTask, missingDolls, dollChoices } from './common/doll-categories.js';
import { applyTaskWikiData, loadTaskWikiData, taskWikiItemIcon } from './common/task-wiki-data.js';
import { bossCostume } from './common/boss-costume.js';
import { skipRaidObjectives, setParticipation } from './common/quest-filter.js';
import { bindNearbyLayout, createNearbySpawnCard, nearbyTaskSpawns, guideSpawnImages, createRadarGuide } from './common/nearby-spawn.js';
import { routeFloorKey, publishRadarPaths } from './common/radar-navigation.js';
import { speedSampler, travelText, compactRouteLabel, routeHeading, hideScreenshotImport } from './common/navigation-metrics.js';
const sampleSpeed = speedSampler();
import { extractsForMode, factionKind, mergeExtractFactions, isCooperativeExtract, raidExtractAllowed, preferredExits, conditionalExit, seasonCheck, seasonExitHint, extractName } from './common/extract-merge.js';
import { createScaleStore } from './common/map-scale-store.js';
import { traderDisplayName, traderOrderIndex } from './common/trader-order.js';
import { RECOGNITION_TABS, mountRecognitionShell, recognitionState, leaveGuard } from './common/recognition-shell.js';
import { mountHideoutGrid } from './common/hideout-grid.js';
import { groupScanRows } from './common/scan-changes.js';
import { mountTraderStatusScan, mountMixedTraderReview, mountPlayerStatusEditor } from './common/player-status-editor.js';
import { playRestock } from './common/restock-audio.js';
import { rememberedMembers } from './common/quest-members.js';
import { bindMapCallouts } from './common/map-callout-ui.js';
import { buildQuestLines, lineProgress, inferDoneFromActive, lineMatchesQuery, stepsAfter, nextStepOf, activeShiftOnDone } from './common/quest-lines.js';
import { buildQuestGraph, graphIdsFor, layoutQuestGraph, edgePath, inferDoneFromGraph, successorClosure, prereqClosure, isolatedIds, NODE_W, NODE_H, TITLE_W } from './common/quest-graph.js';
import { burstFireworks, centerOf } from './common/fireworks.js';
import './common/prestige-tasks.js';
import { createPrestigePanel } from './common/prestige-panel.js';
import { addOperationItems, mountOperations, operationReview, queueOperationReview, operationSelected, canApplyTasks, operationDetails } from './common/operation-tasks.js';
import { QUEST_MODES, normMode, loadProgressByMode, serializeByMode, reconcileQuestConflicts, objectiveCount,
  saveObjectiveCount, submissionUpdates, changeSubmissions, raidExitBlocked, resetIncompleteRaidGoals,
  snapshotTaskStates, changedTaskStates, restoreTaskStates } from './common/quest-progress.js';
import { blockedQuestObjectives, pendingQuestItemPickups, questItemPickupMaps } from './common/quest-item-dependencies.mjs';
import { squadFilterReset, hideQuestAccept, hideQuestProgressActions } from './common/quest-filter.js';
import { createQuestInventory } from './common/quest-inventory.js';
import { mountChoiceSettings } from './common/quest-choices-ui.js';
import { createQuestRequirementPanel, isQuestAvailable } from './common/quest-requirements.js';
import { questRewardsHtml } from './common/quest-rewards.js';
import { storyStepsForMode, storyCascadeTargets, storyParallelGroup, storyPointGroups, buildStoryShotPlan, setManualStoryStep, applyStoryShot, undoStoryShot } from './common/story-progress.js';
import { isEditableKeyEvent, wireLocalHotkeys, beginKeyCapture } from './common/keyboard-input.js';
import { appendWikiDetails, groupTasksByMap, questObjectiveModel, wireLightboxImage, bindReferenceViewer, groupGuideImages, objectiveMapGroups, resolveQuestPoint, createQuestMapResolver, normalizeQuestMaps, guideNavigationTarget, taskCarryForMap, effectiveMemberColor, memberColorValue, memberCarryForMap, extractMarkerIds, raidExtractStatuses, raidExtractStatus, SELF_MEMBER_COLOR } from './common/phase6-map-ui.js';

import { bindMemberPickers, offlineQuestMembers, questMarkerScope, questOwnerLines, peerCompletionKey, peerObjectiveMask, routeOwners, sharingPeers, selectedMembers, selectedCarryPeers, roomMemberBadges, memberMarks } from './common/quest-members.js';
const $ = (sel) => document.querySelector(sel);
wireLocalHotkeys(window, key => window.api.localHotkey(key));
// 大地图（用户 2026-11-23）：同一个页面，只是把外围界面藏起来。
// 用 body 上的 class 做，CSS 里 hide 掉顶栏/侧栏/工具栏，地图本体照常平移缩放。
const BIGMAP = new URLSearchParams(location.search).has('bigmap');
if (BIGMAP) document.body.classList.add('bigmap');

const api = window.api;
if (!BIGMAP) api.onTraderAlert(payload => {
  playRestock(payload).then(warning => { if (warning) console.warn(warning); })
    .catch(() => console.error('补货音效播放失败，请检查音频输出设备。'));
});
const updateSquadPreview = BIGMAP ? () => {} : mountSquadPreview(document.getElementById('squad-preview'), mapId => {
  if (!quest.dump || !quest.pickCarry || !quest.tasksById) return null;
  const ids = quest.pickCarry.selection();
  return carryForMembers(mapId, selectedMembers(questMembers(), ids && new Set(ids)), trackedStoryStages());
});
const fieldReview = !BIGMAP && mountFieldReview({ api, loadMapsDump, modeLabel });
document.body.classList.toggle('has-window-strip', api.windowStrip === true);
const questInventory = createQuestInventory(document, api, {
  canSubmit: questId => quest.checked.has(questId) && !questLine.done.has(questId),
  setSubmitted: setQuestItemSubmitted,
  openItem: openQuestCatalogItem,
});
window.addEventListener('unload', questInventory.dispose, { once: true });
const refreshChoiceSettings = mountChoiceSettings(document.getElementById('set-quest-choices'), api, () => state.gameMode);

/**
 * 模式短标签（PVP / PVE / PVPS）。
 * 渲染层不能 require `src/game-mode.js`，所以这里留一份最小副本 —— 只做"键 -> 标签"，
 * 真正的规则（哪些表只有两套、PVPS 归到 regular）在主进程那边（src/game-mode.js）。
 */
function modeLabel(mode) {
  if (mode === 'pve') return 'PVE';
  if (mode === 'pvps') return 'PVPS';
  return 'PVP';
}

// 最近一次「新定位」事件的 positionAt：主进程每处理一张新截图都会刷新（坐标没变也会换）。
// 「定位后自动居中」开着时，拖动地图只是临时看一眼，新的一次定位要把跟随接回来。
let lastPosAt = null;

// 资料库「在地图上查看」的目标点：切图是异步的，先记下来，等那张图装好再聚焦。
let pendingFocus = null;
let activeLibraryFocus = null;
// 正在加载的地图（同一张图只加载一次，见 applyMainState 第 1 步）
let mapLoadInFlight = null;

const state = {
  maps: [],
  detail: null,
  applyState: null,
  cfg: null,
  miniEnabled: null,   // 小地图雷达的**真实**开关（主进程 miniStatus.enabled）；cfg 那份可能是旧的
  room: null,          // 房间联机状态（主进程广播过来的快照）
  ocrHotkey: null,      // OCR 查价快捷键的注册状态 {accel, ok, error, active}（主进程广播）
  miniHotkey: null,     // 小地图开关快捷键的注册状态（同上）
  roomStatusPrev: null, // 上一次的房间状态（用来抓"刚变成 online"这个时刻）
  roomHintManual: null, // 手动写进提示行的那句（探测结果/表单校验），会被状态刷新让位
  roomHintTimer: null,  // 上面那句的到期定时器（到点自动回到"当前状态"该说的话）
  peersSig: null,      // 房间成员的图例指纹（变了才重建图例）
  roomMembersSig: null,
  raidExtracts: null,
  raidRole: null,
  raidExtractsSig: null,
  roomQuestsSig: null, // 队友勾选任务的指纹（变了才重算任务图层）
  lastMapId: null,
  lastPosFile: null,
  lastAlertAt: null,   // 上一次战局提示音的时间戳（避免同一条状态重复响）
  questLogDiagnostic: null,
  questLogProgress: null, // 主进程从日志合并出的任务状态快照（按模式分开）
  update: null,        // 自动更新的运行态快照（主进程推送 / getUpdateState，见 renderUpdateState）
};

// 每张地图各自记住缩放倍率：切回哪张图就用那张图上次的倍率（见 common/map-scale-store.js）。
// 只给主窗口 —— 雷达的缩放由半径决定，切图后由 minimap.js#centerOnMap 重设。
import { updateProgress } from './common/update-progress.js';
import { mountAlignment, selectAtlasMarker, attachTaskDeltas, activeDelta, aligned, routeTarget } from './common/atlas-offset.js';
import { atlasId } from './common/atlas-math.js';
import { atlasMode } from './common/atlas-mode.js';
import { syncRangeRings, batchScales } from './common/map-tools.js';
import { bindQuestCard, descriptionParagraphs } from './common/quest-card.js';
const view = new MapView($('#map-root'), { scaleStore: createScaleStore(window.localStorage) });
const questCards = bindQuestCard($('#info-card'), {
  quest: { open: () => !$('#quest-panel').classList.contains('collapsed'), set: setQuestPanelOpen },
  legend: { open: () => !$('#legend-panel').classList.contains('collapsed'), set: setLegendOpen },
});
const lootRoute = createLootRoute($, remember => { if (routeActive) renderTaskRoute(remember); });
view.onRadarPath = publishRadarPaths();
const calloutUI = bindMapCallouts({
  view,
  refreshLegend: renderLegend,
  getRoom: () => state.room,
  showHostCallouts: () => state.cfg?.showHostCallouts !== false,
  send: (scope, request) => api.roomSendCallout?.(scope, request),
});
// 主窗口是右键标点的发起方：通过主进程广播，让雷达窗口画同一个点和同一条人-点连线。
// applyingRemotePin 防止 state 回灌时再触发回调、形成广播回环。
let applyingRemotePin = false;
view.onRightPinChange = (pin) => {
  if (applyingRemotePin) return;
  try { api.setRightPin(pin); } catch {}
};
const atlas = atlasMode(view, () => state.cfg || {}, () => {
  syncRenderModeSwitch();
  // 3D 挂载晚于模式回调，等同步装配结束再按新场景刷新目标。
  queueMicrotask(() => {
    refreshAlignedRoute();
    refreshQuestCardForMap(true);
  });
}, renderLegend, renderFloorPicker, () => state.maps);

function refreshAlignedRoute() {
  if (routeActive && !state.leaderRoute) renderTaskRoute();
}
window.__view = view; // 可视化自检用

// 卡顿探针（渲染层）：一次长任务会把这一侧的事件循环占住，鼠标键盘同样会"失灵一下"。
// 只写 app.log、不碰 UI；和主进程的 [lag] 探针对齐 —— 真卡了看时间点就知道是谁卡了。
// 阈值 150ms：正常操作（勾选 ~20ms、展开任务行 ~7ms、缩放 ~6ms/帧）都不会触发；
// 以前是 300ms，结果 55~95ms 的整表重画（点一下卡一下、又不算"长任务"）全被漏掉了。
try {
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.duration >= 150) api.logToApp(`[lag] 渲染层长任务 ${Math.round(e.duration)}ms`);
    }
  }).observe({ entryTypes: ['longtask'] });
} catch {}

/**
 * 点击耗时探针（渲染层）。
 *
 * 用户原话（2026-11-11）："自从新装了任务线自动展开任务之后，手动展开任务就会卡顿"、
 * "还是会卡住"。探针量出来：手动展开任务行 0.2ms、开合任务栏 0.1ms、展开线头 0.2ms —— 
 * 全都不卡；真正贵的是"任何一次任务列表整表重画"（勾选 95ms、切筛选 56ms、
 * 点任务线节点自动定位 97ms）。但用户说的到底是哪一个点击，只有他知道。
 * 所以这里给**每一次点击**计时，超过 60ms 就写一行 `[jank]`，带上"点的是什么"：
 *
 *   [jank] 点击 button#qc-loc 87ms
 *
 * 用 capture 阶段挂：它在目标元素自己的监听器**之前**跑，所以 t0 是点击处理的起点。
 * 计时放在微任务里 —— 事件派发是同步的，微任务一定在所有 click 监听器都跑完之后才执行，
 * 量到的就是"这一次点击里 JS 一共占了多久"（不含重排重绘，那部分归 longtask 管）。
 * 60ms 这个门槛：低于它的点击人手基本感觉不到（一帧 16.7ms 的 3 倍多）。
 */
try {
  let clickT0 = 0;
  let clickWhat = '';
  const describe = (el) => {
    if (!el || !el.tagName) return '?';
    const id = el.id ? '#' + el.id : '';
    const cls = el.classList && el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : '';
    const txt = (el.textContent || '').trim().slice(0, 12);
    return `${el.tagName.toLowerCase()}${id}${cls}${txt ? `「${txt}」` : ''}`;
  };
  document.addEventListener('click', (e) => {
    clickT0 = performance.now();
    clickWhat = describe(e.target);
    Promise.resolve().then(() => {
      if (!clickT0) return;
      const ms = performance.now() - clickT0;
      clickT0 = 0;
      if (ms >= 60) api.logToApp(`[jank] 点击 ${clickWhat} ${Math.round(ms)}ms`);
    });
  }, true);
} catch {}

// ---------------------------------------------------------------------------
// 初始化
// ---------------------------------------------------------------------------
function initGameInputSettings() {
  const input = initGameInputUI({ api, openSettings, openDir, getConfig: () => state.cfg, openRoom: openRoomSettings, autoSetup: !BIGMAP });
  const avatarStatus = $('#player-avatar-status');
  async function saveAvatar(playerAvatar) {
    const config = await api.setConfig({ playerAvatar });
    state.cfg.playerAvatar = config.playerAvatar;
    view.setPlayerMarkerPreferences(state.cfg);
    $('#settings-dialog').refreshPreview?.();
    avatarStatus.textContent = config.playerAvatar ? '已保存头像' : '已恢复默认头像';
  }
  $('#set-player-avatar').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    let bitmap;
    try {
      if (file.size > 12 * 1024 * 1024) throw new Error('图片请小于 12 MB');
      bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 96;
      const crop = Math.min(bitmap.width, bitmap.height);
      canvas.getContext('2d').drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2,
        crop, crop, 0, 0, 96, 96);
      await saveAvatar(canvas.toDataURL('image/webp', 0.85));
    } catch (error) { avatarStatus.textContent = error.message || '头像无法读取'; }
    finally { bitmap?.close(); event.target.value = ''; }
  };
  $('#set-player-avatar-reset').onclick = () => saveAvatar('').catch(error => { avatarStatus.textContent = error.message; });
  return input;
}

import { bindAppearance } from './common/library-appearance.js';
let syncAppearance;
let gameInputUI;
async function init() {
  state.maps = await api.listMaps();
  state.cfg = await api.getConfig();
  view.setLegacyPassPoints(state.cfg.legacyPassPoints);
  paintToolbar = mountToolbar($('#toolbar-options'), state.cfg.hiddenToolbarButtons, hiddenToolbarButtons => {
    state.cfg.hiddenToolbarButtons = hiddenToolbarButtons;
    api.setConfig({ hiddenToolbarButtons }).catch(() => storyToast('工具栏设置保存失败'));
  });
  // 换测距起点后还要能点尺子。执行按钮操作时先收起菜单，再由原入口打开对话框。
  const tools = $('#toolbar-menu');
  tools.addEventListener('click', event => {
    if (event.target.closest('button') && tools.matches(':popover-open')) tools.hidePopover();
  }, true);
  applyNameScheme();
  bindNameSchemes({
    getConfig: () => state.cfg.nameSchemes,
    saveConfig: async nameSchemes => {
      const config = await api.setConfig({ nameSchemes });
      state.cfg.nameSchemes = config?.nameSchemes || nameSchemes;
      applyPatchToViews({ nameSchemes: state.cfg.nameSchemes });
    },
    getEntries: nameSchemeEntries,
  });
  view.setCommunityNames(state.cfg.communityNames !== false);
  calloutUI.sync();
  state.applyState = await api.getState();
  // 地图下拉（用 id 作 value）：SVG 底图与已下瓦片底图的图都能选
  const sel = $('#map-select');
  renderMapSelect();
  bindMapChoice(sel, $('#map-choice-list'), $('#map-choice-hint'), mapMenuCount);
  bindMapChoice($('#floor-select'), $('#floor-choice-list'), $('#floor-choice-hint'));
  $('#st-map').addEventListener('click', () => sel.click());
  $('#st-floor').addEventListener('click', () => $('#floor-select').click());
  $('#map-auto').onclick = $('#st-map-auto').onclick = () => api.selectMap({ auto: state.cfg.autoRaidMap === false });
  $('#floor-auto').onclick = $('#st-floor-auto').onclick = () => api.setConfig({ autoFloor: state.cfg.autoFloor === false });
  $('#auto-squad-map').onchange = e => e.target.checked
    ? api.selectMap({ auto: true, squad: true }) : api.setConfig({ autoSquadMap: false });
  $('#st-role-auto').onclick = () => chooseRaidRole(null, lastMainState?.autoRaidRole === false);
  $('#st-mode-auto').onclick = () => api.setConfig({ gameMode: state.cfg.gameMode === 'auto' ? state.gameMode : 'auto' });
  $('#status-mode').onchange = event => {
    const gameMode = event.target.value;
    if (state.cfg.gameMode === 'auto') api.chooseMode(gameMode);
    else api.setConfig({ gameMode });
  };
  bindCarryClearance($('#map-root'), $('#info-card'), $('#quest-carry'), $('#route-summary'));
  sel.addEventListener('change', () => {
    if (sel.value) api.selectMap({ id: sel.value });
  });

  // 按钮
  // 说明：所有顶栏按钮点完都主动 blur()，避免焦点留在按钮上时按空格/回车（Tab 导航后很容易发生）
  // 把开关又切一次——这正是"按一下 Tab 再点小地图，小地图就没了"的来源之一。
  const onToggle = (sel, fn) => {
    $(sel).addEventListener('click', (e) => {
      fn(e);
      e.currentTarget.blur();
    });
  };
  // 选择器只显示当前图层，跟随下一次定位的开关单独显示。
  $('#floor-select').addEventListener('change', (e) => pickFloor(e.currentTarget.value));
  // 「固定地图方向」现在是**永久**的（用户 2026-11-12："永久固定地图方向，永远正北"）。
  // 顶栏那颗按钮留着当状态提示、且 disabled：不再接受点击，也不再写 rotateWithHeading。
  // 老配置里可能存着 rotateWithHeading: true（以前关过按钮），一律忽略 —— 见下面初始化和
  // applySettingsPatch 里的两处强制。雷达（minimap.js）是另一个 MapView 实例，
  // 它仍然可以车头朝上，别把 MapView 类里的旋转能力删掉。
  onToggle('#btn-mini', async () => {
    const visible = await api.toggleMini();
    $('#btn-mini').classList.toggle('active', visible);
  });
  const rememberLegend = legendOpen => {
    questCards.manual('legend');
    setLegendOpen(legendOpen);
    if (raidPanels) return;
    state.cfg.legendOpen = legendOpen;
    api.setConfig({ legendOpen }).catch(() => {});
  };
  const toggleLegend = () => rememberLegend($('#legend-panel').classList.contains('collapsed'));
  onToggle('#btn-legend', toggleLegend);
  $('#legend-edge').addEventListener('click', toggleLegend);
  $('#legend-close').addEventListener('click', () => rememberLegend(false));
  // 窄视口（高 DPI 缩放时 CSS 视口可能只有 ~950px）默认折叠图例，保证地图可视面积
  setLegendOpen(state.cfg.legendOpen ?? (window.innerWidth >= 1180));
  if (BIGMAP) {
    const head = $('#bigmap-head');
    new ResizeObserver(() => $('#map-root').style.setProperty('--bigmap-head-bottom', (head.offsetHeight + 18) + 'px')).observe(head);
  }
  window.addEventListener('keydown', event => {
    if (!event.altKey || event.ctrlKey || event.shiftKey || event.repeat || isEditableKeyEvent(event) ||
        document.querySelector('dialog[open]')) return;
    if (event.code === 'Digit1') $('#btn-quests').click();
    else if (event.code === 'Digit2') toggleLegend();
    else return;
    event.preventDefault();
  });
  $('#legend-all').addEventListener('click', () => setAllToggles(true));
  $('#legend-none').addEventListener('click', () => setAllToggles(false));
  $('#legend-more').onclick = () => {
    const bulk = $('#legend-bulk');
    bulk.hidden = !bulk.hidden;
    $('#legend-more').setAttribute('aria-expanded', String(!bulk.hidden));
  };
  $('#legend-floor-only').onclick = () => {
    $('#set-offfloor').value = view.offFloorStyle === 'hide' ? previousFloorStyle : 'hide';
    applyControlNow('#set-offfloor');
  };
  $('#legend-compact').onclick = () => setLegendCompact(!view.legendCompact);
  $('#legend-body').addEventListener('change', () => setLegendCompact(false), true);
  refreshLegendNavigation = bindLegendNavigation($, view, jumpToSpawn, navigateMarker);
  $('#btn-import').addEventListener('click', async () => {
    const res = await api.pickScreenshot();
    if (res && res.error) appDialog.alert(res.error);
  });
  // 目录选择 / 打开：设置页里那两个按钮（"选择文件夹…" 只填进输入框，"保存"才落盘）
  $('#set-logs-pick').addEventListener('click', () => pickDirInto('#set-logs', '选择游戏日志目录（build\\Logs）'));
  $('#set-logs-open').addEventListener('click', () => openDir($('#set-logs').value.trim()));
  $('#set-shots-pick').addEventListener('click', () => pickDirInto('#set-shots', '选择截图目录'));
  $('#set-shots-open').addEventListener('click', () => openDir($('#set-shots').value.trim()));
  // 设置页最上面那排「自动 / PVP / PVE / PVPS」按钮：点一下改 #set-game-mode 并派发 input，
  // 剩下全交给 settings-live（写配置 + 主进程 refreshGameMode + 广播回来重画"当前生效"）。
  // 注意派发的是 input 而不是 change —— SELECT 在 liveEventFor() 里认的就是 input。
  $('#set-mode-bar').addEventListener('click', (e) => {
    const btn = e.target.closest('.mode-btn');
    if (!btn) return;
    const sel = $('#set-game-mode');
    if (!sel) return;
    const want = btn.dataset.mode;
    if (sel.value !== want) {
      sel.value = want;
      sel.dispatchEvent(new Event('input', { bubbles: true }));
    }
    // 先自己对齐一次：主进程广播回来之前也要有反馈（广播会再调一遍，幂等）
    syncModeButtons();
  });
  $('#btn-settings').addEventListener('click', openSettings);
  gameInputUI = initGameInputSettings();
  if (!BIGMAP) api.onEditBackpackPrice(async ({ mode, itemId }) => {
    const dialog = $('#settings-dialog');
    if (!dialog.open) openSettings();
    showSettingsPage(dialog, 'value');
    revealSetting($('#price-value'));
    $('#price-mode').value = normMode(mode);
    $('#price-filter').checked = false;
    $('#price-picker').hidden = false;
    $('#price-editor').open = true;
    await renderManualPrices(itemId);
    $('#price-value').select();
  });
  const settingsDialog = $('#settings-dialog');
  bindSettingsPreview(settingsDialog, () => state.cfg.playerAvatar, patch => {
    state.cfg = mergeSettings(state.cfg, patch);
    syncRangeVals();
    api.setConfig(patch).catch(() => {});
  });
  mountHandbook(settingsDialog, openAbout);
  const focusSetting = bindSettingsDiscovery(settingsDialog, {
    ledger: () => api.openLibrary({ tab: 'ledger' }),
    review: BIGMAP ? null : () => window.dispatchEvent(new Event('sunmap-open-review')),
  });
  for (const [button, target] of [['st-mode','set-mode-title'], ['st-log','set-logs'], ['st-shot','set-shots']]) {
    $('#' + button).addEventListener('click', () => {
      openSettings();
      focusSetting(target);
    });
  }
  $('#quest-carry').addEventListener('click', event => {
    const edit = event.target.closest('.carry-member[data-settings-target]');
    if (!edit) return;
    // 队号在 summary 里，打开设置不能顺带收起分组。
    event.preventDefault();
    event.stopPropagation();
    openSettings();
    focusSetting(edit.dataset.settingsTarget);
  });
  $('#settings-profile-link').addEventListener('click', () => focusSetting('set-log-prestige'));
  for (const button of settingsDialog.querySelectorAll('[data-settings-page]')) {
    button.addEventListener('click', () => showSettingsPage(settingsDialog, button.dataset.settingsPage));
  }
  $('#btn-stash').addEventListener('click', () => api.openStash());
  $('#btn-library').addEventListener('click', () => api.openLibrary({}));
  syncAppearance = bindAppearance($('#library-preview'), $('#set-library-theme'), $('#set-library-font-size'),
    patch => api.setConfig(patch));
  $('#set-facility-order').addEventListener('change', renderHideoutLevels);
  $('#settings-hideout-scan').addEventListener('click', () => {
    $('#settings-dialog').close();
    void qsOpen('hideout');
  });
  $('#settings-hideout-reset').addEventListener('click', async () => {
    const mode = hideoutMode();
    const keep = profileStashLocked() || $('#settings-hideout-keep').checked;
    const unchanged = guardReset(mode, { hideout: true });
    if (!await appDialog.confirm(`将 ${modeLabel(mode)} 藏身处设施等级全部归零${keep ? '（保留仓库等级）' : ''}？`)) return;
    if (!await unchanged() || mode !== hideoutMode()) return;
    try { await api.resetHideoutLevels(mode, keep); await renderHideoutLevels(); }
    catch (error) { appDialog.alert(error.message); }
  });
  for (const key of ['gameEdition', 'pveFaction', 'pvpFaction']) {
    $('#' + key).onchange = async event => {
      const patch = { [key]: event.target.value };
      await api.setConfig(patch);
      applyRolePatch(patch);
    };
  }
  $('#nearQuestLimit').onchange = event => {
    const nearQuestLimit = Math.min(999, Math.max(0, Math.trunc(event.target.valueAsNumber || 0)));
    event.target.value = state.cfg.nearQuestLimit = nearQuestLimit;
    api.setConfig({ nearQuestLimit });
  };
  $('#trackNonFir').onchange = event => {
    state.cfg.trackNonFir = event.target.checked;
    api.setConfig({ trackNonFir: event.target.checked });
  };
  $('#settings-player-status').addEventListener('click', () => {
    $('#settings-dialog').close();
    api.openLibrary({ tab: 'player-status' });
  });
  $('#collection-reset').addEventListener('click', async event => {
    const button = event.currentTarget;
    const status = $('#settings-reset-status');
    const mode = state.gameMode;
    if (!mode) return;
    const unchanged = guardReset(mode, { inventory: true, collection: true }, status);
    if (!await appDialog.confirm(`清空 ${modeLabel(mode)} 的已收集物品数量和资料库收集勾选？此操作无法撤销。`)) return;
    if (!await unchanged() || mode !== state.gameMode) return;
    button.disabled = true;
    try {
      const result = await api.managePrestige({ mode, action: 'clear-collected' });
      status.textContent = result?.ok ? `已清空 ${modeLabel(mode)} 的已收集物品。` : result?.error || '清空失败。';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  // OCR 查价快捷键的捕获：点按钮 -> 按下想用的组合键（记 Ctrl/Alt/Shift/Super + 主键）。
  wireAccelCapture('#set-ocr-capture', '#set-ocr-hotkey');
  // 小地图开关快捷键（默认 F6）
  wireAccelCapture('#set-mini-hotkey-capture', '#set-mini-hotkey');
  wireAccelCapture('#set-route-toggle-capture', '#set-route-toggle');
  wireAccelCapture('#set-route-complete-capture', '#set-route-complete');
  wireAccelCapture('#set-route-inspect-capture', '#set-route-inspect');
  wireAccelCapture('#set-route-inactive-capture', '#set-route-inactive');
  wireAccelCapture('#set-route-exit-only-capture', '#set-route-exit-only');
  settingsDialog.addEventListener('close', () => api.finishGuidePreview(null));
  for (const name of ['radar', 'map']) {
    const button = $('#edit-' + name + '-guide');
    button.onclick = async () => {
      button.disabled = true;
      try {
        const cfg = await api.getConfig();
        const patch = name === 'radar' ? await api.previewRadar() : await editMapGuide(cfg, settingsDialog, state.guidePresetB);
        if (!patch || !settingsDialog.open) return;
        await api.setConfig(patch);
        Object.assign(state.cfg, patch);
        applyPatchToViews(patch);
        for (const { path, sel } of LIVE_FIELDS) if (Object.hasOwn(patch, path)) $(sel).value = patch[path];
        syncRangeVals();
        settingsDialog.refreshPreview?.();
        paintGuideKeys(await api.getConfig());
      } catch (error) {
        $('#settings-reset-status').textContent = '预览未保存 · ' + error.message;
      } finally { button.disabled = false; }
    };
  }
  wireAccelCapture('#set-guide-toggle-capture', '#set-guide-toggle');
  wireAccelCapture('#set-guide-preset-capture', '#set-guide-preset');
  api.onRouteCommand(routeCommand);
  api.onQuestNotice?.(applyQuestNotice);
  // 大地图快捷键（用户 2026-11-23）：同一套捕获，但下发走 bigmap:set-hotkey（要顺带重注册）
  wireAccelCapture('#set-bigmap-hotkey-capture', '#set-bigmap-hotkey', (accel) => api.bigmapSetHotkey(accel));
  // 雷达大小：两个键一起下发，主进程统一重注册
  const pushSizeKeys = () => {
    return api.miniSetSizeHotkeys({
      up: $('#set-mini-size-up')?.value || 'numadd',
      down: $('#set-mini-size-down')?.value || 'numsub',
    });
  };
  wireAccelCapture('#set-mini-size-up-capture', '#set-mini-size-up', pushSizeKeys);
  wireAccelCapture('#set-mini-size-down-capture', '#set-mini-size-down', pushSizeKeys);
  // 点地图上的队友标记：同图就跳到他那儿，别的图先切过去（他在地图上的位置由截图决定，可能有点旧）
  view.onPeerClick = (peer) => {
    const m = (peer.pos && peer.pos.map) || peer.map;
    if (m && state.detail && m !== state.detail.id) {
      api.selectMap({ id: m });
      return;
    }
    if (peer.pos) focusWorld(peer.pos.x, peer.pos.z);
  };
  // 软件缩放倍率（用户 2026-11-26）：顶栏控件，不走设置页的 LIVE_FIELDS
  const uiScaleSel = $('#set-ui-scale');
  if (uiScaleSel) {
    uiScaleSel.addEventListener('change', () => {
      const v = Math.max(0.8, Math.min(1.5, Number(uiScaleSel.value) || 1));
      state.cfg = mergeSettings(state.cfg, { uiScale: v });
      api.setConfig({ uiScale: v }).catch(() => {});   // 主进程 setZoomFactor，立即生效
    });
  }
  bindMascots();
  if (!BIGMAP) bindFieldGallery($('#field-gallery'),api);
  $('#about-ok').addEventListener('click', () => $('#about-dialog').close());
  $('#about-close').addEventListener('click', () => $('#about-dialog').close());
  $('#btn-about').addEventListener('click', openAbout);
  $('#btn-sungym').addEventListener('click', () => api.openExternal('https://github.com/SunLRikka/SunGym/releases/latest'));
  // 沙箱兜底提示条的「知道了」：只隐藏，不改计数（计数只在首次显示时加，见 maybeShowSandboxBanner）
  const odClose = document.getElementById('ocr-disabled-close');
  if (odClose) odClose.addEventListener('click', () => document.getElementById('ocr-disabled-banner').classList.add('hidden'));
  const sbClose = document.getElementById('sandbox-banner-close');
  if (sbClose) sbClose.addEventListener('click', () => document.getElementById('sandbox-banner').classList.add('hidden'));
  // 沙箱问题未解决横幅（用户 2026-12-01）：可关闭；「打开诊断」直接调起诊断目录，
  // 让用户把最新那个文件夹发过来 —— 比让他在 ProgramData 里翻 PID 文件现实得多。
  const stClose = document.getElementById('sandbox-trouble-close');
  if (stClose) stClose.addEventListener('click', () => document.getElementById('sandbox-trouble-banner').classList.add('hidden'));
  const stDiag = document.getElementById('sb-trouble-diag');
  if (stDiag) {
    stDiag.addEventListener('click', async () => {
      try {
        if (api && typeof api.openDiagnostics === 'function') await api.openDiagnostics();
      } catch {}
    });
  }
  // 原窗口留在模态栈下方，查完说明回到原来的控件和草稿。
  $('#settings-about').addEventListener('click', () => {
    openAbout();
    $('#about-dialog').scrollTop = 0;
  });
  // 版本操作不提交 dialog 表单。网络或 IPC 失败时保留当前页，允许重试。
  $('#upd-check').addEventListener('click', () => queryVersions(false));
  $('#upd-rollback').addEventListener('click', () => queryVersions(true));
  $('#upd-cancel')?.addEventListener('click', () => api.cancelUpdate());
  $('#upd-download')?.addEventListener('click', onUpdateDownloadClick);
  $('#about-sponsor').addEventListener('click', () => api.openSponsor());
  $('#upd-page')?.addEventListener('click', () => { api.openUpdatePage().catch(() => {}); });
  if (typeof api.onUpdateState === 'function') {
    api.onUpdateState((u) => {
      state.update = u;
      const dlg = $('#about-dialog');
      if (dlg && dlg.open) renderUpdateState(u);
    });
  }
  const feedbackStatus = $('#about-feedback-status');
  function showFeedbackStatus(message) {
    feedbackStatus.hidden = !message;
    feedbackStatus.textContent = message || '';
  }
  $('#about-export-log').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    showFeedbackStatus('');
    try {
      const result = await api.exportFeedbackLog();
      showFeedbackStatus(result.ok ? '日志已导出，可在 GitHub Issue 中附上。' : result.error);
    } catch {
      showFeedbackStatus('无法导出运行日志。');
    } finally {
      button.disabled = false;
    }
  });
  $('#about-open-shots').addEventListener('click', async () => {
    showFeedbackStatus('');
    try {
      const result = await api.openPath(state.cfg.screenshotsPath);
      showFeedbackStatus(result?.error ? '截图文件夹无法打开，请在设置中检查截图目录。' : '');
    } catch {
      showFeedbackStatus('无法打开截图文件夹。');
    }
  });
  $('#about-open-failed-shots').addEventListener('click', async () => {
    showFeedbackStatus('');
    try {
      const result = await api.openFailedScreenshots();
      showFeedbackStatus(result.error);
    } catch {
      showFeedbackStatus('无法打开识别失败截图。');
    }
  });
  $('#about-new-issue').addEventListener('click', () => {
    const url = new URL(`${$('#about-issues').href}/new`);
    const version = $('#about-ver').textContent;
    const sections = [
      '## 问题描述',
      '## 复现步骤',
      '## 实际与预期结果',
      `## 运行环境\n\n- SunMap ${version}\n- 游戏模式和地图`,
      '## 附件\n\n请拖入运行日志和相关截图，并注明问题发生时间。',
    ];
    url.searchParams.set('body', sections.join('\n\n\n'));
    api.openExternal(url.href);
  });
  // 关于页里的外部链接（项目地址与反馈 / tarkov.dev / 中文 Wiki）：一律交给系统浏览器，渲染层不做任何跳转
  $('#set-ime-install').addEventListener('click', () => refreshImeGuard(true));
  $('#set-ime-local').addEventListener('click', () => refreshImeGuard('local'));
  for (const a of document.querySelectorAll('#about-dialog a[href^="http"], #ime-source')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      api.openExternal(e.currentTarget.href);
    });
  }

  // 操作指引放在按钮上，地图只显示一处测距读数。
  $('#ruler-mode').addEventListener('change', e => {
    const rulerMode = e.target.value;
    state.cfg.rulerMode = rulerMode;
    syncMapTools();
    if (view.measureMode) view.setMeasureMode(true);
    api.setConfig({ rulerMode }).catch(() => {});
  });
  syncMapTools();
  view.onMeasureModeChange = on => $('#btn-measure').classList.toggle('active', on);
  view.onRightDraw = () => $('#btn-draw').click();
  view.onMissingPlayer = () => storyToast('请先在当前地图截图定位，再从我的位置测距');
  onToggle('#btn-measure', () => view.setMeasureMode(!view.measureMode));
  // 标记点击 -> 信息卡片
  view.onMarkerClick = (m) => {
    if (view.onCalloutPoint) return;
    if (m.callout) return calloutUI.edit(m.callout);
    if (!m.group.startsWith('extract_')) view.revealSwitch(null);
    showInfoCard(m);
  };
  $('#btn-route').addEventListener('click', toggleTaskRoute);
  const modeSelect=$('#route-mode');
  modeSelect.replaceChildren(...Array.from($('#set-route-mode').options,o=>o.cloneNode(true)));
  modeSelect.value=routeMode(state.cfg.routeDisplayMode);
  modeSelect.onchange=()=>{
    $('#set-route-mode').value=modeSelect.value;
    applyControlNow('#set-route-mode');
  };
  view.renderEntrancePicker=bindEntrancePicker(view,$('#route-entrance'),$('#route-entrance-clear'),
    ()=>nextRouteStop,()=>renderTaskRoute(),storyToast);
  $('#route-leader').onchange = e => {
    const [op, id] = e.target.value.split(':');
    e.target.selectedIndex = 0;
    if (op === 'transfer') api.roomRoute('transfer', id);
    if (['request','cancel','decline'].includes(op)) api.roomRoute(op, id);
    if (op === 'follow') id === 'on' ? api.roomRoute('follow', true) : startPersonalRoute();
  };
  $('#route-next').onchange = e => {
    if (!routeActive || state.leaderRoute) return;
    routeNextKey = e.target.value;
    renderTaskRoute();
  };
  $('#quest-focus-route').addEventListener('click', () => {
    if (!state.detail || view.drawMode) return;
    directMarker = null;
    $('#route-exit-only').checked = false;
    startTaskRoute();
  });
  $('#route-clear').addEventListener('click', () => state.leaderRoute ? startPersonalRoute() : clearTaskRoute());
  $('#raid-role').onchange = event => chooseRaidRole(event.target.value || null);
  async function chooseRaidRole(role, auto) {
    const ok = await api.setRaidRole(role, state.questEpoch, auto).catch(() => false);
    if (!ok) {
      $('#raid-role').value = lastMainState?.raidRole || '';
      showQuestNotice('战局已改变，请重新选择本局身份');
    }
  }
  $('#reset-raid-extracts').addEventListener('click', () => api.resetRaidExtracts().catch(() => {}));
  $('#route-inspect').addEventListener('click', () => handleRouteStop(nextRouteStop, 'inspect'));
  $('#route-skip').addEventListener('click', () => handleRouteStop(nextRouteStop, 'skip'));
  $('#route-skip-task').addEventListener('click', () => handleRouteStop(nextRouteStop, 'task'));
  $('#route-complete').addEventListener('click', () => void completeRouteObjective(nextRouteStop));
  $('#route-inactive').addEventListener('click', () => {
    if (nextRouteStop?.peerOnly) void routeCommand('inactive');
  });
  $('#route-fold').addEventListener('click', event => {
    const collapsed = $('#route-summary').classList.toggle('folded');
    event.currentTarget.setAttribute('aria-expanded', String(!collapsed));
    event.currentTarget.textContent = collapsed ? '展开' : '折叠';
  });
  $('#route-reset-stops').addEventListener('click', () => {
    routeStopDecisions.clear();
    skippedRouteTasks.clear();
    if (quest.peerSkipped.size) {
      quest.peerSkipped.clear();
      refreshPeerSkips();
    } else renderTaskRoute(true);
  });
  nearbySpawnCard = createNearbySpawnCard($('#nearby-spawn-card'), {
    openImage: openReferenceImage,
    onPoint: key => {
      if (radarGuide.selectPoint(key)) publishRadarGuide();
    },
    onInspect: point => handleRouteStop(point, 'inspect'),
    onSkip: point => handleRouteStop(point, 'skip'),
    onSkipTask: point => handleRouteStop(point, 'task'),
    onSnooze() {
      clearTimeout(nearbyTimer);
      nearbyTimer = setTimeout(() => { nearbyTimer = null; renderTaskRoute(); }, 60000);
      renderTaskRoute();
    },
    onDisable() {
      state.cfg.nearbyReminders = false;
      api.setConfig({ nearbyReminders: false });
      renderTaskRoute();
    },
  });
  // 大地图有焦点时系统快捷键已注销，翻图直接交给当前可见的攻略卡。
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
        event.isComposing || isEditableKeyEvent(event) || state.guideHidden || $('dialog[open]')) return;
    const step = event.code === 'Minus' ? -1 : event.code === 'Equal' ? 1 : 0;
    if (!step || state.cfg?.gameScreenshotKey === event.code) return;
    const taken = Object.entries(state.cfg || {}).some(([name,value]) =>
      name.endsWith('Hotkey') && value === (step === 1 ? '=' : '-') && state.cfg.hotkeyEnabled?.[name] !== false);
    if (taken) return;
    const guide = state.miniEnabled && radarGuide.preview(state.questEpoch);
    if (guide?.count > 1) {
      event.preventDefault();
      void routeCommand(step === 1 ? 'guide-next' : 'guide-prev', guide.spawnKey);
    } else if ($('#nearby-spawn-card').getClientRects().length && !$('.nearby-spawn-next').disabled) {
      event.preventDefault();
      nearbySpawnCard.cycle(step);
    }
  });
  nearbySpawnCard.setLayout = bindNearbyLayout($('#nearby-spawn-card'));
  nearbySpawnCard.setLayout(globalThis.guidePreset(state.cfg, state.guidePresetB));
  $('#route-faction').value = state.cfg.routeFaction === 'scav' ? 'scav' : 'pmc';
  $('#route-faction').addEventListener('change', event => {
    state.cfg.routeFaction = event.target.value;
    api.setConfig({ routeFaction: state.cfg.routeFaction }).catch(() => {});
    $('#route-end').value = 'auto';
    routeEnd = undefined;
    renderTaskRoute(true);
    if (view.player) updateTravelStatus(lastMainState || {});
  });
  $('#route-exit-only').addEventListener('change', event => {
    if (event.target.checked && routeEnd === null) routeEnd = undefined;
    renderTaskRoute(true);
  });
  $('#route-end').addEventListener('change', event => {
    if (event.target.value === 'none') $('#route-exit-only').checked = false;
    const id = event.target.value;
    selectRouteEnd(id === 'none' ? null : routeOptions.find(p => p.exitKey === id));
  });
  // 点地图上的任务区域中心点/刷新点 -> 任务详情卡
  view.onQuestClick = (item, zone) => showQuestCard(item, zone);
  view.onStoryClick = pin => openStoryStage(pin.storyId, pin.objId);
  bindShotViewer();
  initQuests();
  initStories();
  prestigePanel.setRecords(state.cfg.prestigeByMode);
  initAnnos();
  view.onQuestFocusChange = point => {
    const previewChanged = !!view.questPreview || !!selectedQuestTarget?.preview;
    if (!point) clearQuestLocation(false);
    if (previewChanged) renderLegend();
  };
  $('#quest-focus-clear')?.addEventListener('click', () => clearQuestLocation());
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !e.defaultPrevented && !isEditableKeyEvent(e) && !view.drawMode && (selectedQuestTarget || pendingQuestTarget)) {
      clearQuestLocation();
      e.preventDefault();
    }
  });

  view.setPlayerMarkerPreferences(state.cfg);
  // 应用初始配置到视图
  syncMascots();
  view.setMapPreferences(activeMapPreferences());
  view.setMarkerToggles(state.cfg.markerToggles);
  view.setFreeDoorNames(state.cfg.freeDoorNames);
  view.setLabelToggles(state.cfg.labelToggles); // 图例大类里"关掉文字"的（只留图标）
  view.setOffFloorStyle(offFloorOf(state.cfg));
  syncOffFloorControls();
  // 定位自动居中：**永久开着**（用户 2026-11-15 把顶栏那颗按钮和设置里的开关都删了）。
  // 拖动地图仍然只是"临时往旁边看一眼"，下一次定位会把跟随接回来（见 applyMainState）。
  view.setViewMode({ follow: true });
  // 地图方向永久正北：**不看配置**（老存档里可能有 rotateWithHeading: true）。
  // 按钮恒亮且 disabled，任何路径都别把 rotate 传成 true。
  $('#btn-rotate')?.classList.add('active');   // 这个按钮在部分布局里已经没有了，别让 init 崩
  view.setViewMode({ rotate: false });
  view.setMarkerScale(state.cfg.markerScale || 1);
  view.setMarkerGroupScales(state.cfg.markerGroupScales || null);   // 图例里单独调的倍率
  view.setMarkerSizeLimits(state.cfg.markerMinSize, state.cfg.markerMaxSize);
  view.setLabelScale(state.cfg.labelScale || 1);
  view.setMarkerLabelScale(state.cfg.markerLabelScale || 1);
  applyAutoZoom(state.cfg.autoZoom !== false);

  // 视口变化 -> 同步小地图
  view.onViewChange = (viewport) => api.syncViewport(viewport);
  view.onPlayerSettled = onPlayerSettled;
  // 拖右下角改窗口大小：底图 viewBox 与覆盖层里的屏幕坐标都要按新尺寸重算，
  // 否则地图背景会被拉伸、而标记/侧栏位置不动 —— 看着就是"图例和地图背景错位"。
  // （MapView 内部还挂了一个 ResizeObserver 兜住非 window 的尺寸变化，两条路都走同一个 rAF 合并）
  window.addEventListener('resize', () => view.handleResize());

  // 主进程状态推送
  $('#raid-stall-dismiss').onclick = () => $('#raid-stall-banner').classList.add('hidden');
  api.onState((s) => applyMainState(s));
  // 订阅先于取快照，避免窗口加载期间遗漏读取；已收到推送时使用较新的诊断。
  let gotQuestLogDiagnostic = false;
  api.onQuestLogDiagnostic((snapshot) => {
    gotQuestLogDiagnostic = true;
    state.questLogDiagnostic = snapshot;
    paintLogState();
  });
  api.getQuestLogDiagnostic().then((snapshot) => {
    if (!gotQuestLogDiagnostic) {
      state.questLogDiagnostic = snapshot;
      paintLogState();
    }
  }).catch(() => {});
  // 资料库「在地图上查看」：{mapId, x, z}。切图是异步的（要加载图块/详情），
  // 所以这里只记下目标，等 applyMainState 把那张图装好之后再聚焦。
  api.onMapFocus((f) => {
    if (!f || !f.mapId) return;
    pendingFocus = { mapId: f.mapId, x: Number(f.x), z: Number(f.z), key: f.key, loot: f.loot, y:f.y, reviewPoint:f.reviewPoint, legend:f.legend, doorId:f.doorId, taskId:f.taskId, part:f.part };
    activeLibraryFocus = pendingFocus;
    // 主进程在发这条之前已经广播过新地图了，这里**不要**再 selectMap：
    // 多一次广播就多一次 applyMainState，重复 setMap 会把刚聚焦好的视野重置掉。
    // 只有当前图已经是目标图时才立刻聚焦，否则等状态推送把图装好（applyMainState 1b）。
    if (state.detail && state.detail.id === f.mapId) applyPendingFocus();
  });
  api.onLibraryMapDetail(target => openLibraryMapDetail(target).catch(error => console.error('资料库定位失败', error)));
  api.onPricesUpdated(() => {
    priceCatalog = null;
    loadOperationItems();
    questInventory.refresh();
    invalidateCarryHints();
  });
  const stopDollSync = api.onQuestInventoryChanged(message => {
    if (message?.mode) inventoryChanges[message.mode] = (inventoryChanges[message.mode] || 0) + 1;
    if (message?.mode === quest.progressMode) scheduleDollTracking();
  });
  window.addEventListener('unload', stopDollSync, { once: true });
  await applyMainState(state.applyState);
}

function setLegendCompact(on) {
  if (!!view.legendCompact === on) return;
  view.setLegendCompact(on);
  const button = $('#legend-compact');
  button.setAttribute('aria-pressed',String(on));
  button.textContent = on ? '恢复' : '精简';
  button.title = on ? '恢复精简前的图例显示' : '临时只看任务、队友、标注、撤离、拉闸和危险区，保留原有勾选';
}

function setAllToggles(on) {
  setLegendCompact(false);
  if (view.lootFocus) view.setLootFocus(null);
  const toggles = {};
  for (const key of Object.keys(MARKER_GROUPS)) toggles[key] = on;
  // 也要覆盖"别的图上出现过、当前图例里没有"的组（例如 reserve 的银行保险箱）：否则全关之后切到那张图，这些组仍然是开着的。
  for (const key of Object.keys(view.markerToggles || {})) toggles[key] = on;
  for (const gid of [...PASS_GROUPS, ...view.allGroupIds()]) toggles[gid] = on;
  api.setConfig({ markerToggles: toggles });
  if (on) view.setKeyFilter(null);
  view.setMarkerToggles(toggles);
  renderLegend();
}

// ---------------------------------------------------------------------------
// 图例面板：按大类分组，每组一个"批量显示/隐藏"的组开关（三态：全开/部分/全关）
// 组头左侧的小三角可折叠该组（面板很长时很方便），折叠状态在重绘后保持
// ---------------------------------------------------------------------------
const collapsedLegendGroups = new Set();
const questLegendFolds = questFolds(window.localStorage);
if (questLegendFolds.isClosed(null,'g-quest')) collapsedLegendGroups.add('g-quest');

/**
 * 图例里「→」轮流定位的游标：图例项 id -> 下一次该去第几个标记。
 *
 * 放在模块级而不是每次 renderLegend 重建：图例会因为勾选/切图重画，
 * 重画后从第 0 个重新开始会让人"刚看到第 3 个，一勾别的又跳回最近那个"。
 */
const legendCursor = new Map();
let refreshLegendNavigation;

/** 图例单类倍率的档位（用户 2026-11-15 追加 0.5x；上限 4x） */
const SCALE_STEPS = [0.5, 1, 2, 3, 4];

/**
 * 打开某个标记的信息卡（图例「→」定位过去之后要顺手弹出来）。
 *
 * 普通标记走 showInfoCard；任务区域 / 刷新点走 showQuestCard（那张卡要 item + zone）。
 * 分成两条是因为任务点不是普通 marker（它单独画在 questLayer 里）。
 */
function openMarkerCard(m) {
  if (!m) return;
  if (m.questItem && m.questZone) showQuestCard(m.questItem, m.questZone);
  else showInfoCard(m);
}

let dollAuto = false;
let dollTarget = null;
let dollRequest = 0;
let dollTimer;
let dollStatus = '';

function showDollSelection(categories, reveal = false) {
  view.setDollCategories(categories);
  if (reveal) {
    const markerToggles = { wikiDoll: true };
    view.setMarkerToggles(markerToggles);
    api.setConfig({ markerToggles }).catch(() => {});
    collapsedLegendGroups.delete('g-wiki-doll');
    setLegendOpen(true);
  }
  renderLegend();
  if (reveal) $('#legend-body .legend-doll-category')?.scrollIntoView({ block: 'nearest' });
}

function selectDolls(categories, reveal = true) {
  ++dollRequest;
  dollAuto = false;
  dollTarget = null;
  dollStatus = '';
  showDollSelection(categories, reveal);
}

// 同步任务层可能在同一帧连发多次。手动选择与切换模式都会使旧请求失效。
function scheduleDollTracking() {
  if (!dollAuto) return;
  clearTimeout(dollTimer);
  dollTimer = setTimeout(refreshDollTracking, 120);
}

async function refreshDollTracking(reveal = false) {
  clearTimeout(dollTimer);
  if (!dollAuto) return;
  const request = ++dollRequest;
  const mode = normMode(quest.progressMode || state.gameMode);
  const current = () => request === dollRequest && mode === normMode(quest.progressMode || state.gameMode);
  let task;
  try {
    const dump = await ensureQuestData();
    if (!current()) return;
    if (dollTarget?.mode !== mode) dollTarget = null;
    task = dollTask(dump.tasks, dollTarget?.id, quest.checked, questLine.done);
    if (!task) throw new Error('任务未载入');
    if (questLine.ignored.has(task.id)) {
      dollStatus = '已标为不想做，暂不显示刷点';
      showDollSelection(new Set(), reveal);
      return;
    }
    const result = await api.questInventoryQuest({ mode, questId: task.id });
    if (!current()) return;
    if (result?.questId !== task.id || result.mode !== mode || !result.items?.length) throw new Error('库存未载入');
    const needed = missingDolls(task, result.items, quest.completedObjectives, questLine.done);
    dollStatus = needed.size ? `还缺 ${needed.size} 类玩偶` : '已凑齐，暂不显示刷点';
    showDollSelection(needed, reveal);
  } catch {
    if (!current()) return;
    dollStatus = '库存读取失败，仅按上交进度筛选';
    showDollSelection(task ? missingDolls(task, [], quest.completedObjectives, questLine.done) : null, reveal);
  }
}

function trackDolls(task) {
  dollAuto = true;
  dollTarget = task ? { id: task.id, mode: normMode(quest.progressMode || state.gameMode) } : null;
  refreshDollTracking(true);
}

function jumpToSpawn(marker) {
  if (view.legendCompact) setLegendCompact(false);
  const floor = view.markerFloorSelection(marker);
  if (floor) { pickFloor(floor); syncFloorPicker(); }
  focusWorld(marker.x, marker.z);
  openMarkerCard(marker);
}

function dollPicker() {
  const picker = document.createElement('div');
  picker.className = 'legend-doll-category';
  const choice = (name, checked, change) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.addEventListener('change', () => change(input.checked));
    label.append(input, name);
    picker.append(label);
    return label;
  };
  choice('只看「新起点」还缺的', dollAuto, on => on ? trackDolls() : selectDolls(null));
  if (dollStatus) {
    const status = document.createElement('small');
    status.textContent = dollStatus;
    picker.append(status);
  }
  for (const { category, points } of dollChoices(view.markersOfGroup('wikiDoll', true))) {
    const checked = view.dollCategories?.has(category) ?? true;
    const row = choice(category, checked, on => {
      const selected = new Set(view.dollCategories || DOLL_CATEGORIES);
      if (on) selected.add(category); else selected.delete(category);
      selectDolls(selected.size === DOLL_CATEGORIES.length ? null : selected);
    });
    const count = document.createElement('span');
    count.className = 'legend-count';
    count.textContent = points.length;
    const jump = spawnJump(category, points, jumpToSpawn);
    jump.disabled = dollAuto && !checked;
    row.append(count, jump);
  }
  return picker;
}

function pinControl(item) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'legend-pin';
  const labels = ['普通', '强显，不参与避让', '优先，其他标记让位'];
  function paint() {
    const mode = markerPin(view.markerPins, item.id);
    button.disabled = item.id === 'wikiKey' && searchKeys.size > 0;
    button.dataset.pin = String(mode);
    button.innerHTML = '<svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2h10l-2 2v5l3 3v1H4v-1l3-3V4zM10 13v6"/></svg>';
    button.setAttribute('aria-pressed', String(mode !== 0));
    button.title = `${item.label} · ${labels[mode]}，点击切换为${labels[(mode + 1) % 3]}`;
    button.setAttribute('aria-label', button.title);
  }
  button.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const markerPins = { ...state.cfg.markerPins };
    const next = (markerPin(markerPins, item.id) + 1) % 3;
    const ids = item.id === 'label' && !isInterchangeMap() ? ['label', 'labelUpper'] : [item.id];
    for (const id of ids) {
      if (next) markerPins[id] = next;
      else delete markerPins[id];
    }
    state.cfg.markerPins = markerPins;
    view.setMapPreferences(activeMapPreferences());
    api.setConfig({ markerPins }).catch(() => {});
    paint();
  });
  paint();
  return button;
}

// 切图先画图例再应用定位，只刷新两个计数，避免每次截图都重建整栏。
function updatePositionCounts() {
  for (const [id, count] of [['player', view.player ? 1 : 0], ['trail', view.trail?.length || 0]]) {
    const counter = $('#legend-body input[data-group="' + id + '"]')?.closest('.legend-item')?.querySelector('.legend-count');
    if (counter && counter.textContent !== String(count)) counter.textContent = String(count);
  }
}

let onlyMyTeam = false;
function syncTeamVisibility(room) {
  if (room?.status !== 'reconnecting' && !room?.caps?.includes('room-team')) onlyMyTeam=false;
  view.setHiddenMembers(otherTeamIds(room,onlyMyTeam));
}

function renderLegend() {
  const body = $('#legend-body');
  const keyMenuOpen = body.querySelector('.key-menu')?.open === true;
  const lockMenus = {lock:body.querySelector('.lock-menu:not(.free-door-menu):not(.switch-menu)')?.open === true,
    switch:body.querySelector('.switch-menu')?.open === true,
    freeDoor:body.querySelector('.free-door-menu')?.open === true};
  // 室内地名那一行只在立交桥露出来（用户只要那张图的开关）；其余图保持原样 —— 一行「地名」。
  // 数据侧照样按高度分了两组（工厂/实验室的楼上房间名也在 labelUpper 里），只是不给单独一行。
  const legend = (view.getLegend ? view.getLegend() : [])
    .map((g) => (g.id === 'g-label' && !isInterchangeMap()
      ? { ...g, items: (g.items || []).filter((it) => it.id !== 'labelUpper') }
      : g))
    .filter((g) => (g.items || []).length > 0);
  const setScales = scales => {
    state.cfg.markerGroupScales = scales;
    view.setMarkerGroupScales(scales);
    api.setConfig({ markerGroupScales: scales }).catch(() => {});
    renderLegend();
  };
  const batchButton = (btn, items) => {
    const keys = items.filter(it => it.id !== 'player' && !it.id.startsWith('peer:pos:'));
    btn.hidden = !keys.length;
    const factors = new Set(keys.map(it => view.markerGroupScale(it.id)));
    const factor = factors.size === 1 ? [...factors][0] : null;
    btn.textContent = factor == null ? '混合' : factor + 'x';
    btn.classList.toggle('on', factor !== 1);
    const next = factor == null ? 2 : SCALE_STEPS[(SCALE_STEPS.indexOf(factor)+1)%SCALE_STEPS.length];
    btn.title = '批量调整图标至 ' + next + 'x，玩家和队友位置独立设置';
    btn.onclick = () => setScales(batchScales(state.cfg.markerGroupScales,keys,next));
  };
  const all = legend.flatMap(g => g.items);
  batchButton($('#legend-scale-all'),all);
  $('#legend-scale-reset').onclick = () => setScales({});
  refreshLegendNavigation?.(legend);
  body.innerHTML = '';
  // 一次性插入：原来每个 section 都 appendChild 到 body，二三十个组就是二三十次
  // DOM 变更（每次都可能让浏览器重算布局）。攒进 fragment 最后插一次。
  const legendFrag = document.createDocumentFragment();
  const { groups } = teamLayers(legend,state.room,onlyMyTeam);
  for (const group of groups) {
    const sec = document.createElement('div');
    sec.className = 'legend-section';
    sec.dataset.legendId=group.id;

    // 组头一行两个开关：左边的勾选框 = "这一大类还画不画"，右边的 "Aa" = "这一类画不画文字"。
    // 两者必须互不影响，所以外层不能再是 <label>（嵌套 label 里点内层勾选框会连带触发外层），
    // 改成 div，把"左边那一坨"包成自己的 label。
    const head = document.createElement('div');
    head.className = 'legend-group';
    head.innerHTML = `
      <label class="legend-group-main">
        <span class="legend-caret"></span>
        <input type="checkbox" class="legend-group-box" />
        <span class="legend-group-name"></span>
        <span class="legend-count"></span>
      </label>
      <label class="legend-text-toggle">
        <input type="checkbox" class="legend-text-box" />
        <span class="legend-text-glyph">Aa</span>
      </label>`;
    head.querySelector('.legend-group-name').textContent = group.label;
    const batch = document.createElement('button');
    batch.type = 'button';
    batch.className = 'legend-zoom';
    batchButton(batch,group.items);
    head.appendChild(batch);
    const box = head.querySelector('.legend-group-box');
    const caret = head.querySelector('.legend-caret');
    const countEl = head.querySelector('.legend-count');
    const textBox = head.querySelector('.legend-text-box');
    const textWrap = head.querySelector('.legend-text-toggle');
    box.title = `${group.label}：显示 / 隐藏这一大类的标记`;
    // "Aa"：只有真的会写字的大类才给可点的勾选框（其余给一句说明，别让用户点了没反应）。
    // 地名本身就是文字，关掉它等于整类隐藏 —— 用左边那个勾选框更直白。
    const canHideText = group.text === true;
    textBox.checked = canHideText ? (view.labelToggles || {})[group.id] !== false : true;
    textBox.disabled = !canHideText;
    textWrap.classList.toggle('off', !canHideText);
    textWrap.title = canHideText
      ? `在地图与雷达上显示 / 隐藏「${group.label}」的文字（关掉只留图标）`
      : (['g-label', 'g-room-label'].includes(group.id)
        ? `「${group.label}」本身就是文字，取消左边的勾选即可整类隐藏`
        : '这一类在地图上只有图标 / 图形，没有文字');
    textBox.addEventListener('change', () => {
      const patch = {};
      patch[group.id] = textBox.checked;
      if (group.teams) patch['g-room-pos']=textBox.checked;
      if (group.id === 'g-access') Object.assign(patch, lockBatch(view.labelToggles, textBox.checked));
      state.cfg = mergeSettings(state.cfg, { labelToggles: patch });
      view.setLabelToggles(patch);                 // 主地图立刻生效
      api.setConfig({ labelToggles: patch }).catch(() => {}); // 落盘 + 广播给雷达
      if (locks.size) syncHead();
    });
    const isCollapsed = () => collapsedLegendGroups.has(group.id);
    const paintCaret = () => { caret.textContent = isCollapsed() ? '▶' : '▼'; };
    caret.title = '折叠 / 展开本组';
    caret.addEventListener('click', (e) => {
      e.preventDefault(); // 阻止 label 把点击转成勾选框
      e.stopPropagation();
      if (isCollapsed()) collapsedLegendGroups.delete(group.id);
      else collapsedLegendGroups.add(group.id);
      if (group.id === 'g-quest') questLegendFolds.toggle(null,group.id);
      sec.classList.toggle('collapsed', isCollapsed());
      paintCaret();
    });
    const locks = new Map();
    const syncHead = () => {
      const states = new Map();
      for (const [id,menu] of locks) states.set(id,menu.sync(sec.querySelector('[data-group="'+id+'"]')));
      if (states.size) {
        let labels = 0, total = 0;
        for (const state of states.values()) { labels += state.text; total += state.total; }
        textBox.checked = labels === total;
        textBox.indeterminate = labels > 0 && !textBox.checked;
      }
      const on = group.items.filter(it => states.get(it.id)?.visible ?? view.groupVisible(it.id)).length;
      box.checked = on === group.items.length && ![...states.values()].some(s=>s.partial);
      box.indeterminate = on > 0 && !box.checked;
      countEl.textContent = `${on}/${group.items.length}`;
      sec.classList.toggle('all-off', on === 0);
    };
    syncHead();
    paintCaret();
    sec.classList.toggle('collapsed', isCollapsed());
    box.addEventListener('change', () => {
      const toggles = {};
      for (const it of group.items) toggles[it.id] = box.checked;
      // 「地名」这个头管两批：户外地名 + 室内地名。非立交桥的图上室内那行不显示，
      // 但它照样得跟着这个头走 —— 否则会出现"勾了地名却还剩一批关不掉的字"。
      if (group.id === 'g-label') toggles.labelUpper = box.checked;
      if (group.id === 'g-wiki-key') view.setKeyFilter(null);
      if (group.id === 'g-access') Object.assign(toggles, lockBatch(view.markerToggles, box.checked));
      if (group.id === 'g-loot' && view.lootFocus) view.setLootFocus(null);
      api.setConfig({ markerToggles: toggles });
      view.setMarkerToggles(toggles);
      renderLegend();
    });
    sec.appendChild(head);

    const itemsWrap = document.createElement('div');
    itemsWrap.className = 'legend-items';
    const questParents = group.teams ? playerRows(itemsWrap,group.teams,questLegendFolds,state.room,onlyMyTeam,()=>{
      onlyMyTeam=!onlyMyTeam;
      syncTeamVisibility(state.room);
      renderLegend();
    }) : null;
    const passParents = group.id === 'g-pass' ? passRowParents(itemsWrap,group.items,questLegendFolds) : null;
    for (const it of group.items) {
      const row = document.createElement('label');
      row.className = 'legend-item';
      if (it.parentBoss) row.dataset.bossParent = it.parentBoss;
      if (view.lootFocus?.group === it.id) row.classList.add('loot-highlight');
      if (it.id === 'cultist' || it.id === 'boss' || it.id.startsWith('boss:')) {
        const shown = state.cfg.bossAreas?.[it.id] === true;
        row.title = shown ? '右键仅显示图钉' : '右键显示参考范围';
        row.addEventListener('contextmenu', event => {
          event.preventDefault();
          event.stopPropagation();
          const bossAreas = { ...state.cfg.bossAreas, [it.id]: !shown };
          state.cfg.bossAreas = bossAreas;
          view.setMapPreferences(activeMapPreferences());
          api.setConfig({ bossAreas });
          renderLegend();
        });
      }
      const checked = view.groupVisible(it.id);
      // 图例图标 = 该组在地图上实际会出现的图标（最多 3 个），这样"地图上看到的图标图例里一定有"
      const iconList = (it.icons && it.icons.length ? it.icons : it.icon ? [it.icon] : []).slice(0, 3);
      const iconHtml = it.swatch
        ? legendSwatch(it.swatch, it.color, it.initial)
        : iconList.length
          ? `<span class="legend-icons">${iconList.map((f) => `<img class="legend-icon" src="app://data/icons/${f}" alt="">`).join('')}</span>`
          : ['label', 'labelUpper', 'roomLabel', 'callout'].includes(it.id)
            ? '<span class="legend-glyph" title="地图文字标记">Aa</span>'
            : `<span class="legend-dot" style="background:${it.color}"></span>`;
      // 队友昵称是**网络来的字符串**，一律转义再进 innerHTML（不然能被注入 HTML）
      const safeLabel = escapeHtml(questParents || it.passFamily ? it.subtitle : it.label);
      const owner = it.parentBoss ? escapeHtml(it.owner) + ' · ' : '';
      const whenHtml = it.when ? ` <span class="legend-when">· ${escapeHtml(it.when)}</span>` : '';
      row.innerHTML = `
        <input type="checkbox" ${checked ? 'checked' : ''} data-group="${escapeHtml(it.id)}">
        ${iconHtml}
        <span class="legend-name" title="${owner}${safeLabel}">${safeLabel}${whenHtml}</span>
        <span class="legend-count">${it.count}</span>`;
      // 两个小按钮（用户 2026-11-15）：「→」轮流看这一类的图标位置；「Nx」单独调这一类的大小。
      // 玩家 / 轨迹 / 标注 / 队友这几项不是"地图上的图标点"，没有可定位的东西，不给箭头。
      const noGoto = it.id === 'player' || it.id === 'trail' || it.id === 'anno'
        || /^quest:(?:(?:story|operation):)?(?:mine$|peer:)/.test(it.id) || String(it.id).startsWith('peer:');
      if (!noGoto) {
        row.appendChild(pinControl(it));
        const gotoBtn = document.createElement('button');
        gotoBtn.type = 'button';
        gotoBtn.className = 'legend-goto';
        gotoBtn.textContent = '→';
        gotoBtn.title = it.count > 0
          ? '按距离轮流查看，打开信息卡可导航或加入顺路'
          : '这一类当前没有标记';
        gotoBtn.disabled = !(it.count > 0);
        gotoBtn.addEventListener('click', (e) => {
          e.preventDefault();   // row 是 <label>：不拦的话点按钮会顺带勾/取消勾
          e.stopPropagation();
          const marks = view.markersOfGroup(it.id);
          if (!marks.length) return;
          const at = legendCursor.get(it.id) || 0;
          const m = marks[at % marks.length];
          legendCursor.set(it.id, (at + 1) % marks.length);
          jumpToSpawn(m);
          gotoBtn.title = `第 ${(at % marks.length) + 1}/${marks.length} 个 · 再点看下一个`;
        });
        row.appendChild(gotoBtn);
      }
      const zoomBtn = document.createElement('button');
      zoomBtn.type = 'button';
      zoomBtn.className = 'legend-zoom';
      const curScale = view.markerGroupScale(it.id);
      const position = it.id === 'player' || it.id.startsWith('peer:pos:');
      const scaleSteps = position ? [0.6, 0.8, 1, 1.25, 1.5] : SCALE_STEPS;
      zoomBtn.textContent = curScale + 'x';
      zoomBtn.title = '图标大小（' + scaleSteps.map(value => value + 'x').join(' → ') + '）';
      zoomBtn.classList.toggle('on', curScale !== 1);
      zoomBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        // 档位 0.5 / 1 / 2 / 3 / 4（用户 2026-11-15 追加 0.5x）：找当前档位的下一个
        const cur = view.markerGroupScale(it.id);
        const at = scaleSteps.indexOf(cur);
        const next = scaleSteps[(at + 1) % scaleSteps.length];
        // 整体合并（不能只传一项，mergeSettings 是浅合并，会把别的类冲掉）
        const scales = { ...(state.cfg.markerGroupScales || {}), [it.id]: next };
        state.cfg = mergeSettings(state.cfg, { markerGroupScales: scales });
        view.setMarkerGroupScales(scales);
        api.setConfig({ markerGroupScales: scales }).catch(() => {});
        zoomBtn.textContent = next + 'x';
        zoomBtn.classList.toggle('on', next !== 1);
        batchButton(batch,group.items);
        batchButton($('#legend-scale-all'),all);
      });
      row.appendChild(zoomBtn);
      row.querySelector('input').addEventListener('change', (e) => {
        const gid = e.target.dataset.group;
        const toggles = {};
        toggles[gid] = e.target.checked;
        if (locks.has(gid)) Object.assign(toggles, lockBatch(view.markerToggles, e.target.checked, gid));
        api.setConfig({ markerToggles: toggles });
        view.setMarkerToggles(toggles);
        if (locks.has(gid)) { renderLegend(); return; }
        if (gid === 'wikiKey') { view.setKeyFilter(null); renderLegend(); return; }
        if (gid === view.lootFocus?.group) { view.setLootFocus(null); renderLegend(); return; }
        if (questParents && noGoto) { renderLegend(); return; }
        syncHead(); // 只更新组头状态，不重建面板（避免滚动位置跳动）
      });
      (questParents?.get(it.id) || passParents?.get(it.id) || itemsWrap).appendChild(row);
      if (it.id === 'lock' || it.id === 'freeDoor' || it.id === 'switch') {
        const menu = buildLockMenu(view, jumpToSpawn, patch => {
          if (patch.markerToggles) view.setMarkerToggles(patch.markerToggles);
          if (patch.labelToggles) view.setLabelToggles(patch.labelToggles);
          state.cfg = mergeSettings(state.cfg, patch);
          api.setConfig(patch).catch(() => {});
        }, syncHead, lockMenus[it.id], it.id);
        locks.set(it.id,menu);
        itemsWrap.append(menu.menu);
      }
      if (view.lootFocus?.group === it.id) {
        const clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'legend-loot-clear';
        clear.textContent = view.lootFocus.label + ' ×';
        clear.title = '取消本次物品定位，恢复原来的图例';
        clear.onclick = () => { view.setLootFocus(null); renderLegend(); };
        itemsWrap.appendChild(clear);
      }
    }
    if (group.id === 'g-wiki-key') {
      const initial = view.groupVisible('wikiKey') ? view.keyFilter : new Set();
      const menu = buildKeyMenu(view.markersOfGroup('wikiKey', true), initial, ids => {
        const enabled = ids === null || ids.size > 0;
        if (view.groupVisible('wikiKey') !== enabled) {
          const toggles = { wikiKey: enabled };
          view.setMarkerToggles(toggles);
          api.setConfig({ markerToggles: toggles }).catch(() => {});
          itemsWrap.querySelector('[data-group="wikiKey"]').checked = enabled;
          syncHead();
        }
        view.setKeyFilter(ids);
      }, jumpToSpawn);
      menu.open = Boolean(view.keyFilter?.size) || keyMenuOpen;
      itemsWrap.append(menu);
    }
    if (group.id === 'g-wiki-doll') itemsWrap.append(dollPicker());
    sec.appendChild(itemsWrap);
    if (locks.size) syncHead();

    legendFrag.appendChild(sec);
  }
  body.appendChild(legendFrag);
}

// ---------------------------------------------------------------------------
// 关于
// ---------------------------------------------------------------------------
function setPortrait(el, slug) {
  const url = traderPortraitUrl(slug);
  el.hidden = state.cfg.showTrader === false || !url;
  el.onerror = () => { el.hidden = true; };
  if (!url) el.removeAttribute('src');
  else if (!el.hidden && el.src !== url) el.src = url;
}
function traderPortrait(trader) {
  const img = document.createElement('img');
  img.className = 'trader-portrait';
  img.dataset.slug = trader?.slug || '';
  img.alt = trader?.name || '商人';
  img.title = img.alt + ' · 点击放大';
  img.addEventListener('click', event => {
    event.stopPropagation();
    openReferenceImage(img.src, img.alt, img);
  });
  setPortrait(img, img.dataset.slug);
  return img;
}
const costumeButtons = [
  ['#mascot-boss', 'mascotBoss', 'Boss 换装'],
];
function syncMascots() {
  const cfg = state.cfg;
  const unlocked = mascotActive(cfg);
  document.body.classList.toggle('mascot-active', unlocked);
  document.body.classList.toggle('mascot-companions', unlocked && cfg.mascotCompanions === true);
  $('#mascot-options-card').hidden = !unlocked;
  $('#mascot-health-options').hidden = !unlocked || cfg.mascotHealth !== true;
  $('#mascotHealthFollow').value = cfg.mascotHealthFollow ? 'follow' : 'fixed';
  $('#mascotHealthCooldownMinutes').value = cfg.mascotHealthCooldownMinutes ?? 5;
  for (const box of document.querySelectorAll('.mascot-options input[type="checkbox"][id]')) box.checked = unlocked && cfg[box.id] === true;
  for (const box of document.querySelectorAll('#mascot-health-statuses input')) {
    box.checked = cfg.mascotHealthStatuses?.[box.value] ?? (box.dataset.enabled === 'true');
  }
  $('#show-trader').checked = cfg.showTrader !== false;
  for (const el of document.querySelectorAll('.trader-portrait[data-slug]')) setPortrait(el, el.dataset.slug);
  $('#mascot-costumes').hidden = !unlocked;
  for (const [selector, key, label] of costumeButtons) {
    const button = $(selector);
    const on = unlocked && cfg[key] === true;
    button.setAttribute('aria-pressed', String(on));
    button.textContent = label + (on ? ' · 开' : ' · 关');
  }
}

function bindMascots() {
  const save = patch => {
    Object.assign(state.cfg, patch);
    applyPatchToViews(patch);
    api.setConfig(patch).catch(() => {});
  };
  for (const box of document.querySelectorAll('.mascot-options input[type="checkbox"][id]')) {
    box.addEventListener('change', () => save({ [box.id]: box.checked }));
  }
  $('#mascotHealthFollow').addEventListener('change', event => save({ mascotHealthFollow: event.target.value === 'follow' }));
  $('#mascotHealthCooldownMinutes').addEventListener('change', event => {
    const input = event.target;
    const value = input.valueAsNumber;
    if (!Number.isFinite(value)) return syncMascots();
    save({ mascotHealthCooldownMinutes: Math.max(0, Math.min(30, Math.round(value))) });
  });
  api.getMascotHealthStatuses().then(statuses => {
    for (const { id, label, enabled } of statuses) {
      const option = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = id;
      box.dataset.enabled = String(enabled);
      box.addEventListener('change', () => save({
        mascotHealthStatuses: { ...state.cfg.mascotHealthStatuses, [id]: box.checked },
      }));
      option.append(box, label);
      $('#mascot-health-statuses').append(option);
    }
    syncMascots();
  }).catch(() => {});
  const about = $('#about-dialog');
  about.addEventListener('close', () => { void api.mascotAvatarClick(false).catch(() => {}); });
  about.addEventListener('click', async event => {
    if (!about.open || !event.isTrusted) return;
    const unlocked = await api.mascotAvatarClick(!!event.target.closest('#mascot-avatar')).catch(() => false);
    if (unlocked && about.open) $('#mascot-boss').focus();
  });
  $('#show-trader').onchange = e => save({ showTrader: e.target.checked });
  for (const [selector, key] of costumeButtons) {
    $(selector).addEventListener('click', () => {
      if (mascotActive(state.cfg)) save({ [key]: !state.cfg[key] });
    });
  }
}

function openAbout() {
  const c = state.cfg;
  if (!c.mascotBossUnlocked) void api.mascotAvatarClick(false).catch(() => {});
  $('#set-update-proxy').value = c.updateProxyMode || 'system';
  $('#set-update-address').hidden = c.updateProxyMode !== 'manual';
  $('#set-update-address').value = c.updateProxyAddress || '';
  $('#set-update-acceleration').checked = c.updateAcceleration !== false;
  mirrorSettings.refresh();
  syncMascots();
  const st = state.applyState || {};
  const ver = st.appVersion || '';
  $('#about-ver').textContent = ver ? `v${ver}` : '';
  $('#about-dialog').showModal();
  refreshUpdateState();
}

// ---------------------------------------------------------------------------
// 高级设置对话框
// ---------------------------------------------------------------------------
/**
 * 「选择文件夹…」：把选中的目录填进对应的输入框，并**立刻生效**
 * （设置页没有保存按钮了，选完就是你要的目录）。
 */
async function pickDirInto(inputSel, title) {
  const input = $(inputSel);
  let res = null;
  try {
    res = await api.pickFolder({ title, defaultPath: input.value.trim() });
  } catch (e) {
    appDialog.alert(`打开文件夹选择框失败：${e && e.message ? e.message : e}`);
    return;
  }
  if (res && res.error) { appDialog.alert(res.error); return; }
  if (res && res.path) {
    const problem = directoryError(inputSel === '#set-logs' ? 'logs' : 'shots', res.path);
    if (problem) { $('#set-game-input-status').textContent = problem; return; }
    input.value = res.path;
    applyControlNow(inputSel); // 程序化赋值不会触发 change，这里显式应用
  }
}

/** 「打开文件夹」：在资源管理器里打开输入框里的目录（不存在就把原因说出来） */
async function openDir(p) {
  let res = null;
  try {
    res = await api.openPath(p);
  } catch (e) {
    appDialog.alert(`打开文件夹失败：${e && e.message ? e.message : e}`);
    return;
  }
  if (res && res.error) appDialog.alert(res.error);
}

/**
 * 设置页顶部那条「当前生效：PVE（日志判定）」。
 *
 * 为什么要单独一个函数：用户报「日志无法自动检测 PVPS」时，第一件事是分清
 * "日志里根本没有赛季信息" 还是 "有但没解析到" —— 原始证据（Session mode / 网关）
 * 就挂在这行的悬浮提示上。改模式按钮、日志判定变化、重开设置页都要刷新它。
 */
function renderGameModeNow() {
  const el = $('#set-game-mode-now');
  if (!el) return;
  const srcTxt = { logs: '日志判定', config: '手动锁定', manual: '临时选择' }[state.gameModeSource] || '默认';
  // state.gameMode 在第一次广播前是空的，这里兜默认 PVE，别让整行空着
  el.textContent = `当前生效：${modeLabel(state.gameMode || 'pve')}（${srcTxt}）`;
  const d = state.gameModeDetail;
  el.title = d
    ? `日志里的证据：Session mode = ${d.sessionMode || '（没读到）'}，主网关 = ${d.gateway || '（没读到）'}\n`
      + (d.seasonHost ? `本次会话闪过一次赛季网关 ${d.seasonHost}（不是主网关，已忽略，不会因此判成 PVPS）\n` : '')
      + '赛季角色如果日志里也只写 Regular、主网关也还是 gw-pvp，那就真没有可用的自动信号 —— 手动选 PVPS。'
    : '还没从日志里读到 Session mode（先开一次游戏，或到「设置 → 日志目录」确认路径对不对）';
}

/**
 * 顶部那排模式按钮跟 `#set-game-mode` 对齐。
 *
 * **唯一真值是那个 select**（settings-live 认它、存盘和主进程广播都走它），
 * 按钮只是外衣：点按钮 = 改 select 的值 + 派发 input。别再另开一条写配置的通路，
 * 否则"按钮点了但没存盘"这种问题会很难查。
 */
function syncModeButtons() {
  const sel = $('#set-game-mode');
  const cur = sel ? sel.value : 'auto';
  for (const b of document.querySelectorAll('#set-mode-bar .mode-btn')) {
    const on = b.dataset.mode === cur;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

/**
 * 「启用小地图雷达」总开关的界面效果（用户 2026-11-21）：
 * 关掉后这一组设置全部变灰 —— 真正拦行为的是主进程（createMiniWindow / toggleMiniVisible），
 * 这里只是别让人对着点不动的选项发呆。
 */
function paintGuideKeys(cfg) {
  const key = name => cfg.hotkeyEnabled?.[name] === false ? '未启用' : cfg[name];
  const current = (state.guidePresetB ? 'B' : 'A') + (state.guideHidden ? '（已隐藏）' : '');
  for (const el of document.querySelectorAll('.guide-keys')) {
    el.textContent = '当前 ' + current + ' · 切换 A/B ' + key('guidePresetHotkey') + ' · 显隐 ' + key('guideToggleHotkey') + ' · 在「快捷键」中修改';
  }
}

function applyMiniSettingsDisabled() {
  const radar = $('#set-mini-radar');
  const hint = $('#set-mini-radar-off');
  if (!radar) return;
  const off = !radar.checked;
  for (const body of document.querySelectorAll('#mini-settings-body, #radar-guide-settings')) {
    for (const el of body.querySelectorAll('input, button, select')) el.disabled = off;
  }
  if (hint) hint.hidden = !off;
}

// 日志、资料库和仓库仍能在确认框打开时更新进度。按模式和重置范围核对，条数相同也可能换了内容。
const inventoryChanges = {};
function guardReset(mode, scope, status) {
  const snapshot = () => JSON.stringify([
    prestigeEpochs[mode],
    scope.quests && [serializeByMode(quest.byMode)[mode], [...quest.hiddenObjectives], [...quest.carried]],
    scope.story && serializeStoryByMode(story.byMode)[mode],
    scope.player && state.cfg.playerStatusByMode?.[mode],
    scope.inventory && [inventoryChanges[mode], state.cfg.stashBalancesByMode?.[mode]],
    scope.collection && JSON.parse(localStorage.getItem('tarkov-lib-collect-overrides-v2') || '{}')[mode],
  ]);
  const levels = () => api.getHideoutLevels().then(all => JSON.stringify(all[mode] || {})).catch(() => null);
  let initial;
  try { initial = snapshot(); } catch { /* 读取失败时保留原进度 */ }
  const before = scope.hideout && levels();
  return async () => {
    try {
      const previous = scope.hideout ? await before : false;
      const sameLevels = !scope.hideout || (previous != null && await levels() === previous);
      if (initial && sameLevels && initial === snapshot()) return true;
    } catch { /* 资料库本地存储可能不可用 */ }
    const message = '进度已变化或暂时无法核对，已保留现有数据。请重新确认。';
    if (status) status.textContent = message;
    else appDialog.alert(message);
    return false;
  };
}

// 危险操作只在设置里出现。原面板的 toast 位于模态层下方，结果要在设置内反馈。
async function clearSettingsQuests() {
  const button = $('#quest-reset');
  const status = $('#settings-reset-status');
  const mode = quest.progressMode;
  const label = modeLabel(mode);
  const checked = quest.checked.size;
  const done = questLine.done.size;
  const skipped = questLine.skip.size + questLine.ignored.size;
  const failed = questLine.failed.size;
  const objectives = quest.completedObjectives.size + quest.objectiveSubmittedCounts.size;
  status.textContent = '';
  if (!checked && !done && !skipped && !failed && !objectives && !quest.hiddenObjectives.size) {
    status.textContent = `${label} 任务栏已为空。`;
    return;
  }
  const unchanged = guardReset(mode, { quests: true }, status);
  if (!await appDialog.confirm(`清空 ${label} 任务栏？\n已接 ${checked} · 已完成 ${done} · 跳过 ${skipped} · 失败 ${failed}\n同时清除目标进度和日志识别记录。此操作无法撤销。`)) return;
  if (!await unchanged() || mode !== quest.progressMode) return;
  button.disabled = true;
  try {
    // 等待 IPC 时可能收到模式切换，不能误清刚切换到的新角色。
    const result = await api.clearAllQuests(mode);
    if (!result?.ok || quest.progressMode !== mode) {
      status.textContent = '模式已切换，请重新核对任务进度。';
      return;
    }
    quest.checked.clear();
    quest.hiddenObjectives.clear();
    quest.pausedObjectives.clear();
    quest.completedObjectives.clear();
    quest.objectiveSubmittedCounts.clear();
    questLine.done.clear();
    questLine.skip.clear();
    questLine.ignored.clear();
    questLine.failed.clear();
    quest.byMode[mode].conflictFailed.clear();
    quest.carried.clear();
    refreshQuests();
    qlRepaintSoon();
    await saveQuestCfg(true);
    status.textContent = `已清空 ${label} 任务栏。`;
  } catch {
    status.textContent = '任务进度保存失败，请重新核对。';
  } finally {
    button.disabled = false;
  }
}

async function clearSettingsStory() {
  const status = $('#settings-reset-status');
  const mode = story.progressMode;
  const label = modeLabel(mode);
  const steps = story.checked.size;
  const routes = Object.keys(story.choices);
  status.textContent = '';
  if (!steps && !routes.length) {
    status.textContent = `${label} 剧情进度已为空。`;
    return;
  }
  const unchanged = guardReset(mode, { story: true }, status);
  if (!await appDialog.confirm(`清空 ${label} 模式下的剧情进度？\n已勾选 ${steps} 步 · 路线选择 ${routes.length} 处\n此操作无法撤销，其他模式不受影响。`)) return;
  if (!await unchanged() || mode !== story.progressMode) return;
  story.checked.clear();
  for (const key of routes) delete story.choices[key];
  if (story.data) storyShowList();
  try {
    await saveStoryCfg(true);
    status.textContent = `已清空 ${label} 剧情进度。`;
  } catch {
    status.textContent = '剧情进度保存失败，请重新核对。';
  }
}

let imeDownloading = false;
async function refreshImeGuard(install = false) {
  if (imeDownloading) return;
  const button = $('#set-ime-install'), toggle = $('#set-game-ime-guard'), hint = $('#ime-status');
  const local = $('#set-ime-local');
  local.disabled = true;
  button.disabled = toggle.disabled = true;
  imeDownloading = install;
  if (install) hint.textContent = install === 'local' ? '选择文件后将校验版本和完整性…' : '正在从 GitHub 下载并校验助手…';
  try {
    const info = await (install ? api.installImeGuard(install === 'local') : api.imeGuardStatus());
    if (!install && imeDownloading) return;
    button.hidden = info.installed || !info.supported;
    button.disabled = button.hidden;
    toggle.disabled = !info.supported || !info.installed;
    if (toggle.disabled || install) toggle.checked = false;
    hint.textContent = !info.supported ? '仅支持 Windows。' : 'TarkovImeGuard v' + info.version + ' · ' +
      (!info.installed ? '可选下载，校验通过后可手动开启。' : info.failed ? '启动失败，请检查系统拦截记录后重试。' : '文件已校验，勾选助手后按所选范围生效。');
  } catch (error) {
    const message = error.message?.replace(/^Error invoking remote method 'ime-guard:(?:install|status)': (?:Error: )?/, '');
    hint.textContent = '助手不可用，' + (message || '请重试');
    button.hidden = button.disabled = false;
    button.textContent = '重试下载';
  } finally {
    if (install) imeDownloading = false;
    local.disabled = button.disabled;
    local.hidden = button.hidden;
  }
}

function openSettings() {
  queueMicrotask(refreshChoiceSettings);
  const c = state.cfg;
  $('#set-logs').value = c.logsPath || '';
  // 首次进入且所有候选日志目录都不存在时，logsPath 是空的 —— 明确告诉用户要手动设
  const needLogs = $('#set-logs-need');
  if (needLogs) {
    needLogs.hidden = !!c.logsPath;
    $('#set-logs').placeholder = c.logsPath ? '' : '需要手动设置';
  }
  $('#set-shots').value = c.screenshotsPath || '';
  $('#set-always-show-import').checked = c.alwaysShowImport === true;
  $('#set-mini-spawn-guide').checked = c.miniSpawnGuide === true;
  $('#set-mini-guide-opacity').value = c.miniGuideOpacity ?? 80;
  $('#set-mini-guide-position').value = c.miniGuidePosition || 'center';
  $('#set-mini-guide-size').value = c.miniGuideSize ?? 180;
  $('#set-mini-guide-x').value = c.miniGuideX ?? 0;
  $('#set-mini-guide-y').value = c.miniGuideY ?? 0;
  $('#set-mini-guide-prev').checked = c.miniGuidePrev !== false;
  $('#set-mini-guide-next').checked = c.miniGuideNext !== false;
  $('#set-mini-guide-point').checked = c.miniGuidePoint !== false;
  $('#set-mini-guide-inspect').checked = c.miniGuideInspect !== false;
  $('#set-mini-spawn-radius').value = c.miniSpawnRadius;
  $('#set-key-highlight').value = c.keyHighlightSec;
  $('#set-raid-shot-window').value = c.raidShotWindowSec;
  $('#set-auto-zoom').checked = c.autoZoom !== false;
  // 功能开关（用户 2026-11-26）：不回填的话 checkbox 永远停在 HTML 默认（未勾选），
  // 用户看到的就是"每次打开设置识物都是取消状态"—— 配置其实没变，只是界面没同步。
  $('#set-ocr-enabled').checked = c.ocrEnabled !== false;
  $('#set-community-names').checked = c.communityNames !== false;
  $('#set-host-callouts').checked = c.showHostCallouts !== false;
  $('#set-profitable-conversion-hints').checked = c.profitableConversionHints !== false;
  const f3 = { primary: 'stable', ...c.f3Display };
  const saveF3 = () => {
    $('#settings-dialog').setF3Preview?.(f3, saveF3);
    api.setConfig({ f3Display: f3 });
  };
  $('#f3-order').value = f3.order || 'default';
  $('#f3-order').onchange = e => { f3.order = e.target.value; saveF3(); };
  $('#f3-primary').value = f3.primary;
  $('#f3-compact').checked = f3.compact !== false;
  $('#f3-compact').onchange = e => { f3.compact = e.target.checked; saveF3(); };
  const priceBoxes = new Map();
  $('#f3-primary').onchange = e => {
    f3.primary = e.target.value;
    if (priceBoxes.has(f3.primary)) priceBoxes.get(f3.primary).checked = f3[f3.primary] = true;
    saveF3();
  };
  $('#f3-fields').replaceChildren(...Object.entries({
    avg24:'24h 均价', change:'涨跌幅', flea:'最新跳蚤价', reference:'参考买卖价与报价数', fleaProfit:'单件理论最高到手与对应挂价（仅扣手续费）', sell:'商人收购价', buy:'商人售价', ritual:'仪式圈基准价', conversion:'转换提示',
    inventory:'个人库存与缺口', personal:'本人任务需求', peers:'队友已接任务需求', peerHideout:'队友藏身处需求',
    level:'跳蚤等级', hideout:'本人藏身处需求', fir:'指定带√', plain:'指定不带√', pool:'任意候选', easyFir:'低难度任意带√（食物、饮品、医疗）', key:'提示任务开门钥匙',
  }).map(([key, text]) => {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.dataset.f3Field = key;
    box.checked = ['peers', 'peerHideout', 'ritual'].includes(key) ? f3[key] === true : f3[key] !== false;
    if (['avg24','flea','ritual'].includes(key)) priceBoxes.set(key, box);
    box.onchange = () => {
      f3[key] = box.checked;
      if (!box.checked && key === f3.primary) {
        f3.primary = ['avg24', 'flea'].find(field => f3[field] !== false) || 'bag';
        $('#f3-primary').value = f3.primary;
      }
      saveF3();
    };
    label.append(box, text + ' ');
    return label;
  }));
  $('#settings-dialog').setF3Preview?.(f3, saveF3);
  for (const [selector, key] of [['#demand-edition','questEdition'], ['#demand-side','questFaction']]) {
    $(selector).value = c[key] || '';
    $(selector).onchange = e => api.setConfig({ [key]: e.target.value });
  }
  paintBackpackSettings(document, c);
  paintFoodOptions(c);
  $('#set-stash-sell-hints').checked = c.stashSellHints !== false;
  $('#set-stash-sell-first').checked = c.stashSellFirst !== false;
  $('#set-stash-jump-zoom').checked = c.stashJumpZoom === true;
  $('#set-stash-sell-first').disabled = !$('#set-stash-sell-hints').checked;
  $('#set-backpack-strategy').value = c.backpackStrategy || 'stable';
  $('#set-prefer-manual').checked = !!c.backpackPreferManual;
  $('#price-mode').value = normMode(state.gameMode);
  $('#price-filter').checked = !!c.backpackRecentOnly;
  if ($('#price-editor').open) renderManualPrices();
  renderIgnoredItems();
  const offFloorStyle = offFloorOf(c);
  $('#set-offfloor').value = offFloorStyle;
  paintExtractPreferences(document, c);
  $('#set-pve-coop-extracts').checked = c.showPveCoopExtracts === true;
  $('#set-sniper-normal').checked = c.sniperScavNormal === true;
  $('#set-machine-gun-normal').checked = c.machineGunNormal !== false;
  $('#set-default-3d').checked = c.default3D === true;
  $('#set-atlas-satellite').checked = c.atlasSatellite !== false;
  $('#set-atlas-containers').checked = c.atlasContainers === true;
  $('#set-route-delta').checked = c.routeUseDelta === true;
  $('#set-route-hud-enabled').checked = c.routeHudEnabled === true;
  $('#set-route-hud-x').value = c.routeHudX ?? 50;
  $('#set-route-hud-y').value = c.routeHudY ?? 50;
  $('#set-route-hud-scale').value = c.routeHudScale ?? 100;
  paintToolbar?.(c.hiddenToolbarButtons);
  $('#set-route-mode').value = c.routeDisplayMode === 'direction' ? 'direction' : 'terrain';
  $('#set-range-rings').checked = c.rangeRings === true;
  $('#set-range-step').value = c.rangeStep ?? 50;
  $('#set-range-max').value = c.rangeMax ?? 800;
  $('#set-auto-floor').checked = c.autoFloor !== false;
  $('#set-right-click').value = c.rightClickAction || 'callout';
  $('#set-task-colors').checked = quest.ui.taskColors === true;
  $('#set-game-mode').value = ['auto', 'regular', 'pve', 'pvps'].includes(c.gameMode) ? c.gameMode : 'auto';
  renderGameModeNow();
  syncModeButtons();
  $('#set-sound').checked = c.sound !== false;
  $('#set-raid-stall-alerts').checked = c.raidStallAlerts !== false;
  $('#set-facility-order').value = c.facilityOrder === 'built' ? 'built' : 'game';
  if ($('#set-minimize-to-tray')) $('#set-minimize-to-tray').checked = c.minimizeToTray === true;
  $('#set-alert-lead').value = c.alertLeadSec ?? 3;
  $('#set-nearby-reminders').checked = c.nearbyReminders !== false;
  $('#set-nearby-guide-opacity').value = c.nearbyGuideOpacity ?? 100;
  $('#set-nearby-guide-position').value = c.nearbyGuidePosition || 'bottom-right';
  $('#set-nearby-guide-size').value = c.nearbyGuideSize ?? 560;
  $('#set-nearby-guide-x').value = c.nearbyGuideX ?? 0;
  $('#set-nearby-guide-y').value = c.nearbyGuideY ?? 0;
  syncCarryPreferences();
  $('#set-auto-show-map').checked = !!c.autoShowMap;
  $('#set-remember-recognition-tab').checked = c.rememberRecognitionTab === true;
  $('#set-game-ime-guard').checked = c.gameImeGuard === true;
  $('#set-game-ime-raid-only').checked = c.gameImeRaidOnly !== false;
  void refreshImeGuard();
  $('#set-auto-delete').checked = !!c.autoDeleteScreenshots;
  $('#set-operations').checked = c.showOperations === true;
  $('#set-hide-quest-accept').checked = quest.ui?.hideAcceptOnLog !== false;
  $('#set-show-quest-progress').checked = quest.ui?.showManualProgressOnLog === true;
  $('#set-quest-notice').checked = !!quest.ui?.noticeCompletion;
  $('#set-quest-optional').checked = !!quest.ui?.showOptional;
  $('#set-quest-peer-sync').checked = !!quest.ui?.showPeerSync;
  $('#set-hide-peer-map-counts').checked = !!quest.ui?.hidePeerMapCounts;
  $('#set-track-story').checked = c.trackStoryQuests === true;
  paintFieldSettings(document, c);
  $('#set-shot-reset').checked = c.resetAutoShot !== false;
  $('#set-health-position').value = c.healthPosition || 'radar';
  $('#set-keep-trail').checked = !!c.keepRaidTrail;
  $('#set-raid-warning').value = c.raidWarningMode || 'dynamic';
  const minutes = { ...c.raidMinutes };
  $('#raid-minutes-reset').onclick = async () => {
    await api.setConfig({ raidMinutes: {} });
    $('#raid-minutes').querySelectorAll('input').forEach(input => { input.value = ''; });
    for (const key of Object.keys(minutes)) delete minutes[key];
  };
  $('#raid-minutes').replaceChildren(...state.maps.map(map => {
    const label = document.createElement('label');
    label.className = 'row';
    const field = document.createElement('input');
    Object.assign(field, { type: 'number', min: 1, max: 120, placeholder: String(map.raidDuration || 40),
      value: minutes[map.id] ?? '' });
    field.onchange = () => {
      if (!field.reportValidity()) return;
      if (field.value) minutes[map.id] = field.valueAsNumber;
      else minutes[map.id] = null;
      api.setConfig({ raidMinutes: minutes });
    };
    label.append(mapNameOf(map.id), field);
    return label;
  }));
  $('#set-mini-radar').checked = c.miniRadar !== false;
  // 三狗提醒开关（用户 2026-11-25）：原来没有回填 —— 打开设置页永远是"未勾选"，
  // 看着像开关无效。默认开（只有明确 false 才关），和主进程 goonAlert === false 的判定一致。
  if ($('#set-goon-alert')) $('#set-goon-alert').checked = c.goonAlert !== false;
  $('#set-mini').checked = c.miniRadar === false ? !!c.miniVisible : (state.miniEnabled ?? !!c.miniVisible);
  applyMiniSettingsDisabled();
  $('#set-map-opacity').value = c.mapOpacity ?? 1;
  $('#set-mini-opacity').value = c.miniOpacity ?? 0.9;
  $('#set-mini-auto-center').checked = c.miniAutoCenter !== false;
  $('#set-mini-nearest-extract').checked = c.miniNearestExtract !== false;
  $('#set-mini-route-terrain').checked = c.miniRouteTerrain !== false;
  $('#set-mini-auto-zoom').checked = c.miniMapAutoZoom === true;
  $('#set-mini-avoid').checked = c.miniAvoid !== false;
  $('#set-mini-avoid-style').value = c.miniAvoidStyle || 'hide';
  $('#set-mini-avoid-key').value = c.miniAvoidKey || 'O';
  $('#set-mini-default-zoom').value = c.miniMapDefaultZoom ?? 1;
  $('#set-mini-indoor-zoom').value = c.miniMapIndoorZoom ?? 1.65;
  $('#set-mini-size').value = c.miniSize ?? 300;
  $('#set-mini-shape').value = c.miniShape === 'square' ? 'square' : 'circle';
  // OCR 查价快捷键：回填当前值 + 按主进程的注册状态写提示行（注册失败在这里才看得见）
  $('#set-ocr-hotkey').value = c.ocrHotkey || 'F3';
  renderOcrHotkey();
  // 小地图开关快捷键（默认 F6）
  $('#set-mini-hotkey').value = c.miniHotkey || 'F6';
  $('#set-route-toggle').value = c.routeToggleHotkey || 'F7';
  $('#set-route-complete').value = c.routeCompleteHotkey || 'F8';
  $('#set-route-inspect').value = c.routeInspectHotkey || 'Shift+F8';
  $('#set-route-inactive').value = c.routeInactiveHotkey || 'F10';
  $('#set-route-exit-only').value = c.routeExitOnlyHotkey || 'F9';
  $('#set-guide-toggle').value = c.guideToggleHotkey || 'Shift+F5';
  $('#set-guide-preset').value = c.guidePresetHotkey || 'Shift+F6';
  paintGuideKeys(c);
  $('#set-game-only-hotkeys').checked = c.gameOnlyHotkeys !== false;
  if ($('#set-bigmap-hotkey')) $('#set-bigmap-hotkey').value = c.bigMapHotkey || 'Shift+F10';
  // 大地图常驻（用户 2026-12-01，默认关）
  $('#set-raid-immersive').checked = c.raidImmersive === true;
  $('#set-carry-position').value = c.carryPosition === 'raid' ? 'sidebar' : c.carryPosition || 'top';
  $('#set-carry-raid-position').value = c.carryRaidPosition || 'hide';
  $('#set-carry-access').value = c.carryAccess || 'auto';
  $('#set-member-mark').value = c.memberMark || '';
  if ($('#set-bigmap-resident')) $('#set-bigmap-resident').checked = !!c.bigmapResident;
  // 雷达大小快捷键（用户 2026-11-23）：默认小键盘 + / -
  if ($('#set-mini-size-up')) $('#set-mini-size-up').value = c.miniSizeUpHotkey || 'numadd';
  if ($('#set-mini-size-down')) $('#set-mini-size-down').value = c.miniSizeDownHotkey || 'numsub';
  // 雷达大小快捷键开关（用户 2026-11-24，2026-11-25 改默认关）：只有明确 true 才勾上
  if ($('#set-mini-size-keys')) $('#set-mini-size-keys').checked = c.miniSizeHotkeys === true;
  renderMiniHotkey();
  $('#set-marker-scale').value = c.markerScale ?? 1;
  $('#set-player-marker-size').value = c.playerMarkerScale ?? c.markerGroupScales?.player ?? 1;
  $('#set-mini-player-style').value = c.miniPlayerStyle === 'avatar' ? 'avatar' : 'arrow';
  $('#set-marker-min').value = c.markerMinSize ?? 9;
  $('#set-marker-max').value = c.markerMaxSize ?? 22;
  syncAppearance(c);
  $('#set-label-scale').value = c.labelScale ?? 1;
  if ($('#set-marker-label-scale')) $('#set-marker-label-scale').value = c.markerLabelScale ?? 1;
  $('#set-quest-opacity').value = quest.ui.opacity;
  // 藏身处设施等级：26 个设施的下拉框按主进程给的清单现建（异步，不阻塞设置页打开）
  renderPlayerSettings();
  renderProfile();
  renderHideoutLevels();
  // 房间（联机）
  const r = (c.room || {});
  editingRoom = false;
  roomProbeToken++;
  creatingRoom = false;
  $('#set-room-invite').value = '';
  $('#invite-preview').textContent = '';
  $('#set-room-enabled').checked = r.enabled !== false;
  $('#set-room-url').value = r.url || '';
  $('#set-room-port').value = r.port || 8787;
  $('#set-room-id').value = r.roomId || '';
  $('#set-room-pass').value = r.pass || '';
  $('#set-room-nick').value = r.nick || '';
  $('#set-room-pos').checked = r.sharePos !== false;
  $('#set-room-anno').checked = r.shareAnno !== false;
  $('#set-room-quests').checked = r.shareQuests !== false;
  $('#set-room-leader-edits').checked = r.allowLeaderEdits !== false;
  $('#set-room-hideout').checked = r.shareHideout !== false;
  // 提示行不留旧话：打开设置时按当前状态重新说一遍（探活结果之类的临时话术不再残留）
  state.roomHintManual = null;
  roomEntry(false);
  renderRoomStatus(state.room);
  renderRoomColors();
  // 在本机开房（服务端内嵌）：回填配置 + 拉一次真实状态（可能在启动时已自动起来）
  $('#set-server-auto').checked = !!c.serverAutoStart;
  $('#set-server-port').value = c.serverPort || 8787;
  refreshServerStatus();
  // 滑块右边的数值徽标跟着当前配置刷新一次
  syncRangeVals();
  const dialog = $('#settings-dialog');
  showSettingsPage(dialog, 'general');
  if (!dialog.open) dialog.showModal();
  gameInputUI?.openSettings(c);
}

/**
 * 快捷键提示行：一律按主进程回报的**真实注册结果**说，
 * 不写死字符串。主进程那边注册失败会把旧键接回去，所以这里还要能说出"现在实际用的是哪个键"。
 * @param {string} hintSel 提示行选择器
 * @param {string} inputSel 输入框选择器（对齐到归一化后的写法）
 * @param {object|null} st 主进程广播的注册状态 {accel, ok, error, active, warn}
 * @param {string} okTail 注册成功时补一句"这个键按下去干什么"
 */
function renderHotkeyHint(hintSel, inputSel, st, okTail) {
  const el = $(hintSel);
  if (!el) return;
  if (!st) { el.textContent = ''; el.className = 'hint'; return; }
  // 输入框对齐到主进程归一化后的写法：手输的垃圾值会回退成默认键，框里要跟着变，
  // 否则"框里写着 Ctrl+A+B、实际用的是 Control+Alt+Q"，看着就像设置没生效。
  const input = $(inputSel);
  if (input && st.accel && document.activeElement !== input) input.value = st.accel;
  if (st.disabled) { el.textContent = '已停用'; el.className = 'hint'; return; }
  if (st.ok) {
    // 能绑就绑：没有修饰键只是"建议"，不是错误（主进程给的 warn 是建议文案）
    el.textContent = st.warn || '';
    if (input && okTail) input.title = okTail;
    el.className = st.warn ? 'hint warn' : 'hint ok';
  } else {
    const detail = st.error && !/原因未知|unknown/i.test(st.error) ? `（${st.error}）` : '';
    el.textContent = st.active ? `仍使用 ${st.active}，请换一个组合键${detail}` : `快捷键不可用，请尝试其他组合${detail}`;
    el.className = 'hint bad';
  }
}

function renderOcrHotkey() {
  renderHotkeyHint('#set-ocr-hint', '#set-ocr-hotkey', state.ocrHotkey, '把鼠标停在物品名上按一下就能查价');
}

function renderMiniHotkey() {
  renderHotkeyHint('#set-route-toggle-hint', '#set-route-toggle', state.routeToggleHotkey, '开关顺路路线');
  renderHotkeyHint('#set-route-complete-hint', '#set-route-complete', state.routeCompleteHotkey, '30 米内确认当前目标。顺路图例同层 5 米内自动到达。任务太远或楼层不符时，检查 10 米内的本人目标。队友独有目标仅本机隐藏。');
  renderHotkeyHint('#set-route-inspect-hint', '#set-route-inspect', state.routeInspectHotkey, '仅跳过顺路当前刷点，继续排查其他位置，不勾完成');
  renderHotkeyHint('#set-route-inactive-hint', '#set-route-inactive', state.routeInactiveHotkey, '仅本局跳过当前子目标的所有刷点，不影响其他目标和队友进度');
  renderHotkeyHint('#set-guide-toggle-hint', '#set-guide-toggle', state.guideToggleHotkey, '隐藏或恢复附近刷点攻略图');
  renderHotkeyHint('#set-guide-preset-hint', '#set-guide-preset', state.guidePresetHotkey, '切换两套大小和位置，在地图显示页拖动设置');
  renderHotkeyHint('#set-route-exit-only-hint', '#set-route-exit-only', state.routeExitOnlyHotkey, '规划中切换仅撤离，再按恢复任务路线');
  renderHotkeyHint('#set-mini-hotkey-hint', '#set-mini-hotkey', state.miniHotkey, '按一下开/关小地图雷达');
}

/** 键盘事件 -> Electron accelerator 的键名（和主进程 normalizeAccelerator 认的是同一套写法） */
function accelKeyFromEvent(ev) {
  const code = String(ev.code || '');
  let m = code.match(/^Key([A-Z])$/); if (m) return m[1];
  m = code.match(/^Digit([0-9])$/); if (m) return m[1];
  m = code.match(/^Numpad([0-9])$/); if (m) return 'num' + m[1];
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code;
  const named = {
    NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec',
    Space: 'Space', Tab: 'Tab', Enter: 'Return', NumpadEnter: 'numenter',
    Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
    Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
    PrintScreen: 'PrintScreen', CapsLock: 'Capslock', NumLock: 'Numlock', ScrollLock: 'Scrolllock',
    Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'",
    BracketLeft: '[', BracketRight: ']', Backquote: '`', Minus: '-', Equal: '=',
  };
  return named[code] || '';
}

/** 一次按键事件 -> 加速键字符串（不带修饰键也允许绑，主进程只给建议、不拦） */
function accelFromEvent(ev) {
  const parts = [];
  if (ev.ctrlKey) parts.push('Control');
  if (ev.altKey) parts.push('Alt');
  if (ev.shiftKey) parts.push('Shift');
  if (ev.metaKey) parts.push('Super');
  const key = accelKeyFromEvent(ev);
  if (!key) return '';
  return [...parts, key].join('+');
}

/**
 * 全局快捷键的「按下按键捕获」：点按钮 -> 按下想用的组合键（记 Ctrl/Alt/Shift/Super + 主键），
 * 捕获到立刻写进输入框并生效（设置页没有保存按钮，主进程会重新注册并把结果广播回来）。
 * @param {string} btnSel 捕获按钮选择器
 * @param {string} inputSel 存放加速键的输入框选择器
 */
function wireAccelCapture(btnSel, inputSel, onCaptured) {
  const input = $(inputSel), btn = $(btnSel);
  if (!input || !btn || btn.disabled) return;
  const MOD_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'OS', 'ContextMenu']);
  let cancel = () => {};
  btn.addEventListener('click', e => {
    e.preventDefault();
    cancel();
    cancel = beginKeyCapture(input, btn, {
      convert: accelFromEvent,
      isModifier: ev => MOD_KEYS.has(ev.key) || /^(Control|Shift|Alt|Meta|OS)/.test(ev.code || ''),
      onCaptured: accel => onCaptured ? saveHotkey(document, api, () => onCaptured(accel)) : applyControlNow(inputSel),
    });
  });
}

/**
 * 配置里的"其它楼层的标记"策略。
 * 老存档只有 showAllMarkers（true/false），没有 offFloorStyle —— 这里兜住。
 */
function offFloorOf(cfg) {
  const v = cfg && cfg.offFloorStyle;
  if (v === 'ghost' || v === 'hide' || v === 'all') return v;
  return cfg?.showAllMarkers === true ? 'all' : 'hide';
}

let previousFloorStyle = 'ghost';
function syncOffFloorControls() {
  const style = view.offFloorStyle || 'hide';
  if (style !== 'hide') previousFloorStyle = style;
  const button = $('#legend-floor-only');
  button.setAttribute('aria-pressed',String(style === 'hide'));
  button.title = style === 'hide'
    ? '当前只看本层，撤离和转移点等跨层标记保留。点击' + (previousFloorStyle === 'all' ? '显示全部楼层' : '淡显其他楼层')
    : '点击隐藏其他楼层的标记，保留跨层撤离点和图例定位';
  const sel = $('#set-offfloor');
  if (sel) sel.value = style;
}

/** 从表单读房间配置（供"加入房间"/保存用） */
function roomFormPatch() {
  return {
    enabled: $('#set-room-enabled').checked,
    url: $('#set-room-url').value.trim(),
    port: Number($('#set-room-port').value) || 8787,
    roomId: $('#set-room-id').value.trim(),
    pass: $('#set-room-pass').value,
    nick: $('#set-room-nick').value.trim(),
    sharePos: $('#set-room-pos').checked,
    shareAnno: $('#set-room-anno').checked,
    shareQuests: $('#set-room-quests').checked,
    allowLeaderEdits: $('#set-room-leader-edits').checked,
    shareHideout: $('#set-room-hideout').checked,
  };
}

/**
 * 提示行对齐到真实状态。
 * state.roomHintManual 里那句话（探活结果/表单校验）只在"状态没变且没过期"时保留，
 * 其余情况一律以房间状态为准 —— 这样提示行永远不会停在某个过时的中间态上。
 */
function applyRoomHint(room) {
  const el = $('#room-hint');
  if (!el) return;
  const st = (room && room.status) || 'off';
  const manual = state.roomHintManual;
  if (manual && manual.status === st && Date.now() < manual.until) {
    el.textContent = manual.text;
    el.className = manual.cls;
    return;
  }
  if (state.roomHintTimer) {
    clearTimeout(state.roomHintTimer);
    state.roomHintTimer = null;
  }
  state.roomHintManual = null;
  const d = st === 'online' ? null : roomHintFor(room);
  el.textContent = d ? d.text : '';
  el.className = d ? d.cls : 'room-hint';
}

/**
 * 手动写一句提示（"正在探测…"/探活结果/表单校验）。
 * ttl 到了就自动让位给当前状态 —— 提示行绝不会被一句话永久占住。
 */
function setRoomHint(text, cls, ttl = 8000) {
  if (state.roomHintTimer) {
    clearTimeout(state.roomHintTimer);
    state.roomHintTimer = null;
  }
  if (!text) {
    state.roomHintManual = null;
    applyRoomHint(state.room);
    return;
  }
  const st = (state.room && state.room.status) || 'off';
  state.roomHintManual = { text, cls: cls || 'room-hint', status: st, until: Date.now() + ttl };
  const el = $('#room-hint');
  el.textContent = text;
  el.className = state.roomHintManual.cls;
  state.roomHintTimer = setTimeout(() => {
    state.roomHintTimer = null;
    state.roomHintManual = null;
    applyRoomHint(state.room);
  }, ttl);
}

/**
 * 房间状态显示（顶栏胶囊 + 设置卡片里的状态标签）。
 * 顶栏那个位置原来挂的是"纯本地"徽标：没联机时干脆不显示，联机了才出现。
 */
function renderRoomStatus(room) {
  const chip = $('#room-chip');
  const label = $('#room-state');
  const st = (room && room.status) || 'off';
  const peers = room && Array.isArray(room.peers) ? room.peers.length : 0;
  const cfgOn = !!(state.cfg && state.cfg.room && state.cfg.room.enabled);
  let text = '未联机';
  let cls = 'off';
  if (st === 'connecting') { text = '连接中…'; cls = 'connecting'; }
  else if (st === 'reconnecting') { text = `重连中…(${room.attempts || 1})`; cls = 'connecting'; }
  else if (st === 'online') { text = `房间 ${peers + 1} 人`; cls = 'online'; }
  else if (st === 'error') { text = '连接失败'; cls = 'error'; }

  chip.textContent = st === 'online' ? `在线 · ${peers + 1} 人` : text;
  chip.className = `room-chip ${cls === 'off' ? 'hidden' : cls}`;
  chip.title = st === 'error' && room && room.error ? `房间错误：${room.error}` : '房间联机状态（点击打开设置）';
  if (label) {
    label.textContent = cfgOn ? text : '未联机';
    label.className = `room-state ${cls}`;

  }
  applyRoomHint(room);
  syncTeamPicker($('#room-team'),room,value=>api.roomTeam(value));
  renderRoster($('#room-roster'), room, id => api.roomRoute('transfer', id),
    member => memberSharing(room,member,state.cfg || {},currentMapId()), (op,id) => api.roomRoute(op,id));
  paintRoomChecks(room);
  if ($('#settings-dialog').open) renderRoomColors();
}

function renderRoomColors() {
  const color = memberColorValue(state.cfg?.memberColor) || SELF_MEMBER_COLOR;
  $('#set-member-color').value = color;
  $('#anno-member-color').style.backgroundColor = color;
  previewRoom();
}

function saveRoomColor(value) {
  const color = memberColorValue(value);
  const hint = $('#room-color-hint');
  hint.textContent = value && !color ? '纯绿专用于全队可撤离，请选择其他颜色。' : '';
  if (value && !color) {
    renderRoomColors();
    return;
  }
  api.setConfig({ memberColor: color }).then(config => {
    state.cfg.memberColor = config.memberColor;
    renderRoomColors();
    applyRoomView(state.room);
  }).catch(() => {
    renderRoomColors();
    hint.textContent = '未能保存颜色设置。';
  });
}

$('#set-member-color').addEventListener('change', event => saveRoomColor(event.target.value));
$('#set-member-color-reset').addEventListener('click', () => saveRoomColor(null));

// ---------------------------------------------------------------------------
// 设置面板：改动**即时生效**（没有「保存 / 取消」按钮）
//
// 设计：控件 -> 配置字段只有一张表（renderer/common/settings-live.js#LIVE_FIELDS），
// 每个控件在 liveEventFor() 说的事件上把值写进配置，主进程 config:set 会立刻落盘并广播，
// 所以雷达/主地图当场就变。滑块这类高频控件按 60ms 领头节流，免得一次拖动写上百次磁盘。
// 「文本框 / 数字框」用 change（回车或失焦）而不是 input：目录每敲一个字就重启日志监听
// 会把"进图自动切图"搞坏（见 main.js#syncWatchers 的注释）。
// ---------------------------------------------------------------------------

/** 深合并一份配置补丁（room 这类子对象不能整体替换掉） */
function mergeSettings(base, patch) {
  const out = { ...(base || {}) };
  for (const [k, v] of Object.entries(patch || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v)
      ? { ...((base && typeof base[k] === 'object' && base[k]) || {}), ...v }
      : v;
  }
  return out;
}

/** 配置变了要立刻反映到主界面上（视图、顶栏按钮、任务面板） */
function applyRolePatch(patch) {
  const changed = ['gameEdition', 'pveFaction', 'pvpFaction'].some(key =>
    Object.hasOwn(patch, key) && patch[key] !== state.cfg[key]);
  if (!changed) return;
  for (const key of ['gameEdition', 'pveFaction', 'pvpFaction']) if (Object.hasOwn(patch, key)) state.cfg[key] = patch[key];
  renderProfile();
  if (Object.hasOwn(patch, 'gameEdition') && $('#settings-dialog').open) renderPlayerSettings();
  renderHideoutLevels();
  if (!quest.dump) return;
  selectQuestCatalog(quest.progressMode);
  refreshQuests();
  if ($('#questline-dialog').open) qlRender();
  const card = $('#info-card');
  if (card.querySelector('.quest-objectives') && !quest.tasksById.has(card.dataset.taskId)) card.classList.add('hidden');
  else refreshQuestCardForMap(true);
}

function syncCarryPreferences() {
  for (const input of document.querySelectorAll('[data-carry-pref]')) {
    const key = input.dataset.carryPref;
    input.checked = key === 'carryReminder' ? state.cfg[key] === false : !!state.cfg[key];
  }
}

function syncMapTools() {
  const c = state.cfg || {};
  view.rightClickAction = c.rightClickAction || 'callout';
  view.rulerMode = c.rulerMode === 'manual' ? 'manual' : 'player';
  $('#ruler-mode').value = view.rulerMode;
  syncRangeRings(view,c);
}

function applyPatchToViews(patch) {
  if (!patch) return;
  atlas.settings(patch);
  if ('logsPath' in patch) {
    $('#set-logs-need').hidden = !!patch.logsPath;
    $('#set-logs').placeholder = patch.logsPath ? '' : '需要手动设置';
  }
  if ('hiddenToolbarButtons' in patch) paintToolbar?.(patch.hiddenToolbarButtons);
  if ('routeDisplayMode' in patch || 'routeUseDelta' in patch) {
    $('#route-mode').value=routeMode(state.cfg.routeDisplayMode);
    if (nextRouteStop) view.cancelRouteStartPick('mode-change');
    if (routeActive || state.leaderRoute) renderTaskRoute();
  }
  // 即时设置先更新本地控件再发 config:set。等它送出，再把已经规划好的下一站发给主进程。
  if ('routeHudEnabled' in patch) queueMicrotask(() => publishRouteHud(routeHudMap));
  if (['rightClickAction','rulerMode','rangeRings','rangeStep','rangeMax'].some(k => k in patch)) syncMapTools();
  if ('trackStoryQuests' in patch) refreshStoryTracking();
  if ('showOperations' in patch) {
    $('#quest-operations').hidden = patch.showOperations !== true;
    if (patch.showOperations) loadOperationItems();
    quest.operations?.syncLog();
    syncQuestCategories();
    refreshQuestCounts();
    syncQuestLayer();
    renderLegend();
  }
  if ('extractPreferences' in patch) paintExtractPreferences(document, state.cfg);
  if ('showPveCoopExtracts' in patch) $('#set-pve-coop-extracts').checked = patch.showPveCoopExtracts === true;
  if (patch.carryReminder === false) $('#carry-check').close();
  if ('carryReminder' in patch || 'privateQuests' in patch) syncCarryPreferences();
  if ('carryAccess' in patch) syncCarryAccess(patch.carryAccess);
  if ('privateQuests' in patch || 'room' in patch) renderQuestCarry();
  if ('nearbyReminders' in patch) { clearTimeout(nearbyTimer); nearbyTimer = null; renderTaskRoute(); }
  if (Object.keys(patch).some(k => k.startsWith('nearbyGuide'))) nearbySpawnCard?.setLayout(globalThis.guidePreset({ ...state.cfg, ...patch }, state.guidePresetB));
  if ('showTrader' in patch || Object.keys(patch).some(key => key.startsWith('mascot'))) syncMascots();
  if ('bossAreas' in patch || 'sniperScavNormal' in patch || 'machineGunNormal' in patch || 'markerPins' in patch || 'mascotBoss' in patch || ('mascotBossUnlocked' in patch || 'mascotPaused' in patch)) {
    view.setMapPreferences(activeMapPreferences());
    if ('mascotBoss' in patch || 'mascotBossUnlocked' in patch || 'mascotPaused' in patch) renderLegend();
  }
  if ('communityNames' in patch) {
    $('#set-community-names').checked = patch.communityNames !== false;
    view.setCommunityNames(patch.communityNames !== false);
    if (quest.dump) {
      renderQuestTraderOptions();
      questLine.lines = questLine.graph = null;
      refreshQuests({ listOnly: true });
      if ($('#questline-dialog').open) qlRender();
      refreshQuestCardForMap(true);
    }
  }
  if ('showHostCallouts' in patch) {
    $('#set-host-callouts').checked = patch.showHostCallouts !== false;
    calloutUI.sync();
  }
  if ('nameSchemes' in patch) {
    applyNameScheme();
    renderMapSelect();
    if (state.detail) $('#st-map').textContent = `地图: ${mapNameOf(state.detail.id)}`;
    if (quest.dump) {
      selectQuestCatalog(quest.progressMode);
      refreshQuests();
      if ($('#questline-dialog').open) qlRender();
      refreshQuestCardForMap(true);
    }
    renderLegend();
  }
  if ('profitableConversionHints' in patch) $('#set-profitable-conversion-hints').checked = patch.profitableConversionHints !== false;
  // 其它楼层的标记：下拉框（offFloorStyle）是主，勾选框（showAllMarkers）是它的两个极端取值。
  // 两个都改时以下拉框为准（同一次补丁里 applyControlNow 只带其中一个，不会打架）。
  if ('offFloorStyle' in patch) {
    view.setOffFloorStyle(offFloorOf(state.cfg));
    syncOffFloorControls();
  } else if ('showAllMarkers' in patch) {
    view.setShowAllHeights(!!patch.showAllMarkers);
    syncOffFloorControls();
  }
  if ('autoZoom' in patch) applyAutoZoom(patch.autoZoom !== false);
  if ('mapOpacity' in patch) view.setMapOpacity(patch.mapOpacity);
  if (['playerMarkerScale', 'playerAvatar', 'miniPlayerStyle'].some(key => key in patch)) {
    view.setPlayerMarkerPreferences(state.cfg);
  }
  if ('markerScale' in patch) view.setMarkerScale(patch.markerScale);
  if ('markerGroupScales' in patch) view.setMarkerGroupScales(patch.markerGroupScales);
  if ('markerMinSize' in patch || 'markerMaxSize' in patch) {
    view.setMarkerSizeLimits(
      patch.markerMinSize != null ? patch.markerMinSize : undefined,
      patch.markerMaxSize != null ? patch.markerMaxSize : undefined
    );
  }
  if ('labelScale' in patch) view.setLabelScale(patch.labelScale);
  // 雷达上那个「人居中」按钮改的是同一份配置：设置页开着就把勾选框同步过来，
  // 否则两边显示不一致（用户 2026-11-15）。
  if ('miniAutoCenter' in patch && $('#set-mini-auto-center')) {
    $('#set-mini-auto-center').checked = patch.miniAutoCenter !== false;
  }
  if ('markerLabelScale' in patch) view.setMarkerLabelScale(patch.markerLabelScale);
  if ('labelToggles' in patch) view.setLabelToggles(patch.labelToggles);
  if ('rotateWithHeading' in patch) {
    // 永久正北：即使主进程推来 rotateWithHeading: true（老配置/别的窗口改的），也不旋转
    view.setViewMode({ rotate: false });
    $('#btn-rotate')?.classList.add('active');
  }
  if ('miniRadar' in patch && $('#set-mini-radar')) {
    $('#set-mini-radar').checked = patch.miniRadar !== false;
    applyMiniSettingsDisabled();
  }
  if ('miniVisible' in patch) {
    state.miniEnabled = !!patch.miniVisible;
    $('#btn-mini').classList.toggle('active', !!patch.miniVisible);
  }
  if (patch.quests) {
    quest.ui = { ...quest.ui, ...patch.quests };
    if ('logSync' in patch.quests) quest.operations?.syncLog();
    if ('logSync' in patch.quests || 'hideAcceptOnLog' in patch.quests || 'showManualProgressOnLog' in patch.quests) paintLogState();
    if (patch.quests.opacity != null) view.setQuestOpacity(Number(quest.ui.opacity) || 0.18);
    if ('taskColors' in patch.quests) { syncQuestLayer(); syncQuestColorStrips(); }
    if ('hidePeerMapCounts' in patch.quests) renderMapSelect();
    if ('showPeerSync' in patch.quests) {
      refreshQuests({ roomOnly:true });
      refreshQuestCardForMap(true);
    }
    if ('showOptional' in patch.quests) {
      $('#qc-optional').classList.toggle('active', !!quest.ui.showOptional);
      refreshQuests({ optionalChanged:true });
      refreshQuestCardForMap(true);
    }
    saveQuestCfg();
  }
}

/** 把某个控件当前的值应用下去（滑块拖动、开关点击、选完目录、按下按键捕获都走这里） */
function applyControlNow(sel) {
  const field = fieldOf(sel);
  const el = $(sel);
  if (!field || !el) return null;
  // 地址、口令必须在明确加入时一起提交，换房时失焦不能提前切断当前连接。
  if (/^#set-room-(url|port|id|pass)$/.test(sel) ||
      (sel === '#set-room-nick' && (editingRoom || state.room?.status !== 'online'))) return null;
  if (sel === '#set-member-mark') {
    const mark = normalizeMemberMark(el.value);
    if (mark == null) el.setAttribute('aria-invalid', 'true');
    else { el.removeAttribute('aria-invalid'); el.value = mark; }
    if (document.activeElement === el) el.select();
    if (mark == null || mark === state.cfg.memberMark) return mark;
  }
  const value = readLiveValue(field, el);
  if (el.type === 'number' && field.kind === 'int') el.value = value;
  if (value && (sel === '#set-logs' || sel === '#set-shots')) {
    const problem = directoryError(sel === '#set-logs' ? 'logs' : 'shots', value);
    $('#set-game-input-status').textContent = problem;
    if (problem) return null;
  }
  if (['#set-update-proxy', '#set-update-address'].includes(sel)) $('#update-proxy-status').textContent = '';
  if (sel === '#set-update-proxy') $('#set-update-address').hidden = value !== 'manual';
  if (sel === '#set-update-address' && value) {
    try {
      const url = new URL(value);
      if (!['http:', 'https:', 'socks5:'].includes(url.protocol) || url.username || url.password ||
          !/:\d+\/?$/.test(value) || url.search || url.hash || (url.pathname && url.pathname !== '/')) throw new Error();
    } catch {
      $('#update-proxy-status').textContent = '代理地址无效，请填写协议、主机和端口，不含账号密码';
      return null;
    }
  }
  // 任务那一组是"整份写回"（quest.ui 里还有勾选/筛选状态），不走 config:set 的增量补丁
  if (field.path.startsWith('quests.')) {
    const key = field.path.slice('quests.'.length);
    quest.ui[key] = value;
    if (key === 'opacity') view.setQuestOpacity(Number(value) || 0.18);
    if (key === 'taskColors') { syncQuestLayer(); syncQuestColorStrips(); }
    if (key === 'hidePeerMapCounts') renderMapSelect();
    saveQuestCfg(true).catch(() => {});
    state.cfg = mergeSettings(state.cfg, setPath({}, field.path, value));
    return value;
  }
  if (field.path === 'backpackKeepFood') $('#food-options').hidden = !value;
  const patch = patchFor(field, el);
  if (field.path !== 'gameOnlyHotkeys' && /Hotkey[s]?$/.test(field.path)) {
    saveHotkey(document, api, () => api.setConfig(patch)).then(ok => {
      if (!ok && field.kind === 'bool') el.checked = !value;
    });
    return value;
  }
  state.cfg = mergeSettings(state.cfg, patch);
  applyPatchToViews(patch);
  api.setConfig(patch).catch(() => {});
  return value;
}

// 滑块：60ms 领头节流（在途最多一个，触发时读的是最新值）
const liveTimers = new Map();
function scheduleLive(sel, immediate) {
  if (immediate) return applyControlNow(sel);
  if (liveTimers.has(sel)) return;
  liveTimers.set(sel, setTimeout(() => {
    liveTimers.delete(sel);
    applyControlNow(sel);
  }, 60));
  return null;
}

/** 滑块右边那个当前值（实时生效时最需要"我到底调到了多少"） */
function updateRangeVal(el) {
  const b = el.nextElementSibling;
  if (!b?.classList.contains('range-val')) return;
  const opacity = el.id.endsWith('-opacity');
  b.textContent = opacity ? Math.round(el.valueAsNumber * (Number(el.max) <= 1 ? 100 : 1)) + '%' : el.value;
  if (opacity) el.setAttribute('aria-valuetext', b.textContent);
}
function syncRangeVals() {
  for (const el of document.querySelectorAll('#settings-dialog input[type=range]')) updateRangeVal(el);
}

// ---------------------------------------------------------------------------
// 藏身处设施等级（设置页）：OCR 浮窗里的「藏身处」需求只提示还没建到的那一级
// ---------------------------------------------------------------------------
// 设施清单（normalizedName / 中文名 / 最高等级）由主进程给（IPC hideout:facilities）：
// 中文名映射只在 src/hideout-names.js 有一份，渲染层再抄一份迟早对不上。
// 存的是 settings.hideoutLevels = { medstation: 2, ... }，0 / 缺省 = 没建（那一级照常提示）。
const hideoutUi = { list: null, loading: null };

function ensureHideoutFacilities() {
  // 空结果**不缓存**：原来 `if (hideoutUi.list)` 对 [] 也成立，于是主进程第一次读文件失败
  // （Windows 上价格刷新 rename 撞上读取）之后，设置页就永久显示「没加载出来」，
  // 只能重启软件。现在每次重新问主进程，它那边有 30 秒冷却 + 打开设置页强制重载的兜底。
  if (hideoutUi.list && hideoutUi.list.length) return Promise.resolve(hideoutUi.list);
  if (hideoutUi.loading) return hideoutUi.loading;
  hideoutUi.loading = (async () => {
    try {
      const list = await api.hideoutFacilities();
      hideoutUi.list = Array.isArray(list) ? list : [];
    } catch (e) {
      console.warn('藏身处设施清单读取失败', e);
      hideoutUi.list = [];
    } finally {
      hideoutUi.loading = null;   // 别让失败的 Promise 被后续调用复用
    }
    return hideoutUi.list;
  })();
  return hideoutUi.loading;
}

/** 当前进度属于哪个模式（进度还没初始化时退回 state.gameMode） */
function hideoutMode() {
  return normMode(quest.progressMode || state.gameMode);
}

async function saveHideoutLevel(mode, key, level) {
  try { await api.updateHideoutLevels(mode, { [key]: level }); }
  catch (error) { appDialog.alert(`藏身处等级保存失败：${error.message}`); }
  await renderHideoutLevels();
}

function renderPlayerSettings() {
  const mode = hideoutMode();
  const launch = () => { $('#settings-dialog').close(); return qsOpen('traders', mode); };
  mountPlayerStatusEditor($('#settings-player-inline'), {
    mode, compact: true, context: { playerStatus: state.cfg.playerStatusByMode?.[mode], gameEdition:state.cfg.gameEdition },
    traderName: id => globalThis.AquaDisplayNames.traderName(id, '', state.cfg?.communityNames !== false),
    api, onScan: launch,
    onSaved: saved => { state.cfg.playerStatusByMode = { ...state.cfg.playerStatusByMode, [mode]: saved.playerStatus }; },
  });
}
function profileStashLocked() {
  return ['黑边', '蓝边', '黑边+蓝边'].includes(state.cfg.gameEdition);
}

function renderProfile() {
  $('#nearQuestLimit').value = state.cfg.nearQuestLimit ?? 3;
  $('#trackNonFir').checked = state.cfg.trackNonFir !== false;
  for (const key of ['gameEdition', 'pveFaction', 'pvpFaction']) {
    $('#' + key).value = state.cfg[key] || (key === 'gameEdition' ? '' : 'USEC');
  }
  const locked = profileStashLocked();
  $('#stash-floor').hidden = !locked;
  for (const id of ['#settings-hideout-keep', '#prestige-keep-stash']) $(id).parentElement.hidden = locked;
}

async function renderHideoutLevels() {
  const box = $('#set-hideout-levels');
  if (!box) return;
  const list = await ensureHideoutFacilities();
  if (!list.length) {
    box.textContent = '藏身处数据没加载出来：读不到 data/market-dump.json。'
      + '等几秒再打开一次设置页（价格刷新会在后台重抓）；一直这样就把软件目录下 data 文件夹里的 market-dump.json 补回来。';
    return;
  }
  const mode = hideoutMode();
  let cfg;
  try { cfg = (await api.getHideoutLevels())[mode] || {}; }
  catch (error) { box.textContent = `藏身处等级读取失败：${error.message}`; return; }
  if (mode !== hideoutMode()) return;
  mountHideoutGrid(box, list, cfg, {
    stashLocked: profileStashLocked(),
    builtFirst: $('#set-facility-order').value === 'built',
    onChange: (key, level) => saveHideoutLevel(mode, key, level),
  });
}

let priceCatalog;
let selectedPriceItem;
let priceWrite = Promise.resolve();

function saveManualPrices(change) {
  priceWrite = priceWrite.catch(() => {}).then(async () => {
    const backpackPrices = change(state.cfg.backpackPrices || {});
    await api.setConfig({ backpackPrices });
    state.cfg.backpackPrices = backpackPrices;
    await renderManualPrices();
  }).catch(error => { $('#price-status').textContent = error.message; });
}

function updateManualPrice(mode, id, price) {
  return saveManualPrices(existing => {
    const values = { ...existing[mode] };
    if (price === null) delete values[id];
    else values[id] = price;
    return { ...existing, [mode]: values };
  });
}

function priceItemLabel(item) {
  const label = document.createElement('span');
  label.className = 'price-item';
  if (item?.icon && /^[a-zA-Z0-9_.-]+$/.test(item.icon)) {
    const icon = document.createElement('img');
    icon.alt = '';
    if (item.id) icon.dataset.itemDetail = item.id;
    icon.loading = 'lazy';
    icon.src = 'app://data/item-icons/' + item.icon;
    icon.onerror = () => { icon.hidden = true; };
    label.append(icon);
  }
  const name = document.createElement('span');
  name.textContent = item?.name || item?.short || item?.nameEn || item?.id || '';
  if (name.textContent) name.dataset.itemCopy = name.textContent;
  label.append(name);
  return label;
}

function selectPriceItem(item) {
  selectedPriceItem = item;
  $('#price-selection').hidden = !item;
  if (!item) return;
  $('#price-selected').replaceChildren(priceItemLabel(item));
  $('#price-value').value = state.cfg.backpackPrices?.[$('#price-mode').value]?.[item.id] || '';
  $('#price-value').focus();
}

function paintFoodOptions(config) {
  const panel = $('#food-options');
  panel.hidden = config.backpackKeepFood === false;
  $('#food-count').textContent = (config.backpackFoodExceptions || []).length;
  if (panel.open) renderFoodChoices();
}

async function renderFoodChoices() {
  const root = $('#food-items');
  const { items } = await loadPriceCatalog().catch(() => ({}));
  if (!items) { root.textContent = '本地物品目录暂不可用'; return; }
  const query = $('#set-food-query').value.trim().toLowerCase();
  const selected = new Set(state.cfg.backpackFoodExceptions);
  const choices = items.filter(item => item.propsType === 'ItemPropertiesFoodDrink'
    && [item.name, item.short, item.nameEn].join(' ').toLowerCase().includes(query));
  root.replaceChildren(...choices.map(item => {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = item.id;
    box.checked = selected.has(item.id);
    label.append(box, priceItemLabel(item));
    return label;
  }));
  if (!choices.length) root.textContent = '未找到匹配的吃喝';
}

async function saveFoodChoices(ids) {
  const patch = { backpackFoodExceptions: [...ids] };
  Object.assign(state.cfg, patch);
  $('#food-count').textContent = ids.size;
  await api.setConfig(patch);
  $('#settings-dialog').refreshPreview?.();
}

async function renderIgnoredItems() {
  const root = $('#ignored-items');
  if (!root) return;
  const ids = state.cfg.backpackIgnored || [];
  if (!ids.length) { root.textContent = '暂无忽略物品，在估值列表点击「忽略」即可添加。'; return; }
  const { byId } = await loadPriceCatalog();
  root.replaceChildren(...ids.map(id => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = (byId.get(id)?.name || id) + ' · 恢复';
    button.onclick = async () => {
      const backpackIgnored = state.cfg.backpackIgnored.filter(value => value !== id);
      await api.setConfig({ backpackIgnored });
      state.cfg.backpackIgnored = backpackIgnored;
      renderIgnoredItems();
    };
    return button;
  }));
}

function loadPriceCatalog() {
  return priceCatalog ||= fetch('app://data/economy-dump.json').then(res => res.json())
    .then(data => ({ items: data.items, categories:data.categories, byId: new Map(data.items.map(item => [item.id, item])) }))
    .catch(error => { priceCatalog = null; throw error; });
}

function loadOperationItems() {
  const dump = quest.dump;
  if (!dump || !state.cfg.showOperations) return;
  const request = loadPriceCatalog();
  request.then(({ items }) => {
    if (dump !== quest.dump || priceCatalog !== request || !state.cfg.showOperations) return;
    addOperationItems(dump, items);
    quest.operations?.refresh();
    syncQuestLayer();
    renderLegend();
  }).catch(() => {}); // 缺经济快照时继续使用任务目录。
}

async function renderManualPrices(pickId) {
  if (!$('#price-editor').open) return;
  try {
    const plans = pricePlans();
    $('#price-plan').replaceChildren(...plans.map(plan => new Option(plan.name, plan.id)));
    $('#price-delete').disabled = plans.length < 2;
    const { items, byId } = await loadPriceCatalog();
    const mode = $('#price-mode').value;
    const saved = state.cfg.backpackPrices?.[mode] || {};
    const root = $('#price-rows');
    const rows = Object.entries(saved).map(([id, price]) => [byId.get(id) || { id }, price]);
    rows.sort(([a], [b]) => (a.name || a.id).localeCompare(b.name || b.id, 'zh-CN'));
    root.replaceChildren();
    if (!rows.length) root.textContent = '当前模式还没有手动价。';
    for (const [item, price] of rows) {
      const row = document.createElement('div');
      row.className = 'price-row';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = '修改';
      edit.onclick = () => {
        $('#price-picker').hidden = false;
        selectPriceItem(item);
        renderManualPrices();
      };
      const value = document.createElement('span');
      value.textContent = Number(price).toLocaleString('zh-CN') + ' ₽';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '恢复自动价';
      remove.onclick = () => {
        if (selectedPriceItem?.id === item.id) selectPriceItem(null);
        updateManualPrice(mode, item.id, null);
      };
      row.append(priceItemLabel(item), value, edit, remove);
      root.append(row);
    }
    if ($('#price-picker').hidden) return;
    const query = queryTokens($('#price-search').value);
    const recent = lastMainState?.recentBackpack;
    const recentOnly = $('#price-filter').checked;
    const recentIds = new Set(recent?.mode === mode ? recent.ids : []);
    const results = $('#price-results');
    results.replaceChildren();
    if (query.length || recentOnly) {
      const matches = items.filter(item => (!recentOnly || recentIds.has(item.id)) &&
        matchFields(item, ITEM_SEARCH_KEYS, query)).slice(0, 30);
      for (const item of matches) {
        const row = document.createElement('div');
        row.className = 'price-row';
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '选用';
        button.setAttribute('aria-label', '选用' + item.name);
        button.onclick = () => selectPriceItem(item);
        row.append(priceItemLabel(item), button);
        results.append(row);
      }
      if (!matches.length) results.textContent = '没有匹配的物品。';
    }
    if (pickId && byId.has(pickId)) selectPriceItem(byId.get(pickId));
  } catch (error) {
    $('#price-status').textContent = '物品资料读取失败：' + error.message;
  }
}

const mirrorSettings = bindUpdateMirrors(document, api);

async function resetDisplayControls(fields) {
  const defaults = await api.getConfigDefaults();
  let patch = {};
  for (const prefix of ['miniGuide', 'nearbyGuide']) {
    if (fields.some(f => f.path === prefix + 'Size')) {
      for (const part of ['PositionB', 'SizeB', 'XB', 'YB']) patch[prefix + part] = defaults[prefix + part];
    }
  }
  if (fields.some(f => f.path === 'backpackKeepFood')) patch.backpackFoodExceptions = [];
  for (const field of fields) {
    const value = field.path.split('.').reduce((obj, key) => obj?.[key], defaults);
    if (value === undefined) continue;
    // setPath 返回新对象，忽略返回值会让双击数值和整组恢复都只写入空配置。
    patch = setPath(patch, field.path, value);
    clearTimeout(liveTimers.get(field.sel));
    liveTimers.delete(field.sel);
  }
  await api.setConfig(patch);
  state.cfg = mergeSettings(state.cfg, patch);
  applyPatchToViews(patch);
  for (const field of fields) {
    const el = $(field.sel);
    const value = field.path.split('.').reduce((obj, key) => obj?.[key], patch);
    if (value === undefined) continue;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value ?? '';
  }
  if (patch.backpackFoodExceptions) paintFoodOptions(state.cfg);
  syncRangeVals();
  $('#settings-dialog').refreshPreview?.();
}

// 第一项是当前方案。原有背包估价与 F3 始终从 backpackPrices 取值。
function pricePlans() {
  return [{ id: state.cfg.activePriceId || 'default', name: state.cfg.activePriceName || '默认',
    prices: state.cfg.backpackPrices || {} }, ...(state.cfg.otherPricePlans || [])];
}

async function applyPricePlans(plans) {
  const [active, ...otherPricePlans] = plans;
  const patch = { activePriceId: active.id, activePriceName: active.name, backpackPrices: active.prices, otherPricePlans };
  await api.setConfig(patch);
  Object.assign(state.cfg, patch);
  selectPriceItem(null);
  await renderManualPrices();
}

function bindLiveSettings() {
  const mark = $('#set-member-mark');
  mark.addEventListener('focus', () => mark.select());
  mark.addEventListener('click', () => mark.select());
  mark.addEventListener('compositionend', () => applyControlNow('#set-member-mark'));
  mark.addEventListener('blur', () => {
    if (mark.hasAttribute('aria-invalid')) {
      mark.removeAttribute('aria-invalid');
      mark.value = state.cfg.memberMark || '';
      previewRoom();
    }
  });
  $('#set-stash-sell-hints').addEventListener('change', e => {
    $('#set-stash-sell-first').disabled = !e.target.checked;
  });
  jsonTransfer($('#price-transfer'), 'prices', pricePlans, applyPricePlans);
  jsonTransfer($('#ignored-transfer'), 'ignored', () => state.cfg.backpackIgnored || [], async backpackIgnored => {
    await api.setConfig({ backpackIgnored });
    state.cfg.backpackIgnored = backpackIgnored;
    await renderIgnoredItems();
  });
  $('#price-plan').onchange = async e => {
    const id = e.target.value;
    await priceWrite;
    const plans = pricePlans();
    const active = plans.find(p => p.id === id);
    if (active) await applyPricePlans([active, ...plans.filter(p => p !== active)]);
  };
  $('#price-copy').onclick = async () => {
    await priceWrite;
    const name = $('#price-plan-name').value.trim();
    const plans = pricePlans();
    if (!name || plans.length >= 50 || plans.some(p => p.name === name)) {
      $('#price-status').textContent = '请输入不同的方案名，最多 50 个方案';
      return;
    }
    await applyPricePlans([{ id: crypto.randomUUID(), name, prices: plans[0].prices }, ...plans]);
    $('#price-plan-name').value = '';
  };
  $('#price-delete').onclick = async () => {
    await priceWrite;
    const plans = pricePlans();
    const before = JSON.stringify(plans);
    if (plans.length > 1 && await appDialog.confirm('删除当前方案「' + plans[0].name + '」？') &&
        before === JSON.stringify(pricePlans())) await applyPricePlans(plans.slice(1));
  };
  $('#price-editor').ontoggle = () => { if ($('#price-editor').open) renderManualPrices(); };
  $('#price-add').onclick = () => {
    $('#price-picker').hidden = !$('#price-picker').hidden;
    if (!$('#price-picker').hidden) $('#price-search').focus();
    renderManualPrices();
  };
  for (const id of ['price-filter', 'price-search', 'price-mode']) $('#' + id).oninput = () => {
    if (id === 'price-filter') api.setConfig({ backpackRecentOnly: $('#price-filter').checked });
    selectPriceItem(null);
    renderManualPrices();
  };
  $('#price-save').onclick = () => {
    const input = $('#price-value');
    const price = input.valueAsNumber;
    if (selectedPriceItem && Number.isSafeInteger(price) && input.reportValidity()) {
      updateManualPrice($('#price-mode').value, selectedPriceItem.id, price);
    }
  };
  $('#price-value').onkeydown = event => {
    if (event.key === 'Enter') { event.preventDefault(); $('#price-save').click(); }
  };
  $('#price-clear').onclick = async () => {
    await priceWrite;
    const before = JSON.stringify(pricePlans()[0]);
    if (await appDialog.confirm('清空所有模式的手动单价？此操作无法撤销。')) {
      if (before !== JSON.stringify(pricePlans()[0])) return appDialog.alert('手动单价或方案已变化，请重新核对。');
      selectPriceItem(null);
      saveManualPrices(() => ({ pve: {}, regular: {}, pvps: {} }));
    }
  };
  $('#food-options').ontoggle = () => { if ($('#food-options').open) renderFoodChoices(); };
  $('#set-food-query').oninput = renderFoodChoices;
  $('#food-items').onchange = ({ target }) => {
    const ids = new Set(state.cfg.backpackFoodExceptions);
    if (target.checked) ids.add(target.value);
    else ids.delete(target.value);
    saveFoodChoices(ids);
  };
  $('#food-clear').onclick = () => { saveFoodChoices(new Set()); renderFoodChoices(); };
  const reset = fields => resetDisplayControls(fields).catch(error => appDialog.alert('恢复默认失败：' + error.message));
  for (const card of document.querySelectorAll('#settings-dialog .settings-card')) {
    const fields = LIVE_FIELDS.filter(field => $(field.sel)?.closest('.settings-card') === card);
    if (!fields.some(field => ['range', 'number'].includes($(field.sel).type))) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'settings-card-reset';
    button.textContent = '恢复默认';
    button.onclick = () => reset(fields);
    // 标题只负责开合。恢复操作随正文一起折叠，避免键盘展开时误点重置。
    card.append(button);
  }
  for (const el of document.querySelectorAll('#settings-dialog input[type=range]')) {
    const b = document.createElement('b');
    b.className = 'range-val';
    b.title = '双击恢复默认';
    b.ondblclick = event => { event.preventDefault(); reset([fieldOf('#' + el.id)]); };
    el.insertAdjacentElement('afterend', b);
    el.addEventListener('input', () => updateRangeVal(el));
  }
  const threshold = $('#set-backpack-threshold');
  threshold.addEventListener('input', () => paintThresholdAmount(document, threshold.value));
  threshold.addEventListener('change', () => paintThresholdAmount(document, threshold.value));
  for (const f of LIVE_FIELDS) {
    const el = $(f.sel);
    if (!el) continue;
    const ev = liveEventFor(el);
    // 仅连续拖动需要节流，勾选或切换后立即关闭设置也要保留最后一次选择。
    el.addEventListener(ev, event => {
      if (el === mark && event.isComposing) return;
      scheduleLive(f.sel, el.type !== 'range');
    });
    if (el.type === 'range') el.addEventListener('change', () => {
      if (!liveTimers.has(f.sel)) return;
      clearTimeout(liveTimers.get(f.sel));
      liveTimers.delete(f.sel);
      applyControlNow(f.sel);
    });
  }
  // 自检 / CDP 验收用：把"设置页的每个控件都能立刻生效"变成可断言的东西
  window.__settings = {
    fields: LIVE_FIELDS,
    apply: (sel) => applyControlNow(sel),
    control: (sel) => { const el = $(sel); return el ? { type: el.type, tag: el.tagName, event: liveEventFor(el) } : null; },
  };
}

// ---------------------------------------------------------------------------
// 状态应用
// ---------------------------------------------------------------------------
let autoZoom = true;

function applyAutoZoom(v) { autoZoom = v !== false; }

/**
 * 上一次收到的完整主进程状态。
 *
 * 主进程现在只在配置**真的变了**（或这个窗口还没收到过全量）时才在广播里带 `config` ——
 * 位置更新、雷达状态这类高频广播不再重复克隆 20KB 的设置。所以这里必须把上次的
 * `config` 沿用到新 state 上，否则 `s.config.xxx` 全是 undefined，界面会瞬间空掉。
 */
let lastMainState = null;

/**
 * 沙箱崩溃兜底提示（用户 2026-11-26）：走了崩溃兜底（关沙箱）才显示，
 * 说明小地图为什么被切成方形、怎么恢复圆形。
 * **最多弹 2 次**（用户明确要求：别每次崩都弹一遍骚扰人），之后静默。
 */
function maybeShowSandboxBanner(flag) {
  if (!flag) return;
  const el = document.getElementById('sandbox-banner');
  if (!el || !el.classList.contains('hidden')) return;   // 没这元素 / 已经在显示
  let shown = 0;
  try { shown = Number(localStorage.getItem('sandboxBannerShown') || 0) || 0; } catch {}
  if (shown >= 2) return;                                 // 已经弹够两次，不再打扰
  try { localStorage.setItem('sandboxBannerShown', String(shown + 1)); } catch {}
  el.classList.remove('hidden');
}

/**
 * 沙箱问题**未解决**时的那条红色横幅（用户 2026-12-01："假如沙箱依旧报错，在打开软件后出现横幅"）。
 *
 * 跟 maybeShowSandboxBanner 的区别：
 *   - 那条：已经救回来了，只是解释"为什么变成了兼容模式"——可以静默、最多弹 2 次；
 *   - 这条：**没救回来**，用户下一步能不能用全靠他自己动手 —— 必须弹，且必须说清怎么办。
 *
 * 所以这里不设次数上限，只按 code 换文案（code 由主进程 sandboxTrouble() 判定）：
 *   launch-failed-sandbox-on   系统不让我们创建渲染进程，连"关沙箱"都没机会试
 *   sandbox-off-still-fails    沙箱已经关了还是失败 → 沙箱不是根因，方向要换
 */
const SANDBOX_TROUBLE_TEXT = {
  'launch-failed-sandbox-on': {
    title: '渲染进程被系统拦住了（沙箱仍未生效）',
    body: '程序还没能关掉沙箱来启动渲染进程，说明是系统层面在阻止创建进程，不是显卡问题。',
    how: '下一步：把本程序整个文件夹（含 <code>resources</code>）加入杀毒软件 / 安全卫士的白名单，'
      + '然后重启本程序；若装了组策略或"应用控制"，同样需要放行。',
  },
  'sandbox-off-still-fails': {
    title: '已关闭沙箱，但启动仍然失败',
    body: '这说明问题不在沙箱，而在更深一层（显卡驱动、系统组件或被安全软件拦截）。'
      + '程序已尝试清缓存和切换软件渲染。',
    how: '下一步：点「打开诊断」把最新的文件夹发给开发者；'
      + '也可以更新显卡驱动后，删除 <code>SunMap_data\\no-sandbox.flag</code> 和 '
      + '<code>gpu-crash.flag</code> 再启动，让程序重新用正常模式试一次。',
  },
};

function showSandboxTroubleBanner(trouble) {
  const el = document.getElementById('sandbox-trouble-banner');
  if (!el) return;
  if (!trouble) { el.classList.add('hidden'); return; }   // 问题已解决：收起来
  const t = SANDBOX_TROUBLE_TEXT[trouble.code] || {
    title: '沙箱问题仍未解决',
    body: '程序多次尝试自动恢复都没成功。',
    how: '下一步：点「打开诊断」把最新的文件夹发给开发者。',
  };
  const title = document.getElementById('sb-trouble-title');
  const body = document.getElementById('sb-trouble-body');
  const how = document.getElementById('sb-trouble-how');
  if (title) title.textContent = t.title;
  // body/how 里有 <code> 标签，所以走 innerHTML；内容全部来自本文件的常量，不含用户数据
  if (body) body.innerHTML = t.body;
  if (how) how.innerHTML = t.how;
  el.classList.remove('hidden');
  try { console.warn('[sandbox] 横幅：' + trouble.code + ' stage=' + (trouble.stage || '?')
    + ' failures=' + (trouble.failures || 0)); } catch {}
}

// ---------------------------------------------------------------------------
// 更新（用户 2026-12-01）
//
// 这里**只负责显示**：判断"有没有新版、能不能装、为什么失败"全部由主进程做，
// 渲染层不重复一遍逻辑 —— 否则两边一旦不同步，用户看到的就是"说有新版但按钮点了没反应"。
//
// 状态来自两处：
//   1. api.getUpdateState() —— 打开关于页时拉一次
//   2. api.onUpdateState()  —— 主进程主动推（下载进度、检查结果、安装中）
// 两条路写同一个 renderUpdateState()，所以不会打架。
// ---------------------------------------------------------------------------
const prestigePanel = createPrestigePanel($, api, () => normMode(state.gameMode ?? state.applyState?.gameMode), guardReset);
let prestigeEpochs = {};
let prestigeProfiles;
let prestigeDone = new Set();
const { completedPrestigeIds, withPrestigeDone } = globalThis.AquaPrestigeTasks;
function updatePrestigeDone() {
  const mode = normMode(quest.progressMode || state.gameMode);
  const next = completedPrestigeIds(quest.dump?.tasks || [], mode, prestigeProfiles);
  const changed = next.size !== prestigeDone.size || [...next].some(id => !prestigeDone.has(id));
  if (changed) prestigeDone = next;
  return changed;
}

function blockPrestigeTask(id) {
  if (!prestigeDone.has(id)) return false;
  const mode = quest.progressMode;
  const dialog = $('#prestige-task-notice');
  $('#prestige-task-message').textContent = `当前档案为 ${modeLabel(mode)} · ${prestigeProfiles[mode].prestigeLevel} 转，该任务默认已完成；如需更改，请前往转生档案调整转生档位。`;
  if (!dialog.open) {
    dialog.returnValue = '';
    dialog.addEventListener('close', () => {
      if (dialog.returnValue !== 'open') return;
      openSettings();
      showSettingsPage($('#settings-dialog'), 'levels');
      const button = $('#set-log-prestige');
      revealSetting(button);
      button.scrollIntoView({ block: 'center' });
      button.focus();
      prestigePanel.open();
    }, { once: true });
    dialog.showModal();
  }
  return true;
}

const UPDATE_ERROR_TEXT = {
  'no-history': '没有可回退的正式版本',
  'signature-missing': '缺少更新签名，已停止更新',
  'signature-format': '更新签名清单格式无效，已停止更新',
  'signature-invalid': '更新签名校验失败，已停止更新',
  'signature-file-mismatch': '更新包与签名不符，已停止更新并丢弃文件',
  'no-update-source': '所有更新源均不可用，请稍后重试',
  'source-too-slow': '下载源速度过低，请稍后重试',
  'invalid-asset-content': '下载源返回的内容不是更新包',
  'bad-release-asset': '发布记录中的更新包地址无效',
  'bad-json': '更新源返回了无效的版本信息',

  'check-failed': '检查失败，可能是网络问题（不影响使用，稍后再试）',
  'http-407': '代理需要认证，请检查代理客户端的设置',
  ERR_PROXY_AUTH_REQUESTED: '代理需要认证，请检查代理客户端的设置',
  ERR_PROXY_CONNECTION_FAILED: '连不上代理，请确认代理已启动，或在设置 → 更新网络中选择可用的连接方式',
  ERR_TUNNEL_CONNECTION_FAILED: '代理无法连接 GitHub，请检查代理的 GitHub 分流规则',
  ERR_SOCKS_CONNECTION_FAILED: 'SOCKS 代理连接失败，请检查代理地址和端口',
  ERR_MANDATORY_PROXY_CONFIGURATION_FAILED: '无法读取代理规则，请检查系统代理设置',
  timeout: '连接超时，请检查代理是否能访问 GitHub，或在设置 → 更新网络中选择可用的连接方式',
  'no-asset': '新版本已发布，但没找到对应的 zip 包，请点「打开发布页」手动下载',
  'download-failed': '下载失败，请检查网络后重试',
  'sha256-mismatch': '下载的文件校验不通过（可能被网络设备改过），已丢弃，请重试',
  'nothing-to-download': '还没有查到可下载的新版本，先点「检查更新」',
  'not-downloaded': '找不到已下载的更新包，请重新下载',
  'extract-failed': '解压更新包失败，请检查磁盘空间和目录写入权限，再点「重启并安装」',
  'plan-failed': '无法准备替换文件，请点「打开发布页」下载完整包，解压到新目录',
  'runner-failed': '更新器未能启动，请检查目录写入权限，或点「打开发布页」手动下载',
  'dev-mode': '开发模式下不能自动替换，请用打包版验证',
  busy: '正在忙（上一个更新操作还没结束），稍等一下',
  'apply-failed': '自动替换失败，请点「打开发布页」手动下载',
};

function renderUpdateState(u) {
  if (!u) return;
  state.update = u;
  if (u.current) {
    $('#about-ver').textContent = 'v' + u.current;
    $('#upd-current').textContent = 'v' + u.current;
  }
  $('#upd-latest-label').textContent = u.rollback ? '所选旧版' : '最新版本';
  $('#upd-latest').textContent = u.latest || u.lastResult === 'no-update'
    ? 'v' + (u.latest || u.current) : '—';
  const busy = !!(u.checking || u.downloading || u.applying);
  $('#upd-rollback').disabled = busy;
  const versions = $('#upd-versions');
  versions.hidden = !u.rollback || !u.versions?.length || !!u.ready;
  versions.disabled = busy;
  if (!versions.hidden && versions.dataset.list !== u.versions.join(',')) {
    versions.replaceChildren(...u.versions.map(v => new Option(`v${v}`, v)));
    versions.dataset.list = u.versions.join(',');
  }
  if (u.rollback && u.latest) versions.value = u.latest;
  $('#upd-cancel').hidden = !u.downloading;
  const progress = $('#upd-progress');
  const transfer = updateProgress(u.progress);
  progress.hidden = !u.downloading || !transfer.active;
  if (u.progress?.total) { progress.max = u.progress.total; progress.value = u.progress.got || 0; }
  else progress.removeAttribute('value');
  const btnCheck = $('#upd-check');
  const btnDl = $('#upd-download');
  const btnPage = $('#upd-page');
  const st = $('#upd-status');
  const notes = $('#upd-notes');

  // 检查按钮：检查/下载/安装期间都别让人重复点（会互相打断）
  if (btnCheck) {
    btnCheck.disabled = !!(u.checking || u.downloading || u.applying);
    btnCheck.textContent = u.checking ? '检查中…' : '检查更新';
  }
  // 「下载并安装」只在真的有包时出现 —— 平时藏起来，别给用户一个永远点不动的按钮
  if (btnDl) {
    btnDl.hidden = !u.latest || u.error === 'no-asset';
    btnDl.disabled = !!(u.downloading || u.applying || u.checking);
    if (u.applying) btnDl.textContent = '正在重启…';
    else if (u.downloading) {
      btnDl.textContent = transfer.button;
    } else if (u.ready) btnDl.textContent = u.rollback ? `重启并回退到 v${u.latest}` : '重启并安装';
    else if (u.rollback) btnDl.textContent = '下载所选旧版';
    else btnDl.textContent = u.error ? '重试下载' : '下载并安装';
  }
  if (btnPage) btnPage.disabled = false;

  // 状态行：按"最该说的一句话"排序 —— 出错 > 正在做事 > 结果
  if (st) {
    let text = '';
    let cls = 'hint';
    const errorText = UPDATE_ERROR_TEXT[u.error?.replace(/^net::/, '')];
    if (u.checking) text = '正在获取版本信息…';
    else if (u.error === 'cancelled') text = '已取消下载';
    else if (u.error === 'invalid-proxy') text = '请检查手动代理地址与端口';
    else if (u.lastResult === 'error' && u.error) {
      text = errorText || '获取版本信息失败，请检查网络后重试。';
      cls = 'hint warn';
    } else if (u.error && u.latest && !u.ready) {
      text = errorText || `下载失败：${u.error}`;
      cls = 'hint warn';
    } else if (u.error && (u.ready || errorText)) {
      text = errorText || UPDATE_ERROR_TEXT['apply-failed'];
      cls = 'hint warn';
    } else if (u.applying) {
      text = '正在替换文件，程序会自动重启…';
      cls = 'hint ok';
    } else if (u.downloading) {
      text = transfer.text;
    } else if (u.ready) {
      text = `v${u.latest} 已下载并通过校验，确认后重启软件。`;
      cls = 'hint ok';
    } else if (u.rollback) {
      text = '选择旧版并下载完整包。回退保留数据目录，旧版可能无法读取新设置，建议先备份。';
    } else if (u.latest) {
      text = `发现新版本 v${u.latest}`;
      cls = 'hint ok';
    } else if (u.lastResult === 'no-update') {
      text = '已经是最新版本';
      cls = 'hint ok';
    } else if (u.lastResult === 'error') {
      text = u.error ? (UPDATE_ERROR_TEXT[u.error] || `检查失败：${u.error}`) : '这次没查到（网络问题），不影响使用';
      cls = 'hint warn';
    } else {
      text = u.enabled === false
        ? '自动检查已关闭。点「检查更新」可以手动查一次（会联网）'
        : '启动时会自动检查（6 小时内不重复请求）';
    }
    st.textContent = text;
    st.className = cls;
  }
  // 更新说明：有新版才显示，太长就在框里滚
  if (notes) {
    const lines = Array.isArray(u.notes) ? u.notes : [];
    const list = $('#upd-note-list');
    const key = JSON.stringify(lines);
    if (list && list.dataset.notes !== key) {
      list.replaceChildren(...lines.map(text => {
        const item = document.createElement('li');
        item.textContent = text;
        return item;
      }));
      list.dataset.notes = key;
    }
    const time = $('#upd-date');
    const date = /^\d{4}-\d{2}-\d{2}(?=T|$)/.exec(u.publishedAt || '')?.[0] || '';
    time.dateTime = date;
    time.textContent = date;
    notes.hidden = !lines.length;
  }
}

async function queryVersions(history) {
  try {
    renderUpdateState(await api.checkUpdate({ force: true, history }));
  } catch {
    const st = $('#upd-status');
    st.textContent = '获取版本信息失败，请稍后重试。';
    st.className = 'hint warn';
    $('#upd-check').disabled = $('#upd-rollback').disabled = false;
  }
}

async function refreshUpdateState() {
  try {
    const u = await api.getUpdateState();
    renderUpdateState(u);
  } catch {}
}

/**
 * 点「下载并安装」/「重启并安装」：同一个按钮两段语义，按当前状态决定走哪条。
 * 分开做是因为"下载完自动装"会让用户在毫不知情的情况下重启 —— 必须他自己点。
 */
async function onUpdateDownloadClick() {
  const u = state.update || {};
  if (u.ready) {
    // 装之前再说一次：程序会关掉再起来，游戏里正在用的定位会中断
    const ok = u.rollback
      ? await appDialog.confirm(`从 v${u.current} 回退到 v${u.latest} 并重启软件？请先备份 SunMap_data。`)
      : await appDialog.confirm('现在重启并安装更新？\n程序会关闭并自动重新打开，正在显示的地图会重新加载。');
    if (!ok || !state.update?.ready || u.latest !== state.update.latest || u.rollback !== state.update.rollback) return;
    try {
      const result = await api.applyUpdate();
      if (result?.state) renderUpdateState(result.state);
      if (!result?.ok) appDialog.alert(UPDATE_ERROR_TEXT[result?.error] || UPDATE_ERROR_TEXT['apply-failed']);
    } catch {
      appDialog.alert(UPDATE_ERROR_TEXT['apply-failed']);
    }
    return;
  }
  try {
    const r = await api.downloadUpdate(u.rollback ? $('#upd-versions').value : undefined);
    if (r && r.state) renderUpdateState(r.state);
    if (r && !r.ok) {
      // 状态行已经写了原因，这里不再弹框打断
    }
  } catch (e) {
    appDialog.alert(`下载失败：${(e && e.message) || e}`);
  }
}

async function applyMainState(s) {
  if (!s) return;
  let prestigeDoneChanged = false;
  const priorEpochs = prestigeEpochs;
  const incomingEpochs = s.prestigeEpochs || {};
  const currentSnapshot = () => QUEST_MODES.every(mode => (incomingEpochs[mode] || 0) >= (prestigeEpochs[mode] || 0));
  if (currentSnapshot()) {
    prestigeEpochs = incomingEpochs;
    prestigePanel.setRecords(s.config?.prestigeByMode);
    if (s.config?.prestigeByMode) {
      const previousPrestige = prestigeProfiles?.[hideoutMode()]?.prestigeLevel;
      prestigeProfiles = s.config.prestigeByMode;
      if (previousPrestige !== prestigeProfiles?.[hideoutMode()]?.prestigeLevel) quest.operations?.refresh();
      prestigeDoneChanged = updatePrestigeDone();
    }
    if (s.questLogProgress !== undefined) state.questLogProgress = s.questLogProgress;
  }
  const questReset = s.questReset;
  const newReset = questReset && incomingEpochs[questReset.mode] > (priorEpochs[questReset.mode] || 0);
  const resetCurrentQuests = newReset && questReset.resetQuests && resetQuestProgress(questReset);
  if (newReset && questReset.resetStory) resetStoryProgress(questReset.mode);
  // 切图可能要 await，库存先按状态到达顺序切模式，立即收起上一模式的按钮。
  if (s.gameMode !== undefined) questInventory.setMode(s.gameMode);
  // 暂时不弹（用户 2026-11-26）：提示条先关掉，小地图切方形的逻辑保留。
  // 想恢复：把下面这行取消注释即可（函数和 DOM/CSS 都还在）。
  // maybeShowSandboxBanner(s.sandboxFallback);
  // 沙箱问题**没救回来**时单独弹一条红色的（用户 2026-12-01）。
  // 跟上面那条不同：那条是"已经好了，解释一下"；这条是"没好，你得动手"。
  if (s.sandboxTrouble !== undefined) showSandboxTroubleBanner(s.sandboxTrouble);
  const hasConfig = s.config !== undefined;
  // F8 在主窗口执行。已打开的独立大地图也要更新进度，不能等下一次切档。
  const progressChanged = BIGMAP && hasConfig && currentSnapshot() && syncBigMapProgress(s.config?.quests, s.gameMode);
  // 两个窗口都能打开剧情步骤。一端勾选后，另一端只需同步剧情分组，避免回写旧进度。
  if (s.config?.story?.byMode && story.byMode && !story.saving && currentSnapshot()) {
    const incoming = JSON.stringify(s.config.story.byMode);
    if (incoming !== JSON.stringify(lastMainState?.config?.story?.byMode) &&
        incoming !== JSON.stringify(serializeStoryByMode(story.byMode))) {
      story.byMode = loadStoryByMode(s.config.story, s.gameMode);
      applyStoryProgress(s.gameMode ?? story.progressMode);
      refreshStoryProgressView();
    }
  }
  if (!hasConfig) {
    // 增量广播：补回上次的 config
    if (lastMainState && lastMainState.config) s = { ...s, config: lastMainState.config };
    else {
      // 极端情况（窗口刚重载、主进程还没发过全量）：主动要一次，别让界面空着
      try { s = { ...s, config: await api.getConfig() }; } catch { s = { ...s, config: {} }; }
    }
  }
  if (lastMainState?.position && s.position === null) {
    if (routeActive) clearTaskRoute('position-lost');
  }
  const recentChanged = s.recentBackpack && JSON.stringify(lastMainState?.recentBackpack) !== JSON.stringify(s.recentBackpack);
  const previousState = lastMainState;
  lastMainState = s;
  if (hasConfig || s.gameMode !== undefined) {
    if (fieldReview) fieldReview.update(s.config ?? state.cfg, s.gameMode ?? state.gameMode);
    if (hasConfig && view.setLegacyPassPoints(s.config?.legacyPassPoints) && view.detail) renderLegend();
  }
  gameInputUI?.update(s.gameInputHealth, s);
  if (s.config) {
    if (hasConfig) paintFieldSettings(document, s.config, state.cfg);
    if (hasConfig) {
      state.cfg.autoRaidMap = s.config.autoRaidMap !== false;
      state.cfg.autoSquadMap = s.config.autoSquadMap === true;
      state.cfg.autoFloor = s.config.autoFloor !== false;
      state.cfg.gameMode = s.config.gameMode || 'auto';
      $('#set-auto-floor').checked = state.cfg.autoFloor;
      $('#set-game-mode').value = state.cfg.gameMode;
      syncModeButtons();
      const hide = s.config.quests?.hidePeerMapCounts === true;
      if (hide !== quest.ui.hidePeerMapCounts) {
        quest.ui.hidePeerMapCounts = hide;
        $('#set-hide-peer-map-counts').checked = hide;
        renderMapSelect();
      }
    }
    if (hasConfig && Object.hasOwn(s.config, 'trackStoryQuests') && s.config.trackStoryQuests !== state.cfg.trackStoryQuests) {
      state.cfg.trackStoryQuests = s.config.trackStoryQuests;
      $('#set-track-story').checked = s.config.trackStoryQuests === true;
      refreshStoryTracking();
    }
    if (Object.hasOwn(s.config, 'showOperations')) {
      const changed = state.cfg.showOperations !== s.config.showOperations;
      state.cfg.showOperations = s.config.showOperations;
      $('#quest-operations').hidden = s.config.showOperations !== true;
      if (changed) {
        if (s.config.showOperations) loadOperationItems();
        quest.operations?.syncLog();
        syncQuestCategories();
        refreshQuestCounts();
        syncQuestLayer();
        renderLegend();
      }
    }
    if (s.config.carryAccess && state.cfg.carryAccess !== s.config.carryAccess) {
      state.cfg.carryAccess = s.config.carryAccess;
      syncCarryAccess(s.config.carryAccess);
    }
    for (const key of ['raidImmersive', 'carryPosition', 'carryRaidPosition', 'memberMark', 'gameOnlyHotkeys', 'gameImeGuard', 'gameImeRaidOnly', 'rememberRecognitionTab', 'routeExitOnlyHotkey', 'routeInspectHotkey', 'routeInactiveHotkey', 'guideToggleHotkey', 'guidePresetHotkey']) {
      if (Object.hasOwn(s.config, key)) state.cfg[key] = s.config[key];
    }
    state.cfg.positionedShotDir = s.config.positionedShotDir;
    state.cfg.alwaysShowImport = s.config.alwaysShowImport;
  }
  syncRaidLayout(s);
  $('#btn-import').hidden = hideScreenshotImport(state.cfg, s.gameInputHealth?.shots);
  if (recentChanged && $('#price-filter').checked) renderManualPrices();
  const raidRoleChanged = state.raidRole !== (s.raidRole ?? null);
  state.raidRole = s.raidRole ?? null;
  if (!BIGMAP) {
    const role = $('#raid-role');
    const actual = state.raidRole;
    role.value = actual || '';
    const name = actual === 'scav' ? 'Scav' : actual === 'pmc' ? 'PMC' : '待识别';
    renderStatusAuto('role', s.autoRaidRole !== false, '本局角色日志或可判定角色的撤离点');
    $('#st-role-value').textContent = name;
    $('#st-role-value').dataset.role = actual || '';
  }
  if (Object.hasOwn(s, 'raidExtracts')) state.raidExtracts = s.raidExtracts;
  if (hasConfig) {
    applyRolePatch(s.config);
    // 雷达窗口、顶栏和独立录键 IPC 都能修改设置，重开对话框也要用最新值。
    for (const key of ['miniAutoCenter', 'miniNearestExtract', 'miniRouteTerrain', 'miniVisible', 'miniSize', 'miniSizeHotkeys',
      'miniSizeUpHotkey', 'miniSizeDownHotkey', 'bigMapHotkey', 'raidStallAlerts']) {
      if (Object.hasOwn(s.config, key)) state.cfg[key] = s.config[key];
    }
    if (s.config.miniSize != null && $('#settings-dialog').open && document.activeElement !== $('#set-mini-size')) {
      $('#set-mini-size').value = s.config.miniSize;
      updateRangeVal($('#set-mini-size'));
      $('#settings-dialog').refreshPreview?.();
    }
    for (const key of ['libraryTheme', 'libraryFontSize']) {
      if (Object.hasOwn(s.config, key)) state.cfg[key] = s.config[key];
    }
    syncAppearance?.(state.cfg);
    if (s.config.nameSchemes !== undefined && JSON.stringify(state.cfg.nameSchemes) !== JSON.stringify(s.config.nameSchemes)) {
      state.cfg.nameSchemes = s.config.nameSchemes;
      applyPatchToViews({ nameSchemes: state.cfg.nameSchemes });
    }
    const backpackSettings = new Set(LIVE_FIELDS.map(field => field.path.split('.')[0])
      .filter(key => key.startsWith('backpack') || ['excludedEquipment', 'protectFirNeeds', 'protectNonFirNeeds'].includes(key)));
    for (const key of ['backpackFoodExceptions','backpackPrices','activePriceName','activePriceId','otherPricePlans','backpackRecentOnly',
      'stashSellHints','stashSellFirst','f3Display','questFaction','questEdition','raidMinutes','raidWarningMode','keepRaidTrail','healthPosition','resetAutoShot']) {
      backpackSettings.add(key);
    }
    if (s.config.backpackIgnored && JSON.stringify(s.config.backpackIgnored) !== JSON.stringify(state.cfg.backpackIgnored)) {
      state.cfg.backpackIgnored = s.config.backpackIgnored;
      renderIgnoredItems();
    }
    const backpackPatch = Object.fromEntries([...backpackSettings]
      .flatMap(key => Object.hasOwn(s.config || {}, key) ? [[key, s.config[key]]] : []));
    Object.assign(state.cfg, backpackPatch);
    if (Object.hasOwn(s.config || {}, 'playerStatusByMode')) {
      const mode = normMode(state.gameMode);
      const before = state.cfg.playerStatusByMode?.[mode];
      state.cfg.playerStatusByMode = s.config.playerStatusByMode;
      if (quest.dump && JSON.stringify(before) !== JSON.stringify(state.cfg.playerStatusByMode?.[mode])) renderQuestCarry();
    }
    if ($('#settings-dialog').open) paintGuideKeys(s.config);
    const displayPatch = {};
    for (const key of ['default3D','atlasSatellite','atlasContainers','routeDisplayMode','hiddenToolbarButtons','routeUseDelta','rightClickAction','rulerMode','rangeRings','rangeStep','rangeMax',
      'offFloorStyle','routeHudEnabled','routeHudX','routeHudY','routeHudScale',
      'sniperScavNormal', 'machineGunNormal', 'markerPins', 'mascotBoss', 'mascotBossUnlocked', 'mascotPaused', 'mascotCompanions',
      'mascotHealth', 'mascotTreasure', 'mascotHealthShowAll', 'mascotHealthFollow', 'mascotHealthCooldownMinutes', 'mascotHealthStatuses',
      'showTrader', 'bossAreas', 'miniSpawnGuide', 'miniSpawnRadius', 'keyHighlightSec', 'raidShotWindowSec',
      'nearbyGuideSizeB', 'nearbyGuidePositionB', 'nearbyGuideXB', 'nearbyGuideYB',
      'nearbyGuideSize', 'nearbyGuidePosition', 'nearbyGuideX', 'nearbyGuideY', 'nearbyGuideOpacity',
      'nearbyReminders', 'carryReminder', 'privateQuests', 'showPveCoopExtracts', 'extractPreferences']) {
      if (Object.hasOwn(s.config || {}, key) && JSON.stringify(state.cfg[key]) !== JSON.stringify(s.config[key])) displayPatch[key] = s.config[key];
    }
    for (const key of ['communityNames', 'showHostCallouts', 'profitableConversionHints']) {
      if (Object.hasOwn(s.config || {}, key) && (state.cfg[key] !== false) !== (s.config[key] !== false)) {
        displayPatch[key] = s.config[key];
      }
    }
    Object.assign(state.cfg, displayPatch);
    applyPatchToViews(displayPatch);
  }
  if (hasConfig && Object.hasOwn(s.config || {}, 'memberColor')) {
    state.cfg.memberColor = s.config.memberColor;
    renderRoomColors();
  }
  // 识物被禁用时按 F3（用户 2026-11-26）：错误音 + 顶部横幅，别让用户对着转圈干等
  if (s.ocrDisabledAt && s.ocrDisabledAt !== lastOcrDisabledAt) {
    lastOcrDisabledAt = s.ocrDisabledAt;
    if (!state.cfg || state.cfg.sound !== false) beep('error');
    const banner = document.getElementById('ocr-disabled-banner');
    if (banner) {
      banner.classList.remove('hidden');
      clearTimeout(banner._hideTimer);
      banner._hideTimer = setTimeout(() => banner.classList.add('hidden'), 5000);
    }
  }
  // 底图模式：'tiles' = 卫星图，其余 = 抽象图（用户 2026-11-24）
  view.renderMode = state.cfg?.mapRenderMode === 'tiles' ? 'tiles' : 'svg';
  syncRenderModeSwitch();
  // 雷达窗口里那个「居中」按钮改的是同一份配置（api.setConfig({miniAutoCenter})）。
  // 主进程广播新 config 时，把设置页的勾同步过来 —— 否则两边永远对不上
  // （用户 2026-11-23："小地图的人居中与设置中跟随人物不同步"）。
  // 小地图显示器选择（用户 2026-11-26）：列表变了才重建，避免每秒重排 DOM
  if (Array.isArray(s.displays) && $('#set-mini-display')) {
    const sel = $('#set-mini-display');
    const sig = s.displays.map((d) => d.id).join(',');
    if (sel.dataset.sig !== sig) {
      sel.dataset.sig = sig;
      sel.innerHTML = '<option value="">跟随窗口位置（默认）</option>' + s.displays.map((d) =>
        `<option value="${d.id}">${d.label}${d.primary ? '（主屏）' : ''} ${d.w}×${d.h}</option>`).join('');
    }
    sel.value = s.config && s.config.miniDisplayId != null ? String(s.config.miniDisplayId) : '';
  }
  // 软件缩放倍率：顶栏 + 设置页两个选择器一起同步（用户 2026-11-26）
  // 值不在选项里（老配置存过 1.75/2）就退回 100%，避免下拉框空白
  if (s.config && $('#set-ui-scale')) {
    const el = $('#set-ui-scale');
    el.value = String(s.config.uiScale || 1);
    if (!el.value) el.value = '1';
  }
  if (s.config && $('#set-mini-auto-center')) {
    $('#set-mini-auto-center').checked = s.config.miniAutoCenter !== false;
  }
  // 标点：从主进程 state 回灌（程序重启 / 别的窗口改过）。值没变就别重绘覆盖层。
  const remotePin = s.rightPin || null;
  const curPin = view.rightPin;
  const samePin = rightPinSignature(remotePin) === rightPinSignature(curPin);
  if (!samePin) {
    applyingRemotePin = true;
    try { view.setRightPin(remotePin); } finally { applyingRemotePin = false; }
  }
  const wantedId = s.mapId;

  // 0a) 战局提示音：主进程按日志判定（开始匹配 / 匹配到了 / 进图倒计时最后几秒）。
  // 截图定位、队友位置、换图都没有提示音 —— 这里只认主进程广播的 raidAlert。
  if (state.cfg.raidStallAlerts === false) $('#raid-stall-banner').classList.add('hidden');
  if (s.raidStallAlert && s.raidStallAlert.at !== state.lastStallAlertAt) {
    state.lastStallAlertAt = s.raidStallAlert.at;
    if (state.cfg.raidStallAlerts !== false && Date.now() - s.raidStallAlert.at < 15000) {
      $('#raid-stall-message').textContent = s.raidStallAlert.message;
      $('#raid-stall-banner').classList.remove('hidden');
    }
  }
  if (s.raidAlert && s.raidAlert.at && s.raidAlert.at !== state.lastAlertAt) {
    state.lastAlertAt = s.raidAlert.at;
    // 只响"刚刚发生"的：窗口重载/应用启动时拿到的历史状态不该突然来一声
    if (Date.now() - s.raidAlert.at < 5000 && state.cfg.sound !== false) beep(s.raidAlert.kind);
  }

  // 0a-2) 三狗提醒（用户 2026-11-22，仅 PVE）：主进程判完广播过来，这里响一声 + 弹窗。
  // **必须放在 applyMainState 里** —— 它是状态推送的唯一入口；放进 applyPatchToViews
  // 只有"用户改设置"时才会走到（第一版就是这么写错的，主进程日志都打了、界面没反应）。
  if (s.goonAlert && s.goonAlert.at && s.goonAlert.at !== goonShownAt) {
    goonShownAt = s.goonAlert.at;
    try { sessionStorage.setItem('goonShownAt', String(goonShownAt)); } catch {}
    // 大地图窗口只用来看整张图，不弹三狗提醒（用户报每次开大地图都弹一遍）；
    // 但 goonShownAt 照记，这样主界面/别的窗口不会再为同一条 at 弹。
    if (!BIGMAP) showGoonAlert(s.goonAlert);
  }
  // 0) 房间状态与队友（顶栏胶囊 + 地图上的队友标记 + 右侧"房间成员"图例）
  const statusNow = s.room ? s.room.status : null;
  const justOnline = statusNow === 'online' && state.roomStatusPrev !== 'online';
  // 先按"此刻谁在房间里"过滤共享内容：离场队友的标注/勾选不再画到图上，
  // 也一起从任务面板的「谁勾选」与图例统计里消失（他回来时同一份数据立刻又能显示）。
  // 不做这一步的后果就是用户报的那条："人退出房间了，标注还挂在图上，右边却没他的图例"。
  // 同一局的独立大地图也要立即跟随主窗的参与及代带变更，不能等下一局才清点。
  if (BIGMAP && currentSnapshot() && Array.isArray(s.questLocations)) {
    const key = JSON.stringify([s.questEpoch,s.mapId,s.questLocations]);
    if (quest.locationKey !== key) {
      quest.locationKey = key;
      quest.locations = { mapId:s.mapId, locations:s.questLocations };
      state.roomQuestsSig = null;
    }
  }
  if (BIGMAP && s.questEpoch === state.questEpoch && currentSnapshot() &&
      (Array.isArray(s.questSkipped) || Array.isArray(s.questCarried))) {
    const changed = (set, ids) => Array.isArray(ids) && (set.size !== ids.length || ids.some(id => !set.has(id)));
    const peerSkipped = s.routeResume?.peerSkipped || [];
    if (changed(quest.peerSkipped, peerSkipped) || changed(quest.hiddenObjectives, s.questSkipped) || changed(quest.carried, s.questCarried)) {
      quest.peerSkipped = new Set(peerSkipped);
      quest.hiddenObjectives = new Set(s.questSkipped ?? quest.hiddenObjectives);
      quest.carried = new Set(s.questCarried ?? quest.carried);
      const target = selectedQuestTarget && quest.tasksById?.get(selectedQuestTarget.taskId)?.objectives?.[selectedQuestTarget.index];
      if (target && quest.hiddenObjectives.has(target.id)) clearQuestLocation(false, true);
      state.roomQuestsSig = null;
    }
  }
  if (s.questEpoch !== state.questEpoch) {
    routeMemoryEpoch = null;
    if (routeActive) clearTaskRoute('map-change');
    directMarker = null;
    routeMarkers.clear();
    routeEnd = undefined;
    if (selectedQuestTarget) clearQuestLocation(false);
    state.questEpoch = s.questEpoch;
    quest.operations?.restore();
    searchKeys.clear();
    foundKeys.clear();
    declinedPickups.clear();
    quest.keyRoutes = [];
    syncKeySearch();
    clearTimeout(nearbyTimer);
    nearbyTimer = null;
    skippedRouteTasks.clear();
    routeStopDecisions.clear();
    quest.peerSkipped = new Set(s.routeResume?.peerSkipped);
    quest.hiddenObjectives = new Set(s.questSkipped || []);
    quest.carried = new Set(s.questCarried || []);
    state.roomQuestsSig = null;
    if (quest.dump) refreshQuestCardForMap(true);
  }
  state.room = pruneRoomToOnline(s.room);
  restoreMemberSelection();
  state.roomStatusPrev = statusNow;
  renderRoomStatus(state.room);
  applyRoomView(state.room);
  const resetExtracts = $('#reset-raid-extracts');
  resetExtracts.hidden = !state.raidExtracts;
  const transits = state.detail?.transits?.filter(t => state.raidExtracts?.mapId === state.detail.id &&
    state.raidExtracts.transitIds?.includes(t.id)) || [];
  const extracted = state.raidExtracts?.mapId === state.detail?.id ? state.raidExtracts?.entries || [] : [];
  const available = extracted.filter(e => e.status === 'available').length;
  resetExtracts.textContent = extracted.length ? `复位撤离点 · 可用 ${available}/${extracted.length}` : '复位撤离点';
  const extractMode = s.gameMode ?? state.gameMode;
  resetExtracts.title = ['清除本局识别结果', ...extracted.map(e => {
    const label = { available: '可用', conditional: '有条件', unavailable: '不可用' }[e.status];
    const exit = state.detail?.extracts?.find(x => x?.id === e.id);
    return label + ' · ' + (extractName(exit, extractMode, state.raidRole) || e.id);
  }), ...transits.map(t => `转移点 · ${t.description}`)].join('\n');
  view.setRaidContext({ raidRole: state.raidRole, mode: extractMode,
    showPveCoopExtracts: state.cfg.showPveCoopExtracts, raidExtracts: state.raidExtracts, extractPreferences: state.cfg.extractPreferences });
  $('#status-mode').value = extractMode;
  $('#st-mode-value').textContent = modeLabel(extractMode);
  renderStatusAuto('mode', state.cfg.gameMode === 'auto', '游戏模式日志');
  renderStatusAuto('map', state.cfg.autoRaidMap !== false, state.cfg.autoSquadMap ? '进图日志或组队预选' : '进图日志');
  $('#auto-squad-map').checked = state.cfg.autoSquadMap === true;
  const extractSig = JSON.stringify([state.raidExtracts, state.raidRole, extractMode, state.cfg.showPveCoopExtracts, state.cfg.extractPreferences]);
  if (extractSig !== state.raidExtractsSig) {
    state.raidExtractsSig = extractSig;
    if (routeActive) renderTaskRoute();
  }

  // 0c) 本机服务端（设置页「启动服务端」的状态行）：主进程推过来就直接画，
  // 不用等下一次 2 秒轮询 —— 点完按钮立刻能看到结果。
  // 设置页没开就不碰 DOM（状态每 200ms 推一次，没必要白写节点）
  if (s.server !== undefined) {
    state.server = s.server;
    const dlg = $('#settings-dialog');
    if (dlg && dlg.open) renderServerState(s.server);
  }
  // 0c) OCR 查价快捷键的注册结果（改了键、或者键被别人占用都靠它反映到设置页）
  if (s.ocrHotkey !== undefined) state.ocrHotkey = s.ocrHotkey;
  renderOcrHotkey();
  // 小地图开关快捷键
  if (s.miniHotkey !== undefined) state.miniHotkey = s.miniHotkey;
  if (s.routeToggleHotkey) state.routeToggleHotkey = s.routeToggleHotkey;
  if (s.routeCompleteHotkey) state.routeCompleteHotkey = s.routeCompleteHotkey;
  if (s.routeInspectHotkey) state.routeInspectHotkey = s.routeInspectHotkey;
  if (s.routeInactiveHotkey) state.routeInactiveHotkey = s.routeInactiveHotkey;
  if (s.guideToggleHotkey) state.guideToggleHotkey = s.guideToggleHotkey;
  if (s.guidePresetHotkey) state.guidePresetHotkey = s.guidePresetHotkey;
  if (s.routeExitOnlyHotkey) state.routeExitOnlyHotkey = s.routeExitOnlyHotkey;
  renderMiniHotkey();
  // 刚连上（含重连、渲染层重载后重新挂上）：把当前这张图上我画过的标注补发一遍。
  // 补发必须由渲染层做 —— 它手里才是实时的标注列表：主进程那份要等 600ms 防抖才收到，
  // 正好在这窗口里进房的话，那一笔就永远传不出去（此前就是这么漏的）。
  if (justOnline) pushMyAnnosToRoom();

  // 1) 地图切换
  if (wantedId && !mapLoaded(wantedId)) {
    publishRouteHud(null);
    try {
      const entry = state.maps.find((m) => m.id === wantedId) || null;
      // 同一张图可能同时有两次状态推送（换图广播 + 手动 selectMap），两次都去加载的话
      // 后完成的那次 setMap 会把视口重置成"整图适配" —— 正好把「在地图上查看」刚聚焦好的
      // 视野抢走（表现就是"跨图跳转没反应，同图跳转正常"）。所以按 id 合并成一次加载。
      if (!mapLoadInFlight || mapLoadInFlight.id !== wantedId) {
        atlas.before({ id: wantedId });
        const p = loadMapDetail(entry, s.mapKey);
        mapLoadInFlight = { id: wantedId, promise: p };
        p.then(() => { if (mapLoadInFlight && mapLoadInFlight.promise === p) mapLoadInFlight = null; },
          () => { if (mapLoadInFlight && mapLoadInFlight.promise === p) mapLoadInFlight = null; });
      }
      const resolved = await mapLoadInFlight.promise;
      if (lastMainState?.mapId !== wantedId || lastMainState.questEpoch !== s.questEpoch) return;
      if (resolved) {
        const previousMapId = state.detail?.id;
        state.detail = resolved;
        applyRoomView(state.room);
        if (previousMapId !== resolved.id) refreshQuestCardForMap();
        // 换图了：上张图的闸坐标画到新图上就是一条乱线（坐标空间不同）
        view.clearSwitchLink();
        $('#empty-hint').classList.remove('show');
        renderMapSelect();
        renderFloorPicker();
        renderLegend(); // 立交桥的图例里会多一行「室内地名」，切图时必须重画
      }
    } catch (e) { console.error('map load failed', e); }
  } else if (!wantedId && state.maps.length) {
    $('#empty-hint').classList.add('show');
  }
  // 1b) 资料库跳转过来的目标点：图装好了才聚焦（否则 focusWorld 拿不到投影）
  applyPendingFocus();
  lootRoute.load(currentMapId(), normMode(s.gameMode || state.gameMode));


  // 2) 玩家位置（切图期间也能更新）
  let checkMarkerArrival = false;
  if (isRoutePoint(s.position) && view.detail) {
    const prev = view.player;
    const isNewPos = !prev || Math.abs(prev.x - s.position.x) > 0.001 || Math.abs(prev.z - s.position.z) > 0.001;
    // 「新的一次定位」以主进程 positionAt 为准：每处理一张新截图都会刷新它，
    // 所以站着没动、坐标一样也算（和雷达共用同一套判定）。
    const nextPosAt = (s.positionAt != null && Number.isFinite(Number(s.positionAt))) ? Number(s.positionAt) : null;
    const isNewLocationEvent = isNewLocation(lastPosAt, nextPosAt, prev, s.position, true);
    checkMarkerArrival = isNewLocationEvent && s.raidMapId === currentMapId() && !BIGMAP;
    if (nextPosAt != null) lastPosAt = nextPosAt;
    view.setPlayer(s.position, s.quaternion, s.headingDeg);
    view.setTrail(s.trail);
    if (isNewLocationEvent) updatePositionCounts();
    // 自动居中开着时，拖动地图只是临时往旁边看；新的一次定位必须把跟随接回来，
    // 否则界面显示「自动居中」开着、实际拖动一次之后就永远不再跟随（用户报的）。
    // 标注模式例外：正在画的时候地图不能被定位拽走。
    if (isNewLocationEvent && !view.drawMode) {
      view.setViewMode({ follow: true });
    }
    // 最近撤离点指引（迷路核心）
    view.raidExtracts = state.raidExtracts;
    view.speed = sampleSpeed(s);
    if (isNewPos && autoZoom && !view.userZoomed) {
      // 定位自动缩放：以玩家为中心显示约 130m 跨度
      // 用户手动调过这张图的倍率（或这张图有记录）时让路 —— 否则每次定位都覆盖他的设定，
      // 表现就是"调好的倍率一走动就没了，重启也没恢复"。
      const proj = view.getProjection();
      if (proj) {
        const p = proj.project(s.position.x, s.position.z);
        const probe = proj.project(s.position.x + 65, s.position.z);
        const probeZ = proj.project(s.position.x, s.position.z + 65);
        const perMeterX = Math.hypot(probe.x - p.x, probe.y - p.y) / 65;
        const perMeterZ = Math.hypot(probeZ.x - p.x, probeZ.y - p.y) / 65 || perMeterX;
        const perMeter = Math.max(perMeterX, perMeterZ);
        const w = $('#map-root').getBoundingClientRect().width || 1200;
        if (perMeter > 0.0001) {
          view.view.scale = Math.min(60, Math.max(0.01, (w / 130) / perMeter));
          view.setViewport({ ...view.getViewport() });
        }
      }
    }
  } else if (s.position === null && view.player) {
    // 新一局（进图日志清空了位置）：抹掉上一局的玩家点与轨迹，撤离指引也复位
    view.clearPlayer();
    updatePositionCounts();
    sampleSpeed(s);
    lastPosAt = null; // 下一张截图是新一轮的「第一次定位」
  }
  if (state.guidePresetB !== !!s.guidePresetB || state.guideHidden !== !!s.guideHidden) {
    state.guidePresetB = !!s.guidePresetB;
    state.guideHidden = !!s.guideHidden;
    if ($('#settings-dialog').open) paintGuideKeys(s.config || state.cfg);
    nearbySpawnCard?.setLayout(globalThis.guidePreset(state.cfg, state.guidePresetB));
    $('#nearby-spawn-card').classList.toggle('guide-suppressed', state.guideHidden);
  }
  restoreTaskRoute(s);
  syncRouteLeader(s);
  // 位置可单独到达。OO、阵营与地图加载也要刷新，不能依赖下一次玩家移动或路线重绘。
  if (view.player && state.detail) updateTravelStatus(s);
  updateRaidClock(s, view);

  // 开关和距离等主进程接收配置后再重算，避免首张攻略图被旧开关拒收。路线回写不触发重算。
  const routePositionKey = view.player && JSON.stringify([currentMapId(), view.player.x, view.player.y, view.player.z, view.speed,
    state.cfg.miniSpawnGuide, state.cfg.miniSpawnRadius, state.raidRole, state.questEpoch]);
  if (routePositionKey !== lastRoutePositionKey || (checkMarkerArrival && routeActive && routeMarkers.size)) {
    lastRoutePositionKey = routePositionKey;
    if (routeActive && isRoutePoint(view.player)) {
      view.cancelRouteStartPick('position');
      routeStart = routePoint(view.player, '当前位置');
    }
    renderTaskRoute(false, checkMarkerArrival);
  }

  // 3) 普通状态广播不重放上次识别的高度。图集有独立楼层编号，也要等下一次定位才恢复跟随。
  const floor = nextStatusFloor(view, s, previousState);
  if (floor && view.detail) {
    if (view.atlasLevels) view.atlasLevels.select(floor);
    else view.setFloor(floor);
  }
  applyPendingQuestTarget();
  applyPendingStoryPin(); // 在楼层广播后选剧情目标层，避免刚聚焦又被旧楼层覆盖
  syncFloorPicker();
  renderFloorStatus();

  // 4) 状态栏
  if (state.detail) {
    $('#st-map').textContent = `地图: ${mapNameOf(state.detail.id)}`;
    const source = { logs: '游戏日志', manual: '手动选择', squad: '组队预选', startup: '上次打开', 'screenshot-check': '截图校验' };
    $('#st-source').textContent = '地图来源: ' + (source[s.lastMapSource] || '-');
  }
  // 游戏模式要落进 state：设置里"当前生效"那行、任务卡"需求物资市值"（按 OFF 偏移取价）
  // 读的都是 state.gameMode。以前只在这里用参数 s.gameMode 画状态栏、没回写，
  // 结果那两处永远是 undefined —— 设置里那行是空的，任务卡的市值一律按 PVP 价算。
  const modeChanged = s.gameMode !== undefined && normMode(state.gameMode) !== normMode(s.gameMode);
  if (s.gameMode !== undefined) {
    const prevMode = state.gameMode;
    state.gameMode = s.gameMode;
    // 换模式 = 换一整套任务进度（勾选 / 已完成 / 不想做/失败）和藏身处等级：
    // 三套模式是三份独立存档（用户 2026-11-12："PVP/PVE/PVPS 的任务和藏身处等级分开处理"）。
    // 只换集合不够 —— 地图上的任务点、图例计数、底栏「本图要带」都得跟着重画。
    if (normMode(prevMode) !== normMode(s.gameMode)) {
      applyQuestMode(normMode(s.gameMode));
      renderTaskRoute();
    }
  }
  if (!BIGMAP && modeChanged && view.detail) void refreshGoonStatus(view.detail.key);
  renderGoonStatus();
  if (s.gameModeSource !== undefined) state.gameModeSource = s.gameModeSource;
  if (s.gameModeDetail !== undefined) state.gameModeDetail = s.gameModeDetail;
  if (questShot.stage === 'review' && (modeChanged || QUEST_MODES.some(m => priorEpochs[m] !== prestigeEpochs[m]))) {
    if (questShot.stash && (questShot.tab === 'stash' || questShot.mixed)) questShot.stash.refreshMode();
    else qsUpdateActions();
  }
  // 切图等待期间到达的新切点有优先权，旧快照不能把上一世的任务加回来。
  if (s.questLogProgress !== undefined && currentSnapshot()) {
    applyQuestLogProgress(s.questLogProgress);
    if (!BIGMAP && quest.ui?.logSync !== false) prestigePanel.suggest(s.questLogProgress);
  }
  const raidProgressChanged = currentSnapshot() && applyQuestRaidBoundary(s.questRaidBoundary);
  if (resetCurrentQuests || prestigeDoneChanged || progressChanged || raidProgressChanged) {
    refreshQuests();
    refreshQuestCardForMap(true);
    questInventory.refresh();
    qlRepaintSoon();
    if (!BIGMAP) publishQuestPlan();
  }
  syncPreflight(s);
  if (s === lastMainState) updateSquadPreview(s);
  if (raidRoleChanged) { renderQuestCarry(); refreshQuestCounts(); }
  // HUD 和队友的可用出口可在原地更新。只刷新任务图层和图例，避免重建任务列表。
  const questExitSig = JSON.stringify([state.raidRole, extractMode, state.cfg.showPveCoopExtracts,
    questExitIds(s.mapId, state.raidExtracts, state.room?.peers)]);
  if (questExitSig !== state.questExitSig) {
    state.questExitSig = questExitSig;
    if (state.detail && quest.dump) { quest.lastDrawn = syncQuestLayer(); renderLegend(); }
  }
  if (hasConfig || modeChanged) refreshQuestRequirementPanels();
  // 设置页开着时，「当前生效」那行要跟着变（点模式按钮 / 日志判定变了都立刻看得到）。
  // 设置页没开就别碰 DOM —— 这个广播可能每 2 秒来一次。
  if (s.gameMode !== undefined || s.gameModeSource !== undefined) {
    const dlg = $('#settings-dialog');
    if (dlg && dlg.open) {
      renderGameModeNow();
      if (modeChanged || resetCurrentQuests || prestigeDoneChanged || progressChanged) refreshChoiceSettings();
    }
  }
  const lw = s.logWatcherStatus, sw = s.shotWatcherStatus;
  const logEl = $('#st-log'), shotEl = $('#st-shot');
  if (lw) {
    logEl.textContent = lw.state === 'watching' ? '日志已连接' : '日志未连接';
    logEl.title = '打开游戏日志目录设置 · ' + (lw.session || lw.state);
    logEl.className = lw.state === 'watching' ? 'ok' : 'bad';
  }
  if (sw) {
    shotEl.textContent = `截图: ${sw.state === 'watching' ? '监听中' : sw.state}`;
    shotEl.className = sw.state === 'watching' ? 'ok' : 'err';
  }

  // 5) 小地图雷达真实状态（进程侧的健康检查结果），避免"按钮显示开着但其实窗口已经没了"
  if (s.miniStatus) {
    const ms = s.miniStatus;
    const running = ms.enabled && ms.alive && ms.visible && !ms.crashed;
    // 设置页那个"启用小地图雷达"复选框也必须跟着真实状态走：
    // 顶栏按钮点开雷达时只改了主进程的 settings，渲染层这份 cfg 是旧的，
    // 不记一份真的就会出现"雷达开着、设置里却是没勾"（用户以为勾选逻辑坏了）
    state.miniEnabled = !!ms.enabled;
    const btn = $('#btn-mini');
    btn.classList.toggle('active', !!ms.enabled);
    btn.title = ms.enabled
      ? (running ? '小地图雷达运行中（点击关闭）' : '小地图雷达异常，点击恢复')
      : '显示/隐藏圆形小地图';
    if (ms.enabled && !running) {
      btn.classList.add('warn');
      console.warn('[mini] 状态异常，主进程看门狗会自动重建：', JSON.stringify(ms));
    } else {
      btn.classList.remove('warn');
    }
    // 快捷键调过大小：设置页开着就把滑块跟着挪（否则滑块写着 300、实际是 380）
    const dlg = $('#settings-dialog');
    const sizeEl = $('#set-mini-size');
    if (dlg && dlg.open && sizeEl && ms.bounds) sizeEl.value = String(ms.bounds.width);
  }

  // 6) 地图变了 -> 任务侧边栏跟着切到"本图"（勾选状态与跨图保留无关，不动）
  const mapId = state.detail ? state.detail.id : null;
  if (mapId !== quest.lastMapId) refreshQuests();
}

function onPlayerSettled(pos, heading) {
  $('#st-pos').textContent = pos ? `位置: ${pos.x.toFixed(1)}, ${pos.y?.toFixed(1) ?? '-'}, ${pos.z.toFixed(1)}` : '位置: -';
  $('#st-heading').textContent = heading ? `朝向: ${Math.round(heading.yawDeg)}°` : '朝向: -';
  renderFloorStatus();
}
/**
 * maps-dump.json 只加载一次（6MB 的文件每次切图都 fetch+parse，会反复分配几十 MB 临时对象，
 * 塔科夫本身吃内存，这种抖动没必要）。
 * 失败时把缓存清掉，下次切图还能重试。
 */
let mapsDumpPromise = null;
function loadMapsDump() {
  if (!mapsDumpPromise) {
    mapsDumpPromise = loadMapsWithPass()
      .catch((e) => { mapsDumpPromise = null; throw e; });
  }
  return mapsDumpPromise;
}

// setMap 先换底图再等图标，期间 state.detail 仍是旧图。快速回跳时要核对两处。
function mapLoaded(id) {
  return state.detail?.id === id && view.detail?.id === id && mapLoadInFlight?.id !== id;
}

let baseSwitch = 0;
async function loadMapDetail(entry, mapKey, switching = 0) {
  try {
    const json = await loadMapsDump();
    const detail = json.maps.map((m) => m.detail).find((d) => d.id === entry?.id)
      || json.maps.map((m) => m.detail).find((d) => d.key === mapKey);
    if (!detail) { $('#empty-hint').classList.add('show'); return null; }
    let svgText = null;
    if (detail.svgPath) {
      const file = detail.svgPath.split('/').pop();
      try { svgText = await (await fetch(`app://data/maps/${file}`)).text(); } catch (e) { console.warn('SVG 缺失', file, e); }
    }
    // 没有 SVG 的图（实验室/迷宫/破冰船）用本地瓦片当底图；有没有下过由主进程扫盘告诉我们
    const meta = entry || state.maps.find((m) => m.key === detail.key) || null;
    // 快速 A → B → A 时，B 的 SVG 可能最后才回来，不能再覆盖当前地图和路线。
    if (lastMainState?.mapId && lastMainState.mapId !== detail.id) return null;
    if (switching && switching !== baseSwitch) return null;
    const previous = switching && view.detail?.id === detail.id ? view.getViewport() : null;
    atlas.before(detail);
    await view.setMap(detail, svgText, { tileDirs: meta?.tiles || null });
    if (view.detail !== detail || (lastMainState?.mapId && lastMainState.mapId !== detail.id)) return null;
    if (switching && switching !== baseSwitch) return null;
    if (previous) view.setViewport(previous);
    calloutUI.sync();
    if (!BIGMAP) void refreshGoonStatus(detail.key);
    // 地图真画出来了：撤掉"正在加载…"兜底（用户 2026-11-25 的黑屏保护）
    const bootHint = document.getElementById('boot-hint');
    if (bootHint) bootHint.classList.add('hidden');
    // 底图真正换完再刷新「卫星图/抽象图」按钮：state 广播时 state.detail 还是上一张图，
    // 早刷就会"慢一拍"（用户 2026-11-24 报的：切到实验室按钮还在）。
    // 这张图实际有哪些底图，在这里就确定了（不必等 state.maps 到位）
    state.renderAvail = {
      svg: !!svgText,
      tiles: !!(meta && meta.tiles && Object.keys(meta.tiles).length),
    };
    atlas.loaded(detail);
    syncRenderModeSwitch();
    // 楼层选择器 + 「卫星图只有一层」提示，在这里统一刷（用户 2026-11-25）：
    // 以前只有"切地图"那条路径刷，切换卫星图/抽象图走的是同一个 loadMapDetail 却没有
    // 回调刷新，所以提示永远不出现。
    renderFloorPicker();
    // 换图就把上一张图的剧情图钉清掉：它存的是世界坐标，留在新图上会指到莫名其妙的地方
    if (!previous) {
      view.clearStoryPin();
      view.setTrackedStoryPins([]);
    }
    // 换图后上一次手动选的层未必存在（海关的 3 层到灯塔就没有）—— 没有就回"自动"
    if (view.floor !== 'auto' && !(view.floors || []).some((l) => l.key === view.floor)) view.setFloor('auto');
    // 手动标注也按地图分开注入（换图不会串味）
    const annos = anno.store[detail.id] || [];
    view.setAnnotations(annos);
    // 房间同步的基准 = 这张图"当前已有的"标注：之后新增/删除都是相对它算 diff
    anno.sent = { mapId: detail.id, byId: new Map(annos.filter((s) => s && s.id).map((s) => [s.id, s])) };
    return detail;
  } catch (e) {
    console.error('loadMapDetail failed', e);
    return null;
  }
}

/**
 * 楼层下拉。楼层清单由 MapView 统一算好（view.floors）—— SVG 底图按 svgLayer、
 * 瓦片底图按图层名，两边共用一份 key，避免选下去找不到对应图层。
 *
 * 为什么是下拉框而不是一排按钮：破冰船有 16 层甲板（原站按船体分段各一张瓦片图），
 * 铺成按钮能把顶栏撑成两行。只有一层时整块收起来，没得选就别占地方。
 */
/** 楼层的显示名：破冰船那种英文甲板名给中文，其余原样（映射表在 common/floor-names.js） */

function renderStatusAuto(key, enabled, evidence) {
  const title = enabled ? '自动已开启，手选后收到新的' + evidence + '时再更新。点击关闭'
    : '自动已关闭，点击恢复跟随' + evidence;
  for (const button of [$('#st-' + key + '-auto'), $('#' + key + '-auto')]) {
    if (!button) continue;
    button.setAttribute('aria-pressed', String(enabled));
    button.title = title;
  }
}

function nextStatusFloor(view, s, previous) {
  const atlas = view.atlasLevels;
  const selected = atlas?.selected || view.floor;
  const enabled = s.config?.autoFloor !== false;
  let next = selected;
  if (enabled && (previous?.config?.autoFloor === false || previous && s.position && s.positionAt !== previous.positionAt)) {
    next = 'auto';
  } else if (!atlas && (s.mapId !== previous?.mapId || s.floor !== previous?.floor)) {
    next = s.floor || 'auto';
  }
  if (!enabled && next === 'auto') next = atlas?.active || pickFloorLayer(view) || view.floors?.[0]?.key;
  return next === selected ? null : next;
}

function renderFloorPicker() {
  if (state.cfg.autoFloor === false && view.atlasLevels?.selected === 'auto') view.atlasLevels.select(view.atlasLevels.active);
  renderFloorStatus();
  const sel = $('#floor-select');
  const hint = $('#floor-hint');
  const layers = view.atlasLevels?.items || view.floors || [];
  sel.disabled = $('#st-floor').disabled = layers.length <= 1;
  sel.title = $('#st-floor').title = !layers.length ? '暂无楼层信息' : layers.length === 1 ? '当前地图只有一个楼层' : '切换楼层';
  sel.innerHTML = layers.map(l => `<option value="${escapeHtml(l.key)}" title="${escapeHtml(floorLabel(l.name))}">${escapeHtml(floorLabel(l.name))}</option>`).join('');
  syncFloorPicker();
  // 卫星图只有一层、但抽象图其实有多层（立交桥/海岸线：瓦片源只做了地面层）：
  // 在「卫星图/抽象图」按钮左边给条说明（用户 2026-11-25）。
  if (hint) {
    const d = view.detail || state.detail || {};
    const svgLayerCount = 1 + ((d.layers || []).length);
    if (!view.atlasLevels && view.tiles && layers.length === 1 && svgLayerCount > 1) {
      hint.textContent = (d.name || '这张图') + '卫星图只有一层';
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
      hint.textContent = '';
    }
  }
}

/**
 * 大地图头部（用户 2026-11-23）：**当前地图名放大** + 楼层按钮。
 *
 * 顶栏在大地图里是藏起来的，所以地图名和楼层选择得在这儿另给一份。
 * 楼层按钮直接复用 pickFloor()（和顶栏下拉框同一条路：渲染层立刻生效 + 上报主进程），
 * 否则手动选的层会被下一次状态广播按回 'auto'。
 */
function renderBigmapHead() {
  if (!BIGMAP) return;
  const nameEl = $('#bigmap-name');
  const floorsEl = $('#bigmap-floors');
  if (!nameEl || !floorsEl) return;

  const detail = state.detail || view.detail;
  nameEl.textContent = (detail && detail.name) || '';

  const layers = view.atlasLevels?.items || view.floors || [];
  if (layers.length <= 1) {
    // 只有一层也照常显示（用户 2026-11-25：不要让楼层选择消失），禁用即可
    const only = layers[0];
    floorsEl.innerHTML = '<button type="button" disabled>' + escapeHtml(only ? floorLabel(only.name) : '自动') + '</button>';
    return;
  }
  const cur = view.atlasLevels?.selected || view.floor || 'auto';
  const btn = (key, label) => '<button type="button" data-floor="' + escapeHtml(key) + '"' + (key === cur ? ' class="active"' : '') + '>' + escapeHtml(label) + '</button>';
  floorsEl.innerHTML = btn('auto', '自动 · ' + (view.atlasLevels?.label || currentFloor(detail, view.player))) + layers.map((l) => btn(l.key, floorLabel(l.name))).join('');
  for (const b of floorsEl.querySelectorAll('button')) {
    b.addEventListener('click', () => {
      pickFloor(b.getAttribute('data-floor'));
      renderBigmapHead();   // 立刻换高亮，不等下一次广播
    });
  }
}

// ---------------------------------------------------------------------------
// 立交桥的「室内地名」（商场店名）单独一行图例
// ---------------------------------------------------------------------------

/**
 * 当前是不是立交桥（detail.key 是稳定的，别按显示名猜）。
 *
 * 立交桥 77 条地名里 63 条是商场店铺（IDEA / Goshan / OLI / Mantis…），叠在一起把地图糊住；
 * 剩下 14 条是户外（车库 A~D、发电站、破墙、坡道、货物集装箱区），这些要留着。
 * 渲染层按高度把它们拆成两组（map-view.js 的 isUpperLabel），**只有立交桥**在图例里
 * 多给一行「室内地名」来单独关它 —— 其它图（工厂/实验室的楼上房间名）保持原样一行「地名」。
 *
 * 开关状态走 cfg.markerToggles.labelUpper，和图例里其它勾选框同一条通道：
 * 落盘、雷达同步、重绘全都是现成的，不用新增配置项。
 */
function isInterchangeMap() {
  return /interchange/i.test(String((state.detail && state.detail.key) || ''));
}

/** 把下拉框对齐到当前楼层（'auto' 或某个图层 key） */
function syncFloorPicker() {
  const sel = $('#floor-select');
  if (!sel) return;
  const want = view.atlasLevels?.active || pickFloorLayer(view);
  sel.value = want || '';
  if (sel.selectedIndex < 0 && sel.options.length) {
    sel.value = view.baseLayer || '';
    if (sel.selectedIndex < 0) sel.selectedIndex = 0;
  }
  renderBigmapHead();   // 楼层变了（换图/自动切层/别处选了层）头部高亮跟着走
}

/** 状态栏的楼层文案（手动选层后立刻刷新，不用等下一次状态广播） */
function renderFloorStatus() {
  const name = view.atlasLevels?.label || currentFloor(view.detail, view.player, view.floor);
  renderStatusAuto('floor', state.cfg.autoFloor !== false, '截图定位');
  $('#st-floor-value').textContent = name;
}

/** 用户在下拉框里选了一层：渲染层立刻生效，同时告诉主进程 */
function pickFloor(value) {
  if (value === 'auto' && state.cfg.autoFloor === false) api.setConfig({ autoFloor: true });
  // 上游的地下二层等编号只在这组底图内有效，不能覆盖抽象图和雷达的图层键。
  if (view.atlasLevels?.select(value)) {
    renderFloorStatus();
    syncFloorPicker();
    return;
  }
  view.setFloor(value);
  renderFloorStatus();
  // 必须上报主进程：否则下一次状态广播（位置更新 / 配置变更 / 房间事件）会把 floor
  // 按回它那份旧值（一直是 'auto'），表现为"手动选的层马上自己跳回自动"
  api.setFloor(value);
}

// ---------------------------------------------------------------------------
// 标记信息卡片
// ---------------------------------------------------------------------------
function enableLinkedSwitch(marker) {
  const key = marker?.switchToggle;
  if (!key || view.groupVisible(key)) return;
  // 旧存档可能整类关闭，仅为当前闸写例外，不打开同层或其他地图的开关。
  const patch = { markerToggles: { [key]:true } };
  view.setMarkerToggles(patch.markerToggles);
  state.cfg = mergeSettings(state.cfg, patch);
  api.setConfig(patch).catch(() => {});
  renderLegend();
}

function showInfoCard(m) {
  selectAtlasMarker(view,m);
  const laboratory = state.detail?.key === 'the-lab';
  if ((laboratory && m.group.startsWith('extract_')) || m.group === 'switch') {
    const floor = view.markerFloorSelection(m);
    if (floor) {
      pickFloor(floor);
      syncFloorPicker();
      storyToast('已切换到' + floorLabel((view.atlasLevels?.items || view.floors).find(layer => layer.key === floor)?.name || floor));
    }
  }
  const switchMarker = m.switchTo ? view.linkedSwitch(m.switchTo) : null;
  if (switchMarker || m.switchToggle) enableLinkedSwitch(switchMarker || m);
  const card = $('#info-card');
  view.clearSwitchLink();
  // 撤离点 → 闸 的黄色虚线（用户 2026-11-16："点击需要拉闸的撤离点图标时……
  // 将撤离点和闸之间加一个连线，黄色的虚线就行"）。只有人工表里登记过的撤离点
  // 才带 switchTo，其余标记这里是空操作。跨图不画（表本身就是按图分的）。
  if (m && m.switchTo) {
    view.setSwitchLink({ from: { x: m.x, z: m.z }, to: m.switchTo, label: m.switchLabel || '' });
  } else if (m && Array.isArray(m.extractTo) && m.extractTo.length) {
    // 反过来：点的是**闸**，画到它能开的撤离点（用户 2026-11-16："点闸不会显示线"）。
    // 一个闸通常只开一个撤离点，多开的时候几条一起画。
    view.setSwitchLink({
      from: { x: m.x, z: m.z },
      to: m.extractTo.map((e) => ({ x: e.x, z: e.z })),
      label: m.condition || '',
    });
  }
  const pos = view.player;
  const dist = pos ? Math.hypot(m.x - pos.x, m.z - pos.z) : null;
  const keyIcon = view.keyMarkerIcon?.(m.group);
  card.innerHTML = `
    <button class="close" id="info-close" title="关闭详情">×</button>
    <h4>${keyIcon ? `<img class="info-key-icon" src="app://data/icons/${escapeHtml(keyIcon)}" alt="">` : ''}${escapeHtml(m.shortLabel || m.label)}</h4>
    ${m.tactical ? tacticalCard(m, escapeHtml) : m.keyId ? '' : `<div class="row">类型: ${groupLabel(m.group)}</div>`}
    ${m.seasonHint ? `<div class="row"><b>赛季规则</b>　${escapeHtml(m.seasonHint)}</div>` : ''}
    ${(m.condition || m.isRandomExtract) ? `<div class="row"><b>撤离条件</b>：
      ${m.isRandomExtract ? '<span class="tag-random" title="不保证每局都能用">随机</span>' : ''}
      ${escapeHtml(m.condition || '不保证每局可用（随机撤离点）')}</div>` : ''}
    ${!m.keyId && m.floorText ? `<div class="row">楼层: ${escapeHtml(m.floorText)}${m.offFloor ? '<span class="muted"> · 不在当前楼层</span>' : ''}</div>` : ''}
    ${m.tactical || m.keyId ? '' : `<div class="row">坐标: ${m.x.toFixed(1)}, ${Number.isFinite(m.y) ? m.y.toFixed(1) : '-'}, ${m.z.toFixed(1)}</div>`}
    ${!m.keyId && dist != null ? `<div class="row">距你: ${dist.toFixed(0)} 米</div>` : ''}
    ${m.passNote ? `<div class="row"><b>位置</b>　${escapeHtml(m.passNote)}</div>` : ''}
    ${m.fieldSource ? `<div class="row muted">${escapeHtml(m.fieldSource)}</div>` : ''}
    ${m.keyId ? '<div id="key-acq" class="key-acq"><div class="row muted">正在读取开锁信息…</div></div>' : ''}
    ${m.fieldGuide ? `<div class="row"><b>${m.group === 'atlasContainer' ? '数据来源' : '寻找装饰球'}</b>　${escapeHtml(m.fieldGuide)}</div>`
      : m.tactical || m.keyId ? '' : `<div class="row">${escapeHtml(m.label)}</div>`}`;
  mountAlignment(card,view,m,refreshAlignedRoute);
  if (m.group === 'freeDoor') {
    const id = state.detail.id, doorId = m.door.id;
    const editor = mountDoorEditor(card,m.door,state.cfg.freeDoorNames?.[id]?.[doorId], async value => {
      if (state.detail.id !== id) return;
      const freeDoorNames = updatedDoorNames(state.cfg.freeDoorNames,id,doorId,value);
      const target = 'freeDoor:' + id + ':' + (value || m.door.room || '未命名');
      const patch = {freeDoorNames};
      for (const group of ['markerToggles','labelToggles']) {
        const toggles = state.cfg[group];
        if (toggles?.[m.doorToggle] != null && toggles[target] == null)
          patch[group] = {[target]:toggles[m.doorToggle]};
      }
      try {
        await api.setConfig(patch);
        state.cfg = mergeSettings(state.cfg,patch);
        if (patch.markerToggles) view.setMarkerToggles(patch.markerToggles);
        if (patch.labelToggles) view.setLabelToggles(patch.labelToggles);
        view.setFreeDoorNames(freeDoorNames);
        renderLegend();
        const next = view.markersOfGroup('freeDoor',true).find(mark=>mark.door.id===doorId);
        if (state.detail.id===id && next && editor.isConnected) showInfoCard(next);
      } catch { storyToast('未能保存门名，请重试'); }
    });
  }
  if (isRoutePoint(m) && fixedLegendGroup(m.group)) {
    const directions = document.createElement('div');
    directions.className = 'marker-directions';
    const detail = state.detail;
    if (m.extractIds) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'info-route-end';
      // 详情可能跨越阵营切换、识别更新或改为跟随队长，不能沿用打开时的出口。
      const currentExit = () => detail === state.detail && routeActive && !state.leaderRoute &&
        !$('#route-summary').classList.contains('loot-only') && routeExitForMarker(m, routeOptions);
      button.syncExit = () => {
        const exit = currentExit();
        button.hidden = !exit;
        if (!exit) return;
        button.disabled = !directMarker && routeEnd?.exitKey === exit.exitKey;
        const label = button.disabled ? '当前顺路终点' : '设为顺路终点';
        if (button.textContent !== label) button.textContent = label;
        button.title = exit.caption;
      };
      button.onclick = () => {
        const exit = currentExit();
        if (exit) selectRouteEnd(exit);
      };
      button.syncExit();
      directions.append(button);
    }
    for (const [label, via] of [['导航到这里', false], ['加入顺路', true]]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.onclick = () => { if (detail === state.detail) navigateMarker(m, via); };
      directions.append(button);
    }
    const video = m.passType && passVideo(detail?.key);
    if (video) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = '本图找点视频 · C_and_N';
      button.title = '在哔哩哔哩查看 S2 路线参考，视频与图中点位可能有出入';
      button.onclick = () => api.openExternal(video);
      const space = document.createElement('button');
      space.type = 'button';
      space.textContent = 'C_and_N 的空间';
      space.onclick = () => api.openExternal('https://space.bilibili.com/355236271');
      directions.append(button, space);
    }
    card.append(directions);
  }
  if (switchMarker) {
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'row';
    jump.textContent = '查看拉闸点 · ' + switchMarker.shortLabel;
    jump.addEventListener('click', () => {
      const floor = view.markerFloorSelection(switchMarker);
      if (floor) pickFloor(floor);
      syncFloorPicker();
      view.revealSwitch(switchMarker);
      focusWorld(switchMarker.x, switchMarker.z);
      showInfoCard(switchMarker);
    });
    card.append(jump);
  }
  if (m.bossInfo || m.group === 'cultist') {
    const cultist = m.group === 'cultist' || /cultist|sectant/i.test(m.boss || '');
    const id = cultist ? 'cultist-priest' : m.boss;
    const info = state.detail?.bosses?.find(entry => entry.boss?.normalizedName === id);
    const section = document.createElement('section');
    section.className = 'boss-summary';
    const avatar = document.createElement('img');
    avatar.className = 'boss-avatar';
    avatar.alt = m.shortLabel || m.label;
    if (view.costumes) {
      avatar.src = 'app://data/icons/' + bossCostume(id);
      section.append(avatar);
    }
    const useCommunityNames = state.cfg?.communityNames !== false;
    const displayNames = globalThis.AquaDisplayNames;
    const locations = m.bossInfo?.locName && m.wikiDetails?.bossKey ? [displayNames.locationName(state.detail?.id, m.bossInfo.locName, useCommunityNames)] :
      [...new Set((info?.spawnLocations || []).map(loc => displayNames.locationName(state.detail?.id,
        useCommunityNames ? (zoneLabel(loc.spawnKey || loc.name) || loc.name) : loc.name, useCommunityNames)).filter(Boolean))];
    const odds = info?.spawnChance ?? m.bossInfo?.chance;
    const candidates = m.wikiDetails?.bossKeys?.length > 1
      ? m.wikiDetails.bossKeys.map(key => displayNames.bossName(key, info?.boss?.name, useCommunityNames)).join(' / ') : '';
    const notes = [candidates && '可能出现 · ' + candidates, locations.length && `可能区域 · ${locations.join(' / ')}`,
      Number.isFinite(odds) && `快照刷新率 ${Math.round(odds * 100)}%`,
      (m.bossInfo?.nightOnly || cultist) && '夜间留意，具体时段以 Wiki 为准',
      m.wikiDetails?.areaPoints ? '虚线为中文 Wiki 标注的出生范围。' :
      !m.wikiDetails?.description?.includes('全图刷新') && '虚线为估算范围，缺少样本时按点位周边约 30 米提示。'];
    for (const text of notes.filter(Boolean)) {
      const line = document.createElement('div');
      line.textContent = text;
      section.append(line);
    }
    const wikiId = m.bossInfo?.wikiId || state.detail?.bossPoints?.find(p => p.name === m.wikiDetails?.name)?.bossId;
    const links = document.createElement('div');
    const linkOptions = { type: 'boss', slug: id, id: wikiId, en: m.wikiDetails?.wikiEn };
    const openExternal = url => api.openExternal(url);
    appendWikiButtons(links, linkOptions, openExternal);
    section.append(links);
    card.querySelector('h4').after(section);
    const wikiContent = document.createElement('div');
    wikiContent.className = 'qg-wrap qg-rich boss-wiki-details';
    const keys = m.wikiDetails?.bossKeys?.length > 1 ? m.wikiDetails.bossKeys : [id];
    const mapKey = state.detail?.key;
    card.append(wikiContent);
    void loadBossDetails().then(snapshot => {
      if (!wikiContent.isConnected) return;
      const pages = keys.map(key => ({
        key, page: findBossDetails(snapshot, key, keys.length === 1 ? wikiId : null, mapKey),
      }));
      const avatarUrl = keys.length === 1 && bossWikiMediaUrl(pages[0].page?.avatar);
      if (!avatar.src && avatarUrl) {
        avatar.src = avatarUrl;
        section.prepend(avatar);
      }
      if (keys.length === 1 && pages[0].page && !wikiId) {
        links.replaceChildren();
        appendWikiButtons(links, { ...linkOptions, id: pages[0].page.wikiId }, openExternal);
      }
      appendBossDetails(wikiContent, pages, {
        displayName: (key, fallback) => displayNames.bossName(key, fallback, useCommunityNames),
        openExternal,
      });
    });
  }
  if (!m.keyId) appendWikiDetails(card, m.wikiDetails, (url) => api.openExternal(url), openReferenceImage, openQuestCatalogItem);
  for (const [season, kind] of [['S2', m.passType], ['S1', m.legacyItem]]) {
    const id = kind?.itemId;
    if (!id) continue;
    const row = document.createElement('div');
    row.className = 'info-actions';
    const text = document.createElement('span');
    text.textContent = season + ' · ' + kind.name;
    row.append(text);
    card.append(row);
    api.itemWiki(id).catch(() => null).then(en => {
      if (row.isConnected) appendWikiButtons(row, {type:'item', id, en}, url => api.openExternal(url));
    });
  }
  if (m.passType && view.detail===state.detail) {
    const detail = state.detail, mode=state.gameMode;
    appendPassPoint(card,{view, marker:m, mode, dirs:state.maps?.find(entry=>entry.id===detail.id)?.tiles,
      current:()=>state.detail===detail && mode===state.gameMode,
      openExternal:url=>api.openExternal(url), openCapture:(...args)=>shotViewer.openCapture(...args),
      focus:span=>{
        if (state.detail!==detail) return;
        const floor=view.markerFloorSelection(m);
        if (floor && !view.atlasLevels) pickFloor(floor);
        focusWorld(m.x,m.z,span);
      }});
  }
  if (m.fieldPointId) mountFieldPhoto(card,m,state.detail?.id,api,
    (image,caption)=>wireLightboxImage(image,openReferenceImage,caption));
  if (m.legacyImage) {
    const caption = m.passType ? '附近的 S1 实拍视角 · 仅供辨认位置' : 'S1 实拍视角 · S2 刷新待核实';
    const figure = document.createElement('figure');
    const label = document.createElement('figcaption');
    label.textContent = caption;
    const image = document.createElement('img');
    image.className = 'wiki-details-image';
    image.alt = caption;
    image.onerror = () => figure.remove();
    wireLightboxImage(image, openReferenceImage, caption);
    image.src = m.legacyImage;
    figure.append(label,image);
    card.append(figure);
  }
  card.classList.remove('hidden');
  card.querySelector('#info-close').addEventListener('click', () => {
    selectAtlasMarker(view,null);
    card.classList.add('hidden');
    view.clearSwitchLink();
    view.revealSwitch(null);
  });
  if (m.keyId) fillKeyAcq(card, m);
}

// 同一把钥匙可以开多扇门。卡片只描述当前门，获取方式和其他用途留在资料库。
let keyAcqSeq = 0;

async function fillKeyAcq(card, m) {
  const box = card.querySelector('#key-acq');
  if (!box) return;
  const token = String(++keyAcqSeq);
  card.dataset.keyToken = token;
  let info;
  try { info = await api.keyInfo(m.keyId); } catch { info = null; }
  // 用户已经点了别的标记：结果丢掉，否则会出现"名字是 A、获取方式是 B"的错位
  if (!box.isConnected || card.dataset.keyToken !== token) return;
  box.innerHTML = keyLibBtn(m.keyId, info?.name);
  const details = document.createElement('section');
  const line = document.createElement('div');
  line.className = 'row';
  const floors = info?.locations?.find(g => g.mapId === currentMapId())?.floors;
  const floor = floors?.length === 1 ? floors[0] : m.floorText || currentFloor(state.detail, m);
  const flea = info?.fleaAccess;
  const title = m.wikiDetails?.name || info?.name || m.shortLabel || '未收录';
  const door = title.replace(/(?:钥匙卡?|门禁卡)(?=\s*(?:#\d+)?$)/, '').trim() || title;
  line.textContent = [
    (m.lockType === 'trunk' ? '开锁地点' : '房门') + ' · ' + door,
    floor, info?.uses != null && ('使用次数 ' + (info.uses > 0 ? info.uses : '不限')),
    flea?.blocked ? '不可上架跳蚤市场' : flea?.buy && ('跳蚤解锁等级 ' + flea.buy),
  ].filter(Boolean).join(' · ');
  details.append(line);
  const boxes = containersAt(info, currentMapId(), m);
  if (boxes.length) {
    for (const text of ['门后可搜容器', ...roomLootLines(boxes), roomLootNote]) {
      const row = document.createElement('div');
      row.className = 'row';
      row.textContent = text;
      details.append(row);
    }
  }
  appendWikiButtons(details, { type: 'key', id: m.keyId, zh: m.wikiDetails?.wikiZh, en: info?.wikiEn }, url => api.openExternal(url));
  if (m.wikiDetails) appendWikiDetails(details, { ...m.wikiDetails, description: '', wikiZh: null, wikiEn: null }, null, openReferenceImage);
  box.prepend(details);
  // 标题兜底：锁标记的 label 来自 maps-dump 的 `key.name`，而上游**有时直接给 id**
  // （实测灯塔 328.6, 6.0, 487.2 那扇门，key.name 就是 `6a8d581fe74010bf70069d83`）。
  // keyInfo 拿到 economy 的真名后，把标题里的纯 id 换掉 —— 否则卡片顶上就是一串十六进制。
  {
    const h4 = card.querySelector('h4');
    const cur = h4 ? String(h4.textContent || '').trim() : '';
    // 标题可能是纯 id（上游把 key.name 写成 id），也可能是占位「钥匙」（map-view 里挡掉的）
    const idLike = /^[0-9a-f]{16,}$/i.test(cur) || cur === '钥匙';
    if (h4 && info && info.name && idLike) h4.textContent = info.name;
  }
  for (const btn of box.querySelectorAll('button[data-open-library]')) {
    btn.addEventListener('click', () => {
      const keyId = btn.getAttribute('data-open-library');
      // 带上名字：落到钥匙页 + 选中 + 搜索框填上（和 OCR 浮窗的「搜」一致）
      const keyName = btn.getAttribute('data-open-name') || '';
      if (!keyId || !api.openLibrary) return;
      api.openLibrary(keyName ? { tab: 'keys', id: keyId, q: keyName } : { tab: 'keys', id: keyId });
    });
  }
}

/**
 * 「在资料库中打开」按钮（落到钥匙页、选中这把，并把名字填进搜索框）。
 *
 * 用户原话（2026-11-11）："「在资料库中打开」同理" —— 和 OCR 浮窗的「搜」一个行为：
 * 只落页不填搜索框的话，用户还得自己再打一遍名字。
 * keyName 用 economy 里的名字（keyInfo 返回的 name），别用地图数据里的：资料库列表是按
 * economy 的名字筛的，差一个引号/空格就筛出 0 行。
 */
function keyLibBtn(keyId, keyName) {
  if (!keyId) return '';
  const nameAttr = keyName ? ` data-open-name="${escapeHtml(keyName)}"` : '';
  return `<button type="button" class="key-lib" data-open-library="${escapeHtml(keyId)}"${nameAttr} title="在资料库「钥匙」页打开它（用途 / 商人需求 / 价格都在那儿）">在资料库中打开 →</button>`;
}

// ---------------------------------------------------------------------------
// 任务标记详情卡（点地图上的任务区域/刷新点就能看）
// ---------------------------------------------------------------------------
/** 地图 id -> 中文名（任务行角标/切换提示里显示地图名用） */
function mapNameOf(mapId) {
  const entry = state.maps?.find(map => map.id === mapId);
  return globalThis.AquaDisplayNames.mapName(mapId, entry?.name || quest.dump?.maps?.[mapId]?.name, entry?.key) || '未知地图';
}

function applyNameScheme() {
  view.setNameScheme(state.cfg.nameSchemes);
  view.setMapNames(new Map(state.maps.map(map => [map.id, mapNameOf(map.id)])));
}

let nameSchemeBosses;
async function nameSchemeEntries(kind) {
  const names = globalThis.AquaDisplayNames;
  if (kind === 'task') {
    await ensureQuestData();
    return quest.allTasks.map(task => ({ key: 'task/' + task.id, label: task.name }));
  }
  if (kind === 'boss') {
    nameSchemeBosses ||= fetch('app://data/bosses-dump.json').then(async response => {
      if (!response.ok) throw new Error('Boss 数据缺失');
      const { modes } = await response.json();
      const entries = Object.values(modes).flat().filter(boss => boss.normalizedName);
      return [...new Map(entries.map(boss => {
        const key = 'boss/' + names.bossKey(boss.normalizedName);
        return [key, { key, label: boss.name }];
      })).values()];
    }).catch(error => { nameSchemeBosses = null; throw error; });
    return nameSchemeBosses;
  }
  const entries = state.maps.map(map => ({ key: names.placeKey(map.id), label: map.name }));
  const detail = state.detail;
  if (detail) {
    const labels = [...(detail.labels || []).map(label => label.text),
      ...(detail.extracts || []).map(exit => exit.name),
      ...(detail.transits || []).map(exit => exit.name),
      ...(detail.roomLabels || []).map(room => room.name),
      ...(detail.wikiGuides || []).map(guide => guide.name),
      ...(detail.wikiBossRanges || []).map(guide => guide.landmark),
      ...(detail.bosses || []).flatMap(boss => (boss.spawnLocations || []).map(location => location.name))];
    for (const label of new Set(labels.filter(Boolean))) entries.push({ key: names.placeKey(detail.id, label), label });
  }
  return entries;
}

function questItemName(id) {
  if (!id) return '';
  const n = quest.dump && quest.dump.items && quest.dump.items[id];
  // 约 13% 的物品是任务专用、连公开物品表里都没有名字，这时给个短 id 便于自己查
  return n || state.detail?.locks?.find(l => l.key?.id === id)?.key.name || `未收录物品(${String(id).slice(0, 6)}…)`;
}

function openQuestCatalogItem(id, key = false) {
  if (key === true || quest.dump?.keyIds?.has(id)) {
    api.openLibrary?.({ tab: 'keys', id, mode: quest.progressMode });
    return;
  }
  const item = quest.dump?.wikiItems?.[id];
  const dialog = $('#quest-wiki-item');
  if (!item || !dialog) { api.openLibrary?.({ tab: 'items', id }); return; }
  const title = dialog.querySelector('h3');
  title.textContent = item.name;
  title.dataset.itemCopy = item.name;
  const desc = dialog.querySelector('p');
  desc.textContent = item.description || '';
  desc.hidden = !desc.textContent;
  const img = dialog.querySelector('img');
  const icon = taskWikiItemIcon(item);
  img.hidden = !icon;
  img.dataset.itemDetail = id;
  img.dataset.itemShort = item.short || item.name;
  if (icon) { img.src = icon; img.alt = item.name; } else img.removeAttribute('src');
  const links = dialog.querySelector('[data-item-wiki]');
  links.replaceChildren();
  // 任务图鉴没有英文页名。快速切换道具时只更新当前这一张卡。
  const slot = document.createElement('span');
  links.append(slot);
  api.itemWiki(id).catch(() => null).then(en => {
    if (slot.isConnected) appendWikiButtons(slot, { type: 'item', id, en }, url => api.openExternal(url));
  });
  if (!dialog.open) dialog.showModal();
}

/** 点地图上的任务点 -> 详情卡 */
async function openLibraryMapDetail(target) {
  if (target.kind === 'story') {
    const [storyId, objId] = target.id.split(':');
    if ($('#settings-dialog').open) $('#settings-dialog').close();
    return openStoryStage(storyId, objId);
  }
  if (target.kind === 'task') {
    await ensureQuestData();
    const task = quest.dump?.tasks.find(entry => entry.id === target.id);
    if (!task) {
      // 市场材料覆盖所有版本的需求。当前角色不能接取的任务仍可查阅，不把接取或库存操作带进来。
      const other = quest.allTasks?.find(t=>t.id===target.id);
      if (!other) { showQuestNotice('当前任务目录没有这项任务'); return; }
      const trader = quest.tradersById.get(other.trader);
      const body = personalQuestCard(other.name, '当前角色或模式不可接取', trader && traderPortrait(trader), 'quest-preview');
      body.innerHTML = (other.objectives || []).map(o=>'<p>'+escapeHtml(o.text || '')+'</p>').join('');
      appendWikiButtons(body, taskWikiOptions(other), url => api.openExternal(url));
      return;
    }
    // 从角色设置查技能再打开关联任务时，不能让设置对话框挡住已定位的任务卡。
    if ($('#settings-dialog').open) $('#settings-dialog').close();
    const model = questObjectiveModel(task, currentMapId());
    const points = model.entries.flatMap(entry => entry.points.map(({ point }) => point));
    const point = points.find(entry => entry.map === currentMapId()) || points.find(entry => state.maps.some(map => map.id === entry.map));
    const mapId = point?.map || model.maps.find(entry => state.maps.some(map => map.id === entry.id))?.id;
    if (mapId && (!mapLoaded(mapId) || lastMainState?.mapId !== mapId)) {
      await applyMainState(await api.gotoMap({ id: mapId }));
      if (lastMainState?.mapId !== mapId || !mapLoaded(mapId)) return;
    }
    focusQuest(task.id, { fromLine: true });
    if (point?.map === currentMapId()) {
      const entry = model.entries.find(objective => objective.points.some(candidate => candidate.point === point));
      navigateQuestObjective(point.map, point, task, entry);
    }
    showQuestCard(task, point);
    return;
  }
  if (!mapLoaded(target.mapId) || lastMainState?.mapId !== target.mapId) {
    await applyMainState(await api.gotoMap({ id: target.mapId }));
  }
  if (!mapLoaded(target.mapId) || lastMainState?.mapId !== target.mapId) return;
  const marker = view.markersOfGroup(bossGroupKey(target.id), true)[0] ||
    view.markersOfGroup('cultist', true).find(entry => entry.boss === target.id);
  if (!marker) { showQuestNotice('这张地图暂无该 BOSS 的可定位刷新点'); return; }
  const floor = view.floorForMarker(marker);
  if (view.floors.length > 1 && view.floors.some(entry => entry.key === floor)) pickFloor(floor);
  focusWorld(marker.x, marker.z);
  view.setQuestFocus({ x: marker.x, z: marker.z, label: marker.shortLabel });
  showInfoCard(marker);
}

function personalQuestCard(title, meta, portrait, bodyClass) {
  const card = $('#info-card');
  view.clearSwitchLink();
  selectAtlasMarker(view, null);
  delete card.dataset.taskId;
  card.questZone = null;
  card.innerHTML = '<header class="quest-card-header"><button class="close" id="info-close" aria-label="关闭详情">×</button>' +
    '<div class="quest-identity"><div><h4>' + escapeHtml(title) + '</h4><div class="row">' +
    escapeHtml(meta) + '</div></div></div></header><div class="quest-card-body ' + bodyClass + '"></div>';
  if (portrait) card.querySelector('.quest-identity').prepend(portrait);
  card.querySelector('#info-close').onclick = () => card.classList.add('hidden');
  card.classList.remove('hidden');
  return card.querySelector('.quest-card-body');
}

function showOperationCard(row) {
  const detail = quest.operations.detailFor(row);
  if (!detail) return;
  const { role, location, trader, traderName, squadShared } = operationDetails(row, quest.dump);
  const body = personalQuestCard(row.title, [traderName, role, location, row.kind === 'daily' ? '日常' : '周常', squadShared && '👥 小队共享'].filter(Boolean).join(' · '),
    trader?.slug && traderPortrait(trader), 'op-card-body');
  body.operation = row;
  body.append(detail);
  const links = document.createElement('div');
  links.className = 'info-actions';
  appendWikiButtons(links, { type: 'task' }, url => api.openExternal(url));
  body.append(links);
}

function storyObjectives(sl, step, steps, index) {
  return '<div class="quest-obj-list"><div class="quest-obj"><div class="quest-obj-content">' +
      '<button type="button" class="quest-obj-text story-stage-link" data-story-stage="' + escapeHtml(sl.id) +
      '" data-story-obj="' + escapeHtml(step.objId) + '" title="查看剧情步骤">' + (index + 1) + '. ' + escapeHtml(step.title) + '</button>' +
      '<div class="quest-obj-actions">' + (step.items || []).map(i => (i.id ? questItemLink(i.id, i.name) : escapeHtml(i.name)) +
        (i.count ? ' × ' + escapeHtml(String(i.count)) : '')).join('、') + storyJumps(step) +
      (step.kind === 'choice' ? '<button class="story-choose">选择路线</button>' : '') +
      '</div></div></div></div>' + storyBringHtml(step, steps);
}

function storyParallelHtml(sl, steps, parallel, renderStep) {
  const { indices, title } = parallel;
  const done = indices.filter(i => storyStepDone(sl, steps[i])).length;
  return `<section class="story-parallel">
    <div class="story-step-title">${indices[0] + 1}–${indices.at(-1) + 1}　${escapeHtml(title)}
      <span class="story-kind">顺序不限</span><span class="story-parallel-count">${done} / ${indices.length}</span>
    </div>
    ${indices.map(i => {
      const step = steps[i];
      const on = storyStepDone(sl, step);
      if (renderStep) return renderStep(step, i);
      return '<div class="story-step' + (on ? ' done' : '') + '" data-pos="' + i + '"><span class="story-status">' +
        (on ? '已完成' : '待完成') + '</span><div class="story-body">' + storyObjectives(sl, step, steps, i) + '</div></div>';
    }).join('')}
  </section>`;
}

function showStoryQuestCard(sl, step, steps, index, objectives) {
  const portrait = document.createElement('img');
  portrait.src = storyAsset(sl.icon);
  portrait.className = 'trader-portrait';
  portrait.alt = '';
  const parallel = storyParallelGroup(steps, index);
  const subtitle = parallel ? '剧情任务 · ' + parallel.title : '剧情任务 · 第 ' + (index + 1) + ' / ' + steps.length + ' 阶段';
  const body = personalQuestCard(sl.name, subtitle, portrait, 'story-card-body');
  body.innerHTML = '<section class="quest-detail">' + objectives + '</section><div class="qg-rich"></div>' +
    '<div class="info-actions"><button class="story-full">查看完整剧情</button></div>';
  const guide = body.querySelector('.qg-rich');
  const pictures = new Set(step.relatedImages || step.images || []);
  if (step.guideHtml) {
    // 剧情快照只复用攻略排版和本地配图，不让外部标签触发额外请求。
    const template = document.createElement('template');
    template.innerHTML = step.guideHtml;
    for (const el of template.content.querySelectorAll('*')) {
      const path = el.getAttribute('src');
      if (!/^(P|BR|B|I|STRONG|EM|UL|OL|LI|SPAN|IMG|DIV|H[1-6]|TABLE|THEAD|TBODY|TR|TH|TD)$/.test(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
      for (const attr of [...el.attributes]) el.removeAttribute(attr.name);
      if (el.tagName === 'IMG') {
        pictures.add(path);
        el.remove();
      }
    }
    guide.append(template.content);
  } else guide.textContent = step.guide || '';
  const gallery = document.createElement('div');
  gallery.className = 'story-gallery';
  for (const path of pictures) {
    if (!/^storyline-images\/[\w.-]+$/.test(path)) continue;
    const img = document.createElement('img');
    img.alt = '剧情攻略配图 ' + (gallery.childElementCount + 1);
    img.src = storyAsset(path);
    img.loading = 'lazy';
    wireLightboxImage(img, openReferenceImage, img.alt);
    gallery.append(img);
  }
  if (gallery.childElementCount) guide.before(gallery);
  wireStoryActions(body);
  if (step.kind === 'choice') body.querySelector('.story-choose').onclick = () => openStoryStage(sl.id, step.objId);
  body.querySelector('.story-full').onclick = () => openStoryStage(sl.id, step.objId);
  appendWikiButtons(body.querySelector('.info-actions'), { type: 'story', id: sl.id, en: sl.wiki }, url => api.openExternal(url));
}

function showQuestCard(item, zone, rebuild = false) {
  // 资料库也会传入带数字 stage 的普通任务，只有剧情标记带对应的步骤对象。
  if (item.stage?.step) {
    const { sl, step, steps, index } = item.stage;
    const parallel = storyParallelGroup(steps, index);
    return showStoryQuestCard(sl, step, steps, index, parallel ? storyParallelHtml(sl, steps, parallel) : storyObjectives(sl, step, steps, index));
  }
  if (item.kind === 'operation') {
    if (item.operation) return showOperationCard(item.operation);
    const body = personalQuestCard(item.label, '行动任务 · ' + item.ownersText, null, 'op-card-body');
    body.textContent = zone?.label || item.label;
    return;
  }
  const card = $('#info-card');
  view.clearSwitchLink();
  const task = quest.dump && quest.dump.tasks.find((t) => t.id === item.id);
  if (!task) return;
  const trader = quest.tradersById.get(task.trader);
  let mapId = item.previewMap || currentMapId();
  const omitted = peerSkipsFor(task);
  let model = questObjectiveModel(task, mapId, omitted);
  const asPeer = peerPerspective(task.id);
  const { groups, initial } = candidateGroups(model, mapId, asPeer ? omitted : combinedHidden(task.id, quest.completedObjectives), quest.ui.showOptional);
  const cameras = task.cameraGuide && cameraEntries(task, id => asPeer ? omitted?.has(id) :
    questLine.done.has(task.id) || quest.completedObjectives.has(id));
  if (!zone && cameras?.length) {
    zone = (cameras.find(e => !e.done) || cameras[0]).point;
    mapId = zone.map;
    model = questObjectiveModel(task, mapId, omitted);
  }
  if (!zone && initial && (initial.map === mapId || !model.current.some(e => e.points.some(({point}) => point.map === mapId)))) {
    zone = initial.points[0];
    if (initial.map !== mapId) {
      mapId = initial.map;
      model = questObjectiveModel(task, mapId, omitted);
    }
  }
  const here = mapId === currentMapId();
  if (zone && ((zone.map && zone.map !== mapId) || !Number.isFinite(zone.x) || !Number.isFinite(zone.z))) zone = null;
  // 地图区域和刷新点通常是原始引用，图层重建后的点位也可回查到唯一目标。
  const kind = item.spots?.includes(zone) ? '刷新点' : item.zones?.includes(zone) ? '区域' : null;
  if (zone && omitted && !resolveQuestPoint(model, mapId, zone, kind)) zone = null;
  const hit = zone && resolveQuestPoint(model, mapId, zone, kind);
  const choices = candidatePoints(hit?.entry, mapId);
  const candidates = choices.includes(hit?.point) ? choices : null;
  if (!rebuild && candidates && !card.classList.contains('hidden') && card.dataset.taskId === task.id &&
      card.querySelector('#qc-focus .quest-candidates')?.selectPoint(hit.point)) return;
  if (hit) zone = hit.point;
  selectAtlasMarker(view,here && zone && {...zone,group:'quest:focus'});
  const obj = hit?.entry.objective || null;

  const rows = [];
  // 商人等级：灯塔商人这类没有等级（level = 0）的不写「Lv0」—— 0 级不是"0 级解锁"，是"没有等级"
  const lvText = task.level > 0 ? ` · Lv${task.level}` : '';
  const traderLabel = traderDisplayName(trader, state.cfg?.communityNames !== false);
  const traderNickname = state.cfg?.communityNames !== false && trader?.nickname && trader.nickname !== traderLabel ? ` · ${trader.nickname}` : '';
  rows.push(`<div class="row">${escapeHtml(traderLabel ? traderLabel + traderNickname : '未知商人')}${lvText}${task.stage ? ` · 前置链 ${task.stage}` : ''}${task.kappa ? ' · <b>Kappa</b>' : ''}${task.lightkeeper ? ' · <b>灯塔</b>' : ''}</div>`);
  if (zone && !candidates && !cameras) {
    const pos = here && view.scene ? aligned(mapId, zone) : zone;
    const y = Number.isFinite(pos.y) ? pos.y : 0;
    const floor = pos.top != null && pos.bottom != null ? ` · 高度 ${pos.bottom.toFixed(1)}~${pos.top.toFixed(1)}m` : '';
    rows.push(`<div class="row">坐标: ${pos.x.toFixed(1)}, ${y.toFixed(1)}, ${pos.z.toFixed(1)}${floor}</div>`);
    if (!here) rows.push('<div class="row">所在地图 · ' + escapeHtml(mapNameOf(mapId)) + '</div>');
    const me = here && view.player;
    if (me) rows.push(`<div class="row">距你: ${Math.hypot(pos.x - me.x, pos.z - me.z).toFixed(0)} 米</div>`);
  }
  if (!candidates && obj && obj.item) rows.push(`<div class="row">任务物品: ${questItemLink(obj.item)}</div>`);
  const keys = [];
  for (const grp of obj?.requiredKeys || []) if (grp?.length) {
    keys.push((grp.length > 1 ? '任选一把 · ' : '') + grp.map(k => questItemLink(k, undefined, true)).join(' / '));
  }
  if (keys.length) rows.push(`<div class="row">需要钥匙: ${keys.join('、')}</div>`);
  // 谁勾选了：自己 + 队友（房间共享了勾选才有队友；同一个任务两人都勾了就都列出来）
  const owners = questOwnersOf(task.id);
  if (owners.size) {
    rows.push(questOwnerHtml(owners));
  }
  if (!cameras && obj?.itemIds?.length && (!obj.anyItem || asPeer)) {
    const names = obj.itemIds.slice(0, 6).map((i) => questItemLink(i));
    rows.push(`<div class="row desc">${obj.anyItem ? '任意：' + escapeHtml(obj.anyItem.label) + ' ×' + obj.anyItem.count : '可交/可拾取（共 ' + obj.itemIds.length + ' 种）'}: ${names.join('、')}${obj.itemIds.length > 6 ? ' 等' : ''}</div>`);
  }
  const guide = guideOf(task.id) || (task.hints?.length ? { hints: task.hints } : null);
  const wiki = taskWikiOptions(task, guide?.provisional);
  const zhUrl = wikiLinks(wiki)[0].url;
  card.dataset.taskId = task.id;
  card.questZone = zone;
  card.questOwners = JSON.stringify([...owners]);
  card.questPeer = !!asPeer;
  card.questPeerProgress = peerProgressSignature(task.id);
  card.questDone = questLine.done?.has(task.id);
  card.innerHTML = `
    <header class="quest-card-header">
    <button class="close" id="info-close" title="关闭攻略" aria-label="关闭攻略">×</button>
    <div class="quest-card-tools"><button type="button" id="qc-copy-name">复制任务名</button><button type="button" id="qc-maximize">最大化</button></div>
    <div class="quest-identity"><div><h4>${escapeHtml(task.name)}</h4>${rows.shift()}</div></div>
    </header><div class="quest-card-body">
    ${questBringHtml(questCarryForTask(task, mapId))}
    ${cameras ? '<section class="camera-guide"></section>' : ''}
    ${obj ? '<section id="qc-focus" class="quest-point-focus"></section>' : ''}
    <div class="quest-card-meta">${rows.join('\n')}</div>
    ${questGuideHtml(guide, task)}
    <div class="info-actions">
      <span data-task-wiki></span>
      ${asPeer ? '' : '<button id="qc-check"' + (quest.checked.has(task.id) ? ' data-revoke>取消接取' : '>标为已接') + '</button>'}
    </div>
    <div class="row muted qg-src">${guide?.provisional ? '活动资料 · 游戏任务数据与英文 Wiki' :
      `任务资料 · <a href="${zhUrl}" id="qc-src">逃离塔科夫中文Wiki</a>${guide?.updatedAt ? `（更新于 ${escapeHtml(guide.updatedAt)}）` : ''}${guide?.community ? ' · 含作者动态补充（暂用）' : ''}${guide ? '' : '（暂无离线攻略）'}`}</div></div>`;
  card.classList.remove('hidden');

  if (trader?.slug) card.querySelector('.quest-identity').prepend(traderPortrait(trader));
  if (!candidates && here && zone?.deltaKey && view.scene) {
    mountAlignment(card.querySelector('.quest-card-body'), view, zone, refreshAlignedRoute);
  }
  if (cameras) {
    mountCameraGuide(card.querySelector('.camera-guide'), cameras, zone?.camera, {
      peer:asPeer,
      select:point => inspectQuestPoint(task, point),
      locate:({point,objective}) => navigateQuestObjective(point.map, point, task,
        model.entries.find(e => e.objective.id === objective.id), false),
      lightbox:(image,caption,series) => wireLightboxImage(image, openReferenceImage, caption, series),
    });
  }
  const pointGuide = !cameras && !candidates && here && nearestTaskGuide(state.detail?.wikiGuides, task.id, zone);
  if (pointGuide) {
    appendWikiDetails(card.querySelector('.quest-card-body') || card, pointGuide, url => api.openExternal(url), openReferenceImage, openQuestCatalogItem);
    const details = card.querySelector('.wiki-details');
    if (details) card.querySelector('.info-title, .title')?.after(details);
  }
  const inventoryPanel = asPeer ? document.createComment('队友不显示个人库存') : questInventory.create(task.id, { collapsible:true, onRows(items) {
    objectives.coverCollection?.(items);
    const coveredItems = new Set(items.flatMap(row => row.options?.map(o => o.itemId) || [row.itemId]));
    for (const section of card.querySelectorAll('[data-quest-demands]')) {
      const itemLinks = [...section.querySelectorAll('[data-item]')];
      section.parentElement.hidden = itemLinks.length > 0 && itemLinks.every(link => coveredItems.has(link.dataset.item));
    }
  } });
  const focus = hit ? { index: hit.entry.index, mapId, point: zone, candidates, groups,
    container: card.querySelector('#qc-focus') } : null;
  if (focus) {
    if (candidates && groups.length > 1) {
      const sections = document.createElement('div');
      sections.className = 'quest-area-tabs';
      for (const group of groups) {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.textContent = (group.done || (!asPeer && questLine.done.has(task.id)) ? '✓ ' : '') +
          (group.map === mapId ? '' : mapNameOf(group.map) + ' · ') + group.label;
        tab.title = group.entry.objective.text || group.label;
        tab.setAttribute('aria-pressed', String(group.points.includes(zone)));
        tab.onclick = () => inspectQuestPoint(task, group.points[0]);
        sections.append(tab);
      }
      focus.container.append(sections);
    }
  }
  const objectives = questObjectives(task, mapId, focus);
  const meta = card.querySelector('.quest-card-meta');
  meta.before(objectives);
  meta.after(inventoryPanel);
  if (!asPeer) inventoryPanel.after(questRequirementsFor(task));
  card.querySelector('#info-close').addEventListener('click', () => {
    selectAtlasMarker(view,null);
    card.classList.add('hidden');
    view.clearSwitchLink();   // 卡关了，撤离点→闸那条黄虚线也一起收掉
  });
  appendWikiButtons(card.querySelector('[data-task-wiki]'), wiki, url => api.openExternal(url));
  const srcLink = card.querySelector('#qc-src');
  if (srcLink) srcLink.addEventListener('click', (e) => { e.preventDefault(); api.openExternal(zhUrl); });
  wireGuideContent(card, task, mapId, guide, focus);
  // Wiki 同一图组可能把图片包在段落里。只排列相邻照片，不能把折叠分组或候选点页面拆开。
  for (const container of card.querySelectorAll('.qg-guide, .quest-focused-guide, .quest-guide-map-group, .quest-focused-guide > div')) {
    const photos = [...container.children].filter(el => el.matches('img') || (el.matches('p') && el.querySelector('img')));
    if (photos.length < 2) continue;
    container.classList.add('quest-photo-grid');
    for (const photo of photos) photo.classList.add('quest-photo-cell');
  }
  questCards.mount(task.name);
  card.scrollTop = 0;
  for (const wrap of card.querySelectorAll('.qg-wrap')) wrap.scrollTop = 0;
  // 攻略快照是后台预取的：点开时若还没到位，加载完再补一次渲染（卡片仍停在这个任务上才补）
  if (!quest.guides) {
    ensureGuideData().then(() => {
      if (inventoryPanel.isConnected && !card.classList.contains('hidden')) {
        const top = card.querySelector('.quest-card-body')?.scrollTop;
        card.querySelector('.quest-candidates')?.remove();
        showQuestCard({ ...item, previewMap:card.questZone?.map || item.previewMap }, card.questZone, true);
        if (top) card.querySelector('.quest-card-body').scrollTop = top;
      }
    });
  }
  card.querySelector('#qc-check')?.addEventListener('click', () => {
    setQuestChecked(task.id, !quest.checked.has(task.id));
    refreshQuests();
    saveQuestCfg(true).catch(() => {});
    qlScheduleSync(); // 勾上任务 -> 任务线上前面的环节自动记成已完成
    card.classList.add('hidden');
  });
}

// ---------------------------------------------------------------------------
// 参考截图查看器：滚轮缩放 + 拖动平移，点击空白或 Esc 关闭
// ---------------------------------------------------------------------------
let shotViewer;
function openReferenceImage(src, caption, trigger) {
  shotViewer.open(src, caption, trigger);
}
function bindShotViewer() { shotViewer = bindReferenceViewer(); }

function groupLabel(group) {
  const map = {
    extract_pmc: 'PMC撤离点', extract_scav: 'Scav撤离点', extract_shared: 'PMC·Scav共享',
    transit: '马拉松转移点', boss: 'Boss', spawn: '出生点',
    spawn_pmc: 'PMC 出生点', spawn_scav: 'Scav 出生点', spawn_all: '共用出生点', lock: '钥匙锁',
    switch: '开关', hazard: '危险', weapon: '固定武器', loose: '散落物资',
    btrStop: 'BTR站点', label: '地名', labelUpper: '室内地名', callout: '自定义地名', roomLabel: '房间号', wikiKey: '钥匙刷点', wikiDoll: '玩偶刷点',
  };
  if (PASS_GROUPS.includes(group)) return group.startsWith('season1:') ? 'S1 通行证文件' : 'S2 通行证文件';
  if (group && group.startsWith('loot:')) return '物资箱';
  return map[group] || MARKER_GROUPS[group]?.label || group;
}

/** 极简 HTML 转义：外部数据（上报人昵称等）不能直接当 HTML 塞 */
function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------------------------------------------------------------------------
// 提示音（Web Audio，无外部资源）
// ---------------------------------------------------------------------------
// **只用于战局节奏**：主进程按游戏日志判定后广播 raidAlert（见 src/raid-alerts.js），
// here 只负责把三种提示发成三种音色：
//   match-queue = 开始匹配（在等服务器）  match-found = 匹配到了  countdown = 进图倒计时最后几秒
// 截图定位、队友位置、换图一律不响 —— 这些是常态高频事件，响起来只会烦人。
const BEEP_TONES = {
  'match-queue': { notes: [523], gap: 0.12, dur: 0.16, gain: 0.05 },           // 一声低音
  'match-found': { notes: [659, 880, 1175], gap: 0.11, dur: 0.12, gain: 0.06 }, // 三声上行
  countdown: { notes: [988], gap: 0.08, dur: 0.07, gain: 0.05 },               // 短促一声（连响 3 次 = 3/2/1）
  // 三狗提醒（用户 2026-11-22）：要"温和"，别像战局倒计时那样催命 —— 两声慢的低音
  goon: { notes: [523, 659], gap: 0.18, dur: 0.24, gain: 0.035 },
  // 操作被拒（用户 2026-11-26）：两声**下行**低音 = 不行，和上行的确认音区分开
  error: { notes: [392, 262], gap: 0.13, dur: 0.18, gain: 0.06 },
};
let audioCtx = null;
function beep(kind) {
  const tone = BEEP_TONES[kind];
  if (!tone) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    // 窗口在后台时 AudioContext 可能被挂起：先唤醒，否则"该响的时候没响"
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const t = audioCtx.currentTime;
    tone.notes.forEach((freq, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(tone.gain, t + i * tone.gap);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * tone.gap + tone.dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t + i * tone.gap); o.stop(t + i * tone.gap + tone.dur);
    });
  } catch {}
}

let goonShownAt = Number(sessionStorage.getItem('goonShownAt')) || 0;
let goonReport = null;
let goonToastTimer;
let goonStatusTimer;

async function refreshGoonStatus(map) {
  if (!['customs', 'woods', 'lighthouse', 'shoreline'].includes(map) || normMode(state.gameMode) !== 'pve') return;
  try {
    const report = await api.goonReports('auto');
    if (view.detail?.key !== map || report.mapKey !== map) return;
    if (goonReport?.mapKey !== map || report.at >= goonReport.at) goonReport = report;
    const summary = renderGoonStatus();
    if (goonDialog.open) paintGoonReport(report, summary);
  } catch {}
}

function renderGoonStatus() {
  const status = $('#st-goon');
  const map = view.detail?.key;
  status.hidden = !['customs','woods','lighthouse','shoreline'].includes(map) || normMode(state.gameMode) !== 'pve';
  if (status.hidden) {
    clearTimeout(goonStatusTimer);
    if ($('#goon-reports')?.open) $('#goon-reports').close();
    return '';
  }
  const report = goonReport?.mapKey === map ? goonReport : null;
  const age = Math.max(0, (Date.now() - report?.at) / 60000);
  const rows = [...(report?.localList || []), ...(report?.onlineList || [])].filter(row => row.mapKey === map);
  const recent = rows.filter(row => row.minutes != null && row.minutes + age <= 60);
  const confidence = !report?.at || report.error ? 'unknown' : recent.length || (report.hit && !rows.length && age < 60)
    ? 'high' : rows.length && age < 120 ? 'medium' : 'safe';
  clearTimeout(goonStatusTimer);
  goonStatusTimer = setTimeout(() => {
    if (Date.now() - (report?.at || 0) >= 30 * 60000) void refreshGoonStatus(map);
    renderGoonStatus();
  }, 60000);
  status.dataset.confidence = confidence;
  const summary = confidence === 'unknown' ? '暂无本图数据'
    : confidence === 'safe' ? '近期无本图上报'
    : confidence === 'medium' ? '有较早的本图上报'
    : `本图近一小时有玩家上报${recent.length ? '（已列出 ' + recent.length + ' 条）' : ''}`;
  status.title = '三狗 · ' + summary + ' · 点击查看报告';
  return summary;
}

function showGoonAlert(report, manual = false) {
  goonReport = report || { error: true };
  report = goonReport;
  const summary = renderGoonStatus();
  if (manual) return paintGoonReport(report, summary);
  const toast = $('#goon-toast');
  toast.textContent = '三狗 · ' + (report.error ? (String(report.error).includes('限流') ? '中文 Wiki 限流，已暂停查询' : '读取上报失败') : summary);
  toast.hidden = false;
  clearTimeout(goonToastTimer);
  goonToastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
  if (!manual) beep('goon');
}

const goonDialog = $('#goon-reports');
function paintGoonReport(report, summary) {
  const status = goonDialog.querySelector('[role=status]');
  const updated = report.at ? ' · 更新于 ' + new Date(report.at).toLocaleTimeString() : '';
  const next = report.nextRead > Date.now() ? ' · 下次自动读取约 ' + new Date(report.nextRead).toLocaleTimeString() : '';
  status.textContent = (report.waiting ? '等待站点查询间隔结束' : report.error ? String(report.error).includes('限流') ? '中文 Wiki 限流，已暂停查询' :
    '读取失败，下方仅显示已有记录' : (report.mapName || '') + ' · ' + summary) + updated + next;
  const columns = goonDialog.querySelector('.goon-columns');
  columns.replaceChildren();
  for (const [scope, rows] of [['本地',report.localList],['线上',report.onlineList]]) {
    const group = document.createElement('section');
    const heading = document.createElement('strong');
    heading.textContent = 'PVE ' + scope;
    group.append(heading);
    for (const row of rows || []) {
      const line = document.createElement('div');
      if (row.mapKey && row.mapKey === view.detail?.key) line.className = 'current';
      const ago = row.minutes == null ? row.agoText : Math.floor(row.minutes + Math.max(0,Date.now()-report.at)/60000) + ' 分钟前';
      for (const text of [row.map,ago,row.reporter]) {
        const cell = document.createElement('span');
        cell.textContent = text || '—';
        line.append(cell);
      }
      group.append(line);
    }
    if (!rows?.length) group.append(document.createTextNode('暂无上报'));
    columns.append(group);
  }
}
appendWikiButtons(goonDialog.querySelector('footer'), { type:'goon' }, url => api.openExternal(url));
goonDialog.querySelector('[data-close]').onclick = () => goonDialog.close();
$('#st-goon').onclick = () => {
  paintGoonReport(goonReport || {}, renderGoonStatus());
  goonDialog.showModal();
  if (!goonReport?.at || goonReport.mapKey !== view.detail?.key) void refreshGoonStatus(view.detail?.key);
};
goonDialog.querySelector('[data-refresh]').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    showGoonAlert(await api.goonReports(), true);
  } catch {
    showGoonAlert({ error: true }, true);
  } finally {
    button.disabled = false;
  }
});

window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  // 优先关闭最上层菜单，保留进行中的测距、路线和任务详情。
  const menu = $('#toolbar-menu:popover-open');
  if (menu) {
    event.preventDefault();
    event.stopImmediatePropagation();
    menu.hidePopover();
    $('#toolbar-more').focus({ preventScroll: true });
    return;
  }
  if (['map-select','floor-select'].includes(event.target?.id) && event.target.getAttribute('aria-expanded') === 'true') return;
  const close = document.querySelector('#info-card:not(.hidden) .quest-card-header #info-close');
  if (!close) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  close.click();
}, true);

// 大地图：Esc 关窗（用户 2026-11-23）
if (BIGMAP) {
  // Esc / Tab 关闭大地图；全局快捷键由主进程处理。
  // Tab 要 preventDefault，否则焦点会在面板里跳来跳去。
  window.addEventListener('keydown', (e) => {
    if (isEditableKeyEvent(e)) return;
    const k = e.key;
    // Esc 先交给地图处理绘制草稿或临时任务定位，下次 Esc 才关闭大地图。
    if (k === 'Escape' && (routeActive || view?.drawMode || view?.measureMode || view?.measurePoints.length || view?.onCalloutPoint || view?.questFocus || selectedQuestTarget || pendingQuestTarget)) return;
    if (!e.defaultPrevented && (k === 'Escape' || k === 'Tab')) {
      e.preventDefault();
      e.stopPropagation();
      try { api.bigmapClose(); } catch {}
    }
  }, true);
}

/**
 * 本地底图与可用的在线图源共同决定选项。活动图不套用同名地图的模型。
 */
function syncRenderModeSwitch() {
  const box = $('#render-mode-switch');
  if (!box) return;
  const detail = view.detail || state.detail || {};
  const entry = (state.maps || []).find((m) => (m.id && m.id === detail.id) || (m.key && m.key === detail.key)) || null;
  const avail = state.renderAvail || null;
  const hasSvg = avail ? avail.svg
    : (entry && entry.hasSvg !== undefined ? !!entry.hasSvg : !!detail.svgPath);
  const hasTiles = avail ? avail.tiles
    : !!(entry && entry.tiles && Object.keys(entry.tiles).length);
  const supported = !!atlasId(detail);
  const show = supported || (hasSvg && hasTiles);
  $('#rm-3d').hidden = !supported;
  $('#rm-atlas-2d').hidden = !supported;
  $('#rm-sat').disabled = !hasTiles && !(supported && state.cfg?.atlasSatellite !== false);
  $('#rm-svg').disabled = !hasSvg;
  box.classList.toggle('hidden', !show);
  if (!show) return;
  const mode = atlas.mode || (state.cfg?.mapRenderMode === 'tiles' ? 'tiles' : 'svg');
  $('#rm-3d').classList.toggle('on', mode === '3d');
  $('#rm-atlas-2d').classList.toggle('on', mode === 'atlas2d');
  $('#rm-sat')?.classList.toggle('on', mode === 'tiles');
  const abstract = $('#rm-svg');
  abstract?.classList.toggle('on', mode === 'svg');
  if (abstract) abstract.title = detail.key === 'the-lab'
    ? '中文 Wiki 平面图。两处大门采用各自标注位置，均位于撤离区域内。'
    : '抽象图 · 矢量地图';
}

/** 切底图：写配置 + 立刻重设一次（不用等下一次广播） */
function setRenderMode(mode) {
  if (mode === '3d' && atlas.mode === mode) return;
  const request = ++baseSwitch;
  if (mode === '3d' || mode === 'atlas2d') { void atlas.show(mode); return; }
  const sameBase = view.renderMode === mode || (!view.tiles && mode === 'svg') || (view.tiles && mode === 'tiles');
  try { api.setConfig({ mapRenderMode: mode }); } catch {}
  if (state.cfg) state.cfg.mapRenderMode = mode;
  view.renderMode = mode;
  if (sameBase) { void atlas.show(mode); return; }
  atlas.prepare2D(mode);
  // 必须走 loadMapDetail：它会重新取 SVG 文本 + 主进程扫盘的 tileDirs。
  // 之前直接 view.setMap(detail, null, {}) —— svg 传 null、tileDirs 传空对象，
  // 两条底图路径都拿不到东西，地图直接空白（用户 2026-11-24 报的问题）。
  // 切底图后楼层 key 未必在另一套层里存在（SVG 的层名 vs 瓦片目录）——
  // 先回到"自动"，免得停在一个两边都不存在的层上，地图看起来是空的（用户 2026-11-24）。
  try { view.setFloor('auto'); api.setFloor('auto'); } catch {}
  const key = (state.detail && (state.detail.key || state.detail.id)) || null;
  if (key) { loadMapDetail(state.maps.find(m => m.id === view.detail?.id), key, request).catch(() => {}); }
  syncRenderModeSwitch();
}
$('#rm-3d')?.addEventListener('click', () => setRenderMode('3d'));
$('#rm-atlas-2d')?.addEventListener('click', () => setRenderMode('atlas2d'));
$('#rm-sat')?.addEventListener('click', () => setRenderMode('tiles'));
$('#rm-svg')?.addEventListener('click', () => setRenderMode('svg'));

// 顶栏「大地图」按钮（用户 2026-11-23）：和 M 键同一条路
$('#btn-bigmap')?.addEventListener('click', () => { try { api.bigmapToggle(); } catch {} });

// 设置面板：改动即时生效（见文件末尾的 bindLiveSettings）
bindLiveSettings();

// ---------------------------------------------------------------------------
// 房间（联机）
// ---------------------------------------------------------------------------
let creatingRoom=false, editingRoom=false, localStatus, roomProbeToken=0;
function previewRoom() {
  paintMemberPreview(document, state.room, !!document.querySelector('.room-card [data-carry-pref=privateQuests]')?.checked);
}
function checkRoomForm(testOnly=false) {
  const issue=roomFieldError({ ...roomFormPatch(), port:$('#set-room-port').value }, creatingRoom, testOnly);
  if (!issue) return true;
  const el=$('#set-room-'+issue[0]);
  el.setAttribute('aria-invalid','true');
  el.focus();
  setRoomHint(issue[1],'room-hint bad');
  return false;
}
function paintRoomChecks(room=state.room) {
  const cfg=roomFormPatch();
  const active=cfg.url===state.cfg?.room?.url && cfg.port===state.cfg.room.port &&
    cfg.roomId===state.cfg.room.roomId && cfg.pass===state.cfg.room.pass;
  const online=room?.status==='online';
  const loopback=online && loopbackHost(room.server?.host);
  const pending=room?.status==='connecting' || room?.status==='reconnecting';
  $('#room-current').hidden=!(online || pending);
  $('#room-current-id').textContent=state.cfg?.room?.roomId || '';
  $('#room-change').hidden=!online;
  $('#room-change').textContent=editingRoom?'取消换房':'换房间';
  $('#room-editor').hidden=online && !editingRoom;
  $('#room-invite-create').hidden=!(creatingRoom && !online || loopback);
  const draft=!active || !!$('#set-room-invite').value.trim();
  const invite=!draft && cfg.enabled && joinedInvite(room,cfg.roomId,localStatus,$('#set-room-adapter').value);
  $('#room-copy').disabled=!invite;
  $('#room-copy').hidden=!online;
  const note=$('#room-copy-note');
  const hint=invite ? (cfg.pass?'邀请不含口令，请单独发送':'') : !online || editingRoom ? '' :
    loopback && localStatus?.running ? '请选择邀请地址' : '当前地址无法分享';
  if (note.textContent!==hint) note.textContent=hint;
  if ($('#settings-dialog').open) previewRoom();
  return invite;
}
$('.room-card').addEventListener('input', previewRoom);
$('#room-change').onclick=()=>{
  editingRoom=!editingRoom;
  const r=state.cfg.room;
  for (const [id, key] of Object.entries({url:'url',port:'port',id:'roomId',pass:'pass',nick:'nick'})) {
    $('#set-room-'+id).value=r[key] || '';
  }
  $('#set-room-invite').value='';
  $('#invite-preview').textContent='';
  roomEntry(false);
  if (editingRoom) $('#set-room-invite').focus();
};
function roomEntry(create) {
  creatingRoom=create;
  roomProbeToken++;
  setRoomHint('');
  $('#room-join-mode').setAttribute('aria-pressed',String(!create));
  $('#room-create-mode').setAttribute('aria-pressed',String(create));
  for (const id of ['room-host-field','room-port-field','room-connect','room-invite-join','room-test'])
    $('#'+id).hidden=create;
  $('#room-create').hidden=!create;
  if (create) {
    $('#set-room-invite').value='';
    $('#invite-preview').textContent='';
    refreshServerStatus();
  }
  paintRoomChecks();
}
$('#room-join-mode').onclick=()=>roomEntry(false);
$('#room-create-mode').onclick=()=>roomEntry(true);
$('#set-room-adapter').onchange=()=>paintRoomChecks();
$('#room-copy').onclick=async () => {
  const invite=paintRoomChecks();
  if (!invite) return;
  try {
    await navigator.clipboard.writeText(invite);
    setRoomHint('邀请已复制，未附口令','room-hint ok');
  } catch { setRoomHint(invite,'room-hint',30000); }
};
$('#set-room-invite').oninput=event=>{
  const text=event.target.value.trim(), invite=parseInvite(text);
  $('#invite-preview').textContent=invite ? '请核对 '+invite.url+':'+invite.port+' · 房间 '+invite.roomId+'，如有口令请另填。'
    : text ? '邀请格式不正确，请粘贴完整邀请或清空后手动填写。' : '';
  if (invite) {
    $('#set-room-url').value=invite.url;
    $('#set-room-port').value=invite.port;
    $('#set-room-id').value=invite.roomId;
    $('#set-room-pass').value='';
  }
  roomProbeToken++;
  setRoomHint('');
  paintRoomChecks();
};
for (const id of ['url','port','id','pass']) $('#set-room-'+id).addEventListener('input',()=>{
  $('#set-room-'+id).removeAttribute('aria-invalid');
  roomProbeToken++;
  setRoomHint('');
  paintRoomChecks();
});
$('#room-test').addEventListener('click', async () => {
  const cfg = roomFormPatch();
  if (!checkRoomForm(true)) return;
  const token=++roomProbeToken;
  setRoomHint('正在探测服务端…', 'room-hint');
  const res = await api.roomTest({ url: cfg.url, port: cfg.port }).catch(e=>({ok:false,error:e.message}));
  if (token!==roomProbeToken) return;
  $('#room-test').title=res?.ver ? '服务端 '+res.ver : '';
  paintRoomChecks();
  if (res?.ok && res.protoOk && res.serviceOk!==false) {
    setRoomHint('连接正常，可以加入', 'room-hint ok', 20000);
  } else {
    setRoomHint(res?.error || '服务身份不符', 'room-hint bad', 20000);
  }
});

$('#room-create').onclick=async event=>{
  const button=event.currentTarget;
  if (!checkRoomForm()) return;
  button.disabled=true;
  try {
    const res=await api.serverStart({port:Number($('#set-server-port').value)});
    renderServerState(res.state);
    if (!res.ok || !res.state.running) return setRoomHint(res.error || '本机服务启动失败','room-hint bad');
    if (!creatingRoom) return;
    $('#set-room-url').value='127.0.0.1';
    $('#set-room-port').value=res.state.port;
    await joinRoom();
  } catch (e) { setRoomHint(e.message,'room-hint bad'); }
  finally { button.disabled=false; }
};
$('#room-connect').addEventListener('click', async () => {
  const text=$('#set-room-invite').value.trim();
  if (text && !parseInvite(text)) return setRoomHint('请检查邀请格式或清空邀请','room-hint bad');
  try { await joinRoom(); } catch(e) { setRoomHint(e.message,'room-hint bad'); }
});
async function joinRoom() {
  const patch = roomFormPatch();
  if (!checkRoomForm()) return;
  editingRoom=false;
  roomProbeToken++;
  $('#set-room-invite').value='';
  $('#invite-preview').textContent='';
  patch.enabled = true;
  $('#set-room-enabled').checked = true;
  state.cfg = { ...state.cfg, room: { ...(state.cfg.room || {}), ...patch } };
  setRoomHint('正在加入…', 'room-hint');
  await api.setConfig({ room: patch });
  // 拿回握手后的真实状态立刻重画一次提示行：配置没变时主进程会直接 no-op（已经在房间里了），
  // 光等状态广播的话，这句"正在加入…"就可能一直挂在那儿
  const snap = await api.roomReconnect();
  if (snap) state.room = snap;
  state.roomHintManual = null;
  renderRoomStatus(state.room);
}

$('#room-disconnect').addEventListener('click', async () => {
  editingRoom=false;
  roomProbeToken++;
  $('#set-room-enabled').checked = false;
  state.cfg = { ...state.cfg, room: { ...(state.cfg.room || {}), enabled: false } };
  const snap = await api.roomLeave();
  if (snap) state.room = snap;
  // 先落状态再写提示：这句"已离开房间"记的是"离开后"的状态，才不会被下一次刷新冲掉
  setRoomHint('已离开房间', 'room-hint');
  renderRoomStatus(state.room);
});

// 顶栏胶囊：点一下打开设置（就在房间卡片里改）
function openRoomSettings() {
  openSettings();
  showSettingsPage($('#settings-dialog'), 'room');
  revealSetting($('#room-join-mode'));
}
$('#room-chip').addEventListener('click', openRoomSettings);

// ---------------------------------------------------------------------------
// 在本机开房：服务端内嵌跑在应用里（打包后没有 node/npm，见 src/local-server.js）
// ---------------------------------------------------------------------------
function fmtUptime(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h} 小时 ${m} 分`;
  if (m) return `${m} 分 ${s % 60} 秒`;
  return `${s} 秒`;
}

/**
 * 画"在本机开房"那一块。文案全部由主进程给的真实状态推导 ——
 * 这里不猜"应该"是什么状态，只负责把状态说清楚（和房间提示行同一个原则）。
 */
function renderServerState(st) {
  const box = $('#server-state');
  if (!box) return;
  localStatus=st;
  const select=$('#set-room-adapter');
  const options=st?.interfaces || (st?.lan || []).map(address=>({address,name:'本机网卡'}));
  const signature=JSON.stringify(options);
  if (select && select.dataset.list!==signature) {
    const before=select.value;
    select.dataset.list=signature;
    select.replaceChildren(...options.map(o=>new Option(o.name+' · '+o.address,o.address)));
    if (options.length!==1) select.prepend(new Option(options.length?'请选择要分享的网卡':'未找到可分享地址',''));
    select.value=options.some(o=>o.address===before)?before:options.length===1?options[0].address:'';
  }
  if (select) paintRoomChecks();
  const addr = $('#server-addr');
  const log = $('#server-log');
  if (!st || !st.running) {
    const err = st && st.error;
    box.textContent = err ? `未启动：${err}` : '未启动';
    box.className = err ? 'room-hint bad' : 'room-hint';
    addr.textContent = '';
    if (log) log.hidden = true;
    return;
  }
  const bits = [`运行中 · 端口 ${st.port}`, `房间 ${st.rooms} 个`, `在线 ${st.peers} 人`];
  if (st.uptime) bits.push(`已跑 ${fmtUptime(st.uptime)}`);
  if (st.ver) bits.push(`v${st.ver}`);
  box.textContent = bits.join(' · ');
  box.className = 'room-hint ok';
  const lan = (st.lan || []).map((ip) => `${ip}:${st.port}`);
  addr.textContent = lan.length
    ? `本机地址：${lan.join('  /  ')} —— 同一局域网的朋友填这个`
    : '本机地址：没找到内网 IP（这台机器只有回环网卡？）自己填 127.0.0.1';
  if (log) {
    const atBottom = log.hidden || log.scrollHeight - log.clientHeight - log.scrollTop < 2;
    const scrollTop = log.scrollTop;
    log.hidden = false;
    const lines = (st.log || []);
    const signature = JSON.stringify(lines);
    if (log.dataset.signature !== signature) {
      log.dataset.signature = signature;
      log.replaceChildren(...lines.map(line => {
        const row = document.createElement('div');
        row.className = 'server-log-row';
        const match = /^\[([^\]]+)\]\s+(INFO|WARN|DEBUG|ERROR)\s+(.*)$/.exec(line);
        if (!match) { row.textContent = line; return row; }
        const [, timestamp, level, detail] = match;
        const time = document.createElement('time');
        time.dateTime = timestamp;
        time.textContent = new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false });
        const badge = document.createElement('span');
        badge.className = 'server-log-level ' + level.toLowerCase();
        badge.textContent = { INFO: '信息', WARN: '警告', DEBUG: '调试', ERROR: '错误' }[level];
        const message = document.createElement('span');
        message.textContent = detail
          .replace(/^join (\S+) nick=(.*?) id=\S+ 人数=(\d+)$/, '「$2」加入房间 $1 · 在线 $3 人')
          .replace(/^leave (\S+) id=\S+ 人数=(\d+)$/, '成员离开房间 $1 · 在线 $2 人')
          .replace(/^room (\S+) /, '房间 $1 ');
        row.append(time, badge, message);
        return row;
      }));
      log.scrollTop = atBottom ? log.scrollHeight : scrollTop;
    }
  }
}

async function refreshServerStatus() {
  try {
    renderServerState(await api.serverStatus());
  } catch {}
}

$('#server-start').addEventListener('click', async () => {
  const btn = $('#server-start');
  btn.disabled = true;
  $('#server-state').textContent = '正在启动…';
  $('#server-state').className = 'room-hint';
  try {
    // 端口直接从输入框读：改完端口立刻点启动时，不依赖 change 事件先落盘
    const res = await api.serverStart({ port: Number($('#set-server-port').value) });
    renderServerState(res && res.state);
  } finally {
    btn.disabled = false;
  }
});

$('#server-stop').addEventListener('click', async () => {
  const btn = $('#server-stop');
  btn.disabled = true;
  try {
    renderServerState(await api.serverStop());
  } finally {
    btn.disabled = false;
  }
});

// 只在设置页开着时轮询（房间数/在线人数/日志会变；关着的时候没人看）
setInterval(() => {
  const dlg = $('#settings-dialog');
  if (dlg && dlg.open) refreshServerStatus();
}, 2000);


/** 图例里没有现成素材的类别（任务区域/刷新点/玩家/轨迹/标注/队友）用内联小图 */
function legendSwatch(kind, color, initial) {
  const c = color || '#f59e0b';
  if (kind === 'peer') {
    // 队友位置保留昵称首字，参与任务使用同色的房间队号。
    return `<svg class="legend-swatch" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7" fill="rgba(9,12,18,0.85)" stroke="${c}" stroke-width="2"/>` +
      `<text x="10" y="13.6" text-anchor="middle" font-size="9.5" font-weight="700" fill="${c}">${escapeHtml(initial || '?')}</text></svg>`;
  }
  // 文字类图例（任务名称）：画一个 A，和地图上的文字标注对应
  if (kind === 'text') return `<svg class="legend-swatch" viewBox="0 0 20 20"><text x="10" y="14.6" text-anchor="middle" font-size="13" font-weight="700" fill="${c}">A</text></svg>`;
  if (kind === 'zone') return `<svg class="legend-swatch" viewBox="0 0 20 20"><rect x="3" y="5" width="14" height="10" rx="1" fill="${c}" fill-opacity="0.25" stroke="${c}" stroke-width="1.6"/></svg>`;
  if (kind === 'spot') return `<svg class="legend-swatch" viewBox="0 0 20 20"><circle cx="10" cy="10" r="5.5" fill="${c}" fill-opacity="0.18" stroke="${c}" stroke-width="1.6" stroke-dasharray="3 2"/></svg>`;
  if (kind === 'player') return `<svg class="legend-swatch" viewBox="0 0 20 20"><circle cx="10" cy="10" r="6" fill="${c}" fill-opacity="0.25"/><path d="M16.5 10 L5.5 5.2 L8.4 10 L5.5 14.8 Z" fill="${c}" stroke="#0b0e13" stroke-width="1"/></svg>`;
  if (kind === 'trail') return `<svg class="legend-swatch" viewBox="0 0 20 20"><polyline points="2.5,14.5 7.5,7 12.5,11.5 17.5,4.5" fill="none" stroke="${c}" stroke-width="2.2" opacity="0.85"/></svg>`;
  if (kind === 'pen') return `<svg class="legend-swatch" viewBox="0 0 20 20"><path d="M3 15 C6.5 6, 11.5 16.5, 17 5.5" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/></svg>`;
  return '';
}

// ---------------------------------------------------------------------------
// 手动标注（画笔 / 路径 / 直线 / 箭头 / 椭圆 / 矩形；按地图分开存）
// ---------------------------------------------------------------------------
const ANNO_DEFAULT = { tool: 'pen', width: 4 };
const anno = {
  store: {},                 // { mapId: [stroke] }（世界坐标）
  active: false,
  style: { ...ANNO_DEFAULT },

  sent: null,                // 房间同步基准 { mapId, byId: Map(id -> stroke) }
};
window.__anno = anno; // 可视化自检用（tools/verify-annotations.js）

function currentAnnos() {
  const id = currentMapId();
  return id ? anno.store[id] || [] : [];
}

async function initAnnos() {
  $('#anno-collapse').addEventListener('click', () => $('#btn-draw').click());
  $('#btn-draw').addEventListener('click', event => {
    const bar = $('#anno-bar');
    bar.hidden = !bar.hidden;
    if (bar.hidden && view.drawMode) view.setDrawMode(null);
    event.currentTarget.setAttribute('aria-expanded', String(!bar.hidden));
    event.currentTarget.classList.toggle('active', !bar.hidden);
  });
  try {
    anno.store = (await api.getAnnotations()) || {};
  } catch (e) {
    console.warn('标注数据读取失败（不影响使用）', e);
    anno.store = {};
  }

  jsonTransfer($('#anno-transfer'), 'annotations', currentAnnos, async strokes => {
    const mapId = currentMapId();
    const saved = await api.setAnnotations({ ...anno.store, [mapId]: strokes });
    anno.store[mapId] = saved[mapId] || [];
    if (currentMapId() !== mapId) return;
    view.setAnnotations(anno.store[mapId]);
    syncAnnosToRoom(mapId, anno.store[mapId]);
    renderLegend();
  }, currentMapId);
  $('#anno-undo').addEventListener('click', () => { view.undoAnno(); renderLegend(); });
  $('#anno-clear').addEventListener('click', async () => {
    const mapId = currentMapId();
    const n = currentAnnos().length;
    if (!n) return;
    const before = JSON.stringify(currentAnnos());
    if (!await appDialog.confirm(`清空本图 ${n} 笔标注？（其它地图的标注不受影响）`)) return;
    if (mapId !== currentMapId() || before !== JSON.stringify(currentAnnos())) return appDialog.alert('地图或标注已变化，请重新核对。');
    view.clearAnnos();
    renderLegend();
  });
  // 取消只丢弃当前草稿，已保存标注仍然保留。
  $('#anno-cancel').addEventListener('click', (e) => {
    view.cancelDraw();
    e.currentTarget.blur();
  });
  // 工具常驻顶栏：点一下进入标注（用这个工具），再点同一个工具就退出（等于原来的"完成"）
  for (const btn of document.querySelectorAll('.anno-tool')) {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.tool;
      if (!state.detail) { btn.blur(); return; } // 还没识别到地图：没地方画
      const same = view.drawMode && view.drawMode.tool === tool;
      anno.style.tool = tool;
      view.setDrawMode(same ? null : { ...anno.style });
      btn.blur();
    });
  }
  for (const btn of document.querySelectorAll('#anno-widths button')) {
    btn.addEventListener('click', () => {
      anno.style.width = Number(btn.dataset.width) || 4;
      document.querySelectorAll('#anno-widths button').forEach((b) => b.classList.toggle('active', b === btn));
      view.setAnnoStyle({ width: anno.style.width });
      btn.blur();
    });
  }
  // 标注变化 -> 记到当前地图 + 防抖落盘 + 同步给房间；顺手更新图例里的笔数
  view.onAnnoChange = (list) => {
    const id = currentMapId();
    if (id && list.length > (anno.store[id]?.length || 0) && !view.groupVisible('anno')) {
      view.setMarkerToggles({ ...view.markerToggles, anno: true });
      api.setConfig({ markerToggles: { anno: true } }).catch(() => {});
    }
    if (id) anno.store[id] = list;
    scheduleAnnoSave();
    syncAnnosToRoom(id, list);
    renderLegend();
  };
  view.onDrawModeChange = (mode) => {
    anno.active = Boolean(mode);
    // 工具条常驻：只切"哪个工具亮着"和「取消」能不能点（退出走「取消」/ Esc / 再点一次当前工具）
    document.querySelectorAll('.anno-tool').forEach((b) => b.classList.toggle('active', Boolean(mode) && b.dataset.tool === mode.tool));
    $('#anno-cancel').disabled = !mode;
    if (mode) {
      anno.style = { tool: mode.tool, width: mode.width };
      document.querySelectorAll('#anno-widths button').forEach((b) => b.classList.toggle('active', Number(b.dataset.width) === mode.width));
    }
  };

  // Ctrl+Z 撤销，Esc 由 MapView 处理。
  window.addEventListener('keydown', (e) => {
    if (!anno.active) return;
    if (isEditableKeyEvent(e)) return;
    if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 'z') {
      e.preventDefault();
      view.undoAnno();
      renderLegend();
    }
  });
}

function scheduleAnnoSave() {
  // The main process owns the only debounce and flushes pending strokes on exit.
  api.setAnnotations(anno.store).catch(() => {});
}

function pushMyAnnosToRoom() {
  const id = currentMapId();
  if (!id) return;
  const list = (anno.store[id] || []).filter((s) => s && s.id).slice(-100);
  if (!list.length) return;
  for (const s of list) roomAnno({ op: 'add', map: id, anno: { ...s, map: id } });
}

/** 发给房间的标注操作（IPC 是异步的，失败也不该冒出未处理的 rejection） */
function roomAnno(msg) {
  try {
    const p = api.roomAnno(msg);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {}
}

/**
 * 标注增删同步给房间（只发"变了的那一笔"，不做全量）。
 *
 * 换图时不动：`anno.sent.mapId` 变了就只重置基准，不然每切一次图都会把
 * 那张图上我画过的几十笔全当作"新增"糊给队友。进房时的补发见 pushMyAnnosToRoom。
 */
function syncAnnosToRoom(mapId, list) {
  if (!mapId) return;
  const cur = new Map((list || []).filter((s) => s && s.id).map((s) => [s.id, s]));
  const before = anno.sent && anno.sent.mapId === mapId ? anno.sent.byId : null;
  if (!before) {
    anno.sent = { mapId, byId: cur };
    return;
  }
  for (const [id, s] of cur) {
    if (!before.has(id)) roomAnno({ op: 'add', map: mapId, anno: { ...s, map: mapId } });
  }
  for (const id of before.keys()) {
    if (!cur.has(id)) roomAnno({ op: 'del', map: mapId, id });
  }
  anno.sent = { mapId, byId: cur };
}

// ---------------------------------------------------------------------------
// 任务侧边栏
//
// 思路：不猜"玩家接了哪些任务"（日志里拿不到可靠状态），而是把完整任务库做成
// 离线可搜索的清单（商人 -> 阶段），玩家勾选自己在做的，地点就画到地图上。
// 勾选状态按存档长期保留；地图识别、楼层高度是自动的。
// ---------------------------------------------------------------------------
const QUEST_UI_DEFAULT = {
  // 三个筛选出厂都不选（用户 2026-11-11："软件默认任务过滤应该是一个不选"）：
  // 新装打开就能看到完整任务库，而不是"还没有勾选任何任务"的空列表。
  open: true, mapOnly: false, locationOnly: false, showKill: false, checkedOnly: false,
  taskColors: false,      // 同一张图多个已勾选、有地点的任务用不同颜色（默认关）
  logSync: true,          // 日志识别任务：自动同步任务栏/任务线（默认开）
  pendingCutoff: null,   // 转生弹窗里用户点「删除」时要写的切点 {mode, at}
  eitherCheckedOnly: false, hideAcceptOnLog: true, showManualProgressOnLog:false, noticeCompletion: false, showPeerSync:false,
  hidePeerMapCounts:false,
  peerCheckedOnly: false, // 只看队友勾选的任务（房间共享的勾选）
  showDone: false,        // 只看已完成的任务（默认关 = 这类不占列表；开了就**只剩**这一类）
  showIgnored: false,     // 用户主动放弃，含旧版未区分原因的标记
  showFailed: false,
  inactiveOnly: false,
  groupByMap: true,
  groupByTrader: true,
  trader: '', levelMax: 0, query: '', opacity: 0.25,
  carryOnly: false,
  carryOpen: true,        // 底栏「本图要带」是否展开
};

/** 已经处理过的转生提示（key = 模式@切点时间戳），避免每次刷新都弹 */


/**
 * 用户**主动取消勾选**过的任务 id（用户 2026-11-30）。
 * 用途：日志识别把这些任务又勾回来时，弹一条横栏提醒——
 * 光靠"取消勾选"是拦不住日志的，必须让他把它们放进「不想做」。
 */
const userUnchecked = new Set();

const quest = {
  leaderQuests: null,
  dump: null,
  tradersById: new Map(),
  checked: new Set(),
  // 三个模式各一份进度（checked/done/skip/ignored）。上面那个 checked 是**当前模式**的引用，
  // 切模式时由 applyQuestProgress() 换过去 —— 所以别在别处整体重设 quest.checked。
  byMode: null,
  progressMode: null,    // 当前这套进度属于哪个模式（'regular' | 'pve' | 'pvps'）
  completedObjectives: new Set(),
  objectiveSubmittedCounts: new Map(),
  hiddenObjectives: new Set(),
  peerSkipped: new Set(),
  carried: new Set(),
  ui: { ...QUEST_UI_DEFAULT },
  peerIdx: { ids: new Set(), byTask: new Map(), byPeer: new Map() }, // 队友勾选的任务（房间共享）
  expanded: new Set(),
  collapsedTraders: new Set(),
  openedMapGroups: new Set(),
  taskColors: new Map(), // 当前地图已勾选、有地点的任务 -> 颜色（至少 2 个才启用）
  colorCoded: false,
  lastMapId: '__none__',
  loading: null,
  guides: null,          // data/task-guides.json（eftarkov 中文 Wiki 离线快照）
  guidesLoading: null,
  guideMeta: null,
  saveTimer: null,
  searchTimer: null,
};
window.__quest = quest; // 可视化自检用（tools/verify-quests.js）

/**
 * 勾选 / 取消勾选一个任务的**唯一写入口**（`quest.checked` 只管"任务栏里还有它"）。
 *
 * 这里维护一条不变式：**勾选 与「不想做」互斥**。
 *  - 勾上 = 我还在做它 -> 顺手把「不想做」摘掉（截图识别出它在任务栏里，就是最硬的证据）；
 *  - 取消勾选 = 不画到图上了，「不想做」标记不受影响（那是用户自己的决定）。
 * 反方向（标「不想做」-> 自动取消勾选）在 qlSetTaskIgnored 里做，因为那儿才是语义源头。
 * @returns {boolean} 值有没有真的变
 */
function setQuestChecked(taskId, on) {
  const id = String(taskId == null ? '' : taskId);
  if (!id || blockPrestigeTask(id)) return false;
  const want = Boolean(on);
  if (quest.checked.has(id) === want) return false;
  if (want) {
    quest.checked.add(id);
    questLine.ignored.delete(id);
    questLine.failed.delete(id);
  } else {
    quest.checked.delete(id);
    // 记住是**用户自己**取消的：日志识别再勾回来时要提示他换「不想做」
    userUnchecked.add(id);
  }
  qlRepaintSoon();   // 勾选/取消勾选也会改任务线的「进行中」和红色删除线
  return true;
}

/** 展开/收起任务侧边栏（面板、顶栏按钮、信息卡片让位 三处状态保持一致） */
// 局内临时展开不覆盖局外偏好。只在进入或离开时切换，位置和房间广播不能把面板收回。
let raidPanels = null;
function syncRaidLayout(s) {
  const inRaid = s.raidActive === true;
  const immersive = inRaid && state.cfg.raidImmersive === true;
  const panel = $('#quest-panel');
  if (immersive && !raidPanels) {
    raidPanels = { quest: !panel.classList.contains('collapsed'), legend: !$('#legend-panel').classList.contains('collapsed') };
    setQuestPanelOpen(false);
    setLegendOpen(false);
  } else if (!immersive && raidPanels) {
    setQuestPanelOpen(raidPanels.quest);
    setLegendOpen(raidPanels.legend);
    raidPanels = null;
  }

  const box = $('#quest-carry');
  const placement = inRaid ? state.cfg.carryRaidPosition || 'hide' : state.cfg.carryPosition === 'top' ? 'top' : 'sidebar';
  if (box.dataset.placement === placement) return;
  box.dataset.placement = placement;
  delete box.dataset.raidOpen;
  const detached = placement !== 'sidebar';
  const parent = detached ? $('#map-root') : panel.querySelector('.quest-content');
  closeCarryPopup();
  if (box.parentElement !== parent) parent.appendChild(box);
  $('#quest-carry-only-open').hidden = detached;
  $('#qcarry-only').hidden = detached;
  setCarryOnly(panel, $('#qcarry-only'), !detached && quest.ui.carryOnly === true);
  applyCarryCollapsed();
  // 独立大地图第一次收到状态时，任务索引和地图可能都没就绪。待正常加载完成再计算需求。
  if (quest.tasksById && state.detail) renderQuestCarry();
}

function setQuestPanelOpen(open) {
  $('#quest-panel').classList.toggle('collapsed', !open);
  $('#quest-panel').inert = !open;
  $('#btn-quests').classList.toggle('active', Boolean(open));
  document.body.classList.toggle('quest-open', Boolean(open));
  if (!raidPanels) quest.ui.open = Boolean(open);
  const edge = $('#quest-edge');
  if (edge) {
    edge.textContent = open ? '‹' : '›';
    edge.setAttribute('aria-expanded', String(open));
    edge.setAttribute('aria-label', open ? '收起任务栏' : '展开任务栏');
  }
}

function setLegendOpen(open) {
  $('#legend-panel').classList.toggle('collapsed', !open);
  $('#legend-panel').inert = !open;
  $('#btn-legend').classList.toggle('active', open);
  const edge = $('#legend-edge');
  edge.textContent = open ? '›' : '‹';
  edge.setAttribute('aria-expanded', String(open));
  edge.setAttribute('aria-label', open ? '收起图例' : '展开图例');
}

function syncBigMapProgress(config, mode) {
  if (!config?.byMode || !quest.byMode) return false;
  const incoming = JSON.stringify(config.byMode);
  if (incoming === JSON.stringify(lastMainState?.config?.quests?.byMode) ||
      incoming === JSON.stringify(serializeByMode(quest.byMode))) return false;
  quest.byMode = loadProgressByMode(config);
  applyQuestProgress(mode ?? quest.progressMode);
  return true;
}

/**
 * 把某个模式的进度挂到"当前"这几个集合上（切模式 / 初始化都走它）。
 *
 * 关键点：`quest.checked` / `questLine.done|skip|ignored` 拿到的是 byMode 里那几个 Set 的
 * **同一个引用**，所以后面的增删直接落在对应模式的存档上，不用再同步一次。
 * 反过来说：**别整体重设这几个变量**（`quest.checked = new Set()` 这种），
 * 那样就切断了和 byMode 的连接，改动会丢。
 */
function applyQuestProgress(mode) {
  const m = normMode(mode);
  if (!quest.byMode) quest.byMode = loadProgressByMode((state.cfg && state.cfg.quests) || {});
  const p = quest.byMode[m];
  quest.progressMode = m;
  quest.operations?.sync();
  quest.checked = p.checked;
  if (quest.sessionMode !== m) {
    quest.sessionMode = m;
    const source = lastMainState?.gameMode === m ? lastMainState : null;
    quest.hiddenObjectives = new Set(source?.questSkipped || []);
    quest.carried = new Set(source?.questCarried || []);
  }
  quest.completedObjectives = p.completedObjectives;
  quest.pausedObjectives = p.pausedObjectives;
  quest.objectiveSubmittedCounts = p.objectiveSubmittedCounts;
  questLine.done = withPrestigeDone(p.done, () => prestigeDone);
  questLine.skip = p.doneSkip;
  questLine.ignored = p.ignored;
  questLine.failed = p.failed;
  return m;
}

// 手动进度和日志状态共用集合，转生时清空指定档案再重放日志。
function resetQuestProgress(info) {
  const progress = quest.byMode?.[info.mode];
  if (!progress) return false;
  for (const collection of Object.values(progress)) collection.clear?.();
  progress.raidProgressAt = 0;
  delete progress.lastBoundary;
  if (info.mode !== quest.progressMode) return false;
  quest.hiddenObjectives.clear();
  quest.peerSkipped.clear();
  quest.carried.clear();
  userUnchecked.clear();
  routeStopDecisions.clear();
  skippedRouteTasks.clear();
  dollTarget = null;
  dollRequest++;
  scheduleDollTracking();
  clearQuestLocation();
  if (routeActive) clearTaskRoute('map-change');
  return true;
}

/**
 * 设置页「目录」卡片里那行状态：上次读取的时间 + 攒了多少条任务事件。
 *
 * 用户 2026-12-01 要求把日志识别的控件挪到目录卡片里，那"现在到底读没读到"
 * 就得有个地方能看见 —— 不然开关亮着、日志目录填错，界面上一点提示都没有。
 */
function paintLogState() {
  $('#quest-list')?.classList?.toggle('hide-auto-accept', hideQuestAccept(quest.ui, state.questLogDiagnostic));
  document.body.classList.toggle('hide-log-progress', hideQuestProgressActions(quest.ui, state.questLogDiagnostic));
  const el = $('#set-log-state');
  if (!el) return;
  const off = quest.ui && quest.ui.logSync === false;
  const d = off ? null : state.questLogDiagnostic;
  const label = { waiting: '等待任务日志', watching: '正在监听', blocked: '读取受阻，等待重试', recovered: '已恢复监听', error: '读取异常', stopped: '已暂停' };
  const eventLabel = { started: '接取', completed: '完成', failed: '失败' };
  const formatTime = (ms) => Number.isFinite(ms) ? new Date(ms).toLocaleString('zh-CN', { hour12: false }) : '尚未读取';
  const lines = [`任务日志监听：${off ? '已暂停' : label[d && d.state] || '等待任务日志'}`];
  lines.push(`监听文件：${d && d.filePath || '暂无'}`);
  lines.push(`最后成功读取：${formatTime(d && d.lastReadAt)}`);
  const event = d && d.lastEvent;
  if (event) lines.push(`最近任务事件：${eventLabel[event.status] || '未知'} ${event.questId}${event.dt == null ? '' : ' · ' + formatTime(event.dt * 1000)}`);
  else lines.push('最近任务事件：暂无');
  if (d && d.lastError) lines.push(`错误：${d.lastError.operation}（${d.lastError.code}）`);
  if (!off && state.questLogProgress) lines.push(`累计 ${Number(state.questLogProgress.count) || 0} 条任务事件`);
  el.textContent = lines.join('\n');
}

function applyQuestLogProgress(data) {
  state.questLogProgress = data || null;
  quest.operations?.syncLog();
  paintLogState();
  const storyChanged = applyStoryLogProgress(data);
  if (!data || !quest.dump || !quest.ui || quest.ui.logSync === false) return storyChanged;
  const mode = normMode(quest.progressMode || state.gameMode);
  const m = data.modes && data.modes[mode];
  if (!m) return storyChanged;
  const known = new Set((quest.dump.tasks || []).map((t) => t.id));
  let changed = false;
  const add = (set, id) => {
    if (!known.has(id) || set.has(id)) return;
    set.add(id);
    changed = true;
    // **用户刚取消、日志又勾回来**：弹横栏告诉他正确的取消方式（用户 2026-11-30）
    if (set === quest.checked && userUnchecked.has(id)) {
      const task = (quest.dump.tasks || []).find((t) => t.id === id);
      const name = (task && task.name) || id;
      showQuestNotice(`日志已恢复接取「${name}」。如需隐藏，请选择「不想做」。`);
      userUnchecked.delete(id);   // 提示过一次就够，别每次重建都弹
    }
  };
  const del = (set, id) => {
    if (set.delete(id)) changed = true;
  };
  for (const id of m.done || []) {
    // **用户标了「不想做」的，日志一个字都不许改**（用户 2026-11-30 明确要求）。
    // 原来这里会 del(ignored)/del(skip)，等于日志把用户的决定推翻了。
    if (questLine.ignored.has(id) || questLine.skip.has(id)) continue;
    add(questLine.done, id);
    del(questLine.failed, id);
    del(quest.checked, id);
  }
  for (const id of m.failed || []) {
    if (questLine.done.has(id) || questLine.ignored.has(id)) continue;
    add(questLine.failed, id);
    del(quest.checked, id);
  }
  for (const id of m.checked || []) {
    // skip（不想做）也要跳过 —— 原来只挡了 done/ignored，日志会把"不想做"删掉
    if (questLine.done.has(id) || questLine.ignored.has(id) || questLine.skip.has(id)) continue;
    // 旧接取快照不能覆盖手动标记的失败。重新接取由勾选或截图确认。
    if (questLine.failed.has(id)) continue;
    add(quest.checked, id);
  }

  if (changed) {
    saveQuestCfg(true).catch(() => {});
    refreshQuests();
    if (questLine.lines) qlRepaintSoon();
  }
  return changed || storyChanged;
}

/** 切模式：换集合 + 把跟"进度"有关的界面全部重画一遍 */
function applyQuestMode(mode) {
  // 初始化还没跑（第一次广播可能先到）：initQuests() 会用当时的 state.gameMode 自己对齐
  if (!quest.byMode) return;
  if (quest.jumpFilters && quest.progressMode !== mode) restoreQuestFilters(false);
  const m = applyQuestProgress(mode);
  // 剧情进度也按模式分开：换集合 + 弹窗开着就重画
  applyStoryProgress(mode);
  if (quest.allTasks) {
    selectQuestCatalog(m);
    refreshQuestCardForMap(true);
  }
  // 剧情弹窗开着就按新模式的进度重画（列表页算的是每条线完成了几步，也要重算）
  const sdlg = $('#story-dialog');
  if (story.data && sdlg && sdlg.open) {
    if (story.current) renderStorySteps(story.data.storylines.find((x) => x.id === story.current) || null);
    else renderStoryList();
  }
  // 切模式后，如果已经收到过日志快照，把该模式那一份立刻套上。
  if (state.questLogProgress) applyQuestLogProgress(state.questLogProgress);
  // 启动时补一次转生检测（识别一直开着的用户原来永远看不到弹窗）
  if (!BIGMAP && quest.ui.logSync !== false) prestigePanel.suggest(state.questLogProgress);
  // 任务面板列表 + 地图上的任务点 + 图例计数 + 地图下拉 + 底栏「本图要带」一起重来
  if (quest.dump) refreshQuests();
  // 任务线弹窗：进度换了，列表/连线图的勾选态全要重画
  if (questLine.lines || $('#questline-dialog')?.open) qlRender();
  // 藏身处等级每个模式一套：设置页开着就把那些下拉重画（值不一样）
  const dlg = $('#settings-dialog');
  if (dlg && dlg.open) { renderPlayerSettings(); renderHideoutLevels(); }
  return m;
}

function initQuests() {
  const cfg = (state.cfg && state.cfg.quests) || {};
  quest.ui = { ...QUEST_UI_DEFAULT, ...cfg };
  for (const key of squadFilterReset(quest.ui)) quest.ui[key] = false;
  view.setQuestOpacity(quest.ui.opacity);

  // 进度按模式分开（用户 2026-11-12）：三份独立存档，切模式就换一套集合。
  // 全读进内存（每个模式四个 Set，几百个 id，很小），切模式时不用等配置往返。
  quest.byMode = loadProgressByMode(cfg);
  applyQuestProgress(state.gameMode);
  questInventory.setMode(state.gameMode || state.applyState?.gameMode);
  if (state.questLogProgress) applyQuestLogProgress(state.questLogProgress);

  // 任务线（questline）的视图状态：展开的线 / 自动隐藏 / 单步线 / 列表还是连线图
  questLine.expanded = new Set(Array.isArray(cfg.lineExpanded) ? cfg.lineExpanded : []);
  questLine.autoHide = cfg.lineAutoHide !== false;
  questLine.showSingle = Boolean(cfg.lineSingle);
  // 视图：默认列表（一条线一条线地打勾最顺手），连线图当"看前置关系"的备选
  questLine.view = cfg.lineView === 'graph' ? 'graph' : 'list';
  qlInit();

  const panel = $('#quest-panel');
  // 窄视口（高 DPI 缩放时 CSS 视口可能只有 ~950px）先收起，别把地图挤没了（与图例面板一致）
  setQuestPanelOpen(quest.ui.panelOpen ?? (quest.ui.open !== false && window.innerWidth >= 1180));

  // 顶栏开关
  const rememberPanel = open => {
    questCards.manual('quest');
    // 自动定位任务会临时展开面板，只有手动操作才改变下次启动的偏好。
    if (raidPanels) return setQuestPanelOpen(open);
    quest.ui.panelOpen = open;
    setQuestPanelOpen(open);
    saveQuestCfg(true).catch(() => {});
  };
  $('#btn-quests').addEventListener('click', () => rememberPanel(panel.classList.contains('collapsed')));
  $('#quest-edge').addEventListener('click', () => $('#btn-quests').click());
  $('#quest-close').addEventListener('click', () => rememberPanel(false));

  // 日志识别任务：默认开；按钮只负责暂停/恢复。结果由主进程广播，按当前模式落地。
  const paintLogSync = () => {
    const on = quest.ui.logSync !== false;
    const sbtn = $('#set-log-sync');
    if (sbtn) {
      sbtn.classList.toggle('active', on);
      sbtn.textContent = on ? '日志识别任务：开' : '日志识别任务：关';
    }
    paintLogState();
  };
  const applyLogSync = () => {
    if (state.questLogProgress) applyQuestLogProgress(state.questLogProgress);
    api.questLogSync().then((data) => { if (data) applyQuestLogProgress(data); }).catch(() => {});
  };
  /**
   * 开 / 关。任务栏标题和设置页「目录」两个按钮共用这一份逻辑
   * （用户 2026-12-01：控件在设置里也放一份，换目录时顺手就能开）。
   */
  const toggleLogSync = async () => {
    const turningOn = quest.ui.logSync === false;
    quest.ui.logSync = turningOn;
    quest.operations?.syncLog();
    state.questLogDiagnostic = null;
    paintLogSync();
    saveQuestCfg();
    // 开关应立即到主进程，恢复后才读取历史。普通进度仍走延时保存。
    try {
      await api.setConfig({ quests: { logSync: turningOn } });
      if (quest.ui.logSync) applyLogSync();
    } catch { paintLogState(); }
  };

  paintLogSync();
  const setLogSyncBtn = $('#set-log-sync');
  if (setLogSyncBtn) setLogSyncBtn.addEventListener('click', toggleLogSync);

  // 「重新读取」：换过日志目录、或手动动过日志文件之后，立刻重扫一遍
  const setLogRefresh = $('#set-log-refresh');
  if (setLogRefresh) {
    setLogRefresh.addEventListener('click', async () => {
      const el = $('#set-log-state');
      if (el) el.textContent = '正在重新读取日志…';
      try {
        const data = await api.questLogSync();
        if (data) applyQuestLogProgress(data);
        else paintLogState();
      } catch {
        paintLogState();
      }
    });
  }

  const grip = $('#quest-grip');
  let desired = 310;
  try { desired = Number(localStorage.getItem('quest-width')) || 310; } catch {}
  const resize = () => {
    const width = questPanelWidth(desired, innerWidth);
    document.documentElement.style.setProperty('--quest-width', `${width}px`);
    grip.setAttribute('aria-valuenow', width);
  };
  const remember = () => { try { localStorage.setItem('quest-width', String(desired)); } catch {} };
  grip.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointermove', event => {
    if (!grip.hasPointerCapture(event.pointerId)) return;
    desired = questPanelWidth(event.clientX - panel.getBoundingClientRect().left, innerWidth);
    resize();
  });
  grip.addEventListener('lostpointercapture', remember);
  grip.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    desired = questPanelWidth(panel.offsetWidth + (event.key === 'ArrowRight' ? 16 : -16), innerWidth);
    resize(); remember();
  });
  window.addEventListener('resize', resize);
  resize();
  syncCarryPreferences();
  for (const input of document.querySelectorAll('[data-carry-pref]')) {
    input.onchange = async () => {
      const key = input.dataset.carryPref;
      const patch = { [key]: key === 'carryReminder' ? !input.checked : input.checked };
      try {
        await api.setConfig(patch);
        Object.assign(state.cfg, patch);
        applyPatchToViews(patch);
      } catch {
        syncCarryPreferences();
        showQuestNotice('设置保存失败');
      }
    };
  }
  $('#quest-skip-all').addEventListener('click', () => {
    for (const { sl, step } of trackedStoryStages()) {
      if (stageMaps(step).some(m => m.mapId === currentMapId())) storyRaid().hidden.add(storyStageId(sl, step));
    }
    if (state.cfg.showOperations) quest.operations?.skipAll();
    skipRaidObjectives(quest.checked, quest.tasksById, quest.completedObjectives, quest.hiddenObjectives, quest.pausedObjectives, quest.ui.showOptional);
    clearQuestLocation();
    if (!quest.hiddenObjectives.size) return refreshStoryTracking();
    publishQuestPlan(); refreshQuests(); refreshQuestCardForMap(true);
  });
  $('#quest-restore').title = '恢复本局跳过的目标，暂停多局的目标请到「本局不参与」中恢复';
  $('#quest-restore').addEventListener('click', () => {
    storyRaid().hidden.clear();
    quest.operations?.restore();
    if (!quest.hiddenObjectives.size) return refreshStoryTracking();
    quest.hiddenObjectives.clear(); publishQuestPlan(); refreshQuests(); refreshQuestCardForMap(true);
  });
  const hideMet = $('#qcarry-hide-met');
  hideMet.checked = !!quest.ui.hideCarryMet;
  hideMet.onchange = () => {
    quest.ui.hideCarryMet = hideMet.checked;
    saveQuestCfg();
    renderQuestCarry();
  };
  const openCarryRequests = bindCarryRequest($('#carry-request'), {
    catalog:loadPriceCatalog,
    context: carryRequestContext, read: peerId => api.carryRequestNeeds(peerId), itemName: questItemName, save: saveCarryRequest,
  });
  if (!BIGMAP) {
    quest.leaderQuests = bindLeaderQuests({
      dialog:$('#leader-quests'), buttons:[$('#quest-leader-edit'),$('#qcarry-leader-edit')],
      getRoom:() => state.room, getTask:id => quest.tasksById?.get(id),
      send:edit => api.editPeerQuest(edit), notify:showQuestNotice,
    });
    api.onQuestEdit(applyLeaderQuestEdit);
  }
  api.onOpenSquadCarry(request => {
    closeCarryPopup();
    void openCarryRequests(request);
  });
  const history = $('#facility-history');
  async function renderFacilityHistory() {
    if (!history.open) return;
    const list = $('#facility-history-rows');
    const result = await api.squadNeeds();
    list.replaceChildren();
    for (const peer of result.peers.filter(p => p.record)) {
      const row = document.createElement('div'), button = document.createElement('button');
      button.type = 'button';
      button.textContent = '清除记录';
      button.onclick = async () => {
        if (!await api.forgetRoomHideout(peer.record)) storyToast('队友藏身处已更新，请重新选择');
        await renderFacilityHistory();
      };
      row.append(peer.name + ' · ' + new Date(peer.record.at).toLocaleString(),button);
      list.append(row);
    }
    if (!list.childElementCount) list.textContent = '当前房间和模式暂无离线记录';
  }
  history.ontoggle = renderFacilityHistory;
  api.onSquadNeedsChanged(() => { void openCarryRequests.refresh(); void renderFacilityHistory(); });
  $('#qcarry-request').addEventListener('click', event => {
    event.stopPropagation();
    closeCarryPopup();
    void openCarryRequests();
  });
  $('#qcarry-reset').addEventListener('click', e => {
    e.stopPropagation();
    declinedPickups.clear();
    searchKeys.clear();
    foundKeys.clear();
    syncKeySearch();
    storyRaid().carried.clear();
    quest.carried = new Set(carryRequests(quest.carried).map(r => r.record));
    publishQuestPlan();
    renderQuestCarry();
  });
  function changedTracking(fromSidebar = false) {
    const scope = state.room?.questScope;
    if (scope) {
      try {
        const key = 'sunmap.members.' + scope;
        const excluded = new Set(JSON.parse(localStorage.getItem(key) || '[]'));
        const selection = quest.pickPeers.selection();
        if (!selection) excluded.clear();
        else for (const m of trackingMembers()) selection.includes(m.id) ? excluded.delete(m.id) : excluded.add(m.id);
        localStorage.setItem(key,JSON.stringify([...excluded]));
        quest.memberSignature = '';
      } catch { storyToast('未能保存队友选择'); }
    }
    routeStopDecisions.clear();
    skippedRouteTasks.clear();
    if (fromSidebar) {
      quest.ui.squadOnly = false;
      $('#qc-squad').classList.remove('active');
      quest.ui.inactiveOnly = false;
      $('#qc-inactive').classList.remove('active');
      for (const [key, selector] of [['showDone', '#qc-done'], ['showIgnored', '#qc-ignored'], ['showFailed', '#qc-failed']]) {
        quest.ui[key] = false;
        $(selector).classList.remove('active');
      }
      quest.ui.peerCheckedOnly = !quest.ui.eitherCheckedOnly;
      quest.ui.checkedOnly = false;
      $('#qc-peer').classList.toggle('active', quest.ui.peerCheckedOnly);
      $('#qc-checked').classList.remove('active');
      saveQuestCfg();
    }
    // 手动改选在临时跳转结束后也应保留。
    if (quest.jumpFilters) quest.jumpFilters.peers = quest.pickPeers.selection();
    quest.pickRoute(questMembers(currentMapId()));
    refreshQuests({ roomOnly: true });
    if (lastMainState?.preflight) syncPreflight(lastMainState);
    rememberTaskRoute();
  }
  Object.assign(quest, bindMemberPickers(document, changedTracking, async record => {
    try {
      if (!await api.forgetRoomQuests(record)) storyToast('队友任务已更新，请重新选择');
    } catch { storyToast('未能清除离线任务记录'); }
  }));
  const carryOnly = $('#qcarry-only');
  const applyCarryOnly = () => setCarryOnly(panel, carryOnly, quest.ui.carryOnly === true);
  applyCarryOnly();
  const toggleCarryOnly = event => {
    event.stopPropagation();
    quest.ui.carryOnly = !quest.ui.carryOnly;
    if (quest.ui.carryOnly) quest.ui.carryOpen = true;
    applyCarryOnly();
    renderQuestCarry();
    saveQuestCfg();
  };
  carryOnly.addEventListener('click', toggleCarryOnly);
  $('#quest-carry-only-open').addEventListener('click', toggleCarryOnly);
  const carryHead = $('#qcarry-head');
  if (carryHead) {
    carryHead.addEventListener('click', () => {
      const box = $('#quest-carry');
      if (box.dataset.placement === 'corner') {
        box.dataset.raidOpen = String(box.dataset.raidOpen !== 'true');
        applyCarryCollapsed();
        return;
      }
      quest.ui.carryOpen = quest.ui.carryOpen === false;
      applyCarryCollapsed();
      saveQuestCfg();
    });
  }

  // 搜索（防抖，输入时列表实时收窄）。**只重画列表**（listOnly）：
  // 搜索词跟地图标记 / 图例 / 地图下拉 / 「本图要带」都没关系，重算那一坨纯属浪费。
  $('#quest-search-all').checked = quest.ui.searchAll === true;
  $('#quest-search-all').addEventListener('change', e => {
    quest.ui.searchAll = e.target.checked;
    saveQuestCfg(true).catch(() => {});
    refreshQuests({ listOnly: true });
  });
  $('#quest-clear').addEventListener('click', () => {
    const input = $('#quest-q');
    input.value = '';
    input.dispatchEvent(new Event('input'));
    input.focus();
  });
  $('#quest-q').addEventListener('input', (e) => {
    quest.requirementTier = null;
    quest.ui.query = e.target.value;
    clearTimeout(quest.searchTimer);
    quest.searchTimer = setTimeout(() => refreshQuests({ listOnly: true }), 120);
  });

  $('#qc-restore').addEventListener('click', () => restoreQuestFilters(true));

  // 筛选 chips
  const chip = (sel, key) => {
    const btn = $(sel);
    btn.classList.toggle('active', Boolean(quest.ui[key]));
    btn.addEventListener('click', () => {
      quest.requirementTier = null;
      quest.ui[key] = !quest.ui[key];
      for (const other of squadFilterReset(quest.ui, key)) {
        quest.ui[other] = false;
        $('#' + jumpChips[other]).classList.remove('active');
      }
      if (key === 'inactiveOnly' && quest.ui.inactiveOnly) {
        for (const k of ['peerCheckedOnly', 'eitherCheckedOnly', 'showDone', 'showIgnored', 'showFailed']) {
          quest.ui[k] = false;
          $('#' + jumpChips[k]).classList.remove('active');
        }
      } else if (['peerCheckedOnly', 'eitherCheckedOnly', 'showDone', 'showIgnored', 'showFailed'].includes(key)) {
        quest.ui.inactiveOnly = false;
        $('#qc-inactive').classList.remove('active');
      }
      if (quest.ui[key]) {
        const reset = key === 'eitherCheckedOnly' ? ['checkedOnly', 'peerCheckedOnly', 'showDone', 'showIgnored', 'showFailed']
          : key === 'peerCheckedOnly' ? ['checkedOnly', 'eitherCheckedOnly', 'showDone', 'showIgnored', 'showFailed']
          : key === 'checkedOnly' ? ['eitherCheckedOnly'] : [];
        for (const k of reset) {
          quest.ui[k] = false;
          $('#' + jumpChips[k]).classList.remove('active');
        }
      }
      btn.classList.toggle('active', quest.ui[key]);
      if (key === 'showOptional') {
        $('#set-quest-optional').checked = quest.ui.showOptional;
        refreshQuestCardForMap(true);
      }
      refreshQuests({ optionalChanged:key === 'showOptional', filterOnly:true });
      saveQuestCfg();
    });
  };
  chip('#qc-map', 'mapOnly');
  chip('#qc-loc', 'locationOnly');
  chip('#qc-checked', 'checkedOnly');
  chip('#qc-peer', 'peerCheckedOnly');
  chip('#qc-either', 'eitherCheckedOnly');
  chip('#qc-inactive', 'inactiveOnly');
  chip('#qc-done', 'showDone');
  chip('#qc-ignored', 'showIgnored');
  chip('#qc-failed', 'showFailed');
  chip('#qc-kill', 'showKill');
  chip('#qc-squad', 'squadOnly');
  chip('#qc-optional', 'showOptional');
  chip('#qc-map-group', 'groupByMap');
  chip('#qc-group', 'groupByTrader');

  $('#quest-trader').addEventListener('change', (e) => {
    quest.requirementTier = null;
    quest.ui.trader = e.target.value;
    refreshQuests({ filterOnly: true });
    saveQuestCfg();
  });
  $('#quest-level').addEventListener('change', (e) => {
    quest.ui.levelMax = Number(e.target.value) || 0;
    refreshQuests({ filterOnly: true });
    saveQuestCfg();
  });
  $('#quest-reset').addEventListener('click', clearSettingsQuests);
  wireQuestShot();

  // 快捷键：Ctrl+F 聚焦搜索框（别和游戏冲突，只在窗口已聚焦时生效）
  window.addEventListener('keydown', (e) => {
    if (isEditableKeyEvent(e)) return;
    const key = String(e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === 'f') {
      e.preventDefault();
      setQuestPanelOpen(true);
      $('#quest-q').focus();
      $('#quest-q').select();
    }
  });

  // 后台预取（不阻塞首屏）
  ensureQuestData().then(() => {
    if (state.questLogProgress) applyQuestLogProgress(state.questLogProgress);
    applyQuestRaidBoundary(lastMainState?.questRaidBoundary);
    refreshQuests();
  }).catch(() => refreshQuests());
  ensureGuideData().then(() => { if (quest.dump) refreshQuests({ listOnly: true }); });
}

function checkedCountByMap() {
  if (!quest.dump || !quest.tasksById) return null;
  const [self, ...peers] = questMembers();
  if (state.room?.offlineQuests?.length) peers.push(...offlineQuestMembers(state.room, quest.progressMode, quest.ui.showPeerSync));
  self.options.ignoredIds = questLine.ignored;
  self.options.failedIds = questLine.failed;
  const selection = quest.pickPeers?.selection();
  const members = [self, ...selectedMembers(peers, selection && new Set(selection))];
  const mode = quest.progressMode;
  return questCounts({ tasksById:quest.tasksById, members, mode, role:state.raidRole,
    mapIds:state.maps.filter(m => m.hasBasemap).map(m => m.id), showOptional:quest.ui.showOptional,
    stages:story.progressMode === mode ? trackedStoryStages() : [],
    operations:state.cfg.showOperations ? quest.operations?.activeForCounts() : [] });
}

// 只裁剪选图菜单的显示，侧栏统计、队友筛选和同步仍用原始数据。
function mapMenuCount(id) {
  const row = quest.counts?.byMap.get(id);
  return row && quest.ui.hidePeerMapCounts ? { ...row, peer:0, shared:0, unique:row.mine, sources:[] } : row;
}

function renderMapSelect() {
  const sel = $('#map-select');
  if (!sel) return;
  quest.counts = checkedCountByMap();
  const cur = currentMapId();
  const here = mapMenuCount(cur);
  const suffix = row => row?.unique ? ' ' + row.mine + (row.sources.length ? '+' + row.peer : '') : '';
  const html = '<option value="">-- 选择地图 --</option>' + state.maps
    .filter((m) => m.hasBasemap)
    .map((m) => {
      const row = mapMenuCount(m.id);
      const tail = suffix(row);
      const hints = row?.unique ? [countHint(row)] : [];
      const title = hints.length ? ' title="' + escapeHtml(hints.join('\n')) + '"' : '';
      return `<option value="${escapeHtml(m.id)}" data-name="${escapeHtml(mapNameOf(m.id))}" data-badges="${escapeHtml(row?.sources.map(s=>s.badge).join(' ') || '')}"${title}>${escapeHtml(mapNameOf(m.id))}${tail}</option>`;
    })
    .join('');
  sel.title = here?.unique ? [mapNameOf(cur), countHint(here)].join('\n') : '切换地图';
  // 内容没变就别重建：每次重建都会把用户正在展开的下拉框关掉
  if (sel.dataset.sig !== html) {
    sel.dataset.sig = html;
    sel.innerHTML = html;
  }
  sel.value = cur || '';
}

function renderQuestTraderOptions() {
  const used = new Map();
  for (const t of quest.dump.tasks || []) used.set(t.trader, (used.get(t.trader) || 0) + 1);
  const sel = $('#quest-trader');
  const options = [...quest.tradersById.values()]
    .filter(t => used.has(t.id))
    .sort((a, b) => traderOrderIndex(a) - traderOrderIndex(b))
    .map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(traderDisplayName(t, state.cfg?.communityNames !== false))}（${used.get(t.id)}）</option>`);
  sel.innerHTML = `<option value="">全部商人</option>${options.join('')}`;
  sel.value = quest.ui.trader || '';
}

/** 载入任务库（只需一次；走 app:// 静态协议，和图标/地图同一套） */
function selectQuestCatalog(mode) {
  lastQuestListRender = null;
  quest.dump.tasks = tasksForMode(quest.allTasks, mode, state.cfg).map(task => {
    const names = globalThis.AquaDisplayNames;
    return { ...task, name: names.taskName(task), nameEn: names.taskOriginal(task), sourceName: task.name };
  });
  quest.tasksById = new Map(quest.dump.tasks.map(task => [task.id, task]));
  // 赛季档的圣诞晚餐数量不同，攻略清单必须跟随选中的角色目录。
  quest.briefGuides = new Map(quest.dump.tasks.filter(t => t.wikiBrief).map(t => [t.id, taskBriefGuide(t)]));
  updatePrestigeDone();
  questLine.lines = questLine.graph = null;
  renderQuestTraderOptions();
}

function ensureQuestData() {
  if (quest.dump) return Promise.resolve(quest.dump);
  if (quest.loading) return quest.loading;
  quest.loading = (async () => {
    const res = await fetch('app://data/quests-dump.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const [dump, wiki, deltas, conflicts, maps, doors, needs] = await Promise.all([res.json(), loadTaskWikiData(),
      fetch('app://data/atlas-deltas.json').then(r => r.ok ? r.json() : null).catch(() => null),
      fetch('app://data/quest-conflicts.json').then(reply => reply.ok ? reply.json() : null).catch(() => null),
      loadMapsDump().catch(() => null),
      fetch('app://data/door-anchors.json').then(reply => reply.ok ? reply.json() : null).catch(() => null),
      fetch('app://data/requirements-dump.json').then(r=>r.ok ? r.json() : null).catch(()=>null),
    ]);
    quest.itemNeeds = needs?.modes;
    quest.conflicts = conflicts;
    quest.dump = normalizeQuestMaps(applyTaskWikiData(dump, wiki), state.maps);
    quest.dump.traderDisplay = trader => traderDisplayName(trader, state.cfg?.communityNames !== false);
    const exits = new Map((maps?.maps || []).map(({ detail }) => [detail.id, detail.extracts]));
    quest.dump.operationExits = (id, role) => extractsForMode(exits.get(id), hideoutMode())
      .filter(e => [role, 'shared'].includes(factionKind(e)))
      .map(e => ({ ...e, name: extractName(e, hideoutMode(), role), aliases: [e.name, e.nameEn, ...(e.aliases || [])] }));
    if (maps?.maps) attachEntrances(quest.dump.tasks, maps.maps, doors);
    loadOperationItems();
    attachTaskDeltas(quest.dump.tasks, deltas);
    quest.allTasks = quest.dump.tasks || [];
    // 上交目标可能只带物品 ID。复用已载入的开锁与任务数据，避免点击时另读整份经济快照。
    quest.dump.keyIds = new Set((maps?.maps || []).flatMap(m => (m.detail.locks || []).map(l => l.key?.id)).filter(Boolean));
    for (const task of quest.allTasks) for (const o of task.objectives || []) {
      for (const group of o.requiredKeys || []) for (const id of group) quest.dump.keyIds.add(id);
    }
    orderGuideSpots(quest.allTasks, quest.guides);
    quest.tradersById = new Map((dump.traders || []).map(t => [t.id, t]));
    quest.operations?.sync();
    selectQuestCatalog(normMode(quest.progressMode || state.gameMode));
    $('#quest-level').value = String(quest.ui.levelMax || 0);
    return quest.dump;
  })();
  quest.loading.catch((e) => {
    console.warn('任务数据缺失', e);
  });
  return quest.loading;
}

// ---------------------------------------------------------------------------
// 截图添加任务
//
// 两种来源（用户 2026-11-13）：
//   character = 角色→任务：按同一行的任务名和状态核对，展开行还可补记目标数量；
//   trader    = 商人→任务：状态藏在行底色里，主进程按像素切行逐行 OCR，
//               这里按 active / done / failed 落到 任务栏 + 任务线（已完成 / 不想做/失败）。
//
// 「取消」在识别完成后 = 撤销本次所有改动（只回滚这次新加的，不动用户原来的勾选）。
// ---------------------------------------------------------------------------
const questShot = {
  files: [],        // [{name, thumb, w, h}]（顺序即截图顺序）
  busy: false,
  waiting: null,    // 仅前台等待的队列作业可以自动进入核对
  background: false, // 直接在原页生成核对表单的批次，收起后保留面板
  stage: 'idle',
  stashState: {},
  mode: 'character',// 'character' | 'trader' | 'hideout' | 'story'
  storyMode: null,
  storyPreview: null,
  taskMode: 'character',
  tab: 'task',
  switching: false,
  capturing: false,
  captureGeneration: 0,
  captureId: null,
  live: null,
  changingLive: false,
  stash: null,
  jobs: null,
  review: null,
  hideoutMode: null,
  hideoutPreview: null,
  changes: null,    // 本次落到进度上的改动清单（撤销照单回滚）
};

const QS_TAG = { active: '进行中', done: '已完成', failed: '失败' };

function qsSetStatus(text, cls) {
  const el = $('#qs-status');
  if (!el) return;
  el.className = 'qs-status';
  el.textContent = '';
  if (!text) return;
  const span = document.createElement('span');
  if (cls) span.className = cls;
  span.textContent = text;
  el.appendChild(span);
}

/** 单张缩略图卡片。删图要重排编号，所以只有"新图进来"走增量追加 */
function qsThumbBox(f, i) {
  const box = document.createElement('div');
  box.className = 'qs-thumb';
  const img = document.createElement('img');
  img.src = f.thumb || '';
  img.alt = f.name;
  // 缩略图是 base64 大字符串：解码交给合成线程、且只在滚到可见时才解码，
  // 一次收 20 张时不会把主线程卡住（用户点名要优化的第 12 条）。
  img.decoding = 'async';
  img.loading = 'lazy';
  const no = document.createElement('span');
  no.className = 'qs-no';
  no.textContent = String(i + 1);
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'qs-del';
  del.title = '移除这张';
  del.textContent = '×';
  del.addEventListener('click', async () => {
    if (questShot.busy || questShot.switching || !questShot.capturing || questShot.stage !== 'collecting') return;
    const generation = questShot.captureGeneration;
    const st = await api.questShotRemove(f.name, f.token);
    if (questShot.switching || generation !== questShot.captureGeneration || !questShot.capturing) return;
    if (st && st.files) { questShot.files = st.files; qsRenderGrid(); qsCollectHint(); }
  });
  box.append(img, no, del);
  return box;
}

function qsGrid() {
  return $(questShot.tab === 'traders' ? '#trader-shot-grid' : '#qs-grid');
}


function qsRenderGrid() {
  const grid = qsGrid();
  grid.replaceChildren();
  if (!questShot.files.length) {
    window.SunMapShotPanel.empty(grid);
    qsUpdateActions();
    return;
  }
  questShot.files.forEach((f, i) => grid.appendChild(qsThumbBox(f, i)));
  qsUpdateActions();
}

/**
 * 新截图只追加一张。取消上限之后一次能收几十上百张，每来一张都把整个 grid
 * 拆了重建会越截越卡（O(n²) 次 DOM 创建），这里是唯一走增量的入口。
 */
function qsAppendThumb(f) {
  const grid = qsGrid();
  qsUpdateActions();
  if (!grid) return;
  const empty = grid.querySelector('.qs-empty');
  if (empty) empty.remove();
  grid.appendChild(qsThumbBox(f, questShot.files.length - 1));
}

function qsCollectHint() {
  if (questShot.stage !== 'collecting') return;
  const hint = $('#qs-live-hint');
  const total = questShot.tab === 'stash' ? questShot.stashState.files : questShot.files.length;
  if (questShot.live && total) {
    const { done, failed } = questShot.live;
    const remaining = Math.max(0, total - done);
    hint.textContent = '已收 ' + total + ' 张 · 已分析 ' + Math.max(0, total - remaining - failed) + ' 张' +
      (remaining ? ' · 剩余 ' + remaining + ' 张，可继续截图' : ' · 可继续截图或结束收集') +
      (failed ? ' · ' + failed + ' 张将在核对前重试' : '');
  } else hint.textContent = total ? `已收 ${total} 张，点「开始识别」继续` : '收到截图后在本机分析，核对确认后才同步';
}

/** 待核对和忙态锁定来源，已同步后可直接切换到下一批。 */
function qsRenderMode() {
  const locked = qsGuard('switch') === 'block';
  document.querySelectorAll('.qs-tab').forEach(b => {
    const selected = b.dataset.qsTab === questShot.tab;
    b.classList.toggle('active', selected);
    b.setAttribute('aria-selected', String(selected));
    b.disabled = locked;
  });
  $('#qs-task-modes').hidden = questShot.tab !== 'task';
  document.querySelectorAll('.qs-mode').forEach(b => {
    b.classList.toggle('active', b.dataset.qsMode === questShot.taskMode);
    b.disabled = locked || qsEntryPending('task');
  });
  qsUpdateActions();
}

/** 识别结果列表：改了什么 + 存疑的（存疑的一律不动，交给用户自己看） */
function qsRenderResult(res, changes, el = $('#qs-status'), onChange = qsUpdateActions) {
  if (!el) return;
  el.className = 'qs-status';
  el.innerHTML = '';
  const matches = changes ? res.matched.filter(m => !m.skip) : res.matched;
  const n = matches.length;
  const showStatus = res.mode === 'trader' || matches.some(m => m.status);
  const bs = res.byStatus || {};
  const head = document.createElement('div');
  head.className = n || res.operations?.length ? 'ok' : 'warn';
  head.textContent = `识别 ${res.images} 张` + (n ? ` · 普通任务 ${n} 个` : '')
    + (!n ? '' : showStatus
      ? `（进行中 ${bs.active || 0} · 已完成 ${bs.done || 0} · 失败 ${bs.failed || 0} · 状态未定 ${bs.unknown || 0}）`
      : '（加进任务栏）')
    + (res.failed ? ` · ${res.failed} 张没识别出字` : '');
  el.appendChild(head);
  const progressChecks = new Map();
  operationReview(el, res, changes, onChange, { dump:quest.dump, portrait:traderPortrait,
    groupScanRows, unchanged: row => quest.operations?.unchanged(row),
    showCapture: (src, text, trigger) => shotViewer.openCapture(src, text, trigger) });
  if (res.submissions?.length || res.submissionErrors || changes?.submissions?.length) {
    const updates = changes?.submissions || submissionUpdates(quest.byMode[quest.progressMode], quest.tasksById, res.matched, res.submissions);
    if (updates.length && !changes) {
      const group = document.createElement('fieldset');
      group.className = 'qs-submissions';
      const title = document.createElement('legend');
      title.textContent = '目标进度';
      group.append(title);
      for (const { row, before } of updates) {
        const label = document.createElement('label');
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.checked = !row.skip;
        if (!progressChecks.has(row.questId)) progressChecks.set(row.questId, []);
        progressChecks.get(row.questId).push({ check, row });
        check.onchange = () => { row.skip = !check.checked; onChange(); };
        const name = quest.tasksById.get(row.questId).name + ' · ' + row.name;
        const bar = document.createElement('progress');
        bar.className = 'op-progress';
        bar.max = row.total;
        bar.value = row.count;
        bar.setAttribute('aria-label', name);
        label.append(check, name, bar, before + ' → ' + row.count + '/' + row.total);
        group.append(label);
      }
      el.append(group);
    }
    if (changes && updates.length) head.textContent += ' · 已更新目标进度 ' + updates.length + ' 项';
    if (res.submissionErrors) head.textContent += ' · ' + res.submissionErrors + ' 张目标读取失败';
  }

  if (n) {
    const ul = document.createElement('ul');
    for (const m of matches) {
      const li = document.createElement('li');
      let tag = '';
      if (showStatus) {
        tag = QS_TAG[m.status]
          ? `<span class="qs-tag t-${m.status}">${QS_TAG[m.status]}</span>`
          : '<span class="qs-tag">状态未定</span>';
      }
      const status = showStatus ? m.status : 'active';
      const was = questLine.done.has(m.id) ? 'done' : questLine.failed.has(m.id) ? 'failed'
        : questLine.ignored.has(m.id) ? 'ignored' : quest.checked.has(m.id) ? 'active' : '';
      li.dataset.change = !status ? 'skip' : status === was ? 'same' :
        status === 'active' ? (was ? 'mixed' : 'new') : status;
      li.className = 'qs-quest-match';
      const label = document.createElement('label');
      const prev = was && was !== status ? (QS_TAG[was] || '不想做') + ' → ' : '';
      const caption = document.createElement('span');
      caption.innerHTML = `${changes ? '<span class="qs-hit">✓</span>' : ''}${escapeHtml(m.name)}`;
      if (prev || showStatus) {
        const step = document.createElement('small');
        step.textContent = prev;
        if (showStatus) step.insertAdjacentHTML('beforeend', tag);
        else step.append('进行中');
        caption.append(step);
      }
      if (!changes) {
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.disabled = !status;
        check.checked = !!status && !m.skip;
        const sync = () => {
          for (const child of progressChecks.get(m.id) || []) {
            child.check.disabled = !check.checked;
            child.check.checked = check.checked && !child.row.skip;
          }
        };
        check.onchange = () => { m.skip = !check.checked; sync(); onChange(); };
        sync();
        label.append(check);
      }
      label.append(caption);
      li.append(label);
      const source = res.taskSources?.[m.sourceIndex];
      if (!changes && source) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'qs-task-source';
        btn.title = m.line ? '识别文字　' + m.line : '查看任务截图';
        const title = '第 ' + source.number + ' 张 · ' + m.name;
        btn.disabled = !source.image;
        if (source.image) {
          const img = document.createElement('img');
          img.loading = 'lazy';
          img.draggable = false;
          img.src = source.image;
          img.alt = '';
          btn.append(img);
          btn.onclick = () => shotViewer.openCapture(source.image, title, btn);
        }
        btn.append('第 ' + source.number + ' 张' + (!source.image ? '（无图）' : source.preview ? '（缩略图）' : ''));
        li.append(btn);
      }
      ul.appendChild(li);
    }
    if (!changes) groupScanRows(ul, [...ul.children]);
    el.appendChild(ul);
  }
  if (showStatus && n && changes) {
    const sync = document.createElement('div');
    sync.className = 'ok';
    sync.textContent = `已同步任务线：标记已完成 ${changes.doneMarked} 个、失败 ${changes.failedMarked} 个，`
      + `并推断出 ${changes.doneAdded} 个前置环节已完成。`;
    el.appendChild(sync);
  }
  if (changes?.skipped.length) {
    const tip = document.createElement('div');
    tip.className = 'warn';
    tip.textContent = `${changes.skipped.length} 个任务认不出状态，没改进度（右上角徽标没读到，或底色超出四种）：${changes.skipped.slice(0, 8).join('、')}${changes.skipped.length > 8 ? '…' : ''}`;
    el.appendChild(tip);
  }
  if (res.ambiguous && res.ambiguous.length) {
    const tip = document.createElement('div');
    tip.className = 'warn';
    tip.textContent = `有 ${res.ambiguous.length} 行名字相近或同名，认不准是哪个，已跳过（请自己核对）：`;
    el.appendChild(tip);
    const ul = document.createElement('ul');
    for (const a of res.ambiguous.slice(0, 12)) {
      const cands = [...new Set(a.candidates.map((c) => c.name))].join(' / ');
      const li = document.createElement('li');
      li.innerHTML = `<span class="qs-amb">?</span>${escapeHtml(a.line)} <span class="qs-cand">→ ${escapeHtml(cands)}</span>`;
      ul.appendChild(li);
    }
    el.appendChild(ul);
  }
  if (!n && !res.operations?.length && !res.operationSkipped && !res.operationIncomplete && !res.operationDisabled && !(res.ambiguous || []).length) {
    const tip = document.createElement('div');
    tip.className = 'bad';
    tip.textContent = res.mode === 'trader'
      ? '一张都没认出来。确认截图里是「交易 → 任务」那一栏，左侧任务列表要整列在画面里，或者手动改进度。'
      : '一张都没认出来。请在「角色 → 任务」截全左侧任务名和同一行的任务状态。';
    el.appendChild(tip);
  }
}

function qsRememberTaskMode(mode) {
  questShot.taskMode = mode === 'trader' ? 'trader' : 'character';
  try { localStorage.setItem('aquamap.questShot.taskMode', questShot.taskMode); } catch {}
}

function qsTabStatus(message = '') {
  const el = $('#qs-tab-status');
  el.textContent = message;
  el.hidden = !message;
}

async function qsStartCapture() {
  questShot.mode = questShot.tab === 'task' ? questShot.taskMode : questShot.tab;
  const captureEpochs = prestigeEpochs;
  const st = await api.questShotStart(questShot.mode);
  if (!st?.active || st.mode !== questShot.mode) throw new Error('未能开始截图收集');
  questShot.storyMode = st.gameMode;
  questShot.prestigeEpoch = captureEpochs[st.gameMode] || 0;
  questShot.capturing = true;
  questShot.captureId = st.id;
  questShot.live = null;
  questShot.captureGeneration++;
  questShot.files = (st && st.files) || [];
  questShot.stage = 'collecting';
  questShot.hideoutMode = hideoutMode();
  questShot.hideoutPreview = null;
  questShot.changes = null;
  qsSetStatus('');
  qsRenderGrid();
  if (st.id && $('#qs-live')?.checked) await qsSetLive(true);
  qsCollectHint();
}

async function qsSetLive(enabled) {
  const id = questShot.captureId;
  if (!id || questShot.stage !== 'collecting' || questShot.changingLive) return;
  questShot.changingLive = true;
  qsUpdateActions();
  try {
    const progress = await api.questShotLive(id, enabled, questShot.tab === 'stash' ? questShot.stashRoi : 'auto');
    if (questShot.captureId !== id) return;
    questShot.live = progress;
    try { localStorage.setItem('sunmap.questShot.live', enabled ? '1' : '0'); } catch {}
  } catch (error) {
    if (questShot.captureId !== id) return;
    $('#qs-live').checked = !!questShot.live;
    qsTabStatus('未能切换识别方式，' + error.message);
  } finally {
    questShot.changingLive = false;
    qsCollectHint();
    qsUpdateActions();
  }
}

async function qsStopCapture() {
  if (!questShot.capturing) return;
  await api.questShotStop();
  questShot.capturing = false;
  questShot.captureId = questShot.live = null;
  questShot.captureGeneration++;
}

function qsEntryMode(entry) {
  return entry === 'stash' || entry === 'auto' ? normMode(state.gameMode) : hideoutMode();
}

// 剧情和普通任务共用 task 作业槽，核对按 result.mode 路由。两者不能互相覆盖待核对的结果。
function qsJobEntry(tab) {
  return RECOGNITION_TABS[tab].queue;
}

function qsEntryPending(entry) {
  return ['running', 'ready'].includes(questShot.jobs?.get(qsJobEntry(entry))?.phase);
}

// 核对时切模式只暂停提交，仍保留表单、勾选和原图。切回后重新校验转生切点。
function qsReviewIssue() {
  const { tab, review, hideoutPreview } = questShot;
  if (tab === 'traders' || tab === 'handover') return '';
  const mode = tab === 'auto' ? questShot.storyMode : review?.mode;
  if (!mode || mode !== qsEntryMode(tab)) return '游戏模式已切换，请切回识别时的模式。';
  if (tab === 'auto' || review.entry === 'task') {
    const epoch = tab === 'auto' ? questShot.prestigeEpoch : review.prestigeEpoch;
    if (epoch !== (prestigeEpochs[mode] || 0)) return '转生切点已变更，请关闭后重新收集截图。';
  }
  if (tab === 'hideout' && (!hideoutPreview || ![...hideoutPreview.values()].some(level => level != null))) {
    return hideoutPreview?.size ? '请为至少一个设施选择等级。' : '没有可同步的设施。';
  }
  return '';
}

function qsOptions() {
  const { tab, stashState, busy, switching, files } = questShot;
  const stash = tab === 'stash';
  const issue = questShot.stage === 'review' && qsReviewIssue();
  return {
    busy: busy || switching || questShot.importing || questShot.changingLive || (stash && stashState.busy),
    background: questShot.background,
    canMinimize: questShot.stage === 'recognizing' && busy && !switching &&
      !questShot.background && (!!questShot.waiting || !qsJobEntry(tab)),
    live: !!questShot.live,
    files: stash ? stashState.selected : files.length,
    showOperations: state.cfg.showOperations === true,
    collected: stash ? stashState.files : files.length,
    count: questShot.storyPreview?.selected.size,
    canApply: stash ? stashState.canApply : tab === 'traders' ? questShot.traderResults :
      tab === 'task' && questShot.stage === 'review' ? canApplyTasks(questShot.review?.result) : true,
    ...(tab === 'auto' && questShot.stage === 'review' ? questShot.mixed?.options() : {}),
    ...(issue ? { canApply: false, canLocate: false, reviewHint: issue } : {}),
    ready: questShot.jobs?.get(qsJobEntry(tab))?.phase === 'ready',
  };
}

function qsGuard(intent) {
  const options = qsOptions();
  options.files = options.collected;
  return leaveGuard(questShot.stage, intent, options);
}

async function qsMayLeave(intent) {
  const guard = qsGuard(intent);
  if (guard !== 'confirm') return guard === 'allow';
  const { tab, stage, captureGeneration } = questShot;
  const collected = qsOptions().collected;
  if (!await appDialog.confirm('当前截图尚未核对，离开会清空本批收集。继续吗？')) return false;
  // 等待确认期间仍会收到新截图，旧批次的确认不能丢弃新内容。
  return tab === questShot.tab && stage === questShot.stage && captureGeneration === questShot.captureGeneration &&
    collected === qsOptions().collected && qsGuard(intent) === 'confirm';
}

function qsUpdateActions() {
  const { tab, stage, stashState, capturing, mode } = questShot;
  questShot.stage = recognitionState({ stage, capturing: tab === 'stash' ? stashState.capturing : capturing,
    pending: qsEntryPending(tab) || (['auto', 'traders', 'handover'].includes(tab) && questShot.busy && stage === 'recognizing') });
  questShot.renderShell?.(tab, mode, questShot.stage, qsOptions());
}

async function qsActivateEntry(requestedMode) {
  if (questShot.tab === 'task' && ['trader', 'character'].includes(requestedMode)) qsRememberTaskMode(requestedMode);
  if (questShot.tab === 'traders') {
    await qsStartCapture();
    questShot.traderResults = false;
    const mode = questShot.traderMode = normMode(requestedMode || state.gameMode);
    questShot.scanTraderFile = mountTraderStatusScan($('#trader-shot-panel'), {
      gameEdition: state.cfg.gameEdition,
      currentStatus: () => state.cfg.playerStatusByMode?.[mode],
      mode,
      api,
      traderName: id => globalThis.AquaDisplayNames.traderName(id, '', state.cfg?.communityNames !== false),
      onReview: hasRows => {
        questShot.traderResults = hasRows;
        questShot.stage = 'review';
      },
      onApplied: () => { questShot.stage = 'applied'; },
      onBusy: busy => {
        questShot.busy = busy;
        if (questShot.stage === 'collecting' && busy) questShot.stage = 'recognizing';
        if (questShot.stage === 'recognizing' && !busy) questShot.stage = 'collecting';
        qsRenderMode();
        qsUpdateActions();
      },
    });
    return;
  }
  if (questShot.tab === 'stash') {
    if (!questShot.stash) throw new Error('仓库识别模块未加载');
    const capture = await questShot.stash.activate();
    if (capture?.id) {
      questShot.captureId = capture.id;
      questShot.stashRoi = capture.roiMode;
      questShot.captureGeneration++;
      if ($('#qs-live')?.checked) await qsSetLive(true);
      qsCollectHint();
    }
    return;
  }
  questShot.mode = questShot.tab === 'task' ? questShot.taskMode : questShot.tab;
  if (qsEntryPending(questShot.tab)) {
    questShot.files = [];
    qsRenderGrid();
    qsSetStatus(qsJobEntry(questShot.tab) === 'task'
      ? '任务和剧情共用识别队列，请先在地图底部核对或丢弃上一批结果。' : '识别进度和核对入口在地图底部。');
    return;
  }
  await qsStartCapture();
}

function qsOpeningTab(requestedTab) {
  if (typeof requestedTab === 'string' && Object.hasOwn(RECOGNITION_TABS, requestedTab)) return requestedTab;
  if (state.cfg?.rememberRecognitionTab === true) {
    try {
      const saved = localStorage.getItem('sunmap.questShot.tab');
      if (Object.hasOwn(RECOGNITION_TABS, saved)) return saved;
    } catch {}
  }
  return 'auto';
}

function qsRememberTab(tab) {
  if (state.cfg?.rememberRecognitionTab !== true) return;
  try { localStorage.setItem('sunmap.questShot.tab', tab); } catch {}
}

async function qsOpen(requestedTab, requestedMode) {
  const tab = qsOpeningTab(requestedTab);
  const dlg = $('#quest-shot-dialog');
  if (questShot.background) {
    // 恢复同一批次；不再启动收集或把正在核对的表单替换成其他分页。
    if (!dlg.open) dlg.show();
    questShot.background = false;
    qsRenderMode();
    return;
  }
  if (!dlg || questShot.busy || questShot.switching || questShot.importing) return;
  if (dlg.open) {
    if (typeof requestedTab === 'string') await qsSwitchTab(tab, requestedMode);
    return;
  }
  questShot.tab = tab;
  questShot.switching = true;
  qsTabStatus();
  qsRenderMode();
  try {
    await qsActivateEntry(requestedMode);
    if (typeof dlg.show === 'function') dlg.show();
    else dlg.setAttribute('open', '');
    qsRememberTab(tab);
  } catch (error) {
    qsTabStatus(`无法启动截图收集：${error.message || error}`);
    if (!dlg.open) dlg.show();
  } finally {
    questShot.switching = false;
    qsRenderMode();
    qsUpdateActions();
  }
}

/** 任务子模式互斥，切换时重开收集并记忆最近选择。 */
async function qsSwitchMode(mode) {
  if (questShot.tab === 'task') return qsSwitchTab('task', mode);
}

// 自动分类会借用仓库和角色面板。先归还节点再清理状态栏，避免一起删掉面板。
// 只释放当前批次，不撤销已落盘的数据，也不丢弃其他页的后台作业。
async function qsReleaseBatch() {
  if (questShot.tab === 'stash' || questShot.mixed) {
    if (await questShot.stash?.deactivate() === false) return false;
  } else await qsStopCapture();
  if (questShot.mixed) {
    questShot.mixed.release();
    questShot.mixed = null;
  }
  questShot.captureId = questShot.live = null;
  questShot.files = [];
  questShot.stage = 'idle';
  questShot.review = questShot.changes = null;
  questShot.hideoutPreview = questShot.storyPreview = null;
  questShot.scanTraderFile = null;
  questShot.traderResults = false;
  $('#qs-grid').replaceChildren();
  $('#trader-shot-grid').replaceChildren();
  $('#trader-shot-panel .player-status-review').replaceChildren();
  $('#trader-shot-panel [role=status]').textContent = '';
  qsSetStatus('');
  return true;
}

/** watcher 由两套捕获共享：先等待旧面板释放，再启动新面板。 */
async function qsSwitchTab(tab, requestedMode, intent = 'switch') {
  if (!Object.hasOwn(RECOGNITION_TABS, tab)) return;
  if (tab === questShot.tab && intent !== 'clear') {
    const otherSource = tab === 'task' && ['character', 'trader'].includes(requestedMode) &&
      requestedMode !== questShot.taskMode && !qsEntryPending('task');
    if (!otherSource && (tab !== 'traders' || !requestedMode)) return;
  }
  if (!await qsMayLeave(intent) || qsOptions().busy) return;
  questShot.switching = true;
  qsRenderMode();
  qsTabStatus();
  try {
    if (!await qsReleaseBatch()) return;
    questShot.tab = tab;
    qsRenderMode();
    await qsActivateEntry(requestedMode);
    qsRememberTab(tab);
  } catch (error) { qsTabStatus(`无法切换识别类型：${error.message || error}`); }
  finally {
    questShot.switching = false;
    qsRenderMode();
    qsUpdateActions();
  }
}

async function qsClose() {
  if (questShot.switching) return;
  const dlg = $('#quest-shot-dialog');
  questShot.switching = true;
  qsRenderMode();
  try {
    if (!await qsReleaseBatch()) return;
    if (dlg && dlg.open) dlg.close();
  } catch (error) { qsTabStatus(`无法关闭截图识别：${error.message || error}`); }
  finally {
    questShot.switching = false;
    qsRenderMode();
    qsUpdateActions();
  }
}

// 同步和撤销共用上交队列。只记录本批实际改变的任务，保存失败和手动撤销走同一条恢复路径。
function qsWriteTasks(changes, result) {
  const { mode } = changes;
  const progress = quest.byMode[mode];
  const epoch = prestigeEpochs[mode] || 0;
  const sameProfile = () => quest.byMode[mode] === progress && (prestigeEpochs[mode] || 0) === epoch;
  const operation = questItemSubmission.then(async () => {
    if (quest.progressMode !== mode || !sameProfile()) throw new Error('游戏模式或转生切点已变化，请重新核对');
    const before = changes.operationsOnly ? null : snapshotTaskStates(progress);
    let edits, rollbackCounts, saved = false;
    try {
      if (before) {
        if (result) qsMatchTasks(result, changes, progress, before);
        else restoreTaskStates(progress, changes.edits);
        // 互斥任务会被摘出任务栏，必须在保存前一并记入撤销清单。
        if (quest.conflicts) reconcileQuestConflicts(progress, quest.conflicts, quest.tasksById);
        edits = changedTaskStates(before, progress);
        // 任务线会自动补前置。玩家本批明确取消的项目也不能被这个推断写回。
        if (result?.excluded?.size) {
          restoreTaskStates(progress, edits.filter(e => result.excluded.has(e.id)));
          edits = edits.filter(e => !result.excluded.has(e.id));
        }
        if (result) changes.edits = edits;
        rollbackCounts = changeSubmissions(progress, changes.submissions, !result);
        await saveQuestCfg(true);
        saved = true;
        if (!sameProfile()) throw new Error('转生切点已变化，请重新识别');
      }
      // 行动任务写入独立的本地存储。先等普通任务保存，若第二步失败再补写原进度。
      const applyOperations = result?.operations?.some(operationSelected);
      if (applyOperations || changes.operations) {
        if (quest.progressMode !== mode) throw new Error('请切回同步时的游戏模式');
        if (applyOperations) changes.operations = quest.operations.apply(result.operations);
        else quest.operations.undo(changes.operations);
      }
    } catch (error) {
      if (before && sameProfile()) {
        rollbackCounts?.();
        restoreTaskStates(progress, edits ?? changedTaskStates(before, progress));
        if (quest.progressMode === mode) refreshQuests();
        if (saved) {
          try { await saveQuestCfg(true); }
          catch (restoreError) { throw new Error(`${error.message}，恢复普通任务失败，请核对进度：${restoreError.message}`); }
        }
      }
      throw error;
    }
    if (!changes.operationsOnly && quest.progressMode === mode && sameProfile()) {
      refreshQuests();
      if (!result || changes.submissions.length) questInventory.refresh();
      if ($('#questline-dialog')?.open) qlRender();
    }
    return changes;
  });
  questItemSubmission = operation.catch(() => {});
  return operation;
}

function qsUndo(changes) {
  return qsWriteTasks(changes);
}

/** 取消：识别过就回滚这次全部改动；没识别就直接关 */
async function qsCancel() {
  if (questShot.busy || questShot.switching) return;
  if (questShot.tab === 'stash') return qsClose();
  if (questShot.stage === 'applied' && questShot.changes) {
    if (questShot.review?.entry === 'task' && questShot.review.prestigeEpoch !==
        (prestigeEpochs[questShot.review.mode] || 0)) return qsClose();
    if (questShot.mode === 'story' || questShot.mode === 'hideout') {
      questShot.busy = true;
      qsUpdateActions();
      try {
        if (questShot.mode === 'story') {
          if (normMode(state.gameMode) !== questShot.changes.mode) throw new Error('请切回同步时的游戏模式');
          await undoStoryShot(questShot.changes, story, () => saveStoryCfg(true));
          refreshStoryReview();
        } else if (!await qsUndoHideout()) return;
      } catch (error) {
        qsTabStatus(`撤销失败：${error.message || error}`);
        return;
      } finally { questShot.busy = false; qsUpdateActions(); }
    } else {
      if (questShot.review?.mode !== qsEntryMode('task')) return qsTabStatus('请切回同步时的游戏模式再撤销。');
      questShot.busy = true;
      qsRenderMode();
      try { await qsUndo(questShot.changes); }
      catch (error) { return qsTabStatus('撤销失败，' + error.message); }
      finally { questShot.busy = false; qsRenderMode(); }
    }
  }
  await qsClose();
}

/**
 * 角色页的目标蓝勾只对应单个目标，整项完成须有明确状态。旧版角色页结果默认进行中。
 * 商人页 = 棕→任务栏、蓝→已完成、黑→失败、暗红带锁或状态认不出→不动。
 * 两种模式最后都过一次 qlSyncFromActive()，让任务线跟着任务栏一起对齐。
 */
function qsApplyMatched(res) {
  const selected = res.matched.filter(m => !m.skip);
  return qsWriteTasks({ mode: res.gameMode || quest.progressMode, operationsOnly: !selected.length,
    doneMarked: 0, skipped: [], submissions: [] }, { ...res, matched: selected,
      excluded: new Set(res.matched.filter(m => m.skip).map(m => m.id)) });
}

function qsMatchTasks(res, changes, progress, before) {
  const trader = res.mode === 'trader';
  for (const m of res.matched) {
    const status = m.status || (trader ? '' : 'active');
    if (trader && !status) { changes.skipped.push(m.name); continue; }
    if (status === 'done') {
      // 走 qlSetTaskDone（cascade 默认开）：完成 = 前置按定义也做完了。
      // 原来这里直接 questLine.done.add()，绕过了连带 —— 用户截图识别出「良心作祟 - 1」完成，
      // 前置「声东击西 - 1」「保持领先」却还是未完成（用户 2026-11-15 报的）。
      if (qlSetTaskDone(m.id, true, { silent: true })) changes.doneMarked++;
      quest.checked.delete(m.id);
    } else if (status === 'failed') {
      if (questLine.done.has(m.id) || questLine.ignored.has(m.id)) continue;
      questLine.failed.add(m.id);
      quest.checked.delete(m.id);
    } else if (!questLine.done.has(m.id)) setQuestChecked(m.id, true);
  }
  qlSyncFromActive({ persist: false }); // 本批只提交一次，不能在上交数量写入前先保存推断结果。
  changes.submissions = submissionUpdates(progress, quest.tasksById, res.matched, res.submissions)
    .filter(({row}) => !row.skip && quest.checked.has(row.questId));
  changes.failedMarked = [...progress.failed].filter(id => !before.failed.has(id)).length;
  changes.doneAdded = progress.done.size - before.done.size - changes.doneMarked;
}

/** 剧情只预选匹配到的已过步骤，允许逐项取消。 */
async function qsRenderStoryPreview(job, target) {
  const { storylines } = await loadStorylines() || {};
  if (!storylines?.length) throw new Error('剧情数据未加载');
  if (job.result.gameMode !== job.mode || job.mode !== story.progressMode) throw new Error('游戏模式已切换，请切回后再核对');
  const plan = buildStoryShotPlan(job.result.shots, {
    storylines, visibleSteps: storyVisibleSteps, mode: job.mode, checked: story.checked, choices: story.choices,
  });
  const selected = new Set();
  questShot.storyPreview = { plan, selected };
  $('#qs-grid').replaceChildren();
  if (!target) qsSetStatus(`${modeLabel(job.mode)} · ${job.result.images} 张截图。请核对已勾选目标及根据未完成目标推断的前置步骤。`);
  const add = (parent, tag, text, cls) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    parent.appendChild(el);
    return el;
  };
  const panel = add(target || $('#qs-status'), 'div', '', 'qs-story-review');
  if (plan.skipped.length) add(panel, 'div', `已跳过：${plan.skipped.join('、')}`, 'warn');
  const sections = [];
  const available = plan.groups.some(g => g.manual.length);
  const selection = edited => {
    questShot.storyPreview.onSelection?.(selected.size, available ? '无新增 · 可手动补记' : '没有待补记步骤', edited);
    qsUpdateActions();
  };
  for (const g of plan.groups) {
    const section = add(panel, 'details', '', 'scan-task story-scan-task');
    section.dataset.change = !g.reason ? 'new' : /已有进度|没有需要补记/.test(g.reason) ? 'same' : 'skip';
    sections.push(section);
    const heading = add(section, 'summary', '', 'scan-task-heading');
    if (/^storyline-icons\/[a-f0-9]{24}\.webp$/.test(g.icon)) {
      const icon = add(heading, 'img');
      icon.src = 'app://data/' + g.icon;
      icon.alt = '';
    }
    add(heading, 'strong', g.name);
    add(heading, 'span', g.completed + '/' + g.total, 'qbadge');
    const status = add(heading, 'span', '', 'scan-task-state');
    const evidence = add(section, 'details', '', 'scan-evidence');
    add(evidence, 'summary', '截图目标 · ' + (g.rows?.length ?? g.main.length + g.optional.length));
    const targetRow = (text, warning) => add(evidence, 'div', text, warning ? 'warn' : '');
    const labels = { checked: '已勾选', unchecked: '未勾选', unknown: '状态不明' };
    if (g.rows && !g.targets) {
      for (const { type, status, text, matches } of g.rows) {
        const target = matches.length === 1 ? `第 ${matches[0].number} 步`
          : matches.length ? '匹配多步 · ' + matches.map(m => `第 ${m.number} 步「${m.title}」`).join('、') : '当前路线未匹配';
        targetRow(`${type === 'main' ? '主要目标' : '可选目标'} · ${labels[status]} · ${text || '文字未识别'}（${target}）`,
          status === 'unknown' || matches.length !== 1 && type === 'main' ? 'warn' : '');
      }
    } else {
      const prefix = g.rows ? '主要目标 · 未勾选' : '主要目标';
      g.main.forEach((text, i) => {
        const numbers = g.matchNumbers[i];
        const target = g.targets[i] ? `第 ${g.targets[i]} 步`
          : numbers.length ? `匹配多步 · 第 ${numbers.join('、')} 步` : '当前路线未匹配，未用于推断';
        targetRow(`${prefix} · ${text}（${target}）`, g.targets[i] ? '' : 'warn');
      });
      for (const text of g.optional) {
        const statuses = new Set(g.rows?.filter(r => r.type === 'optional' && r.text === text).map(r => labels[r.status]));
        targetRow(['可选目标', ...statuses, text].join(' · '));
      }
    }
    if (g.reason) add(section, 'div', g.reason, section.dataset.change === 'skip' ? 'warn' : 'muted');
    const update = () => {
      const count = g.candidates.filter(c => selected.has(c.key)).length;
      status.textContent = count ? '补记 ' + count + ' 步' : g.manual.length || g.candidates.length ? '可手动补记' : '无待补记步骤';
      status.dataset.active = String(count > 0);
    };
    function option(parent, c) {
      const row = add(parent, 'label', '', 'scan-step');
      const box = add(row, 'input');
      box.type = 'checkbox';
      box.checked = !c.manual;
      if (box.checked) selected.add(c.key);
      box.addEventListener('change', () => {
        if (c.manual) setManualStoryStep(g, c, box.checked);
        if (box.checked) selected.add(c.key);
        else selected.delete(c.key);
        update();
        selection(true);
      });
      add(row, 'small', String(c.number));
      add(row, 'span', c.title);
      if (c.inferred || c.optional) add(row, 'span', c.inferred ? '推断前置' : '可选', 'qbadge');
    }
    if (g.candidates.length) {
      const proposed = add(section, 'details', '', 'scan-suggested');
      add(proposed, 'summary', '建议补记 · ' + g.candidates.length);
      for (const c of g.candidates) option(proposed, c);
    }
    if (g.manual.length) {
      const manual = add(section, 'details', '', 'scan-manual');
      add(manual, 'summary', '手动补记 · ' + g.manual.length + ' 步可选');
      for (const c of g.manual) option(manual, c);
    }
    update();
  }
  groupScanRows(panel, sections);
  questShot.storyPreview.refresh = () => selection(false);
  if (!target && !selected.size) add(panel, 'p', available ? '没有自动补记项。展开章节可手动勾选已完成步骤。' : '没有待补记步骤。');
  selection(false);
}

async function qsApplyStory(job) {
  const { plan, selected } = questShot.storyPreview;
  if (job.mode !== plan.mode || normMode(state.gameMode) !== plan.mode) throw new Error('游戏模式已切换');
  const changes = await applyStoryShot(plan, selected, story, () => saveStoryCfg(true));
  if (!changes) return qsClose();
  questShot.changes = changes;
  questShot.stage = 'applied';
  qsTabStatus();
  qsSetStatus(`${modeLabel(job.mode)} 剧情已补记 ${changes.keys.length} 步。`, 'ok');
  refreshStoryReview();
}

function refreshStoryReview() {
  if ($('#story-dialog')?.open) {
    if (story.current) openStory(story.current);
    else renderStoryList();
  }
}

async function qsRenderHideoutPreview(res, target) {
  const facilities = await ensureHideoutFacilities();
  const current = (await api.getHideoutLevels())[questShot.hideoutMode] || {};
  const status = { locked: '锁定中', building: '建造中', upgrading: '升级中', built: '已建', conflict: '多图冲突', unknown: '等级待确认', 'inferred-wall': '墙后设施已出现', 'inferred-zero': '已建区未出现 · 归零' };
  const el = target || $('#qs-status');
  el.className = 'qs-status';
  el.replaceChildren();
  const head = document.createElement('div');
  head.textContent = `识别 ${res.images} 张 · ${res.matched.length} 个设施 · 存入 ${questShot.hideoutMode} 模式。未确认的等级会跳过。`;
  el.appendChild(head);
  const zeroed = res.matched.filter(hit => hit.level === 0 && (current[hit.id] || 0) > 0);
  if (zeroed.length) {
    const summary = document.createElement('p');
    summary.textContent = '拟归零：' + zeroed.map(hit => hit.name).join('、');
    el.appendChild(summary);
  }
  const grid = document.createElement('div');
  grid.className = 'qs-hideout-grid';
  el.appendChild(grid);
  const review = new Map(res.matched.map(hit => [hit.id, { level: hit.level, label: status[hit.status] || '待确认' }]));
  const preview = mountHideoutGrid(grid, facilities, current, { review });
  grid.classList.remove('facility-grid');
  groupScanRows(grid, [...grid.children], 'facility-grid');
  grid.addEventListener('click', qsUpdateActions);
  if (!preview.size) {
    const warning = document.createElement('div');
    warning.textContent = '未识别到设施，可取消后重新截图。';
    el.appendChild(warning);
  }
  questShot.hideoutPreview = preview;
}

async function qsApplyHideout() {
  const levels = Object.fromEntries([...questShot.hideoutPreview].filter(([, value]) => value != null));
  const current = (await api.getHideoutLevels())[questShot.hideoutMode] || {};
  if (qsReviewIssue()) return;
  const before = Object.fromEntries(Object.keys(levels).map(id => [id, current[id] ?? null]));
  if (Object.keys(levels).length) await api.updateHideoutLevels(questShot.hideoutMode, levels);
  questShot.changes = { before, levels };
  questShot.stage = 'applied';
  qsRenderMode();
  qsSetStatus(`已同步 ${Object.keys(levels).length} 个设施，F3 材料需求已更新。`, 'ok');
}

async function qsUndoHideout() {
  const { before, levels } = questShot.changes;
  try {
    const current = (await api.getHideoutLevels())[questShot.hideoutMode] || {};
    const rollback = Object.fromEntries(Object.entries(before).filter(([id]) => current[id] === levels[id]));
    if (Object.keys(rollback).length) await api.updateHideoutLevels(questShot.hideoutMode, rollback);
    return true;
  } catch (error) { qsSetStatus(`撤销失败：${error.message}`, 'bad'); return false; }
}

async function qsOpenReview(entry) {
  const job = questShot.jobs.get(entry);
  if (job?.phase !== 'ready' || questShot.background || questShot.switching || questShot.busy || questShot.importing) return;
  if ($('#quest-shot-dialog').open && !await qsMayLeave('background')) {
    qsTabStatus('请先处理当前批次，再打开后台识别结果。');
    return;
  }
  const tab = job.result.mode === 'story' ? 'story' : entry;
  await qsOpen(tab);
  if (questShot.tab !== tab || questShot.jobs.get(entry) !== job) return;
  if (job.mode !== qsEntryMode(entry)) {
    qsTabStatus('识别结果属于其他游戏模式，切回原模式后再核对。');
    return;
  }
  if (entry === 'task' && job.prestigeEpoch !== (prestigeEpochs[job.mode] || 0)) {
    questShot.jobs.clear(entry);
    qsSetStatus('转生切点已变更，请重新收集当前角色的截图。', 'bad');
    return;
  }
  if (entry === 'stash') {
    if (questShot.stash.openReview(job)) {
      questShot.review = { entry, mode: job.mode };
      questShot.stage = 'review';
      questShot.jobs.clear(entry);
      qsRenderMode();
    }
    return;
  }
  questShot.busy = true;
  questShot.stage = 'review';
  questShot.mode = job.result.mode;
  questShot.hideoutMode = job.mode;
  questShot.review = job;
  qsRenderMode();
  try {
    if (tab === 'story') await qsRenderStoryPreview(job);
    else if (entry === 'hideout') await qsRenderHideoutPreview(job.result);
    else qsRenderResult(job.result, null);
    questShot.jobs.clear(entry);
  } catch (error) {
    questShot.stage = 'idle';
    questShot.review = null;
    qsSetStatus(`预览失败：${error.message || error}`, 'bad');
  } finally {
    questShot.busy = false;
    qsRenderMode();
    qsUpdateActions();
  }
}

async function qsConfirm(background = false) {
  if (questShot.busy || questShot.switching || !['task', 'story', 'hideout'].includes(questShot.tab)) return;
  if (questShot.stage === 'applied') { await qsClose(); return; }
  if (questShot.stage === 'review') {
    const job = questShot.review;
    if (qsReviewIssue()) return qsUpdateActions();
    qsTabStatus();
    questShot.busy = true;
    const panel = $('#qs-status');
    panel.inert = true;
    qsRenderMode();
    try {
      if (job.result.mode === 'story') {
        await qsApplyStory(job);
      } else if (job.entry === 'hideout') await qsApplyHideout();
      else {
        questShot.changes = await qsApplyMatched(job.result);
        questShot.stage = 'applied';
        qsRenderResult(job.result, questShot.changes);
      }
    } catch (error) {
      qsTabStatus(`同步失败：${error.message || error}`);
    }
    finally { panel.inert = false; questShot.busy = false; qsRenderMode(); }
    return;
  }
  const entry = qsJobEntry(questShot.tab);
  if (qsEntryPending(entry)) return;
  if (!questShot.capturing) {
    questShot.switching = true;
    qsRenderMode();
    try { await qsStartCapture(); }
    catch (error) { qsSetStatus(`无法开始收集：${error.message || error}`, 'bad'); }
    finally { questShot.switching = false; qsUpdateActions(); qsRenderMode(); }
    return;
  }
  if (!questShot.files.length) {
    qsSetStatus('请先导入截图，或在游戏中按截图键。', 'bad');
    return;
  }
  const mode = qsEntryMode(entry);
  if (mode !== questShot.storyMode) {
    qsSetStatus('采集期间已切换游戏模式，请切回原模式或取消后重新采集。', 'bad');
    return;
  }
  const epoch = prestigeEpochs[mode] || 0;
  if (entry === 'task' && questShot.prestigeEpoch !== epoch) {
    qsSetStatus('角色或转生切点已变更，请关闭后重新收集截图。', 'bad');
    return;
  }
  if (!questShot.jobs.start(entry, mode, request => api.questShotOcr({ ...request, captureId: questShot.captureId }), questShot.tab)) return;
  if (entry === 'task') questShot.jobs.get(entry).prestigeEpoch = epoch;
  // Main owns the queued files after submission. Closing the local panel
  // must not call stop against the next entry's capture session.
  questShot.capturing = false;
  questShot.captureGeneration++;
  await qsSubmitted(entry, background);
}

// 转后台后队列继续持有结果。旧作业完成时不能解除新批次的忙态或抢回窗口。
async function qsSubmitted(entry, background = false) {
  if (background || !questShot.live) return qsClose();
  const job = questShot.jobs.get(entry);
  const id = questShot.captureId;
  questShot.waiting = job;
  questShot.busy = true;
  qsTabStatus('正在汇总已收截图，等待剩余识别完成…');
  qsRenderMode();
  await job.finished;
  if (questShot.waiting !== job) return;
  questShot.waiting = null;
  questShot.busy = false;
  qsRenderMode();
  if (id !== questShot.captureId || questShot.jobs.get(entry) !== job || !$('#quest-shot-dialog').open) return;
  questShot.captureId = questShot.live = null;
  qsTabStatus(job.error || '');
  if (job.phase === 'ready') await qsOpenReview(entry);
}

function qsMinimize() {
  if (qsGuard('minimize') !== 'allow') return;
  if (questShot.waiting) {
    questShot.waiting = null;
    questShot.busy = false;
    return qsClose();
  }
  questShot.background = true;
  $('#quest-shot-dialog').close();
  qsUpdateActions();
}

async function qsMixed(apply, background = false) {
  if (apply && questShot.mixed.revealIssue()) return;
  const mode = questShot.storyMode;
  const verify = () => {
    if (normMode(state.gameMode) !== mode || questShot.prestigeEpoch !== (prestigeEpochs[mode] || 0)) {
      throw new Error('游戏模式或转生切点已变化，请重新收集。');
    }
  };
  questShot.busy = true;
  qsTabStatus();
  try {
    verify();
    if (apply) {
      await questShot.mixed.apply(verify);
      questShot.stage = 'applied';
      $('#qs-status > span')?.remove();
      qsTabStatus('所选分类已同步。');
      $('#qs-tab-status').scrollIntoView({ block: 'nearest' });
      return;
    }
    if (!questShot.files.length) return;
    questShot.stage = 'recognizing';
    qsRenderMode();
    if (background) qsMinimize();
    const waiting = questShot.jobs.waitForRunning();
    if (waiting) {
      qsTabStatus('正在等待后台识别完成，随后会自动开始本批识别。');
      await api.questShotFinish(questShot.captureId);
      await waiting;
      verify();
      qsTabStatus();
    }
    qsSetStatus(questShot.live ? '正在汇总已收截图，等待剩余识别完成…' : '正在分类并识别 ' + questShot.files.length + ' 张截图…');
    const requestId = questShot.autoRequest = crypto.randomUUID();
    const output = await api.questShotOcr({ entry: 'auto', requestId, captureId: questShot.captureId });
    if (!output.results) throw new Error(output.error || '未收到分类结果');
    const shots = questShot.files;
    questShot.capturing = false;
    questShot.captureId = questShot.live = null;
    questShot.captureGeneration++;
    questShot.files = [];
    $('#qs-grid').replaceChildren();
    verify();
    qsSetStatus('勾选要同步的分类。展开可核对条目和原图。');
    const mixed = questShot.mixed = mixedReview($('#qs-status'), qsUpdateActions, shots);
    for (const { names, reason } of output.skippedGroups) mixed.skipped(names, reason);
    for (const { type, names, result } of output.results) {
      const title = { trader: '商人任务', character: '角色任务' }[type] || RECOGNITION_TABS[type].label;
      const panel = type === 'stash' ? $('#stash-shot-panel') : type === 'traders' ? $('#trader-shot-panel') : null;
      const group = mixed.add(title, names, panel);
      const { body } = group;
      try {
        if (type === 'stash') {
          questShot.stash.openMixed(result);
          group.selectAll = questShot.stash.setAll;
          group.issue = () => questShot.stash.reviewIssue();
          group.valid = () => questShot.stashState.canApply;
          group.apply = async () => !!(await questShot.stash.apply(true));
        } else if (type === 'traders') {
          $('#trader-shot-grid').replaceChildren();
          mountMixedTraderReview(group, panel, result.screenshots, {
            gameEdition: state.cfg.gameEdition,
            mode, api, currentStatus: () => state.cfg.playerStatusByMode?.[mode],
            traderName: id => globalThis.AquaDisplayNames.traderName(id, '', state.cfg?.communityNames !== false),
          }, () => { qsTabStatus(); qsUpdateActions(); });
        } else if (type === 'story') {
          await qsRenderStoryPreview({ mode, result }, body);
          // 「手动补记」包含尚未完成的后续步骤，全选只能覆盖识别建议。
          const suggested = body.querySelectorAll('.scan-suggested input[type=checkbox]');
          if (suggested.length) group.selectAll = value => {
            for (const box of suggested) if (box.checked !== value) box.click();
          };
          questShot.storyPreview.onSelection = group.selection;
          questShot.storyPreview.refresh();
          group.apply = async () => {
            const { plan, selected } = questShot.storyPreview;
            await applyStoryShot(plan, selected, story, () => saveStoryCfg(true));
            refreshStoryReview();
          };
        } else if (type === 'hideout') {
          await qsRenderHideoutPreview(result, body);
          group.issue = () => [...questShot.hideoutPreview.values()].some(level => level != null) ? null : {
            target: body.querySelector('.qs-hideout-grid button'),
            message: '请为至少一个设施选择等级，或取消同步此分类',
          };
          group.apply = async () => {
            const levels = Object.fromEntries([...questShot.hideoutPreview].filter(([, level]) => level != null));
            if (!Object.keys(levels).length) return false;
            await api.updateHideoutLevels(mode, levels);
          };
        } else {
          let selecting = false;
          const update = () => {
            if (selecting) return;
            group.check.disabled = !body.querySelector('input[type=checkbox]:enabled');
            group.check.checked = canApplyTasks(result);
            qsUpdateActions();
          };
          qsRenderResult(result, null, body, update);
          group.selectAll = value => {
            selecting = true;
            try {
              // 先选中任务，再联动其可用的交付进度，避免同时触发几十次整页校验。
              for (const box of body.querySelectorAll('.qs-quest-match input, .op-review .scan-task-heading > input[type=checkbox], .qs-submissions input')) {
                if (!box.disabled && box.checked !== value) box.click();
              }
              if (value) for (const box of body.querySelectorAll('.qs-submissions input:enabled:not(:checked)')) box.click();
            } finally { selecting = false; }
            update();
          };
          group.check.disabled = !body.querySelector('input[type=checkbox]:enabled');
          group.apply = () => qsApplyMatched(result);
        }
      } catch (error) {
        group.check.disabled = true;
        body.append('无法核对 ' + error.message);
      }
    }
    questShot.stage = 'review';
  } catch (error) {
    if (error.located) return;
    qsTabStatus(error.message);
    if (apply) $('#qs-tab-status').scrollIntoView({ block: 'nearest' });
    if (!apply && questShot.stage === 'recognizing') {
      await qsStopCapture();
      questShot.stage = 'idle';
      qsSetStatus('');
    }
  } finally {
    questShot.autoRequest = null;
    questShot.busy = false;
    qsRenderMode();
  }
}

async function qsDispatch(action) {
  if (action === 'restore' && questShot.background) return qsOpen();
  if (action === 'background' && questShot.stage === 'recognizing') return qsMinimize();
  if (qsOptions().busy) return;
  const { tab, stage, stash } = questShot;
  if (action === 'close') {
    if (await qsMayLeave('close') && !questShot.switching) await qsClose();
    return;
  }
  if (action === 'undo' && stage === 'applied') return qsCancel();
  if (action === 'clear' && stage === 'applied') {
    return qsSwitchTab(tab, tab === 'traders' ? questShot.traderMode : undefined, 'clear');
  }
  if (action === 'review') return qsOpenReview(qsJobEntry(tab));
  if (action === 'restart' && tab === 'stash' && stage === 'recognizing') {
    const job = questShot.jobs.get('stash');
    if (job?.phase !== 'ready' || !await appDialog.confirm('丢弃上一批未核对的仓库结果，重新开始收集截图？已记录的库存和截图原件会保留。')) return;
    if (questShot.tab !== tab || qsOptions().busy || questShot.jobs.get('stash') !== job || !questShot.jobs.clear('stash')) return;
    return qsDispatch('start');
  }
  if (action === 'import' && stage === 'collecting') {
    questShot.importing = true;
    qsRenderMode();
    try {
      const result = await api.importQuestShots();
      if (result?.failed) qsTabStatus(result.failed + ' 张图片无法读取，请检查文件格式。');
    } catch { qsTabStatus('导入失败，请重新选择截图。'); }
    finally { questShot.importing = false; qsRenderMode(); }
    return;
  }
  if (action === 'start' && stage === 'idle') {
    questShot.switching = true;
    qsRenderMode();
    try {
      if (tab === 'stash' && await stash.deactivate() === false) return;
      await qsActivateEntry();
    } catch (error) { qsTabStatus(error.message); }
    finally { questShot.switching = false; qsRenderMode(); }
    return;
  }
  if ((action === 'scan' || action === 'background') && stage === 'collecting') {
    if (!qsOptions().files) return;
    const background = action === 'background';
    if (tab === 'auto') return qsMixed(false, background);
    if (tab === 'stash') return stash.scan(background);
    if (tab === 'traders' || tab === 'handover') {
      const id = questShot.captureId;
      questShot.busy = true;
      questShot.stage = 'recognizing';
      qsRenderMode();
      if (background) qsMinimize();
      try {
        const batch = await api.questShotFinish(id);
        if (batch.id !== id || questShot.captureId !== id) return;
        qsTabStatus();
        questShot.files = batch.files;
        qsRenderGrid();
        if (tab === 'handover') {
          qsSetStatus('');
          for (const [i, result] of batch.handover.entries()) {
            window.SunMapHandover.append($('#qs-status'), result, '截图 ' + (i + 1));
          }
          questShot.stage = 'review';
          return;
        }
        const tokens = batch.files.map(file => file.token).filter(Boolean);
        if (tokens.length) await questShot.scanTraderFile(tokens);
      } catch (error) { qsTabStatus(error.message); }
      finally {
        if (questShot.captureId === id) {
          questShot.busy = true;
          try { await qsStopCapture(); }
          finally { questShot.busy = false; qsRenderMode(); }
        }
      }
      return;
    }
    return qsConfirm(background);
  }
  if (action === 'locate' && tab === 'auto' && stage === 'review') return questShot.mixed.revealIssue();
  if (action === 'apply' && stage === 'review') {
    if (tab === 'auto') return qsMixed(true);
    if (tab === 'stash') return stash.apply();
    if (tab === 'handover') {
      questShot.stage = 'applied';
      return qsRenderMode();
    }
    if (tab === 'traders') return $('#trader-shot-panel form')?.requestSubmit();
    return qsConfirm();
  }
}

function wireQuestShot() {
  const live = $('#qs-live');
  try { live.checked = localStorage.getItem('sunmap.questShot.live') !== '0'; } catch {}
  live.addEventListener('change', () => qsSetLive(live.checked));
  $('#quest-operations').hidden = state.cfg.showOperations !== true;
  quest.operations = mountOperations($('#quest-operations'), hideoutMode, () => qsOpen('task', 'trader'), {
    dump: () => quest.dump,
    prestige: mode => (prestigeProfiles || state.cfg.prestigeByMode)?.[mode]?.prestigeLevel,
    logCompletions: mode => !state.cfg.showOperations || quest.ui?.logSync === false ? [] : state.questLogProgress?.modes?.[mode]?.operationCompletions,
    portrait: traderPortrait,
    goto: (id, point) => navigateQuestObjective(id, point),
    item: openQuestCatalogItem,
    inventory: (id, operation) => questInventory.create(id, { operation }),
    filters: () => ({ ...quest.ui, mapId: currentMapId(), searchAll: $('#quest-search-all').checked, requirementTier: quest.requirementTier }),
    detail: showOperationCard,
    saved: row => flashQuestStat('已保存行动任务 · ' + row.title),
    updated(old, row) {
      const card = $('#info-card');
      if (card.querySelector('.op-card-body')?.operation !== old || card.classList.contains('hidden')) return;
      if (row) showOperationCard(row);
      else card.classList.add('hidden');
    },
    changed() {
      if (quest.operations && quest.tasksById) { renderQuestCarry(); refreshQuestCounts(); syncQuestLayer(); renderLegend(); }
    },
    needs(mode, rows) {
      if (BIGMAP || JSON.stringify(state.cfg.operationNeedsByMode?.[mode] || []) === JSON.stringify(rows)) return;
      const operationNeedsByMode = { ...state.cfg.operationNeedsByMode, [mode]: rows };
      state.cfg.operationNeedsByMode = operationNeedsByMode;
      api.setConfig({ operationNeedsByMode }).catch(() => showQuestNotice('行动任务物资预留同步失败'));
    },
  });
  syncQuestCategories();
  $('#quest-collapse-details').addEventListener('click', () => {
    quest.operations.collapse();
    story.expandedStages?.clear();
    for (const panel of $('#quest-list').querySelectorAll('.quest-story-row .quest-detail')) {
      panel.hidden = true;
      panel.parentElement.querySelector('.story-toggle').setAttribute('aria-expanded', 'false');
    }
    quest.expanded.clear();
    invalidateQuestRowState();
    for (const panel of $('#quest-list').querySelectorAll('.quest-row[data-task-id] > .quest-detail')) {
      const ignore = panel.parentElement.querySelector('.quest-row-actions .quest-ignore-btn');
      if (ignore) ignore.hidden = true;
      panel.remove();
    }
  });
  questShot.jobs = window.AquaScanJobs.createScanJobs({ subscribe: api.onOcrScanProgress });
  if (!BIGMAP) api.onOperationShot(packet => {
    if (!state.cfg.showOperations || $('#quest-shot-dialog').open || questShot.switching || questShot.busy ||
        packet.mode !== qsEntryMode('task') || packet.prestigeEpoch !== (prestigeEpochs[packet.mode] || 0)) return;
    queueOperationReview(questShot.jobs, packet);
  });
  api.onOcrScanProgress(data => {
    if (data.phase === 'live' && data.requestId === questShot.captureId && $('#qs-live').checked &&
        (questShot.stage === 'collecting' || questShot.stage === 'recognizing')) {
      questShot.live = data;
      if (questShot.stage === 'collecting') qsCollectHint();
      else if (questShot.tab === 'auto') qsSetStatus('正在识别剩余截图 · 已分析 ' + data.done + '/' + data.total + ' 张');
      else qsTabStatus('正在识别剩余截图 · 已分析 ' + data.done + '/' + data.total + ' 张');
      return;
    }
    if (data.entry !== 'auto' || !questShot.autoRequest || data.requestId !== questShot.autoRequest ||
        questShot.stage !== 'recognizing' || questShot.tab !== 'auto' || data.phase === 'row') return;
    const label = { trader: '商人任务', character: '角色任务' }[data.type] || RECOGNITION_TABS[data.type]?.label;
    qsSetStatus((data.phase === 'classify' ? '正在分类' : '正在识别' + (label || '')) +
      ' · 第 ' + (data.done + 1) + '/' + data.total + ' 张');
  });
  questShot.renderShell = mountRecognitionShell($('#quest-shot-dialog'), questShot.jobs,
    window.AquaScanJobs.wireScanStatus, qsOpenReview, qsDispatch);
  questShot.jobs.onChange(entry => {
    if (entry === 'stash') questShot.stash?.refreshCapture();
    if (entry === qsJobEntry(questShot.tab) && $('#quest-shot-dialog')?.open) qsUpdateActions();
  });
  try { qsRememberTaskMode(localStorage.getItem('aquamap.questShot.taskMode')); } catch {}
  questShot.stash = window.AquaStashShotUI?.wire({
    groupScanRows,
    api, getMode: () => qsEntryMode('stash'), panel: $('#stash-shot-panel'),
    jobs: questShot.jobs, onSubmitted: background => qsSubmitted('stash', background),
    onRoiChange: roiMode => {
      questShot.stashRoi = roiMode;
      if (questShot.live) return qsSetLive(true);
    },
    onState: next => {
      questShot.stashState = next;
      if (questShot.tab === 'stash' || questShot.tab === 'auto') qsUpdateActions();
      if (questShot.tab === 'stash' && next.capturing) qsCollectHint();
    },
    onConfirmed: ({ count }) => {
      questShot.stage = 'applied';
      qsRenderMode();
      showQuestNotice(`已同步 ${count} 种库存物品，点「仓库」查看卖出建议和位置`);
    },
    // 仓库模块已在面板内展示状态，收到状态更新时清除外层过期错误。
    onStatus: () => qsTabStatus(),
  });
  document.querySelectorAll('.qs-tab').forEach((b) => {
    b.addEventListener('click', () => qsSwitchTab(b.dataset.qsTab));
  });
  api.onCollectionShot?.((tab, mode) => { void qsOpen(tab, mode); });
  const addBtn = $('#quest-shot-add');
  if (addBtn) addBtn.addEventListener('click', () => qsOpen());
  $('#story-scan')?.addEventListener('click', () => {
    storyClose();
    void qsOpen('story');
  });
  // 任务线工具栏也放一个入口：在任务线里看完前置关系，顺手就能截图更新进度（同一个对话框）
  const qlShot = $('#ql-shot');
  if (qlShot) qlShot.addEventListener('click', () => {
    // A native modal would otherwise cover the nonmodal capture panel.
    $('#questline-dialog')?.close();
    void qsOpen();
  });
  document.querySelectorAll('.qs-mode').forEach((b) => {
    b.addEventListener('click', () => qsSwitchMode(b.dataset.qsMode));
  });
  const dlg = $('#quest-shot-dialog');
  if (dlg) {
    // Escape 与关闭共用守卫。撤销必须显式点击，不能误回滚已同步的结果。
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); void qsDispatch('close'); });
    dlg.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      void qsDispatch('close');
    });
  }
  // 新截图进弹窗（主进程在收到文件后推送；不是"收集阶段"就忽略）
  api.onQuestShotFile((f) => {
    if (!questShot.capturing || questShot.tab === 'stash' || !f ||
        !f.token?.startsWith(questShot.captureId + ':') || questShot.files.some(item => item.token === f.token)) return;
    const finishing = questShot.tab === 'auto' && questShot.stage === 'recognizing' &&
      f.token?.startsWith(questShot.captureId + ':');
    if (questShot.stage !== 'collecting' && !finishing) return;
    questShot.files.push(f);
    qsAppendThumb(f);
    qsCollectHint();
  });

}

// ---------------------------------------------------------------------------
// 任务线（questline）
// ---------------------------------------------------------------------------
// 数据：quest.dump.tasks 的 requires（前置任务 id）。切链/合并系列的规则全在
// renderer/common/quest-lines.js（纯函数，单测见 test/quest-lines.test.js）。
//
// **两套勾选语义必须分清**：
//   - quest.checked    = "我任务栏里还有它"（勾了就把地点画到地图上）；
//   - questLine.done   = "这一环已经做完了"（任务线弹窗里的勾选框）。
// 「截图添加任务」勾的是前者（游戏任务栏里还在的任务），所以一条线上**第一个还在任务栏里
// 的环节之前**的那些，按定义已经做完了 —— 这就是 qlSyncFromActive() 的推断依据。
// 推断结果落进 questLine.done（会存盘），OCR 浮窗的"任务需求"也靠它过滤掉已完成的任务。
/**
 * 【临时诊断开关】把任务线从主路径上摘掉 —— 2026-11-11 用户要求
 * "暂时让任务线的代码剥离，我自己测试"。
 *
 * 起因：用户报"自从新装了任务线自动展开任务之后，手动展开任务就会卡顿"。
 * 探针实测（tools/probe-quest-expand*.js，用真实配置 + 真实地图）：
 *   手动展开任务行 0.2ms / 开合任务栏 0.1ms / 展开线头 0.2ms  ← 都不卡
 *   勾选任务 95ms / 切筛选 56ms / 点任务线节点（自动展开+定位）97ms  ← 都卡
 * 卡的都是 `refreshQuests()` 整表重画（560 行 innerHTML 全拆全建），而任务线自己
 * （qlStepOf 线性扫描）全程只占 1.6~2.9ms —— 所以"剥离任务线"多半**不能**修掉卡顿，
 * 但这是用户要做的对照实验，得给他一个干净的开关。
 *
 * 实测结论（2026-11-11 16:08 那次用户自测，app.log 里 7 条 `[lag]`）：**剥离后照样卡**，
 * 810/669/1839/2538/1964/1907/2018ms 全落在启动后 22 秒内，且全是**主进程**卡
 * （渲染层一条 ≥300ms 的长任务都没有）—— 所以卡顿跟任务线无关，开关留在 false，
 * 以后再怀疑任务线时可以直接翻成 true 做对照。
 *
 * true  = 任务线不参与：按钮禁用、不建 337 条线、勾选后不做推断（连 250ms 后的二次重画也没有）、
 *         任务行上没有「完成」按钮和「已完成」角标、完成/撤销不再连带前置与后续环节。
 *         **只摘行为和渲染，不删代码**；done/skip/ignored 照旧读进来（filterTasks 照旧用它们
 *         过滤，这样列表行数和剥离前完全一致，对比才干净），「已完成 / 不想做」两个筛选照旧能用。
 * false = 原样恢复。
 */
const QUEST_LINE_DETACHED = false;

const questLine = {
  lines: null,          // buildQuestLines() 的结果（任务库加载后建一次）
  graph: null,          // buildQuestGraph() 的结果（连线图用）
  done: new Set(),      // 已完成的任务 id（手动勾的 + 自动推断的）
  skip: new Set(),      // 手动取消过勾选的（挡住自动推断，别再勾回来）
  ignored: new Set(),   // 主动放弃可连带后置；失败只影响本任务，重接后恢复。
  failed: new Set(),
  expanded: new Set(),  // 展开的线 id
  autoHide: true,       // 自动隐藏已完成（默认开：做完的环节/整条线都收起来）
  showSingle: false,    // 是否显示"只有一步"的孤立任务线
  query: '',
  view: 'list',         // 'list' 列表（默认，逐条打勾最顺手）/ 'graph' 连线图
  focus: null,          // 连线图里选中的任务 id
  zoom: 1,              // 连线图缩放（1 = 100%，用户要求的默认值；不再按视口自动适应）
  scopeAll: false,      // false = 只画任务栏里还在的（+前置/后继）；true = 全部前置关系
  qg: null,             // 连线图这一版的布局与节点集合（缩放/高亮靠它就地改，不重画）
};
window.__questLine = questLine; // 可视化自检用

/** 建一次任务线（任务库加载后；失败就当没有，不影响其它功能） */
function qlEnsureLines() {
  // 剥离态：不建线（337 条线的构建 + 之后每次 qlStepOf 的扫描全都不发生）。
  // 返回 [] 而不是 null —— 所有调用方都是按"空数组 = 没有任务线"处理的，不会再建一次。
  if (QUEST_LINE_DETACHED) return [];
  if (questLine.lines) return questLine.lines;
  if (!quest.dump) return [];
  questLine.lines = buildQuestLines(quest.dump.tasks || [], quest.tradersById, state.cfg?.communityNames !== false);
  return questLine.lines;
}

/**
 * 用"当前勾选的任务"推断完成进度（打开弹窗、截图批量勾选之后各调一次）。
 * 只加不减：已经勾上的保持，手动取消过的（skip）跳过 —— 用户的手动选择永远优先。
 * @returns {boolean} 有没有新增
 */
function qlSyncFromActive({ persist = true } = {}) {
  const lines = qlEnsureLines();
  if (!lines.length) return false;
  // 1) **按线推断**：一条线上第一个"还在任务栏里"的环节之前的那些，按定义已经做完了。
  //    线的顺序是 buildQuestLines 排好的（系列按序号、链按前置），所以这里最准。
  const auto = inferDoneFromActive(lines, quest.checked);
  // 2) 再补一遍**图闭包**：跨线的硬前置（收藏家这种有 5 个前置的汇合点）按线推不到，
  //    用 requires 往上爬一遍补上；系列兜底也在这层（同名系列缺前置时靠序号补）。
  const graph = qlEnsureGraph();
  if (graph) for (const id of inferDoneFromGraph(graph, quest.checked)) auto.add(id);
  let changed = false;
  for (const id of auto) {
    if (questLine.skip.has(id) || questLine.done.has(id) || questLine.ignored.has(id) || questLine.failed.has(id)) continue;
    questLine.done.add(id);
    changed = true;
  }
  if (changed && persist) {
    saveQuestCfg(true).catch(() => {});
    // 已完成 = 任务列表里默认不显示，推断出新的就得立刻刷（不然关掉弹窗还挂在那儿）
    refreshQuests();
  }
  return changed;
}

/** 勾选/取消任务之后延迟推断一次（连点十几下不要每次都全量重算） */
let qlSyncTimer = null;
function qlScheduleSync() {
  // 剥离态：连这个 250ms 后的二次推断也不做 —— 它会再调一次 refreshQuests()，
  // 也就是"点一下勾选框，250ms 后又整表重画一遍"，对照实验里必须一起去掉。
  if (QUEST_LINE_DETACHED) return;
  clearTimeout(qlSyncTimer);
  qlSyncTimer = setTimeout(() => { qlSyncTimer = null; qlSyncFromActive(); }, 250);
}

/**
 * 某个真实任务 id 在任务线里落在哪一环。
 * 同一任务在 dump 里可能有多份记录（同商人+同名+同级），quest-lines 会把它们并成一个环节、
 * 其余 id 记成别名 —— 所以拿别名 id 来问也得能找到那一环，不然"详情里点已完成"就白点了。
 * @returns {{line: object, step: object, ids: string[]}|null}
 */
function qlStepOf(taskId) {
  const id = String(taskId || '');
  if (!id) return null;
  for (const line of qlEnsureLines()) {
    for (const step of line.tasks) {
      const ids = step.ids && step.ids.length ? step.ids : [String(step.id)];
      if (ids.includes(id)) return { line, step, ids };
    }
  }
  return null;
}

/** 这个任务（含别名）是不是已经记成已完成 */
function qlIsDone(taskId) {
  const hit = qlStepOf(taskId);
  if (hit) return hit.ids.some((id) => questLine.done.has(id));
  return questLine.done.has(String(taskId || ''));
}

/** 这个任务（含别名）是不是已经被标成「不想做」。
 *  和 qlIsDone 同一个套路：别名 id 里任意一个在集合里就算 —— 同一任务在 dump 里可能有多份记录，
 *  只认主 id 的话，从任务栏点进去和从任务线点进去会得到两个答案。 */
function qlInactiveIds() {
  return questLine.failed.size ? new Set([...questLine.ignored, ...questLine.failed]) : questLine.ignored;
}

function qlIsIgnored(taskId) {
  const hit = qlStepOf(taskId);
  if (hit) return hit.ids.some((id) => questLine.ignored.has(id));
  return questLine.ignored.has(String(taskId || ''));
}

/**
 * 一个任务"后面"的那些任务：顺序线里排在它后面的环节 + requires 图里的后继闭包。
 *
 * 两条线索都要走 —— 惩罚者 1→6 这种系列任务之间往往没有 requires 连线
 * （见 common/quest-lines.js 顶部的说明），只爬图会漏掉一整条系列线。
 * @returns {Set<string>} 后置任务的真实 id（不含自己）
 */
/** 任务 id -> 商人 id（连带时判断"是不是同一个商人发的"；同商人的任务并行，不互斥） */
function qlTraderOf(taskId) {
  const id = String(taskId || '');
  if (!id) return '';
  const list = (quest.dump && quest.dump.tasks) || [];
  const t = list.find((x) => x && String(x.id) === id);
  return (t && String(t.trader || '')) || '';
}

function qlDownstreamIds(taskId) {
  const out = new Set();
  const key = String(taskId || '');
  if (!key) return out;
  // 1) 同一条顺序线里排在后面的环节
  const hit = qlStepOf(taskId);
  if (hit && hit.line) {
    for (const step of stepsAfter(hit.line, key)) {
      const ids = step.ids && step.ids.length ? step.ids : [String(step.id)];
      for (const id of ids) out.add(String(id));
    }
  }
  // 2) requires 图的后继闭包（跨线的硬前置关系）
  //    用户 2026-11-15 发现的规律：**同一个商人发布的任务之间不互斥** ——
    //    「化学品 - 4」和「收买人心」都是 Skier 的，两条线可以并行做，不该互相连带；
    //    而「出于好奇」「大客户」跟它们不同商人，才是真的二选一分支。
    //    所以这里跳过与当前任务同 trader 的后继。
  const graph = qlEnsureGraph();
  if (graph) {
    const selfTrader = qlTraderOf(key);
    for (const id of successorClosure(graph, key)) {
      if (selfTrader && qlTraderOf(id) === selfTrader) continue;
      out.add(String(id));
    }
  }
  out.delete(key);
  return out;
}

/**
 * 「不想做」的**唯一写入口**。
 *
 * 和「已完成」是两回事：不动 done —— 它表示"这任务我不做了"。
 * 但**会顺手取消勾选**（用户要求）：放弃了就别再往地图上画，
 * 勾选一摘，地图标记和底栏「本图要带」里的钥匙/物品也跟着消失，
 * 否则会出现"已经说不做了，地图上还画着它的地点、清单里还让你带它的钥匙"。
 * 撤销「不想做」**不会**把勾选加回来（当初是用户自己勾的，得他自己再勾一次）。
 *
 * 标上「不想做」= 这条线我不做了，所以**后置任务一起标上**：
 * 前面那一环都放弃了，后面按定义根本接不到，留着它们占列表只是噪音。
 * 已经做完的后置不覆盖 —— 那是既成事实，别拿"放弃"盖掉。
 * 别名 id 一起写进去（同一任务在 dump 里可能有多份记录）。
 * @returns {boolean} 值有没有真的变
 */
function qlSetTaskIgnored(taskId, ignored) {
  if (blockPrestigeTask(taskId)) return false;
  const hit = qlStepOf(taskId);
  const ids = hit ? hit.ids : [String(taskId || '')];
  if (!ids[0]) return false;
  const want = Boolean(ignored);
  if (ids.some((id) => questLine.ignored.has(id)) === want) return false;

  for (const id of ids) {
    if (want) {
      questLine.failed.delete(id);
      questLine.ignored.add(id);
      quest.checked.delete(id); // 放弃 = 不再画到图上（refreshQuests 里会重画图层和「要带」清单）
    } else {
      questLine.ignored.delete(id);
    }
  }

  // 往后连带：只动"还没做完、也还没标过"的，别把既成事实和手动改过的覆盖掉
  let cascaded = 0;
  if (want) {
    for (const id of qlDownstreamIds(taskId)) {
      if (questLine.done.has(id) || questLine.ignored.has(id) || questLine.failed.has(id)) continue;
      questLine.ignored.add(id);
      quest.checked.delete(id);
      cascaded++;
    }
  }

  saveQuestCfg(true).catch(() => {});
  refreshQuests(); // 默认不显示「不想做」的任务，这一行马上从列表里消失
  // 任务线弹窗开着就一起重画 —— 它按 questLine.ignored 画红色删除线，
  // 不重画的话点了「不想做」任务线里毫无变化（用户 2026-11-15 报的）。
  qlRepaintSoon();
  // 一下连带几十个任务，不说一句用户会以为任务数据丢了
  if (cascaded) storyToast(`已连带把这条线后面的 ${cascaded} 个任务一起标成「不想做」`);
  return true;
}

/**
 * 手动把任务记成已完成 / 撤销（任务行「详情」下方的「完成」、任务线弹窗统一走这里）。
 * 只改"这一环"；**前置连带由本函数统一负责**（见下面的 cascade）—— 任何入口把任务
 * 标成完成，前置都会跟着标上，不用调用方记得先调 qlMarkPrereqs()。
 * 手动设过的一律进 skip 黑名单：挡住 qlSyncFromActive 的自动推断，
 * 否则用户刚点掉的那个勾，下次批量勾选又被自动勾回来。
 * @param {{silent?: boolean, at?: {x: number, y: number}, cascade?: boolean, advance?: boolean}} [opts]
 *   silent  = 批量改的时候先别刷界面（调用方收尾）；
 *   at      = 这次是从屏幕哪个点点的，变成"已完成"时在那儿放朵烟花（撤销不放）；
 *   cascade = 要不要连带前置。默认 true；qlMarkPrereqs 内部递归时传 false 防重入。
 *   advance = 要不要把"任务栏勾选"挪到下一环（见 qlAdvanceActive）。默认 false：
 *             整条线「全部完成」和前置连带都会连环调用本函数，那里挪勾选会把
 *             中间每一环的下一环全勾上（做完 6 环，任务栏里勾着 5 个），所以只给
 *             "用户点了一颗完成按钮"的入口显式打开。
 * @returns {boolean} 状态有没有真的变
 */
/**
 * 刚标完成的节点先留在图上 2 秒（绿色划掉），让用户看见"前置确实一起标了"，
 * 之后再按「隐藏已完成」的开关收起来。只影响画图，不改任何进度。
 */
let qgFreshTimer = 0;
function qgHoldFresh(ids) {
  questLine.justDone = new Set(ids);
  clearTimeout(qgFreshTimer);
  qgFreshTimer = setTimeout(() => {
    questLine.justDone = null;
    const dlg = $('#questline-dialog');
    if (dlg && dlg.open && questLine.view === 'graph') renderQuestGraph();
  }, 2000);
}

function qlSetTaskDone(taskId, done, { silent = false, at = null, cascade = true, advance = false } = {}) {
  if (prestigeDone.has(taskId)) { if (!silent) blockPrestigeTask(taskId); return false; }
  const hit = qlStepOf(taskId);
  const ids = hit ? hit.ids : [String(taskId || '')];
  if (!ids[0]) return false;
  const want = Boolean(done);
  if (ids.some((id) => questLine.done.has(id)) === want) return false;
  const doneBefore = new Set(questLine.done);   // 用来找"这次刚标上的"，好让它们先露个脸
  for (const id of ids) {
    if (want) {
      questLine.done.add(id);
      questLine.skip.delete(id);
      questLine.failed.delete(id);
      questLine.ignored.delete(id);
    }
    else { questLine.done.delete(id); questLine.skip.add(id); }
  }
  // 完成 = 前置按定义也做完了。放在这里而不是各个按钮里，是为了"所有任务"都成立：
  // 任务行、任务线每一环、整条线批量完成、以后新增的入口，全都自动带上。
  // 递归只走一层：qlMarkPrereqs 拿到的是**传递闭包**，内部调用时 cascade=false。
  if (want && cascade) qlMarkPrereqs(taskId);
  // 取消 = 后面按定义也做不完了：这条线往后的每一环一起取消已完成（用户要求）。
  // 和前置连带严格对称 —— 都在这里做，所以任务线、任务行、连线图三个入口行为一致。
  if (!want && cascade) qlUnmarkDownstream(taskId);
  // 完成 = 这一环离开任务栏、下一环进任务栏（用户要求的那一下）。撤销时不倒着挪 ——
  // 撤销只是改进度，用户没说"我要重新去做上一环"。
  if (want && advance) qlAdvanceActive(taskId);
  // 这次新标上的（自己 + 连带的前置）先留在图里露个脸：
  // 用户 2026-11-13："出于好奇点完成，前置化学品-4 不起效果" —— 其实标上了，
  // 但「隐藏已完成」立刻把它收走，看起来像没生效。2 秒后再按设置收起。
  const fresh = [...questLine.done].filter((x) => !doneBefore.has(x));
  if (fresh.length) qgHoldFresh(fresh);
  // 整条线「全部完成」要连改十几环：逐环刷界面会把列表重画十几遍，silent 交给调用方收尾
  if (silent) return true;
  saveQuestCfg(true).catch(() => {});
  refreshQuests(); // 任务面板里默认不显示已完成的任务
  const dlg = $('#questline-dialog');
  if (dlg && dlg.open) qlRender();
  // 烟花放最后：上面几步会重画 DOM，先放的话粒子还在飞、按钮已经被换掉了
  if (want && at) burstFireworks(at.x, at.y);
  return true;
}

/**
 * 点「完成」之后，把"我还在做它"这个身份挪到下一环：
 * 这一环取消勾选（做完了，游戏任务栏里也没它了），下一环勾上（接着做）。
 *
 * 用户原话（2026-11-11）："我点击完成惩罚者-4（当前任务），应该会自动取消勾选
 * 惩罚者-4(当前任务)，并勾选（后置任务）惩罚者-5"。
 *
 * 为什么以前不行：`qlSetTaskDone` 只写 questLine.done（进度），从不碰 quest.checked
 * （任务栏勾选）。两套状态各走各的，于是做完的那一环还勾着、地图上继续画它已经做完的地点，
 * 下一环又没人勾、地图上一片空白 —— 用户只能自己手点两下，还得记得点。
 *
 * 判定全在 quest-lines.js 的 activeShiftOnDone（纯函数，可单测）：
 * 取消这一环的**所有别名 id**（同一任务在 dump 里可能有多份记录），
 * 勾上"这环之后第一个没做完、也没标不想做"的环节（跳着做任务时不会把你勾回前面去）。
 * 归堆组（猎人之路那种按名字归堆、彼此没先后关系）没有"下一环"，只取消勾选。
 *
 * **最后一环是特例**（用户原话 2026-11-11）："如果任务线中，一整条线最后的任务点击了完成，
 * 那么前面的所有任务都取消勾选，并且自动完成"。做到最后一环 = 整条线做完了，所以
 * `finish` 为真时：整条线每一环都取消勾选，并且把前面每一环一起标成已完成 ——
 * **连"手动取消过"（skip）的也一起**，否则进度条会停在 5/6、整条线也不会被
 * 「自动隐藏已完成」收起来，看着像没生效。
 * @returns {boolean} 勾选或进度有没有真的变
 */
function qlAdvanceActive(taskId) {
  if (QUEST_LINE_DETACHED) return false; // 剥离态：不把任务栏勾选挪到下一环
  const hit = qlStepOf(taskId);
  if (!hit) return false;
  const shift = activeShiftOnDone(hit.line, taskId, questLine.done, qlInactiveIds());
  let changed = false;
  for (const id of shift.uncheck) if (setQuestChecked(id, false)) changed = true;
  if (shift.check && setQuestChecked(shift.check, true)) changed = true;
  if (shift.finish) {
    for (const t of hit.line.tasks) {
      const ids = t.ids && t.ids.length ? t.ids : [t.id];
      if (ids.some((id) => questLine.done.has(id))) continue;
      for (const id of ids) {
        if (questLine.failed.has(id) || questLine.ignored.has(id)) continue;
        questLine.done.add(id); questLine.skip.delete(id);
      }
      changed = true;
    }
  }
  return changed;
}

/**
 * 点完「完成」之后，把这一环的**下一个**亮出来：滚到它、闪一下。
 *
 * 用户要求："任务线点击完成，自动把下一个任务标记"。
 * 标记本身是渲染时算出来的（`nextStepOf` -> `.ql-step.next` + 「下一个」标签），
 * 这里补的是"看得见"那半截：列表滚到那一行、闪一下，眼睛不用自己去找。
 * 已经看得见就不滚 —— 列表自己跳来跳去比不标还烦。
 */
function qlRevealNext(prevTaskId) {
  if (QUEST_LINE_DETACHED) return; // 剥离态：没有任务线可亮
  const hit = qlStepOf(prevTaskId);
  if (!hit || !hit.line) return;
  const next = nextStepOf(hit.line, questLine.done, qlInactiveIds());
  if (!next) return; // 整条线做完了 / 后面全是「不想做」：没什么可标的
  const row = qlStepEl(next);
  if (!row) return;  // 被自动隐藏或这条线没显示出来
  const box = $('#ql-list');
  if (box) {
    const rb = row.getBoundingClientRect();
    const bb = box.getBoundingClientRect();
    if (rb.top < bb.top || rb.bottom > bb.bottom) {
      box.scrollTop += rb.top - bb.top - Math.max(0, (bb.height - rb.height) / 3);
    }
  }
  row.classList.add('flash');
  setTimeout(() => row.classList.remove('flash'), 1400);
}

/** 某一环在列表里的 DOM（查不到 = 被自动隐藏 / 收起 / 这条线没显示） */
function qlStepEl(step) {
  if (!step) return null;
  const id = String(step.id == null ? '' : step.id);
  if (!id) return null;
  const box = $('#ql-list');
  if (!box) return null;
  return box.querySelector(`.ql-step[data-task="${id}"]`);
}

/**
 * 任务线里的「勾选」= 把这个任务加进左边任务栏（`quest.checked`）。
 *
 * 和「已完成」是**两套独立状态**，别再混：
 *   - 勾选：我还在做它 —— 地图上画出它的地点、任务栏里有它、OCR 需求清单会算它；
 *   - 完成：这一环已经做完 —— 只记进度。
 * 写入口统一走 setQuestChecked，这里补上刷新 / 存盘 / 自动推断（勾上就说明前面几环做完了）。
 * @returns {boolean} 值有没有真的变
 */
function qlSetTaskChecked(taskId, on) {
  if (!setQuestChecked(taskId, on)) return false;
  refreshQuests();
  saveQuestCfg(true).catch(() => {});
  qlScheduleSync();
  return true;
}

/**
 * 把一个任务标成已完成时，把它的**前置**一起标掉（传递闭包，见 `prereqClosure`）。
 *
 * 两条线索都要走，缺一条就会漏：
 *  1. **顺序线**（stepsBefore）：系列任务（化学品 - 1/2/3/4、同事 - 1/2/3）之间
 *     在数据里常常没有 requires 连线，靠序号串起来的那条线才是唯一线索；
 *  2. **requires 闭包**（requiresClosure）：跨线的硬前置（收藏家有 5 个前置、
 *     分布在不同商人）不在同一条线上，按线推不到，只能顺着 requires 往上爬。
 *
 * **必须一路爬到不动点**（历史 bug）：以前每标一环都用 cascade:false 停手，
 * 于是"前置的前置"会漏 —— 完成 `对空遮断` 时，`电池换新` 标上了，但 `电池换新`
 * 上游的 `横插一杠 / 半满半空 …` 整串没标。一个前置有几个后置跟它是不是前置无关：
 * 只要有一个后置做完了，它就做完了，所以这里不对后继数量做任何判断。
 *
 * 为什么必须连带：能做到第 N 环说明前面早就做完了。只勾第 N 环的话，进度条会停在
 * 「3/10」、OCR 查价浮窗还会拿前面几环的物品需求劝你留东西 —— 用户报的就是这个。
 *
 * 两个例外不动：
 *   - 手动撤销过的（questLine.skip）：用户明确说过"这一环我没做"，别替他勾回来；
 *   - 已经完成的：不用重复写盘（但**会继续往上爬**，否则它自己的前置永远补不上）。
 * 归堆组（sequential: false）由 stepsBefore 直接返回空数组 —— 组里没有先后关系，
 * 这时候只能靠 requires 闭包（没有 requires 就真的没有前置，一条都不连带）。
 * @returns {number} 连带标了几环
 */
function qlMarkPrereqs(taskId) {
  if (QUEST_LINE_DETACHED) return 0; // 剥离态：不连带前置，也不建关系图
  const lines = qlEnsureLines();
  const graph = qlEnsureGraph();
  if (!lines.length && !graph) return 0;
  const targets = prereqClosure(lines, graph, [taskId]);
  let n = 0;
  for (const id of targets) {
    // 按"环节"判定，不按单个 id：同一环可能有多份记录（别名）。
    const hit = qlStepOf(id);
    const ids = hit ? hit.ids : [id];
    if (ids.some((x) => questLine.done.has(x))) continue;
    // 以前这里还有一条"手动撤销过就跳过"（skip 黑名单）。用户 2026-11-13 指出不对：
    // "出于好奇点完成，前置化学品-4 不起效果……完成一个后置就应该算成功"。
    // 道理上也是：点了后续的「完成」，前置按定义必然已经做完；skip 只该拦"自动推断"，
    // 不该拦用户明确点下的完成动作（qlSetTaskDone 会顺手把 skip 清掉）。
    if (questLine.failed.has(id) || questLine.ignored.has(id)) continue;
    if (qlSetTaskDone(id, true, { silent: true, cascade: false })) n++;
  }
  return n;
}

/**
 * 取消某一环的「已完成」时，把**后面**那些环一起取消（`qlMarkPrereqs` 的镜像）。
 *
 * 用户原话（2026-11-11）："如果任务线前面的任务取消了已完成，那么后面的一并取消已完成"。
 * 道理和前置连带是同一个：做不到第 2 环，第 3~6 环按定义也不可能做完。
 * 只改第 2 环的话，进度条还停在「5/6」、整条线还被算成快做完了，前后矛盾。
 *
 * 后面那些环怎么找：`qlDownstreamIds()` —— 同一条顺序线上排在后面的环节
 * **+ requires 图的后继闭包**（跨线的硬前置，比如某条线的前置挂在另一条线的任务上）。
 * 和「不想做」的连带用的是同一个函数，两个动作的波及范围必须一致，否则用户会看到
 * "标不想做会连带 6 个、取消已完成只连带 4 个"这种莫名其妙的差别。
 *
 * 连带取消的环**一律写进 skip 黑名单**：不写的话，qlSyncFromActive 下一次推断
 * （"任务栏里第一个还在做的环节之前都算做完"）会立刻把它们又勾回来 ——
 * 用户会看到刚点掉的勾自己长回来。代价是：之后手动完成更后面的一环时，
 * 这些被连带取消的环不会被前置连带重新勾上（得自己再点一次），
 * 和"手动取消过的那一环"待遇一致。
 * 归堆组（sequential: false）没有先后关系，`stepsAfter` 返回空，只走 requires 闭包。
 * @returns {number} 连带取消了几环
 */
function qlUnmarkDownstream(taskId) {
  if (QUEST_LINE_DETACHED) return 0; // 剥离态：不连带取消后续环节
  let n = 0;
  for (const id of qlDownstreamIds(taskId)) {
    const hit = qlStepOf(id);
    const ids = hit ? hit.ids : [id];
    if (!ids.some((x) => questLine.done.has(x))) continue;
    // 按"环节"整环处理：别名 id 一起摘，一起进黑名单（同一任务在 dump 里可能有多份记录）
    for (const x of ids) { questLine.done.delete(x); questLine.skip.add(x); }
    n++;
  }
  return n;
}

function renderQuestLines() {
  const box = $('#ql-list');
  if (!box) return;
  const lines = qlEnsureLines();
  const countEl = $('#ql-count');
  const keepScroll = box.scrollTop;
  if (!lines.length) {
    box.innerHTML = '<div class="ql-empty">任务数据还没加载出来，稍等一下或重新打开程序试试。</div>';
    if (countEl) countEl.textContent = '';
    return;
  }

  const activeIds = quest.checked;
  // 列表内容没变就别重建：切到「列表 / 连线图」时以前每次都把 75 条线、500+ 行 DOM
  // 全部重新生成（实测 19ms），其实只是切显隐。签名带上所有会影响行内容的集合，
  // 集合内容变了（不只数量）也会重画；「截图添任务」走的是 refreshQuests() 全量路径，
  // 不经过这里，不受影响。
  const sig = [
    questLine.query, questLine.showSingle ? 1 : 0, questLine.autoHide ? 1 : 0,
    [...questLine.done].sort().join(','), [...activeIds].sort().join(','),
    [...questLine.expanded].sort().join(','), [...questLine.ignored].sort().join(','), [...questLine.failed].sort().join(','),
  ].join('#');
  if (questLine.listSig === sig && box.childElementCount) return;
  questLine.listSig = sig;
  let shownLines = 0;
  let doneLines = 0;    // 整条线做完、被自动收起来的
  let html = '';
  for (const line of lines) {
    if (!questLine.showSingle && line.tasks.length < 2) continue;
    if (!lineMatchesQuery(line, questLine.query)) continue;
    const prog = lineProgress(line, questLine.done);
    const allDone = prog.total > 0 && prog.done === prog.total;
    if (allDone && questLine.autoHide) {
      // 自动隐藏已完成：整条线都做完了就不再占着列表（底部有一行汇总，点一下能看回来）
      doneLines++;
      continue;
    }
    shownLines++;
    const pct = prog.total ? Math.round((prog.done / prog.total) * 100) : 0;
    const expanded = questLine.expanded.has(line.id) || allDone;
    // 顺序链才标序号：按前缀归堆的组（猎人之路 ×15）彼此没有先后关系，标 1/2/3 会误导
    const numbered = line.sequential !== false;

    const rows = [];
    // 这条线"下一个该做"的环节：点完一环之后要自动标出来的就是它（用户要求）。
    // 归堆组返回 null（彼此没有先后关系，标"下一个"是凭空造顺序）。
    const nextStep = nextStepOf(line, questLine.done, qlInactiveIds());
    line.tasks.forEach((t, i) => {
      const ids = t.ids && t.ids.length ? t.ids : [String(t.id)];
      const done = ids.some((id) => questLine.done.has(id));
      const active = ids.some((id) => activeIds.has(id));
      const checked = ids.some((id) => quest.checked.has(id));
      // 「不想做」：这一环已经放弃了（`qlSetTaskIgnored` 写的那个集合）。
      // 和 done 完全独立 —— 放弃不等于做完，做完也不等于放弃，两个标记可以同时不存在，
      // 但不会同时存在（标放弃时会顺手取消勾选，标完成时不动 ignored）。
      const ignored = ids.some((id) => questLine.ignored.has(id));
      const failed = ids.some(id => questLine.failed.has(id));
      const isNext = nextStep === t;
      if (done && questLine.autoHide && !(questLine.justDone && ids.some((id) => questLine.justDone.has(id)))) return;
      const tags = [
        isNext ? '<span class="ql-tag next">下一个</span>' : '',
        active ? '<span class="ql-tag now">进行中</span>' : '',
        done ? '<span class="ql-tag done">已完成</span>' : '',
        ignored ? '<span class="ql-tag ignored">不想做</span>' : '',
        failed ? '<span class="ql-tag ignored">失败</span>' : '',
        t.level ? `<span class="ql-tag lv">Lv${t.level}</span>` : '',
      ].filter(Boolean).join('');
      rows.push(`<div class="ql-step${done ? ' done' : ''}${active ? ' active' : ''}${isNext ? ' next' : ''}${ignored ? ' ignored' : ''}" data-task="${escapeHtml(t.id)}"${isNext ? ' data-next="1"' : ''} title="点这一行 = 在左边任务栏里定位它">
        <label class="ql-check" title="勾选 = 把这个任务加进左边任务栏（地图上会画出它的地点）。「完成」是右下角那颗按钮，两回事">
          <input type="checkbox" data-check="${escapeHtml(t.id)}"${checked ? ' checked' : ''} />
          <span>${numbered ? i + 1 : '·'}</span>
        </label>
        <span class="ql-step-body">
          <span class="ql-step-name" title="${escapeHtml(t.name)}">${escapeHtml(t.name)}${t.stepHint ? `<i class="ql-step-hint">${escapeHtml(t.stepHint)}</i>` : ''}</span>
          <span class="ql-step-tags">${tags}</span>
        </span>
        <span class="ql-step-actions">
          <button type="button" class="quest-ignore-btn${ignored ? ' on' : ''}" data-toggle-ignore="${escapeHtml(t.id)}" title="${ignored ? '撤销「不想做」：这一环回到列表里（勾选不会自动加回来）' : '不想做：放弃这一环，连带取消勾选并从任务列表里去掉（筛选里打开「不想做」能看回来）'}">${ignored ? '撤销' : '不想做'}</button>
          <button type="button" class="ql-done-btn${done ? ' on' : ''}" data-toggle-done="${escapeHtml(t.id)}" title="${done ? '取消「已完成」（这一环回到未完成）' : '手动把这一环记成已完成'}">${done ? '取消' : '完成'}</button>
        </span>
      </div>`);
    });

    const emptyRow = rows.length
      ? ''
      : `<div class="ql-step-empty">${prog.total && prog.done === prog.total
        ? '这条线已经全部完成（取消上面的「自动隐藏已完成」就能看到全部环节）'
        : '这条线暂时没有可显示的环节'}</div>`;

    const pending = line.tasks.length - prog.done;
    html += `<div class="ql-line${expanded ? '' : ' collapsed'}${allDone ? ' done' : ''}" data-line="${escapeHtml(line.id)}">
      <div class="ql-line-head"${numbered ? '' : ' title="这些任务之间没有前置关系，只是按名字归在一起（不会按顺序自动推断已完成）"'}>
        <span class="ql-caret">${expanded ? '▼' : '▶'}</span>
        <span class="ql-name">${escapeHtml(line.name)}${line.series ? `<span class="ql-x">×${line.tasks.length}</span>` : ''}${numbered ? '' : '<span class="ql-x">分组</span>'}</span>
        <span class="ql-trader">${escapeHtml(line.traderName || '其他')}</span>
        <span class="ql-bar"><i style="width:${pct}%"></i></span>
        <span class="ql-num"><b>${prog.done}</b>/${prog.total}</span>
        <button type="button" class="ql-done-btn ql-line-done${allDone ? ' on' : ''}" data-toggle-line="${escapeHtml(line.id)}" title="${allDone ? '取消整条线的「已完成」' : `把这条线剩下的 ${pending} 环全部记成已完成`}">${allDone ? '取消' : '全部完成'}</button>
      </div>
      <div class="ql-steps">${rows.join('')}${emptyRow}</div>
    </div>`;
  }

  // 底部汇总：被自动收起来的线，给一句话说清楚它们去哪了
  if (doneLines) {
    html += `<div class="ql-hidden-note">还有 <b>${doneLines}</b> 条已完成的线被收起来了。
      <button type="button" class="ql-chip" id="ql-showdone">看已完成的</button></div>`;
  }

  box.innerHTML = html || '<div class="ql-empty">没有匹配的任务线：换个关键词，或者勾上「单步任务」。</div>';
  box.scrollTop = keepScroll;
  if (countEl) countEl.textContent = `${shownLines} 条 · 已完成 ${questLine.done.size}`;

  // 展开/收起：只改 class，不重画（重画会把滚动位置和刚点的动画一起丢掉）
  for (const head of box.querySelectorAll('.ql-line-head')) {
    head.addEventListener('click', (e) => {
      if (e.target.closest('.ql-done-btn')) return;
      const el = head.closest('.ql-line');
      const id = el.getAttribute('data-line');
      const collapsed = el.classList.toggle('collapsed');
      if (collapsed) questLine.expanded.delete(id);
      else questLine.expanded.add(id);
      head.querySelector('.ql-caret').textContent = collapsed ? '▶' : '▼';
      saveQuestCfg();
    });
  }
  // 勾选框 = 把这个任务加进左边任务栏（quest.checked）；「完成」是右下角那颗按钮，两套状态
  for (const cb of box.querySelectorAll('input[data-check]')) {
    cb.addEventListener('change', () => {
      const id = cb.getAttribute('data-check');
      if (!qlSetTaskChecked(id, cb.checked)) return;
      qlRender();
    });
  }
  // 每环右下角那颗小的「不想做 / 撤销」（用户要求："任务线'完成'左侧加一个小的'不想做'"）。
  // 走的是和任务行明细左下角那颗**同一个入口** `qlSetTaskIgnored`：
  // 顺手取消勾选（地图上不再画它的地点）+ 把这条线后面的环节一起标成放弃（那才是"放弃"的意思）。
  // 撤销只是把 ignored 摘掉，**不会**把勾选加回来 —— 当初是用户自己勾的，得他自己再勾一次。
  for (const btn of box.querySelectorAll('.ql-step .quest-ignore-btn')) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation(); // 别让整行的"定位到任务栏"跟着触发
      const id = btn.getAttribute('data-toggle-ignore');
      const want = !qlIsIgnored(id);
      if (!qlSetTaskIgnored(id, want)) return;
      // qlSetTaskIgnored 内部只刷了左边任务栏；这边这一环的「不想做」标签/按钮文案也得跟着变
      qlRender();
      if (want) flashQuestStat('已移至「不想做」');
    });
  }
  // 每环右侧的「完成 / 撤销」按钮（比勾选框好点，手不用瞄准那个小方块）
  for (const btn of box.querySelectorAll('.ql-step .ql-done-btn')) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-toggle-done');
      const want = !qlIsDone(id);
      const at = centerOf(btn); // 重画之前取，不然这颗按钮已经被换掉了
      // 点「完成」= 这一环过去了，下一环得让人看得见：先把这条线展开。
      // 收起状态下"标下一个"等于标了个看不见的东西。
      if (want) {
        const hit = qlStepOf(id);
        if (hit && hit.line && !questLine.expanded.has(hit.line.id)) {
          questLine.expanded.add(hit.line.id);
          saveQuestCfg();
        }
      }
      // 前置连带在 qlSetTaskDone 里统一做，这里不用再手动调
      // advance：做完这一环，任务栏勾选自动挪到下一环（用户要求的那一下）
      if (qlSetTaskDone(id, want, { at, advance: true }) && want) qlRevealNext(id);
    });
  }
  // 点某一环 = 在左边任务栏里定位它（窗口不关，右边留着看进度，左边跳过去看任务详情）。
  // 勾选框和「完成」按钮自己拦了冒泡/单独处理，这里再兜一层，别让勾进度顺带把列表滚走。
  for (const step of box.querySelectorAll('.ql-step')) {
    step.addEventListener('click', (e) => {
      if (e.target.closest('.ql-check, .ql-done-btn')) return;
      const id = step.getAttribute('data-task');
      if (id) focusQuest(id, { fromLine: true });
    });
  }
  // 整条线的「全部完成 / 撤销」：一次改十几环，最后在按钮那儿放一朵大的
  for (const btn of box.querySelectorAll('.ql-line-done')) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const line = lines.find((l) => String(l.id) === btn.getAttribute('data-toggle-line'));
      if (!line) return;
      // 坐标必须在 qlRender 之前取：重画会把这颗按钮换掉，之后再量就是一堆 0
      const at = centerOf(btn);
      const allDone = lineProgress(line, questLine.done).done === line.tasks.length;
      for (const t of line.tasks) qlSetTaskDone(t.id, !allDone, { silent: true });
      // 整条线做完 = 任务栏里不该再留着它的任何一环（和单环「完成」同一个道理：
      // 做完的任务还勾着，地图会一直画着它已经做完的地点）。撤销不往回勾。
      if (!allDone) {
        for (const t of line.tasks) {
          for (const id of (t.ids && t.ids.length ? t.ids : [t.id])) setQuestChecked(id, false);
        }
      }
      saveQuestCfg(true).catch(() => {});
      refreshQuests();
      qlRender();
      if (!allDone && at) burstFireworks(at.x, at.y, { count: 64, power: 8.4 });
    });
  }
  // 底部汇总里的「看已完成的」
  const showDone = box.querySelector('#ql-showdone');
  if (showDone) showDone.addEventListener('click', () => {
    questLine.autoHide = false;
    qlSyncHideDoneBtn();
    saveQuestCfg();
    qlRender();
  });
}

/** 「隐藏已完成」按钮的亮灭：亮 = 正在隐藏（默认开，和以前勾选框的默认值一致）。
 *  标签保持「隐藏已完成」不变，跟旁边那几个 chip 一个套路（亮着 = 这个筛选在生效）。 */
function qlSyncHideDoneBtn() {
  const on = questLine.autoHide !== false;
  const qgBtn = $('#qg-hidedone');
  if (qgBtn) qgBtn.classList.toggle('active', on);
  const btn = $('#ql-hidedone');
  if (!btn) return;
  btn.classList.toggle('active', on);
  btn.title = on
    ? '正在隐藏：做完的环节从列表里收起来、从连线图里摘掉。点一下全部显示回来'
    : '现在全都显示（已完成的环节也在）。点一下把已完成的收起来';
}

/** 建一次关系图（任务库加载后；失败就当没有，不影响列表模式） */
function qlEnsureGraph() {
  if (questLine.graph) return questLine.graph;
  if (!quest.dump) return null;
  questLine.graph = buildQuestGraph(quest.dump.tasks || [], quest.tradersById, state.cfg?.communityNames !== false);
  return questLine.graph;
}

/** 两种视图共用的重绘入口（开关状态变了就调它，别直接调某一个） */
/**
 * 稍后重画任务线弹窗（合并高频调用）。
 *
 * 任务线里的「进行中 / 已完成 / 不想做失败」全是按 quest.checked / questLine.done /
 * questLine.ignored 现算的 —— 任何一处改了这几套集合，弹窗开着就必须重画一次，
 * 否则界面上毫无变化（用户 2026-11-15 连着报了两处：点「清空」、点「不想做」）。
 * 用定时器合并：批量勾选 500 个任务也只会重画一次。
 */
let qlRepaintTimer = null;
function qlRepaintSoon() {
  if (qlRepaintTimer) return;
  qlRepaintTimer = setTimeout(() => {
    qlRepaintTimer = null;
    refreshQuestRequirementPanels();
    const dlg = document.getElementById('questline-dialog');
    if (dlg && dlg.open) qlRender();
  }, 60);
}

function qlRender() {
  if (QUEST_LINE_DETACHED) return; // 剥离态：窗口打不开，也就没有可重绘的东西
  if (questLine.view === 'list') renderQuestLines();
  else renderQuestGraph();
}

const QG_MIN_ZOOM = 0.3;
const QG_MAX_ZOOM = 2;

/** 连线图：边用 SVG 铺在底层，节点是绝对定位的 div（省略号交给 CSS） */
function renderQuestGraph() {
  const space = $('#qg-space');
  const canvas = $('#qg-canvas');
  const bar = $('#qg-bar');
  const countEl = $('#ql-count');
  if (!space || !canvas || !bar) return;
  // 作废上一版布局：下面任何一个提前 return（空态）都不能让 qgApplyZoom / qgApplyFocus
  // 拿着过期布局去改 DOM
  questLine.qg = null;
  const g = qlEnsureGraph();
  if (!g) {
    canvas.innerHTML = '<div class="ql-empty">任务数据还没加载出来，稍等一下或重新打开程序试试。</div>';
    return;
  }
  // 默认只画"任务栏里还在的任务 + 它们的前置/后继"：全部 257 个有连线的任务一次铺开是个毛线球
  const seeds = questLine.scopeAll ? [] : [...quest.checked];
  const picked = graphIdsFor(g, questLine.query, seeds);
  // 「隐藏已完成」在连线图里也要管用（以前只对列表生效，勾选框怎么点图都不变，看着像坏了）。
  // 摘掉已完成的节点，剩下的节点和它们之间的箭头重新布局。
  const hideDone = questLine.autoHide !== false;
  const freshDone = questLine.justDone;
  const ids = hideDone
    ? new Set([...picked.ids].filter((id) => !questLine.done.has(id) || (freshDone && freshDone.has(id))))
    : picked.ids;
  const hit = picked.focus;
  // 用户 2026-11-13："逐光而行这种，是aaa-xxx，没勾选看全部，也没选中还是会出现" ——
  // 没勾任务、没搜索、也没点「看全部」时，不该把 257 个有连线的任务全铺出来（那本来是个毛线球）。
  // 空态里保留工具条并写明「看全部」在哪，否则用户会以为连线图坏了。
  if (!questLine.scopeAll && !questLine.query && quest.checked.size === 0) {
    canvas.innerHTML = '<div class="ql-empty">任务栏里还没有勾选任务。<br />'
      + '勾上任务后这里会画出它的前置关系；也可以点下面「看全部」浏览所有连线任务。</div>';
    space.style.width = '';
    space.style.height = '';
    // 上一版布局可能把 canvas 写成 0px 宽（空图 width=0），不清掉的话提示文字会一字一排
    canvas.style.width = '100%';
    canvas.style.height = '';
    canvas.style.transform = '';
    questLine.qg = { L: { nodes: [], edges: [], width: 0, height: 0, cols: 0 }, ids: new Set(), hit: new Set(), iso: new Set(), z: 1 };
    qgRenderBar();
    if (countEl) countEl.textContent = '0 个任务';
    return;
  }
  if (picked.ids.size && !ids.size) {
    // 全被隐藏了：说清楚是被「隐藏已完成」收走的，别让人以为任务库空了
    canvas.innerHTML = '<div class="ql-empty">这些任务都标成「已完成」了，所以被「隐藏已完成」收起来了。<br />'
      + '点顶上那颗「隐藏已完成」关掉，就能看回来。</div>';
    space.style.width = '';
    space.style.height = '';
    canvas.style.width = '100%';
    canvas.style.height = '';
    canvas.style.transform = '';
    bar.innerHTML = '';
    if (countEl) countEl.textContent = '';
    return;
  }
  // 「单步任务」：图上一条边都没有的孤立任务（没前置也没后继）。用户报过
  // "单步任务，在连线图下不起效果" —— 这颗开关以前只接了列表视图，连线图里点了完全没反应。
  // 2026-11-12 起连线图里**总是**画（排在主图下方），这颗开关只在列表视图用；
  // 搜索时**不补**：搜索是精确定位，把 246 个散点挤进来只会把搜索结果推远。
  // 另外：属于**多环节任务线**的孤立节点不进单步区（用户："为什么猎人之路 - 流浪汉没有任务线？"），
  // 「猎人之路 - 流浪汉」在数据里没有 requires，图上是孤立点，但它明明是「猎人之路」这条 16 环线的一环。
  const lineMember = new Set();
  const lineIdOf = new Map();          // 任务 -> 所属线 id（判断"这条线在不在图上"）
  for (const ln of qlEnsureLines()) {
    const steps = ln.tasks || [];
    if (steps.length < 2) continue;      // 只有一环的"线"不算，那种就是单步任务
    for (const t of steps) {
      for (const id of (t.ids && t.ids.length ? t.ids : [t.id]).map(String)) {
        lineMember.add(id);
        if (!lineIdOf.has(id)) lineIdOf.set(id, ln.id);
      }
    }
  }
  const isoAll = isolatedIds(g, new Set(g.byId.keys()));
  const isoExtra = questLine.query ? new Set()
    : new Set([...isoAll]
      .filter((id) => !lineMember.has(id))
      .filter((id) => (questLine.showSingle || questLine.scopeAll || quest.checked.has(id))
        && !(hideDone && questLine.done.has(id))));
  // 那些"在线上但图上孤立"的节点要留在主图里，不能漏画 —— 但**只限这条线本身已经在图上**。
  // 用户 2026-11-13："逐光而行这种，是aaa-xxx，没勾选看全部，也没选中还是会出现"：
  // 以前只要节点属于某条线就无条件塞进来，于是整条线一条边都没有的系列（苏共之辉 / 新起点 /
  // 神秘货物 / 挖矿…）也一直挂在默认视图里，明明没勾、没搜、也没选中。
  const lineOnCanvas = new Set();
  for (const ln of qlEnsureLines()) {
    for (const t of ln.tasks || []) {
      const idsOfStep = (t.ids && t.ids.length ? t.ids : [t.id]).map(String);
      if (idsOfStep.some((id) => ids.has(id))) { lineOnCanvas.add(ln.id); break; }
    }
  }
  const lineOnly = questLine.query ? new Set()
    : new Set([...isoAll].filter((id) => lineMember.has(id) && lineOnCanvas.has(lineIdOf.get(id))));
  const qlines = qlEnsureLines();
  const drawIds = new Set([...ids, ...isoExtra, ...lineOnly]);
  // 同一任务在 dump 里可能有多份记录（「纺织业 - 1」有两条 id，各自带一条 -2），
  // 图上是**两条平行链**，于是画面上出现两个「纺织业 - 1」。buildQuestLines 早就把它们
  // 并成一个环节（`t.ids`），但 drawIds 用的是原始 id。
  // 这里每个环节只留一个代表，其余 id 作为**别名**交给布局：边重定向到代表节点、重复边去重。
  // （用户 2026-11-13："咋有俩纺织业"）
  const alias = new Map();
  for (const ln of qlines) {
    for (const t of ln.tasks || []) {
      const stepIds = (t.ids && t.ids.length ? t.ids : [t.id]).map(String);
      if (stepIds.length < 2) continue;
      const keep = stepIds.find((id) => drawIds.has(id));
      if (!keep) continue;
      for (const id of stepIds) if (id !== keep && drawIds.has(id)) alias.set(id, keep);
    }
  }
  if (alias.size) {
    for (const id of alias.keys()) { drawIds.delete(id); isoExtra.delete(id); }
  }
  if (!drawIds.size) {
    canvas.innerHTML = '<div class="ql-empty">没有匹配的任务。<br />搜一个任务名试试 —— 会把它的前置和后继一起带出来。</div>';
    space.style.width = '';
    space.style.height = '';
    bar.innerHTML = '';
    if (countEl) countEl.textContent = '';
    return;
  }

  const lineIdList = qlEnsureLines().map((ln) => (ln.tasks || []).flatMap(
    (st) => (st.ids && st.ids.length ? st.ids : [st.id]).map(String),
  )).filter((a) => a.length);
  const L = layoutQuestGraph(g, drawIds, { isolated: isoExtra, lines: lineIdList, pinned: quest.checked, alias, orphan: lineOnly });
  // 记下这一版布局：之后缩放 / 点节点高亮都只改 style 和 class，不再整张重画。
  // 用户报过"展开和缩小任务会导致卡顿"—— 以前滚轮每滚一格、每点一下节点都会
  // canvas.innerHTML 重建 300~800 个节点 + 200 多条 SVG 路径、再重新绑一堆监听，
  // 实测（单步任务打开时）一次 16~17ms，连续滚轮直接掉帧。
  questLine.qg = { L, ids: drawIds, hit, iso: isoExtra, z: 1 };
  qgPaint();
  qgApplyZoom();
  qgRenderBar();
}

/** 单步任务那一块延迟插入的令牌：每次重画 +1，上一批的 rAF 自动作废（防止塞进新画布） */
let qgIsoToken = 0;
/** 已经真正插进 DOM 的那一批（rAF 和兜底定时器都会来抢，谁先到谁插，另一个空转） */
let qgIsoDone = 0;

/** 整张重画（节点 + 箭头 + 计数）。只在"要画的节点集合真的变了"时调用 */
/** 整张重画（节点 + 箭头 + 计数）。只在"要画的节点集合真的变了"时调用 */
function qgPaint() {
  const canvas = $('#qg-canvas');
  const countEl = $('#ql-count');
  const q = questLine.qg;
  if (!canvas || !q) return;
  // 这个函数里没有 `g`（图只在 qlRender 里建）—— 互斥任务要显示对方名字，
  // 得自己拿一次。之前这里直接写 `g.byId` 抛 ReferenceError，
  // 整个绘制中断，**一个节点都画不出来**（用户 2026-11-13："任务线里面一个任务都没了"）。
  const g = qlEnsureGraph();
  const L = q.L;
  const paths = [];
  for (const e of L.edges) {
    const bothDone = questLine.done.has(e.from) && questLine.done.has(e.to);
    // data-from / data-to：高亮要能就地改 class。以前是靠重画整张图来体现高亮，
    // 点一下节点就 16ms，连续操作直接卡。
    paths.push(`<path class="qg-edge${bothDone ? ' done' : ''}" data-from="${escapeHtml(e.from)}" data-to="${escapeHtml(e.to)}" d="${edgePath(e, L.nodes)}" />`);
  }
  const nodes = [];
  const isoNodes = [];   // 单步任务那一块，下一帧再插（见函数末尾的 rAF）
  const focusId = questLine.focus;

  // ---------------------------------------------------------------- 线的公共前缀
  // 用户 2026-11-12："如果是 aaa-bbb，把 aaa 放在整个线前面吧"，随后澄清
  // **"大字放在任务线前面，不是任务线第一个"** —— 不是塞进第一个框，而是在整条线
  // 左外侧立一块标题（惩罚者 1/2/3/4 左边一个「惩罚者」），所有框里只写后缀。
  // 布局那边给左边留了 TITLE_W 一列（见 quest-graph.js），这里把标题画进去。
  // 一次遍历把「任务 -> 所在线」建出来，避免每颗节点都去 qlStepOf 里线性扫。
  const lineOfTask = new Map();   // 任务 id -> 线
  for (const ln of qlEnsureLines()) {
    for (const t of ln.tasks || []) {
      const ids = (t.ids && t.ids.length ? t.ids : [t.id]).map(String);
      for (const id of ids) if (!lineOfTask.has(id)) lineOfTask.set(id, ln);
    }
  }
  /** 这条线所有环节共有的前缀（「湿活 - 1」「湿活 - 2」→「湿活」）；不统一就返回空串 */
  const linePrefix = (ln) => {
    // 缓存键用 `__prefix2`：旧版本算过 `__prefix = ''` 的线还留在内存里，
    // 换个键名让新加的"用线名兜底"逻辑一定生效（不然得重启两次才看得出差别）。
    if (ln.__prefix2 !== undefined) return ln.__prefix2;
    let p = null;
    for (const t of ln.tasks || []) {
      const m = /^(.*?)\s*[-－—:：]\s*(.+)$/.exec(t.name || '');
      const h = m ? m[1].trim() : '';
      if (!h) { p = ''; break; }          // 有一环没前缀 -> 整条线都不省
      if (p === null) p = h;
      else if (p !== h) { p = ''; break; }
    }
    // 环节标题不统一（典型：「猎人之路 - 支配者」+「生存者之路 - 冷血 / 雕鸮」），
    // 退而求其次用**线的名字**的前半段当标题 —— 总比整行光秃秃没标题强。
    // 但线名本身没有横杠的（「暗中破坏」这种独立任务）就别硬造标题了，
    // 否则标题和框里的名字一模一样，纯属占地方。
    if (!p && ln.name) {
      const m = /^(.*?)\s*[-－—:：]\s*(.+)$/.exec(ln.name);
      if (m) p = m[1].trim();
    }
    ln.__prefix2 = p || '';
    return ln.__prefix2;
  };
  /** 横排块（rest:前缀）里的节点：它们不属于"线上那条链"，标题要单独给整块立 */
  const isRestNode = (n) => typeof n.group === 'string' && n.group.startsWith('rest:');
  // 每条线最左边那颗（同列取最上面那颗）：标题就贴在它左边
  const lineLeftMost = new Map();   // 线 -> 节点
  for (const n of L.nodes) {
    if (n.single) continue;          // 单步任务不接线，没有"线标题"可言
    if (isRestNode(n)) continue;     // 横排块有自己的标题，别把线的标题锚到它身上
    const ln = lineOfTask.get(n.id);
    if (!ln) continue;
    const cur = lineLeftMost.get(ln);
    if (!cur || n.x < cur.x || (n.x === cur.x && n.y < cur.y)) lineLeftMost.set(ln, n);
  }

  // 标题能不能真的放下去？只有左边**真空着**才行。
  // 反例（用户 2026-11-13："生存者之路-战地军医有bug"）：那条线只有 2 个环节
  // （战地军医 / 瘾君子），但它俩排在第 8 列 —— 左边紧挨着的是**别的线的任务**（雕鸮）。
  // 标题硬贴上去就盖住别人的框。实测 28 条带标题的线里 **11 条**会压到别的节点。
  // 放不下就不立标题，这条线退回"框内两行"（系列小字 + 名字大字），绝不重叠。
  const titleNode = new Map();   // 线 -> 标题锚点（能放下才有）
  // 图上这条线画出来几颗？只有 1 颗的线（"aaa - bbb" 孤零零一个任务）不立标题 ——
  // 用户 2026-11-13："虽然存在 aaa-xxx，但是前后只有它单个任务的话，aaa 就不提前"。
  // 一个任务谈不上"一条线"，抽个标题出去反而让它看起来像有前后环节。
  // 注意**横排块（rest:xxx）不算进线里**：枪匠 13 个交枪任务内部没有箭头，除了
  // HK MP5 有外部边留在线上，其余 12 个被排到下方横排。以前把 rest 也算进 drawnPerLine，
  // 于是"枪匠"标题被贴到 HK MP5 左边，下面整整一块反而没名字（用户 2026-11-13 报的）。
  const drawnPerLine = new Map();
  for (const n of L.nodes) {
    if (n.single || isRestNode(n)) continue;
    const ln = lineOfTask.get(n.id);
    if (ln) drawnPerLine.set(ln, (drawnPerLine.get(ln) || 0) + 1);
  }
  for (const [ln, node] of lineLeftMost) {
    if ((drawnPerLine.get(ln) || 0) < 3) continue;
    if (!linePrefix(ln)) continue;
    const lx = node.x - TITLE_W;
    if (lx < 0) continue;
    // 严格判定：标题占 [lx, lx+TITLE_W)，跟任何节点相交就不立。
    // 以前这里有个 `-10` 的容忍（因为 TITLE_W 比列距大 10px），结果「货运延误」
    // 正好卡在那 10px 里被挡住 —— 现在 TITLE_W 已降到 180 < 列距 190，不用容忍了。
    const clash = L.nodes.some((o) => o.id !== node.id
      && o.x < lx + TITLE_W && o.x + NODE_W > lx
      && o.y < node.y + NODE_H && o.y + NODE_H > node.y);
    if (!clash) titleNode.set(ln, node);
  }

  for (const n of L.nodes) {
    const done = questLine.done.has(n.id);
    const active = quest.checked.has(n.id);
    // 用户 2026-11-15："如果是不想做，任务线内的任务上画类似于「已完成」的线，但是是红色的"
    const ignored = questLine.ignored.has(n.id);
    const cls = ['qg-node'];
    if (done) cls.push('done');
    if (ignored) cls.push('ignored');
    if (active) cls.push('active');
    if (q.hit.has(n.id)) cls.push('hit');
    if (n.single) cls.push('single');
    // 单步那块是下一帧才插的，插完不会再扫一遍高亮 —— 选中态直接烘进 class
    if (n.single && focusId === n.id) cls.push('focus');
    const title = [n.name, n.traderName, n.level ? `Lv${n.level}` : '', n.single ? '单步任务（没有前置/后继）' : '',
      done ? '已完成' : '', active ? '任务栏里还在' : '', ignored ? '不想做' : questLine.failed.has(n.id) ? '失败' : '']
      .filter(Boolean).join(' · ');
    // 名字拆两栏：「湿活-3」「疗养之旅 - 6」「塔科夫神射手 - 5」这类"标题 - 后缀"的。
    // 2026-11-12："如果是 aaa-bbb，把 aaa 放在整个线前面吧" + "大字放在任务线前面，
    // 不是任务线第一个" —— 系列名统一抽到**线左侧的标题**上（见下面的 lineTitles），
    // 框里**一律只写后缀**，包括第一个框。前缀算不出来的线（各环节标题不统一）
    // 才退回"框内两行"的老样子。
    const m2 = /^(.*?)\s*[-－—:：]\s*(.+)$/.exec(n.name);
    const tail = m2 ? m2[2].trim() : '';
    const head = m2 ? m2[1].trim() : '';
    const isNum = /^\d+$/.test(tail);
    const ln = lineOfTask.get(n.id) || null;
    // 只有**真的立起了标题**的线，框里才只写后缀；标题放不下的线（见 titleNode）
    // 继续用"框内两行"，不然系列名就彻底丢了。
    const hasTitle = Boolean(ln) && titleNode.has(ln);
    // 图上只有一颗的线（"aaa - bbb" 孤零零一个任务）：前缀不提前，**也不拆成小字+大字**，
    // 整串用正常字号显示、放不下就折行（用户 2026-11-13："aaa 就不提前，并且字体正常"）。
    const onlyOne = Boolean(ln) && (drawnPerLine.get(ln) || 0) < 3;
    let nameHtml;
    if (head && tail && onlyOne) {
      nameHtml = `<span class="qg-name"><b class="qg-main wrap">${escapeHtml(n.name)}</b></span>`;
    } else if (head && tail && hasTitle) {
      // 前缀已经立在线左边了，这里只留后缀；独占一行，字号能再放大一档
      nameHtml = `<span class="qg-name is-num"><b class="qg-main solo${isNum ? ' num' : ''}">${escapeHtml(tail)}</b></span>`;
    } else if (head && tail) {
      nameHtml = `<span class="qg-name${isNum ? ' is-num' : ''}"><i class="qg-series">${escapeHtml(head)}</i><b class="qg-main${isNum ? ' num' : ''}">${escapeHtml(tail)}</b></span>`;
    } else {
      nameHtml = `<span class="qg-name"><b class="qg-main wrap">${escapeHtml(n.name)}</b></span>`;
    }
    // 勾选框：**只要还没完成就显示**（用户 2026-11-12："还没完成的任务，还是把勾选框开开"）。
    // 之前还要求"前置都做完了"才给框，实际用起来是"想做哪条都得先点开前置"，
    // 干脆放开：已完成的不给框，其余全给。
    const showCheck = !done;
    const html = `<div class="${cls.join(' ')}" data-id="${escapeHtml(n.id)}"${n.group ? ` data-group="${escapeHtml(n.group)}"` : ''} style="left:${n.x}px;top:${n.y}px" title="${escapeHtml(title)}">
      ${showCheck ? `<label class="qg-check" title="勾选 = 把这个任务加进左边任务栏（地图上会画出它的地点）。「已完成」在下面选中它之后再勾，两回事">
        <input type="checkbox" data-check="${escapeHtml(n.id)}"${active ? ' checked' : ''} />
      </label>` : ''}
      ${nameHtml}
      ${n.level ? `<span class="qg-lv">${n.level}</span>` : ''}
    </div>`;
    (n.single ? isoNodes : nodes).push(html);
  }
  // 线标题：贴在每条线最左边那颗的**外侧**（左一列 TITLE_W），框里不再写系列名。
  // 同一个前缀、同一位置只立一块 —— 同系列被切成两条线时不至于叠两层字。
  // 横排块（枪匠 12 把枪、猎人之路 17 个…）也要有标题：它们内部没有箭头，被排在主图
  // 下方的一块里，按前缀分组。以前只有"线上那条线"会立标题，于是枪匠标题跑到 HK MP5
  // 旁边，下面一整块反而没名字（用户 2026-11-13："枪匠标题提前出现在了hk-mp5上面，
  // 结果下面一堆没出现"）。这里给每个 rest 块补一块标题，贴在该块最左上那颗的外侧。
  const restBest = new Map();   // 前缀 -> 该块最左上那颗
  for (const n of L.nodes) {
    if (n.single || !isRestNode(n)) continue;
    const key = n.group.slice(5);
    const cur = restBest.get(key);
    if (!cur || n.y < cur.y || (n.y === cur.y && n.x < cur.x)) restBest.set(key, n);
  }
  const titles = [];
  const titleSeen = new Set();
  for (const [ln, node] of titleNode) {
    const p = linePrefix(ln);
    if (!p) continue;
    const key = `${p}@${node.x},${node.y}`;
    if (titleSeen.has(key)) continue;
    titleSeen.add(key);
    titles.push(`<div class="qg-line-title" style="left:${node.x - TITLE_W}px;top:${node.y}px;width:${TITLE_W}px;height:${NODE_H}px;line-height:${NODE_H}px" title="${escapeHtml(p)}">${escapeHtml(p)}</div>`);
  }
  for (const [p, node] of restBest) {
    if (!p) continue;
    const lx = node.x - TITLE_W;
    if (lx < 0) continue;
    const key = `${p}@${node.x},${node.y}`;
    if (titleSeen.has(key)) continue;
    titleSeen.add(key);
    titles.push(`<div class="qg-line-title" style="left:${lx}px;top:${node.y}px;width:${TITLE_W}px;height:${NODE_H}px;line-height:${NODE_H}px" title="${escapeHtml(p)}">${escapeHtml(p)}</div>`);
  }
  canvas.innerHTML = `<svg class="qg-svg" width="${L.width}" height="${L.height}" viewBox="0 0 ${L.width} ${L.height}">${paths.join('')}</svg>${titles.join('')}${nodes.join('')}`;
  // 用户 2026-11-15：主图和最下方"单步任务长方形"之间画一条虚线，线上写「单步任务」
  if (isoNodes.length) {
    const isoTopY = Math.min(...L.nodes.filter((n) => n.single).map((n) => n.y));
    if (Number.isFinite(isoTopY)) {
      canvas.insertAdjacentHTML('beforeend',
        `<div class="qg-single-sep" style="top:${Math.round(isoTopY - 20)}px;width:${L.width}px"><span>单步任务</span></div>`);
    }
  }
  qgBindNodes();
  qgApplyFocus();

  // 单步任务那一块（真数据 246 颗）下一帧再插。一次插 500+ 颗节点会让这一下阻塞 40ms+，
  // 拆两帧每帧只做一半（用户原话："单步任务点开是卡的"，实测点击阻塞 61ms）。
  // 主图先出来、单步那块晚一帧，肉眼看不出来；事件是委托在 canvas 上的，晚插的节点照样能点。
  const token = ++qgIsoToken;
  if (isoNodes.length) {
    const insertIso = () => {
      if (token !== qgIsoToken) return;   // 这期间又重画了，这批已经过期
      if (qgIsoDone === token) return;    // 另一条路已经插过了，别插两遍
      qgIsoDone = token;
      const c = $('#qg-canvas');
      if (c) {
        c.insertAdjacentHTML('beforeend', isoNodes.join(''));
        // 高亮用的节点索引是插入前建的（不含单步任务），作废掉，下次高亮重建
        const cur = questLine.qg;
        if (cur) { cur.nodeEls = null; cur.edgeEls = null; }
      }
    };
    requestAnimationFrame(insertIso);
    // 兜底：窗口被遮住 / 最小化时 rAF 根本不跑（实测 500ms 一次都没触发），
    // 单步任务就永远不出现 —— 用户看到的是"点了「单步任务」没反应"。定时器照跑。
    setTimeout(insertIso, 50);
  }

  const doneCount = L.nodes.filter((n) => questLine.done.has(n.id)).length;
  const singlePart = q.iso.size ? ` · 单步 ${q.iso.size}` : '';
  if (countEl) countEl.textContent = `${L.nodes.length} 个任务 · ${L.edges.length} 条前置 · 已完成 ${doneCount}${singlePart}`;
}


/** 节点上的监听（点选中 / 勾选进任务栏）。只绑一次，事件委托到画布上 */
function qgBindNodes() {
  const canvas = $('#qg-canvas');
  if (!canvas || canvas.dataset.qgBound === '1') return;
  // 事件挂在 canvas 上，不给每颗节点单独绑 —— 单步任务打开时要画 556 颗节点，
  // 以前是 556×2 个监听（点选 + 勾选），光绑监听就要十几毫秒，而且**每次重画都得重绑一遍**。
  // 用户报过"单步任务点开是卡的"（实测一次点击阻塞 61ms），这是其中最大的一块。
  // canvas 本身不会被 innerHTML 换掉（换的是它的内容），所以绑定一次就够。
  canvas.dataset.qgBound = '1';

  canvas.addEventListener('click', (e) => {
    // 勾选框自己处理（改完成状态），别把它当成"选中这个节点"
    if (e.target.closest('.qg-check')) return;
    const el = e.target.closest('.qg-node');
    if (!el) return;
    e.stopPropagation();
    const id = el.getAttribute('data-id');
    const same = questLine.focus === id;
    questLine.focus = same ? null : id;
    // 只改 class + 刷工具条，不重画整张图（这是"点一下就卡"的元凶）
    qgApplyFocus();
    qgRenderBar();
    // 选中即定位：左边任务栏立刻滚到它（取消选中时不跳，免得来回晃）
    if (!same) focusQuest(id, { fromLine: true });
  });

  // 节点左侧的勾选框 = 加进任务栏（quest.checked），不是「已完成」
  canvas.addEventListener('change', (e) => {
    const box = e.target.closest('.qg-check input');
    if (!box) return;
    const id = box.getAttribute('data-check');
    if (!qlSetTaskChecked(id, box.checked)) return;
    renderQuestGraph(); // 勾选会改变"画哪些节点"（进行中 + 前后继），这个必须整张重画
  });
}

/**
 * 点中某一环 = 高亮**它这一整段关系**（用户要求："点击某个任务之后，不能只是前置后置高亮，
 * 要整条线高亮"；后来又补了一句："如果任务线有多个前置，会导致无法全部高亮"）。
 * 所以亮的是两块：
 *   ① **整条线**：buildQuestLines 切出来的那串（惩罚者 1→6、枪匠大师 1→13…），玩家心里"这条线"；
 *   ② **requires 图的上下游传递闭包**：一条线有多个前置时，切链会在分叉/汇合点断开，
 *      光按"线"亮不全 —— 那几个前置自己就是别的线的尾巴，得顺着 requires 爬过去一起亮。
 * 闭包有多大：实测 503 个任务里中位 1 个、90% 在 12 个以内、最大 28 个，不会点亮半张图。
 * 节点可能没全画出来（搜索 / 只看进行中会筛掉一部分），所以只标画出来的那些，缺的不补。
 */
function qgFocusIds(focusId) {
  const out = new Set();
  if (!focusId) return out;
  const lineHit = qlStepOf(focusId);
  const seedIds = lineHit ? lineHit.ids : [String(focusId)];
  for (const id of seedIds) out.add(String(id));
  if (lineHit && lineHit.line) {
    for (const t of lineHit.line.tasks) {
      for (const id of (t.ids && t.ids.length ? t.ids : [t.id])) out.add(String(id));
    }
  }
  const graph = qlEnsureGraph();
  if (graph) {
    for (const id of prereqClosure(qlEnsureLines(), graph, seedIds)) out.add(String(id));
    for (const id of successorClosure(graph, focusId)) out.add(String(id));
  }
  return out;
}

/** 只改 class：选中哪颗、哪条线亮。不重建 DOM —— 滚轮/点击都走这条快路径 */
function qgApplyFocus() {
  const canvas = $('#qg-canvas');
  const q = questLine.qg;
  if (!canvas || !q) return;
  const focusId = questLine.focus && q.ids.has(questLine.focus) ? questLine.focus : null;
  // 没有选中、上一次也没选中 —— 这一遍扫描什么都不会改，直接跳过。
  if (!focusId && !q.lastFocus) return;
  q.lastFocus = focusId;
  const lit = qgFocusIds(focusId);

  if (!q.nodeEls) {
    q.nodeEls = new Map([...canvas.querySelectorAll('.qg-node')]
      .map((el) => [el.getAttribute('data-id'), el]));
  }
  if (!q.edgeEls) {
    q.edgeEls = [...canvas.querySelectorAll('.qg-edge')].map((el) => ({
      el, from: el.getAttribute('data-from'), to: el.getAttribute('data-to'),
    }));
  }
  // 只碰"状态真的变了"的元素（556 颗节点逐个 toggle 一次点击 79ms，用户报过卡）
  const prevLit = q.litPrev || new Set();
  const prevFocus = q.focusPrev || null;
  for (const id of prevLit) if (!lit.has(id)) { const el = q.nodeEls.get(id); if (el) el.classList.remove('line'); }
  for (const id of lit) if (!prevLit.has(id)) { const el = q.nodeEls.get(id); if (el) el.classList.add('line'); }
  if (prevFocus && prevFocus !== focusId) { const el = q.nodeEls.get(prevFocus); if (el) el.classList.remove('focus'); }
  if (focusId && prevFocus !== focusId) { const el = q.nodeEls.get(focusId); if (el) el.classList.add('focus'); }
  q.litPrev = lit;
  q.focusPrev = focusId;

  const onEdges = new Set();
  const lineEdges = new Set();
  for (const e of q.edgeEls) {
    if (focusId && (e.from === focusId || e.to === focusId)) onEdges.add(e);
    if (lit.has(e.from) && lit.has(e.to)) lineEdges.add(e);
  }
  const prevOn = q.onPrev || new Set();
  const prevLine = q.linePrev || new Set();
  for (const e of prevOn) if (!onEdges.has(e)) e.el.classList.remove('on');
  for (const e of onEdges) if (!prevOn.has(e)) e.el.classList.add('on');
  for (const e of prevLine) if (!lineEdges.has(e)) e.el.classList.remove('line');
  for (const e of lineEdges) if (!prevLine.has(e)) e.el.classList.add('line');
  // 红线的层级：SVG 里 **z-index 无效**，只能靠 DOM 顺序 —— 把高亮的路径挪到末尾，
  // 它才会画在普通线之上（用户 2026-11-13："亮红应该在最前，现在不是会被线挡住"）。
  // 先挪 .line，再挪更粗的 .on；否则后追加的暗红整线会盖住亮红直连边。
  const svg = canvas.querySelector('.qg-svg');
  if (svg) {
    for (const e of lineEdges) if (!onEdges.has(e) && e.el.parentNode === svg) svg.appendChild(e.el);
    for (const e of onEdges) if (e.el.parentNode === svg && svg.lastElementChild !== e.el) svg.appendChild(e.el);
  }
  q.onPrev = onEdges;
  q.linePrev = lineEdges;
}

/**
 * 只改缩放：transform + 滚动区尺寸 + 百分比标签。**不重画节点**。
 * 滚轮每滚一格都整张重画过一次（实测 16~17ms/次），这是"缩小卡顿"的直接原因。
 */
/**
 * 只改缩放：transform + 滚动区尺寸 + 百分比标签。**不重画节点**。
 * 滚轮每滚一格都整张重画过一次（实测 16~17ms/次），这是"缩小卡顿"的直接原因。
 */
function qgApplyZoom() {
  const space = $('#qg-space');
  const canvas = $('#qg-canvas');
  const q = questLine.qg;
  if (!space || !canvas || !q) return;
  const z = Math.min(QG_MAX_ZOOM, Math.max(QG_MIN_ZOOM, Number(questLine.zoom) || 1));
  q.z = z;
  const L = q.L;
  // space 负责撑出滚动条（transform 不改布局尺寸，所以得手动算）
  // +36 = .qg-space 左右/上下各 18px 的 padding（全局是 border-box，得自己加回来，
  // 否则缩放后的画布右下角有 36px 永远滚不到）
  //
  // 2026-11-12 用户："连线图可以移动的范围应该调大，让最右侧的任务也能显示在左侧"。
  // 只按内容尺寸撑的话，最右边那一列最多滚到"贴右边缘"；再补上一屏的余量，
  // 就能把它拖到左边来（看图时想把某条链拉到眼前，不用反复缩放了）。
  const vp = $('#qg-viewport');
  const padX = vp ? Math.max(0, vp.clientWidth - NODE_W * z - 36) : 0;
  const padY = vp ? Math.max(0, vp.clientHeight - NODE_H * z - 36) : 0;
  // 左右各留**半屏**余量（用户 2026-11-13："左边太宽了，右边不够宽"）。
  // 上一版把一整屏余量全堆在左边，最左那条线确实能拖到中间，但右边就贴死了。
  // 现在对半分：任意一侧都能拖出半屏空白，中间的线也能拖到正中。
  const halfX = Math.round(padX / 2);
  space.style.width = `${Math.round(L.width * z) + 36 + halfX * 2}px`;
  space.style.height = `${Math.round(L.height * z) + 36 + Math.round(padY)}px`;
  space.style.paddingLeft = `${18 + halfX}px`;
  space.style.paddingRight = `${18 + halfX}px`;
  canvas.style.width = `${L.width}px`;
  canvas.style.height = `${L.height}px`;
  canvas.style.transform = `scale(${z})`;
  const label = $('#qg-zoom');
  if (label) label.textContent = `${Math.round(z * 100)}%`;
}

/**
 * 以屏幕坐标 (clientX, clientY) 为锚点缩放：鼠标指着哪颗，放大/缩小后它还在指针底下。
 * `.qg-canvas` 的 transform-origin 是 0 0，所以内容坐标 = (scroll + 指针 - padding) / zoom。
 */
function qgZoomAt(nextZoom, clientX, clientY) {
  const vp = $('#qg-viewport');
  const space = $('#qg-space');
  const q = questLine.qg;
  const z0 = Number(questLine.zoom) || 1;
  const z1 = Math.min(QG_MAX_ZOOM, Math.max(QG_MIN_ZOOM, Math.round(nextZoom * 100) / 100));
  if (!vp || !space || !q || !q.L || z1 === z0) return;
  const padL = parseFloat(getComputedStyle(space).paddingLeft) || 18;
  const padT = parseFloat(getComputedStyle(space).paddingTop) || 18;
  const r = vp.getBoundingClientRect();
  const mx = clientX - r.left, my = clientY - r.top;
  const cx = (vp.scrollLeft + mx - padL) / z0;
  const cy = (vp.scrollTop + my - padT) / z0;
  questLine.zoom = z1;
  qgApplyZoom();
  // 左右半屏余量会随缩放重算，padding 变了 —— 重新取一次再回填滚动位置
  const padL2 = parseFloat(getComputedStyle(space).paddingLeft) || 18;
  const padT2 = parseFloat(getComputedStyle(space).paddingTop) || 18;
  vp.scrollLeft = cx * z1 + padL2 - mx;
  vp.scrollTop = cy * z1 + padT2 - my;
}

/** 底部工具条：缩放 + 选中节点的详情（完成按钮钉在右下角，和列表里那颗一样） */
function qgRenderBar() {
  const bar = $('#qg-bar');
  const q = questLine.qg;
  if (!bar || !q) return;
  const g = qlEnsureGraph();
  if (!g) return;
  const focusId = questLine.focus && q.ids.has(questLine.focus) ? questLine.focus : null;
  const sel = focusId ? g.byId.get(focusId) : null;
  const selDone = !!(sel && questLine.done.has(sel.id));
  const selIgnored = !!(sel && qlIsIgnored(sel.id));
  // 用户 2026-11-13："任务线的下面部分UI只要一排就好，不然太大了" ——
  // 缩放、看全部、任务名、操作按钮全塞进同一行；名字过长就省略，不再多占两行高度。
  const selHtml = sel
    ? `<div class="qg-sel">
        <b class="qg-sel-name" title="${escapeHtml(sel.name)}">${escapeHtml(sel.name)}</b>
        <span class="qg-meta">${escapeHtml(sel.traderName || '其他')}${sel.level ? ` · Lv${sel.level}` : ''} · 前置 ${(g.reqs.get(sel.id) || []).length} 个 · 后继 ${(g.succ.get(sel.id) || []).length} 个</span>
        <span class="qg-sel-actions">
          <button type="button" id="qg-locate" title="在左边任务栏里定位这个任务">定位</button>
          <button type="button" id="qg-clear" title="取消选中">取消选中</button>
          <button type="button" id="qg-ignore" class="quest-ignore-btn${selIgnored ? ' on' : ''}" title="${selIgnored ? '撤销「不想做」：这个任务回到列表里（勾选不会自动加回来）' : '不想做：放弃这一环，连带取消勾选并从任务列表里去掉（筛选里打开「不想做」能看回来）'}">${selIgnored ? '撤销' : '不想做'}</button>
          <button type="button" id="qg-done" class="ql-done-btn${selDone ? ' on' : ''}" title="${selDone ? '取消「已完成」（这一环回到未完成）' : '手动把这一环记成已完成（只记进度，不影响地图上的任务标记）'}">${selDone ? '取消' : '完成'}</button>
        </span>
      </div>`
    // 没选中节点时这块整个不输出：用户 2026-11-11 要求"任务线窗口的描述都删了"，
    // 以前这里常驻一句"点一个节点看它的前置/后继，滚轮缩放，按住空白处拖动。"
    : '';
  // 「看全部 / 只看进行中」始终给出来：没勾任务时也能主动浏览全部连线任务，
  // 否则默认空态里没有任何入口（用户 2026-11-13 的默认视图不该自己铺满）。
  const scopeBtn = questLine.query
    ? '<button type="button" id="qg-all" title="清空搜索，回到自己任务栏里的那些">看全部</button>'
    : `<button type="button" id="qg-scope" title="${questLine.scopeAll ? '只看任务栏里还在的任务（连同它们的前置）' : '连上全部前置关系，不只是自己任务栏里的'}">${questLine.scopeAll ? '只看进行中' : '看全部'}</button>`;
  // 用户 2026-11-15：把「隐藏已完成」放到「只看进行中」右边（连线图里最常按的两个开关挨着）
  const hideDoneBtn = `<button type="button" id="qg-hidedone" class="ql-chip${questLine.autoHide !== false ? ' active' : ''}" title="把已完成的环节从连线图里摘掉（整条线做完就整条收起）；点一下全部显示回来">隐藏已完成</button>`;
  bar.innerHTML = `<div class="qg-sel-row">
      <div class="qg-zoom-controls"><button type="button" id="qg-out" title="缩小">−</button>
        <span class="qg-zoom" id="qg-zoom">${Math.round(q.z * 100)}%</span>
        <button type="button" id="qg-in" title="放大">＋</button></div>
      ${scopeBtn}${hideDoneBtn}
      ${selHtml}
    </div>`;

  const zoomBy = (k) => {
    // 按钮缩放锚在视口中心（滚轮锚在鼠标位置），不然连点几下目标就飘走了
    const vp = $('#qg-viewport');
    if (vp) {
      const r = vp.getBoundingClientRect();
      qgZoomAt(questLine.zoom * k, r.left + r.width / 2, r.top + r.height / 2);
      return;
    }
    questLine.zoom = Math.min(QG_MAX_ZOOM, Math.max(QG_MIN_ZOOM, Math.round(questLine.zoom * k * 100) / 100));
    qgApplyZoom();   // 只改 transform，不重画（重画一次 16ms，滚轮连点会掉帧）
  };
  const out = $('#qg-out'); if (out) out.addEventListener('click', () => zoomBy(1 / 1.2));
  const inn = $('#qg-in'); if (inn) inn.addEventListener('click', () => zoomBy(1.2));
  const all = $('#qg-all');
  if (all) all.addEventListener('click', () => {
    questLine.query = '';
    const qEl = $('#ql-q');
    if (qEl) qEl.value = '';
    renderQuestGraph();
  });
  const scope = $('#qg-scope');
  if (scope) scope.addEventListener('click', () => {
    questLine.scopeAll = !questLine.scopeAll;
    renderQuestGraph();
  });
  // 连线图里的「隐藏已完成」复用列表那颗按钮的完整逻辑（含存盘），不另写一份
  const hd = $('#qg-hidedone');
  if (hd) hd.addEventListener('click', () => {
    const listBtn = $('#ql-hidedone');
    if (listBtn) { listBtn.click(); return; }
    questLine.autoHide = questLine.autoHide === false;
    qlRender();
  });
  const doneBox = $('#qg-done');
  if (doneBox) doneBox.addEventListener('click', () => {
    const id = questLine.focus;
    if (!id) return;
    const at = centerOf(doneBox); // 重画之前取，不然这颗按钮已经被换掉了
    const on = !questLine.done.has(id);
    // advance：和列表视图的「完成」同一套 —— 这一环离开任务栏、下一环接上
    if (!qlSetTaskDone(id, on, { at, advance: true })) return;
    // 勾选挪了 = 地图上画的任务点变了，左边任务栏也换了行，两处都得刷
    refreshQuests();
    // 点完立刻重画：这个节点和它上游的前置都要马上变成「已完成」，
    // 不能等下一次交互 —— 不然看着像"只标了这一个，前置没动"。
    renderQuestGraph();
  });
  const clearBtn = $('#qg-clear');
  if (clearBtn) clearBtn.addEventListener('click', () => {
    questLine.focus = null;
    qgApplyFocus();
    qgRenderBar();
  });
  // 「不想做」（在「完成」左边那颗小的）：和列表视图里那颗走同一个入口
  const ignoreBox = $('#qg-ignore');
  if (ignoreBox) ignoreBox.addEventListener('click', () => {
    const id = questLine.focus;
    if (!id) return;
    const want = !qlIsIgnored(id);
    if (!qlSetTaskIgnored(id, want)) return;
    // 放弃 = 它不再算"进行中"，图里画哪些节点可能要变（scopeAll 关着时按任务栏里的算），
    // 所以整张重画一次；工具条也跟着换文案（不想做 ↔ 撤销）
    renderQuestGraph();
    if (want) flashQuestStat('已移至「不想做」');
  });
  // 选中节点 -> 在左边任务栏里定位它（同样走 focusQuest 的 fromLine 分支，筛选会自动让路）
  const locateBtn = $('#qg-locate');
  if (locateBtn) locateBtn.addEventListener('click', () => {
    const id = questLine.focus;
    if (id) focusQuest(id, { fromLine: true });
  });
}

/**
 * 把任务线窗口贴到 workarea 的右边。
 * top 必须现算：顶栏会随窗口宽度换行，写死的 top 迟早盖住常驻标注工具条。
 */
/**
 * 把任务线窗口贴到 workarea 的右边。
 * top 必须现算：顶栏会随窗口宽度换行，写死的 top 迟早盖住常驻标注工具条。
 */
function qlPlaceWindow(dlg) {
  const area = $('#workarea');
  const top = area ? area.getBoundingClientRect().top : 0;
  dlg.style.setProperty('--ql-top', `${Math.max(0, Math.round(top)) + 8}px`);
  // 用户 2026-11-12："任务线窗口再大一点，与任务栏和任务详情隔了多远，任务详情就和任务线窗口
  // 隔多远"，随后明确"左边缘距离任务的详情窗口一定距离"。
  // 以前是固定 920px、离任务栏 465px，中间一大片空白；现在左边缘贴到任务栏右边 +24px，
  // 右边距保持 12px，窗口吃掉那段空白（任务栏收起来时回落到 CSS 里的 920px/64vw）。
  const panel = $('#quest-panel');
  const panelOpen = panel && !panel.classList.contains('collapsed');
  if (panelOpen) {
    const r = panel.getBoundingClientRect();
    dlg.style.left = `${Math.round(r.right) + 24}px`;
    dlg.style.right = '12px';
    dlg.style.width = 'auto';
  } else {
    dlg.style.left = '';
    dlg.style.right = '';
    dlg.style.width = '';
  }
}


async function qlOpen() {
  if (QUEST_LINE_DETACHED) return; // 剥离态：任务线窗口不开（按钮本身也已禁用）
  const dlg = $('#questline-dialog');
  if (!dlg) return;
  if (!dlg.open) {
    // show() 而不是 showModal()：模态会加一层遮罩、还会把背后的界面变成 inert，
    // 而这里要的正是"窗口在右边、背后照常能点能拖"。
    dlg.show();
    qlPlaceWindow(dlg);
    // 用户 2026-11-13：任务线开着的时候，主界面那颗「任务栏」按钮不给点 ——
    // 两个窗口并排时误点会把它收起来，任务线右边就突然空出一大块。
    const qBtn = $('#btn-quests');
    if (qBtn) qBtn.disabled = true;
  }
  if (!quest.dump) {
    // 两个容器都写一份：当前显示哪个取决于视图设置，别让"正在载入"落在隐藏的那个里
    const loading = '<div class="ql-empty">正在载入任务数据…</div>';
    const l = $('#ql-list');
    if (l) l.innerHTML = loading;
    const c = $('#qg-canvas');
    if (c) c.innerHTML = loading;
    try { await ensureQuestData(); } catch { /* 数据缺失：render 里会给出说明 */ }
  }
  // 打开时按当前勾选再推断一次（换过任务栏、截图批量勾选之后都能对上）
  qlSyncFromActive();
  // 没展开过任何线：默认把"有进行中环节"的线展开，一进来就看到自己走到哪了
  if (!questLine.expanded.size) {
    for (const l of qlEnsureLines()) {
      if (l.tasks.some((t) => quest.checked.has(t.id))) questLine.expanded.add(l.id);
    }
    saveQuestCfg();
  }
  // 从截图批量勾选进来的任务：直接聚焦到它，省得自己在一堆节点里翻
  if (questLine.view === 'graph' && !questLine.focus && questLine.query === '') {
    const active = [...quest.checked];
    if (active.length === 1) questLine.focus = active[0];
  }
  applyQuestLineView();
  qlRender();
  // 刚打开时把视图挪到"该看的地方"（用户 2026-11-13："任务线刚打开应该移到合适的位置"）。
  // 左边留了半屏空白（为了让最左那条线也能拖到中间），不校正的话一打开就是一片空的。
  if (questLine.view === 'graph') qgRevealFocus();
}

/**
 * 打开任务线时的初始视野：
 *  - 有选中任务 -> 把它滚到视口正中；
 *  - 没有 -> 回到内容左上角（跳过左边那屏空白）。
 * 只在打开时调，重画/缩放时不动用户的滚动位置。
 */
function qgRevealFocus() {
  const vp = $('#qg-viewport');
  const space = $('#qg-space');
  const q = questLine.qg;
  if (!vp || !space || !q || !q.L) return;
  const padL = parseFloat(getComputedStyle(space).paddingLeft) || 18;
  const padT = parseFloat(getComputedStyle(space).paddingTop) || 18;
  const z = Number(questLine.zoom) || 1;
  const node = questLine.focus ? q.L.nodes.find((n) => n.id === questLine.focus) : null;
  if (node) {
    vp.scrollLeft = padL + (node.x + NODE_W / 2) * z - vp.clientWidth / 2;
    vp.scrollTop = padT + (node.y + NODE_H / 2) * z - vp.clientHeight / 2;
  } else {
    // 内容原点是 (padL, padT)；再让出 18px，别贴着边
    vp.scrollLeft = Math.max(0, padL - 18);
    vp.scrollTop = Math.max(0, padT - 18);
  }
}

function qlClose() {
  const dlg = $('#questline-dialog');
  if (dlg && dlg.open) dlg.close();
  // 任务线关了，「任务栏」按钮恢复可用（打开时被禁用以防误收起）。
  const qBtn = $('#btn-quests');
  if (qBtn) qBtn.disabled = false;
}

/** 视图切换：只切显隐和按钮态（重画交给 qlRender） */
function applyQuestLineView() {
  const graph = $('#ql-graph');
  const list = $('#ql-list');
  const isGraph = questLine.view !== 'list';
  if (graph) graph.classList.toggle('hidden', !isGraph);
  if (list) list.classList.toggle('hidden', isGraph);
  const gb = $('#ql-view-graph');
  const lb = $('#ql-view-list');
  if (gb) gb.classList.toggle('active', isGraph);
  if (lb) lb.classList.toggle('active', !isGraph);
  // 用户 2026-11-12："单步任务按钮 连线图模式下不要显示" —— 连线图里单步任务按规则
  // 排在主图下方，不需要这个开关；它只在列表视图里有用（把孤立任务也列出来）。
  const singleChip = $('#ql-single');
  if (singleChip) singleChip.classList.toggle('hidden', isGraph);
}

function qlInit() {
  const open = $('#questline-open');
  if (QUEST_LINE_DETACHED) {
    // 剥离态：按钮留着但按不动，并且写明原因 —— 藏掉的话用户会以为功能丢了、
    // 或者怀疑自己跑的还是旧版；写着"已临时剥离"就一眼看出是这次改动。
    if (open) {
      open.disabled = true;
      open.textContent = '任务线（已临时剥离）';
      open.title = '任务线相关的代码临时摘掉了（renderer/map.js 的 QUEST_LINE_DETACHED），'
        + '用来单独验证"手动展开任务卡顿"是不是它引起的。改回 false 就完整恢复。';
      open.style.opacity = '0.55';
      open.style.cursor = 'not-allowed';
    }
    return;
  }
  if (open) open.addEventListener('click', qlOpen);
  const close = $('#ql-close');
  if (close) close.addEventListener('click', qlClose);
  const dlg = $('#questline-dialog');
  if (dlg) {
    // 非模态 dialog 不会自己响应 Esc（cancel 事件只对 showModal() 生效），下面手动接
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); qlClose(); });
    // 兜底：任何路径关掉 dialog（Esc / 代码 close）都要把「任务栏」按钮放回来，
    // 否则按钮会一直灰着，看着像整个任务栏坏了。
    dlg.addEventListener('close', () => { const qBtn = $('#btn-quests'); if (qBtn) qBtn.disabled = false; });
  }
  document.addEventListener('keydown', (e) => {
    if (isEditableKeyEvent(e) || e.key !== 'Escape') return;
    const d = $('#questline-dialog');
    if (!d || !d.open) return;
    // 搜索框里按 Esc：先清搜索，再按一次才关窗
    const q = $('#ql-q');
    if (q && document.activeElement === q && q.value) {
      q.value = '';
      questLine.query = '';
      qlRender();
      return;
    }
    qlClose();
  });
  // 顶栏换行 / 窗口缩放之后重新贴一次右边
  window.addEventListener('resize', () => {
    const d = $('#questline-dialog');
    if (d && d.open) qlPlaceWindow(d);
  });

  const q = $('#ql-q');
  if (q) {
    q.value = questLine.query;
    q.addEventListener('input', () => {
      // 状态立刻更新（别的分支要读 questLine.query），但**重绘防抖**：
      // 中文输入法打一个字要连发好几个 input，每个都整张重画会一顿一顿的。
      // 另外 100ms 也顺手把"快速连打"合并成一次重绘。
      questLine.query = q.value;
      clearTimeout(questLine.searchTimer);
      questLine.searchTimer = setTimeout(() => qlRender(), 100);
    });
  }
  // 视图切换：连线图 / 列表
  const gb = $('#ql-view-graph');
  if (gb) gb.addEventListener('click', () => {
    if (questLine.view === 'graph') return;
    questLine.view = 'graph';
    applyQuestLineView();
    saveQuestCfg();
    qlRender();
  });
  const lb = $('#ql-view-list');
  if (lb) lb.addEventListener('click', () => {
    if (questLine.view === 'list') return;
    questLine.view = 'list';
    applyQuestLineView();
    saveQuestCfg();
    qlRender();
  });
  applyQuestLineView();

  // 连线图的滚轮缩放 / 空白处拖动平移（只挂一次；节点是整批重画的，别往节点上挂）
  const vp = $('#qg-viewport');
  if (vp) {
    vp.addEventListener('wheel', (e) => {
      if (questLine.view === 'list') return;
      e.preventDefault();
      const k = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      // 以鼠标位置为锚点缩放（用户 2026-11-13："任务线缩放，要依据鼠标位置缩放"）：
      // 以前只改 transform，锚点固定在左上角，想放大看右边那条线，一滚它就跑出视野了。
      qgZoomAt(questLine.zoom * k, e.clientX, e.clientY);
    }, { passive: false });
    let drag = null;
    vp.addEventListener('mousedown', (e) => {
      if (e.target.closest('.qg-node')) return;
      drag = { x: e.clientX, y: e.clientY, l: vp.scrollLeft, t: vp.scrollTop };
      vp.classList.add('dragging');
    });
    window.addEventListener('mousemove', (e) => {
      if (!drag) return;
      vp.scrollLeft = drag.l - (e.clientX - drag.x);
      vp.scrollTop = drag.t - (e.clientY - drag.y);
    });
    window.addEventListener('mouseup', () => {
      if (!drag) return;
      drag = null;
      vp.classList.remove('dragging');
    });
  }

  // 「隐藏已完成」：开关按钮（以前是勾选框，两个视图里都看不出它到底管没管用）
  const hideDoneBtn = $('#ql-hidedone');
  if (hideDoneBtn) {
    qlSyncHideDoneBtn();
    hideDoneBtn.addEventListener('click', () => {
      questLine.autoHide = !questLine.autoHide;
      qlSyncHideDoneBtn();
      saveQuestCfg();
      qlRender();
    });
  }
  const single = $('#ql-single');
  if (single) {
    single.classList.toggle('active', questLine.showSingle);
    single.addEventListener('click', () => {
      questLine.showSingle = !questLine.showSingle;
      single.classList.toggle('active', questLine.showSingle);
      saveQuestCfg();
      qlRender();
    });
  }

}

// ---------------------------------------------------------------------------
// 剧情（storyline）
// ---------------------------------------------------------------------------
// 数据：data/storylines.json（eftarkov 剧情页的离线快照，tools/fetch-storylines.js 生成）
// 勾选进度：settings.story.checked（本机保存，跟任务勾选一样走 config:set）
//
// 为什么勾选状态要带剧情 id 前缀：分支步骤的 objId 是 `choice:<key>` 这种手写串
// （"case_choice" 之类），跨剧情可能重名，不加前缀会串进度。
const STORY_KIND = { goal: '完成目标', item: '物品收集', key: '钥匙需求', choice: '分支选择' };

const story = {
  data: null,
  loading: null,
  saving: 0, // 连续两次勾选时，第一次写入触发的广播不应覆盖仍在途的第二次。
  // 剧情进度**按模式分开存**（用户 2026-11-21：「剧情也是 PVE/PVP/PVPS 分开的吧？不是的话应该分开」）。
  // checked/choices 永远是"当前模式"那一份的**同一个引用**（切模式见 applyStoryProgress），
  // 所以下面所有增删都直接落在该模式的存档上，别整体重设这两个变量。
  byMode: null,         // {regular|pve|pvps: {checked:Set, choices:Object}}
  progressMode: null,   // 当前挂着的模式
  accepted: null,       // 章节接取与阶段完成分开；旧档沿用开启剧情跟踪时的范围
  paused: new Set(),    // 跨局暂停仅作用于当前阶段
  checked: new Set(),   // `${storyId}:${objId}`
  choices: {},          // `${storyId}:${objId}` -> 选中的选项 value（路线选择）
  index: null,          // objId -> [{story, step, key}]，日志靠它把任务 id 对回剧情步骤
  current: null,        // 当前展开的剧情 id
  worldOffset: { x: 0, z: 0 }, // 上游剧情点整体世界坐标偏移（story-point-fixes.json 的 _offset）
  toastTimer: null,
};
window.__story = story; // 可视化自检用

const storyKey = (sl, step) => `${sl.id}:${step.objId}`;
// 前置抉择卡片可能出现在别的剧情页（门票 里的「是否上交箱子」属于陨落星辰）：
// 抓取时会给这种 step 标 sourceStoryId，选择要存到来源剧情名下。
const storyChoiceKey = (sl, step) => `${(step && step.sourceStoryId) || sl.id}:${step.objId}`;

/**
 * 原站用 preview_choices 让服务端按选择重新渲染整页；本地把每条组合抓成 variants。
 * 选中条件最多的那个变体（基础变体 when={} 永远兜底）。
 */
function storyVariantFor(sl) {
  let best = null;
  let bestScore = -1;
  for (const v of sl.variants || []) {
    const when = (v && v.when) || {};
    let ok = true;
    for (const [k, want] of Object.entries(when)) {
      if (story.choices[k] !== want) { ok = false; break; }
    }
    if (!ok) continue;
    const score = Object.keys(when).length;
    if (score > bestScore) { best = v; bestScore = score; }
  }
  return best;
}

function storyVisibleSteps(sl) {
  const v = storyVariantFor(sl);
  const steps = (v && Array.isArray(v.steps) && v.steps.length) ? v.steps : (sl.steps || []);
  return storyStepsForMode(steps, story.progressMode);
}

function storyStepDone(sl, s) {
  return s.kind === 'choice' ? Boolean(story.choices[storyChoiceKey(sl, s)]) : story.checked.has(storyKey(sl, s));
}

// 剧情本局跳过和个人携带数量只保存在当前窗口，不进入 questPlan 的房间共享数组。
function storyRaid() {
  const scope = [story.progressMode, state.questEpoch, currentMapId()].join(':');
  if (story.raid?.scope !== scope) story.raid = { scope, hidden: new Set(), carried: new Map() };
  return story.raid;
}

function personalCarried() {
  const local = storyRaid().carried;
  if (!state.cfg.trackStoryQuests || !local.size) return quest.carried;
  const combined = new Set(quest.carried);
  for (const [key, count] of local) setCarriedCount(combined, key, count);
  return combined;
}

function carrySourceName(id) {
  if (!id.startsWith('story:')) return quest.tasksById.get(id)?.name;
  const storyId = id.split(':')[1];
  const name = story.data?.storylines.find(sl => sl.id === storyId)?.name;
  return name ? '剧情 · ' + name : '剧情任务';
}

function trackedStoryStages() {
  if (!state.cfg?.trackStoryQuests || !story.data) return [];
  const { hidden } = storyRaid();
  const accepted = storySelection(story);
  return currentStoryStages(story.data.storylines, storyVisibleSteps, storyStepDone)
    .filter(({ sl, step }) => {
      const id = storyStageId(sl, step);
      return accepted.has(sl.id) && !hidden.has(id) && !story.paused.has(id);
    });
}

function changeStoryParticipation(ids, action) {
  const persistent = setParticipation(storyRaid().hidden, story.paused, ids, action);
  if (persistent) saveStoryCfg(true).catch(() => showQuestNotice('保存剧情暂停状态失败'));
  else refreshStoryTracking();
}

function syncStoryPins(mapId, locations) {
  if (state.raidRole === 'scav') return;
  for (const { sl, step } of trackedStoryStages()) {
    if (stageMaps(step).some(p => p.mapId === mapId && !p.mapOnly)) locations.set('story:' + step.objId, { sl, step });
  }
}

function personalMapQuests(mapId, exitContext) {
  if (view.detail?.id !== mapId) return [];
  const mine = operationLocations(state.cfg.showOperations ? quest.operations?.activeLocations() || [] : [],
    mapId, state.raidRole, exitContext.available.has(''));
  syncStoryPins(mapId, mine);
  // 独立大地图用主窗口的本局参与结果，包括临时跳过和恢复。
  if (BIGMAP && quest.locations?.mapId === mapId) {
    const local = new Map(mine);
    mine.clear();
    for (const id of quest.locations.locations) mine.set(id, local.get(id));
  }
  const result = mapQuestLocations({
    map:mapId, mine, peers:state.room?.peers, ownersText:questOwnersText,
    ...exitContext, loose:state.detail?.lootLoose,
    itemName:id => quest.dump.operationItems?.[id] || quest.dump.items?.[id],
    storyStage(id) {
      const entry = story.index?.get(id)?.[0];
      const sl = mine.get('story:' + id)?.sl || entry?.story;
      const step = mine.get('story:' + id)?.step || entry?.step;
      if (!sl || !step) return null;
      const steps = [storyVisibleSteps(sl), sl.steps, ...(sl.variants || []).map(v => v.steps)]
        .find(list => list?.includes(step)) || [step];
      const points = stageMaps(step).filter(p => p.mapId === mapId && !p.mapOnly);
      const title = storyLocationTitle(step, points[0]);
      return { sl, step, steps, index:steps.indexOf(step), label:sl.name + ' · ' + title,
        item:!points[0]?.reference && ['item','key'].includes(step.kind), points:storyWorldPoints(points,title) };
    }
  });
  // 同一目标可按本局出口拆成多组。房间和独立大地图只同步稳定的目标 ID。
  const locations = [...new Set(result.filter(r => r.mine).map(r => r.id))].sort();
  const key = JSON.stringify([state.questEpoch, mapId, locations]);
  if (!BIGMAP && key !== quest.locationKey) {
    quest.locationKey = key;
    quest.locations = { mapId, locations };
    publishQuestPlan();
  }
  return result;
}

function refreshStoryTracking() {
  syncQuestCategories();
  if (!story.data || !quest.dump) return;
  renderStoryQuests();
  refreshQuestCounts();
  syncQuestLayer();
  renderLegend();
  renderQuestCarry();
  if (lastMainState?.preflight) syncPreflight(lastMainState);
}

async function openStoryStage(storyId, objId) {
  await storyOpen();
  const sl = story.data?.storylines.find(s => s.id === storyId);
  if (!sl) return;
  openStory(sl.id);
  const index = storyVisibleSteps(sl).findIndex(s => s.objId === objId);
  const box = $('#story-steps');
  if (index === -1) {
    // 从资料库查看其他路线的物品时，保留玩家的路线选择和勾选进度。
    const note = document.createElement('div');
    note.className = 'story-empty';
    note.textContent = '当前剧情路线没有这一步，请核对分支选择。';
    box.prepend(note);
    box.scrollTop = 0;
    return;
  }
  const row = box.querySelector('[data-pos="' + index + '"]');
  row?.classList.add('story-target');
  row?.scrollIntoView({ block: 'center' });
}

function setStoryStep(sl, visibleSteps, pos, on) {
  for (const index of [pos, ...storyCascadeTargets(visibleSteps, pos, on)]) {
    const step = visibleSteps[index];
    if (!step || step.kind === 'choice') continue;
    const key = storyKey(sl, step);
    if (on) story.checked.add(key); else story.checked.delete(key);
  }
}

function storyBringHtml(step, steps) {
  return storyGearMapIds(step).map(id => {
    const gear = storyGearForStep(step, id, steps);
    const name = stageMaps(step).find(m => m.mapId === id)?.mapName || mapNameOf(id);
    return questBringHtml(gear, name + (gear.keys.length || gear.items.length ? ' · 进图要带' : ' · 提示'));
  }).join('');
}

function wireStoryActions(box) {
  wireBringRows(box);
  for (const b of box.querySelectorAll('[data-story-stage]')) {
    b.onclick = () => openStoryStage(b.dataset.storyStage, b.dataset.storyObj);
  }
  for (const b of box.querySelectorAll('.story-jump')) {
    b.onclick = () => jumpToStoryMap(JSON.parse(b.dataset.jump));
  }
  for (const b of box.querySelectorAll('[data-quest-item]')) {
    b.onclick = () => openQuestCatalogItem(b.dataset.questItem, b.hasAttribute('data-key-info'));
  }
}

let storiesExpanded = true;
let sideExpanded = true;
function syncQuestCategories() {
  const list = $('#quest-list');
  const previous = $('#quest-side');
  // 支线筛选会重建列表。只移动同一个行动任务宿主，保留当前批次、倒计时及编辑状态。
  const operations = quest.operations?.host;
  if (list && operations) {
    const stories = list.querySelector('#quest-stories');
    if (stories) stories.after(operations);
    else list.prepend(operations);
    operations.hidden = !state.cfg.showOperations || !!(quest.ui.peerCheckedOnly && !(quest.ui.searchAll && quest.ui.query?.trim()));
    if (state.cfg.showOperations) quest.operations.refresh();
    const empty = list.querySelector(':scope > .quest-empty');
    if (empty) empty.hidden = !!stories || !!(!operations.hidden && operations.querySelector('.op-card'));
  }
  if (!list || !quest.dump || !(state.cfg.trackStoryQuests || state.cfg.showOperations) || !list.querySelector('.quest-row[data-task-id]')) {
    previous?.remove();
    return;
  }
  if (previous) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'quest-side';
  const count = lastQuestListRender?.filtered?.length ?? new Set([...list.querySelectorAll('.quest-row[data-task-id]')].map(r => r.dataset.taskId)).size;
  function display(open) {
    button.setAttribute('aria-expanded', String(open));
    button.textContent = (open ? '▼ ' : '▶ ') + '支线任务（' + count + '）';
  }
  button.onclick = () => display(sideExpanded = button.getAttribute('aria-expanded') !== 'true');
  display(sideExpanded || !!quest.ui.query);
  const storyGroup = list.querySelector('#quest-stories');
  if (operations) operations.after(button);
  else if (storyGroup) storyGroup.after(button);
  else list.prepend(button);
}

function renderStoryQuests() {
  const list = $('#quest-list');
  if (!story.data || !quest.dump || !list) return;
  const previous = list.querySelector('#quest-stories');
  const search = quest.ui.query.trim();
  const tracking = state.cfg.trackStoryQuests === true;
  const rows = tracking || search ? storyQuestRows(story.data.storylines, storyVisibleSteps, storyStepDone,
    quest.ui, currentMapId(), $('#quest-search-all').checked && !!search, quest.requirementTier,
    storyRaid().hidden, storySelection(story), story.paused) : [];
  const empty = list.querySelector(':scope > .quest-empty');
  if (empty) empty.hidden = !!rows.length || !!list.querySelector('#quest-operations:not([hidden]) .op-card');
  if (!rows.length) { previous?.remove(); return; }
  const group = document.createElement('details');
  group.id = 'quest-stories';
  group.className = 'quest-map-group';
  group.open = !!search || storiesExpanded;
  const head = document.createElement('summary');
  head.textContent = '剧情任务（' + rows.length + '）';
  group.append(head);
  group.ontoggle = () => { if (group.isConnected && !search) storiesExpanded = group.open; };
  for (const { sl, steps, step, index, done, current, skipped, paused, enrolled, parallel } of rows) {
    const row = document.createElement('div');
    row.className = 'quest-story-row quest-row' + (enrolled ? ' checked' : '');
    row.dataset.storyId = sl.id;
    row.dataset.objId = step.objId;
    const active = current && tracking && enrolled;
    const status = paused ? '已暂停多局' : skipped ? '本局已跳过' : current ? '' : storyStepDone(sl, step) ? '已完成' : '后续阶段';
    const id = storyStageId(sl, step);
    const expanded = story.expandedStages ??= new Set();
    const expansionId = parallel ? storyStageId(sl, steps[parallel.indices[0]]) : id;
    const objectives = parallel ? storyParallelHtml(sl, steps, parallel) : storyObjectives(sl, step, steps, index);
    row.innerHTML = '<div class="quest-row-main">' +
      '<label class="quest-check-hit"><input class="story-accept" type="checkbox" title="接取剧情任务" aria-label="接取剧情任务" ' +
      (enrolled ? 'checked ' : '') + (!tracking || done >= steps.length ? 'disabled' : '') + '></label>' +
      '<div class="quest-row-text"><button type="button" class="quest-row-name story-toggle">' + escapeHtml(sl.name) + '</button>' +
      '<div class="quest-row-sub">' + [status, done + ' / ' + steps.length].filter(Boolean).join(' · ') + '</div></div>' +
      '<span class="quest-row-color" aria-hidden="true"></span><div class="quest-row-participation story-actions"></div>' +
      '<div class="quest-row-actions"><button type="button" class="quest-detail-btn story-details">详情</button></div></div>' +
      '<div class="quest-detail">' + objectives + '</div>';
    const panel = row.querySelector('.quest-detail');
    const toggle = row.querySelector('.story-toggle');
    function display() {
      panel.hidden = !expanded.has(expansionId);
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    }
    row.querySelector('.quest-row-text').onclick = () => {
      if (!expanded.delete(expansionId)) expanded.add(expansionId);
      display();
    };
    display();
    row.querySelector('.story-details').onclick = () => showStoryQuestCard(sl, step, steps, index, objectives);
    if (step.kind === 'choice') row.querySelector('.story-choose').onclick = () => openStoryStage(sl.id, step.objId);
    const accept = row.querySelector('.story-accept');
    if (accept) accept.onchange = () => {
      const selected = storySelection(story);
      if (accept.checked) selected.add(sl.id); else selected.delete(sl.id);
      story.byMode[story.progressMode].accepted = story.accepted = selected;
      saveStoryCfg();
    };
    if (active) {
      const ids = parallel ? parallel.indices.map(i => storyStageId(sl, steps[i])) : [id];
      const actions = row.querySelector('.story-actions');
      const label = document.createElement('label');
      label.className = 'quest-participation';
      const include = document.createElement('input');
      include.type = 'checkbox';
      include.checked = !skipped;
      include.className = 'quest-task-skip';
      include.onchange = () => changeStoryParticipation(ids, include.checked ? 'resume' : 'skip');
      label.append(include, '本局参与');
      const pause = document.createElement('button');
      pause.type = 'button';
      pause.className = 'quest-pause' + (paused ? ' paused' : '');
      pause.textContent = paused ? '恢复参与' : skipped ? '恢复本局' : '暂停多局';
      pause.onclick = () => changeStoryParticipation(ids, skipped ? 'resume' : 'pause');
      actions.append(label, pause);
      if (!skipped) {
        const complete = document.createElement('button');
        complete.type = 'button';
        complete.className = 'quest-row-done story-complete';
        complete.textContent = parallel ? '勾选' : step.kind === 'choice' ? '选择路线' : '完成';
        complete.title = parallel ? '分别勾选已完成的子目标' : '完成当前阶段';
        complete.onclick = () => {
          if (parallel || step.kind === 'choice') return openStoryStage(sl.id, step.objId);
          expanded.delete(id);
          setStoryStep(sl, steps, index, true);
          saveStoryCfg();
          const card = $('#info-card');
          if (card.querySelector?.('.story-card-body')) card.classList.add('hidden');
        };
        row.querySelector('.quest-row-actions').append(complete);
      }
    }
    group.append(row);
  }
  wireStoryActions(group);
  if (previous) previous.replaceWith(group);
  else list.prepend(group);
}

function storyProgress(sl) {
  const steps = storyVisibleSteps(sl);
  const total = steps.length;
  let done = 0;
  for (const s of steps) {
    // 路线选择步骤只要选中了一个选项就算完成；普通步骤仍看勾选框。
    if (storyStepDone(sl, s)) done++;
  }
  return { done, total };
}

/** 载入剧情快照（失败就当没有，不影响地图其它功能） */
function loadStorylines() {
  if (story.data) return Promise.resolve(story.data);
  if (story.loading) return story.loading;
  story.loading = (async () => {
    try {
      const read = async request => {
        const res = await request;
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      };
      // 快照单独更新，缺少修正表或变体时仍能浏览原始主线。
      const [data, branches, fixes] = await Promise.all([
        read(fetch('app://data/storylines.json')), read(fetch('app://data/storylines-branches.json')).catch(() => null),
        read(fetch('app://data/story-point-fixes.json')).catch(() => null),
      ]);
      const off = fixes && fixes._offset;
      if (off && Number.isFinite(Number(off.x)) && Number.isFinite(Number(off.z))) {
        story.worldOffset = { x: Number(off.x), z: Number(off.z) };
      }
      story.data = prepareStorylines(data, branches, fixes);
      // 数据齐了才能建 objId -> 步骤 的索引（日志同步靠它）
      buildStoryIndex();
      if (!applyStoryLogProgress(state.questLogProgress)) refreshStoryTracking();
    } catch (e) {
      console.warn('剧情数据缺失', e);
      story.data = null;
      story.index = null;
    }
    return story.data;
  })().finally(() => { story.loading = null; });
  return story.loading;
}

/**
 * 剧情进度的按模式存取（结构照抄任务的 quest.byMode，见 applyQuestProgress 的注释）。
 *
 * 老存档只有一份全局的 `story.checked / choices`（没有 byMode）：迁移时只放进**当前模式**，
 * 其它模式从空开始。以前试过"复制到三个模式"，结果 PVP 直接显示成 PVE 的进度
 * （用户 2026-11-22 报「主线剧情是三个模式混乱的」）—— 复制只是不丢数据，但会把模式搞乱，
 * 而模式的区分本来就是这个功能的意义。
 */
const STORY_MODES = ['regular', 'pve', 'pvps'];

function loadStoryByMode(cfg, activeMode) {
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const raw = c.byMode && typeof c.byMode === 'object' ? c.byMode : null;
  const hasMode = raw && STORY_MODES.some((k) => raw[k] && typeof raw[k] === 'object');
  const active = STORY_MODES.includes(normMode(activeMode)) ? normMode(activeMode) : 'pve';
  const out = {};
  for (const k of STORY_MODES) {
    // 老存档：全局那一份只给"当时在用的模式"，别的模式空着
    const src = hasMode ? (raw[k] || {}) : (k === active ? c : {});
    out[k] = {
      checked: new Set(Array.isArray(src.checked) ? src.checked : []),
      accepted: Array.isArray(src.accepted) ? new Set(src.accepted) : null,
      paused: new Set(Array.isArray(src.paused) ? src.paused : []),
      choices: (src.choices && typeof src.choices === 'object' && !Array.isArray(src.choices))
        ? { ...src.choices } : {},
    };
  }
  return out;
}

function applyStoryProgress(mode) {
  const m = normMode(mode);
  if (!story.byMode) story.byMode = loadStoryByMode((state.cfg && state.cfg.story) || {}, m);
  const b = story.byMode[m] || (story.byMode[m] = { checked: new Set(), choices: {} });
  story.progressMode = m;
  story.checked = b.checked;      // 同一个引用：增删直接落在该模式的存档上
  story.accepted = b.accepted;
  story.paused = b.paused ||= new Set();
  story.choices = b.choices;
  return m;
}

function refreshStoryProgressView(updated = false) {
  if (!updated) refreshStoryTracking();
  if (!story.data || !$('#story-dialog')?.open) return;
  const active = story.data.storylines.find(line => line.id === story.current);
  if (active) renderStorySteps(active);
  else renderStoryList();
}

function resetStoryProgress(mode) {
  const progress = story.byMode?.[mode];
  if (!progress) return;
  progress.checked.clear();
  for (const key of Object.keys(progress.choices)) delete progress.choices[key];
  if (story.progressMode === mode) refreshStoryProgressView();
}

function applyStoryLogProgress(snapshot) {
  if (quest.ui?.logSync === false || !story.index || !story.progressMode) return false;
  let changed = false;
  const completed = snapshot?.modes?.[story.progressMode]?.done || [];
  for (const id of completed) {
    for (const { key } of story.index.get(String(id)) || []) {
      if (story.checked.has(key)) continue;
      story.checked.add(key);
      changed = true;
    }
  }
  if (changed) {
    saveStoryCfg();
    refreshStoryProgressView(true);
  }
  return changed;
}

function serializeStoryByMode(byMode) {
  const out = {};
  for (const k of STORY_MODES) {
    const b = byMode && byMode[k];
    out[k] = {
      checked: b ? [...b.checked] : [],
      ...(b?.accepted && { accepted: [...b.accepted] }),
      ...(b?.paused?.size && { paused: [...b.paused] }),
      choices: b ? { ...b.choices } : {},
    };
  }
  return out;
}

/**
 * objId -> 剧情步骤的索引：日志里只有任务 id，靠它找回"这是哪条剧情的第几步"。
 * 分支选择那种 `choice:xxx` 手写 objId 不是任务 id，跳过。
 */
function buildStoryIndex() {
  const index = new Map();
  for (const sl of (story.data && story.data.storylines) || []) {
    const seen = new Set();
    for (const step of [sl, ...(sl.variants || [])].flatMap(v => v.steps || [])) {
      const id = String(step.objId || '');
      if (seen.has(id)) continue;
      seen.add(id);
      if (!/^[0-9a-f]{24}$/i.test(id)) continue;
      if (!index.has(id)) index.set(id, []);
      index.get(id).push({ story: sl, step, key: storyKey(sl, step) });
    }
  }
  story.index = index;
  return index;
}

function saveStoryCfg(immediate = false) {
  if (story.data) refreshStoryTracking();
  story.saving++;
  const persist = () => api.setConfig({
    prestigeEpochs,
    story: {
      byMode: serializeStoryByMode(story.byMode),
      // 老版本只读这两个字段（当前模式的镜像），留着不费事，也方便回退
      checked: [...story.checked],
      choices: { ...story.choices },
    },
  }).finally(() => { story.saving--; });
  if (immediate) return persist();
  // 窗口关闭会取消渲染层定时器。进度立即交给主进程合并落盘。
  persist().catch(() => {});
}

/**
 * 顶部横栏提示（用户 2026-11-30）：比 storyToast 更显眼，且能停久一点。
 * 点一下关掉，6 秒后自动收起。
 */
function showQuestNotice(text) {
  const el = $('#quest-notice');
  if (!el) { storyToast(text); return; }
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(showQuestNotice._timer);
  showQuestNotice._timer = setTimeout(() => el.classList.add('hidden'), 6000);
}
$('#quest-notice')?.addEventListener('click', () => $('#quest-notice')?.classList.add('hidden'));

function storyToast(text) {
  const el = $('#story-toast');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(story.toastTimer);
  story.toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
}

/** 数据里的相对路径（storyline-icons/…、storyline-images/…）-> app:// 协议 */
const storyAsset = (p) => {
  const s = String(p == null ? '' : p);
  if (!s) return '';
  return /^(?:app:|https?:|data:)/i.test(s) ? s : `app://data/${s}`;
};

/** 塞进单引号 HTML 属性里的 JSON（escapeHtml 不转单引号，标题里有一个就会把属性截断） */
const storyAttrJson = (v) => escapeHtml(JSON.stringify(v)).replace(/'/g, '&#39;');

function storyIconHtml(sl) {
  // 图标是构建期下到 data/storyline-icons 的 webp。缺图时 img 会被摘掉，
  // 只剩深色方块占位（CSP 禁内联事件，所以 error 监听在 JS 里绑）。
  return `<span class="story-ico"><img src="app://data/${escapeHtml(sl.icon)}" alt=""></span>`;
}

function renderStoryList() {
  const box = $('#story-list');
  const count = $('#story-count');
  if (!box) return;
  const list = (story.data && story.data.storylines) || [];
  if (count) count.textContent = list.length ? `共 ${list.length} 条剧情` : '';
  if (!list.length) {
    box.innerHTML = '<div class="story-empty">剧情数据缺失：data/storylines.json 没打包进来。<br>开发环境跑 <b>node tools/fetch-storylines.js</b> 重新生成。</div>';
    return;
  }
  box.innerHTML = list.map((sl) => {
    const { done, total } = storyProgress(sl);
    const pct = total ? Math.round((done / total) * 100) : 0;
    return `<button type="button" class="story-card${total && done === total ? ' done' : ''}" data-story="${escapeHtml(sl.id)}">
      ${storyIconHtml(sl)}
      <span class="story-main">
        <span class="story-name">${escapeHtml(sl.name)}</span>
        <span class="story-bar"><i style="width:${pct}%"></i></span>
      </span>
      <span class="story-num"><b>${done}</b> / ${total}</span>
    </button>`;
  }).join('');
  // 图标加载失败就摘掉 img，只留深色方块（别在列表里留一排破图）
  for (const img of box.querySelectorAll('.story-ico img')) {
    img.addEventListener('error', () => img.remove());
  }
  for (const b of box.querySelectorAll('.story-card')) {
    b.addEventListener('click', () => openStory(b.getAttribute('data-story')));
  }
}

function storyLocationTitle(step, point) {
  return point?.reference && point.reference !== '定位' ? step.title + ' · ' + point.reference : step.title;
}

function storyJumps(s) {
  const maps = stageMaps(s, true);
  const mapGroups = storyPointGroups(maps);
  return mapGroups.map(([mapId, group]) => {
    const points = group.filter(m => !m.mapOnly).map(m => ({
      x: m.x, y: m.y, w: m.w, h: m.h, floor: m.floor, wikiFloorLayer: m.wikiFloorLayer,
      worldX: m.worldX, worldY: m.worldY, worldZ: m.worldZ,
    }));
    const payload = { mapId, name: group[0].mapName, title: storyLocationTitle(s, group[0]), points };
    const place = (points.length ? group[0].reference || '定位' : '查看地图') + ' · ' + (group[0].mapName || mapNameOf(mapId));
    const label = points.length > 1 ? `${place}（${points.length} 处）` : place;
    const floors = [...new Set(points.map(m => m.floor).filter(Boolean))].join('、');
    const tip = points.length ? [place, floors].filter(Boolean).join(' · ') : '仅确认了地图，暂无精确点位';
    return `<button type="button" class="story-jump" data-jump='${storyAttrJson(payload)}' title="${escapeHtml(tip)}">${escapeHtml(label)}</button>`;
  }).join('');
}

function renderStorySteps(sl) {
  const box = $('#story-steps');
  const prog = $('#story-detail-progress');
  if (!box) return;
  const { done, total } = storyProgress(sl);
  if (prog) prog.textContent = `${done} / ${total}`;

  const visibleSteps = storyVisibleSteps(sl);
  // 子目标保留原来的攻略图、携带物和定位入口，只共享进度标题。
  const renderStep = (s, visibleIndex) => {
    const on = storyStepDone(sl, s);
    const badge = STORY_KIND[s.kind] || '';
    const items = (s.items || []).length
      ? '<div class="story-items">' + s.items.map(i => (i.id ? questItemLink(i.id, i.name)
          : '<button type="button" class="story-item" data-item-copy="' + escapeHtml(i.name) + '">' + escapeHtml(i.name) + '</button>') +
          (i.count ? ' × ' + escapeHtml(String(i.count)) : '')).join('') + '</div>'
      : '';
    // 路线选择：和原站一样是按钮，点一下选中/取消；选择结果存 settings.story.choices。
    const choiceKey = storyChoiceKey(sl, s);
    const chosen = story.choices[choiceKey] || '';
    const opts = (s.options || []).length
      ? `<div class="story-opts">${s.options.map((o) => `<button type="button" class="story-opt${chosen === o.value ? ' on' : ''}" data-choice="${escapeHtml(s.objId)}" data-source-story="${escapeHtml(s.sourceStoryId || '')}" data-value="${escapeHtml(o.value)}"><b>${escapeHtml(o.title)}</b>${o.desc ? `<span>${escapeHtml(o.desc)}</span>` : ''}</button>`).join('')}</div>`
      : '';
    // 攻略正文：guideHtml 是**构建期白名单清洗过**的富文本（只留 p/br/strong/em/ul/li/img，
    // 属性全剥），所以这里可以安全 innerHTML；图片路径换成 app:// 协议，并挂上放大用的 data-shot。
    const shots = (s.relatedImages || s.images || []).map(storyAsset);
    const related = s.relatedImages?.length ? '<div class="story-guide rich">' + s.relatedImages.map(p =>
      `<img src="${storyAsset(p)}" alt="位置参考" loading="lazy" data-shot="${escapeHtml(p)}">`).join('') + '</div>' : '';
    const guide = s.guideHtml
      ? `<div class="story-guide rich">${s.guideHtml.replace(/<img src="([^"]+)"/g, (m, p) => `<img src="${storyAsset(p)}" alt="" loading="lazy" data-shot="${escapeHtml(p)}"`)}</div>`
      : (s.guide ? `<div class="story-guide">${escapeHtml(s.guide)}</div>` : '');
    const jump = storyJumps(s);
    return `<div class="story-step${on ? ' done' : ''}${s.kind === 'choice' ? ' choice' : ''}" data-pos="${visibleIndex}" data-shots='${storyAttrJson(shots)}'>
      <label class="story-check" title="${s.kind === 'choice' ? '请用路线选项确认' : '勾选=已完成'}">
        <input type="checkbox" data-obj="${escapeHtml(storyKey(sl, s))}"${s.kind === 'choice' ? ' disabled' : ''}${on ? ' checked' : ''}>
        <span>${visibleIndex + 1}</span>
      </label>
      <div class="story-body">
        <div class="story-step-title">${escapeHtml(s.title)}${badge ? `<span class="story-kind">${badge}</span>` : ''}${jump}</div>
        ${storyBringHtml(s, visibleSteps)}
        ${guide}${related}
        ${items}${opts}
      </div>
    </div>`;
  };
  box.innerHTML = visibleSteps.map((s, i) => {
    const group = storyParallelGroup(visibleSteps, i);
    if (!group) return renderStep(s, i);
    return i === group.indices[0] ? storyParallelHtml(sl, visibleSteps, group, renderStep) : '';
  }).join('');

  /**
   * 勾选时补前置，取消时清后续。只处理当前路线的普通步骤，抉择仍由选项决定。
   */
  const applyCascade = (pos, on) => setStoryStep(sl, visibleSteps, pos, on);

  /** 把 story.checked 的结果刷回每一行（级联会一次改好几行，别只改被点的那一行） */
  const repaintSteps = () => {
    for (const row of box.querySelectorAll('.story-step')) {
      const pos = Number(row.getAttribute('data-pos'));
      const step = visibleSteps[pos];
      if (!step) continue;
      const isOn = storyStepDone(sl, step);
      const input = row.querySelector('input[data-obj]');
      if (input) input.checked = isOn;
      row.classList.toggle('done', isOn);
    }
    for (const group of box.querySelectorAll('.story-parallel')) {
      group.querySelector('.story-parallel-count').textContent =
        group.querySelectorAll('.story-step.done').length + ' / ' + group.querySelectorAll('.story-step').length;
    }
    const p = storyProgress(sl);
    if (prog) prog.textContent = `${p.done} / ${p.total}`;
  };

  for (const cb of box.querySelectorAll('input[data-obj]')) {
    cb.addEventListener('change', () => {
      const pos = Number(cb.closest('.story-step')?.getAttribute('data-pos'));
      applyCascade(pos, cb.checked);
      repaintSteps();
      saveStoryCfg();
    });
  }
  // 路线选择按钮：点选/取消，存盘；同一组只保留一个选中值。
  for (const b of box.querySelectorAll('.story-opt[data-choice]')) {
    b.addEventListener('click', () => {
      const key = `${b.getAttribute('data-source-story') || sl.id}:${b.getAttribute('data-choice')}`;
      const value = b.getAttribute('data-value') || '';
      if (!value) return;
      if (story.choices[key] === value) delete story.choices[key];
      else story.choices[key] = value;
      const group = b.closest('.story-opts');
      if (group) {
        for (const x of group.querySelectorAll('.story-opt')) {
          x.classList.toggle('on', story.choices[key] === x.getAttribute('data-value'));
        }
      }
      saveStoryCfg();
      // 选择可能改变后续步骤（门票 24 -> 53/60 步），立刻按新变体重画。
      renderStorySteps(sl);
    });
  }
  wireStoryActions(box);
  // 攻略截图：点一下放大（图都在本机 data/ 下，离线也能看）
  for (const img of box.querySelectorAll('.story-guide img')) {
    img.addEventListener('click', () => {
      const row = img.closest('.story-step');
      let list = [];
      try { list = JSON.parse(row?.getAttribute('data-shots') || '[]'); } catch { list = []; }
      const src = img.getAttribute('src');
      const i = list.indexOf(src);
      storyShowShot(list.length ? list : [src], i >= 0 ? i : 0);
    });
    // 缺图时别留破图（构建期没下到这个文件 / 用户删了 data）
    img.addEventListener('error', () => img.classList.add('missing'));
  }
}

// ---------------------------------------------------------------- 截图放大
const shot = { list: [], index: 0 };

function storyShowShot(list, index) {
  const dlg = $('#story-shot-dialog');
  const img = $('#story-shot-img');
  if (!dlg || !img) return;
  shot.list = Array.isArray(list) && list.length ? list : [];
  shot.index = Math.max(0, Math.min(shot.list.length - 1, index || 0));
  if (!shot.list.length) return;
  img.src = shot.list[shot.index];
  const num = $('#story-shot-num');
  if (num) num.textContent = shot.list.length > 1 ? `${shot.index + 1} / ${shot.list.length}` : '';
  const prev = $('#story-shot-prev');
  const next = $('#story-shot-next');
  if (prev) prev.disabled = shot.list.length < 2;
  if (next) next.disabled = shot.list.length < 2;
  if (!dlg.open) dlg.showModal();
}

function storyShotStep(delta) {
  if (shot.list.length < 2) return;
  shot.index = (shot.index + delta + shot.list.length) % shot.list.length;
  storyShowShot(shot.list, shot.index);
}

function openStory(id) {
  const sl = ((story.data && story.data.storylines) || []).find((x) => x.id === id);
  if (!sl) return;
  if (story.current !== id) $('#story-steps').scrollTop = 0;
  story.current = id;
  $('#story-list').classList.add('hidden');
  $('#story-detail').classList.remove('hidden');
  $('#story-detail-title').textContent = sl.name;
  const wiki = $('#story-wiki');
  wiki.replaceChildren();
  if (/^[a-f0-9]{24}$/i.test(sl.id)) {
    appendWikiButtons(wiki, { type: 'story', id: sl.id, en: sl.wiki }, url => api.openExternal(url));
  }
  renderStorySteps(sl);
}

function storyShowList() {
  story.current = null;
  $('#story-detail').classList.add('hidden');
  $('#story-list').classList.remove('hidden');
  renderStoryList(); // 进度可能变了，回来重新算一遍
}

async function storyOpen() {
  const dlg = $('#story-dialog');
  if (!dlg) return;
  if (!story.data) {
    $('#story-list').innerHTML = '<div class="story-empty">正在载入剧情数据…</div>';
    dlg.showModal();
    await loadStorylines();
  }
  storyShowList();
  if (!dlg.open) dlg.showModal();
}

function storyClose() {
  const dlg = $('#story-dialog');
  if (dlg && dlg.open) dlg.close();
}

/**
 * 跳到剧情步骤对应的地图**并精确落点**。
 *
 * 新快照优先采用标定后的世界坐标。仅在找不到修正的旧快照中退回图幅比例换算。
 * 切图是异步的，等底图、投影和楼层都就绪后再聚焦。
 */
let pendingStoryPin = null;

function jumpToStoryMap(ds) {
  if (!ds?.mapId) return;
  const points = Array.isArray(ds.points) ? ds.points : [ds];
  storyClose();
  view.clearStoryPin();
  pendingStoryPin = points.length ? { mapId: ds.mapId, label: ds.title || '', points } : null;
  api.selectMap({ id: ds.mapId });
  applyPendingStoryPin();
  if (!points.length) storyToast('此阶段只确认了地图，暂无精确点位');
}

function storyWorldPoints(points, label) {
  const pb = view.px;
  const out = [];
  for (const p of points) {
    const meta = { label, wikiFloorLayer: p.wikiFloorLayer, y: p.worldY };
    if (p.worldX != null && p.worldZ != null &&
        Number.isFinite(Number(p.worldX)) && Number.isFinite(Number(p.worldZ))) {
      out.push({ ...meta, x: Number(p.worldX), z: Number(p.worldZ) });
    } else if (pb && p.w > 0 && p.h > 0 && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      const proj = makeProjection(state.detail);
      const world = proj.unproject(pb.minX + p.x / p.w * pb.width, pb.minY + p.y / p.h * pb.height);
      if (Number.isFinite(world.x) && Number.isFinite(world.z)) {
        out.push({ ...meta, x: world.x + story.worldOffset.x, z: world.z + story.worldOffset.z });
      }
    }
  }
  return out;
}

function applyPendingStoryPin() {
  const pin = pendingStoryPin;
  if (!pin || !mapLoaded(pin.mapId)) return;
  pendingStoryPin = null;
  const out = storyWorldPoints(pin.points, pin.label);
  if (!out.length) { storyToast('此阶段暂无可定位坐标'); return; }
  const floor = view.markerFloorSelection(out[0]);
  if (floor && view.floors.length > 1) pickFloor(floor);
  view.setStoryPin(out);
  // 多个点时聚焦到它们的中心，并按包围盒放大视野 —— 否则几个点全在屏幕外
  const cx = out.reduce((s, p) => s + p.x, 0) / out.length;
  const cz = out.reduce((s, p) => s + p.z, 0) / out.length;
  let span = 0;
  if (out.length > 1) {
    const xs = out.map((p) => p.x), zs = out.map((p) => p.z);
    span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) * 1.8 + 60;
  }
  focusWorld(cx, cz, span || undefined);
  const levels = new Set(out.map(p => view.questFloorSelection(p)).filter(Boolean));
  storyToast(out.length > 1
    ? `已标出 ${out.length} 处${levels.size > 1 ? '，分布在 ' + levels.size + ' 层，可切换楼层查看' : ''} · ${pin.label}`
    : `已在地图上标出：${pin.label}`);
}

function initStories() {
  const cfg = (state.cfg && state.cfg.story) || {};
  const mode = state.gameMode ?? state.applyState?.gameMode;
  story.byMode = loadStoryByMode(cfg, mode);
  applyStoryProgress(mode);
  if (story.data) buildStoryIndex();   // 数据已经加载过就先建索引

  const open = $('#story-open');
  if (open) open.addEventListener('click', storyOpen);
  $('#story-reset').addEventListener('click', clearSettingsStory);
  const close = $('#story-close');
  if (close) close.addEventListener('click', storyClose);
  const back = $('#story-back');
  if (back) back.addEventListener('click', storyShowList);
  const dlg = $('#story-dialog');
  // Esc 关掉时退回列表，下次打开不会停在上次的详情页
  if (dlg) dlg.addEventListener('cancel', (e) => { e.preventDefault(); storyClose(); storyShowList(); });
  if (dlg) dlg.addEventListener('close', storyShowList);

  // 截图放大框
  const sd = $('#story-shot-dialog');
  if (sd) {
    const closeShot = $('#story-shot-close');
    if (closeShot) closeShot.addEventListener('click', () => sd.close());
    const prev = $('#story-shot-prev');
    const next = $('#story-shot-next');
    if (prev) prev.addEventListener('click', () => storyShotStep(-1));
    if (next) next.addEventListener('click', () => storyShotStep(1));
    sd.addEventListener('click', (e) => { if (e.target === sd) sd.close(); });
    sd.addEventListener('keydown', (e) => {
      if (isEditableKeyEvent(e)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); storyShotStep(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); storyShotStep(1); }
    });
  }

  loadStorylines(); // 预取，点按钮时不用等
}

/** 载入任务攻略快照（data/task-guides.json，构建期抓取；失败就当作没有攻略，不影响地图） */
function ensureGuideData() {
  if (quest.guides) return Promise.resolve(quest.guides);
  if (quest.guidesLoading) return quest.guidesLoading;
  quest.guidesLoading = (async () => {
    try {
      const [res, rewards] = await Promise.all([
        fetch('app://data/task-guides.json').catch(() => null),
        fetch('app://data/task-rewards.json').then(r => r.ok ? r.json() : null).catch(() => null),
      ]);
      quest.rewards = rewards;
      if (!res) throw new Error('未读取到任务攻略');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const dump = await res.json();
      quest.guides = dump.guides || {};
      orderGuideSpots(quest.allTasks, quest.guides);
      quest.guideMeta = { fetchedAt: dump.fetchedAt || null, siteName: dump.siteName || '逃离塔科夫中文Wiki', siteUrl: dump.siteUrl || 'https://www.eftarkov.com' };
    } catch (e) {
      console.warn('任务攻略数据缺失', e);
      quest.guides = {};
    }
    renderTaskRoute();
    return quest.guides;
  })();
  return quest.guidesLoading;
}

function guideOf(taskId) {
  return quest.guides?.[taskId] || quest.briefGuides?.get(taskId) || null;
}

const GUIDE_SECTIONS = ['物品收集', '物品需求', '钥匙需求', '任务完成对话', '任务失败对话'];

/** 任务攻略块（内容来自 eftarkov 中文 Wiki 离线快照，构建期已白名单清洗） */
function questGuideHtml(guide, task) {
  guide ||= {};
  const parts = [];
  if (guide.original && task?.name !== guide.original) parts.push('<div class="row muted">暂译 · ' + escapeHtml(guide.original) + '</div>');
  if (task?.collectorPosters) parts.push('<div class="qg-hint">新增五款海报，各留一张战局中找到的版本。'
    + escapeHtml(task.collectorPosters.join('、')) + '。</div>');
  if (guide.description) {
    const paragraphs = descriptionParagraphs(guide.description).map(p => '<p>' + escapeHtml(p) + '</p>').join('');
    parts.push(`<details class="qg-block" data-quest-section="description"><summary class="qg-title">任务描述</summary><div class="quest-description">${paragraphs}</div></details>`);
  }
  if (guide.hints && guide.hints.length) {
    const hint = escapeHtml(guide.hints.join('；'));
    parts.push(hint.length > 70
      ? `<details class="qg-hint"><summary>任务提示</summary>${hint}</details>`
      : `<div class="qg-hint">💡 ${hint}</div>`);
  }
  if (guide.guideHtml && !task?.cameraGuide) {
    parts.push(`<div class="qg-block"><div class="qg-title">任务攻略</div><div class="qg-rich qg-guide">${guide.guideHtml}</div></div>`);
  }
  for (const s of guide.sections || []) {
    if (!GUIDE_SECTIONS.includes(s.title) || !s.html) continue;
    const demandSection = s.title === '物品收集' || s.title === '物品需求';
    const dialogue = s.title === '任务完成对话' || s.title === '任务失败对话';
    if (dialogue) {
      parts.push(`<details class="qg-block quest-dialogue"><summary class="qg-title">${escapeHtml(s.title)}</summary><div class="qg-rich">${s.html}</div></details>`);
    } else {
      const rows = demandRowsHtml(s, task, mapNameOf);
      parts.push(demandSection
        ? `<details class="qg-block" data-quest-section="items"><summary class="qg-title">${escapeHtml(s.title)}</summary><div class="qg-rich" data-quest-demands>${rows || s.html}</div></details>`
        : `<div class="qg-block"><div class="qg-title">${escapeHtml(s.title)}</div><div class="qg-rich">${rows || s.html}</div></div>`);
    }
  }
  const mode = quest.progressMode || state.gameMode;
  const rewards = questRewardsHtml(guide.rewardsHtml, quest.dump?.wikiRewardNames, {
    snapshot:quest.rewards, taskId:task.id, mode, player:state.cfg?.playerStatusByMode?.[mode],
  });
  if (rewards) parts.push(`<div class="qg-block"><div class="qg-title">奖励</div><div class="qg-rich qg-rewards">${rewards}</div></div>`);
  if (!parts.length) return '';
  // 攻略内容整体套一个可滚动容器：卡片本身高度可控，关闭/操作按钮永远在视口里
  return `<div class="qg-wrap">${parts.join('\n')}</div>`;
}

/** 攻略里的地图深链 / 物品链接 / 截图：接上本软件自己的能力 */
function wireGuideContent(card, task, mapId, guide, focus = null) {
  const model = questObjectiveModel(task, mapId);
  const completed = entry => questLine.done?.has(task.id) || quest.completedObjectives?.has(entry.objective.id);
  const resolver = createQuestMapResolver(quest.dump?.maps, state.maps);
  const indexed = new Map();
  for (const rich of card.querySelectorAll('.qg-guide')) {
    for (const [block, hit] of indexGuidePoints(rich, model)) indexed.set(block, hit);
  }
  if (focus?.candidates) {
    const entry = model.entries.find(e => e.index === focus.index);
    // 另一区的图片由自己的页签显示，避免在当前点位下方又铺出全部攻略。
    for (const [block, hit] of indexed) {
      if (!focus.candidates.includes(hit.point) && focus.groups.some(g => g.points.includes(hit.point))) {
        block.remove();
        indexed.delete(block);
      }
    }
    mountCandidates(card, focus, indexed, {
      locate: p => navigateQuestObjective(mapId, p, task, entry, true),
      select(p, coords, adjust) {
        const here = mapId === currentMapId();
        selectAtlasMarker(view, here && { ...p, group:'quest:focus' });
        const update = () => {
          const pos = here && view.scene ? aligned(mapId, p) : p;
          const label = activeDelta(p)?.precision === 'landmark' ? '地标定位' :
            activeDelta(p)?.precision === 'item' ? '物品定位' : '';
          const text = [pos.x, pos.y, pos.z].map(x => Number.isFinite(x) ? x.toFixed(1) : '—').join(', ');
          coords.textContent = [here ? '' : mapNameOf(mapId), here && view.scene ? label : '', text].filter(Boolean).join(' · ');
          coords.title = 'X、Y（高度）、Z · ' + (pos === p ? '原始坐标' : '3D 校正坐标');
        };
        update();
        if (here && view.scene) mountAlignment(adjust, view, p, () => { update(); refreshAlignedRoute(); });
      },
    });
  }
  for (const rich of card.querySelectorAll('.qg-guide')) {
    if (focus?.candidates && !rich.children.length) { rich.remove(); continue; }
    let focusedGuide = null;
    if (focus) {
      focusedGuide = document.createElement('div');
      focusedGuide.className = 'qg-rich quest-focused-guide';
    }
    groupGuideImages(rich, model, mapId, mapNameOf, completed, guide?.map, resolver,
      focus && { ...focus, container: focusedGuide }, indexed);
    if (focusedGuide?.children.length) focus.container.appendChild(focusedGuide);
  }
  for (const img of card.querySelectorAll('.qg-rich img[data-shot]')) {
    const name = img.getAttribute('data-shot');
    img.loading = 'lazy';
    img.src = `app://data/task-shots/${name}.webp`;
    img.addEventListener('error', () => { img.style.display = 'none'; });
  }
  for (const img of card.querySelectorAll('.qg-rich img')) {
    if (img.classList.contains('qg-reward-icon') || img.classList.contains('qg-demand-icon')) img.addEventListener('error', () => { img.hidden = true; });
    else wireLightboxImage(img, openReferenceImage, img.alt || '任务攻略配图');
  }
  if (!task.cameraGuide && !focus?.candidates) mountGuidePoints(card, model, indexed, focus,
    (map, point) => inspectQuestPoint(task, point), mapNameOf,
    point => navigateQuestObjective(point.map, point, task, model.entries.find(e => e.index === focus.index), true));
  const seenGuideHeadings = new WeakMap();
  const headingText = value => String(value || '').replace(/[\s\p{P}\p{S}]/gu, '');
  for (const a of card.querySelectorAll('.qg-rich a[data-map]')) {
    const targetMap = resolver.resolve(a.getAttribute('data-map'));
    const block = a.closest('p, li, div') || a;
    const coordinates = ['data-x', 'data-z'].every(attr => a.hasAttribute(attr) && a.getAttribute(attr).trim() !== '')
      ? { x: Number(a.getAttribute('data-x')), z: Number(a.getAttribute('data-z')) } : null;
    const target = indexed.get(block) || targetMap && guideNavigationTarget(model, targetMap, block.textContent, a.getAttribute('data-marker'), coordinates);
    if (!targetMap) {
      a.removeAttribute('href');
      a.textContent = '地图未收录';
      continue;
    }
    const parent = block.parentElement;
    const objectivePoints = target.entry?.points.filter(({ point }) => point.map === targetMap);
    // 正文仍保留每张配图与说明，只合并链接前后没有额外内容的重复目标标题。
    if (!indexed.has(block) && parent && block !== a && objectivePoints?.length > 1 && block.querySelectorAll('a, img').length === 1 &&
        headingText(block.textContent.replace(a.textContent, '')) === headingText(target.entry.objective.text)) {
      const key = `${targetMap}:${target.entry.index}`;
      let seen = seenGuideHeadings.get(parent);
      if (!seen) seenGuideHeadings.set(parent, seen = new Set());
      if (seen.has(key)) { block.remove(); continue; }
      seen.add(key);
    }
    // Wiki 的标记 ID 并非总能对应任务坐标。没有可靠点位时只切图，并保留关联目标。
    a.textContent = target.point ? '定位到地图' : target.entry ? '查看目标' : '查看地图';
    a.title = target.point ? '在地图上高亮此位置' : target.points.length ? '此目标有多个收录点，可逐个定位' : '攻略没有可确认的坐标';
    a.addEventListener('click', e => {
      e.preventDefault();
      navigateQuestObjective(targetMap, target.point, task, target.entry, indexed.has(block));
    });
    if (!target.point && target.points.length > 1) {
      const choices = document.createElement('span');
      choices.className = 'quest-guide-points';
      target.points.forEach((point, index) => {
        const go = document.createElement('button');
        go.type = 'button';
        go.textContent = `点位 ${index + 1}`;
        go.title = `${point.x.toFixed(1)}, ${point.z.toFixed(1)}`;
        appendQuestPoint(choices, go, targetMap, point, task, target.entry);
      });
      a.after(choices);
    }
  }
  wireBringRows(card);
  for (const button of card.querySelectorAll('[data-quest-recipe]')) {
    button.onclick = () => api.openLibrary({ tab:button.dataset.tab, id:button.dataset.questRecipe, mode:quest.progressMode || state.gameMode });
  }
  for (const a of card.querySelectorAll('.qg-rich a[data-item]')) {
    const id=a.getAttribute('data-item');
    if (id && a.textContent?.trim() && !a.querySelector('img')) {
      a.dataset.itemCopy = quest.dump?.items?.[id] || a.textContent.trim();
      a.title = '复制物品名称';
    }
  }
  for (const a of [...card.querySelectorAll('.qg-rich a[data-item]'), ...card.querySelectorAll('[data-quest-item]')]) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const id = a.getAttribute('data-item') || a.getAttribute('data-quest-item');
      openQuestCatalogItem(id, a.hasAttribute('data-key-info'));
    });
  }
  for (const a of card.querySelectorAll('.qg-rich a[data-task]')) {
    a.addEventListener('click', (e) => { e.preventDefault(); focusQuest(a.getAttribute('data-task')); });
  }
  for (const a of card.querySelectorAll('.qg-rich a[href^="http"]')) {
    a.addEventListener('click', (e) => { e.preventDefault(); api.openExternal(a.getAttribute('href')); });
  }
}

function saveQuestCfg(immediate = false) {
  clearTimeout(quest.saveTimer);
  const persist = () => {
    // 进度（checked / done / doneSkip / ignored）按模式分开存：三份一起写。
    // **必须三份都带上** —— 主进程 config:set 对 quests 是整体替换（浅合并），
    // 只传当前模式会把另外两个模式的存档抹掉。
    const byMode = serializeByMode(quest.byMode);
    return api.setConfig({
      prestigeEpochs,
      quests: {
        byMode,
        open: quest.ui.open !== false,
        panelOpen: quest.ui.panelOpen,
        searchAll: quest.ui.searchAll === true,
        mapOnly: quest.ui.mapOnly !== false,
        locationOnly: quest.ui.locationOnly !== false,
        // 关键：必须带上 filtersRev。主进程 config:set 对 quests 是整体替换，
        // 少写这个键 -> 下次启动 migrateQuestFilters 认为还是老存档，把三个筛选又拨回出厂值。
        filtersRev: 2,
        showKill: Boolean(quest.ui.showKill),
        squadOnly: !!quest.ui.squadOnly, showOptional: !!quest.ui.showOptional,
        hideDonePrereqs: !!quest.ui.hideDonePrereqs,
        taskColors: quest.ui.taskColors === true,
        logSync: quest.ui.logSync !== false,
        hideAcceptOnLog: quest.ui.hideAcceptOnLog !== false,
        showManualProgressOnLog: quest.ui.showManualProgressOnLog === true,
        showPeerSync: quest.ui.showPeerSync === true,
        hidePeerMapCounts: quest.ui.hidePeerMapCounts === true,
        noticeCompletion: quest.ui.noticeCompletion === true,
        eitherCheckedOnly: !!quest.ui.eitherCheckedOnly,
        groupByMap: quest.ui.groupByMap !== false,
        groupByTrader: quest.ui.groupByTrader !== false,
        checkedOnly: Boolean(quest.ui.checkedOnly),
        peerCheckedOnly: Boolean(quest.ui.peerCheckedOnly),
        showDone: Boolean(quest.ui.showDone),
        trader: quest.ui.trader || '',
        levelMax: Number(quest.ui.levelMax) || 0,
        opacity: Number(quest.ui.opacity) || 0.18,
        // 底栏「本图要带」的收起/展开（记住上次的选择）
        carryOpen: quest.ui.carryOpen !== false,
        hideCarryMet: !!quest.ui.hideCarryMet,
        carryOnly: quest.ui.carryOnly === true,
        // 任务线：展开的线 + 视图偏好（进度在 byMode 里，见上）
        showIgnored: Boolean(quest.ui.showIgnored),
        showFailed: Boolean(quest.ui.showFailed),
        inactiveOnly: !!quest.ui.inactiveOnly,
        lineExpanded: [...questLine.expanded],
        lineAutoHide: questLine.autoHide !== false,
        lineSingle: Boolean(questLine.showSingle),
        lineView: questLine.view === 'graph' ? 'graph' : 'list',
        // 进度可能在跳转期间自动保存。临时开启的已完成等筛选不能随之写回。
        ...quest.jumpFilters?.persisted,
      },
    });
  };
  if (immediate) return persist();
  quest.saveTimer = setTimeout(() => persist().catch(() => {}), 400);
}

let questItemSubmission = Promise.resolve();

function applyQuestRaidBoundary(boundary) {
  if (BIGMAP || !quest.dump || !boundary || boundary.mode !== quest.progressMode) return false;
  const progress = quest.byMode[boundary.mode];
  if (!Number.isFinite(boundary.at) || boundary.at < (progress.lastBoundary?.at || 0) ||
      (boundary.at === progress.lastBoundary?.at && (!progress.lastBoundary.keepTransfers || boundary.keepTransfers))) return false;
  progress.lastBoundary = boundary;
  if (!resetIncompleteRaidGoals(progress, quest.dump.tasks, boundary)) return false;
  saveQuestCfg();
  for (const panel of document.querySelectorAll('.quest-objectives')) panel.refreshGroups?.();
  return true;
}

// 收集面板只允许已接任务上交。目标详情也能为尚未勾选的任务手记进度。
function setQuestItemSubmitted(questId, objectiveId, value, manual = false, single = false, onSaved) {
  if (manual && blockPrestigeTask(questId)) return Promise.resolve();
  const progress = quest.byMode[quest.progressMode];
  const epoch = state.questEpoch;
  const operation = questItemSubmission.then(async () => {
    if (quest.completedObjectives !== progress.completedObjectives || (!manual && !quest.checked.has(questId)) || questLine.done.has(questId)) {
      throw new Error('任务状态已变化');
    }
    const task = quest.tasksById.get(questId);
    const objective = task?.objectives?.find(candidate => candidate.id === objectiveId);
    if (!objective) throw new Error('任务目标已变化');
    const pickups = manual && !single ? pendingQuestItemPickups(task, objectiveId, progress.completedObjectives) : [];
    const wasComplete = progress.completedObjectives.has(objectiveId);
    await saveObjectiveCount(progress, objective, value, () => saveQuestCfg(true), pickups, task);
    if (quest.completedObjectives !== progress.completedObjectives) return;
    // F8 的队友标记和本人进度同时重绘，保存失败或切局时不能留下推定结果。
    if (epoch === state.questEpoch) onSaved?.();
    if (epoch === state.questEpoch && quest.completedObjectives.has(objectiveId)) {
      let planChanged = false;
      for (const { id } of [objective, ...pickups]) planChanged = quest.hiddenObjectives.delete(id) || planChanged;
      if (planChanged) publishQuestPlan();
    }
    // 展开行后第一次改数量时列表签名已变，重建会丢掉正在操作的库存面板及其滚动位置。
    // 物品面板自身按 objectiveId 原位刷新。纯上交任务没有地点和后续地图目标。
    if (!manual && !quest.requirementTier && task.objectives.every(o =>
      o.type === 'giveItem' && !o.zones?.length && !o.spots?.length && !o.maps?.length)) {
      if (wasComplete !== progress.completedObjectives.has(objectiveId)) {
        syncParticipation(task);
        renderQuestCarry();
      }
      return;
    }
    if (!manual && wasComplete === progress.completedObjectives.has(objectiveId)) return;
    refreshQuests();
    for (const panel of document.querySelectorAll('.quest-objectives')) {
      if (panel.dataset.taskId === questId) panel.refreshGroups?.();
    }
  });
  questItemSubmission = operation.catch(() => {});
  return operation;
}

function questSuppressedObjectives() {
  return new Set([...quest.hiddenObjectives, ...(quest.pausedObjectives || []), ...(quest.completedObjectives || []),
    // 房间成员可能先于任务库到达，恢复成员选择时还没有可计算的前置目标。
    ...blockedQuestObjectives(quest.tasksById?.values() ?? [], quest.completedObjectives)]);
}

function updateTravelStatus(s) {
  const fixed = routeActive && !directMarker && routeEnd;
  return view.highlightNearestExtract(view.player.x, view.player.z, s.gameMode ?? state.gameMode, $('#route-faction').value, fixed);
}

function currentTravelProfile(s) {
  if (!s?.travelProfile || s.travelProfile.mode !== (s.gameMode ?? state.gameMode) ||
      state.cfg?.personalEta === false || state.raidRole === 'scav' || $('#route-faction').value === 'scav') return null;
  return s.travelProfile.byMap?.[currentMapId()] || s.travelProfile;
}

let quickBusy = false, quickUndo, quickId = 0;
const radarGuide = createRadarGuide();
let guideSignature = null;
function publishRadarGuide() {
  const preview = radarGuide.preview(state.questEpoch);
  const signature = JSON.stringify(preview);
  if (guideSignature === signature) return;
  guideSignature = signature;
  api.setMiniGuide(preview);
}

function nearbyCompletionKeys(point) {
  if (state.leaderRoute || state.room?.status !== 'online' || !quest.checked.has(point.taskId)) return [];
  const members = questMembers();
  const owners = routeOwners(routeActive ? quest.pickRoute(members) : members, point.taskId, point.objectiveId);
  const now = Date.now();
  const keys = [];
  for (const { peerId } of owners) {
    if (!peerId) continue;
    const peer = state.room.peers.find(p => p.id === peerId);
    if (atSharedObjective(point, view.player, lastPosAt, peer, p => routeFloorKey(state.detail, p), now))
      keys.push(peerCompletionKey(peerId, point.objectiveId));
  }
  return keys;
}

const seenQuestNotices = new Map();
function applyQuestNotice(notice) {
  if (!quest.ui?.noticeCompletion || !notice || quickBusy || state.raidRole === 'scav' ||
      notice.mapId !== currentMapId() || notice.mode !== quest.progressMode || notice.at !== lastPosAt ||
      notice.at <= (state.lastQuestActionAt || 0) || Date.now() - notice.at > 5000 ||
      !['x', 'y', 'z'].every(axis => Number.isFinite(notice[axis]) && notice[axis] === view.player?.[axis])) return;
  const progress = quest.byMode?.[notice.mode];
  if (!progress || !quest.dump) return;
  const key = JSON.stringify([state.questEpoch, notice.kind, notice.title]);
  // 同一条浮动通知可连续出现在多张截图里，不能因走近另一处或刚撤销又计算一次。
  for (const [id, at] of seenQuestNotices) if (notice.at - at > 12000) seenQuestNotices.delete(id);
  if (seenQuestNotices.has(key)) return;
  seenQuestNotices.set(key, notice.at);
  const point = noticeTarget(notice, { tasks: quest.dump.tasks, progress,
    floor: p => routeFloorKey(state.detail, p), points: () => remainingRouteTaskPoints(notice.mapId, true) });
  if (point) return routeCommand('complete', null, point);
}

async function routeCommand(command, undoId, recognizedPoint = null) {
  if (['complete', 'undo', 'inactive', 'inspect'].includes(command)) state.lastQuestActionAt = Date.now();
  if (command.startsWith('guide-')) {
    const point = radarGuide.current()?.point;
    if (!point || point.spawnKey !== undoId) return;
    if (command === 'guide-inspect') handleRouteStop(point, 'inspect');
    else {
      if (command === 'guide-point') radarGuide.nextPoint();
      else radarGuide.cycle(command === 'guide-prev' ? -1 : 1);
      nearbySpawnCard?.showPage(radarGuide.current());
      publishRadarGuide();
    }
    return;
  }
  if (quickBusy) return;
  if (!recognizedPoint && routeActive && !state.leaderRoute && quickStops[0]?.kind === 'switch' &&
      ['complete', 'inspect', 'inactive'].includes(command)) {
    if (command !== 'complete') return api.routeNotice('拉闸后请用「已拉闸」确认');
    return confirmRouteSwitch(quickStops[0]);
  }
  if (!recognizedPoint && command === 'complete' && routeActive && !state.leaderRoute) {
    // 刚自动经过图例时，紧跟着的 F8 不能落到重排后的任务上。
    const recent = state.lastMarkerArrival;
    if (recent && recent.epoch === state.questEpoch && recent.map === currentMapId() && Date.now() - recent.at < 2000)
      return api.routeNotice('已到达 · ' + recent.label);
    const marker = quickStops[0] || directMarker;
    if (marker?.legendKey) return confirmMarkerArrival(marker);
  }
  if (command === 'inactive' && routeActive && !state.leaderRoute && quickStops[0]?.kind === 'story') {
    handleRouteStop(quickStops[0], 'task');
    return api.routeNotice('本局已跳过当前剧情阶段');
  }
  if (!recognizedPoint && routeActive && !state.leaderRoute && quickStops[0]?.kind === 'loot') {
    if (command === 'inspect') {
      handleRouteStop(quickStops[0], 'inspect');
      return api.routeNotice('物资刷点已排查');
    }
    if (command === 'complete') return api.routeNotice('物资刷点请用「已排查」');
  }
  if (['complete', 'inspect', 'inactive'].includes(command) && state.raidRole === 'scav') return;
  if (command === 'toggle') {
    if (state.leaderRoute) { toggleTaskRoute(); return api.routeNotice('已停止跟随队长'); }
    toggleTaskRoute();
    return api.routeNotice(routeActive ? '顺路已开启' : '顺路已关闭');
  }
  if (command === 'exit-only') {
    if (state.leaderRoute) return api.routeNotice('跟随队长时由队长调整终点');
    if (!routeActive) return api.routeNotice('请先开启顺路');
    if (directMarker) return api.routeNotice('正在导航到图例点，请先返回顺路路线');
    const toggle = $('#route-exit-only');
    toggle.click();
    return api.routeNotice(toggle.checked ? '仅撤离已开启' : '已恢复任务路线');
  }
  const progress = quest.byMode?.[quest.progressMode];
  if (!progress) return api.routeNotice('任务进度尚未就绪');
  quickBusy = true;
  try {
    if (command === 'undo') {
      if (!quickUndo || undoId !== quickUndo.id || quickUndo.progress !== progress ||
          quickUndo.epoch !== state.questEpoch || quickUndo.point.mapId !== currentMapId()) return;
      const { point, before } = quickUndo;
      if (quickUndo.storyKey) {
        if (quickUndo.checked !== story.checked || !story.checked.has(quickUndo.storyKey)) return;
        await saveRouteStoryStep(quickUndo.storyKey, false);
        quickUndo = null;
        return api.routeNotice('已撤销剧情阶段完成');
      }
      if (quickUndo.inactive) {
        const task = quest.tasksById.get(point.taskId);
        if (!task || !quest.hiddenObjectives.has(point.objectiveId) || quest.pausedObjectives?.has(point.objectiveId)) return;
        changeParticipation(task, [point.objectiveId], true);
        quickUndo = null;
        return api.routeNotice('已恢复本局参与 · ' + point.label);
      }
      if (quickUndo.peerSkipped) {
        if (!quest.peerSkipped.delete(point.objectiveId)) return;
        quickUndo = null;
        refreshPeerSkips();
        return api.routeNotice('已恢复队友目标');
      }
      if (quickUndo.skipped) {
        const { skipped, action } = quickUndo;
        if (skipped.some(key => routeStopDecisions.get(key) !== action)) return;
        for (const key of skipped) routeStopDecisions.delete(key);
        quickUndo = null;
        renderTaskRoute(true);
        return api.routeNotice('已恢复点位');
      }
      if (!progress.completedObjectives.has(point.objectiveId)) return;
      const keys = quickUndo.peerKeys;
      await setQuestItemSubmitted(point.taskId, point.objectiveId, before, true, true, () => {
        for (const key of keys || []) quest.peerSkipped.delete(key);
        if (keys?.length) rememberTaskRoute();
      });
      quickUndo = null;
      renderTaskRoute();
      return api.routeNotice('已撤销完成');
    }
    if (!['complete', 'inspect', 'inactive'].includes(command)) return;
    // 跟随只接管导航。队长广播的坐标、跟随前遗留的站点都不能当作自己的完成目标。
    if (state.leaderRoute && command !== 'complete') return api.routeNotice('跟随队长中，暂停跟随后可调整本人的路线');
    if (!routeActive && command !== 'complete') return api.routeNotice('请先开启顺路');
    const ownOnly = !routeActive || !!state.leaderRoute;
    if (ownOnly && !isRoutePoint(view.player)) return api.routeNotice('请先截图定位，再处理最近目标');
    // 顺路首站可达时保留队友和钥匙的顺序。宿舍楼梯间标过排查后，下一站可能已经在 219 米外。
    const floor = p => routeFloorKey(state.detail, p);
    let point = recognizedPoint || quickStops[0];
    if (!recognizedPoint && command === 'complete') {
      if (quickUndo?.autoAt && quickUndo.epoch === state.questEpoch && quickUndo.progress === progress &&
          quickUndo.point.mapId === currentMapId() && Date.now() - quickUndo.autoAt < 2000) {
        return api.routeNotice('截图已确认该目标 · 可撤销', quickUndo.id);
      }
      if (ownOnly) {
        point = quickObjective(remainingRouteTaskPoints(currentMapId(), true, true), view.player, floor);
      } else if (!point?.carryKey && quest.dump && !directMarker && view.player && !state.cfg?.routeTracking?.exitOnly &&
          ((!point?.objectiveId && point?.kind !== 'story') || completionBlocker(point, view.player, floor))) {
        const nearby = remainingRouteTaskPoints(currentMapId(), true, true)
          .filter(p => {
            const target = p.camera && p.original || p;
            return !p.carryKey && Math.hypot(target.x - view.player.x, target.z - view.player.z) <= 10;
          });
        point = quickObjective(nearby, view.player, floor) || point;
      }
    }
    if (point?.carryKey) {
      if (command === 'inspect' && point.mapId === currentMapId()) {
        handleRouteStop(point, 'inspect');
        return api.routeNotice('已跳过当前点 · ' + point.label);
      }
      return api.routeNotice(point.kind === 'search' ? '请在顺路栏确认是否找到钥匙' : '请在顺路栏确认已到门口');
    }
    if ((!point?.objectiveId && point?.kind !== 'story') || point.mapId !== currentMapId()) return api.routeNotice(!ownOnly
      ? '路线中没有待完成的任务目标' : '本图没有本人已接且可完成的目标');
    if (command === 'inspect') {
      if (!point.spawnKey) return;
      quickUndo = { point, progress, id: ++quickId, epoch: state.questEpoch, skipped: [point.spawnKey], action: 'skip' };
      routeStopDecisions.set(point.spawnKey, 'skip');
      renderTaskRoute(true);
      return api.routeNotice('已跳过当前点', quickUndo.id);
    }
    if (command === 'complete') {
      const blocked = completionBlocker(point, view.player, p => routeFloorKey(state.detail, p));
      if (blocked) {
        const name = point.kind === 'story' ? '剧情 · ' + point.taskName : quest.tasksById?.get(point.taskId)?.name;
        return api.routeNotice(name ? name + ' · ' + blocked : blocked);
      }
    }
    if (point.kind === 'story') {
      if (point.peerOnly) return api.routeNotice('仅队友的剧情阶段，可用「已排查」跳过点位');
      const stage = story.progressMode === quest.progressMode && trackedStoryStages().find(({ sl, step }) =>
        sl.id === point.storyId && 'story:' + step.objId === point.taskId);
      if (!stage || stage.step.kind === 'choice') return api.routeNotice('请在剧情任务中核对当前阶段和分支');
      const record = { point, progress, id: ++quickId, epoch: state.questEpoch,
        checked: story.checked, storyKey: storyKey(stage.sl, stage.step) };
      await saveRouteStoryStep(record.storyKey, true);
      if (record.epoch !== state.questEpoch || record.checked !== story.checked || !story.checked.has(record.storyKey)) return;
      quickUndo = record;
      return api.routeNotice('剧情 · ' + stage.sl.name + ' · 第 ' + (stage.index + 1) + ' 阶段已完成', record.id);
    }
    if (point.peerOnly) {
      quickUndo = { point, progress, id: ++quickId, epoch: state.questEpoch, peerSkipped: true };
      quest.peerSkipped.add(point.objectiveId);
      refreshPeerSkips();
      return api.routeNotice('仅本机跳过队友目标', quickUndo.id);
    }
    const task = quest.tasksById.get(point.taskId);
    const obj = task?.objectives?.find(o => o.id === point.objectiveId);
    if (!obj || progress.completedObjectives.has(obj.id) || blockPrestigeTask(point.taskId)) return;
    // 常规档另有全厂房的累计击杀。机位安放后的再次按键不能直接勾满 15 次。
    if (command === 'complete' && task.cameraGuide && obj.type === 'shoot')
      return api.routeNotice(task.name + ' · 请在任务详情中核对击杀进度');
    if (command === 'inactive') {
      if (quest.hiddenObjectives.has(obj.id) || quest.pausedObjectives?.has(obj.id)) return;
      quickUndo = { point, progress, id: ++quickId, epoch: state.questEpoch, inactive: true };
      changeParticipation(task, [obj.id], false);
      return api.routeNotice('本局不参与 · ' + point.label, quickUndo.id);
    }
    const record = { point, progress, before: objectiveCount(progress, obj), id: ++quickId, epoch: state.questEpoch };
    const keys = nearbyCompletionKeys(point);
    await setQuestItemSubmitted(point.taskId, obj.id, true, true, true, () => {
      if (!keys.length || !progress.completedObjectives.has(obj.id) || point.mapId !== currentMapId()) return;
      record.peerKeys = keys.filter(key => !quest.peerSkipped.has(key));
      for (const key of record.peerKeys) quest.peerSkipped.add(key);
      rememberTaskRoute();
    });
    if (record.epoch !== state.questEpoch || !progress.completedObjectives.has(obj.id)) return;
    if (recognizedPoint) record.autoAt = Date.now();
    quickUndo = record;
    renderTaskRoute();
    const label = (recognizedPoint ? '截图识别 · ' : '') + routeCompletionLabel(task, obj, progress.completedObjectives);
    const count = record.peerKeys?.length;
    return api.routeNotice(count ? label + ' · 本机同步 ' + count + ' 名附近队友' : label, record.id);
  } catch {
    return api.routeNotice('任务目标保存失败，请重试');
  } finally { quickBusy = false; }
}

async function saveRouteStoryStep(key, complete) {
  // 顺路只处理当前未完成阶段。撤销只还原本次勾选，不能级联抹掉日志已确认的后续阶段。
  const checked = story.checked;
  if (complete) checked.add(key); else checked.delete(key);
  try {
    await saveStoryCfg(true);
  } catch (error) {
    if (complete) checked.delete(key); else checked.add(key);
    if (story.checked === checked) refreshStoryProgressView();
    throw error;
  }
  if (story.checked === checked) refreshStoryProgressView(true);
}

let routeActive = false;
let routeNextKey = '';
let directMarker = null;
const routeMarkers = new Map();
let routeMemoryEpoch = null;
let quickStops = [];
let routeStart = null;
let localRouteSignature = null;
let routeHudMap = null, routeHudSignature = null;
let routeEnd;
let routeOptions = [];
let lastRoutePositionKey = null;
let nextRouteStop = null;
let nearbyTimer = null;
const spawnGuideCache = new Map();
function spawnGuide(task, objective, mapId, ordinal, count, markerId) {
  const html = guideOf(task.id)?.guideHtml;
  if (!html || !objective) return [];
  const key = [mapId, task.id, objective.id, ordinal, count, markerId].join(':');
  if (!spawnGuideCache.has(key)) spawnGuideCache.set(key, guideSpawnImages(html, mapId, objective.text, ordinal, count, markerId, task));
  return spawnGuideCache.get(key);
}
let nearbySpawnCard = null;
const routeStopDecisions = new Map();
const skippedRouteTasks = new Set();

function markerDestination(m) {
  const point = { ...routePoint(m, markerName(m)), locationHint:m.wikiDetails?.description, group: m.group, sourceId:m.sourceId || m.label };
  return { ...point, legendKey: markerKey(point) };
}

function confirmMarkerArrival(point) {
  const blocked = markerArrivalBlocker(point, view.player, p => routeFloorKey(state.detail, p));
  if (blocked) return api.routeNotice(blocked);
  if (directMarker) {
    directMarker = null;
    if (!state.cfg?.routeTracking?.enabled) {
      clearTaskRoute('arrived');
      return api.routeNotice('已到达 · ' + point.label);
    }
  } else if (!routeMarkers.delete(point.legendKey)) return;
  renderTaskRoute(true);
  return api.routeNotice('已到达 · ' + point.label);
}

function navigateMarker(marker, via) {
  if (!state.detail || !isRoutePoint(marker) || !fixedLegendGroup(marker.group)) return;
  if (view.drawMode) return storyToast('请先退出绘制模式');
  const point = markerDestination(marker);
  if (via) {
    if (routeMarkers.size >= 32 && !routeMarkers.has(markerKey(point))) return storyToast('本局最多添加 32 个图例点位');
    routeMarkers.set(markerKey(point), point);
    $('#route-exit-only').checked = false;
  }
  directMarker = via ? null : point;
  $('#route-summary').classList.remove('folded');
  $('#route-fold').setAttribute('aria-expanded', 'true');
  $('#route-fold').textContent = '折叠';
  startTaskRoute();
  storyToast((via ? '顺路途经 · ' : '直接导航 · ') + point.label);
}

function renderMarkerStops() {
  const box = $('#route-markers');
  $('#route-summary').classList.toggle('direct', !!directMarker);
  const points = directMarker ? [directMarker] : [...routeMarkers.values()];
  box.hidden = !points.length;
  if (!points.length) {
    if (box.dataset.points) {
      delete box.dataset.points;
      box.replaceChildren();
    }
    return;
  }
  const resume = directMarker && state.cfg?.routeTracking?.enabled;
  const signature = JSON.stringify([!!directMarker, !!resume, points]);
  if (box.dataset.points === signature) return;
  box.dataset.points = signature;
  const buttons = points.map(point => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = directMarker ? '转为顺路导航' : point.label + ' ×';
    button.title = directMarker ? '途经此点，继续规划任务和撤离' : '从顺路中移除 · ' + point.label;
    button.onclick = () => {
      if (directMarker) return navigateMarker(point, true);
      routeMarkers.delete(markerKey(point));
      renderTaskRoute(true);
    };
    return button;
  });
  if (resume) {
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = '返回原路线';
    back.onclick = () => { directMarker = null; renderTaskRoute(true); };
    buttons.push(back);
  }
  box.replaceChildren(...buttons);
}

// 仅在用户操作后写入，避免每张定位图都保存，或用加载途中的空列表覆盖重连记录。
function rememberTaskRoute(enabled = state.cfg?.routeTracking?.enabled === true) {
  if (!api.saveRouteMemory || BIGMAP || routeMemoryEpoch == null || routeMemoryEpoch !== state.questEpoch ||
      currentMapId() !== lastMainState?.mapId) return;
  const prefs = { enabled, exitOnly: $('#route-exit-only').checked, tasksOnly: routeEnd === null };
  state.cfg.routeTracking = prefs;
  const t = selectedQuestTarget;
  const point = t?.point;
  api.saveRouteMemory({
    ...prefs, epoch: state.questEpoch, map: currentMapId(), members: quest.pickRoute.selection(),
    target: enabled && t && !t.preview && { taskId: t.taskId, index: t.index, mapId: t.mapId,
      point: point && { x: point.x, y: point.y, z: point.z, markerId: point.markerId } },
    start: (enabled || directMarker) && !isRoutePoint(view.player) ? routeStart : null,
    markers: [...routeMarkers.values()], direct: directMarker,
    end: routeEnd === null ? 'none' : routeEnd?.exitKey ?? 'auto',
    decisions: [...routeStopDecisions], skipped: [...skippedRouteTasks], peerSkipped: [...quest.peerSkipped],
  }).catch(error => console.warn('顺路跟踪保存失败', error));
}

function restoreTaskRoute(s) {
  if (BIGMAP || !s.mapId || currentMapId() !== s.mapId || s.questEpoch !== state.questEpoch) return;
  const prefs = state.cfg.routeTracking;
  if (routeMemoryEpoch !== s.questEpoch) {
    routeMemoryEpoch = s.questEpoch;
    const saved = s.raidMapId === s.mapId && s.routeResume?.map === s.mapId ? s.routeResume : null;
    $('#route-exit-only').checked = prefs?.exitOnly === true;
    routeEnd = prefs?.tasksOnly && !prefs.exitOnly ? null : undefined;
    const members = s.trackedMembers !== undefined ? s.trackedMembers : saved ? saved.members : null;
    const previousMembers = quest.pickRoute.selection();
    quest.pickRoute.restore(members);
    if (quest.dump && JSON.stringify(previousMembers) !== JSON.stringify(members)) {
      refreshQuests({ roomOnly: true });
    }
    for (const [key, action] of saved?.decisions || []) routeStopDecisions.set(key, action);
    for (const task of saved?.skipped || []) skippedRouteTasks.add(task);
    if (saved && (prefs?.enabled || saved.direct)) {
      // 不把存档里的名称或任意坐标当导航目标，更新数据后仍须能在本图找到。
      const find = ref => fixedLegendGroup(ref.group) && view.markersOfGroup(ref.group, true)
        .find(m => markerKey(m) === markerKey(ref));
      for (const ref of saved.markers || []) {
        const m = find(ref);
        if (m) routeMarkers.set(markerKey(m), markerDestination(m));
      }
      const direct = saved.direct && find(saved.direct);
      if (direct) directMarker = markerDestination(direct);
      if (saved.end !== 'none' && saved.end !== 'auto') routeEnd = { exitKey: saved.end };
      if (routeEnd) refreshRouteOptions();
      if (saved.start && !isRoutePoint(view.player)) routeStart = routePoint(saved.start, '手选起点');
      const t = saved.target;
      if (t) {
        selectedQuestTarget = { ...t, key: questLocationKey(s.mapId, t.point, { id: t.taskId }, t) };
        if (t.point) view.setQuestFocus({ ...t.point, label: quest.tasksById?.get(t.taskId)?.name || '任务目标' });
        syncQuestLocationButtons(false);
      }
    }
  }
  // 等本局第一次定位，不自动进入手选起点模式，避免截走地图点击。
  if ((prefs?.enabled || directMarker) && !routeActive && (routeStart || (s.raidMapId === s.mapId && isRoutePoint(view.player)))) {
    setTaskRouteVisible(true);
    lastRoutePositionKey = undefined;
    if (routeStart) renderTaskRoute();
  }
}

function refreshPeerSkips() {
  rememberTaskRoute();
  refreshQuests({ roomOnly: true });
  refreshQuestCardForMap(true);
}

function confirmRouteSwitch(point) {
  // 路过不能证明已经操作，允许队友代拉后本人在远处确认。换局沿用顺路的隔离及重置规则。
  if (!routeActive || state.leaderRoute || point?.mapId !== currentMapId() ||
      point.kind !== 'switch' || point.spawnKey !== quickStops[0]?.spawnKey) return;
  if (point.viaKey) routeMarkers.delete(point.viaKey);
  handleRouteStop(point, 'inspect');
  return api.routeNotice('已确认 · ' + point.label);
}

function handleRouteStop(point, action) {
  if (!point?.spawnKey || point.mapId !== currentMapId()) return;
  if (point.pickup && point.kind === 'search') {
    declinedPickups.add(point.carryKey);
    searchKeys.delete(point.carryKey);
    syncKeySearch();
    renderQuestCarry();
    return;
  }
  if (point.carryKey && point.kind === 'door') {
    foundKeys.delete(point.carryKey);
    renderQuestCarry();
    return;
  }
  if (action === 'task') skippedRouteTasks.add(point.taskId);
  else routeStopDecisions.set(point.spawnKey, action);
  renderTaskRoute(true);
}

async function completeRouteObjective(point) {
  if (point?.kind === 'switch') return confirmRouteSwitch(point);
  if (point?.legendKey) return routeCommand('complete');
  if (point?.kind === 'search' && point.carryKey && point.mapId === currentMapId()) {
    updateCarried(point.carryKey, 1);
    return;
  }
  if (!point?.objectiveId || point.peerOnly || point.mapId !== currentMapId()) return;
  const button = $('#route-complete');
  if (button.disabled) return;
  button.disabled = true;
  try {
    await setQuestItemSubmitted(point.taskId, point.objectiveId, true, true);
    showQuestNotice(`已完成目标 · ${point.label}`);
  } catch {
    showQuestNotice('任务目标进度保存失败，请重试');
  } finally {
    button.disabled = false;
  }
}

function trackingMembers() {
  return [...questMembers(), ...offlineQuestMembers(state.room, quest.progressMode, quest.ui.showPeerSync)];
}

function restoreMemberSelection() {
  const scope = state.room?.questScope;
  if (!scope || !quest.pickPeers || quest.jumpFilters) return;
  const all = trackingMembers();
  const signature = JSON.stringify([scope,quest.progressMode,all.map(m=>m.id)]);
  if (signature === quest.memberSignature) return;
  quest.memberSignature = signature;
  try {
    const excluded = JSON.parse(localStorage.getItem('sunmap.members.'+scope) || '[]');
    quest.pickPeers.restore(rememberedMembers(excluded,all));
  } catch { quest.pickPeers.restore(null); }
}

function questMembers(routeMapId = null) {
  const selfId = state.room?.self?.id;
  const badges = roomMemberBadges(selfId, state.room?.peers, state.room?.self?.memberMark);
  const members = [{ id: 'self', name: '我', badge: badges.get(selfId), color: memberColorValue(state.cfg?.memberColor) || SELF_MEMBER_COLOR,
    options: { checked: quest.checked, doneIds: questLine.done, hiddenObjectives: questSuppressedObjectives() } }];
  const peers = sharingPeers(state.room);
  // 只共享剧情的队友没有支线 ID，也应出现在本图顺路的成员选择里。
  if (routeMapId && view.detail?.id === routeMapId && state.room?.peers?.length) {
    const storyPeers = new Set((quest.storyMarkers || []).flatMap(r => r.peers));
    for (const peer of state.room.peers) {
      if (peer.id !== selfId && peer.sharing?.tasks !== false && storyPeers.has(peer.id) && !peers.includes(peer)) peers.push(peer);
    }
  }
  for (const peer of sortPeers(peers)) {
    members.push({ id: 'peer:' + peer.id, peerId: peer.id, name: peerNameOf(peer.id), badge: badges.get(peer.id), color: effectiveMemberColor(peer),
      options: { checked: new Set(state.room.quests?.[peer.id]), hiddenObjectives: peerObjectiveMask(peer, quest.peerSkipped) } });
  }
  return members;
}

function remainingRouteTaskPoints(mapId, selfOnly = false, manual = false) {
  // 已排查只从导航移除，不能吞掉刚触发的目标。明确跳过的点仍不参与快捷完成。
  const excluded = key => routeStopDecisions.has(key) && !(manual && selfOnly && routeStopDecisions.get(key) === 'inspect');
  let keys;
  const members = selfOnly ? questMembers().filter(m => m.id === 'self') : quest.pickRoute(questMembers(mapId));
  const self = members.find(m => m.id === 'self');
  const points = new Map();
  for (const task of quest.dump?.tasks || []) {
    if (skippedRouteTasks.has(task.id)) continue;
    const checked = members.some(m => m.options.checked.has(task.id));
    const selected = !selfOnly && self && selectedQuestTarget?.mapId === mapId && selectedQuestTarget.taskId === task.id &&
      !selectedQuestTarget.preview && !questLine.done.has(task.id)
      ? selectedQuestTarget : null;
    if (!checked && !selected) continue;
    let owners;
    const add = (point, objective, index, isSpawn, ordinal = null, count = 1) => {
      if (!isRoutePoint(point)) return;
      const baseKey = taskSpawnKey(mapId, task.id, objective?.id || index, point);
      // 「城市的解药」第 2、5 处同坐标但照片不同。保留旧版整点跳过，新排查只作用于所选标记。
      if (excluded(baseKey)) return;
      const sharedSpot = isSpawn && point.markerId && objective.spots?.some(p => p.map === mapId &&
        p.markerId && p.markerId !== point.markerId && p.x === point.x && p.y === point.y && p.z === point.z);
      const spawnKey = sharedSpot ? baseKey + ':' + point.markerId : baseKey;
      if ((sharedSpot && excluded(spawnKey)) || points.has(spawnKey)) return;
      const shared = owners.some(m => m.peerId);
      const marks = shared ? memberMarks(owners) : '';
      // 路线跨窗口、跨客户端只传文本。给手填号留出明确边界，避免把“1 号门”的 1 当队号。
      const prefix = marks && !/^(?:[①-⑳]|\[\d+\])+$/u.test(marks) ? '〔' + marks + '〕'
        : marks || (shared ? owners.map(m => m.name).join('、') : '');
      const label = (prefix ? prefix + ' ' : '') + (objective?.text || task.name);
      const guideMarker = point.zoneGuideMarker || point.plantGuideMarker;
      const images = point.imageUrls?.length ? point.imageUrls : point.imageUrl ? [point.imageUrl] : isSpawn || guideMarker || state.cfg.miniSpawnGuide
        ? spawnGuide(task, objective, mapId, ordinal ?? 1, count, point.markerId || guideMarker) : [];
      let target = routeTarget(mapId, point, view.scene || state.cfg?.routeUseDelta);
      // 导航停在桶架外的实测站位，保留任务区中心供原有标定和进度键使用。
      if ((point.camera === 1 || point.camera === 4) && !target.original) {
        const { x, y, z } = cameraPath(point.camera).at(-1);
        target = { ...point, x, y, z, original:{ x:point.x, y:point.y, z:point.z } };
      }
      const stop = { ...routePoint(target, ordinal == null || count === 1 ? label : `${label} · 点位${ordinal}`),
        // 临时路线在完成当前定位后要接续到原始标记，不能用校正后的落脚点反查。
        ...(selected && routeActive && !self.options.checked.has(task.id) && { routeFocus:{ index, point } }),
        ...(target.original && { original:target.original }),
        ...(point.camera && { camera:point.camera }),
        ...(manual && selfOnly && objective?.type === 'visit' && !optionalObjective(objective) &&
          !(objective.count > 1) && point.outline && !target.original && { visitArea:point }),
        spawnKey, taskId: task.id, taskName:task.name, objectiveId: objective?.id, mapId, isSpawn, peerOnly: !owners.includes(self),
        locationHint:point.locationHint || point.wikiDetails?.description,
        plantGuide: Boolean(guideMarker && images.length),
        images, imageUrl: images[0] || null };
      if (stop.entrancePoint?.source === 'auto-lock') {
        stop.entrancePoint = teamEntrance(stop.entrancePoint, keys ||= selectedCarry(state.room, mapId, members, quest.carried),
          pid => members.find(m => m.peerId === pid)?.badge || peerNameOf(pid));
        const companions = stop.entrancePoint.companions;
        if (companions?.length) stop.label += ' · 请队友' + companions.join('、') + '开门';
      }
      points.set(spawnKey, stop.entrancePoint?.locked ? withEntrance(stop) : stop);
    };
    (task.objectives || []).forEach((objective, index) => {
      if (!objective || (!quest.ui.showOptional && optionalObjective(objective))) return;
      owners = routeOwners(members, task.id, objective.id);
      // 定位决定高亮哪一处。开启顺路时临时纳入整项任务，不改变已接列表和队友进度。
      const focused = selected?.index === index;
      if (selected && (routeActive || focused) && !self.options.hiddenObjectives.has(objective.id) && !owners.includes(self)) owners.unshift(self);
      if (!owners.length) return;
      // 手动指定击杀目标时，仅为这一目标展开本图全部候选区域，不改变其他任务的筛选。
      const showKill = quest.ui.showKill || (focused && selected.point && routeActive && owners.includes(self));
      const { zones, spots } = taskLocation({ objectives: [objective] }, mapId, { showKill, showOptional: quest.ui.showOptional });
      zones.forEach((point, ordinal) => add(point, objective, index, false, ordinal + 1, zones.length));
      spots.forEach((point, ordinal) => add(point, objective, index, true, ordinal + 1, spots.length));
      // 恢复路线时定位坐标是副本，不能因引用不同把同坐标的独立刷点再加一遍。
      if (focused && selected.point && owners.includes(self) && !spots.some(p =>
        p.x === selected.point.x && p.z === selected.point.z && (p.y ?? null) === (selected.point.y ?? null))) {
        add(selected.point, objective, index, false);
      }
    });
  }
  // 剧情图层已按已接、分支、当前阶段和本局参与筛过。F8 可独立于路线找本人剧情，截图黄字仍只匹配支线。
  // 行动任务的随机物资与任选撤离点是候选，不能把所有可能的点串成必经路线。
  if (view.detail?.id === mapId && (selfOnly ? manual : routeActive)) {
    for (const row of quest.storyMarkers || []) {
      if (skippedRouteTasks.has(row.id)) continue;
      const owners = members.filter(m => m.id === 'self' ? row.mine : row.peers.includes(m.peerId));
      if (!owners.length) continue;
      const marks = owners.some(m => m.peerId) && memberMarks(owners);
      const locations = [...row.zones, ...row.spots];
      locations.forEach((point, index) => {
        if (!isRoutePoint(point)) return;
        const spawnKey = taskSpawnKey(mapId, row.id, row.stage.step.objId, point);
        if (excluded(spawnKey) || points.has(spawnKey)) return;
        const label = (marks ? marks + ' ' : '') + row.label + (locations.length > 1 ? ' · 点位' + (index + 1) : '');
        const target = routeTarget(mapId, point, view.scene || state.cfg?.routeUseDelta);
        points.set(spawnKey, { ...routePoint(target, label), kind:'story', spawnKey, taskId:row.id,
          storyId:row.stage.sl.id, taskName:row.stage.sl.name, mapId, peerOnly:!owners.includes(self), isSpawn:row.stage.item });
      });
    }
  }
  return [...points.values()];
}

function toggleTaskRoute() {
  if (state.leaderRoute) return api.roomRoute('follow', false);
  routeActive ? clearTaskRoute() : startTaskRoute();
}

async function startPersonalRoute() {
  if (!await api.roomRoute('follow', false)) return;
  // 成员筛选也用于本图要带和队友需求，脱离跟随只切换导航来源。
  startTaskRoute();
}

function syncRouteLeader(s) {
  const room = state.room;
  const selector = $('#route-leader');
  const supported = room?.status === 'online' && room.caps?.includes('route-leader');
  selector.hidden = !supported;
  const id = supported && room.leaderId;
  const mine = id && room.self?.id === id;
  const peers = room?.peers || [];
  const leader = peers.find(p => p.id === id);
  const name = mine ? '我' : leader ? peerNameOf(id) : id ? '暂离' : '待定';
  const canShare = !state.cfg.privateQuests && state.cfg.room?.shareQuests !== false && state.cfg.room?.sharePos !== false;
  const requests = room?.caps?.includes('leader-request') ? room.leaderRequests || [] : null;
  const signature = supported && JSON.stringify([id, name, requests, room.hostId, room.followLeader, state.roomMembersSig, canShare,
    peers.map(p => [p.routeCap, p.personalRouteCap]), room.squadRoute?.mapId, currentMapId()]);
  if (signature !== state.leaderMenuKey) {
    state.leaderMenuKey = signature;
    selector.replaceChildren();
    if (supported) {
      const paused = mine ? !canShare : room.followLeader === false;
      const pending = requests?.includes(room.self?.id);
      const hint = mine && requests?.length ? ' · ' + requests.length + ' 人申请' : pending ? ' · 申请中' : '';
      selector.add(new Option('队长 · ' + name + hint + (paused ? (mine ? '（暂停）' : '（独走）') : ''), ''));
      if (id && !mine && requests) selector.add(new Option(pending ? '撤回申请' : '申请成为队长', pending ? 'cancel' : 'request'));
      selector.title = !id ? '等待服务端指定队长。共享路线需要同时开启位置和任务共享。'
        : mine ? '队长可移交给在线成员。关闭位置或任务共享时暂停发送路线。'
        : room.squadRoute && room.squadRoute.mapId !== currentMapId() ? '队长在其他地图，切到同图后跟随' : '跟随队长的顺路路线，可随时暂停';
      if (id && !mine) {
        const shared = canShare && room.caps.includes('personal-route') && leader?.personalRouteCap;
        selector.title = (paused ? '正在独立规划，可恢复跟随。' : selector.title + '。') +
          (shared ? '独走时个人路线仅队长可见。' : '个人路线仅本机可见。');
        selector.add(new Option(paused ? '恢复跟随' : '脱离跟随 · 个人顺路', paused ? 'follow:on' : 'follow:off'));
      }
      if (mine || (id && !leader?.routeCap && room.hostId === room.self?.id)) {
        if (!mine) selector.add(new Option('由我接任', 'transfer:' + room.self.id));
        for (const p of sortPeers(peers)) if (p.routeCap && p.id !== id) {
          const applied = requests?.includes(p.id);
          selector.add(new Option((applied ? '同意移交给 ' : '移交给 ') + peerNameOf(p.id), 'transfer:' + p.id));
          if (applied) selector.add(new Option('拒绝 ' + peerNameOf(p.id) + ' 的申请', 'decline:' + p.id));
        }
      }
    }
  }
  const incoming = s.leaderRoute?.mapId === currentMapId() ? s.leaderRoute : null;
  const key = incoming && JSON.stringify([id, name, incoming]);
  if (state.leaderRouteKey === key) return;
  const previous = state.leaderRoute;
  state.leaderRoute = incoming;
  state.leaderRouteKey = key;
  if (!previous && !incoming) return;
  $('#route-summary').classList.toggle('following', !!incoming);
  $('#route-clear').textContent = incoming ? '改走个人路线' : '清除路线';
  if (incoming) view.cancelRouteStartPick('replaced');
  else if (previous) view.clearRoute('leader-change');
  setTaskRouteVisible(routeActive);
  renderTaskRoute();
}

function showRouteLocation(point) {
  const el = $('#route-location');
  const { title, name } = point ? routeHeading(point, state.detail?.name, point.passage ? 22 : 30) : { title:'', name:'' };
  const floor = point && state.detail?.layers?.length > 1 && Number.isFinite(point.y)
    ? currentFloor(state.detail, point.original || point) : '';
  const hint = point?.locationHint && shortLocation(point.locationHint);
  const text = hint && !title.includes(hint) ? hint
    : floor && !/^(地面层|其他楼层|地面)$/.test(floor) && !title.includes(floor) ? floor : '';
  el.hidden = !text;
  el.textContent = text;
  const detail = name && !text.includes(name) ? name : '';
  $('#route-name').textContent = detail ? (text ? ' · ' : '') + detail : '';
  $('#route-details').hidden = !text && !detail;
  return title;
}

function publishRouteHud(mapId) {
  if (!api.setRouteHud || BIGMAP) return;
  routeHudMap = mapId;
  const title = mapId && mapId === currentMapId() && state.cfg?.routeHudEnabled && $('#route-status').dataset.text;
  const payload = title ? { mapId, title, detail:$('#route-details').textContent } : null;
  // 定位和速度刷新不影响这两行。同一目标不重复发送，也不能让旧请求失败抹掉新目标。
  const signature = payload && JSON.stringify(payload);
  if (signature === routeHudSignature) return;
  routeHudSignature = signature;
  const retry = () => { if (routeHudSignature === signature) routeHudSignature = undefined; };
  Promise.resolve(api.setRouteHud(payload)).then(ok => { if (ok === false) retry(); }, retry);
}

function showLeaderRoute(route, tasks = []) {
  const target = route.points[1];
  const matches = tasks.filter(p=>p.x === target.x && p.z === target.z && p.y === target.y);
  const brief = showRouteLocation(matches.length === 1 ? { ...matches[0], label:target.label } : target) || '路线点';
  const distance = isRoutePoint(view.player)
    ? ' · 距你 ' + Math.round(Math.hypot(target.x - view.player.x, target.z - view.player.z)) + ' 米' : '';
  const status = $('#route-status');
  const leader = peerNameOf(state.room.leaderId);
  status.title = '跟随 ' + leader + ' · 下一站 ' + (target.label || '路线点');
  status.dataset.text = status.textContent = '跟随 ' + (view.memberBadges?.get(state.room.leaderId) || leader) + ' → ' + brief;
  if (view.mapMembers?.length) renderRouteMarks(status, view.mapMembers, brief, state.room.leaderId);
  publishRouteHud(route.mapId);
  const metrics = $('#route-metrics');
  metrics.hidden = false;
  metrics.textContent = '剩余 ' + (route.points.length - 1) + ' 站' + distance;
  view.setRoute(route, { mode:state.cfg?.routeDisplayMode, onCancel: reason => {
    if (reason === 'escape') api.roomRoute('follow', false);
  } });
}

function setTaskRouteVisible(active) {
  routeActive = active;
  active = active || !!state.leaderRoute;
  $('#route-summary').hidden = !active;
  if (!active && api.setRouteHud) publishRouteHud(null);
  const button = $('#btn-route');
  button.setAttribute('aria-pressed', String(active));
  button.classList.toggle('active', active);
  $('#info-route-end')?.syncExit?.();
}

function clearTaskRoute(reason) {
  if (!routeActive) return;
  if (reason !== 'position-lost') {
    directMarker = null;
    routeMarkers.clear();
  }
  quickStops = [];
  routeNextKey = '';
  $('#route-next').hidden = true;
  routeStart = null;
  // 「仅规划任务」是模式，关闭时只解除具体出口。
  if (reason !== 'position-lost' && routeEnd !== null) routeEnd = undefined;
  nextRouteStop = null;
  const endSelect = $('#route-end');
  endSelect.value = 'auto';
  endSelect.options[0].textContent = '自动选出口';
  routeOptions = [];
  delete endSelect.dataset.options;
  endSelect.options.length = 2;
  setTaskRouteVisible(false);
  if (reason !== 'map-change' && reason !== 'position-lost') rememberTaskRoute(false);
  view.cancelRouteStartPick();
  view.clearRoute();
  publishLocalRoute(null);
  if (api.setMiniGuide) renderTaskRoute();
}

function publishLocalRoute(route) {
  const signature = route ? JSON.stringify(route) : null;
  if (signature === localRouteSignature || typeof api.setLocalRoute !== 'function') return;
  localRouteSignature = signature;
  const rejected = () => {
    if (localRouteSignature === signature) localRouteSignature = null;
  };
  Promise.resolve(api.setLocalRoute(route, state.questEpoch)).then(accepted => {
    if (accepted === false) rejected();
  }, rejected);
}

function routePoint(point, label) {
  const y = Number.isFinite(point.y) ? point.y
    : Number.isFinite(point.top) && Number.isFinite(point.bottom) ? (point.top + point.bottom) / 2 : undefined;
  // Use the layer key for routing; translated floor labels are only for display.
  const floor = routeFloorKey(state.detail, { ...point, y });
  return { x: point.x, z: point.z, y, floor, label,
    ...(isRoutePoint(point.entrancePoint) && {entrancePoint:point.entrancePoint}) };
}

function startTaskRoute() {
  if (!state.detail || view.drawMode) return;
  if (state.room?.status === 'online' && state.room.caps?.includes('route-leader')) {
    if (state.leaderRoute) api.roomRoute('follow', false);
    if (!state.room.leaderId && !directMarker && !state.room.caps.includes('room-leader')) {
      if (state.cfg.privateQuests || state.cfg.room?.sharePos === false || state.cfg.room?.shareQuests === false)
        storyToast('当前仅本机规划，共享路线需要开启位置和任务共享');
      else api.roomRoute('claim');
    }
  }
  setTaskRouteVisible(true);
  rememberTaskRoute(directMarker ? undefined : true);
  quest.pickRoute(questMembers(state.detail.id));
  if (!routeStart) refreshRouteOptions();
  if (isRoutePoint(view.player)) {
    routeStart = routePoint(view.player, '当前位置');
    renderTaskRoute();
  } else if (!routeStart) {
    renderMarkerStops();
    $('#route-metrics').hidden = true;
    showRouteLocation(null);
    const status = $('#route-status');
    status.title = (directMarker ? directMarker.label + ' · ' : '') + '暂无当前位置 · 点击地图空白处选取起点';
    status.dataset.text = status.textContent = (directMarker ? compactRouteLabel(directMarker.label) + ' · ' : '') + '点地图选取起点';
    publishRouteHud(null);
    if (!view.beginRouteStartPick(point => {
      routeStart = routePoint(point, '手选起点');
      renderTaskRoute(true);
    }, reason => { if (reason !== 'position' && reason !== 'replaced') clearTaskRoute(reason); })) clearTaskRoute();
  } else {
    renderTaskRoute();
  }
}

function renderTaskRoute(remember = false, checkMarkerArrival = false) {
  if (!state.detail) return;
  if (remember) rememberTaskRoute();
  const mapId = currentMapId();
  const tasks = state.raidRole !== 'scav' && (((nearbySpawnCard || state.cfg?.miniSpawnGuide) && view.player) || routeActive)
    ? remainingRouteTaskPoints(mapId) : [];
  if (nearbySpawnCard) nearbySpawnCard.update(nearbyTimer || state.cfg.nearbyReminders === false ? [] : nearbyTaskSpawns({
    position: view.player, detail: state.detail, limit: Infinity, points: tasks.filter(point => point.isSpawn || point.plantGuide),
  }));
  if (state.leaderRoute?.mapId === mapId) showLeaderRoute(state.leaderRoute, tasks);
  else if (routeActive) {
    const { extracts, faction } = refreshRouteOptions();
    const exitOnly = $('#route-exit-only').checked;
    const adjust = p => (view.scene || state.cfg?.routeUseDelta) ? routeTarget(mapId, p, true) : p;
    const loot = lootRoute.plan(routeStart, tasks, routeStopDecisions, exitOnly || directMarker);
    $('#info-route-end')?.syncExit?.();
    if (checkMarkerArrival && !directMarker && !exitOnly && !loot.only && routeMarkers.size) {
      const floor = p => routeFloorKey(state.detail, p);
      let arrived;
      for (const [key, marker] of routeMarkers) {
        if (markerArrivalBlocker(adjust(marker), view.player, floor, true)) continue;
        routeMarkers.delete(key);
        arrived = marker;
      }
      if (arrived) {
        state.lastMarkerArrival = { at: Date.now(), map: mapId, epoch: state.questEpoch, label: arrived.label };
        rememberTaskRoute();
        api.routeNotice('已到达 · ' + arrived.label);
      }
    }
    renderMarkerStops();
    const step = routeStart && !exitOnly && !directMarker && !loot.only && state.raidRole !== 'scav' && quest.keyRoutes?.length
      ? keyRouteStep({ plans: quest.keyRoutes, tasks, start: routeStart, mapId, decisions: routeStopDecisions,
        spawns: view.markersOfGroup('wikiKey', true), locks: view.markersOfGroup('lock', true) }) : null;
    const terrainMap = state.cfg?.routeDisplayMode === 'direction' ? null : mapId;
    const waypoints = loot.only ? [] : [...(step?.tasks || tasks), ...[...routeMarkers.values()].map(adjust)];
    waypoints.push(...loot.stops.map(adjust));
    const first = !directMarker && !exitOnly && routeNextKey
      ? waypoints.find(p => (p.spawnKey || p.legendKey) === routeNextKey && !p.entrancePoint?.locked) : null;
    if (!first) routeNextKey = '';
    const plan = routeStart && planRoute(directMarker
      ? { start: routeStart, end: adjust(directMarker), mapId: terrainMap }
      : { start: routeStart, mapId: terrainMap,
        tasks: waypoints, first,
        extracts, faction, end: loot.only ? null : routeEnd, exitOnly,
        extractPreferences: state.cfg?.extractPreferences });
    if (plan) drawRoutePlan(addRouteKeys(plan,step,p=>routePoint(adjust(p),p.label),terrainMap,first), mapId, step?.exhausted, loot.only);
    else { quickStops = []; nextRouteStop = null; $('#route-progress').hidden = true; publishRouteHud(null); }
  }
  if (api.setMiniGuide) {
    const next = state.leaderRoute ? tasks.find(p => p.x === state.leaderRoute.points[1].x && p.z === state.leaderRoute.points[1].z) : routeActive && nextRouteStop;
    radarGuide.update({ position: view.player, detail: state.detail, next, radius: state.cfg.miniSpawnRadius,
      points: state.cfg.miniSpawnGuide && !nearbyTimer
        ? tasks.filter(p => p.isSpawn || p.plantGuide || p.spawnKey === next?.spawnKey) : [] });
    publishRadarGuide();
  }
}

function selectRouteEnd(exit) {
  directMarker = null;
  routeEnd = exit;
  renderTaskRoute(true);
  if (view.player) updateTravelStatus(lastMainState || {});
}

function routeExitForMarker(marker, options) {
  // 两个阵营可能共用一个图标；同名或同位置的其他出口不应被误选。
  return options.find(exit => marker.extractIds.some(id => exit.exitKey === `${id}:${marker.x}:${marker.z}`));
}

// Starting without a known position must still allow choosing the destination first.
function refreshRouteOptions() {
  const mapId = currentMapId();
  const rawExtracts = (state.detail.extracts || []).filter(Boolean);
  const statuses = raidExtractStatuses(state.raidExtracts, mapId);
  const raidRole = state.raidRole;
  const mode = view.raidContext?.mode ?? state.gameMode;
  const check = seasonCheck(state.detail, mode);
  const extracts = mergeExtractFactions(rawExtracts, { mode, raidRole: raidRole || state.cfg?.routeFaction || 'pmc' }).filter(e => isRoutePoint(e.position) &&
    raidExtractAllowed(e, { raidRole, mode, showPveCoopExtracts: state.cfg?.showPveCoopExtracts })).map(e => {
    const status = raidExtractStatus(statuses, extractMarkerIds(e, rawExtracts));
    // OCR 读到的是自己的撤离列表，阵营下拉只用于未知时的静态回退。
    const conditional = conditionalExit(e) || status === 'conditional';
    const warning = status === 'unavailable' ? '识别为关闭' : status === 'absent' ? '本局未识别到此点'
      : e.available === false ? '仅手选' : check && status !== 'available' ? '赛季待核对' : '';
    const gate = state.detail.switches?.length && extractSwitchStop(state.detail, e, routeStopDecisions);
    const switchStop = gate && { ...gate, ...routePoint(gate, gate.label) };
    return { ...routePoint(e.position, e.name), seasonCheck: check, exitKey: `${e.id}:${e.position.x}:${e.position.z}`,
      ...(switchStop && { switchStop:routeTarget(mapId, switchStop, !!(view.scene || state.cfg?.routeUseDelta)) }),
      conditional, warning, exitPreference: e.exitPreference,
      caption: [e.name, warning || (conditional ? '条件' : status === 'available' ? '本局识别' : '稳定'),
        e.conditionShort].filter(Boolean).join(' · '),
      faction: statuses ? 'shared' : e.faction, cooperative: isCooperativeExtract(e), status, available: e.available !== false };
  });
  // 街区的静态顺序可能连续三个都未命中。把本局实测的出口放在手选备选项前。
  if (statuses) {
    const rank = { available: 0, conditional: 1, unavailable: 2, absent: 3 };
    extracts.sort((a, b) => rank[a.status] - rank[b.status]);
  }
  const factionSelect = $('#route-faction');
  factionSelect.value = raidRole || state.cfg?.routeFaction || 'pmc';
  factionSelect.disabled = Boolean(statuses || raidRole);
  const faction = raidRole || factionSelect.value;
  routeOptions = extracts;
  const endSelect = $('#route-end');
  const signature = JSON.stringify(routeOptions.map(e => [e.exitKey, e.caption]));
  if (endSelect.dataset.options !== signature) {
    endSelect.options.length = 2;
    for (const e of routeOptions) endSelect.add(new Option(e.caption, e.exitKey));
    endSelect.dataset.options = signature;
  }
  // 只有手选才会写入 routeEnd。双击 O 再次识别时更新提示，不把手选切回自动。
  if (routeEnd) routeEnd = routeOptions.find(e => e.exitKey === routeEnd.exitKey);
  endSelect.value = routeEnd === null ? 'none' : routeEnd?.exitKey ?? 'auto';
  const choices = preferredExits(extracts.filter(e => extractForFaction(e, faction)), state.cfg?.extractPreferences);
  const count = choices.length;
  const prioritized = routeEnd === undefined && choices[0]?.exitPreference;
  const availability = $('#route-available');
  const manualHint = routeEnd?.warning || (routeEnd?.conditional ? '有撤离条件' : '');
  const noStable = routeEnd === undefined && count === 0;
  availability.hidden = !manualHint && !prioritized && !noStable && !check && !statuses && raidRole !== 'scav';
  availability.title = seasonExitHint(state.detail, mode) || '手选只指定导航终点，实际开放状态以游戏为准';
  const detected = extracts.filter(e => e.status === 'available' && !e.conditional && e.available).map(e => e.label);
  availability.textContent = manualHint ? `手选 · ${manualHint}` + (detected.length ? ` · 可用 ${detected.length} 处` : '，请核对游戏列表')
    : prioritized ? `按偏好优先 ${count} 处 · 请核对条件`
    : noStable ? (check && !statuses ? '赛季撤离 · 先识别或手动选点' : '暂无稳定出口 · 核对条件后可手选')
    : check ? `本局识别可用 ${count} 处 · 请核对条件` : `本局可撤离 ${count} 处`;
  if (detected.length) availability.title = '本局可用 · ' + detected.join('、') + '\n' + availability.title;
  return { extracts, faction };
}

function drawRoutePlan(plan, mapId, exhausted = [], lootOnly = false) {
  quickStops = plan.points.slice(1);
  const picker = $('#route-next');
  const choices = plan.tasks.filter(p => !p.carryKey && (p.spawnKey || p.legendKey));
  picker.hidden = choices.length < 2 && !routeNextKey;
  if (!picker.hidden) {
    const rows = choices.map(p => [p.spawnKey || p.legendKey, p.label]);
    const key = JSON.stringify(rows);
    if (picker.dataset.options !== key) {
      picker.dataset.options = key;
      picker.replaceChildren(new Option('下一站 · 自动安排', ''), ...rows.map(([id, label], i) =>
        new Option(`${i+1} · ${label}`, id)));
    }
    picker.value = routeNextKey;
  }
  // 自动规划会把终点计入总路程。让玩家看得到这次为何先往远处走。
  const automatic = $('#route-end').options[0];
  automatic.textContent = !directMarker && routeEnd === undefined && plan.end?.label ? '自动 · ' + plan.end.label : '自动选出口';
  const next = plan.points[1]?.passage && state.cfg?.routeDisplayMode !== 'direction'
    ? withEntrance(plan.points[1]) : plan.points[1];
  const legend = !!next?.legendKey;
  nextRouteStop = next?.spawnKey || legend ? next : null;
  const brief = showRouteLocation(next);
  view.renderEntrancePicker?.();
  $('#route-progress').hidden = !nextRouteStop;
  const finish = $('#route-complete');
  const search = nextRouteStop?.kind === 'search';
  const door = nextRouteStop?.kind === 'door';
  const gate = nextRouteStop?.kind === 'switch';
  if (finish) {
    finish.hidden = !gate && !legend && !search && (!nextRouteStop?.objectiveId || nextRouteStop.peerOnly);
    finish.textContent = gate ? '已拉闸' : legend ? '确认到达' : search ? '已找到钥匙' : '完成目标';
  }
  const pickup = search && nextRouteStop.pickup;
  $('#route-inspect').hidden = gate || legend;
  $('#route-inspect').textContent = pickup ? '跳过取钥匙' : search ? '没找到，换一处' : door ? '已到门口' : '已排查';
  $('#route-inspect').title = pickup ? '门已开或从隔壁翻窗进入，跳过本局取钥匙，不会登记持钥' :
    door ? '继续规划剩余任务，不会标记任务完成' : '将当前刷点标为已搜，本局不再规划';
  $('#route-inactive').hidden = !nextRouteStop?.peerOnly || !nextRouteStop.objectiveId;
  $('#route-skip-task').hidden = gate || legend || search || door || nextRouteStop?.kind === 'loot';
  $('#route-skip').hidden = gate || legend || search || door;
  $('#route-reset-stops').hidden = !routeStopDecisions.size && !skippedRouteTasks.size && !quest.peerSkipped?.size;
  $('#route-reset-stops').textContent = exhausted.length ? '钥匙未找到 · 重置排查' : '重置排查';
  $('#route-reset-stops').title = exhausted.length ? exhausted.join('、') + '的已知刷点已排查完，点击重新排查' : '重新规划所有已排查和已跳过的点';
  const status = $('#route-status');
  const metrics = $('#route-metrics');
  const measure = (distance, total, terrain = false) => {
    const segment = (terrain ? '约' : '直线') + Math.round(distance) + 'm';
    const profile = currentTravelProfile(lastMainState);
    metrics.textContent = [segment, total + 'm', travelText(view.speed, distance, profile, true)].filter(Boolean).join(' · ');
    metrics.title = travelText(view.speed, distance, profile);
  };
  metrics.hidden = !next;
  if (next) measure(plan.legs[0].distance, '剩余直线' + Math.round(plan.totalDistance));
  status.textContent = next
    ? '下一站 ' + brief
    : directMarker ? '已到达 · ' + compactRouteLabel(directMarker.label)
    : $('#route-exit-only').checked ? '仅撤离 · 暂无可用出口'
    : lootOnly ? '本图暂无待排查的物资刷点'
    : state.raidRole === 'scav' ? 'Scav · 暂无可用出口' : '本图暂无路线';
  let fullStatus = next ? '下一站 ' + next.label : directMarker ? '已到达 · ' + directMarker.label : status.textContent;
  if (next?.passage) {
    const p = next.passage.via[0], start = plan.points[0];
    const meters = Math.round(Math.hypot(start.x-p.x,start.z-p.z));
    const passage = next.passage.label + (meters > 3 ? ' · 约' + meters + 'm' : '') + ' → ';
    status.textContent = passage + brief;
    fullStatus = passage + next.label;
  }
  // 队号换成 SVG 后 textContent 只剩裸数字，给游戏内提示保留原始队号。
  status.dataset.text = status.textContent;
  publishRouteHud(next ? mapId : null);
  if (view.mapMembers?.length && (next?.taskId || next?.carryKey)) renderRouteMarks(status, view.mapMembers, brief);
  status.title = `${fullStatus}。按直线距离排序，已缓存的地形可用于绕行。灰线仅表示方向，门锁、楼层、水域和临时障碍请现场核对。撤离条件以游戏内列表为准。`;
  const onTerrain = paths => {
    if (!next || next.passage || !paths[0]) return;
    const distances = paths.map(path => path?.slice(1).reduce((sum, p, i) =>
      sum + Math.hypot(p.x - path[i].x, p.z - path[i].z), 0));
    const total = paths.every(Boolean)
      ? '剩余约' + Math.round(distances.reduce((sum, d) => sum + d, 0))
      : '剩余直线' + Math.round(plan.totalDistance);
    measure(distances[0], total, true);
    status.title = fullStatus + '。按地图平面估算。大门、楼层和临时障碍以现场为准。';
  };
  if (state.cfg?.routeDisplayMode==='direction') status.title=fullStatus+'。直线距离仅供参考，不检查地形或入口。';
  if (view.setRoute(plan, { onCancel: clearTaskRoute, onTerrain, mode:state.cfg?.routeDisplayMode })) {
    const points = plan.points.map(({ x, z, y, floor, label }) => ({ x, z, y, floor, label }));
    const options = {};
    if (!directMarker && !lootOnly && routeEnd?.exitKey) options.fixedExit = true;
    if (state.raidRole === 'scav' || $('#route-faction').value === 'scav') options.faction = 'scav';
    publishLocalRoute(points.length > 1 ? { mapId, points, ...options } : null);
  }
}

function currentMapId() {
  return state.detail ? state.detail.id : null;
}

/** 当前地图上、已勾选、有地点可画的任务 -> 交给渲染层
 *  注意：这里刻意不受侧边栏的搜索/筛选影响 —— 地图上永远显示"你勾选的全部"，
 *  否则一搜索就会把地图上的标记也一起搜没，很容易以为勾选丢了。
 *  队友勾选的任务也一起画（房间共享）：**同一个任务两人都勾了只画一次**，
 *  鼠标悬停在标记上能看到是谁勾的。 */
/** 同一张图多个已勾选任务的颜色盘（深色主题下都能分清） */
const QUEST_TASK_COLORS = [
  '#22d3ee', '#f59e0b', '#a78bfa', '#34d399', '#f472b6', '#60a5fa',
  '#facc15', '#fb7185', '#2dd4bf', '#c084fc', '#4ade80', '#f97316',
];

function syncQuestLayer() {
  scheduleDollTracking();
  const mapId = currentMapId();
  const sharedNumbers = roomQuestNumbers(state.room, quest.tasksById, mapId);
  quest.taskNumbers = sharedNumbers || questNumbers(quest.checked, quest.tasksById, mapId);
  quest.roomNumbering = sharedNumbers !== null;
  if (!mapId || !quest.dump) {
    quest.storyMarkers = [];
    quest.taskColors = new Map();
    quest.colorCoded = false;
    syncQuestColorStrips();
    view.setQuests([]);
    return 0;
  }
  const focusedTask = quest.tasksById.get(selectedQuestTarget?.taskId);
  const focusedObjective = focusedTask?.objectives?.[selectedQuestTarget.index];
  if (focusedObjective && !selectedQuestTarget.preview && (quest.hiddenObjectives.has(focusedObjective.id) || quest.pausedObjectives?.has(focusedObjective.id) || quest.completedObjectives?.has(focusedObjective.id) ||
      pendingQuestItemPickups(focusedTask, focusedObjective.id, quest.completedObjectives).length)) {
    clearQuestLocation(true, true);
  }
  // 谁勾了这个任务：'' = 我，其它是队友的 peerId
  const ownersOf = new Map();
  const addOwner = (taskId, owner) => {
    if (!taskId) return;
    if (!ownersOf.has(taskId)) ownersOf.set(taskId, new Set());
    ownersOf.get(taskId).add(owner);
  };
  const scope = questMarkerScope(state.room, quest.pickPeers?.selection());
  if (scope.mine) {
    for (const id of quest.checked) if (!questLine.done.has(id)) addOwner(id, '');
  }
  for (const peer of scope.peers) {
    for (const id of state.room.quests?.[peer.id] || []) addOwner(id, peer.id);
  }

  const items = [];
  const suppressed = new Map([['', questSuppressedObjectives()]]);
  for (const p of scope.peers) suppressed.set(p.id, peerObjectiveMask(p, quest.peerSkipped));
  const exitContext = questExitContext(state.detail, hideoutMode(), state.cfg.showPveCoopExtracts,
    questExitIds(mapId, state.raidExtracts, state.room?.peers));
  const drawn = new Set();
  for (const task of quest.dump.tasks || []) {
    const participants = ownersOf.get(task.id);
    if (!participants) continue;
    const tr = quest.tradersById.get(task.trader);
    for (const { owners, zones, spots } of questLocationGroups(task, mapId, participants, suppressed, quest.ui.showKill, quest.ui.showOptional, exitContext)) {
      drawn.add(task.id);
      const peers = [...owners].filter(Boolean);
      items.push({ id: task.id, label: `${task.name}${tr ? ` · ${tr.name}` : ''}`, zones, spots,
        mine: owners.has(''), peers, ownersText: questOwnersText(owners) });
    }
  }
  quest.taskColors = new Map();
  quest.colorCoded = quest.ui.taskColors === true && drawn.size >= 2;
  if (quest.colorCoded) {
    const memberColors = [SELF_MEMBER_COLOR, ...(state.room?.peers || []).map(peer => effectiveMemberColor(peer))];
    const rgb = color => color.match(/[a-f0-9]{2}/ig).map(channel => parseInt(channel, 16));
    const distinct = color => memberColors.every(member => Math.hypot(...rgb(color).map((v, i) => v - rgb(member)[i])) > 85);
    const palette = [...QUEST_TASK_COLORS.filter(distinct), ...QUEST_TASK_COLORS.filter(color => !distinct(color))];
    for (const id of drawn) {
      quest.taskColors.set(id, palette[quest.taskColors.size % palette.length]);
    }
  }
  for (const item of items) {
    item.color = quest.taskColors.get(item.id);
    const number = quest.taskNumbers.get(item.id);
    if (number) item.label = `#${number} ${item.label}`;
  }
  const personal = personalMapQuests(mapId, exitContext);
  // F8 可在未跟踪本人的情况下确认自己的剧情目标，不能取筛选后的图层。
  quest.storyMarkers = personal.filter(row => row.kind === 'story');
  items.push(...scope.personal(personal, questOwnersText));
  view.setQuests(items, scope.mine);
  renderTaskRoute();
  syncQuestColorStrips();
  return drawn.size;
}

/** 把颜色同步到已经画出来的任务行右侧条带（勾选后不整表重画也要立刻变色） */
function syncQuestColorStrips() {
  for (const row of document.querySelectorAll('.quest-row')) {
    const strip = row.querySelector('.quest-row-color');
    if (!strip) continue;
    const color = quest.colorCoded ? quest.taskColors.get(row.dataset.taskId) : null;
    const number = quest.taskNumbers?.get(row.dataset.taskId);
    const styleKey = [number, color, quest.roomNumbering].join('|');
    if (strip.questStyle === styleKey) continue;
    strip.questStyle = styleKey;
    strip.textContent = number || '';
    if (color || number) {
      strip.style.background = color || 'var(--accent)';
      strip.classList.add('show');
      strip.title = number ? (quest.roomNumbering ? '本图房间任务编号' : '本图任务编号') : '这个任务在地图上的颜色';
    } else {
      strip.classList.remove('show');
      strip.style.background = '';
      strip.removeAttribute('title');
    }
  }
}

/** 队友昵称（拿不到就退回 id） */
function peerNameOf(pid) {
  const peers = (state.room && state.room.peers) || [];
  const p = peers.find((x) => x && x.id === pid);
  return p ? peerLabel(p, [state.room.self, ...peers]) : '队友';
}

function questOwnerRows(owners) {
  return questOwnerLines(owners,quest.listPeers,view.selfBadge,peerNameOf,view.memberBadges,state.room?.self?.nick);
}

function questOwnersText(owners) {
  return questOwnerRows(owners).map(p=>p.name).join(' + ');
}

function questOwnerHtml(owners) {
  return '<div class="quest-owner-list">' + questOwnerRows(owners).map(({name,sync})=>
    '<span class="quest-owner">' + escapeHtml(name) +
    (sync ? '<small class="quest-owner-sync">同步于 ' + escapeHtml(sync) + '</small>' : '') + '</span>').join('') + '</div>';
}

function squadSharedBadge() {
  const badge = document.createElement('span');
  badge.className = 'quest-squad-badge quest-squad-icon';
  badge.title = '小队共享 · 标记的目标可由小队成员共同推进';
  badge.setAttribute('role','img');
  badge.setAttribute('aria-label', badge.title);
  badge.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 20" fill="currentColor"><circle cx="12" cy="5" r="4"/><circle cx="4" cy="7" r="3"/><circle cx="20" cy="7" r="3"/><path d="M5 19v-3c0-7 14-7 14 0v3zm-5-3v-2q0-4 6-3-3 2-3 5zm24 0v-2q0-4-6-3 3 2 3 5z"/></svg>';
  return badge;
}

/** 重画侧边栏 + 同步地图图层 */
/**
 * 重画任务面板。
 *
 * `listOnly: true` = **只更新列表**（搜索框用）。搜索词不影响地图标记、图例、地图下拉里的
 * 勾选数、底栏「本图要带」，所以这四样一律跳过 —— `syncQuestLayer()` 要遍历全部 559 个任务
 * 重算地点（`taskLocation()` 是几何计算），是这一整段里最贵的一步。
 * 用户报"搜索逻辑会导致卡顿"，实测（历史探针）勾选/切筛选一次 refreshQuests 就要 95ms，
 * 而搜索只需要重画那 560 行列表。
 */
/**
 * 勾选/取消勾选后只更新本组标题的「✓N / total」。
 *
 * 用户 2026-11-15："一点击勾选，任务栏就会跳动一下，不要这样"。
 * 原来勾一下就是 refreshQuests() 整表重建（560 行 innerHTML 全拆全建），
 * 滚动位置、sticky 标题、行高都会抖一下。普通勾选只影响这几个地方，没必要重建。
 */
function updateQuestGroupCount(row) {
  const sec = row && row.closest ? row.closest('.quest-trader-group') : null;
  if (!sec) return;
  const el = sec.querySelector('.quest-trader-count');
  if (!el) return;
  const rows = [...sec.querySelectorAll('.quest-row')];
  const total = rows.length;
  const checked = rows.filter((r) => quest.checked.has(String(r.dataset.taskId))).length;
  el.innerHTML = checked
    ? `<span class="quest-trader-checked">✓${checked}</span> / ${total}`
    : String(total);
}

function refreshQuestCounts() {
  renderMapSelect();
  refreshQuestStatLight();
}

// 搜索只改匹配数，复用下拉框已算出的接取统计。短时提示结束时也要恢复最新数字。
function refreshQuestStatLight() {
  const stat = $('#quest-stat');
  if (!stat || !quest.counts || quest.filteredSideCount == null) return;
  const { all, byMap } = quest.counts, here = byMap.get(currentMapId());
  const stories = $('#quest-stories')?.querySelectorAll('.quest-story-row').length || 0;
  const ops = quest.operations?.host;
  const actions = ops && !ops.hidden ? ops.querySelectorAll('.op-card').length : 0;
  const matched = quest.filteredSideCount + stories + actions;
  const text = '匹配 ' + matched + ' · ' + countLabel(all, true) +
    (here ? '（本图 ' + countLabel(here) + '）' : '（等待识别地图）');
  if (stat.dataset.keep != null) stat.dataset.keep = text;
  else stat.textContent = text;
  stat.title = ['匹配 ' + matched + '（支线 ' + quest.filteredSideCount + ' · 剧情 ' + stories + ' · 行动 ' + actions + '）',
    here && '本图 · ' + countHint(here), '全部 · ' + countHint(all),
    here && '本图已标支线 ' + (quest.lastDrawn || 0)].filter(Boolean).join('\n');
}

const reviewedLegacyModes = new Set();

function reviewLegacyObjectives() {
  const mode = quest.progressMode;
  const progress = quest.byMode?.[mode];
  if (!progress?.hiddenObjectives.size || reviewedLegacyModes.has(mode) || document.querySelector('dialog[open]')) return;
  const items = [];
  for (const task of quest.tasksById.values()) {
    if (progress.done.has(task.id)) continue;
    for (const objective of task.objectives || []) {
      if (progress.hiddenObjectives.has(objective.id) && !progress.completedObjectives.has(objective.id)) {
        items.push({ id: objective.id, text: `${task.name} · ${objective.text}` });
      }
    }
  }
  if (!items.length) return;
  const dialog = $('#quest-legacy-dialog');
  const list = $('#quest-legacy-items');
  list.replaceChildren();
  for (const item of items) {
    const label = document.createElement('label');
    const select = document.createElement('select');
    select.append(new Option('待确认', ''), new Option('本局不做', 'skip'), new Option('已完成', 'done'));
    label.append(item.text, select);
    list.append(label);
    item.select = select;
  }
  reviewedLegacyModes.add(mode);
  dialog.returnValue = 'later';
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'save' || quest.progressMode !== mode) return;
    for (const { id, select } of items) {
      if (!select.value) continue;
      progress.hiddenObjectives.delete(id);
      if (select.value === 'done') {
        quest.hiddenObjectives.delete(id);
        progress.completedObjectives.add(id);
        progress.objectiveSubmittedCounts.delete(id);
      } else quest.hiddenObjectives.add(id);
    }
    saveQuestCfg(true).catch(() => {});
    publishQuestPlan();
    refreshQuests();
    refreshQuestCardForMap(true);
  }, { once: true });
  dialog.showModal();
}

let lastQuestListRender = null;

// 原地操作会改写缓存中的 DOM。列表勾选后用详情卡取消，数据会回到旧签名，但行仍是勾选态。
// 只保留恢复展开位置所需的范围，下次刷新不能跳过重绘或复用旧行。
function invalidateQuestRowState(local = false) {
  if (!lastQuestListRender) return;
  const { mapId, mode, rows, detail, dump, guides } = lastQuestListRender;
  // 本次只改了行内参与或接取开关。原地同步完毕后允许筛选复用节点，不复用旧的跳过重绘判定。
  lastQuestListRender = local && rows && detail && dump
    ? { mapId, mode, rows, detail, dump, guides, rowSignature: questRowSignature(mapId) }
    : { mapId, mode };
}

function questRowSignature(mapId) {
  // 「本局不参与」会把暂停按钮改成恢复按钮，不能沿用另一种操作的缓存行。
  return questListRenderSignature([
    mapId, quest.progressMode, state.questEpoch,
    state.cfg.communityNames, state.cfg.nameSchemes, state.cfg.showTrader,
    state.cfg.memberColor, quest.ui.showManualProgressOnLog,
  ], [quest.ui.groupByMap, quest.ui.groupByTrader, quest.ui.taskColors, quest.ui.inactiveOnly],
  quest.checked, questLine.done, questLine.failed, questLine.ignored, quest.completedObjectives,
  quest.hiddenObjectives, quest.pausedObjectives, quest.carried);
}

function refreshQuests({ listOnly = false, optionalChanged = false, roomOnly = false, filterOnly = false } = {}) {
  syncJumpHint();
  refreshQuestRequirementPanels('#info-card .quest-requirements');
  const panel = $('#quest-panel');
  const list = $('#quest-list');
  let keepScroll = list.scrollTop;
  const nextMapId = currentMapId();
  if (quest.lastMapId !== nextMapId) {
    quest.openedMapGroups.clear();
    keepScroll = 0;
  }
  quest.lastMapId = nextMapId;

  if (!quest.dump) {
    list.innerHTML = '<div class="quest-empty">正在加载任务数据…</div>';
    $('#quest-stat').textContent = '未加载';
    renderQuestCarry(); // 没数据就没有"要带"清单，顺手把底栏藏掉
    return;
  }

  reviewLegacyObjectives();
  const progress = quest.byMode?.[quest.progressMode];
  if (progress && quest.conflicts && reconcileQuestConflicts(progress, quest.conflicts, quest.tasksById)) saveQuestCfg(true).catch(() => {});
  const { query, trader, mapOnly, locationOnly, checkedOnly, peerCheckedOnly,
    levelMax, showKill, showDone, showFailed, showIgnored, groupByTrader, taskColors } = quest.ui;
  const searchAll = $('#quest-search-all').checked && !!query.trim();
  const rowState = questRowSignature(nextMapId);
  const localSignature = JSON.stringify([rowState, trader, mapOnly, locationOnly, levelMax, query, searchAll,
    quest.requirementTier, checkedOnly, peerCheckedOnly, quest.ui.eitherCheckedOnly,
    showKill, quest.ui.showOptional, quest.ui.squadOnly, showDone, showFailed, showIgnored, quest.ui.showPeerSync]);
  restoreMemberSelection();
  const signature = questListRenderSignature([localSignature, state.roomQuestsSig, state.roomMembersSig, quest.pickPeers.selection()], [],
    quest.expanded, quest.collapsedTraders, quest.openedMapGroups, quest.peerSkipped);
  if (lastQuestListRender?.signature === signature && lastQuestListRender.dump === quest.dump
      && lastQuestListRender.guides === quest.guides && (listOnly || lastQuestListRender.syncedMap)) return;
  const restoreGroups = quest.expanded.size && lastQuestListRender?.mapId === nextMapId &&
    lastQuestListRender?.mode === quest.progressMode ? rememberObjectiveGroups(list) : null;
  const prior = lastQuestListRender;
  // 筛选词和勾选范围只影响成员集合，不能把它们当成详情内容的版本。楼层、任务进度和分组仍要检查。
  const rowSignature = rowState;
  const groupSignature = JSON.stringify([rowState,showKill,quest.ui.showOptional]);
  lastQuestListRender = { signature, localSignature, rowSignature, groupSignature, detail: state.detail, mapId: nextMapId, mode: quest.progressMode,
    dump: quest.dump, guides: quest.guides, syncedMap: !listOnly || quest.lastDrawn == null };

  const tasks = quest.dump.tasks || [];
  const mapId = nextMapId;
  // 队友勾选的任务（房间共享）：筛选「队友勾选」用 ids，列表角标/展开明细用 byTask
  const peers = questMembers().slice(1);
  peers.push(...offlineQuestMembers(state.room, quest.progressMode, quest.ui.showPeerSync));
  const picked = quest.pickPeers(peers);
  quest.listPeers = new Map(picked.map(m => [m.peerId, m]));
  quest.visiblePeerQuests = visiblePeerQuests(picked);
  const peerIdx = peerQuestIndex(quest.visiblePeerQuests);
  quest.peerIdx = peerIdx;
  const filterOpts = {
    searchAll, query: quest.ui.query,
    inactiveOnly: quest.ui.inactiveOnly, hiddenObjectives: quest.hiddenObjectives, pausedObjectives: quest.pausedObjectives,
    traderId: quest.ui.trader,
    mapId,
    mapOnly: quest.ui.mapOnly !== false,
    locationOnly: quest.ui.locationOnly !== false,
    checkedOnly: Boolean(quest.ui.checkedOnly),
    checked: quest.checked,
    peerCheckedOnly: Boolean(quest.ui.peerCheckedOnly),
    eitherCheckedOnly: !!quest.ui.eitherCheckedOnly,
    peerChecked: peerIdx.ids,
    peerHidden: (quest.ui.peerCheckedOnly || quest.ui.eitherCheckedOnly) ? new Map([...peerIdx.ids].map(id => [id, peerHiddenFor(id)])) : null,
    showKill: Boolean(quest.ui.showKill),
    showOptional: !!quest.ui.showOptional,
    squadOnly: !!quest.ui.squadOnly,
    levelMax: Number(quest.ui.levelMax) || 0,
    // 已完成的任务默认从列表里隐掉（勾选没动，地图上照旧画）
    doneIds: questLine.done,
    blockedObjectives: blockedQuestObjectives(tasks, quest.completedObjectives),
    completedObjectives: quest.completedObjectives,
    showDone: Boolean(quest.ui.showDone),
    // 「不想做」同理：默认隐掉，打开筛选才看得到（那是撤销的地方）
    ignoredIds: questLine.ignored,
    failedIds: questLine.failed,
    showFailed: Boolean(quest.ui.showFailed),
    showIgnored: Boolean(quest.ui.showIgnored),
  };
  const numbers = roomQuestNumbers(state.room, quest.tasksById, mapId) || questNumbers(quest.checked, quest.tasksById, mapId);
  const requestedNumber = roomQuestNumberQuery(filterOpts.query);
  const lookupNumber = requestedNumber != null;
  const candidates = lookupNumber ? tasks.filter(task => numbers.get(task.id) === requestedNumber) : tasks;
  let filtered = lookupNumber && !filterOpts.inactiveOnly ? candidates :
    filterTasks(candidates, quest.tradersById, lookupNumber ? { ...filterOpts, query: '' } : filterOpts);
  if (!filterOpts.inactiveOnly && !searchAll && !filterOpts.squadOnly && !filterOpts.peerCheckedOnly && filterOpts.mapOnly && mapId && !filterOpts.showDone && !filterOpts.showFailed && !filterOpts.showIgnored) {
    filtered = filtered.filter(task => {
      if (filterOpts.eitherCheckedOnly && peerIdx.ids.has(task.id)) return true;
      if (!task.objectives?.some(o => quest.completedObjectives.has(o.id))) return true;
      const model = compactObjectiveModel(questObjectiveModel(task, mapId), mapId);
      const local = model.current.filter(entry => (filterOpts.showOptional || !optionalObjective(entry.objective)) && !entry.shared && entry.maps.includes(mapId));
      return !local.length || local.some(entry => !quest.completedObjectives.has(entry.objective.id));
    });
  }
  if (!searchAll && !lookupNumber && quest.requirementTier) {
    const context = questRequirementContext();
    filtered = filtered.filter(task => task.wikiRequirements?.tier === quest.requirementTier && isQuestAvailable(task, context));
  }
  // 只有空列表才需要再检查是不是被归档筛选隐藏了。
  for (const id of ['qc-done','qc-ignored','qc-failed']) {
    const control = document.getElementById(id);
    control.disabled = filterOpts.peerCheckedOnly || filterOpts.eitherCheckedOnly;
    control.title = control.disabled ? '关闭含队友的接取筛选后可筛选个人进度。' : '筛选我的任务状态，可多选';
  }
  const statuses = filterOpts.peerCheckedOnly || filterOpts.eitherCheckedOnly || filterOpts.squadOnly ? [] : [
    ['showDone', '已完成', filterOpts.doneIds], ['showIgnored', '不想做', filterOpts.ignoredIds],
    ['showFailed', '失败', filterOpts.failedIds],
  ];
  const selected = statuses.filter(([key]) => filterOpts[key]);
  const hidden = !filterOpts.inactiveOnly && !filterOpts.query && !filtered.length && !selected.length ? statuses.flatMap(([key, name, ids]) => {
    const count = ids.size && filterTasks(tasks, quest.tradersById, { ...filterOpts, [key]: true }).length;
    return count ? [`${name} ${count}`] : [];
  }) : [];
  let drawn;
  if (listOnly && quest.lastDrawn != null) {
    drawn = quest.lastDrawn;   // 搜索只改列表：地图那一坨一个都不重算
  } else {
    drawn = syncQuestLayer();
    quest.lastDrawn = drawn;
    renderQuestCarry(); // 底栏「本图要带」跟着勾选/取消勾选/切图一起变
    renderLegend(); // 任务/玩家图例项的数量要跟着更新（"地图上有的图例里必有"）
    renderMapSelect(); // 下拉里每张地图后面的"已勾选任务数"也要跟着变
  }

  // 队友换图、备货和完成目标仍然需要更新地图。只有影响筛选结果时才重建任务分组。
  lastQuestListRender.filtered = filtered;
  const incremental = filterOnly || roomOnly || listOnly || optionalChanged;
  const rows = questFilterRows(prior, lastQuestListRender, incremental);
  lastQuestListRender.rows = rows;
  const reuse = incremental && filtered.length && canReuseQuestRows(prior, lastQuestListRender);
  if (reuse) {
    for (const task of filtered) {
      const row = rows.get(task);
      if (row?.refreshPeerInfo?.()) updateQuestGroupCount(row);
    }
    for (const group of list.querySelectorAll('.quest-map-group[data-map-id]')) {
      const id=group.dataset.mapId;
      if (id===mapId) group.querySelector('summary').hidden=!!mapOnly;
      else if (id) group.open=Boolean(query) || quest.openedMapGroups.has(id);
    }
    if (prior.localSignature !== localSignature) {
      renderStoryQuests();
      syncQuestCategories();
    }
  } else {
    // 本图/有地点一次可显示五百多行。前置任务只在本轮求一次，下一次进度或队友变化重新取。
    const suppressed = questSuppressedObjectives();
    const renderRow = (task, options) => {
      if (!rows.has(task)) rows.set(task, questRow(task, mapId, options, undefined, suppressed));
      else rows.get(task).refreshPeerInfo?.(suppressed);
      return rows.get(task);
    };
    list.innerHTML = '';
    // 被筛掉的行不能通过父节点留住整个旧分组及其它已展开的详情。
    for (const row of rows.values()) row.remove();
    if (!tasks.length) {
      list.innerHTML = '<div class="quest-empty">任务数据没有加载出来，请重新打开程序试试。</div>';
    } else if (!filtered.length) {
      let hint;
      if (filterOpts.inactiveOnly) {
        hint = '没有匹配的本局跳过或跨局暂停目标。';
      } else if (lookupNumber) {
        hint = '当前客户端没有找到该房间任务编号。';
      } else if (hidden.length) {
        hint = `仅有已归档任务（${hidden.join(' · ')}）。点对应筛选查看。`;
      } else if (selected.length) {
        hint = `「${selected.map(([, name]) => name).join(' / ')}」中没有匹配项，试试取消其他筛选。`;
      } else if (quest.ui.eitherCheckedOnly) {
        hint = '你和已选队友没有符合筛选的已接任务。';
      } else if (quest.ui.checkedOnly && quest.ui.peerCheckedOnly) {
        hint = '没有共同接取的任务。取消一个已接筛选可单独查看。';
      } else if (quest.ui.peerCheckedOnly) {
        hint = peerIdx.ids.size ? '队友已接任务中没有匹配项。' : '尚未收到队友已接任务，请检查联机和任务共享。';
      } else if (quest.ui.checkedOnly) {
        hint = '没有匹配的已接任务。取消「我已接」后可搜索并接取。';
      } else {
        hint = (quest.ui.mapOnly !== false && mapId) ? '当前地图没有符合筛选的任务。<br>试试关掉"本图"或"有地点"。' : '没有匹配的任务，换个关键词试试。';
      }
      list.innerHTML = `<div class="quest-empty">${hint}</div>`;
    } else if (quest.ui.groupByMap === false) {
      appendQuestRows(list, filtered, renderRow);
    } else {
      const { current, general, others } = groupTasksByMap(filtered, mapId, { showKill, showOptional: filterOpts.showOptional });
      if (mapId && current.length) {
        list.appendChild(questMapSection(mapId, current, mapId, true, renderRow));
      }
      // 当前图之外的分组默认收起，可直接切图。搜索时展开，便于找到匹配项。
      const sorted = [...others].sort(([a], [b]) => mapNameOf(a).localeCompare(mapNameOf(b), 'zh'));
      for (const [id, tasks] of sorted) {
        list.appendChild(questMapSection(id, tasks, mapId, Boolean(quest.ui.query) || quest.openedMapGroups.has(id), renderRow));
      }
      if (general.length) list.appendChild(questMapSection(null, general, mapId, true, renderRow));
    }
    renderStoryQuests();
    syncQuestCategories();
  }
  syncQuestColorStrips();
  // 在恢复滚动位置之前展开，否则浏览器会按折叠后的高度截断 scrollTop。
  restoreGroups?.();
  list.scrollTop = keepScroll;
  const taskCard = $('#info-card');
  if (taskCard?.querySelector('.quest-objectives') && (taskCard.questDone !== questLine.done.has(taskCard.dataset.taskId)
      || taskCard.questPeer !== !!peerPerspective(taskCard.dataset.taskId)
      || taskCard.questPeerProgress !== peerProgressSignature(taskCard.dataset.taskId)
      || taskCard.questOwners !== JSON.stringify([...questOwnersOf(taskCard.dataset.taskId)]))) {
    refreshQuestCardForMap(true);
  }

  // 状态栏
  quest.filteredSideCount = filtered.length;
  refreshQuestStatLight();
  // 以前这里还有一条横幅（"勾选的 N 个任务在这张图上没有位置 · 切到 XX · 另有 M 个任务
  // 公开数据里没有坐标"）。用户原话（2026-11-11）："把任务栏里面的『勾选的xx任务在这张图上
  // 没有位置  切到xxx 另有xx个任务公开数据里没有坐标』去掉"。
  // 位置信息现在只在**任务行**上（`位置在 XX` / `无坐标` 角标）+ 展开明细里的切图按钮，
  // 不再在列表底部额外挂一条常驻提示。
}

/** 当前地图任务展开；其它地图收起，组头提供切图入口。 */
function questMapSection(id, tasks, mapId, expanded, renderRow) {
  const section = document.createElement('details');
  section.className = 'quest-map-group';
  section.dataset.mapId = id || '';
  section.open = expanded || id === mapId;
  if (id && id !== mapId) {
    section.addEventListener('toggle', () => {
      if (!section.isConnected || quest.ui.query || quest.openedMapGroups.has(id) === section.open) return;
      if (section.open) quest.openedMapGroups.add(id);
      else quest.openedMapGroups.delete(id);
    });
  }
  const summary = document.createElement('summary');
  summary.className = 'quest-map-head';
  const title = document.createElement('span');
  title.textContent = `${id ? (id === mapId ? '当前地图 · ' : '') + mapNameOf(id) : '通用 / 未指定地图'}（${tasks.length}）`;
  summary.append(title);
  if (quest.ui.mapOnly && id === mapId) summary.hidden = true;
  if (id && id !== mapId) {
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'quest-map-go';
    go.textContent = '切换地图';
    go.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      api.selectMap({ id });
    });
    summary.append(go);
  }
  section.append(summary);
  appendQuestRows(section, tasks, renderRow);
  return section;
}

function appendQuestRows(section, tasks, renderRow) {
  if (quest.ui.groupByTrader === false) {
    const flat = [...tasks].sort((a, b) => (a.level || 0) - (b.level || 0) || String(a.name).localeCompare(String(b.name), 'zh'));
    const rows = document.createElement('div');
    rows.className = 'quest-rows quest-rows-flat';
    for (const t of flat) rows.appendChild(renderRow(t, { showTrader: true }));
    section.append(rows);
  } else {
    for (const group of groupTasks(tasks, quest.tradersById, state.cfg?.communityNames !== false)) section.appendChild(questTraderSection(group, renderRow));
  }
}

/**
 * 一个商人分组。
 * 以前商人下面还按"起始/前期/中期/后期/终局"再分一层小节 —— 用户明确要求去掉：
 * 同一个商人的任务直接平铺，按等级从小到大排（同等级按名字），
 * 想看进度就靠行上的「Lv」角标和「链N」角标，不再多一层折叠。
 */
function questTraderSection(group, renderRow) {
  const sec = document.createElement('section');
  sec.className = 'quest-trader-group';
  const collapsed = quest.collapsedTraders.has(group.trader.id);
  sec.classList.toggle('collapsed', collapsed);

  const checkedInGroup = group.tasks.filter((t) => peerPerspective(t.id) || quest.checked.has(t.id)).length;
  const head = document.createElement('div');
  head.className = 'quest-trader-head';
  head.innerHTML = `
    <span class="legend-caret">${collapsed ? '▶' : '▼'}</span>
    <span class="quest-trader-name"></span>
    <span class="quest-trader-en"></span>
    <span class="quest-trader-count"></span>`;
  head.querySelector('.quest-trader-name').textContent = group.trader.name;
  head.querySelector('.quest-trader-en').textContent = state.cfg?.communityNames !== false ? group.trader.nickname || '' : '';
  const countEl = head.querySelector('.quest-trader-count');
  countEl.innerHTML = checkedInGroup
    ? `<span class="quest-trader-checked">✓${checkedInGroup}</span> / ${group.count}`
    : String(group.count);
  head.addEventListener('click', () => {
    const willCollapse = !quest.collapsedTraders.has(group.trader.id);
    if (willCollapse) quest.collapsedTraders.add(group.trader.id);
    else quest.collapsedTraders.delete(group.trader.id);
    sec.classList.toggle('collapsed', willCollapse);
    head.querySelector('.legend-caret').textContent = willCollapse ? '▶' : '▼';
    // 用户 2026-11-15：在某个商人组中间点折叠，内容一收，视口会落到下一个商人的
    // 任务中间。折叠后把这一组的标题对齐到任务栏顶部 —— 下面正好接下一个商人的条。
    if (willCollapse) {
      const list = $('#quest-list');
      if (list) {
        requestAnimationFrame(() => {
          // sec 不是 sticky，它的 rect 反映真实内容位置；用内容坐标算，滚动位置多深都准
          const top = sec.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
          list.scrollTop = Math.max(0, top);
        });
      }
    }
  });
  sec.appendChild(head);

  const rows = document.createElement('div');
  rows.className = 'quest-rows';
  // 整组全画：不再按总行数截断（见 refreshQuests 里的说明）
  for (const task of group.tasks) rows.appendChild(renderRow(task));
  sec.appendChild(rows);
  return sec;
}

/** 单个任务行 */
function syncParticipation(task) {
  const { checked, indeterminate, ids } = participationState(task, quest.completedObjectives, quest.hiddenObjectives, quest.pausedObjectives, quest.ui.showOptional);
  for (const box of document.querySelectorAll('.quest-task-skip')) {
    if (box.dataset.taskId !== task.id) continue;
    box.checked = checked;
    box.indeterminate = indeterminate;
    box.disabled = !ids.length;
  }
  for (const button of document.querySelectorAll('.quest-pause')) {
    if (button.dataset.taskId === task.id) button.syncPause();
  }
}

async function applyLeaderQuestEdit(token) {
  try {
    await questItemSubmission;
    const edit = await api.takeQuestEdit(token);
    if (!edit || edit.epoch !== state.questEpoch || edit.mode !== quest.progressMode || edit.map !== currentMapId() ||
        state.cfg.privateQuests || state.cfg.room?.shareQuests === false || state.cfg.room?.allowLeaderEdits === false) return;
    const task = quest.tasksById?.get(edit.task);
    if (!task || !quest.checked.has(task.id) || questLine.done.has(task.id)) return;
    const ids = editTargets(task, edit, quest.completedObjectives);
    if (!ids.length) return;
    const complete = edit.action === 'complete';
    if (complete || edit.action === 'reopen') {
      await setQuestItemSubmitted(task.id, ids[0], complete, true, true);
      if (quest.completedObjectives.has(ids[0]) !== complete) return;
    } else {
      changeParticipation(task, ids, edit.action === 'resume', edit.action === 'pause');
    }
    const label = {skip:'本局不参与', resume:'恢复参与', pause:'暂停多局', complete:'标记完成', reopen:'撤销完成'};
    const text = task.objectives.find(o => o.id === edit.objective)?.text;
    showQuestNotice('队长 ' + peerNameOf(edit.leader) + ' · ' + label[edit.action] + ' · ' + task.name + (text ? ' · ' + text : ''));
  } catch {
    showQuestNotice('队长调整未能保存，请核对任务进度');
  } finally {
    await api.finishQuestEdit(token).catch(() => {});
  }
}

function changeParticipation(task, ids, include, pause = false) {
  const tasks = Array.isArray(task) ? task : [task];
  const persistent = setParticipation(quest.hiddenObjectives, quest.pausedObjectives, ids, pause ? 'pause' : include ? 'resume' : 'skip');
  if (persistent) saveQuestCfg(true).catch(() => showQuestNotice('保存暂停状态失败'));
  for (const control of document.querySelectorAll('.quest-skip')) {
    if (!ids.includes(control.dataset.objectiveId) || !tasks.some(t => t.id === control.dataset.taskId)) continue;
    control.checked = include;
    control.closest('.quest-obj')?.classList.toggle('obj-hidden', !include);
  }
  for (const t of tasks) syncParticipation(t);
  invalidateQuestRowState(true);
  publishQuestPlan();
  quest.lastDrawn = syncQuestLayer();
  renderQuestCarry();
  renderLegend();
  refreshQuestCounts();
  if (quest.ui.inactiveOnly) refreshQuests({ listOnly: true });
}

function pauseControl(task, objectiveId) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'quest-pause';
  button.dataset.taskId = task.id;
  const targets = () => objectiveId ? [objectiveId] : participationState(task, quest.completedObjectives, quest.hiddenObjectives, null, quest.ui.showOptional).ids;
  button.syncPause = () => {
    const ids = targets();
    const paused = ids.filter(id => quest.pausedObjectives.has(id)).length;
    const skipped = ids.some(id => quest.hiddenObjectives.has(id));
    button.disabled = !ids.length;
    button.textContent = paused ? paused === ids.length ? '恢复参与' : '部分暂停' : '暂停多局';
    button.classList.toggle('paused', !!paused);
    button.title = paused ? '恢复跨局暂停的目标，保留单独跳过的目标' : '暂停至手动恢复，保留已接与进度';
    if (quest.ui.inactiveOnly && !paused && skipped) {
      button.textContent = '恢复本局';
      button.title = '恢复本局跳过的目标';
    }
  };
  button.syncPause();
  button.onclick = event => {
    event.stopPropagation();
    const ids = targets();
    const paused = ids.filter(id => quest.pausedObjectives.has(id));
    if (paused.length) changeParticipation(task, paused, true);
    else if (quest.ui.inactiveOnly && ids.some(id => quest.hiddenObjectives.has(id))) changeParticipation(task, ids, true);
    else changeParticipation(task, ids, false, true);
  };
  return button;
}

function participationControl(task) {
  const label = document.createElement('label');
  label.className = 'quest-participation';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.className = 'quest-task-skip';
  box.dataset.taskId = task.id;
  const state = participationState(task, quest.completedObjectives, quest.hiddenObjectives, quest.pausedObjectives, quest.ui.showOptional);
  box.checked = state.checked;
  box.indeterminate = state.indeterminate;
  box.disabled = !state.ids.length;
  label.addEventListener('click', e => e.stopPropagation());
  box.addEventListener('change', event => {
    event.stopPropagation();
    changeParticipation(task, participationState(task, quest.completedObjectives, quest.hiddenObjectives, null, quest.ui.showOptional).ids, box.checked);
  });
  label.append(box, '本局参与');
  return label;
}

function questRow(task, mapId, opts = {}, row = document.createElement('div'), suppressed = questSuppressedObjectives()) {
  row.replaceChildren();
  const peerState = () => JSON.stringify(listPeersFor(task.id).map(peer => [
    peer.id, peer.name, peer.badge, peer.color, peer.sync,
    task.objectives?.filter(o => peer.options.hiddenObjectives.has(o.id)).map(o => o.id),
  ]));
  const initialPeers = peerState();
  const asPeer = peerPerspective(task.id);
  const optional = quest.ui.showOptional, kill = quest.ui.showKill;
  row.refreshPeerInfo = suppressed => {
    if (initialPeers === peerState() && asPeer === peerPerspective(task.id) &&
        (optional === quest.ui.showOptional || !task.objectives?.some(optionalObjective)) &&
        (kill === quest.ui.showKill || !task.objectives?.some(o=>o.type==='shoot'))) return false;
    questRow(task,mapId,opts,row,suppressed);
    return true;
  };
  const checked = asPeer || quest.checked.has(task.id);
  row.className = 'quest-row' + (checked ? ' checked' : '') + (asPeer ? ' peer-perspective' : '');
  row.dataset.taskId = task.id;
  // 等级写到行上：验收/调试直接读 DOM 就行，不用回 dump 里按 id 反查
  // （补录层曾经让同一个 id 出现两条，反查永远只返回第一条 —— 看着像"列表没按等级排"）
  row.dataset.level = String(Number(task.level) || 0);

  // 注意：这里用 div 而不是 label —— label 会让"点任务名"变成切换勾选框，
  // 而点击任务名应该是展开目标明细、点方框才是勾选。
  const main = document.createElement('div');
  main.className = 'quest-row-main';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = checked;
  box.disabled = !!asPeer;
  box.addEventListener('change', () => {
    if (asPeer) return;
    if (prestigeDone.has(task.id)) { box.checked = checked; blockPrestigeTask(task.id); return; }
    setQuestChecked(task.id, box.checked);
    invalidateQuestRowState(true);
    row.classList.toggle('checked', box.checked);
    mine.hidden = !box.checked;
    syncTaskControl();
    if (!quest.ui.checkedOnly && !quest.ui.eitherCheckedOnly && !quest.ui.inactiveOnly && !quest.ui.showIgnored && !quest.ui.showFailed) {
      const old = row.querySelector('.quest-detail');
      if (old) old.replaceWith(questDetail(task, mapId));
    }
    if ($('#info-card')?.dataset.taskId === task.id) refreshQuestCardForMap(true);
    if (quest.ui.checkedOnly || quest.ui.eitherCheckedOnly || quest.ui.inactiveOnly || quest.ui.showIgnored || quest.ui.showFailed) {
      // 「只看已勾选」开着：勾掉一个它就该从列表里消失，只能重画
      refreshQuests();
    } else {
      // 普通勾选只影响：本组标题计数 / 地图任务点 / 图例计数 / 地图下拉勾选数 / 底栏要带。
      // 不重建列表 —— 用户 2026-11-15："一点击勾选，任务栏就会跳动一下，不要这样"。
      updateQuestGroupCount(row);
      quest.lastDrawn = syncQuestLayer();
      renderQuestCarry();
      renderLegend();
      renderMapSelect();
      refreshQuestStatLight();
    }
    saveQuestCfg(true).catch(() => {});
    // 勾上 = 我正在做这个任务 -> 任务线上它前面的环节按定义已经做完了，顺手推断一次
    qlScheduleSync();
  });

  // 勾选框热区（用户 2026-11-15："判定范围大些，把勾选框下面、任务描述左边空白部分利用上"）：
  // 包一层 <label> —— 点它内部任何位置都等于点勾选框，所以下方空白和与文字之间的间隙都能用上。
  // 只包勾选框、不包任务名（包了任务名就会"点名字 = 勾选"，那是另一条明确不要的行为）。
  const checkHit = document.createElement('label');
  checkHit.className = 'quest-check-hit';
  checkHit.appendChild(box);

  const text = document.createElement('div');
  text.className = 'quest-row-text';
  const name = document.createElement('div');
  name.className = 'quest-row-name';
  name.textContent = task.prestigeStage ? `${task.name}（${task.prestigeStage}转）` : task.name;
  const hint = taskWikiHint(task, guideOf(task.id)?.provisional);
  name.title = hint ? name.textContent + '\n' + hint : name.textContent;
  // 还没展开任务时就提醒玩家，避免把同局踩点拆成几次跑图。
  if (task.sameRaid) {
    const badge = document.createElement('span');
    badge.className = 'qbadge same-raid';
    badge.textContent = task.sameRaid.transfer ? '同场转移' : '同局完成';
    badge.title = task.sameRaid.hint;
    name.append(' ', badge);
  }
  // 图标和任务名各自负责悬停提示，避免图标继承 Wiki 来源。
  const heading = document.createElement('div');
  heading.className = 'quest-row-heading';
  heading.append(name);
  if (task.squadShared) heading.append(squadSharedBadge());
  const sub = document.createElement('div');
  sub.className = 'quest-row-sub';
  // 折叠行描述任务本身。参与和筛选状态只决定实际图钉与本局清单。
  const rowOptions = { showKill:true, showOptional:true };
  const preview = taskWithExitTargets(task, quest.dump.operationExits);
  sub.textContent = taskSummary(preview, mapId, quest.dump.maps, rowOptions);
  const badges = document.createElement('div');
  badges.className = 'quest-row-badges';
  // 本图有没有可画的东西：没有就说清楚位置在别的图（或者公开数据里压根没坐标）
  const loc = taskLocation(preview, mapId, rowOptions);
  let locBadge = '';
  if (!loc.zones.length && !loc.spots.length) {
    const names = otherMapsWithLocation(preview, mapId, rowOptions)
      .slice(0, 2)
      .map((m) => mapNameOf(m.mapId))
      .join('/');
    locBadge = names
      ? `<span class="qbadge elsewhere" title="这张图上没有该任务的位置，展开可以切过去">${escapeHtml(names)}</span>`
      : '<span class="qbadge nocord" title="公开任务数据里没有这个任务的坐标，只有文字目标">无坐标</span>';
    row.classList.add('no-loc');
  }
  // 「进图要带」的角标：要钥匙 / 要带物品的任务在折叠状态下也能一眼看出来（黄色）
  const bring = taskCarryForMap(task, mapId, { itemName:questItemName });
  const bringBadge = bring.empty
    ? ''
    : `<span class="qbadge bring" title="展开看「进图要带」：${escapeHtml([formatBringKeys(bring.keys.map(k => k.names)), bring.items.map((i) => i.name).join('、')].filter(Boolean).join(' · '))}">${bring.keys.length ? '🔑' : '📦'}${bring.keys.length + bring.items.length}</span>`;
  // 短标签只用房间稳定队号，同名队友和未勾选的其他队员都不影响编号。
  const mineChecked = !asPeer && quest.checked.has(task.id);
  const peerOwners = listPeersFor(task.id).sort((a,b)=>(a.badge || '').localeCompare(b.badge || '','zh',{numeric:true}));
  const selfColor = memberColorValue(state.cfg?.memberColor) || SELF_MEMBER_COLOR;
  const ownerBadge = peerOwners.map(peer => {
      const style = peer.color ? ` style="color:${peer.color};border-color:${peer.color}99"` : '';
      return `<span class="qbadge peer"${style} title="${escapeHtml(peer.name)}${peer.saved?'（离线）':''}">${escapeHtml(peer.badge || '队友')}</span>`;
    }).join('');
  badges.innerHTML = `
    ${opts.showTrader ? `<span class="qbadge trader" title="发布这个任务的商人">${escapeHtml(traderDisplayName(quest.tradersById.get(task.trader), state.cfg?.communityNames !== false) || '其他')}</span>` : ''}
    ${task.level > 0 ? `<span class="qbadge lv" title="接取任务所需的角色等级">Lv${task.level}</span>` : ''}
    ${task.kappa ? '<span class="qbadge kappa" title="获得 Kappa 安全箱的前置任务">Kappa</span>' : ''}
    ${!QUEST_LINE_DETACHED && !asPeer && questLine.done.has(task.id) ? '<span class="qbadge done" title="任务线里勾了「已完成」；取消上面的「已完成」筛选就看不到这一行">已完成</span>' : ''}
    ${ownerBadge}
    ${bringBadge}
    ${locBadge}`;
  const mine = document.createElement('span');
  mine.className = 'qbadge mine';
  mine.style.color = selfColor;
  mine.textContent = view.selfBadge || '我';
  mine.title = state.room?.self?.nick || '我';
  mine.hidden = !mineChecked;
  const trader = quest.tradersById.get(task.trader);
  if (trader?.slug) name.prepend(traderPortrait(trader));
  const firstPeer = badges.querySelector('.peer');
  if (firstPeer) firstPeer.before(mine);
  else badges.prepend(mine);
  text.append(heading, sub, badges);
  // 同一张图多个已勾选任务时，右侧「详情 / 完成」左边显示一条任务颜色。
  const colorStrip = document.createElement('span');
  colorStrip.className = 'quest-row-color';
  colorStrip.setAttribute('aria-hidden', 'true');
  // 右侧「详情」：和地图上点任务点弹出的是**同一张卡**（中文说明 / 攻略 / 截图 / 奖励 / Wiki 链接），
  // 这样不用先在地图上找到这个任务的标记也能看攻略。
  const actions = document.createElement('div');
  actions.className = 'quest-row-actions';
  const detailBtn = document.createElement('button');
  detailBtn.type = 'button';
  detailBtn.className = 'quest-detail-btn';
  detailBtn.textContent = '详情';
  detailBtn.title = '打开任务详情：说明 / 攻略 / 截图 / 奖励 / Wiki';
  detailBtn.addEventListener('click', (e) => {
    e.stopPropagation(); // 别顺手把这一行展开/收起
    showQuestCard({ id: task.id, label: task.name }, null);
  });
  actions.appendChild(detailBtn);
  // 「已完成」就放在「详情」正下方（用户指定的位置）：
  // 挂在展开明细底部的话，一行展开后它会掉到整个块的最右下角，找不到；
  // 放这儿则不管展不展开都固定在这一行右上角。
  // 剥离态：这颗「完成」按钮整个不画（它写的就是任务线进度，摘掉任务线就没有意义了）。
  // 注意「已完成」筛选仍然照旧工作 —— done 集合还是从配置里读进来的。
  if (!QUEST_LINE_DETACHED && !asPeer) {
    const rowDone = qlIsDone(task.id);
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'quest-row-done' + (rowDone ? ' on' : '');
    doneBtn.textContent = rowDone ? '已完成' : '完成';
    doneBtn.title = rowDone
      ? '点一下撤销：任务线里这一环取消打勾'
      : '记成已完成：任务线里这一环打勾，任务列表里默认不再显示它';
    doneBtn.addEventListener('click', (e) => {
      e.stopPropagation(); // 别顺手把这一行展开/收起
      const want = !qlIsDone(task.id);
      const at = centerOf(doneBtn); // 必须在重画之前取：qlSetTaskDone 会把这一行整个换掉
      const before = want ? qlMarkPrereqs(task.id) : 0; // 顺序线 + requires 闭包，一起标（数量用来提示）
      // advance：任务行上的「完成」和任务线里的「完成」是同一件事，勾选也得挪到下一环
      if (!qlSetTaskDone(task.id, want, { at, advance: true })) return;
      // 标记完成 = 这一行马上从列表里消失（已完成默认不显示），不提示一句会像"点丢了"
      if (want) {
        flashQuestStat(before
          ? `已标记完成 · 连同前置 ${before} 环一起标了（它们被「隐藏已完成」收起来了，关掉就能看到）`
          : '已标记完成 · 任务列表默认不再显示它（筛选里打开「已完成」能看回来）');
      }
    });
    actions.appendChild(doneBtn);
  }
  const skipBtn = document.createElement('button');
  const ignored = questLine.ignored.has(task.id);
  skipBtn.type = 'button';
  skipBtn.className = 'quest-ignore-btn' + (ignored ? ' on' : '');
  skipBtn.textContent = ignored ? '撤销不想做' : '不想做';
  skipBtn.title = ignored ? '恢复本任务，后续任务可分别恢复' : '取消接取，并连同未完成的后续任务一起隐藏';
  skipBtn.hidden = !quest.expanded.has(task.id);
  skipBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (qlSetTaskIgnored(task.id, !ignored) && !ignored) flashQuestStat('已移至「不想做」');
  });
  if (!asPeer && !questLine.done.has(task.id)) actions.appendChild(skipBtn);
  const participation = document.createElement('div');
  participation.className = 'quest-row-participation';
  participation.addEventListener('click', event => event.stopPropagation());
  function syncTaskControl() {
    participation.replaceChildren();
    if (box.checked && !asPeer && !questLine.done.has(task.id)) participation.append(participationControl(task), pauseControl(task));
  }
  syncTaskControl();
  main.append(checkHit, text, colorStrip, participation, actions);
  row.appendChild(main);

  // 展开：目标明细（点任务名展开，勾选框不触发）
  main.addEventListener('click', (e) => {
    // 勾选框外面包了一层 label（放大热区）：点它的任何位置都算"勾选"，不要顺手展开这一行
    if (e.target === box || checkHit.contains(e.target)) return;
    if (quest.expanded.has(task.id)) quest.expanded.delete(task.id);
    else quest.expanded.add(task.id);
    skipBtn.hidden = !quest.expanded.has(task.id);
    const old = row.querySelector('.quest-detail');
    if (old) old.remove();
    else row.appendChild(questDetail(task, mapId));
  });
  if (quest.expanded.has(task.id)) row.appendChild(questDetail(task, mapId));
  return row;
}

// 仅记录本次导航。切图发生在异步 IPC 回调中，目标高亮要等新图装载完毕。
let pendingQuestTarget = null;
let selectedQuestTarget = null;
function questLocationKey(mapId, point, task, entry) {
  return JSON.stringify([mapId || '', task?.id || '', entry?.index ?? null, point?.x ?? null, point?.y ?? null, point?.z ?? null, point?.markerId]);
}

function syncQuestLocationButtons(remember = true) {
  const active = selectedQuestTarget?.key;
  for (const button of document.querySelectorAll('[data-quest-location]')) {
    const selected = button.dataset.questLocation === active;
    button.textContent = selected && !button.dataset.guidePoint ? '取消定位' : button.dataset.locationLabel;
    if (button.dataset.guidePoint) button.classList.toggle('current', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  const hint = $('#quest-focus-clear');
  if (hint) hint.hidden = !selectedQuestTarget;
  $('#quest-focus-actions').hidden = !selectedQuestTarget;
  renderTaskRoute(remember);
}

function advanceQuestLocation() {
  const t = selectedQuestTarget;
  if (!routeActive || !t || t.preview || t.mapId !== currentMapId() || quest.checked.has(t.taskId) || questLine.done.has(t.taskId)) return false;
  const hidden = questSuppressedObjectives();
  const eligible = p => p.routeFocus && p.taskId === t.taskId && p.mapId === t.mapId &&
    !p.peerOnly && !hidden.has(p.objectiveId);
  // 尚未选起点或上次规划时还缺钥匙，旧路线可能没有下一站。沿用当前参与和跳过规则重新找。
  const next = quickStops.find(eligible) || remainingRouteTaskPoints(t.mapId).find(eligible);
  if (!next) return false;
  const { index, point } = next.routeFocus;
  const task = quest.tasksById.get(t.taskId);
  const objective = task?.objectives[index];
  if (!objective || objective.id !== next.objectiveId) return false;
  selectedQuestTarget = { taskId:t.taskId, index, mapId:t.mapId, point, key:questLocationKey(t.mapId, point, task, { index }) };
  view.setQuestFocus({ ...(view.scene ? aligned(t.mapId, point) : point), label:objective.text || task.name });
  highlightQuestTarget(task, { index, objective }, t.mapId);
  syncQuestLocationButtons();
  return true;
}

function clearQuestLocation(cancelPending = true, continueRoute = false) {
  if (cancelPending) pendingQuestTarget = null;
  // 自动移除已完成的定位时接续同一任务，手动清除仍退出临时跟踪。
  if (continueRoute && advanceQuestLocation()) return;
  const preview = view.questPreview;
  selectedQuestTarget = null;
  highlightQuestTarget(null, null, null);
  if (view.questFocus) view.clearQuestFocus();
  if (preview) renderLegend();
  syncQuestLocationButtons();
}

// 点位名称与地图图标都只切详情。定位单独处理，避免看下一张图时丢失观察视角。
function inspectQuestPoint(task, point) {
  showQuestCard({ id: task.id, previewMap: point.map }, point);
  $('#info-card').querySelector('.quest-point-nav')?.selectPoint(point);
}

function appendQuestPoint(parent, button, mapId, point, task, entry) {
  const jump = document.createElement('button');
  jump.type = 'button';
  jump.className = 'quest-obj-go quest-locate';
  jump.textContent = '→';
  jump.title = '定位跳转 · ' + button.textContent + ' · ' + button.title;
  jump.setAttribute('aria-label', jump.title);
  button.title = '查看详情 · ' + button.title;
  button.locate = jump;
  button.addEventListener('click', event => {
    event.stopPropagation();
    inspectQuestPoint(task, point);
  });
  bindQuestLocation(jump, mapId, point, task, entry, true);
  parent.append(button, jump);
}

function bindQuestLocation(button, mapId, point, task, entry, guidePoint = false) {
  button.dataset.questLocation = questLocationKey(mapId, point, task, entry);
  button.dataset.locationLabel = button.textContent;
  const selected = button.dataset.questLocation === selectedQuestTarget?.key;
  if (guidePoint) button.dataset.guidePoint = 'true';
  button.textContent = selected && !guidePoint ? '取消定位' : button.dataset.locationLabel;
  button.setAttribute('aria-pressed', String(selected));
  button.addEventListener('click', e => {
    e.stopPropagation();
    navigateQuestObjective(mapId, point, task, entry, guidePoint);
  });
}
function highlightQuestTarget(task, entry, mapId) {
  for (const row of document.querySelectorAll('.quest-obj-target')) row.classList.remove('quest-obj-target');
  if (!task || !entry) return;
  for (const panel of document.querySelectorAll('.quest-objectives')) {
    if (panel.dataset.taskId !== task.id) continue;
    panel.revealObjective?.(entry, mapId);
  }
}

function applyPendingQuestTarget() {
  if (!pendingQuestTarget || currentMapId() !== pendingQuestTarget.mapId) return;
  const { mapId, point, task, entry, guidePoint } = pendingQuestTarget;
  pendingQuestTarget = null;
  if (view.questFocus) view.clearQuestFocus();
  selectedQuestTarget = { taskId: task?.id, index: entry?.index, mapId, point, key: questLocationKey(mapId, point, task, entry) };
  if (point) {
    const destination = view.scene ? aligned(mapId,point) : point;
    const floor = view.questFloorSelection?.(destination);
    if (floor) { pickFloor(floor); syncFloorPicker(); }
    focusWorld(destination.x, destination.z);
    // 已完成任务不会进入本人已接图层。只借用当前目标的同图点位，清除定位时还原原图例。
    const preview = task && entry && (questLine.done.has(task.id) || quest.completedObjectives.has(entry.objective.id));
    selectedQuestTarget.preview = !!preview;
    const points = kind => (entry.points || []).filter(row => row.kind === kind && row.point.map === mapId).map(row => row.point);
    view.setQuestFocus({ ...point, label: entry?.objective.text || task?.name || point.label || '任务目标' }, preview ?
      { id:task.id, label:task.name, mine:true, zones:points('区域'), spots:points('刷新点') } : null);
  }
  highlightQuestTarget(task, entry, mapId);
  syncQuestLocationButtons();
  if (guidePoint && point) {
    const reveal = () => {
      if (selectedQuestTarget?.point === point && guideOf(task.id)?.guideHtml) revealQuestGuide(task, entry, mapId, point);
    };
    if (!quest.guides && !guideOf(task.id)) ensureGuideData().then(reveal);
    else reveal();
  }
}

/** 切换地图或目标点，复用资料库跨图聚焦 IPC；地图图钉只用于本次定位。 */
function navigateQuestObjective(mapId, point = null, task = null, entry = null, guidePoint = false) {
  if (!mapId) return;
  if (entry && pendingQuestItemPickups(task, entry.objective.id, quest.completedObjectives).length) point = null;
  const located = point && Number.isFinite(point.x) && Number.isFinite(point.z);
  const key = questLocationKey(mapId, located ? point : null, task, entry);
  if (!guidePoint && selectedQuestTarget?.key === key) { clearQuestLocation(); return; }
  pendingQuestTarget = { mapId, point: located ? point : null, task, entry, guidePoint };
  if (currentMapId() === mapId) {
    applyPendingQuestTarget();
  } else if (located) api.gotoMap({ id: mapId, x: point.x, z: point.z });
  else api.selectMap({ id: mapId });
}

/** 用户主动点击攻略/目标按钮时，只滚动任务内容自己的容器。首次打开点位卡不调用。 */
function revealQuestContent(element) {
  const containers = ['.quest-card-body', '.qg-wrap', '.quest-list', '#info-card'];
  for (const selector of containers) {
    const container = element.closest(selector);
    if (!container || !(container.scrollHeight > container.clientHeight)) continue;
    if (selector === '#info-card' && !container.querySelector('.quest-point-focus')) continue;
    const target = element.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    if (target.top < bounds.top) container.scrollTop += target.top - bounds.top;
    else if (target.bottom > bounds.bottom) container.scrollTop += target.bottom - bounds.bottom;
  }
}

function revealQuestGuide(task, entry, mapId, point = null) {
  const card = $('#info-card');
  const closed = card.dataset.taskId !== task.id || card.classList.contains('hidden');
  if (task.cameraGuide) {
    const camera = point?.camera ? point : entry.objective.zones?.find(p => p.camera);
    if (camera) {
      if (closed || card.questZone !== camera) inspectQuestPoint(task, camera);
      const body = card.querySelector('.quest-card-body');
      if (body) body.scrollTop = 0;
      return;
    }
  }
  if (point && (closed || card.questZone !== point)) return inspectQuestPoint(task, point);
  if (closed) showQuestCard({ id: task.id }, null);
  if (point && (card.querySelector('#qc-focus .quest-candidates')?.selectPoint(point) || card.querySelector('.quest-point-nav')?.selectPoint(point))) return;
  for (const node of card.querySelectorAll('.quest-guide-target')) node.classList.remove('quest-guide-target');
  const blocks = [...card.querySelectorAll('[data-objective-index]')].filter(node =>
    node.closest('.quest-guide-map-group') || node.closest('.quest-focused-guide'));
  const matches = blocks.filter(node => node.dataset.objectiveId && entry.objective.id
    ? node.dataset.objectiveId === entry.objective.id : node.dataset.objectiveIndex === String(entry.index));
  const block = matches.find(node => node.closest('.quest-guide-map-group')?.dataset.mapId === mapId) || matches[0];
  const group = block?.closest('.quest-guide-map-group');
  if (block) {
    if (group) group.open = true;
    block.classList.add('quest-guide-target');
    const body = block.closest('.quest-card-body');
    const align = () => {
      if (!body) return revealQuestContent(block);
      if (block.isConnected && block.classList.contains('quest-guide-target')) {
        body.scrollTop += block.getBoundingClientRect().top - body.getBoundingClientRect().top;
      }
    };
    align();
    if (body) {
      const pending = [...body.querySelectorAll('img[data-shot]')].filter(img =>
        img.getClientRects().length && (img.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING || block.contains(img)));
      Promise.allSettled(pending.map(img => { img.loading = 'eager'; return img.decode(); })).then(() => requestAnimationFrame(align));
    }
  } else {
    const fallback = [...card.querySelectorAll('.quest-guide-map-group')].find(node => node.dataset.mapId === mapId) || card.querySelector('.qg-guide');
    if (fallback) {
      if (fallback.tagName === 'DETAILS') fallback.open = true;
      revealQuestContent(fallback);
    }
  }
}

function sharedProgress(id) {
  return quest.ui.eitherCheckedOnly && quest.peerIdx?.ids.has(id) && !peerPerspective(id) &&
    !(quest.ui.searchAll && quest.ui.query?.trim()) ? peerHiddenFor(id) : null;
}

function combinedHidden(id, mine) {
  const peers = sharedProgress(id);
  return peers ? new Set([...peers].filter(oid => mine?.has(oid))) : mine;
}

function peerProgressSignature(id) {
  const hidden = peerPerspective(id) ? peerHiddenFor(id) : sharedProgress(id);
  return JSON.stringify([hidden && [...hidden], listPeersFor(id).map(m => m.saved || m.name)]);
}

function peerSkipsFor(task) {
  if (peerPerspective(task.id)) return peerHiddenFor(task.id);
  if (!quest.peerSkipped?.size || quest.checked.has(task.id)) return;
  const peers = sharingPeers(state.room).filter(peer => state.room.quests[peer.id].includes(task.id));
  if (!peers.length) return;
  const masks = peers.map(peer => peerObjectiveMask(peer, quest.peerSkipped));
  return new Set([...masks[0]].filter(id => masks.every(mask => mask.has(id))));
}

function refreshQuestCardForMap(preserveLocation = false) {
  const card = $('#info-card');
  if (!card || card.classList.contains('hidden') || !card.querySelector('.quest-objectives')) return;
  const scroll = card.querySelector('.quest-card-body')?.scrollTop;
  showQuestCard({ id: card.dataset.taskId, previewMap: preserveLocation && card.questZone?.map },
    preserveLocation ? card.questZone : null, true);
  if (preserveLocation && scroll) card.querySelector('.quest-card-body')?.scrollTo(0, scroll);
}

/** 侧栏和地图卡片共用的目标面板。当前未完成目标直显，其余地图及已完成目标折叠。 */
function questObjectives(task, mapId, focus = null) {
  const panel = document.createElement('section');
  panel.className = 'quest-objectives';
  panel.dataset.taskId = task.id;
  const preview = taskWithExitTargets(task, quest.dump?.operationExits);
  const model = compactObjectiveModel(questObjectiveModel(preview, mapId, peerSkipsFor(task)), mapId);
  const toolbar = document.createElement('div');
  toolbar.className = 'quest-objectives-toolbar';
  const heading = document.createElement('strong');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'quest-objectives-toggle';
  toolbar.append(heading, toggle);
  if ((task.sourceName || task.name) === '新起点' && task.objectives?.some(dollCategoryForObjective)) {
    const track = document.createElement('button');
    track.type = 'button';
    track.className = 'quest-obj-go quest-doll-track';
    track.textContent = '追踪';
    track.title = '开启玩偶刷点，并按本任务还缺的类别自动筛选';
    track.addEventListener('click', e => { e.stopPropagation(); trackDolls(task); });
    toolbar.append(track);
  }
  const list = document.createElement('div');
  list.className = 'quest-obj-list';
  panel.append(toolbar);
  if (task.sameRaid) {
    const note = document.createElement('small');
    note.className = 'quest-obj-prerequisite same-raid';
    note.textContent = task.sameRaid.hint;
    panel.append(note);
  }
  panel.append(list);
  const peerMask = peerPerspective(task.id) ? peerHiddenFor(task.id) : null;
  const sharedMask = sharedProgress(task.id);
  const mineDone = id => questLine.done?.has(task.id) || quest.completedObjectives?.has(id);
  const peerNeeds = id => sharedMask && !sharedMask.has(id);
  const complete = entry => peerMask ? peerMask.has(entry.objective.id) : mineDone(entry.objective.id) && !peerNeeds(entry.objective.id);
  const groupNodes = [];
  let covered = new Set();
  const focusedEntry = focus && model.entries.find(entry => entry.index === focus.index);
  const focusedRows = focusedEntry && document.createElement('div');
  if (focusedRows) focus.container.appendChild(focusedRows);

  function renderEntry(entry, groupMap, container, preferredPoint = null) {
    const o = entry.objective;
    const line = document.createElement('div');
    line.className = 'quest-obj' + (o.optional ? ' optional' : '');
    line.dataset.objectiveIndex = String(entry.index);
    line.dataset.mapId = groupMap || '';
    if (selectedQuestTarget && selectedQuestTarget.taskId === task.id && selectedQuestTarget.index === entry.index && selectedQuestTarget.mapId === groupMap) line.classList.add('quest-obj-target');
    const targets = entry.points.filter(({ point }) => point.map === groupMap).map(({ point }) => point);
    const target = preferredPoint || targets[0] || null;
    if (preferredPoint) line.classList.add('quest-obj-target');
    const content = document.createElement('div');
    content.className = 'quest-obj-content';
    const actions = document.createElement('div');
    actions.className = 'quest-obj-actions';
    if ((!optionalObjective(o) || quest.ui.showOptional) && !peerMask && quest.checked.has(task.id) && o.id && !questLine.done?.has(task.id)) {
      const participation = document.createElement('label');
      participation.className = 'quest-participation';
      participation.title = '取消后，本局地图、路线和携带清单会跳过这一项。切图或新局自动恢复。';
      const include = document.createElement('input');
      include.type = 'checkbox';
      include.className = 'quest-skip';
      include.dataset.taskId = task.id;
      include.dataset.objectiveId = o.id;
      include.checked = !quest.hiddenObjectives.has(o.id) && !quest.pausedObjectives.has(o.id);
      participation.addEventListener('click', event => event.stopPropagation());
      include.addEventListener('change', event => {
        event.stopPropagation();
        if (!quest.tasksById.get(task.id)?.objectives?.some(objective => objective.id === o.id)) return;
        changeParticipation(task, [o.id], include.checked);
      });
      participation.append(include, '本局参与');
      if (!mineDone(o.id)) actions.append(participation, pauseControl(task, o.id));
    }
    const tag = document.createElement('span');
    tag.className = 'quest-obj-type';
    const multi = !peerMask && o.id && Number.isSafeInteger(o.count) && o.count > 1 && !questLine.done.has(task.id);
    tag.textContent = typeLabel(o.type) + (!multi && o.count > 1 ? ` ×${o.count}` : '');
    if (o.squadShared) tag.prepend(squadSharedBadge());
    if (optionalObjective(o)) tag.prepend('可选 · ');
    const txt = document.createElement('span');
    txt.className = 'quest-obj-text';
    txt.textContent = o.anyItem ? (o.text || '') + '（任意：' + o.anyItem.label + ' ×' + o.anyItem.count + '）' : o.text || '（无描述）';
    content.append(tag, txt);
    if (peerNeeds(o.id) && (mineDone(o.id) || quest.hiddenObjectives.has(o.id) || quest.pausedObjectives.has(o.id))) {
      const hint = document.createElement('span');
      hint.className = 'qbadge';
      hint.textContent = '队友仍需完成';
      content.append(hint);
    }
    const pickups = peerMask || mineDone(o.id) ? [] : pendingQuestItemPickups(task, o.id, quest.completedObjectives);
    if (pickups.length) {
      const hint = document.createElement('small');
      hint.className = 'quest-obj-prerequisite';
      hint.textContent = `需先在 ${questItemPickupMaps(pickups).map(mapNameOf).join(' / ')} 拾取任务物品`;
      content.append(hint);
    }
    line.append(content);
    content.append(actions);
    const category = typeof dollCategoryForObjective === 'function' && dollCategoryForObjective(o);
    if (category) {
      const filter = document.createElement('button');
      filter.type = 'button';
      filter.className = 'quest-obj-go quest-doll-filter';
      filter.textContent = `查看${category}玩偶刷点`;
      filter.addEventListener('click', event => { event.stopPropagation(); selectDolls(new Set([category])); });
      actions.append(filter);
    }
    if (!peerMask && o.id && !questLine.done?.has(task.id)) {
      const doneBox = document.createElement('input');
      doneBox.type = 'checkbox';
      doneBox.className = 'quest-obj-complete';
      doneBox.checked = quest.completedObjectives?.has(o.id) || false;
      doneBox.title = '保存到当前模式的任务进度，可取消';
      if (task.sameRaid && !doneBox.checked) {
        doneBox.disabled = raidExitBlocked(task, o.id, quest.completedObjectives);
        doneBox.title = doneBox.disabled ? '请先在本局完成其他必选目标' : task.sameRaid.hint;
      }
      const label = document.createElement('label');
      label.className = 'quest-obj-complete-label';
      const completeText = document.createElement('span');
      completeText.textContent = doneBox.disabled ? '先完成本局必选目标' :
        task.sameRaid && !o.optional ? '本局完成' : '已完成';
      label.append(doneBox, completeText);
      let input;
      const submit = async value => {
        if (doneBox.disabled) return;
        doneBox.disabled = true;
        if (input) input.disabled = true;
        try {
          await setQuestItemSubmitted(task.id, o.id, value, true);
        } catch {
          doneBox.checked = quest.completedObjectives.has(o.id);
          doneBox.disabled = false;
          if (input) {
            input.value = String(objectiveCount(quest, o));
            input.disabled = false;
          }
          showQuestNotice('任务目标进度保存失败，请重试');
        }
      };
      if (multi) {
        const count = document.createElement('label');
        count.className = 'quest-obj-count';
        input = document.createElement('input');
        input.type = 'number';
        input.min = '0';
        input.max = String(o.count);
        input.step = '1';
        input.value = String(objectiveCount(quest, o));
        input.setAttribute('aria-label', `${o.text || typeLabel(o.type)} 已完成数量`);
        input.addEventListener('keydown', event => {
          event.stopPropagation();
          if (event.key === 'Enter') { event.preventDefault(); input.blur(); }
        });
        input.addEventListener('change', () => {
          const n = input.valueAsNumber;
          if (!Number.isSafeInteger(n) || n < 0 || n > o.count) {
            input.value = String(objectiveCount(quest, o));
            showQuestNotice(`请输入 0 到 ${o.count} 之间的整数`);
          } else if (n !== objectiveCount(quest, o)) void submit(n);
        });
        count.append('进度', input, ` / ${o.count}`);
        actions.append(count);
      }
      if (o.type === 'giveItem' || o.type === 'giveQuestItem') {
        const bar = document.createElement('progress');
        bar.className = 'qi-submit-progress';
        bar.max = o.count || 1;
        bar.value = doneBox.checked ? bar.max : objectiveCount(quest, o);
        bar.setAttribute('aria-label', (o.text || '已交') + ' ' + bar.value + '/' + bar.max);
        actions.append(bar);
      }
      doneBox.addEventListener('click', e => {
        e.stopPropagation();
        void submit(doneBox.checked);
      });
      actions.appendChild(label);
    }
    for (const id of [...new Set([o.item, ...(o.itemIds || [])].filter(Boolean))].slice(0, 24)) {
      const name = questItemName(id);
      const group = document.createElement('span');
      group.className = 'quest-product';
      const icon = document.createElement('button');
      icon.type = 'button';
      icon.className = 'quest-item-icon';
      icon.title = quest.dump?.keyIds?.has(id) ? '查看钥匙详情与开锁位置' : '在物品资料库打开';
      icon.setAttribute('aria-label','查看'+name);
      icon.addEventListener('click', e => { e.stopPropagation(); openQuestCatalogItem(id); });
      const image = document.createElement('img');
      image.loading = 'lazy';
      image.alt = '';
      const wiki = quest.dump?.wikiItems?.[id];
      const src = wiki && taskWikiItemIcon(wiki) || (/^[a-f0-9]{24}$/.test(id) ? 'app://data/item-icons/'+id+'-icon.webp' : '');
      if (src) {
        image.onerror=()=>{image.hidden=true; icon.prepend('◇');};
        image.src=src;
        icon.appendChild(image);
      } else icon.textContent = '◇';
      const mode = quest.progressMode === 'pve' ? 'pve' : 'regular';
      const fir = o.foundInRaid ?? (['findItem','giveItem'].includes(o.type) && (
        /在战局(内|中)找到/.test(o.text) || quest.itemNeeds?.[mode]?.[id]?.some(row=>row.foundInRaid &&
          (row.questId ? row.questId === task.id : row.name === task.name))));
      if (fir) {
        const mark = document.createElement('b');
        mark.className='op-item-fir';
        mark.textContent='√';
        mark.title='需要在战局中找到或合成';
        icon.appendChild(mark);
      }
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'quest-item-link';
      item.dataset.itemCopy = item.textContent = name;
      group.append(icon, item);
      actions.appendChild(group);
    }
    if (target && targets.length <= 1) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'quest-obj-go';
      go.textContent = target.exitId ? '定位 · ' + target.label : preferredPoint ? '定位到地图' : target.map === mapId ? '定位' : '切图定位';
      go.title = mapNameOf(target.map);
      bindQuestLocation(go, target.map, target, task, entry);
      actions.appendChild(go);
    }
    if (!target && groupMap && !entry.shared) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'quest-obj-go';
      go.textContent = groupMap === mapId ? '查看目标' : '切图查看';
      go.title = '此目标没有收录坐标';
      bindQuestLocation(go, groupMap, null, task, entry);
      actions.append(go);
    }
    if (!preferredPoint && guideOf(task.id)?.guideHtml) {
      const guideGo = document.createElement('button');
      guideGo.type = 'button';
      guideGo.className = 'quest-obj-go quest-guide-go';
      guideGo.textContent = '攻略';
      guideGo.addEventListener('click', e => { e.stopPropagation(); revealQuestGuide(task, entry, groupMap); });
      actions.append(guideGo);
    }
    if (complete(entry) || (!peerMask && !peerNeeds(o.id) && (quest.hiddenObjectives.has(o.id) || quest.pausedObjectives.has(o.id)))) line.classList.add('obj-hidden');
    container.appendChild(line);
    if (preferredPoint && focus?.candidates) return;
    const choices = candidatePoints(entry,groupMap);
    if (choices.length) {
      if (/任意一|任选一/.test(o.text)) {
        const note = document.createElement('span');
        note.className = 'qbadge';
        note.textContent = '本区域任选一处';
        content.append(note);
      }
      candidatePicker(content,choices,choices[0],p=>inspectQuestPoint(task,p),
        p=>navigateQuestObjective(groupMap,p,task,entry,true));
      for (const point of targets.filter(p => !choices.includes(p))) {
        const go = document.createElement('button');
        go.type = 'button';
        go.textContent = '定位到判定区';
        bindQuestLocation(go, point.map, point, task, entry);
        content.append(go);
      }
      return;
    }
    if (targets.length > 1) {
      const points = document.createElement('div');
      points.className = 'quest-obj-points';
      points.setAttribute('aria-label', '目标点位');
      targets.forEach((point, index) => {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'quest-obj-go quest-obj-point';
        go.textContent = entry.hasGuideSpots && o.zones?.includes(point) ? '判定区' : `点位${index + 1}`;
        go.title = `${mapNameOf(point.map)} · ${point.x.toFixed(1)}, ${point.z.toFixed(1)}`;
        if (preferredPoint === point) go.classList.add('current');
        if (point.label) go.title += ' · ' + point.label;
        appendQuestPoint(points, go, point.map, point, task, entry);
      });
      compactPointButtons(points);
      content.append(points);
    }
  }
  function render() {
    // 库存面板已接管的目标无需重复显示。
    const visibleModel = { ...model, entries: model.entries.filter(entry =>
      !covered.has(entry.index) && (quest.ui.showOptional || !optionalObjective(entry.objective))) };
    const groups = objectiveMapGroups(visibleModel, mapId, complete, focusedEntry?.index);
    panel.hidden = !visibleModel.entries.length;
    if (focusedRows) {
      focusedRows.replaceChildren();
      renderEntry(focusedEntry, mapId, focusedRows, focus.point);
    }
    const opened = new Set(groupNodes.filter(node => node.open).map(node => `${node.dataset.mapId}:${node.dataset.completed}`));
    const currentIndices = new Set(model.current.map(entry => entry.index));
    const otherCount = new Set(groups.collapsed.filter(group => group.mapId && group.mapId !== mapId && !group.completed)
      .flatMap(group => group.entries.filter(entry => !currentIndices.has(entry.index) && !complete(entry)).map(entry => entry.index))).size;
    const counts = [];
    if (groups.current.length || otherCount) counts.push(`本图待完成（${groups.current.length}）`);
    if (otherCount) counts.push(`其他地图待完成（${otherCount}）`);
    if (groups.general.length) counts.push(`通用待完成（${groups.general.length}）`);
    heading.textContent = counts.join(' · ') || '任务目标';
    list.replaceChildren();
    groupNodes.length = 0;
    for (const entry of groups.current) renderEntry(entry, mapId, list);
    for (const entry of groups.general) renderEntry(entry, null, list);
    for (const group of groups.collapsed) {
      const details = document.createElement('details');
      details.className = 'quest-objective-map-group';
      details.dataset.mapId = group.mapId || '';
      details.dataset.completed = String(Boolean(group.completed));
      details.open = opened.has(`${details.dataset.mapId}:${details.dataset.completed}`);
      const summary = document.createElement('summary');
      summary.textContent = `${group.mapId ? mapNameOf(group.mapId) : '通用目标'}${group.completed ? ' · 已完成' : ''}（${group.entries.length}）`;
      details.appendChild(summary);
      for (const entry of group.entries) renderEntry(entry, group.mapId, details);
      groupNodes.push(details);
      details.addEventListener('toggle', updateToggle);
      list.appendChild(details);
    }
    updateToggle();
    const otherLocatedMaps = model.maps.filter(map => map.id !== mapId && map.entries.some(entry => entry.points.some(({ point }) => point.map === map.id)));
    const hasCurrentPoint = model.current.some(entry => entry.points.some(({ point }) => point.map === mapId));
    if (mapId && !hasCurrentPoint && otherLocatedMaps.length) {
      const hint = document.createElement('div');
      hint.className = 'quest-obj quest-obj-none';
      hint.textContent = `当前地图没有该任务的位置，可以切到：${otherLocatedMaps.map(map => mapNameOf(map.id)).join('、')}（见下方地图与目标跳转）`;
      list.appendChild(hint);
    } else if (!groups.current.length && !groups.general.length && !focusedEntry && !groups.collapsed.length) {
      const none = document.createElement('div');
      none.className = 'quest-obj quest-obj-none';
      none.textContent = !model.entries.length ? '没有目标数据' : !mapId ? '尚未选择地图，请展开全部目标' : '当前地图没有未完成目标，其他目标可按地图展开';
      list.appendChild(none);
    }
  }
  function updateToggle() {
    const allOpen = groupNodes.length > 0 && groupNodes.every(node => node.open);
    toggle.hidden = !groupNodes.length;
    toggle.textContent = allOpen ? '收起其他目标' : '展开全部目标';
    toggle.setAttribute('aria-expanded', String(allOpen));
  }
  function revealObjective(entry, targetMap = null) {
    const rows = [...(focusedRows?.querySelectorAll('.quest-obj') || []), ...list.querySelectorAll('.quest-obj')];
    for (const row of rows) row.classList.remove('quest-obj-target');
    const matching = rows.filter(row => row.dataset.objectiveIndex === String(entry.index));
    const line = matching.find(row => row.dataset.mapId === targetMap) || matching[0];
    if (line) {
      const group = line.closest('.quest-objective-map-group');
      if (group) group.open = true;
      line.classList.add('quest-obj-target');
      if (!focus) revealQuestContent(line);
      updateToggle();
    }
  }
  toggle.addEventListener('click', () => {
    const open = !groupNodes.every(node => node.open);
    for (const group of groupNodes) group.open = open;
    updateToggle();
  });
  panel.refreshGroups = render;
  panel.coverCollection = items => {
    const coveredIds = new Set(items.map(row => row.objectiveId).filter(Boolean));
    const handIns = general.filter(({ objective }) => objective.type === 'giveItem' && coveredIds.has(objective.id));
    const next = new Set(handIns.map(entry => entry.index));
    for (const { objective, index } of general) {
      if (objective.type !== 'findItem' || !objective.itemIds?.length) continue;
      if (handIns.some(({ objective: handIn }) => handIn.count === objective.count
        && handIn.itemIds?.length === objective.itemIds.length
        && objective.itemIds.every(id => handIn.itemIds.includes(id)))) next.add(index);
    }
    if (next.size === covered.size && [...next].every(index => covered.has(index))) return;
    covered = next;
    for (const button of menu.querySelectorAll('[data-collection-index]')) button.hidden = covered.has(Number(button.dataset.collectionIndex));
    if (generalGroup) generalGroup.hidden = general.every(entry => covered.has(entry.index));
    render();
  };
  panel.revealObjective = revealObjective;
  render();

  const menu = document.createElement('details');
  menu.className = 'quest-objective-navigation';
  const summary = document.createElement('summary');
  summary.textContent = '地图与目标跳转';
  menu.appendChild(summary);
  for (const map of model.maps) {
    const group = document.createElement('div');
    group.className = 'quest-objective-nav-group';
    const mapGo = document.createElement('button');
    mapGo.type = 'button';
    mapGo.className = 'quest-objective-map-go';
    mapGo.textContent = `${mapNameOf(map.id)}${map.id === mapId ? '（当前）' : ' · 切换地图'}`;
    mapGo.disabled = map.id === mapId;
    mapGo.addEventListener('click', () => navigateQuestObjective(map.id));
    group.appendChild(mapGo);
    for (const entry of map.entries) {
      if (!quest.ui.showOptional && optionalObjective(entry.objective)) continue;
      const label = document.createElement('div');
      label.className = 'quest-objective-nav-label';
      label.textContent = `${entry.index + 1}. ${entry.objective.text || typeLabel(entry.objective.type)}`;
      group.appendChild(label);
      const points = entry.points.filter(({ point }) => point.map === map.id);
      if (!points.length) {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'quest-obj-go quest-objective-text-go';
        go.textContent = map.id === mapId ? '查看文字目标（无坐标）' : '切图查看文字目标（无坐标）';
        go.addEventListener('click', () => {
          navigateQuestObjective(map.id, null, task, entry);
        });
        group.appendChild(go);
      }
      const choices=candidatePoints(entry,map.id);
      if (choices.length) {
        candidatePicker(group,choices,choices[0],p=>inspectQuestPoint(task,p),
          p=>navigateQuestObjective(map.id,p,task,entry,true));
        continue;
      }
      const pointRow = document.createElement('div');
      pointRow.className = 'quest-obj-points';
      points.forEach(({ point, kind }, index) => {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'quest-obj-go quest-objective-point-go';
        go.textContent = kind === '区域' && entry.hasGuideSpots ? '判定区' : `点位${index + 1}`;
        go.title = `${kind} · ${point.x.toFixed(1)}, ${point.z.toFixed(1)}`;
        appendQuestPoint(pointRow, go, map.id, point, task, entry);
      });
      compactPointButtons(pointRow);
      if (points.length) group.appendChild(pointRow);
    }
    menu.appendChild(group);
  }
  const general = model.entries.filter(entry => !entry.shared && !entry.maps.length);
  let generalGroup = null;
  if (general.length) {
    const group = document.createElement('div');
    group.className = 'quest-objective-nav-group';
    const title = document.createElement('strong');
    title.textContent = '通用目标';
    generalGroup = group;
    group.appendChild(title);
    for (const entry of general) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'quest-obj-go quest-objective-text-go';
      go.textContent = `${entry.index + 1}. ${entry.objective.text || typeLabel(entry.objective.type)}`;
      go.dataset.collectionIndex = String(entry.index);
      go.addEventListener('click', () => revealObjective(entry));
      group.appendChild(go);
    }
    menu.appendChild(group);
  }
  if (model.maps.length || general.length) panel.appendChild(menu);
  return panel;
}

function questRequirementContext() {
  const mode = normMode(quest.progressMode || state.gameMode);
  return {
    mode, tasksById: quest.tasksById, tradersById: quest.tradersById,
    checkedTaskIds: quest.checked, doneTaskIds: questLine.done, peerTaskIds: quest.ui.peerCheckedOnly ? quest.peerIdx?.ids : null,
    hideDone: !!quest.ui.hideDonePrereqs,
    faction: (mode === 'pve' ? state.cfg?.pveFaction : state.cfg?.pvpFaction) || 'USEC',
    playerStatus: state.cfg?.playerStatusByMode?.[mode],
    communityNames: state.cfg?.communityNames !== false,
  };
}

function refreshQuestRequirementPanels(selector = '.quest-requirements') {
  const panels = document.querySelectorAll(selector);
  if (!panels.length) return;
  const context = questRequirementContext();
  for (const panel of panels) panel.refreshRequirements(context);
}

function questRequirementsFor(task) {
  const panel = createQuestRequirementPanel(document, task, {
    onHideDone(value) {
      quest.ui.hideDonePrereqs = value;
      refreshQuestRequirementPanels();
      saveQuestCfg();
    },
    onTask: id => {
      selectAtlasMarker(view,null);
      $('#info-card').classList.add('hidden');
      focusQuest(id, { fromLine: true });
    },
    onTrader: (id, tier) => {
      rememberQuestFilters();
      setQuestPanelOpen(true);
      quest.requirementTier = tier;
      if (tier) {
        quest.ui.query = $('#quest-q').value = '';
        quest.ui.levelMax = 0;
        $('#quest-level').value = '0';
        for (const [key, sel] of [['mapOnly', '#qc-map'], ['locationOnly', '#qc-loc'], ['checkedOnly', '#qc-checked'],
          ['peerCheckedOnly', '#qc-peer'], ['eitherCheckedOnly', '#qc-either'], ['squadOnly', '#qc-squad'], ['showDone', '#qc-done'], ['showIgnored', '#qc-ignored'], ['showFailed', '#qc-failed']]) {
          quest.ui[key] = false;
          $(sel).classList.remove('active');
        }
        selectAtlasMarker(view,null);
        $('#info-card').classList.add('hidden');
      }
      quest.ui.trader = id;
      quest.collapsedTraders.delete(id);
      $('#quest-trader').value = id;
      refreshQuests();
      saveQuestCfg();
    },
  });
  panel.refreshRequirements(questRequirementContext());
  return panel;
}

/** 目标明细：类型 + 中文描述 + （有地点时）定位按钮 */
function questDetail(task, mapId) {
  const wrap = document.createElement('div');
  wrap.className = 'quest-detail';
  // 最上面先给「进图要带」：钥匙 / 要带进图放置·使用的物品（黄色高亮，一眼能看到）
  const bring = questCarryForTask(task, mapId);
  if (!bring.empty) wrap.appendChild(questBringBox(bring));
  const objectives = questObjectives(task, mapId);
  wrap.appendChild(objectives);
  const owners = questOwnersOf(task.id);
  if ([...owners].some(Boolean)) wrap.insertAdjacentHTML('beforeend',questOwnerHtml(owners));
  if (!peerPerspective(task.id)) {
    wrap.append(questInventory.create(task.id, { onRows: items => objectives.coverCollection?.(items), compact:true, collapsible:true }));
    if (!quest.checked.has(task.id) && !questLine.done.has(task.id)) wrap.append(questRequirementsFor(task));
  }

  const acts = document.createElement('div');
  acts.className = 'quest-detail-actions';
  if (quest.leaderQuests) {
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = '管理队友任务';
    edit.dataset.leaderTask = task.id;
    edit.hidden = !eligiblePeers(state.room,task.id).length;
    edit.onclick = e => { e.stopPropagation(); quest.leaderQuests.open(task.id); };
    acts.append(edit);
  }
  const failed = questLine.failed.has(task.id);
  const failBtn = document.createElement('button');
  failBtn.type = 'button';
  failBtn.className = 'quest-ignore-btn quest-fail-btn' + (failed ? ' on' : '');
  const conflictFailed = quest.byMode?.[quest.progressMode]?.conflictFailed?.has(task.id);
  failBtn.textContent = conflictFailed ? '冲突失败' : failed ? '撤销失败' : '标记失败';
  failBtn.disabled = Boolean(conflictFailed);
  failBtn.title = conflictFailed ? '当前角色已完成互斥任务' : failed ? '恢复本任务，可重新接取' : '仅标记本任务失败，不影响后续任务';
  failBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (blockPrestigeTask(task.id)) return;
    if (failed) questLine.failed.delete(task.id);
    else {
      quest.checked.delete(task.id);
      questLine.ignored.delete(task.id);
      questLine.failed.add(task.id);
    }
    saveQuestCfg(true).catch(() => {});
    refreshQuests();
    qlRepaintSoon();
    flashQuestStat(failed ? '已撤销失败' : '已移至「失败」');
  });
  if (!peerPerspective(task.id) && !questLine.done.has(task.id)) acts.append(failBtn);
  wrap.appendChild(acts);

  return wrap;
}

/** 状态栏临时说一句话，过几秒自动回到 refreshQuests 写的那句 */
let questStatTimer = null;
function flashQuestStat(text) {
  const el = $('#quest-stat');
  if (!el) return;
  if (!questStatTimer) el.dataset.keep = el.textContent;
  el.textContent = text;
  clearTimeout(questStatTimer);
  questStatTimer = setTimeout(() => {
    questStatTimer = null;
    if (el.dataset.keep != null) {
      el.textContent = el.dataset.keep;
      delete el.dataset.keep;
    }
  }, 2800);
}

/**
 * 「进图要带」块的 HTML（信息卡片用 innerHTML，侧边栏用 DOM 节点，样式是同一套）。
 * 只列真正要带进战局的东西：钥匙（同组是"或"关系）+ 放置/使用类任务物品。
 */
function questItemLink(id, name = questItemName(id), key = false) {
  const attrs = key || quest.dump?.keyIds?.has(id) ? 'data-key-info title="查看钥匙详情与开锁位置"' : 'title="在物品资料库打开"';
  const icon = taskWikiItemIcon(quest.dump?.wikiItems?.[id] || {}) || (/^[a-f0-9]{24}$/.test(id) ? 'app://data/item-icons/'+id+'-icon.webp' : '');
  return `<span class="quest-product"><button type="button" aria-label="查看${escapeHtml(name)}" class="quest-item-icon" data-quest-item="${escapeHtml(id)}" ${attrs}>${icon ? '<img loading="lazy" alt="" src="'+escapeHtml(icon)+'">' : '◇'}</button><button type="button" class="quest-item-link" data-item-copy="${escapeHtml(name)}">${escapeHtml(name)}</button></span>`;
}

function questCarryForTask(task, mapId, hiddenObjectives = questSuppressedObjectives()) {
  const peer = peerPerspective(task.id);
  const omitted = !peer && peerSkipsFor(task);
  return taskCarryForMap(task, mapId, {
    hiddenObjectives: peer ? peerHiddenFor(task.id) : omitted ? new Set([...hiddenObjectives, ...omitted]) : combinedHidden(task.id, hiddenObjectives),
    doneIds: peer ? null : questLine.done, itemName: questItemName,
  });
}

function questBringHtml(bring, title = '进图要带') {
  if (!bring || bring.empty) return '';
  const rows = [];
  function row(kind, tag, id, name, amount = '') {
    rows.push(`<div class="qb-row qb-${kind}"><span class="qb-tag">${tag}</span>
      <span class="qb-name">${questItemLink(id, name, kind === 'keys')}${amount}</span></div>`);
  }
  for (const group of bring.keys) {
    group.ids.forEach((id, i) => row('keys', i ? '或' : '钥匙', id, group.names?.[i] || questItemName(id)));
  }
  for (const it of bring.items) {
    const split = bring.mapId && it.count !== it.total;
    const amount = split ? `本图 ×${it.count} · 全任务 ×${it.total}` : `×${it.total}`;
    row('items', '物品', it.id, it.name, ` <b>${amount}</b>`);
  }
  for (const note of bring.notes || []) rows.push('<div class="qb-note">' + escapeHtml(note) + '</div>');
  return '<div class="quest-bring"><div class="qb-title">' + escapeHtml(title) + '</div>' + rows.join('') + '</div>';
}

// 同一次展开可能同时生成侧栏、攻略和底栏。按物品 ID 合并查询，避免每行一次 IPC。
const pendingCarryHints = new Map();
let carryCache = new Map();
let carryContext = '';
let carryRevision = 0;
function invalidateCarryHints() {
  carryContext = '';
  if (quest.dump) renderQuestCarry();
}

let carryUpdateTimer;
function scheduleCarrySupply(mode) {
  if (mode && mode !== normMode(state.gameMode)) return;
  // 整仓识别可能逐项通知。一次合并查询当前格，未显示的旧库存不再复用。
  clearTimeout(carryUpdateTimer);
  carryUpdateTimer = setTimeout(() => {
    carryCache = new Map();
    for (const el of document.querySelectorAll('#qcarry-body .carry-flea[hidden], .quest-bring .carry-flea')) el.reloadCarry?.();
  }, 80);
}

function syncCarryAccess(mode) {
  for (const row of document.querySelectorAll('#qcarry-body .carry-choice')) row.refreshAccess?.(mode);
}

function carryHint(parent, ids, notify, hidden = false) {
  const el = document.createElement('small');
  el.className = 'carry-flea';
  parent.append(el);
  el.hidden = hidden;
  const mode = normMode(state.gameMode);
  let previous;
  const apply = entries => {
    const level = state.cfg.playerStatusByMode?.[mode]?.pmcLevel;
    if (hidden) {
      const signature = JSON.stringify([level,entries]);
      if (signature === previous) return;
      previous = signature;
    }
    const access = entries[0]?.access;
    el.textContent = carryFleaLabel(access);
    el.title = keyFleaHint(access, level);
    const locked = entries.every(({ access }) => access?.protect || access?.blocked);
    el.classList.toggle('locked', locked);
    notify?.(locked ? el.title : el.textContent, locked, entries.map(e => e.access?.short),
      entries.map(e => ({ ...e.supply, buy:e.access?.buy, blocked:e.access?.blocked, season:e.access?.season,
        protected:e.access?.protect, levelUnknown:!(level > 0) && !!e.access?.buy, flea:keyFleaHint(e.access, level) })));
  };
  // 同批核对的异步报价只补信息，已知楼栋和简称在首次绘制时直接复用。
  el.reloadCarry = () => requestCarryHints(el, ids, apply, mode);
  if (ids.every(id => carryCache.has(id))) return apply(ids.map(id => carryCache.get(id)));
  requestCarryHints(el, ids, apply, mode);
}

function requestCarryHints(el, ids, apply, mode) {
  pendingCarryHints.set(el, { ids, apply, mode });
  if (pendingCarryHints.size > 1) return;
  queueMicrotask(async () => {
    const mode = normMode(state.gameMode);
    const rows = [...pendingCarryHints].filter(([, row]) => row.mode === mode);
    pendingCarryHints.clear();
    if (!rows.length) return;
    const cache = carryCache;
    const all = [...new Set(rows.flatMap(([, row]) => row.ids))];
    const access = {}, supplies = {};
    for (let i = 0; i < all.length; i += 512) {
      const batch = all.slice(i, i + 512);
      const [prices, offers] = await Promise.all([
        api.keyFlea(batch, mode).catch(() => ({})),
        api.carrySupply ? api.carrySupply(mode, batch).catch(() => ({})) : {},
      ]);
      if (mode !== normMode(state.gameMode) || cache !== carryCache) return;
      Object.assign(access, prices);
      Object.assign(supplies, offers);
    }
    for (const [el, { ids, apply }] of rows) {
      if (!el.isConnected || cache !== carryCache) continue;
      apply(ids.map(id => {
        const entry = { access:access[id], supply:supplies[id] };
        if (supplies[id]) cache.set(id, entry);
        return entry;
      }));
    }
  });
}

function showBringSources(parent, entry) {
  const title = supplyKinds(entry?.sources);
  let details = parent.querySelector('.qb-sources');
  if (!title) { details?.remove(); return; }
  if (!details) {
    details = document.createElement('details');
    details.className = 'qb-sources';
    const summary = document.createElement('summary');
    summary.title = '展开查看解锁条件、报价和材料缺口';
    const report = document.createElement('div');
    report.className = 'carry-report';
    details.append(summary, report);
    details.addEventListener('click', e => e.stopPropagation());
    parent.append(details);
  }
  const [summary, report] = details.children;
  summary.textContent = title;
  const render = () => {
    if (!details.open) return;
    renderCarryOffers(report, [entry], 1, { showStock:false, portrait:traderPortrait,
      item:openQuestCatalogItem, task:jumpCarryTask }, (label, tooltip, click) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.title = tooltip;
      button.textContent = label;
      button.onclick = click;
      return button;
    });
  };
  details.ontoggle = render;
  render();
}

function carryTools(parent, id, name) {
  if (!quest.dump?.items?.[id]) return carryHint(parent, [id], (_t,_l,_s,[entry]) => showBringSources(parent,entry));
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'carry-copy';
  copy.textContent = '复制';
  let term = fleaSearchTerm({ name });
  copy.title = fleaCopyHint(term);
  carryHint(parent, [id], (_text, _locked, [short], [entry]) => {
    showBringSources(parent,entry);
    term = fleaSearchTerm({ name, short });
    copy.title = fleaCopyHint(term);
  });
  copy.setAttribute('aria-label', '复制 ' + name);
  copy.onclick = async event => {
    event.stopPropagation();
    try { await navigator.clipboard.writeText(event.shiftKey ? name : term); copy.textContent = '已复制'; }
    catch { copy.textContent = '复制失败'; }
    setTimeout(() => { copy.textContent = '复制'; }, 1500);
  };
  parent.insertBefore(copy, parent.querySelector('.qb-sources'));
}

function wireBringRows(container) {
  for (const row of container.querySelectorAll('.quest-bring .qb-row')) {
    const item = row.querySelector('[data-quest-item]');
    if (item && !row.querySelector('.carry-flea')) carryTools(row, item.dataset.questItem, row.querySelector('[data-item-copy]')?.dataset.itemCopy || item.textContent);
  }
}

/**
 * 「进图要带」黄色高亮块（任务明细最上面那一块）。
 */
function questBringBox(bring) {
  const wrap = document.createElement('div');
  wrap.innerHTML = questBringHtml(bring);
  wireBringRows(wrap);
  for (const button of wrap.querySelectorAll('[data-quest-item]')) {
    button.addEventListener('click', e => { e.stopPropagation(); openQuestCatalogItem(button.dataset.questItem, button.hasAttribute('data-key-info')); });
  }
  return wrap.firstElementChild || wrap;
}

/**
 * 任务栏最底端的「本图要带」：把**当前地图上已勾选任务**要带的钥匙 + 物品汇总成一条常驻清单。
 *
 * 与任务明细里的「进图要带」的区别是跨任务合并：
 *  - 同一把钥匙 / 同一个物品只出现一次，数量累加（3 个任务各要 1 个标记器 -> 标记器 ×3）；
 *  - 目标级取消勾选（hiddenObjectives）整条跳过，它的钥匙/物品立刻从清单里消失；
 *  - 任务本身取消勾选同理（mapBringList 只看 checked）。
 * 所以每次 refreshQuests 都要重算——勾选、取消勾选、切图、改筛选都走同一条路。
 */
function jumpCarryTask(id) {
  if (id?.startsWith('story:')) {
    const [, storyId, objId] = id.split(':');
    return openStoryStage(storyId, objId);
  }
  if (quest.ui.carryOnly && !$('#qcarry-only').hidden) $('#qcarry-only').click();
  focusQuest(id, { fromLine: true });
}

function locateCarryLock(taskId, data, mapId, keyId) {
  if (mapId !== currentMapId()) return;
  jumpCarryTask(taskId);
  const locks = view.markersOfGroup('lock', true).filter(m => m.keyId === keyId);
  const targets = remainingRouteTaskPoints(mapId).filter(t => t.taskId === taskId);
  const plan = { ids:[keyId], objectiveIds: targets.map(t => t.objectiveId),
    keyPickup:data.keyPickup?.keyId === keyId ? data.keyPickup : null };
  const door = doorFor(plan, targets, locks);
  if (!door) {
    showQuestNotice(locks.length ? '本图有多把匹配的门锁，任务入口尚未确认' : '本图未收录这把钥匙对应的门锁');
    return;
  }
  const key = { group:'lock', keyId, name:data.names[data.ids.indexOf(keyId)] };
  view.revealLibraryKey({ ...door, mapId, key }, state.cfg.keyHighlightSec);
  focusWorld(door.x, door.z);
}

function publishQuestPlan() {
  if (BIGMAP) return;
  api.roomQuestPlan({ epoch: state.questEpoch, map: currentMapId(),
    locations: quest.locations?.mapId === currentMapId() ? quest.locations.locations : [],
    hidden: [...quest.hiddenObjectives], carried: [...quest.carried] }).catch(() => showQuestNotice('本局状态同步失败'));
}

const searchKeys = new Set();
const foundKeys = new Set();
const declinedPickups = new Set();
let priorKeyView = null;
function keySearchMarkers(key) {
  const ids = new Set(key.slice(2).split('|'));
  return view.markersOfGroup('wikiKey', true).filter(m => m.keyItems?.some(item => ids.has(item.id)));
}
function activeMapPreferences() {
  return searchKeys.size ? { ...state.cfg, markerPins: { ...state.cfg.markerPins, wikiKey: 2 } } : state.cfg;
}
function syncKeySearch() {
  // 本局临时覆盖，清空时还原原筛选，不把本次勾选写进全局图例。
  if (searchKeys.size) {
    priorKeyView ||= { visible: view.groupVisible('wikiKey'), filter: view.keyFilter };
    view.setMarkerToggles({ wikiKey: true });
    view.setKeyFilter(new Set([...searchKeys].flatMap(key => key.slice(2).split('|'))));
    view.setMapPreferences(activeMapPreferences());
    collapsedLegendGroups.delete('g-wiki-key');
  } else if (priorKeyView) {
    view.setKeyFilter(priorKeyView.filter);
    view.setMarkerToggles({ wikiKey: priorKeyView.visible });
    view.setMapPreferences(activeMapPreferences());
    priorKeyView = null;
  } else return;
  renderLegend();
}
let shownPreflight = null, preflightTimer, preflightSignature;
function preflightAssists(mapId) {
  const context = currentCarryHelp(mapId);
  if (!context) return [];
  const peers = questMembers().filter(m => m.peerId && context.people.some(p => p.id === m.peerId));
  const bring = memberCarryForMap(quest.dump.tasks, mapId, peers, { itemName: questItemName });
  return carryAssistChoices(bring.members, context);
}
function syncPreflight(s) {
  if (BIGMAP) return;
  const dialog = $('#carry-check');
  const request = s.preflight;
  const valid = () => state.raidRole !== 'scav' && request && request.until > Date.now() && state.cfg.carryReminder !== false &&
    lastMainState?.preflight?.id === request.id && lastMainState.mapId === request.mapId &&
    currentMapId() === request.mapId && state.questEpoch === s.questEpoch && state.gameMode === s.gameMode;
  if (s !== lastMainState) return;
  if (!valid() || (dialog.open && shownPreflight !== request.id)) dialog.close();
  if (!valid() || !quest.dump) return;
  const updating = shownPreflight === request.id;
  if (updating && !dialog.open) return;
  // 匹配时队友的计划可能晚到。只在清单变化时重算，并保留尚未确认的勾选。
  const localGear = storyCarryForMap(trackedStoryStages(), request.mapId);
  const signature = JSON.stringify([request.id, localGear, state.roomQuestsSig, state.roomMembersSig, state.cfg.privateQuests,
    state.cfg.room?.shareQuests, [...questLine.done], [...quest.checked], [...personalCarried()],
    [...quest.hiddenObjectives], [...(quest.pausedObjectives || [])], [...quest.completedObjectives], quest.pickCarry.selection(), [...searchKeys]]);
  if (signature === preflightSignature) return;
  preflightSignature = signature;
  const bring = mapBringList(quest.dump.tasks, request.mapId, { localGear, checked: quest.checked, doneIds: questLine.done,
    hiddenObjectives: questSuppressedObjectives(), itemName: questItemName, includeObjectives: true });
  const missing = [], local = [];
  const carriedNow = () => selectedCarry(carryRoom(), request.mapId, questMembers(), personalCarried());
  const carried = carriedNow();
  const shortage = (item, key) => carryShortage(item, key, personalCarried(), currentCarryHelp(request.mapId));
  for (const item of [...bring.keys, ...bring.items]) {
    const key = item.ids ? 'k:' + [...item.ids].sort().join('|') : 'i:' + item.id;
    if (searchKeys.has(key) || (item.keyPickup && !declinedPickups.has(key)) || !shortage(item, key).left) continue;
    // 队友能开门就默认继续跟踪。只满足这一组门锁，不替本人勾选已带，也不抵扣消耗品。
    if (item.ids && carrySatisfied(carried, key)) continue;
    const group = item.ids && keySearchMarkers(key).length ? local : missing;
    group.push({ item, key });
  }
  const assists = preflightAssists(request.mapId);
  if (!missing.length && !local.length && !assists.length) {
    if (dialog.open) { dialog.close(); shownPreflight = null; }
    return;
  }
  const root = $('#carry-proposals');
  const drafts = new Map(updating ? [...root.querySelectorAll('input')].map(el => [el.dataset.key, { checked: el.checked, count: Number(el.dataset.count) }]) : []);
  function choice(key, checked, count = 0) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.key = key;
    input.dataset.count = count;
    const draft = drafts.get(key);
    // 晚到的消息使缺口变大时，不能把之前勾选的 1 件自动扩成多件。
    input.checked = draft && (!draft.checked || draft.count >= count) ? draft.checked : checked;
    return input;
  }
  root.replaceChildren();
  const actions = [];
  for (const [list, title] of [[missing, '未带任务物品 · 本局跟踪'], [local, '可在本局找的钥匙']]) {
    if (!list.length) continue;
    const section = document.createElement('details');
    section.open = true;
    const heading = document.createElement('summary');
    heading.textContent = `${title}（${list.length}）`;
    section.append(heading);
    for (const { item, key } of list) {
      const label = document.createElement('label');
      const input = choice('track:' + key, true);
      label.append(input);
      const search = list === local ? choice('find:' + key, searchKeys.has(key)) : null;
      if (search) {
        search.disabled = !input.checked;
        input.onchange = () => { search.disabled = !input.checked; };
      }
      actions.push(currentKeys => {
        if (item.ids && carrySatisfied(currentKeys, key)) return;
        const pending = shortage(item, key);
        if (!pending.left) return;
        if (!input.checked) {
          for (const id of pending.objectiveIds) quest.hiddenObjectives.add(id);
          for (const id of pending.taskIds) if (id.startsWith('story:')) storyRaid().hidden.add(id);
        }
        if (search && input.checked && search.checked) searchKeys.add(key);
        else if (search || !input.checked) searchKeys.delete(key);
      });
      const { left, taskIds } = shortage(item, key);
      const names = taskIds.map(carrySourceName).filter(Boolean);
      const need = left < (item.count || 1) ? `还缺 ×${left} / 共需 ${item.count}` : `×${left}`;
      label.append(`${item.names?.join(' 或 ') || item.name} ${need}（${(names.length ? names : item.tasks).map(name => `《${name}》`).join('、')}）`);
      section.append(label);
      if (search) {
        const find = document.createElement('label');
        find.className = 'carry-find-key';
        find.append(search, '局里搜 · 标出刷点并加入顺路');
        section.append(find);
      }
    }
    root.append(section);
  }
  const decisions = [];
  if (assists.length) {
    const section = document.createElement('details');
    section.open = true;
    const heading = document.createElement('summary');
    heading.textContent = '我为队友代带（' + assists.length + '）';
    section.append(heading);
    for (const row of assists) {
      const label = document.createElement('label');
      const input = choice(row.key, row.mine > 0, row.count);
      label.append(input, '我代带 · ' + row.member + ' · ' + row.item + ' ×' + row.count +
        '（《' + (quest.tasksById.get(row.taskId)?.name || row.taskId) + '》）' + (row.localOnly ? '（仅本机）' : ''));
      const note = document.createElement('span');
      label.append(note);
      void fillDiscardHint(note, row.itemId, { compact:true });
      section.append(label);
      decisions.push({ key: row.key, count: row.count, input });
    }
    root.append(section);
  }
  shownPreflight = request.id;
  $('#carry-check-title').textContent = `进图前核对 · ${state.detail?.name || ''}`;
  $('#carry-ignore').onclick = () => dialog.close();
  $('#carry-apply').onclick = () => {
    if (valid() && dialog.open) {
      const current = new Map(preflightAssists(request.mapId).map(row => [row.key, row]));
      const next = new Set(quest.carried);
      for (const { key, count, input } of decisions) {
        const row = current.get(key);
        if (row) setCarriedCount(next, key, input.checked ? Math.min(count, row.count) : 0);
      }
      if (next.size > 96) {
        $('#carry-check-title').textContent = '携带记录已满，请减少代带项目';
        return;
      }
      quest.carried = next;
      const currentKeys = carriedNow();
      for (const apply of actions) apply(currentKeys);
      if (storyRaid().hidden.size) refreshStoryTracking();
      syncKeySearch();
      publishQuestPlan();
      refreshQuests();
      refreshQuestCardForMap(true);
    }
    dialog.close();
  };
  clearTimeout(preflightTimer);
  preflightTimer = setTimeout(() => dialog.close(), request.until - Date.now());
  if (!dialog.open) dialog.showModal();
}
// 按成员过滤代带人和持钥人，不能让未选中的队友抵扣缺口。切换视角不删除已有代带记录。
function carryRoom() {
  const room = state.room;
  return room && { ...room, peers: selectedCarryPeers(room, quest.pickCarry.selection()) };
}
function currentCarryHelp(mapId) {
  return carryHelpContext(carryRoom(), mapId, quest.carried,
    !state.cfg.privateQuests && state.cfg.room?.shareQuests !== false, peerNameOf);
}

function carryRequestContext() {
  const room = state.room;
  const map = currentMapId();
  const blocked = !map ? '请先选择地图' : room?.status !== 'online' || !room.self?.id ? '请先连接组队房间'
    : state.cfg.privateQuests || state.cfg.room?.shareQuests === false ? '开启任务共享后可提出需求'
    : !room.caps?.includes('quest-plan') ? '房间版本不支持携带清单'
    : !room.caps.includes('carry-request') && !room.selfQuests?.length ? '旧版房间需要先共享一项已接任务' : '';
  return { epoch: state.questEpoch, map, mapName: map && mapNameOf(map), mode: normMode(state.gameMode),
    room: state.cfg.room?.roomId, scope:room?.questScope, self: room?.self?.id, records: quest.carried, blocked,
    help:carryHelpContext(room,map,quest.carried,!blocked,peerNameOf) };
}

function saveCarryRequest(previous, record) {
  if (previous && !quest.carried.delete(previous)) return;
  if (record) {
    quest.carried.add(record);
    quest.ui.carryOpen = true;
    $('#quest-carry').dataset.raidOpen = 'true';
  }
  publishQuestPlan();
  renderQuestCarry();
}

function updateCarried(key, count, limit = Infinity, group = key) {
  // 任选组按实际点击的钥匙同步。旧版的整组记录可直接替换，不能顺带撤销已单独带的其他钥匙。
  const replacing = group !== key && quest.carried.has(group);
  if (count && limit > 0 && !replacing && quest.carried.size >= 96 && !carriedCount(quest.carried, key)) {
    showQuestNotice('已达到本局携带记录上限，请先取消部分记录');
    return;
  }
  if (group !== key) {
    storyRaid().carried.delete(group);
    quest.carried.delete(group);
  }
  if (count > limit) storyRaid().carried.set(key, count);
  else storyRaid().carried.delete(key);
  setCarriedCount(quest.carried, key, Math.min(count, limit));
  if (count && searchKeys.delete(group)) {
    foundKeys.add(group);
    syncKeySearch();
  }
  if (!count && key.startsWith('k:')) for (const found of foundKeys) {
    if (found === key || (found === group || found.slice(2).split('|').includes(key.slice(2))) &&
        !hasKeyChoice(personalCarried(),found)) foundKeys.delete(found);
  }
  publishQuestPlan();
  renderQuestCarry();
}

api.onQuestInventoryChanged(change => scheduleCarrySupply(change.mode));
api.onLibraryCollectionChanged?.(scheduleCarrySupply);

function carryControl(data, key, mapId, carriedBy, memberId = 'self', required = 1, help = null) {
  const row = document.createElement('div');
  row.className = 'carry-choice';
  const label = document.createElement('label');
  const check = document.createElement('input');
  check.type = 'checkbox';
  const own = memberId === 'self';
  const setQuantity = n => updateCarried(key, n, storyCarryLimit(data));
  const quantity = carriedCount(carriedBy.get(memberId), key, required);
  check.checked = quantity >= required;
  check.indeterminate = quantity > 0 && quantity < required;
  check.disabled = !own;
  check.setAttribute('aria-label', `${own ? '我' : peerNameOf(memberId.slice(5))}已带 ${data.names.join(' 或 ')}`);
  check.addEventListener('change', () => setQuantity(check.checked ? required : 0));
  const searching = searchKeys.has(key);
  label.append(check, own ? searching ? '已找到钥匙' : '我已带齐' : '队友已带齐');
  if (own && !data.request && required > 1) {
    const number = document.createElement('input');
    number.type = 'number';
    number.min = '0';
    number.max = String(required);
    number.value = String(quantity);
    number.title = '实际已带数量';
    number.setAttribute('aria-label', number.title);
    number.onchange = () => setQuantity(Math.max(0, Math.min(required, Math.trunc(number.valueAsNumber || 0))));
    const amount = document.createElement('label');
    amount.append('已带数量 ', number);
    row.append(amount);
  }
  if (data.options) {
    if (carriedBy.get(memberId)?.has(key)) row.prepend(label);
    for (const [i,option] of data.options.entries()) {
      const choice = document.createElement('label');
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = option.mine;
      toggle.addEventListener('change',()=>updateCarried('k:'+option.id, toggle.checked ? 1 : 0, storyCarryLimit(data),key));
      choice.append(toggle,'已带 '+data.names[i]);
      row.append(choice);
    }
  } else if (!data.request) row.prepend(label);
  else if (own) {
    const withdraw = document.createElement('button');
    withdraw.type = 'button';
    withdraw.textContent = data.request.local ? '撤销备货' : '撤回需求';
    withdraw.onclick = () => saveCarryRequest(data.request.record);
    row.append(withdraw);
  }
  const fulfilled = quantity + (help?.assigned || 0) >= required;
  row.dataset.carried = String(searching || fulfilled || carrySatisfied(carriedBy, key, memberId, required));
  if (searching) row.dataset.search = 'true';
  const assists = own ? [] : carryAssistToggle(help, quantity);
  const toggleAssist = () => {
    // 同一格可能属于多条任务。整批通过容量检查后再发布，避免只代带了前半批。
    const next = new Set(quest.carried);
    for (const edit of assists) setCarriedCount(next, edit.key, edit.count);
    if (next.size > 96) return showQuestNotice('携带记录已满，请先取消部分记录');
    quest.carried = next;
    publishQuestPlan();
    renderQuestCarry();
    if (help.localOnly) storyToast('本次代带仅在本机记录，请手动告知队友');
  };
  if (help?.edits.length) {
    const assign = document.createElement('button');
    assign.type = 'button';
    assign.className = 'carry-assist';
    const edit = help.edits[0];
    const multiple = help.edits.length > 1;
    const left = assists[0]?.count || 0;
    assign.textContent = multiple ? '分任务代带' : edit.mine ? '撤销代带' : '我代带' + (left > 1 ? ' ×' + left : '');
    assign.disabled = !multiple && !edit.mine && !left;
    assign.title = '为该队友携带，请先核对游戏内转交限制。';
    if (help.localOnly) {
      assign.textContent += '（仅本机）';
      assign.title = '旧版房间服务在本人未共享任务时无法同步代带，请手动告知队友。';
    }
    if (!multiple) {
      assign.onclick = toggleAssist;
      row.append(assign);
    }
    for (const choice of help.edits.filter(c => multiple || c.count > 1)) {
      const label = document.createElement('label');
      const field = document.createElement('input');
      field.type = 'number';
      field.min = '0';
      field.max = String(choice.count);
      field.value = String(choice.mine);
      field.dataset.assist = choice.key;
      field.onchange = () => updateCarried(choice.key, Math.min(choice.count, Math.max(0, Math.trunc(field.valueAsNumber || 0))));
      label.append('代带' + (help.localOnly ? '（仅本机）' : '') + ' · ' + (data.request ? data.names[0] : quest.tasksById.get(choice.taskId)?.name || choice.taskId) + ' ', field);
      row.append(label);
    }
  }
  if (help?.assigned) {
    const note = document.createElement('span');
    note.textContent = help.contributions.map(c => c.name + ' 代带 ×' + c.count).join('、');
    row.append(note);
  }
  if (key.startsWith('k:')) {
    const matches = data.keyPickup ? [data.keyPickup.point] : keySearchMarkers(key);
    if (matches.length && !data.options?.some(o=>o.mine)) {
      const search = document.createElement('label');
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = searchKeys.has(key);
      toggle.onchange = () => {
        if (toggle.checked) {
          declinedPickups.delete(key);
          searchKeys.add(key);
          foundKeys.delete(key);
          storyRaid().carried.delete(key);
          quest.carried.delete(key);
        } else {
          if (data.keyPickup) declinedPickups.add(key);
          searchKeys.delete(key);
        }
        syncKeySearch();
        publishQuestPlan();
        renderQuestCarry();
      };
      search.title = '从待带清单移到局里搜。确认找到后再规划开门或任务目标，实际刷新以游戏为准';
      search.append(toggle, '局里搜 · ' + (data.keyPickup?.label || '仅顺路且在门锁前搜钥匙'));
      const locate = document.createElement('button');
      locate.type = 'button';
      locate.textContent = `定位钥匙刷点 · ${matches.length} 处`;
      locate.title = '依次定位本图已收录的钥匙刷点';
      let i = 0;
      locate.onclick = () => {
        const marker = matches[i++ % matches.length];
        focusWorld(marker.x, marker.z);
        if (!data.keyPickup) openMarkerCard(marker);
      };
      row.append(search, locate);
    }
  }
  const isKey = key.startsWith('k:');
  const names = isKey ? data.heldMembers.filter(m => m.id !== state.room?.self?.id).map(m => m.name) : [];
  if (names.length) {
    const who = document.createElement('span');
    who.textContent = `${names.join('、')} 可开门，需同行`;
    row.append(who);
  }
  return carryTile(row, { ...data, required, isKey, assisting: !!help?.edits.length }, {
    accessMode: () => state.cfg.carryAccess,
    portrait: traderPortrait,
    lock: isKey ? (taskId, id) => locateCarryLock(taskId, data, mapId, id) : null,
    stash: id => api.openStash({ id }),
    toast: storyToast, toggle: data.options ? index => {
      const option = data.options[index];
      updateCarried('k:'+option.id,option.mine ? 0 : 1,storyCarryLimit(data),key);
    } : own && data.request ? null : own ? () => setQuantity(quantity >= required ? 0 : required) : assists.length ? toggleAssist : null,
    toggleLabel: own ? null : assists[0]?.mine ? '撤销代带' : '代带',
    disabledReason: data.request?.fir ? '需在战局中找到，无法代带' : fulfilled ? '队友已带齐，无需代带' : '',
    participation: own ? id => carryParticipation(data, id, mapId) : null,
    manage: !quest.leaderQuests ? null : id => {
      const peer = own ? '' : memberId.slice(5);
      if (!eligiblePeers(state.room,id).some(p => !peer || p.id === peer)) return null;
      return () => quest.leaderQuests.open(id,peer);
    },
    hint: carryHint, item: id => openQuestCatalogItem(id, isKey && data.ids.includes(id)), task: jumpCarryTask,
    taskStyle: id => ({ color: quest.taskColors?.get(id), number: quest.taskNumbers?.get(id) }),
    taskName: id => carryTaskLabel(carrySourceName(id) || id, id, data.taskCounts),
  });
}

function carryParticipation(data, id, mapId) {
  const epoch = state.questEpoch;
  const current = () => epoch === state.questEpoch && mapId === currentMapId();
  if (id.startsWith('story:')) return action => {
    if (current() && trackedStoryStages().some(({ sl, step }) => storyStageId(sl, step) === id)) {
      changeStoryParticipation([id], action);
    }
  };
  const targets = data.taskObjectives?.get(id);
  if (!targets?.length) return null;
  return action => {
    const task = quest.tasksById.get(id);
    if (!current() || !task || !quest.checked.has(id)) return;
    const suppressed = questSuppressedObjectives();
    const ids = task.objectives.filter(o => targets.includes(o.id) && !suppressed.has(o.id)).map(o => o.id);
    if (ids.length) changeParticipation(task, ids, false, action === 'pause');
  };
}

function personalCarryNote(member, mapId, carriedBy, context) {
  if (!member || !mapId) return null;
  const suppressed = {};
  if (member.bring.empty && member.options.checked.size) {
    const all = mapBringList(quest.dump?.tasks, mapId, { checked: member.options.checked, includeObjectives: true, itemName: questItemName });
    const objectives = [...all.items, ...all.keys].flatMap(i => i.objectiveIds || []);
    suppressed.skipped = objectives.some(id => quest.hiddenObjectives.has(id) || quest.pausedObjectives.has(id));
    suppressed.completed = !all.empty && [...all.items, ...all.keys].every(i =>
      i.taskIds.every(id => questLine.done.has(id)) || (i.objectiveIds?.length && i.objectiveIds.every(id => quest.completedObjectives.has(id))));
    suppressed.blocked = !all.empty && objectives.some(id => member.options.hiddenObjectives.has(id) &&
      !quest.hiddenObjectives.has(id) && !quest.pausedObjectives.has(id) && !quest.completedObjectives.has(id));
  }
  const note = document.createElement('div');
  note.className = 'qcarry-self';
  const title = document.createElement('b');
  title.append(carryOwner(member));
  note.append(title, personalCarryStatus(member, carriedBy, context, suppressed, searchKeys));
  return note;
}

let routeCarrySignature = '';
function carryForMembers(mapId, visible, stages) {
  const self = visible.find(member => member.id === 'self');
  if (self) {
    self.fullName = state.room?.self?.nick;
    self.options.localGear = storyCarryForMap(stages, mapId);
  }
  const bring = memberCarryForMap(mapId ? quest.dump?.tasks || [] : [], mapId, visible, { itemName: questItemName, includeObjectives: true });
  // 预选图、待带格和局里搜共用需求人。谁已带只影响满足状态，不能替换需求人。
  for (const key of bring.keys) {
    const users = keyUsers(bring.members, key.ids);
    key.who = users.map(m => (m.badge || '') + m.name);
    key.neededBy = memberMarks(users) || (users.some(m => m.peerId) ? key.who.join('、') : '');
    key.neededIds = users.map(m => m.peerId || state.room?.self?.id);
  }
  return bring;
}

function renderQuestCarry() {
  if (lastMainState?.squadPreview) updateSquadPreview(lastMainState, true);
  const box = $('#quest-carry');
  const body = $('#qcarry-body');
  const count = $('#qcarry-count');
  if (!box || !body || !count) return;
  if (state.raidRole === 'scav') {
    closeCarryPopup();
    body.carrySignature = null;
    body.carryRows = null;
    box.classList?.add('hidden');
    $('#quest-skip-all').hidden = quest.ui.peerCheckedOnly || !(state.cfg.showOperations && quest.operations?.canSkip());
    $('#quest-restore').hidden = quest.ui.peerCheckedOnly || !(state.cfg.showOperations && quest.operations?.canRestore());
    $('#qcarry-member').hidden = true;
    $('#qcarry-reset').hidden = true;
    count.textContent = '';
    body.textContent = '当前为 Scav 局';
    $('#qcarry-expand').hidden = true;
    return;
  }

  const mapId = currentMapId();
  $('#quest-restore').hidden = quest.ui.peerCheckedOnly || !(state.cfg.showOperations && quest.operations?.canRestore()) && !quest.hiddenObjectives.size && !(state.cfg.trackStoryQuests && storyRaid().hidden.size);
  const stages = trackedStoryStages();
  $('#quest-skip-all').hidden = quest.ui.peerCheckedOnly || !(state.cfg.showOperations && quest.operations?.canSkip()) && !stages.some(({ step }) => stageMaps(step).some(m => m.mapId === mapId)) && ![...quest.checked].some(id => quest.tasksById.get(id)?.objectives?.some(
    o => o.id && !quest.completedObjectives.has(o.id) && !quest.hiddenObjectives.has(o.id) && !quest.pausedObjectives.has(o.id)));
  const members = questMembers();
  // 没有共享任务也可以提出需求，不能因为任务列表为空丢掉这位队友。
  const extra = selectedCarryPeers(state.room, null).filter(peer => peer.plan?.map === mapId &&
    !members.some(m => m.peerId === peer.id) && carryRequests(peer.plan.carried).some(r => !r.fir));
  if (extra.length) {
    const marks = roomMemberBadges(state.room.self.id, state.room.peers, state.room.self.memberMark);
    for (const peer of extra) members.push({ id: 'peer:' + peer.id, peerId: peer.id, badge: marks.get(peer.id),
      color: effectiveMemberColor(peer), name: peerNameOf(peer.id), options: { checked: new Set() } });
  }
  const team = members.length > 1;
  const visible = quest.pickCarry(members);
  const scoped = visible.length < members.length;
  const bring = carryForMembers(mapId, visible, stages);
  const helpContext = currentCarryHelp(mapId);
  const requests = [];
  for (const member of visible) {
    const records = member.id === 'self' ? quest.carried : helpContext?.people.find(p => p.id === member.peerId)?.records;
    for (const request of carryRequests(records)) {
      if (!request.fir || member.id === 'self') requests.push({ member, request });
    }
  }
  const carriedBy = selectedCarry(state.room, mapId, visible, personalCarried());
  const prepared = visible.some(m => m.id === 'self') ? localPreparations(quest.carried,state.room?.questScope) : [];
  quest.keyRoutes = [];
  const activeKeys = new Set();
  let changedSearch = false;
  for (const item of bring.keys) {
    const key = 'k:' + [...item.ids].sort().join('|');
    activeKeys.add(key);
    if (item.keyPickup && !declinedPickups.has(key) && !carrySatisfied(carriedBy, key) && !searchKeys.has(key)) {
      searchKeys.add(key);
      changedSearch = true;
    }
    if (searchKeys.has(key) && carrySatisfied(carriedBy, key)) {
      searchKeys.delete(key);
      changedSearch = true;
    }
    if (searchKeys.has(key) || foundKeys.has(key)) {
      const objectiveIds = bring.members.flatMap(m => m.bring.keys
        .filter(k => 'k:' + [...k.ids].sort().join('|') === key).flatMap(k => k.objectiveIds || []));
      quest.keyRoutes.push({ key, ids: item.ids, names: item.names, neededBy: item.neededBy, objectiveIds,
        keyPickup: item.keyPickup, found: foundKeys.has(key) });
    }
  }
  for (const key of searchKeys) if (!activeKeys.has(key)) { searchKeys.delete(key); changedSearch = true; }
  for (const key of foundKeys) if (!activeKeys.has(key)) foundKeys.delete(key);
  if (changedSearch) syncKeySearch();
  $('#qcarry-reset').hidden = ![...personalCarried()].some(key => !key.startsWith('i:request|')) && !searchKeys.size && !declinedPickups.size;
  const signature = JSON.stringify([mapId,state.room?.leaderId,quest.keyRoutes,[...carriedBy].map(([id,set])=>
    [id,[...set].filter(k=>k.startsWith('k:')).sort()])]);
  if (signature !== routeCarrySignature) {
    routeCarrySignature = signature;
    if (routeActive && !state.leaderRoute) renderTaskRoute();
  }
  const personal = team && personalCarryNote(bring.members.find(m => m.id === 'self'), mapId, carriedBy, helpContext);
  // 暂停无关目标和无关队友的心跳都不应重置滚动、弹窗和已显示的物品名称。
  const mode = normMode(state.gameMode);
  const context = JSON.stringify([mode, state.cfg.playerStatusByMode?.[mode], state.cfg.hideoutLevelsByMode?.[mode],
    state.cfg.gameEdition, [...questLine.done], [...quest.checked]]);
  if (context !== carryContext) {
    carryContext = context;
    carryCache = new Map();
    carryRevision++;
    for (const el of document.querySelectorAll('.quest-bring .carry-flea')) el.reloadCarry?.();
  }
  const marks = roomMemberBadges(state.room?.self?.id, state.room?.peers, state.room?.self?.memberMark);
  const people = [...marks].map(([id, mark]) => {
    const mine = id === state.room.self.id;
    const color = mine ? memberColorValue(state.cfg?.memberColor) || SELF_MEMBER_COLOR
      : effectiveMemberColor(state.room.peers.find(p => p.id === id));
    return { id, mark, color, name: mine ? '我' : peerNameOf(id), fullName: mine ? state.room.self.nick : undefined };
  });
  const describe = data => JSON.stringify(data, (_, v) => v instanceof Set || v instanceof Map ? [...v] : v);
  const display = describe([mapId, state.questEpoch, carryRevision, box.dataset.placement, quest.ui.carryOnly, quest.ui.hideCarryMet,
    personal?.textContent, scoped, people, bring.members.map(({id, name, color, badge, bring}) => [id, name, color, badge, bring]),
    carriedBy, helpContext, quest.keyRoutes, prepared, requests.map(({request}) => request.record)]);
  if (body.carrySignature === display) {
    applyCarryCollapsed();
    return;
  }
  closeCarryPopup();
  body.carrySignature = display;
  const oldRows = body.carryRows;
  const rows = body.carryRows = new Map();
  const playerId = id => id === 'self' ? state.room?.self?.id : id.slice(5);
  // 同类物品数量变化时复用其它格的图标、楼栋和报价，避免异步重建让旧名称闪现一帧。
  function control(data, key, memberId = 'self', required = 1, help = null) {
    const holders = key.startsWith('k:') ? [...carriedBy].filter(([, records]) => hasKeyChoice(records, key))
      .map(([id]) => playerId(id)) : (help?.contributions || []).map(c => c.peerId);
    const roles = carryMemberRoles(people, data.neededIds || [playerId(memberId)], holders);
    const identity = describe([mapId, state.questEpoch, carryRevision, memberId, key, data, required, help, roles,
      carriedCount(carriedBy.get(memberId), key, required), searchKeys.has(key)]);
    const row = oldRows?.get(identity) || carryControl({ ...data, ...roles }, key, mapId, carriedBy, memberId, required, help);
    rows.set(identity, row);
    return row;
  }
  if (!prepared.length && !requests.length && !scoped && !bring.keys.length && bring.members.every(member => !member.bring.items.length)) {
    box.classList.toggle('hidden', state.room?.status !== 'online' && (!quest.ui.carryOnly || $('#qcarry-only').hidden));
    const empty = document.createElement('div');
    empty.className = 'qcarry-note';
    empty.textContent = '当前地图没有已知要带物品。';
    body.replaceChildren(personal || empty);
    $('#qcarry-expand').hidden = true;
    count.textContent = '';
    applyCarryCollapsed();
    return;
  }
  box.classList.remove('hidden');
  const lists = bring.members;

  const frag = document.createDocumentFragment();
  if (personal) frag.appendChild(personal);
  const packed = document.createElement('details');
  packed.className = 'qcarry-packed';
  packed.open = body.querySelector('.qcarry-packed')?.open ?? $('#qcarry-only').hidden;
  const summary = document.createElement('summary');
  packed.append(summary);
  let packedCount = 0;
  let searchingCount = 0;
  let remaining = 0;
  const previous = new Map([...body.querySelectorAll('details.qcarry-row')].map(el => [el.dataset.group,el.open]));

  const appendGroup = (label, chips, key, owner) => {
    const color = team && owner?.color;
    const pending = chips.filter(row => row.dataset.carried !== 'true');
    const carried = chips.filter(row => row.dataset.carried === 'true');
    remaining += pending.length;
    packedCount += carried.length;
    searchingCount += carried.filter(row => row.dataset.search === 'true').length;
    const legend = key === 'keys' ? people.map(p => p.id === state.room.self.id ? { ...p, editMark:true } : p) : [];
    if (pending.length) frag.appendChild(compactCarryGroup(label, pending, color, key, previous, legend, owner));
    if (carried.length) packed.appendChild(compactCarryGroup(label, carried, color, 'packed:' + key, previous, legend, owner));
  };

  if (prepared.length) {
    const chips = prepared.map(({record,key,peerId,source,itemId,count}) => {
      const label = source === 'task' ? '任务' : '藏身处';
      return control({ id:itemId, ids:[itemId], names:[questItemName(itemId)], count,
        tasks:[label + '备货'], who:[peerNameOf(peerId)], request:{record,local:true} }, key, 'self', count);
    });
    frag.appendChild(compactCarryGroup('本局备货 · 仅自己可见',chips,null,'prepared',previous));
  }
  for (const member of lists) {
    const chips = requests.filter(entry => entry.member.id === member.id).map(({request}) => {
      const { itemId, count, source, taskKey } = request;
      const name = questItemName(itemId);
      const item = { id:itemId, ids:[itemId], names:[name], count, taskCounts:new Map([[taskKey, count]]),
        tasks:[source === 'hideout' ? '藏身处需求' : '任务需求', ...(request.fir ? ['金勾 · 需在战局中找到'] : [])], who:[member.name], request };
      return control(item, 'i:' + taskKey, member.id, count, carryHelp(item, member.id, helpContext));
    });
    if (chips.length) appendGroup('代带需求', chips, 'request:' + member.id, member);
  }

  if (bring.keys.length) {
    const ownKeys = lists.find(m => m.id === 'self')?.bring.keys || [];
    // 任选钥匙仍按一组计算，行复用时也要区分具体是哪一把已带。
    const chips = bring.keys.map((k) => {
      const key = 'k:' + [...k.ids].sort().join('|');
      const mine = ownKeys.find(item => 'k:' + [...item.ids].sort().join('|') === key);
      return control({ ...k, options:k.ids.length>1 ? keyChoiceState(k.ids,carriedBy) : null,
        objectiveIds: mine?.objectiveIds, taskObjectives: mine?.taskObjectives,
        names: k.ids.map((id, i) => k.names[i] || questItemName(id)) }, key);
    });
    appendGroup(people.length ? '共享钥匙' : '钥匙', chips, 'keys');
  }

  for (const member of [...lists].sort((a,b) => Number(b.id === 'self') - Number(a.id === 'self'))) {
    if (!member.bring.items.length) continue;
    const chips = member.bring.items.map((it) => {
      return control({ ...it, ids: [it.id], names: [it.name] }, 'i:' + it.id, member.id, it.count, carryHelp(it, member.id, helpContext));
    });
    appendGroup('消耗品', chips, member.id, member);
  }

  const itemCount = lists.reduce((sum, member) => sum + member.bring.items.length, 0);
  if (!itemCount && !prepared.length && !requests.length && scoped && !personal) {
    const note = document.createElement('div');
    note.className = 'qcarry-note';
    note.textContent = '所选成员本图没有已知消耗品。';
    frag.appendChild(note);
  }
  const unknown = lists.reduce((sum, member) => sum + member.bring.unknown, 0);
  if (unknown) {
    // 公开数据里查不到名字的物品（数量少但存在）：说一句，不显示裸 id
    const note = document.createElement('div');
    note.className = 'qcarry-note';
    note.textContent = `另有 ${unknown} 个物品查不到名字，未列出`;
    frag.appendChild(note);
  }

  body.innerHTML = '';
  body.appendChild(frag);
  const packedStatus = carryStatusText(packedCount, searchingCount);
  if (packedCount && !quest.ui.hideCarryMet) {
    summary.textContent = packedStatus + ' · 可撤销';
    body.appendChild(packed);
  }
  carryPreview(body, $('#qcarry-expand'), $('#qcarry-only').hidden || quest.ui.carryOnly);
  count.textContent = [remaining || packedCount ? `待带 ${remaining} · ${packedStatus}` : '',
    prepared.length ? '备货 ' + prepared.length : ''].filter(Boolean).join(' · ');
  applyCarryCollapsed();
}

/** 「本图要带」的收起/展开（状态存 settings.quests.carryOpen，下次打开还是这样） */
function applyCarryCollapsed() {
  const body = $('#qcarry-body');
  const caret = $('#qcarry-caret');
  if (!body) return;
  const box = $('#quest-carry');
  const collapsed = box.dataset.placement === 'corner' ? box.dataset.raidOpen !== 'true' : quest.ui.carryOpen === false;
  box.classList.toggle('folded', collapsed);
  body.classList.toggle('hidden', collapsed);
  if (caret) caret.textContent = collapsed ? '▶' : '▼';
}

/** 这个任务被谁勾选了：'' = 我，其余是队友 peerId（合并显示时全都列出来） */
function peerPerspective(id) {
  if (quest.ui.searchAll && quest.ui.query?.trim()) return false;
  if (!quest.peerIdx?.ids.has(id)) return false;
  return quest.ui.peerCheckedOnly || (quest.ui.eitherCheckedOnly &&
    (!quest.checked.has(id) || questLine.done.has(id) || questLine.failed.has(id) || questLine.ignored.has(id)));
}

function listPeersFor(id) {
  return (quest.peerIdx?.byTask?.get(id) || []).map(pid => quest.listPeers.get(pid));
}

function peerHiddenFor(id) {
  const masks = listPeersFor(id).map(p => p.options.hiddenObjectives);
  return new Set([...(masks[0] || [])].filter(oid => masks.every(mask => mask.has(oid))));
}

function visiblePeerQuests(members) {
  const map = currentMapId();
  return Object.fromEntries(members.map(({ peerId: pid, options }) => [pid, [...options.checked].filter(id => {
    const task = quest.tasksById?.get(id);
    const hidden = options.hiddenObjectives;
    if (!task || !hidden?.size) return true;
    const local = (task.objectives || []).filter(o => o.maps?.includes(map) ||
      [...(o.zones || []), ...(o.spots || [])].some(z => z.map === map));
    return (local.length ? local : task.objectives || []).some(o => !hidden.has(o.id));
  })]));
}

function questOwnersOf(taskId) {
  const owners = new Set();
  if (quest.checked.has(taskId) && !peerPerspective(taskId)) owners.add('');
  const peerQuests = quest.visiblePeerQuests || {};
  for (const [pid, ids] of Object.entries(peerQuests)) {
    if (Array.isArray(ids) && ids.includes(taskId)) owners.add(pid);
  }
  return owners;
}

/**
 * 侧边栏里点某个任务（或点地图上的区域点、点任务线里的一环）：展开并滚动到它。
 *
 * opts.fromLine = 从「任务线」窗口跳过来的。这条路要保证**一定看得见**那一行，
 * 因为任务线里的一环往往早就做完了，而「已完成」默认是不进任务栏列表的
 * （见 filterTasks 的"只看"语义），不放开筛选就只是滚到一片空白。
 */
const jumpChips = {
  inactiveOnly: 'qc-inactive', eitherCheckedOnly:'qc-either',
  mapOnly: 'qc-map', locationOnly: 'qc-loc', checkedOnly: 'qc-checked', peerCheckedOnly: 'qc-peer',
  showDone: 'qc-done', showIgnored: 'qc-ignored', showFailed: 'qc-failed', squadOnly: 'qc-squad',
};

function rememberQuestFilters() {
  if (quest.jumpFilters) return;
  const { trader, levelMax, query } = quest.ui;
  const persisted = { trader, levelMax };
  for (const key of Object.keys(jumpChips)) persisted[key] = !!quest.ui[key];
  quest.jumpFilters = { persisted, query, tier: quest.requirementTier, scroll: $('#quest-list').scrollTop,
    peers: quest.pickPeers.selection(), collapsed: new Set(quest.collapsedTraders) };
}

function syncJumpHint() {
  const prior = quest.jumpFilters;
  if (!prior) return;
  const changed = (prior.tier ?? null) !== (quest.requirementTier ?? null) || prior.query !== quest.ui.query ||
    Object.entries(prior.persisted).some(([k,v]) => typeof v === 'boolean' ? v !== !!quest.ui[k] : v !== quest.ui[k]);
  if (!changed) quest.jumpFilters = null;
  $('#qc-restore').hidden = !changed;
}

function restoreQuestFilters(refresh) {
  const prior = quest.jumpFilters;
  if (!prior) return;
  quest.jumpFilters = null;
  clearTimeout(quest.searchTimer);
  Object.assign(quest.ui, prior.persisted, { query: prior.query });
  quest.requirementTier = prior.tier;
  quest.collapsedTraders = prior.collapsed;
  quest.pickPeers.restore(prior.peers);
  $('#quest-q').value = prior.query || '';
  $('#quest-trader').value = quest.ui.trader || '';
  $('#quest-level').value = String(quest.ui.levelMax || 0);
  for (const [key, id] of Object.entries(jumpChips)) $('#' + id).classList.toggle('active', !!quest.ui[key]);
  $('#qc-restore').hidden = true;
  lastQuestListRender = null;
  if (refresh) {
    refreshQuests();
    $('#quest-list').scrollTop = prior.scroll;
    saveQuestCfg();
  }
}

function focusQuest(taskId, opts = {}) {
  if (!taskId || !quest.dump) return;
  const fromLine = Boolean(opts.fromLine);
  const id = String(taskId);
  if (!quest.tasksById.has(id)) return;
  rememberQuestFilters();
  setQuestPanelOpen(true);
  quest.expanded.add(id);

  // 任务可能被筛选条件挡着，先放开过滤再找
  if (quest.ui.inactiveOnly) { quest.ui.inactiveOnly = false; $('#qc-inactive').classList.remove('active'); }
  if (quest.ui.checkedOnly && !quest.checked.has(id)) { quest.ui.checkedOnly = false; $('#qc-checked').classList.remove('active'); }
  if (quest.ui.eitherCheckedOnly) { quest.ui.eitherCheckedOnly = false; $('#qc-either').classList.remove('active'); }
  if (quest.ui.peerCheckedOnly) { quest.ui.peerCheckedOnly = false; $('#qc-peer').classList.remove('active'); }
  if (quest.ui.squadOnly && (!quest.tasksById.get(id)?.squadShared || questLine.done.has(id) ||
      questLine.ignored.has(id) || questLine.failed.has(id))) {
    quest.ui.squadOnly = false;
    $('#qc-squad').classList.remove('active');
  }
  quest.requirementTier = null;
  if (quest.ui.trader) { quest.ui.trader = ''; $('#quest-trader').value = ''; }
  if (quest.ui.levelMax) { quest.ui.levelMax = 0; $('#quest-level').value = '0'; }

  // 商人分组折叠着的话，那一行虽然在 DOM 里但 display:none，scrollIntoView 等于没滚
  const task = (quest.dump.tasks || []).find((t) => String(t.id) === id);
  if (task && task.trader) quest.collapsedTraders.delete(task.trader);

  // 「已完成」「不想做/失败」是"只看"语义：定位谁就把列表切到谁所在的那份清单。
  // 必须**双向**同步 —— 之前只在目标是已完成/不想做/失败时打开，定位一个普通任务时不会关掉，
  // 于是列表里只剩已完成的行，要定位的任务根本不在 DOM 里（用户报的"定位不到"）。
  const isDone = questLine.done.has(id);
  const isIgnored = questLine.ignored.has(id);
  const isFailed = questLine.failed.has(id);
  if (quest.ui.showDone !== isDone || quest.ui.showIgnored !== isIgnored || quest.ui.showFailed !== isFailed) {
    quest.ui.showFailed = isFailed;
    $('#qc-failed').classList.toggle('active', isFailed);
    quest.ui.showDone = isDone;
    quest.ui.showIgnored = isIgnored;
    $('#qc-done').classList.toggle('active', isDone);
    $('#qc-ignored').classList.toggle('active', isIgnored);
  }

  refreshQuests();
  let row = $(`#quest-list .quest-row[data-task-id="${id}"]`);
  // 还没找到（搜索词 / 本图 / 有地点把它挡在外面）：从任务线跳过来时再放开一轮
  if (!row && fromLine) {
    rememberQuestFilters();
    if (quest.ui.query) { quest.ui.query = ''; $('#quest-q').value = ''; }
    if (quest.ui.mapOnly) { quest.ui.mapOnly = false; $('#qc-map').classList.remove('active'); }
    if (quest.ui.locationOnly) { quest.ui.locationOnly = false; $('#qc-loc').classList.remove('active'); }
    refreshQuests();
    row = $(`#quest-list .quest-row[data-task-id="${id}"]`);
  }
  if (row) {
    const side = $('#quest-side');
    if (side?.getAttribute('aria-expanded') === 'false') side.click();
    const group = row.closest('.quest-map-group');
    if (group) group.open = true;
    row.scrollIntoView({ block: 'center' });
    row.classList.add('hot');
    setTimeout(() => row.classList.remove('hot'), 2200);
  }
}

/**
 * 队友 -> 地图：把房间快照里的成员喂给渲染层，并维护右侧「房间成员」图例。
 * 图例只在"成员集合/是否在本图/他的标注数"变化时重建 —— 位置每秒都在更新，
 * 跟着重建会把用户展开的分组一直打断。
 */
function applyRoomView(roomState) {
  calloutUI.sync(roomState);
  quest.leaderQuests?.sync();
  const mapId = (state.detail && state.detail.id) || state.applyState?.mapId || null;
  const peers = roomState && Array.isArray(roomState.peers)
    ? roomState.peers.map((p) => ({ ...p, mapName: mapNameOf((p.pos && p.pos.map) || p.map),
      memberColor: effectiveMemberColor(p) }))
    : [];
  const annosByMap = (roomState && roomState.annos) || {};
  const myId = roomState && roomState.self ? roomState.self.id : null;
  const mine = (annosByMap[mapId] || []).filter((a) => a && a.owner !== myId);
  const selfColor = memberColorValue(state.cfg?.memberColor) || SELF_MEMBER_COLOR;
  syncTeamVisibility(roomState);
  view.setPeers(peers, { raidExtracts: state.raidExtracts, memberColor: selfColor, selfId: myId, selfMark: roomState?.self?.memberMark });
  view.setPeerAnnos(mine);
  const memberSig = JSON.stringify([selfColor,roomState?.self?.id,roomState?.self?.nick,roomState?.self?.teamName,roomState?.self?.memberMark, ...sortPeers(peers).map(p => [p.id,p.nick,p.memberColor,p.memberMark,p.teamName])]);
  const membersChanged = memberSig !== state.roomMembersSig;
  state.roomMembersSig = memberSig;
  // 队友的勾选任务变了：任务图层要重算（合并显示 + 图例里的「XX勾选的任务」）
  const qSig = roomQuestRenderSignature(roomState, peers);
  const questsChanged = qSig !== state.roomQuestsSig;
  if (questsChanged || membersChanged) {
    state.roomQuestsSig = qSig;
    // 队友的勾选变了：地图图层、图例、以及**列表里的「谁勾选」角标和「队友勾选」筛选**都要跟着更新
    if (quest.dump) refreshQuests({ roomOnly: true });
  }
  const sig = peersSignature(peers, mapId, annosByMap);
  if (sig !== state.peersSig || questsChanged || membersChanged) {
    state.peersSig = sig;
    renderLegend();
  }
}

// 回顾可包含未参与的任务。只预览当前角色任务库中能核实的原始点位，不改变接取和参与状态。
function previewReviewTask(target) {
  const task = quest.tasksById?.get(target.taskId);
  if (!task || !['zone','spot'].includes(target.part)) return;
  const points = target.part === 'zone' ? 'zones' : 'spots';
  for (const [index,objective] of task.objectives.entries()) {
    const point = objective[points]?.find(p => p.map === target.mapId && p.x === target.x && p.z === target.z);
    if (!point) continue;
    if (view.questFocus) view.clearQuestFocus();
    selectedQuestTarget = {taskId:task.id, index, mapId:target.mapId, point, preview:true,
      key:questLocationKey(target.mapId,point,task,{index})};
    const floor = view.questFloorSelection?.(view.scene ? aligned(target.mapId,point) : point);
    if (floor) { pickFloor(floor); syncFloorPicker(); }
    view.setQuestFocus({...point,label:objective.text || task.name},
      {id:task.id, label:task.name, mine:true, zones:[], spots:[], [points]:[point]});
    syncQuestLocationButtons(false);
    return 'quest:'+target.part;
  }
}

/**
 * 资料库「在地图上查看」：目标点对应的图已经装好了才聚焦。
 * 切图是异步的（applyMainState 里 await loadMapDetail），所以不能收到事件就立刻聚焦。
 */
function applyPendingFocus() {
  if (!pendingFocus) return;
  if (!state.detail || state.detail.id !== pendingFocus.mapId) return;
  const target = pendingFocus;
  if (!Number.isFinite(target.x) || !Number.isFinite(target.z)) { pendingFocus = null; return; }
  // 窗口刚从最小化还原时 #map-root 可能还是 0×0，focusWorld 会算出荒谬的缩放。
  // 这种情况先留着 pendingFocus，下一帧再试。
  const rect = $('#map-root').getBoundingClientRect();
  if (!rect.width || !rect.height) {
    target.tries = (target.tries || 0) + 1;
    if (target.tries <= 12) { requestAnimationFrame(applyPendingFocus); return; }
  }
  pendingFocus = null;
  if (target.legend) {
    setLegendOpen(true);
    const access = ['freeDoor','lock'].includes(target.legend);
    const door = access && view.markersOfGroup(target.legend,true).find(m=>target.doorId ?
      m.door?.id===target.doorId : Math.hypot(m.x-target.x,m.z-target.z)<.2);
    const groupId = door && (door.doorToggle || lockToggleKey(door));
    const item = groupId && $('#legend-body .lock-option input[value="'+CSS.escape(groupId)+'"]');
    const legend = target.legend === 'quest' ? previewReviewTask(target) : target.legend;
    const input = item || (legend && $('#legend-body input[data-group="'+CSS.escape(legend)+'"]'));
    if (input) {
      const section = input.closest('.legend-section');
      if (section?.classList.contains('collapsed')) section.querySelector('.legend-caret')?.click();
      for (let el=input.parentElement;el;el=el.parentElement) {
        if (el.tagName === 'DETAILS') el.open = true;
      }
      if (item?.closest('.lock-option')?.hidden) {
        const search = item.closest('details').querySelector('input[type="search"]');
        search.value = ''; search.dispatchEvent(new Event('input'));
      }
      if (!input.checked && target.legend !== 'quest' && (!access || item)) input.click();
      input.scrollIntoView({block:'center'});
      input.focus({preventScroll:true});
    } else storyToast('已定位，当前图例中没有可见的对应分类');
  }
  if (target.loot) revealLootFocus(target);
  else if (view.lootFocus) { view.setLootFocus(null); renderLegend(); }
  view.revealReviewPoint(target);
  view.revealLibraryKey(target, state.cfg.keyHighlightSec);
  focusWorld(target.x, target.z);
  // 兜底：万一还有一次 setMap 在聚焦之后才落地（会把视口重置成"整图适配"），
  // 下一帧发现视野偏了就再聚焦一次。跨图跳转以前就是死在这一步。
  requestAnimationFrame(() => {
    if (!state.detail || state.detail.id !== target.mapId || target !== activeLibraryFocus) return;
    const proj = makeProjection(state.detail);
    const p = proj.project(target.x, target.z);
    const vp = view.getViewport();
    if (Math.hypot(vp.cx - p.x, vp.cy - p.y) > 1) focusWorld(target.x, target.z);
  });
}

async function revealLootFocus(target) {
  try {
    const maps = await loadLootSources();
    if (target !== activeLibraryFocus || currentMapId() !== target.mapId) return;
    const { id, name, key } = target.loot;
    const map = maps.find(m => m.id === target.mapId);
    const source = lootGroups(map, id).find(g => g.key === key);
    if (!source?.points.length || !source.group) return;
    const label = name + ' · ' + source.name;
    view.setLootFocus({ group:source.group, label, points:source.points });
    legendCursor.delete(source.group);
    collapsedLegendGroups.delete('g-loot');
    setLegendOpen(true);
    renderLegend();
    $('#legend-body .legend-loot-clear')?.scrollIntoView({ block:'center' });
  } catch (error) {
    console.warn('物资刷点定位失败', error);
    if (target === activeLibraryFocus) storyToast('物资刷点暂不可用');
  }
}

/** 把世界坐标移到地图中央（定位按钮用；顺便关掉"自动居中"，否则下一张截图就把视野抢回去） */
function focusWorld(x, z, spanMeters) {
  if (!state.detail) return;
  const proj = makeProjection(state.detail);
  const p = proj.project(x, z);
  const vp = view.getViewport();
  const rect = $('#map-root').getBoundingClientRect();
  // 目标：约 45m 跨度铺满短边（用投影的像素/米比例算，兼容旋转过的地图）
  // 多个剧情点一次全画出来时传更大的 span，否则几个点全在视野外（用户 2026-11-20）
  const span = Number(spanMeters) > 0 ? Number(spanMeters) : 45;
  const a = proj.project(0, 0);
  const b = proj.project(45, 0);
  const c = proj.project(0, 45);
  const perMeter = Math.max(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - a.x, c.y - a.y)) / 45 || 0.2;
  const target = Math.min(rect.width, rect.height) / (span * perMeter);
  const scale = Math.max(vp.scale, Math.min(60, target));
  // rot 一律 0：主地图永久正北，别把上一次（或恢复出来的）旋转角带进新视野
  view.setViewport({ cx: p.x, cy: p.y, scale, rot: 0 });
  view.setViewMode({ follow: false });   // 手动定位到某点后先别跟玩家跑（下次定位会接回来）
}

init().catch((e) => {
  console.error(e);
  // 初始化失败：把"正在加载…"换成真实错误，别让用户对着假进度干等（用户 2026-11-25）
  const bh = document.getElementById('boot-hint');
  if (bh) bh.textContent = '初始化失败：' + ((e && e.message) || e);
  document.querySelector('#empty-hint p').textContent = '初始化失败: ' + e.message;
  $('#empty-hint').classList.add('show');
});

// ── 设置模块折叠（用户 2026-11-14）──────────────────────────────────
// 每个卡片标题点一下就收起内容；状态记在 localStorage，下次打开保持原样。
// key 用 id / data-sec / 标题的第一个文本节点 —— 「房间（联机）」的标题里还挂着
// 会变的「未联机 / 已联机」span，拿整个 textContent 当 key 会让折叠状态随机失效。
function initSettingsCollapse() {
  const KEY = 'tarkov-settings-collapsed';
  let saved = {};
  try {
    const value = JSON.parse(localStorage.getItem(KEY));
    if (value && typeof value === 'object' && !Array.isArray(value)) saved = value;
  } catch {}
  const dialog = document.querySelector('#settings-dialog');
  const all = dialog.querySelector('#settings-fold-all');
  const cards = dialog.querySelectorAll('[data-settings-panel] .settings-card');
  const current = () => dialog.querySelector('[data-settings-panel]:not([hidden])');
  const remember = () => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {}
  };
  const groups = new Map();
  dialog.refreshFolds = () => {
    all.textContent = current()?.querySelector('.settings-card:not(.collapsed)') ? '收起本页' : '展开本页';
  };
  all.onclick = () => {
    const panel = current();
    if (!panel) return;
    const close = !!panel.querySelector('.settings-card:not(.collapsed)');
    for (const card of panel.querySelectorAll('.settings-card')) groups.get(card)?.(close);
    remember();
    dialog.refreshFolds();
    dialog.scrollTop = 0;
  };
  for (const card of cards) {
    const h = card.querySelector(':scope > h3');
    if (!h) continue;
    const k = card.id || card.dataset.sec ||
      (h.firstChild && h.firstChild.textContent.trim()) || h.textContent.trim();
    const caret = document.createElement('span');
    caret.className = 'sec-caret';
    h.classList.add('sec-toggle');
    h.tabIndex = 0;
    h.setAttribute('role', 'button');
    h.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      h.click();
    });
    h.appendChild(caret);
    const apply = (on) => {
      card.classList.toggle('collapsed', on);
      h.setAttribute('aria-expanded', String(!on));
      caret.textContent = on ? '▶' : '▼';
      saved[k] = on;
    };
    apply(typeof saved[k] === 'boolean' ? saved[k] : card.hasAttribute('data-collapsed'));
    groups.set(card, apply);
    h.addEventListener('click', () => {
      apply(!card.classList.contains('collapsed'));
      remember();
      dialog.refreshFolds();
    });
  }
  // 只记设置本身，避免把动态生成的玩家、房间或任务内容当作键。
  for (const fold of dialog.querySelectorAll('.settings-panel details')) {
    const id = fold.id || fold.querySelector('[id]')?.id;
    if (!id) continue;
    const key = 'fold:' + id;
    if (typeof saved[key] === 'boolean') fold.open = !saved[key];
    fold.addEventListener('toggle', () => {
      saved[key] = !fold.open;
      remember();
    });
  }
  dialog.refreshFolds();
}
initSettingsCollapse();
