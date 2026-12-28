export const LANGUAGES = [['pt', 'Português'], ['en', 'Inglês'], ['es', 'Espanhol'], ['fr', 'Francês'], ['it', 'Italiano'], ['de', 'Alemão'], ['ca', 'Catalão'], ['la', 'Latim'], ['ru', 'Russo'], ['zh', 'Chinês'], ['ja', 'Japonês'], ['ar', 'Árabe']];

export function languageName(code) {
  const known = LANGUAGES.find(([id]) => id === code);
  if (known) return known[1];
  try { const name = new Intl.DisplayNames(['pt-BR'], { type: 'language' }).of(code); return name[0].toUpperCase() + name.slice(1); } catch { return code; }
}

const extension = name => (String(name).match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
const KINDS = { pdf: 'pdf', html: 'page', htm: 'page', txt: 'text', md: 'text', csv: 'text', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', avif: 'image', svg: 'image', bmp: 'image' };
const NAMES = { pdf: 'PDF', page: 'Página HTML', text: 'Texto simples', image: 'Imagem' };
export const kindOf = name => KINDS[extension(name)] || null;
export const opensHere = name => Boolean(kindOf(name));
export const kindName = name => NAMES[kindOf(name)] || (extension(name) ? `Arquivo ${extension(name).toUpperCase()}` : 'Arquivo');
export const megas = bytes => bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;

const COMMON = {
  pt: 'não uma são os das dos pela pelo também foi mais ou seu sua à às em com', en: 'the and of to is that with for are this from by was which be', es: 'el los las una con por como del es más y en pero son se',
  fr: 'le les des est une dans pour que qui sur avec par ce aux et', it: 'il della che di per una sono nel alla gli non più degli è', de: 'der die und das ist nicht mit den von zu ein eine auf für',
};
export function guessLanguage(text, declared = '') {
  const count = new Map();
  for (const word of String(text).toLowerCase().match(/\p{L}+/gu)?.slice(0, 4000) || []) count.set(word, (count.get(word) || 0) + 1);
  const [best, second] = Object.entries(COMMON).map(([code, words]) => [code, words.split(' ').reduce((sum, word) => sum + (count.get(word) || 0), 0)]).sort((a, b) => b[1] - a[1]);
  if (best[1] >= 5 && best[1] > second[1] * 1.2) return best[0];
  const code = String(declared).toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.some(([id]) => id === code) ? code : 'pt';
}

const USES = { text: 'Texto para leitura', original: 'PDF da leitura', reading: 'Fichamento', payload: 'Texto para IA', image: 'Imagem do texto', support: 'Material de apoio' };
export const useName = use => USES[use];
export function usesOf(name) {
  const kind = kindOf(name);
  if (kind === 'pdf') return ['original', 'support'];
  if (kind === 'page') return ['text', 'reading', 'support'];
  if (kind === 'image') return ['image', 'support'];
  return extension(name) === 'xml' ? ['payload', 'support'] : ['support'];
}

export async function classify(chosen, files, maxSize) {
  const result = [...chosen];
  for (const file of files) {
    if (file.size > maxSize) throw new Error(`“${file.name}” tem ${megas(file.size)}. O limite para enviar por aqui é 20 MB. Salve a leitura e coloque o arquivo na pasta dela no Google Drive.`);
    if (!file.size) throw new Error(`“${file.name}” está vazio.`);
    const [first] = usesOf(file.name), entry = { file, use: first };
    if (first === 'text') {
      const page = new DOMParser().parseFromString(await file.text(), 'text/html');
      entry.wanted = [...page.querySelectorAll('img[src]')].map(img => localPath(img.getAttribute('src'))).filter(Boolean);
      for (const node of page.querySelectorAll('script,style')) node.remove();
      entry.language = guessLanguage(page.body.textContent, page.documentElement.lang);
      if (/^fichamento\.html?$/i.test(file.name)) entry.use = 'reading';
    }
    if (['original', 'payload'].includes(first) && result.some(item => item.use === first)) entry.use = 'support';
    result.push(entry);
  }
  for (const entry of result.slice(chosen.length)) if (entry.use === 'image' && !imagePath(entry, result)) entry.use = 'support';
  return result;
}

function localPath(value) {
  try {
    const path = decodeURIComponent(value.split(/[?#]/)[0]).replace(/^(\.\/)+/, '');
    return path && !/^([a-z]+:|\/)|\.\./i.test(path) ? path : '';
  } catch { return ''; }
}
const imagePath = ({ file }, chosen) => chosen.filter(item => item.use === 'text').flatMap(item => item.wanted).find(path => path.split('/').pop() === file.name);

export function toSend(chosen) {
  const seen = new Set();
  for (const { use, language, file } of chosen) {
    const key = use === 'text' ? `text:${language}` : ['image', 'support'].includes(use) ? `${use}:${file.name}` : use;
    if (seen.has(key)) throw new Error(use === 'text' ? `Há dois textos em ${languageName(language).toLowerCase()}. Mude o idioma ou o uso de um deles.` : key.includes(':') ? `Há dois arquivos com o nome “${file.name}”.` : `Há dois arquivos como “${USES[use]}”. Mude o uso de um deles.`);
    seen.add(key);
  }
  const role = { text: 'translation' };
  return chosen.map(item => ({
    role: role[item.use] || item.use, file: item.file, ...(item.use === 'text' ? { language: item.language } : {}),
    ...(item.use === 'support' ? { path: item.file.name.replace(/^\.+/, '') } : item.use === 'image' ? { path: imagePath(item, chosen) || `assets/${item.file.name}` } : {}),
  })).sort((a, b) => (b.role === 'image') - (a.role === 'image'));
}
