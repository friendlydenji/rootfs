// Optional 3D view of the Autumn board (three.js). It only draws what app.js hands it and reports clicks back;
// legal actions, highlights and piece counts all come from the server state through renderBoard().
(function (global) {
  "use strict";
  const W = 9.5, H = 8.7;                 // 950 x 870 map pixels, 100 px per world unit
  const MAX_WARRIORS = 5, MAX_BUILDINGS = 3, MAX_WOOD = 4;
  const COLORS = { "Marquise de Cat": 0xe8691c, "Eyrie Dynasties": 0x2f6fd6, "Woodland Alliance": 0x3aa655, Vagabond: 0x8a8a8a };
  // Same corner offsets as pieceStyles in app.js (+0.2 to reach the middle of a 40 px piece).
  const SLOT = { "Marquise de Cat": [-0.29, -0.22], "Eyrie Dynasties": [0.25, -0.22], "Woodland Alliance": [-0.29, 0.28], Vagabond: [0.25, 0.28] };
  const ROOF = { sawmill: 0x6b4a24, workshop: 0x5a5a66, recruiter: 0x8a2f2f };

  // Pure layout: which pieces to show on a clearing and where (relative to its centre). Tested without WebGL.
  function plan(clearing) {
    const items = [];
    for (const faction of Object.keys(SLOT)) {
      const counts = clearing.pieces && clearing.pieces[faction];
      if (!counts) continue;
      const [x, z] = SLOT[faction];
      if (counts.warriors > 0) items.push({ faction, kind: "warrior", count: counts.warriors, shown: Math.min(counts.warriors, MAX_WARRIORS), x, z });
      if (faction === "Marquise de Cat") {
        let index = 0;
        for (const [type, count] of Object.entries(clearing.catBuildings || {})) {
          if (count > 0) items.push({ faction, kind: "building", variant: type, count, shown: Math.min(count, MAX_BUILDINGS), x: x + index * 0.27, z: z + 0.39 });
          index++;
        }
        if (clearing.wood > 0) items.push({ faction, kind: "wood", count: clearing.wood, shown: Math.min(clearing.wood, MAX_WOOD), x, z: z + 0.68 });
        if (clearing.keep > 0) items.push({ faction, kind: "keep", count: clearing.keep, shown: 1, x: x + 0.28, z: z + 0.68 });
      } else {
        if (counts.buildings > 0) items.push({ faction, kind: "building", count: counts.buildings, shown: Math.min(counts.buildings, MAX_BUILDINGS), x, z: z + 0.39 });
        if (counts.tokens > 0) items.push({ faction, kind: "token", count: counts.tokens, shown: Math.min(counts.tokens, MAX_BUILDINGS), x: x + 0.28, z: z + 0.39 });
      }
    }
    return items;
  }

  // Highlight style from the same flags the flat SVG uses: [fill colour, fill opacity, ring colour, ring opacity].
  function styleFor(flags) {
    if (flags.selected) return [0xf1d467, 0.3, 0xf1d467, 1];
    if (flags.origin) return [0xc95336, 0.3, 0xffb09c, 1];
    if (flags.legal) return [0x7eca7f, 0.3, 0x9be19d, 1];
    if (flags.available) return [0xffffff, 0, 0xffffff, 0.6];
    return [0x0e1915, 0.3, 0xffffff, 0.15];
  }

  let T = null, renderer, scene, camera, canvas, handlers, positions;
  let piecesGroup, hitTargets = [], rings = [], fills = [], forestGroup;
  let model = { clearings: [], forests: [] };
  let active = false, running = false, userZoomed = false;
  let th = 0, ph = 0.75, rad = 12;
  const materials = new Map(), labels = new Map();
  const geo = {};

  function mat(color) {
    if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.7 }));
    return materials.get(color);
  }

  function label(text) {
    if (!labels.has(text)) {
      const c = global.document.createElement("canvas");
      c.width = 128; c.height = 64;
      const g = c.getContext("2d");
      g.font = "bold 40px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.lineWidth = 7; g.strokeStyle = "rgba(0,0,0,.75)"; g.strokeText(text, 64, 32);
      g.fillStyle = "#fff"; g.fillText(text, 64, 32);
      labels.set(text, new T.SpriteMaterial({ map: new T.CanvasTexture(c), depthTest: false }));
    }
    return labels.get(text);
  }

  function addLabel(text, x, y, z, scale = 1) {
    const sprite = new T.Sprite(label(text));
    sprite.scale.set(0.42 * scale, 0.21 * scale, 1);
    sprite.position.set(x, y, z);
    sprite.renderOrder = 10;
    piecesGroup.add(sprite);
  }

  function shadowed(mesh) { mesh.castShadow = true; return mesh; }

  function meeple(color, x, z, scale) {
    const g = new T.Group();
    const body = shadowed(new T.Mesh(geo.body, mat(color))), head = shadowed(new T.Mesh(geo.head, mat(color)));
    body.position.y = 0.1; head.position.y = 0.27;
    g.add(body, head);
    g.scale.setScalar(scale);
    g.position.set(x, 0, z);
    piecesGroup.add(g);
  }

  function house(color, roof, x, z) {
    const g = new T.Group();
    const box = shadowed(new T.Mesh(geo.house, mat(color))), top = shadowed(new T.Mesh(geo.roof, mat(roof)));
    box.position.y = 0.08; top.position.y = 0.22; top.rotation.y = Math.PI / 4;
    g.add(box, top);
    g.position.set(x, 0, z);
    piecesGroup.add(g);
  }

  function drawItem(cx, cz, item) {
    const color = COLORS[item.faction];
    const x = cx + item.x, z = cz + item.z;
    const spread = (index, step) => (index - (item.shown - 1) / 2) * step;
    for (let k = 0; k < item.shown; k++) {
      if (item.kind === "warrior") meeple(color, x + spread(k, 0.13), z, item.faction === "Vagabond" ? 1.4 : 1);
      else if (item.kind === "building") house(color, ROOF[item.variant] || 0x3a2a18, x + spread(k, 0.22), z);
      else if (item.kind === "token") {
        const disc = shadowed(new T.Mesh(geo.token, mat(color)));
        disc.position.set(x + spread(k, 0.2), 0.03, z);
        piecesGroup.add(disc);
      } else if (item.kind === "wood") {
        const cube = shadowed(new T.Mesh(geo.wood, mat(0x8a5a2b)));
        cube.position.set(x + spread(k, 0.12), 0.05, z);
        piecesGroup.add(cube);
      } else if (item.kind === "keep") {
        const tower = shadowed(new T.Mesh(geo.keep, mat(0x2b2118)));
        tower.position.set(x, 0.17, z);
        piecesGroup.add(tower);
      }
    }
    if (item.count > 1) addLabel(item.kind === "warrior" ? `×${item.count}` : String(item.count), x, 0.62, z, 1);
  }

  function rebuild() {
    piecesGroup.clear();
    forestGroup.clear();
    hitTargets = [];
    fills.forEach((fill, i) => { fill.material.opacity = 0; rings[i].material.opacity = 0; rings[i].userData.pulse = false; });
    model.clearings.forEach(clearing => {
      const index = clearing.id;
      if (!fills[index]) return;
      const [fillColor, fillOpacity, ringColor, ringOpacity] = styleFor(clearing);
      fills[index].material.color.setHex(fillColor);
      fills[index].material.opacity = fillOpacity;
      rings[index].material.color.setHex(ringColor);
      rings[index].material.opacity = ringOpacity;
      rings[index].userData.pulse = !!(clearing.selected || clearing.legal || clearing.origin);
      hitTargets.push(fills[index]);
      const [px, pz] = [fills[index].position.x, fills[index].position.z];
      plan(clearing).forEach(item => drawItem(px, pz, item));
    });
    (model.forests || []).forEach(forest => {
      const x = (forest.x - 475) / 100, z = (forest.y - 435) / 100;
      const disc = new T.Mesh(geo.forest, new T.MeshBasicMaterial({ color: forest.ruleIndex != null ? 0xc8eac6 : 0xeef6ed, transparent: true, opacity: forest.ruleIndex != null ? 0.6 : 0.3 }));
      disc.position.set(x, 0.04, z);
      disc.userData.ruleIndex = forest.ruleIndex;
      forestGroup.add(disc);
      if (forest.ruleIndex != null) hitTargets.push(disc);
      const name = new T.Sprite(label(`F${forest.id - 11}`));
      name.scale.set(0.42, 0.21, 1); name.position.set(x, 0.3, z); name.renderOrder = 10;
      forestGroup.add(name);
      if (forest.pawn) meeple(COLORS.Vagabond, x, z, 1.4);
    });
  }

  function setCamera() {
    camera.position.set(rad * Math.sin(ph) * Math.sin(th), rad * Math.cos(ph), rad * Math.sin(ph) * Math.cos(th));
    camera.lookAt(0, 0, 0);
  }

  function fitDistance() {
    const t = Math.tan(camera.fov * Math.PI / 360);
    return Math.max((W / 2 + 0.4) / (t * camera.aspect), ((H / 2 + 0.4) / t) * 0.9);
  }

  function resize() {
    if (!renderer || !canvas.clientWidth || !canvas.clientHeight) return;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
    if (!userZoomed) rad = fitDistance();
    setCamera();
  }

  function pick(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(hitTargets)[0];
    return hit ? hit.object : null;
  }

  function bindPointer() {
    const pointers = new Map();
    let start = null, pinch = 0;
    canvas.addEventListener("pointerdown", event => {
      canvas.setPointerCapture?.(event.pointerId);
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
      start = [event.clientX, event.clientY];
    });
    canvas.addEventListener("pointermove", event => {
      if (!pointers.has(event.pointerId)) {
        const target = pick(event.clientX, event.clientY);
        canvas.style.cursor = target ? "pointer" : "grab";
        return;
      }
      const last = pointers.get(event.pointerId);
      if (pointers.size === 2) {
        pointers.set(event.pointerId, [event.clientX, event.clientY]);
        const [a, b] = [...pointers.values()], distance = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) { userZoomed = true; rad = Math.min(fitDistance() * 1.4, Math.max(4, rad * pinch / distance)); setCamera(); }
        pinch = distance;
        return;
      }
      th = Math.min(0.7, Math.max(-0.7, th - (event.clientX - last[0]) * 0.005));
      ph = Math.min(1.25, Math.max(0.2, ph - (event.clientY - last[1]) * 0.005));
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
      setCamera();
    });
    const release = event => {
      pointers.delete(event.pointerId);
      pinch = 0;
      if (event.type === "pointerup" && start && Math.hypot(event.clientX - start[0], event.clientY - start[1]) < 6) {
        const target = pick(event.clientX, event.clientY);
        if (target && target.userData.clearing != null) handlers.onClearing(target.userData.clearing);
        else if (target && target.userData.ruleIndex != null) handlers.onForest(target.userData.ruleIndex);
      }
      start = null;
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("wheel", event => {
      event.preventDefault();
      userZoomed = true;
      rad = Math.min(fitDistance() * 1.4, Math.max(4, rad + event.deltaY * 0.01));
      setCamera();
    }, { passive: false });
  }

  function init(canvasElement, options) {
    T = global.THREE;
    if (!T) throw new Error("three.js is not loaded");
    canvas = canvasElement; handlers = options; positions = options.positions;
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(40, 1, 0.1, 100);
    scene.add(new T.AmbientLight(0xffffff, 0.8));
    const sun = new T.DirectionalLight(0xffffff, 0.6);
    sun.position.set(-4, 9, 5); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
    scene.add(sun);

    Object.assign(geo, {
      body: new T.CylinderGeometry(0.07, 0.11, 0.2, 16), head: new T.SphereGeometry(0.08, 16, 12),
      house: new T.BoxGeometry(0.2, 0.16, 0.2), roof: new T.ConeGeometry(0.17, 0.12, 4),
      token: new T.CylinderGeometry(0.09, 0.09, 0.06, 16), wood: new T.BoxGeometry(0.1, 0.1, 0.1),
      keep: new T.BoxGeometry(0.16, 0.34, 0.16), forest: new T.CylinderGeometry(0.3, 0.3, 0.03, 24)
    });

    const base = new T.Mesh(new T.BoxGeometry(W + 0.5, 0.3, H + 0.5), mat(0x4d3a22));
    base.position.y = -0.16; scene.add(base);
    const texture = new T.TextureLoader().load(options.mapUrl);
    texture.encoding = T.sRGBEncoding; texture.anisotropy = 8;
    const map = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshBasicMaterial({ map: texture }));
    map.rotation.x = -Math.PI / 2; scene.add(map);
    const shade = new T.Mesh(new T.PlaneGeometry(W, H), new T.ShadowMaterial({ opacity: 0.35 }));
    shade.rotation.x = -Math.PI / 2; shade.position.y = 0.005; shade.receiveShadow = true; scene.add(shade);

    positions.forEach(([px, py], index) => {
      const x = (px - 475) / 100, z = (py - 435) / 100;
      const fill = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 0.03, 32), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }));
      fill.position.set(x, 0.03, z); fill.userData.clearing = index; scene.add(fill); fills[index] = fill;
      const ring = new T.Mesh(new T.RingGeometry(0.44, 0.5, 48), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.05, z); scene.add(ring); rings[index] = ring;
    });
    piecesGroup = new T.Group(); forestGroup = new T.Group();
    scene.add(piecesGroup, forestGroup);

    bindPointer();
    if (global.ResizeObserver) new global.ResizeObserver(resize).observe(canvas);
    else global.addEventListener?.("resize", resize);
    resize();
    return true;
  }

  function loop(time) {
    if (!active) { running = false; return; }
    rings.forEach(ring => ring.scale.setScalar(ring.userData.pulse ? 1 + 0.06 * Math.sin(time / 220) : 1));
    renderer.render(scene, camera);
    global.requestAnimationFrame(loop);
  }

  function update(next) {
    model = next;
    if (renderer) rebuild();
  }

  function setActive(on) {
    active = !!on;
    if (active && renderer) {
      resize();
      if (!running) { running = true; global.requestAnimationFrame(loop); }
    }
  }

  global.Board3D = { init, update, setActive, plan, styleFor };
})(typeof globalThis !== "undefined" ? globalThis : window);
