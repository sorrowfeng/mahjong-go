import { practice } from '../js/practice.js';
import { palettes } from '../js/kit.js';
import { useMemoryStorage } from './memoryStorage.js';

let root;
let sound;
const nativeRect = HTMLElement.prototype.getBoundingClientRect;
let storage;

beforeEach(() => {
  storage = useMemoryStorage();
  jest.useFakeTimers();
  sound = jest.fn();
  document.body.innerHTML = '';
  root = document.createElement('div');
  document.body.appendChild(root);
  // jsdom 没有布局引擎：练习底板按自身的逻辑尺寸返回矩形。
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.classList && this.classList.contains('practice-tray')) {
      const w = parseFloat(this.style.width) || 1;
      const h = parseFloat(this.style.height) || 1;
      return { x: 0, y: 0, left: 0, top: 0, width: w, height: h, right: w, bottom: h, toJSON() { return this; } };
    }
    return { x: 0, y: 0, left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, toJSON() { return this; } };
  };
});
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = nativeRect;
  jest.restoreAllMocks();
  jest.useRealTimers();
  document.body.innerHTML = '';
});

function pane() { return root.querySelector('.practice-panel'); }
function buttons() { return [...pane().querySelectorAll('.hit')]; }
function labelOf(el) { return el.querySelector('.label').textContent; }
function tray() { return root.querySelector('.practice-tray'); }
function tiles(label) {
  return [...tray().querySelectorAll('.tile')].filter(el => el.querySelector('.tile-face')?.getAttribute('alt') === label);
}
function pointOf(el) {
  const x = Number(el.style.left.match(/calc\(50% \+ (-?[\d.]+)px\)/)[1]);
  const y = Number(el.style.top.match(/calc\(50% - (-?[\d.]+)px\)/)[1]);
  const t = tray();
  return { x: parseFloat(t.style.width) / 2 + x, y: parseFloat(t.style.height) / 2 - y };
}
function send(el, type, point) {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(ev, { pointerId: 1, clientX: point.x, clientY: point.y });
  el.dispatchEvent(ev);
}
function pressAt(el, point = pointOf(el)) { send(tray(), 'pointerdown', point); }
function moveTo(point) { send(tray(), 'pointermove', point); }
function releaseAt(point) { send(tray(), 'pointerup', point); }
function cancelAt(point) { send(tray(), 'pointercancel', point); }
function dxOf(el) { return parseFloat(el.style.width) / 0.91; }
function dragBy(el, steps, type = 'release', startPoint) {
  const p = startPoint || pointOf(el);
  const dx = dxOf(el);
  pressAt(el, p);
  moveTo({ x: p.x + dx * steps, y: p.y });
  if (type === 'release') releaseAt({ x: p.x + dx * steps, y: p.y });
  else cancelAt({ x: p.x + dx * steps, y: p.y });
}

test.each([true, false])('三节可以分别切换或重练，演示不算完成，练习不动存档。横屏=%s', desktop => {
  const writes = jest.spyOn(storage, 'setItem');
  const deletes = jest.spyOn(storage, 'removeItem');
  practice(root, palettes.default, desktop, sound);

  // 第 1 节：先看演示（不算完成），再实际点一下红中。
  buttons()[3].click();
  jest.advanceTimersByTime(3000);
  expect(labelOf(buttons()[0])).toBe('1  点击配对');
  expect(root.textContent).toContain('轮到你了 · 点击任意一张红中');
  let zhong = tiles('中')[0];
  dragBy(zhong, 1);
  expect(sound).toHaveBeenCalledWith('miss');
  expect(labelOf(buttons()[0])).not.toContain('★');
  sound.mockClear();
  zhong = tiles('中')[0];
  const p = pointOf(zhong);
  pressAt(zhong, p);
  releaseAt(p);
  jest.advanceTimersByTime(3000);
  expect(labelOf(buttons()[0])).toContain('★');
  expect(labelOf(buttons()[3])).toBe('再练本节');

  // 第 3 节：一筒右移 1 格触发两段连锁，完成本节。
  buttons()[2].click();
  let yi = tiles('一筒')[0];
  sound.mockClear();
  dragBy(yi, 1);
  jest.advanceTimersByTime(3000);
  expect(sound).toHaveBeenCalledWith('match0');
  expect(sound).toHaveBeenCalledWith('match1');
  expect(labelOf(buttons()[2])).toContain('★');

  // 点「下一节」跳到尚未完成的第 2 节。
  buttons()[4].click();
  expect(labelOf(buttons()[1])).toBe('2  整组移动');
  sound.mockClear();

  // 第 2 节：只拖 1 格不成功；中途取消后再拖满 2 格。
  let san = tiles('三万')[1];
  dragBy(san, 1);
  expect(sound).toHaveBeenCalledWith('miss');
  expect(labelOf(buttons()[1])).not.toContain('★');
  sound.mockClear();
  san = tiles('三万')[1];
  const start = pointOf(san);
  dragBy(san, 2, 'cancel', start);
  expect(root.textContent).not.toContain('一次移动，同时消除两对');
  san = tiles('三万')[1];
  pressAt(san, start);
  moveTo({ x: start.x + dxOf(san) * 2, y: start.y });
  releaseAt({ x: start.x + dxOf(san) * 2, y: start.y });
  jest.advanceTimersByTime(3000);
  expect(buttons().slice(0, 3).every(tab => labelOf(tab).startsWith('★'))).toBe(true);
  expect(tray().textContent).toContain('全部练习完成');
  expect(tray().textContent).toContain('一次移动，同时消除两对');

  // 完成后「看演示」按钮变为「再练本节」，点击只重置当前节。
  expect(labelOf(buttons()[3])).toBe('再练本节');
  buttons()[3].click();
  expect(labelOf(buttons()[3])).toBe('看演示');
  expect(writes).not.toHaveBeenCalled();
  expect(deletes).not.toHaveBeenCalled();
});
