'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readBackpackWeight } = require('../src/backpack-weight-reader');

// 手绘七列字模。测试不依赖游戏文件、屏幕分辨率、外部 OCR 或本机截图。
const font = {
  0:[62,65,67,69,73,73,81,97,65,62],
  1:[4,12,20,4,4,4,4,4,4,31],
  2:[126,1,1,1,2,4,8,16,64,127],
  3:[127,2,4,8,30,1,1,1,1,126],
  4:[2,6,10,18,34,66,127,2,2,2],
  5:[127,64,64,64,126,1,1,1,1,126],
  6:[63,64,64,64,126,65,65,65,65,62],
  7:[127,1,2,4,8,8,16,16,16,16],
  8:[62,65,65,65,62,65,65,65,65,62],
  9:[62,65,65,65,65,63,1,1,1,126],
  '/':[1,2,2,4,8,8,16,32,32,64],
  '.':[0,0,0,0,0,0,0,0,0,3],
};
const white = 0xffddd9ca, yellow = 0xffebb738, red = 0xffcc3627;
function page(text, limit, color, height=1080, badge=true) {
  const width = Math.round(height*16/9), scale = height/1080;
  const pixels = Buffer.alloc(width*height*4);
  function dot(x,y,size,c) {
    for (let j=Math.round(y*scale); j<Math.round((y+size)*scale); j++) {
      for (let i=Math.round(x*scale); i<Math.round((x+size)*scale); i++) pixels.writeUInt32LE(c,(j*width+i)*4);
    }
  }
  const columns = c=>c==='1' ? 5 : c==='.' ? 2 : 7;
  function draw(value,x,y,size,c) {
    for (const char of value) {
      const w = columns(char);
      for (const [dy,bits] of font[char].entries()) {
        for (let k=0;k<w;k++) if (bits & (1<<(w-k-1))) dot(x+k*size,y+dy*size,size,c);
      }
      x += (w+1)*size;
    }
  }
  const length = [...text].reduce((n,char)=>n+columns(char)+1,-1)*2;
  draw(text,126-length,896,2,color);
  if (limit) draw(limit,127,906,1,0xff878787);
  if (badge) dot(39,900,12,color);
  return {width,height,pixels};
}

test('读取整数和小数位、灰字承重上限，是否超重以游戏颜色为准', () => {
  for (const height of [1080,1440]) {
    for (const [text,max,color] of [
      ['49.5',83,yellow],['49.4',83,yellow],['49.3',83,yellow],['49.5',83,white],
      ['9.6',65,white],['0.8',70,white],['71.2',72,red],['101.1',105,red],
    ]) {
      assert.deepEqual(readBackpackWeight(page(text,'/'+max,color,height)),
        {kg:Number(text),maxKg:max,overweight:color!==white},height+' '+text+'/'+max);
    }
  }
});

test('上限模糊时不猜，缺少重量图标和有效上限就拒绝读数', () => {
  assert.deepEqual(readBackpackWeight(page('49.5',null,yellow)),{kg:49.5,maxKg:null,overweight:true});
  assert.equal(readBackpackWeight(page('49.5',null,yellow,1080,false)),null);
  assert.equal(readBackpackWeight(page('495','/83',yellow)),null);
  assert.equal(readBackpackWeight(page('49.5','/83',0xff22b8f0)),null);
  assert.equal(readBackpackWeight(page('','/83',white)),null);
  assert.equal(readBackpackWeight({width:1920,height:1080,pixels:Buffer.alloc(4)}),null);
  assert.equal(readBackpackWeight(),null);
});
