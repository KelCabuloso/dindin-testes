const KEY = 'planejador-financeiro-v1';
const PKEY = KEY + '-prefs';
const TKEY = KEY + '-trash';
const CKEY = KEY + '-cards';
const CPKEY = KEY + '-card-payments';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const $ = id => document.getElementById(id);
const brl = n => n.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
const MONEY_MAX = 999999999999.99;

function parseMoneyString(raw){
  let s = String(raw ?? '').trim().replace(/\s/g, '').replace(/r\$/ig, '').replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return 0;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  let n;
  if (hasComma && hasDot){
    n = s.lastIndexOf(',') > s.lastIndexOf('.')
      ? Number(s.replace(/\./g, '').replace(',', '.'))
      : Number(s.replace(/,/g, ''));
  } else if (hasComma || hasDot){
    const sep = hasComma ? ',' : '.';
    const idx = s.lastIndexOf(sep);
    const frac = s.slice(idx + 1);
    const head = s.slice(0, idx).split(sep).join('');
    n = (frac.length === 1 || frac.length === 2)
      ? Number(`${head}.${frac}`)
      : Number(head + frac);
  } else {
    n = Number(s);
  }
  if (!isFinite(n) || n < 0) return 0;
  return Math.min(MONEY_MAX, Math.round(n * 100) / 100);
}

function formatMoneyInput(amount){
  const n = Math.min(MONEY_MAX, Math.max(0, Math.round((Number(amount) || 0) * 100) / 100));
  return n.toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
}

function readMoneyInput(el){
  if (!el) return NaN;
  return parseMoneyString(el.value);
}

function setMoneyInput(el, amount){
  if (!el) return;
  el.value = formatMoneyInput(amount);
}

function bindMoneyInput(el){
  if (!el || el.dataset.moneyBound) return;
  el.dataset.moneyBound = '1';
  el.type = 'text';
  el.inputMode = 'decimal';
  el.autocomplete = 'off';
  el.classList.add('money-inp');
  if (!String(el.value || '').trim()) el.value = '0,00';
  else setMoneyInput(el, readMoneyInput(el));

  el.addEventListener('beforeinput', e => {
    if (e.inputType === 'insertText' && e.data && /[^\d.,]/.test(e.data)) e.preventDefault();
  });
  el.addEventListener('input', () => {
    const raw = String(el.value || '');
    const next = raw.replace(/\s/g, '').replace(/r\$/ig, '').replace(/[^\d.,]/g, '');
    if (next === raw) return;
    const pos = el.selectionStart ?? raw.length;
    const caret = raw.slice(0, pos).replace(/\s/g, '').replace(/r\$/ig, '').replace(/[^\d.,]/g, '').length;
    el.value = next;
    try { el.setSelectionRange(caret, caret); } catch(_) {}
  });
  el.addEventListener('blur', () => {
    el.value = formatMoneyInput(parseMoneyString(el.value));
  });
  el.addEventListener('focus', () => {
    if (parseMoneyString(el.value) === 0) setTimeout(() => { try { el.select(); } catch(_) {} }, 0);
  });
}
const pad = n => String(n).padStart(2,'0');
const uid = () => Date.now() + Math.random().toString(36).slice(2,8);
const DOW_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function normalizeRepeatRule(rawRepeat, fallbackAnchorDate = null, legacyFixed = false){
  if (rawRepeat && typeof rawRepeat === 'object' && rawRepeat.freq && rawRepeat.freq !== 'never'){
    const freq = ['weekly', 'monthly', 'custom'].includes(rawRepeat.freq) ? rawRepeat.freq : 'monthly';
    const unit = freq === 'weekly'
      ? 'week'
      : (freq === 'monthly'
        ? 'month'
        : (['day', 'week', 'month', 'year'].includes(rawRepeat.unit) ? rawRepeat.unit : 'month'));
    const interval = freq === 'custom'
      ? Math.min(365, Math.max(1, Math.round(Number(rawRepeat.interval || 1))))
      : 1;
    let daysOfWeek = null;
    if (freq === 'custom' && unit === 'week' && Array.isArray(rawRepeat.daysOfWeek)){
      const cleanDays = Array.from(new Set(
        rawRepeat.daysOfWeek.map(d => Number(d)).filter(d => Number.isInteger(d) && d >= 0 && d <= 6)
      )).sort((a, b) => a - b);
      if (cleanDays.length) daysOfWeek = cleanDays;
    }
    const until = (typeof rawRepeat.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawRepeat.until))
      ? rawRepeat.until
      : null;
    const anchorDate = (typeof rawRepeat.anchorDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawRepeat.anchorDate))
      ? rawRepeat.anchorDate
      : (fallbackAnchorDate || null);
    return { freq, interval, unit, daysOfWeek, until, anchorDate };
  }
  if (legacyFixed){
    return {
      freq: 'monthly',
      interval: 1,
      unit: 'month',
      daysOfWeek: null,
      until: null,
      anchorDate: fallbackAnchorDate || null
    };
  }
  return null;
}

function repeatRuleSig(rule){
  if (!rule) return 'none';
  const days = Array.isArray(rule.daysOfWeek) && rule.daysOfWeek.length ? rule.daysOfWeek.join(',') : '';
  return `${rule.freq}|${rule.interval || 1}|${rule.unit || 'month'}|${days}|${rule.until || ''}`;
}

function formatRepeatBadge(rule){
  if (!rule) return '';
  if (rule.freq === 'weekly') return 'Semanal';
  if (rule.freq === 'monthly') return 'Mensal';
  const iv = Math.max(1, Number(rule.interval || 1));
  if (rule.unit === 'day') return iv === 1 ? 'Diário' : `A cada ${iv} dias`;
  if (rule.unit === 'week'){
    if (Array.isArray(rule.daysOfWeek) && rule.daysOfWeek.length > 1){
      return iv === 1 ? `Semanal (${rule.daysOfWeek.length}x)` : `A cada ${iv} sem. (${rule.daysOfWeek.length}x)`;
    }
    return iv === 1 ? 'Semanal' : (iv === 2 ? 'Quinzenal' : `A cada ${iv} sem.`);
  }
  if (rule.unit === 'month'){
    if (iv === 1) return 'Mensal';
    if (iv === 2) return 'Bimestral';
    if (iv === 3) return 'Trimestral';
    if (iv === 6) return 'Semestral';
    return `A cada ${iv} meses`;
  }
  if (rule.unit === 'year') return iv === 1 ? 'Anual' : `A cada ${iv} anos`;
  return 'Mensal';
}

function formatRepeatSummary(rule){
  if (!rule) return 'Não se repete';
  const iv = Math.max(1, Number(rule.interval || 1));
  let base = '';
  if (rule.freq === 'weekly'){
    base = 'Repete toda semana';
  } else if (rule.freq === 'monthly'){
    base = 'Repete todo mês';
  } else if (rule.unit === 'day'){
    base = iv === 1 ? 'Repete todo dia' : `Repete a cada ${iv} dias`;
  } else if (rule.unit === 'week'){
    const daysTxt = (Array.isArray(rule.daysOfWeek) && rule.daysOfWeek.length)
      ? ` (${rule.daysOfWeek.map(d => DOW_SHORT[d]).join(', ')})`
      : '';
    base = (iv === 1 ? 'Repete toda semana' : `Repete a cada ${iv} semanas`) + daysTxt;
  } else if (rule.unit === 'month'){
    base = iv === 1 ? 'Repete todo mês' : `Repete a cada ${iv} meses`;
  } else if (rule.unit === 'year'){
    base = iv === 1 ? 'Repete todo ano' : `Repete a cada ${iv} anos`;
  } else {
    base = 'Repete todo mês';
  }
  if (rule.until){
    const [uy, um, ud] = rule.until.split('-');
    base += ` · até ${ud}/${um}/${uy}`;
  }
  return base;
}

const itemOccDate = i => (i && i.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(i.purchaseDate)) ? i.purchaseDate : (i ? i.date : '');

const fixedSemanticKey = i => {
  const kind = i.kind === 'in' ? 'in' : 'out';
  const payType = kind === 'out' ? (i.type === 'cred' ? 'cred' : 'deb') : '';
  const normDesc = String(i.desc || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const valCents = Math.round(Number(i.val || 0) * 100);
  const rule = normalizeRepeatRule(i.repeat, itemOccDate(i), !!i.fixed);
  const rSig = repeatRuleSig(rule);
  const anchorOrDay = rule && rule.unit === 'month' && rule.interval === 1
    ? String(itemOccDate(i) || '').slice(8, 10)
    : (rule && rule.anchorDate ? rule.anchorDate : String(itemOccDate(i) || ''));
  return `${kind}|${payType}|${normDesc}|${valCents}|${rSig}|${anchorOrDay}`;
};

function deduplicateFixedItems(arr){
  if (!Array.isArray(arr) || !arr.length) return false;
  // 1) Unifica seriesId entre lançamentos recorrentes equivalentes
  const canonicalSeries = new Map();
  for (const i of arr){
    if (!i || (!i.fixed && !i.repeat)) continue;
    const semKey = fixedSemanticKey(i);
    if (!canonicalSeries.has(semKey)){
      canonicalSeries.set(semKey, i.seriesId || i.id);
    }
    const sid = canonicalSeries.get(semKey);
    if (i.seriesId !== sid) i.seriesId = sid;
  }

  // 2) Agrupa cópias duplicadas na EXATA mesma data de ocorrência e mantém apenas a melhor cópia
  const groups = new Map();
  arr.forEach((i, idx) => {
    if (!i || (!i.fixed && !i.repeat)) return;
    const occDate = itemOccDate(i);
    const gKey = `${i.seriesId || fixedSemanticKey(i)}|${occDate}`;
    if (!groups.has(gKey)) groups.set(gKey, []);
    groups.get(gKey).push({ item: i, idx });
  });

  const toRemoveIdx = new Set();
  for (const entries of groups.values()){
    if (entries.length <= 1) continue;
    entries.sort((a, b) => {
      const paidDiff = (b.item.paid ? 1 : 0) - (a.item.paid ? 1 : 0);
      if (paidDiff !== 0) return paidDiff;
      const sidDiff = (b.item.seriesId ? 1 : 0) - (a.item.seriesId ? 1 : 0);
      if (sidDiff !== 0) return sidDiff;
      return a.idx - b.idx;
    });
    for (let k = 1; k < entries.length; k++){
      toRemoveIdx.add(entries[k].idx);
    }
  }

  if (!toRemoveIdx.size) return false;
  const cleaned = arr.filter((_, idx) => !toRemoveIdx.has(idx));
  arr.length = 0;
  arr.push(...cleaned);
  return true;
}

const norm = arr => {
  arr.forEach(i => {
    if (!i.kind) { i.kind = 'out'; i.type = 'deb'; }
    i.val = Math.round(Number(i.val) * 100) / 100;
    const isInst = !!(i.instTot && Number(i.instTot) > 1);
    const occDate = (i.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(i.purchaseDate)) ? i.purchaseDate : i.date;
    const repRule = !isInst ? normalizeRepeatRule(i.repeat, occDate, !!i.fixed) : null;
    if (repRule){
      i.repeat = repRule;
      i.fixed = true;
    } else {
      delete i.repeat;
      delete i.fixed;
    }
    if (isInst){
      i.instTot = Math.max(2, Math.round(Number(i.instTot)));
      i.instCur = Math.min(i.instTot, Math.max(1, Math.round(Number(i.instCur || 1))));
      if (i.instTotalVal != null && Number(i.instTotalVal) > 0){
        i.instTotalVal = Math.round(Number(i.instTotalVal) * 100) / 100;
      } else {
        delete i.instTotalVal;
      }
    } else {
      delete i.instCur;
      delete i.instTot;
      delete i.instTotalVal;
    }
    if (i.fixed || i.repeat){
      if (!i.seriesId) i.seriesId = i.id;
    } else if (!isInst){
      delete i.seriesId;
    }
    if (i.kind === 'out' && i.type === 'cred' && i.cardId){
      i.cardId = String(i.cardId);
      if (i.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(i.purchaseDate)) i.purchaseDate = String(i.purchaseDate);
      else delete i.purchaseDate;
      if (i.rolloverFrom) i.rolloverFrom = String(i.rolloverFrom);
      else delete i.rolloverFrom;
    } else {
      delete i.cardId;
      delete i.purchaseDate;
      delete i.rolloverFrom;
    }
  });
  return arr;
};
function mk(tag, cls, text){ const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

const isMobileDefault = window.matchMedia && window.matchMedia('(max-width: 680px)').matches;
let items = [], prefs = {inEnd:true, outEnd:true, theme:'system', reduceMotion:false, pushEnabled:true, appleLook:true}, trash = [];
const pruneTrash = arr => {
  const cutoff = Date.now() - SEVEN_DAYS_MS;
  return (Array.isArray(arr) ? arr : []).filter(x => x && typeof x.deletedAt === 'number' && x.deletedAt >= cutoff);
};
try { items = norm(JSON.parse(localStorage.getItem(KEY)) || []); } catch(e) {}
try {
  const savedPrefs = JSON.parse(localStorage.getItem(PKEY));
  if (savedPrefs && typeof savedPrefs === 'object') prefs = Object.assign(prefs, savedPrefs);
} catch(e) {}
const appleStoredOff = prefs.appleLook !== true;
prefs.appleLook = true;
try { trash = pruneTrash(JSON.parse(localStorage.getItem(TKEY)) || []); } catch(e) {}
let cards = [], cardPayments = {}, expandedCardGroups = new Set();
try {
  const rawCards = JSON.parse(localStorage.getItem(CKEY));
  if (Array.isArray(rawCards)) cards = rawCards.filter(c => c && c.id && c.name);
} catch(e) {}
try {
  const rawCp = JSON.parse(localStorage.getItem(CPKEY));
  if (rawCp && typeof rawCp === 'object' && !Array.isArray(rawCp)) cardPayments = rawCp;
} catch(e) {}
const saveCardsLocal = () => { try { localStorage.setItem(CKEY, JSON.stringify(cards)); } catch(e) {} };
const saveCardPaymentsLocal = () => {
  try { localStorage.setItem(CPKEY, JSON.stringify(cardPayments)); } catch(e) {}
  if (typeof currentUser !== 'undefined' && currentUser && typeof isPullingCloud !== 'undefined' && !isPullingCloud){
    if (typeof lastSyncedPrefsSig !== 'undefined') lastSyncedPrefsSig = null;
    if (typeof setDirty === 'function') setDirty(true);
    if (typeof scheduleCloudSync === 'function') scheduleCloudSync();
  }
};
function saveCardsState(){
  saveCardsLocal();
  saveCardPaymentsLocal();
  if (typeof updateCardsBadge === 'function') updateCardsBadge();
  if (currentUser && !isPullingCloud){
    setDirty(true);
    scheduleCloudSync();
  }
}
const SUPABASE_URL = 'https://keeiupmpbezoxvohoven.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_spyqNxDVq-2KBferZimZaw_x5GHeocH';
function fetchWithAbortTimeout(input, init = {}){
  const controller = new AbortController();
  const extSignal = init && init.signal;
  if (extSignal){
    if (extSignal.aborted) controller.abort();
    else extSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  const timer = setTimeout(() => controller.abort(), 12000);
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}
const sb = (window.supabase && typeof window.supabase.createClient === 'function')
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { fetch: fetchWithAbortTimeout }
    })
  : null;

const DKEY = KEY + '-dirty';
let currentUser = null;
let isPullingCloud = false;
let cloudSyncTimer = null;
let hasUnsyncedChanges = false;
let lastLocalWriteAt = 0;
let lastSyncedItemsMap = null;
let lastSyncedTrashMap = null;
let lastSyncedPrefsSig = null;
try { hasUnsyncedChanges = localStorage.getItem(DKEY) === '1'; } catch(_) {}
function setDirty(flag){
  hasUnsyncedChanges = !!flag;
  try {
    if (hasUnsyncedChanges) localStorage.setItem(DKEY, '1');
    else localStorage.removeItem(DKEY);
  } catch(_) {}
}

function setSyncState(state, text){
  const pill = $('syncStatusBtn');
  const lbl = $('syncStatusTxt');
  if (!pill || !lbl) return;
  pill.classList.remove('online', 'syncing', 'err', 'logged-out');
  if (state){
    pill.classList.add(state);
    lbl.textContent = text;
    pill.title = 'Status da sincronização na nuvem';
  } else {
    pill.classList.add('logged-out');
    lbl.textContent = 'Deslogado';
    pill.title = 'Você não está logado';
  }
}

const saveLocalOnly = () => {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch(e) {}
};
const savePrefsLocalOnly = () => {
  try { localStorage.setItem(PKEY, JSON.stringify(prefs)); } catch(e) {}
};
const saveTrashLocalOnly = () => {
  trash = pruneTrash(trash);
  try { localStorage.setItem(TKEY, JSON.stringify(trash)); } catch(e) {}
  updateTrashBadge();
};

const save = () => {
  saveLocalOnly();
  if (currentUser && !isPullingCloud){
    setDirty(true);
    scheduleCloudSync();
  }
};
const savePrefs = () => {
  savePrefsLocalOnly();
  if (currentUser && !isPullingCloud){
    lastSyncedPrefsSig = null;
    setDirty(true);
    scheduleCloudSync();
  }
};
const saveTrash = () => {
  saveTrashLocalOnly();
  if (currentUser && !isPullingCloud){
    setDirty(true);
    scheduleCloudSync();
  }
};
function moveToTrash(item){
  if (!item) return;
  trash = pruneTrash(trash).filter(x => x.id !== item.id);
  trash.unshift({...item, deletedAt: Date.now()});
  saveTrash();
}
function removeFromTrash(id){
  trash = pruneTrash(trash).filter(x => x.id !== id);
  saveTrash();
}

window.addEventListener('storage', e => {
  if (e.key === KEY && e.newValue != null){
    try {
      const next = norm(JSON.parse(e.newValue));
      if (JSON.stringify(next) !== JSON.stringify(items)){
        pendingSettle.forEach(v => clearTimeout(v.timer));
        pendingSettle.clear();
        items = next;
        if (editing && !items.some(x => x.id === editing)) resetForms();
        render();
      }
    } catch(_) {}
  } else if (e.key === PKEY && e.newValue != null){
    try {
      prefs = Object.assign({inEnd:false, outEnd:false, theme:'system', reduceMotion:false, appleLook:true}, JSON.parse(e.newValue));
      prefs.appleLook = true;
      applyTheme(prefs.theme);
      applyReduceMotion(prefs.reduceMotion);
      applyAppleLook(prefs.appleLook);
      pendingSettle.forEach(v => clearTimeout(v.timer));
      pendingSettle.clear();
      render();
    } catch(_) {}
  } else if (e.key === TKEY && e.newValue != null){
    try {
      trash = pruneTrash(JSON.parse(e.newValue));
      updateTrashBadge();
      if ($('trashModal').classList.contains('show')) renderTrash();
    } catch(_) {}
  } else if (e.key === CKEY && e.newValue != null){
    try {
      const nextCards = JSON.parse(e.newValue);
      if (Array.isArray(nextCards)){
        cards = nextCards.filter(c => c && c.id && c.name);
        if (typeof updateCardsBadge === 'function') updateCardsBadge();
        renderOutCardSelect(true);
        render();
      }
    } catch(_) {}
  } else if (e.key === CPKEY && e.newValue != null){
    try {
      const nextCp = JSON.parse(e.newValue);
      if (nextCp && typeof nextCp === 'object' && !Array.isArray(nextCp)){
        cardPayments = nextCp;
        render();
      }
    } catch(_) {}
  } else if (e.key === CHAT_HISTORY_KEY){
    loadChatHistory();
    if (typeof restoreChatFeed === 'function') restoreChatFeed();
  }
});

/* ---------- avisos (snackbar) ---------- */
function toast(msg, withUndo){
  const t = $('toast');
  t.innerHTML = '';
  t.append(mk('span','',msg));
  if (withUndo){ const b = mk('button','tbtn','Desfazer'); b.onclick = undo; t.append(b); }
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), withUndo ? 5500 : 2600);
}

/* ---------- modal de confirmação de lançamento em outro mês ---------- */
function askOtherMonth(dateStr, viewedYm){
  return new Promise(resolve => {
    const [y, m] = dateStr.split('-').map(Number);
    const dateMonthName = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', {month:'long'});
    const capMonth = dateMonthName.charAt(0).toUpperCase() + dateMonthName.slice(1);
    const fullMonth = y !== viewedYm.y ? `${capMonth} de ${y}` : capMonth;
    const viewedMonthName = new Date(viewedYm.y, viewedYm.m, 1).toLocaleDateString('pt-BR', {month:'long'});

    $('lateModalTitle').textContent = `Este lançamento está atrasado desde ${fullMonth}?`;
    $('lateModalDesc').innerHTML = `Se clicar em <b>Sim</b>, ele ficará visível aqui em <b>${viewedMonthName}</b> marcando a data original. Se clicar em <b>Não</b>, ele será salvo em <b>${fullMonth}</b> e você será redirecionado para lá.`;

    const modal = $('lateModal');
    const yesBtn = $('lateYes');
    const noBtn = $('lateNo');

    const cleanup = ans => {
      modal.classList.remove('show');
      yesBtn.onclick = null;
      noBtn.onclick = null;
      modal.onclick = null;
      document.removeEventListener('keydown', onKey);
      resolve(ans);
    };

    const onKey = e => {
      if (e.key === 'Escape') cleanup(false);
    };

    yesBtn.onclick = () => cleanup(true);
    noBtn.onclick = () => cleanup(false);
    modal.onclick = e => { if (e.target === modal) cleanup(false); };
    document.addEventListener('keydown', onKey);

    modal.classList.add('show');
    setTimeout(() => yesBtn.focus(), 50);
  });
}

/* ---------- sons sutis de feedback (Web Audio API, sem arquivos externos) ---------- */
let _audioCtx = null;
function playFeedbackSound(kind){
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!_audioCtx) _audioCtx = new Ctx();
    if (_audioCtx.state === 'suspended') _audioCtx.resume();
    const ctx = _audioCtx;
    const nowT = ctx.currentTime;

    if (kind === 'trash'){
      // Som suave de lixeira / descarte (papel amassando + queda grave discreta)
      const dur = 0.24;
      const bufSize = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++){
        const env = Math.pow(1 - i / bufSize, 1.8);
        data[i] = (Math.random() * 2 - 1) * env * (0.6 + 0.4 * Math.sin(i * 0.045));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, nowT);
      filter.frequency.exponentialRampToValueAtTime(360, nowT + dur);
      filter.Q.value = 1.4;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, nowT);
      gain.gain.linearRampToValueAtTime(0.11, nowT + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, nowT + dur);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(nowT);
      noise.stop(nowT + dur);

      const osc = ctx.createOscillator();
      const oGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, nowT + 0.04);
      osc.frequency.exponentialRampToValueAtTime(95, nowT + 0.22);
      oGain.gain.setValueAtTime(0.001, nowT + 0.04);
      oGain.gain.linearRampToValueAtTime(0.07, nowT + 0.065);
      oGain.gain.exponentialRampToValueAtTime(0.001, nowT + 0.23);
      osc.connect(oGain);
      oGain.connect(ctx.destination);
      osc.start(nowT + 0.04);
      osc.stop(nowT + 0.24);
    } else if (kind === 'partial'){
      // Feedback positivo duplo ascendente suave (pagamento parcial)
      const notes = [523.25, 659.25]; // Dó5 -> Mi5
      notes.forEach((freq, idx) => {
        const t0 = nowT + idx * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.095, t0 + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.26);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.27);
      });
    } else if (kind === 'paid'){
      // Acorde cristalino positivo (pago / recebido / concluído)
      const notes = [587.33, 739.99, 880.0]; // Ré5 -> Fá#5 -> Lá5
      notes.forEach((freq, idx) => {
        const t0 = nowT + idx * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.105, t0 + 0.016);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.35);
      });
    } else if (kind === 'add'){
      // Pop melódico bem curto e discreto ao adicionar lançamento
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, nowT);
      osc.frequency.exponentialRampToValueAtTime(780, nowT + 0.075);
      gain.gain.setValueAtTime(0.001, nowT);
      gain.gain.linearRampToValueAtTime(0.075, nowT + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, nowT + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(nowT);
      osc.stop(nowT + 0.14);
    } else if (kind === 'edit'){
      // Som realista de lápis riscando no papel (dois traços rápidos de grafite)
      const strokes = [
        { offset: 0.00, dur: 0.11, fStart: 2400, fEnd: 1650 },
        { offset: 0.13, dur: 0.13, fStart: 2700, fEnd: 1850 }
      ];
      strokes.forEach(st => {
        const t0 = nowT + st.offset;
        const bufSize = Math.floor(ctx.sampleRate * st.dur);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++){
          const p = i / bufSize;
          const env = Math.sin(Math.PI * p);
          const grain = 0.65 + 0.35 * Math.sin(i * 0.38);
          data[i] = (Math.random() * 2 - 1) * env * grain;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(st.fStart, t0);
        bp.frequency.exponentialRampToValueAtTime(st.fEnd, t0 + st.dur);
        bp.Q.value = 2.6;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(900, t0);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.11, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + st.dur);

        src.connect(hp);
        hp.connect(bp);
        bp.connect(gain);
        gain.connect(ctx.destination);
        src.start(t0);
        src.stop(t0 + st.dur);
      });
    }
  } catch(_) {}
}

/* ---------- estrelinhas ao concluir ---------- */
function spawnSparkles(el){
  if (!el || prefs.reduceMotion) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const burst = mk('div', 'sparkle-burst');
  burst.style.left = cx + 'px';
  burst.style.top = cy + 'px';

  const colors = ['#fbbc04', '#34a853', '#1a73e8', '#ff6d01', '#fdd663', '#81c995'];
  const count = 11;
  for (let n = 0; n < count; n++){
    const angle = (Math.PI * 2 * n / count) + (Math.random() - 0.5) * 0.45;
    const dist = 24 + Math.random() * 26;
    const tx = Math.cos(angle) * dist;
    const ty = Math.sin(angle) * dist - 6;
    const color = colors[n % colors.length];
    const sp = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sp.setAttribute('viewBox', '0 0 24 24');
    sp.setAttribute('class', 'sparkle');
    sp.style.setProperty('--tx', tx.toFixed(1) + 'px');
    sp.style.setProperty('--ty', ty.toFixed(1) + 'px');
    sp.style.animationDelay = (Math.random() * 0.08).toFixed(2) + 's';
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', color);
    path.setAttribute('d', 'M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z');
    sp.appendChild(path);
    burst.appendChild(sp);
  }
  document.body.appendChild(burst);
  setTimeout(() => burst.remove(), 950);
}

/* Estrelinhas saindo ao longo das bordas do balão de mensagem do chat (duração dobrada: 1.8s) */
function spawnBubbleEdgeSparkles(bubbleEl){
  if (!bubbleEl || prefs.reduceMotion) return;
  const r = bubbleEl.getBoundingClientRect();
  if (!r.width || !r.height) return;

  const burst = mk('div', 'sparkle-burst bubble-edge');
  burst.style.left = r.left + 'px';
  burst.style.top = r.top + 'px';

  const colors = ['#fbbc04', '#34a853', '#1a73e8', '#ff6d01', '#fdd663', '#81c995'];
  const perimeter = 2 * (r.width + r.height);
  const count = 22;

  for (let n = 0; n < count; n++){
    const pos = (perimeter * n / count) + (Math.random() - 0.5) * 10;
    const p = ((pos % perimeter) + perimeter) % perimeter;
    let sx = 0, sy = 0, nx = 0, ny = 0;

    if (p < r.width){
      // Borda superior
      sx = p; sy = 0; nx = 0; ny = -1;
    } else if (p < r.width + r.height){
      // Borda direita
      sx = r.width; sy = p - r.width; nx = 1; ny = 0;
    } else if (p < 2 * r.width + r.height){
      // Borda inferior
      sx = r.width - (p - (r.width + r.height)); sy = r.height; nx = 0; ny = 1;
    } else {
      // Borda esquerda
      sx = 0; sy = r.height - (p - (2 * r.width + r.height)); nx = -1; ny = 0;
    }

    const spread = (Math.random() - 0.5) * 0.75;
    const baseAngle = Math.atan2(ny, nx) + spread;
    const dist = 22 + Math.random() * 28;
    const tx = Math.cos(baseAngle) * dist;
    const ty = Math.sin(baseAngle) * dist;

    const sp = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sp.setAttribute('viewBox', '0 0 24 24');
    sp.setAttribute('class', 'sparkle');
    sp.style.left = sx.toFixed(1) + 'px';
    sp.style.top = sy.toFixed(1) + 'px';
    sp.style.setProperty('--tx', tx.toFixed(1) + 'px');
    sp.style.setProperty('--ty', ty.toFixed(1) + 'px');
    sp.style.animationDelay = (Math.random() * 0.22).toFixed(2) + 's';

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', colors[n % colors.length]);
    path.setAttribute('d', 'M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z');
    sp.appendChild(path);
    burst.appendChild(sp);
  }

  document.body.appendChild(burst);
  setTimeout(() => burst.remove(), 2100);
}

/* ---------- fila de espera de 2s antes de descer concluídos ---------- */
const pendingSettle = new Map();

function cancelPendingSettle(id){
  const entry = pendingSettle.get(id);
  if (entry){
    clearTimeout(entry.timer);
    pendingSettle.delete(id);
  }
}

/* ---------- desfazer / refazer ---------- */
let past = [], future = [], flashId = null, popId = null;
const captureStateSnap = () => JSON.stringify({
  items,
  cardPayments: (typeof cardPayments === 'object' && cardPayments) ? cardPayments : {}
});
function applyStateSnap(rawSnap){
  const parsed = JSON.parse(rawSnap);
  if (Array.isArray(parsed)){
    items = norm(parsed);
  } else if (parsed && typeof parsed === 'object'){
    items = norm(Array.isArray(parsed.items) ? parsed.items : []);
    if (parsed.cardPayments && typeof parsed.cardPayments === 'object'){
      cardPayments = JSON.parse(JSON.stringify(parsed.cardPayments));
      saveCardPaymentsLocal();
      if (typeof updateCardsBadge === 'function') updateCardsBadge();
    }
  }
}
function mutate(fn, msg, withUndo){
  const snap = captureStateSnap();
  fn();
  const nextSnap = captureStateSnap();
  if (snap !== nextSnap){
    past.push(snap);
    if (past.length > 50) past.shift();
    future = [];
  }
  save();
  if (typeof cardPayments !== 'undefined') saveCardPaymentsLocal();
  document.querySelectorAll('ul[id], div[id]').forEach(el => { delete el._sig; });
  render();
  if (msg) toast(msg, withUndo);
}
function undo(){
  if (!past.length) return;
  pendingSettle.forEach(v => clearTimeout(v.timer));
  pendingSettle.clear();
  future.push(captureStateSnap());
  applyStateSnap(past.pop());
  deduplicateFixedItems(items);
  const activeIds = new Set(items.map(x => x.id));
  if (trash.some(t => activeIds.has(t.id))){
    trash = trash.filter(t => !activeIds.has(t.id));
    saveTrash();
  }
  resetForms(); save();
  document.querySelectorAll('ul[id], div[id]').forEach(el => { delete el._sig; });
  render(); toast('Ação desfeita');
}
function redo(){
  if (!future.length) return;
  pendingSettle.forEach(v => clearTimeout(v.timer));
  pendingSettle.clear();
  past.push(captureStateSnap());
  applyStateSnap(future.pop());
  resetForms(); save();
  document.querySelectorAll('ul[id], div[id]').forEach(el => { delete el._sig; });
  render(); toast('Ação refeita');
}
$('undo').onclick = undo;
$('redo').onclick = redo;
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
  else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
});

/* efeito ripple nos botões */
document.addEventListener('pointerdown', e => {
  if (prefs.reduceMotion) return;
  const b = e.target.closest('.btn,.chipbtn,.icon,.btn-expand,.cal-m-btn');
  if (!b || b.disabled) return;
  const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2, d = mk('span','rip');
  d.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s/2}px;top:${e.clientY - r.top - s/2}px`;
  b.append(d); setTimeout(() => d.remove(), 500);
});

/* ---------- estado de tela ---------- */
const now = new Date();
let ym = {y: now.getFullYear(), m: now.getMonth()};
let editing = null, filter = 'all';

const monthKey = (y,m) => y + '-' + pad(m+1);
const curKey = () => monthKey(ym.y, ym.m);
const todayStr = () => {
  const d = new Date();
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
};
const defaultDate = () => { const d = new Date(); return curKey() === monthKey(d.getFullYear(), d.getMonth()) ? todayStr() : curKey() + '-01'; };
const sum = arr => Math.round(arr.reduce((s,i) => s + Math.round(i.val * 100), 0)) / 100;

/* Filtra pelo mês exibido: usa viewMonth se o usuário optou por manter um atrasado no mês visualizado */
const itemViewKey = i => i.viewMonth || i.date.slice(0, 7);
const monthItems = kind => items.filter(i => i.kind === kind && itemViewKey(i) === curKey())
  .sort((a,b) => a.date.localeCompare(b.date) || a.desc.localeCompare(b.desc));

function addMonthsToDateStr(dateStr, offsetMonths){
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, (m - 1) + offsetMonths, 1);
  const ty = target.getFullYear();
  const tm = target.getMonth();
  const maxDay = new Date(ty, tm + 1, 0).getDate();
  const td = Math.min(d, maxDay);
  return `${ty}-${pad(tm + 1)}-${pad(td)}`;
}

function shiftYmStr(ymStr, offset){
  const [y, m] = ymStr.split('-').map(Number);
  const d = new Date(y, (m - 1) + offset, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

// Se o dia da compra >= dia de fechamento do cartão, cai na fatura do mês seguinte
function calcCardBillingYm(purchaseDateStr, card){
  if (!purchaseDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(purchaseDateStr)) return curKey();
  const baseYm = purchaseDateStr.slice(0, 7);
  if (!card) return baseYm;
  const pDay = parseInt(purchaseDateStr.slice(8, 10), 10) || 1;
  const closeDay = parseInt(card.closeDay, 10);
  if (!closeDay || closeDay < 1 || closeDay > 31) return baseYm;
  return pDay >= closeDay ? shiftYmStr(baseYm, 1) : baseYm;
}

function buildBillDateInYm(billYm, dueDay){
  const [by, bm] = billYm.split('-').map(Number);
  const maxDay = new Date(by, bm, 0).getDate();
  return `${billYm}-${pad(Math.min(Number(dueDay || 15), maxDay))}`;
}

// Calcula de forma unificada: total da fatura, valor realmente pago, valor jogado p/ próx. mês e restante a pagar neste mês
function getCardBillMetrics(cardId, billYm, billItemsOpt = null){
  const key = `${cardId}:${billYm}`;
  const billItems = billItemsOpt || items.filter(x => x.kind === 'out' && x.type === 'cred' && String(x.cardId) === String(cardId) && itemViewKey(x) === billYm);
  const totalBill = sum(billItems);
  const payInfo = cardPayments[key] || { paidAmount: 0, rolledOver: false, rolledAmount: 0 };

  // Verifica se o item transferido realmente existe no próximo mês (fonte de verdade caso tenha sido editado ou excluído)
  const linkedRollItem = items.find(x => x.rolloverFrom === key);
  let rawPaid = Math.max(0, Math.round(Number(payInfo.paidAmount || 0) * 100) / 100);
  let rawRolled = 0;

  if (linkedRollItem){
    rawRolled = Math.max(0, Math.round(Number(linkedRollItem.val || 0) * 100) / 100);
    // Migração automática do bug anterior: se paidAmount foi salvo como (totalBill - rollAmt), corrige para não inflar o valor pago
    if (payInfo.rolledAmount != null && Math.abs(rawPaid + rawRolled - totalBill) < 0.009 && payInfo.realPaidFixed !== true){
      // Mantém compatível caso tenha sido quitado de fato vs jogado sem pagamento prévio
    }
  } else if (payInfo.rolledOver){
    rawRolled = payInfo.rolledAmount != null
      ? Math.max(0, Math.round(Number(payInfo.rolledAmount || 0) * 100) / 100)
      : Math.max(0, Math.round((totalBill - rawPaid) * 100) / 100);
  }

  const paidAmt = Math.min(totalBill, rawPaid);
  const maxAfterPaid = Math.max(0, Math.round((totalBill - paidAmt) * 100) / 100);
  const rolledAmt = Math.min(maxAfterPaid, rawRolled);
  const remainingHere = Math.max(0, Math.round((totalBill - paidAmt - rolledAmt) * 100) / 100);
  const effectiveTotalHere = Math.max(0, Math.round((totalBill - rolledAmt) * 100) / 100);
  const isSettledHere = totalBill > 0 && remainingHere === 0;
  const isFullyPaid = totalBill > 0 && paidAmt >= totalBill && rolledAmt === 0;

  return {
    key,
    totalBill,
    paidAmt,
    rolledAmt,
    remainingHere,
    effectiveTotalHere,
    hasRollover: rolledAmt > 0,
    isFullyPaid,
    isSettledHere
  };
}

// Sincroniza flags `paid` dos itens internos de cada cartão para que "Sobras / Já realizado" reflita o estado real
function syncCardItemsPaidState(cardId, billYm){
  const card = cards.find(c => String(c.id) === String(cardId));
  if (!card) return;
  const billItems = items.filter(x => x.kind === 'out' && x.type === 'cred' && String(x.cardId) === String(cardId) && itemViewKey(x) === billYm);
  if (!billItems.length) return;
  const m = getCardBillMetrics(card.id, billYm, billItems);
  billItems.forEach(x => { x.paid = m.isFullyPaid; });
}

function undoRolloverForCardBill(key){
  items = items.filter(x => x.rolloverFrom !== key);
  if (cardPayments[key]){
    cardPayments[key].rolledOver = false;
    cardPayments[key].rolledAmount = 0;
  }
}

function rolloverPartialCardBillToNextMonth(card, billYm, customRollAmount = null, additive = false){
  const key = `${card.id}:${billYm}`;
  const payInfo = cardPayments[key] || { paidAmount: 0, rolledOver: false, rolledAmount: 0 };
  const billItems = items.filter(x => x.kind === 'out' && x.type === 'cred' && String(x.cardId) === String(card.id) && itemViewKey(x) === billYm);
  const totalBill = sum(billItems);
  const paidAmt = Math.min(totalBill, Math.max(0, Math.round(Number(payInfo.paidAmount || 0) * 100) / 100));
  const maxRollableTotal = Math.max(0, Math.round((totalBill - paidAmt) * 100) / 100);

  const existingRollItem = items.find(x => x.rolloverFrom === key);
  const prevRolled = existingRollItem
    ? Math.max(0, Math.round(Number(existingRollItem.val || 0) * 100) / 100)
    : (payInfo.rolledOver ? Math.max(0, Math.round(Number(payInfo.rolledAmount || 0) * 100) / 100) : 0);

  let targetRollAmt;
  if (customRollAmount != null && !isNaN(Number(customRollAmount))){
    const requested = Math.max(0, Math.round(Number(customRollAmount) * 100) / 100);
    targetRollAmt = additive ? Math.round((prevRolled + requested) * 100) / 100 : requested;
  } else {
    targetRollAmt = maxRollableTotal;
  }
  const rollAmt = Math.min(maxRollableTotal, targetRollAmt);

  if (rollAmt <= 0){
    undoRolloverForCardBill(key);
    return false;
  }

  const nextYm = shiftYmStr(billYm, 1);
  const dueStr = buildBillDateInYm(billYm, card.dueDay);
  const nextBillDate = buildBillDateInYm(nextYm, card.dueDay);

  items = items.filter(x => x.rolloverFrom !== key);
  items.push({
    id: existingRollItem ? existingRollItem.id : uid(),
    kind: 'out',
    type: 'cred',
    cardId: card.id,
    desc: `Saldo restante fatura ${billYm.slice(5)}/${billYm.slice(0, 4)}`,
    val: rollAmt,
    purchaseDate: dueStr,
    date: nextBillDate,
    paid: false,
    rolloverFrom: key
  });
  payInfo.paidAmount = paidAmt;
  payInfo.rolledAmount = rollAmt;
  payInfo.rolledOver = true;
  payInfo.realPaidFixed = true;
  cardPayments[key] = payInfo;
  syncCardItemsPaidState(card.id, nextYm);
  return true;
}

// Rola automaticamente o saldo ainda em aberto cuja data de vencimento já passou
function autoRolloverOverdueCardBills(silent = true){
  const today = todayStr();
  let changed = false;
  for (const card of cards){
    for (const [key, payInfo] of Object.entries(cardPayments)){
      if (!key.startsWith(card.id + ':')) continue;
      if (!payInfo || Number(payInfo.paidAmount || 0) <= 0) continue;
      const billYm = key.split(':')[1];
      const m = getCardBillMetrics(card.id, billYm);
      if (m.remainingHere <= 0) continue;
      const dueStr = buildBillDateInYm(billYm, card.dueDay);
      if (today > dueStr){
        if (rolloverPartialCardBillToNextMonth(card, billYm, null, false)) changed = true;
      }
    }
  }
  if (changed){
    saveLocalOnly();
    saveCardPaymentsLocal();
    if (!silent) toast('Saldo restante de fatura vencida transferido para o próximo mês');
  }
  return changed;
}

function parseUtcDateStr(dateStr){
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function formatUtcDateStr(ms){
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function generateOccurrencesInMonth(rule, anchorDateStr, targetYm){
  if (!rule || !anchorDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(anchorDateStr)) return [];
  const [aY, aM, aD] = anchorDateStr.split('-').map(Number);
  const aMs = Date.UTC(aY, aM - 1, aD);
  const [tY, tM] = targetYm.split('-').map(Number);
  const mStart = Date.UTC(tY, tM - 1, 1);
  const mEnd = Date.UTC(tY, tM, 0);
  let effEnd = mEnd;
  if (rule.until && /^\d{4}-\d{2}-\d{2}$/.test(rule.until)){
    const uMs = parseUtcDateStr(rule.until);
    if (uMs < effEnd) effEnd = uMs;
  }
  if (effEnd < mStart || aMs > effEnd) return [];

  const interval = Math.max(1, Math.round(Number(rule.interval || 1)));
  const unit = rule.unit || (rule.freq === 'weekly' ? 'week' : 'month');
  const DAY_MS = 86400000;
  const out = [];

  if (unit === 'day'){
    const stepMs = interval * DAY_MS;
    const k = aMs >= mStart ? 0 : Math.ceil((mStart - aMs) / stepMs);
    for (let cur = aMs + k * stepMs; cur <= effEnd; cur += stepMs){
      out.push(formatUtcDateStr(cur));
    }
  } else if (unit === 'week'){
    if (Array.isArray(rule.daysOfWeek) && rule.daysOfWeek.length > 0){
      const aDow = new Date(aMs).getUTCDay();
      const aWeekStart = aMs - aDow * DAY_MS;
      const sDow = new Date(mStart).getUTCDay();
      let wStart = Math.max(aWeekStart, mStart - sDow * DAY_MS);
      const weeksDiff = Math.round((wStart - aWeekStart) / (7 * DAY_MS));
      const rem = ((weeksDiff % interval) + interval) % interval;
      if (rem !== 0) wStart += (interval - rem) * 7 * DAY_MS;

      const sortedDays = [...rule.daysOfWeek].sort((a, b) => a - b);
      for (let w = wStart; w <= effEnd; w += interval * 7 * DAY_MS){
        for (const dow of sortedDays){
          const cand = w + dow * DAY_MS;
          if (cand >= aMs && cand >= mStart && cand <= effEnd){
            out.push(formatUtcDateStr(cand));
          }
        }
      }
    } else {
      const stepMs = interval * 7 * DAY_MS;
      const k = aMs >= mStart ? 0 : Math.ceil((mStart - aMs) / stepMs);
      for (let cur = aMs + k * stepMs; cur <= effEnd; cur += stepMs){
        out.push(formatUtcDateStr(cur));
      }
    }
  } else if (unit === 'month'){
    const aTotal = aY * 12 + (aM - 1);
    const tTotal = tY * 12 + (tM - 1);
    const diff = tTotal - aTotal;
    if (diff >= 0 && diff % interval === 0){
      const maxDay = new Date(Date.UTC(tY, tM, 0)).getUTCDate();
      const day = Math.min(aD, maxDay);
      const cand = Date.UTC(tY, tM - 1, day);
      if (cand >= aMs && cand >= mStart && cand <= effEnd){
        out.push(formatUtcDateStr(cand));
      }
    }
  } else if (unit === 'year'){
    const yDiff = tY - aY;
    if (yDiff >= 0 && yDiff % interval === 0 && tM === aM){
      const maxDay = new Date(Date.UTC(tY, tM, 0)).getUTCDate();
      const day = Math.min(aD, maxDay);
      const cand = Date.UTC(tY, tM - 1, day);
      if (cand >= aMs && cand >= mStart && cand <= effEnd){
        out.push(formatUtcDateStr(cand));
      }
    }
  }

  return out;
}

function buildRecurringOccurrenceItem(tpl, occDateStr, keepViewMonth = null){
  const kind = tpl.kind === 'in' ? 'in' : 'out';
  const seriesKey = tpl.seriesId || tpl.id;
  const anchor = (tpl.repeat && tpl.repeat.anchorDate) || itemOccDate(tpl) || occDateStr;
  const ruleCopy = normalizeRepeatRule(tpl.repeat, anchor, true);
  const newItem = {
    id: uid(),
    kind,
    desc: tpl.desc,
    val: tpl.val,
    date: occDateStr,
    paid: false,
    fixed: true,
    repeat: ruleCopy,
    seriesId: seriesKey
  };
  if (keepViewMonth) newItem.viewMonth = keepViewMonth;
  if (kind === 'out'){
    newItem.type = tpl.type || 'deb';
    if (tpl.type === 'cred' && tpl.cardId){
      const cardObj = cards.find(c => String(c.id) === String(tpl.cardId));
      if (cardObj){
        newItem.cardId = cardObj.id;
        newItem.purchaseDate = occDateStr;
        const billYm = calcCardBillingYm(occDateStr, cardObj);
        newItem.date = buildBillDateInYm(billYm, cardObj.dueDay);
      }
    }
  }
  return newItem;
}

function populateSeriesOccurrencesInMonth(tpl, targetYm, keepViewMonth = null){
  const anchor = (tpl.repeat && tpl.repeat.anchorDate) || itemOccDate(tpl);
  const rule = normalizeRepeatRule(tpl.repeat, anchor, !!tpl.fixed);
  if (!rule) return 0;
  const occDates = generateOccurrencesInMonth(rule, anchor, targetYm);
  if (!occDates.length) return 0;

  const seriesKey = tpl.seriesId || tpl.id;
  const semKey = fixedSemanticKey(tpl);
  const existingKeys = new Set();
  for (const x of items){
    if (!x.fixed && !x.repeat) continue;
    const od = itemOccDate(x);
    if (x.seriesId) existingKeys.add(`sid:${x.seriesId}|${od}`);
    existingKeys.add(`sem:${fixedSemanticKey(x)}|${od}`);
  }
  const trashedKeys = new Set();
  for (const t of pruneTrash(trash)){
    if (!t.fixed && !t.repeat) continue;
    const od = itemOccDate(t);
    if (t.seriesId) trashedKeys.add(`sid:${t.seriesId}|${od}`);
    trashedKeys.add(`sem:${fixedSemanticKey(t)}|${od}`);
  }

  let created = 0;
  const affectedCardBills = new Set();
  for (const occDate of occDates){
    const kSid = `sid:${seriesKey}|${occDate}`;
    const kSem = `sem:${semKey}|${occDate}`;
    if (existingKeys.has(kSid) || existingKeys.has(kSem) || trashedKeys.has(kSid) || trashedKeys.has(kSem)) continue;
    const createdItem = buildRecurringOccurrenceItem(tpl, occDate, keepViewMonth);
    items.push(createdItem);
    existingKeys.add(kSid);
    existingKeys.add(kSem);
    if (createdItem.cardId) affectedCardBills.add(`${createdItem.cardId}:${itemViewKey(createdItem)}`);
    created++;
  }
  affectedCardBills.forEach(cbKey => {
    const [cId, bYm] = cbKey.split(':');
    syncCardItemsPaidState(cId, bYm);
  });
  return created;
}

/* Gera automaticamente entradas e gastos recorrentes no mês visualizado */
function ensureFixedForCurrentMonth(silent = false){
  deduplicateFixedItems(items);
  const targetYm = curKey();
  const seriesTemplates = new Map();
  for (const item of items){
    if (!item.fixed && !item.repeat) continue;
    const kindKey = item.kind === 'in' ? 'in' : 'out';
    const key = kindKey + ':' + (item.seriesId || item.id);
    const occYm = itemOccDate(item).slice(0, 7);
    if (occYm <= targetYm){
      const prev = seriesTemplates.get(key);
      if (!prev || itemOccDate(item) > itemOccDate(prev)) seriesTemplates.set(key, item);
    }
  }
  if (!seriesTemplates.size) return false;

  let addedIn = 0, addedOut = 0;
  for (const tpl of seriesTemplates.values()){
    const count = populateSeriesOccurrencesInMonth(tpl, targetYm, null);
    if (count > 0){
      if (tpl.kind === 'in') addedIn += count;
      else addedOut += count;
    }
  }
  const totalAdded = addedIn + addedOut;
  if (totalAdded > 0){
    save();
    if (!silent){
      if (addedIn && addedOut) toast(`${addedIn} entrada(s) e ${addedOut} gasto(s) recorrente(s) adicionados neste mês`);
      else if (addedIn) toast(`${addedIn} entrada(s) recorrente(s) adicionada(s) neste mês`);
      else toast(`${addedOut} gasto(s) recorrente(s) adicionado(s) neste mês`);
    }
    return true;
  }
  return false;
}

/* números que "rolam" até o novo valor */
function setMoney(el, v){
  cancelAnimationFrame(el._r);
  const from = el._v ?? v; el._v = v;
  if (prefs.reduceMotion || from === v) { el.textContent = brl(v); return; }
  const t0 = performance.now();
  const step = n => {
    const p = Math.min((n - t0) / 350, 1), e = 1 - Math.pow(1 - p, 3);
    el.textContent = brl(from + (v - from) * e);
    if (p < 1) el._r = requestAnimationFrame(step);
  };
  el._r = requestAnimationFrame(step);
}

const ICON = {
  in:'M21 18v1c0 1.1-.9 2-2 2H5c-1.11 0-2-.9-2-2V5c0-1.1.89-2 2-2h14c1.1 0 2 .9 2 2v1h-9c-1.11 0-2 .9-2 2v8c0 1.1.89 2 2 2h9zm-9-2h10V8H12v8zm4-2.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  out:'M18 17H6v-2h12v2zm0-4H6v-2h12v2zm0-4H6V7h12v2zM3 22l1.5-1.5L6 22l1.5-1.5L9 22l1.5-1.5L12 22l1.5-1.5L15 22l1.5-1.5L18 22l1.5-1.5L21 22V2l-1.5 1.5L18 2l-1.5 1.5L15 2l-1.5 1.5L12 2l-1.5 1.5L9 2 7.5 3.5 6 2 4.5 3.5 3 2v20z'
};

function closeItemMenus(){
  document.querySelectorAll('li.menu-open').forEach(el => {
    el.classList.remove('menu-open');
    const b = el.querySelector('.more-btn');
    if (b) b.setAttribute('aria-expanded', 'false');
  });
}
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('li .actions')) closeItemMenus();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeItemMenus();
});

function renderList(kind, ul){
  let list = monthItems(kind);
  if (kind === 'out' && filter !== 'all') list = list.filter(i => i.type === filter);

  if (prefs[kind + 'End']){
    const isAtBottom = item => item.paid && !pendingSettle.has(item.id);
    list = [...list.filter(i => !isAtBottom(i)), ...list.filter(i => isAtBottom(i))];
  }

  const targetYm = curKey();
  const t = todayStr();
  const sig = JSON.stringify({
    items: list.map(i => [
      i.id, i.desc, i.val, i.date, i.purchaseDate || '', i.type || '', i.cardId || '', i.rolloverFrom || '',
      !!i.paid, !!i.fixed, repeatRuleSig(i.repeat), i.instCur || 0, i.instTot || 0,
      !i.paid && (i.date < t || (i.viewMonth && i.date.slice(0,7) < i.viewMonth)),
      pendingSettle.has(i.id), i.id === editing, i.id === flashId, i.id === popId
    ]),
    cards: kind === 'out' ? cards : [],
    cp: kind === 'out' ? cardPayments : {},
    exp: kind === 'out' ? Array.from(expandedCardGroups) : []
  });
  if (ul._sig === sig) return;
  ul._sig = sig;

  const active = document.activeElement;
  const focusCtx = (active && ul.contains(active) && active.closest('li[data-id]'))
    ? { id: active.closest('li[data-id]').dataset.id, cls: active.className || active.tagName }
    : null;

  const cardGroupsBox = kind === 'out' ? $('cardGroupsOut') : null;
  if (cardGroupsBox) cardGroupsBox.innerHTML = '';
  ul.innerHTML = '';

  if (!list.length){
    const e = mk('div','empty');
    e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON[kind] + '"/></svg>';
    e.append(mk('div','', kind === 'in' ? 'Nenhuma entrada por aqui ainda. Que tal começar pelo salário?' : 'Nada por aqui. Clique em + acima para adicionar.'));
    ul.append(e);
    return;
  }

  // Agrupa gastos de crédito associados a cartões cadastrados em blocos expansíveis estilo Apple Notes
  if (kind === 'out' && cards.length){
    const validCardMap = new Map(cards.map(c => [String(c.id), c]));
    const groupedByCard = new Map();
    const standalone = [];

    for (const item of list){
      const cid = item.cardId ? String(item.cardId) : '';
      if (item.type === 'cred' && cid && validCardMap.has(cid)){
        if (!groupedByCard.has(cid)) groupedByCard.set(cid, []);
        groupedByCard.get(cid).push(item);
      } else {
        standalone.push(item);
      }
    }

    for (const card of cards){
      const cardIdStr = String(card.id);
      const groupItems = groupedByCard.get(cardIdStr);
      if (!groupItems || !groupItems.length) continue;

      const mBill = getCardBillMetrics(card.id, targetYm, groupItems);
      const totalBill = mBill.totalBill;
      const paidAmt = mBill.paidAmt;
      const rolledAmt = mBill.rolledAmt;
      const remaining = mBill.remainingHere;
      const hasRoll = mBill.hasRollover;
      const isFullyPaid = mBill.isFullyPaid;
      const isSettledByRoll = !isFullyPaid && mBill.isSettledHere && hasRoll;
      const isPartial = !mBill.isSettledHere && (paidAmt > 0 || hasRoll);
      const isRolled = hasRoll;
      const isExpanded = expandedCardGroups.has(card.id);

      const groupDiv = mk('div', `cc-group ${isExpanded ? 'expanded' : ''} ${isFullyPaid ? 'done' : ''} ${isSettledByRoll ? 'rolled-dimmed' : ''}`);
      const dueMonthStr = pad(ym.m + 1);
      const subText = isFullyPaid
        ? `vence dia ${pad(card.dueDay)}/${dueMonthStr} · fatura paga`
        : isSettledByRoll
          ? (paidAmt > 0
              ? `pago ${brl(paidAmt)} · restante (${brl(rolledAmt)}) no próx. mês`
              : `${brl(rolledAmt)} jogados p/ o próx. mês`)
          : (hasRoll && paidAmt > 0)
            ? `pago ${brl(paidAmt)} · ${brl(rolledAmt)} no próx. mês · faltam ${brl(remaining)}`
            : hasRoll
              ? `${brl(rolledAmt)} no próx. mês · faltam ${brl(remaining)} neste mês`
              : isPartial
                ? `vence dia ${pad(card.dueDay)}/${dueMonthStr} · pago ${brl(paidAmt)} de ${brl(totalBill)}`
                : `vence dia ${pad(card.dueDay)}/${dueMonthStr} · ${groupItems.length} compra(s)`;

      const childrenHtml = groupItems.map(ch => {
        const refDate = ch.purchaseDate || ch.date;
        const [, cm, cd] = refDate.split('-');
        const instPill = (ch.instTot && ch.instTot > 1) ? ` <span class="pill inst">${ch.instCur || 1}/${ch.instTot}</span>` : '';
        const repLabelCh = ch.repeat ? formatRepeatBadge(ch.repeat) : (ch.fixed ? 'Mensal' : '');
        const fixPill = repLabelCh ? ` <span class="pill fix">${chatEsc(repLabelCh)}</span>` : '';
        const rollPill = ch.rolloverFrom ? ` <span class="pill part">fatura anterior</span>` : '';
        const isEditChild = ch.id === editing;
        return `
          <div class="cc-child ${isEditChild ? 'edit' : ''}">
            <div class="cc-child-left">
              <b>${chatEsc(ch.desc)}${instPill}${fixPill}${rollPill}</b>
              <small>${ch.rolloverFrom ? 'saldo transferido' : `compra dia ${cd}/${cm}`}</small>
            </div>
            <div class="cc-child-right">
              <span class="cc-child-val">${brl(ch.val)}</span>
              <button type="button" class="cc-child-act" data-cc-edit-item="${ch.id}" title="Editar compra">✎</button>
              <button type="button" class="cc-child-act del" data-cc-del-item="${ch.id}" title="Excluir compra">✕</button>
            </div>
          </div>
        `;
      }).join('');

      const partialBarHtml = (isPartial || isSettledByRoll) ? `
        <div class="cc-partial-bar">
          <span>${isSettledByRoll
            ? `Saldo de ${brl(rolledAmt)} enviado para o mês seguinte (nada pendente neste mês).`
            : hasRoll
              ? `Faltam ${brl(remaining)} neste mês (${brl(rolledAmt)} já enviados para o próx. mês).`
              : `Faltam ${brl(remaining)} (vai para o mês seguinte após o dia ${card.dueDay}).`}</span>
          ${remaining > 0 ? `<button type="button" class="btn-pay-more" data-cc-pay-more="${card.id}">Pagar mais um pouco</button>` : ''}
        </div>
      ` : '';

      const hdrChecked = isFullyPaid || isSettledByRoll;
      const hdrDisplayVal = isFullyPaid ? totalBill : (isSettledByRoll ? rolledAmt : ((paidAmt > 0 || hasRoll) ? remaining : totalBill));
      const hdrSubLbl = isFullyPaid ? '' : (isSettledByRoll ? 'no próx. mês' : ((paidAmt > 0 || hasRoll) ? 'restante' : ''));

      groupDiv.innerHTML = `
        <div class="cc-group-hdr">
          <label class="chk ${isPartial ? 'cc-partial' : ''}" title="Marcar pagamento da fatura">
            <input type="checkbox" data-cc-chk="${chatEsc(cardIdStr)}" ${hdrChecked ? 'checked' : ''}>
            <span class="box"></span>
          </label>
          <button type="button" class="cc-expand-btn" data-cc-toggle="${card.id}" aria-expanded="${isExpanded}">
            <svg class="cc-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            <div style="min-width:0;flex:1">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="cc-dot" style="background:${card.color || '#a855f7'}"></span>
                <span class="cc-title">${chatEsc(card.name)}</span>
                ${isPartial ? '<span class="pill part">Parcial</span>' : ''}
                ${hasRoll ? `<span class="pill rolled">${isSettledByRoll ? 'No próx. mês' : `+${brl(rolledAmt)} próx. mês`}</span>` : ''}
              </div>
              <span class="cc-sub">${subText}</span>
            </div>
          </button>
          <div class="cc-tot-col">
            <b>${brl(hdrDisplayVal)}</b>
            ${hdrSubLbl ? `<small>${hdrSubLbl}</small>` : ''}
          </div>
        </div>
        <div class="cc-children-wrap">
          <div class="cc-children-inner">
            <div class="cc-notes-indent">
              ${childrenHtml}
              ${partialBarHtml}
            </div>
          </div>
        </div>
      `;

      const ccChkInp = groupDiv.querySelector('input[data-cc-chk]');
      const ccBoxSpan = groupDiv.querySelector('.chk .box');
      if (ccChkInp){
        ccChkInp.onchange = () => {
          ccChkInp.checked = hdrChecked;
          handleCardBillPaymentFlow(card, targetYm, totalBill, paidAmt, false, ccBoxSpan);
        };
      }

      const toggleBtn = groupDiv.querySelector(`[data-cc-toggle="${card.id}"]`);
      toggleBtn.onclick = () => {
        if (expandedCardGroups.has(card.id)) expandedCardGroups.delete(card.id);
        else expandedCardGroups.add(card.id);
        render();
      };

      const payMoreBtn = groupDiv.querySelector(`[data-cc-pay-more="${card.id}"]`);
      if (payMoreBtn){
        payMoreBtn.onclick = () => handleCardBillPaymentFlow(card, targetYm, totalBill, paidAmt, true, ccBoxSpan);
      }

      groupDiv.querySelectorAll('[data-cc-edit-item]').forEach(btn => {
        btn.onclick = () => {
          const targetItem = items.find(x => x.id === btn.dataset.ccEditItem);
          if (targetItem) startEdit(targetItem);
        };
      });

      groupDiv.querySelectorAll('[data-cc-del-item]').forEach(btn => {
        btn.onclick = async () => {
          const targetItem = items.find(x => x.id === btn.dataset.ccDelItem);
          if (!targetItem) return;
          let toDeleteList = [targetItem];
          if ((targetItem.instTot && targetItem.instTot > 1) || targetItem.seriesId){
            const sibs = findInstallmentSiblings(targetItem);
            if (sibs.length > 1){
              const delScope = await askInstallmentSeriesScope(
                'delete',
                targetItem.desc,
                Number(targetItem.instCur || 1),
                Number(targetItem.instTot || sibs.length),
                sibs.length,
                !(targetItem.instTot > 1) && (targetItem.repeat || targetItem.fixed)
                  ? normalizeRepeatRule(targetItem.repeat, itemOccDate(targetItem), !!targetItem.fixed)
                  : null
              );
              if (!delScope) return;
              if (delScope === 'all') toDeleteList = sibs;
            }
          }
          const delIds = new Set(toDeleteList.map(x => x.id));
          if (editing && delIds.has(editing)){ resetForms(); closePanel('cardOut'); }
          const affectedBills = new Set([`${card.id}:${targetYm}`]);
          playFeedbackSound('trash');
          toDeleteList.forEach(x => {
            if (x.cardId) affectedBills.add(`${x.cardId}:${itemViewKey(x)}`);
            if (x.rolloverFrom) affectedBills.add(x.rolloverFrom);
            moveToTrash(x);
          });
          mutate(() => {
            toDeleteList.forEach(x => {
              if (x.rolloverFrom && cardPayments[x.rolloverFrom]){
                cardPayments[x.rolloverFrom].rolledOver = false;
                cardPayments[x.rolloverFrom].rolledAmount = 0;
              }
            });
            items = items.filter(x => !delIds.has(x.id));
            affectedBills.forEach(k => {
              const [cId, bYm] = k.split(':');
              syncCardItemsPaidState(cId, bYm);
            });
          }, toDeleteList.length > 1 ? `${toDeleteList.length} parcelas removidas` : 'Compra removida da fatura', true);
        };
      });

      (cardGroupsBox || ul).append(groupDiv);
    }

    list = standalone;
  }
  ul.style.display = list.length ? '' : 'none';
  for (const i of list){
    const late = !i.paid && (i.date < t || (i.viewMonth && i.date.slice(0,7) < i.viewMonth));
    const settling = pendingSettle.has(i.id);
    const li = mk('li', (i.paid ? 'done ' : '') + (late ? 'late ' : '') + (settling ? 'settling ' : '') + (i.id === editing ? 'edit ' : '') + (i.id === flashId ? 'new' : ''));
    li.dataset.id = i.id;
    const chk = mk('label','chk'), cb = mk('input'), box = mk('span','box' + (i.id === popId ? ' pop' : ''));
    cb.type = 'checkbox'; cb.checked = !!i.paid;
    cb.setAttribute('aria-label', kind === 'in' ? 'Marcar como recebido' : 'Marcar como pago');
    cb.onchange = () => {
      const checked = cb.checked;
      popId = i.id;
      cancelPendingSettle(i.id);

      if (checked){
        spawnSparkles(box);
        playFeedbackSound('paid');
        if (prefs[kind + 'End']){
          const timer = setTimeout(() => {
            pendingSettle.delete(i.id);
            render();
          }, 2000);
          pendingSettle.set(i.id, {timer});
        }
      }

      mutate(() => { i.paid = checked; });
    };
    chk.append(cb, box);

    const txt = mk('div','txt');
    const titleRow = mk('div','title-row');
    const descSpan = mk('span','desc-txt', i.desc);
    descSpan.title = i.desc;
    titleRow.append(descSpan);
    if (kind === 'out') {
      titleRow.append(mk('span','pill ' + i.type, i.type === 'cred' ? 'Crédito' : 'Débito/Pix'));
    }
    if (i.repeat || i.fixed) titleRow.append(mk('span','pill fix', formatRepeatBadge(i.repeat) || 'Mensal'));

    const [,m,d] = i.date.split('-');
    const status = i.paid ? (kind === 'in' ? ' · recebido' : ' · pago') : (late ? ' · atrasado' : '');
    txt.append(titleRow, mk('small','', d + '/' + m + status));

    const actions = mk('div','actions');
    const moreBtn = mk('button','more-btn');
    moreBtn.type = 'button';
    moreBtn.title = 'Mais opções';
    moreBtn.setAttribute('aria-label', 'Opções para ' + i.desc);
    moreBtn.setAttribute('aria-haspopup', 'menu');
    moreBtn.setAttribute('aria-expanded', 'false');
    moreBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';

    const menu = mk('div','item-menu');
    menu.setAttribute('role','menu');

    const ed = mk('button','');
    ed.type = 'button';
    ed.setAttribute('role','menuitem');
    ed.innerHTML = '<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>Editar</span>';
    ed.onclick = e => {
      e.stopPropagation();
      closeItemMenus();
      startEdit(i);
    };

    const del = mk('button','del-opt');
    del.type = 'button';
    del.setAttribute('role','menuitem');
    del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span>Excluir</span>';
    del.onclick = async e => {
      e.stopPropagation();
      closeItemMenus();
      let toDeleteList = [i];
      if ((i.instTot && i.instTot > 1) || i.seriesId){
        const sibs = findInstallmentSiblings(i);
        if (sibs.length > 1){
          const delScope = await askInstallmentSeriesScope(
            'delete',
            i.desc,
            Number(i.instCur || 1),
            Number(i.instTot || sibs.length),
            sibs.length,
            !(i.instTot > 1) && (i.repeat || i.fixed)
              ? normalizeRepeatRule(i.repeat, itemOccDate(i), !!i.fixed)
              : null
          );
          if (!delScope) return;
          if (delScope === 'all') toDeleteList = sibs;
        }
      }
      const delIds = new Set(toDeleteList.map(x => x.id));
      toDeleteList.forEach(x => cancelPendingSettle(x.id));
      if (editing && delIds.has(editing)) { resetForms(); closePanel(i.kind === 'in' ? 'cardIn' : 'cardOut'); }
      playFeedbackSound('trash');
      const run = () => {
        toDeleteList.forEach(x => moveToTrash(x));
        mutate(
          () => {
            toDeleteList.forEach(x => {
              if (x.rolloverFrom && cardPayments[x.rolloverFrom]){
                cardPayments[x.rolloverFrom].rolledOver = false;
                cardPayments[x.rolloverFrom].rolledAmount = 0;
              }
            });
            items = items.filter(x => !delIds.has(x.id));
          },
          toDeleteList.length > 1 ? `${toDeleteList.length} parcelas movidas para a lixeira` : 'Movido para a lixeira',
          true
        );
      };
      if (prefs.reduceMotion) return run();
      li.style.height = li.offsetHeight + 'px'; li.offsetHeight;
      li.classList.add('removing'); setTimeout(run, 230);
    };

    moreBtn.onclick = e => {
      e.stopPropagation();
      const willOpen = !li.classList.contains('menu-open');
      closeItemMenus();
      if (willOpen) {
        li.classList.add('menu-open');
        moreBtn.setAttribute('aria-expanded', 'true');
      }
    };

    menu.append(ed, del);
    actions.append(moreBtn, menu);

    if (i.instTot && i.instTot > 1){
      li.append(chk, txt, mk('span','pill inst', `Parcela ${i.instCur || 1}/${i.instTot}`), mk('div','val', brl(i.val)), actions);
    } else {
      li.append(chk, txt, mk('div','val', brl(i.val)), actions);
    }
    ul.append(li);
  }
  if (focusCtx){
    const targetLi = ul.querySelector(`li[data-id="${focusCtx.id}"]`);
    const targetEl = targetLi && (focusCtx.cls === 'INPUT' ? targetLi.querySelector('input') : targetLi.querySelector('button'));
    if (targetEl) targetEl.focus({preventScroll: true});
  }
}

function paintShareRing(el, parts){
  if (!el) return;
  const raw = parts.map(p => Math.abs(Number(p.value) || 0));
  const total = raw.reduce((a, b) => a + b, 0);
  if (total <= 0){
    el.style.background = 'color-mix(in srgb, var(--muted) 22%, transparent)';
    return;
  }
  const MIN = 0.045;
  let w = raw.map(v => v / total);
  const extra = w.reduce((a, x, i) => a + (raw[i] > 0 && x < MIN ? MIN - x : 0), 0);
  if (extra > 0){
    const donors = w.map((x, i) => (raw[i] > 0 && x > MIN ? x - MIN : 0));
    const donorSum = donors.reduce((a, b) => a + b, 0);
    w = w.map((x, i) => {
      if (raw[i] <= 0) return 0;
      if (x < MIN) return MIN;
      return donorSum ? x - extra * (donors[i] / donorSum) : x;
    });
  }
  let acc = 0;
  const stops = [];
  w.forEach((x, i) => {
    if (x <= 0) return;
    const a = (acc * 100).toFixed(2);
    acc += x;
    stops.push(`${parts[i].color} ${a}% ${(acc * 100).toFixed(2)}%`);
  });
  el.style.background = `conic-gradient(${stops.join(',')})`;
}

function render(){
  const first = new Map();
  document.querySelectorAll('li[data-id]').forEach(l => first.set(l.dataset.id, l.getBoundingClientRect().top));

  $('month').textContent = new Date(ym.y, ym.m, 1).toLocaleDateString('pt-BR', {month:'long', year:'numeric'});
  document.documentElement.classList.toggle('off-month', ym.y !== now.getFullYear() || ym.m !== now.getMonth());
  if (typeof syncFormMonthNotices === 'function') syncFormMonthNotices();
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  document.querySelectorAll('input[data-pref]').forEach(cb => { cb.checked = !!prefs[cb.dataset.pref]; });
  if ($('mobAllEnd')) $('mobAllEnd').checked = !!(prefs.inEnd && prefs.outEnd);

  const ins = monthItems('in'), outs = monthItems('out');
  const validCardIds = new Set(cards.map(c => c.id));
  let rolledOutSum = 0;
  let cardsPaidSum = 0;
  for (const c of cards){
    const cItems = outs.filter(i => i.type === 'cred' && String(i.cardId) === String(c.id));
    if (!cItems.length) continue;
    const m = getCardBillMetrics(c.id, curKey(), cItems);
    rolledOutSum += m.rolledAmt;
    cardsPaidSum += m.paidAmt;
  }
  rolledOutSum = Math.round(rolledOutSum * 100) / 100;
  cardsPaidSum = Math.round(cardsPaidSum * 100) / 100;

  const tIn = sum(ins);
  const tOut = Math.max(0, Math.round((sum(outs) - rolledOutSum) * 100) / 100);
  const deb = sum(outs.filter(i => i.type !== 'cred'));
  const cred = Math.max(0, Math.round((sum(outs.filter(i => i.type === 'cred')) - rolledOutSum) * 100) / 100);
  const got = sum(ins.filter(i => i.paid));
  const standalonePaid = sum(outs.filter(i => !(i.type === 'cred' && i.cardId && validCardIds.has(i.cardId)) && i.paid));
  const paid = Math.round((standalonePaid + cardsPaidSum) * 100) / 100;

  setMoney($('tIn'), tIn); setMoney($('tOut'), tOut);
  renderList('in', $('listIn'));
  renderList('out', $('listOut'));
  flashId = null; popId = null;

  const sobra = Math.round((tIn - tOut) * 100) / 100;
  setMoney($('sobra'), sobra);
  $('sobra').classList.toggle('neg', sobra < 0);
  const pct = tIn ? tOut / tIn * 100 : (tOut ? 100 : 0);
  $('bar').style.width = Math.min(pct, 100) + '%';
  $('bar').classList.toggle('over', pct > 100);
  $('barNote').textContent = tIn || tOut ? Math.round(pct) + '% das entradas vão para gastos' + (pct > 100 ? ' — acima da renda!' : '') : '';
  setMoney($('rIn'), tIn); setMoney($('rDeb'), deb); setMoney($('rCred'), cred);
  setMoney($('rGot'), got); setMoney($('rPaid'), paid);
  const hand = Math.round((got - paid) * 100) / 100;
  setMoney($('rHand'), hand);
  $('rHand').className = hand >= 0 ? 'pos' : 'neg';
  const handDot = $('rHand') && $('rHand').parentElement.querySelector('.seg-dot');
  if (handDot) handDot.style.setProperty('--c', hand >= 0 ? 'var(--seg-hand)' : 'var(--red)');
  paintShareRing($('ringPrev'), [
    { color: 'var(--seg-in)', value: tIn },
    { color: 'var(--seg-deb)', value: deb },
    { color: 'var(--seg-cred)', value: cred }
  ]);
  paintShareRing($('ringDone'), [
    { color: 'var(--seg-got)', value: got },
    { color: 'var(--seg-paid)', value: paid },
    { color: hand >= 0 ? 'var(--seg-hand)' : 'var(--red)', value: hand }
  ]);
  if (typeof updateChatPinnedSummary === 'function') updateChatPinnedSummary();
  if (typeof syncAllChatReceiptsWithItems === 'function') syncAllChatReceiptsWithItems();

  if (!prefs.reduceMotion) document.querySelectorAll('li[data-id]').forEach(l => {
    const o = first.get(l.dataset.id); if (o == null) return;
    const dy = o - l.getBoundingClientRect().top;
    if (Math.abs(dy) > 1 && l.animate) {
      l.animate([{transform:`translateY(${dy}px)`},{transform:'none'}], {duration:450, easing:'cubic-bezier(.22,1,.36,1)'});
    }
  });
}

/* ---------- aviso rápido de lançamento fora do mês atual ---------- */
function realTodayYm(){
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth() };
}

function shortMonthLabel(y, m, refY){
  const raw = new Date(y, m, 1).toLocaleDateString('pt-BR', { month: 'long' });
  const cap = raw.charAt(0).toUpperCase() + raw.slice(1);
  return y !== refY ? `${cap}/${String(y).slice(-2)}` : cap;
}

function syncFormMonthNotices(){
  const real = realTodayYm();
  const isDiff = (ym.y !== real.y || ym.m !== real.m);
  const viewedLbl = shortMonthLabel(ym.y, ym.m, real.y);
  const realCap = shortMonthLabel(real.y, real.m, real.y);
  ['in', 'out'].forEach(p => {
    const box = $(p + 'MonthNotice');
    const lbl = $(p + 'MonthNoticeLbl');
    if (!box || !lbl) return;
    box.hidden = !isDiff;
    if (isDiff){
      lbl.innerHTML = `Lançando em <b>${viewedLbl}</b>`;
      const btn = box.querySelector('[data-go-today]');
      if (btn) btn.textContent = `Ir p/ ${realCap}`;
    }
  });
}

document.querySelectorAll('[data-go-today]').forEach(btn => {
  btn.onclick = () => {
    const targetCardId = btn.dataset.goToday;
    const card = $(targetCardId);
    const f = card?.querySelector('form');
    const savedDesc = f?.desc?.value || '';
    const savedVal = f?.val?.value || '';
    const real = realTodayYm();
    goToMonth(real.y, real.m);
    openPanel(targetCardId, true);
    if (f){
      if (savedDesc) f.desc.value = savedDesc;
      if (savedVal) f.val.value = savedVal;
      if (targetCardId === 'cardIn') syncInFormExtras();
      else syncOutFormExtras();
    }
    toast(`Mês alterado para ${shortMonthLabel(real.y, real.m, real.y)}`);
  };
});

/* ---------- controle de expandir/recolher painéis ---------- */
function openPanel(cardId, focusInput = true){
  syncFormMonthNotices();
  const card = $(cardId);
  card.classList.add('open');
  if (focusInput) setTimeout(() => card.querySelector('input[name="desc"]')?.focus(), 140);
}

function closePanel(cardId){
  if (typeof closeFixedFreqPopover === 'function') closeFixedFreqPopover();
  if (typeof closeCustomSelectPopover === 'function') closeCustomSelectPopover(false);
  const card = $(cardId);
  if (!card) return;
  if (document.activeElement && card.contains(document.activeElement) && typeof document.activeElement.blur === 'function'){
    document.activeElement.blur();
  }
  const f = card.querySelector('form');
  f.reset();
  f.date.value = defaultDate();
  const subBtn = f.querySelector('button[type="submit"]');
  if (subBtn) subBtn.textContent = 'Adicionar';
  if (cardId === 'cardIn' && typeof inRepeatCtrl !== 'undefined'){
    inRepeatCtrl.reset();
    if (inInstChk) inInstChk.checked = false;
    if (inInstCur) inInstCur.value = '1';
    if (inInstTot) inInstTot.value = '2';
    syncInFormExtras();
  } else if (cardId === 'cardOut' && typeof outRepeatCtrl !== 'undefined'){
    outRepeatCtrl.reset();
    if (outInstChk) outInstChk.checked = false;
    if (outInstCur) outInstCur.value = '1';
    if (outInstTot) outInstTot.value = '2';
    renderOutCardSelect(false);
    syncOutFormExtras();
  }
  card.classList.remove('editing', 'open');
  if (editing) { editing = null; render(); }
}

document.querySelectorAll('[data-open]').forEach(btn => {
  btn.onclick = () => openPanel(btn.dataset.open, true);
});
document.querySelectorAll('[data-close]').forEach(btn => {
  btn.onclick = () => closePanel(btn.dataset.close);
});

/* ---------- formulários e controle de repetição ("Se repete") ---------- */
const forms = document.querySelectorAll('form[data-kind]');

const FIXED_FREQ_OPTIONS = [
  { value: 'weekly', label: 'Semanal', ico: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>' },
  { value: 'monthly', label: 'Mensal', ico: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>' },
  { value: 'custom', label: 'Personalizado', ico: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>' }
];

let activeFixedPopoverCtrl = null;
const fixedFreqPopover = document.createElement('div');
fixedFreqPopover.className = 'cselect-popover';
fixedFreqPopover.setAttribute('role', 'listbox');
fixedFreqPopover.hidden = true;
document.body.appendChild(fixedFreqPopover);

function closeFixedFreqPopover(){
  if (activeFixedPopoverCtrl){
    const prevBtn = activeFixedPopoverCtrl.getBtn();
    if (prevBtn) prevBtn.setAttribute('aria-expanded', 'false');
    activeFixedPopoverCtrl = null;
  }
  fixedFreqPopover.classList.remove('open');
  fixedFreqPopover.hidden = true;
}

document.addEventListener('pointerdown', e => {
  if (!fixedFreqPopover.hidden && !e.target.closest('.cselect-popover') && !e.target.closest('.f-fixed-freq-btn')){
    closeFixedFreqPopover();
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !fixedFreqPopover.hidden){
    const btn = activeFixedPopoverCtrl?.getBtn();
    closeFixedFreqPopover();
    if (btn) btn.focus();
  }
});
window.addEventListener('resize', () => {
  if (!fixedFreqPopover.hidden && activeFixedPopoverCtrl) activeFixedPopoverCtrl.positionPopover();
});
window.addEventListener('scroll', () => {
  if (!fixedFreqPopover.hidden && activeFixedPopoverCtrl) activeFixedPopoverCtrl.positionPopover();
}, true);

let activeCustomRepeatModalCtx = null;

function getCustomModalSelectedDays(){
  const box = $('crDays');
  if (!box) return [];
  return Array.from(box.querySelectorAll('.rep-day-btn.on'))
    .map(b => Number(b.dataset.dow))
    .filter(n => Number.isInteger(n) && n >= 0 && n <= 6)
    .sort((a, b) => a - b);
}

function setCustomModalSelectedDays(daysArr){
  const box = $('crDays');
  if (!box) return;
  const set = new Set((daysArr || []).map(Number));
  box.querySelectorAll('.rep-day-btn').forEach(btn => {
    btn.classList.toggle('on', set.has(Number(btn.dataset.dow)));
  });
}

function syncCustomRepeatModalUI(){
  if (!activeCustomRepeatModalCtx) return;
  const anchorDate = activeCustomRepeatModalCtx.getAnchorDate() || defaultDate();
  const unit = $('crUnit')?.value || 'week';
  const interval = Math.min(365, Math.max(1, parseInt($('crInterval')?.value || '1', 10) || 1));
  const daysWrap = $('crDaysWrap');
  if (daysWrap) daysWrap.hidden = (unit !== 'week');
  if (unit === 'week' && getCustomModalSelectedDays().length === 0){
    const [ay, am, ad] = anchorDate.split('-').map(Number);
    setCustomModalSelectedDays([new Date(Date.UTC(ay, am - 1, ad)).getUTCDay()]);
  }
  const hasEndDate = $('crEndType')?.value === 'date';
  const endWrap = $('crEndDateWrap');
  const endInp = $('crEndDate');
  if (endWrap) endWrap.hidden = !hasEndDate;
  if (hasEndDate && endInp && !endInp.value){
    endInp.value = addMonthsToDateStr(anchorDate, 3);
  }
  const until = (hasEndDate && endInp && /^\d{4}-\d{2}-\d{2}$/.test(endInp.value)) ? endInp.value : null;
  const daysOfWeek = unit === 'week' ? getCustomModalSelectedDays() : null;
  const previewRule = normalizeRepeatRule({ freq: 'custom', interval, unit, daysOfWeek, until, anchorDate }, anchorDate, false);
  const sumTxt = $('crSummaryTxt');
  if (sumTxt) sumTxt.textContent = formatRepeatSummary(previewRule);
}

function openCustomRepeatModal(ctx){
  const modal = $('customRepeatModal');
  if (!modal) return;
  activeCustomRepeatModalCtx = ctx;
  const anchorDate = ctx.getAnchorDate() || defaultDate();
  const draft = ctx.initialDraft;

  if ($('crUnit')) $('crUnit').value = draft.unit || 'week';
  if ($('crInterval')) $('crInterval').value = String(draft.interval || 2);
  if (Array.isArray(draft.daysOfWeek) && draft.daysOfWeek.length){
    setCustomModalSelectedDays(draft.daysOfWeek);
  } else {
    const [ay, am, ad] = anchorDate.split('-').map(Number);
    setCustomModalSelectedDays([new Date(Date.UTC(ay, am - 1, ad)).getUTCDay()]);
  }
  if ($('crEndType')) $('crEndType').value = draft.endType || 'never';
  if ($('crEndDate')) $('crEndDate').value = draft.endDate || '';

  if (typeof syncCustomSelect === 'function'){
    syncCustomSelect('crUnit');
    syncCustomSelect('crEndType');
  }
  syncCustomRepeatModalUI();
  modal.classList.add('show');
  setTimeout(() => $('crInterval')?.focus(), 50);
}

function closeCustomRepeatModal(confirmed = false){
  if (typeof closeCustomSelectPopover === 'function') closeCustomSelectPopover(false);
  const modal = $('customRepeatModal');
  if (modal) modal.classList.remove('show');
  const ctx = activeCustomRepeatModalCtx;
  activeCustomRepeatModalCtx = null;
  if (!ctx) return;

  if (confirmed){
    const unit = $('crUnit')?.value || 'week';
    const interval = Math.min(365, Math.max(1, parseInt($('crInterval')?.value || '1', 10) || 1));
    const daysOfWeek = unit === 'week' ? getCustomModalSelectedDays() : [];
    const endType = $('crEndType')?.value || 'never';
    const endDate = (endType === 'date' && $('crEndDate')?.value) ? $('crEndDate').value : '';
    ctx.onConfirm({ unit, interval, daysOfWeek, endType, endDate });
  } else {
    ctx.onCancel();
  }
}

if ($('closeCustomRepeatModal')) $('closeCustomRepeatModal').onclick = () => closeCustomRepeatModal(false);
if ($('cancelCustomRepeatBtn')) $('cancelCustomRepeatBtn').onclick = () => closeCustomRepeatModal(false);
if ($('confirmCustomRepeatBtn')) $('confirmCustomRepeatBtn').onclick = () => closeCustomRepeatModal(true);
if ($('customRepeatModal')) $('customRepeatModal').onclick = e => {
  if (e.target === $('customRepeatModal')) closeCustomRepeatModal(false);
};
if ($('crUnit')) $('crUnit').onchange = syncCustomRepeatModalUI;
if ($('crInterval')) $('crInterval').oninput = syncCustomRepeatModalUI;
if ($('crEndType')) $('crEndType').onchange = syncCustomRepeatModalUI;
if ($('crEndDate')) $('crEndDate').onchange = syncCustomRepeatModalUI;
if ($('crDays')) $('crDays').onclick = e => {
  const btn = e.target.closest('.rep-day-btn');
  if (!btn) return;
  btn.classList.toggle('on');
  if (getCustomModalSelectedDays().length === 0) btn.classList.add('on');
  syncCustomRepeatModalUI();
};

function createRepeatFormController(prefix, getAnchorDateFn, onChangeExtra){
  const freqSel = $(prefix + 'RepeatFreq');
  const fixedChk = $(prefix + 'FixedChk');
  const fixedSelRow = $(prefix + 'FixedSelRow');
  const fixedFreqBtn = $(prefix + 'FixedFreqBtn');
  const fixedFreqIco = $(prefix + 'FixedFreqIco');
  const fixedFreqLbl = $(prefix + 'FixedFreqLbl');
  const panel = $(prefix + 'RepeatPanel');
  const summaryEl = $(prefix + 'RepeatSummary');
  const toggleBtn = $(prefix + 'RepeatToggleBtn');

  let customState = {
    unit: 'week',
    interval: 2,
    daysOfWeek: [],
    endType: 'never',
    endDate: '',
    touched: false
  };
  let lastNonCustomFreq = freqSel ? freqSel.value : 'never';

  function ensureDefaultDow(){
    if (customState.daysOfWeek.length === 0){
      const aDate = getAnchorDateFn() || defaultDate();
      const [ay, am, ad] = aDate.split('-').map(Number);
      customState.daysOfWeek = [new Date(Date.UTC(ay, am - 1, ad)).getUTCDay()];
    }
  }

  function snapshotState(){
    return {
      freq: freqSel ? freqSel.value : 'never',
      custom: {
        ...customState,
        daysOfWeek: [...customState.daysOfWeek]
      }
    };
  }

  function restoreSnapshot(snap){
    if (!freqSel || !snap) return;
    freqSel.value = snap.freq;
    if (snap.freq !== 'custom') lastNonCustomFreq = snap.freq;
    if (fixedChk) fixedChk.checked = (snap.freq !== 'never');
    customState = {
      ...snap.custom,
      daysOfWeek: [...(snap.custom.daysOfWeek || [])]
    };
    if (typeof syncCustomSelect === 'function') syncCustomSelect(freqSel);
    sync();
    if (onChangeExtra) onChangeExtra();
  }

  function getRule(){
    if (!freqSel || freqSel.value === 'never') return null;
    const freq = freqSel.value;
    const anchorDate = getAnchorDateFn() || defaultDate();
    const until = (customState.endType === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(customState.endDate))
      ? customState.endDate
      : null;
    if (freq === 'weekly'){
      return { freq: 'weekly', interval: 1, unit: 'week', daysOfWeek: null, until: null, anchorDate };
    }
    if (freq === 'monthly'){
      return { freq: 'monthly', interval: 1, unit: 'month', daysOfWeek: null, until: null, anchorDate };
    }
    if (customState.unit === 'week') ensureDefaultDow();
    const daysOfWeek = customState.unit === 'week' ? [...customState.daysOfWeek] : null;
    return normalizeRepeatRule({
      freq: 'custom',
      interval: customState.interval,
      unit: customState.unit,
      daysOfWeek,
      until,
      anchorDate
    }, anchorDate, false);
  }

  function syncFixedFreqButton(){
    if (!freqSel) return;
    const val = freqSel.value === 'never' ? 'monthly' : freqSel.value;
    const opt = FIXED_FREQ_OPTIONS.find(o => o.value === val) || FIXED_FREQ_OPTIONS[1];
    if (fixedFreqIco) fixedFreqIco.innerHTML = opt.ico;
    if (fixedFreqLbl) fixedFreqLbl.textContent = opt.label;
  }

  function positionPopover(){
    if (!fixedFreqBtn || fixedFreqPopover.hidden) return;
    const rect = fixedFreqBtn.getBoundingClientRect();
    const popRect = fixedFreqPopover.getBoundingClientRect();
    const popW = Math.max(rect.width, popRect.width || 196);
    const popH = popRect.height || 136;
    const margin = 10;
    let left = rect.left;
    if (left + popW > window.innerWidth - margin) left = window.innerWidth - margin - popW;
    if (left < margin) left = margin;

    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    let top;
    if (spaceBelow < popH && spaceAbove > spaceBelow){
      top = Math.max(margin, rect.top - popH - 6);
      fixedFreqPopover.classList.add('flip-up');
    } else {
      top = Math.min(window.innerHeight - popH - margin, rect.bottom + 6);
      fixedFreqPopover.classList.remove('flip-up');
    }
    fixedFreqPopover.style.width = rect.width + 'px';
    fixedFreqPopover.style.left = left + 'px';
    fixedFreqPopover.style.top = top + 'px';
  }

  function launchCustomModal(prevSnap){
    const anchorDate = getAnchorDateFn() || defaultDate();
    const [ay, am, ad] = anchorDate.split('-').map(Number);
    const anchorDow = new Date(Date.UTC(ay, am - 1, ad)).getUTCDay();
    const initialDraft = customState.touched
      ? {
          unit: customState.unit,
          interval: customState.interval,
          daysOfWeek: customState.daysOfWeek.length ? [...customState.daysOfWeek] : [anchorDow],
          endType: customState.endType,
          endDate: customState.endDate
        }
      : {
          unit: 'week',
          interval: 2,
          daysOfWeek: [anchorDow],
          endType: 'never',
          endDate: ''
        };

    openCustomRepeatModal({
      getAnchorDate: getAnchorDateFn,
      initialDraft,
      onConfirm: res => {
        customState = {
          unit: res.unit,
          interval: res.interval,
          daysOfWeek: [...(res.daysOfWeek || [])],
          endType: res.endType,
          endDate: res.endDate,
          touched: true
        };
        if (freqSel) freqSel.value = 'custom';
        if (fixedChk) fixedChk.checked = true;
        if (typeof syncCustomSelect === 'function' && freqSel) syncCustomSelect(freqSel);
        sync();
        if (onChangeExtra) onChangeExtra();
      },
      onCancel: () => {
        restoreSnapshot(prevSnap);
      }
    });
  }

  function selectFreqValue(newVal){
    if (!freqSel) return;
    if (newVal === 'custom'){
      const prevSnap = snapshotState();
      launchCustomModal(prevSnap);
      return;
    }
    freqSel.value = newVal;
    lastNonCustomFreq = newVal;
    if (fixedChk) fixedChk.checked = (newVal !== 'never');
    sync();
    if (onChangeExtra) onChangeExtra();
  }

  function openPopover(){
    if (!fixedFreqBtn || !freqSel) return;
    if (activeFixedPopoverCtrl === ctrlObj && !fixedFreqPopover.hidden){
      closeFixedFreqPopover();
      return;
    }
    closeFixedFreqPopover();
    activeFixedPopoverCtrl = ctrlObj;
    const curVal = freqSel.value === 'never' ? 'monthly' : freqSel.value;
    fixedFreqPopover.innerHTML = FIXED_FREQ_OPTIONS.map(opt => {
      const sel = opt.value === curVal;
      return `<button type="button" class="cselect-opt ${sel ? 'selected' : ''}" role="option" aria-selected="${sel}" data-freq-opt="${opt.value}">
        <span class="cselect-opt-left">
          <span class="cselect-opt-ico">${opt.ico}</span>
          <span class="cselect-opt-lbl">${opt.label}</span>
        </span>
        <svg class="cselect-opt-chk" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
      </button>`;
    }).join('');
    fixedFreqPopover.querySelectorAll('[data-freq-opt]').forEach(optBtn => {
      optBtn.onclick = e => {
        e.stopPropagation();
        const chosen = optBtn.dataset.freqOpt;
        closeFixedFreqPopover();
        selectFreqValue(chosen);
      };
    });
    fixedFreqBtn.setAttribute('aria-expanded', 'true');
    fixedFreqPopover.hidden = false;
    positionPopover();
    requestAnimationFrame(() => {
      fixedFreqPopover.classList.add('open');
      positionPopover();
    });
  }

  function sync(){
    if (!freqSel) return;
    const freq = freqSel.value;
    const isActive = freq !== 'never';
    if (freq !== 'custom') lastNonCustomFreq = freq;
    if (fixedChk) fixedChk.checked = isActive;
    if (fixedSelRow) fixedSelRow.hidden = !isActive;
    syncFixedFreqButton();

    if (!panel) return;
    const isCustom = freq === 'custom';
    if (!isActive || !isCustom){
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    if (customState.unit === 'week') ensureDefaultDow();

    const rule = getRule();
    if (summaryEl){
      const span = summaryEl.querySelector('span');
      if (span) span.textContent = formatRepeatSummary(rule);
    }
  }

  function setFromRule(rule, anchorDate){
    if (!freqSel) return;
    if (!rule){
      freqSel.value = 'never';
      lastNonCustomFreq = 'never';
      if (fixedChk) fixedChk.checked = false;
      customState = { unit: 'week', interval: 2, daysOfWeek: [], endType: 'never', endDate: '', touched: false };
      if (typeof syncCustomSelect === 'function') syncCustomSelect(freqSel);
      sync();
      return;
    }
    const rFreq = rule.freq || 'monthly';
    freqSel.value = rFreq;
    if (rFreq !== 'custom') lastNonCustomFreq = rFreq;
    if (fixedChk) fixedChk.checked = true;

    let dows = [];
    if (Array.isArray(rule.daysOfWeek) && rule.daysOfWeek.length){
      dows = [...rule.daysOfWeek];
    } else if (anchorDate){
      const [ay, am, ad] = anchorDate.split('-').map(Number);
      dows = [new Date(Date.UTC(ay, am - 1, ad)).getUTCDay()];
    }
    customState = {
      unit: rule.unit || (rFreq === 'custom' ? 'week' : 'month'),
      interval: rule.interval || (rFreq === 'custom' ? 2 : 1),
      daysOfWeek: dows,
      endType: rule.until ? 'date' : 'never',
      endDate: rule.until || '',
      touched: rFreq === 'custom' || !!rule.until
    };
    if (typeof syncCustomSelect === 'function') syncCustomSelect(freqSel);
    sync();
  }

  if (fixedChk){
    fixedChk.onchange = () => {
      if (activeFixedPopoverCtrl === ctrlObj) closeFixedFreqPopover();
      if (fixedChk.checked){
        freqSel.value = 'monthly';
        lastNonCustomFreq = 'monthly';
      } else {
        freqSel.value = 'never';
        lastNonCustomFreq = 'never';
      }
      sync();
      if (onChangeExtra) onChangeExtra();
    };
  }
  if (fixedFreqBtn){
    fixedFreqBtn.onclick = e => {
      e.stopPropagation();
      openPopover();
    };
  }
  if (freqSel && !fixedFreqBtn){
    freqSel.addEventListener('change', () => {
      if (freqSel.value === 'custom'){
        const prevSnap = {
          freq: lastNonCustomFreq || 'never',
          custom: { ...customState, daysOfWeek: [...customState.daysOfWeek] }
        };
        launchCustomModal(prevSnap);
      } else {
        lastNonCustomFreq = freqSel.value;
        sync();
        if (onChangeExtra) onChangeExtra();
      }
    });
  }
  if (panel){
    panel.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      launchCustomModal(snapshotState());
    };
  }
  if (toggleBtn){
    toggleBtn.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      launchCustomModal(snapshotState());
    };
  }

  const ctrlObj = {
    getFreq: () => (freqSel ? freqSel.value : 'never'),
    isRepeating: () => !!(freqSel && freqSel.value !== 'never'),
    getRule,
    setFromRule,
    sync,
    getBtn: () => fixedFreqBtn,
    positionPopover,
    reset: () => {
      if (activeFixedPopoverCtrl === ctrlObj) closeFixedFreqPopover();
      setFromRule(null, null);
    }
  };
  return ctrlObj;
}

const inInstChk = $('inInstChk');
const inInstRow = $('inInstRow');
const inInstCur = $('inInstCur');
const inInstTot = $('inInstTot');
const inValLabel = $('inValLabel');
const inInstHint = $('inInstHint');
const inValInput = document.querySelector('form[data-kind="in"] input[name="val"]');
bindMoneyInput(inValInput);
let inInstBaseTotal = null;
let inInstLastTot = null;

function divideTotalForInstallments(totalVal, totParcels){
  const n = Math.max(1, parseInt(totParcels, 10) || 1);
  return Math.round((Number(totalVal) / n) * 100) / 100;
}

function formatInstallmentHint(totalVal, totParcels){
  const tot = Math.max(2, parseInt(totParcels, 10) || 2);
  const cleanTotal = (!isNaN(totalVal) && totalVal > 0) ? totalVal : 0;
  const perParcela = cleanTotal > 0 ? divideTotalForInstallments(cleanTotal, tot) : 0;
  return `Parcelado em ${tot}x de ${brl(perParcela)}`;
}

function onInInstallmentToggle(){
  if (inInstChk && inInstChk.checked) inRepeatCtrl.reset();
  syncInFormExtras();
}

const inRepeatCtrl = createRepeatFormController(
  'in',
  () => document.querySelector('form[data-kind="in"] input[name="date"]')?.value || defaultDate(),
  () => {
    if (inRepeatCtrl.isRepeating() && inInstChk && inInstChk.checked){
      inInstChk.checked = false;
    }
    syncInFormExtras();
  }
);

function syncInFormExtras(){
  if (!inInstRow) return;
  const isRep = inRepeatCtrl.isRepeating();
  if ($('inInstToggleWrap')) $('inInstToggleWrap').hidden = false;
  const isInst = !!(inInstChk && inInstChk.checked);
  if ($('inFixedToggleWrap')) $('inFixedToggleWrap').hidden = false;
  if (isInst && inRepeatCtrl.isRepeating()) inRepeatCtrl.reset();
  if (isRep && inInstChk) inInstChk.checked = false;
  inInstRow.hidden = !isInst;
  if (!isInst && inInstTot) inInstTot.value = '2';
  const tot = Math.max(2, parseInt(inInstTot?.value || '2', 10) || 2);
  if (inInstCur && parseInt(inInstCur.value || '1', 10) > tot) inInstCur.value = String(tot);

  if (inValLabel){
    inValLabel.textContent = 'Valor (R$)';
  }
  if (inInstHint && isInst){
    const totalTyped = readMoneyInput(inValInput);
    inInstHint.textContent = formatInstallmentHint(totalTyped, tot);
  }
  inRepeatCtrl.sync();
  if ($('inFixedSelRow')) $('inFixedSelRow').hidden = !inRepeatCtrl.isRepeating();
}

const inDateInputEl = document.querySelector('form[data-kind="in"] input[name="date"]');
if (inDateInputEl) inDateInputEl.addEventListener('change', () => inRepeatCtrl.sync());
if (inValInput) inValInput.addEventListener('input', () => {
  if (inInstChk && inInstChk.checked) syncInFormExtras();
});
if (inInstChk) inInstChk.onchange = onInInstallmentToggle;
if (inInstCur) inInstCur.oninput = syncInFormExtras;
if (inInstTot) inInstTot.oninput = syncInFormExtras;

const outPayType = $('outPayType');
const outInstChk = $('outInstChk');
const outInstRow = $('outInstRow');
const outInstCur = $('outInstCur');
const outInstTot = $('outInstTot');
const outValLabel = $('outValLabel');
const outInstHint = $('outInstHint');
const outValInput = document.querySelector('form[data-kind="out"] input[name="val"]');
bindMoneyInput(outValInput);
let outInstBaseTotal = null;
let outInstLastTot = null;

function onOutInstallmentToggle(){
  if (outInstChk && outInstChk.checked) outRepeatCtrl.reset();
  syncOutFormExtras();
}

const outRepeatCtrl = createRepeatFormController(
  'out',
  () => document.querySelector('form[data-kind="out"] input[name="date"]')?.value || defaultDate(),
  () => {
    if (outRepeatCtrl.isRepeating() && outInstChk && outInstChk.checked){
      outInstChk.checked = false;
    }
    syncOutFormExtras();
  }
);

function renderOutCardSelect(preserveVal = true){
  const sel = $('outCardId');
  if (!sel) return;
  const prev = preserveVal ? sel.value : '';
  sel.innerHTML = '';

  if (cards.length > 1){
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = 'Selecione o cartão...';
    sel.appendChild(ph);
  }

  const noCardOpt = document.createElement('option');
  noCardOpt.value = '__none__';
  noCardOpt.textContent = cards.length === 0 ? 'Sem cartão (avulso) ou cadastre →' : 'Sem cartão (crédito avulso)';
  sel.appendChild(noCardOpt);

  cards.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.name;
    sel.appendChild(opt);
  });

  if (prev && (prev === '__none__' || cards.some(c => c.id === prev))){
    sel.value = prev;
  } else if (cards.length === 1){
    sel.value = cards[0].id;
  } else if (cards.length === 0){
    sel.value = '__none__';
  } else {
    sel.value = '';
  }
  updateOutCardBillHint();
}

function updateOutCardBillHint(){
  const hint = $('outCardBillHint');
  const row = $('outCardRow');
  const sel = $('outCardId');
  if (!hint || !row || !sel || !outPayType) return;
  const isCred = outPayType.value === 'cred';
  row.hidden = !isCred;
  sel.required = isCred && cards.length > 1;
  if (!isCred){
    hint.hidden = true;
    sel.classList.remove('needs-choice');
    if (typeof syncCustomSelect === 'function') syncCustomSelect(sel);
    return;
  }
  if (sel.value === '__none__'){
    sel.classList.remove('needs-choice');
    hint.hidden = true;
    if (typeof syncCustomSelect === 'function') syncCustomSelect(sel);
    return;
  }
  const card = cards.find(c => c.id === sel.value);
  const fOut = document.querySelector('form[data-kind="out"]');
  const pDate = (fOut && fOut.date && fOut.date.value) || defaultDate();
  if (!card){
    hint.hidden = true;
    if (typeof syncCustomSelect === 'function') syncCustomSelect(sel);
    return;
  }
  sel.classList.remove('needs-choice');
  const billYm = calcCardBillingYm(pDate, card);
  const [by, bm] = billYm.split('-').map(Number);
  const mName = new Date(by, bm - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const shifted = billYm !== pDate.slice(0, 7);
  hint.hidden = false;
  hint.innerHTML = shifted
    ? `📅 Como o <b>${chatEsc(card.name)}</b> fecha dia <b>${card.closeDay}</b>, esta compra entra na fatura de <b>${mName}</b> (vence dia ${card.dueDay}).`
    : `📅 Entra na fatura de <b>${mName}</b> (fecha dia ${card.closeDay} · vence dia ${card.dueDay}).`;
  if (typeof syncCustomSelect === 'function') syncCustomSelect(sel);
}

function syncOutFormExtras(){
  if (!outPayType || !outInstRow) return;
  const isRep = outRepeatCtrl.isRepeating();
  if ($('outInstToggleWrap')) $('outInstToggleWrap').hidden = false;
  const isInst = !!(outInstChk && outInstChk.checked);
  if ($('outFixedToggleWrap')) $('outFixedToggleWrap').hidden = false;
  if (isInst && outRepeatCtrl.isRepeating()) outRepeatCtrl.reset();
  if (isRep && outInstChk) outInstChk.checked = false;
  outInstRow.hidden = !isInst;
  if (!isInst && outInstTot) outInstTot.value = '2';
  const tot = Math.max(2, parseInt(outInstTot?.value || '2', 10) || 2);
  if (outInstCur && parseInt(outInstCur.value || '1', 10) > tot) outInstCur.value = String(tot);

  if (outValLabel){
    outValLabel.textContent = 'Valor (R$)';
  }
  if (outInstHint && isInst){
    const totalTyped = readMoneyInput(outValInput);
    outInstHint.textContent = formatInstallmentHint(totalTyped, tot);
  }
  outRepeatCtrl.sync();
  if ($('outFixedSelRow')) $('outFixedSelRow').hidden = !outRepeatCtrl.isRepeating();
  updateOutCardBillHint();
}

if (outPayType) outPayType.onchange = syncOutFormExtras;
if ($('outCardId')) $('outCardId').onchange = updateOutCardBillHint;
const outDateInputEl = document.querySelector('form[data-kind="out"] input[name="date"]');
if (outDateInputEl) outDateInputEl.addEventListener('change', () => {
  outRepeatCtrl.sync();
  updateOutCardBillHint();
});
if (outValInput) outValInput.addEventListener('input', () => {
  if (outInstChk && outInstChk.checked) syncOutFormExtras();
});
if (outInstChk) outInstChk.onchange = onOutInstallmentToggle;
if (outInstCur) outInstCur.oninput = syncOutFormExtras;
if (outInstTot) outInstTot.oninput = syncOutFormExtras;

  function findInstallmentSiblings(target){
  if (!target) return [];
  if (target.seriesId){
    const bySid = items.filter(x => x.seriesId === target.seriesId && x.kind === target.kind);
    if (bySid.length > 1) return bySid;
  }
  const origTot = Number(target.instTot || 0);
  if (origTot <= 1) return [target];
  const normDesc = String(target.desc || '').trim().toLowerCase();
  const baseCur = Number(target.instCur || 1);
  const [ty, tm] = target.date.split('-').map(Number);
  const baseAbsMonth = ty * 12 + (tm - 1);

  const matched = items.filter(x => {
    if (x.kind !== target.kind) return false;
    if (Number(x.instTot || 0) !== origTot) return false;
    if (String(x.desc || '').trim().toLowerCase() !== normDesc) return false;
    const [xy, xm] = x.date.split('-').map(Number);
    const xAbsMonth = xy * 12 + (xm - 1);
    const xCur = Number(x.instCur || 1);
    return (xAbsMonth - baseAbsMonth) === (xCur - baseCur);
  });

  if (matched.length > 1){
    const sharedSid = target.seriesId || uid();
    matched.forEach(m => { m.seriesId = sharedSid; });
    return matched;
  }
  return [target];
}

function askInstallmentSeriesScope(mode, desc, curNum, totNum, countSiblings, repeatRule = null){
  return new Promise(resolve => {
    const dlg = $('seriesDialog');
    const badge = $('seriesDlgBadge');
    const title = $('seriesDlgTitle');
    const descEl = $('seriesDlgDesc');
    const btnCancel = $('seriesBtnCancel');
    const btnSingle = $('seriesBtnSingle');
    const btnAll = $('seriesBtnAll');

    const isDelete = mode === 'delete';
    const isRepeatSeries = !!repeatRule;

    if (isRepeatSeries){
      badge.textContent = `Recorrente · ${formatRepeatBadge(repeatRule)}`;
      title.textContent = isDelete
        ? `Excluir apenas esta ocorrência ou toda a série (${countSiblings})?`
        : `Atualizar esta e as próximas ocorrências de "${desc}"?`;
      descEl.innerHTML = isDelete
        ? `Se escolher <b>Todas (${countSiblings})</b>, todas as <b>${countSiblings}</b> ocorrências lançadas serão movidas para a lixeira.`
        : `O novo valor, nome, repetição e forma de pagamento serão aplicados nesta ocorrência e nas próximas (ocorrências anteriores já pagas permanecem intactas).`;
      btnSingle.textContent = 'Só esta ocorrência';
      btnAll.textContent = isDelete ? `Todas (${countSiblings})` : 'Esta e as próximas';
    } else {
      badge.textContent = `Parcela ${curNum}/${totNum}`;
      title.textContent = isDelete
        ? `Excluir apenas esta parcela ou todas as ${countSiblings}?`
        : `Atualizar todas as ${countSiblings} parcelas de "${desc}"?`;
      descEl.innerHTML = isDelete
        ? `Se escolher <b>Todas as parcelas</b>, todas as <b>${countSiblings}</b> parcelas desta série serão movidas para a lixeira.`
        : `O novo valor, nome, cartão e quantidade de parcelas serão aplicados nas demais parcelas da série (parcelas já pagas permanecem marcadas como pagas).`;
      btnSingle.textContent = 'Só esta parcela';
      btnAll.textContent = isDelete ? `Todas (${countSiblings})` : 'Todas as parcelas';
    }
    btnAll.style.background = isDelete ? '#c5221f' : '';

    const cleanup = ans => {
      dlg.classList.remove('show');
      btnAll.style.background = '';
      btnCancel.onclick = null;
      btnSingle.onclick = null;
      btnAll.onclick = null;
      dlg.onclick = null;
      document.removeEventListener('keydown', onKey);
      resolve(ans);
    };

    const onKey = e => {
      if (e.key === 'Escape') cleanup(null);
    };

    btnCancel.onclick = () => cleanup(null);
    btnSingle.onclick = () => cleanup('single');
    btnAll.onclick = () => cleanup('all');
    dlg.onclick = e => { if (e.target === dlg) cleanup(null); };
    document.addEventListener('keydown', onKey);

    dlg.classList.add('show');
    setTimeout(() => btnAll.focus(), 50);
  });
}


function resetForms(){
  editing = null;
  forms.forEach(f => {
    f.reset();
    f.date.value = defaultDate();
    const subBtn = f.querySelector('button[type="submit"]');
    if (subBtn) subBtn.textContent = 'Adicionar';
    f.closest('.card').classList.remove('editing');
  });
  inInstBaseTotal = null;
  inInstLastTot = null;
  inRepeatCtrl.reset();
  if (inInstChk) inInstChk.checked = false;
  if (inInstCur) inInstCur.value = '1';
  if (inInstTot) inInstTot.value = '2';
  syncInFormExtras();

  outInstBaseTotal = null;
  outInstLastTot = null;
  outRepeatCtrl.reset();
  if (outInstChk) outInstChk.checked = false;
  if (outInstCur) outInstCur.value = '1';
  if (outInstTot) outInstTot.value = '2';
  renderOutCardSelect(false);
  syncOutFormExtras();
}
let editingItemObj = null;
let editingOrigInputDate = '';

const edRepeatCtrl = createRepeatFormController(
  'ed',
  () => $('edDate')?.value || defaultDate(),
  () => {
    if (edRepeatCtrl.isRepeating() && $('edInstChk')){
      $('edInstChk').checked = false;
      $('edInstTot').value = '1';
    }
    syncEditModalExtras();
  }
);

function renderEditCardSelect(selectedId = ''){
  const sel = $('edCardId');
  if (!sel) return;
  sel.innerHTML = '';
  const noCardOpt = document.createElement('option');
  noCardOpt.value = '__none__';
  noCardOpt.textContent = 'Sem cartão (crédito avulso)';
  sel.appendChild(noCardOpt);

  cards.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.name;
    sel.appendChild(opt);
  });

  if (selectedId && cards.some(c => c.id === selectedId)){
    sel.value = selectedId;
  } else {
    sel.value = '__none__';
  }
}

function syncEditModalExtras(){
  if (!editingItemObj) return;
  const isIn = editingItemObj.kind === 'in';
  const isRep = edRepeatCtrl.isRepeating();
  $('edInstToggleWrap').hidden = false;
  const isInst = !!$('edInstChk').checked;
  if ($('edRepeatWrap')) $('edRepeatWrap').hidden = false;
  if (isRep && $('edInstChk')) $('edInstChk').checked = false;
  $('edInstRow').hidden = !isInst;
  if (!isInst) $('edInstTot').value = '2';
  const tot = Math.max(2, parseInt($('edInstTot').value || '2', 10) || 2);
  if (parseInt($('edInstCur').value || '1', 10) > tot) $('edInstCur').value = String(tot);
  $('edValLabel').textContent = 'Valor (R$)';
  if (isInst){
    const totalTyped = readMoneyInput($('edVal'));
    $('edInstHint').textContent = formatInstallmentHint(totalTyped, tot);
  }
  edRepeatCtrl.sync();

  if (isIn){
    $('edTypeWrap').hidden = true;
    $('edCardRow').hidden = true;
    $('edCardBillHint').hidden = true;
  } else {
    $('edTypeWrap').hidden = false;
    const isCred = $('edType').value === 'cred';
    $('edCardRow').hidden = !isCred;

    const hint = $('edCardBillHint');
    const sel = $('edCardId');
    if (!isCred || sel.value === '__none__'){
      hint.hidden = true;
      sel.classList.remove('needs-choice');
    } else {
      const card = cards.find(c => c.id === sel.value);
      const pDate = $('edDate').value || defaultDate();
      if (!card){
        hint.hidden = true;
      } else {
        sel.classList.remove('needs-choice');
        const isExistingInstUnchanged = !!(
          editingItemObj &&
          editingItemObj.instTot > 1 &&
          pDate === editingOrigInputDate &&
          String(editingItemObj.cardId || '') === String(card.id)
        );
        const billYm = isExistingInstUnchanged
          ? editingItemObj.date.slice(0, 7)
          : calcCardBillingYm(pDate, card);
        const [by, bm] = billYm.split('-').map(Number);
        const mName = new Date(by, bm - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        const shifted = !isExistingInstUnchanged && billYm !== pDate.slice(0, 7);
        hint.hidden = false;
        hint.innerHTML = isExistingInstUnchanged
          ? `📅 Parcela <b>${editingItemObj.instCur || 1}/${editingItemObj.instTot}</b> na fatura de <b>${mName}</b> (vence dia ${card.dueDay}).`
          : shifted
            ? `📅 Como o <b>${chatEsc(card.name)}</b> fecha dia <b>${card.closeDay}</b>, entra na fatura de <b>${mName}</b> (vence dia ${card.dueDay}).`
            : `📅 Entra na fatura de <b>${mName}</b> (fecha dia ${card.closeDay} · vence dia ${card.dueDay}).`;
      }
    }
  }
}

function closeEditModal(){
  $('editItemModal').classList.remove('show');
  editingItemObj = null;
  if (editing){
    editing = null;
    render();
  }
}

function startEdit(i){
  editing = i.id;
  editingItemObj = i;
  const isIn = i.kind === 'in';
  $('editModalTitle').textContent = isIn ? 'Editar entrada' : 'Editar gasto';
  $('editModalKindBadge').textContent = isIn ? 'Entrada' : 'Gasto';
  $('editModalKindBadge').className = 'pill ' + (isIn ? 'fix' : (i.type === 'cred' ? 'cred' : 'deb'));
  $('edDescLbl').childNodes[0].textContent = isIn ? 'Entrada ' : 'Gasto ';

  const hasInst = !!(i.instTot && i.instTot > 1);
  const editTotalVal = hasInst
    ? ((i.instTotalVal && Math.abs(i.instTotalVal - i.val * i.instTot) < 1)
        ? i.instTotalVal
        : Math.round(i.val * i.instTot * 100) / 100)
    : i.val;

  $('edDesc').value = i.desc;
  setMoneyInput($('edVal'), editTotalVal);
  editingOrigInputDate = (!isIn && i.purchaseDate) ? i.purchaseDate : i.date;
  $('edDate').value = editingOrigInputDate;

  const existingRule = !hasInst ? normalizeRepeatRule(i.repeat, editingOrigInputDate, !!i.fixed) : null;
  if (isIn){
    edRepeatCtrl.setFromRule(existingRule, editingOrigInputDate);
    $('edInstChk').checked = hasInst;
    $('edInstCur').value = String(i.instCur || 1);
    $('edInstTot').value = String(i.instTot || 2);
  } else {
    $('edType').value = i.type || 'deb';
    renderEditCardSelect(i.cardId || '');
    edRepeatCtrl.setFromRule(existingRule, editingOrigInputDate);
    $('edInstChk').checked = hasInst;
    $('edInstCur').value = String(i.instCur || 1);
    $('edInstTot').value = String(i.instTot || 2);
  }

  syncEditModalExtras();
  render();
  $('editItemModal').classList.add('show');
  setTimeout(() => $('edDesc').focus(), 50);
}

if ($('closeEditModal')) $('closeEditModal').onclick = closeEditModal;
if ($('cancelEditModalBtn')) $('cancelEditModalBtn').onclick = closeEditModal;
if ($('editItemModal')) $('editItemModal').onclick = e => { if (e.target === $('editItemModal')) closeEditModal(); };
if ($('edType')) $('edType').onchange = syncEditModalExtras;
if ($('edCardId')) $('edCardId').onchange = syncEditModalExtras;
if ($('edDate')) $('edDate').onchange = () => { edRepeatCtrl.sync(); syncEditModalExtras(); };
if ($('edInstChk')) $('edInstChk').onchange = () => {
  if ($('edInstChk').checked) edRepeatCtrl.reset();
  syncEditModalExtras();
};
if ($('edVal')){
  bindMoneyInput($('edVal'));
  $('edVal').addEventListener('input', syncEditModalExtras);
}
if ($('edInstCur')) $('edInstCur').oninput = syncEditModalExtras;
if ($('edInstTot')) $('edInstTot').oninput = syncEditModalExtras;

if ($('editItemForm')){
  $('editItemForm').onsubmit = async e => {
    e.preventDefault();
    if (!editingItemObj) return;
    const existingItem = items.find(x => x.id === editingItemObj.id);
    if (!existingItem) return closeEditModal();

    const kind = existingItem.kind;
    const rawVal = readMoneyInput($('edVal'));
    const totalInputVal = Math.round(rawVal * 100) / 100;
    const data = {
      desc: $('edDesc').value.trim(),
      val: totalInputVal,
      date: $('edDate').value
    };
    let repeatRule = edRepeatCtrl.getRule();
    let isFixed = !!repeatRule;
    let instCur = 1;
    let instTot = 1;

    if (kind === 'in'){
      if (isFixed){
        data.fixed = true;
        data.repeat = repeatRule;
      }
      const isInst = !isFixed && !!$('edInstChk').checked;
      if (isInst){
        instTot = Math.min(120, Math.max(2, parseInt($('edInstTot').value || '2', 10) || 2));
        instCur = Math.min(instTot, Math.max(1, parseInt($('edInstCur').value || '1', 10) || 1));
        data.instCur = instCur;
        data.instTot = instTot;
        data.instTotalVal = totalInputVal;
        data.val = divideTotalForInstallments(totalInputVal, instTot);
      }
    } else {
      data.type = $('edType').value;
      if (isFixed){
        data.fixed = true;
        data.repeat = repeatRule;
      }
      const isInstOut = !isFixed && !!$('edInstChk').checked;
      if (isInstOut){
        instTot = Math.min(120, Math.max(2, parseInt($('edInstTot').value || '2', 10) || 2));
        instCur = Math.min(instTot, Math.max(1, parseInt($('edInstCur').value || '1', 10) || 1));
        data.instCur = instCur;
        data.instTot = instTot;
        data.instTotalVal = totalInputVal;
        data.val = divideTotalForInstallments(totalInputVal, instTot);
      }
      if (data.type === 'cred'){
        const chosenCardId = $('edCardId') ? $('edCardId').value : '';
        if (cards.length > 1 && !chosenCardId){
          $('edCardId')?.reportValidity();
          return;
        }
        const selectedCard = (chosenCardId && chosenCardId !== '__none__') ? cards.find(c => c.id === chosenCardId) : null;
        if (selectedCard){
          data.cardId = selectedCard.id;
          data.purchaseDate = data.date;
          const isUnchangedInstallmentDate = !!(
            existingItem.instTot > 1 &&
            data.date === editingOrigInputDate &&
            String(existingItem.cardId || '') === String(selectedCard.id)
          );
          if (isUnchangedInstallmentDate){
            data.date = existingItem.date;
          } else {
            const firstBillYm = calcCardBillingYm(data.date, selectedCard);
            const targetBillYm = (instTot > 1 && instCur > 1 && existingItem.purchaseDate)
              ? shiftYmStr(firstBillYm, instCur - 1)
              : firstBillYm;
            data.date = buildBillDateInYm(targetBillYm, selectedCard.dueDay);
          }
        }
      }
    }

    if (!data.desc || isNaN(data.val) || data.val <= 0 || !data.date){
      return toast('Informe um valor maior que zero');
    }

    const currentViewKey = curKey();
    const dateMonthKey = data.date.slice(0, 7);
    const isCardBillingEdit = !!(kind === 'out' && data.type === 'cred' && data.cardId && data.purchaseDate);
    let keepInCurrentMonth = false;

    if (dateMonthKey !== currentViewKey){
      if (isCardBillingEdit){
        keepInCurrentMonth = false;
      } else if (existingItem.viewMonth === currentViewKey && existingItem.date.slice(0, 7) === dateMonthKey){
        keepInCurrentMonth = true;
      } else {
        keepInCurrentMonth = await askOtherMonth(data.date, {...ym});
      }
    }

    const wasRepeatSeries = !!(existingItem.repeat || existingItem.fixed) && !(existingItem.instTot && existingItem.instTot > 1);
    let seriesScope = 'single';
    let preEditSiblings = [];
    if ((existingItem.instTot && existingItem.instTot > 1) || existingItem.seriesId || wasRepeatSeries){
      preEditSiblings = findInstallmentSiblings(existingItem);
      if (preEditSiblings.length > 1){
        const scopeChoice = await askInstallmentSeriesScope(
          'edit',
          data.desc,
          instCur,
          Math.max(instTot, Number(existingItem.instTot || 1)),
          preEditSiblings.length,
          wasRepeatSeries ? normalizeRepeatRule(existingItem.repeat, itemOccDate(existingItem), !!existingItem.fixed) : null
        );
        if (!scopeChoice) return;
        seriesScope = scopeChoice;
      } else if (instTot > 1 || isFixed || wasRepeatSeries){
        seriesScope = 'all';
      }
    } else if (isFixed){
      seriesScope = 'all';
    }

    const id = existingItem.id;
    const origTargetOccDate = itemOccDate(existingItem);
    flashId = id;
    closeEditModal();
    playFeedbackSound('edit');

    let toastMsg = 'Alterações salvas';

    mutate(() => {
      if (keepInCurrentMonth){
        data.viewMonth = currentViewKey;
      } else {
        delete data.viewMonth;
        if (isCardBillingEdit || dateMonthKey !== currentViewKey){
          const [y, m] = data.date.split('-').map(Number);
          ym = {y, m: m - 1};
        }
      }

      const target = items.find(x => x.id === id);
      if (!target) return;
      const affectedCardBills = new Set();
      if (target.cardId) affectedCardBills.add(`${target.cardId}:${itemViewKey(target)}`);

      if (seriesScope === 'all'){
        const siblings = findInstallmentSiblings(target);
        siblings.forEach(sib => {
          if (sib.cardId) affectedCardBills.add(`${sib.cardId}:${itemViewKey(sib)}`);
        });

        if (instTot <= 1 && isFixed){
          // Atualizando série recorrente (esta e as próximas ocorrências)
          const sid = target.seriesId || uid();
          const newAnchor = data.purchaseDate || data.date;
          const updatedRule = normalizeRepeatRule(repeatRule, newAnchor, true);
          data.repeat = updatedRule;
          data.fixed = true;
          data.seriesId = sid;

          // Remove ocorrências futuras/posteriores à ocorrência editada para regenerar limpo com a nova regra
          const futureSibIds = new Set(
            siblings.filter(s => s.id !== target.id && itemOccDate(s) >= origTargetOccDate).map(s => s.id)
          );
          items = items.filter(x => !futureSibIds.has(x.id));

          delete target.instCur;
          delete target.instTot;
          delete target.instTotalVal;
          if (!keepInCurrentMonth) delete target.viewMonth;
          if (!data.cardId){ delete target.cardId; delete target.purchaseDate; }
          Object.assign(target, data);
          if (target.cardId){
            expandedCardGroups.add(target.cardId);
            affectedCardBills.add(`${target.cardId}:${itemViewKey(target)}`);
          }

          const targetOccYm = newAnchor.slice(0, 7);
          const extraCreated = populateSeriesOccurrencesInMonth(target, targetOccYm, keepInCurrentMonth ? currentViewKey : null);
          toastMsg = extraCreated > 0
            ? `Série recorrente atualizada (${extraCreated + 1} ocorrência(s) no mês)`
            : 'Série recorrente atualizada';
        } else if (instTot <= 1){
          // Converteu parcelado ou recorrente em lançamento único
          const removeIds = new Set(
            siblings.filter(s => s.id !== target.id && (!wasRepeatSeries || itemOccDate(s) >= origTargetOccDate)).map(s => s.id)
          );
          items = items.filter(x => !removeIds.has(x.id));
          delete target.instCur;
          delete target.instTot;
          delete target.instTotalVal;
          delete target.seriesId;
          delete target.fixed;
          delete target.repeat;
          if (!keepInCurrentMonth) delete target.viewMonth;
          if (!data.cardId){ delete target.cardId; delete target.purchaseDate; }
          Object.assign(target, data);
          if (target.cardId){
            expandedCardGroups.add(target.cardId);
            affectedCardBills.add(`${target.cardId}:${itemViewKey(target)}`);
          }
          toastMsg = 'Convertido para lançamento único';
        } else {
          const sid = target.seriesId || uid();
          const byInstNum = new Map();
          siblings.forEach(s => {
            const num = Number(s.instCur || 1);
            if (!byInstNum.has(num)) byInstNum.set(num, s);
          });
          byInstNum.set(instCur, target);

          const validIds = new Set();
          for (let p = 1; p <= instTot; p++){
            const stepOffset = p - instCur;
            const pDate = addMonthsToDateStr(data.date, stepOffset);
            const existingP = byInstNum.get(p);

            if (existingP){
              if (!keepInCurrentMonth) delete existingP.viewMonth;
              else existingP.viewMonth = addMonthsToDateStr(currentViewKey + '-01', stepOffset).slice(0, 7);
              delete existingP.fixed;
              delete existingP.repeat;
              existingP.desc = data.desc;
              existingP.val = data.val;
              existingP.instTotalVal = data.instTotalVal;
              existingP.date = pDate;
              existingP.instCur = p;
              existingP.instTot = instTot;
              existingP.seriesId = sid;
              if (kind === 'out'){
                existingP.type = data.type || 'deb';
                if (data.cardId){
                  existingP.cardId = data.cardId;
                  existingP.purchaseDate = data.purchaseDate || data.date;
                  affectedCardBills.add(`${data.cardId}:${itemViewKey(existingP)}`);
                } else {
                  delete existingP.cardId;
                  delete existingP.purchaseDate;
                }
              }
              validIds.add(existingP.id);
            } else if (p >= instCur){
              const createdP = {
                id: uid(),
                kind,
                desc: data.desc,
                val: data.val,
                instTotalVal: data.instTotalVal,
                date: pDate,
                paid: false,
                instCur: p,
                instTot: instTot,
                seriesId: sid
              };
              if (kind === 'out'){
                createdP.type = data.type || 'deb';
                if (data.cardId){
                  createdP.cardId = data.cardId;
                  createdP.purchaseDate = data.purchaseDate || data.date;
                  affectedCardBills.add(`${data.cardId}:${createdP.date.slice(0, 7)}`);
                }
              }
              if (keepInCurrentMonth) createdP.viewMonth = addMonthsToDateStr(currentViewKey + '-01', stepOffset).slice(0, 7);
              items.push(createdP);
              validIds.add(createdP.id);
            }
          }

          const siblingIds = new Set(siblings.map(s => s.id));
          items = items.filter(x => !siblingIds.has(x.id) || validIds.has(x.id));

          if (data.cardId) expandedCardGroups.add(data.cardId);
          toastMsg = `Todas as parcelas (${instTot}x de ${brl(data.val)}) atualizadas`;
        }
      } else {
        // Atualiza somente esta ocorrência específica
        if (!keepInCurrentMonth) delete target.viewMonth;
        if (!isFixed){
          delete target.fixed;
          delete target.repeat;
        }
        if (instTot <= 1 && !isFixed){
          delete target.instCur;
          delete target.instTot;
          delete target.instTotalVal;
          delete target.seriesId;
        }
        if (isFixed && !target.seriesId) target.seriesId = target.id;
        if (!data.cardId){ delete target.cardId; delete target.purchaseDate; }
        Object.assign(target, data);
        if (target.cardId){
          expandedCardGroups.add(target.cardId);
          affectedCardBills.add(`${target.cardId}:${itemViewKey(target)}`);
        }
        toastMsg = 'Ocorrência atualizada';
      }

      affectedCardBills.forEach(cbKey => {
        const [cId, bYm] = cbKey.split(':');
        syncCardItemsPaidState(cId, bYm);
      });
    }, toastMsg, true);
  };
}
forms.forEach(f => {
  f.onsubmit = async e => {
    e.preventDefault();
    const kind = f.dataset.kind;
    const rawVal = readMoneyInput(f.val);
    const totalInputVal = Math.round(rawVal * 100) / 100;
    const data = {desc: f.desc.value.trim(), val: totalInputVal, date: f.date.value};
    const repCtrl = kind === 'in' ? inRepeatCtrl : outRepeatCtrl;
    const repeatRule = repCtrl.getRule();
    const isFixed = !!repeatRule;
    let instCur = 1;
    let instTot = 1;
    if (kind === 'in'){
      if (isFixed){
        data.fixed = true;
        data.repeat = repeatRule;
      }
      const isInst = !isFixed && !!(f.instMode && f.instMode.checked);
      if (isInst){
        instTot = Math.min(120, Math.max(2, parseInt(f.instTot?.value || '2', 10) || 2));
        instCur = Math.min(instTot, Math.max(1, parseInt(f.instCur?.value || '1', 10) || 1));
        data.instCur = instCur;
        data.instTot = instTot;
        data.instTotalVal = totalInputVal;
        data.val = divideTotalForInstallments(totalInputVal, instTot);
      }
    } else if (kind === 'out'){
      data.type = f.type.value;
      if (isFixed){
        data.fixed = true;
        data.repeat = repeatRule;
      }
      const isInstOut = !isFixed && !!(f.instMode && f.instMode.checked);
      if (isInstOut){
        instTot = Math.min(120, Math.max(2, parseInt(f.instTot?.value || '2', 10) || 2));
        instCur = Math.min(instTot, Math.max(1, parseInt(f.instCur?.value || '1', 10) || 1));
        data.instCur = instCur;
        data.instTot = instTot;
        data.instTotalVal = totalInputVal;
        data.val = divideTotalForInstallments(totalInputVal, instTot);
      }
      if (data.type === 'cred'){
        const chosenCardId = $('outCardId') ? $('outCardId').value : '';
        if (cards.length > 1 && !chosenCardId){
          $('outCardId')?.reportValidity();
          return;
        }
        const selectedCard = (chosenCardId && chosenCardId !== '__none__') ? cards.find(c => c.id === chosenCardId) : null;
        if (selectedCard){
          data.cardId = selectedCard.id;
          data.purchaseDate = data.date;
          const billYm = calcCardBillingYm(data.date, selectedCard);
          data.date = buildBillDateInYm(billYm, selectedCard.dueDay);
        }
      }
    }
    if (!data.desc || isNaN(data.val) || data.val <= 0 || !data.date) return toast('Informe um valor maior que zero');

    const currentViewKey = curKey();
    const dateMonthKey = data.date.slice(0, 7);
    const existingItem = editing ? items.find(x => x.id === editing) : null;
    const isCardBillingItem = !!(kind === 'out' && data.type === 'cred' && data.cardId && data.purchaseDate);
    let keepInCurrentMonth = false;

    if (dateMonthKey !== currentViewKey){
      if (isCardBillingItem){
        // Compra em cartão de crédito vai direto para o mês da fatura calculado pelo fechamento do cartão,
        // sem perguntar se quer manter no mês anterior ou se tem certeza da data.
        keepInCurrentMonth = false;
      } else if (existingItem && existingItem.viewMonth === currentViewKey && existingItem.date.slice(0, 7) === dateMonthKey){
        keepInCurrentMonth = true;
      } else {
        keepInCurrentMonth = await askOtherMonth(data.date, {...ym});
      }
    }

    let seriesScope = 'single';
    let preEditSiblings = [];
    if (existingItem && ((existingItem.instTot && existingItem.instTot > 1) || existingItem.seriesId)){
      preEditSiblings = findInstallmentSiblings(existingItem);
      if (preEditSiblings.length > 1){
        const scopeChoice = await askInstallmentSeriesScope(
          'edit',
          data.desc,
          instCur,
          Math.max(instTot, Number(existingItem.instTot || 1)),
          preEditSiblings.length
        );
        if (!scopeChoice) return;
        seriesScope = scopeChoice;
      } else if (instTot > 1){
        seriesScope = 'all';
      }
    }

    const id = editing, nid = uid();
    flashId = id || nid;
    resetForms();

    let toastMsg = id ? 'Alterações salvas' : (kind === 'in' ? 'Entrada adicionada' : 'Gasto adicionado');

    mutate(() => {
      if (keepInCurrentMonth){
        data.viewMonth = currentViewKey;
      } else {
        delete data.viewMonth;
        const [y, m] = data.date.split('-').map(Number);
        ym = {y, m: m - 1};
      }

      if (id){
        const target = items.find(x => x.id === id);
        if (!target) return;
        const affectedCardBills = new Set();
        if (target.cardId) affectedCardBills.add(`${target.cardId}:${itemViewKey(target)}`);

        if (seriesScope === 'all'){
          const siblings = findInstallmentSiblings(target);
          siblings.forEach(sib => {
            if (sib.cardId) affectedCardBills.add(`${sib.cardId}:${itemViewKey(sib)}`);
          });

          if (instTot <= 1){
            const removeIds = new Set(siblings.filter(s => s.id !== target.id).map(s => s.id));
            items = items.filter(x => !removeIds.has(x.id));
            delete target.instCur;
            delete target.instTot;
            delete target.seriesId;
            if (!keepInCurrentMonth) delete target.viewMonth;
            if (!isFixed){ delete target.fixed; delete target.repeat; }
            if (isFixed) target.seriesId = target.id;
            if (!data.cardId){ delete target.cardId; delete target.purchaseDate; }
            Object.assign(target, data);
            if (target.cardId){
              expandedCardGroups.add(target.cardId);
              affectedCardBills.add(`${target.cardId}:${itemViewKey(target)}`);
            }
            toastMsg = 'Convertido para lançamento único';
          } else {
            const sid = target.seriesId || uid();
            const byInstNum = new Map();
            siblings.forEach(s => {
              const num = Number(s.instCur || 1);
              if (!byInstNum.has(num)) byInstNum.set(num, s);
            });
            byInstNum.set(instCur, target);

            const validIds = new Set();
            for (let p = 1; p <= instTot; p++){
              const stepOffset = p - instCur;
              const pDate = addMonthsToDateStr(data.date, stepOffset);
              const existingP = byInstNum.get(p);

              if (existingP){
                if (!keepInCurrentMonth) delete existingP.viewMonth;
                else existingP.viewMonth = addMonthsToDateStr(currentViewKey + '-01', stepOffset).slice(0, 7);
                delete existingP.fixed;
                delete existingP.repeat;
                existingP.desc = data.desc;
                existingP.val = data.val;
                existingP.date = pDate;
                existingP.instCur = p;
                existingP.instTot = instTot;
                existingP.seriesId = sid;
                if (kind === 'out'){
                  existingP.type = data.type || 'deb';
                  if (data.cardId){
                    existingP.cardId = data.cardId;
                    existingP.purchaseDate = data.purchaseDate || data.date;
                    affectedCardBills.add(`${data.cardId}:${itemViewKey(existingP)}`);
                  } else {
                    delete existingP.cardId;
                    delete existingP.purchaseDate;
                  }
                }
                validIds.add(existingP.id);
              } else if (p >= instCur){
                const createdP = {
                  id: uid(),
                  kind,
                  desc: data.desc,
                  val: data.val,
                  date: pDate,
                  paid: false,
                  instCur: p,
                  instTot: instTot,
                  seriesId: sid
                };
                if (kind === 'out'){
                  createdP.type = data.type || 'deb';
                  if (data.cardId){
                    createdP.cardId = data.cardId;
                    createdP.purchaseDate = data.purchaseDate || data.date;
                    affectedCardBills.add(`${data.cardId}:${createdP.date.slice(0, 7)}`);
                  }
                }
                if (keepInCurrentMonth) createdP.viewMonth = addMonthsToDateStr(currentViewKey + '-01', stepOffset).slice(0, 7);
                items.push(createdP);
                validIds.add(createdP.id);
              }
            }

            const siblingIds = new Set(siblings.map(s => s.id));
            items = items.filter(x => !siblingIds.has(x.id) || validIds.has(x.id));

            if (data.cardId) expandedCardGroups.add(data.cardId);
            toastMsg = `Todas as parcelas (${instTot}x de ${brl(data.val)}) atualizadas`;
          }
        } else {
          if (!keepInCurrentMonth) delete target.viewMonth;
          if (!isFixed){ delete target.fixed; delete target.repeat; }
          if (instTot <= 1){
            delete target.instCur;
            delete target.instTot;
            delete target.seriesId;
          }
          if (isFixed && !target.seriesId) target.seriesId = target.id;
          if (!data.cardId){ delete target.cardId; delete target.purchaseDate; }
          Object.assign(target, data);
          if (target.cardId){
            expandedCardGroups.add(target.cardId);
            affectedCardBills.add(`${target.cardId}:${itemViewKey(target)}`);
          }
          toastMsg = 'Parcela atualizada';
        }

        affectedCardBills.forEach(cbKey => {
          const [cId, bYm] = cbKey.split(':');
          syncCardItemsPaidState(cId, bYm);
        });
      } else {
        playFeedbackSound('add');
        const sid = (isFixed || instTot > 1) ? uid() : null;
        if (sid) data.seriesId = sid;
        const firstOccDate = data.purchaseDate || data.date;
        if (data.repeat && !data.repeat.anchorDate) data.repeat.anchorDate = firstOccDate;
        const mainNewItem = {id: nid, kind, paid:false, ...data};
        items.push(mainNewItem);
        if (data.cardId){
          expandedCardGroups.add(data.cardId);
          syncCardItemsPaidState(data.cardId, data.date.slice(0, 7));
        }

        if (instTot > 1){
          for (let p = instCur + 1; p <= instTot; p++){
            const stepOffset = p - instCur;
            const nextDate = addMonthsToDateStr(data.date, stepOffset);
            const futureItem = {
              id: uid(),
              kind,
              desc: data.desc,
              val: data.val,
              instTotalVal: data.instTotalVal,
              date: nextDate,
              paid: false,
              instCur: p,
              instTot: instTot,
              seriesId: sid
            };
            if (kind === 'out'){
              futureItem.type = data.type || 'deb';
              if (data.cardId){
                futureItem.cardId = data.cardId;
                futureItem.purchaseDate = data.purchaseDate || data.date;
              }
            }
            if (keepInCurrentMonth) futureItem.viewMonth = addMonthsToDateStr(currentViewKey + '-01', stepOffset).slice(0, 7);
            items.push(futureItem);
          }
          const createdCount = instTot - instCur + 1;
          toastMsg = createdCount > 1
            ? `${createdCount} parcelas lançadas (${instCur}/${instTot} a ${instTot}/${instTot})`
            : `Parcela ${instCur}/${instTot} adicionada`;
        } else if (isFixed){
          // Preenche imediatamente todas as ocorrências restantes do mês da data inicial!
          const anchorYm = firstOccDate.slice(0, 7);
          const extraInMonth = populateSeriesOccurrencesInMonth(
            mainNewItem,
            anchorYm,
            keepInCurrentMonth ? currentViewKey : null
          );
          const repLabel = formatRepeatBadge(mainNewItem.repeat).toLowerCase();
          toastMsg = extraInMonth > 0
            ? `${extraInMonth + 1} ocorrências (${repLabel}) lançadas`
            : `${kind === 'in' ? 'Entrada' : 'Gasto'} (${repLabel}) adicionado`;
        }
        const realNow = realTodayYm();
        if (ym.y !== realNow.y || ym.m !== realNow.m){
          toastMsg += ` em ${shortMonthLabel(ym.y, ym.m, realNow.y)}`;
        }
      }
    }, toastMsg, true);

    if (!id && typeof evaluateNotificationPermissionPrompt === 'function'){
      evaluateNotificationPermissionPrompt('first_item');
    }
    const targetCardId = kind === 'in' ? 'cardIn' : 'cardOut';
    f.querySelectorAll('input, select').forEach(el => el.blur());
    closePanel(targetCardId);
    if (window.matchMedia && window.matchMedia('(max-width: 680px)').matches) {
      requestAnimationFrame(() => {
        const cardEl = $(targetCardId);
        const headerEl = document.querySelector('header');
        if (cardEl) {
          const offset = (headerEl ? headerEl.offsetHeight : 56) + 12;
          const top = cardEl.getBoundingClientRect().top + window.scrollY - offset;
          window.scrollTo({ top: Math.max(0, top), behavior: prefs.reduceMotion ? 'auto' : 'smooth' });
        }
      });
    }
  };
});

const FNAME = {all:'Mostrando todos os gastos', deb:'Mostrando só débito / Pix', cred:'Mostrando só crédito'};
$('filters').onclick = e => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  filter = b.dataset.f;
  document.querySelectorAll('[data-f]').forEach(c => c.classList.toggle('on', c === b));
  render(); toast(FNAME[filter]);
};
document.querySelectorAll('input[data-pref]').forEach(cb => cb.onchange = () => {
  const k = cb.dataset.pref;
  prefs[k] = cb.checked; savePrefs();
  pendingSettle.forEach(v => clearTimeout(v.timer));
  pendingSettle.clear();
  render();
  const nome = k === 'inEnd' ? 'Recebidos' : 'Pagos';
  toast(prefs[k] ? nome + ' vão para o fim da lista' : 'Lista ordenada só por data');
});
if ($('mobAllEnd')) $('mobAllEnd').onchange = e => {
  const val = e.target.checked;
  prefs.inEnd = val;
  prefs.outEnd = val;
  savePrefs();
  pendingSettle.forEach(v => clearTimeout(v.timer));
  pendingSettle.clear();
  render();
  toast(val ? 'Recebidos e pagos vão para o fim das listas' : 'Listas ordenadas só por data');
};

function playMonthSwap(dir){
  if (prefs.reduceMotion) return;
  const cols = document.querySelector('.cols');
  const monthEl = $('month');
  const x = dir > 0 ? 42 : -42;
  const opts = { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)' };
  if (cols && cols.animate){
    cols.getAnimations().forEach(a => a.cancel());
    cols.animate(
      [{ opacity: .45, transform: `translateX(${x}px)` }, { opacity: 1, transform: 'none' }],
      opts
    );
  }
  if (monthEl && monthEl.animate){
    monthEl.getAnimations().forEach(a => a.cancel());
    monthEl.animate(
      [{ opacity: 0, transform: `translateX(${dir > 0 ? 10 : -10}px)` }, { opacity: 1, transform: 'none' }],
      { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' }
    );
  }
}

function shift(n){
  pendingSettle.forEach(v => clearTimeout(v.timer));
  pendingSettle.clear();
  const d = new Date(ym.y, ym.m + n, 1);
  ym = {y: d.getFullYear(), m: d.getMonth()};
  ensureFixedForCurrentMonth(false);
  resetForms(); render();
  playMonthSwap(n);
}
$('prev').onclick = () => shift(-1);
$('next').onclick = () => shift(1);

/* copiar mês anterior (entradas e gastos avulsos, ignorando saldos transferidos de fatura e séries já presentes) */
$('copy').onclick = () => {
  const p = new Date(ym.y, ym.m - 1, 1);
  const pk = monthKey(p.getFullYear(), p.getMonth());
  const curMonthSeries = new Set(
    items.filter(i => itemViewKey(i) === curKey() && i.seriesId).map(i => String(i.seriesId))
  );
  const srcItems = items.filter(i => {
    if (itemViewKey(i) !== pk) return false;
    if (i.rolloverFrom) return false; // Não copia saldo restante transferido de outra fatura
    if (i.seriesId && curMonthSeries.has(String(i.seriesId))) return false; // Evita duplicar fixos/parcelas já gerados neste mês
    return true;
  });
  if (!srcItems.length) return toast('Nenhum item avulso do mês anterior para copiar');
  if (!confirm('Copiar ' + srcItems.length + ' item(ns) do mês anterior para este mês?')) return;
  const last = new Date(ym.y, ym.m + 1, 0).getDate();
  const targetYm = curKey();
  mutate(() => {
    const affectedBills = new Set();
    for (const i of srcItems){
      const refDate = i.purchaseDate || i.date;
      const day = Math.min(parseInt(refDate.slice(8), 10) || 1, last);
      const newOccDate = targetYm + '-' + pad(day);
      const copyItem = {...i, id: uid(), paid:false, date: newOccDate};
      delete copyItem.viewMonth;
      delete copyItem.rolloverFrom;
      delete copyItem.instCur;
      delete copyItem.instTot;
      delete copyItem.instTotalVal;
      delete copyItem.fixed;
      delete copyItem.repeat;
      delete copyItem.seriesId;
      if (copyItem.kind === 'out' && copyItem.type === 'cred' && copyItem.cardId){
        const cObj = cards.find(c => String(c.id) === String(copyItem.cardId));
        if (cObj){
          copyItem.purchaseDate = newOccDate;
          copyItem.date = buildBillDateInYm(targetYm, cObj.dueDay);
          affectedBills.add(`${cObj.id}:${targetYm}`);
        } else {
          delete copyItem.cardId;
          delete copyItem.purchaseDate;
        }
      } else {
        delete copyItem.cardId;
        delete copyItem.purchaseDate;
      }
      items.push(copyItem);
    }
    affectedBills.forEach(k => {
      const [cId, bYm] = k.split(':');
      syncCardItemsPaidState(cId, bYm);
    });
  }, srcItems.length + ' item(ns) copiado(s) do mês anterior', true);
};

/* backup completo (itens, cartões, faturas parciais, lixeira e preferências) com retrocompatibilidade */
$('export').onclick = () => {
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    items,
    cards,
    cardPayments,
    trash: pruneTrash(trash),
    prefs
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'}));
  a.download = `planejador-backup-${todayStr()}.json`;
  a.click();
  toast('Backup completo exportado');
};
$('import').onclick = () => $('file').click();
$('file').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const parsed = JSON.parse(r.result);
      const rawItems = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.items) ? parsed.items : null);
      if (!rawItems) throw 0;
      const isValidItem = x => x && typeof x.desc === 'string' && x.desc.trim() && typeof x.val === 'number' && !isNaN(x.val) && x.val > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.date);
      if (!rawItems.every(isValidItem)) throw 0;
      if (!confirm('Isso substitui os dados atuais por ' + rawItems.length + ' item(ns). Continuar?')) return;

      const sanitizeItemEntry = x => {
        const clean = {
          id: typeof x.id === 'string' ? x.id : uid(),
          kind: x.kind === 'in' ? 'in' : 'out',
          desc: x.desc.trim(),
          val: x.val,
          date: x.date,
          paid: !!x.paid
        };
        if (clean.kind === 'out') clean.type = x.type === 'cred' ? 'cred' : 'deb';
        if (typeof x.viewMonth === 'string' && /^\d{4}-\d{2}$/.test(x.viewMonth)) clean.viewMonth = x.viewMonth;
        if (x.fixed) clean.fixed = true;
        if (x.repeat) clean.repeat = x.repeat;
        if (x.instTot && Number(x.instTot) > 1){
          clean.instCur = Number(x.instCur || 1);
          clean.instTot = Number(x.instTot);
          if (x.instTotalVal != null && Number(x.instTotalVal) > 0) clean.instTotalVal = Number(x.instTotalVal);
        }
        if (x.seriesId) clean.seriesId = String(x.seriesId);
        if (clean.kind === 'out' && clean.type === 'cred' && x.cardId){
          clean.cardId = String(x.cardId);
          if (x.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(x.purchaseDate)) clean.purchaseDate = String(x.purchaseDate);
          if (x.rolloverFrom) clean.rolloverFrom = String(x.rolloverFrom);
        }
        return clean;
      };

      const sanitized = norm(rawItems.map(sanitizeItemEntry));
      deduplicateFixedItems(sanitized);

      let nextCards = cards;
      let nextCardPayments = cardPayments;
      if (!Array.isArray(parsed) && Array.isArray(parsed.cards)){
        nextCards = parsed.cards
          .filter(c => c && c.id && typeof c.name === 'string' && c.name.trim())
          .map(c => ({
            id: String(c.id),
            name: c.name.trim(),
            closeDay: Math.min(31, Math.max(1, parseInt(c.closeDay, 10) || 10)),
            dueDay: Math.min(31, Math.max(1, parseInt(c.dueDay, 10) || 17)),
            color: typeof c.color === 'string' ? c.color : '#a855f7'
          }));
      }
      if (!Array.isArray(parsed) && parsed.cardPayments && typeof parsed.cardPayments === 'object' && !Array.isArray(parsed.cardPayments)){
        nextCardPayments = JSON.parse(JSON.stringify(parsed.cardPayments));
      }

      if (!Array.isArray(parsed) && Array.isArray(parsed.trash)){
        trash = pruneTrash(parsed.trash.filter(x => isValidItem(x) && typeof x.deletedAt === 'number').map(x => ({
          ...sanitizeItemEntry(x),
          deletedAt: Number(x.deletedAt)
        })));
        saveTrash();
      }
      if (!Array.isArray(parsed) && parsed.prefs && typeof parsed.prefs === 'object'){
        prefs = Object.assign(prefs, {
          inEnd: !!parsed.prefs.inEnd,
          outEnd: !!parsed.prefs.outEnd,
          theme: ['light','dark','system'].includes(parsed.prefs.theme) ? parsed.prefs.theme : prefs.theme,
          reduceMotion: !!parsed.prefs.reduceMotion,
          pushEnabled: parsed.prefs.pushEnabled !== false
        });
        prefs.appleLook = true;
        savePrefs();
        applyTheme(prefs.theme);
        applyReduceMotion(prefs.reduceMotion);
        applyAppleLook(prefs.appleLook);
        updatePushUiState();
      }

      cards = nextCards;
      saveCardsLocal();
      updateCardsBadge();
      renderOutCardSelect(false);

      mutate(() => {
        items = sanitized;
        cardPayments = nextCardPayments;
      }, 'Backup importado com sucesso', true);
    } catch(_) { toast('Arquivo de backup inválido'); }
  };
  r.readAsText(f); e.target.value = '';
};

/* dados de exemplo para novos usuários */
function loadSampleData(){
  if (items.length && !confirm('Isso adicionará 4 lançamentos de exemplo no mês atual. Continuar?')) return;
  const base = curKey();
  const samples = [
    {id: uid(), kind: 'in', desc: 'Salário mensal (Exemplo)', val: 4500, date: base + '-05', paid: true},
    {id: uid(), kind: 'out', desc: 'Aluguel + Condomínio (Exemplo)', val: 1450, date: base + '-10', type: 'deb', paid: false},
    {id: uid(), kind: 'out', desc: 'Fatura Cartão de Crédito (Exemplo)', val: 980.50, date: base + '-15', type: 'cred', paid: false},
    {id: uid(), kind: 'out', desc: 'Internet e Celular (Exemplo)', val: 149.90, date: base + '-20', type: 'deb', paid: false}
  ];
  flashId = samples[0].id;
  mutate(() => { items.push(...samples); }, 'Exemplos adicionados! Você pode editá-los ou apagá-los.', true);
}


/* ---------- lixeira (últimos 7 dias) ---------- */
function updateTrashBadge(){
  trash = pruneTrash(trash);
  const countTxt = trash.length ? String(trash.length) : '';
  const badge = $('trashCount');
  if (badge) badge.textContent = countTxt;
  const menuBadge = $('trashMenuCount');
  if (menuBadge) menuBadge.textContent = countTxt;
}

function formatDeletedWhen(ts){
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'apagado agora';
  if (diffMin < 60) return `apagado há ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `apagado há ${diffH}h`;
  const diffD = Math.floor(diffH / 24);
  return diffD === 1 ? 'apagado há 1 dia' : `apagado há ${diffD} dias`;
}

function renderTrash(){
  trash = pruneTrash(trash);
  updateTrashBadge();
  const ul = $('trashList');
  const emptyBtn = $('emptyTrash');
  ul.innerHTML = '';
  emptyBtn.hidden = !trash.length;

  if (!trash.length){
    const e = mk('div','empty');
    e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';
    e.append(mk('div','','A lixeira está vazia.'));
    ul.append(e);
    return;
  }

  for (const item of trash){
    const li = mk('li');
    const meta = mk('div','trash-meta');
    const title = mk('div','t-title');
    const desc = mk('span','', item.desc);
    desc.style.overflow = 'hidden';
    desc.style.textOverflow = 'ellipsis';
    title.append(desc);
    if (item.kind === 'out'){
      title.append(mk('span','pill ' + (item.type || 'deb'), item.type === 'cred' ? 'Crédito' : 'Débito/Pix'));
    } else {
      title.append(mk('span','pill deb', 'Entrada'));
    }

    const [, m, d] = item.date.split('-');
    meta.append(title, mk('small','', `dia ${d}/${m} · ${formatDeletedWhen(item.deletedAt)}`));

    const val = mk('div','trash-val ' + item.kind, (item.kind === 'in' ? '+ ' : '- ') + brl(item.val));

    const acts = mk('div','trash-acts');
    const restoreBtn = mk('button','icon','↺');
    restoreBtn.title = 'Restaurar lançamento';
    restoreBtn.setAttribute('aria-label', 'Restaurar ' + item.desc);
    restoreBtn.onclick = () => {
      const restored = {...item};
      delete restored.deletedAt;
      if (items.some(x => x.id === restored.id)) restored.id = uid();
      removeFromTrash(item.id);
      flashId = restored.id;
      mutate(() => {
        items.push(restored);
        if (restored.rolloverFrom){
          const prevInfo = cardPayments[restored.rolloverFrom] || { paidAmount: 0 };
          prevInfo.rolledOver = true;
          prevInfo.rolledAmount = restored.val;
          cardPayments[restored.rolloverFrom] = prevInfo;
        }
        const targetKey = itemViewKey(restored);
        const [ry, rm] = targetKey.split('-').map(Number);
        ym = {y: ry, m: rm - 1};
      }, 'Item restaurado', true);
      renderTrash();
    };

    const permDelBtn = mk('button','icon','✕');
    permDelBtn.title = 'Excluir permanentemente';
    permDelBtn.setAttribute('aria-label', 'Excluir permanentemente ' + item.desc);
    permDelBtn.onclick = () => {
      removeFromTrash(item.id);
      renderTrash();
      toast('Excluído permanentemente');
    };

    acts.append(restoreBtn, permDelBtn);
    li.append(meta, val, acts);
    ul.append(li);
  }
}

function openTrashModal(){
  saveTrash();
  renderTrash();
  $('trashModal').classList.add('show');
}
function closeTrashModal(){
  $('trashModal').classList.remove('show');
}

if ($('openTrashMenu')) $('openTrashMenu').onclick = () => {
  toggleSettings(false);
  openTrashModal();
};
$('closeTrash').onclick = closeTrashModal;
$('closeTrashBtn').onclick = closeTrashModal;
$('trashModal').onclick = e => { if (e.target === $('trashModal')) closeTrashModal(); };
$('emptyTrash').onclick = () => {
  if (!trash.length) return;
  if (!confirm('Excluir permanentemente todos os ' + trash.length + ' item(ns) da lixeira?')) return;
  trash = [];
  saveTrash();
  renderTrash();
  toast('Lixeira esvaziada');
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('trashModal').classList.contains('show')) closeTrashModal();
});

/* ---------- calendário anual (popover) ---------- */
const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const calMenu = $('calMenu');
const monthBtn = $('month');
let calYear = ym.y;

function goToMonth(targetY, targetM){
  const prevTotal = ym.y * 12 + ym.m;
  const nextTotal = targetY * 12 + targetM;
  if (prevTotal === nextTotal) return;
  const dir = nextTotal > prevTotal ? 1 : -1;
  pendingSettle.forEach(v => clearTimeout(v.timer));
  pendingSettle.clear();
  ym = {y: targetY, m: targetM};
  ensureFixedForCurrentMonth(false);
  resetForms(); render();
  playMonthSwap(dir);
}

function renderCalMenu(){
  $('calYearLbl').textContent = calYear;
  const grid = $('calGrid');
  grid.innerHTML = '';
  const dataMonths = new Set(items.map(itemViewKey));
  const realY = now.getFullYear(), realM = now.getMonth();

  for (let m = 0; m < 12; m++){
    const key = monthKey(calYear, m);
    const isSelected = (calYear === ym.y && m === ym.m);
    const isRealCurrent = (calYear === realY && m === realM);
    const hasData = dataMonths.has(key);

    const cls = 'cal-m-btn'
      + (isSelected ? ' selected' : '')
      + (!isSelected && isRealCurrent ? ' cur-real' : '')
      + (hasData ? ' has-data' : '');

    const btn = mk('button', cls, MONTHS_SHORT[m]);
    btn.type = 'button';
    btn.setAttribute('aria-label', `${MONTHS_SHORT[m]} de ${calYear}`);
    if (isSelected) btn.setAttribute('aria-current', 'date');
    btn.onclick = () => {
      toggleCalMenu(false);
      goToMonth(calYear, m);
    };
    grid.append(btn);
  }
}

function toggleCalMenu(force){
  const next = typeof force === 'boolean' ? force : !calMenu.classList.contains('open');
  if (next){
    if (settingsMenu.classList.contains('open')) toggleSettings(false);
    calYear = ym.y;
    renderCalMenu();
  }
  calMenu.classList.toggle('open', next);
  monthBtn.setAttribute('aria-expanded', next);
}

monthBtn.onclick = e => {
  e.stopPropagation();
  toggleCalMenu();
};
$('calPrevY').onclick = () => { calYear--; renderCalMenu(); };
$('calNextY').onclick = () => { calYear++; renderCalMenu(); };
$('calToday').onclick = () => {
  toggleCalMenu(false);
  goToMonth(now.getFullYear(), now.getMonth());
};

document.addEventListener('pointerdown', e => {
  if (calMenu.classList.contains('open') && !e.target.closest('.cal-wrap')) {
    toggleCalMenu(false);
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && calMenu.classList.contains('open')) {
    toggleCalMenu(false);
    monthBtn.focus();
  }
});

/* ---------- configurações e tema ---------- */
function syncStatusBarTheme(mode){
  const m = (mode === 'light' || mode === 'dark') ? mode : 'system';
  const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = m === 'dark' || (m === 'system' && sysDark);
  const inChat = $('chatView') && $('chatView').classList.contains('show');
  const color = inChat ? (isDark ? '#202c33' : '#008069') : (isDark ? '#17181b' : '#f3f6fc');

  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
  document.documentElement.style.backgroundColor = color;

  const oldMeta = $('metaThemeColor');
  if (oldMeta) oldMeta.remove();
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.id = 'metaThemeColor';
  meta.content = color;
  document.head.appendChild(meta);

  const appleSb = $('appleStatusBarMeta');
  if (appleSb) {
    appleSb.setAttribute('content', (isDark || inChat) ? 'black-translucent' : 'default');
  }

  const favFg = isDark ? '#81c995' : '#5a6068';
  const favSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 46 64"><g transform="translate(0.78, 0)" fill="${favFg}"><polygon points="16.18 17.8 20.49 23.14 21.82 13.08 16.18 17.8"/><polygon points="29.73 29.97 29.73 43.21 35.94 42 35.1 30.32 29.73 29.97"/><polygon points="21.79 44.75 24.26 44.27 25.24 29.68 23.02 29.54 21.79 44.75"/><path d="M40.15,23.16l-2.99-.1,3-11.53-6.43-3.82-1.5-.43V0h-11.21l-.77,5.87-14.72,10.43,10.44,15.28.88.06-1.05,7.95-3.75-4.3L0,43.15l13.9,10.88-.83,6.28,9.65,3.87.15-1.86h9.36v-9.34l12.2-5.52L40.15,23.16ZM29.73,51.37v8.45h-6.52l.38-5.67-2.66,1.21-.43,5.24-4.7-1.89.76-5.77-12.27-9.61,7.31-4.76,5.96,6.83,2.12-16.08-2.33-.15-8.37-12.25,13.6-9.64.64-4.78h1.99l-.43,5.23,1.91.55.39-5.78h2.65v6.66l3,.86,4.54,2.7-1.66,6.38-5.88-3.88v10.1l8.31.27,3.59,20.4L29.73,51.37Z"/><polygon points="23.38 25.12 25.55 25.19 26.37 13 24.46 11.74 23.38 25.12"/></g></svg>`;
  const favLink = $('faviconLink');
  if (favLink) favLink.href = 'data:image/svg+xml,' + encodeURIComponent(favSvg);
}

(function buildPwaIconsAndManifest(){
  try {
    const renderIcon = size => new Promise(resolve => {
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const ctx = c.getContext('2d');
      if (!ctx) return resolve(null);
      ctx.fillStyle = '#17181b';
      ctx.fillRect(0, 0, size, size);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><g transform="translate(17.78, 8) scale(0.748)" fill="#81c995"><polygon points="16.18 17.8 20.49 23.14 21.82 13.08 16.18 17.8"/><polygon points="29.73 29.97 29.73 43.21 35.94 42 35.1 30.32 29.73 29.97"/><polygon points="21.79 44.75 24.26 44.27 25.24 29.68 23.02 29.54 21.79 44.75"/><path d="M40.15,23.16l-2.99-.1,3-11.53-6.43-3.82-1.5-.43V0h-11.21l-.77,5.87-14.72,10.43,10.44,15.28.88.06-1.05,7.95-3.75-4.3L0,43.15l13.9,10.88-.83,6.28,9.65,3.87.15-1.86h9.36v-9.34l12.2-5.52L40.15,23.16ZM29.73,51.37v8.45h-6.52l.38-5.67-2.66,1.21-.43,5.24-4.7-1.89.76-5.77-12.27-9.61,7.31-4.76,5.96,6.83,2.12-16.08-2.33-.15-8.37-12.25,13.6-9.64.64-4.78h1.99l-.43,5.23,1.91.55.39-5.78h2.65v6.66l3,.86,4.54,2.7-1.66,6.38-5.88-3.88v10.1l8.31.27,3.59,20.4L29.73,51.37Z"/><polygon points="23.38 25.12 25.55 25.19 26.37 13 24.46 11.74 23.38 25.12"/></g></svg>`;
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, size, size);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => resolve(null);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });

    Promise.all([renderIcon(180), renderIcon(512)]).then(([icon180, icon512]) => {
      if (icon180) {
        const link = $('appleTouchIcon');
        if (link) link.href = icon180;
      }
      const mLink = $('pwaManifestLink');
      if (mLink && window.Blob && window.URL) {
        const start = new URL(window.location.href);
        start.hash = '';
        start.searchParams.delete('pwa');
        const startUrl = start.href;
        const scopeUrl = window.location.origin + window.location.pathname.replace(/[^/]*$/, '');
        const icons = [];
        if (icon180) icons.push({ src: icon180, sizes: '180x180', type: 'image/png', purpose: 'any' });
        if (icon512) icons.push({ src: icon512, sizes: '512x512', type: 'image/png', purpose: 'any maskable' });
        const manifest = {
          name: 'DinDin · Controle Financeiro',
          short_name: 'DinDin',
          description: 'Organize entradas, gastos e descubra quanto vai sobrar no fim do mês.',
          start_url: startUrl,
          scope: scopeUrl,
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#17181b',
          theme_color: '#17181b',
          icons
        };
        const blob = new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' });
        mLink.href = URL.createObjectURL(blob);
      }
    });
  } catch(_) {}
})();

function applyTheme(mode){
  const m = (mode === 'light' || mode === 'dark') ? mode : 'system';
  if (m === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', m);
  syncStatusBarTheme(m);
  document.querySelectorAll('[data-theme-val]').forEach(btn => {
    btn.classList.toggle('on', btn.dataset.themeVal === m);
  });
}

if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if ((prefs.theme || 'system') === 'system') syncStatusBarTheme('system');
  });
}

const settingsMenu = $('settingsMenu');
const btnSettings = $('btnSettings');

function placeAppleSettingsMenu(open){
  const home = document.querySelector('.settings-wrap');
  const apple = document.documentElement.getAttribute('data-apple') === 'true';
  if (open && apple && home) {
    const r = btnSettings.getBoundingClientRect();
    document.body.appendChild(settingsMenu);
    settingsMenu.style.position = 'fixed';
    settingsMenu.style.top = Math.round(r.bottom + 8) + 'px';
    settingsMenu.style.left = Math.max(8, Math.round(r.left)) + 'px';
    settingsMenu.style.right = 'auto';
    settingsMenu.style.zIndex = '40';
    settingsMenu.style.transform = 'none';
    return;
  }
  settingsMenu.style.position = '';
  settingsMenu.style.top = '';
  settingsMenu.style.left = '';
  settingsMenu.style.right = '';
  settingsMenu.style.zIndex = '';
  settingsMenu.style.transform = '';
  if (home && settingsMenu.parentElement !== home) home.appendChild(settingsMenu);
}

function toggleSettings(force){
  const next = typeof force === 'boolean' ? force : !settingsMenu.classList.contains('open');
  if (next && typeof calMenu !== 'undefined' && calMenu.classList.contains('open')) toggleCalMenu(false);
  if (next) placeAppleSettingsMenu(true);
  settingsMenu.classList.toggle('open', next);
  btnSettings.setAttribute('aria-expanded', next);
  document.body.classList.toggle('menu-locked', next);
  if (next) settingsMenu.scrollTop = 0;
  else placeAppleSettingsMenu(false);
}

btnSettings.onclick = e => {
  e.stopPropagation();
  toggleSettings();
};

document.querySelectorAll('[data-theme-val]').forEach(btn => {
  btn.onclick = () => {
    prefs.theme = btn.dataset.themeVal;
    savePrefs();
    applyTheme(prefs.theme);
  };
});

// Fecha o menu de configurações ao clicar fora, pressionar Esc ou acionar ações de dados
document.addEventListener('pointerdown', e => {
  if (settingsMenu.classList.contains('open') && !e.target.closest('.settings-wrap') && !settingsMenu.contains(e.target)) {
    toggleSettings(false);
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && settingsMenu.classList.contains('open')) {
    toggleSettings(false);
    btnSettings.focus();
  }
});
['copy', 'export', 'import'].forEach(id => {
  const el = $(id);
  const orig = el.onclick;
  el.onclick = () => {
    toggleSettings(false);
    if (orig) orig();
  };
});

function applyReduceMotion(enabled){
  const on = !!enabled;
  if (on) document.documentElement.setAttribute('data-reduce-motion', 'true');
  else document.documentElement.removeAttribute('data-reduce-motion');
  const cb = $('optReduceMotion');
  if (cb) cb.checked = on;
}

function applyAppleLook(){
  document.documentElement.setAttribute('data-apple', 'true');
  prefs.appleLook = true;
  if (typeof settingsMenu !== 'undefined' && settingsMenu.classList.contains('open')) {
    placeAppleSettingsMenu(true);
  }
}

$('optReduceMotion').onchange = e => {
  prefs.reduceMotion = e.target.checked;
  savePrefs();
  applyReduceMotion(prefs.reduceMotion);
};

// VAPID public key configurável (opcional via meta tag ou variável); quando vazio, o app registra o SW e salva preferência/estado
const PUSH_VAPID_PUBLIC_KEY = (document.querySelector('meta[name="vapid-public-key"]')?.content || '').trim();
const PUSH_SUB_KEY = KEY + '-push-sub-v1';

function urlBase64ToUint8Array(base64String){
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function isIosSafariBrowser(){
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
}

function isStandalonePwa(){
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
}

/* Instalação PWA. ?pwa= simula o aparelho: android, safari, chrome, edge, firefox, instagram, instalado. */
let deferredInstallPrompt = null;

function pwaPreviewMode(){
  try {
    const q = (new URLSearchParams(window.location.search).get('pwa') || '').toLowerCase();
    const map = {
      android: 'native',
      safari: 'ios-safari',
      'ios-safari': 'ios-safari',
      chrome: 'ios-chrome',
      'ios-chrome': 'ios-chrome',
      edge: 'ios-edge',
      'ios-edge': 'ios-edge',
      firefox: 'ios-firefox',
      'ios-firefox': 'ios-firefox',
      instagram: 'inapp',
      facebook: 'inapp',
      instalado: 'standalone',
      standalone: 'standalone'
    };
    return map[q] || '';
  } catch(_) {
    return '';
  }
}

function installContext(){
  const preview = pwaPreviewMode();
  if (preview) return preview;
  if (isStandalonePwa()) return 'standalone';
  const ua = navigator.userAgent || '';
  if (/Instagram|FBAN|FBAV|FB_IAB|FBIOS|Twitter|TikTok|Snapchat|LinkedInApp|WhatsApp/i.test(ua)) return 'inapp';
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios){
    if (/CriOS/i.test(ua)) return 'ios-chrome';
    if (/FxiOS/i.test(ua)) return 'ios-firefox';
    if (/EdgiOS/i.test(ua)) return 'ios-edge';
    return 'ios-safari';
  }
  return 'native';
}

function installIsOffered(){
  return installContext() !== 'standalone';
}

const INSTALL_NUDGE_KEY = KEY + '-install-nudge-off';
const INSTALL_DONE_KEY = KEY + '-install-done';

const INSTALL_ICONS = {
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 13V3"/><path d="M8 7l4-4 4 4"/><path d="M6 11v7a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-7"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/></svg>',
  dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>',
  out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5"/><path d="M19 5l-8 8"/><path d="M16 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h5"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v10"/><path d="M8 10l4 4 4-4"/><path d="M5 20h14"/></svg>'
};

const INSTALL_GUIDES = {
  'ios-safari': {
    title: 'Na Tela de Início',
    lead: 'Três toques no Safari.',
    note: 'Depois, abra o DinDin pelo ícone para entrar.',
    steps: [
      { icon: 'share', label: 'Compartilhar', hint: 'barra de baixo' },
      { icon: 'add', label: 'Tela de Início', hint: 'na lista' },
      { icon: 'phone', label: 'Abrir o ícone', hint: 'e entrar' }
    ]
  },
  'ios-chrome': {
    title: 'Na Tela de Início',
    lead: 'Três toques no Chrome.',
    note: 'Depois, abra o DinDin pelo ícone para entrar.',
    steps: [
      { icon: 'share', label: 'Compartilhar', hint: 'canto de cima' },
      { icon: 'add', label: 'Tela de Início', hint: 'na lista' },
      { icon: 'phone', label: 'Abrir o ícone', hint: 'e entrar' }
    ]
  },
  'ios-edge': {
    title: 'Na Tela de Início',
    lead: 'Três toques no Edge.',
    note: 'Depois, abra o DinDin pelo ícone para entrar.',
    steps: [
      { icon: 'dots', label: 'Menu', hint: 'barra de baixo' },
      { icon: 'add', label: 'Tela de Início', hint: 'em Compartilhar' },
      { icon: 'phone', label: 'Abrir o ícone', hint: 'e entrar' }
    ]
  },
  'ios-firefox': {
    title: 'Na Tela de Início',
    lead: 'Três toques no Firefox.',
    note: 'Depois, abra o DinDin pelo ícone para entrar.',
    steps: [
      { icon: 'menu', label: 'Menu', hint: 'barra de baixo' },
      { icon: 'add', label: 'Tela de Início', hint: 'em Compartilhar' },
      { icon: 'phone', label: 'Abrir o ícone', hint: 'e entrar' }
    ]
  },
  inapp: {
    title: 'Abra no Safari',
    lead: 'Daqui de dentro não instala.',
    note: 'No navegador, toque de novo em instalar.',
    steps: [
      { icon: 'dots', label: 'Mais opções', hint: 'os pontinhos' },
      { icon: 'out', label: 'Abrir fora', hint: 'Safari ou Chrome' },
      { icon: 'phone', label: 'Instalar', hint: 'na página nova' }
    ]
  },
  native: {
    title: 'Instalar o DinDin',
    lead: 'O navegador confirma em um toque.',
    note: 'O ícone fica na tela inicial ou no computador.',
    prompt: true,
    steps: [
      { icon: 'down', label: 'Instalar', hint: 'neste botão' },
      { icon: 'phone', label: 'Abrir o ícone', hint: 'e entrar' }
    ]
  },
  'native-sim': {
    title: 'Instalar o DinDin',
    lead: 'No Android e no computador, o navegador confirma em um toque.',
    note: 'Prévia: esta janela nativa não abre no teste.',
    sim: true,
    steps: [
      { icon: 'down', label: 'Instalar', hint: 'janela do Chrome' },
      { icon: 'phone', label: 'Abrir o ícone', hint: 'e entrar' }
    ]
  },
  'native-fallback': {
    title: 'Instalar o DinDin',
    lead: 'Pelo menu do navegador.',
    note: 'Depois, abra pelo ícone para entrar.',
    steps: [
      { icon: 'dots', label: 'Menu', hint: 'do Chrome' },
      { icon: 'down', label: 'Instalar app', hint: 'na lista' },
      { icon: 'phone', label: 'Abrir o ícone', hint: 'e entrar' }
    ]
  }
};

function installNudgeDismissed(){
  try { return localStorage.getItem(INSTALL_NUDGE_KEY) === '1'; } catch(_) { return false; }
}

async function appLooksInstalled(){
  if (installContext() === 'standalone') return true;
  try { if (localStorage.getItem(INSTALL_DONE_KEY) === '1') return true; } catch(_) {}
  if (navigator.getInstalledRelatedApps){
    try {
      const apps = await navigator.getInstalledRelatedApps();
      if (apps && apps.length) return true;
    } catch(_) {}
  }
  return false;
}

function syncInstallEntry(){
  const btn = $('installAppBtn');
  if (!btn) return;
  const offered = installIsOffered();
  btn.hidden = !offered;
  const preview = pwaPreviewMode();
  btn.title = preview ? 'Prévia de instalação: ' + preview : 'Instalar o DinDin neste aparelho';
  syncInstallNudge();
}

async function syncInstallNudge(){
  const bar = $('installNudge');
  if (!bar) return;
  const unboxOpen = $('unboxOverlay') && $('unboxOverlay').classList.contains('show');
  const authOpen = $('authModal') && $('authModal').classList.contains('show');
  if (!installIsOffered() || installNudgeDismissed() || unboxOpen || authOpen || await appLooksInstalled()){
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
}

function closeInstallModal(){
  const modal = $('installModal');
  if (modal) modal.classList.remove('show');
  const unboxOpen = $('unboxOverlay') && $('unboxOverlay').classList.contains('show');
  const authOpen = $('authModal') && $('authModal').classList.contains('show');
  const menuOpen = settingsMenu && settingsMenu.classList.contains('open');
  if (!unboxOpen && !authOpen && !menuOpen) document.body.classList.remove('menu-locked');
}

function openInstallModal(kind){
  const guide = INSTALL_GUIDES[kind] || INSTALL_GUIDES['native-fallback'];
  const title = $('installModalTitle');
  const lead = $('installModalLead');
  const body = $('installModalBody');
  const modal = $('installModal');
  if (!title || !lead || !body || !modal) return;
  title.textContent = guide.title;
  lead.textContent = guide.lead;
  const steps = guide.steps.map(step => (
    '<div class="install-visual-step"><div class="install-visual-ico">' + (INSTALL_ICONS[step.icon] || '') + '</div><b>' + step.label + '</b><small>' + step.hint + '</small></div>'
  )).join('');
  let html = (guide.sim ? '<p class="install-sim">Prévia</p>' : '') + '<div class="install-visual">' + steps + '</div>';
  if (guide.note) html += '<p class="install-visual-note">' + guide.note + '</p>';
  if (guide.prompt && deferredInstallPrompt) html += '<button type="button" class="unbox-btn-primary install-now" id="installNowBtn">Instalar agora</button>';
  body.innerHTML = html;
  const now = $('installNowBtn');
  if (now) now.onclick = async () => {
    if (!deferredInstallPrompt) return;
    try {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice && choice.outcome === 'accepted'){
        try { localStorage.setItem(INSTALL_DONE_KEY, '1'); } catch(_) {}
      }
    } catch(_) {}
    deferredInstallPrompt = null;
    closeInstallModal();
    syncInstallEntry();
  };
  modal.classList.add('show');
  document.body.classList.add('menu-locked');
}

function openInstallFlow(){
  const ctx = installContext();
  if (ctx === 'standalone') return;
  if (ctx === 'native'){
    if (deferredInstallPrompt && !pwaPreviewMode()) openInstallModal('native');
    else openInstallModal(pwaPreviewMode() === 'native' ? 'native-sim' : 'native-fallback');
    return;
  }
  openInstallModal(ctx);
}

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstallPrompt = e;
  syncInstallEntry();
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  try { localStorage.setItem(INSTALL_DONE_KEY, '1'); } catch(_) {}
  syncInstallEntry();
});

if ($('installAppBtn')){
  $('installAppBtn').onclick = () => {
    toggleSettings(false);
    openInstallFlow();
  };
}
if ($('installNudgeOpen')) $('installNudgeOpen').onclick = () => openInstallFlow();
if ($('installNudgeDismiss')) $('installNudgeDismiss').onclick = () => {
  try { localStorage.setItem(INSTALL_NUDGE_KEY, '1'); } catch(_) {}
  const bar = $('installNudge');
  if (bar) bar.hidden = true;
};
if ($('installModalClose')) $('installModalClose').onclick = closeInstallModal;
if ($('installModal')){
  $('installModal').addEventListener('click', e => {
    if (e.target === $('installModal')) closeInstallModal();
  });
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('installModal') && $('installModal').classList.contains('show')) closeInstallModal();
});
syncInstallEntry();

function updatePushUiState(){
  const enabled = prefs.pushEnabled !== false;
  const cb = $('optPushEnabled');
  if (cb) cb.checked = enabled;
  const note = $('pushPermNote');
  if (!note) return;

  if (!enabled){
    note.style.display = 'block';
    note.textContent = 'Lembretes pausados.';
    return;
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator)){
    note.style.display = 'block';
    note.textContent = isIosSafariBrowser() && !isStandalonePwa()
      ? 'No iPhone, adicione o DinDin à Tela de Início para ativar push com app fechado.'
      : 'Ligado por padrão (navegador sem suporte a push em segundo plano).';
    return;
  }
  if (Notification.permission === 'denied'){
    note.style.display = 'block';
    note.textContent = 'Ligado por padrão, mas bloqueado nas permissões do navegador/aparelho.';
    return;
  }
  if (Notification.permission !== 'granted'){
    note.style.display = 'block';
    note.textContent = isIosSafariBrowser() && !isStandalonePwa()
      ? 'Ligado por padrão · Para receber com app fechado no iPhone, adicione à Tela de Início.'
      : 'Ligado por padrão · Toque para confirmar a permissão do navegador.';
    return;
  }
  note.style.display = 'none';
  note.textContent = '';
}

async function registerServiceWorkerAndSyncPush(requestPermIfNeeded = false){
  if (prefs.pushEnabled === false){
    updatePushUiState();
    return;
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)){
    updatePushUiState();
    return;
  }
  try {
    const swUrl = new URL('./sw.js', window.location.href).href;
    const reg = await navigator.serviceWorker.register(swUrl);
    let perm = Notification.permission;
    if (perm === 'default' && requestPermIfNeeded){
      perm = await Notification.requestPermission();
    }
    updatePushUiState();
    if (perm !== 'granted' || !PUSH_VAPID_PUBLIC_KEY) return;

    let sub = await reg.pushManager.getSubscription();
    if (!sub){
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(PUSH_VAPID_PUBLIC_KEY)
      });
    }
    const subJson = sub.toJSON ? sub.toJSON() : JSON.parse(JSON.stringify(sub));
    try { localStorage.setItem(PUSH_SUB_KEY, JSON.stringify(subJson)); } catch(_) {}

    if (sb && currentUser && subJson && subJson.endpoint){
      await withTimeout(sb.from('push_subscriptions').upsert({
        user_id: currentUser.id,
        endpoint: subJson.endpoint,
        subscription_json: subJson,
        tz_offset_min: -new Date().getTimezoneOffset(),
        enabled: true,
        updated_at: new Date().toISOString()
      }, { onConflict: 'endpoint' }));
    }
  } catch(err) {
    console.warn('Push/SW não registrado neste contexto:', err);
    updatePushUiState();
  }
}

$('optPushEnabled').onchange = async e => {
  prefs.pushEnabled = !!e.target.checked;
  savePrefs();
  updatePushUiState();
  if (prefs.pushEnabled){
    await registerServiceWorkerAndSyncPush(true);
    toast('Lembretes (07h e 19h) ativados');
  } else {
    try {
      const savedSub = JSON.parse(localStorage.getItem(PUSH_SUB_KEY) || 'null');
      if (sb && currentUser && savedSub && savedSub.endpoint){
        await withTimeout(sb.from('push_subscriptions').update({ enabled: false, updated_at: new Date().toISOString() }).eq('endpoint', savedSub.endpoint));
      }
    } catch(_) {}
    toast('Lembretes pausados');
  }
};

async function triggerLocalTestNotification(){
  toggleSettings(false);
  if (!('Notification' in window)){
    return toast('Este navegador não suporta notificações');
  }
  let perm = Notification.permission;
  if (perm === 'default'){
    try {
      perm = await Notification.requestPermission();
    } catch(_) {
      perm = Notification.permission;
    }
  }
  updatePushUiState();
  if (perm !== 'granted'){
    return toast(perm === 'denied'
      ? 'Notificações bloqueadas nas configurações do navegador ou sistema'
      : 'Permissão não concedida neste aparelho');
  }

  const title = 'DinDin';
  const body = 'Teste: Fatura do cartão vence amanhã — R$ 120,00';
  const targetUrl = `./?month=${encodeURIComponent(curKey())}`;

  try {
    if ('serviceWorker' in navigator){
      const swUrl = new URL('./sw.js', window.location.href).href;
      const reg = await navigator.serviceWorker.register(swUrl);
      const readyReg = await navigator.serviceWorker.ready.catch(() => reg);
      if (readyReg && typeof readyReg.showNotification === 'function'){
        await readyReg.showNotification(title, {
          body,
          tag: 'dindin-local-test',
          renotify: true,
          data: { url: targetUrl }
        });
        return toast('Notificação de teste disparada neste aparelho');
      }
    }
    new Notification(title, { body });
    toast('Notificação de teste disparada neste aparelho');
  } catch(err) {
    console.warn('Falha no teste local de notificação:', err);
    toast('Não foi possível exibir a notificação neste contexto');
  }
}

if ($('testNotifBtn')) $('testNotifBtn').onclick = triggerLocalTestNotification;

const PUSH_PROMPT_STATE_KEY = KEY + '-push-prompt-v1';
const PUSH_LEGACY_SEEN_KEY = KEY + '-push-legacy-seen-v1';
const ONBOARDED_CHECK_KEY = 'planejador-unbox-v1-done';

let pushPromptState = {
  newUserStage: 'awaiting_first_item', // 'awaiting_first_item' | 'done'
  legacySawFirstUpdate: false,
  dismissedOnce: false,
  neverShowAgain: false,
  shownThisSession: false
};
try {
  const savedPps = JSON.parse(localStorage.getItem(PUSH_PROMPT_STATE_KEY) || 'null');
  if (savedPps && typeof savedPps === 'object'){
    pushPromptState = Object.assign(pushPromptState, savedPps);
  }
} catch(_) {}

// Detecta usuários antigos que já tinham dados ou já haviam concluído o onboarding antes desta atualização
const hadPriorUserDataAtBoot = !!(
  (Array.isArray(items) && items.length > 0) ||
  (Array.isArray(cards) && cards.length > 0) ||
  (() => { try { return localStorage.getItem(ONBOARDED_CHECK_KEY) === '1'; } catch(_) { return false; } })()
);
if (hadPriorUserDataAtBoot && pushPromptState.newUserStage === 'awaiting_first_item'){
  pushPromptState.newUserStage = 'done';
}

function savePushPromptState(){
  try { localStorage.setItem(PUSH_PROMPT_STATE_KEY, JSON.stringify(pushPromptState)); } catch(_) {}
}

function hasAnyOverduePendingItem(){
  const today = todayStr();
  for (const i of items){
    if (i && !i.paid && typeof i.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(i.date)){
      if (i.date < today) return true;
    }
  }
  const validCardMap = new Map(cards.map(c => [String(c.id), c]));
  const buckets = new Map();
  for (const i of items){
    if (!i || i.kind !== 'out' || i.type !== 'cred' || !i.cardId) continue;
    const card = validCardMap.get(String(i.cardId));
    if (!card) continue;
    const billYm = itemViewKey(i);
    const bKey = `${card.id}:${billYm}`;
    if (!buckets.has(bKey)) buckets.set(bKey, { card, billYm, total: 0 });
    buckets.get(bKey).total = Math.round((buckets.get(bKey).total + Number(i.val || 0)) * 100) / 100;
  }
  for (const [bKey, b] of buckets.entries()){
    const m = getCardBillMetrics(b.card.id, b.billYm);
    if (m.remainingHere <= 0) continue;
    const dueDate = buildBillDateInYm(b.billYm, b.card.dueDay);
    if (dueDate < today) return true;
  }
  return false;
}

let isNotifPromptOpen = false;
let notifPromptWaitTimer = null;

function isAnyBlockingScreenOpen(){
  const unboxEl = $('unboxOverlay');
  const authEl = $('authModal');
  const lateEl = $('lateModal');
  const seriesEl = $('seriesDialog');
  const editEl = $('editItemModal');
  const crEl = $('customRepeatModal');
  const cardsEl = $('cardsModal');
  const payEl = $('ccPayDialog');
  const trashEl = $('trashModal');
  const wnEl = $('whatsNewModal');
  return !!(
    (unboxEl && unboxEl.classList.contains('show')) ||
    (authEl && authEl.classList.contains('show')) ||
    (lateEl && lateEl.classList.contains('show')) ||
    (seriesEl && seriesEl.classList.contains('show')) ||
    (editEl && editEl.classList.contains('show')) ||
    (crEl && crEl.classList.contains('show')) ||
    (cardsEl && cardsEl.classList.contains('show')) ||
    (payEl && payEl.classList.contains('show')) ||
    (trashEl && trashEl.classList.contains('show')) ||
    (wnEl && wnEl.classList.contains('show'))
  );
}

function openActivateReminderDialog(showNeverOption = false){
  const modal = $('notifPromptModal');
  const neverWrap = $('notifNeverWrap');
  const allowBtn = $('notifAllowBtn');
  const laterBtn = $('notifLaterBtn');
  const neverBtn = $('notifNeverBtn');
  if (!modal || !allowBtn || !laterBtn) return;

  isNotifPromptOpen = true;
  pushPromptState.shownThisSession = true;
  savePushPromptState();

  $('notifPromptTitle').textContent = 'Ativar Lembrete?';
  $('notifPromptDesc').textContent = showNeverOption
    ? 'Você tem pendência atrasada. Ative os lembretes das 07h e 19h para ser avisado 1 dia antes, no dia e a cada 5 dias.'
    : 'Ative os lembretes das 07h e 19h para receber avisos 1 dia antes, no dia e a cada 5 dias em atraso.';

  if (neverWrap) neverWrap.hidden = !showNeverOption;

  const closePrompt = () => {
    isNotifPromptOpen = false;
    modal.classList.remove('show');
    allowBtn.onclick = null;
    laterBtn.onclick = null;
    if (neverBtn) neverBtn.onclick = null;
    modal.onclick = null;
    document.removeEventListener('keydown', onKey);
  };

  const onKey = e => {
    if (e.key === 'Escape'){
      pushPromptState.dismissedOnce = true;
      savePushPromptState();
      closePrompt();
    }
  };

  allowBtn.onclick = async () => {
    let perm = ('Notification' in window) ? Notification.permission : 'denied';
    if (perm === 'default' && typeof Notification.requestPermission === 'function'){
      try {
        perm = await Notification.requestPermission();
      } catch(_) {
        perm = Notification.permission;
      }
    }
    pushPromptState.neverShowAgain = true;
    savePushPromptState();
    closePrompt();
    updatePushUiState();
    if (perm === 'granted'){
      await registerServiceWorkerAndSyncPush(false);
      toast('Lembretes ativados (07h e 19h)');
    } else if (perm === 'denied'){
      toast('Notificações bloqueadas nas configurações do navegador ou sistema');
    } else {
      pushPromptState.dismissedOnce = true;
      pushPromptState.neverShowAgain = false;
      pushPromptState.shownThisSession = false;
      savePushPromptState();
      toast('Permissão não concluída — você pode ativar nas configurações');
    }
  };

  laterBtn.onclick = () => {
    pushPromptState.dismissedOnce = true;
    savePushPromptState();
    closePrompt();
  };

  if (neverBtn){
    neverBtn.onclick = () => {
      pushPromptState.neverShowAgain = true;
      savePushPromptState();
      closePrompt();
    };
  }

  modal.onclick = e => {
    if (e.target === modal){
      pushPromptState.dismissedOnce = true;
      savePushPromptState();
      closePrompt();
    }
  };

  document.addEventListener('keydown', onKey);
  modal.classList.add('show');
  setTimeout(() => allowBtn.focus(), 50);
}

function evaluateNotificationPermissionPrompt(triggerReason = 'open'){
  if (prefs.pushEnabled === false) return;
  if (pushPromptState.neverShowAgain) return;
  if (isNotifPromptOpen || pushPromptState.shownThisSession) return;
  if (!('Notification' in window) || Notification.permission !== 'default') return;

  const isExistingUser = pushPromptState.newUserStage === 'done' || hadPriorUserDataAtBoot;
  const overdueNow = hasAnyOverduePendingItem();

  let shouldShow = false;
  let includeNever = false;

  if (!isExistingUser){
    // Novo usuário: só sugere logo após o primeiro registro/lançamento
    if (triggerReason === 'first_item' && pushPromptState.newUserStage === 'awaiting_first_item'){
      pushPromptState.newUserStage = 'done';
      savePushPromptState();
      shouldShow = true;
      includeNever = false;
    }
  } else {
    // Usuário já existente: 1ª vez após esta atualização ao abrir o app
    if (!pushPromptState.legacySawFirstUpdate){
      pushPromptState.legacySawFirstUpdate = true;
      savePushPromptState();
      shouldShow = true;
      includeNever = false;
    } else if (pushPromptState.dismissedOnce && overdueNow){
      // Se clicou em "Agora não", sugere novamente quando houver conta atrasada (com "não mostrar mais" discreto)
      shouldShow = true;
      includeNever = true;
    }
  }

  if (!shouldShow) return;

  const tryOpenWhenReady = (retriesLeft = 20) => {
    if (isNotifPromptOpen || pushPromptState.shownThisSession) return;
    if (!isAnyBlockingScreenOpen()){
      openActivateReminderDialog(includeNever);
      return;
    }
    if (retriesLeft > 0){
      notifPromptWaitTimer = setTimeout(() => tryOpenWhenReady(retriesLeft - 1), 350);
    }
  };

  clearTimeout(notifPromptWaitTimer);
  notifPromptWaitTimer = setTimeout(() => tryOpenWhenReady(20), 450);
}

// Reavalia permissão ao voltar para a aba e ao abrir o app
window.addEventListener('focus', () => {
  updatePushUiState();
  if (pushPromptState.dismissedOnce && hasAnyOverduePendingItem()){
    pushPromptState.shownThisSession = false;
    evaluateNotificationPermissionPrompt('overdue_recheck');
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden){
    updatePushUiState();
  }
});

// Abre mês indicado na URL (?month=YYYY-MM) quando o usuário toca numa notificação push
(function applyDeepLinkMonth(){
  try {
    const mParam = new URLSearchParams(window.location.search).get('month');
    if (mParam && /^\d{4}-\d{2}$/.test(mParam)){
      const [py, pm] = mParam.split('-').map(Number);
      if (pm >= 1 && pm <= 12){
        ym = { y: py, m: pm - 1 };
      }
    }
  } catch(_) {}
})();

/* ---------- Tela "Novidades no DinDin" (estilo iOS · abre 1x por versão) ---------- */
// Para lançar uma próxima atualização, basta alterar `version` e os itens de `features` abaixo:
const RELEASE_NOTES = {
  version: '2.9',
  title: 'O DinDin foi atualizado',
  features: [
    {
      color: 'blue',
      icon: '<svg viewBox="0 0 24 24"><path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3z"/><path d="M18 14l.7 2.1L21 17l-2.3.7L18 20l-.7-2.3L15 17l2.3-.7L18 14z"/></svg>',
      title: 'Pequenos polimentos',
      desc: 'O app está um pouco diferente. O jeito de usar continua o mesmo.'
    }
  ]
};

const SEEN_VERSION_KEY = KEY + '-seen-version';
const whatsNewModal = $('whatsNewModal');

function renderReleaseNotesUI(){
  const verFoot = $('appVersion');
  if (verFoot) verFoot.textContent = `DinDin · v${RELEASE_NOTES.version}`;
  const titleEl = $('wnTitle');
  if (titleEl) titleEl.textContent = RELEASE_NOTES.title;
  const badgeEl = $('wnVerBadge');
  if (badgeEl) badgeEl.textContent = `Versão ${RELEASE_NOTES.version}`;
  const listEl = $('wnFeaturesList');
  if (listEl){
    listEl.innerHTML = RELEASE_NOTES.features.map(f => `
      <div class="wn-ios-row">
        <div class="wn-ios-ico ${f.color || 'blue'}">${f.icon}</div>
        <div class="wn-ios-copy">
          <b>${f.title}</b>
          <span>${f.desc}</span>
        </div>
      </div>
    `).join('');
  }
  syncWhatsNewMenuPill();
}

function hasSeenCurrentRelease(){
  try {
    return localStorage.getItem(SEEN_VERSION_KEY) === RELEASE_NOTES.version;
  } catch(_) {
    return false;
  }
}

function markCurrentReleaseSeen(){
  try { localStorage.setItem(SEEN_VERSION_KEY, RELEASE_NOTES.version); } catch(_) {}
  syncWhatsNewMenuPill();
}

function syncWhatsNewMenuPill(){
  const pill = $('wnMenuPill');
  if (pill) pill.textContent = hasSeenCurrentRelease() ? '' : 'Novo';
}

function openWhatsNew(){
  toggleSettings(false);
  renderReleaseNotesUI();
  whatsNewModal.classList.add('show');
  setTimeout(() => $('closeWhatsNewBtn')?.focus(), 80);
}

function closeWhatsNew(){
  whatsNewModal.classList.remove('show');
  markCurrentReleaseSeen();
}

renderReleaseNotesUI();
$('openWhatsNew').onclick = openWhatsNew;
$('closeWhatsNewBtn').onclick = closeWhatsNew;
whatsNewModal.onclick = e => { if (e.target === whatsNewModal) closeWhatsNew(); };
$('loadSample').onclick = () => { toggleSettings(false); loadSampleData(); };

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if ($('customRepeatModal')?.classList.contains('show')) return closeCustomRepeatModal(false);
    if ($('editItemModal')?.classList.contains('show')) return closeEditModal();
    if (whatsNewModal.classList.contains('show')) return closeWhatsNew();
    const activeCard = (document.activeElement && document.activeElement.closest('.card.open')) || document.querySelector('.card.editing, .card.open');
    if (activeCard) closePanel(activeCard.id);
  }
});

applyTheme(prefs.theme);
applyReduceMotion(prefs.reduceMotion);
applyAppleLook();
if (appleStoredOff) savePrefsLocalOnly();
if (prefs.pushEnabled !== false){
  registerServiceWorkerAndSyncPush(false);
  evaluateNotificationPermissionPrompt('open');
} else {
  updatePushUiState();
}


/* Bloqueio extra de zoom por duplo toque rápido no Safari iOS (apenas mobile <= 680px) */
if (window.matchMedia('(max-width: 680px)').matches) {
  let lastTouchEnd = 0;
  document.addEventListener('touchend', e => {
    if (e.target && e.target.closest && e.target.closest('.chat-view')) return;
    const nowTouch = Date.now();
    if (nowTouch - lastTouchEnd <= 300) {
      e.preventDefault();
    }
    lastTouchEnd = nowTouch;
  }, { passive: false });
}

/* Move os controles do calendário para abaixo do cabeçalho apenas no mobile (<= 680px) */
(function syncMobileHeaderLayout(){
  const mq = window.matchMedia('(max-width: 680px)');
  const barCenter = $('barCenter');
  const calWrap = document.querySelector('.cal-wrap');
  const mobSlot = $('mobCalSlot');
  if (!barCenter || !calWrap || !mobSlot) return;

  const applyLayout = isMobile => {
    if (isMobile) {
      if (calWrap.parentElement !== mobSlot) mobSlot.append(calWrap);
    } else {
      if (calWrap.parentElement !== barCenter) barCenter.append(calWrap);
    }
  };

  applyLayout(mq.matches);
  if (mq.addEventListener) mq.addEventListener('change', e => applyLayout(e.matches));
})();


/* ---------- Gerenciamento de Cartões de Crédito & Pagamento de Faturas ---------- */
let editingCardModalId = null;
let selectedCcColor = '#a855f7';
let cardPayCtx = null;

function updateCardsBadge(){
  const b = $('cardsMenuCount');
  if (b) b.textContent = cards.length ? String(cards.length) : '';
}

function renderSavedCardsModalList(highlightId){
  const box = $('cardsSavedList');
  if (!box) return;
  box.innerHTML = '';
  if (!cards.length){
    box.innerHTML = '<div style="font-size:13px;color:var(--muted);padding:6px 2px">Nenhum cartão cadastrado ainda.</div>';
    return;
  }
  for (const c of cards){
    const row = mk('div', 'cc-manage-item' + (c.id === highlightId ? ' just-added' : ''));
    row.innerHTML = `
      <div>
        <b><span class="cc-dot" style="background:${c.color || '#a855f7'}"></span>${chatEsc(c.name)}</b>
        <small>Fecha dia ${c.closeDay} · Vence dia ${c.dueDay}</small>
      </div>
      <div style="display:flex;gap:6px">
        <button type="button" class="btn ghost" style="min-height:32px;padding:0 12px;font-size:12px" data-edit-cc="${c.id}">Editar</button>
        <button type="button" class="btn danger-ghost" style="min-height:32px;padding:0 10px;font-size:12px" data-del-cc="${c.id}" title="Excluir cartão">✕</button>
      </div>
    `;
    row.querySelector('[data-edit-cc]').onclick = () => {
      editingCardModalId = c.id;
      $('ccFormSubTitle').textContent = `Editando ${c.name}`;
      $('ccNameInp').value = c.name;
      $('ccCloseInp').value = c.closeDay;
      $('ccDueInp').value = c.dueDay;
      selectedCcColor = c.color || '#a855f7';
      document.querySelectorAll('[data-cc-col]').forEach(d => d.classList.toggle('on', d.dataset.ccCol === selectedCcColor));
      $('cancelCardEditBtn').hidden = false;
      $('ccNameInp').focus();
    };
    row.querySelector('[data-del-cc]').onclick = () => {
      if (!confirm(`Remover o cartão "${c.name}"? As compras dele continuarão na lista como crédito avulso.`)) return;
      cards = cards.filter(x => x.id !== c.id);
      items.forEach(x => { if (x.cardId === c.id) delete x.cardId; });
      Object.keys(cardPayments).forEach(k => { if (k.startsWith(c.id + ':')) delete cardPayments[k]; });
      saveCardsState();
      save();
      renderOutCardSelect(false);
      renderSavedCardsModalList();
      render();
      toast('Cartão removido');
    };
    box.appendChild(row);
  }
}

function resetCardModalForm(){
  editingCardModalId = null;
  if ($('ccFormSubTitle')) $('ccFormSubTitle').textContent = 'Cadastrar novo cartão';
  if ($('ccNameInp')) $('ccNameInp').value = '';
  if ($('ccCloseInp')) $('ccCloseInp').value = '10';
  if ($('ccDueInp')) $('ccDueInp').value = '17';
  selectedCcColor = '#a855f7';
  document.querySelectorAll('[data-cc-col]').forEach(d => d.classList.toggle('on', d.dataset.ccCol === selectedCcColor));
  if ($('cancelCardEditBtn')) $('cancelCardEditBtn').hidden = true;
}

function openCardsModal(){
  toggleSettings(false);
  resetCardModalForm();
  renderSavedCardsModalList();
  $('cardsModal').classList.add('show');
  setTimeout(() => $('ccNameInp')?.focus(), 60);
}
function closeCardsModal(){
  $('cardsModal').classList.remove('show');
}

if ($('openCardsMenuBtn')) $('openCardsMenuBtn').onclick = openCardsModal;
if ($('openNewCardFormBtn')) $('openNewCardFormBtn').onclick = openCardsModal;
if ($('closeCardsModal')) $('closeCardsModal').onclick = closeCardsModal;
if ($('cancelCardEditBtn')) $('cancelCardEditBtn').onclick = resetCardModalForm;
if ($('cardsModal')) $('cardsModal').onclick = e => { if (e.target === $('cardsModal')) closeCardsModal(); };

if ($('ccColorPicker')){
  $('ccColorPicker').onclick = e => {
    const dot = e.target.closest('[data-cc-col]');
    if (!dot) return;
    selectedCcColor = dot.dataset.ccCol;
    document.querySelectorAll('[data-cc-col]').forEach(d => d.classList.toggle('on', d === dot));
  };
}

if ($('saveCardModalBtn')){
  $('saveCardModalBtn').onclick = () => {
    const name = ($('ccNameInp').value || '').trim();
    const closeDay = Math.min(31, Math.max(1, parseInt($('ccCloseInp').value || '10', 10) || 10));
    const dueDay = Math.min(31, Math.max(1, parseInt($('ccDueInp').value || '17', 10) || 17));
    if (!name) return toast('Informe o nome do cartão');

    let savedId = editingCardModalId;
    if (editingCardModalId){
      const target = cards.find(c => c.id === editingCardModalId);
      if (target){
        target.name = name;
        target.closeDay = closeDay;
        target.dueDay = dueDay;
        target.color = selectedCcColor;
      }
    } else {
      savedId = 'cc-' + uid();
      cards.push({ id: savedId, name, closeDay, dueDay, color: selectedCcColor });
      renderOutCardSelect(false);
      if ($('outCardId')) $('outCardId').value = savedId;
      updateOutCardBillHint();
    }
    saveCardsState();
    resetCardModalForm();
    renderSavedCardsModalList(savedId);
    render();
  };
}

function askCardBillDialog(card, billYm, startInPartialMode = false){
  return new Promise(resolve => {
    const m = getCardBillMetrics(card.id, billYm);
    const totalBill = m.totalBill;
    const currentPaid = m.paidAmt;
    const currentRolled = m.rolledAmt;
    const remaining = m.remainingHere; // O que ainda falta resolver NESTE mês (total - pago - já jogado p/ próx. mês)
    const hasProgressNow = (currentPaid > 0 || currentRolled > 0) && remaining > 0;
    const isSettledByRoll = m.isSettledHere && currentRolled > 0 && !m.isFullyPaid;
    let enteringPartial = !!(startInPartialMode && remaining > 0);
    let enteringRollover = false;

    const dlg = $('ccPayDialog');
    const badge = $('ccPayDlgBadge');
    const title = $('ccPayDlgTitle');
    const desc = $('ccPayDlgDesc');
    const moreBtn = $('ccPayMoreBtn');
    const moreMenu = $('ccPayMoreMenu');
    const rollOptBtn = $('ccPayRolloverOpt');
    const rollOptLbl = $('ccPayRolloverOptLbl');

    const partialArea = $('ccPayPartialArea');
    const partialLbl = $('ccPayPartialLbl');
    const partialInp = $('ccPayPartialVal');
    const partialNote = $('ccPayPartialNote');

    const rollArea = $('ccPayRolloverArea');
    const rollLbl = $('ccPayRolloverLbl');
    const rollInp = $('ccPayRolloverVal');
    const rollNote = $('ccPayRolloverNote');

    const btnCancel = $('ccPayBtnCancel');
    const btnUnmark = $('ccPayBtnUnmark');
    const btnPartial = $('ccPayBtnPartial');
    const btnConfirm = $('ccPayBtnConfirm');

    const nextYmStr = shiftYmStr(billYm, 1);
    const [ny, nm] = nextYmStr.split('-').map(Number);
    const nextMonthLabel = new Date(ny, nm - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });

    badge.textContent = card.name;
    partialInp.value = '';
    partialNote.textContent = '';
    rollInp.value = remaining > 0 ? String(remaining) : '';
    rollNote.textContent = '';

    const canRollover = remaining > 0;
    if (moreBtn && moreMenu){
      moreBtn.hidden = !canRollover;
      moreMenu.hidden = true;
      moreMenu.classList.remove('open');
      moreBtn.setAttribute('aria-expanded', 'false');
    }
    if (rollOptLbl){
      rollOptLbl.textContent = hasProgressNow
        ? `Jogar restante (${brl(remaining)}) pro próximo mês`
        : 'Jogar fatura pro próximo mês';
    }

    const setMoreMenuOpen = open => {
      if (!moreMenu || !moreBtn) return;
      moreMenu.hidden = !open;
      moreMenu.classList.toggle('open', !!open);
      moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };

    const visSummary = $('ccPayVisualSummary');
    const resolvedSum = Math.min(totalBill, Math.round((currentPaid + currentRolled) * 100) / 100);
    const paidPct = totalBill > 0 ? Math.min(100, Math.round((resolvedSum / totalBill) * 100)) : 0;
    const renderVisualSummary = show => {
      if (!visSummary) return;
      visSummary.hidden = !show;
      visSummary.style.display = show ? 'block' : 'none';
      if (show){
        $('ccPayPaidLbl').textContent = currentRolled > 0
          ? `Já pago (${brl(currentRolled)} no próx. mês)`
          : `Já pago (${paidPct}%)`;
        $('ccPayPaidVal').textContent = brl(currentPaid);
        $('ccPayRemVal').textContent = brl(remaining);
        $('ccPayTotVal').textContent = currentRolled > 0
          ? `${brl(totalBill)} (${brl(m.effectiveTotalHere)} neste mês)`
          : brl(totalBill);
        $('ccPayBarFill').style.width = `${paidPct}%`;
      }
    };

    const updateRolloverNote = () => {
      const rVal = Math.round((parseFloat(rollInp.value) || 0) * 100) / 100;
      if (rVal <= 0){
        rollNote.textContent = '';
      } else if (rVal > remaining){
        rollNote.textContent = `O valor máximo disponível para jogar agora é ${brl(remaining)}.`;
      } else {
        const stillHere = Math.max(0, Math.round((remaining - rVal) * 100) / 100);
        const totalInNext = Math.round((currentRolled + rVal) * 100) / 100;
        const nextTxt = currentRolled > 0
          ? `Total enviado para ${nextMonthLabel} ficará em ${brl(totalInNext)}`
          : `Serão lançados ${brl(rVal)} na fatura de ${nextMonthLabel}`;
        rollNote.textContent = `${nextTxt}${stillHere > 0 ? ` · Restarão ${brl(stillHere)} para pagar neste mês.` : ' · Nada ficará pendente neste mês.'}`;
      }
    };

    const syncDialogMode = () => {
      if (enteringRollover){
        title.textContent = 'Jogar para o próximo mês';
        desc.hidden = true;
        renderVisualSummary(hasProgressNow);
        partialArea.hidden = true;
        partialArea.style.display = 'none';
        rollArea.hidden = false;
        rollArea.style.display = 'flex';
        rollLbl.childNodes[0].textContent = hasProgressNow
          ? `Quanto do restante (${brl(remaining)}) jogar para ${nextMonthLabel}? (R$) `
          : `Qual valor jogar para ${nextMonthLabel}? (máx. ${brl(remaining)}) `;
        updateRolloverNote();
        btnUnmark.hidden = true;
        btnPartial.hidden = true;
        btnConfirm.textContent = `Jogar para ${nextMonthLabel}`;
        setTimeout(() => rollInp.focus(), 40);
      } else if (enteringPartial){
        rollArea.hidden = true;
        rollArea.style.display = 'none';
        title.textContent = hasProgressNow ? 'Pagar mais uma parte' : 'Pagamento parcial da fatura';
        if (hasProgressNow){
          desc.hidden = true;
          renderVisualSummary(true);
        } else {
          desc.hidden = false;
          renderVisualSummary(false);
          desc.innerHTML = `Valor total da fatura: <b>${brl(totalBill)}</b>. O restante irá para o próximo mês após o vencimento (dia ${card.dueDay}).`;
        }
        partialArea.hidden = false;
        partialArea.style.display = 'flex';
        partialLbl.childNodes[0].textContent = hasProgressNow
          ? `Quanto a mais você pagou agora? (máx. ${brl(remaining)}) `
          : `Quanto você pagou agora? (máx. ${brl(remaining)}) `;
        btnUnmark.hidden = true;
        btnPartial.hidden = true;
        btnConfirm.textContent = 'Confirmar valor';
        setTimeout(() => partialInp.focus(), 40);
      } else {
        partialArea.hidden = true;
        partialArea.style.display = 'none';
        rollArea.hidden = true;
        rollArea.style.display = 'none';
        if (hasProgressNow){
          title.textContent = currentPaid > 0 ? 'Fatura paga parcialmente' : 'Parte enviada ao próximo mês';
          desc.hidden = true;
          renderVisualSummary(true);
          btnUnmark.hidden = false;
          btnPartial.hidden = false;
          btnPartial.textContent = currentPaid > 0 ? 'Pagar mais um pouco' : 'Pagar parcial neste mês';
          btnConfirm.textContent = `Quitar restante (${brl(remaining)})`;
        } else if (isSettledByRoll){
          title.textContent = 'Saldo enviado ao próximo mês';
          desc.hidden = false;
          renderVisualSummary(false);
          desc.innerHTML = currentPaid > 0
            ? `Você pagou <b>${brl(currentPaid)}</b> neste mês e enviou <b>${brl(currentRolled)}</b> para a fatura de <b>${nextMonthLabel}</b>.`
            : `O valor de <b>${brl(currentRolled)}</b> foi enviado para a fatura de <b>${nextMonthLabel}</b>.`;
          btnUnmark.hidden = false;
          btnPartial.hidden = true;
          btnConfirm.textContent = `Quitar tudo neste mês (${brl(totalBill)})`;
        } else if (m.isFullyPaid){
          title.textContent = 'Fatura já está paga';
          desc.hidden = false;
          renderVisualSummary(false);
          desc.innerHTML = `Esta fatura de <b>${brl(totalBill)}</b> está marcada como paga.`;
          btnUnmark.hidden = false;
          btnPartial.hidden = true;
          btnConfirm.textContent = 'Manter paga';
        } else {
          title.textContent = 'Você pagou o valor total desta fatura?';
          desc.hidden = false;
          renderVisualSummary(false);
          desc.innerHTML = `Valor total da fatura: <b>${brl(totalBill)}</b>. Se pagou apenas uma parte, clique em <b>Paguei parcial</b>.`;
          btnUnmark.hidden = true;
          btnPartial.hidden = false;
          btnPartial.textContent = 'Paguei parcial';
          btnConfirm.textContent = 'Sim, paguei tudo';
        }
      }
    };

    const cleanup = result => {
      setMoreMenuOpen(false);
      dlg.classList.remove('show');
      btnCancel.onclick = null;
      btnUnmark.onclick = null;
      btnPartial.onclick = null;
      btnConfirm.onclick = null;
      if (moreBtn) moreBtn.onclick = null;
      if (rollOptBtn) rollOptBtn.onclick = null;
      partialInp.oninput = null;
      rollInp.oninput = null;
      dlg.onclick = null;
      document.removeEventListener('keydown', onKey);
      resolve(result);
    };

    const onKey = e => {
      if (e.key === 'Escape'){
        if (moreMenu && !moreMenu.hidden){
          setMoreMenuOpen(false);
          return;
        }
        cleanup(null);
      }
      if (e.key === 'Enter' && (enteringPartial || enteringRollover)){
        e.preventDefault();
        btnConfirm.click();
      }
    };

    if (moreBtn){
      moreBtn.onclick = e => {
        e.stopPropagation();
        setMoreMenuOpen(moreMenu.hidden);
      };
    }
    if (rollOptBtn){
      rollOptBtn.onclick = e => {
        e.stopPropagation();
        setMoreMenuOpen(false);
        enteringPartial = false;
        enteringRollover = true;
        if (!rollInp.value) rollInp.value = String(remaining);
        syncDialogMode();
      };
    }

    partialInp.oninput = () => {
      const addVal = Math.round((parseFloat(partialInp.value) || 0) * 100) / 100;
      const newTotalPaid = Math.round((currentPaid + addVal) * 100) / 100;
      const remAfter = Math.max(0, Math.round((remaining - addVal) * 100) / 100);
      if (addVal <= 0){
        partialNote.textContent = '';
      } else if (addVal > remaining){
        partialNote.textContent = `Valor acima do restante neste mês (${brl(remaining)}).`;
      } else if (remAfter === 0){
        partialNote.textContent = currentRolled > 0
          ? `Com esse valor você quita tudo que ficou neste mês (${brl(currentRolled)} continuam em ${nextMonthLabel}).`
          : 'Com esse valor a fatura ficará 100% quitada!';
      } else {
        partialNote.textContent = `Total pago neste mês passará para ${brl(newTotalPaid)} · Restarão ${brl(remAfter)} aqui${currentRolled > 0 ? ` (${brl(currentRolled)} já estão em ${nextMonthLabel})` : ` (vão para o mês seguinte após o dia ${card.dueDay})`}.`;
      }
    };

    rollInp.oninput = updateRolloverNote;

    btnCancel.onclick = () => cleanup(null);
    btnUnmark.onclick = () => cleanup({ action: 'unmark' });
    btnPartial.onclick = () => {
      enteringRollover = false;
      enteringPartial = true;
      syncDialogMode();
    };
    btnConfirm.onclick = () => {
      if (enteringRollover){
        const rVal = Math.round((parseFloat(rollInp.value) || 0) * 100) / 100;
        if (rVal <= 0 || rVal > remaining){
          toast(`Informe um valor entre R$ 0,01 e ${brl(remaining)}`);
          rollInp.focus();
          return;
        }
        cleanup({ action: 'rollover', rollAmount: rVal });
      } else if (enteringPartial){
        const addVal = Math.round((parseFloat(partialInp.value) || 0) * 100) / 100;
        if (addVal <= 0 || addVal > remaining){
          toast(`Informe um valor entre R$ 0,01 e ${brl(remaining)}`);
          partialInp.focus();
          return;
        }
        cleanup({ action: 'partial', addAmount: addVal });
      } else if (m.isFullyPaid){
        cleanup(null);
      } else if (isSettledByRoll){
        // Usuário clicou em "Quitar tudo neste mês (R$ totalBill)" -> desfaz rolagem e marca 100% pago aqui
        cleanup({ action: 'full_undo_roll' });
      } else if (hasProgressNow && currentRolled > 0){
        // Usuário clicou em "Quitar restante (R$ remaining)" -> paga o restante que ficou neste mês e preserva os R$ jogados p/ próx. mês!
        cleanup({ action: 'settle_remaining_here', addAmount: remaining });
      } else {
        cleanup({ action: 'full' });
      }
    };

    dlg.onclick = e => {
      if (moreMenu && !moreMenu.hidden && !e.target.closest('.cc-pay-more-wrap')){
        setMoreMenuOpen(false);
        return;
      }
      if (e.target === dlg) cleanup(null);
    };
    document.addEventListener('keydown', onKey);

    syncDialogMode();
    dlg.classList.add('show');
    setTimeout(() => btnConfirm.focus(), 50);
  });
}

async function handleCardBillPaymentFlow(card, billYm, totalBill, currentPaid, startInPartialMode = false, sparkleEl = null){
  const choice = await askCardBillDialog(card, billYm, startInPartialMode);
  if (!choice) return;

  const key = `${card.id}:${billYm}`;
  const mBefore = getCardBillMetrics(card.id, billYm);

  if (choice.action === 'unmark'){
    mutate(() => {
      undoRolloverForCardBill(key);
      delete cardPayments[key];
      syncCardItemsPaidState(card.id, billYm);
    }, `Pagamento e transferências de ${card.name} desmarcados`, true);
    saveCardsState();
    return;
  }

  if (choice.action === 'rollover'){
    const rollAmt = Math.round(Number(choice.rollAmount || 0) * 100) / 100;
    const totalRolledTarget = Math.min(
      Math.max(0, Math.round((mBefore.totalBill - mBefore.paidAmt) * 100) / 100),
      Math.round((mBefore.rolledAmt + rollAmt) * 100) / 100
    );
    if (sparkleEl) spawnSparkles(sparkleEl);
    playFeedbackSound('partial');

    mutate(() => {
      // Preserva exatamente o que o usuário realmente pagou (sem inflar paidAmount!) e define o total jogado sem somar em dobro
      cardPayments[key] = {
        paidAmount: mBefore.paidAmt,
        rolledOver: true,
        rolledAmount: totalRolledTarget,
        realPaidFixed: true
      };
      rolloverPartialCardBillToNextMonth(card, billYm, totalRolledTarget, false);
      syncCardItemsPaidState(card.id, billYm);
    }, '', true);

    const mAfter = getCardBillMetrics(card.id, billYm);
    toast(
      mAfter.remainingHere > 0
        ? `${brl(rollAmt)} jogados p/ o próx. mês · Faltam ${brl(mAfter.remainingHere)} neste mês`
        : `${brl(rollAmt)} jogados p/ o próx. mês · Nada pendente neste mês`,
      true
    );

    expandedCardGroups.add(card.id);
    saveCardsState();
    return;
  }

  if (choice.action === 'full' || choice.action === 'full_undo_roll'){
    if (sparkleEl) spawnSparkles(sparkleEl);
    playFeedbackSound('paid');
    const hadRoll = mBefore.hasRollover;
    mutate(() => {
      undoRolloverForCardBill(key);
      cardPayments[key] = { paidAmount: mBefore.totalBill, rolledOver: false, rolledAmount: 0, realPaidFixed: true };
      syncCardItemsPaidState(card.id, billYm);
    }, hadRoll ? 'Fatura quitada neste mês e saldo do próximo mês removido!' : `Fatura de ${brl(mBefore.totalBill)} marcada como paga!`, true);
    saveCardsState();
    return;
  }

  if (choice.action === 'settle_remaining_here' || choice.action === 'partial'){
    const addAmt = Math.round(Number(choice.addAmount || 0) * 100) / 100;
    const newTotalPaid = Math.min(mBefore.effectiveTotalHere, Math.round((mBefore.paidAmt + addAmt) * 100) / 100);
    const remAfter = Math.max(0, Math.round((mBefore.effectiveTotalHere - newTotalPaid) * 100) / 100);
    if (sparkleEl) spawnSparkles(sparkleEl);
    playFeedbackSound(remAfter === 0 ? 'paid' : 'partial');

    mutate(() => {
      if (!mBefore.hasRollover && newTotalPaid >= mBefore.totalBill){
        undoRolloverForCardBill(key);
        cardPayments[key] = { paidAmount: mBefore.totalBill, rolledOver: false, rolledAmount: 0, realPaidFixed: true };
      } else {
        cardPayments[key] = {
          paidAmount: newTotalPaid,
          rolledOver: mBefore.hasRollover,
          rolledAmount: mBefore.rolledAmt,
          realPaidFixed: true
        };
      }
      syncCardItemsPaidState(card.id, billYm);
    }, remAfter === 0
      ? (mBefore.hasRollover
          ? `Restante deste mês quitado! (${brl(mBefore.rolledAmt)} seguem no próx. mês)`
          : `Fatura quitada (${brl(mBefore.totalBill)})!`)
      : `Pagamento parcial registrado! Pago: ${brl(newTotalPaid)} · Faltam ${brl(remAfter)}`, true);

    expandedCardGroups.add(card.id);
    saveCardsState();
  }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape'){
    if ($('cardsModal')?.classList.contains('show')) closeCardsModal();
    
  }
});

/* ---------- integração com Supabase (Autenticação e Sincronização na Nuvem) ---------- */
let isSyncInFlight = false;
let syncQueuedAgain = false;
let syncQueuedForceFull = false;
let pullQueuedAgain = false;
const knownMissingCols = {
  items: new Set(),
  trash_items: new Set(),
  user_prefs: new Set()
};

function stableRowSig(row){
  if (!row || typeof row !== 'object') return '';
  const copy = {};
  for (const k of Object.keys(row).sort()){
    if (k === 'updated_at') continue;
    copy[k] = row[k];
  }
  return JSON.stringify(copy);
}

function resetSyncTracking(){
  lastSyncedItemsMap = null;
  lastSyncedTrashMap = null;
  lastSyncedPrefsSig = null;
  lastLocalWriteAt = 0;
  syncQueuedAgain = false;
  syncQueuedForceFull = false;
  pullQueuedAgain = false;
}

function withTimeout(promise, ms = 12000, label = 'Tempo limite excedido na conexão'){
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

function formatDbError(err){
  if (!err) return 'Erro desconhecido';
  const msg = (err.name ? err.name + ': ' : '') + (err.message || err.details || err.hint || String(err));
  if (/relation .* does not exist|42P01/i.test(msg)) return 'Tabela não encontrada no Supabase (rode o SQL de criação).';
  if (/row-level security|42501|permission denied/i.test(msg)) return 'Permissão negada no banco (verifique as políticas RLS).';
  if (/JWT|token|session|401/i.test(msg)) return 'Sessão expirada. Saia e entre novamente na conta.';
  if (/AbortError|aborted|Tempo limite|Failed to fetch|NetworkError|fetch/i.test(msg)) return 'Falha de rede ou tempo limite ao conectar ao Supabase.';
  return msg;
}

function toDbItem(i, userId){
  return {
    id: String(i.id),
    user_id: userId,
    kind: i.kind === 'in' ? 'in' : 'out',
    desc: String(i.desc || '').trim(),
    val: Math.round(Number(i.val) * 100) / 100,
    date: i.date,
    type: i.kind === 'out' ? (i.type === 'cred' ? 'cred' : 'deb') : null,
    paid: !!i.paid,
    view_month: i.viewMonth || null,
    fixed: !!(i.fixed || i.repeat),
    repeat_rule: i.repeat ? JSON.stringify(i.repeat) : null,
    inst_cur: i.instTot ? Number(i.instCur || 1) : null,
    inst_tot: i.instTot ? Number(i.instTot) : null,
    series_id: i.seriesId ? String(i.seriesId) : null,
    card_id: i.cardId ? String(i.cardId) : null,
    purchase_date: i.purchaseDate || null,
    rollover_from: i.rolloverFrom ? String(i.rolloverFrom) : null,
    updated_at: new Date().toISOString()
  };
}

function fromDbItem(row){
  const item = {
    id: row.id,
    kind: row.kind === 'in' ? 'in' : 'out',
    desc: row.desc,
    val: Math.round(Number(row.val) * 100) / 100,
    date: row.date,
    paid: !!row.paid
  };
  if (item.kind === 'out') item.type = row.type === 'cred' ? 'cred' : 'deb';
  if (row.view_month) item.viewMonth = row.view_month;
  if (row.fixed) item.fixed = true;
  if (row.repeat_rule){
    try {
      const parsedRep = typeof row.repeat_rule === 'string' ? JSON.parse(row.repeat_rule) : row.repeat_rule;
      const normRep = normalizeRepeatRule(parsedRep, row.purchase_date || row.date, !!row.fixed);
      if (normRep){
        item.repeat = normRep;
        item.fixed = true;
      }
    } catch(_) {}
  }
  if (row.inst_tot && Number(row.inst_tot) > 1){
    item.instCur = Number(row.inst_cur || 1);
    item.instTot = Number(row.inst_tot);
  }
  if (row.series_id) item.seriesId = String(row.series_id);
  if (row.card_id) item.cardId = String(row.card_id);
  if (row.purchase_date) item.purchaseDate = String(row.purchase_date);
  if (row.rollover_from) item.rolloverFrom = String(row.rollover_from);
  return item;
}

function toDbTrash(t, userId){
  return {
    id: String(t.id),
    user_id: userId,
    kind: t.kind === 'in' ? 'in' : 'out',
    desc: String(t.desc || '').trim(),
    val: Math.round(Number(t.val) * 100) / 100,
    date: t.date,
    type: t.kind === 'out' ? (t.type === 'cred' ? 'cred' : 'deb') : null,
    paid: !!t.paid,
    view_month: t.viewMonth || null,
    fixed: !!t.fixed,
    inst_cur: t.instTot ? Number(t.instCur || 1) : null,
    inst_tot: t.instTot ? Number(t.instTot) : null,
    series_id: t.seriesId ? String(t.seriesId) : null,
    deleted_at: Number(t.deletedAt) || Date.now()
  };
}

function fromDbTrash(row){
  const t = fromDbItem(row);
  t.deletedAt = Number(row.deleted_at);
  return t;
}

function extractMissingSchemaColumn(err){
  if (!err) return null;
  const code = String(err.code || '');
  const hay = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`;
  const m1 = hay.match(/Could not find the '([^']+)' column/i);
  if (m1 && m1[1]) return m1[1];
  const m2 = hay.match(/column ["']?([a-zA-Z0-9_]+)["']? (?:of relation ["']?[a-zA-Z0-9_]+["']? )?does not exist/i);
  if (m2 && m2[1]) return m2[1];
  if (code === 'PGRST204'){
    const m3 = hay.match(/'([a-zA-Z0-9_]+)'/);
    if (m3 && m3[1]) return m3[1];
  }
  return null;
}

async function upsertWithColumnFallback(table, rows){
  const tableKnown = knownMissingCols[table] || (knownMissingCols[table] = new Set());
  if (!rows || !rows.length) return { error: null, strippedCols: new Set(tableKnown) };
  let currentRows = rows.map(r => {
    const copy = { ...r };
    for (const col of tableKnown) delete copy[col];
    return copy;
  });
  const strippedCols = new Set(tableKnown);
  for (let attempt = 0; attempt < 15; attempt++){
    const res = await withTimeout(sb.from(table).upsert(currentRows));
    if (!res.error) return { error: null, strippedCols };
    const missingCol = extractMissingSchemaColumn(res.error);
    if (!missingCol || strippedCols.has(missingCol)){
      return { error: res.error, strippedCols };
    }
    strippedCols.add(missingCol);
    tableKnown.add(missingCol);
    currentRows = currentRows.map(r => {
      const copy = { ...r };
      delete copy[missingCol];
      return copy;
    });
  }
  return { error: new Error('Falha ao adaptar colunas da tabela ' + table), strippedCols };
}

function buildItemCardMetaMap(arr){
  const meta = {};
  for (const i of arr){
    if (i && (i.cardId || i.purchaseDate || i.rolloverFrom)){
      meta[String(i.id)] = {
        cardId: i.cardId || null,
        purchaseDate: i.purchaseDate || null,
        rolloverFrom: i.rolloverFrom || null
      };
    }
  }
  return meta;
}

function buildItemRepeatMetaMap(arr){
  const meta = {};
  for (const i of arr){
    if (i && i.repeat && i.repeat.freq !== 'never'){
      meta[String(i.id)] = i.repeat;
    }
  }
  return meta;
}

async function syncPrefsToCloud(){
  if (!sb || !currentUser) return;
  lastSyncedPrefsSig = null;
  setDirty(true);
  await syncAllToCloud(false);
}

function scheduleCloudSync(){
  if (!sb || !currentUser) return;
  setSyncState('syncing', 'Salvando...');
  if (isSyncInFlight){
    syncQueuedAgain = true;
    return;
  }
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    cloudSyncTimer = null;
    syncAllToCloud(false);
  }, 1200);
}

async function syncAllToCloud(forceFull = false){
  if (!sb || !currentUser) return;
  if (isSyncInFlight){
    syncQueuedAgain = true;
    if (forceFull) syncQueuedForceFull = true;
    return;
  }
  isSyncInFlight = true;
  const uidCur = currentUser.id;
  const useFullSync = forceFull || !lastSyncedItemsMap || !lastSyncedTrashMap;
  try {
    setSyncState('syncing', 'Salvando...');
    lastLocalWriteAt = Date.now();

    // 1. Sincroniza lançamentos ativos (incremental quando já há cache sincronizado, ou completo no boot/forçado)
    const dbItems = items.map(i => toDbItem(i, uidCur));
    const nextItemsMap = new Map(dbItems.map(r => [r.id, stableRowSig(r)]));
    if (useFullSync){
      const selRes = await withTimeout(sb.from('items').select('id').eq('user_id', uidCur));
      if (selRes.error) throw selRes.error;
      const toDeleteIds = (selRes.data || []).map(r => String(r.id)).filter(id => !nextItemsMap.has(id));
      if (toDeleteIds.length){
        const delRes = await withTimeout(sb.from('items').delete().eq('user_id', uidCur).in('id', toDeleteIds));
        if (delRes.error) throw delRes.error;
      }
      if (dbItems.length){
        const upRes = await upsertWithColumnFallback('items', dbItems);
        if (upRes.error) throw upRes.error;
      }
    } else {
      const toDeleteIds = Array.from(lastSyncedItemsMap.keys()).filter(id => !nextItemsMap.has(id));
      const toUpsertItems = dbItems.filter(r => lastSyncedItemsMap.get(r.id) !== nextItemsMap.get(r.id));
      if (toDeleteIds.length){
        const delRes = await withTimeout(sb.from('items').delete().eq('user_id', uidCur).in('id', toDeleteIds));
        if (delRes.error) throw delRes.error;
      }
      if (toUpsertItems.length){
        const upRes = await upsertWithColumnFallback('items', toUpsertItems);
        if (upRes.error) throw upRes.error;
      }
    }
    const itemsStrippedCardCol = knownMissingCols.items.has('card_id');
    lastSyncedItemsMap = nextItemsMap;
    lastLocalWriteAt = Date.now();

    // 2. Sincroniza lixeira (7 dias)
    trash = pruneTrash(trash);
    const dbTrash = trash.map(t => toDbTrash(t, uidCur));
    const nextTrashMap = new Map(dbTrash.map(r => [r.id, stableRowSig(r)]));
    if (useFullSync){
      if (dbTrash.length){
        const tUpRes = await upsertWithColumnFallback('trash_items', dbTrash);
        if (tUpRes.error) throw tUpRes.error;
      }
      const tSelRes = await withTimeout(sb.from('trash_items').select('id').eq('user_id', uidCur));
      if (tSelRes.error) throw tSelRes.error;
      const trashToDel = (tSelRes.data || []).map(r => String(r.id)).filter(id => !nextTrashMap.has(id));
      if (trashToDel.length){
        const tDelRes = await withTimeout(sb.from('trash_items').delete().eq('user_id', uidCur).in('id', trashToDel));
        if (tDelRes.error) throw tDelRes.error;
      }
    } else {
      const trashToDel = Array.from(lastSyncedTrashMap.keys()).filter(id => !nextTrashMap.has(id));
      const toUpsertTrash = dbTrash.filter(r => lastSyncedTrashMap.get(r.id) !== nextTrashMap.get(r.id));
      if (trashToDel.length){
        const tDelRes = await withTimeout(sb.from('trash_items').delete().eq('user_id', uidCur).in('id', trashToDel));
        if (tDelRes.error) throw tDelRes.error;
      }
      if (toUpsertTrash.length){
        const tUpRes = await upsertWithColumnFallback('trash_items', toUpsertTrash);
        if (tUpRes.error) throw tUpRes.error;
      }
    }
    lastSyncedTrashMap = nextTrashMap;
    lastLocalWriteAt = Date.now();

    // 3. Sincroniza preferências, cadastro de cartões e pagamentos parciais em user_prefs (somente se houve mudança)
    const cpPayload = { ...cardPayments };
    if (itemsStrippedCardCol){
      cpPayload._itemCardMeta = buildItemCardMetaMap(items);
    } else {
      delete cpPayload._itemCardMeta;
    }
    if (knownMissingCols.items.has('repeat_rule')){
      cpPayload._itemRepeatMeta = buildItemRepeatMetaMap(items);
    } else {
      delete cpPayload._itemRepeatMeta;
    }
    const prefsRow = {
      user_id: uidCur,
      in_end: !!prefs.inEnd,
      out_end: !!prefs.outEnd,
      reduce_motion: !!prefs.reduceMotion,
      cards_json: cards,
      card_payments_json: cpPayload,
      updated_at: new Date().toISOString()
    };
    const nextPrefsSig = stableRowSig(prefsRow);
    if (useFullSync || nextPrefsSig !== lastSyncedPrefsSig){
      const pRes = await upsertWithColumnFallback('user_prefs', [prefsRow]);
      if (!pRes.error){
        lastSyncedPrefsSig = nextPrefsSig;
      } else {
        console.warn('Aviso ao salvar user_prefs:', pRes.error);
      }
      lastLocalWriteAt = Date.now();
    }

    setDirty(false);
    setSyncState('online', 'Nuvem');
  } catch(e) {
    console.error('Erro ao sincronizar com Supabase:', e);
    setDirty(true);
    setSyncState('err', 'Erro sync');
    toast('Erro na nuvem: ' + formatDbError(e));
  } finally {
    isSyncInFlight = false;
    if (syncQueuedAgain){
      const forceNext = syncQueuedForceFull;
      syncQueuedAgain = false;
      syncQueuedForceFull = false;
      if (forceNext) syncAllToCloud(true);
      else scheduleCloudSync();
    } else if (pullQueuedAgain){
      pullQueuedAgain = false;
      pullFromCloud(false, false);
    }
  }
}

async function pullFromCloud(isInitialLogin = false, showSuccessToast = false){
  if (!sb || !currentUser) return false;
  if (hasUnsyncedChanges && !isInitialLogin){
    await syncAllToCloud(true);
    if (!hasUnsyncedChanges && showSuccessToast) toast('Alterações locais enviadas para a nuvem');
    return !hasUnsyncedChanges;
  }
  if (isSyncInFlight){
    pullQueuedAgain = true;
    return false;
  }
  isSyncInFlight = true;
  const uidCur = currentUser.id;
  try {
    setSyncState('syncing', 'Sincronizando...');
    const [itemsRes, trashRes, prefsRes] = await withTimeout(Promise.all([
      sb.from('items').select('*').eq('user_id', uidCur),
      sb.from('trash_items').select('*').eq('user_id', uidCur),
      sb.from('user_prefs').select('*').eq('user_id', uidCur).maybeSingle()
    ]), 12000);
    if (itemsRes.error) throw itemsRes.error;
    if (trashRes.error) throw trashRes.error;
    if (prefsRes.error) throw prefsRes.error;

    const localItemMap = new Map(items.map(x => [String(x.id), x]));
    const cloudCardPaymentsRaw = (prefsRes.data && prefsRes.data.card_payments_json && typeof prefsRes.data.card_payments_json === 'object')
      ? prefsRes.data.card_payments_json
      : {};
    const cloudItemCardMeta = (cloudCardPaymentsRaw._itemCardMeta && typeof cloudCardPaymentsRaw._itemCardMeta === 'object')
      ? cloudCardPaymentsRaw._itemCardMeta
      : {};
    const cloudItemRepeatMeta = (cloudCardPaymentsRaw._itemRepeatMeta && typeof cloudCardPaymentsRaw._itemRepeatMeta === 'object')
      ? cloudCardPaymentsRaw._itemRepeatMeta
      : {};

    const hydrateCloudRow = (row, isTrashRow = false) => {
      const obj = isTrashRow ? fromDbTrash(row) : fromDbItem(row);
      const localPrev = localItemMap.get(String(obj.id));
      const metaPrev = cloudItemCardMeta[String(obj.id)];
      if (!('card_id' in row)){
        const src = (metaPrev && metaPrev.cardId) ? metaPrev : localPrev;
        if (src && src.cardId) obj.cardId = String(src.cardId);
        if (src && src.purchaseDate) obj.purchaseDate = String(src.purchaseDate);
        if (src && src.rolloverFrom) obj.rolloverFrom = String(src.rolloverFrom);
      }
      if (!('fixed' in row) && localPrev && localPrev.fixed) obj.fixed = true;
      if (!obj.repeat){
        const repSrc = cloudItemRepeatMeta[String(obj.id)] || (localPrev && localPrev.repeat);
        const normRep = normalizeRepeatRule(repSrc, obj.purchaseDate || obj.date, !!obj.fixed);
        if (normRep){
          obj.repeat = normRep;
          obj.fixed = true;
        }
      }
      if (!('inst_tot' in row) && localPrev && localPrev.instTot > 1){
        obj.instCur = localPrev.instCur;
        obj.instTot = localPrev.instTot;
        if (localPrev.seriesId) obj.seriesId = localPrev.seriesId;
      }
      return obj;
    };

    const rawCloudTrash = pruneTrash((trashRes.data || []).map(r => hydrateCloudRow(r, true)));
    const cloudTrashIds = new Set(rawCloudTrash.map(x => String(x.id)));
    const cloudItems = norm((itemsRes.data || []).map(r => hydrateCloudRow(r, false)).filter(x => !cloudTrashIds.has(String(x.id))));
    const cloudTrash = rawCloudTrash;

    // Filtra itens locais que já foram excluídos na nuvem (estão na lixeira da nuvem)
    const validLocalItems = items.filter(x => !cloudTrashIds.has(String(x.id)));

    // Se a conta na nuvem ainda está vazia e existem dados locais válidos no navegador, envia-os para a nuvem!
    if (isInitialLogin && cloudItems.length === 0 && validLocalItems.length > 0){
      items = validLocalItems;
      isSyncInFlight = false;
      await syncAllToCloud(true);
      toast('Seus lançamentos locais foram salvos na sua conta!');
      return true;
    }

    // Caso contrário, preserva alterações locais pendentes e mescla com os dados da nuvem
    isPullingCloud = true;
    let hadLocalMerge = false;
    try {
      if ((isInitialLogin || hasUnsyncedChanges) && validLocalItems.length > 0){
        const cloudIds = new Set(cloudItems.map(x => String(x.id)));
        const localOnly = validLocalItems.filter(x => !cloudIds.has(String(x.id)));
        hadLocalMerge = localOnly.length > 0 || hasUnsyncedChanges;
        items = norm([...cloudItems, ...localOnly]);
      } else {
        items = cloudItems;
      }
      const cloudTrashMap = new Map(cloudTrash.map(x => [String(x.id), x]));
      for (const lt of trash){
        if (!cloudTrashMap.has(String(lt.id))) cloudTrashMap.set(String(lt.id), lt);
      }
      trash = pruneTrash(Array.from(cloudTrashMap.values()));

      if (prefsRes.data){
        prefs = Object.assign(prefs, {
          inEnd: !!prefsRes.data.in_end,
          outEnd: !!prefsRes.data.out_end,
          reduceMotion: !!prefsRes.data.reduce_motion
        });
        if (Array.isArray(prefsRes.data.cards_json)){
          if (hasUnsyncedChanges && cards.length){
            const cloudCardMap = new Map(prefsRes.data.cards_json.map(c => [c.id, c]));
            for (const lc of cards){ if (!cloudCardMap.has(lc.id)) cloudCardMap.set(lc.id, lc); }
            cards = Array.from(cloudCardMap.values());
          } else {
            cards = prefsRes.data.cards_json.filter(c => c && c.id && c.name);
          }
          saveCardsLocal();
          updateCardsBadge();
          renderOutCardSelect(true);
        }
        if (prefsRes.data.card_payments_json && typeof prefsRes.data.card_payments_json === 'object'){
          const cleanCloudCp = { ...prefsRes.data.card_payments_json };
          delete cleanCloudCp._itemCardMeta;
          delete cleanCloudCp._itemRepeatMeta;
          cardPayments = Object.assign({}, cleanCloudCp, hasUnsyncedChanges ? cardPayments : {});
          saveCardPaymentsLocal();
        }
        savePrefsLocalOnly();
        applyReduceMotion(prefs.reduceMotion);
      }

      const cleanedCloudDupes = deduplicateFixedItems(items);
      saveLocalOnly();
      saveTrashLocalOnly();
      const addedCurrentFixed = ensureFixedForCurrentMonth(true);
      if (editing && !items.some(x => x.id === editing)) resetForms();
      render();
      if ($('trashModal').classList.contains('show')) renderTrash();
      if (cleanedCloudDupes || addedCurrentFixed) hadLocalMerge = true;
    } finally {
      isPullingCloud = false;
    }

    lastSyncedItemsMap = new Map(items.map(i => toDbItem(i, uidCur)).map(r => [r.id, stableRowSig(r)]));
    lastSyncedTrashMap = new Map(trash.map(t => toDbTrash(t, uidCur)).map(r => [r.id, stableRowSig(r)]));
    const snapCp = { ...cardPayments };
    if (knownMissingCols.items.has('card_id')) snapCp._itemCardMeta = buildItemCardMetaMap(items);
    if (knownMissingCols.items.has('repeat_rule')) snapCp._itemRepeatMeta = buildItemRepeatMetaMap(items);
    lastSyncedPrefsSig = stableRowSig({
      user_id: uidCur,
      in_end: !!prefs.inEnd,
      out_end: !!prefs.outEnd,
      reduce_motion: !!prefs.reduceMotion,
      cards_json: cards,
      card_payments_json: snapCp
    });

    isSyncInFlight = false;
    if (hadLocalMerge) await syncAllToCloud(true);
    setSyncState('online', 'Nuvem');
    if (showSuccessToast) toast('Sincronizado com a nuvem');
    return true;
  } catch(e) {
    console.error('Erro ao baixar dados da nuvem:', e);
    setSyncState('err', 'Erro sync');
    toast('Erro ao sincronizar: ' + formatDbError(e));
    return false;
  } finally {
    isSyncInFlight = false;
    if (syncQueuedAgain){
      const forceNext = syncQueuedForceFull;
      syncQueuedAgain = false;
      syncQueuedForceFull = false;
      if (forceNext) syncAllToCloud(true);
      else scheduleCloudSync();
    } else if (pullQueuedAgain){
      pullQueuedAgain = false;
      pullFromCloud(false, false);
    }
  }
}

function updateAccountUI(user){
  currentUser = user || null;
  const outBox = $('acctLoggedOut');
  const inBox = $('acctLoggedIn');
  if (!outBox || !inBox) return;

  if (currentUser){
    outBox.hidden = true;
    inBox.hidden = false;
    const meta = currentUser.user_metadata || {};
    const fullName = meta.full_name || meta.name || (currentUser.email ? currentUser.email.split('@')[0] : 'Usuário');
    $('acctName').textContent = fullName;
    $('acctEmail').textContent = currentUser.email || 'Conectado';
    const av = $('acctAvatar');
    if (meta.avatar_url || meta.picture){
      av.innerHTML = `<img src="${meta.avatar_url || meta.picture}" alt="">`;
    } else {
      av.textContent = fullName.charAt(0).toUpperCase();
    }
    const pill = $('syncStatusBtn');
    if (pill && !pill.classList.contains('syncing') && !pill.classList.contains('err')) {
      setSyncState('online', 'Nuvem');
    }
  } else {
    outBox.hidden = false;
    inBox.hidden = true;
    setSyncState('', 'Deslogado');
  }
}

/* Modal de Login / Cadastro */
const authModal = $('authModal');
let authMode = 'login';

function openAuthModal(mode = 'login'){
  toggleSettings(false);
  setAuthMode(mode);
  $('authErr').classList.remove('show');
  authModal.classList.add('show');
  if (typeof syncInstallNudge === 'function') syncInstallNudge();
  setTimeout(() => $('authEmail')?.focus(), 80);
}
function closeAuthModal(){
  authModal.classList.remove('show');
  if (typeof syncInstallNudge === 'function') syncInstallNudge();
}
function setAuthMode(mode){
  authMode = mode === 'signup' ? 'signup' : 'login';
  $('tabLogin').classList.toggle('on', authMode === 'login');
  $('tabLogin').setAttribute('aria-selected', authMode === 'login');
  $('tabSignup').classList.toggle('on', authMode === 'signup');
  $('tabSignup').setAttribute('aria-selected', authMode === 'signup');
  $('authSubmitBtn').textContent = authMode === 'login' ? 'Entrar' : 'Criar conta';
  $('authPass').setAttribute('autocomplete', authMode === 'login' ? 'current-password' : 'new-password');
  $('authErr').classList.remove('show');
}

$('openAuthBtn').onclick = () => openAuthModal('login');
$('closeAuth').onclick = closeAuthModal;
authModal.onclick = e => { if (e.target === authModal) closeAuthModal(); };
$('tabLogin').onclick = () => setAuthMode('login');
$('tabSignup').onclick = () => setAuthMode('signup');

$('syncStatusBtn').onclick = async () => {
  if (!currentUser) return openAuthModal('login');
  if (hasUnsyncedChanges || cloudSyncTimer){
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = null;
    await syncAllToCloud(true);
    if (!hasUnsyncedChanges) toast('Alterações locais enviadas para a nuvem');
  } else {
    pullFromCloud(false, true);
  }
};
$('syncNowBtn').onclick = async () => {
  toggleSettings(false);
  if (hasUnsyncedChanges || cloudSyncTimer){
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = null;
    await syncAllToCloud(true);
    if (!hasUnsyncedChanges) toast('Alterações locais enviadas para a nuvem');
  } else {
    pullFromCloud(false, true);
  }
};

$('googleLoginBtn').onclick = async () => {
  if (!sb) return toast('Serviço de autenticação indisponível');
  $('authErr').classList.remove('show');
  const redirectTo = window.location.origin + window.location.pathname;
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo }
  });
  if (error){
    $('authErr').textContent = error.message || 'Erro ao iniciar login com Google.';
    $('authErr').classList.add('show');
  }
};

$('authForm').onsubmit = async e => {
  e.preventDefault();
  if (!sb) return toast('Serviço de autenticação indisponível');
  const email = $('authEmail').value.trim();
  const password = $('authPass').value;
  const errBox = $('authErr');
  const btn = $('authSubmitBtn');
  errBox.classList.remove('show');
  btn.disabled = true;
  const origLabel = btn.textContent;
  btn.textContent = authMode === 'login' ? 'Entrando...' : 'Criando conta...';

  try {
    const res = authMode === 'login'
      ? await sb.auth.signInWithPassword({ email, password })
      : await sb.auth.signUp({ email, password });

    if (res.error) throw res.error;
    $('authForm').reset();
    closeAuthModal();
    toast(authMode === 'login' ? 'Bem-vindo de volta!' : 'Conta criada com sucesso!');
  } catch(err) {
    let msg = err.message || 'Não foi possível autenticar.';
    if (/Invalid login credentials/i.test(msg)) msg = 'E-mail ou senha incorretos.';
    else if (/User already registered/i.test(msg)) msg = 'Este e-mail já possui uma conta. Clique em "Entrar".';
    else if (/Password should be at least/i.test(msg)) msg = 'A senha deve ter pelo menos 6 caracteres.';
    errBox.textContent = msg;
    errBox.classList.add('show');
  } finally {
    btn.disabled = false;
    btn.textContent = origLabel;
  }
};

const GUEST_ACK_KEY = KEY + '-guest-ack';
function dismissAsGuest(){
  try { sessionStorage.setItem(GUEST_ACK_KEY, '1'); } catch(_) {}
  closeAuthModal();
}
$('continueGuestBtn').onclick = dismissAsGuest;

$('signOutBtn').onclick = async () => {
  toggleSettings(false);
  if (!sb) return;
  if (cloudSyncTimer) {
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = null;
  }
  await syncAllToCloud(false);
  await sb.auth.signOut();
  resetSyncTracking();
  pendingSettle.forEach(v => clearTimeout(v.timer));
  pendingSettle.clear();
  items = [];
  trash = [];
  cards = [];
  cardPayments = {};
  expandedCardGroups.clear();
  past = [];
  future = [];
  setDirty(false);
  saveLocalOnly();
  saveTrashLocalOnly();
  saveCardsLocal();
  try { localStorage.removeItem(CPKEY); } catch(_) {}
  try { sessionStorage.removeItem(GUEST_ACK_KEY); } catch(_) {}
  updateCardsBadge();
  resetForms();
  render();
  if ($('trashModal').classList.contains('show')) renderTrash();
  updateAccountUI(null);
  if (typeof clearChatHistory === 'function') clearChatHistory();
  openAuthModal('login');
  toast('Você saiu da sua conta e o cache local foi limpo');
};

window.addEventListener('beforeunload', e => {
  if (currentUser && (hasUnsyncedChanges || cloudSyncTimer || isSyncInFlight)){
    e.preventDefault();
    e.returnValue = '';
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && authModal.classList.contains('show')) closeAuthModal();
});

/* ---------- Aba Chat Rápido (estilo WhatsApp integrado à Home) ---------- */
const chatView = $('chatView');
const chatFeed = $('chatFeed');
const chatInput = $('chatInput');
const chatCmdMenu = $('chatCmdMenu');
let chatPendingDraft = null;
let chatPendingEditDraft = null;
let chatPendingEditTargetPick = null;
let chatLastItemId = null;
const chatReceiptSyncers = new Map();
let chatCmdIdx = 0;
let chatCmdMatches = [];

function chatNowTime(){
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function chatEsc(s){
  return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

function updateChatPinnedSummary(){
  const mTitleEl = $('chatPinMonth');
  const inEl = $('chatPinIn');
  const outEl = $('chatPinOut');
  const sbEl = $('chatPinSobra');
  if (!mTitleEl || !inEl || !outEl || !sbEl) return;

  const label = new Date(ym.y, ym.m, 1).toLocaleDateString('pt-BR', {month:'long', year:'numeric'});
  mTitleEl.textContent = label.charAt(0).toUpperCase() + label.slice(1);

  const ins = monthItems('in');
  const outs = monthItems('out');
  let rolledPin = 0;
  for (const c of cards){
    const cItems = outs.filter(i => i.type === 'cred' && String(i.cardId) === String(c.id));
    if (!cItems.length) continue;
    rolledPin += getCardBillMetrics(c.id, curKey(), cItems).rolledAmt;
  }
  rolledPin = Math.round(rolledPin * 100) / 100;
  const tIn = sum(ins);
  const tOut = Math.max(0, Math.round((sum(outs) - rolledPin) * 100) / 100);
  const sobra = Math.round((tIn - tOut) * 100) / 100;

  inEl.textContent = `Entradas: ${brl(tIn)}`;
  outEl.textContent = `Gastos: ${brl(tOut)}`;
  sbEl.textContent = `Sobra: ${brl(sobra)}`;
  sbEl.style.color = sobra < 0 ? 'var(--red)' : 'var(--green)';
}

let chatHistoryPushed = false;
let chatPinnedToViewport = false;
function clearChatViewportPin(){
  chatPinnedToViewport = false;
  if (!chatView) return;
  chatView.style.top = '';
  chatView.style.height = '';
  chatView.style.bottom = '';
  chatView.style.transform = '';
}
function syncChatViewport(animateExpand = false){
  if (!chatView || !chatView.classList.contains('show')) return;
  const mobile = window.matchMedia('(max-width: 680px)').matches;
  if (!window.visualViewport || !mobile){
    clearChatViewportPin();
    document.documentElement.style.setProperty('--kb', '0px');
    document.documentElement.classList.remove('kb-open');
  } else {
    const vv = window.visualViewport;
    const keyboard = Math.max(0, Math.round(window.innerHeight - vv.offsetTop - vv.height));
    const open = keyboard > 60;
    if (!open){
      clearChatViewportPin();
      document.documentElement.style.setProperty('--kb', '0px');
      document.documentElement.classList.remove('kb-open');
    } else {
      // Android already keeps the header put. Only pin when it has actually left the screen,
      // then hold that pin until the keyboard closes so the correction does not bounce.
      if (!chatPinnedToViewport){
        const header = chatView.querySelector('.wa-top');
        const headerTop = header ? header.getBoundingClientRect().top : 0;
        if (headerTop < -8) chatPinnedToViewport = true;
      }
      if (chatPinnedToViewport){
        if (window.scrollY > 2) window.scrollTo(0, 0);
        chatView.style.top = Math.max(0, Math.round(vv.offsetTop)) + 'px';
        chatView.style.height = Math.max(0, Math.round(vv.height)) + 'px';
        chatView.style.bottom = 'auto';
        chatView.style.transform = '';
        document.documentElement.style.setProperty('--kb', '0px');
      } else {
        chatView.style.top = '';
        chatView.style.height = '';
        chatView.style.bottom = '';
        chatView.style.transform = '';
        document.documentElement.style.setProperty('--kb', keyboard + 'px');
      }
      document.documentElement.classList.add('kb-open');
    }
  }
  if (animateExpand){
    requestAnimationFrame(() => {
      if (chatFeed) chatFeed.scrollTop = chatFeed.scrollHeight;
    });
  }
}

if (window.visualViewport){
  window.visualViewport.addEventListener('resize', () => syncChatViewport(false));
  window.visualViewport.addEventListener('scroll', () => syncChatViewport(false));
}
if (chatInput){
  chatInput.addEventListener('focus', () => syncChatViewport(false));
  chatInput.addEventListener('blur', () => {
    setTimeout(() => syncChatViewport(true), 30);
  });
}

function getRequestedDeepLinkTab(){
  try {
    const params = new URLSearchParams(window.location.search);
    const q = (params.get('aba') || params.get('tab') || params.get('open') || '').toLowerCase();
    const h = (window.location.hash || '').replace(/^#/, '').toLowerCase();
    if (q === 'chat' || h === 'chat') return 'chat';
    if (q === 'home' || h === 'home') return 'home';
  } catch(_) {}
  return null;
}

const CHAT_INTRO_KEY = KEY + '-chat-intro-v1';
const chatIntroOverlay = $('chatIntroOverlay');
const chatIntroOkBtn = $('chatIntroOkBtn');
let chatIntroTimer = null;

function clearChatIntroTimer(){
  if (chatIntroTimer){
    clearTimeout(chatIntroTimer);
    chatIntroTimer = null;
  }
}

function showFirstTimeChatIntro(){
  if (!chatIntroOverlay || !chatIntroOkBtn) return;
  try {
    if (localStorage.getItem(CHAT_INTRO_KEY) === '1') return;
  } catch(_) {}

  clearChatIntroTimer();
  chatIntroOkBtn.disabled = true;
  chatIntroOkBtn.classList.remove('revealed');
  chatIntroOverlay.classList.add('show');

  chatIntroTimer = setTimeout(() => {
    chatIntroTimer = null;
    chatIntroOkBtn.disabled = false;
    chatIntroOkBtn.classList.add('revealed');
  }, 5000);
}

function dismissFirstTimeChatIntro(){
  if (!chatIntroOverlay || !chatIntroOverlay.classList.contains('show')) return;
  if (chatIntroOkBtn && chatIntroOkBtn.disabled) return;
  clearChatIntroTimer();
  chatIntroOverlay.classList.remove('show');
  try { localStorage.setItem(CHAT_INTRO_KEY, '1'); } catch(_) {}
  if (chatInput && !(window.matchMedia && window.matchMedia('(max-width: 680px)').matches)){
    chatInput.focus();
  }
}

if (chatIntroOkBtn){
  chatIntroOkBtn.onclick = dismissFirstTimeChatIntro;
}

function openChatTab(fromDeepLink = false){
  if (chatView.classList.contains('show')) return;
  toggleSettings(false);
  if (typeof calMenu !== 'undefined' && calMenu.classList.contains('open')) toggleCalMenu(false);
  pruneExpiredChatHistoryAndRefresh();
  syncAllChatReceiptsWithItems();
  updateChatPinnedSummary();
  chatView.classList.add('show');
  document.body.classList.add('chat-open');
  if ($('tabHomeBtn')) $('tabHomeBtn').classList.remove('on');
  if ($('tabChatBtn')) $('tabChatBtn').classList.add('on');
  syncStatusBarTheme(prefs.theme || 'system');
  syncChatViewport();
  showFirstTimeChatIntro();

  // Empilha um estado no histórico para o gesto de voltar do iOS Safari e o botão Voltar do Android fecharem o Chat
  try {
    if (!fromDeepLink && (!history.state || !history.state.dindinChat)){
      history.pushState({ dindinChat: true }, '', '#chat');
      chatHistoryPushed = true;
    } else if (fromDeepLink){
      history.replaceState({ dindinChat: true }, '', window.location.pathname + window.location.search + '#chat');
      chatHistoryPushed = false;
    }
  } catch(_) {}

  setTimeout(() => {
    syncChatViewport();
  }, 60);
}

function closeChatTab(fromPopState = false){
  if (!chatView.classList.contains('show')) return;
  if (document.activeElement && typeof document.activeElement.blur === 'function'){
    document.activeElement.blur();
  }
  clearChatIntroTimer();
  if (chatIntroOverlay) chatIntroOverlay.classList.remove('show');
  hideChatCmdMenu();
  if (typeof toggleChatHelpPopover === 'function') toggleChatHelpPopover(false);
  chatView.classList.remove('show');
  clearChatViewportPin();
  document.documentElement.style.removeProperty('--vvh');
  document.documentElement.style.removeProperty('--vv-top');
  document.documentElement.style.removeProperty('--kb');
  document.documentElement.classList.remove('kb-open');
  document.body.classList.remove('chat-open');
  if ($('tabChatBtn')) $('tabChatBtn').classList.remove('on');
  if ($('tabHomeBtn')) $('tabHomeBtn').classList.add('on');
  syncStatusBarTheme(prefs.theme || 'system');
  render();

  if (!fromPopState && chatHistoryPushed){
    chatHistoryPushed = false;
    try {
      if (history.state && history.state.dindinChat) history.back();
    } catch(_) {}
  } else {
    chatHistoryPushed = false;
    try {
      const cleanUrl = window.location.pathname;
      if (window.location.hash === '#chat' || window.location.search){
        history.replaceState(null, '', cleanUrl);
      }
    } catch(_) {}
  }
}

window.addEventListener('popstate', () => {
  if (chatView && chatView.classList.contains('show')){
    closeChatTab(true);
  }
});

// Gesto de deslizar da borda esquerda para a direita (funciona também como PWA na tela inicial)
(function bindChatEdgeSwipeBack(){
  let startX = 0, startY = 0, tracking = false;
  const shell = chatView ? chatView.querySelector('.chat-shell') : null;
  if (!chatView || !shell) return;

  chatView.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    // Ativa quando o toque começa na margem esquerda (<= 38px) e não está rolando os chips horizontais
    if (t.clientX <= 38 && !e.target.closest('.wa-chips')){
      startX = t.clientX;
      startY = t.clientY;
      tracking = true;
      shell.style.transition = 'none';
    }
  }, { passive: true });

  chatView.addEventListener('touchmove', e => {
    if (!tracking || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = Math.abs(t.clientY - startY);
    if (dy > dx && dx < 24){
      tracking = false;
      shell.style.transform = '';
      shell.style.transition = '';
      return;
    }
    if (dx > 0){
      shell.style.transform = `translateX(${Math.min(dx, window.innerWidth)}px)`;
    }
  }, { passive: true });

  const finishSwipe = e => {
    if (!tracking) return;
    tracking = false;
    const endX = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : startX;
    const dx = endX - startX;
    shell.style.transition = 'transform .22s cubic-bezier(.22,1,.36,1)';
    if (dx > 85){
      shell.style.transform = 'translateX(100%)';
      setTimeout(() => {
        shell.style.transform = '';
        shell.style.transition = '';
        closeChatTab(false);
      }, 190);
    } else {
      shell.style.transform = '';
      setTimeout(() => { shell.style.transition = ''; }, 220);
    }
  };

  chatView.addEventListener('touchend', finishSwipe, { passive: true });
  chatView.addEventListener('touchcancel', finishSwipe, { passive: true });
})();

if ($('openChatHdrBtn')) $('openChatHdrBtn').onclick = () => openChatTab(false);
if ($('openChatFab')) $('openChatFab').onclick = () => openChatTab(false);
if ($('openChatMenuBtn')) $('openChatMenuBtn').onclick = () => openChatTab(false);
if ($('tabChatBtn')) $('tabChatBtn').onclick = () => openChatTab(false);
if ($('tabHomeBtn')) $('tabHomeBtn').onclick = () => closeChatTab(false);
if ($('closeChatBtn')) $('closeChatBtn').onclick = () => closeChatTab(false);

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && chatView.classList.contains('show')){
    if (chatIntroOverlay && chatIntroOverlay.classList.contains('show')){
      if (chatIntroOkBtn && !chatIntroOkBtn.disabled) dismissFirstTimeChatIntro();
      return;
    }
    if (chatHelpPopover && chatHelpPopover.classList.contains('show')) return toggleChatHelpPopover(false);
    if (chatCmdMenu.classList.contains('show')) return hideChatCmdMenu();
    closeChatTab();
  }
});

const CHAT_HISTORY_KEY = KEY + '-chat-history-v1';
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
let chatHistory = [];
let lastChatDayKey = null;

const pruneChatHistory = arr => {
  const cutoff = Date.now() - THREE_DAYS_MS;
  return (Array.isArray(arr) ? arr : []).filter(m => m && typeof m.ts === 'number' && m.ts >= cutoff);
};

function saveChatHistory(){
  chatHistory = pruneChatHistory(chatHistory);
  if (chatHistory.length > 250) chatHistory = chatHistory.slice(-250);
  try { localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(chatHistory)); } catch(_) {}
}

function loadChatHistory(){
  try {
    const raw = JSON.parse(localStorage.getItem(CHAT_HISTORY_KEY));
    chatHistory = pruneChatHistory(raw);
    if (Array.isArray(raw) && chatHistory.length !== raw.length) saveChatHistory();
  } catch(_) {
    chatHistory = [];
  }
}

function getLocalDayKey(ts){
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatChatDayPill(ts){
  const targetKey = getLocalDayKey(ts);
  const nowD = new Date();
  const todayKey = `${nowD.getFullYear()}-${pad(nowD.getMonth() + 1)}-${pad(nowD.getDate())}`;
  const yestD = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() - 1);
  const yestKey = `${yestD.getFullYear()}-${pad(yestD.getMonth() + 1)}-${pad(yestD.getDate())}`;
  if (targetKey === todayKey) return 'HOJE';
  if (targetKey === yestKey) return 'ONTEM';
  const d = new Date(ts);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

function ensureChatDayPill(ts){
  if (!chatFeed) return;
  const dayKey = getLocalDayKey(ts);
  if (dayKey !== lastChatDayKey){
    const pill = document.createElement('div');
    pill.className = 'wa-date-pill';
    pill.textContent = formatChatDayPill(ts);
    chatFeed.appendChild(pill);
    lastChatDayKey = dayKey;
  }
}

function cloneItemSnapshot(item){
  return {
    id: String(item.id),
    kind: item.kind === 'in' ? 'in' : 'out',
    desc: item.desc,
    val: Math.round(Number(item.val) * 100) / 100,
    date: item.date,
    purchaseDate: item.purchaseDate || null,
    cardId: item.cardId || null,
    type: item.type || null,
    paid: !!item.paid,
    fixed: !!item.fixed,
    instCur: item.instCur || null,
    instTot: item.instTot || null,
    seriesId: item.seriesId || null
  };
}

function renderChatUserBubble(text, ts = Date.now(), timeStr = chatNowTime(), isRestored = false){
  if (!chatFeed) return null;
  ensureChatDayPill(ts);
  const div = document.createElement('div');
  div.className = 'msg out';
  if (isRestored) div.style.animation = 'none';
  div.innerHTML = `
    <div class="msg-body">${chatEsc(text)}</div>
    <div class="msg-meta">
      <span>${chatEsc(timeStr)}</span>
      <svg class="wa-ticks" viewBox="0 0 18 11" aria-label="Lida"><path d="M17.39 1.6L16.05.26 6.72 9.59 2.75 5.62 1.41 6.96l5.31 5.31L17.39 1.6zM12.5 1.6L11.16.26 5.31 6.11l1.34 1.34L12.5 1.6z"/></svg>
    </div>
  `;
  chatFeed.appendChild(div);
  chatFeed.scrollTop = chatFeed.scrollHeight;
  return div;
}

function renderChatBotMsg(htmlBody, ts = Date.now(), timeStr = chatNowTime(), opts = {}){
  if (!chatFeed) return null;
  if (opts.withDayPill !== false) ensureChatDayPill(ts);
  const div = document.createElement('div');
  div.className = 'msg in';
  if (opts.isRestored) div.style.animation = 'none';
  div.innerHTML = `<div class="msg-body">${htmlBody}</div><div class="msg-meta"><span>${chatEsc(timeStr)}</span></div>`;
  chatFeed.appendChild(div);
  chatFeed.scrollTop = chatFeed.scrollHeight;
  return div;
}

function markChatPromptDone(div){
  if (!div || !div._historyEntry) return;
  div._historyEntry.interactiveDone = true;
  const bodyEl = div.querySelector('.msg-body');
  if (bodyEl) div._historyEntry.html = bodyEl.innerHTML;
  saveChatHistory();
}

function chatAppendUserBubble(text){
  const ts = Date.now();
  const timeStr = chatNowTime();
  chatHistory.push({ id: uid(), role: 'user', text: String(text), ts, timeStr });
  saveChatHistory();
  return renderChatUserBubble(text, ts, timeStr, false);
}

function chatAppendBotMsg(htmlBody, opts = {}){
  const ts = Date.now();
  const timeStr = chatNowTime();
  let entry = null;
  if (opts.persist !== false){
    entry = { id: uid(), role: 'bot', html: String(htmlBody), ts, timeStr, interactiveDone: false };
    chatHistory.push(entry);
    saveChatHistory();
  }
  const div = renderChatBotMsg(htmlBody, ts, timeStr, { isRestored: false, withDayPill: opts.withDayPill });
  if (div && entry) div._historyEntry = entry;
  return div;
}

const chatHelpPopover = $('chatHelpPopover');
const chatHelpBtn = $('chatHelpBtn');
const chatHelpCloseBtn = $('chatHelpCloseBtn');

function toggleChatHelpPopover(force){
  if (!chatHelpPopover) return;
  const next = typeof force === 'boolean' ? force : !chatHelpPopover.classList.contains('show');
  if (next) hideChatCmdMenu();
  chatHelpPopover.classList.toggle('show', next);
  if (chatHelpBtn) chatHelpBtn.setAttribute('aria-expanded', next);
}

if (chatHelpBtn){
  chatHelpBtn.onclick = e => {
    e.stopPropagation();
    toggleChatHelpPopover();
  };
}
if (chatHelpCloseBtn){
  chatHelpCloseBtn.onclick = () => toggleChatHelpPopover(false);
}

function syncAllChatReceiptsWithItems(){
  if (!chatReceiptSyncers.size) return;
  for (const [id, syncFn] of Array.from(chatReceiptSyncers.entries())){
    const target = items.find(x => x.id === id);
    if (target){
      syncFn(target, false, false);
    } else {
      syncFn(null, true, false);
      chatReceiptSyncers.delete(id);
    }
  }
}

function pruneExpiredChatHistoryAndRefresh(){
  const prevLen = chatHistory.length;
  chatHistory = pruneChatHistory(chatHistory);
  if (chatHistory.length !== prevLen){
    saveChatHistory();
    restoreChatFeed();
  }
}

function restoreChatFeed(){
  if (chatReplyTimer){ clearTimeout(chatReplyTimer); chatReplyTimer = null; }
  chatPendingDraft = null;
  chatPendingInstallmentDraft = null;
  chatPendingCardDraft = null;
  chatPendingEditDraft = null;
  chatPendingEditTargetPick = null;
  chatLastItemId = null;
  chatReceiptSyncers.clear();
  lastChatDayKey = null;
  if (!chatFeed) return;

  chatHistory = pruneChatHistory(chatHistory);
  chatFeed.innerHTML = '';

  const welcomeHtml = `
    Oi! Mande uma compra, conta a pagar ou entrada por aqui que eu organizo direto nas colunas da <b>Home</b>.<br>
    Toque no <b>⚡</b> para consultar suas listas ou no <b>?</b> no topo para ver exemplos.
  `;

  if (!chatHistory.length){
    renderChatBotMsg(welcomeHtml, Date.now(), chatNowTime(), { isRestored: true, withDayPill: true });
    return;
  }

  // Mensagem de boas-vindas no topo sem criar pílula duplicada antes da data real das mensagens salvas
  renderChatBotMsg(welcomeHtml, chatHistory[0].ts, chatHistory[0].timeStr, { isRestored: true, withDayPill: false });

  for (const entry of chatHistory){
    if (entry.role === 'user'){
      renderChatUserBubble(entry.text, entry.ts, entry.timeStr, true);
    } else if (entry.role === 'bot'){
      const div = renderChatBotMsg(entry.html, entry.ts, entry.timeStr, { isRestored: true, withDayPill: true });
      if (div && !entry.interactiveDone){
        div.querySelectorAll('button, input').forEach(el => { el.disabled = true; });
      }
    } else if (entry.role === 'receipt'){
      const liveItem = items.find(x => x.id === entry.itemId);
      const baseItem = liveItem || entry.snapshotItem;
      if (!baseItem) continue;
      renderChatReceiptCard(baseItem, entry.headingHtml || 'Adicionado na <b>Home</b>:', {
        isRestored: true,
        historyEntry: entry,
        ts: entry.ts,
        timeStr: entry.timeStr
      });
    }
  }

  chatFeed.scrollTop = chatFeed.scrollHeight;
}

function clearChatHistory(){
  chatHistory = [];
  try { localStorage.removeItem(CHAT_HISTORY_KEY); } catch(_) {}
  restoreChatFeed();
}

function resetChatFeed(){
  restoreChatFeed();
}

// 17.500 / 17,500 / 17,5000 = milhar. Centavos só com 1 ou 2 dígitos: 17,50 / 17.5.
const CHAT_MONEY_SRC = '\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+[.,]\\d{3,}|\\d+(?:[.,]\\d{1,2})?';

function chatExtractAmount(text){
  const normForScan = stripAccents(text);
  const cleaned = (' ' + normForScan + ' ')
    .replace(/\s(?:parcela\s*)?\d{1,2}\s*\/\s*\d{1,2}(?=\s|[.,!?])/gi, ' ')
    .replace(/\s(?:em\s*)?\d{1,2}\s*(?:x|vezes)(?=\s|[.,!?])/gi, ' ')
    .replace(/\sdia\s*\d{1,2}(?=\s|[.,!?])/gi, ' ')
    .replace(/\s\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?=\s|[.,!?])/g, ' ');

  // Aceita número isolado OU número colado em gíria/unidade monetária ("300tao", "50zao", "20tinho", "100conto", "30pila", "300reais")
  // enquanto continua ignorando modelos como "ps5", "iphone15", "hb20", "c6"
  const re = new RegExp('(?:^|[\\s(])((?:(?:por|de|valor)\\s+)?(?:r\\$\\s*)?(' + CHAT_MONEY_SRC + ')(?:\\s*(?:tao|zao|tinho|tinha|contos?|pilas?|reais|reias|real|mangos?))?)(?=$|[\\s).,!?])', 'gi');
  const candidates = [];
  let m;
  while ((m = re.exec(cleaned)) !== null){
    const fullPhrase = m[1];
    const numPart = m[2];
    const val = parseMoneyString(numPart);
    if (!(val > 0)) continue;

    let score = 0;
    if (/r\$/i.test(fullPhrase)) score += 4;
    if (/(?:tao|zao|tinho|tinha|contos?|pilas?|reais|reias|real|mangos?)$/i.test(fullPhrase)) score += 4;
    if (/^(?:por|de|valor)\s+/i.test(fullPhrase)) score += 3;
    if (/[.,]\d{1,2}$/.test(numPart)) score += 2;
    if (/[.,]\d{3}/.test(numPart)) score += 2;

    const numAt = fullPhrase.indexOf(numPart);
    const prefix = fullPhrase.slice(0, numAt).match(/r\$\s*$/i);
    const matchedStr = (prefix ? prefix[0] : '') + fullPhrase.slice(numAt);
    candidates.push({ val, matchedStr, score, index: m.index });
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => (b.score - a.score) || (b.index - a.index));
  const best = candidates[0];
  return { val: best.val, matchedStr: best.matchedStr };
}

function stripAccents(str){
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const MONTH_NAME_MAP = {
  janeiro: 0, jan: 0,
  fevereiro: 1, fev: 1,
  marco: 2, mar: 2,
  abril: 3, abr: 3,
  maio: 4, mai: 4,
  junho: 5, jun: 5,
  julho: 6, jul: 6,
  agosto: 7, ago: 7,
  setembro: 8, set: 8,
  outubro: 9, out: 9,
  novembro: 10, nov: 10,
  dezembro: 11, dez: 11
};

function extractChatDateInfo(normText, slashMatch, fallbackDay = null){
  let monthOffset = 0;
  let explicitMonthIdx = null;
  let explicitYear = null;
  let hasExplicitDate = false;

  if (/(?:^|\s)(mes que vem|proximo mes|no proximo mes|pro proximo mes|mes seguinte|no mes seguinte)(?=$|\s|[.,!?])/i.test(normText)){
    monthOffset = 1;
    hasExplicitDate = true;
  } else if (/(?:^|\s)(mes passado|no mes passado|ultimo mes|no ultimo mes)(?=$|\s|[.,!?])/i.test(normText)){
    monthOffset = -1;
    hasExplicitDate = true;
  } else {
    const inMonthsMatch = normText.match(/(?:^|\s)(?:daqui\s*(?:a)?|em)\s*(\d{1,2})\s*mes(?:es)?(?=$|\s|[.,!?])/i);
    if (inMonthsMatch){
      monthOffset = Number(inMonthsMatch[1]);
      hasExplicitDate = true;
    }
  }

  // Detecta nome de mês (ex.: "pra janeiro", "em fevereiro", "de março 2027", "janeiro")
  const monthRegex = /(?:^|\s)(?:(?:pr[ao]|para|em|de|no\s+mes\s+de|mes\s+de)\s+)?(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)(?:\s*(?:de|\/)\s*(20\d{2}))?(?=$|\s|[.,!?])/i;
  const mNameMatch = normText.match(monthRegex);
  if (mNameMatch){
    const token = mNameMatch[1].toLowerCase();
    if (Object.prototype.hasOwnProperty.call(MONTH_NAME_MAP, token)){
      explicitMonthIdx = MONTH_NAME_MAP[token];
      hasExplicitDate = true;
      if (mNameMatch[2]){
        explicitYear = Number(mNameMatch[2]);
      } else {
        // Se estamos em dezembro e o usuário fala "janeiro", assume próximo ano (janeiro seguinte);
        // caso contrário mantém o ano atual visualizado (ym.y)
        explicitYear = (explicitMonthIdx < ym.m && (ym.m - explicitMonthIdx) >= 6) ? (ym.y + 1) : ym.y;
      }
    }
  }

  let baseDateObj;
  if (explicitMonthIdx !== null){
    baseDateObj = new Date(explicitYear, explicitMonthIdx, 1);
  } else {
    baseDateObj = new Date(ym.y, ym.m + monthOffset, 1);
  }

  const activeYm = monthKey(baseDateObj.getFullYear(), baseDateObj.getMonth());
  const [ay, am] = activeYm.split('-').map(Number);
  const maxDay = new Date(ay, am, 0).getDate();

  let date = null;
  let explicitFutureDate = (explicitMonthIdx !== null && (baseDateObj.getFullYear() > ym.y || (baseDateObj.getFullYear() === ym.y && explicitMonthIdx > ym.m))) || monthOffset > 0;

  const diaMatch = normText.match(/(?:^|\s)dia\s*(\d{1,2})(?=$|\s|[.,!?])/i);
  const fullDateMatch = normText.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=$|\s|[.,!?])/);

  if (/(?:^|\s)ontem(?=$|\s|[.,!?])/i.test(normText)){
    const d = new Date(now); d.setDate(d.getDate() - 1);
    date = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
    hasExplicitDate = true;
  } else if (/(?:^|\s)amanha(?=$|\s|[.,!?])/i.test(normText)){
    const d = new Date(now); d.setDate(d.getDate() + 1);
    date = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
    explicitFutureDate = true;
    hasExplicitDate = true;
  } else if (/(?:^|\s)hoje(?=$|\s|[.,!?])/i.test(normText)){
    date = todayStr();
    hasExplicitDate = true;
  } else if (/(?:^|\s)(semana que vem|proxima semana)(?=$|\s|[.,!?])/i.test(normText)){
    const d = new Date(now); d.setDate(d.getDate() + 7);
    date = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
    explicitFutureDate = true;
    hasExplicitDate = true;
  } else if (diaMatch){
    const day = Math.min(maxDay, Math.max(1, Number(diaMatch[1])));
    date = `${activeYm}-${pad(day)}`;
    if (date > todayStr()) explicitFutureDate = true;
    hasExplicitDate = true;
  } else if (fullDateMatch && !(slashMatch && fullDateMatch[0].trim() === slashMatch[0].trim())){
    const day = Math.min(31, Math.max(1, Number(fullDateMatch[1])));
    const mon = Math.min(12, Math.max(1, Number(fullDateMatch[2])));
    const yr = fullDateMatch[3] ? (fullDateMatch[3].length === 2 ? 2000 + Number(fullDateMatch[3]) : Number(fullDateMatch[3])) : baseDateObj.getFullYear();
    date = `${yr}-${pad(mon)}-${pad(day)}`;
    if (date > todayStr()) explicitFutureDate = true;
    hasExplicitDate = true;
  } else if (hasExplicitDate){
    const day = fallbackDay ? Math.min(maxDay, Math.max(1, fallbackDay)) : 1;
    date = `${activeYm}-${pad(day)}`;
  }

  return { hasExplicitDate, date, explicitFutureDate };
}

function parseChatMessage(raw){
  const text = raw.trim();
  if (!text) return null;
  const normText = stripAccents(text);

  const isIncome = /(?:^|\s)(recebi|receber|entrada|ganhei|salario|freela|freelance|pix recebido|reembolso|vendi|venda|vai cair|me deve|vai me pagar)(?=$|\s|[.,!?])/i.test(normText);
  const kind = isIncome ? 'in' : 'out';

  const isWeeklyWord = /(?:^|\s)(semanal|toda semana|todas as semanas)(?=$|\s|[.,!?])/i.test(normText);
  const isBiweeklyWord = /(?:^|\s)(quinzenal|a cada 2 semanas|cada 2 semanas|a cada 15 dias|cada 15 dias)(?=$|\s|[.,!?])/i.test(normText);
  const isAnnualWord = /(?:^|\s)(anual|todo ano|todos os anos)(?=$|\s|[.,!?])/i.test(normText);
  const isMonthlyWord = /(?:^|\s)(fixo|fixa|todo mes|mensal|recorrente)(?=$|\s|[.,!?])/i.test(normText);
  const fixed = isWeeklyWord || isBiweeklyWord || isAnnualWord || isMonthlyWord;

  let instCur = 1, instTot = 1;
  const slashMatch = normText.match(/(?:^|\s)(?:parcela\s*)?(\d{1,2})\s*\/\s*(\d{1,2})(?=$|\s|[.,!?])/i);
  const timesMatch = normText.match(/(?:^|\s)(?:em\s*)?(\d{1,2})\s*(?:x|vezes)(?=$|\s|[.,!?])/i);
  const hasParceladoWord = /(?:^|\s)(parcelado|parcelada|parcelas|parcela|credito|cartao|fatura)(?=$|\s|[.,!?])/i.test(normText);

  if (slashMatch && Number(slashMatch[2]) > 1){
    instTot = Math.min(120, Number(slashMatch[2]));
    instCur = Math.min(instTot, Math.max(1, Number(slashMatch[1])));
  } else if (timesMatch && Number(timesMatch[1]) > 1 && !fixed){
    instTot = Math.min(120, Number(timesMatch[1]));
    instCur = 1;
  }

  const hasExplicitNonCardWord = /(?:^|\s)(pix|debito|boleto|carne|de boca|sem cartao|a vista|dinheiro)(?=$|\s|[.,!?])/i.test(normText);
  const hasExplicitCredWord = /(?:^|\s)(credito|cartao|fatura)(?=$|\s|[.,!?])/i.test(normText);
  const isCred = hasExplicitCredWord || ((hasParceladoWord || instTot > 1) && !hasExplicitNonCardWord);
  const type = kind === 'out' ? (isCred ? 'cred' : 'deb') : null;

  const dateInfo = extractChatDateInfo(normText, slashMatch, null);
  const date = dateInfo.hasExplicitDate ? dateInfo.date : defaultDate();
  const explicitFutureDate = dateInfo.explicitFutureDate;

  const hasFutureIntent = /(?:^|\s)(tenho que|tenho q|preciso|vou|falta|faltam|comprar|pagar|receber|quitar|renovar|assinar|fazer|mandar|transferir|devo|lembrar|lembrete|vence|vencimento|a pagar|a receber|pendente|ainda nao|nao paguei|nao comprei|vai cair|me deve)(?=$|\s|[.,!?])/i.test(normText);
  const hasPastIntent = /(?:^|\s)(paguei|pago|comprei|comprado|gastei|recebi|recebido|ganhei|caiu|transferi|mandei)(?=$|\s|[.,!?])/i.test(normText);
  const paid = hasPastIntent ? true : (hasFutureIntent || explicitFutureDate || isCred || fixed ? false : true);

  const valInfo = chatExtractAmount(text);

  // Remove expressões temporais e palavras-chave ignorando acentos, preservando os acentos originais no nome do item
  const stopWords = new Set([
    'r$','reais','reias','real','conto','contos','pila','pilas','mango','mangos',
    'o','a','os','as','um','uma','uns','umas','no','na','nos','nas',
    'de','do','da','dos','das','em','por','para','pra','pro','com',
    'paguei','pagar','pago','comprei','comprar','comprado','compra',
    'gastei','gasto','recebi','receber','recebido','entrada','ganhei',
    'quitar','renovar','assinar','devo','vence','vencimento','pendente',
    'pix','debito','boleto','carne','boca','credito','cartao','fatura','parcelado','parcelada','parcelas','parcela',
    'fixo','fixa','mensal','recorrente','todo','mes','meses',
    'hoje','ontem','amanha','proximo','proxima','passado','passada','ultimo','ultima','seguinte','semana','aqui',
    'janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'
  ]);

  let cleanedText = ' ' + text + ' ';
  if (valInfo){
    const escNum = valInfo.matchedStr
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/a/gi, '[aãáàâ]')
      .replace(/o/gi, '[oõóòô]');
    cleanedText = cleanedText.replace(new RegExp('(^|[\\s(])' + escNum + '(?=$|[\\s).,!?])', 'i'), '$1 ');
  }
  cleanedText = cleanedText
    .replace(/\s(?:parcela\s*)?\d{1,2}\s*\/\s*\d{1,2}(?=\s|[.,!?])/gi, ' ')
    .replace(/\s(?:em\s*)?\d{1,2}\s*(?:x|vezes)(?=\s|[.,!?])/gi, ' ')
    .replace(/\sdia\s*\d{1,2}(?=\s|[.,!?])/gi, ' ')
    .replace(/\s\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?=\s|[.,!?])/g, ' ')
    .replace(/[,!?]+/g, ' ');

  // Remove locuções compostas (ex.: "mes que vem", "tenho que", "deixa eu marcar")
  const rawTokens = cleanedText.trim().split(/\s+/).filter(Boolean);
  const normTokens = rawTokens.map(t => stripAccents(t).toLowerCase());
  const keptTokens = [];

  for (let idx = 0; idx < rawTokens.length; idx++){
    const w0 = normTokens[idx];
    const w1 = normTokens[idx + 1] || '';
    const w2 = normTokens[idx + 2] || '';
    const pair = w0 + ' ' + w1;
    const trio = w0 + ' ' + w1 + ' ' + w2;

    if (trio === 'mes que vem' || trio === 'semana que vem' || trio === 'no proximo mes' || trio === 'pro proximo mes' || trio === 'no mes passado' || trio === 'no mes seguinte' || trio === 'deixa eu marcar' || trio === 'preciso de pagar' || trio === 'parcelado de boca' || trio === 'comprei de boca'){
      idx += 2;
      continue;
    }
    if (pair === 'tenho que' || pair === 'tenho q' || pair === 'proximo mes' || pair === 'mes passado' || pair === 'mes seguinte' || pair === 'todo mes' || pair === 'marcar aqui' || pair === 'ah verdade' || pair === 'lembrar de' || pair === 'a pagar' || pair === 'a receber' || pair === 'ainda nao' || pair === 'nao paguei' || pair === 'nao comprei' || pair === 'de boca' || pair === 'sem cartao'){
      idx += 1;
      continue;
    }
    if (stopWords.has(w0)) continue;
    keptTokens.push(rawTokens[idx]);
  }

  let desc = keptTokens.join(' ').trim();
  if (!desc) desc = kind === 'in' ? 'Entrada rápida' : 'Gasto rápido';
  desc = desc.charAt(0).toUpperCase() + desc.slice(1);

  // Verifica se o usuário mencionou o nome de algum cartão cadastrado na mensagem
  let matchedCard = null;
  if (kind === 'out' && cards.length){
    const sortedCards = [...cards].sort((a, b) => b.name.length - a.name.length);
    for (const c of sortedCards){
      const cNorm = stripAccents(c.name).toLowerCase().trim();
      if (cNorm && normText.toLowerCase().includes(cNorm)){
        matchedCard = c;
        break;
      }
    }
  }
  const finalType = kind === 'out' ? (matchedCard ? 'cred' : type) : null;
  let finalDate = date;
  let purchaseDate = null;
  if (matchedCard){
    purchaseDate = date;
    const billYm = calcCardBillingYm(date, matchedCard);
    finalDate = buildBillDateInYm(billYm, matchedCard.dueDay);
  }

  // Detecta se a compra parcelada tem valor explícito ("3x de 80" vs "300 em 5x") ou se é ambígua ("300 5x", "3x 80")
  let instBasis = 'per_installment'; // 'per_installment' | 'total' | 'ambiguous'
  if (instTot > 1){
    const explicitPerInst =
      /(?:^|\s)(?:em\s*)?\d{1,2}\s*(?:x|vezes|parcelas?)\s+de\s+(?:r\$\s*)?\d/i.test(normText) ||
      /(?:^|\s)(?:parcela\s*)?\d{1,2}\s*\/\s*\d{1,2}\s+de\s+(?:r\$\s*)?\d/i.test(normText) ||
      new RegExp('(?:^|\\s)(?:r\\$\\s*)?(?:' + CHAT_MONEY_SRC + ')\\s*(?:por\\s+parcela|cada\\s+parcela|a\\s+parcela|cada)(?=$|\\s|[.,!?])', 'i').test(normText);

    const explicitTotal =
      new RegExp('(?:^|\\s)(?:r\\$\\s*)?(?:' + CHAT_MONEY_SRC + ')\\s+(?:em|dividido\\s+em|parcelado\\s+em)\\s+\\d{1,2}\\s*(?:x|vezes|parcelas?)(?=$|\\s|[.,!?])', 'i').test(normText) ||
      /(?:^|\s)(?:total\s+(?:de\s+)?|no\s+total\s+(?:de\s+)?)(?:r\$\s*)?\d/i.test(normText);

    if (explicitPerInst){
      instBasis = 'per_installment';
    } else if (explicitTotal){
      instBasis = 'total';
    } else if (instCur > 1){
      // Ex.: "parcela 2/5 80" refere-se a uma parcela específica já em andamento
      instBasis = 'per_installment';
    } else {
      instBasis = 'ambiguous';
    }
  }

  let finalVal = valInfo ? valInfo.val : 0;
  if (valInfo && instTot > 1 && instBasis === 'total'){
    finalVal = Math.round((finalVal / instTot) * 100) / 100;
  }

  const chatAnchorDate = purchaseDate || finalDate;
  let chatRepeatRule = null;
  if (fixed && instTot <= 1){
    if (isWeeklyWord) chatRepeatRule = normalizeRepeatRule({ freq: 'weekly', anchorDate: chatAnchorDate }, chatAnchorDate, false);
    else if (isBiweeklyWord) chatRepeatRule = normalizeRepeatRule({ freq: 'custom', interval: 2, unit: 'week', anchorDate: chatAnchorDate }, chatAnchorDate, false);
    else if (isAnnualWord) chatRepeatRule = normalizeRepeatRule({ freq: 'custom', interval: 1, unit: 'year', anchorDate: chatAnchorDate }, chatAnchorDate, false);
    else chatRepeatRule = normalizeRepeatRule({ freq: 'monthly', anchorDate: chatAnchorDate }, chatAnchorDate, true);
  }

  const itemObj = {
    id: uid(),
    kind,
    desc,
    val: finalVal,
    date: finalDate,
    purchaseDate,
    cardId: matchedCard ? matchedCard.id : null,
    paid: matchedCard ? false : paid,
    fixed: fixed && instTot <= 1,
    repeat: chatRepeatRule,
    instCur: instTot > 1 ? instCur : null,
    instTot: instTot > 1 ? instTot : null,
    instBasis: instTot > 1 ? instBasis : null
  };
  if (kind === 'out') itemObj.type = finalType;

  if (!valInfo) return { needsAmount: true, draft: itemObj };
  if (instTot > 1 && instBasis === 'total' && finalVal < 0.01){
    return { invalidSplit: true };
  }
  if (instTot > 1 && instBasis === 'ambiguous'){
    return { needsInstallmentBasis: true, draft: itemObj };
  }
  if (kind === 'out' && finalType === 'cred' && !matchedCard && cards.length > 0){
    return { needsCard: true, draft: itemObj };
  }
  return itemObj;
}

const CANCEL_ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
let chatPendingInstallmentDraft = null;
let chatPendingCardDraft = null;

function continueChatDraftPipeline(draft){
  if (draft.kind === 'out' && draft.type === 'cred' && !draft.cardId && cards.length > 0){
    askChatForCardChoice(draft);
    return;
  }
  commitChatItem(draft);
}

function askChatForInstallmentBasis(draft){
  chatPendingInstallmentDraft = draft;
  const rawAmt = draft.val;
  const tot = draft.instTot;
  const perInstFromTotal = Math.round((rawAmt / tot) * 100) / 100;
  const canSplitTotal = perInstFromTotal >= 0.01;

  const totalBtnHtml = canSplitTotal
    ? `<button type="button" class="tut-try" data-inst-basis="total" style="margin-top:0;background:rgba(128,128,128,.16);color:var(--wa-text)">Total (${tot}x de ${brl(perInstFromTotal)})</button>`
    : '';

  const div = chatAppendBotMsg(`
    <b>${brl(rawAmt)}</b> é o valor da parcela ou o total?
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px">
      <button type="button" class="tut-try" data-inst-basis="per_installment" style="margin-top:0">Parcela (${tot}x de ${brl(rawAmt)})</button>
      ${totalBtnHtml}
      <button type="button" class="wa-icon-cancel" data-inst-basis="__cancel__" title="Cancelar" aria-label="Cancelar">${CANCEL_ICON_SVG}</button>
    </div>
  `);

  const finalizeBasis = choice => {
    if (!chatPendingInstallmentDraft || chatPendingInstallmentDraft.id !== draft.id) return;
    const activeDraft = chatPendingInstallmentDraft;
    chatPendingInstallmentDraft = null;
    div.querySelectorAll('button').forEach(b => b.disabled = true);
    markChatPromptDone(div);

    if (choice === '__cancel__'){
      chatAppendBotMsg('Cancelado.');
      return;
    }
    if (choice === 'total'){
      if (!canSplitTotal){
        chatAppendBotMsg('Valor muito baixo para dividir nessas parcelas.');
        return;
      }
      activeDraft.val = perInstFromTotal;
    }
    activeDraft.instBasis = choice;
    continueChatDraftPipeline(activeDraft);
  };

  div.querySelectorAll('[data-inst-basis]').forEach(btn => {
    btn.onclick = () => finalizeBasis(btn.dataset.instBasis);
  });
}

function askChatForCardChoice(draft){
  chatPendingCardDraft = draft;
  const instLabel = (draft.instTot && draft.instTot > 1)
    ? ` (${draft.instTot}x de ${brl(draft.val)})`
    : ` (${brl(draft.val)})`;

  const cardBtnsHtml = cards.map(c =>
    `<button type="button" class="tut-try" data-pick-card="${c.id}" style="margin-top:0">${chatEsc(c.name)}</button>`
  ).join(' ');

  const div = chatAppendBotMsg(`
    Qual cartão você usou para <b>${chatEsc(draft.desc)}</b>${instLabel}?
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px">
      ${cardBtnsHtml}
      <button type="button" class="tut-try" data-pick-card="__none__" style="margin-top:0;background:rgba(128,128,128,.16);color:var(--wa-text)">Sem cartão (avulso)</button>
      <button type="button" class="wa-icon-cancel" data-pick-card="__cancel__" title="Cancelar" aria-label="Cancelar">${CANCEL_ICON_SVG}</button>
    </div>
  `);

  const finalizeCardPick = choiceId => {
    if (!chatPendingCardDraft || chatPendingCardDraft.id !== draft.id) return;
    const activeDraft = chatPendingCardDraft;
    chatPendingCardDraft = null;
    div.querySelectorAll('button').forEach(b => b.disabled = true);
    markChatPromptDone(div);

    if (choiceId === '__cancel__'){
      chatAppendBotMsg('Cancelado.');
      return;
    }
    if (choiceId && choiceId !== '__none__'){
      const chosenCard = cards.find(c => c.id === choiceId);
      if (chosenCard){
        const rawPurchaseDate = activeDraft.purchaseDate || activeDraft.date;
        const billYm = calcCardBillingYm(rawPurchaseDate, chosenCard);
        activeDraft.cardId = chosenCard.id;
        activeDraft.purchaseDate = rawPurchaseDate;
        activeDraft.date = buildBillDateInYm(billYm, chosenCard.dueDay);
        activeDraft.paid = false;
      }
    }
    commitChatItem(activeDraft);
  };

  div.querySelectorAll('[data-pick-card]').forEach(btn => {
    btn.onclick = () => finalizeCardPick(btn.dataset.pickCard);
  });
}

function commitChatItem(baseItem){
  const isFixed = !!baseItem.fixed;
  const instTot = baseItem.instTot && baseItem.instTot > 1 ? baseItem.instTot : 1;
  const instCur = instTot > 1 ? (baseItem.instCur || 1) : 1;
  const sid = (isFixed || instTot > 1) ? uid() : null;

  const mainItem = {
    id: baseItem.id || uid(),
    kind: baseItem.kind,
    desc: baseItem.desc,
    val: Math.round(Number(baseItem.val) * 100) / 100,
    date: baseItem.date,
    paid: !!baseItem.paid
  };
  if (mainItem.kind === 'out'){
    mainItem.type = baseItem.type === 'cred' ? 'cred' : 'deb';
    if (baseItem.cardId){
      mainItem.cardId = baseItem.cardId;
      mainItem.purchaseDate = baseItem.purchaseDate || baseItem.date;
    }
  }
  if (isFixed){
    mainItem.fixed = true;
    const chatOccDate = mainItem.purchaseDate || mainItem.date;
    mainItem.repeat = normalizeRepeatRule(baseItem.repeat, chatOccDate, true);
  }
  if (instTot > 1){
    mainItem.instCur = instCur;
    mainItem.instTot = instTot;
  }
  if (sid) mainItem.seriesId = sid;

  flashId = mainItem.id;
  chatLastItemId = mainItem.id;
  mutate(() => {
    const [iy, im] = mainItem.date.split('-').map(Number);
    ym = { y: iy, m: im - 1 };
    items.push(mainItem);
    if (mainItem.cardId) expandedCardGroups.add(mainItem.cardId);
    if (isFixed && instTot <= 1){
      const chatOccDate = mainItem.purchaseDate || mainItem.date;
      populateSeriesOccurrencesInMonth(mainItem, chatOccDate.slice(0, 7), null);
    }

    if (instTot > 1){
      for (let p = instCur + 1; p <= instTot; p++){
        const offset = p - instCur;
        const futureItem = {
          id: uid(),
          kind: mainItem.kind,
          desc: mainItem.desc,
          val: mainItem.val,
          date: addMonthsToDateStr(mainItem.date, offset),
          paid: false,
          instCur: p,
          instTot: instTot,
          seriesId: sid
        };
        if (mainItem.kind === 'out'){
          futureItem.type = mainItem.type || 'deb';
          if (mainItem.cardId){
            futureItem.cardId = mainItem.cardId;
            futureItem.purchaseDate = mainItem.purchaseDate || mainItem.date;
          }
        }
        items.push(futureItem);
      }
    }
  });

  playFeedbackSound(mainItem.paid ? 'paid' : 'add');
  appendBotReceiptCard(mainItem, 'Adicionado na <b>Home</b>:');
  if (typeof evaluateNotificationPermissionPrompt === 'function'){
    evaluateNotificationPermissionPrompt('first_item');
  }
}

function parseChatEditCommand(raw){
  const text = raw.trim();
  if (!text) return null;
  const normText = stripAccents(text);

  // Detecta pedido de exclusão/cancelamento de item já lançado (infinitivo, imperativo e conjugações)
  const isDeleteIntent = /^(?:apagar|apaga|apague|excluir|exclui|exclua|remover|remove|remova|deletar|deleta|delete|desfazer|desfaz|desfaca|cancela|cancelar|cancele|tirar|tira|tire)(?=$|\s|[.,!?])/i.test(normText);

  // Detecta intenção explícita de edição ou correção (infinitivo, imperativo e conjugações: altere, mude, troque, corrija, edite, atualize, passe, coloque, ponha, jogue...)
  const hasExplicitEditVerb =
    /^(?:nao|ops|errei|perdao|desculpa)(?:\s*,\s*|\s+)(?:foi|foram|era|eram|e|sao|no|na|em|de|por|pra|para|o|a|\d)/i.test(normText) ||
    /(?:^|\s)(?:alterar|altera|altere|alteracao|mudar|muda|mude|trocar|troca|troque|corrigir|corrige|corrija|editar|edita|edite|atualizar|atualiza|atualize|ajustar|ajusta|ajuste|passar|passa|passe|colocar|coloca|coloque|poe|ponha|por\s+em|jogar|joga|jogue|mandar|manda|mande|mover|mova|move|na\s+verdade|ops|errei|quis\s+dizer)(?=$|\s|[.,!?])/i.test(normText) ||
    /^(?:a\s+|o\s+)?(?:data|valor|preco|nome|titulo|descricao|metodo|forma|cartao|parcela|parcelas|mes)\s+(?:pr[ao]|para|de|do|da|e)\s+/i.test(normText);

  // Frases de ajuste/correção sobre o último lançamento (ex.: "foi no crédito", "pra janeiro", "pro dia 15", "foram 38 brinquedos por 300 reais", "era 10x")
  const isFollowupCorrection =
    /^(?:foi|foram|era|eram|sao)\s+/i.test(normText) ||
    /^(?:pr[ao]|para)\s+(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez|dia\s*\d|\d{1,2}\/\d{1,2}|o\s+mes|mes\s+que\s+vem|proximo\s+mes|mes\s+passado)/i.test(normText) ||
    /^e\s+(?:no|na|em|via|pro|pra|para|dia|\d)/i.test(normText) ||
    new RegExp('^(?:em\\s+)?\\d{1,2}\\s*(?:x|vezes)(?:\\s+de\\s+(?:r\\$\\s*)?(?:' + CHAT_MONEY_SRC + '))?$', 'i').test(normText) ||
    /^(?:no|na)\s+(?:credito|debito|pix|cartao)(?=$|\s|[.,!?])/i.test(normText);

  if (!isDeleteIntent && !hasExplicitEditVerb && !isFollowupCorrection) return null;

  // Se começou apenas com ajuste curto sem item recente no chat, trata como lançamento novo
  if (!isDeleteIntent && !hasExplicitEditVerb && isFollowupCorrection && !chatLastItemId){
    return null;
  }

  // Extrai alterações desejadas
  let newInstTot = null;
  let newInstCur = null;
  const slashMatch = normText.match(/(?:^|\s)(?:parcela\s*)?(\d{1,2})\s*\/\s*(\d{1,2})(?=$|\s|[.,!?])/i);
  const timesMatch = normText.match(/(?:^|\s)(?:em\s*)?(\d{1,2})\s*(?:x|vezes|parcelas?)(?=$|\s|[.,!?])/i);
  const aVistaMatch = /(?:^|\s)(?:a\s+vista|1\s*x|1\s+parcela|sem\s+parcelar)(?=$|\s|[.,!?])/i.test(normText);

  if (slashMatch && Number(slashMatch[2]) > 1){
    newInstTot = Math.min(120, Number(slashMatch[2]));
    newInstCur = Math.min(newInstTot, Math.max(1, Number(slashMatch[1])));
  } else if (timesMatch && Number(timesMatch[1]) > 1){
    newInstTot = Math.min(120, Number(timesMatch[1]));
    newInstCur = 1;
  } else if (aVistaMatch){
    newInstTot = 1;
    newInstCur = 1;
  }

  const hasExplicitNonCardWord = /(?:^|\s)(pix|debito|boleto|carne|de boca|sem cartao|a vista|dinheiro)(?=$|\s|[.,!?])/i.test(normText);
  const hasExplicitCredWord = /(?:^|\s)(credito|cartao|fatura)(?=$|\s|[.,!?])/i.test(normText);
  let newType = null;
  if (hasExplicitCredWord) newType = 'cred';
  else if (hasExplicitNonCardWord) newType = 'deb';
  else if (newInstTot && newInstTot > 1) newType = 'cred';

  let matchedCard = null;
  if (cards.length){
    const sortedCards = [...cards].sort((a, b) => b.name.length - a.name.length);
    for (const c of sortedCards){
      const cNorm = stripAccents(c.name).toLowerCase().trim();
      if (cNorm && normText.toLowerCase().includes(cNorm)){
        matchedCard = c;
        newType = 'cred';
        break;
      }
    }
  }

  let newPaid = null;
  if (/(?:^|\s)(?:ja\s+paguei|pago|paguei|recebido|recebi|marcar\s+como\s+pago|marcar\s+como\s+recebido|quitar|quitado)(?=$|\s|[.,!?])/i.test(normText)){
    newPaid = true;
  } else if (/(?:^|\s)(?:nao\s+paguei|ainda\s+nao\s+paguei|a\s+pagar|pendente|nao\s+recebi|a\s+receber|desmarcar)(?=$|\s|[.,!?])/i.test(normText)){
    newPaid = false;
  }

  let newFixed = null;
  if (/(?:^|\s)(?:fixo|fixa|todo\s+mes|mensal|recorrente)(?=$|\s|[.,!?])/i.test(normText)){
    newFixed = true;
  } else if (/(?:^|\s)(?:nao\s+e\s+fixo|tirar\s+fixo|remover\s+fixo|avulso)(?=$|\s|[.,!?])/i.test(normText)){
    newFixed = false;
  }

  // Identifica alvo da edição primeiro (para preservar o dia do mês ao mudar apenas o mês, ex.: "altere a data pra janeiro")
  let targetItem = null;
  const curMonthList = [...monthItems('out'), ...monthItems('in')];
  const sortedByLen = [...curMonthList].sort((a, b) => b.desc.length - a.desc.length);
  const lowerNormMsg = normText.toLowerCase();
  for (const cand of sortedByLen){
    const cDescNorm = stripAccents(cand.desc).toLowerCase().trim();
    if (cDescNorm.length >= 2 && lowerNormMsg.includes(cDescNorm)){
      targetItem = cand;
      break;
    }
  }
  if (!targetItem && chatLastItemId){
    targetItem = items.find(x => x.id === chatLastItemId) || null;
  }

  // Data (suporta nomes de meses como "janeiro", "fevereiro", "março", dias, datas completas e relativos)
  const existingDay = targetItem ? (parseInt((targetItem.purchaseDate || targetItem.date).slice(8, 10), 10) || 1) : 1;
  const editDateInfo = extractChatDateInfo(normText, slashMatch, existingDay);
  const newDate = editDateInfo.hasExplicitDate ? editDateInfo.date : null;

  // Novo valor explícito
  const valInfo = chatExtractAmount(text);
  let instBasis = 'unspecified';
  if (valInfo && newInstTot && newInstTot > 1){
    const explicitPerInst =
      /(?:^|\s)(?:em\s*)?\d{1,2}\s*(?:x|vezes|parcelas?)\s+de\s+(?:r\$\s*)?\d/i.test(normText) ||
      /(?:^|\s)(?:parcela\s*)?\d{1,2}\s*\/\s*\d{1,2}\s+de\s+(?:r\$\s*)?\d/i.test(normText) ||
      new RegExp('(?:^|\\s)(?:r\\$\\s*)?(?:' + CHAT_MONEY_SRC + ')\\s*(?:por\\s+parcela|cada\\s+parcela|a\\s+parcela|cada)(?=$|\\s|[.,!?])', 'i').test(normText);

    const explicitTotal =
      new RegExp('(?:^|\\s)(?:r\\$\\s*)?(?:' + CHAT_MONEY_SRC + ')\\s+(?:em|dividido\\s+em|parcelado\\s+em)\\s+\\d{1,2}\\s*(?:x|vezes|parcelas?)(?=$|\\s|[.,!?])', 'i').test(normText) ||
      /(?:^|\s)(?:total\s+(?:de\s+)?|no\s+total\s+(?:de\s+)?)(?:r\$\s*)?\d/i.test(normText);

    if (explicitPerInst) instBasis = 'per_installment';
    else if (explicitTotal) instBasis = 'total';
    else if (newInstCur && newInstCur > 1) instBasis = 'per_installment';
    else instBasis = 'ambiguous';
  }

  // Novo nome explícito (ex.: "mudar o nome pra Nintendo Switch 2" ou correção completa "não, foram 38 brinquedos por 300 reias")
  let newDesc = null;
  const renameMatch = text.match(/(?:mudar|muda|mude|alterar|altera|altere|trocar|troca|troque|editar|edita|edite)\s+(?:o\s+|a\s+)?(?:nome|titulo|título|descricao|descrição)\s+(?:pr[ao]|para)\s+(.+)$/i);
  if (renameMatch && renameMatch[1].trim()){
    const cleanedRename = renameMatch[1].trim().replace(/[.!?]+$/, '').trim();
    if (cleanedRename) newDesc = cleanedRename.charAt(0).toUpperCase() + cleanedRename.slice(1);
  } else if (/^(?:nao|não|ops|errei|na\s+verdade|foi|foram|era|eram)(?:$|\s|[.,!?])/i.test(text)){
    let stripped = ' ' + text + ' ';
    if (valInfo){
      const escNum = valInfo.matchedStr
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/a/gi, '[aãáàâ]')
        .replace(/o/gi, '[oõóòô]');
      stripped = stripped.replace(new RegExp('(^|[\\s(])' + escNum + '(?=$|[\\s).,!?])', 'i'), ' ');
    }
    stripped = stripped
      .replace(/\s(?:parcela\s*)?\d{1,2}\s*\/\s*\d{1,2}(?=\s|[.,!?])/gi, ' ')
      .replace(/\s(?:em\s*)?\d{1,2}\s*(?:x|vezes|parcelas?)(?=\s|[.,!?])/gi, ' ')
      .replace(/\sdia\s*\d{1,2}(?=\s|[.,!?])/gi, ' ')
      .replace(/\s\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?=\s|[.,!?])/g, ' ')
      .replace(/[,!?]+/g, ' ');
    const corrStop = new Set([
      'nao','não','ops','errei','perdao','perdão','desculpa','verdade','na',
      'foi','foram','era','eram','sao','são','e','é','quis','dizer',
      'r$','reais','reias','real','conto','contos','pila','pilas','mango','mangos',
      'o','a','os','as','um','uma','uns','umas','no','na','nos','nas',
      'de','do','da','dos','das','em','por','para','pra','pro','com',
      'pix','debito','débito','boleto','carne','carnê','boca','credito','crédito','cartao','cartão','fatura',
      'parcelado','parcelada','fixo','fixa','mensal','recorrente','pago','paguei','recebi','recebido',
      'hoje','ontem','amanha','amanhã','mes','mês','vem','proximo','próximo','passado',
      'janeiro','fevereiro','marco','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'
    ]);
    const descParts = stripped.trim().split(/\s+/).filter(tok => tok && !corrStop.has(stripAccents(tok).toLowerCase()));
    if (descParts.length){
      const candidateDesc = descParts.join(' ').trim();
      if (candidateDesc) newDesc = candidateDesc.charAt(0).toUpperCase() + candidateDesc.slice(1);
    }
  }

  return {
    isEdit: true,
    isDelete: isDeleteIntent,
    targetItem,
    newVal: valInfo ? valInfo.val : null,
    instBasis,
    newInstTot,
    newInstCur,
    newType,
    matchedCard,
    newPaid,
    newFixed,
    newDate,
    newDesc
  };
}

function applyChatEditPlan(plan){
  const target = plan.targetItem ? items.find(x => x.id === plan.targetItem.id) : null;
  if (!target){
    // Sem alvo definido: se há lançamentos no mês atual, oferece escolha rápida com botões + ✕
    const candidates = [...monthItems('out'), ...monthItems('in')].slice(0, 5);
    if (!candidates.length){
      chatAppendBotMsg('Não encontrei nenhum lançamento para alterar.');
      return;
    }
    chatPendingEditTargetPick = plan;
    const btns = candidates.map(c =>
      `<button type="button" class="tut-try" data-pick-edit-id="${c.id}" style="margin-top:0">${chatEsc(c.desc)} (${brl(c.val)})</button>`
    ).join(' ');
    const div = chatAppendBotMsg(`
      Qual lançamento você quer ${plan.isDelete ? 'excluir' : 'alterar'}?
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px">
        ${btns}
        <button type="button" class="wa-icon-cancel" data-pick-edit-id="__cancel__" title="Cancelar" aria-label="Cancelar">${CANCEL_ICON_SVG}</button>
      </div>
    `);
    div.querySelectorAll('[data-pick-edit-id]').forEach(btn => {
      btn.onclick = () => {
        if (!chatPendingEditTargetPick) return;
        const activePlan = chatPendingEditTargetPick;
        chatPendingEditTargetPick = null;
        div.querySelectorAll('button').forEach(b => b.disabled = true);
        markChatPromptDone(div);
        const pickedId = btn.dataset.pickEditId;
        if (pickedId === '__cancel__'){
          chatAppendBotMsg('Cancelado.');
          return;
        }
        const found = items.find(x => x.id === pickedId);
        if (!found){
          chatAppendBotMsg('Esse lançamento já foi removido.');
          return;
        }
        activePlan.targetItem = found;
        applyChatEditPlan(activePlan);
      };
    });
    return;
  }

  // Caso seja exclusão por mensagem
  if (plan.isDelete){
    playFeedbackSound('trash');
    const siblings = findInstallmentSiblings(target);
    const toRemove = siblings.length > 1 ? siblings : [target];
    const removeIds = new Set(toRemove.map(x => x.id));
    toRemove.forEach(x => {
      moveToTrash(x);
      const syncFn = chatReceiptSyncers.get(x.id);
      if (syncFn) syncFn(null, true, false);
    });
    mutate(() => { items = items.filter(x => !removeIds.has(x.id)); });
    if (chatLastItemId && removeIds.has(chatLastItemId)) chatLastItemId = null;
    chatAppendBotMsg(`Pronto! Removi <b>${chatEsc(target.desc)}</b> (foi para a lixeira de 7 dias).`);
    return;
  }

  const siblings = findInstallmentSiblings(target);
  const oldInstTot = siblings.length > 1 ? Math.max(siblings.length, Number(target.instTot || 1)) : 1;
  const oldSeriesTotal = Math.round(target.val * oldInstTot * 100) / 100;

  const finalInstTot = plan.newInstTot !== null ? plan.newInstTot : oldInstTot;
  const finalInstCur = plan.newInstCur !== null ? plan.newInstCur : (finalInstTot > 1 ? Number(target.instCur || 1) : 1);

  // Se o usuário informou um novo valor e parcelas de forma ambígua (ex.: "alterar pra 3000 10x"), pergunta antes
  if (plan.newVal !== null && finalInstTot > 1 && plan.instBasis === 'ambiguous'){
    chatPendingEditDraft = { ...plan, targetItem: target, newInstTot: finalInstTot, newInstCur: finalInstCur, instBasis: 'ambiguous' };
    const perInstFromTotal = Math.round((plan.newVal / finalInstTot) * 100) / 100;
    const totalBtnHtml = perInstFromTotal >= 0.01
      ? `<button type="button" class="tut-try" data-edit-basis="total" style="margin-top:0;background:rgba(128,128,128,.16);color:var(--wa-text)">Total (${finalInstTot}x de ${brl(perInstFromTotal)})</button>`
      : '';
    const div = chatAppendBotMsg(`
      <b>${brl(plan.newVal)}</b> é o valor da parcela ou o total?
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px">
        <button type="button" class="tut-try" data-edit-basis="per_installment" style="margin-top:0">Parcela (${finalInstTot}x de ${brl(plan.newVal)})</button>
        ${totalBtnHtml}
        <button type="button" class="wa-icon-cancel" data-edit-basis="__cancel__" title="Cancelar" aria-label="Cancelar">${CANCEL_ICON_SVG}</button>
      </div>
    `);
    div.querySelectorAll('[data-edit-basis]').forEach(btn => {
      btn.onclick = () => {
        if (!chatPendingEditDraft) return;
        const activeEdit = chatPendingEditDraft;
        chatPendingEditDraft = null;
        div.querySelectorAll('button').forEach(b => b.disabled = true);
        markChatPromptDone(div);
        const choice = btn.dataset.editBasis;
        if (choice === '__cancel__'){
          chatAppendBotMsg('Cancelado.');
          return;
        }
        activeEdit.instBasis = choice;
        applyChatEditPlan(activeEdit);
      };
    });
    return;
  }

  // Calcula o valor unitário de cada parcela
  let perInstallmentVal = target.val;
  if (plan.newVal !== null){
    if (finalInstTot > 1 && plan.instBasis === 'total'){
      perInstallmentVal = Math.round((plan.newVal / finalInstTot) * 100) / 100;
    } else {
      perInstallmentVal = Math.round(plan.newVal * 100) / 100;
    }
  } else if (plan.newInstTot !== null && finalInstTot !== oldInstTot){
    // Ex.: Switch 2 de R$ 3.500,00 -> "alterar pra credito em 10x" => divide 3500 / 10 = 350,00 cada!
    perInstallmentVal = Math.round((oldSeriesTotal / finalInstTot) * 100) / 100;
  }

  if (perInstallmentVal < 0.01){
    chatAppendBotMsg('Valor muito baixo para dividir nessas parcelas.');
    return;
  }

  const finalType = target.kind === 'out' ? (plan.newType || target.type || 'deb') : null;
  let finalCardId = target.kind === 'out' ? (plan.matchedCard ? plan.matchedCard.id : (finalType === 'cred' ? (target.cardId || null) : null)) : null;

  // Se virou crédito (ou mudou de parcela no crédito), ainda não tem cartão definido e existem cartões cadastrados -> pergunta qual cartão!
  if (target.kind === 'out' && finalType === 'cred' && !finalCardId && cards.length > 0 && !plan._cardPromptDone){
    const pendingPlan = {
      ...plan,
      targetItem: target,
      newVal: perInstallmentVal,
      instBasis: 'per_installment',
      newInstTot: finalInstTot,
      newInstCur: finalInstCur,
      newType: 'cred',
      _cardPromptDone: true
    };
    chatPendingEditDraft = pendingPlan;
    const instLabel = finalInstTot > 1 ? ` (${finalInstTot}x de ${brl(perInstallmentVal)})` : ` (${brl(perInstallmentVal)})`;
    const cardBtnsHtml = cards.map(c =>
      `<button type="button" class="tut-try" data-edit-pick-card="${c.id}" style="margin-top:0">${chatEsc(c.name)}</button>`
    ).join(' ');
    const div = chatAppendBotMsg(`
      Qual cartão você usou para <b>${chatEsc(plan.newDesc || target.desc)}</b>${instLabel}?
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px">
        ${cardBtnsHtml}
        <button type="button" class="tut-try" data-edit-pick-card="__none__" style="margin-top:0;background:rgba(128,128,128,.16);color:var(--wa-text)">Sem cartão (avulso)</button>
        <button type="button" class="wa-icon-cancel" data-edit-pick-card="__cancel__" title="Cancelar" aria-label="Cancelar">${CANCEL_ICON_SVG}</button>
      </div>
    `);
    div.querySelectorAll('[data-edit-pick-card]').forEach(btn => {
      btn.onclick = () => {
        if (!chatPendingEditDraft) return;
        const activePlan = chatPendingEditDraft;
        chatPendingEditDraft = null;
        div.querySelectorAll('button').forEach(b => b.disabled = true);
        markChatPromptDone(div);
        const cid = btn.dataset.editPickCard;
        if (cid === '__cancel__'){
          chatAppendBotMsg('Cancelado.');
          return;
        }
        if (cid && cid !== '__none__'){
          activePlan.matchedCard = cards.find(c => c.id === cid) || null;
        }
        applyChatEditPlan(activePlan);
      };
    });
    return;
  }

  const finalDesc = plan.newDesc || target.desc;
  const finalFixed = finalInstTot > 1 ? false : (plan.newFixed !== null ? plan.newFixed : !!target.fixed);
  const chosenCard = finalCardId ? cards.find(c => c.id === finalCardId) : null;
  const baseRawDate = plan.newDate || target.purchaseDate || target.date;
  let finalDate = baseRawDate;
  let finalPurchaseDate = null;

  if (chosenCard){
    finalPurchaseDate = baseRawDate;
    const billYm = calcCardBillingYm(baseRawDate, chosenCard);
    finalDate = buildBillDateInYm(billYm, chosenCard.dueDay);
  }

  const finalPaid = plan.newPaid !== null
    ? plan.newPaid
    : (chosenCard ? false : (finalType === 'cred' && target.type !== 'cred' ? false : !!target.paid));

  flashId = target.id;
  chatLastItemId = target.id;

  mutate(() => {
    const affectedCardBills = new Set();
    siblings.forEach(sib => {
      if (sib.cardId) affectedCardBills.add(`${sib.cardId}:${itemViewKey(sib)}`);
    });

    if (finalInstTot <= 1){
      const removeIds = new Set(siblings.filter(s => s.id !== target.id).map(s => s.id));
      items = items.filter(x => !removeIds.has(x.id));
      delete target.instCur;
      delete target.instTot;
      delete target.seriesId;
      target.desc = finalDesc;
      target.val = perInstallmentVal;
      target.date = finalDate;
      target.paid = finalPaid;
      if (finalFixed){
        target.fixed = true;
        target.seriesId = target.id;
      } else {
        delete target.fixed;
      }
      if (target.kind === 'out'){
        target.type = finalType;
        if (chosenCard){
          target.cardId = chosenCard.id;
          target.purchaseDate = finalPurchaseDate;
          expandedCardGroups.add(chosenCard.id);
          affectedCardBills.add(`${chosenCard.id}:${itemViewKey(target)}`);
        } else {
          delete target.cardId;
          delete target.purchaseDate;
        }
      }
    } else {
      const sid = target.seriesId || uid();
      const byInstNum = new Map();
      siblings.forEach(s => {
        const num = Number(s.instCur || 1);
        if (!byInstNum.has(num)) byInstNum.set(num, s);
      });
      byInstNum.set(finalInstCur, target);

      const validIds = new Set();
      for (let p = 1; p <= finalInstTot; p++){
        const stepOffset = p - finalInstCur;
        const pDate = addMonthsToDateStr(finalDate, stepOffset);
        const existingP = byInstNum.get(p);

        if (existingP){
          delete existingP.fixed;
          existingP.desc = finalDesc;
          existingP.val = perInstallmentVal;
          existingP.date = pDate;
          existingP.instCur = p;
          existingP.instTot = finalInstTot;
          existingP.seriesId = sid;
          if (p === finalInstCur) existingP.paid = finalPaid;
          if (target.kind === 'out'){
            existingP.type = finalType;
            if (chosenCard){
              existingP.cardId = chosenCard.id;
              existingP.purchaseDate = finalPurchaseDate;
              affectedCardBills.add(`${chosenCard.id}:${itemViewKey(existingP)}`);
            } else {
              delete existingP.cardId;
              delete existingP.purchaseDate;
            }
          }
          validIds.add(existingP.id);
        } else if (p >= finalInstCur){
          const createdP = {
            id: uid(),
            kind: target.kind,
            desc: finalDesc,
            val: perInstallmentVal,
            date: pDate,
            paid: false,
            instCur: p,
            instTot: finalInstTot,
            seriesId: sid
          };
          if (target.kind === 'out'){
            createdP.type = finalType;
            if (chosenCard){
              createdP.cardId = chosenCard.id;
              createdP.purchaseDate = finalPurchaseDate;
              affectedCardBills.add(`${chosenCard.id}:${createdP.date.slice(0, 7)}`);
            }
          }
          items.push(createdP);
          validIds.add(createdP.id);
        }
      }

      const siblingIds = new Set(siblings.map(s => s.id));
      items = items.filter(x => !siblingIds.has(x.id) || validIds.has(x.id));
      if (chosenCard) expandedCardGroups.add(chosenCard.id);
    }

    const [ny, nm] = finalDate.split('-').map(Number);
    ym = { y: ny, m: nm - 1 };

    affectedCardBills.forEach(cbKey => {
      const [cId, bYm] = cbKey.split(':');
      syncCardItemsPaidState(cId, bYm);
    });
  });

  // Risca o cartão anterior no chat para deixar claro que foi substituído pelo novo
  const prevSync = chatReceiptSyncers.get(target.id);
  if (prevSync) prevSync(target, false, true);

  playFeedbackSound('edit');
  appendBotReceiptCard(target, 'Atualizado na <b>Home</b>:');
}

function askChatForMissingAmount(draft){
  chatPendingDraft = draft;
  const [, m, d] = draft.date.split('-');
  const statusWord = draft.kind === 'in' ? 'a receber' : 'a pagar';
  const div = chatAppendBotMsg(`
    Anotei <b>${chatEsc(draft.desc)}</b> (dia ${d}/${m} · ${statusWord}).<br>
    Qual é o valor?
    <div style="display:flex;align-items:center;gap:6px;margin-top:8px">
      <button type="button" class="wa-icon-cancel" id="chatCancelDraft-${draft.id}" title="Cancelar" aria-label="Cancelar">${CANCEL_ICON_SVG}</button>
    </div>
  `);
  const cancelBtn = div.querySelector(`#chatCancelDraft-${draft.id}`);
  if (cancelBtn){
    cancelBtn.onclick = () => {
      if (chatPendingDraft && chatPendingDraft.id === draft.id) chatPendingDraft = null;
      cancelBtn.disabled = true;
      markChatPromptDone(div);
      chatAppendBotMsg('Cancelado.');
    };
  }
}

function formatHumanChatDate(dateStr){
  const [, m, d] = dateStr.split('-');
  const today = todayStr();
  const yestD = new Date(now); yestD.setDate(yestD.getDate() - 1);
  const yest = `${yestD.getFullYear()}-${pad(yestD.getMonth()+1)}-${pad(yestD.getDate())}`;
  const tomD = new Date(now); tomD.setDate(tomD.getDate() + 1);
  const tom = `${tomD.getFullYear()}-${pad(tomD.getMonth()+1)}-${pad(tomD.getDate())}`;

  if (dateStr === today) return `hoje (${d}/${m})`;
  if (dateStr === yest) return `ontem (${d}/${m})`;
  if (dateStr === tom) return `amanhã (${d}/${m})`;
  return `dia ${d}/${m}`;
}

function formatHumanChatStatus(item){
  if (item.kind === 'out'){
    const cObj = item.cardId ? cards.find(c => c.id === item.cardId) : null;
    const payTxt = cObj ? `no ${cObj.name}` : (item.type === 'cred' ? 'no Crédito' : 'via Pix/Débito');
    return item.paid ? `Pago (${payTxt})` : `A pagar (${payTxt})`;
  }
  return item.paid ? 'Recebido' : 'A receber';
}

function appendBotReceiptCard(item, headingHtml = 'Adicionado na <b>Home</b>:'){
  const ts = Date.now();
  const timeStr = chatNowTime();
  const historyEntry = {
    id: uid(),
    role: 'receipt',
    itemId: String(item.id),
    headingHtml: String(headingHtml),
    snapshotItem: cloneItemSnapshot(item),
    superseded: false,
    undone: false,
    ts,
    timeStr
  };
  chatHistory.push(historyEntry);
  saveChatHistory();
  return renderChatReceiptCard(item, headingHtml, { isRestored: false, historyEntry, ts, timeStr });
}

function renderChatReceiptCard(item, headingHtml = 'Adicionado na <b>Home</b>:', opts = {}){
  const { isRestored = false, historyEntry = null, ts = Date.now(), timeStr = chatNowTime() } = opts;
  const isOut = item.kind === 'out';
  const switchTitle = isOut ? 'Pago' : 'Recebido';
  const repChatLbl = item.repeat ? formatRepeatBadge(item.repeat) : (item.fixed ? 'Mensal' : '');
  const fixBadge = repChatLbl ? `<span class="rc-pill">Se repete · ${chatEsc(repChatLbl)}</span>` : '';
  const instBadge = item.instTot > 1 ? `<span class="rc-pill inst">Parcela ${item.instCur}/${item.instTot}</span>` : '';
  const extraPills = (fixBadge || instBadge) ? `<div class="rc-extra-pills">${fixBadge}${instBadge}</div>` : '';

  const segHtml = isOut ? `
    <div class="rc-field">
      <span class="rc-field-lbl">Método</span>
      <div class="rc-seg" role="group" aria-label="Forma de pagamento">
        <button type="button" class="rc-seg-btn ${item.type !== 'cred' ? 'on deb-on' : ''}" data-set-pay="deb">Débito/Pix</button>
        <button type="button" class="rc-seg-btn ${item.type === 'cred' ? 'on cred-on' : ''}" data-set-pay="cred">Crédito</button>
      </div>
    </div>
  ` : '';

  const cardDomId = 'rc-' + uid();
  const div = renderChatBotMsg(`
    ${headingHtml}
    <div class="receipt-card ${isOut ? 'out-kind' : ''}" id="${cardDomId}">
      <div class="rc-summary">
        <div class="rc-top">
          <span class="rc-title" data-rc-title>${chatEsc(item.desc)}</span>
          <span class="rc-val ${item.kind}" data-rc-val>${isOut ? '- ' : '+ '}${brl(item.val)}</span>
        </div>

        <div class="rc-meta-lines">
          <span class="rc-meta-date">
            <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <span data-date-lbl="${item.id}">${formatHumanChatDate(item.date)}</span>
          </span>
          <span class="rc-meta-status ${item.paid ? '' : 'pending'}" data-status-row="${item.id}">
            <span data-status-txt="${item.id}">${formatHumanChatStatus(item)}</span>
            <svg viewBox="0 0 24 24" data-status-ico="${item.id}" ${item.paid ? '' : 'style="display:none"'}><polyline points="20 6 9 17 4 12"/></svg>
          </span>
        </div>
        ${extraPills}
      </div>

      <div class="rc-edit-drawer" data-rc-drawer hidden>
        <div class="rc-field">
          <span class="rc-field-lbl">Nome</span>
          <div class="rc-inline-row">
            <input type="text" class="rc-edit-input" data-rc-name-inp value="${chatEsc(item.desc)}">
            <button type="button" class="rc-save-btn" data-rc-name-save>OK</button>
          </div>
        </div>

        <div class="rc-field">
          <span class="rc-field-lbl">Valor (R$)</span>
          <div class="rc-inline-row">
            <input type="number" step="0.01" min="0.01" class="rc-edit-input" data-rc-val-inp value="${item.val}">
            <button type="button" class="rc-save-btn" data-rc-val-save>OK</button>
          </div>
        </div>

        <div class="rc-field">
          <span class="rc-field-lbl">Data</span>
          <div class="rc-inline-row">
            <input type="date" class="rc-date-input" data-rc-date-inp value="${item.date}">
            <button type="button" class="rc-save-btn" data-rc-date-save>OK</button>
          </div>
        </div>

        ${segHtml}

        <label class="rc-switch-row">
          <span>${switchTitle}</span>
          <input type="checkbox" data-paid-sw="${item.id}" ${item.paid ? 'checked' : ''}>
          <span class="rc-sw-track"><span class="rc-sw-thumb"></span></span>
        </label>
      </div>

      <div class="rc-footer-actions">
        <button type="button" class="rc-act-btn" data-rc-toggle-edit aria-expanded="false">
          <svg viewBox="0 0 24 24"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
          <span>Editar</span>
        </button>
        <button type="button" class="rc-act-btn danger" data-undo-id="${item.id}">
          <span>Desfazer</span>
          <svg viewBox="0 0 24 24"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>
        </button>
      </div>
    </div>
  `, ts, timeStr, { isRestored, withDayPill: true });

  const cardEl = div.querySelector('.receipt-card');
  const drawerEl = div.querySelector('[data-rc-drawer]');
  const toggleEditBtn = div.querySelector('[data-rc-toggle-edit]');

  // Solta estrelinhas pelas bordas do balão de mensagem do chat (duração 2x) apenas na criação ao vivo
  if (div && !isRestored && !prefs.reduceMotion){
    requestAnimationFrame(() => spawnBubbleEdgeSparkles(div));
  }

  const syncCardSummary = (target, wasDeleted = false, wasSuperseded = false, skipSave = false) => {
    if (wasDeleted || wasSuperseded || !target){
      if (drawerEl) drawerEl.hidden = true;
      if (cardEl){
        cardEl.classList.remove('is-editing');
        cardEl.classList.add('undone');
        if (wasSuperseded && !cardEl.querySelector('.rc-superseded-tag')){
          const tag = document.createElement('span');
          tag.className = 'rc-superseded-tag';
          tag.textContent = 'Editado · substituído abaixo';
          const sumBox = cardEl.querySelector('.rc-summary');
          if (sumBox) sumBox.appendChild(tag);
        }
      }
      div.querySelectorAll('button, input').forEach(b => b.disabled = true);
      if (historyEntry && !skipSave){
        const prevSup = !!historyEntry.superseded;
        const prevUnd = !!historyEntry.undone;
        if (wasSuperseded) historyEntry.superseded = true;
        else historyEntry.undone = true;
        if (historyEntry.superseded !== prevSup || historyEntry.undone !== prevUnd) saveChatHistory();
      }
      return;
    }
    const titleEl = div.querySelector('[data-rc-title]');
    if (titleEl) titleEl.textContent = target.desc;
    const valEl = div.querySelector('[data-rc-val]');
    if (valEl) valEl.textContent = `${target.kind === 'out' ? '- ' : '+ '}${brl(target.val)}`;
    const dateLbl = div.querySelector(`[data-date-lbl="${item.id}"]`);
    if (dateLbl) dateLbl.textContent = formatHumanChatDate(target.date);
    const stRow = div.querySelector(`[data-status-row="${item.id}"]`);
    const stTxt = div.querySelector(`[data-status-txt="${item.id}"]`);
    const stIco = div.querySelector(`[data-status-ico="${item.id}"]`);
    if (stRow) stRow.classList.toggle('pending', !target.paid);
    if (stTxt) stTxt.textContent = formatHumanChatStatus(target);
    if (stIco) stIco.style.display = target.paid ? '' : 'none';
    if (historyEntry && !skipSave){
      const nextSnap = cloneItemSnapshot(target);
      if (JSON.stringify(historyEntry.snapshotItem) !== JSON.stringify(nextSnap)){
        historyEntry.snapshotItem = nextSnap;
        saveChatHistory();
      }
    }
  };

  if (isRestored){
    const liveItem = items.find(x => x.id === item.id);
    const isSup = !!(historyEntry && historyEntry.superseded);
    const isUnd = !!(historyEntry && historyEntry.undone) || (!liveItem && !isSup);
    if (isSup || isUnd){
      syncCardSummary(null, isUnd, isSup, false);
      if (isUnd && !isSup){
        const uSpan = div.querySelector(`[data-undo-id="${item.id}"] span`);
        if (uSpan) uSpan.textContent = 'Desfeito';
      }
      return div;
    }
    chatLastItemId = liveItem.id;
  }

  chatReceiptSyncers.set(item.id, syncCardSummary);

  const markCardMissing = () => {
    if (cardEl) cardEl.classList.add('undone');
    div.querySelectorAll('button, input').forEach(b => b.disabled = true);
    toast('Este item já foi removido na Home');
  };

  // Alterna o painel expansível de edição ("Editar" <-> "Fechar")
  if (toggleEditBtn && drawerEl && cardEl){
    toggleEditBtn.onclick = () => {
      const target = items.find(x => x.id === item.id);
      if (!target) return markCardMissing();
      const willOpen = drawerEl.hidden;
      drawerEl.hidden = !willOpen;
      cardEl.classList.toggle('is-editing', willOpen);
      toggleEditBtn.classList.toggle('active', willOpen);
      toggleEditBtn.setAttribute('aria-expanded', willOpen);
      toggleEditBtn.querySelector('span').textContent = willOpen ? 'Fechar' : 'Editar';
      if (willOpen){
        const inp = div.querySelector('[data-rc-name-inp]');
        if (inp) inp.value = target.desc;
        const vInp = div.querySelector('[data-rc-val-inp]');
        if (vInp) vInp.value = target.val;
        const dInp = div.querySelector('[data-rc-date-inp]');
        if (dInp) dInp.value = target.date;
        chatFeed.scrollTop = chatFeed.scrollHeight;
      }
    };
  }

  // Edição do nome dentro do painel
  const nameInp = div.querySelector('[data-rc-name-inp]');
  const nameSaveBtn = div.querySelector('[data-rc-name-save]');
  if (nameInp && nameSaveBtn){
    const commitName = () => {
      const target = items.find(x => x.id === item.id);
      if (!target) return markCardMissing();
      const nextName = nameInp.value.trim();
      if (nextName){
        const formatted = nextName.charAt(0).toUpperCase() + nextName.slice(1);
        playFeedbackSound('edit');
        mutate(() => {
          if (target.seriesId && target.instTot > 1){
            items.forEach(x => { if (x.seriesId === target.seriesId) x.desc = formatted; });
          } else {
            target.desc = formatted;
          }
        });
        syncCardSummary(target);
        toast('Nome atualizado');
      }
    };
    nameSaveBtn.onclick = commitName;
    nameInp.onkeydown = ev => {
      if (ev.key === 'Enter'){ ev.preventDefault(); commitName(); }
    };
  }

  // Edição do valor dentro do painel
  const valInp = div.querySelector('[data-rc-val-inp]');
  const valSaveBtn = div.querySelector('[data-rc-val-save]');
  if (valInp && valSaveBtn){
    const commitVal = () => {
      const target = items.find(x => x.id === item.id);
      if (!target) return markCardMissing();
      const parsedVal = Math.round((parseFloat(valInp.value) || 0) * 100) / 100;
      if (parsedVal > 0){
        playFeedbackSound('edit');
        mutate(() => {
          if (target.seriesId && target.instTot > 1){
            items.forEach(x => { if (x.seriesId === target.seriesId) x.val = parsedVal; });
          } else {
            target.val = parsedVal;
          }
        });
        syncCardSummary(target);
        toast('Valor atualizado');
      }
    };
    valSaveBtn.onclick = commitVal;
    valInp.onkeydown = ev => {
      if (ev.key === 'Enter'){ ev.preventDefault(); commitVal(); }
    };
  }

  // Edição da data dentro do painel
  const dateInp = div.querySelector('[data-rc-date-inp]');
  const dateSave = div.querySelector('[data-rc-date-save]');
  if (dateInp && dateSave){
    const commitDate = () => {
      const target = items.find(x => x.id === item.id);
      if (!target) return markCardMissing();
      const nextDate = dateInp.value;
      if (nextDate && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)){
        playFeedbackSound('edit');
        mutate(() => {
          const [ny, nm] = nextDate.split('-').map(Number);
          ym = { y: ny, m: nm - 1 };
          if (target.seriesId && target.instTot > 1){
            const baseCur = target.instCur || 1;
            items.forEach(x => {
              if (x.seriesId === target.seriesId){
                const diffMonths = (x.instCur || 1) - baseCur;
                x.date = addMonthsToDateStr(nextDate, diffMonths);
              }
            });
          } else {
            target.date = nextDate;
          }
        });
        syncCardSummary(target);
        toast('Data atualizada');
      }
    };
    dateSave.onclick = commitDate;
    dateInp.onchange = commitDate;
  }

  // Toggle switch Pago / Recebido
  const paidSw = div.querySelector(`[data-paid-sw="${item.id}"]`);
  if (paidSw){
    paidSw.onchange = () => {
      const target = items.find(x => x.id === item.id);
      if (!target) return markCardMissing();
      if (paidSw.checked) playFeedbackSound('paid');
      mutate(() => { target.paid = paidSw.checked; });
      syncCardSummary(target);
    };
  }

  // Controle segmentado Débito/Pix | Crédito
  div.querySelectorAll('[data-set-pay]').forEach(segBtn => {
    segBtn.onclick = () => {
      const target = items.find(x => x.id === item.id);
      if (!target) return markCardMissing();
      const nextType = segBtn.dataset.setPay === 'cred' ? 'cred' : 'deb';
      if (target.type === nextType) return;
      playFeedbackSound('edit');
      mutate(() => {
        if (target.seriesId && target.instTot > 1){
          items.forEach(x => { if (x.seriesId === target.seriesId) x.type = nextType; });
        } else {
          target.type = nextType;
        }
      });
      div.querySelectorAll('[data-set-pay]').forEach(b => {
        const isOn = b.dataset.setPay === nextType;
        b.classList.toggle('on', isOn);
        b.classList.toggle('cred-on', isOn && nextType === 'cred');
        b.classList.toggle('deb-on', isOn && nextType === 'deb');
      });
      syncCardSummary(target);
    };
  });

  // Desfazer (move para a Lixeira de 7 dias e remove da Home)
  const undoBtn = div.querySelector(`[data-undo-id="${item.id}"]`);
  if (undoBtn){
    undoBtn.onclick = () => {
      const target = items.find(x => x.id === item.id);
      if (!target) return markCardMissing();
      playFeedbackSound('trash');
      const toRemove = (target.seriesId && target.instTot > 1)
        ? items.filter(x => x.seriesId === target.seriesId)
        : [target];
      const removeIds = new Set(toRemove.map(x => x.id));
      toRemove.forEach(x => moveToTrash(x));
      mutate(() => { items = items.filter(x => !removeIds.has(x.id)); });
      if (drawerEl) drawerEl.hidden = true;
      if (cardEl){
        cardEl.classList.remove('is-editing');
        cardEl.classList.add('undone');
      }
      div.querySelectorAll('button, input').forEach(b => b.disabled = true);
      const uSpan = undoBtn.querySelector('span');
      if (uSpan) uSpan.textContent = 'Desfeito';
      if (historyEntry){
        historyEntry.undone = true;
        saveChatHistory();
      }
    };
  }
  return div;
}

/* Menu amigável de consultas rápidas */
const CHAT_QUICK_ICO = {
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l2.6 1.6"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v12"/><path d="M7 12l5 5 5-5"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5l1.9 4.2 4.6.5-3.4 3.1.9 4.5L12 14.6 7.9 16.8l.9-4.5L5.4 9.2l4.6-.5z"/></svg>',
  chart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5h16"/><rect class="fill" x="5.5" y="12" width="3.2" height="7.5" rx=".6"/><rect class="fill" x="10.4" y="6.5" width="3.2" height="13" rx=".6"/><rect class="fill" x="15.3" y="9.5" width="3.2" height="10" rx=".6"/></svg>'
};
const CHAT_QUICK_QUERIES = [
  { id: 'a_pagar', label: 'A pagar', phrase: 'A pagar', group: 'Gastos', ico: CHAT_QUICK_ICO.clock, icoCls: 'due' },
  { id: 'pagos', label: 'Pagos', phrase: 'Pagos', group: 'Gastos', ico: CHAT_QUICK_ICO.check, icoCls: 'done' },
  { id: 'a_receber', label: 'A receber', phrase: 'A receber', group: 'Entradas', ico: CHAT_QUICK_ICO.down, icoCls: 'wait' },
  { id: 'recebidos', label: 'Recebidos', phrase: 'Recebidos', group: 'Entradas', ico: CHAT_QUICK_ICO.star, icoCls: 'done' },
  { id: 'resumo', label: 'Resumo do mês', phrase: 'Resumo do mês', group: '', ico: CHAT_QUICK_ICO.chart, icoCls: 'sum' }
];

function hideChatCmdMenu(){
  if (chatCmdMenu) chatCmdMenu.classList.remove('show');
  if ($('chatBoltBtn')){
    $('chatBoltBtn').classList.remove('active');
    $('chatBoltBtn').setAttribute('aria-expanded', 'false');
  }
  chatCmdMatches = [];
}

function openChatQueryMenu(filterText = ''){
  const q = stripAccents(filterText.trim()).toLowerCase().replace(/^\/+/, '');
  if (!q || q === 'liste' || q === 'listar' || q === 'mostrar' || q === 'ver'){
    chatCmdMatches = CHAT_QUICK_QUERIES;
  } else {
    chatCmdMatches = CHAT_QUICK_QUERIES.filter(item =>
      item.label.toLowerCase().includes(q) ||
      item.phrase.toLowerCase().includes(q) ||
      item.id.replace('_', ' ').includes(q)
    );
  }
  if (!chatCmdMatches.length) return hideChatCmdMenu();

  chatCmdIdx = 0;
  chatCmdMenu.innerHTML = '';
  let lastGroup = null;
  chatCmdMatches.forEach((item, idx) => {
    if (item.group !== lastGroup){
      if (item.group){
        const head = document.createElement('div');
        head.className = 'cmd-group';
        head.textContent = item.group;
        chatCmdMenu.appendChild(head);
      } else if (chatCmdMenu.childElementCount){
        const split = document.createElement('div');
        split.className = 'cmd-split';
        chatCmdMenu.appendChild(split);
      }
      lastGroup = item.group;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cmd-item' + (idx === 0 ? ' active' : '');
    btn.innerHTML = `
      <span class="cmd-ico ${item.icoCls}">${item.ico}</span>
      <span class="cmd-txt"><span class="cmd-title">${chatEsc(item.label)}</span></span>
      <span class="cmd-chev">›</span>
    `;
    btn.onclick = () => {
      chatInput.value = '';
      hideChatCmdMenu();
      handleChatSend(item.phrase);
    };
    chatCmdMenu.appendChild(btn);
  });
  chatCmdMenu.classList.add('show');
  if ($('chatBoltBtn')){
    $('chatBoltBtn').classList.add('active');
    $('chatBoltBtn').setAttribute('aria-expanded', 'true');
  }
}

if (chatInput){
  chatInput.addEventListener('input', () => {
    if (chatPendingDraft || chatPendingEditDraft || chatPendingEditTargetPick) return hideChatCmdMenu();
    const raw = chatInput.value.trimStart().toLowerCase();
    if (raw.startsWith('/') || /^(liste|listar|mostrar|ver)(\s|$)/.test(raw)) openChatQueryMenu(raw);
    else hideChatCmdMenu();
  });

  chatInput.addEventListener('keydown', e => {
    if (!chatCmdMenu.classList.contains('show') || !chatCmdMatches.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){
      e.preventDefault();
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      chatCmdIdx = (chatCmdIdx + dir + chatCmdMatches.length) % chatCmdMatches.length;
      chatCmdMenu.querySelectorAll('.cmd-item').forEach((el, i) => el.classList.toggle('active', i === chatCmdIdx));
    } else if (e.key === 'Enter'){
      e.preventDefault();
      const chosen = chatCmdMatches[chatCmdIdx];
      if (chosen){
        chatInput.value = '';
        hideChatCmdMenu();
        handleChatSend(chosen.phrase);
      }
    } else if (e.key === 'Escape'){
      hideChatCmdMenu();
    }
  });
}

document.addEventListener('pointerdown', e => {
  if (chatCmdMenu && chatCmdMenu.classList.contains('show') && !e.target.closest('.wa-bottom-dock')){
    hideChatCmdMenu();
  }
  if (chatHelpPopover && chatHelpPopover.classList.contains('show') && !e.target.closest('.wa-top-help-wrap')){
    toggleChatHelpPopover(false);
  }
});

if ($('chatBoltBtn')) $('chatBoltBtn').onclick = () => {
  if (chatCmdMenu.classList.contains('show')) hideChatCmdMenu();
  else openChatQueryMenu('');
};

function tryExecuteChatQuery(rawText){
  const q = stripAccents(rawText.trim()).toLowerCase().replace(/^\/+/, '').replace(/\s+/g, ' ');
  const ins = monthItems('in');
  const outs = monthItems('out');
  let filtered = null;
  let title = '';

  if (/^(mostrar |ver |liste |listar )?(gastos )?pagos$/.test(q)){
    filtered = outs.filter(x => x.paid);
    title = 'Pagos';
  } else if (/^(mostrar |ver |liste |listar )?(gastos )?a ?pagar$/.test(q)){
    filtered = outs.filter(x => !x.paid);
    title = 'A pagar';
  } else if (/^(mostrar |ver |liste |listar )?(entradas )?recebidos?$/.test(q)){
    filtered = ins.filter(x => x.paid);
    title = 'Recebidos';
  } else if (/^(mostrar |ver |liste |listar )?(entradas )?a ?receber$/.test(q)){
    filtered = ins.filter(x => !x.paid);
    title = 'A receber';
  } else if (/^(mostrar |ver )?resumo( do m[eê]s)?$/.test(q)){
    let rolledQ = 0;
    for (const c of cards){
      const cItems = outs.filter(i => i.type === 'cred' && String(i.cardId) === String(c.id));
      if (cItems.length) rolledQ += getCardBillMetrics(c.id, curKey(), cItems).rolledAmt;
    }
    const tIn = sum(ins);
    const tOut = Math.max(0, Math.round((sum(outs) - rolledQ) * 100) / 100);
    const sobra = Math.round((tIn - tOut) * 100) / 100;
    chatAppendBotMsg(`
      <b>Resumo do mês:</b>
      <div class="list-bubble-card">
        <div class="lb-row"><span>Entradas previstas</span><b style="color:var(--green)">${brl(tIn)}</b></div>
        <div class="lb-row"><span>Gastos previstos</span><b style="color:var(--red)">${brl(tOut)}</b></div>
        <div class="lb-tot"><span>Sobra prevista</span><span style="color:${sobra < 0 ? 'var(--red)' : 'var(--green)'}">${brl(sobra)}</span></div>
      </div>
    `);
    return true;
  } else if (/^(ajuda|tutorial|como usar|comandos)$/.test(q)){
    toggleChatHelpPopover(true);
    chatAppendBotMsg('Abri o guia rápido "Como usar?" ali no topo direito.');
    return true;
  } else if (rawText.trim().startsWith('/')){
    openChatQueryMenu('');
    chatAppendBotMsg('Escolha uma das listas no menu abaixo ou escreva o lançamento normalmente.');
    return true;
  } else {
    return false;
  }

  if (!filtered.length){
    chatAppendBotMsg(`Você não tem nenhum item em <b>${chatEsc(title)}</b> neste mês.`);
  } else {
    const total = sum(filtered);
    const rowsHtml = filtered.map(x => {
      const [, m, d] = x.date.split('-');
      return `<div class="lb-row"><span>${chatEsc(x.desc)} <small style="color:var(--wa-muted)">(${d}/${m})</small></span><b style="color:${x.kind === 'in' ? 'var(--green)' : 'var(--red)'}">${brl(x.val)}</b></div>`;
    }).join('');
    chatAppendBotMsg(`
      <b>${chatEsc(title)}</b> (${filtered.length}):
      <div class="list-bubble-card">
        ${rowsHtml}
        <div class="lb-tot"><span>Total</span><span>${brl(total)}</span></div>
      </div>
    `);
  }
  return true;
}

function chatShowTyping(){
  const existing = document.getElementById('chatTypingBubble');
  if (existing) existing.remove();
  const div = document.createElement('div');
  div.className = 'msg in typing-bubble';
  div.id = 'chatTypingBubble';
  div.setAttribute('aria-label', 'DinDin está digitando');
  div.innerHTML = `<div class="typing-dots"><i></i><i></i><i></i></div>`;
  chatFeed.appendChild(div);
  chatFeed.scrollTop = chatFeed.scrollHeight;
  return div;
}

function chatHideTyping(){
  const existing = document.getElementById('chatTypingBubble');
  if (existing) existing.remove();
}

let chatReplyTimer = null;

function handleChatSend(rawText){
  const trimmed = rawText.trim();
  if (!trimmed) return;
  hideChatCmdMenu();
  chatAppendUserBubble(trimmed);

  const statusEl = $('chatPeerStatus');
  statusEl.textContent = 'digitando...';
  statusEl.classList.add('typing');
  chatShowTyping();

  if (chatReplyTimer) clearTimeout(chatReplyTimer);
  const delayMs = prefs.reduceMotion ? 180 : 1000;

  chatReplyTimer = setTimeout(() => {
    chatReplyTimer = null;
    chatHideTyping();
    statusEl.textContent = 'online · sincronizado com a Home';
    statusEl.classList.remove('typing');

    if (chatPendingEditTargetPick){
      const activePlan = chatPendingEditTargetPick;
      if (/^(cancelar|deixa|esquece)$/i.test(trimmed)){
        chatPendingEditTargetPick = null;
        chatAppendBotMsg('Cancelado.');
        return;
      }
      const normAns = stripAccents(trimmed).toLowerCase().trim();
      const allCand = [...monthItems('out'), ...monthItems('in')];
      const matched = [...allCand].sort((a, b) => b.desc.length - a.desc.length)
        .find(c => normAns.includes(stripAccents(c.desc).toLowerCase().trim()));
      if (matched){
        chatPendingEditTargetPick = null;
        activePlan.targetItem = matched;
        applyChatEditPlan(activePlan);
        return;
      }
      chatPendingEditTargetPick = null;
    }

    if (chatPendingEditDraft){
      const activeEdit = chatPendingEditDraft;
      if (/^(cancelar|deixa|esquece)$/i.test(trimmed)){
        chatPendingEditDraft = null;
        chatAppendBotMsg('Cancelado.');
        return;
      }
      const normAns = stripAccents(trimmed).toLowerCase().trim();
      if (activeEdit.instBasis === 'ambiguous'){
        if (/^(parcela|da parcela|cada|cada parcela|valor da parcela)$/.test(normAns)){
          chatPendingEditDraft = null;
          activeEdit.instBasis = 'per_installment';
          applyChatEditPlan(activeEdit);
          return;
        }
        if (/^(total|valor total|o total|cheio|valor cheio)$/.test(normAns)){
          chatPendingEditDraft = null;
          activeEdit.instBasis = 'total';
          applyChatEditPlan(activeEdit);
          return;
        }
      } else if (activeEdit._cardPromptDone){
        if (/^(sem cartao|avulso|nenhum|nao|sem)$/i.test(normAns)){
          chatPendingEditDraft = null;
          applyChatEditPlan(activeEdit);
          return;
        }
        const matched = [...cards].sort((a, b) => b.name.length - a.name.length)
          .find(c => normAns.includes(stripAccents(c.name).toLowerCase().trim()));
        if (matched){
          chatPendingEditDraft = null;
          activeEdit.matchedCard = matched;
          applyChatEditPlan(activeEdit);
          return;
        }
      }
      chatPendingEditDraft = null;
    }

    if (chatPendingInstallmentDraft){
      const activeInstDraft = chatPendingInstallmentDraft;
      if (/^(cancelar|deixa|esquece)$/i.test(trimmed)){
        chatPendingInstallmentDraft = null;
        chatAppendBotMsg('Cancelado.');
        return;
      }
      const normAns = stripAccents(trimmed).toLowerCase().trim();
      if (/^(parcela|da parcela|cada|cada parcela|valor da parcela)$/.test(normAns)){
        chatPendingInstallmentDraft = null;
        activeInstDraft.instBasis = 'per_installment';
        continueChatDraftPipeline(activeInstDraft);
        return;
      }
      if (/^(total|valor total|o total|cheio|valor cheio)$/.test(normAns)){
        chatPendingInstallmentDraft = null;
        const perInst = Math.round((activeInstDraft.val / activeInstDraft.instTot) * 100) / 100;
        if (perInst < 0.01){
          chatAppendBotMsg('Valor muito baixo para dividir nessas parcelas.');
          return;
        }
        activeInstDraft.val = perInst;
        activeInstDraft.instBasis = 'total';
        continueChatDraftPipeline(activeInstDraft);
        return;
      }
      chatPendingInstallmentDraft = null;
    }

    if (chatPendingCardDraft){
      const activeCardDraft = chatPendingCardDraft;
      if (/^(cancelar|deixa|esquece)$/i.test(trimmed)){
        chatPendingCardDraft = null;
        chatAppendBotMsg('Cancelado.');
        return;
      }
      const normAns = stripAccents(trimmed).toLowerCase();
      if (/^(sem cartao|avulso|nenhum|nao|sem)$/i.test(normAns)){
        chatPendingCardDraft = null;
        commitChatItem(activeCardDraft);
        return;
      }
      const matched = [...cards].sort((a, b) => b.name.length - a.name.length)
        .find(c => normAns.includes(stripAccents(c.name).toLowerCase().trim()));
      if (matched){
        chatPendingCardDraft = null;
        const rawPurchaseDate = activeCardDraft.purchaseDate || activeCardDraft.date;
        const billYm = calcCardBillingYm(rawPurchaseDate, matched);
        activeCardDraft.cardId = matched.id;
        activeCardDraft.purchaseDate = rawPurchaseDate;
        activeCardDraft.date = buildBillDateInYm(billYm, matched.dueDay);
        activeCardDraft.paid = false;
        commitChatItem(activeCardDraft);
        return;
      }
      chatPendingCardDraft = null;
    }

    if (chatPendingDraft){
      if (/^(cancelar|deixa|esquece)$/i.test(trimmed)){
        chatPendingDraft = null;
        chatAppendBotMsg('Cancelado.');
        return;
      }
      const amt = chatExtractAmount(trimmed);
      if (amt){
        const completed = { ...chatPendingDraft };
        chatPendingDraft = null;
        if (completed.instTot > 1 && completed.instBasis === 'total'){
          const perInst = Math.round((amt.val / completed.instTot) * 100) / 100;
          if (perInst < 0.01){
            chatAppendBotMsg('Valor muito baixo para dividir nessas parcelas.');
            return;
          }
          completed.val = perInst;
        } else {
          completed.val = amt.val;
        }
        if (completed.instTot > 1 && completed.instBasis === 'ambiguous'){
          askChatForInstallmentBasis(completed);
          return;
        }
        continueChatDraftPipeline(completed);
        return;
      }
      chatPendingDraft = null;
    }

    if (tryExecuteChatQuery(trimmed)) return;

    const editPlan = parseChatEditCommand(trimmed);
    if (editPlan){
      applyChatEditPlan(editPlan);
      return;
    }

    const parsed = parseChatMessage(trimmed);
    if (!parsed){
      chatAppendBotMsg('Não entendi o lançamento.');
      return;
    }
    if (parsed.invalidSplit){
      chatAppendBotMsg('Valor muito baixo para dividir nessas parcelas.');
      return;
    }
    if (parsed.needsAmount){
      askChatForMissingAmount(parsed.draft);
      return;
    }
    if (parsed.needsInstallmentBasis){
      askChatForInstallmentBasis(parsed.draft);
      return;
    }
    if (parsed.needsCard){
      askChatForCardChoice(parsed.draft);
      return;
    }
    commitChatItem(parsed);
  }, delayMs);
}

if ($('chatForm')){
  $('chatForm').onsubmit = e => {
    e.preventDefault();
    const val = chatInput.value;
    chatInput.value = '';
    hideChatCmdMenu();
    handleChatSend(val);
    chatInput.focus();
  };
}
loadChatHistory();
restoreChatFeed();

/* ---------- Seletores Popover Personalizados com Ícones Doodle ---------- */
function getDoodlePayTypeIcon(val){
  if (val === 'cred'){
    return `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <rect x="2.5" y="5" width="19" height="14" rx="3.5" fill="rgba(128,128,128,0.1)" stroke="var(--muted)" stroke-width="1.9"/>
      <path d="M2.5 9.5h19" stroke="var(--muted)" stroke-width="1.9"/>
      <rect x="5.5" y="13" width="4" height="2.8" rx="0.8" fill="var(--muted)"/>
      <path d="M15.5 14.4h3" stroke="var(--muted)" stroke-width="2"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 2.8L21.2 12 12 21.2 2.8 12 12 2.8z" fill="rgba(128,128,128,0.1)" stroke="var(--muted)" stroke-width="1.9"/>
    <path d="M8.5 9.5l3.5 3.5 3.5-3.5M8.5 14.5l3.5-3.5 3.5 3.5" stroke="var(--muted)" stroke-width="1.9"/>
  </svg>`;
}

function getDoodleCardIcon(cardVal){
  if (!cardVal){
    return `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <rect x="2.5" y="5" width="19" height="14" rx="3.5" fill="rgba(128,128,128,0.1)" stroke="var(--muted)" stroke-width="1.9" stroke-dasharray="3 2.5"/>
      <path d="M9.5 12h5" stroke="var(--muted)" stroke-width="2"/>
    </svg>`;
  }
  if (cardVal === '__none__'){
    return `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <rect x="2.5" y="5" width="19" height="14" rx="3.5" fill="rgba(128,128,128,0.1)" stroke="var(--muted)" stroke-width="1.9"/>
      <line x1="4.5" y1="19.5" x2="19.5" y2="4.5" stroke="var(--muted)" stroke-width="2"/>
    </svg>`;
  }
  const card = cards.find(c => String(c.id) === String(cardVal));
  const col = (card && card.color) ? card.color : '#a855f7';
  return `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <rect x="2.5" y="5" width="19" height="14" rx="3.5" fill="${col}" fill-opacity="0.18" stroke="${col}" stroke-width="2.1"/>
    <path d="M2.5 9.6h19" stroke="${col}" stroke-width="2"/>
    <rect x="5.5" y="13" width="4.2" height="2.8" rx="0.8" fill="${col}"/>
    <circle cx="17.5" cy="14.4" r="1.3" fill="${col}"/>
  </svg>`;
}

function getDoodleRepeatIcon(freqVal){
  if (freqVal === 'weekly'){
    return `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="4.5" width="18" height="16" rx="3.5" fill="rgba(128,128,128,0.1)" stroke="var(--muted)" stroke-width="1.9"/>
      <path d="M8 2.8v3.4M16 2.8v3.4M3 9.5h18" stroke="var(--muted)" stroke-width="1.9"/>
      <path d="M7.5 14h9" stroke="var(--muted)" stroke-width="2"/>
    </svg>`;
  }
  if (freqVal === 'monthly'){
    return `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="17 2 21 6 17 10" stroke="var(--muted)" stroke-width="1.9"/>
      <path d="M3 11.5V9.5a3.5 3.5 0 0 1 3.5-3.5H21" stroke="var(--muted)" stroke-width="1.9"/>
      <polyline points="7 22 3 18 7 14" stroke="var(--muted)" stroke-width="1.9"/>
      <path d="M21 12.5v2a3.5 3.5 0 0 1-3.5 3.5H3" stroke="var(--muted)" stroke-width="1.9"/>
    </svg>`;
  }
  if (freqVal === 'custom'){
    return `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <line x1="4" y1="7" x2="20" y2="7" stroke="var(--muted)" stroke-width="1.9"/>
      <circle cx="9" cy="7" r="2.6" fill="var(--surface)" stroke="var(--muted)" stroke-width="1.9"/>
      <line x1="4" y1="17" x2="20" y2="17" stroke="var(--muted)" stroke-width="1.9"/>
      <circle cx="15" cy="17" r="2.6" fill="var(--surface)" stroke="var(--muted)" stroke-width="1.9"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="8.5" fill="rgba(128,128,128,0.1)" stroke="var(--muted)" stroke-width="1.9"/>
    <path d="M8.5 12h7" stroke="var(--muted)" stroke-width="2"/>
  </svg>`;
}

const cselectRegistry = new Map();
let cselectPopoverEl = null;
let cselectActiveSel = null;

function ensureCselectPopover(){
  if (cselectPopoverEl) return cselectPopoverEl;
  const pop = document.createElement('div');
  pop.className = 'cselect-popover';
  pop.id = 'cselectPopover';
  pop.setAttribute('role', 'listbox');
  pop.hidden = true;
  document.body.appendChild(pop);
  cselectPopoverEl = pop;
  return pop;
}

function closeCustomSelectPopover(restoreFocus = false){
  if (!cselectPopoverEl || !cselectActiveSel) return;
  const prevSel = cselectActiveSel;
  const entry = cselectRegistry.get(prevSel);
  cselectActiveSel = null;
  cselectPopoverEl.classList.remove('open', 'flip-up');
  cselectPopoverEl.hidden = true;
  if (entry && entry.btn){
    entry.btn.setAttribute('aria-expanded', 'false');
    if (restoreFocus) entry.btn.focus();
  }
}

function positionCustomSelectPopover(btn, pop){
  const rect = btn.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const minW = Math.max(rect.width, 185);
  pop.style.minWidth = minW + 'px';
  pop.style.left = '0px';
  pop.style.top = '0px';

  const popRect = pop.getBoundingClientRect();
  const popW = Math.min(popRect.width || minW, vw - 24);
  const popH = Math.min(popRect.height || 180, 260);

  let left = rect.left;
  if (left + popW > vw - 12) left = Math.max(12, rect.right - popW);
  if (left < 12) left = 12;

  const spaceBelow = vh - rect.bottom - 10;
  const spaceAbove = rect.top - 10;
  let top = rect.bottom + 6;
  let flipUp = false;
  if (spaceBelow < popH && spaceAbove > spaceBelow){
    top = Math.max(10, rect.top - popH - 6);
    flipUp = true;
  }

  pop.classList.toggle('flip-up', flipUp);
  pop.style.left = Math.round(left) + 'px';
  pop.style.top = Math.round(top) + 'px';
}

function openCustomSelectPopover(sel){
  const entry = cselectRegistry.get(sel);
  if (!entry) return;
  if (cselectActiveSel === sel){
    closeCustomSelectPopover(false);
    return;
  }
  closeCustomSelectPopover(false);

  const pop = ensureCselectPopover();
  pop.innerHTML = '';
  const opts = Array.from(sel.options);
  opts.forEach(opt => {
    const itemBtn = document.createElement('button');
    itemBtn.type = 'button';
    itemBtn.className = 'cselect-opt' + (opt.value === sel.value ? ' selected' : '');
    itemBtn.setAttribute('role', 'option');
    itemBtn.setAttribute('aria-selected', opt.value === sel.value ? 'true' : 'false');
    const iconHtml = entry.iconFn ? entry.iconFn(opt.value) : '';
    itemBtn.innerHTML = `
      <span class="cselect-opt-left">
        ${iconHtml ? `<span class="cselect-opt-ico">${iconHtml}</span>` : ''}
        <span class="cselect-opt-lbl">${chatEsc(opt.textContent)}</span>
      </span>
      <svg class="cselect-opt-chk" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
    `;
    itemBtn.onclick = e => {
      e.stopPropagation();
      const changed = sel.value !== opt.value;
      sel.value = opt.value;
      syncCustomSelect(sel);
      closeCustomSelectPopover(true);
      if (changed){
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };
    pop.appendChild(itemBtn);
  });

  cselectActiveSel = sel;
  entry.btn.setAttribute('aria-expanded', 'true');
  pop.hidden = false;
  positionCustomSelectPopover(entry.btn, pop);
  requestAnimationFrame(() => pop.classList.add('open'));
}

function syncCustomSelect(sel){
  const target = typeof sel === 'string' ? $(sel) : sel;
  if (!target) return;
  const entry = cselectRegistry.get(target);
  if (!entry) return;
  const selectedOpt = target.options[target.selectedIndex] || target.options[0];
  const val = selectedOpt ? selectedOpt.value : '';
  const label = selectedOpt ? selectedOpt.textContent : '';
  const iconHtml = entry.iconFn ? entry.iconFn(val) : '';

  entry.icoEl.innerHTML = iconHtml;
  entry.icoEl.style.display = iconHtml ? 'grid' : 'none';
  entry.lblEl.textContent = label;
  entry.btn.classList.toggle('needs-choice', target.classList.contains('needs-choice'));
  entry.btn.disabled = !!target.disabled;
}

function enhanceCustomSelect(selId, iconFn){
  const sel = $(selId);
  if (!sel || cselectRegistry.has(sel)) return;

  sel.classList.add('cselect-native');
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cselect-btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = `
    <span class="cselect-main">
      <span class="cselect-ico"></span>
      <span class="cselect-lbl"></span>
    </span>
    <svg class="cselect-chev" viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
  `;
  sel.insertAdjacentElement('afterend', btn);

  const icoEl = btn.querySelector('.cselect-ico');
  const lblEl = btn.querySelector('.cselect-lbl');
  cselectRegistry.set(sel, { btn, icoEl, lblEl, iconFn });

  // Intercepta alterações programáticas em sel.value e sel.focus()
  const protoDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  if (protoDesc && protoDesc.configurable){
    Object.defineProperty(sel, 'value', {
      configurable: true,
      get(){ return protoDesc.get.call(this); },
      set(v){
        protoDesc.set.call(this, v);
        syncCustomSelect(this);
      }
    });
  }
  sel.focus = () => btn.focus();

  const obs = new MutationObserver(() => syncCustomSelect(sel));
  obs.observe(sel, { childList: true, attributes: true, attributeFilter: ['class', 'disabled'] });

  btn.onclick = e => {
    e.preventDefault();
    e.stopPropagation();
    openCustomSelectPopover(sel);
  };

  if (sel.form){
    sel.form.addEventListener('reset', () => setTimeout(() => syncCustomSelect(sel), 0));
  }

  syncCustomSelect(sel);
}

document.addEventListener('pointerdown', e => {
  if (!cselectActiveSel) return;
  const entry = cselectRegistry.get(cselectActiveSel);
  if (cselectPopoverEl && cselectPopoverEl.contains(e.target)) return;
  if (entry && entry.btn && entry.btn.contains(e.target)) return;
  closeCustomSelectPopover(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && cselectActiveSel){
    e.stopPropagation();
    closeCustomSelectPopover(true);
  }
}, true);
window.addEventListener('resize', () => closeCustomSelectPopover(false));
window.addEventListener('scroll', e => {
  if (cselectActiveSel && cselectPopoverEl && !cselectPopoverEl.contains(e.target)){
    closeCustomSelectPopover(false);
  }
}, true);

enhanceCustomSelect('outPayType', getDoodlePayTypeIcon);
enhanceCustomSelect('outCardId', getDoodleCardIcon);
enhanceCustomSelect('edType', getDoodlePayTypeIcon);
enhanceCustomSelect('edCardId', getDoodleCardIcon);


// Inicializa imediatamente a interface antes de qualquer chamada de rede
updateTrashBadge();
updateCardsBadge();
autoRolloverOverdueCardBills(true);
if (deduplicateFixedItems(items)) save();
ensureFixedForCurrentMonth(true);
resetForms();
render();
try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch(_) {}
window.scrollTo(0, 0);

function applyDeepLinkRoute(){
  const reqTab = getRequestedDeepLinkTab();
  if (reqTab === 'chat'){
    openChatTab(true);
  } else if (reqTab === 'home' && chatView.classList.contains('show')){
    closeChatTab(false);
  }
}

applyDeepLinkRoute();
window.addEventListener('hashchange', applyDeepLinkRoute);

/* ---------- Onboarding / Boas-vindas (Unboxing estilo Apple) ---------- */
const ONBOARDED_KEY = KEY + '-onboarded-v1';
const unboxOverlay = $('unboxOverlay');
const unboxSlides = Array.from(document.querySelectorAll('.unbox-slide'));
const unboxDots = Array.from(document.querySelectorAll('.unbox-dot'));
const unboxActions = $('unboxActions');
let unboxStep = 0;
let unboxCooldownTimer = null;

function clearUnboxCooldown(){
  if (unboxCooldownTimer){
    clearTimeout(unboxCooldownTimer);
    unboxCooldownTimer = null;
  }
}

function isOnboardingDone(){
  try {
    if (localStorage.getItem(ONBOARDED_KEY) === '1') return true;
  } catch(_) {}
  // Se o usuário já tinha lançamentos salvos antes desta atualização, não interrompe com unboxing
  if (items.length > 0){
    try { localStorage.setItem(ONBOARDED_KEY, '1'); } catch(_) {}
    return true;
  }
  return false;
}

function syncUnboxThemeCards(){
  const activeMode = ['light','dark','system'].includes(prefs.theme) ? prefs.theme : 'system';
  document.querySelectorAll('[data-unbox-theme]').forEach(btn => {
    const on = btn.dataset.unboxTheme === activeMode;
    btn.classList.toggle('selected', on);
    btn.setAttribute('aria-checked', on);
  });
}

document.querySelectorAll('[data-unbox-theme]').forEach(btn => {
  btn.onclick = () => {
    prefs.theme = btn.dataset.unboxTheme;
    savePrefsLocalOnly();
    applyTheme(prefs.theme);
    syncUnboxThemeCards();
  };
});

function startUnboxStepCooldown(seconds = 3){
  clearUnboxCooldown();
  unboxActions.classList.remove('revealed');
  const btns = unboxActions.querySelectorAll('button');
  btns.forEach(b => { b.disabled = true; });

  unboxCooldownTimer = setTimeout(() => {
    unboxCooldownTimer = null;
    btns.forEach(b => { b.disabled = false; });
    unboxActions.classList.add('revealed');
  }, seconds * 1000);
}

function renderUnboxAccountActions(){
  unboxActions.innerHTML = `
    <button type="button" class="unbox-btn-google" id="unboxGoogleBtn">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
        <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
      </svg>
      <span>Começar com Google</span>
    </button>
    <button type="button" class="unbox-btn-primary" id="unboxEmailBtn">Entrar ou criar conta</button>
    <button type="button" class="unbox-btn-skip" id="unboxSkipBtn">Continuar sem conta</button>
  `;
  $('unboxGoogleBtn').onclick = () => completeOnboarding('google');
  $('unboxEmailBtn').onclick = () => completeOnboarding('email');
  $('unboxSkipBtn').onclick = () => completeOnboarding('guest');
  requestAnimationFrame(() => unboxActions.classList.add('revealed'));
}

function renderUnboxInstallActions(){
  unboxActions.innerHTML = `
    <p class="unbox-install-lead">Instale antes de entrar. No iPhone, a conta feita no navegador não passa para o ícone.</p>
    <button type="button" class="unbox-btn-primary" id="unboxInstallBtn">Instalar o App</button>
    <button type="button" class="unbox-btn-skip" id="unboxBrowserBtn">Prefiro entrar pelo navegador</button>
  `;
  $('unboxInstallBtn').onclick = () => openInstallFlow();
  $('unboxBrowserBtn').onclick = () => {
    unboxActions.classList.remove('revealed');
    renderUnboxAccountActions();
  };
  requestAnimationFrame(() => unboxActions.classList.add('revealed'));
}

function renderUnboxStep(){
  clearUnboxCooldown();
  unboxActions.classList.remove('revealed');
  unboxSlides.forEach((s, idx) => s.classList.toggle('active', idx === unboxStep));
  unboxDots.forEach((d, idx) => {
    d.classList.toggle('active', idx === unboxStep);
    d.classList.toggle('done', idx < unboxStep);
  });

  const orb1 = $('unboxOrb1');
  const orb2 = $('unboxOrb2');
  if (orb1) orb1.style.transform = `translate(${unboxStep * 24}px, ${unboxStep * 12}px)`;
  if (orb2) orb2.style.transform = `translate(${-unboxStep * 20}px, ${-unboxStep * 14}px)`;

  if (unboxStep === 3) syncUnboxThemeCards();

  if (unboxStep < unboxSlides.length - 1){
    unboxActions.innerHTML = `
      <button type="button" class="unbox-next-circle" id="unboxNextBtn" aria-label="Próximo passo" disabled>
        <svg class="unbox-next-arrow" viewBox="0 0 24 24" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
      </button>
      <button type="button" class="unbox-btn-skip" id="unboxSkipBtn" disabled>Pular</button>
    `;
    $('unboxNextBtn').onclick = () => {
      if ($('unboxNextBtn').disabled) return;
      unboxStep++;
      renderUnboxStep();
    };
    $('unboxSkipBtn').onclick = () => {
      if ($('unboxSkipBtn').disabled) return;
      completeOnboarding('skip');
    };
    startUnboxStepCooldown(3);
  } else if (installIsOffered() && !currentUser){
    renderUnboxInstallActions();
  } else {
    renderUnboxAccountActions();
  }
}

function openOnboarding(){
  toggleSettings(false);
  closeAuthModal();
  unboxStep = 0;
  // Garante que comece respeitando a preferência atual (por padrão 'system', seguindo o aparelho do usuário)
  applyTheme(prefs.theme || 'system');
  syncUnboxThemeCards();
  unboxOverlay.classList.remove('closing');
  unboxOverlay.classList.add('show');
  document.body.classList.add('menu-locked');
  renderUnboxStep();
  if (typeof syncInstallNudge === 'function') syncInstallNudge();
}

function closeOnboarding(){
  clearUnboxCooldown();
  unboxOverlay.classList.add('closing');
  document.body.classList.remove('menu-locked');
  setTimeout(() => {
    unboxOverlay.classList.remove('show', 'closing');
    if (typeof syncInstallNudge === 'function') syncInstallNudge();
  }, 260);
}

function completeOnboarding(action){
  try { localStorage.setItem(ONBOARDED_KEY, '1'); } catch(_) {}
  closeOnboarding();

  if (action === 'google'){
    $('googleLoginBtn').click();
  } else if (action === 'email'){
    setTimeout(() => openAuthModal('login'), 180);
  } else if (action === 'guest'){
    try { sessionStorage.setItem(GUEST_ACK_KEY, '1'); } catch(_) {}
  } else if (action === 'skip'){
    if (!currentUser){
      let ack = false;
      try { ack = sessionStorage.getItem(GUEST_ACK_KEY) === '1'; } catch(_) {}
      if (!ack) setTimeout(() => openAuthModal('login'), 200);
    }
  }
}

/* Micro-interação do Passo 3 do Unboxing */
const unboxDemoCheck = $('unboxDemoCheck');
const unboxDemoCircle = $('unboxDemoCircle');
const unboxDemoStatus = $('unboxDemoStatus');
const unboxDemoHint = $('unboxDemoHint');
function toggleUnboxDemo(){
  const on = unboxDemoCheck.classList.toggle('checked');
  unboxDemoCheck.setAttribute('aria-checked', on);
  unboxDemoStatus.textContent = on ? 'dia 20 · pago' : 'dia 20 · pendente';
  unboxDemoHint.textContent = on ? 'Pronto.' : 'Toque para testar';
  if (on) spawnSparkles(unboxDemoCircle);
}
unboxDemoCheck.onclick = toggleUnboxDemo;
unboxDemoCheck.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter'){ e.preventDefault(); toggleUnboxDemo(); } };

if ($('openUnboxMenu')) $('openUnboxMenu').onclick = openOnboarding;

// Exibe o unboxing para novos usuários OU a tela estilo iOS "Novidades" 1 única vez após atualização
const forceWhatsNewPreview = (() => {
  try { return new URLSearchParams(window.location.search).get('preview') === 'novidades'; } catch(_) { return false; }
})();

if (forceWhatsNewPreview){
  openWhatsNew();
} else if (!isOnboardingDone()){
  markCurrentReleaseSeen();
  openOnboarding();
} else if (!hasSeenCurrentRelease() && !(chatView && chatView.classList.contains('show'))){
  openWhatsNew();
}

if (sb){
  let lastHandledUserId = null;
  let initialAuthChecked = false;
  let realtimeChannel = null;
  let realtimePullTimer = null;
  let lastVisibilityPullAt = 0;

  function scheduleRealtimePull(){
    if (!sb || !currentUser) return;
    if (Date.now() - lastLocalWriteAt < 4000) return;
    if (isSyncInFlight || cloudSyncTimer || hasUnsyncedChanges) return;
    clearTimeout(realtimePullTimer);
    realtimePullTimer = setTimeout(() => {
      realtimePullTimer = null;
      if (Date.now() - lastLocalWriteAt < 4000) return;
      if (!isSyncInFlight && !cloudSyncTimer && !hasUnsyncedChanges){
        pullFromCloud(false, false);
      }
    }, 650);
  }

  function setupRealtime(userId){
    clearTimeout(realtimePullTimer);
    realtimePullTimer = null;
    if (realtimeChannel){
      try { sb.removeChannel(realtimeChannel); } catch(_) {}
      realtimeChannel = null;
    }
    if (!userId) return;
    realtimeChannel = sb.channel('dindin-sync-' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: 'user_id=eq.' + userId }, scheduleRealtimePull)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trash_items', filter: 'user_id=eq.' + userId }, scheduleRealtimePull)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_prefs', filter: 'user_id=eq.' + userId }, scheduleRealtimePull)
      .subscribe();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && currentUser && !isSyncInFlight && !cloudSyncTimer){
      const nowMs = Date.now();
      if (nowMs - lastVisibilityPullAt > 2500){
        lastVisibilityPullAt = nowMs;
        if (hasUnsyncedChanges || cloudSyncTimer) {
          clearTimeout(cloudSyncTimer);
          cloudSyncTimer = null;
          syncAllToCloud(false);
        }
        else if (nowMs - lastLocalWriteAt >= 4000) pullFromCloud(false, false);
      }
    }
  });

  sb.auth.onAuthStateChange((event, session) => {
    const user = session?.user || null;
    updateAccountUI(user);
    if (user && user.id !== lastHandledUserId){
      lastHandledUserId = user.id;
      try { localStorage.setItem(ONBOARDED_KEY, '1'); } catch(_) {}
      if (unboxOverlay.classList.contains('show')) closeOnboarding();
      closeAuthModal();
      setupRealtime(user.id);
      // Adia 120ms para o cliente Supabase finalizar o lock interno de troca de sessão OAuth
      setTimeout(() => { pullFromCloud(true, false); }, 120);
    } else if (!user){
      lastHandledUserId = null;
      setupRealtime(null);
      if (!initialAuthChecked){
        initialAuthChecked = true;
        let ack = false;
        try { ack = sessionStorage.getItem(GUEST_ACK_KEY) === '1'; } catch(_) {}
        if (!ack && !unboxOverlay.classList.contains('show') && !whatsNewModal.classList.contains('show') && !chatView.classList.contains('show')) openAuthModal('login');
      }
    }
    initialAuthChecked = true;
  });
} else {
  let ack = false;
  try { ack = sessionStorage.getItem(GUEST_ACK_KEY) === '1'; } catch(_) {}
  if (!ack && !unboxOverlay.classList.contains('show') && !whatsNewModal.classList.contains('show') && !chatView.classList.contains('show')) openAuthModal('login');
}
