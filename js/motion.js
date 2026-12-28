const overlap = (a, b, gap) => {
  const dx = b.x - a.x, dy = b.y - a.y, ox = (a.w + b.w) / 2 + gap - Math.abs(dx), oy = (a.h + b.h) / 2 + gap - Math.abs(dy);
  if (ox <= 0 || oy <= 0) return null;
  return ox < oy ? { x: (dx < 0 ? -1 : 1) * ox, y: 0 } : { x: 0, y: (dy < 0 ? -1 : 1) * oy };
};

export function createMotion({ paint, settled }) {
  let blocks = [], tags = [], held = null, before = new Map(), frame = 0, calm = 0;
  const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

  function step() {
    let speed = 0;
    for (const body of blocks) {
      if (!body.goal || before.has(body)) continue;
      const dx = body.goal.x - body.x, dy = body.goal.y - body.y;
      if (Math.abs(dx) + Math.abs(dy) < .5) { Object.assign(body, body.goal); body.goal = null; } else { body.x += dx * .2; body.y += dy * .2; speed = 1; }
    }
    const travelling = blocks.some(body => body.goal);
    for (const tag of tags) {
      const mx = (tag.a.x + tag.b.x) / 2, my = (tag.a.y + tag.b.y) / 2;
      let fx = (mx - tag.x) * .1, fy = (my - tag.y) * .1;
      if (travelling) { tag.x += fx * 4; tag.y += fy * 4; tag.vx = tag.vy = 0; continue; }
      for (const other of blocks) { const push = overlap(other, tag, 6); if (push) { fx += push.x * .45; fy += push.y * .45; } }
      for (const other of tags) if (other !== tag) { const push = overlap(other, tag, 4); if (push) { fx += push.x * .16; fy += push.y * .16; } }
      tag.vx = (tag.vx + fx) * .7; tag.vy = (tag.vy + fy) * .7;
      tag.x += tag.vx; tag.y += tag.vy;
      speed = Math.max(speed, Math.abs(tag.vx) + Math.abs(tag.vy));
    }
    return speed;
  }

  function run() {
    if (frame) return;
    calm = 0;
    let rounds = 0;
    const tick = () => {
      calm = step() < .12 ? calm + 1 : 0;
      paint();
      frame = held || (calm < 4 && ++rounds < 400) ? requestAnimationFrame(tick) : 0;
    };
    frame = requestAnimationFrame(tick);
  }
  function drop() {
    if (!held) return;
    const changed = [...before].filter(([body, was]) => Math.hypot(body.x - was.x, body.y - was.y) > 1).map(([body]) => body.key);
    held = null; before = new Map();
    if (changed.length) settled(changed);
    run();
  }

  return {
    set(nextBlocks, nextTags) {
      blocks = nextBlocks; tags = nextTags;
      if (held && !blocks.includes(held)) { held = null; before = new Map(); }
    },
    relax(rounds = 90) { for (let i = 0; i < rounds; i++) if (step() < .1) break; paint(); },
    wake() { if (still()) this.relax(400); else run(); },
    grab(body, group = [body]) {
      drop();
      held = body;
      before = new Map(group.map(other => [other, { x: other.x, y: other.y }]));
      for (const other of group) other.goal = null;
      run();
    },
    drag(x, y) {
      if (!held) return;
      const was = before.get(held);
      for (const [body, start] of before) { body.x = start.x + x - was.x; body.y = start.y + y - was.y; }
    },
    drop,
    stop() {
      drop();
      cancelAnimationFrame(frame); frame = 0;
      for (const body of blocks) if (body.goal) { Object.assign(body, body.goal); body.goal = null; }
    },
    get busy() { return Boolean(held); },
  };
}
