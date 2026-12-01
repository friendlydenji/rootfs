const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Universal stand-in for three.js: any constructor/method/property works, so the module's own logic runs without WebGL.
function stub() {
  const fn = function () {};
  const proxy = new Proxy(fn, {
    construct: () => stub(), apply: () => stub(),
    get: (target, key) => (key === Symbol.toPrimitive ? () => 0 : key in target && key !== 'name' ? target[key] : stub()),
    set: (target, key, value) => { target[key] = value; return true; }
  });
  return proxy;
}
const listeners = {};
const canvas = {
  clientWidth: 950, clientHeight: 870, style: {},
  addEventListener: (name, handler) => { listeners[name] = handler; }, setPointerCapture() {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 950, height: 870 })
};
const context = vm.createContext({
  THREE: new Proxy({}, { get: () => stub() }), document: { createElement: () => ({ getContext: () => stub(), width: 0, height: 0 }) },
  requestAnimationFrame() {}, devicePixelRatio: 1
});
vm.runInContext(fs.readFileSync('web/board3d.js', 'utf8'), context);
const { Board3D } = context;

// Layout: counts become capped piece groups at the same slots as the flat board.
const cats = { warriors: 7, buildings: 0, tokens: 0 };
const plan = Board3D.plan({
  pieces: { 'Marquise de Cat': cats, 'Eyrie Dynasties': { warriors: 2, buildings: 1, tokens: 0 } },
  catBuildings: { sawmill: 2, workshop: 0, recruiter: 1 }, wood: 6, keep: 1
});
const find = (faction, kind, variant) => plan.find(item => item.faction === faction && item.kind === kind && item.variant === variant);
assert.equal(find('Marquise de Cat', 'warrior').count, 7);
assert.equal(find('Marquise de Cat', 'warrior').shown, 5, 'Large stacks show at most five meeples and a count label');
assert.equal(find('Marquise de Cat', 'building', 'sawmill').shown, 2);
assert.equal(find('Marquise de Cat', 'building', 'workshop'), undefined, 'Empty building types are not drawn');
assert.equal(find('Marquise de Cat', 'wood').shown, 4);
assert.equal(find('Marquise de Cat', 'keep').count, 1);
assert.equal(find('Eyrie Dynasties', 'building').count, 1);
assert.equal(find('Woodland Alliance', 'warrior'), undefined, 'Factions with no pieces draw nothing');
assert.equal(Board3D.plan({ pieces: {} }).length, 0);

// Highlights mirror the SVG states and their priority.
assert.equal(Board3D.styleFor({ selected: true, legal: true })[0], 0xf1d467, 'Selected wins over legal');
assert.equal(Board3D.styleFor({ legal: true })[0], 0x7eca7f);
assert.equal(Board3D.styleFor({ origin: true })[0], 0xc95336);
assert.equal(Board3D.styleFor({ available: true })[1], 0, 'Available clearings are outlined, not filled');
assert.equal(Board3D.styleFor({})[1], 0.3, 'Unavailable clearings are dimmed');

// Smoke run: init, update with a full model, activate, and a click that is a drag (must not select).
const positions = Array.from({ length: 12 }, (_, i) => [80 + i * 60, 100 + i * 50]);
const clicks = [];
assert.equal(Board3D.init(canvas, { positions, mapUrl: '/assets/map_autumn.webp', onClearing: id => clicks.push(['clearing', id]), onForest: index => clicks.push(['forest', index]) }), true);
Board3D.update({
  clearings: positions.map((_, id) => ({ id, suit: 'Fox', pieces: { 'Marquise de Cat': { warriors: id, buildings: 0, tokens: 0 } }, catBuildings: { sawmill: 1 }, wood: 1, keep: 0, selected: id === 1, legal: id === 2, available: true })),
  forests: [{ id: 12, x: 400, y: 400, ruleIndex: 5, pawn: true }, { id: 13, x: 500, y: 500, ruleIndex: null, pawn: false }]
});
Board3D.setActive(true);
Board3D.setActive(false);
assert.equal(typeof listeners.pointerdown, 'function');
listeners.pointerdown({ pointerId: 1, clientX: 100, clientY: 100 });
listeners.pointerup({ type: 'pointerup', pointerId: 1, clientX: 300, clientY: 300 });
assert.deepEqual(clicks, [], 'Dragging to rotate must not click a clearing');
console.log('All 3D board tests passed.');
