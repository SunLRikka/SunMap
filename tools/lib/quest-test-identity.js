'use strict';

// 只给回环验收换一对当次生成的密钥。客户端和服务端仍走协议中完整的签名与验签。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const id = 'captain';

function testIdentity(publicKey, pid = id) {
  const digest = crypto.createHash('sha256').update('sunmap-leader-v1:'+pid).digest('hex');
  const source = fs.readFileSync(require.resolve('../../server/protocol'),'utf8')
    .replace(/const LEADER_KEY = '[^']+'/, 'const LEADER_KEY = '+JSON.stringify(publicKey))
    .replace(/const LEADER_ID_DIGEST = '[^']+'/, 'const LEADER_ID_DIGEST = '+JSON.stringify(digest));
  const mod = {exports:{}};
  vm.runInNewContext(source, {module:mod,Buffer,require});
  const {verifyLeaderEdit,isBoundLeader} = mod.exports;
  return {verifyLeaderEdit,isBoundLeader};
}

if (process.versions.electron && process.type === 'browser') {
  const dir = process.env.TAKOV_USER_DATA;
  if (!dir || !path.basename(dir).startsWith('room-setup-') || process.env.TAKOV_VERIFY_QUIET !== '1') {
    throw Error('仅限隔离房间验收');
  }
  const {app} = require('electron');
  app.setAppPath(path.resolve(__dirname,'../..'));
  app.setPath('sessionData',dir);
  Object.assign(require('../../server/protocol'),testIdentity(fs.readFileSync(path.join(dir,'test-key.pub'),'utf8')));
  require('../../main');
}
module.exports = { id, testIdentity };
