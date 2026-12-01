// Snow, ice, pines and paths for the Winter view of the current room.
(function (global) {
  "use strict";

  const WIDTH = 9.5, HEIGHT = 8.7;
  const SNOW = 0xf2f7ec;
  const ICE = 0x84b6ca;
  const GROUND = .061;

  function connections(clearings) {
    const ids = new Set(clearings.map(clearing => clearing.id));
    const roads = new Set();
    for (const clearing of clearings) {
      for (const neighbor of clearing.neighbors || []) {
        if (!ids.has(neighbor) || neighbor === clearing.id) continue;
        roads.add([Math.min(clearing.id, neighbor), Math.max(clearing.id, neighbor)].join(":"));
      }
    }
    return [...roads].map(edge => edge.split(":").map(Number));
  }

  function distanceToSegment(x, z, [ax, az], [bx, bz]) {
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - t * dx, z - az - t * dz);
  }

  function build(T, kit, group, clearings, positions, forests) {
    const batch = kit.batch(group, { receiveShadow: true });
    const river = new T.SplineCurve([
      [-1.9, -4.35], [-1.66, -3.20], [-1.57, -1.55], [-1.10, -.40],
      [-.37, .49], [.77, .94], [1.94, 1.62], [3.10, 2.05], [4.75, 2.02]
    ].map(([x, z]) => new T.Vector2(x, z))).getPoints(54).map(point => [point.x, point.y]);
    const segments = river.slice(1).map((end, index) => [river[index], end]);
    const roads = connections(clearings).map(([a, b]) => [positions[a], positions[b]]);
    const forestPoints = forests.map(forest => [forest.x, forest.z]);
    const near = (x, z, points, radius) => points.some(([px, pz]) => Math.hypot(px - x, pz - z) < radius);
    const nearRoad = (x, z, radius) => roads.some(([a, b]) => distanceToSegment(x, z, a, b) < radius);
    const riverDistance = (x, z) => Math.min(...segments.map(([a, b]) => distanceToSegment(x, z, a, b)));
    const level = (x, z, riverGap) => {
      if (near(x, z, positions, .89) || near(x, z, forestPoints, .49)) return .018;
      const hills = .021 + .117 * (Math.sin(x * 1.25 + z * .45) * Math.cos(z * 1.5)) ** 2;
      const surface = nearRoad(x, z, .24) ? .012 : hills;
      const bank = Math.max(0, Math.min(1, (riverGap - .24) / .21));
      return -.098 + (surface + .098) * bank * bank * (3 - 2 * bank);
    };

    const ground = new T.PlaneGeometry(WIDTH, HEIGHT, 90, 83).rotateX(-Math.PI / 2);
    const vertices = ground.getAttribute("position");
    const colors = [];
    const color = new T.Color();
    const snowShade = new T.Color(0xa4c1cf), iceShade = new T.Color(ICE);
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), z = vertices.getZ(i), gap = riverDistance(x, z);
      const height = level(x, z, gap);
      vertices.setY(i, height);
      color.setHex(SNOW).lerp(snowShade, .55 * Math.abs(height) / .16 + .18 * Math.sin(x * 7.5 + z * 8.1) ** 2);
      if (height < 0) color.lerp(iceShade, Math.min(1, -height * 13));
      color.convertSRGBToLinear();
      colors.push(color.r, color.g, color.b);
    }
    ground.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    ground.computeVertexNormals();
    const land = new T.Mesh(ground, new T.MeshStandardMaterial({ vertexColors: true, roughness: .95 }));
    land.userData.ownsResources = true;
    land.receiveShadow = true;
    group.add(land);

    const iceVertices = [], iceColors = [], iceFaces = [];
    for (const [index, [x, z]] of river.entries()) {
      const [ax, az] = river[Math.max(0, index - 1)], [bx, bz] = river[Math.min(index + 1, river.length - 1)];
      const length = Math.hypot(bx - ax, bz - az);
      for (const lane of [-1, 0, 1]) {
        const width = lane * (.33 + .021 * Math.sin(index * .74));
        iceVertices.push(Math.max(-WIDTH / 2, Math.min(WIDTH / 2, x - (bz - az) * width / length)), -.046,
          Math.max(-HEIGHT / 2, Math.min(HEIGHT / 2, z + (bx - ax) * width / length)));
        color.setHex(ICE).lerp(snowShade, .14 + .16 * lane ** 2 + .11 * Math.cos(index * 1.95 + lane * 2))
          .convertSRGBToLinear();
        iceColors.push(color.r, color.g, color.b);
      }
      if (index > 0) {
        const start = (index - 1) * 3;
        iceFaces.push(start, start + 3, start + 1, start + 1, start + 3, start + 4,
          start + 1, start + 4, start + 2, start + 2, start + 4, start + 5);
      }
    }
    const iceGeometry = new T.BufferGeometry();
    iceGeometry.setAttribute("position", new T.Float32BufferAttribute(iceVertices, 3));
    iceGeometry.setAttribute("color", new T.Float32BufferAttribute(iceColors, 3));
    iceGeometry.setIndex(iceFaces);
    iceGeometry.computeVertexNormals();
    const ice = new T.Mesh(iceGeometry, new T.MeshStandardMaterial({ vertexColors: true, roughness: .49, side: T.DoubleSide }));
    ice.receiveShadow = true;
    ice.userData.ownsResources = true;
    group.add(ice);

    // The visible roads are built from the server's neighbor pairs. Ice carries no actions.
    for (const [[ax, az], [bx, bz]] of roads) {
      const length = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az);
      const steps = Math.ceil(length / .105);
      for (let step = 0; step < steps; step++) {
        const t = (step + .5) / steps;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        if (riverDistance(x, z) < .35 && !near(x, z, positions, .72)) {
          batch.add("box", step % 2 ? 0x896048 : 0x977354, x, .031, z, .196, .032, length / steps - .016, 0, yaw);
        } else {
          batch.add("box", 0x9d7962, x, .024, z, .122, .012, length / steps + .002, 0, yaw);
        }
      }
    }
    let seed = 36251;
    function random() {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const trees = [];
    for (let i = 0; i < 420 && trees.length < 106; i++) {
      const x = (random() - .5) * (WIDTH - .45), z = (random() - .5) * (HEIGHT - .45);
      const gap = riverDistance(x, z);
      if (gap < .44 || near(x, z, positions, 1.00) || near(x, z, forestPoints, .56)
          || nearRoad(x, z, .26) || near(x, z, trees, .27)) continue;
      trees.push([x, z]);
      const y = level(x, z, gap);
      const h = .32 + random() * .34, yaw = random() * Math.PI;
      batch.add("disc", 0x64504a, x, y + h * .17, z, h * .115, h * .33, h * .115);
      for (let layer = 0; layer < 3; layer++) {
        const width = h * (.54 - layer * .102), mid = y + h * (.37 + layer * .207);
        batch.add("point", [0x254f54, 0x38635f, 0x527976][layer], x, mid, z, width, h * .46, width, 0, yaw);
        batch.add("point", SNOW, x, mid + h * .080, z, width * .71, h * .32, width * .71, 0, yaw);
      }
    }
    for (let i = 0; i < 63; i++) {
      const x = (random() - .5) * (WIDTH - .24), z = (random() - .5) * (HEIGHT - .24);
      const gap = riverDistance(x, z);
      if (gap < .33 || near(x, z, positions, .90) || near(x, z, forestPoints, .48) || nearRoad(x, z, .17)) continue;
      const y = level(x, z, gap), size = .095 + random() * .19;
      batch.add("rock", 0x788d94, x, y + size * .16, z, size, size * .60, size * .84, 0, random() * 5);
      batch.add("rock", SNOW, x, y + size * .40, z, size * .77, size * .33, size * .63);
    }
    for (const clearing of clearings) {
      const [x, z] = positions[clearing.id];
      batch.add("disc", 0x627d87, x, .036, z, 1.43, .047, 1.43);
      batch.add("disc", 0xd2e0dd, x, .057, z, 1.38, .009, 1.38);
    }
    // Join the terrain edge to the wooden base.
    for (const side of [-1, 1]) {
      batch.add("box", 0x7b655f, side * (WIDTH / 2 + .013), -.064, 0, .027, .128, HEIGHT + .05);
      batch.add("box", 0x7b655f, 0, -.064, side * (HEIGHT / 2 + .013), WIDTH + .05, .128, .027);
    }
    batch.finish();
  }

  global.Board3DTerrain = { WIDTH, HEIGHT, GROUND, build, connections };
})(globalThis);
