'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const P = require('../server/protocol');

// 只有绑定的成员才尝试读取本机私钥。私钥不进入配置、快照、日志或房间消息。
async function loadLeaderKey(dir, id) {
  if (!P.isBoundLeader(id)) return null;
  try {
    const key = crypto.createPrivateKey(await fs.readFile(path.join(dir, 'leader-identity.pem')));
    const challenge = { action:'complete', token:crypto.randomUUID() };
    const proof = crypto.sign(null, P.editBytes(id, challenge), key).toString('base64');
    return P.verifyLeaderEdit(id, challenge, proof) ? key : null;
  } catch { return null; }
}

// 全部跳过的任务从普通共享中消失，但当前队长仍需能恢复它。只发已勾选且未交付的公共任务。
function taskRows(tasks, selected, completed, hidden, paused, map) {
  const rows = [];
  for (const task of tasks) {
    if (!selected.has(task.id) || !task.objectives?.length || !/^[\w-]{6,40}$/.test(task.id)) continue;
    const row = { id:task.id };
    for (const {id} of task.objectives) {
      if (!id || !/^[\w-]{1,48}$/.test(id)) continue;
      const field = completed.has(id) ? 'done' : paused.has(id) ? 'pause' : hidden.has(id) ? 'skip' : null;
      if (field) (row[field] ||= []).push(id);
    }
    rows.push({ row, local:task.maps?.includes(map) || task.objectives.some(o => o.maps?.includes(map)) });
  }
  const result = [];
  let bytes = 256;
  for (const {row} of rows.sort((a,b) => Number(b.local) - Number(a.local))) {
    const size = Buffer.byteLength(JSON.stringify(row)) + 1;
    if (bytes + size > P.LIMITS.FRAME_MAX || result.length >= P.LIMITS.QUESTS_MAX) break;
    result.push(row);
    bytes += size;
  }
  return result;
}

class QuestDelegation {
  constructor(client, onEdit) {
    this.client = client;
    this.onEdit = onEdit;
    this.grants = new Map();
    this.rows = [];
    this.reset();
  }

  reset() {
    this.grants.clear();
    this.sent = null;
    this.finish();
  }

  allowed() {
    const {state, cfg} = this.client;
    return state.status === 'online' && state.caps.includes('quest-edit') && !!state.self?.id &&
      !!state.leaderId && state.self.id !== state.leaderId && cfg.shareQuests && !cfg.privateQuests &&
      cfg.allowLeaderEdits !== false && !!this.onEdit;
  }

  isLeader() {
    const {state} = this.client;
    return state.status === 'online' && state.caps.includes('quest-edit') && !!state.self?.id && state.self.id === state.leaderId;
  }

  setTasks(tasks, selected, completed, plan, paused, context) {
    this.context = context;
    this.rows = this.client.cfg?.shareQuests && this.client.cfg.allowLeaderEdits !== false && selected.size ?
      taskRows(tasks, selected, completed, new Set(plan?.hidden), new Set(paused), context.map) : [];
    this.flush();
  }

  flush() {
    const {state} = this.client;
    if (this.pending && this.allowed()) return;
    if (!this.allowed() || !this.rows.length) {
      if (this.sent || this.pending) this.client.send({t:'quest-grant', leader:state.leaderId, grant:null});
      this.finish();
      this.sent = null;
      return;
    }
    const key = JSON.stringify([state.leaderId, this.context, this.rows]);
    if (key === this.sent?.key) return;
    const grant = P.questGrant({token:crypto.randomBytes(16).toString('hex'), rows:this.rows});
    if (grant && this.client.send({t:'quest-grant', leader:state.leaderId, grant})) this.sent = {key, grant};
  }

  snapshot() {
    if (!this.isLeader()) return {};
    return { questGrants:Object.fromEntries(this.grants), canEditCompletion:!!this.key && P.isBoundLeader(this.client.state.self.id) };
  }

  receiveGrant(msg) {
    if (!this.isLeader() || !this.client.state.peers.some(p => p.id === msg.id)) return;
    const grant = P.questGrant(msg.grant);
    if (grant) this.grants.set(msg.id, grant);
    else this.grants.delete(msg.id);
    this.client.emit();
  }

  request(input) {
    if (!this.isLeader()) return false;
    const edit = P.questEdit(input, this.grants.get(input?.target));
    if (!edit) return false;
    const id = this.client.state.self.id;
    if (P.needsLeaderSignature(edit)) {
      if (!this.key || !P.isBoundLeader(id)) return false;
      edit.signature = crypto.sign(null, P.editBytes(id, edit), this.key).toString('base64');
    }
    return this.client.send({t:'quest-edit', ...edit});
  }

  receiveEdit(msg) {
    const {state} = this.client;
    if (!this.allowed() || this.pending || state.leaderId !== msg.id || msg.target !== state.self.id) return;
    const edit = P.questEdit(msg, this.sent?.grant);
    if (!edit || !P.verifyLeaderEdit(msg.id, edit, msg.signature)) return;
    this.sent = null;
    const token = edit.token;
    this.pending = {edit, leader:msg.id, context:this.context};
    this.timer = setTimeout(() => this.finish(token), 8000);
    this.timer.unref();
    this.onEdit(token);
  }

  // 在主地图实际处理前再次检查授权、换图、换局和队长移交。一次只交付一个动作。
  take(token) {
    const p = this.pending;
    if (!p || p.taken || !this.allowed() || token !== p.edit.token || p.leader !== this.client.state.leaderId ||
        JSON.stringify(p.context) !== JSON.stringify(this.context) || !this.rows.some(row => row.id === p.edit.task)) return null;
    p.taken = true;
    return {...p.edit, ...p.context, leader:p.leader};
  }

  finish(token) {
    if (token && this.pending?.edit.token !== token) return;
    clearTimeout(this.timer);
    this.pending = null;
    if (token) this.flush();
  }
}

module.exports = { QuestDelegation, taskRows, loadLeaderKey };
