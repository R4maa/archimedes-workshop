'use strict';
const assert = require('node:assert/strict');
const {drafts, palettes, encode, decode, pack, unpack} = require('../loom.js');

for (const {rows} of drafts) {
  assert.equal(rows.length,8);
  assert.equal(decode(rows),null);
  for (let x=0;x<8;x++) {
    const raised=rows.filter(row => row & (1<<x)).length;
    assert.ok(raised > 0 && raised < 8, 'each warp end interlaces');
  }
  for (const r of rows) assert.ok(r > 0 && r < 255, 'each pick interlaces');
}
assert.equal(new Set(drafts.map(d=>pack(d.rows,0))).size,4);
for (let n=32;n<=126;n++) {
  for (let y=0;y<8;y++) {
    const word='SHUTTLES'.split('');
    word[y]=String.fromCharCode(n);
    assert.equal(decode(encode(word.join(''))),word.join('').trimEnd());
  }
}
for (const invalid of ['ninechars','line\nb','é']) assert.throws(()=>encode(invalid));
assert.equal(decode(encode('')),'');
for (let byte=0;byte<256;byte++) {
  const rows=Array.from({length:8},(_,i)=>(byte+37*i)&255);
  for (let palette=0;palette<palettes.length;palette++) {
    assert.deepEqual(unpack(pack(rows,palette)),{rows,palette});
  }
}
for (const bad of ['', '0000','ffffffffffffffff4','<script>','g'.repeat(17)]) assert.equal(unpack(bad),null);
console.log('Passed 4 draft checks, 760 character placements and 1,024 swatch round trips.');

// Inspect the actual pixel tile before the browser repeats it across a canvas.
const {draw}=require('../cloth.js');
class TileProbe {
  constructor(width,height) { this.width=width; this.height=height; }
  getContext() { return this; }
  createImageData(w,h) { return {data:new Uint8ClampedArray(w*h*4)}; }
  putImageData(image) { this.pixels=image.data; }
  createPattern(tile) { this.tile=tile; return tile; }
  save() {}
  restore() {}
  setTransform() {}
  fillRect() {}
}
for (const {rows} of drafts) {
  for (const face of ['front','back']) {
    const screen=new TileProbe(256,128);
    draw(screen,{rows,warp:['#ff0000'],weft:['#0000ff'],face,zoom:16});
    const tile=screen.tile;
    for(let y=0;y<8;y++) for(let x=0;x<16;x++) {
      const col=face==='front' ? x%8 : 7-x%8;
      const lifted=Boolean(rows[y] & (1<<col));
      const i=4*((16*y+8)*tile.width+16*x+8);
      const redIsOver=tile.pixels[i]>tile.pixels[i+2];
      assert.equal(redIsOver,face==='front' ? lifted : !lifted);
    }
  }
}
console.log('Passed 1,024 rendered crossing checks on the front and reverse.');
