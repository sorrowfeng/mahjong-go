import {
  formatTime, getElapsedSeconds, startTimer, startTimerFromElapsed, stopTimer,
  resetTimer, pauseTimer, resumeTimer, startCountdown, getRemainingSeconds, stopCountdown,
} from '../js/timer.js';

const display = () => document.getElementById('game-timer').textContent;
const advance = ms => jest.advanceTimersByTime(ms);

function hidden(value) {
  Object.defineProperty(document, 'hidden', { configurable: true, value });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  jest.useFakeTimers({ now: 0 });
  document.body.innerHTML = '<span id="game-timer"></span>';
  hidden(false);
  resetTimer();
});

afterEach(() => {
  resetTimer();
  delete document.hidden;
  jest.useRealTimers();
});

test('从存档恢复正计时，暂停时读取的用时与显示一致，恢复保留不足一秒的进度', () => {
  expect(formatTime(3661)).toBe('01:01:01');
  startTimerFromElapsed(59);
  advance(1350);
  pauseTimer();
  advance(6000);
  pauseTimer();
  expect(display()).toBe('00:01:00');
  expect(getElapsedSeconds()).toBe(60);
  resumeTimer();
  resumeTimer();
  advance(650);
  expect(display()).toBe('00:01:01');
  expect(stopTimer()).toBe(61);
  advance(5000);
  expect(getElapsedSeconds()).toBe(61);
  expect(jest.getTimerCount()).toBe(0);
});

test('倒计时归零仅结算一次，回调内停止计时或开始新局不会干扰新时钟', () => {
  const finish = jest.fn(() => {
    expect(display()).toBe('00:00:00');
    expect(stopCountdown()).toBe(0);
    startTimer();
  });
  startCountdown(2, finish);
  expect(display()).toBe('00:00:02');
  advance(1999);
  expect(finish).not.toHaveBeenCalled();
  expect(getRemainingSeconds()).toBe(1);
  advance(1);
  expect(finish).toHaveBeenCalledTimes(1);
  advance(3000);
  expect(display()).toBe('00:00:03');
  expect(finish).toHaveBeenCalledTimes(1);
});

test('倒计时在多次暂停后仍按实际用时归零', () => {
  const finish = jest.fn();
  startCountdown(3, finish);
  advance(1250);
  pauseTimer();
  advance(9000);
  expect(getElapsedSeconds()).toBe(1);
  expect(getRemainingSeconds()).toBe(2);
  resumeTimer();
  advance(500);
  pauseTimer();
  advance(11000);
  resumeTimer();
  advance(1249);
  expect(display()).toBe('00:00:01');
  expect(finish).not.toHaveBeenCalled();
  advance(1);
  expect(finish).toHaveBeenCalledTimes(1);
  expect(getElapsedSeconds()).toBe(3);
  expect(jest.getTimerCount()).toBe(0);
});

test('页面重新可见不解除手动暂停', () => {
  startTimer();
  advance(550);
  pauseTimer();
  hidden(true);
  advance(3000);
  hidden(false);
  advance(3000);
  expect(getElapsedSeconds()).toBe(0);
  resumeTimer();
  advance(450);
  expect(display()).toBe('00:00:01');
});

test('在后台手动解除暂停仍需等待页面可见，后台新开的局也不会偷跑', () => {
  const finish = jest.fn();
  hidden(true);
  startCountdown(2, finish);
  advance(4000);
  expect(getRemainingSeconds()).toBe(2);
  hidden(false);
  advance(500);
  hidden(true);
  pauseTimer();
  advance(5000);
  resumeTimer();
  advance(3000);
  expect(getRemainingSeconds()).toBe(2);
  hidden(false);
  advance(1499);
  expect(finish).not.toHaveBeenCalled();
  advance(1);
  expect(finish).toHaveBeenCalledTimes(1);
});

test('切换模式、停止和重置会丢弃旧倒计时及其回调', () => {
  const finish = jest.fn();
  startCountdown(3, finish);
  advance(1000);
  pauseTimer();
  startTimer();
  resumeTimer();
  expect(getRemainingSeconds()).toBe(0);
  advance(4500);
  expect(getElapsedSeconds()).toBe(4);
  startCountdown(3, finish);
  advance(1600);
  pauseTimer();
  expect(stopCountdown()).toBe(2);
  resumeTimer();
  advance(4000);
  startCountdown(1, finish);
  resetTimer();
  advance(4000);
  expect(getElapsedSeconds()).toBe(0);
  expect(display()).toBe('00:00:00');
  expect(finish).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
});

test('已耗尽的限时存档不会额外获得 60 秒', () => {
  const finish = jest.fn();
  startCountdown(0, finish);
  expect(finish).toHaveBeenCalledTimes(1);
  expect(display()).toBe('00:00:00');
  expect(getRemainingSeconds()).toBe(0);
  expect(jest.getTimerCount()).toBe(0);
});
