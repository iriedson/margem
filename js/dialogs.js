export function onOutsideClick(dialog, close) {
  const outside = event => {
    if (event.target !== dialog) return false;
    const box = dialog.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  };
  let started = false;
  dialog.addEventListener('pointerdown', event => { started = outside(event); });
  dialog.addEventListener('click', event => { if (started && outside(event)) close(); started = false; });
}

export function guardDialog(dialog) {
  const guard = { extra: () => false, busy: false, ignore: false };
  const values = () => [...dialog.querySelectorAll('form :is(input:not([type=search]),textarea,select)')].filter(field => !field.closest('.label-form') || field.value)
    .map(field => ['checkbox', 'radio'].includes(field.type) ? field.checked : field.value).join('\u0000');
  let initial = null;
  queueMicrotask(() => { initial = values(); });
  const dirty = () => !guard.ignore && dialog.querySelector('form') && (guard.extra() || values() !== initial);
  let notice = null;
  guard.tryClose = () => {
    if (guard.busy) return;
    if (!dirty()) { dialog.close(); return; }
    if (!notice) {
      notice = document.createElement('div');
      notice.className = 'discard-notice';
      notice.setAttribute('role', 'alertdialog');
      notice.setAttribute('aria-label', 'Descartar o que você mudou?');
      notice.innerHTML = '<p>Você ainda não salvou o que mudou aqui.</p><div><button type="button" class="danger-text">Descartar</button><button type="button" class="primary-button">Continuar editando</button></div>';
      const [discard, keep] = notice.querySelectorAll('button');
      discard.addEventListener('click', () => dialog.close());
      keep.addEventListener('click', () => { notice.remove(); notice = null; });
      dialog.append(notice);
      keep.focus();
    }
  };
  dialog.addEventListener('cancel', event => { event.preventDefault(); guard.tryClose(); });
  onOutsideClick(dialog, guard.tryClose);
  return guard;
}
