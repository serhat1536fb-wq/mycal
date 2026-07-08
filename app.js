// =============================================================================
// Daybook — Calendar & Tasks PWA
// All logic lives here. No frameworks, no build step, no backend.
// =============================================================================
'use strict';

/* -----------------------------------------------------------------------
   Small DOM helpers
----------------------------------------------------------------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const el = (tag, props = {}, children = []) => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const c of [].concat(children)) {
    if (c == null) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
};

/* -----------------------------------------------------------------------
   Date utilities (all local time, no UTC surprises)
----------------------------------------------------------------------- */
const pad2 = n => String(n).padStart(2, '0');
const toISODate = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseISODate = s => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
const addMonths = (d, n) => { const r = new Date(d); r.setMonth(r.getMonth() + n); return r; };
const isSameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const startOfWeek = d => { const r = startOfDay(d); r.setDate(r.getDate() - r.getDay()); return r; };
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WEEKDAY_SHORT = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const WEEKDAY_LONG = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const formatMonthYear = d => `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
const formatFullDate = d => `${WEEKDAY_LONG[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`;
const formatShortDate = d => `${MONTH_NAMES[d.getMonth()].slice(0,3)} ${d.getDate()}`;
const formatTime12 = hhmm => {
  if (!hhmm) return '';
  let [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12; if (h === 0) h = 12;
  return `${h}:${pad2(m)} ${ampm}`;
};
const todayISO = () => toISODate(new Date());

/* -----------------------------------------------------------------------
   Storage layer (localStorage — synchronous, simple, offline-friendly)
----------------------------------------------------------------------- */
const DB = {
  TASKS_KEY: 'daybook:tasks:v1',
  SETTINGS_KEY: 'daybook:settings:v1',
  loadTasks() {
    try { return JSON.parse(localStorage.getItem(this.TASKS_KEY)) || []; }
    catch { return []; }
  },
  saveTasks(tasks) {
    try { localStorage.setItem(this.TASKS_KEY, JSON.stringify(tasks)); }
    catch (e) { console.error('Save failed', e); toast('Storage full — could not save'); }
  },
  loadSettings() {
    try { return JSON.parse(localStorage.getItem(this.SETTINGS_KEY)) || {}; }
    catch { return {}; }
  },
  saveSettings(s) {
    localStorage.setItem(this.SETTINGS_KEY, JSON.stringify(s));
  }
};

const genId = () => `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const COLORS = [
  { name: 'Red',    hex: '#FF3B30' },
  { name: 'Orange', hex: '#FF9500' },
  { name: 'Yellow', hex: '#FFCC00' },
  { name: 'Green',  hex: '#34C759' },
  { name: 'Mint',   hex: '#00C7BE' },
  { name: 'Teal',   hex: '#30B0C7' },
  { name: 'Blue',   hex: '#0A84FF' },
  { name: 'Indigo', hex: '#5856D6' },
  { name: 'Purple', hex: '#AF52DE' },
  { name: 'Pink',   hex: '#FF2D55' },
  { name: 'Gray',   hex: '#8E8E93' },
];
const DEFAULT_COLOR = '#0A84FF';

/* -----------------------------------------------------------------------
   App state
----------------------------------------------------------------------- */
const settings = Object.assign({ theme: 'auto', seeded: false }, DB.loadSettings());

const state = {
  tasks: DB.loadTasks(),
  view: 'calendar',        // 'calendar' | 'tasks' | 'stats'
  calSeg: 'month',         // 'month' | 'week' | 'day'
  cursorDate: new Date(),  // date anchoring the visible month/week
  selectedDate: new Date(),// selected day (for day view + new-task default)
  filter: 'all',           // 'all' | 'active' | 'completed'
  priorityFilter: null,    // 'low' | 'medium' | 'high' | null
  search: '',
  editingTaskId: null,
  selectedPriority: 'medium',
  selectedColor: DEFAULT_COLOR,
};

function persist() { DB.saveTasks(state.tasks); }
function getTaskById(id) { return state.tasks.find(t => t.id === id); }
function tasksOnISODate(iso) {
  return state.tasks
    .filter(t => t.date === iso)
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.time !== b.time) return (a.time || '99:99').localeCompare(b.time || '99:99');
      const pOrder = { high: 0, medium: 1, low: 2 };
      return pOrder[a.priority] - pOrder[b.priority];
    });
}

/* Seed a few sample tasks on very first run so the app isn't empty */
(function seedIfEmpty() {
  if (settings.seeded) return;
  settings.seeded = true;
  DB.saveSettings(settings);
  if (state.tasks.length) return;
  const today = new Date();
  const sample = [
    { title: 'Take a look around Daybook', notes: 'Tap any day to see its agenda. Drag a task to move it to another day.', daysOffset: 0, time: '', priority: 'medium', color: '#0A84FF' },
    { title: 'Plan the week ahead', notes: '', daysOffset: 1, time: '09:00', priority: 'high', color: '#FF3B30' },
    { title: 'Reply to emails', notes: '', daysOffset: 0, time: '14:00', priority: 'low', color: '#34C759' },
    { title: 'Review last quarter notes', notes: '', daysOffset: -1, time: '', priority: 'medium', color: '#AF52DE' },
  ];
  state.tasks = sample.map(s => ({
    id: genId(),
    title: s.title,
    notes: s.notes,
    date: toISODate(addDays(today, s.daysOffset)),
    time: s.time,
    priority: s.priority,
    color: s.color,
    completed: false,
    completedAt: null,
    createdAt: new Date().toISOString(),
  }));
  persist();
})();

/* -----------------------------------------------------------------------
   Toast
----------------------------------------------------------------------- */
let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* -----------------------------------------------------------------------
   Sheets (modals)
----------------------------------------------------------------------- */
function showSheet(backdrop) {
  backdrop.hidden = false;
  backdrop.classList.remove('closing');
  requestAnimationFrame(() => { void backdrop.offsetHeight; });
}
function closeSheet(backdrop) {
  backdrop.classList.add('closing');
  setTimeout(() => { backdrop.hidden = true; }, 260);
}
$$('.sheet-backdrop').forEach(bd => {
  bd.addEventListener('click', e => { if (e.target === bd) closeSheet(bd); });
});

/* -----------------------------------------------------------------------
   Top bar + tab/segment UI sync
----------------------------------------------------------------------- */
function updateChrome() {
  const isCal = state.view === 'calendar';
  $('#calendarSegment').hidden = !isCal;
  $('.cal-nav').style.display = isCal ? '' : 'none';
  $('#view-calendar').hidden = state.view !== 'calendar';
  $('#view-tasks').hidden = state.view !== 'tasks';
  $('#view-stats').hidden = state.view !== 'stats';

  $$('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === state.view));
  $$('#calendarSegment .segment').forEach(b => {
    const on = b.dataset.seg === state.calSeg;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });

  const title = $('#topbarTitle');
  const subtitle = $('#topbarSubtitle');
  if (state.view === 'calendar') {
    if (state.calSeg === 'month') {
      title.textContent = formatMonthYear(state.cursorDate);
      subtitle.textContent = '';
    } else if (state.calSeg === 'week') {
      const ws = startOfWeek(state.cursorDate), we = addDays(ws, 6);
      title.textContent = 'This Week';
      subtitle.textContent = `${formatShortDate(ws)} – ${formatShortDate(we)}, ${we.getFullYear()}`;
    } else {
      title.textContent = formatFullDate(state.selectedDate);
      subtitle.textContent = isSameDay(state.selectedDate, new Date()) ? 'Today' : '';
    }
  } else if (state.view === 'tasks') {
    title.textContent = 'Tasks';
    const activeCount = state.tasks.filter(t => !t.completed).length;
    subtitle.textContent = `${activeCount} active`;
  } else {
    title.textContent = 'Statistics';
    subtitle.textContent = '';
  }
}

/* -----------------------------------------------------------------------
   Drag & drop (pointer-events based, works for touch + mouse)
   Long-press to engage so normal scrolling / tapping still works.
----------------------------------------------------------------------- */
const dragCtl = { active: false, justDragged: false };

function makeDraggable(sourceEl, { taskId, getDropTarget, onDrop, colorHex, label }) {
  let timer = null;
  let startX = 0, startY = 0;
  let engaged = false;
  let ghost = null;
  let lastTarget = null;

  const cleanup = () => {
    clearTimeout(timer);
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onCancel);
    if (ghost) { ghost.remove(); ghost = null; }
    if (lastTarget) { lastTarget.classList.remove('drop-target'); lastTarget = null; }
    sourceEl.classList.remove('dragging');
    engaged = false;
    dragCtl.active = false;
  };

  const onMove = e => {
    if (!engaged) return;
    e.preventDefault();
    ghost.style.left = `${e.clientX}px`;
    ghost.style.top = `${e.clientY}px`;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const candidate = under && getDropTarget(under);
    if (candidate !== lastTarget) {
      if (lastTarget) lastTarget.classList.remove('drop-target');
      if (candidate) candidate.classList.add('drop-target');
      lastTarget = candidate || null;
    }
  };

  const onUp = e => {
    if (engaged) {
      e.preventDefault();
      if (lastTarget) onDrop(lastTarget);
      dragCtl.justDragged = true;
      setTimeout(() => { dragCtl.justDragged = false; }, 50);
    }
    cleanup();
  };

  const onCancel = () => cleanup();

  sourceEl.addEventListener('pointerdown', e => {
    if (e.button !== undefined && e.button !== 0) return;
    startX = e.clientX; startY = e.clientY;
    clearTimeout(timer);
    timer = setTimeout(() => {
      engaged = true;
      dragCtl.active = true;
      sourceEl.classList.add('dragging');
      ghost = el('div', { className: 'drag-ghost' }, label);
      ghost.style.background = colorHex;
      ghost.style.left = `${startX}px`;
      ghost.style.top = `${startY}px`;
      document.body.appendChild(ghost);
      document.addEventListener('pointermove', onMove, { passive: false });
      document.addEventListener('pointerup', onUp, { passive: false });
      document.addEventListener('pointercancel', onCancel);
      if (navigator.vibrate) navigator.vibrate(8);
    }, 260);
  });

  const cancelIfMoved = e => {
    if (engaged) return;
    if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) clearTimeout(timer);
  };
  sourceEl.addEventListener('pointermove', cancelIfMoved);
  sourceEl.addEventListener('pointerup', () => clearTimeout(timer));
  sourceEl.addEventListener('pointerleave', () => { if (!engaged) clearTimeout(timer); });
}

function moveTaskToDate(taskId, newISO) {
  const t = getTaskById(taskId);
  if (!t || t.date === newISO) return;
  t.date = newISO;
  persist();
  render();
  toast(`Moved to ${formatShortDate(parseISODate(newISO))}`);
}

/* -----------------------------------------------------------------------
   CALENDAR — Month view
----------------------------------------------------------------------- */
function renderCalendar() {
  const container = $('#calendarBody');
  container.innerHTML = '';
  if (state.calSeg === 'month') container.appendChild(buildMonthGrid());
  else if (state.calSeg === 'week') container.appendChild(buildWeekAgenda());
  else container.appendChild(buildDayAgenda());
}

function buildMonthGrid() {
  const wrap = el('div', {});
  const weekdayRow = el('div', { className: 'weekday-row' });
  WEEKDAY_SHORT.forEach(w => weekdayRow.appendChild(el('span', {}, w)));
  wrap.appendChild(weekdayRow);

  const grid = el('div', { className: 'month-grid' });
  const first = new Date(state.cursorDate.getFullYear(), state.cursorDate.getMonth(), 1);
  const gridStart = startOfWeek(first);
  const today = new Date();

  for (let i = 0; i < 42; i++) {
    const date = addDays(gridStart, i);
    const iso = toISODate(date);
    const cell = el('div', { className: 'day-cell' });
    if (date.getMonth() !== state.cursorDate.getMonth()) cell.classList.add('out-month');
    if (isSameDay(date, today)) cell.classList.add('is-today');
    if (isSameDay(date, state.selectedDate)) cell.classList.add('is-selected');

    const num = el('span', { className: 'day-num' }, String(date.getDate()));
    cell.appendChild(num);

    const chipsWrap = el('div', { className: 'day-chips' });
    const dayTasks = tasksOnISODate(iso);
    const MAX_CHIPS = 3;
    dayTasks.slice(0, MAX_CHIPS).forEach(t => {
      const chip = el('div', {
        className: 'task-chip' + (t.completed ? ' completed' : ''),
      }, t.title);
      chip.style.background = t.color || DEFAULT_COLOR;
      chip.addEventListener('click', ev => {
        ev.stopPropagation();
        if (dragCtl.justDragged) return;
        openTaskSheet(t.id);
      });
      makeDraggable(chip, {
        taskId: t.id,
        colorHex: t.color || DEFAULT_COLOR,
        label: t.title,
        getDropTarget: node => node.closest('.day-cell'),
        onDrop: targetCell => {
          const idx = Array.from(grid.children).indexOf(targetCell);
          if (idx < 0) return;
          moveTaskToDate(t.id, toISODate(addDays(gridStart, idx)));
        },
      });
      chipsWrap.appendChild(chip);
    });
    if (dayTasks.length > MAX_CHIPS) {
      chipsWrap.appendChild(el('span', { className: 'chip-more' }, `+${dayTasks.length - MAX_CHIPS} more`));
    }
    cell.appendChild(chipsWrap);

    const addBtn = el('span', { className: 'day-cell-add' }, '+');
    addBtn.addEventListener('click', ev => {
      ev.stopPropagation();
      openTaskSheet(null, iso);
    });
    cell.appendChild(addBtn);

    cell.addEventListener('click', () => {
      if (dragCtl.justDragged) return;
      state.selectedDate = date;
      state.cursorDate = date;
      state.calSeg = 'day';
      render();
    });

    grid.appendChild(cell);
  }
  wrap.appendChild(grid);

  attachMonthSwipe(wrap);
  return wrap;
}

function attachMonthSwipe(container) {
  let sx = 0, sy = 0, tracking = false;
  container.addEventListener('touchstart', e => {
    if (dragCtl.active) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
  }, { passive: true });
  container.addEventListener('touchend', e => {
    if (!tracking || dragCtl.active) return;
    tracking = false;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      state.cursorDate = addMonths(state.cursorDate, dx < 0 ? 1 : -1);
      render();
    }
  }, { passive: true });
}

/* -----------------------------------------------------------------------
   CALENDAR — Week view (vertical agenda of 7 days, mobile-first)
----------------------------------------------------------------------- */
function buildWeekAgenda() {
  const wrap = el('div', {});
  const ws = startOfWeek(state.cursorDate);
  const today = new Date();

  for (let i = 0; i < 7; i++) {
    const date = addDays(ws, i);
    const iso = toISODate(date);
    const section = el('div', { className: 'week-day-section' });
    const header = el('div', { className: 'week-day-header' + (isSameDay(date, today) ? ' is-today' : '') });
    const labelWrap = el('div', {}, [
      el('div', { className: 'wd-label' }, WEEKDAY_LONG[date.getDay()]),
      el('div', { className: 'wd-date' }, formatShortDate(date)),
    ]);
    const addBtn = el('button', { className: 'section-add-btn' });
    addBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
    addBtn.addEventListener('click', () => openTaskSheet(null, iso));
    header.appendChild(labelWrap);
    header.appendChild(addBtn);
    section.appendChild(header);

    const list = el('div', { className: 'agenda-list' });
    const dayTasks = tasksOnISODate(iso);
    if (!dayTasks.length) {
      list.appendChild(el('div', { className: 'agenda-empty' }, 'No tasks'));
    } else {
      dayTasks.forEach(t => list.appendChild(buildTaskRow(t, { draggable: true, dropScope: 'week' })));
    }
    section.appendChild(list);
    wrap.appendChild(section);

    // drop target = whole section
    section.dataset.iso = iso;
  }
  return wrap;
}

/* -----------------------------------------------------------------------
   CALENDAR — Day view
----------------------------------------------------------------------- */
function buildDayAgenda() {
  const wrap = el('div', {});
  const iso = toISODate(state.selectedDate);
  const section = el('div', { className: 'day-section' });
  const header = el('div', { className: 'day-section-header' });
  header.appendChild(el('div', {}, [
    el('div', { className: 'wd-label', style: 'font-size:13px;font-weight:700;color:var(--text-secondary);text-transform:uppercase;' }, WEEKDAY_LONG[state.selectedDate.getDay()]),
  ]));
  const addBtn = el('button', { className: 'section-add-btn' });
  addBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
  addBtn.addEventListener('click', () => openTaskSheet(null, iso));
  header.appendChild(addBtn);
  section.appendChild(header);

  const list = el('div', { className: 'agenda-list' });
  const dayTasks = tasksOnISODate(iso);
  if (!dayTasks.length) {
    list.appendChild(el('div', { className: 'empty-state' }, [
      el('span', { className: 'emoji' }, '🌤️'),
      el('p', {}, 'Nothing planned for this day.'),
    ]));
  } else {
    dayTasks.forEach(t => list.appendChild(buildTaskRow(t, { draggable: false })));
  }
  section.appendChild(list);
  wrap.appendChild(section);
  return wrap;
}

/* -----------------------------------------------------------------------
   Shared task-row builder (used in week / day / tasks tab)
----------------------------------------------------------------------- */
function buildTaskRow(t, opts = {}) {
  const row = el('div', { className: 'task-row' + (t.completed ? ' completed' : '') });
  row.dataset.taskId = t.id;

  const checkbox = el('div', { className: 'task-checkbox' + (t.completed ? ' checked' : '') });
  checkbox.style.setProperty('--check-color', t.color || DEFAULT_COLOR);
  checkbox.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>';
  checkbox.addEventListener('click', e => {
    e.stopPropagation();
    toggleComplete(t.id);
  });
  row.appendChild(checkbox);

  const main = el('div', { className: 'task-main' });
  const titleLine = el('div', { className: 'task-title-line' });
  titleLine.appendChild(el('span', { className: 'task-color-dot', style: `background:${t.color || DEFAULT_COLOR}` }));
  titleLine.appendChild(el('span', { className: 'task-title' }, t.title));
  main.appendChild(titleLine);

  const meta = el('div', { className: 'task-meta' });
  if (opts.showDate) {
    const isOverdue = !t.completed && t.date < todayISO();
    meta.appendChild(el('span', { className: isOverdue ? 'task-overdue-label' : '' }, formatShortDate(parseISODate(t.date))));
  }
  if (t.time) meta.appendChild(el('span', {}, formatTime12(t.time)));
  meta.appendChild(el('span', { className: `priority-flag ${t.priority}` }, t.priority[0].toUpperCase() + t.priority.slice(1)));
  main.appendChild(meta);

  if (t.notes) main.appendChild(el('div', { className: 'task-notes-preview' }, t.notes));

  row.appendChild(main);

  row.addEventListener('click', e => {
    if (dragCtl.justDragged) return;
    openTaskSheet(t.id);
  });

  if (opts.draggable) {
    makeDraggable(row, {
      taskId: t.id,
      colorHex: t.color || DEFAULT_COLOR,
      label: t.title,
      getDropTarget: node => node.closest('.week-day-section'),
      onDrop: targetSection => moveTaskToDate(t.id, targetSection.dataset.iso),
    });
  }

  return row;
}

function toggleComplete(id) {
  const t = getTaskById(id);
  if (!t) return;
  t.completed = !t.completed;
  t.completedAt = t.completed ? new Date().toISOString() : null;
  persist();
  render();
  if (t.completed) toast('Nice work! Task completed');
}

/* -----------------------------------------------------------------------
   Cal-nav (prev / today / next) — behavior depends on calSeg
----------------------------------------------------------------------- */
$('#btnPrev').addEventListener('click', () => shiftPeriod(-1));
$('#btnNext').addEventListener('click', () => shiftPeriod(1));
$('#btnToday').addEventListener('click', () => {
  state.cursorDate = new Date();
  state.selectedDate = new Date();
  render();
});
function shiftPeriod(dir) {
  if (state.calSeg === 'month') state.cursorDate = addMonths(state.cursorDate, dir);
  else if (state.calSeg === 'week') state.cursorDate = addDays(state.cursorDate, dir * 7);
  else { state.selectedDate = addDays(state.selectedDate, dir); state.cursorDate = state.selectedDate; }
  render();
}

$('#calendarSegment').addEventListener('click', e => {
  const btn = e.target.closest('.segment');
  if (!btn) return;
  state.calSeg = btn.dataset.seg;
  if (state.calSeg !== 'day') state.cursorDate = state.selectedDate;
  render();
});

/* -----------------------------------------------------------------------
   Bottom tab bar
----------------------------------------------------------------------- */
$('#tabbar').addEventListener('click', e => {
  const btn = e.target.closest('.tab-btn');
  if (!btn) return;
  if (btn.dataset.tab === 'add') { openTaskSheet(null, toISODate(state.selectedDate)); return; }
  state.view = btn.dataset.tab;
  render();
});

/* -----------------------------------------------------------------------
   TASKS TAB — search, filters, sections
----------------------------------------------------------------------- */
$('#searchInput').addEventListener('input', e => {
  state.search = e.target.value;
  renderTasksTab();
});
$('#filterRow').addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  if (chip.dataset.filter) {
    state.filter = chip.dataset.filter;
    $$('#filterRow .chip[data-filter]').forEach(c => c.setAttribute('aria-pressed', c === chip ? 'true' : 'false'));
  } else if (chip.dataset.priority) {
    const p = chip.dataset.priority;
    state.priorityFilter = state.priorityFilter === p ? null : p;
    $$('#filterRow .chip[data-priority]').forEach(c => c.setAttribute('aria-pressed', c.dataset.priority === state.priorityFilter ? 'true' : 'false'));
  }
  renderTasksTab();
});

function getFilteredTasks() {
  let list = state.tasks.slice();
  const q = state.search.trim().toLowerCase();
  if (q) list = list.filter(t => t.title.toLowerCase().includes(q) || (t.notes || '').toLowerCase().includes(q));
  if (state.priorityFilter) list = list.filter(t => t.priority === state.priorityFilter);
  if (state.filter === 'active') list = list.filter(t => !t.completed);
  if (state.filter === 'completed') list = list.filter(t => t.completed);
  return list;
}

function renderTasksTab() {
  const wrap = $('#tasksSections');
  wrap.innerHTML = '';
  const filtered = getFilteredTasks();
  const searching = state.search.trim().length > 0;
  const tISO = todayISO();

  const addSection = (title, list, opts = {}) => {
    if (!list.length) return;
    wrap.appendChild(el('div', { className: 'task-section-title' + (opts.overdue ? ' overdue' : '') }, title));
    const card = el('div', { className: 'section-card' });
    list.forEach(t => card.appendChild(buildTaskRow(t, { showDate: true })));
    wrap.appendChild(card);
  };

  if (searching || state.filter === 'completed') {
    const sorted = filtered.slice().sort((a, b) => {
      if (state.filter === 'completed') return (b.completedAt || '').localeCompare(a.completedAt || '');
      return a.date.localeCompare(b.date);
    });
    addSection(state.filter === 'completed' ? 'Completed Archive' : 'Results', sorted);
    if (!sorted.length) renderEmpty(wrap, searching ? 'No tasks match your search.' : 'No completed tasks yet.');
    return;
  }

  const overdue = filtered.filter(t => !t.completed && t.date < tISO).sort((a, b) => a.date.localeCompare(b.date));
  const todays = filtered.filter(t => !t.completed && t.date === tISO);
  const upcoming = filtered.filter(t => !t.completed && t.date > tISO).sort((a, b) => a.date.localeCompare(b.date));
  const completed = state.filter === 'all' ? filtered.filter(t => t.completed).sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')) : [];

  addSection('Overdue', overdue, { overdue: true });
  addSection('Today', todays);
  addSection('Upcoming', upcoming);
  if (completed.length) {
    addSection(`Completed (${completed.length})`, completed.slice(0, 5));
    if (completed.length > 5) {
      const more = el('button', { className: 'today-btn', style: 'display:block;margin:8px auto 4px;' }, `View all ${completed.length} completed`);
      more.addEventListener('click', () => {
        state.filter = 'completed';
        $$('#filterRow .chip[data-filter]').forEach(c => c.setAttribute('aria-pressed', c.dataset.filter === 'completed' ? 'true' : 'false'));
        renderTasksTab();
      });
      wrap.appendChild(more);
    }
  }
  if (!overdue.length && !todays.length && !upcoming.length && !completed.length) {
    renderEmpty(wrap, 'No tasks yet. Tap Add to create your first task.');
  }
}

function renderEmpty(wrap, message) {
  wrap.appendChild(el('div', { className: 'empty-state' }, [
    el('span', { className: 'emoji' }, '✅'),
    el('p', {}, message),
  ]));
}

/* -----------------------------------------------------------------------
   STATS TAB
----------------------------------------------------------------------- */
function completedOnISO(iso) {
  return state.tasks.some(t => t.completed && t.completedAt && toISODate(new Date(t.completedAt)) === iso);
}
function countCompletedOnISO(iso) {
  return state.tasks.filter(t => t.completed && t.completedAt && toISODate(new Date(t.completedAt)) === iso).length;
}

function computeStats() {
  const today = new Date();
  const tISO = toISODate(today);
  const weekStart = startOfWeek(today);

  const completedToday = countCompletedOnISO(tISO);
  const completedThisWeek = state.tasks.filter(t => t.completed && t.completedAt && new Date(t.completedAt) >= weekStart).length;

  let streak = 0;
  let cursor = new Date();
  if (!completedOnISO(toISODate(cursor))) cursor = addDays(cursor, -1);
  while (completedOnISO(toISODate(cursor))) { streak++; cursor = addDays(cursor, -1); }

  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    last7.push({ label: WEEKDAY_SHORT[d.getDay()][0], count: countCompletedOnISO(toISODate(d)) });
  }

  const totalCompleted = state.tasks.filter(t => t.completed).length;
  const totalActive = state.tasks.filter(t => !t.completed).length;
  const total = totalCompleted + totalActive;
  const rate = total ? Math.round((totalCompleted / total) * 100) : 0;

  return { completedToday, completedThisWeek, streak, last7, totalCompleted, totalActive, rate };
}

function renderStatsTab() {
  const s = computeStats();
  const wrap = $('#statsScroll');
  wrap.innerHTML = '';

  const grid = el('div', { className: 'stats-grid' });
  grid.appendChild(el('div', { className: 'stat-card' }, [
    el('div', { className: 'stat-value' }, String(s.completedToday)),
    el('div', { className: 'stat-label' }, 'Completed Today'),
  ]));
  grid.appendChild(el('div', { className: 'stat-card' }, [
    el('div', { className: 'stat-value' }, String(s.completedThisWeek)),
    el('div', { className: 'stat-label' }, 'Completed This Week'),
  ]));

  const streakCard = el('div', { className: 'stat-card wide' });
  streakCard.appendChild(el('span', { className: 'streak-flame' }, s.streak > 0 ? '🔥' : '🌱'));
  streakCard.appendChild(el('div', {}, [
    el('div', { className: 'stat-value' }, `${s.streak} day${s.streak === 1 ? '' : 's'}`),
    el('div', { className: 'stat-label' }, 'Productivity Streak'),
  ]));
  grid.appendChild(streakCard);
  wrap.appendChild(grid);

  const barCard = el('div', { className: 'bar-chart-card' });
  barCard.appendChild(el('div', { className: 'bar-chart-title' }, 'Last 7 Days'));
  const maxCount = Math.max(1, ...s.last7.map(d => d.count));
  const chart = el('div', { className: 'bar-chart' });
  s.last7.forEach(d => {
    const col = el('div', { className: 'bar-col' });
    const fill = el('div', { className: 'bar-fill' });
    fill.style.height = `${Math.max(4, (d.count / maxCount) * 100)}%`;
    col.appendChild(fill);
    col.appendChild(el('span', { className: 'bar-col-label' }, d.label));
    chart.appendChild(col);
  });
  barCard.appendChild(chart);
  wrap.appendChild(barCard);

  const ringCard = el('div', { className: 'stat-card wide' });
  const r = 30, c = 2 * Math.PI * r;
  const offset = c - (s.rate / 100) * c;
  const ringWrap = el('div', { className: 'progress-ring-wrap' });
  ringWrap.innerHTML = `
    <svg viewBox="0 0 72 72">
      <circle class="progress-ring-bg" cx="36" cy="36" r="${r}"></circle>
      <circle class="progress-ring-fg" cx="36" cy="36" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${offset}"></circle>
    </svg>
    <div class="progress-ring-text">${s.rate}%</div>`;
  ringCard.appendChild(ringWrap);
  ringCard.appendChild(el('div', {}, [
    el('div', { className: 'stat-value', style: 'font-size:20px' }, `${s.totalCompleted} of ${s.totalCompleted + s.totalActive}`),
    el('div', { className: 'stat-label' }, 'All-Time Completion Rate'),
  ]));
  wrap.appendChild(ringCard);
}

/* -----------------------------------------------------------------------
   Task editor sheet
----------------------------------------------------------------------- */
const taskTitleInput = $('#taskTitle');
const taskDateInput = $('#taskDate');
const taskTimeInput = $('#taskTime');
const taskNotesInput = $('#taskNotes');
const taskCompletedInput = $('#taskCompleted');

function buildColorRow() {
  const row = $('#colorRow');
  row.innerHTML = '';
  COLORS.forEach(c => {
    const sw = el('button', { className: 'color-swatch', type: 'button', title: c.name });
    sw.style.background = c.hex;
    sw.dataset.hex = c.hex;
    sw.addEventListener('click', () => {
      state.selectedColor = c.hex;
      $$('.color-swatch', row).forEach(s => s.classList.toggle('selected', s.dataset.hex === c.hex));
    });
    row.appendChild(sw);
  });
}
buildColorRow();

$('#prioritySegment').addEventListener('click', e => {
  const btn = e.target.closest('.segment');
  if (!btn) return;
  state.selectedPriority = btn.dataset.priority;
  $$('#prioritySegment .segment').forEach(b => b.classList.toggle('active', b === btn));
});

function setPrioritySelection(p) {
  state.selectedPriority = p;
  $$('#prioritySegment .segment').forEach(b => b.classList.toggle('active', b.dataset.priority === p));
}
function setColorSelection(hex) {
  state.selectedColor = hex;
  $$('#colorRow .color-swatch').forEach(s => s.classList.toggle('selected', s.dataset.hex === hex));
}

function openTaskSheet(taskId = null, presetISO = null) {
  state.editingTaskId = taskId;
  const completeRow = $('#completeRow');
  const deleteBtn = $('#btnDeleteTask');

  if (taskId) {
    const t = getTaskById(taskId);
    $('#sheetTitle').textContent = 'Edit Task';
    taskTitleInput.value = t.title;
    taskDateInput.value = t.date;
    taskTimeInput.value = t.time || '';
    taskNotesInput.value = t.notes || '';
    setPrioritySelection(t.priority);
    setColorSelection(t.color || DEFAULT_COLOR);
    completeRow.hidden = false;
    taskCompletedInput.checked = t.completed;
    deleteBtn.hidden = false;
  } else {
    $('#sheetTitle').textContent = 'New Task';
    taskTitleInput.value = '';
    taskDateInput.value = presetISO || toISODate(state.selectedDate);
    taskTimeInput.value = '';
    taskNotesInput.value = '';
    setPrioritySelection('medium');
    setColorSelection(DEFAULT_COLOR);
    completeRow.hidden = true;
    taskCompletedInput.checked = false;
    deleteBtn.hidden = true;
  }
  showSheet($('#sheetBackdrop'));
}

$('#btnCancelTask').addEventListener('click', () => closeSheet($('#sheetBackdrop')));
$('#btnSaveTask').addEventListener('click', () => {
  const title = taskTitleInput.value.trim();
  if (!title) { toast('Please enter a title'); taskTitleInput.focus(); return; }
  const date = taskDateInput.value || todayISO();
  const time = taskTimeInput.value || '';
  const notes = taskNotesInput.value.trim();
  const priority = state.selectedPriority;
  const color = state.selectedColor;

  if (state.editingTaskId) {
    const t = getTaskById(state.editingTaskId);
    const wasCompleted = t.completed;
    Object.assign(t, { title, date, time, notes, priority, color });
    const nowCompleted = taskCompletedInput.checked;
    if (nowCompleted && !wasCompleted) { t.completed = true; t.completedAt = new Date().toISOString(); }
    else if (!nowCompleted && wasCompleted) { t.completed = false; t.completedAt = null; }
  } else {
    state.tasks.push({
      id: genId(), title, date, time, notes, priority, color,
      completed: false, completedAt: null, createdAt: new Date().toISOString(),
    });
  }
  persist();
  closeSheet($('#sheetBackdrop'));
  render();
  toast('Task saved');
});
$('#btnDeleteTask').addEventListener('click', () => {
  if (!state.editingTaskId) return;
  if (!confirm('Delete this task? This cannot be undone.')) return;
  state.tasks = state.tasks.filter(t => t.id !== state.editingTaskId);
  persist();
  closeSheet($('#sheetBackdrop'));
  render();
  toast('Task deleted');
});

/* -----------------------------------------------------------------------
   Jump to date sheet
----------------------------------------------------------------------- */
$('#btnMenu').addEventListener('click', () => {
  $('#jumpDate').value = toISODate(state.selectedDate);
  showSheet($('#jumpBackdrop'));
});
$('#btnCancelJump').addEventListener('click', () => closeSheet($('#jumpBackdrop')));
$('#btnGoJump').addEventListener('click', () => {
  const v = $('#jumpDate').value;
  if (!v) { closeSheet($('#jumpBackdrop')); return; }
  const d = parseISODate(v);
  state.selectedDate = d;
  state.cursorDate = d;
  state.calSeg = 'day';
  state.view = 'calendar';
  closeSheet($('#jumpBackdrop'));
  render();
});

/* -----------------------------------------------------------------------
   Settings sheet — theme, install, export/import, clear data
----------------------------------------------------------------------- */
$('#btnSettings').addEventListener('click', () => {
  syncThemeSegment();
  showSheet($('#settingsBackdrop'));
});
$('#btnCloseSettings').addEventListener('click', () => closeSheet($('#settingsBackdrop')));

function applyTheme(theme) {
  settings.theme = theme;
  DB.saveSettings(settings);
  let resolved = theme;
  if (theme === 'auto') resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', resolved);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', resolved === 'dark' ? '#000000' : '#0A84FF');
}
function syncThemeSegment() {
  $$('#themeSegment .segment').forEach(b => b.classList.toggle('active', b.dataset.theme === settings.theme));
}
$('#themeSegment').addEventListener('click', e => {
  const btn = e.target.closest('.segment');
  if (!btn) return;
  applyTheme(btn.dataset.theme);
  syncThemeSegment();
});
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (settings.theme === 'auto') applyTheme('auto');
});
applyTheme(settings.theme);

$('#btnExport').addEventListener('click', () => {
  const data = { exportedAt: new Date().toISOString(), tasks: state.tasks };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: `daybook-backup-${todayISO()}.json` });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast('Backup downloaded');
});

$('#btnImport').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const imported = Array.isArray(data) ? data : data.tasks;
      if (!Array.isArray(imported)) throw new Error('bad format');
      const existingIds = new Set(state.tasks.map(t => t.id));
      let added = 0;
      imported.forEach(t => {
        if (t && t.id && !existingIds.has(t.id)) { state.tasks.push(t); added++; }
      });
      persist();
      render();
      toast(`Imported ${added} task${added === 1 ? '' : 's'}`);
    } catch {
      toast('That file could not be read');
    }
    e.target.value = '';
  };
  reader.readAsText(file);
});

$('#btnClearAll').addEventListener('click', () => {
  if (!confirm('Delete ALL tasks from this device? This cannot be undone.')) return;
  state.tasks = [];
  persist();
  render();
  toast('All data cleared');
});

/* -----------------------------------------------------------------------
   Master render
----------------------------------------------------------------------- */
function render() {
  updateChrome();
  if (state.view === 'calendar') renderCalendar();
  else if (state.view === 'tasks') renderTasksTab();
  else renderStatsTab();
}
render();

/* -----------------------------------------------------------------------
   PWA — service worker registration + install prompts
----------------------------------------------------------------------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js').catch(err => console.warn('SW registration failed', err));
  });
}

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstallPrompt = e;
  $('#installRow').hidden = false;
});
$('#btnInstall').addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  const { outcome } = await deferredInstallPrompt.userChoice;
  if (outcome === 'accepted') toast('Installing Daybook…');
  deferredInstallPrompt = null;
  $('#installRow').hidden = true;
});
window.addEventListener('appinstalled', () => {
  toast('Daybook installed!');
  $('#installRow').hidden = true;
});

/* iOS Safari has no beforeinstallprompt — show manual instructions instead */
(function checkIOSInstall() {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (isIOS && !isStandalone) $('#iosInstallRow').hidden = false;
})();
