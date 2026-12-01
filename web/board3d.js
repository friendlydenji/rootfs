// Browser-only renderer. The app provides authoritative pieces, routes and action highlights.
(function (global) {
  "use strict";

  const { WIDTH, HEIGHT, GROUND } = global.Board3DTerrain;
  const { COLORS, SUITS } = global.Board3DModels;
  const factions = Object.keys(COLORS);
  const MAX_WARRIORS = 3;

  function plan(clearing) {
    const troops = [], markers = [];
    const marker = (kind, count, faction, suit) => {
      if (count > 0) markers.push({ kind, count, faction, suit, shown: 1 });
    };
    for (const [index, faction] of factions.entries()) {
      const counts = clearing.pieces?.[faction];
      if (!counts) continue;
      if (counts.warriors > 0) {
        troops.push({ faction, kind: faction === "Vagabond" ? "pawn" : "warrior", count: counts.warriors,
          shown: Math.min(counts.warriors, MAX_WARRIORS), x: index % 2 ? .318 : -.318,
          z: index < 2 ? -.33 : -.03 });
      }
      if (faction === "Marquise de Cat") {
        for (const type of ["sawmill", "workshop", "recruiter"]) marker(type, clearing.catBuildings?.[type], faction);
        marker("wood", clearing.wood, faction);
        marker("keep", clearing.keep, faction);
      } else if (faction === "Eyrie Dynasties") {
        marker("roost", counts.buildings, faction);
      } else if (faction === "Woodland Alliance") {
        marker("base", counts.buildings, faction, clearing.suit?.toLowerCase());
        marker("sympathy", counts.tokens, faction);
      }
    }
    marker("ruin", Number(clearing.ruin));
    markers.forEach((item, index) => {
      const rowStart = Math.floor(index / 5) * 5;
      const rowCount = Math.min(5, markers.length - rowStart);
      item.x = (index - rowStart - (rowCount - 1) / 2) * .269;
      item.z = .265 + (rowStart ? .243 : 0);
    });
    return [...troops, ...markers];
  }

  function styleFor(flags) {
    if (flags.selected) return [0xf1d467, .32, 0xf1d467, 1];
    if (flags.origin) return [0xc95336, .28, 0xff9b7f, 1];
    if (flags.legal) return [0x6ab473, .20, 0x318649, 1];
    if (flags.available) return [0xffffff, 0, 0xffffff, .90];
    return [0x14252a, .12, 0x41595c, .36];
  }

  let T, kit, canvas, handlers, renderer, scene, camera, ray, pointer, positions, autumn, winter;
  let clearingGroup, forestGroup, piecesGroup, hitTargets = [];
  let model = { clearings: [], forests: [] }, theme = "autumn";
  let clearings = new Map(), forests = new Map();
  let layoutKey, pieceKey, winterKey;
  let active = false, lost = false, queued = false;
  let azimuth = 0, tilt = .69, zoom = 1;
  const labels = new Map(), geo = {};
  // Move two forest markers off neighboring clearing labels on the tilted board.
  const forestOffsets = { 14: [-12, -62], 16: [28, -32] };
  const world = (x, y) => [(x - WIDTH * 50) / 100, (y - HEIGHT * 50) / 100];

  function label(text, color) {
    const key = `${color}:${text}`;
    if (!labels.has(key)) {
      const c = global.document.createElement("canvas");
      c.width = 128; c.height = 64;
      const g = c.getContext("2d");
      g.fillStyle = "#f9f2df";
      g.strokeStyle = "#223438";
      g.lineWidth = 4;
      g.beginPath();
      g.roundRect(14, 7, 100, 50, 17);
      g.fill();
      g.stroke();
      g.font = "bold 35px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = color;
      g.fillText(text, 64, 33);
      labels.set(key, new T.SpriteMaterial({ map: new T.CanvasTexture(c), depthWrite: false }));
    }
    return labels.get(key);
  }

  function addLabel(group, text, x, y, z, size, color = "#223438") {
    const sprite = new T.Sprite(label(text, color));
    sprite.scale.set(size, size / 2, 1);
    sprite.position.set(x, y, z);
    sprite.renderOrder = 10;
    group.add(sprite);
  }

  function atGround(geometry, material, x, y, z) {
    const mesh = new T.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    return mesh;
  }

  function rebuildLayout(forestPoints) {
    for (const { fill, ring } of clearings.values()) {
      fill.material.dispose();
      ring.material.dispose();
    }
    for (const disc of forests.values()) disc.material.dispose();
    clearings = new Map();
    forests = new Map();
    clearingGroup.clear();
    forestGroup.clear();
    hitTargets = [];

    for (const clearing of model.clearings) {
      const [x, z] = positions[clearing.id];
      const fill = atGround(geo.clearing, new T.MeshBasicMaterial({ transparent: true, depthWrite: false }), x, GROUND + .007, z);
      const ring = atGround(geo.ring, new T.MeshBasicMaterial({ transparent: true, depthWrite: false }), x, GROUND + .010, z);
      fill.userData.clearing = clearing.id;
      clearings.set(clearing.id, { fill, ring });
      clearingGroup.add(fill, ring);
      hitTargets.push(fill);
    }
    for (const forest of forestPoints) {
      const disc = atGround(geo.forest, new T.MeshBasicMaterial({ transparent: true, depthWrite: false }), forest.x, GROUND + .014, forest.z);
      forests.set(forest.id, disc);
      forestGroup.add(disc);
    }
  }

  function rebuildPieces(plans, forestPoints) {
    global.Board3DModels.clear(piecesGroup);
    const batch = kit.batch(piecesGroup, { castShadow: true });
    for (const [clearing, items] of plans) {
      const [cx, cz] = positions[clearing.id];
      const suit = clearing.suit?.toLowerCase();
      const color = `#${(SUITS[suit] || 0x385357).toString(16)}`;
      addLabel(piecesGroup, `${clearing.id + 1}${suit?.[0]?.toUpperCase() || ""}`, cx, GROUND + .092, cz - .568, .385, color);
      for (const item of items) {
        const x = cx + item.x, z = cz + item.z;
        const troop = item.kind === "warrior" || item.kind === "pawn";
        for (let index = 0; index < item.shown; index++) {
          const offset = (index - (item.shown - 1) / 2) * .156;
          batch.model(item, x + offset, GROUND + .011, z + (index === 1 && item.shown === 3 ? -.064 : 0), troop ? .95 : .91);
        }
        if (item.count > 1) {
          addLabel(piecesGroup, `×${item.count}`, x, GROUND + (troop ? .345 : .26), z, .34,
            `#${COLORS[item.faction].toString(16).padStart(6, "0")}`);
        }
      }
    }
    for (const forest of forestPoints) {
      if (forest.pawn) batch.model({ kind: "pawn", faction: "Vagabond" }, forest.x, GROUND + .017, forest.z, 1.12);
      addLabel(piecesGroup, `F${forest.id - 11}`, forest.x, GROUND + .065, forest.z + .25, .35);
    }
    batch.finish();
    renderer.shadowMap.needsUpdate = true;
  }

  function refresh() {
    const forestPoints = model.forests.map(forest => {
      const [dx, dy] = forestOffsets[forest.id] || [0, 0];
      const [x, z] = world(forest.x + dx, forest.y + dy);
      return { ...forest, x, z };
    });
    const nextLayout = JSON.stringify([
      model.clearings.map(c => c.id), forestPoints.map(f => [f.id, f.x, f.z])
    ]);
    if (nextLayout !== layoutKey) {
      rebuildLayout(forestPoints);
      layoutKey = nextLayout;
    }
    for (const clearing of model.clearings) {
      const { fill, ring } = clearings.get(clearing.id);
      const [fillColor, fillOpacity, ringColor, ringOpacity] = styleFor(clearing);
      fill.material.color.setHex(fillColor);
      fill.material.opacity = fillOpacity;
      ring.material.color.setHex(ringColor);
      ring.material.opacity = ringOpacity;
    }
    hitTargets = [...clearings.values()].map(({ fill }) => fill);
    for (const forest of forestPoints) {
      const disc = forests.get(forest.id);
      const actionable = forest.ruleIndex != null;
      disc.material.color.setHex(actionable ? 0x63bd73 : 0x456768);
      disc.material.opacity = actionable ? .82 : .50;
      disc.userData.ruleIndex = forest.ruleIndex;
      if (actionable) hitTargets.push(disc);
    }
    const plans = model.clearings.map(clearing => [clearing, plan(clearing)]);
    const nextPieces = JSON.stringify([nextLayout, plans.map(([c, items]) => [c.suit, items]), forestPoints.map(f => f.pawn)]);
    if (nextPieces !== pieceKey) {
      rebuildPieces(plans, forestPoints);
      pieceKey = nextPieces;
    }
    if (theme === "winter") {
      const nextWinter = JSON.stringify([nextLayout, global.Board3DTerrain.connections(model.clearings)]);
      if (nextWinter !== winterKey) {
        winter.children.forEach(child => {
          if (!child.userData.ownsResources) return;
          child.geometry.dispose();
          child.material.dispose();
        });
        global.Board3DModels.clear(winter);
        global.Board3DTerrain.build(T, kit, winter, model.clearings, positions, forestPoints);
        winterKey = nextWinter;
      }
    }
    requestDraw();
  }

  function setCamera() {
    const aspect = (canvas.clientWidth || WIDTH) / (canvas.clientHeight || HEIGHT);
    const sin = Math.sin(azimuth), cos = Math.cos(azimuth);
    const halfX = (WIDTH + .52) / 2, halfZ = (HEIGHT + .52) / 2;
    const projectedWidth = halfX * Math.abs(cos) + halfZ * Math.abs(sin);
    const projectedHeight = (halfZ * Math.abs(cos) + halfX * Math.abs(sin)) * Math.cos(tilt);
    const halfHeight = Math.max((projectedWidth + .23) / aspect, projectedHeight + .37) / zoom;
    camera.left = -halfHeight * aspect; camera.right = halfHeight * aspect;
    camera.top = halfHeight; camera.bottom = -halfHeight;
    camera.position.set(15 * Math.sin(tilt) * sin, 15 * Math.cos(tilt), 15 * Math.sin(tilt) * cos);
    camera.lookAt(0, .12, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    requestDraw();
  }

  function resize() {
    if (!active || !canvas.clientWidth || !canvas.clientHeight) return;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    setCamera();
  }

  function requestDraw() {
    if (!active || queued || lost) return;
    queued = true;
    global.requestAnimationFrame(() => {
      queued = false;
      if (active && !lost) renderer.render(scene, camera);
    });
  }

  function pick(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    pointer.set(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1);
    scene.updateMatrixWorld(true);
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects(hitTargets)[0]?.object ?? null;
  }

  function bindPointer() {
    const pointers = new Map();
    let start = null, drag = false;
    const distance = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };
    const limitZoom = value => Math.min(2.5, Math.max(1, value));
    canvas.addEventListener("pointerdown", event => {
      if (event.button > 0) return;
      canvas.setPointerCapture?.(event.pointerId);
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
      if (pointers.size === 1) {
        start = [event.clientX, event.clientY];
        drag = false;
      } else drag = true;
    });
    canvas.addEventListener("pointermove", event => {
      const previous = pointers.get(event.pointerId);
      if (!previous) {
        canvas.style.cursor = pick(event.clientX, event.clientY) ? "pointer" : "grab";
        return;
      }
      const pinch = pointers.size === 2 ? distance() : 0;
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
      if (pointers.size === 2) {
        const next = distance();
        if (pinch && next) zoom = limitZoom(zoom * next / pinch);
        setCamera();
      } else if (pointers.size === 1 && start) {
        if (!drag) drag = Math.hypot(event.clientX - start[0], event.clientY - start[1]) >= 6;
        if (!drag) return;
        azimuth = Math.min(.72, Math.max(-.72, azimuth - (event.clientX - previous[0]) * .005));
        tilt = Math.min(1.03, Math.max(.25, tilt - (event.clientY - previous[1]) * .005));
        setCamera();
      }
    });
    const release = event => {
      if (!pointers.delete(event.pointerId)) return;
      if (event.type === "pointerup" && !drag && start
          && Math.hypot(event.clientX - start[0], event.clientY - start[1]) < 6) {
        const target = pick(event.clientX, event.clientY);
        if (target?.userData.clearing != null) handlers.onClearing(target.userData.clearing);
        else if (target?.userData.ruleIndex != null) handlers.onForest(target.userData.ruleIndex);
      }
      if (!pointers.size) start = null;
    };
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(event, release);
    canvas.addEventListener("wheel", event => {
      event.preventDefault();
      zoom = limitZoom(zoom * Math.exp(-event.deltaY * .0015));
      setCamera();
    }, { passive: false });
    canvas.addEventListener("dblclick", () => { azimuth = 0; tilt = .69; zoom = 1; setCamera(); });
  }

  function init(canvasElement, options) {
    T = global.THREE;
    if (!T) throw new Error("three.js is not loaded");
    canvas = canvasElement;
    handlers = options;
    positions = options.positions.map(([x, y]) => world(x, y));
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 1.7));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    kit = global.Board3DModels.createKit(T);
    scene = new T.Scene();
    camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 40);
    ray = new T.Raycaster();
    pointer = new T.Vector2();
    scene.add(new T.HemisphereLight(0xfffbf1, 0x6e879c, .78));
    const sun = new T.DirectionalLight(0xfff1dd, .72);
    sun.position.set(-4, 10, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = .013;
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
    scene.add(sun);

    Object.assign(geo, {
      clearing: new T.CircleGeometry(.70, 40),
      ring: new T.RingGeometry(.662, .70, 48),
      forest: new T.CircleGeometry(.26, 28)
    });
    const wood = new T.MeshStandardMaterial({ color: new T.Color(0x684f43).convertSRGBToLinear() });
    const base = new T.Mesh(new T.BoxGeometry(WIDTH + .25, .22, HEIGHT + .25), wood);
    base.position.y = -.220;
    scene.add(base);

    autumn = new T.Group();
    winter = new T.Group();
    const rim = new T.Mesh(new T.BoxGeometry(WIDTH + .24, .11, HEIGHT + .24), wood);
    rim.position.y = -.062;
    autumn.add(rim);
    const texture = new T.TextureLoader().load(options.mapUrl, requestDraw);
    texture.encoding = T.sRGBEncoding;
    texture.anisotropy = 4;
    const plane = new T.PlaneGeometry(WIDTH, HEIGHT);
    autumn.add(atGround(plane, new T.MeshBasicMaterial({ map: texture }), 0, 0, 0));
    const shade = atGround(plane, new T.ShadowMaterial({ opacity: .26 }), 0, .006, 0);
    shade.receiveShadow = true;
    autumn.add(shade);

    clearingGroup = new T.Group();
    forestGroup = new T.Group();
    piecesGroup = new T.Group();
    scene.add(autumn, winter, clearingGroup, forestGroup, piecesGroup);
    bindPointer();
    canvas.addEventListener("webglcontextlost", () => {
      lost = true;
      handlers.onContextLost?.();
    });
    canvas.addEventListener("webglcontextrestored", () => {
      lost = false;
      renderer.shadowMap.needsUpdate = true;
      requestDraw();
    });
    if (global.ResizeObserver) new global.ResizeObserver(resize).observe(canvas);
    else global.addEventListener?.("resize", resize);
    setTheme(options.theme);
    return true;
  }

  function update(next) {
    model = next;
    if (renderer && active) refresh();
  }

  function setTheme(next) {
    theme = next === "winter" ? "winter" : "autumn";
    if (!renderer) return;
    autumn.visible = theme === "autumn";
    winter.visible = theme === "winter";
    renderer.shadowMap.needsUpdate = true;
    if (active) refresh();
  }

  function setActive(on) {
    active = !!on && !lost;
    if (active) {
      resize();
      refresh();
    }
  }

  global.Board3D = { init, update, setActive, setTheme, available: () => !lost, plan, styleFor };
})(globalThis);
