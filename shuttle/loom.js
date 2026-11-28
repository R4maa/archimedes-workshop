(function (root) {
  'use strict';
  const repeat = fn => Array.from({length: 8}, (_, y) =>
    Array.from({length: 8}, (_, x) => Number(fn(x, y)) << x).reduce((a, b) => a | b));
  const drafts = [
    {name: 'Herringbone', rows: repeat((x,y) => ((y + (x < 4 ? x : 7-x)) % 4) < 2)},
    {name: 'Bird’s eye', rows: repeat((x,y) => (Math.min(x,8-x) + Math.min(y,8-y)) % 4 < 2)},
    {name: 'Basket', rows: repeat((x,y) => ((x >> 1) + (y >> 1)) % 2 === 0)},
    {name: 'Satin', rows: repeat((x,y) => x === (3*y)%8)},
  ];
  const palettes = [
    {name:'Madder', warp:['#e68559','#e47c52','#dd7249','#ef9570','#e68559','#e47c52','#ffcc96','#ffcc96'], weft:['#1f4946','#234c49','#1c4544','#285752']},
    {name:'Indigo', warp:['#81b9d2','#9fcadd','#bedbe1','#a9cdd9'], weft:['#243457','#243457','#334970','#334970']},
    {name:'Lichen', warp:['#cdd68e','#c4ca85','#bfc980','#dee2a6'], weft:['#4e463d','#54483c','#68543c','#54483c']},
    {name:'Mulberry', warp:['#f2acc2','#e9a4b2','#ecbacb','#d998ac'], weft:['#693858','#603854','#633354','#734460']},
  ];
  // XOR with a twill gives blank spaces a diagonal grain. Each row stores one character.
  const key = repeat((x,y) => (x+y)%4 < 2);
  function encode(message) {
    if (!/^[ -~]{0,8}$/.test(message)) throw new RangeError('Use up to eight printable ASCII characters.');
    return [...message.padEnd(8)].map((c,y) => c.charCodeAt(0) ^ key[y]);
  }
  function decode(rows) {
    const s = String.fromCharCode(...rows.map((r,y) => r ^ key[y]));
    return /^[ -~]{8}$/.test(s) ? s.trimEnd() : null;
  }
  function pack(rows, palette) { return rows.map(r => r.toString(16).padStart(2,'0')).join('') + palette; }
  function unpack(code) {
    if (!/^[0-9a-f]{16}[0-3]$/i.test(code)) return null;
    return {rows:code.slice(0,16).match(/../g).map(x=>parseInt(x,16)), palette:Number(code[16])};
  }
  const api = {drafts, palettes, encode, decode, pack, unpack};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Loom = api;
})(globalThis);
