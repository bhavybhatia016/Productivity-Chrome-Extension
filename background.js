let timerState = {
  isRunning: false,
  mode: 'work', // 'work' | 'break'
  timeLeft: 25 * 60,
  workDuration: 25,
  breakDuration: 5,
  sessionsCompleted: 0,
  startTime: null
};

let distractionCount = 0;
let blockedSites = [];
let sessionActive = false;
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    blockedSites: [],
    timerState: timerState,
    distractionCount: 0,
    totalSessionsCompleted: 0,
    weeklyDistractions: [],
    sessionActive: false
  });
});

// Load state from storage
async function loadState() {
  const data = await chrome.storage.local.get([
    'blockedSites', 'timerState', 'distractionCount', 'sessionActive'
  ]);
  blockedSites = data.blockedSites || [];
  distractionCount = data.distractionCount || 0;
  sessionActive = data.sessionActive || false;
  if (data.timerState) {
    timerState = { ...timerState, ...data.timerState };
  }
}

loadState();

// Save timer state
function saveTimerState() {
  chrome.storage.local.set({ timerState, distractionCount, sessionActive });
}

// Check if URL is blocked
function isBlocked(url) {
  if (!sessionActive || !url) return false;
  try {
    const hostname = new URL(url).hostname.replace('www.', '');
    return blockedSites.some(site => {
      const cleanSite = site.replace('www.', '').replace(/^https?:\/\//, '').split('/')[0];
      return hostname === cleanSite || hostname.endsWith('.' + cleanSite);
    });
  } catch {
    return false;
  }
}

// Handle tab updates
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.url && isBlocked(changeInfo.url)) {
    distractionCount++;
    saveTimerState();

    // Track in weekly data
    const data = await chrome.storage.local.get('weeklyDistractions');
    const weekly = data.weeklyDistractions || [];
    const today = new Date().toDateString();
    const todayEntry = weekly.find(e => e.date === today);
    if (todayEntry) {
      todayEntry.count++;
    } else {
      weekly.push({ date: today, count: 1 });
      if (weekly.length > 7) weekly.shift();
    }
    chrome.storage.local.set({ weeklyDistractions: weekly, distractionCount });

    // Redirect to blocked page
    chrome.tabs.update(tabId, {
      url: chrome.runtime.getURL('blocked.html') + '?site=' + encodeURIComponent(tab.url)
    });
  }
});

// Alarm for timer tick
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'pomodoroTick') {
    if (!timerState.isRunning) return;

    timerState.timeLeft--;

    if (timerState.timeLeft <= 0) {
      if (timerState.mode === 'work') {
        timerState.sessionsCompleted++;
        timerState.mode = 'break';
        timerState.timeLeft = timerState.breakDuration * 60;

        chrome.storage.local.get('totalSessionsCompleted', (data) => {
          chrome.storage.local.set({
            totalSessionsCompleted: (data.totalSessionsCompleted || 0) + 1
          });
        });

        chrome.notifications.create({
          type: 'basic',
          iconUrl: 'icons/icon48.png',
          title: '🎉 Session Complete!',
          message: `Great work! Take a ${timerState.breakDuration}-minute break.`
        });
      } else {
        timerState.mode = 'work';
        timerState.timeLeft = timerState.workDuration * 60;

        chrome.notifications.create({
          type: 'basic',
          iconUrl: 'icons/icon48.png',
          title: '⚡ Break Over!',
          message: 'Time to focus! Start your next session.'
        });
      }
    }

    saveTimerState();

    // Broadcast to popup if open
    chrome.runtime.sendMessage({
      type: 'TIMER_TICK',
      timerState,
      distractionCount
    }).catch(() => {});
  }
});

// Message handler
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'GET_STATE':
      sendResponse({ timerState, distractionCount, sessionActive, blockedSites });
      break;

    case 'START_TIMER':
      timerState.isRunning = true;
      timerState.mode = 'work';
      timerState.timeLeft = timerState.workDuration * 60;
      sessionActive = true;
      distractionCount = 0;
      chrome.alarms.create('pomodoroTick', { periodInMinutes: 1 / 60 });
      saveTimerState();
      sendResponse({ success: true });
      break;

    case 'PAUSE_TIMER':
      timerState.isRunning = false;
      chrome.alarms.clear('pomodoroTick');
      saveTimerState();
      sendResponse({ success: true });
      break;

    case 'RESUME_TIMER':
      timerState.isRunning = true;
      chrome.alarms.create('pomodoroTick', { periodInMinutes: 1 / 60 });
      saveTimerState();
      sendResponse({ success: true });
      break;

    case 'RESET_TIMER':
      timerState.isRunning = false;
      timerState.mode = 'work';
      timerState.timeLeft = timerState.workDuration * 60;
      sessionActive = false;
      distractionCount = 0;
      chrome.alarms.clear('pomodoroTick');
      saveTimerState();
      sendResponse({ success: true });
      break;

    case 'UPDATE_SETTINGS':
      timerState.workDuration = message.workDuration || timerState.workDuration;
      timerState.breakDuration = message.breakDuration || timerState.breakDuration;
      if (!timerState.isRunning) {
        timerState.timeLeft = timerState.workDuration * 60;
      }
      saveTimerState();
      sendResponse({ success: true });
      break;

    case 'UPDATE_BLOCKED_SITES':
      blockedSites = message.sites;
      chrome.storage.local.set({ blockedSites });
      sendResponse({ success: true });
      break;

    case 'TOGGLE_SESSION':
      sessionActive = message.active;
      saveTimerState();
      sendResponse({ success: true });
      break;
  }
  return true;
});
