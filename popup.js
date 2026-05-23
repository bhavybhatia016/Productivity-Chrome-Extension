const CIRCUMFERENCE = 2 * Math.PI * 88; // ring radius = 88

let state = {
  timerState: { isRunning: false, mode: 'work', timeLeft: 25 * 60, workDuration: 25, breakDuration: 5, sessionsCompleted: 0 },
  distractionCount: 0,
  sessionActive: false,
  blockedSites: []
};

// ─── DOM refs ───
const timerDisplay = document.getElementById('timerDisplay');
const ringProgress = document.getElementById('ringProgress');
const modeBadge = document.getElementById('modeBadge');
const timerModeLabel = document.getElementById('timerModeLabel');
const sessionCount = document.getElementById('sessionCount');
const startBtn = document.getElementById('startBtn');
const resetBtn = document.getElementById('resetBtn');
const skipBtn = document.getElementById('skipBtn');
const distractionCount = document.getElementById('distractionCount');
const sessionToggle = document.getElementById('sessionToggle');
const workDurationEl = document.getElementById('workDuration');
const breakDurationEl = document.getElementById('breakDuration');
const siteInput = document.getElementById('siteInput');
const addSiteBtn = document.getElementById('addSiteBtn');
const sitesList = document.getElementById('sitesList');
const emptySites = document.getElementById('emptySites');

// ─── Tabs ───
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');

    if (tab.dataset.tab === 'stats') renderStats();
  });
});

// ─── Format time ───
function formatTime(seconds) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

// ─── Update ring ───
function updateRing(timeLeft, totalSeconds, mode) {
  const progress = timeLeft / totalSeconds;
  const offset = CIRCUMFERENCE * (1 - progress);
  ringProgress.style.strokeDasharray = CIRCUMFERENCE;
  ringProgress.style.strokeDashoffset = offset;

  if (mode === 'break') {
    ringProgress.classList.add('break-mode');
    ringProgress.classList.remove('ring-progress');
  } else {
    ringProgress.classList.remove('break-mode');
  }
}

// ─── Render timer ───
function renderTimer() {
  const ts = state.timerState;
  timerDisplay.textContent = formatTime(ts.timeLeft);

  const total = ts.mode === 'work' ? ts.workDuration * 60 : ts.breakDuration * 60;
  updateRing(ts.timeLeft, total, ts.mode);

  const isBreak = ts.mode === 'break';
  modeBadge.textContent = isBreak ? 'BREAK' : 'FOCUS';
  modeBadge.className = `mode-badge${isBreak ? ' break-mode' : ''}`;
  timerModeLabel.textContent = isBreak ? 'Break Time' : 'Work Session';

  sessionCount.textContent = `${ts.sessionsCompleted} session${ts.sessionsCompleted !== 1 ? 's' : ''}`;
  distractionCount.textContent = state.distractionCount;
  workDurationEl.textContent = ts.workDuration;
  breakDurationEl.textContent = ts.breakDuration;
  sessionToggle.checked = state.sessionActive;

  if (ts.isRunning) {
    startBtn.textContent = 'Pause';
    startBtn.className = 'btn-primary paused';
  } else if (ts.timeLeft < (ts.mode === 'work' ? ts.workDuration * 60 : ts.breakDuration * 60)) {
    startBtn.textContent = 'Resume';
    startBtn.className = 'btn-primary';
  } else {
    startBtn.textContent = isBreak ? 'Start Break' : 'Start Focus';
    startBtn.className = `btn-primary${isBreak ? ' break-mode' : ''}`;
  }
}

// ─── Start / Pause / Resume ───
startBtn.addEventListener('click', () => {
  const ts = state.timerState;
  if (ts.isRunning) {
    sendMsg({ type: 'PAUSE_TIMER' });
    state.timerState.isRunning = false;
  } else if (ts.timeLeft < (ts.mode === 'work' ? ts.workDuration * 60 : ts.breakDuration * 60)) {
    sendMsg({ type: 'RESUME_TIMER' });
    state.timerState.isRunning = true;
  } else {
    sendMsg({ type: 'START_TIMER' });
    state.timerState.isRunning = true;
    state.sessionActive = true;
    state.distractionCount = 0;
    sessionToggle.checked = true;
  }
  renderTimer();
});

// ─── Reset ───
resetBtn.addEventListener('click', () => {
  sendMsg({ type: 'RESET_TIMER' });
  state.timerState = {
    ...state.timerState,
    isRunning: false,
    mode: 'work',
    timeLeft: state.timerState.workDuration * 60
  };
  state.sessionActive = false;
  state.distractionCount = 0;
  sessionToggle.checked = false;
  renderTimer();
});

// ─── Skip ───
skipBtn.addEventListener('click', () => {
  const ts = state.timerState;
  const newMode = ts.mode === 'work' ? 'break' : 'work';
  const newTime = newMode === 'work' ? ts.workDuration * 60 : ts.breakDuration * 60;
  state.timerState.mode = newMode;
  state.timerState.timeLeft = newTime;
  if (!ts.isRunning) {
    state.timerState.isRunning = false;
  }
  sendMsg({ type: 'RESET_TIMER' }); // simplified — reset and user re-starts
  renderTimer();
});

// ─── Session toggle ───
sessionToggle.addEventListener('change', () => {
  state.sessionActive = sessionToggle.checked;
  sendMsg({ type: 'TOGGLE_SESSION', active: state.sessionActive });
});

// ─── Duration controls ───
document.querySelectorAll('.dur-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.type;
    const action = btn.dataset.action;
    const ts = state.timerState;

    if (type === 'work') {
      ts.workDuration = Math.max(1, Math.min(90, ts.workDuration + (action === 'inc' ? 1 : -1)));
      if (!ts.isRunning && ts.mode === 'work') ts.timeLeft = ts.workDuration * 60;
    } else {
      ts.breakDuration = Math.max(1, Math.min(30, ts.breakDuration + (action === 'inc' ? 1 : -1)));
      if (!ts.isRunning && ts.mode === 'break') ts.timeLeft = ts.breakDuration * 60;
    }

    sendMsg({ type: 'UPDATE_SETTINGS', workDuration: ts.workDuration, breakDuration: ts.breakDuration });
    renderTimer();
  });
});

// ─── Sites ───
function renderSites() {
  const sites = state.blockedSites;

  // Remove existing site items (keep empty state)
  sitesList.querySelectorAll('.site-item').forEach(el => el.remove());

  if (sites.length === 0) {
    emptySites.style.display = 'flex';
    return;
  }
  emptySites.style.display = 'none';

  sites.forEach((site, i) => {
    const item = document.createElement('div');
    item.className = 'site-item';
    item.innerHTML = `
      <div class="site-name">
        <div class="site-dot"></div>
        ${site}
      </div>
      <button class="site-remove" data-index="${i}" title="Remove">×</button>
    `;
    item.querySelector('.site-remove').addEventListener('click', () => {
      state.blockedSites.splice(i, 1);
      sendMsg({ type: 'UPDATE_BLOCKED_SITES', sites: state.blockedSites });
      renderSites();
    });
    sitesList.appendChild(item);
  });
}

function addSite(rawSite) {
  let site = rawSite.trim().toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0];

  if (!site) return;
  if (state.blockedSites.includes(site)) return;

  state.blockedSites.push(site);
  sendMsg({ type: 'UPDATE_BLOCKED_SITES', sites: state.blockedSites });
  renderSites();
  siteInput.value = '';
}

addSiteBtn.addEventListener('click', () => addSite(siteInput.value));
siteInput.addEventListener('keydown', e => { if (e.key === 'Enter') addSite(siteInput.value); });

document.querySelectorAll('.quick-btn').forEach(btn => {
  btn.addEventListener('click', () => addSite(btn.dataset.site));
});

// ─── Stats ───
async function renderStats() {
  const data = await chrome.storage.local.get([
    'totalSessionsCompleted', 'distractionCount', 'weeklyDistractions', 'blockedSites', 'timerState'
  ]);

  const sessions = data.totalSessionsCompleted || 0;
  const distractions = data.distractionCount || 0;
  const sitesCount = (data.blockedSites || []).length;
  const ts = data.timerState || {};
  const focusMinutes = sessions * (ts.workDuration || 25);

  document.getElementById('statSessions').textContent = sessions;
  document.getElementById('statDistractions').textContent = distractions;
  document.getElementById('statFocusTime').textContent = focusMinutes >= 60
    ? `${(focusMinutes / 60).toFixed(1)}h`
    : `${focusMinutes}m`;
  document.getElementById('statSitesBlocked').textContent = sitesCount;

  // Bar chart
  const weekly = data.weeklyDistractions || [];
  renderBarChart(weekly);

  // Score
  const score = sessions === 0 ? 0 : Math.max(0, 100 - Math.round((distractions / Math.max(sessions, 1)) * 10));
  document.getElementById('scoreBar').style.width = `${score}%`;
  document.getElementById('scoreVal').textContent = `${score}/100`;
}

function renderBarChart(weekly) {
  const chart = document.getElementById('barChart');
  chart.innerHTML = '';

  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const today = new Date();
  const maxCount = Math.max(...weekly.map(e => e.count), 1);

  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dateStr = d.toDateString();
    const entry = weekly.find(e => e.date === dateStr);
    const count = entry ? entry.count : 0;
    const height = Math.max((count / maxCount) * 48, 4);

    const group = document.createElement('div');
    group.className = 'bar-group';
    group.innerHTML = `
      <div class="bar" style="height:${height}px" title="${count} distractions"></div>
      <div class="bar-label">${days[d.getDay()]}</div>
    `;
    chart.appendChild(group);
  }
}

// ─── Message helpers ───
function sendMsg(msg) {
  chrome.runtime.sendMessage(msg).catch(() => {});
}

// ─── Live timer updates ───
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'TIMER_TICK') {
    state.timerState = msg.timerState;
    state.distractionCount = msg.distractionCount;
    renderTimer();
  }
});

// ─── Init ───
async function init() {
  const response = await new Promise(resolve => {
    chrome.runtime.sendMessage({ type: 'GET_STATE' }, resolve);
  });

  if (response) {
    state.timerState = response.timerState;
    state.distractionCount = response.distractionCount;
    state.sessionActive = response.sessionActive;
    state.blockedSites = response.blockedSites || [];
  }

  renderTimer();
  renderSites();
}

init();
