/* ═══════════════════════════════════════════════════════════════
   ROYAL SOLITAIRE — game.js
   Full Klondike rules + Premium features:
   - Undo/Redo · Timer · Moves · Score · Hint System
   - Save & Resume · Win Stats · Confetti
   - Move History Sidebar · Achievements · Auto-Complete
   - Motivational Messages · Polished Drag & Drop
═══════════════════════════════════════════════════════════════ */

'use strict';

// ── CONSTANTS ────────────────────────────────────────────────
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const isRed = s => s === 1 || s === 2;
const clone = o => JSON.parse(JSON.stringify(o));

// ── STATE ────────────────────────────────────────────────────
let stock = [], waste = [], foundations = [[], [], [], []], tableau = [[], [], [], [], [], [], []];
let moves = 0, score = 0, secs = 0, tid = null, sel = null, drag = null;
let drawMode = 1;
let undoStack = [], redoStack = [];
let moveHistory = [];
let lifeStats = { played: 0, won: 0, bestScore: null, bestTime: null, streak: 0 };
let achievements = {};
let settings = { draw: 1, auto: false, sound: true };

// Motivational messages
const MOTIV_MSGS = [
  'A Noble Move',
  'Excellent Strategy',
  'The Crown Approves',
  'Fortune Favors You',
  'Masterful Play',
  'Brilliant Tactics',
  'Regal Decision',
  'Splendid Choice'
];

// Achievement definitions
const ACHIEVEMENTS = [
  { id: 'first_win', icon: '🏆', name: 'First Victory', check: () => lifeStats.won >= 1 },
  { id: 'perfect_game', icon: '💎', name: 'Flawless Strategy', check: () => false }, // tracked in-game
  { id: 'speed_demon', icon: '⚡', name: 'Speed Demon', check: () => false }, // tracked on win
  { id: 'five_wins', icon: '🎖', name: 'Noble Champion', check: () => lifeStats.won >= 5 },
  { id: 'high_score', icon: '⭐', name: 'Royal Fortune', check: () => lifeStats.bestScore >= 1000 },
  { id: 'streak_3', icon: '🔥', name: 'Winning Streak', check: () => lifeStats.streak >= 3 }
];

let usedUndo = false; // track for perfect game achievement

// ── LIFE STATS ───────────────────────────────────────────────
function loadLS() {
  try {
    const d = JSON.parse(localStorage.getItem('sol_stats') || '{}');
    if (d.played) lifeStats = d;
  } catch (e) {}
}
function saveLS() {
  try {
    localStorage.setItem('sol_stats', JSON.stringify(lifeStats));
  } catch (e) {}
}

// ── SETTINGS ─────────────────────────────────────────────────
function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem('sol_settings') || '{}');
    settings = { ...settings, ...saved };
    drawMode = settings.draw;
  } catch (e) {}
}

// ── ACHIEVEMENTS ─────────────────────────────────────────────
function loadAch() {
  try {
    achievements = JSON.parse(localStorage.getItem('sol_ach') || '{}');
  } catch (e) {}
}
function saveAch() {
  try {
    localStorage.setItem('sol_ach', JSON.stringify(achievements));
  } catch (e) {}
}
function unlockAch(id) {
  if (achievements[id]) return;
  achievements[id] = true;
  saveAch();
  const ach = ACHIEVEMENTS.find(a => a.id === id);
  if (ach) showAchPopup(ach);
}
function showAchPopup(ach) {
  const popup = document.getElementById('ach-popup');
  document.getElementById('ach-pop-name').textContent = ach.name;
  popup.classList.add('show');
  setTimeout(() => popup.classList.remove('show'), 3500);
}

// ── SAVE / RESUME ────────────────────────────────────────────
function saveGame() {
  try {
    localStorage.setItem('sol_save', JSON.stringify({
      stock, waste, foundations, tableau, moves, score, secs, drawMode, moveHistory
    }));
  } catch (e) {}
}
function loadSave() {
  try {
    const d = JSON.parse(localStorage.getItem('sol_save') || 'null');
    if (!d) return false;
    stock = d.stock; waste = d.waste; foundations = d.foundations; tableau = d.tableau;
    moves = d.moves; score = d.score; secs = d.secs;
    drawMode = d.drawMode || 1;
    moveHistory = d.moveHistory || [];
    return true;
  } catch (e) { return false; }
}

// ── DECK ─────────────────────────────────────────────────────
function mkDeck() {
  const d = [];
  for (let s = 0; s < 4; s++)
    for (let r = 0; r < 13; r++)
      d.push({ s, r, up: false });
  return d;
}
function shuffle(d) {
  for (let i = d.length - 1; i > 0; i--) {
    const j = 0 | Math.random() * (i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

// ── SNAPSHOT (Undo/Redo) ─────────────────────────────────────
function snapshot() {
  return clone({ stock, waste, foundations, tableau, moves, score, moveHistory });
}
function pushUndo() {
  undoStack.push(snapshot());
  if (undoStack.length > 60) undoStack.shift();
  redoStack = [];
  updUndoBtns();
}
function restore(s) {
  stock = s.stock; waste = s.waste; foundations = s.foundations; tableau = s.tableau;
  moves = s.moves; score = s.score; moveHistory = s.moveHistory || [];
  updStats(); renderHistory(); renderAll();
}
function undo() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  restore(undoStack.pop());
  updUndoBtns();
  toast('Undo ↩');
  usedUndo = true;
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  restore(redoStack.pop());
  updUndoBtns();
  toast('Redo ↪');
}
function updUndoBtns() {
  document.getElementById('btn-undo').disabled = !undoStack.length;
  document.getElementById('btn-redo').disabled = !redoStack.length;
}

// ── NEW GAME ─────────────────────────────────────────────────
function newGame() {
  clearInterval(tid);
  secs = 0; moves = 0; score = 0; sel = null; drag = null;
  undoStack = []; redoStack = []; moveHistory = [];
  usedUndo = false;
  document.getElementById('win-overlay').classList.remove('show');
  updUndoBtns(); updStats(); renderHistory();

  const deck = shuffle(mkDeck());
  tableau = [[], [], [], [], [], [], []];
  foundations = [[], [], [], []];
  waste = [];

  for (let c = 0; c < 7; c++)
    for (let r = 0; r <= c; r++) {
      const card = deck.pop();
      card.up = (r === c);
      tableau[c].push(card);
    }

  stock = deck.map(c => { c.up = false; return c; });

  lifeStats.played++;
  saveLS();
  renderAll(true);
  startTimer();
  saveGame();
  localStorage.removeItem('sol_save');
  toast('May Fortune Favor You, Your Majesty', 2200);
}

// ── TIMER ────────────────────────────────────────────────────
function startTimer() {
  clearInterval(tid);
  tid = setInterval(() => {
    secs++;
    const m = 0 | secs / 60, s = secs % 60;
    document.getElementById('el-time').textContent = `${m}:${s.toString().padStart(2, '0')}`;
    if (secs % 15 === 0) saveGame();
  }, 1000);
}

// ── STATS ────────────────────────────────────────────────────
function updStats() {
  document.getElementById('el-moves').textContent = moves;
  document.getElementById('el-score').textContent = Math.max(0, score);
}
function addScore(n) { score = Math.max(0, score + n); updStats(); }
function addMove() { moves++; updStats(); }

// ── MOTIVATIONAL MESSAGE ─────────────────────────────────────
function showMotiv() {
  const msg = MOTIV_MSGS[0 | Math.random() * MOTIV_MSGS.length];
  const banner = document.getElementById('motiv-banner');
  banner.textContent = msg;
  banner.classList.add('show');
  setTimeout(() => banner.classList.remove('show'), 1800);
}

// ── MOVE HISTORY ─────────────────────────────────────────────
function addHistory(desc) {
  moveHistory.push({ n: moves, desc });
  if (moveHistory.length > 100) moveHistory.shift();
  renderHistory();
}
function renderHistory() {
  const list = document.getElementById('history-list');
  list.innerHTML = '';
  [...moveHistory].reverse().forEach(h => {
    const div = document.createElement('div');
    div.className = 'hist-item';
    div.innerHTML = `<span class="hi-num">#${h.n}</span><span>${h.desc}</span>`;
    list.appendChild(div);
  });
}
function toggleHistory() {
  document.getElementById('history-sidebar').classList.toggle('open');
}

// ── TOAST ────────────────────────────────────────────────────
function toast(msg, duration = 1800) {
  const c = document.getElementById('toast');
  const el = document.createElement('div');
  el.className = 'toast-msg';
  el.textContent = msg;
  c.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, duration);
}

// ── RENDER ───────────────────────────────────────────────────
function mkCardEl(card, z) {
  const d = document.createElement('div');
  d.className = 'card ' + (card.up ? 'face-up' : 'face-down');
  if (card.up) {
    d.classList.add(isRed(card.s) ? 'red' : 'black');
    const lbl = RANKS[card.r] + SUITS[card.s];
    d.innerHTML = `<div class="cc tl">${lbl}</div><div class="cs">${SUITS[card.s]}</div><div class="cc br">${lbl}</div>`;
  }
  d.style.zIndex = z;
  return d;
}

function renderAll(deal = false) {
  renderStock(); renderWaste(); renderFoundations(); renderTableau(deal);
  checkAutoComplete();
}

function renderStock() {
  const slot = document.getElementById('stock-slot');
  slot.innerHTML = '';
  const d = document.createElement('div');
  d.className = 'card face-down can-move';
  d.style.position = 'absolute';
  if (!stock.length) {
    d.innerHTML = '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:rgba(212,175,55,0.3);font-size:22px">↺</div>';
  } else if (stock.length > 2) {
    d.style.boxShadow = '3px 3px 0 rgba(212,175,55,0.08), 6px 6px 0 rgba(212,175,55,0.04)';
  }
  d.onclick = drawStock;
  slot.appendChild(d);
}

function renderWaste() {
  const slot = document.getElementById('waste-slot');
  slot.innerHTML = '';
  if (!waste.length) return;
  const show = drawMode === 3 ? Math.min(3, waste.length) : 1;
  for (let i = show - 1; i >= 0; i--) {
    const card = waste[waste.length - 1 - i];
    const d = mkCardEl(card, 10 - i);
    d.style.position = 'absolute';
    d.classList.add('wc' + i);
    if (i === 0) {
      d.classList.add('can-move');
      d.onclick = () => onWasteClick(card);
      makeDraggable(d, 'waste', null, waste.length - 1, [card]);
    }
    slot.appendChild(d);
  }
}

function renderFoundations() {
  for (let f = 0; f < 4; f++) {
    const slot = document.getElementById('f' + f);
    slot.innerHTML = '';
    const pile = foundations[f];
    if (!pile.length) {
      slot.innerHTML = `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:rgba(212,175,55,0.15);font-size:22px">${SUITS[f]}</div>`;
    } else {
      const card = pile[pile.length - 1];
      const d = mkCardEl(card, 5);
      d.style.position = 'absolute';
      slot.appendChild(d);
    }
    slot.onclick = e => { if (!e.target.classList.contains('card')) onFoundationDrop(f); };
    addDZ(slot, () => onFoundationDrop(f));
  }
}

function renderTableau(deal = false) {
  const ov = getOv();
  const ch = getCh();
  for (let col = 0; col < 7; col++) {
    const colEl = document.getElementById('t' + col);
    colEl.innerHTML = '';
    const pile = tableau[col];
    colEl.style.height = (pile.length === 0 ? ch : (pile.length - 1) * ov + ch) + 'px';

    pile.forEach((card, i) => {
      const d = mkCardEl(card, 10 + i);
      d.style.top = (i * ov) + 'px';
      if (deal) {
        d.style.opacity = '0';
        setTimeout(() => { d.classList.add('dealing'); d.style.opacity = ''; }, (col * 7 + i) * 38);
      }
      if (card.up) {
        d.classList.add('can-move');
        d.onclick = () => onTabClick(col, i);
        makeDraggable(d, 'tableau', col, i, pile.slice(i));
      }
      colEl.appendChild(d);
    });

    colEl.onclick = e => { if (!e.target.classList.contains('card')) onTabColClick(col); };
    addDZ(colEl, () => onTabColDrop(col));
  }
}

function addDZ(el, fn) {
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('drop-ok'); });
  el.addEventListener('dragleave', () => el.classList.remove('drop-ok'));
  el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('drop-ok'); fn(); });
}

function getOv() { return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--ov')) || 26; }
function getCh() { return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--ch')) || 118; }

// ── DRAG ─────────────────────────────────────────────────────
function makeDraggable(el, from, col, idx, cards) {
  el.setAttribute('draggable', 'true');
  el.addEventListener('dragstart', e => {
    drag = { from, col, idx, cards };
    setTimeout(() => el.classList.add('dragging'), 0);
    e.dataTransfer.effectAllowed = 'move';
  });
  el.addEventListener('dragend', () => el.classList.remove('dragging'));
}

// ── RULES ────────────────────────────────────────────────────
function canTabDrop(card, col) {
  const p = tableau[col];
  if (!p.length) return card.r === 12; // King on empty
  const top = p[p.length - 1];
  if (!top.up) return false;
  return isRed(card.s) !== isRed(top.s) && card.r === top.r - 1;
}

function canFoundDrop(card, f) {
  const p = foundations[f];
  if (!p.length) return card.r === 0; // Ace to start
  const top = p[p.length - 1];
  return top.s === card.s && card.r === top.r + 1;
}

function bestFoundation(card) {
  for (let f = 0; f < 4; f++) if (canFoundDrop(card, f)) return f;
  return -1;
}

// ── REMOVE SOURCE ────────────────────────────────────────────
function removeSrc(src) {
  if (src.from === 'tableau') {
    tableau[src.col].splice(src.idx, src.cards.length);
    flipTop(src.col);
  } else if (src.from === 'waste') {
    waste.pop();
  }
}

function flipTop(col) {
  const p = tableau[col];
  if (p.length && !p[p.length - 1].up) {
    p[p.length - 1].up = true;
    addScore(5);
    const colEl = document.getElementById('t' + col);
    const cards = colEl.querySelectorAll('.card');
    if (cards.length) cards[cards.length - 1].classList.add('flipping');
  }
}

// ── DRAW STOCK ───────────────────────────────────────────────
function drawStock() {
  clearSel();
  pushUndo();
  if (!stock.length) {
    if (!waste.length) { undoStack.pop(); updUndoBtns(); return; }
    stock = [...waste].reverse().map(c => { c.up = false; return c; });
    waste = [];
    addScore(-100);
    toast('Stock Recycled (−100)');
  } else {
    const n = drawMode === 3 ? Math.min(3, stock.length) : 1;
    for (let i = 0; i < n; i++) { const c = stock.pop(); c.up = true; waste.push(c); }
  }
  addMove();
  addHistory(`Drew ${drawMode === 3 ? 'three' : 'one'} from stock`);
  renderStock(); renderWaste();
  saveGame();
}

// ── SELECTION ────────────────────────────────────────────────
function clearSel() {
  sel = null;
  document.querySelectorAll('.card.selected').forEach(e => e.classList.remove('selected'));
}

function onWasteClick(card) {
  if (sel) { clearSel(); return; }
  sel = { from: 'waste', col: null, idx: waste.length - 1, cards: [card] };
  document.getElementById('waste-slot').querySelector('.wc0')?.classList.add('selected');
}

function onTabClick(col, idx) {
  const card = tableau[col][idx];
  if (!card.up) return;
  if (sel) {
    const bottom = sel.cards[0];
    if (canTabDrop(bottom, col)) {
      pushUndo();
      const srcCol = sel.col;
      removeSrc(sel);
      sel.cards.forEach(c => tableau[col].push(c));
      addMove(); addScore(5);
      addHistory(`${RANKS[bottom.r]}<span class="hi-suit ${isRed(bottom.s) ? 'red' : ''}">${SUITS[bottom.s]}</span> → Column ${col + 1}`);
      showMotiv();
      sel = null; renderAll(); checkWin(); saveGame();
    } else {
      // Invalid move shake
      const colEl = document.getElementById('t' + col);
      colEl.classList.add('shake');
      colEl.addEventListener('animationend', () => colEl.classList.remove('shake'), { once: true });
      clearSel(); doSelectTab(col, idx);
    }
    return;
  }
  doSelectTab(col, idx);
}

function doSelectTab(col, idx) {
  const cards = tableau[col].slice(idx);
  sel = { from: 'tableau', col, idx, cards };
  const colEl = document.getElementById('t' + col);
  const els = colEl.querySelectorAll('.card');
  for (let i = idx; i < els.length; i++) els[i].classList.add('selected');
}

function onTabColClick(col) { if (sel) onTabColDrop(col); }

function onTabColDrop(col) {
  const src = drag || sel;
  if (!src) return;
  const bottom = src.cards[0];
  if (!canTabDrop(bottom, col)) return;
  pushUndo();
  removeSrc(src);
  src.cards.forEach(c => tableau[col].push(c));
  addMove(); addScore(5);
  addHistory(`${RANKS[bottom.r]}<span class="hi-suit ${isRed(bottom.s) ? 'red' : ''}">${SUITS[bottom.s]}</span> → Column ${col + 1}`);
  showMotiv();
  drag = null; sel = null;
  renderAll(); checkWin(); saveGame();
}

function onFoundationDrop(f) {
  const src = drag || sel;
  if (!src || src.cards.length !== 1) return;
  const card = src.cards[0];
  if (!canFoundDrop(card, f)) return;
  pushUndo();
  removeSrc(src);
  foundations[f].push(card);
  addMove(); addScore(15);
  addHistory(`${RANKS[card.r]}<span class="hi-suit ${isRed(card.s) ? 'red' : ''}">${SUITS[card.s]}</span> → Foundation`);
  showMotiv();
  drag = null; sel = null;
  renderAll(); checkWin(); saveGame();
}

// ── DOUBLE-CLICK (auto to foundation) ───────────────────────
document.addEventListener('dblclick', e => {
  const cardEl = e.target.closest('.card.face-up');
  if (!cardEl) return;

  const wasteSlot = document.getElementById('waste-slot');
  if (wasteSlot.contains(cardEl) && waste.length) {
    const card = waste[waste.length - 1];
    const f = bestFoundation(card);
    if (f >= 0) {
      pushUndo(); waste.pop(); foundations[f].push(card);
      addMove(); addScore(15);
      addHistory(`${RANKS[card.r]}<span class="hi-suit ${isRed(card.s) ? 'red' : ''}">${SUITS[card.s]}</span> → Foundation`);
      clearSel(); drag = null; renderAll(); checkWin(); saveGame();
    }
    return;
  }
  for (let col = 0; col < 7; col++) {
    const colEl = document.getElementById('t' + col);
    if (!colEl.contains(cardEl)) continue;
    const els = [...colEl.querySelectorAll('.card')];
    const i = els.indexOf(cardEl);
    if (i < 0 || i !== tableau[col].length - 1) break;
    const card = tableau[col][i];
    const f = bestFoundation(card);
    if (f >= 0) {
      pushUndo(); tableau[col].splice(i, 1); flipTop(col);
      foundations[f].push(card);
      addMove(); addScore(15);
      addHistory(`${RANKS[card.r]}<span class="hi-suit ${isRed(card.s) ? 'red' : ''}">${SUITS[card.s]}</span> → Foundation`);
      clearSel(); drag = null; renderAll(); checkWin(); saveGame();
    }
    break;
  }
});

document.addEventListener('click', e => {
  if (!e.target.closest('.card') && !e.target.closest('.slot') && !e.target.closest('.tab-col')) clearSel();
});

// Foundation drag zones
for (let f = 0; f < 4; f++) {
  const slot = document.getElementById('f' + f);
  const ff = f;
  slot.addEventListener('dragover', e => e.preventDefault());
  slot.addEventListener('drop', e => { e.preventDefault(); onFoundationDrop(ff); });
}

// ── HINT ─────────────────────────────────────────────────────
function hint() {
  clearSel();
  // 1. Waste → foundation
  if (waste.length) {
    const card = waste[waste.length - 1];
    const f = bestFoundation(card);
    if (f >= 0) {
      pulseHint(document.getElementById('waste-slot').querySelector('.wc0'));
      toast(`Hint: ${RANKS[card.r]}${SUITS[card.s]} → Foundation`);
      return;
    }
  }
  // 2. Tableau top → foundation
  for (let c = 0; c < 7; c++) {
    const p = tableau[c];
    if (!p.length) continue;
    const card = p[p.length - 1];
    if (!card.up) continue;
    const f = bestFoundation(card);
    if (f >= 0) {
      const els = document.getElementById('t' + c).querySelectorAll('.card');
      pulseHint(els[els.length - 1]);
      toast(`Hint: ${RANKS[card.r]}${SUITS[card.s]} → Foundation`);
      return;
    }
  }
  // 3. Waste → tableau
  if (waste.length) {
    const card = waste[waste.length - 1];
    for (let c = 0; c < 7; c++) {
      if (canTabDrop(card, c)) {
        pulseHint(document.getElementById('waste-slot').querySelector('.wc0'));
        toast(`Hint: ${RANKS[card.r]}${SUITS[card.s]} → Column ${c + 1}`);
        return;
      }
    }
  }
  // 4. Tableau → tableau
  for (let from = 0; from < 7; from++) {
    const p = tableau[from];
    for (let idx = 0; idx < p.length; idx++) {
      if (!p[idx].up) continue;
      const card = p[idx];
      for (let to = 0; to < 7; to++) {
        if (to === from) continue;
        if (canTabDrop(card, to)) {
          const els = document.getElementById('t' + from).querySelectorAll('.card');
          pulseHint(els[idx]);
          toast(`Hint: ${RANKS[card.r]}${SUITS[card.s]} → Column ${to + 1}`);
          return;
        }
      }
    }
  }
  toast('No obvious move — try drawing from stock');
}

function pulseHint(el) {
  if (!el) return;
  el.classList.remove('hint-glow');
  void el.offsetWidth;
  el.classList.add('hint-glow');
  el.addEventListener('animationend', () => el.classList.remove('hint-glow'), { once: true });
}

// ── AUTO-COMPLETE ────────────────────────────────────────────
function checkAutoComplete() {
  // Check if all tableau cards are face-up
  let allUp = true;
  for (let c = 0; c < 7; c++) {
    if (tableau[c].some(card => !card.up)) {
      allUp = false;
      break;
    }
  }
  const btn = document.getElementById('auto-complete-btn');
  if (allUp && stock.length === 0 && waste.length === 0) {
    btn.classList.add('show');
  } else {
    btn.classList.remove('show');
  }
}

function autoComplete() {
  let moved = true;
  while (moved) {
    moved = false;
    // Try to move any top tableau card to foundation
    for (let c = 0; c < 7; c++) {
      const p = tableau[c];
      if (!p.length) continue;
      const card = p[p.length - 1];
      const f = bestFoundation(card);
      if (f >= 0) {
        tableau[c].splice(p.length - 1, 1);
        flipTop(c);
        foundations[f].push(card);
        addMove(); addScore(15);
        moved = true;
        break;
      }
    }
  }
  renderAll();
  checkWin();
  saveGame();
  toast('Auto-Complete Activated ⚡');
}

// ── WIN ──────────────────────────────────────────────────────
function checkWin() {
  if (!foundations.every(f => f.length === 13)) return;
  clearInterval(tid);
  addScore(500 + Math.max(0, 700 - secs));

  // Update streak
  lifeStats.won++;
  lifeStats.streak = (lifeStats.streak || 0) + 1;
  if (!lifeStats.bestScore || score > lifeStats.bestScore) lifeStats.bestScore = score;
  if (!lifeStats.bestTime || secs < lifeStats.bestTime) lifeStats.bestTime = secs;
  saveLS();
  localStorage.removeItem('sol_save');

  // Check achievements
  unlockAch('first_win');
  if (!usedUndo) unlockAch('perfect_game');
  if (secs < 180) unlockAch('speed_demon');
  if (lifeStats.won >= 5) unlockAch('five_wins');
  if (lifeStats.bestScore >= 1000) unlockAch('high_score');
  if (lifeStats.streak >= 3) unlockAch('streak_3');

  // Display win overlay
  const m = 0 | secs / 60, s = secs % 60;
  document.getElementById('ws-time').textContent = `${m}:${s.toString().padStart(2, '0')}`;
  document.getElementById('ws-moves').textContent = moves;
  document.getElementById('ws-score').textContent = Math.max(0, score);

  const bt = lifeStats.bestTime;
  document.getElementById('win-life').innerHTML =
    `All-Time — <b>${lifeStats.played}</b> played · <b>${lifeStats.won}</b> won · Best: <b>${lifeStats.bestScore || '—'}</b> pts in <b>${bt ? `${0 | bt / 60}:${(bt % 60).toString().padStart(2, '0')}` : '—'}</b>`;

  setTimeout(() => {
    document.getElementById('win-overlay').classList.add('show');
    document.querySelectorAll('.card.face-up').forEach((el, i) =>
      setTimeout(() => el.classList.add('win-fly'), i * 22));
    launchConfetti();
    launchSparkles();
  }, 300);
}

// ── CONFETTI & SPARKLES ──────────────────────────────────────
const CONF_COLS = ['#D4AF37', '#f0d060', '#5B1020', '#0B5D3B', '#FFFDF7', '#ff8a65', '#81c784'];
function launchConfetti() {
  for (let i = 0; i < 140; i++) {
    setTimeout(() => {
      const el = document.createElement('div');
      el.className = 'confetti-piece';
      const sz = (Math.random() * 9 + 5) + 'px';
      el.style.cssText = `
        left:${Math.random() * 100}vw;
        width:${sz};height:${sz};
        background:${CONF_COLS[0 | Math.random() * CONF_COLS.length]};
        transform:rotate(${Math.random() * 360}deg);
        animation-duration:${(Math.random() * 2 + 1.3).toFixed(2)}s;
        animation-delay:${(Math.random() * .6).toFixed(2)}s;
        border-radius:${Math.random() > .5 ? '50%' : '2px'};
      `;
      document.body.appendChild(el);
      el.addEventListener('animationend', () => el.remove());
    }, i * 15);
  }
}

function launchSparkles() {
  for (let i = 0; i < 30; i++) {
    setTimeout(() => {
      const el = document.createElement('div');
      el.className = 'sparkle-piece';
      el.textContent = '✨';
      el.style.cssText = `
        left:${Math.random() * 100}vw;
        top:${Math.random() * 50 + 20}vh;
        animation-delay:${(Math.random() * .4).toFixed(2)}s;
      `;
      document.body.appendChild(el);
      el.addEventListener('animationend', () => el.remove());
    }, i * 80);
  }
}

// ── KEYBOARD ─────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key === 'z') { e.preventDefault(); undo(); }
  else if (e.ctrlKey && (e.key === 'y' || e.key === 'Z')) { e.preventDefault(); redo(); }
  else if (e.key === 'h' || e.key === 'H') hint();
  else if (e.key === 'Escape') clearSel();
});

// ── BOOTSTRAP ────────────────────────────────────────────────
loadLS();
loadAch();
loadSettings();

if (loadSave()) {
  renderAll(false);
  renderHistory();
  startTimer();
  toast('Game Resumed — Welcome Back, Your Majesty', 2200);
} else {
  newGame();
}
