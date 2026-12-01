// Original tabletop miniatures built from shared low-poly geometry.
(function (global) {
  "use strict";

  const COLORS = {
    "Marquise de Cat": 0xb54c14, "Eyrie Dynasties": 0x2455aa,
    "Woodland Alliance": 0x246e40, Vagabond: 0x464053
  };
  const SUITS = { fox: 0xb2444e, rabbit: 0xb88c24, mouse: 0x9b6739 };
  const ivory = 0xffdfaf, dark = 0x231e29, timber = 0x70452d;

  function warrior(part, faction) {
    const color = COLORS[faction];
    part("disc", color, 0, .023, 0, .183, .046, .169);
    part("disc", color, 0, .117, 0, .136, .162, .124);
    part("ball", faction === "Vagabond" ? dark : color, 0, .228, 0, .147, .132, .128);
    if (faction === "Marquise de Cat") {
      for (const side of [-1, 1]) {
        part("point", color, side * .049, .293, 0, .062, .085, .055, 0, 0, -side * .24);
        part("ball", ivory, side * .025, .206, .056, .055, .038, .038);
      }
      part("ball", dark, 0, .218, .079, .026, .018, .020);
    } else if (faction === "Eyrie Dynasties") {
      for (const side of [-1, 1]) {
        part("ball", 0x3775c4, side * .075, .145, -.013, .089, .164, .088, 0, 0, -side * .40);
      }
      part("point", ivory, 0, .213, .082, .066, .081, .051, Math.PI / 2);
      part("point", 0x568bd6, 0, .291, -.031, .060, .104, .054, -.46);
    } else if (faction === "Woodland Alliance") {
      for (const side of [-1, 1]) {
        part("ball", color, side * .065, .272, -.008, .083, .074, .049);
        part("ball", 0x81a96a, side * .067, .274, .016, .044, .040, .017);
      }
      part("ball", ivory, 0, .207, .057, .075, .042, .043);
      part("box", 0xf0c660, 0, .152, .067, .100, .027, .026, 0, 0, .18);
    } else {
      part("ball", ivory, 0, .223, .051, .099, .072, .045);
      part("point", color, 0, .285, -.022, .129, .104, .111, -.29);
      part("box", timber, .070, .125, -.060, .098, .144, .094, 0, 0, .19);
      part("disc", timber, -.104, .130, .029, .020, .254, .020, 0, 0, -.16);
    }
    for (const side of [-1, 1]) {
      part("ball", dark, side * .032, .241, .060, .018, .019, .018);
    }
  }

  function draw(part, item) {
    const faction = COLORS[item.faction];
    switch (item.kind) {
      case "warrior":
      case "pawn":
        warrior(part, item.faction);
        break;
      case "sawmill":
        part("box", faction, 0, .076, 0, .222, .152, .164);
        part("wedge", timber, 0, .197, 0, .258, .096, .202);
        part("disc", 0x849ca1, 0, .094, .098, .090, .022, .090, Math.PI / 2);
        break;
      case "workshop":
        part("box", faction, 0, .076, 0, .196, .152, .187);
        part("wedge", 0x66536f, 0, .188, 0, .232, .083, .221, 0, Math.PI / 2);
        part("box", dark, .067, .234, -.048, .052, .118, .054);
        break;
      case "recruiter":
        part("box", faction, 0, .069, 0, .190, .138, .167);
        part("point", 0x862f2c, 0, .211, 0, .262, .153, .254);
        part("disc", timber, 0, .307, 0, .020, .143, .020);
        part("box", ivory, .035, .354, 0, .079, .049, .018);
        break;
      case "keep":
        part("box", 0x5b2c29, 0, .136, 0, .236, .272, .200);
        part("box", faction, 0, .255, 0, .256, .055, .221);
        for (const x of [-.097, .097]) {
          for (const z of [-.080, .080]) part("box", faction, x, .300, z, .057, .061, .052);
        }
        part("box", dark, 0, .068, .103, .078, .127, .020);
        break;
      case "wood":
        for (const [x, y] of [[-.049, .043], [.049, .043], [0, .114]]) {
          part("disc", timber, x, y, 0, .081, .220, .081, Math.PI / 2);
          part("disc", 0xd39a61, x, y, .112, .069, .014, .069, Math.PI / 2);
        }
        break;
      case "roost":
        for (const x of [-.068, .068]) part("box", timber, x, .092, 0, .040, .183, .101);
        part("disc", faction, 0, .180, 0, .237, .083, .205);
        part("disc", ivory, 0, .236, 0, .107, .065, .107);
        part("ball", 0x86c8e4, 0, .279, 0, .077, .104, .070);
        break;
      case "base":
        part("disc", faction, 0, .076, 0, .231, .152, .193);
        part("wedge", 0x19483a, 0, .176, 0, .259, .113, .229);
        part("disc", SUITS[item.suit] ?? ivory, 0, .093, .098, .080, .022, .080, Math.PI / 2);
        break;
      case "sympathy":
        part("disc", 0x15472b, 0, .032, 0, .234, .064, .234);
        part("disc", 0x65a449, 0, .068, 0, .193, .024, .193);
        part("box", ivory, 0, .085, 0, .128, .023, .035, 0, Math.PI / 4);
        part("box", ivory, 0, .085, 0, .128, .023, .035, 0, -Math.PI / 4);
        break;
      case "ruin":
        part("box", 0x55636e, 0, .039, 0, .245, .078, .202);
        part("box", 0x8c989c, -.069, .122, 0, .076, .161, .112, 0, 0, .16);
        part("box", 0x8c989c, .073, .092, 0, .062, .115, .100, 0, 0, -.11);
        part("box", 0x697981, .020, .163, -.049, .175, .052, .062, 0, 0, -.23);
        break;
    }
  }

  function createKit(T) {
    const geometry = {
      box: new T.BoxGeometry(1, 1, 1),
      ball: new T.SphereGeometry(.5, 10, 7),
      point: new T.ConeGeometry(.5, 1, 8),
      disc: new T.CylinderGeometry(.5, .5, 1, 16),
      rock: new T.DodecahedronGeometry(.5),
      wedge: new T.CylinderGeometry(.12, .61, 1, 4).rotateY(Math.PI / 4)
    };
    const material = new T.MeshStandardMaterial({ roughness: .88 });
    const transform = new T.Object3D();
    const tint = new T.Color();
    function batch(group, { castShadow = false, receiveShadow = false } = {}) {
      const instances = new Map();
      function add(shape, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
        if (!instances.has(shape)) instances.set(shape, []);
        instances.get(shape).push([color, x, y, z, w, h, d, rx, ry, rz]);
      }
      function model(item, x, y, z, scale) {
        draw((shape, color, dx, dy, dz, w, h, d, rx, ry, rz) => {
          add(shape, color, x + dx * scale, y + dy * scale, z + dz * scale,
            w * scale, h * scale, d * scale, rx, ry, rz);
        }, item);
      }
      function finish() {
        for (const [shape, list] of instances) {
          const mesh = new T.InstancedMesh(geometry[shape], material, list.length);
          mesh.castShadow = castShadow;
          mesh.receiveShadow = receiveShadow;
          // r128 uses the prototype geometry's bounds, which do not cover board-wide instances.
          mesh.frustumCulled = false;
          list.forEach(([color, x, y, z, w, h, d, rx, ry, rz], index) => {
            transform.position.set(x, y, z);
            transform.rotation.set(rx, ry, rz);
            transform.scale.set(w, h, d);
            transform.updateMatrix();
            mesh.setMatrixAt(index, transform.matrix);
            mesh.setColorAt(index, tint.setHex(color).convertSRGBToLinear());
          });
          group.add(mesh);
        }
      }
      return { add, model, finish };
    }
    return { batch };
  }

  function clear(group) {
    // InstancedMesh owns per-instance GPU attributes. Keep the shared geometry and material.
    group.children.forEach(child => { if (child.isInstancedMesh) child.dispose(); });
    group.clear();
  }

  global.Board3DModels = { createKit, clear, COLORS, SUITS };
})(globalThis);
