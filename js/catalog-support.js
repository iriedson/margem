import { kindName, kindOf, megas } from './catalog-files.js';

const LAST = 'margem-ultimo-apoio';
const TYPES = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', avif: 'avif', svg: 'svg+xml', bmp: 'bmp' };
const safeURL = value => /^https?:\/\//i.test(value || '') ? value : null;

const asDataURL = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('Não foi possível abrir este arquivo.'));
  reader.readAsDataURL(blob);
});
function decode(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}
function cleanPage(source) {
  const page = new DOMParser().parseFromString(source, 'text/html');
  for (const node of page.querySelectorAll('script,iframe,frame,object,embed,base,form,meta[http-equiv],link')) node.remove();
  for (const node of page.querySelectorAll('*')) for (const { name, value } of [...node.attributes]) if (/^on/i.test(name) || /^\s*javascript:/i.test(value)) node.removeAttribute(name);
  for (const link of page.querySelectorAll('a[href]')) {
    const address = link.getAttribute('href');
    if (address.startsWith('#')) link.setAttribute('href', `about:srcdoc${address}`); else { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  }
  for (const node of page.querySelectorAll('[src],[srcset],[poster]')) {
    node.removeAttribute('srcset');
    for (const name of ['src', 'poster']) if (node.hasAttribute(name) && !/^\s*data:/i.test(node.getAttribute(name))) node.removeAttribute(name);
  }
  return `<!doctype html>${page.documentElement.outerHTML}`;
}

export function createSupportView(container, app) {
  const { esc, icon } = app;
  let session = 0, pdf = null, last = {};
  try { last = JSON.parse(localStorage.getItem(LAST)) || {}; } catch {}

  function initial(item) {
    if (!matchMedia('(min-width:881px)').matches) return null;
    return (item.support.find(file => file.file === last[item.id]) || item.support.find(file => kindOf(file.name)) || item.support[0])?.file || null;
  }

  async function open(item, id) {
    if (await close() === false) return;
    const current = ++session, file = item.support.find(other => other.file === (id || initial(item)));
    container.innerHTML = `<div class="support-shell ${id ? 'is-open' : ''}">
      <aside class="support-list"><h2>Material de apoio</h2><ul>${item.support.map(other => `<li><a href="#support/${item.id}/${esc(other.file)}" data-part ${other === file ? 'aria-current="page"' : ''}><strong>${esc(other.name)}</strong><small>${kindName(other.name)} · ${megas(other.size)}</small></a></li>`).join('')}</ul>
        <button type="button" class="secondary-button" data-add>${icon('plus')}Adicionar material</button></aside>
      <section class="support-content" aria-label="${esc(file?.name || 'Material')}"></section></div>`;
    const add = container.querySelector('[data-add]'), label = add.innerHTML;
    const free = () => { add.disabled = false; add.innerHTML = label; };
    add.addEventListener('click', () => app.add(item.id, { start: () => { add.disabled = true; add.textContent = 'Enviando…'; }, progress: text => { add.textContent = text; }, fail: failure => { free(); app.toast(failure.message); } }));
    if (!file) return;
    last[item.id] = file.file;
    try { localStorage.setItem(LAST, JSON.stringify(last)); } catch {}

    const section = container.querySelector('.support-content'), link = safeURL(file.url), kind = kindOf(file.name);
    section.innerHTML = `<header class="support-bar"><a href="#support/${item.id}" data-part class="support-back">${icon('back')}Materiais</a><strong>${esc(file.name)}</strong>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>Abrir no Drive</span></a>` : ''}</header><div class="support-body"></div>`;
    const body = section.querySelector('.support-body');
    const load = progress => app.files.support(item.id, file.file, progress);
    const message = (text, action = '') => { body.innerHTML = `<div class="support-message"><p role="status">${esc(text)}</p>${action}</div>`; return body.querySelector('p'); };
    if (!kind) {
      message('Este formato não abre dentro da Margem.', `<div>${link ? `<a class="primary-button" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Abrir no Google Drive</a>` : ''}<button type="button" class="secondary-button">${icon('download')}Baixar</button></div>`);
      const button = body.querySelector('button');
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          const address = URL.createObjectURL(new Blob([await load()])), anchor = Object.assign(document.createElement('a'), { href: address, download: file.name });
          anchor.click();
          setTimeout(() => URL.revokeObjectURL(address), 60000);
        } catch (failure) { app.toast(failure.message); } finally { button.disabled = false; }
      });
      return;
    }
    if (kind === 'pdf') {
      const save = (place, { pdfPage, notes }) => app.save(place, { ...(pdfPage ? { pdfPage } : {}), ...(notes === undefined ? {} : { notes }) });
      pdf = await app.files.reader({ container: body, save, load: (_, progress) => load(progress) });
      if (current !== session) { pdf = null; return; }
      await pdf.open({ id: file.state, hasText: true, pdf: { url: link } }, { ...app.state(file.state), status: 'done' });
      return;
    }
    const status = message('Abrindo…');
    try {
      const bytes = await load(part => { status.textContent = `Baixando… ${Math.round(part * 100)}%`; });
      if (current !== session) return;
      if (kind === 'image') {
        const image = new Image();
        image.alt = file.name;
        image.src = await asDataURL(new Blob([bytes], { type: `image/${TYPES[file.name.split('.').pop().toLowerCase()]}` }));
        if (current === session) { body.replaceChildren(image); body.classList.add('is-image'); }
      } else if (kind === 'page') {
        const frame = document.createElement('iframe');
        frame.title = file.name;
        frame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
        frame.srcdoc = cleanPage(decode(bytes));
        body.replaceChildren(frame);
      } else {
        const text = document.createElement('pre');
        text.textContent = decode(bytes);
        text.tabIndex = 0;
        body.replaceChildren(text);
      }
    } catch (failure) { if (current === session) message(failure.message); }
  }

  async function close() {
    if (pdf && await pdf.close() === false) return false;
    pdf = null;
    session++;
    container.replaceChildren();
    return true;
  }
  return { open, close };
}
