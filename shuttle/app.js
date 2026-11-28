(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {drafts, palettes, pack, unpack, encode, decode} = Loom;
  const storeKey = 'workshop.shuttle.v1';
  const fromLink = unpack(location.hash.slice(1));
  let saved;
  try { saved = unpack(localStorage.getItem(storeKey) || ''); } catch {}
  let {rows, palette} = fromLink || saved || {rows:drafts[0].rows.slice(), palette:0};
  let face = 'front', zoom = 8, stroke = null, pending = false;
  let running = false, frame = 0;
  const history = [], cells = [], patterns = [], colors = [];

  function remember() {
    history.push(pack(rows,palette));
    if (history.length > 80) history.shift();
  }
  function commit() {
    const code = pack(rows,palette);
    try { localStorage.setItem(storeKey,code); } catch {}
    if (location.hash) {
      try { window.history.replaceState(null,'','#'+code); } catch {}
    }
    $('undo').disabled = !history.length;
  }
  window.addEventListener('hashchange',() => {
    const shared=unpack(location.hash.slice(1));
    if (!shared || pack(rows,palette)===pack(shared.rows,shared.palette)) return;
    change(() => ({rows,palette}=shared));
  });
  function title() {
    return drafts.find(d => d.rows.every((r,y) => r === rows[y]))?.name ||
      (decode(rows) !== null ? 'Woven letter' : 'Personal draft');
  }
  function paint() {
    Cloth.draw($('fabric'),{rows,...palettes[palette],face,zoom,offset:0});
    pending = false;
  }
  function render() {
    if (running) stopLoom();
    if (!pending) { pending = true; requestAnimationFrame(paint); }
    const name = title(), yarn = palettes[palette].name;
    $('name').textContent = name;
    $('spec').textContent = yarn + ' yarn\n' + face + ' face';
    $('fabric').setAttribute('aria-label', name + ' in ' + yarn + ' yarn, ' + face + ' face.');
    cells.forEach((b,i) => b.setAttribute('aria-pressed',!!(rows[i>>3] & 1<<(i%8))));
    patterns.forEach((b,i) => b.setAttribute('aria-pressed',drafts[i].name === name));
    colors.forEach((b,i) => b.setAttribute('aria-pressed',i === palette));
    const msg = decode(rows);
    $('decoded').textContent = msg === null ? 'This card has no readable message.' : 'This card reads “' + msg + '”.';
    $('undo').disabled = !history.length;
  }
  function change(action) {
    remember(); action(); commit(); render(); $('notice').textContent = '';
  }
  function button(parent,label,action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    if (action) b.addEventListener('click',action);
    parent.append(b); return b;
  }
  function alter(i,value) {
    const bit = 1 << (i%8), y = i>>3;
    rows[y] = value ? rows[y] | bit : rows[y] & ~bit;
    render();
  }
  // Match the mirrored repeat on the reverse to its original punch-card column.
  let tracedCell;
  function trace(event) {
    const bounds=$('fabric').getBoundingClientRect();
    const x=Math.floor((event.clientX-bounds.left)/zoom);
    const y=Math.floor((event.clientY-bounds.top)/zoom);
    const i=(y%8)*8+(face==='front' ? x%8 : 7-x%8);
    tracedCell?.classList.remove('traced');
    tracedCell=cells[i]; tracedCell?.classList.add('traced');
    const outline=$('crossing');
    outline.hidden=false;
    Object.assign(outline.style,{left:x*zoom+'px',top:y*zoom+'px',width:zoom+'px',height:zoom+'px'});
    return i;
  }
  $('fabric').onpointermove=trace;
  $('fabric').onpointerleave=() => {
    $('crossing').hidden=true; tracedCell?.classList.remove('traced');
  };
  $('fabric').onclick=e => {
    const i=trace(e);
    change(()=>alter(i,!(rows[i>>3] & 1<<(i%8))));
  };
  for (let i=0;i<64;i++) {
    const b = button($('grid'),'',event => {
      if (event.detail === 0) change(() => alter(i,!(rows[i>>3] & 1<<(i%8))));
    });
    b.dataset.cell = i;
    b.setAttribute('aria-label','Row '+((i>>3)+1)+', thread '+(i%8+1));
    b.tabIndex = i === 0 ? 0 : -1;
    cells.push(b);
  }
  function focusCell(i) {
    cells.forEach((b,j) => b.tabIndex = j===i ? 0 : -1); cells[i].focus({preventScroll:true});
  }
  $('grid').onkeydown = e => {
    const steps = {ArrowRight:1,ArrowLeft:-1,ArrowDown:8,ArrowUp:-8};
    if (e.key in steps) { e.preventDefault(); focusCell((Number(e.target.dataset.cell)+steps[e.key]+64)%64); }
  };
  $('grid').onpointerdown = e => {
    if (e.button !== 0 || stroke || e.target.dataset.cell === undefined) return;
    e.preventDefault();
    const i = Number(e.target.dataset.cell);
    remember(); focusCell(i);
    stroke = {id:e.pointerId,value:!(rows[i>>3] & 1<<(i%8))};
    $('grid').setPointerCapture(e.pointerId);
    alter(i,stroke.value); $('notice').textContent = '';
  };
  $('grid').onpointermove = e => {
    if (stroke?.id !== e.pointerId) return;
    const hit = document.elementFromPoint(e.clientX,e.clientY)?.dataset.cell;
    if (hit !== undefined) alter(Number(hit),stroke.value);
  };
  $('grid').onlostpointercapture = () => { if (stroke) { stroke = null; commit(); } };
  drafts.forEach((d,i) => {
    const b = button($('patterns'),d.name,() => change(() => rows=d.rows.slice()));
    const mini = document.createElement('span'); mini.className='mini'; mini.ariaHidden='true';
    for (let y=0;y<8;y++) for(let x=0;x<8;x++) {
      const dot=document.createElement(d.rows[y] & 1<<x ? 'i' : 'span'); mini.append(dot);
    }
    b.prepend(mini); patterns[i]=b;
  });
  palettes.forEach((p,i) => {
    const b = button($('palettes'),'',() => change(() => palette=i));
    b.title=p.name; b.setAttribute('aria-label',p.name+' yarn palette');
    b.style.background='linear-gradient(115deg,'+p.warp[0]+' 50%,'+p.weft[0]+' 50%)';
    colors.push(b);
  });
  $('undo').onclick = () => {
    if (!history.length) return;
    ({rows,palette}=unpack(history.pop())); commit(); render();
  };
  $('codeform').onsubmit = e => {
    e.preventDefault();
    const input=$('message');
    if (!/^[ -~]{0,8}$/.test(input.value)) { $('notice').textContent='Use up to eight printable ASCII characters.'; return; }
    change(() => rows=encode(input.value));
  };
  $('face').onclick = () => {
    face = face === 'front' ? 'back' : 'front'; $('face').setAttribute('aria-pressed',face==='back'); render();
  };
  $('zoom').onclick = () => {
    zoom = zoom===8 ? 24 : 8; $('zoom').setAttribute('aria-pressed',zoom===24);
    $('zoom').textContent=zoom===24 ? 'Reduce −' : 'Magnify +'; render();
  };
  function stopLoom() {
    running=false; cancelAnimationFrame(frame);
    $('pass').hidden=true; $('run').textContent='▷ Run loom';
    cells.forEach(cell=>cell.classList.remove('picking'));
  }
  $('run').onclick = () => {
    if (running) { stopLoom(); return; }
    paint();
    // The overlay is a second drawing of the same warp with every pick lowered.
    // Erasing one pick at a time exposes the matching finished fabric underneath.
    const pass=$('pass'), fabric=$('fabric'), yarn=palettes[palette];
    pass.hidden=false; running=true; $('run').textContent='■ Stop loom';
    Cloth.draw(pass,{rows:Array(8).fill(face==='front'?255:0),...yarn,face,zoom});
    const width=pass.width,height=pass.height,ctx=pass.getContext('2d');
    const warp=document.createElement('canvas');
    warp.width=width;warp.height=height;warp.getContext('2d').drawImage(pass,0,0);
    const pitch=zoom*height/fabric.getBoundingClientRect().height;
    const count=Math.ceil(height/pitch), start=performance.now();
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration=reduced ? 480 : Math.max(160, Math.min(420,5600/count));
    let prev=-1;
    function advance(now) {
      const progress=Math.max(0,(now-start)/duration);
      const row=Math.floor(progress);
      if(row>=count) {stopLoom();return;}
      if(row!==prev) {
        cells.forEach((b,i)=>b.classList.toggle('picking',(i>>3)===(row%8)));
        prev=row;
      }
      const rightward=row%2===0, fraction=reduced ? 0 : progress-row;
      const x=(rightward ? fraction : 1-fraction)*width, y=row*pitch;
      ctx.clearRect(0,0,width,height);ctx.drawImage(warp,0,0);
      ctx.clearRect(0,0,width,y);
      ctx.clearRect(rightward ? 0 : x,y,rightward ? x : width-x,pitch);
      if(!reduced) {
        ctx.save();ctx.translate(x,y+pitch/2);ctx.scale(pitch,pitch);
        // A wooden boat shuttle with a visible bobbin in its central slot.
        ctx.fillStyle='#623d25';ctx.beginPath();ctx.moveTo(-3.7,0);
        ctx.quadraticCurveTo(0,-1.25,3.7,0);ctx.quadraticCurveTo(0,1.25,-3.7,0);ctx.fill();
        ctx.fillStyle='#d3a16b';ctx.fillRect(-1.9,-.28,3.8,.46);
        ctx.fillStyle=yarn.weft[row%yarn.weft.length];ctx.fillRect(-1.2,-.2,2.4,.35);ctx.restore();
      }
      frame=requestAnimationFrame(advance);
    }
    frame=requestAnimationFrame(advance);
  };
  $('share').onclick = async () => {
    const url = new URL(location.href); url.hash=pack(rows,palette);
    try { await navigator.clipboard.writeText(url.href); $('notice').textContent='Swatch link copied.'; }
    catch { window.prompt('Copy this swatch link',url.href); }
  };
  $('save').onclick = () => {
    paint();
    const source = $('fabric'), out=document.createElement('canvas');
    out.width=1200; const h=Math.round(1140*source.height/source.width); out.height=h+118;
    const ctx=out.getContext('2d');
    ctx.fillStyle='#f6f3ea';ctx.fillRect(0,0,out.width,out.height);
    ctx.drawImage(source,30,30,1140,h);
    ctx.fillStyle='#222c29';ctx.font='italic 34px Georgia';ctx.fillText(title(),30,h+78);
    ctx.font='18px monospace';ctx.textAlign='right';
    ctx.fillText('SHUTTLE / '+palettes[palette].name.toUpperCase()+' / '+face.toUpperCase(),1170,h+77);
    const a=document.createElement('a');a.download='shuttle-'+pack(rows,palette)+'.png';a.href=out.toDataURL('image/png');a.click();
    $('notice').textContent='Fabric sample exported.';
  };
  new ResizeObserver(render).observe($('fabric'));
  render();
})();
