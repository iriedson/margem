const IGNORED_TEXT = [
  'svg', 'script', 'style', 'button', 'input', 'textarea', 'select', 'template',
  '.line-number', '.page-label', '.page-inline', '[data-reader-ignore]',
  '.reader-gloss-translation', '.reader-gloss-button', '.reader-gloss-tooltip',
  '.ref-translation',
].join(',');

const CONTEXT_LENGTH = 80;
const MAX_QUOTE_LENGTH = 20000;

export function buildTextIndex(root) {
  const document = root.ownerDocument;
  const filter = document.defaultView?.NodeFilter || { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 };
  const nodes = [];
  const entries = new Map();
  const parts = [];
  let length = 0;
  const walker = document.createTreeWalker(root, filter.SHOW_TEXT, {
    acceptNode(node) {
      return node.data.length && !node.parentElement?.closest(IGNORED_TEXT)
        ? filter.FILTER_ACCEPT : filter.FILTER_REJECT;
    },
  });
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const entry = { node, start: length, end: length + node.data.length };
    nodes.push(entry);
    entries.set(node, entry);
    parts.push(node.data);
    length = entry.end;
  }
  const text = parts.join('');

  function pointOffset(container, offset) {
    if (container !== root && !root.contains(container)) return null;
    const entry = entries.get(container);
    if (entry) return entry.start + Math.max(0, Math.min(container.data.length, offset));
    const probe = document.createRange();
    for (const candidate of nodes) {
      probe.selectNodeContents(candidate.node);
      try {
        if (probe.comparePoint(container, offset) <= 0) return candidate.start;
      } catch {
        return null;
      }
    }
    return text.length;
  }

  return { root, text, nodes, pointOffset };
}

export function anchorFromRange(index, range) {
  if (!range || range.collapsed) return null;
  const start = index.pointOffset(range.startContainer, range.startOffset);
  const end = index.pointOffset(range.endContainer, range.endOffset);
  if (start === null || end === null || end <= start || end - start > MAX_QUOTE_LENGTH) return null;
  const quote = index.text.slice(start, end);
  if (!quote.trim()) return null;
  return {
    quote,
    prefix: index.text.slice(Math.max(0, start - CONTEXT_LENGTH), start),
    suffix: index.text.slice(end, end + CONTEXT_LENGTH),
    start,
    end,
  };
}

function commonPrefix(first, second) {
  let length = 0;
  while (length < first.length && length < second.length && first[length] === second[length]) length++;
  return length;
}

function commonSuffix(first, second) {
  let length = 0;
  while (length < first.length && length < second.length
    && first[first.length - 1 - length] === second[second.length - 1 - length]) length++;
  return length;
}

function rangeAt(index, start, end) {
  if (start < 0 || end <= start || end > index.text.length) return null;
  const first = index.nodes.find(entry => entry.start <= start && entry.end > start);
  const last = index.nodes.find(entry => entry.start < end && entry.end >= end);
  if (!first || !last || !index.root.contains(first.node) || !index.root.contains(last.node)) return null;
  const range = index.root.ownerDocument.createRange();
  range.setStart(first.node, start - first.start);
  range.setEnd(last.node, end - last.start);
  return range;
}

export function resolveAnchor(index, annotation) {
  const quote = annotation?.quote;
  if (typeof quote !== 'string' || !quote.trim() || quote.length > MAX_QUOTE_LENGTH) return null;
  const { start, end } = annotation;
  if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start
    && index.text.slice(start, end) === quote) return rangeAt(index, start, end);

  const prefix = typeof annotation.prefix === 'string' ? annotation.prefix : '';
  const suffix = typeof annotation.suffix === 'string' ? annotation.suffix : '';
  const expected = Number.isInteger(start) && start >= 0 ? start : null;
  let best = null;
  let ambiguous = false;
  let count = 0;
  let position = index.text.indexOf(quote);
  while (position !== -1) {
    count++;
    const before = index.text.slice(Math.max(0, position - prefix.length), position);
    const after = index.text.slice(position + quote.length, position + quote.length + suffix.length);
    const context = commonSuffix(before, prefix) + commonPrefix(after, suffix);
    const complete = Number(!!prefix && before === prefix) + Number(!!suffix && after === suffix);
    const distance = expected === null ? 0 : Math.abs(position - expected);
    const candidate = { position, context, complete, distance };
    const better = !best || context > best.context
      || (context === best.context && complete > best.complete)
      || (context === best.context && complete === best.complete && distance < best.distance);
    if (better) {
      best = candidate;
      ambiguous = false;
    } else if (context === best.context && complete === best.complete && distance === best.distance) {
      ambiguous = true;
    }
    position = index.text.indexOf(quote, position + 1);
  }
  if (!best || ambiguous || (count > 1 && best.context === 0)) return null;
  return rangeAt(index, best.position, best.position + quote.length);
}

export function rangesForAnnotations(index, annotations = []) {
  const ranges = new Map();
  for (const annotation of annotations) {
    const range = resolveAnchor(index, annotation);
    if (range) ranges.set(annotation.id, range);
  }
  return ranges;
}

export function revealRange(range) {
  if (!range) return null;
  const first = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  const last = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
  for (const node of [first, last]) {
    for (let parent = node; parent; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS') parent.open = true;
    }
  }
  return first;
}
