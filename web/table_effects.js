// The server supplies all results. This presentation also works with the flat board.
(function (global) {
  "use strict";

  function batches(events) {
    const groups = [];
    for (const event of events) {
      const previous = groups[groups.length - 1];
      if (event.kind === "draw" && previous?.kind === "draw" && previous.recipient === event.recipient) {
        previous.cards.push(event);
      } else if (event.kind === "draw") {
        groups.push({ kind: "draw", recipient: event.recipient, cards: [event] });
      } else if (event.kind === "shuffle") groups.push({ kind: "shuffle" });
    }
    return groups;
  }

  function die(result, defender) {
    // Two pentagonal caps, each surrounded by five faces. Their normals meet at acos(1/sqrt(5)).
    const faces = [];
    for (let cap = 0; cap < 2; cap++) {
      for (let side = 0; side < 6; side++) {
        const ring = side ? `rotateZ(${36 + (side - 1) * 72}deg) rotateX(63.435deg)` : "";
        const value = (result + faces.length) % 4;
        faces.push(`<span class="die-face" style="--shade:${91 - (faces.length * 13 % 32)}%;transform:rotateX(${cap * 180}deg) ${ring} translateZ(39.27px)">${value}</span>`);
      }
    }
    return `<div class="roll-space"><div class="solid-die${defender ? " defending" : ""}">${faces.join("")}</div></div>`;
  }

  function render(effect, art, escape) {
    if (effect.kind === "roll") {
      const battle = effect.battle;
      return [`Tung xúc xắc`, [[battle.attacker, battle.attackerRoll], [battle.defender, battle.defenderRoll]]
        .map(([name, result], index) => `<div class="roll-column">${die(result, index)}<b>${escape(name)}</b><strong>${result}</strong></div>`).join("")];
    }
    if (effect.kind === "shuffle") {
      const stack = Array.from({ length: 12 }, (_, i) =>
        `<i class="shuffle-card" style="--layer:${i}px;--split:${i % 2 ? 1 : -1};--delay:${i * 14}ms"></i>`);
      return ["Xào bài", `<div class="shuffle-stack">${stack.join("")}</div>`];
    }
    const cards = effect.cards.map((card, i) => {
      const src = card.title && art(card);
      const front = src ? `<img src="${escape(src)}" alt="${escape(card.title)}">` : escape(card.title || "");
      return `<div class="deal-slot"><div class="deal-card${card.title ? " reveal" : ""}" style="--delay:${Math.min(i, 5) * 55}ms">
        <div class="card-face card-reverse"></div><div class="card-face card-obverse">${front}</div></div></div>`;
    });
    return [`${effect.recipient} bốc ${cards.length} lá`, cards.join("")];
  }

  async function play(effects, elements, art, escape) {
    if (!effects.length) return;
    const dialog = elements["table-effect"], stage = elements["effect-stage"];
    let skipped = false, finish;
    const skip = event => {
      event?.preventDefault();
      skipped = true;
      finish?.();
    };
    dialog.oncancel = skip;
    elements["skip-effect"].onclick = skip;
    try {
      for (const effect of effects) {
        if (skipped) break;
        const [title, content] = render(effect, art, escape);
        elements["effect-title"].textContent = title;
        stage.dataset.kind = effect.kind;
        stage.innerHTML = content;
        if (!dialog.open) dialog.showModal();
        const reduced = global.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        await new Promise(resolve => {
          const timer = window.setTimeout(resolve, reduced ? 650 : effect.kind === "draw" ? 1800 : 1450);
          finish = () => { window.clearTimeout(timer); resolve(); };
        });
      }
    } finally {
      if (dialog.open) dialog.close();
      stage.replaceChildren();
      dialog.oncancel = null;
      elements["skip-effect"].onclick = null;
    }
  }

  global.TableEffects = { batches, play };
})(globalThis);
