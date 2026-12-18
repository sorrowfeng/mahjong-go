// 正计时与倒计时共用一个时钟。只累计前台且未被弹窗暂停的时间。
let clock = null;
let stoppedSeconds = 0;

function formatTime(secs) {
  const h = Math.floor(secs / 3600).toString().padStart(2, '0');
  const m = Math.floor((secs % 3600) / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function renderTimer(secs) {
  const el = document.getElementById('game-timer');
  if (el) el.textContent = formatTime(secs);
}

function elapsedMs(now) {
  if (!clock) return stoppedSeconds * 1000;
  const running = clock.since === null ? 0 : Math.max(0, now - clock.since);
  return Math.min(clock.budgetMs, clock.accumulated + running);
}

function getElapsedSeconds(now = Date.now()) {
  return Math.floor(elapsedMs(now) / 1000);
}

function getRemainingSeconds() {
  if (!clock || clock.budgetMs === Infinity) return 0;
  return clock.budgetMs / 1000 - getElapsedSeconds();
}

function stopTimer() {
  if (clock) {
    clearTimeout(clock.timeout);
    stoppedSeconds = getElapsedSeconds();
    clock = null;
  }
  return stoppedSeconds;
}

function stopCountdown() {
  const remaining = getRemainingSeconds();
  if (clock && clock.budgetMs !== Infinity) stopTimer();
  return remaining;
}

function resetTimer() {
  stopTimer();
  stoppedSeconds = 0;
  renderTimer(0);
}

// 根据实际经过的时间更新显示，避免后台节流、主线程繁忙或多次暂停造成累积误差。
function tick() {
  const ms = elapsedMs(Date.now());
  const timed = clock.budgetMs !== Infinity;
  const elapsed = Math.floor(ms / 1000);
  renderTimer(timed ? clock.budgetMs / 1000 - elapsed : elapsed);
  if (ms >= clock.budgetMs) {
    // 先脱离旧时钟，再调用结算。回调可以再次 stopCountdown 或直接开启新局。
    const finish = clock.onTimeout;
    stopTimer();
    if (finish) finish();
  } else if (clock.since !== null) {
    clock.timeout = setTimeout(tick, 1000 - ms % 1000);
  }
}

function syncPause() {
  if (!clock) return;
  const paused = clock.manualPause || document.hidden;
  if (paused === (clock.since === null)) return;
  if (paused) {
    clearTimeout(clock.timeout);
    clock.accumulated = elapsedMs(Date.now());
    clock.since = null;
  } else {
    clock.since = Date.now();
  }
  tick();
}

function pauseTimer() {
  if (!clock) return;
  clock.manualPause = true;
  syncPause();
}

function resumeTimer() {
  if (!clock) return;
  clock.manualPause = false;
  syncPause();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', syncPause);
}

function start(elapsed, budgetMs, onTimeout) {
  stopTimer();
  clock = {
    since: document.hidden ? null : Date.now(),
    accumulated: elapsed * 1000,
    manualPause: false,
    timeout: null,
    budgetMs,
    onTimeout,
  };
  tick();
}

function startTimer() {
  startTimerFromElapsed(0);
}

function startTimerFromElapsed(elapsed) {
  const secs = Number.isFinite(elapsed) ? Math.max(0, Math.floor(elapsed)) : 0;
  start(secs, Infinity, null);
}

function startCountdown(budget, onTimeout) {
  // 已耗尽的限时存档应立即结算，不能按默认 60 秒重开。
  const secs = Number.isFinite(budget) ? Math.max(0, Math.floor(budget)) : 60;
  start(0, secs * 1000, typeof onTimeout === 'function' ? onTimeout : null);
}

export {
  formatTime, getElapsedSeconds, startTimer, startTimerFromElapsed, stopTimer,
  resetTimer, pauseTimer, resumeTimer,
  startCountdown, getRemainingSeconds, stopCountdown,
};
