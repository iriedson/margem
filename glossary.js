const BLOCKS = 'p,li,td,th,caption,figcaption,h1,h2,h3,h4,h5,h6,dt,dd,blockquote';
const UNSAFE = 'pre,script,style,svg,math,textarea,button,kbd,samp,[data-reader-ignore],.reader-gloss-term,[data-translation]';
const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let glossarySequence = 0;

function textSegments(block) {
  const walker = block.ownerDocument.createTreeWalker(block, 4);
  const segments = [];
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement.closest(UNSAFE)) continue;
    const start = text.length;
    text += node.data;
    segments.push({ node, start, end: text.length });
  }
  return { text, segments };
}

function pointAt(segments, offset, end = false) {
  for (const segment of segments) {
    if (offset < segment.end || (end && offset === segment.end)) {
      return { node: segment.node, offset: offset - segment.start };
    }
  }
  return null;
}

function wrapTerm(doc, segments, start, end) {
  const wrappers = [];
  for (const segment of [...segments].reverse()) {
    const from = Math.max(start, segment.start);
    const to = Math.min(end, segment.end);
    if (from >= to) continue;
    const range = doc.createRange();
    range.setStart(segment.node, from - segment.start);
    range.setEnd(segment.node, to - segment.start);
    const wrapper = doc.createElement('span');
    wrapper.className = 'reader-gloss-term';
    range.surroundContents(wrapper);
    wrappers.push(wrapper);
  }
  return wrappers;
}

function unwrap(node) {
  if (node.parentNode) node.replaceWith(...node.childNodes);
}

export function prepareGlossary(articleNode, { mode = 'tooltip', portal = articleNode.parentElement, legacyGlossary = [] } = {}) {
  const doc = articleNode.ownerDocument;
  const win = doc.defaultView;
  const scrollRegion = articleNode.closest('.reader-scroll');
  const records = [];
  const byButton = new WeakMap();
  const restore = [];
  const listeners = [];
  const previousMode = articleNode.getAttribute('data-reader-glossary-mode');
  let currentMode;
  let active = null;
  let pinned = false;
  let hideTimer = null;
  let frame = null;
  let destroyed = false;

  const listen = (node, name, callback, options) => {
    node.addEventListener(name, callback, options);
    listeners.push(() => node.removeEventListener(name, callback, options));
  };

  const tooltip = doc.createElement('div');
  tooltip.className = 'reader-gloss-tooltip';
  tooltip.id = `reader-gloss-tooltip-${++glossarySequence}`;
  tooltip.setAttribute('role', 'tooltip');
  tooltip.setAttribute('data-reader-ignore', '');
  tooltip.hidden = true;
  (portal || doc.body).append(tooltip);

  const register = (term, translation, translationNode, termWrappers = []) => {
    const trigger = doc.createElement('button');
    trigger.className = 'reader-gloss-button';
    trigger.type = 'button';
    trigger.setAttribute('data-reader-ignore', '');
    trigger.setAttribute('aria-label', `Ver tradução: ${term}`);
    trigger.setAttribute('aria-expanded', 'false');
    const symbol = doc.createElement('span');
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = 'i';
    trigger.append(symbol);
    translationNode.before(trigger);
    const oldIgnore = translationNode.getAttribute('data-reader-ignore');
    const oldAriaHidden = translationNode.getAttribute('aria-hidden');
    const alreadyClassed = translationNode.classList.contains('reader-gloss-translation');
    translationNode.classList.add('reader-gloss-translation');
    translationNode.setAttribute('data-reader-ignore', '');
    restore.push(() => {
      trigger.remove();
      if (!alreadyClassed) translationNode.classList.remove('reader-gloss-translation');
      if (oldIgnore == null) translationNode.removeAttribute('data-reader-ignore');
      else translationNode.setAttribute('data-reader-ignore', oldIgnore);
      if (oldAriaHidden == null) translationNode.removeAttribute('aria-hidden');
      else translationNode.setAttribute('aria-hidden', oldAriaHidden);
      for (const wrapper of termWrappers) unwrap(wrapper);
    });
    const record = { term, translation, button: trigger, translationNode };
    records.push(record);
    byButton.set(trigger, record);
  };

  for (const termNode of articleNode.querySelectorAll('[data-translation]')) {
    if (termNode.closest('pre,script,style,svg,math,button,[data-reader-ignore]')) continue;
    const term = termNode.textContent.trim();
    const translation = termNode.getAttribute('data-translation')?.trim();
    if (!term || !translation || termNode.querySelector('[data-translation]')) continue;
    const alreadyClassed = termNode.classList.contains('reader-gloss-term');
    termNode.classList.add('reader-gloss-term');
    const translationNode = doc.createElement('span');
    translationNode.textContent = ` (${translation})`;
    termNode.after(translationNode);
    register(term, translation, translationNode);
    restore.push(() => {
      translationNode.remove();
      if (!alreadyClassed) termNode.classList.remove('reader-gloss-term');
    });
  }

  for (const translationNode of articleNode.querySelectorAll('.ref-translation')) {
    if (translationNode.closest(UNSAFE)) continue;
    const original = translationNode.previousElementSibling;
    const text = translationNode.textContent.trim();
    if (!original?.matches('cite') || !/^\([\s\S]+\)$/.test(text)) continue;
    const alreadyClassed = original.classList.contains('reader-gloss-term');
    original.classList.add('reader-gloss-term');
    register(original.textContent.trim(), text.slice(1, -1).trim(), translationNode);
    restore.push(() => { if (!alreadyClassed) original.classList.remove('reader-gloss-term'); });
  }

  const pairs = Array.isArray(legacyGlossary) ? legacyGlossary : [];
  const knownPairs = new Map(pairs.map(([term, translations]) => [normalize(term), new Set(translations.map(normalize))]));
  const terms = pairs.map(([term]) => term).sort((left, right) => right.length - left.length).map(escapeRegExp).join('|');
  const pattern = terms && new RegExp(`(^|[^\\p{L}\\p{N}_-])(${terms})([”"’']?)(\\s*)\\(([^()]{2,260})\\)`, 'giu');
  for (const block of pattern ? articleNode.querySelectorAll(BLOCKS) : []) {
    if (block.querySelector(BLOCKS) || block.closest('pre,script,style,svg,math,[data-reader-ignore],.reference')) continue;
    const { text, segments } = textSegments(block);
    const matches = [...text.matchAll(pattern)];
    for (const match of matches.reverse()) {
      const [, prefix, term, quote, whitespace, translation] = match;
      if (!knownPairs.get(normalize(term))?.has(normalize(translation))) continue;
      const start = match.index + prefix.length;
      const termEnd = start + term.length;
      const translationStart = termEnd + quote.length;
      const translationEnd = translationStart + whitespace.length + translation.length + 2;
      const from = pointAt(segments, translationStart);
      const to = pointAt(segments, translationEnd, true);
      if (!from || !to || from.node !== to.node || from.node.parentElement.closest('code,a,sup,sub')) continue;
      const translationNode = doc.createElement('span');
      const range = doc.createRange();
      range.setStart(from.node, from.offset);
      range.setEnd(to.node, to.offset);
      range.surroundContents(translationNode);
      const wrappers = wrapTerm(doc, segments, start, termEnd);
      register(term, translation.trim(), translationNode, wrappers);
      restore.push(() => unwrap(translationNode));
    }
  }

  const cancelHide = () => {
    win.clearTimeout(hideTimer);
    hideTimer = null;
  };
  const close = () => {
    cancelHide();
    if (frame != null) win.cancelAnimationFrame(frame);
    frame = null;
    if (active) {
      active.button.setAttribute('aria-expanded', 'false');
      active.button.removeAttribute('aria-describedby');
    }
    tooltip.hidden = true;
    active = null;
    pinned = false;
  };
  const position = () => {
    frame = null;
    if (!active || tooltip.hidden) return;
    const anchor = active.button.getBoundingClientRect();
    const width = win.innerWidth;
    const height = win.innerHeight;
    const visible = scrollRegion?.getBoundingClientRect();
    if (anchor.bottom < (visible?.top ?? 0) || anchor.top > (visible?.bottom ?? height) || anchor.right < 0 || anchor.left > width) {
      close();
      return;
    }
    const gap = 9;
    const margin = 12;
    tooltip.style.maxWidth = `${Math.max(0, Math.min(370, width - margin * 2))}px`;
    tooltip.style.maxHeight = `${Math.max(0, height - margin * 2)}px`;
    const box = tooltip.getBoundingClientRect();
    let left = Math.max(margin, Math.min(anchor.left + anchor.width / 2 - box.width / 2, width - box.width - margin));
    let top = anchor.bottom + gap;
    if (top + box.height > height - margin) top = anchor.top - box.height - gap;
    top = Math.max(margin, Math.min(top, height - box.height - margin));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  };
  const schedulePosition = () => {
    if (active && frame == null) frame = win.requestAnimationFrame(position);
  };
  const show = (record, pin = false) => {
    if (!record || currentMode !== 'tooltip' || destroyed) return;
    cancelHide();
    if (active !== record) {
      close();
      const title = doc.createElement('span');
      title.className = 'reader-gloss-tooltip-term';
      title.textContent = record.term;
      const translation = doc.createElement('span');
      translation.className = 'reader-gloss-tooltip-text';
      translation.textContent = record.translation;
      tooltip.replaceChildren(title, translation);
      active = record;
    }
    pinned ||= pin;
    record.button.setAttribute('aria-describedby', tooltip.id);
    record.button.setAttribute('aria-expanded', 'true');
    tooltip.hidden = false;
    position();
  };
  const scheduleHide = () => {
    cancelHide();
    if (pinned || active?.button === doc.activeElement) return;
    hideTimer = win.setTimeout(close, 150);
  };
  const recordFrom = target => {
    const trigger = target?.closest?.('.reader-gloss-button');
    return trigger && articleNode.contains(trigger) ? byButton.get(trigger) : null;
  };

  listen(articleNode, 'pointerover', event => {
    const record = recordFrom(event.target);
    if (record && event.pointerType !== 'touch' && !record.button.contains(event.relatedTarget)) show(record);
  });
  listen(articleNode, 'pointerout', event => {
    const record = recordFrom(event.target);
    if (record && !record.button.contains(event.relatedTarget)) scheduleHide();
  });
  listen(articleNode, 'focusin', event => show(recordFrom(event.target)));
  listen(articleNode, 'focusout', event => {
    if (recordFrom(event.target)) {
      pinned = false;
      if (!tooltip.contains(event.relatedTarget)) hideTimer = win.setTimeout(close, 150);
    }
  });
  listen(articleNode, 'click', event => {
    const record = recordFrom(event.target);
    if (!record) return;
    event.preventDefault();
    if (active === record && pinned) close();
    else show(record, true);
  });
  listen(tooltip, 'pointerenter', cancelHide);
  listen(tooltip, 'pointerleave', scheduleHide);
  listen(doc, 'pointerdown', event => {
    if (active && !active.button.contains(event.target) && !tooltip.contains(event.target)) close();
  }, true);
  listen(doc, 'keydown', event => {
    if (event.key === 'Escape' && active) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }, true);
  listen(win, 'resize', schedulePosition, { passive: true });
  listen(doc, 'scroll', schedulePosition, { passive: true, capture: true });

  const entries = [...records.reduce((index, record) => {
    const key = `${normalize(record.term)}\u0000${normalize(record.translation)}`;
    const entry = index.get(key);
    if (entry) entry.count += 1;
    else index.set(key, { term: record.term, translation: record.translation, count: 1 });
    return index;
  }, new Map()).values()].sort((left, right) => left.term.localeCompare(right.term, 'pt-BR'));

  const setMode = nextMode => {
    if (destroyed) return;
    close();
    currentMode = nextMode === 'inline' ? 'inline' : 'tooltip';
    articleNode.setAttribute('data-reader-glossary-mode', currentMode);
    for (const record of records) {
      record.button.hidden = currentMode === 'inline';
      if (currentMode === 'tooltip') record.translationNode.setAttribute('aria-hidden', 'true');
      else record.translationNode.removeAttribute('aria-hidden');
    }
  };
  setMode(mode);

  return {
    entries,
    setMode,
    destroy() {
      if (destroyed) return;
      close();
      destroyed = true;
      for (const removeListener of listeners) removeListener();
      for (const restoreNode of restore.reverse()) restoreNode();
      tooltip.remove();
      if (previousMode == null) articleNode.removeAttribute('data-reader-glossary-mode');
      else articleNode.setAttribute('data-reader-glossary-mode', previousMode);
    },
  };
}
