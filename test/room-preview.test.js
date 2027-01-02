'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { previewMember, roomFieldError }=require('../renderer/common/room-preview.js');
test('加入需要地址和房间号，开房可用本机地址，测试连接无需房间号',()=>{
  const field={url:'',roomId:'',port:''};
  assert.equal(roomFieldError(field,false)[0],'url');
  assert.equal(roomFieldError(field,true)[0],'id');
  assert.equal(roomFieldError({...field,url:'localhost'},false,true),null);
  assert.equal(roomFieldError({...field,url:'localhost',port:65536},false)[0],'port');
  assert.equal(roomFieldError({...field,roomId:'abc'},true),null);
  assert.equal(roomFieldError({...field,roomId:'abc',url:'localhost'},false),null);
});
test('预览可以跟随昵称首字，关闭任务共享或旧服不展示自定义号',()=>{
  const data={nick:'林瞳阳',mark:'@',shareTasks:true};
  assert.equal(previewMember(null,data).badge,'林');
  assert.equal(previewMember(null,{...data,shareTasks:false}).auto,true);
  assert.equal(previewMember({status:'online',caps:[]},data).auto,true);
});
