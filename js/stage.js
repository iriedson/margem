const MIN = .15, MAX = 2;

export function createStage(root, { icon, label, readable = .74, grab = () => null }) {
  root.classList.add('stage');
  root.innerHTML = `<div class="stage-world"><svg class="stage-lines" aria-hidden="true"></svg><div class="stage-nodes"></div></div>
    <div class="stage-tools" role="group" aria-label="Aproximação"><button type="button" class="icon-button" data-zoom="1.3" title="Aproximar" aria-label="Aproximar">${icon('plus')}</button><button type="button" class="icon-button" data-zoom=".77" title="Afastar" aria-label="Afastar">${icon('minus')}</button><button type="button" class="icon-button" data-fit title="Ver tudo" aria-label="Ver tudo">${icon('fit')}</button></div>`;
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', label);
  const world = root.firstElementChild, lines = world.firstElementChild, nodes = world.lastElementChild;
  let x = 0, y = 0, scale = 1, bounds = null, dragged = false;
  const apply = () => { world.style.transform = `translate(${x}px,${y}px) scale(${scale})`; };
  function zoom(factor, cx = root.clientWidth / 2, cy = root.clientHeight / 2) {
    const next = Math.max(MIN, Math.min(MAX, scale * factor));
    x = cx - (cx - x) * next / scale; y = cy - (cy - y) * next / scale; scale = next;
    apply();
  }
  const center = (px, py) => { x = root.clientWidth / 2 - px * scale; y = root.clientHeight / 2 - py * scale; apply(); };
  function fit(all = true, start = null) {
    if (!bounds || !root.clientWidth) return;
    const { left, top, right, bottom } = bounds, whole = Math.min((root.clientWidth - 40) / (right - left), (root.clientHeight - 40) / (bottom - top), 1);
    scale = Math.max(MIN, all ? whole : Math.max(whole, readable));
    if (scale > whole && start) center(start.x, start.y); else center((left + right) / 2, (top + bottom) / 2);
  }
  function reveal(box, { left: coverLeft = 0, bottom: coverBottom = 0 } = {}) {
    const left = box.x - box.w / 2, top = box.y - box.h / 2, pad = 24;
    const sx = left * scale + x, sy = top * scale + y, w = box.w * scale, h = box.h * scale;
    if (sx < pad + coverLeft) x += pad + coverLeft - sx; else if (sx + w > root.clientWidth - pad) x -= sx + w - root.clientWidth + pad;
    if (sy < pad) y += pad - sy; else if (sy + h > root.clientHeight - pad - coverBottom) y -= sy + h - root.clientHeight + pad + coverBottom;
    apply();
  }

  let carrying = null;
  const inWorld = point => ({ x: (point.x - x) / scale, y: (point.y - y) / scale });
  function carry() {
    if (!carrying) return;
    const { at, from } = carrying, reach = 36, width = root.clientWidth, height = root.clientHeight;
    const push = (value, size) => value < reach ? reach - value : value > size - reach ? size - reach - value : 0;
    x += Math.max(-14, Math.min(14, push(at.x, width) * .35)); y += Math.max(-14, Math.min(14, push(at.y, height) * .35));
    apply();
    const point = inWorld(at);
    carrying.move(point.x + from.x, point.y + from.y);
    carrying.frame = requestAnimationFrame(carry);
  }
  function putDown() {
    if (!carrying) return;
    cancelAnimationFrame(carrying.frame);
    root.classList.remove('is-carrying');
    const { end } = carrying;
    carrying = null;
    end();
  }

  const fingers = new Map();
  const spot = event => { const box = root.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };
  root.addEventListener('pointerdown', event => {
    if (!fingers.size) dragged = false;
    if (event.button || event.target.closest('.stage-tools,input,textarea')) return;
    fingers.set(event.pointerId, { ...spot(event), startX: event.clientX, startY: event.clientY, target: event.target });
    if (fingers.size > 1) putDown();
  });
  root.addEventListener('pointermove', event => {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    if (!dragged && Math.hypot(event.clientX - finger.startX, event.clientY - finger.startY) < 6) return;
    if (!dragged) {
      const handle = fingers.size === 1 && grab(finger.target);
      if (handle) {
        const point = inWorld(finger), origin = handle.start();
        carrying = { ...handle, at: spot(event), from: { x: origin.x - point.x, y: origin.y - point.y } };
        root.classList.add('is-carrying');
      } else root.classList.add('is-moving');
    }
    dragged = true;
    if (!root.hasPointerCapture(event.pointerId)) root.setPointerCapture(event.pointerId);
    if (carrying) { carrying.at = spot(event); Object.assign(finger, carrying.at); if (!carrying.frame) carry(); return; }
    const now = spot(event), other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      const before = Math.hypot(finger.x - other.x, finger.y - other.y), after = Math.hypot(now.x - other.x, now.y - other.y);
      x += (now.x - finger.x) / 2; y += (now.y - finger.y) / 2;
      if (before > 10) zoom(after / before, (now.x + other.x) / 2, (now.y + other.y) / 2);
    } else { x += now.x - finger.x; y += now.y - finger.y; }
    Object.assign(finger, now);
    apply();
  });
  const release = event => { if (fingers.delete(event.pointerId)) putDown(); if (!fingers.size) root.classList.remove('is-moving'); };
  for (const name of ['pointerup', 'pointercancel', 'pointerleave']) root.addEventListener(name, release);
  root.addEventListener('scroll', () => {
    const { scrollLeft, scrollTop } = root;
    if (!scrollLeft && !scrollTop) return;
    x -= scrollLeft; y -= scrollTop; root.scrollLeft = root.scrollTop = 0;
    apply();
  });
  root.addEventListener('click', event => {
    if (dragged) { dragged = false; event.stopPropagation(); event.preventDefault(); return; }
    const button = event.target.closest('[data-zoom],[data-fit]');
    if (button) { event.stopPropagation(); if (button.dataset.zoom) zoom(Number(button.dataset.zoom)); else fit(); }
  }, true);
  root.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const at = spot(event);
    zoom(Math.exp(-event.deltaY / 200), at.x, at.y);
  }, { passive: false });
  const middle = () => inWorld({ x: root.clientWidth / 2, y: root.clientHeight / 2 });
  return { root, nodes, lines, fit, reveal, zoom, middle, setBounds(next) { bounds = next; } };
}
