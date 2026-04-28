/* ══════════════════════════════════
   CONSTANTS
══════════════════════════════════ */
const STORE  = 'finan_v5';
const COLORS = ['#f97316','#eab308','#22c55e','#3b82f6','#8b5cf6','#ec4899','#14b8a6','#ef4444','#a855f7','#0ea5e9'];
const GAP    = 8; /* degrees gap between donut arcs — butt caps so NO bleed */

/* ══════════════════════════════════
   STATE
══════════════════════════════════ */
let finances    = [];
let activeIdx   = null;
let editId      = null;
let subForId    = null;
let pickedColor = COLORS[0];
let calYear     = new Date().getFullYear();
let calMonth    = new Date().getMonth();
let selDate     = null;

const $     = id => document.getElementById(id);
const fmt   = n  => 'R$ ' + Number(n||0).toFixed(2).replace('.',',');
const uid   = () => Math.random().toString(36).slice(2,9);
const pad   = n  => String(n).padStart(2,'0');
const dkey  = d  => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today = dkey(new Date());

const save  = () => localStorage.setItem(STORE, JSON.stringify(finances));
const load  = () => {
  try { const d=localStorage.getItem(STORE); if(d) finances=JSON.parse(d); } catch { finances=[]; }
  finances.forEach(f=>{ if(!f.logs) f.logs={}; if(!f.txns) f.txns=[]; });
};

const fin    = () => finances[activeIdx];
/* talloc: sum of all non-zero allocated spendings */
const talloc = () => fin().spendings.reduce((a,s) => a + (s.allocated||0), 0);
/* tspent: sum of actual spent across all spendings */
const tspent = () => fin().spendings.reduce((a,s) => a + (s.spent||0), 0);
const budrem = (excl=0) => Math.max(0, fin().budget - talloc() + excl);

/* ══════════════════════════════════
   DONUT — rounded caps, precise gaps
   Each segment is shrunk by one cap
   radius on each side so the round
   end lands exactly at the gap edge.
══════════════════════════════════ */
function drawDonut(gEl, items, r, cx, cy, sw) {
  /* clear using proper SVG DOM removal — innerHTML on SVG is unreliable */
  while (gEl.firstChild) gEl.removeChild(gEl.firstChild);

  const valid = items.filter(x => x.value > 0);
  if (!valid.length) return;

  const circ   = 2 * Math.PI * r;
  const total  = valid.reduce((a, i) => a + i.value, 0);
  const gapU   = (GAP / 360) * circ;
  const capC   = (sw / 2 / r) * (180 / Math.PI) / 360 * circ;
  const usable = circ - gapU * valid.length;

  let offset = 0;
  valid.forEach(item => {
    const rawSeg   = (item.value / total) * usable;
    const seg      = Math.max(0, rawSeg - capC * 2);
    /* skip rendering if segment is too small to be visible */
    if (seg < 0.5) { offset += rawSeg + gapU; return; }
    const startOff = offset + gapU / 2 + capC;

    const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    el.setAttribute('cx', cx);
    el.setAttribute('cy', cy);
    el.setAttribute('r', r);
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke', item.color);
    el.setAttribute('stroke-width', sw);
    el.setAttribute('stroke-dasharray', `${seg} ${circ - seg}`);
    el.setAttribute('stroke-dashoffset', `${-startOff}`);
    el.setAttribute('stroke-linecap', 'round');
    gEl.appendChild(el);

    offset += rawSeg + gapU;
  });
}

/* ══════════════════════════════════
   ANIMATED TICK COUNTER
   Counts from current displayed value
   to target with ease-out cubic.
══════════════════════════════════ */
const _countTimers = {};
function countTo(elId, target, suffix='%') {
  const el = $(elId);
  if (!el) return;
  const current = parseFloat(el.textContent) || 0;
  if (current === target) { el.textContent = target + suffix; return; }
  if (_countTimers[elId]) cancelAnimationFrame(_countTimers[elId]);
  const duration = 550;
  const start    = performance.now();
  const from     = current;
  const diff     = target - from;
  function step(now) {
    const t    = Math.min((now - start) / duration, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    el.textContent = Math.round(from + diff * ease) + suffix;
    if (t < 1) _countTimers[elId] = requestAnimationFrame(step);
    else el.textContent = target + suffix;
  }
  _countTimers[elId] = requestAnimationFrame(step);
}

/* ══════════════════════════════════
   THEME TOGGLE
══════════════════════════════════ */
function applyTheme(dark) {
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  localStorage.setItem('finan_theme', dark ? 'dark' : 'light');
  const btn = $('theme-toggle');
  if (btn) btn.querySelector('.theme-toggle-icon').textContent = dark ? '☀️' : '🌙';
}
function initTheme() {
  const saved = localStorage.getItem('finan_theme');
  applyTheme(saved === 'dark');
}

/* ══════════════════════════════════
   ANIMATED BAR HELPER
   Uses CSS custom properties + keyframes
   so the animation direction (grow/shrink)
   is always correct and never skips.
══════════════════════════════════ */
function animateBar(el, fromPct, toPct, color) {
  if (!el) return;
  const prev = parseFloat(el.style.getPropertyValue('--bar-to') || fromPct);
  el.style.setProperty('--bar-from', prev + '%');
  el.style.setProperty('--bar-to',   toPct + '%');
  el.style.background = color;
  /* pick keyframe name by direction for semantic clarity */
  const kf   = toPct >= prev ? 'barGrow' : 'barShrink';
  const dur  = Math.max(300, Math.abs(toPct - prev) * 8); /* faster for small changes */
  el.style.animation = 'none';
  /* force reflow so animation restarts */
  void el.offsetWidth;
  el.style.animation = `${kf} ${dur}ms cubic-bezier(0.22,1,0.36,1) forwards`;
}
window.addEventListener('load', () => {
  initTheme();
  initLang();
  load();
  /* ── Register PWA Service Worker ── */
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  setTimeout(() => {
    $('splash').classList.add('out');
    setTimeout(() => { $('splash').classList.add('hide'); showHome(); }, 450);
  }, 1300);
  /* theme toggle — event delegation since button exists only in dash */
  document.addEventListener('click', e => {
    if (e.target.closest('#theme-toggle')) {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      applyTheme(!isDark);
    }
  });
});

/* ══════════════════════════════════
   HOME
══════════════════════════════════ */
function showHome() {
  $('view-create').classList.add('hide');
  $('dash').classList.add('hide');
  $('home').classList.remove('hide');
  renderHome();
}

/* ══════════════════════════════════
   LANGUAGE (PT-BR / EN)
══════════════════════════════════ */
let lang = localStorage.getItem('finan_lang') || 'en';

function setLang(l) {
  lang = l;
  localStorage.setItem('finan_lang', l);
  const isPT = l === 'pt';
  const icon  = $('lang-icon');
  const label = $('lang-label');
  if (icon)  icon.textContent  = isPT ? '🇧🇷' : '🇺🇸';
  if (label) label.textContent = isPT ? 'PT'  : 'EN';

  /* translate all data-en / data-pt elements */
  document.querySelectorAll('[data-en]').forEach(el => {
    el.textContent = isPT ? (el.dataset.pt || el.dataset.en) : el.dataset.en;
  });

  /* placeholder updates */
  const finName = $('fin-name');
  if (finName) finName.placeholder = isPT ? 'ex. Abril 2026' : 'e.g. April 2026';
  const finGoal = $('fin-goal');
  if (finGoal) finGoal.placeholder = isPT ? 'ex. Economizar 20% e cortar Uber…' : 'e.g. Save 20% and cut Uber costs…';

  /* preset chip labels */
  document.querySelectorAll('.preset-chip').forEach(c => {
    const emojiMap = { Transport:'🚌', Food:'🍔', Misc:'📦' };
    const key = c.dataset.name;
    const emoji = emojiMap[key] || '';
    c.textContent = `${emoji} ${isPT ? (c.dataset.pt || key) : key}`;
  });

  /* home title */
  const ht = $('home-title');
  if (ht) ht.textContent = isPT ? 'Minhas Finanças' : 'My Finances';
}

function initLang() { setLang(lang); }

/* ══════════════════════════════════
   CAROUSEL STATE
══════════════════════════════════ */
let carouselIdx  = 0;   /* which card is "active" */
let carouselDrag = { active:false, startX:0, dx:0 };

/* ══════════════════════════════════
   HOME
══════════════════════════════════ */
function showHome() {
  $('view-create').classList.add('hide');
  $('dash').classList.add('hide');
  const home = $('home');
  home.classList.remove('hide');
  home.style.opacity = '0';
  requestAnimationFrame(() => {
    home.style.transition = 'opacity .35s ease';
    home.style.opacity = '1';
  });
  carouselIdx = 0;
  renderCarousel();
}

/* Build the full carousel including all finance cards + "new" card */
function renderCarousel() {
  const track = $('carousel-track');
  const dots  = $('carousel-dots');
  track.innerHTML = '';
  dots.innerHTML  = '';

  /* total slots = all finances + 1 "create new" card */
  const total = finances.length + 1;

  finances.forEach((f, idx) => {
    track.appendChild(_buildFinanceCard(f, idx));
  });

  /* "Create new" card always at the end */
  track.appendChild(_buildNewCard());

  /* Dot indicators */
  for (let i = 0; i < total; i++) {
    const dot = document.createElement('div');
    dot.className = 'c-dot' + (i === carouselIdx ? ' active' : '');
    dot.addEventListener('click', () => goToCard(i));
    dots.appendChild(dot);
  }

  _positionCards();
  _bindSwipe();
}

/* Build a finance card DOM node */
function _buildFinanceCard(f, idx) {
  const al      = f.spendings.reduce((a,s)=>a+(s.allocated||0),0);
  const spent   = f.spendings.reduce((a,s)=>a+(s.spent||0),0);
  const rem     = Math.max(0, al - spent);
  const pct     = al > 0 ? Math.min(100, Math.round((rem/al)*100)) : 100;

  const card = document.createElement('div');
  card.className   = 'fin-card';
  card.dataset.idx = idx;

  /* SVG mini donut */
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg   = document.createElementNS(svgNS,'svg');
  svg.setAttribute('width','52'); svg.setAttribute('height','52');
  svg.setAttribute('viewBox','0 0 52 52');
  svg.style.cssText = 'transform:rotate(-90deg);flex-shrink:0';
  const bgC = document.createElementNS(svgNS,'circle');
  bgC.setAttribute('cx','26');bgC.setAttribute('cy','26');bgC.setAttribute('r','21');
  bgC.setAttribute('fill','none');bgC.setAttribute('stroke','rgba(0,0,0,0.08)');bgC.setAttribute('stroke-width','6');
  svg.appendChild(bgC);
  const arcsG = document.createElementNS(svgNS,'g');
  svg.appendChild(arcsG);
  const donutItems = f.spendings.filter(s=>s.allocated>0).map(s=>({
    color:s.color, value:Math.max(0, s.allocated-s.spent)
  })).filter(x=>x.value>0);
  drawDonut(arcsG, donutItems, 21, 26, 26, 6);

  /* Build card HTML using innerHTML for content, append SVG separately */
  const inner = document.createElement('div');
  inner.className = 'card-inner';

  /* top row */
  const top = document.createElement('div');
  top.className = 'card-top';
  top.innerHTML = `
    <div class="card-name">${f.name}</div>
    <div class="card-budget">${fmt(f.budget)}</div>
  `;
  inner.appendChild(top);

  /* donut + pct */
  const donutWrap = document.createElement('div');
  donutWrap.className = 'card-donut-wrap';
  const donutLeft = document.createElement('div');
  donutLeft.style.cssText = 'position:relative;width:52px;height:52px;flex-shrink:0';
  donutLeft.appendChild(svg);
  const pctLbl = document.createElement('div');
  pctLbl.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:Syne,sans-serif;font-size:11px;font-weight:800;color:var(--text)';
  pctLbl.textContent = pct+'%';
  donutLeft.appendChild(pctLbl);
  const donutRight = document.createElement('div');
  donutRight.innerHTML = `
    <div class="card-donut-pct">${pct}%</div>
    <div class="card-donut-lbl">${lang==='pt'?'restante':'remaining'}</div>
  `;
  donutWrap.appendChild(donutLeft);
  donutWrap.appendChild(donutRight);
  inner.appendChild(donutWrap);

  /* spending bars (top 3) */
  const bars = document.createElement('div');
  bars.className = 'card-bars';
  const top3 = [...f.spendings].sort((a,b)=>(b.allocated||0)-(a.allocated||0)).slice(0,3);
  top3.forEach(s => {
    const sRem  = Math.max(0, s.allocated - s.spent);
    const sPct  = s.allocated>0 ? Math.round((sRem/s.allocated)*100) : 100;
    const row   = document.createElement('div');
    row.className = 'card-bar-row';
    row.innerHTML = `
      <div class="card-bar-label">
        <span class="card-bar-name">${s.name}</span>
        <span class="card-bar-pct" style="color:${s.color}">${sPct}%</span>
      </div>
      <div class="card-bt"><div class="card-bf" style="width:${sPct}%;background:${s.color}"></div></div>
    `;
    bars.appendChild(row);
  });
  if (!top3.length) {
    bars.innerHTML = `<div style="font-size:11px;color:var(--muted);font-style:italic">${lang==='pt'?'Nenhum gasto ainda':'No spendings yet'}</div>`;
  }
  inner.appendChild(bars);

  /* footer */
  const footer = document.createElement('div');
  footer.className = 'card-footer';
  footer.innerHTML = `
    <span class="card-footer-meta">${f.spendings.length} ${lang==='pt'?'gastos':'spendings'}</span>
  `;
  const actionsDiv = document.createElement('div');
  actionsDiv.className = 'card-actions';

  const editBtn = document.createElement('button');
  editBtn.className = 'card-act-btn';
  editBtn.textContent = lang==='pt'?'Editar':'Edit';
  editBtn.addEventListener('click', e => { e.stopPropagation(); _homeEditCard(idx); });

  const delBtn = document.createElement('button');
  delBtn.className = 'card-act-btn danger';
  delBtn.textContent = lang==='pt'?'Excluir':'Delete';
  delBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (!confirm(`${lang==='pt'?'Excluir':'Delete'} "${f.name}"?`)) return;
    finances.splice(idx,1); save();
    carouselIdx = Math.max(0, carouselIdx-1);
    renderCarousel();
  });

  actionsDiv.appendChild(editBtn);
  actionsDiv.appendChild(delBtn);
  footer.appendChild(actionsDiv);
  inner.appendChild(footer);

  card.appendChild(inner);

  /* open finance on card click */
  card.addEventListener('click', e => {
    if (e.target.closest('.card-actions')) return;
    if (card.dataset.pos === 'active') {
      openFinance(idx);
    } else {
      goToCard(idx);
    }
  });

  /* 3D tilt — only applies when card is active */
  card.addEventListener('mousemove', e => {
    if (card.dataset.pos !== 'active') return;
    const r  = card.getBoundingClientRect();
    const tX = -((e.clientY - r.top  - r.height/2) / (r.height/2)) * 12;
    const tY =  ((e.clientX - r.left - r.width /2) / (r.width /2)) * 12;
    card.style.transform = `perspective(600px) rotateX(${tX}deg) rotateY(${tY}deg) translateZ(12px)`;
    card.style.setProperty('--mx', ((e.clientX - r.left) / r.width  * 100).toFixed(1) + '%');
    card.style.setProperty('--my', ((e.clientY - r.top)  / r.height * 100).toFixed(1) + '%');
  });
  card.addEventListener('mouseleave', () => {
    /* restore carousel-controlled transform on mouse leave */
    card.style.transform = '';
  });

  return card;
}

/* Build the "create new" card */
function _buildNewCard() {
  const card = document.createElement('div');
  card.className = 'fin-card card-new';
  card.dataset.idx = finances.length; /* last slot */
  card.innerHTML = `
    <div class="card-new-inner">
      <div class="card-new-icon">+</div>
      <div class="card-new-label">${lang==='pt'?'Criar nova finança':'Create a new finance'}</div>
    </div>
  `;
  card.addEventListener('click', () => {
    if (card.dataset.pos !== 'active') { goToCard(finances.length); return; }
    _fadeToCreate();
  });

  card.addEventListener('mousemove', e => {
    if (card.dataset.pos !== 'active') return;
    const r  = card.getBoundingClientRect();
    const tX = -((e.clientY - r.top  - r.height/2) / (r.height/2)) * 12;
    const tY =  ((e.clientX - r.left - r.width /2) / (r.width /2)) * 12;
    card.style.transform = `perspective(600px) rotateX(${tX}deg) rotateY(${tY}deg) translateZ(12px)`;
    card.style.setProperty('--mx', ((e.clientX - r.left) / r.width  * 100).toFixed(1) + '%');
    card.style.setProperty('--my', ((e.clientY - r.top)  / r.height * 100).toFixed(1) + '%');
  });
  card.addEventListener('mouseleave', () => { card.style.transform = ''; });

  return card;
}

/* Assign data-pos to each card based on carouselIdx */
function _positionCards() {
  const cards = [...$('carousel-track').querySelectorAll('.fin-card')];
  const n = cards.length;
  cards.forEach((c, i) => {
    const diff = i - carouselIdx;
    let pos;
    if      (diff === 0)  pos = 'active';
    else if (diff === -1) pos = 'prev';
    else if (diff === 1)  pos = 'next';
    else if (diff === -2) pos = 'far-prev';
    else if (diff === 2)  pos = 'far-next';
    else                  pos = 'hidden';
    c.dataset.pos = pos;
  });

  /* update dots */
  [...$('carousel-dots').children].forEach((d,i) => {
    d.classList.toggle('active', i === carouselIdx);
  });
}

function goToCard(idx) {
  const total = finances.length + 1;
  carouselIdx = Math.max(0, Math.min(idx, total-1));
  _positionCards();
}

/* Smooth fade to create page */
function _fadeToCreate() {
  const home = $('home');
  home.style.transition = 'opacity .3s ease';
  home.style.opacity    = '0';
  setTimeout(() => {
    home.classList.add('hide');
    home.style.opacity = '1';
    $('view-create').classList.remove('hide');
    /* reset form */
    $('fin-name').value=''; $('fin-budget').value=''; $('fin-goal').value='';
    document.querySelectorAll('#src-chips .chip.on').forEach(c=>{ c.classList.remove('on'); c.style.background=''; });
    document.querySelectorAll('.preset-chip.on').forEach(c=>{ c.classList.remove('on'); c.style.background=''; });
  }, 300);
}

/* Swipe/drag support */
function _bindSwipe() {
  const track = $('carousel-track');
  const vp    = $('carousel-viewport');

  const onStart = e => {
    carouselDrag.active = true;
    carouselDrag.startX = e.touches ? e.touches[0].clientX : e.clientX;
    carouselDrag.dx = 0;
  };
  const onMove = e => {
    if (!carouselDrag.active) return;
    carouselDrag.dx = (e.touches ? e.touches[0].clientX : e.clientX) - carouselDrag.startX;
  };
  const onEnd = () => {
    if (!carouselDrag.active) return;
    carouselDrag.active = false;
    const total = finances.length + 1;
    if (carouselDrag.dx < -50 && carouselIdx < total-1) goToCard(carouselIdx+1);
    else if (carouselDrag.dx > 50 && carouselIdx > 0)  goToCard(carouselIdx-1);
  };

  vp.addEventListener('touchstart',  onStart, {passive:true});
  vp.addEventListener('touchmove',   onMove,  {passive:true});
  vp.addEventListener('touchend',    onEnd);
  vp.addEventListener('mousedown',   onStart);
  vp.addEventListener('mousemove',   onMove);
  vp.addEventListener('mouseup',     onEnd);
  vp.addEventListener('mouseleave',  onEnd);
}

/* Keyboard navigation */
document.addEventListener('keydown', e => {
  if ($('home').classList.contains('hide')) return;
  const total = finances.length + 1;
  if (e.key === 'ArrowRight' && carouselIdx < total-1) goToCard(carouselIdx+1);
  if (e.key === 'ArrowLeft'  && carouselIdx > 0)       goToCard(carouselIdx-1);
  if (e.key === 'Enter' && $('carousel-track').querySelector('[data-pos="active"]')?.classList.contains('card-new')) _fadeToCreate();
});

function _homeEditCard(idx) {
  const f = finances[idx];
  const newName = prompt(lang==='pt'?'Nome da finança:':'Finance name:', f.name);
  if (newName === null) return;
  const newBudget = parseFloat(prompt(lang==='pt'?'Orçamento total (R$):':'Total budget (R$):', f.budget));
  if (isNaN(newBudget)) return;
  f.name   = newName.trim() || f.name;
  f.budget = newBudget > 0 ? newBudget : f.budget;
  save(); renderCarousel();
}

/* Lang + home theme toggles */
document.addEventListener('click', e => {
  if (e.target.closest('#lang-toggle')) {
    setLang(lang === 'en' ? 'pt' : 'en');
    renderCarousel();
  }
  if (e.target.closest('#home-theme-toggle')) {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    applyTheme(!isDark);
    /* sync home theme icon */
    const icon = $('home-theme-icon');
    if (icon) icon.textContent = !isDark ? '☀️' : '🌙';
  }
});

$('btn-create-back').addEventListener('click', () => { $('view-create').classList.add('hide'); showHome(); });

/* ══════════════════════════════════
   CREATION + DETROIT LOADER
══════════════════════════════════ */
$('src-chips').addEventListener('click', e => {
  const chip = e.target.closest('.chip:not(#chip-add)');
  if (!chip) return;
  chip.classList.toggle('on');
  if (!chip.dataset.color) chip.dataset.color = COLORS[Math.floor(Math.random()*COLORS.length)];
  chip.style.background = chip.classList.contains('on') ? chip.dataset.color : '';
});

$('chip-add').addEventListener('click', () => {
  const v = prompt(lang==='pt'?'Fonte de renda:':'Income source:'); if (!v?.trim()) return;
  const c = document.createElement('button');
  c.className='chip'; c.dataset.val=v.trim(); c.textContent=v.trim();
  $('src-chips').insertBefore(c, $('chip-add'));
});

/* Preset chip toggling */
document.addEventListener('click', e => {
  const pc = e.target.closest('.preset-chip');
  if (!pc) return;
  pc.classList.toggle('on');
  pc.style.background = pc.classList.contains('on') ? pc.dataset.color : '';
  pc.style.color      = pc.classList.contains('on') ? '#fff' : '';
  pc.style.borderColor= pc.classList.contains('on') ? 'transparent' : '';
});

$('btn-start').addEventListener('click', () => {
  const name   = $('fin-name').value.trim();
  const budget = parseFloat($('fin-budget').value);
  const goal   = $('fin-goal').value.trim();
  if (!name || !budget || budget <= 0) {
    alert(lang==='pt'?'Insira um nome e um orçamento válido.':'Enter a name and a valid budget.');
    return;
  }
  const sources = [...document.querySelectorAll('#src-chips .chip.on')].map(c=>c.dataset.val).join(', ') || 'General';

  /* Collect preset spendings */
  const presets = [...document.querySelectorAll('.preset-chip.on')].map((c, i) => ({
    id:        uid(),
    name:      lang==='pt' ? (c.dataset.pt||c.dataset.name) : c.dataset.name,
    color:     c.dataset.color,
    priority:  i+1,
    allocated: 0,
    spent:     0,
    open:      false,
    subs:      []
  }));

  /* Detroit spinner */
  $('view-create').classList.add('hide');
  const loader = $('loader');
  loader.classList.remove('hide');
  loader.classList.add('show');

  setTimeout(() => {
    const newFin = { id:uid(), name, budget, source:sources, goal, spendings:presets, logs:{}, txns:[] };
    finances.push(newFin);
    save();
    loader.classList.remove('show');
    loader.classList.add('hide-out');
    setTimeout(() => {
      loader.classList.add('hide');
      loader.classList.remove('hide-out');
      openFinance(finances.length - 1);
    }, 350);
  }, 1400);
});

function openFinance(idx) {
  activeIdx = idx;
  calYear = new Date().getFullYear();
  calMonth = new Date().getMonth();
  selDate = null;
  $('home').classList.add('hide');
  $('dash').classList.remove('hide');
  window.scrollTo(0,0);
  renderDash();
  fetchAI();
}

/* ══════════════════════════════════
   DASHBOARD
══════════════════════════════════ */
function renderDash() {
  const f    = fin();
  const al   = talloc();
  const sp   = tspent();
  const rem  = Math.max(0, al - sp);
  const pct  = al > 0 ? Math.min(100, Math.round((rem / al) * 100)) : 0;

  $('dash-name').textContent = f.name;
  $('dash-src').textContent  = f.source;
  $('dash-meta').textContent = `${fmt(sp)} spent · ${fmt(rem)} left of ${fmt(al)}`;
  countTo('dpct', pct, '%');

  const arcG = $('main-arcs');
  /* donut shows REMAINING per spending — reacts to both log and edit */
  const donutItems = f.spendings
    .filter(s => (s.allocated||0) > 0)
    .map(s => ({
      color: s.color,
      value: Math.max(0, (s.allocated||0) - (s.spent||0))
    }))
    .filter(x => x.value > 0);
  drawDonut(arcG, donutItems, 52, 64, 64, 15);

  renderSpendings();
  renderCalendar();
  renderGraph();
}

$('btn-dash-back').addEventListener('click', () => { $('dash').classList.add('hide'); showHome(); });

/* ══════════════════════════════════
   LIVE CLOCK
══════════════════════════════════ */
function tickClock() {
  const n = new Date();
  $('log-clock').textContent = `${pad(n.getHours())}:${pad(n.getMinutes())}:${pad(n.getSeconds())}`;
}
tickClock();
setInterval(tickClock, 1000);

/* ══════════════════════════════════
   SPENDINGS
══════════════════════════════════ */
function renderSpendings() {
  const list = $('sp-list');
  const f    = fin();

  /* update allocated total in header */
  $('sp-alloc-total').textContent = fmt(talloc()) + ' allocated';

  const sorted = [...f.spendings].sort((a,b)=>(a.priority||99)-(b.priority||99));

  /* ── reconcile: only rebuild items that don't already exist ── */
  const existingIds = new Set([...list.querySelectorAll('.si')].map(el=>el.dataset.id));
  const newIds      = new Set(sorted.map(s=>s.id));

  /* remove items no longer in list */
  [...list.querySelectorAll('.si')].forEach(el=>{
    if (!newIds.has(el.dataset.id)) el.remove();
  });

  sorted.forEach((s, i) => {
    const rem_s   = s.allocated - s.spent;
    const pct     = s.allocated > 0 ? Math.max(0, Math.min(100, (rem_s/s.allocated)*100)) : 100;
    const usedPct = s.allocated > 0 ? Math.min(100, Math.round((s.spent/s.allocated)*100)) : 0;

    let item = list.querySelector(`.si[data-id="${s.id}"]`);

    if (!item) {
      /* ── CREATE new row ── */
      item = document.createElement('div');
      item.className  = 'si' + (s.open ? ' open' : '');
      item.dataset.id = s.id;
      item.draggable  = true;
      item.innerHTML  = `
        <div class="sr">
          <span class="drag-handle" title="Drag to reorder">⠿</span>
          <span class="sr-rank">${s.priority||i+1}</span>
          <div class="sr-body">
            <div class="sr-name-row"><span class="sr-name">${s.name}</span><span class="chev">▾</span></div>
            <div class="bt"><div class="bf" data-sid="${s.id}" style="width:${pct}%;background:${s.color}"></div></div>
          </div>
          <div class="sr-right">
            <span class="sr-pct" style="color:${s.color}">${Math.round(pct)}%</span>
            <span class="sr-amt">${fmt(rem_s)} left</span>
          </div>
          <div class="sr-actions">
            <button class="sr-btn edit-btn">Edit</button>
            <button class="sr-btn del remove-btn">Remove</button>
          </div>
        </div>
        <div class="subl${s.open?' open':''}" id="subl-${s.id}">
          <div class="subl-top">
            <span class="subl-lbl">Breakdown</span>
            <div style="display:flex;align-items:center;gap:6px">
              <div class="bubbles" id="bubs-${s.id}"></div>
              <button class="btn-logs-toggle" id="logtoggle-${s.id}">Logs</button>
            </div>
          </div>
          <div class="subl-used">Budget used: <span>${usedPct}%</span> · <span style="color:#dc2626">${fmt(s.spent)}</span> of <span>${fmt(s.allocated)}</span></div>
          <div id="subi-${s.id}"></div>
          <button class="btn-addsub" data-pid="${s.id}">+ Add expense</button>
          <div class="txn-panel" id="txnlog-${s.id}"></div>
        </div>
      `;
      list.appendChild(item);

      /* bind events once on creation */
      item.querySelector('.sr').addEventListener('click', e => {
        if (e.target.closest('.sr-actions') || e.target.closest('.drag-handle')) return;
        toggleSub(s.id, item);
      });
      item.querySelector('.edit-btn').addEventListener('click', e => { e.stopPropagation(); openSpModal(s.id); });
      item.querySelector('.remove-btn').addEventListener('click', e => {
        e.stopPropagation();
        if (!confirm(`Remove "${s.name}"?`)) return;
        fin().spendings = fin().spendings.filter(x => x.id !== s.id);
        save(); renderDash();
      });
      item.querySelector('.btn-addsub').addEventListener('click', e => {
        e.stopPropagation(); subForId = s.id; openSubModal(s);
      });
      item.querySelector(`#logtoggle-${s.id}`).addEventListener('click', e => {
        e.stopPropagation();
        const panel = $(`txnlog-${s.id}`);
        panel.classList.toggle('open');
        e.target.textContent = panel.classList.contains('open') ? 'Hide logs' : 'Logs';
      });
      /* drag-to-reorder */
      item.addEventListener('dragstart', e => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', s.id);
        setTimeout(() => item.classList.add('dragging'), 0);
      });
      item.addEventListener('dragend', () => item.classList.remove('dragging'));
      item.addEventListener('dragover', e => {
        e.preventDefault(); e.dataTransfer.dropEffect = 'move';
        const dragging = list.querySelector('.dragging');
        if (dragging && dragging !== item) {
          const mid = item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2;
          list.insertBefore(dragging, e.clientY < mid ? item : item.nextSibling);
        }
      });
      item.addEventListener('drop', e => {
        e.preventDefault();
        const newOrder = [...list.querySelectorAll('.si')].map(el => el.dataset.id);
        const spArr = fin().spendings;
        newOrder.forEach((id, idx) => { const sp=spArr.find(x=>x.id===id); if(sp) sp.priority=idx+1; });
        save(); renderSpendings();
      });

    } else {
      /* ── UPDATE existing row in-place — animate bar ── */
      const bf = item.querySelector('.bf');
      const currentPct = parseFloat(bf?.style.getPropertyValue('--bar-to') || bf?.style.width) || 0;
      if (bf && Math.abs(currentPct - pct) > 0.5) {
        animateBar(bf, currentPct, pct, s.color);
      } else if (bf) {
        bf.style.background = s.color;
      }

      /* update text content without touching DOM structure */
      const pctEl = item.querySelector('.sr-pct');
      const amtEl = item.querySelector('.sr-amt');
      if (pctEl) { pctEl.textContent = Math.round(pct)+'%'; pctEl.style.color = s.color; }
      if (amtEl) amtEl.textContent = fmt(rem_s) + ' left';

      /* update subl-used */
      const usedEl = item.querySelector('.subl-used');
      if (usedEl) usedEl.innerHTML = `Budget used: <span>${usedPct}%</span> · <span style="color:#dc2626">${fmt(s.spent)}</span> of <span>${fmt(s.allocated)}</span>`;
    }

    /* always re-render subs (they handle own reconcile) */
    renderSubs(s);
  });
}

function toggleSub(id, el) {
  const s = fin().spendings.find(x=>x.id===id); if(!s) return;
  s.open = !s.open;
  el.classList.toggle('open', s.open);
  el.querySelector('.subl').classList.toggle('open', s.open);
  save();
}

function renderSubs(s) {
  const c = $(`subi-${s.id}`), b = $(`bubs-${s.id}`);
  if (!c) return;

  /* reconcile: update existing subi rows, add new ones, remove stale ones */
  const existingSubEls = [...c.querySelectorAll('.subi')];
  const subs = s.subs||[];

  /* remove extras */
  existingSubEls.slice(subs.length).forEach(el=>el.remove());

  subs.forEach((sub, i) => {
    const sharePct = s.allocated > 0 ? Math.min(100, (sub.allocated / s.allocated) * 100) : 0;
    const subRem   = Math.max(0, sub.allocated - (sub.spent||0));
    const barFill  = sub.allocated > 0 ? Math.max(0, Math.min(100, (subRem / sub.allocated) * 100)) : 100;

    let d = existingSubEls[i];

    if (!d) {
      /* create new sub row */
      d = document.createElement('div');
      d.className = 'subi';
      d.innerHTML = `
        <span class="subi-rank">${i+1}</span>
        <div class="subi-body">
          <span class="subi-name">${sub.name}</span>
          <div class="sbt"><div class="sbf" data-subid="${sub.id}" style="width:${barFill}%;background:${s.color}"></div></div>
        </div>
        <div class="subi-r">
          <span class="subi-pct" style="color:${s.color}">${Math.round(sharePct)}%</span>
          <span class="subi-amt">${fmt(subRem)} left</span>
        </div>
        <div class="subi-actions">
          <button class="sr-btn sub-edit-btn">Edit</button>
          <button class="sr-btn del sub-remove-btn">✕</button>
        </div>
      `;
      d.querySelector('.sub-edit-btn').addEventListener('click', e => { e.stopPropagation(); openSubEditModal(s, sub); });
      d.querySelector('.sub-remove-btn').addEventListener('click', e => {
        e.stopPropagation();
        if (!confirm(`Remove "${sub.name}"?`)) return;
        s.subs = s.subs.filter(x => x.id !== sub.id);
        save(); renderDash();
      });
      c.appendChild(d);
    } else {
      /* update in-place — animate sub bar */
      const sbf = d.querySelector('.sbf');
      const curPct = parseFloat(sbf?.style.getPropertyValue('--bar-to') || sbf?.style.width) || 0;
      if (sbf && Math.abs(curPct - barFill) > 0.5) {
        animateBar(sbf, curPct, barFill, s.color);
      }
      const pctEl = d.querySelector('.subi-pct');
      const amtEl = d.querySelector('.subi-amt');
      if (pctEl) { pctEl.textContent = Math.round(sharePct)+'%'; pctEl.style.color = s.color; }
      if (amtEl) amtEl.textContent = fmt(subRem) + ' left';
    }
  });

  /* rebuild bubbles (lightweight) */
  if (b) {
    b.innerHTML='';
    subs.forEach((sub,i) => {
      const sharePct = s.allocated > 0 ? Math.min(100,(sub.allocated/s.allocated)*100) : 0;
      const bb=document.createElement('div');
      bb.className='bub';
      bb.style.cssText=`background:${s.color};width:${Math.max(6,sharePct*.6)}px;opacity:${.45+i*.12}`;
      b.appendChild(bb);
    });
  }

  /* render transaction log (always refresh) */
  const logEl = $(`txnlog-${s.id}`);
  if (!logEl) return;
  logEl.innerHTML = '';
  const f    = fin();
  const txns = (f.txns||[]).filter(t => t.spId === s.id);
  if (!txns.length) return;

  const lbl = document.createElement('div');
  lbl.className = 'txn-section-lbl';
  lbl.textContent = 'Logs';
  logEl.appendChild(lbl);

  const list2 = document.createElement('div');
  list2.className = 'txn-list';
  [...txns].reverse().forEach(t => {
    const row = document.createElement('div');
    row.className = 'txn-row';
    row.innerHTML = `
      <div class="txn-left">
        <span class="txn-name">${t.spName}</span>
        <span class="txn-time">${t.date} · ${t.time}</span>
      </div>
      <span class="txn-amt" style="${t.sign===1?'color:#15803d':''}">${t.sign===1?'+':'–'}${fmt(t.amt)}</span>
    `;
    list2.appendChild(row);
  });
  logEl.appendChild(list2);
}

/* ══════════════════════════════════
   CALENDAR
══════════════════════════════════ */
function renderCalendar() {
  const MO=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const DW=['S','M','T','W','T','F','S'];
  $('cal-mo').textContent=`${MO[calMonth]} ${calYear}`;
  const grid=$('cal-grid');
  grid.innerHTML='';
  DW.forEach(d=>{ const h=document.createElement('div');h.className='cdow';h.textContent=d;grid.appendChild(h); });
  const first=new Date(calYear,calMonth,1).getDay();
  const days =new Date(calYear,calMonth+1,0).getDate();
  const f=fin();
  for(let i=0;i<first;i++){const e=document.createElement('div');e.className='cday mt';grid.appendChild(e);}
  for(let d=1;d<=days;d++){
    const k=`${calYear}-${pad(calMonth+1)}-${pad(d)}`;
    const cell=document.createElement('div');
    cell.className='cday';
    if(k===today) cell.classList.add('tod');
    if(k===selDate) cell.classList.add('sel');
    if(f.logs[k]) cell.classList.add('has');
    cell.textContent=d;
    cell.addEventListener('click',()=>{ selDate=selDate===k?null:k; renderCalendar(); renderGraph(); $('gr-lbl').textContent=selDate||'This month'; });
    grid.appendChild(cell);
  }
}
$('cal-prev').addEventListener('click',()=>{ calMonth--;if(calMonth<0){calMonth=11;calYear--;} renderCalendar();renderGraph(); });
$('cal-next').addEventListener('click',()=>{ calMonth++;if(calMonth>11){calMonth=0;calYear++;} renderCalendar();renderGraph(); });

/* ══════════════════════════════════
   GRAPH
══════════════════════════════════ */
function renderGraph() {
  const bars=$('gr-bars'); bars.innerHTML='';
  const f=fin();
  const col=f.spendings[0]?.color||'#3b82f6';
  if (selDate) {
    const total=f.logs[selDate]||0;
    const labels=['Morning','Noon','Evening','Night'];
    const vals=[total*.3,total*.25,total*.35,total*.1].map(v=>Math.round(v));
    const max=Math.max(...vals,1);
    vals.forEach((v,i)=>{
      const h=Math.round((v/max)*64);
      const c=document.createElement('div');c.className='gr-col';
      c.innerHTML=`<span class="gr-val">${v>0?v:''}</span><div class="gr-bar" style="height:${h}px;background:${col}20;border:1.5px solid ${col}"></div><span class="gr-wk">${labels[i]}</span>`;
      bars.appendChild(c);
    });
  } else {
    const weekly=[0,0,0,0];
    Object.entries(f.logs||{}).forEach(([k,v])=>{ const d=new Date(k); if(d.getFullYear()===calYear&&d.getMonth()===calMonth) weekly[Math.min(3,Math.floor((d.getDate()-1)/7))]+=v; });
    const max=Math.max(...weekly,1);
    ['Wk 1','Wk 2','Wk 3','Wk 4'].forEach((lbl,i)=>{
      const h=Math.round((weekly[i]/max)*64);
      const c=document.createElement('div');c.className='gr-col';
      c.innerHTML=`<span class="gr-val">${weekly[i]>0?fmt(weekly[i]).replace('R$ ',''):''}</span><div class="gr-bar" style="height:${h}px;background:${col}20;border:1.5px solid ${col}"></div><span class="gr-wk">${lbl}</span>`;
      bars.appendChild(c);
    });
  }
}

/* ══════════════════════════════════
   SMART LOG INPUT
   Formats:
     "-40 Uber"        → deduct 40 from Uber
     "+40 Uber"        → reimburse 40 to Uber
     "-40 Uber X rides"→ deduct from sub "X rides" under Uber
     "+40 Uber X rides"→ reimburse to sub "X rides" under Uber
══════════════════════════════════ */
async function parseLog(raw) {
  /* local regex — optional leading +/-, then amount, then name */
  const m = raw.trim().match(/^([+-])\s*(\d+(?:[.,]\d{1,2})?)\s+(.+)$/);
  if (m) return {
    sign: m[1] === '+' ? 1 : -1,
    amt:  parseFloat(m[2].replace(',','.')),
    full: m[3].trim()
  };
  /* legacy: no sign = deduct */
  const m2 = raw.trim().match(/^(\d+(?:[.,]\d{1,2})?)\s+(.+)$/);
  if (m2) return { sign: -1, amt: parseFloat(m2[1].replace(',','.')), full: m2[2].trim() };

  /* fallback to AI */
  const f = fin();
  const cats = f.spendings.map(s=>s.name).join(', ');
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({model:'claude-sonnet-4-20250514',max_tokens:80,messages:[{role:'user',content:`Finance parser. Return JSON only {"sign":-1,"amt":number,"full":"string"}. sign is -1 for expense, +1 for reimbursement.\nSpending categories: ${cats}\nInput: "${raw}"`}]})
    });
    const d = await res.json();
    return JSON.parse((d.content?.[0]?.text||'{}').match(/\{.*\}/s)?.[0]||'{}');
  } catch { return {}; }
}

function showFB(msg, ok) {
  const el=$('fb');
  el.textContent=msg; el.className=`fb ${ok?'ok':'err'}`;
  el.style.display='block';
  setTimeout(()=>el.style.display='none',3000);
}

async function logExpense() {
  const raw = $('log-in').value.trim(); if (!raw) return;
  const p   = await parseLog(raw);
  if (!p.amt || !p.full) { showFB('Could not parse. Try: -40 Uber or +40 Uber',false); return; }

  const f       = fin();
  const full    = p.full;
  const now     = new Date();
  const isReim  = p.sign === 1; /* true = adding money back */

  /* find parent spending — longest-prefix match first */
  let matched = null, subName = null;
  [...f.spendings].sort((a,b)=>b.name.length-a.name.length).forEach(s=>{
    if (!matched && full.toLowerCase().startsWith(s.name.toLowerCase())) {
      matched = s;
      const rest = full.slice(s.name.length).trim();
      subName = rest || null;
    }
  });
  if (!matched) {
    matched = f.spendings.find(s =>
      s.name.toLowerCase().includes(full.toLowerCase()) ||
      full.toLowerCase().includes(s.name.toLowerCase())
    );
  }
  if (!matched) { showFB(`No spending matching "${full}"`,false); return; }

  if (!f.txns) f.txns = [];

  let subNote  = '';
  let txnLabel = matched.name;

  if (isReim) {
    /* ── REIMBURSE ── add money back */
    if (subName) {
      const sub = (matched.subs||[]).find(x =>
        x.name.toLowerCase().includes(subName.toLowerCase()) ||
        subName.toLowerCase().includes(x.name.toLowerCase())
      );
      if (sub) {
        const reimbAmt = Math.min(p.amt, sub.spent||0);
        sub.spent = Math.max(0, (sub.spent||0) - reimbAmt);
        matched.spent = Math.max(0, (matched.spent||0) - reimbAmt);
        subNote  = ` (${sub.name})`;
        txnLabel = `${matched.name} › ${sub.name}`;
        /* restore other subs' spent proportionally */
        _restoreChildrenSpent(matched, reimbAmt);
      } else {
        const reimbAmt = Math.min(p.amt, matched.spent||0);
        matched.spent = Math.max(0, (matched.spent||0) - reimbAmt);
        _restoreChildrenSpent(matched, reimbAmt);
        subNote = ` (sub: ${subName} — reimbursed to parent)`;
      }
    } else {
      const reimbAmt = Math.min(p.amt, matched.spent||0);
      matched.spent = Math.max(0, (matched.spent||0) - reimbAmt);
      _restoreChildrenSpent(matched, reimbAmt);
    }

    f.txns.push({ id:uid(), spId:matched.id, spName:txnLabel, amt:p.amt, sign:1, time:`${pad(now.getHours())}:${pad(now.getMinutes())}`, date:dkey(now) });
    /* reimbursements reduce daily log (floor at 0) */
    f.logs[dkey(now)] = Math.max(0, (f.logs[dkey(now)]||0) - p.amt);

    save(); $('log-in').value='';
    showFB(`+${fmt(p.amt)} reimbursed → ${matched.name}${subNote}`, true);
    renderDash();

  } else {
    /* ── DEDUCT ── original subtract logic */
    if (subName) {
      const sub = (matched.subs||[]).find(x =>
        x.name.toLowerCase().includes(subName.toLowerCase()) ||
        subName.toLowerCase().includes(x.name.toLowerCase())
      );
      if (sub) {
        const childDeduct = Math.min(p.amt, sub.allocated - (sub.spent||0));
        sub.spent    = (sub.spent||0) + childDeduct;
        matched.spent = Math.min(matched.allocated, (matched.spent||0) + childDeduct);
        subNote  = ` (${sub.name})`;
        txnLabel = `${matched.name} › ${sub.name}`;
        /* proportional scale other subs */
        const parentRem    = matched.allocated - matched.spent;
        const oldParentRem = parentRem + childDeduct;
        if (oldParentRem > 0) {
          const ratio = parentRem / oldParentRem;
          (matched.subs||[]).forEach(other => {
            if (other.id !== sub.id) {
              other.allocated = Math.max(0, Math.round((other.allocated||0) * ratio * 100) / 100);
              other.spent     = Math.max(0, Math.min(other.allocated, Math.round((other.spent||0) * ratio * 100) / 100));
            }
          });
        }
      } else {
        matched.spent = Math.min(matched.allocated, (matched.spent||0) + p.amt);
        subNote = ` (sub: ${subName} — logged to parent)`;
        _scaleChildren(matched, p.amt);
      }
    } else {
      matched.spent = Math.min(matched.allocated, (matched.spent||0) + p.amt);
      _scaleChildren(matched, p.amt);
    }

    f.txns.push({ id:uid(), spId:matched.id, spName:txnLabel, amt:p.amt, sign:-1, time:`${pad(now.getHours())}:${pad(now.getMinutes())}`, date:dkey(now) });
    f.logs[dkey(now)] = (f.logs[dkey(now)]||0) + p.amt;

    save(); $('log-in').value='';
    showFB(`–${fmt(p.amt)} → ${matched.name}${subNote}`, true);
    renderDash();
  }
}

/* proportionally shrink each child's allocated + spent when parent is directly deducted */
function _scaleChildren(parent, deducted) {
  if (!(parent.subs||[]).length) return;
  const parentRemAfter  = Math.max(0, parent.allocated - parent.spent);
  const parentRemBefore = parentRemAfter + deducted;
  if (parentRemBefore <= 0) return;
  const ratio = parentRemAfter / parentRemBefore;
  parent.subs.forEach(sub => {
    sub.allocated = Math.max(0, Math.round((sub.allocated||0) * ratio * 100) / 100);
    sub.spent     = Math.max(0, Math.min(sub.allocated, Math.round((sub.spent||0) * ratio * 100) / 100));
  });
}

/* proportionally restore each child's spent when parent is reimbursed via log input.
   allocated is never touched — only spent is reduced. */
function _restoreChildrenSpent(parent, reimbursed) {
  if (!(parent.subs||[]).length) return;
  const oldSpent = parent.spent + reimbursed; /* spent before the reimbursement */
  if (oldSpent <= 0) return;
  const ratio = parent.spent / oldSpent; /* e.g. 0.7 if 30% was returned */
  parent.subs.forEach(sub => {
    sub.spent = Math.max(0, Math.round((sub.spent||0) * ratio * 100) / 100);
  });
}

$('btn-log').addEventListener('click', logExpense);
$('log-in').addEventListener('keydown', e=>{ if(e.key==='Enter') logExpense(); });

/* ══════════════════════════════════
   SPENDING MODAL
══════════════════════════════════ */
function buildColors() {
  const row=$('m-colors'); row.innerHTML='';
  COLORS.forEach(c=>{
    const s=document.createElement('div');
    s.className='cs'+(c===pickedColor?' on':'');
    s.style.background=c; s.dataset.c=c;
    s.addEventListener('click',()=>{
      pickedColor=c;
      row.querySelectorAll('.cs').forEach(x=>x.classList.toggle('on',x.dataset.c===c));
      $('m-sp-create').style.background=c;
      updateMDot();
    });
    row.appendChild(s);
  });
}

function updateMDot() {
  const excl = editId ? (fin().spendings.find(x=>x.id===editId)?.allocated||0) : 0;
  const al   = talloc()-excl;
  const pct  = fin().budget>0 ? Math.round((al/fin().budget)*100) : 0;
  $('m-dpct').textContent = pct+'%';
  $('m-rem').textContent  = fmt(budrem(excl));
  drawDonut($('modal-arcs'), fin().spendings.filter(s=>s.allocated>0&&s.id!==editId).map(s=>({color:s.color,value:s.allocated})), 23, 29, 29, 8);
}

function openSpModal(id=null) {
  editId=id;
  const s=id?fin().spendings.find(x=>x.id===id):null;
  $('m-sp-title').textContent = s?'Edit Spending':'New Spending';
  $('m-name').value      = s?.name||'';
  $('m-alloc').value     = s?.allocated||'';
  $('m-pri').value       = s?.priority||'';
  $('m-reimburse').value = '';

  /* show current balance info when editing */
  const infoRow = $('m-sp-balance-row');
  if (s) {
    const rem = Math.max(0, (s.allocated||0) - (s.spent||0));
    infoRow.style.display = 'flex';
    $('m-sp-bal-alloc').textContent  = fmt(s.allocated||0);
    $('m-sp-bal-spent').textContent  = fmt(s.spent||0);
    $('m-sp-bal-remain').textContent = fmt(rem);
  } else {
    infoRow.style.display = 'none';
  }

  /* show reimburse only when editing a spending that has been spent */
  $('m-reimburse-row').style.display = (s && (s.spent||0) > 0) ? 'flex' : 'none';

  pickedColor = s?.color||COLORS[fin().spendings.length%COLORS.length];
  buildColors();
  $('m-sp-create').style.background=pickedColor;
  $('m-sp-create').textContent = s ? 'Save' : 'Create';
  updateMDot();
  $('m-sp').classList.remove('hide');
  $('m-name').focus();
}

$('m-alloc').addEventListener('input', updateMDot);
$('btn-add-sp').addEventListener('click', ()=>openSpModal());
$('m-sp-close').addEventListener('click',  ()=>$('m-sp').classList.add('hide'));
$('m-sp-cancel').addEventListener('click', ()=>$('m-sp').classList.add('hide'));

$('m-sp-create').addEventListener('click', ()=>{
  const name     = $('m-name').value.trim();
  const newAlloc = parseFloat($('m-alloc').value)||0;
  const pri      = parseInt($('m-pri').value)||99;
  const reimb    = parseFloat($('m-reimburse').value)||0;
  if (!name) { alert('Enter a name.'); return; }
  const f = fin();

  if (editId) {
    const s = f.spendings.find(x=>x.id===editId);
    if (s) {
      const oldAlloc = s.allocated;

      /* ── proportional scaling when allocation changes ──
         ratio = new/old → applied to every child's allocated AND spent */
      if (oldAlloc > 0 && newAlloc !== oldAlloc) {
        const ratio = newAlloc / oldAlloc;
        (s.subs||[]).forEach(sub => {
          sub.allocated = Math.max(0, Math.round((sub.allocated||0) * ratio * 100) / 100);
          sub.spent     = Math.max(0, Math.min(sub.allocated, Math.round((sub.spent||0) * ratio * 100) / 100));
        });
        s.spent = Math.max(0, Math.min(newAlloc, Math.round((s.spent||0) * ratio * 100) / 100));
      }

      /* ── reimburse ──
         Reduces parent spent by reimb amount.
         Children's SPENT scales by the same ratio — their ALLOCATED is untouched.
         Guard: if oldSpent is 0 there's nothing to reimburse. */
      if (reimb > 0 && (s.spent||0) > 0) {
        const oldSpent   = s.spent;
        const newSpent   = Math.max(0, oldSpent - reimb);
        const reimbRatio = oldSpent > 0 ? newSpent / oldSpent : 1;
        (s.subs||[]).forEach(sub => {
          /* only scale spent — allocated stays as the original plan */
          sub.spent = Math.max(0, Math.round((sub.spent||0) * reimbRatio * 100) / 100);
        });
        s.spent = newSpent;
      }

      s.name      = name;
      s.allocated = newAlloc;
      s.color     = pickedColor;
      s.priority  = pri;
    }
  } else {
    f.spendings.push({id:uid(), name, color:pickedColor, priority:pri, allocated:newAlloc, spent:0, open:false, subs:[]});
  }
  save(); $('m-sp').classList.add('hide'); renderDash();
});

/* ══════════════════════════════════
   SUB MODAL
   Shows parent spending budget + how
   much is already in subs (informational)
   Creating a sub does NOT subtract from parent spent
   It is purely an allocation block
══════════════════════════════════ */
function openSubModal(s) {
  const inSubs = (s.subs||[]).reduce((a,x)=>a+(x.allocated||0),0);
  $('m-sub-title').textContent = `Add to ${s.name}`;
  $('m-sub-budget').textContent = fmt(s.allocated);
  $('m-sub-used').textContent   = fmt(inSubs);
  $('ms-name').value=''; $('ms-amt').value='';
  $('m-sub').classList.remove('hide');
  $('ms-name').focus();
}

/* sub edit — reuse the same modal, pre-fill with existing values */
let editSubId = null, editSubParentId = null;

function openSubEditModal(parentS, sub) {
  editSubId       = sub.id;
  editSubParentId = parentS.id;
  const inSubs = (parentS.subs||[]).filter(x=>x.id!==sub.id).reduce((a,x)=>a+(x.allocated||0),0);
  $('m-sub-title').textContent    = `Edit: ${sub.name}`;
  $('m-sub-budget').textContent   = fmt(parentS.allocated);
  $('m-sub-used').textContent     = fmt(inSubs);
  $('ms-name').value  = sub.name;
  $('ms-amt').value   = sub.allocated;
  $('m-sub').classList.remove('hide');
  $('ms-name').focus();
}

$('m-sub-close').addEventListener('click',  ()=>{ $('m-sub').classList.add('hide'); editSubId=null; editSubParentId=null; });
$('m-sub-cancel').addEventListener('click', ()=>{ $('m-sub').classList.add('hide'); editSubId=null; editSubParentId=null; });

$('m-sub-create').addEventListener('click', ()=>{
  const name  = $('ms-name').value.trim();
  const alloc = parseFloat($('ms-amt').value)||0;
  if (!name) { alert('Enter a name.'); return; }
  const f = fin();

  if (editSubId) {
    /* editing an existing sub */
    const parentS = f.spendings.find(x => x.id === editSubParentId);
    if (parentS) {
      const sub = (parentS.subs||[]).find(x => x.id === editSubId);
      if (sub) { sub.name = name; sub.allocated = alloc; }
    }
    editSubId = null; editSubParentId = null;
  } else {
    /* creating a new sub */
    const s = f.spendings.find(x => x.id === subForId);
    if (s) {
      s.subs = s.subs||[];
      s.subs.push({ id:uid(), name, allocated:alloc, spent:0 });
    }
  }
  save(); $('m-sub').classList.add('hide'); renderDash();
});

[$('m-sp'),$('m-sub')].forEach(m=>m.addEventListener('click',e=>{ if(e.target===m) m.classList.add('hide'); }));

/* ══════════════════════════════════
   AI OVERVIEW — always runs, no goal required
══════════════════════════════════ */
async function fetchAI() {
  const f     = fin();
  const spent = tspent();
  const al    = talloc();
  const rem   = Math.max(0, al - spent);
  const pct   = f.budget > 0 ? ((spent/f.budget)*100).toFixed(1) : 0;
  const top   = [...f.spendings].sort((a,b)=>b.spent-a.spent)[0];
  const goalLine = f.goal ? `User goal: "${f.goal}".` : 'No goal set — give general budgeting advice.';
  const prompt = `You are a concise personal finance assistant. Reply in exactly 2 sentences, friendly and direct.
Finance: "${f.name}". Budget: R$${f.budget}. Allocated: R$${al}. Spent: R$${spent} (${pct}%). Remaining: R$${rem}.
${top ? `Biggest expense so far: ${top.name} at R$${top.spent}.` : 'No expenses logged yet.'}
${goalLine} Assess how they are doing.`;
  $('ai-body').innerHTML = '<div class="ai-dots"><span></span><span></span><span></span></div>';
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model:'claude-sonnet-4-20250514', max_tokens:200, messages:[{ role:'user', content:prompt }] })
    });
    const d = await res.json();
    $('ai-body').textContent = d.content?.[0]?.text || 'Could not load overview.';
  } catch {
    $('ai-body').textContent = 'AI overview unavailable — check your connection.';
  }
}
