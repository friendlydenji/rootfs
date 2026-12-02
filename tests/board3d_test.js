const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const THREE = require('../web/three.min.js');

// Use real Three.js geometry, matrices and raycasting with only the GPU renderer and DOM replaced.
const frames = [];
const listeners = {};
const canvas = {
  clientWidth: 950, clientHeight: 870, style: {},
  addEventListener: (name, handler) => { listeners[name] = handler; }, setPointerCapture() {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 950, height: 870 })
};
let rendered;
const renderer = {
  shadowMap: {}, setPixelRatio() {}, setSize() {},
  render(scene, camera) { scene.updateMatrixWorld(true); rendered = { scene, camera }; }
};
const context = vm.createContext({
  THREE: { ...THREE, WebGLRenderer: function () { return renderer; },
    TextureLoader: function () { this.load = () => new THREE.Texture(); } },
  document: { createElement: () => ({ getContext: () => ({ beginPath() {}, roundRect() {}, fill() {}, stroke() {}, fillText() {} }) }) },
  requestAnimationFrame: callback => frames.push(callback), devicePixelRatio: 1
});
for (const file of ['board3d_models.js', 'board3d_terrain.js', 'board3d.js']) {
  vm.runInContext(fs.readFileSync(`web/${file}`, 'utf8'), context);
}
const { Board3D, Board3DTerrain } = context;
const plain = value => JSON.parse(JSON.stringify(value));

const crowded = {
  id: 0, suit: 'Rabbit', ruin: true, neighbors: [1, 2],
  pieces: {
    'Marquise de Cat': { warriors: 7, buildings: 3, tokens: 2 },
    'Eyrie Dynasties': { warriors: 2, buildings: 1, tokens: 0 },
    'Woodland Alliance': { warriors: 1, buildings: 1, tokens: 1 },
    Vagabond: { warriors: 1, buildings: 0, tokens: 0 }
  },
  catBuildings: { sawmill: 2, workshop: 0, recruiter: 1 }, wood: 6, keep: 1
};
const plan = Board3D.plan(crowded);
assert.equal(plan.find(item => item.kind === 'warrior').count, 7);
assert.equal(plan.find(item => item.kind === 'warrior').shown, 3);
assert.equal(plan.find(item => item.kind === 'sawmill').shown, 1);
assert.equal(plan.find(item => item.kind === 'workshop'), undefined);
assert.equal(plan.find(item => item.kind === 'wood').count, 6);
assert.equal(plan.find(item => item.kind === 'base').suit, 'rabbit');
assert.equal(plan.find(item => item.kind === 'pawn').faction, 'Vagabond');
for (const kind of ['keep', 'roost', 'sympathy', 'ruin']) assert.ok(plan.some(item => item.kind === kind));
assert.equal(plan.length, new Set(plan.map(item => `${item.x},${item.z}`)).size);
assert.equal(Board3D.plan({ ...crowded, ruin: false }).some(item => item.kind === 'ruin'), false);
assert.equal(Board3D.plan({ pieces: {} }).length, 0);

assert.equal(Board3D.styleFor({ selected: true, legal: true })[0], 0xf1d467);
assert.equal(Board3D.styleFor({ legal: true })[2], 0x318649);
assert.equal(Board3D.styleFor({ origin: true })[0], 0xc95336);
assert.equal(Board3D.styleFor({ available: true })[1], 0);
assert.deepEqual(plain(Board3DTerrain.connections([
  { id: 0, neighbors: [1, 1, 0, 99] }, { id: 1, neighbors: [0, 2] }, { id: 2 }
])), [[0, 1], [1, 2]]);

const positions = [[120, 200], [450, 180], [750, 700]];
const clicks = [];
let lost = false;
assert.equal(Board3D.init(canvas, { positions, mapUrl: '/assets/map_autumn.webp',
  onClearing: id => clicks.push(['clearing', id]), onForest: index => clicks.push(['forest', index]),
  onContextLost: () => { lost = true; Board3D.setActive(false); }
}), true);
const model = {
  clearings: [crowded, { id: 1, suit: 'Fox', neighbors: [0] }, { id: 2, suit: 'Mouse', neighbors: [0] }],
  forests: [{ id: 12, x: 475, y: 435, ruleIndex: 5, pawn: true }]
};
Board3D.update(model);
Board3D.setActive(true);
Board3D.setTheme('winter');
assert.equal(frames.length, 1, 'Render requests coalesce into a single frame');
frames.shift()();
assert.equal(frames.length, 0, 'A stationary board does not run a continuous render loop');

function instances() {
  const result = [];
  rendered.scene.traverseVisible(object => { if (object.isInstancedMesh) result.push(object); });
  return result;
}
const allWinterMeshes = instances();
const winterPlate = allWinterMeshes.find(mesh => mesh.receiveShadow);
const minifigures = allWinterMeshes.filter(mesh => mesh.castShadow);
assert.ok(winterPlate?.count > 10, 'Winter contains batched terrain geometry');
assert.ok(minifigures.length > 2, 'The tabletop includes multiple actual miniature geometries');
Board3D.update({ ...model, clearings: [{ ...crowded, legal: true }, ...model.clearings.slice(1)] });
frames.shift()();
assert.deepEqual(instances(), allWinterMeshes, 'Highlight-only updates keep both terrain and miniatures');

function point(x, z, y) {
  const ndc = new THREE.Vector3((x - 475) / 100, y, (z - 435) / 100).project(rendered.camera);
  return { clientX: (ndc.x + 1) * canvas.clientWidth / 2, clientY: (1 - ndc.y) * canvas.clientHeight / 2, pointerId: 1 };
}
function click(at) {
  listeners.pointerdown(at);
  listeners.pointerup({ ...at, type: 'pointerup' });
}
const clearingPoint = point(...positions[0], Board3DTerrain.GROUND + .007);
const forestPoint = point(475, 435, Board3DTerrain.GROUND + .014);
click(clearingPoint);
click(forestPoint);
assert.deepEqual(clicks, [['clearing', 0], ['forest', 5]]);
const secondFinger = { ...clearingPoint, pointerId: 2, clientX: clearingPoint.clientX + 30 };
listeners.pointerdown(clearingPoint);
listeners.pointerdown(secondFinger);
listeners.pointerup({ ...secondFinger, type: 'pointerup' });
listeners.pointerup({ ...clearingPoint, type: 'pointerup' });
assert.equal(clicks.length, 2, 'Releasing a pinch never activates a map action');
listeners.pointerdown(clearingPoint);
listeners.pointermove({ ...clearingPoint, clientX: clearingPoint.clientX + 35 });
listeners.pointermove(clearingPoint);
listeners.pointerup({ ...clearingPoint, type: 'pointerup' });
assert.equal(clicks.length, 2, 'Dragging back to the starting pixel still counts as a drag');

let disposed = false;
minifigures[0].addEventListener('dispose', () => { disposed = true; });
Board3D.update({ ...model, clearings: [{ ...crowded, ruin: false }, ...model.clearings.slice(1)],
  forests: [{ ...model.forests[0], pawn: false, ruleIndex: null }] });
frames.shift()();
assert.ok(disposed, 'Replacing miniatures releases their instance buffers');
assert.ok(instances().includes(winterPlate), 'Piece changes keep the existing winter terrain');
click(forestPoint);
assert.equal(clicks.length, 2, 'An unavailable forest cannot dispatch a rule action');
Board3D.setTheme('autumn');
frames.shift()();
assert.ok(!instances().includes(winterPlate), 'Changing season switches the visible terrain');
const autumnTerrain = [];
rendered.scene.traverseVisible(node => {
  if (node.userData.ownsResources) autumnTerrain.push(node);
});
assert.equal(autumnTerrain.length, 2, 'Autumn has separate terrain and river surfaces');
const heights = autumnTerrain[0].geometry.getAttribute('position');
const elevations = Array.from({ length: heights.count }, (_, i) => heights.getY(i));
assert.ok(Math.max(...elevations) - Math.min(...elevations) > .16, 'Autumn terrain has actual elevation');
assert.ok(instances().some(mesh => mesh.receiveShadow && mesh.count > 100), 'Autumn contains scenery instances');
click(clearingPoint);
assert.deepEqual(clicks.at(-1), ['clearing', 0], 'Autumn uses the server clearing target');
const loss = new Event("webglcontextlost", { cancelable: true });
listeners.webglcontextlost(loss);
assert.ok(loss.defaultPrevented, "The browser must be allowed to restore the context");
assert.ok(lost && !Board3D.available());
listeners.webglcontextrestored();
assert.ok(Board3D.available());
console.log('All 3D board tests passed.');
