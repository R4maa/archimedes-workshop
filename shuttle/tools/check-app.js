// Exercise the application's event wiring and animation clock without a display.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const Loom=require('../loom.js');
const elements=new Map(), events=new Map(), frames=new Map(), store=new Map();
let nextFrame=0, now=0, copied='', downloaded='';
class Element {
  constructor() {
    this.children=[]; this.attrs={}; this.dataset={}; this.style={}; this.hidden=false;
    const classes=new Set();
    this.classList={add:c=>classes.add(c),remove:c=>classes.delete(c),toggle:(c,on)=>on?classes.add(c):classes.delete(c)};
    this.width=640; this.height=280;
  }
  append(e){this.children.push(e)}
  prepend(e){this.children.unshift(e)}
  addEventListener(k,fn){this['on'+k]=fn}
  setAttribute(k,v){this.attrs[k]=String(v)}
  focus(){}
  click(){if(this.download) downloaded=this.download; else this.onclick?.({detail:0})}
  getBoundingClientRect(){return {left:0,top:0,width:640,height:280}}
  toDataURL(){return 'data:image/png;base64,'}
  getContext(){return new Proxy({},{get:()=>()=>{}})}
}
function el(id){if(!elements.has(id)) elements.set(id,new Element());return elements.get(id)}
const sandbox={
  Loom, Cloth:{draw(){}}, document:{getElementById:el,createElement:()=>new Element()},
  window:{addEventListener:(k,f)=>events.set(k,f),history:{replaceState(){}}},
  performance:{now:()=>now}, URL, location:new URL('https://example.test/shuttle/'),
  navigator:{clipboard:{writeText:async s=>{copied=s}}}, matchMedia:()=>({matches:false}),
  localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
  ResizeObserver:class {observe(){}},
  requestAnimationFrame:f=>{frames.set(++nextFrame,f);return nextFrame},
  cancelAnimationFrame:id=>frames.delete(id),
};
function tick(t){now=t; const work=[...frames.values()]; frames.clear(); work.forEach(f=>f(t))}
async function check(){
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app.js'),'utf8'),sandbox);
  tick(0);
  assert.equal(el('name').textContent,'Herringbone');
  assert.equal(el('grid').children.length,64);
  el('patterns').children[2].click(); assert.equal(el('name').textContent,'Basket');
  el('palettes').children[1].click(); assert.match(el('spec').textContent,/Indigo/);
  const [first,,,,,,,last]=el('grid').children;
  const before=first.attrs['aria-pressed'];
  el('fabric').onclick({clientX:4,clientY:4});
  assert.notEqual(first.attrs['aria-pressed'],before);
  el('undo').click();assert.equal(first.attrs['aria-pressed'],before);
  el('face').click();
  const reverse=last.attrs['aria-pressed'];
  el('fabric').onclick({clientX:4,clientY:4});assert.notEqual(last.attrs['aria-pressed'],reverse);
  el('zoom').click();tick(1);
  el('run').click();tick(200);assert.equal(el('pass').hidden,false);
  tick(20000);assert.equal(el('pass').hidden,true);
  el('message').value='READ ME';el('codeform').onsubmit({preventDefault(){}});
  assert.match(el('decoded').textContent,/READ ME/);
  const code=store.get('workshop.shuttle.v1');assert.equal(Loom.decode(Loom.unpack(code).rows),'READ ME');
  await el('share').onclick();assert.equal(new URL(copied).hash,'#'+code);
  el('save').click();assert.equal(downloaded,'shuttle-'+code+'.png');
  sandbox.location.hash=Loom.pack(Loom.drafts[3].rows,0);events.get('hashchange')();
  assert.equal(el('name').textContent,'Satin');
  console.log('Passed app event checks for patterns, yarns, both-face editing, undo, loom completion, messages, local saving, link handling and export naming.');
}
check().catch(e=>{console.error(e);process.exitCode=1});
