import { ArticleReader } from './reader.js';
import { DocumentEditor } from './documents.js';
import { PayloadEditor } from './payload.js';
import { openModelSettings } from './model-panel.js';
import { apiFetch, capabilities, files, offline, start } from './data.js';
import { hasFiles, facetsOf, matches, countOptions, cleanSelection, searchText, matchesQuery, marksOf, suggestedOrder, isRoute, statusPatch } from './catalog.js';
import { createCatalogPanels } from './catalog-panels.js';
import { createCatalogHome } from './catalog-home.js';
import { createSupportView } from './catalog-support.js';
import { createLinksView } from './links-view.js';
import { createMapsView } from './maps-view.js';
import { kindsOf } from './links.js';
import { onOutsideClick } from './dialogs.js';

const paths={idea:'<path d="M9 18h6M10 21h4M8 15a6.500 6.500 0 1 1 8 0c-.7.6-1 1.200-1 2H9c0-.8-.3-1.400-1-2Z"/>',transfer:'<path d="M8 20V5M4 9l4-4 4 4M16 4v15m-4-4 4 4 4-4"/>',select:'<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8.500 12l2.500 2.500 4.500-5"/>',map:'<rect x="3" y="9.500" width="6" height="5" rx="1.500"/><rect x="15" y="3.500" width="6" height="4.500" rx="1.500"/><rect x="15" y="16" width="6" height="4.500" rx="1.500"/><path d="M9 12h2.500c2 0 .500-6 3.500-6M11.500 12c2 0 .500 6.300 3.500 6.300"/>',undo:'<path d="M9 7 4 12l5 5M4.500 12H15a5 5 0 0 1 0 10h-2" transform="translate(0 -2)"/>',trash:'<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13"/>',graph:'<circle cx="6" cy="6" r="2.500"/><circle cx="18" cy="8" r="2.500"/><circle cx="10" cy="18" r="2.500"/><path d="M8.500 6.500 15.500 7.600M7 8.400l2.200 7.200M16.500 10l-5 6"/>',minus:'<path d="M5 12h14"/>',fit:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',swap:'<path d="M7 4v16m-4-4 4 4 4-4M17 20V4m-4 4 4-4 4 4"/>',clip:'<path d="m20 11-8.500 8.500a5 5 0 0 1-7-7L13 4a3.500 3.500 0 0 1 5 5l-8.500 8.500a1.800 1.800 0 0 1-2.600-2.600L14.500 7.500"/>',back:'<path d="M20 12H5m5-5-5 5 5 5"/>',grip:'<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" stroke-width="2.6"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',tag:'<path d="M3 12V4h8l10 10-8 8L3 12Z"/><path d="M7.500 8.500h.01" stroke-width="2.400"/>',route:'<circle cx="6" cy="5" r="2.500"/><circle cx="18" cy="19" r="2.500"/><path d="M8.500 5H15a3.500 3.500 0 0 1 0 7H9a3.500 3.500 0 0 0 0 7h6.500"/>',next:'<path d="m9 6 6 6-6 6"/>',link:'<path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6L11.500 7M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l1.500-1.500"/>',up:'<path d="m6 15 6-6 6 6"/>',upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 20h16"/>',down:'<path d="m6 9 6 6 6-6"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',filter:'<path d="M4 6h16M7 12h10M10 18h4"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 20h16"/>',book:'<path d="M4 4h13a3 3 0 0 1 3 3v14H7a3 3 0 0 1-3-3V4Z"/><path d="M4 17h16M8 4v13M11 8h5M11 11h5"/>',library:'<path d="M4 4v16M9 4v16M14 4v16M18 5l3 14"/>',clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',star:'<path d="m12 3 2.8 5.7 6.3.9-4.55 4.43 1.07 6.27L12 17.34l-5.62 2.96 1.07-6.27L2.9 9.6l6.3-.9L12 3Z"/>',check:'<path d="m5 12 4 4L19 6"/><circle cx="12" cy="12" r="9"/>',folder:'<path d="M3 7V5h7l2 3h9v12H3V7Z"/>',plus:'<path d="M12 5v14M5 12h14"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 6.1A8 8 0 0 1 20 12M4 12a8 8 0 0 0 13.9 5.9"/>',moon:'<path d="M20.5 14.5A9 9 0 0 1 9.5 3.5a9 9 0 1 0 11 11Z"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',arrow:'<path d="M4 12h15m-5-5 5 5-5 5"/>',external:'<path d="M14 3h7v7M21 3l-9 9M10 4H4v16h16v-6"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',file:'<path d="M6 3h8l4 4v14H6V3Z"/><path d="M14 3v5h4M9 12h6M9 16h6"/>',edit:'<path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-4-4L5 15l-1 5Z"/>'};
const icon=(name)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||paths.book}</svg>`;
const $=(id)=>document.getElementById(id);
const esc=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statusNames={unread:'Ainda não lido',reading:'Em leitura',done:'Concluído'};
const colors=['#2e624b','#b07b43','#6f6a9c','#547c92','#b46767','#7d8b58'];
let library={articles:[],state:{groups:[],articles:{},settings:{theme:'light',fontSize:19,fontFamily:'serif',lineHeight:1.8}}};
let filter='all',groupFilter=null,query='',sort='newest',view='grid',currentArticle=null,loading=false,groupEditing=null,groupColor=colors[0],organizing=null,pendingOrganize=null,toastTimer=null,routeToken=0,hasLoaded=false,activeDocument=null,selection={},panelOpen=false,shown=0,catalogSeen=false,documentReturnHash='',pdfReader=null,currentPdf=null,currentLanguage=null,currentSupport=null,arrival=null;
const openFacets=new Map();
try{view=localStorage.getItem('margem-library-view')||'grid';if(!['grid','list'].includes(view))view='grid';const theme=localStorage.getItem('margem-theme');if(['light','dark'].includes(theme))document.body.dataset.theme=theme}catch{}
const defaults=()=>({favorite:false,groups:[],status:'unread',progress:0,scroll:0,position:null,notes:'',annotations:[],lastReadAt:null});
const articleState=(id)=>({...defaults(),...library.state.articles[id]});
const getArticle=(id)=>library.articles.find(a=>a.id===id);
const safeColor=(c)=>/^#[0-9a-f]{6}$/i.test(c)?c:colors[0];
const minutes=(n)=>{n=Math.max(1,Number(n)||1);if(n<60)return `${n} min de leitura`;return `${Math.floor(n/60)} h${n%60?' '+(n%60)+' min':''} de leitura`};
const shortAuthors=(a)=>String(a||'Autoria não informada').replace(/[∗*]/g,'').replace(/\s+/g,' ').trim();
const PAGE=40;
const noun=(n)=>capabilities.catalog?(n===1?'leitura':'leituras'):(n===1?'artigo':'artigos');
const title=(a)=>a.title||a.filename.replace(/\.html?$/i,'');
const pct=(id)=>Math.round(Math.max(0,Math.min(1,articleState(id).progress||0))*100);
const openHelp=()=>{$('import-list').hidden=!capabilities.catalog;$('help-dialog').showModal()};
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3800)}
async function api(path,options={}){const res=await apiFetch(path,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});let result;try{result=await res.json()}catch{throw new Error('A biblioteca não respondeu como esperado. Tente atualizar.')}if(!res.ok)throw new Error(result.error||'Não foi possível salvar a alteração.');return result}
function setSettings(settings){library.state.settings={...library.state.settings,...settings};applyTheme();try{localStorage.setItem('margem-theme',library.state.settings.theme)}catch{}}
function applyTheme(){document.body.dataset.theme=library.state.settings.theme||'light';const dark=document.body.dataset.theme==='dark';$('theme-toggle').innerHTML=icon(dark?'sun':'moon');$('theme-toggle').setAttribute('aria-label',dark?'Ativar tema claro':'Ativar tema escuro')}
async function loadLibrary({quiet=false}={}){if(loading||orderJob||orderSaving||itemSaves)return;loading=true;if(!quiet)$('refresh').classList.add('is-refreshing');try{const result=await api(quiet?'/api/library':'/api/library?atualizar=1');if(itemSaves)Object.assign(result,{links:library.links,maps:library.maps,kinds:library.kinds});library=result;library.state||={};library.state.groups||=[];library.state.articles||={};library.state.settings||={theme:'light',fontSize:19,fontFamily:'serif',lineHeight:1.8};hasLoaded=true;setSettings(library.state.settings);$('library-error').hidden=!result.warnings?.length;if(result.warnings?.length)$('library-error').textContent=result.warnings.join(' ');$('connection-label').textContent=`${capabilities.catalog?'Biblioteca':'artigos'} · ${library.articles.length} ${noun(library.articles.length)}`;$('sync-label').textContent='Atualizada às '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});if(groupFilter&&!library.state.groups.some(g=>g.id===groupFilter)){groupFilter=null;filter='all'}render();}catch(e){$('library-error').textContent=e.message+` Use “${capabilities.refreshLabel}” para tentar novamente.`;$('library-error').hidden=false;$('connection-label').textContent='Biblioteca indisponível';if(!hasLoaded){$('article-list').replaceChildren();$('results-count').textContent='Não foi possível carregar os artigos.'}}finally{loading=false;$('refresh').classList.remove('is-refreshing')}}
function countFor(key){if(key==='annotated')return library.articles.filter(a=>articleState(a.id).annotations.length||articleState(a.id).notes.trim()).length;if(key==='all')return library.articles.length;if(key==='favorite')return library.articles.filter(a=>articleState(a.id).favorite).length;if(key==='ungrouped')return library.articles.filter(a=>!articleState(a.id).groups.length).length;return library.articles.filter(a=>articleState(a.id).status===key).length}
function navButton(key,label,glyph){return `<button class="nav-button ${filter===key&&!groupFilter?'active':''}" data-filter="${key}" ${filter===key&&!groupFilter?'aria-current="page"':''}>${icon(glyph)}<span>${label}</span><span class="nav-count">${countFor(key)}</span></button>`}
function renderNav(){$('primary-nav').innerHTML=navButton('all','Todos os artigos','library')+navButton('reading','Em leitura','clock')+navButton('favorite','Favoritos','star')+navButton('done','Concluídos','check')+navButton('annotated','Com anotações','edit')+navButton('ungrouped','Sem grupo','folder');$('groups-nav').innerHTML=library.state.groups.map(g=>`<div class="group-nav-row"><button class="nav-button ${groupFilter===g.id?'active':''}" data-group-filter="${esc(g.id)}" ${groupFilter===g.id?'aria-current="page"':''}><span class="group-dot" style="--group-color:${safeColor(g.color)}"></span><span class="nav-name" title="${esc(g.name)}">${esc(g.name)}</span><span class="nav-count">${library.articles.filter(a=>articleState(a.id).groups.includes(g.id)).length}</span></button><button class="icon-button group-edit" data-edit-group="${esc(g.id)}" title="Editar grupo" aria-label="Editar grupo ${esc(g.name)}">${icon('more')}</button></div>`).join('');$('groups-hint').hidden=library.state.groups.length>0;}
const currentGroup=()=>library.state.groups.find(g=>g.id===groupFilter);
function baseArticles(){
 return library.articles.filter(a=>{
  const s=articleState(a.id);
  if(groupFilter&&!s.groups.includes(groupFilter))return false;
  if(filter==='favorite'&&!s.favorite)return false;
  if(filter==='annotated'&&!marksOf(s).length&&!s.notes.trim())return false;
  if(filter==='ungrouped'&&s.groups.length)return false;
  if(['reading','done'].includes(filter)&&s.status!==filter)return false;
  return !query||matchesQuery(searchText(a,s,library.state.groups,library.filters),query);
 });
}
function sortArticles(articles){
 if(sort==='suggested')return suggestedOrder(articles,articleState,library.filters||[]);
 const time=value=>Date.parse(value)||0;
 const compare={
  title:(a,b)=>title(a).localeCompare(title(b),'pt-BR'),
  duration:(a,b)=>(a.hasText===false)-(b.hasText===false)||(a.readingMinutes||0)-(b.readingMinutes||0),
  'recently-read':(a,b)=>time(articleState(b.id).lastReadAt)-time(articleState(a.id).lastReadAt),
  newest:(a,b)=>time(b.addedAt||b.modifiedAt)-time(a.addedAt||a.modifiedAt),
 }[sort];
 return [...articles].sort(compare);
}
function setSort(value){sort=value;$('sort').value=value}
const painted=new Map();
function paint(id,html){if(painted.get(id)===html)return;painted.set(id,html);$(id).innerHTML=html}
function renderFilters(base){
 const on=capabilities.catalog;
 for(const option of $('sort').querySelectorAll('[value=suggested]'))option.hidden=option.disabled=!on;
 for(const id of ['filter-toggle','manage-filters'])$(id).hidden=!on;
 $('filter-panel').hidden=!on||!panelOpen;
 if(!on)return;
 if(!catalogSeen){
  catalogSeen=true;setSort('suggested');
  $('search').placeholder='Buscar título, autor, tema ou nota…';
 }
 $('connection-label').textContent='';
 const facets=facetsOf(library.filters||[]);
 selection=cleanSelection(selection,facets);
 const chosen=facets.flatMap(f=>f.options.filter(o=>selection[f.key]?.includes(o.id)).map(o=>[f,o]));
 $('filter-toggle').setAttribute('aria-expanded',String(panelOpen));
 paint('filter-toggle',`${icon('filter')}Filtros${chosen.length?` (${chosen.length})`:''}`);
 paint('active-filters',chosen.map(([f,o])=>`<button type="button" class="filter-tag" data-facet="${esc(f.key)}" data-option="${esc(o.id)}" aria-label="Retirar filtro ${esc(f.name)}: ${esc(o.name)}">${esc(o.name)}${icon('close')}</button>`).join('')+(chosen.length>1?'<button type="button" class="text-button" data-clear-filters>Limpar filtros</button>':''));
 if(!panelOpen)return;
 const focused=document.activeElement?.closest('#filter-panel')&&document.activeElement.value;
 paint('filter-options',facets.map((f,i)=>{const counts=countOptions(base,articleState,selection,f);const picked=selection[f.key]?.length||0;const open=openFacets.get(f.key)??(i<4||picked>0);return `<details data-facet-name="${esc(f.key)}" ${open?'open':''}><summary>${esc(f.name)}${picked?` (${picked})`:''}</summary><div class="filter-options" role="group" aria-label="${esc(f.name)}">${f.options.map(o=>`<label class="filter-option"><input type="checkbox" data-facet="${esc(f.key)}" value="${esc(o.id)}" ${selection[f.key]?.includes(o.id)?'checked':''}><span>${esc(o.name)} <small>${counts[o.id]}</small></span></label>`).join('')}</div></details>`}).join(''));
 const total=base.filter(a=>matches(a,articleState(a.id),selection)).length;
 $('filter-done').textContent=total===1?'Ver 1 leitura':`Ver ${total} leituras`;
 if(focused)$('filter-options').querySelector(`input[value="${CSS.escape(focused)}"]`)?.focus();
}
function toggleOption(key,option){const chosen=selection[key]||[];selection={...selection,[key]:chosen.includes(option)?chosen.filter(id=>id!==option):[...chosen,option]};shown=0;render()}
function renderFeatured(){const readable=library.articles;const enabled=filter==='all'&&!groupFilter&&!query&&readable.length>0;$('featured').hidden=!enabled;if(!enabled)return;const reading=readable.filter(a=>articleState(a.id).status==='reading').sort((a,b)=>(Date.parse(articleState(b.id).lastReadAt)||0)-(Date.parse(articleState(a.id).lastReadAt)||0));const a=reading[0]||readable.find(a=>articleState(a.id).status==='unread')||readable[0];const s=articleState(a.id),resume=s.status==='reading';const mono=(title(a).match(/[A-Za-zÀ-ÿ]/)||['A'])[0].toUpperCase();paint('featured',`<div><div class="featured-eyebrow">${icon(resume?'clock':'book')} ${resume?'Seu ponto de partida está aqui':'Sua próxima leitura'}</div><h2>${esc(title(a))}</h2><p class="featured-authors">${esc(shortAuthors(a.authors))}</p><div class="featured-details"><span>${icon('clock')}${minutes(a.readingMinutes)}</span><span>${icon('file')}${a.isTranslation===false?'Texto original em português':'Tradução em português'}</span></div><div class="featured-actions"><button class="primary-button" data-open-article="${esc(a.id)}">${resume?'Continuar leitura':s.status==='done'?'Reler artigo':'Começar a ler'}${icon('arrow')}</button>${resume?`<span class="featured-progress">${pct(a.id)}% lido · seu progresso está salvo</span>`:''}</div></div><div class="featured-cover" aria-hidden="true"><span class="cover-number">ARTIGO / ${String(readable.indexOf(a)+1).padStart(2,'0')}</span><span class="cover-monogram">${esc(mono)}</span><span class="cover-label">IDEIAS MERECEM<br>UMA BOA MARGEM.</span><span class="cover-bottom"></span></div>`)}
function offlineButton(id){const state=offline?.status(id);if(!state)return '';return `<button data-offline="${esc(id)}" class="offline-${state}" ${state==='baixando'?'disabled':''}>${icon(state==='pronto'?'check':'download')}${({pronto:'Disponível offline',desatualizado:'Atualizar cópia offline',parcial:'Baixar também o que falta',baixando:'Baixando…',ausente:'Baixar para ler offline'})[state]}</button>`}
const groupBadges=(s)=>s.groups.map(id=>library.state.groups.find(g=>g.id===id)).filter(Boolean).map(g=>`<span class="group-badge"><span class="group-dot" style="--group-color:${safeColor(g.color)}"></span><span>${esc(g.name)}</span></span>`).join('');
function card(a){const s=articleState(a.id),progress=pct(a.id);const excerpt=a.subtitle||a.excerpt||'';return `<article class="article-card" data-article-id="${esc(a.id)}"><div class="card-top"><span class="article-type">${icon('file')}${a.isTranslation===false?'DOCUMENTO EM PORTUGUÊS':'ARTIGO TRADUZIDO'}</span><button class="icon-button favorite-button ${s.favorite?'is-favorite':''}" data-favorite="${esc(a.id)}" aria-label="${s.favorite?'Remover dos favoritos':'Adicionar aos favoritos'}" aria-pressed="${!!s.favorite}">${icon('star')}</button></div><button class="card-title" data-open-article="${esc(a.id)}">${esc(title(a))}</button><p class="card-authors">${esc(shortAuthors(a.authors))}</p>${excerpt?`<p class="card-excerpt">${esc(excerpt)}</p>`:''}<div class="card-tags">${groupBadges(s)}</div><div class="card-meta"><span>${icon('clock')}${minutes(a.readingMinutes)}</span>${s.annotations.length?`<span class="card-note-count">${icon('edit')}${s.annotations.length} ${s.annotations.length===1?'trecho':'trechos'}</span>`:''}<span class="status-badge ${s.status}">${s.status==='reading'?progress+'% lido':statusNames[s.status]||statusNames.unread}</span></div>${s.status!=='unread'?`<div class="progress-track" aria-label="${progress}% lido"><div class="progress-fill" style="--progress:${progress}%"></div></div>`:''}<div class="card-documents"><button data-open-document="${esc(a.id)}:fichamento">${icon('edit')}Fichamento</button><button data-open-document="${esc(a.id)}:conteudo-llm">${icon('file')}Conteúdo para LLM</button>${a.summaryUrl?`<button data-open-document="${esc(a.id)}:resumo">${icon('file')}Resumo anterior</button>`:''}${offlineButton(a.id)}</div><div class="card-actions"><button class="card-open" data-open-article="${esc(a.id)}">${s.status==='reading'?'Continuar leitura':s.status==='done'?'Reler artigo':'Ler artigo'}${icon('arrow')}</button><button class="icon-button" data-organize="${esc(a.id)}" aria-label="Organizar artigo ${esc(title(a))}" title="Organizar artigo">${icon('more')}</button></div></article>`}
function emptyState(){let heading='Um espaço para suas próximas leituras',message='Salve seus artigos em HTML na pasta artigos. Eles aparecerão aqui, prontos para organizar e ler.',action='<button class="secondary-button" data-help>Como adicionar artigos</button>';if(query){heading='Nenhum artigo encontrado';message='Tente outro título, autor ou nome de grupo.';action='<button class="secondary-button" data-clear>Limpar busca</button>'}else if(groupFilter){heading='Este grupo está esperando boas ideias';message='Use o menu de um artigo na biblioteca para adicioná-lo a este grupo.';action='<button class="secondary-button" data-show-all>Ver todos os artigos</button>'}else if(filter==='annotated'){heading='Suas ideias ganham uma margem';message='Destaque trechos e acrescente notas enquanto lê. Os artigos anotados aparecerão aqui.';action='<button class="secondary-button" data-show-all>Escolher uma leitura</button>'}else if(filter==='favorite'){heading='Guarde as leituras que importam';message='Toque na estrela de um artigo para encontrá-lo aqui.';action='<button class="secondary-button" data-show-all>Explorar biblioteca</button>'}else if(filter==='reading'){heading='Sua próxima leitura começa aqui';message='Ao abrir um artigo, você poderá continuar de onde parou.';action='<button class="secondary-button" data-show-all>Escolher um artigo</button>'}else if(filter==='done'){heading='Uma estante de ideias que ficaram';message='Os artigos marcados como concluídos aparecerão aqui.';action='<button class="secondary-button" data-show-all>Voltar à biblioteca</button>'}else if(filter==='ungrouped'&&library.articles.length){heading='Todos os artigos têm seu lugar';message='Seus artigos já estão organizados em grupos.';action='<button class="secondary-button" data-show-all>Ver todos os artigos</button>'}return `<div class="empty-state"><div class="empty-icon">${icon('book')}</div><h2>${heading}</h2><p>${message}</p>${action}</div>`}
function render(){
 if(capabilities.catalog)return renderCatalog();
 renderNav();renderFeatured();
 const g=currentGroup();
 const headings={annotated:['Com anotações','Volte aos trechos e às ideias que você guardou.'],all:['Biblioteca','Artigos para descobrir, reunir e ler no seu ritmo.'],reading:['Em leitura','Um caminho de volta às ideias que você está explorando.'],favorite:['Favoritos','Suas leituras de referência, sempre por perto.'],done:['Concluídos','Conhecimento que já ganhou espaço nas suas ideias.'],ungrouped:['Sem grupo','Encontre um lugar para cada leitura.']};
 const [h,d]=g?[g.name,'Artigos reunidos neste grupo.']:headings[filter]||headings.all;
 $('page-title').textContent=h;$('page-description').textContent=d;$('page-eyebrow').textContent=g?'GRUPO DE LEITURA':'SUA ESTANTE DIGITAL';
 renderProfile();renderFilters([]);renderList(sortArticles(baseArticles()),card,emptyState);
}
function renderCatalog(){
 const g=currentGroup(),route=isRoute(g),labels=filter==='labels',transfer=filter==='transfer',maps=filter==='maps',mapHeading=maps&&mapsView.headingOf(),plainPage=route||labels||transfer||maps,count=(key)=>library.articles.filter(a=>{const s=articleState(a.id);return key==='all'||(key==='favorite'?s.favorite:key==='annotated'?marksOf(s).length||s.notes.trim():key==='ungrouped'?!s.groups.length:s.status===key)}).length;
 const button=(key,label,glyph,number=count(key))=>`<button class="nav-button ${filter===key&&!g?'active':''}" data-filter="${key}" ${filter===key&&!g?'aria-current="page"':''}>${icon(glyph)}<span>${label}</span><span class="nav-count">${number}</span></button>`;
 document.body.classList.add('has-catalog');$('catalog-nav').hidden=false;$('groups-hint').hidden=true;
 paint('primary-nav',button('all','Todas as leituras','library')+button('reading','Em leitura','clock')+button('done','Concluídas','check')+button('favorite','Favoritas','star')+button('annotated','Com anotações','edit')+button('ungrouped','Sem grupo','folder'));
 paint('groups-nav',home.nav(false));paint('routes-nav',home.nav(true));paint('labels-nav',button('labels','Rótulos','tag',(library.filters||[]).length)+(capabilities.links?button('maps','Mapas','map',mapsView.count()):'')+button('transfer','Importar e exportar','transfer',''));
 const name=library.state.settings.profileName;
 const [h,d]=g?[g.name,'']:({all:[name?`Biblioteca de ${name}`:'Biblioteca','Tudo o que você quer ler, está lendo e já leu.'],reading:['Em leitura','O que você começou e ainda não terminou.'],favorite:['Favoritas','As leituras que você marcou com a estrela.'],done:['Concluídas','O que você já terminou de ler.'],annotated:['Com anotações','Leituras em que você marcou trechos ou escreveu notas.'],ungrouped:['Sem grupo','Leituras que não estão em nenhum grupo ou roteiro.'],labels:['Rótulos',''],transfer:['Importar e exportar','Leve a sua biblioteca para uma planilha ou traga leituras de uma.'],maps:[mapHeading.title,mapHeading.description]})[filter];
 $('page-title').textContent=h;$('page-description').textContent=d;$('page-description').hidden=!d;
 $('page-eyebrow').hidden=!g&&!mapHeading.eyebrow;$('page-eyebrow').textContent=mapHeading.eyebrow||(route?'Roteiro':'Grupo');document.body.classList.toggle('in-map',!!mapHeading.eyebrow);
 paint('heading-actions',maps?mapHeading.actions:transfer?'':home.headingActions(g,labels));paint('group-tools',g?home.groupTools(g,capabilities.links?mapsView.forGroup(g).length:null):'');renderProfile();
 const base=baseArticles();renderFilters(base);
 const plain=!query&&!Object.keys(selection).length;
 const top=route?home.routeSummary(g):filter==='all'&&!g&&plain?home.resume():'';
 $('featured').hidden=!top;paint('featured',top);
 for(const id of ['catalog-toolbar','catalog-caption'])$(id).hidden=plainPage||!library.articles.length||(!!g&&!home.members(g).length);
 if(plainPage)$('filter-panel').hidden=true;
 $('active-filters').hidden=plainPage;
 $('article-list').classList.toggle('page-mode',plainPage);
 if(plainPage){
  $('article-list').classList.remove('list-mode');$('show-more').hidden=true;
  if(transfer){paint('article-list','<div id="transfer-page"></div>');panels.transferPage($('transfer-page'));return}
  if(maps){paint('article-list','<div id="maps-page"></div>');mapsView.page($('maps-page'));return}
  paint('article-list',labels?home.labelsPage():home.members(g).length?home.routeList(g):home.empty({group:g}));
  return;
 }
 renderList(sortArticles(base.filter(a=>matches(a,articleState(a.id),selection))),home.card,()=>home.empty({query,group:g,filter,filtered:Object.keys(selection).length>0}));
}
function renderList(articles,draw,empty){
 $('article-total').innerHTML=`${articles.length}<small>${noun(articles.length)}</small>`;
 $('results-count').textContent=query?`${articles.length} ${articles.length===1?'resultado':'resultados'} para “${query}”`:`${articles.length} ${noun(articles.length)}${capabilities.catalog?'':' na estante'}`;
 $('clear-search').hidden=!query;$('article-list').classList.toggle('list-mode',view==='list');shown=Math.max(shown,PAGE);
 paint('article-list',articles.length?articles.slice(0,shown).map(draw).join(''):empty());
 $('show-more').hidden=articles.length<=shown;$('show-more').textContent=`Mostrar mais (${articles.length-shown})`;
 for(const type of ['grid','list']){$(type+'-view').classList.toggle('active',view===type);$(type+'-view').setAttribute('aria-pressed',String(view===type))}
}
function selectFilter(key,group=null){if(capabilities.links){mapsView.open(null);if(/^#map\//.test(location.hash))history.replaceState(null,'',address())}filter=key;groupFilter=group;selection={};shown=0;panelOpen=false;if(capabilities.catalog)setSort('suggested');closeSidebar();render();$('library-main').focus({preventScroll:true})}
function closeSidebar(){$('sidebar').classList.remove('is-open');$('sidebar-backdrop').hidden=true;$('mobile-menu').setAttribute('aria-expanded','false')}
function openGroup(id=null,route=false){if(capabilities.catalog)return panels.editGroup(library.state.groups.find(g=>g.id===id),route);groupEditing=id;const g=library.state.groups.find(x=>x.id===id);groupColor=g?.color||colors[0];$('group-dialog-title').textContent=g?'Editar grupo':'Novo grupo';$('group-name').value=g?.name||'';$('delete-group').hidden=!g;$('delete-group').textContent='Excluir grupo';delete $('delete-group').dataset.confirm;$('group-error').hidden=true;renderColors();$('group-dialog').showModal();setTimeout(()=>$('group-name').focus(),50)}
function renderColors(){$('group-colors').innerHTML=colors.map((c,i)=>`<button class="color-choice ${c===groupColor?'selected':''}" style="--choice:${c}" type="button" data-color="${c}" aria-label="${['Verde','Âmbar','Violeta','Azul','Rosa','Oliva'][i]}" aria-pressed="${c===groupColor}"></button>`).join('')}
function openOrganize(id,draft=null){if(capabilities.catalog)return panels.chooseGroups(id);const a=getArticle(id);if(!a)return;organizing=id;const s=articleState(id);$('organize-article-title').textContent=title(a);$('article-status').value=draft?.status||s.status;$('organize-error').hidden=true;const membership=draft?.groups||s.groups;$('membership-list').innerHTML=library.state.groups.length?library.state.groups.map(g=>`<label class="membership-item"><input type="checkbox" value="${esc(g.id)}" ${membership.includes(g.id)?'checked':''}><span class="group-dot" style="--group-color:${safeColor(g.color)}"></span><span>${esc(g.name)}</span></label>`).join(''):'<div class="membership-empty">Crie seu primeiro grupo para reunir artigos.</div>';$('article-file-links').innerHTML=`${!files&&a.fileUrl?`<a href="${esc(a.fileUrl)}" target="_blank" rel="noopener">Baixar HTML ${icon('external')}</a>`:''}${!files&&a.originalUrl?`<a href="${esc(a.originalUrl)}" target="_blank" rel="noopener">PDF original ${icon('external')}</a>`:''}`;$('organize-dialog').showModal()}
async function saveArticle(id,patch){const r=await api(`/api/articles/${encodeURIComponent(id)}/state`,{method:'POST',body:JSON.stringify(patch)});keepState(id,r.state);render();return r.state}
function keepState(id,state){
 library.state.articles[id]=state;
 const a=library.articles.find(a=>a.id===id||[...a.texts||[],...a.support||[]].some(file=>file.state===id));
 if(!a?.texts?.length&&!a?.support?.length)return;
 const {favorite,groups,status,progress,lastReadAt,notes}=state;
 for(const place of [a.id,...[...a.texts,...a.support].map(file=>file.state)])if(place!==id)library.state.articles[place]={...articleState(place),favorite,groups,status,progress,lastReadAt,notes};
 library.state.articles[a.id].otherAnnotations=a.texts.flatMap(file=>articleState(file.state).annotations);
}
let orderJob=null,orderSaving=false;
function setOrder(id,sequence){
 const group=library.state.groups.find(g=>g.id===id);
 if(orderJob&&orderJob.id!==id)saveOrder();
 orderJob??={id,before:group.sequence};
 group.sequence=sequence;painted.delete('article-list');render();
 clearTimeout(orderJob.timer);orderJob.timer=setTimeout(saveOrder,600);
}
async function saveOrder(){
 const {id,before,timer}=orderJob,{name,sequence}=library.state.groups.find(g=>g.id===id);
 clearTimeout(timer);orderJob=null;orderSaving=true;
 try{const {state}=await api(`/api/groups/${encodeURIComponent(id)}`,{method:'PATCH',body:JSON.stringify({name,sequence})});if(!orderJob){library.state=state;render();toast('Ordem salva.')}}
 catch(error){if(!orderJob){library.state.groups.find(g=>g.id===id).sequence=before;render();toast('A ordem não foi salva. '+error.message)}}
 finally{orderSaving=false}
}
const profileInitials=(name)=>name.trim().split(/\s+/).filter((_,i,all)=>i===0||i===all.length-1).map(part=>part[0]).join('').toUpperCase();
function renderProfile(){
 $('profile-button').hidden=!capabilities.profile;if(!capabilities.profile)return;
 const {profileName='',profileColor}=library.state.settings;
 for(const avatar of document.querySelectorAll('.avatar')){avatar.style.setProperty('--avatar',safeColor(profileColor));paintAvatar(avatar,profileName)}
 $('profile-label').textContent=profileName||'Meu perfil';
}
function paintAvatar(avatar,name){if(name.trim())avatar.textContent=profileInitials(name);else avatar.innerHTML=icon('user')}
function openProfile(){
 const {profileName='',profileColor}=library.state.settings,states=library.articles.map(a=>articleState(a.id)),count=(n,one,many)=>`<div><strong>${n}</strong><span>${n===1?one:many}</span></div>`;
 $('profile-name').value=profileName;$('profile-email').textContent=library.profile?.email||'';
 $('profile-stats').innerHTML=count(library.articles.length,'leitura','leituras')+count(states.filter(s=>s.status==='reading').length,'em leitura','em leitura')+count(states.filter(s=>s.status==='done').length,'concluída','concluídas')+count(states.reduce((n,s)=>n+marksOf(s).length,0),'trecho marcado','trechos marcados');
 $('profile-colors').innerHTML=colors.map((c,i)=>`<button class="color-choice ${c===profileColor?'selected':''}" style="--choice:${c}" type="button" data-profile-color="${c}" aria-label="${['Verde','Âmbar','Violeta','Azul','Rosa','Oliva'][i]}" aria-pressed="${c===profileColor}"></button>`).join('');
 if(!$('profile-dialog').open)$('profile-dialog').showModal();
}
async function saveProfile(patch){try{const result=await api('/api/settings',{method:'PATCH',body:JSON.stringify(patch)});setSettings(result.settings);render()}catch(error){toast(error.message)}}
const panels=createCatalogPanels({files,demo:capabilities.demo,openPdf,openDocument,api,esc,icon,title,state:articleState,library:()=>library,groups:()=>library.state.groups,save:saveArticle,openText,openSupport,colors,color:safeColor,toast,reopen,setState:(state)=>{library.state=state;render()},update:(next)=>{library=next;render();},leave,selectGroup:(id)=>{if(openId())location.hash='';selectFilter('all',id)}});
let itemSaves=0;
async function saveItem(kind,id,patch){
 const old=(library[kind]||[]).find(item=>item.id===id)||{id},next={...old,...patch};
 for(const name of Object.keys(next))if(next[name]===null)delete next[name];
 library[kind]=[...(library[kind]||[]).filter(item=>item.id!==id),...(next.deleted&&kind!=='kinds'?[]:[next])];
 itemSaves++;render();
 try{const {items}=await api(`/api/${kind}/${id}`,{method:'POST',body:JSON.stringify(patch)});if(itemSaves===1)library[kind]=items}
 catch(error){loadLibrary({quiet:true});throw error}
 finally{itemSaves--;if(!itemSaves)render()}
}
const linksView=createLinksView({esc,icon,title,state:articleState,library:()=>library,groups:()=>library.state.groups,links:()=>library.links||[],kinds:()=>kindsOf(library.kinds),saveLink:(id,patch)=>saveItem('links',id,patch),saveKind:(id,patch)=>saveItem('kinds',id,patch),toast},panels.ui);
panels.links=linksView;
const mapsView=createMapsView({esc,icon,title,colors,color:safeColor,state:articleState,library:()=>library,groups:()=>library.state.groups,links:()=>library.links||[],maps:()=>library.maps||[],kinds:()=>kindsOf(library.kinds),openRecord:id=>panels.openRecord(id),saveLink:(id,patch)=>saveItem('links',id,patch),saveMap:(id,patch)=>saveItem('maps',id,patch),toast,openMap,openSupport:(id,file,from)=>{mapReturn=from;openSupport(id,file)},openReading:(id,from)=>{if(home.modeOf(getArticle(id))!=='record')mapReturn=from;openReading(id)}},panels.ui,linksView);
panels.maps=mapsView;
let mapReturn=null;
function openMap(id){if(id)location.hash=`map/${id}`;else if(/^#map\//.test(location.hash))location.hash='';else{mapsView.open(null);if(filter!=='maps')selectFilter('maps');else render()}}
function showMaps(group=null){if(group&&!mapsView.forGroup(group).length){mapsView.editMap({scope:{type:'group',id:group.id}});return}mapsView.openList(group);selectFilter('maps')}
function showTransfer(group=null){panels.openTransfer(group);selectFilter('transfer')}
const home=createCatalogHome({esc,icon,title,color:safeColor,minutes,state:articleState,library:()=>library,groups:()=>library.state.groups,linked:()=>capabilities.links,group:currentGroup,offline,setOrder});
home.bindRoute($('article-list'));
const reader=new ArticleReader({container:$('reader-view'),onClose:()=>{location.hash=''},onStateChange:(id,state)=>{keepState(id,{...articleState(id),...state});render()},onSettingsChange:setSettings,onDocument:(article,kind)=>openDocument(article.id,kind)});
const documents=new DocumentEditor({container:$('document-view'),onClose:()=>{location.hash=documentReturnHash||''}});
const payload=new PayloadEditor({container:$('document-view'),onClose:()=>{location.hash=documentReturnHash||''}});
const editorFor=kind=>kind==='conteudo-llm'?payload:documents;
const support=files&&createSupportView($('support-view'),{esc,icon,files,state:articleState,save:saveArticle,toast,add:(id,notices)=>panels.addSupport(id,{...notices,done:()=>reopen(id)})});
const openId=()=>currentArticle||currentPdf||currentSupport?.split('/')[0]||activeDocument?.split(':')[0]||null;
function renderReadingBar(){
 const id=capabilities.catalog&&openId(),item=id&&getArticle(id);
 document.body.classList.toggle('has-reading-bar',!!item);$('reading-bar').hidden=!item;
 if(item)paint('reading-bar',home.readingBar(item,currentArticle?'text':currentPdf?'pdf':currentSupport?'support':activeDocument.split(':')[1]));
}
let stale=false;
function reopen(id){if(openId()===id&&!activeDocument){stale=true;route()}}
async function leave(id){if(openId()===id){history.replaceState(null,'',address());await route()}}
let routeQueue=Promise.resolve();
function route(){
 const next=routeQueue.then(performRoute,performRoute);
 routeQueue=next.catch(()=>{});
 return next;
}
async function performRoute(){
 try{await changeRoute()}finally{renderReadingBar()}
}
async function changeRoute() {
 const again=stale;stale=false;
 const token=++routeToken;
 const articleMatch=location.hash.match(/^#article\/([a-f0-9]+)(?:\/([a-z]{2,3}))?$/);
 const supportMatch=files&&location.hash.match(/^#support\/([a-f0-9]+)(?:\/([\w-]+))?$/);
 const pdfMatch=files&&location.hash.match(/^#pdf\/([a-f0-9]+)$/);
 const documentMatch=location.hash.match(/^#document\/([a-f0-9]+)\/(fichamento|conteudo-llm|resumo)$/);
 const mapMatch=capabilities.links&&location.hash.match(/^#map\/([a-f0-9]{16})$/);
 const id=articleMatch?.[1]||documentMatch?.[1]||pdfMatch?.[1]||supportMatch?.[1];
 const place=arrival;arrival=null;
 if(pdfMatch&&currentPdf===id&&!again)return;
 if(articleMatch&&currentArticle===id&&(currentLanguage||undefined)===articleMatch[2]&&!again)return;
 const supportPath=supportMatch&&[id,supportMatch[2]].filter(Boolean).join('/');
 if(supportMatch&&currentSupport===supportPath&&!again)return;
 if(documentMatch&&activeDocument===`${id}:${documentMatch[2]}`)return;
 if(currentArticle){
  if(await reader.close()===false){history.replaceState(null,'',address()+'#article/'+[currentArticle,currentLanguage].filter(Boolean).join('/'));toast('Há anotações sem salvar. Tente salvar novamente no leitor.');return}
  currentArticle=currentLanguage=null;
 }
 if(currentPdf){
  if(await pdfReader.close()===false){history.replaceState(null,'',address()+'#pdf/'+currentPdf);toast('Há notas sem salvar. Tente de novo.');return}
  currentPdf=null;
 }
 if(currentSupport){
  if(await support.close()===false){history.replaceState(null,'',address()+'#support/'+currentSupport);toast('Há notas sem salvar. Tente de novo.');return}
  currentSupport=null;
 }
 if(activeDocument){
  if(await editorFor(activeDocument.split(':')[1]).close()===false){const [oldId,oldKind]=activeDocument.split(':');history.replaceState(null,'',address()+`#document/${oldId}/${oldKind}`);return}
  activeDocument=null;
 }
 if(token!==routeToken)return;
 const article=id&&getArticle(id);
 if(id&&!article){toast(capabilities.catalog?'Esta leitura não está mais na biblioteca.':'Esse artigo não foi encontrado na pasta artigos.');history.replaceState(null,'',address());return changeRoute()}
 if((articleMatch&&article.hasText===false)||(pdfMatch&&!article.pdf)||(supportMatch&&!article.support?.length)){history.replaceState(null,'',address());await changeRoute();panels.openRecord(id);return}
 $('library-view').hidden=!!id;
 $('reader-view').hidden=!articleMatch;
 $('pdf-view').hidden=!pdfMatch;
 $('document-view').hidden=!documentMatch;
 $('support-view').hidden=!supportMatch;
 if(articleMatch){
  const version=article.texts?.find(text=>text.language===articleMatch[2]);
  if(articleMatch[2]&&!version)history.replaceState(null,'',address()+'#article/'+id);
  currentArticle=id;currentLanguage=version?.language||null;document.title=title(article)+' — Margem';
  home.remember(id,'text');if(article.texts?.length)home.remember(`${id}:idioma`,version?.language||article.language);
  renderReadingBar();
  const shown={...article,languages:home.languages(article),place,...(article.pdf?{originalUrl:`#pdf/${id}`}:{}),...(version?{id:version.state,language:version.language,contentUrl:`${article.contentUrl}?language=${version.language}`}:{})};
  await reader.open(shown,articleState(shown.id),library.state.settings);
 }else if(pdfMatch){
  currentPdf=id;document.title=title(article)+' — Margem';
  renderReadingBar();home.remember(id,'pdf');
  pdfReader||=await files.reader({container:$('pdf-view'),save:saveArticle,load:files.pdf});
  await pdfReader.open(article,articleState(id));
 }else if(supportMatch){
  currentSupport=supportPath;document.title='Apoio — '+title(article);
  renderReadingBar();
  await support.open(article,supportMatch[2]);
 }else if(documentMatch){
  const kind=documentMatch[2];activeDocument=`${id}:${kind}`;
  document.title=({fichamento:'Fichamento','conteudo-llm':capabilities.catalog?'Texto para IA':'Conteúdo para LLM',resumo:'Resumo anterior'})[kind]+' — '+title(article);
  renderReadingBar();
  await editorFor(kind).open(article,kind);
  window.scrollTo({top:0,left:0,behavior:'instant'});
 }else{
  if(capabilities.links){
   const map=mapMatch?.[1]||(location.hash?null:mapReturn);mapReturn=null;
   if(map&&!mapsView.exists(map))history.replaceState(null,'',address());
   else if(map){if(!mapMatch)history.replaceState(null,'',address()+'#map/'+map);if(mapsView.current()?.id!==map||filter!=='maps'){filter='maps';groupFilter=null;mapsView.open(map)}}
   else if(mapsView.current())mapsView.open(null);
  }
  document.title=capabilities.catalog?'Margem · sua biblioteca de leituras e anotações':'Margem — Biblioteca de artigos';render();$('library-main').focus({preventScroll:true});
  if(capabilities.catalog&&hasLoaded)loadLibrary({quiet:true});
 }
}
function openDocument(id,kind){
 documentReturnHash=/^#(article|pdf|support)\//.test(location.hash)?location.hash:'';
 location.hash=`document/${id}/${kind}`;
}

const address=()=>location.pathname+location.search;
function openReading(id){const item=getArticle(id),mode=home.modeOf(item);if(mode==='record')panels.openRecord(id);else(mode==='pdf'?openPdf:openArticle)(id)}
async function runMenu(action,id){
 const group=currentGroup();
 try{
  if(action==='text')openArticle(id);else if(action==='support')openSupport(id);else if(action==='pdf')openPdf(id);else if(action==='record')panels.openRecord(id);else if(action==='groups')panels.chooseGroups(id);else if(action==='connect')linksView.connect(id);
  else if(action==='offline'){const done=offline.download(id);toast('Baixando…');toast(await done);render()}
  else if(action==='leave'){await saveArticle(id,{groups:articleState(id).groups.filter(x=>x!==group.id)});toast(isRoute(group)?'Retirada do roteiro.':'Retirada do grupo.')}
  else openDocument(id,action);
 }catch(error){toast(error.message);render()}
}
function openPdf(id){location.hash=`pdf/${id}`}
function openArticle(id){const item=getArticle(id);location.hash=item?home.textHash(item):`article/${id}`}
function openText(id,language){location.hash=home.textHash(getArticle(id),language)}
function openSupport(id,file){location.hash=`support/${id}${file?'/'+file:''}`}
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon);
document.addEventListener('click',async e=>{const button=e.target.closest('button,a,input,label');
if(!button){const card=e.target.closest('[data-card]');if(card&&!getSelection().toString())openReading(card.dataset.card);return}
if(button.dataset.open){openReading(button.dataset.open);return}if(button.dataset.menu){home.openMenu(button,runMenu);return}if(button.dataset.exportGroup){showTransfer(currentGroup());return}if(button.dataset.mapMode){mapsView.view(button.dataset.mapMode==='lista');render();$('heading-actions').querySelector(`[data-map-mode="${button.dataset.mapMode}"]`)?.focus();return}if(button.hasAttribute('data-map-arrange')){mapsView.tidy();return}if(button.hasAttribute('data-new-map')){mapsView.create();return}if(button.hasAttribute('data-maps-list')){if(!mapsView.current())mapsView.openList(null);openMap(null);return}if(button.hasAttribute('data-map-edit')){await mapsView.flush();mapsView.editMap({map:mapsView.current()});return}if(button.hasAttribute('data-map-undo')){mapsView.undo();return}if(button.dataset.groupMaps){showMaps(currentGroup());return}if(button.dataset.addReadings){panels.addReadings(currentGroup());return}
if(button.dataset.language&&button.closest('.reader-languages')){e.preventDefault();if(button.getAttribute('aria-current'))return;arrival=reader.place();location.replace(button.getAttribute('href'));return}if(button.hasAttribute('data-part')){e.preventDefault();location.replace(button.getAttribute('href'));return}if(button.hasAttribute('data-leave-reading')){location.hash='';return}
if(button.hasAttribute('data-new-label')){panels.editFilter(null);return}if(button.dataset.editLabel){panels.editFilter(library.filters.find(f=>f.id===button.dataset.editLabel));return}if(button.hasAttribute('data-label-examples')){button.disabled=true;try{await panels.addExamples()}catch(error){toast(error.message);button.disabled=false}return}
if(button.dataset.showLabel){selectFilter('all');selection={[button.dataset.showLabel]:[button.dataset.option]};render();return}
if(button.classList.contains('brand')){e.preventDefault();query='';$('search').value='';selectFilter('all');return}if(button.dataset.closeDialog!==undefined){button.closest('dialog')?.close();return}if(button.dataset.filter){if(button.dataset.filter==='transfer')panels.openTransfer(null);if(button.dataset.filter==='maps')mapsView.openList(null);selectFilter(button.dataset.filter);return}if(button.dataset.groupFilter){selectFilter('all',button.dataset.groupFilter);return}if(button.dataset.editGroup){openGroup(button.dataset.editGroup);return}if(button.dataset.openArticle){openArticle(button.dataset.openArticle);return}if(button.dataset.openPdf){openPdf(button.dataset.openPdf);return}if(button.dataset.openRecord){panels.openRecord(button.dataset.openRecord);return}if(button.dataset.facet&&button.dataset.option){toggleOption(button.dataset.facet,button.dataset.option);return}if(button.hasAttribute('data-clear-filters')){selection={};shown=0;render();return}if(button.dataset.openDocument){const [id,kind]=button.dataset.openDocument.split(':');openDocument(id,kind);return}if(button.dataset.offline){const id=button.dataset.offline;try{const done=offline.download(id);render();toast(await done)}catch(error){toast(error.message)}render();return}if(button.dataset.organize){openOrganize(button.dataset.organize);return}if(button.dataset.favorite){const id=button.dataset.favorite;button.disabled=true;try{const next=!articleState(id).favorite;await saveArticle(id,{favorite:next});toast(next?'Salvo nos favoritos.':'Removido dos favoritos.')}catch(error){toast(error.message);button.disabled=false}return}if(button.dataset.color){groupColor=button.dataset.color;renderColors();return}if(button.hasAttribute('data-new-reading')){panels.editRecord();return}if(button.hasAttribute('data-help')){openHelp();return}if(button.hasAttribute('data-clear')){query='';$('search').value='';render();$('search').focus();return}if(button.hasAttribute('data-show-all')){query='';$('search').value='';selectFilter('all');return}});
$('search').addEventListener('input',e=>{query=e.target.value.trim();shown=0;render()});$('clear-search').onclick=()=>{query='';$('search').value='';render();$('search').focus()};$('sort').onchange=e=>{sort=e.target.value;render()};for(const mode of ['grid','list'])$(mode+'-view').onclick=()=>{view=mode;try{localStorage.setItem('margem-library-view',mode)}catch{}render()};$('new-group').onclick=()=>openGroup();$('filter-toggle').onclick=()=>{panelOpen=!panelOpen;render()};$('filter-done').onclick=()=>{panelOpen=false;render();$('results-count').scrollIntoView({block:'center'});$('filter-toggle').focus({preventScroll:true})};$('filter-options').addEventListener('click',e=>{const details=e.target.closest('summary')?.parentElement;if(details)openFacets.set(details.dataset.facetName,!details.open)});$('filter-options').onchange=e=>toggleOption(e.target.dataset.facet,e.target.value);$('manage-filters').onclick=()=>selectFilter('labels');$('import-list').onclick=()=>{$('help-dialog').close();showTransfer()};$('show-more').onclick=()=>{shown+=PAGE;render()};$('new-route').onclick=()=>openGroup(null,true);$('model-settings').onclick=()=>openModelSettings();$('add-help').onclick=openHelp;$('refresh').onclick=()=>loadLibrary();$('theme-toggle').onclick=async()=>{const theme=library.state.settings.theme==='dark'?'light':'dark';try{const result=await api('/api/settings',{method:'PATCH',body:JSON.stringify({theme})});setSettings(result.settings)}catch(e){toast(e.message)}};
for(const id of ['new-group','new-route','add-help'])$(id).addEventListener('click',closeSidebar);
$('mobile-menu').onclick=()=>{const open=!$('sidebar').classList.contains('is-open');$('sidebar').classList.toggle('is-open',open);$('sidebar-backdrop').hidden=!open;$('mobile-menu').setAttribute('aria-expanded',String(open))};$('sidebar-backdrop').onclick=closeSidebar;
$('group-form').onsubmit=async e=>{e.preventDefault();const button=e.submitter;const name=$('group-name').value.trim();if(!name){$('group-name').focus();return}button.disabled=true;try{const result=await api(groupEditing?`/api/groups/${encodeURIComponent(groupEditing)}`:'/api/groups',{method:groupEditing?'PATCH':'POST',body:JSON.stringify({name,color:groupColor})});library.state=result.state;if(pendingOrganize&&result.group)pendingOrganize.groups.push(result.group.id);$('group-dialog').close();render();toast(groupEditing?'Grupo atualizado.':'Grupo criado.')}catch(error){$('group-error').textContent=error.message;$('group-error').hidden=false}finally{button.disabled=false}};
$('delete-group').onclick=async()=>{const button=$('delete-group');if(!button.dataset.confirm){button.dataset.confirm='true';button.textContent='Confirmar exclusão';return}button.disabled=true;try{const result=await api(`/api/groups/${encodeURIComponent(groupEditing)}`,{method:'DELETE'});library.state=result.state;if(groupFilter===groupEditing){groupFilter=null;filter='all'}$('group-dialog').close();render();toast('Grupo excluído.')}catch(e){$('group-error').textContent=e.message;$('group-error').hidden=false}finally{button.disabled=false}};
$('organize-form').onsubmit=async e=>{e.preventDefault();e.submitter.disabled=true;const status=$('article-status').value;const groups=[...$('membership-list').querySelectorAll('input:checked')].map(x=>x.value);const patch={...statusPatch(status),groups};try{await saveArticle(organizing,patch);$('organize-dialog').close();toast('Organização salva.')}catch(error){$('organize-error').textContent=error.message;$('organize-error').hidden=false}finally{e.submitter.disabled=false}};
$('create-group-from-article').onclick=()=>{pendingOrganize={id:organizing,groups:[...$('membership-list').querySelectorAll('input:checked')].map(x=>x.value),status:$('article-status').value};$('organize-dialog').close();openGroup()};$('group-dialog').addEventListener('close',()=>{if(pendingOrganize){const draft=pendingOrganize;pendingOrganize=null;setTimeout(()=>openOrganize(draft.id,draft),0)}});
for(const dialog of document.querySelectorAll('dialog'))onOutsideClick(dialog,()=>dialog.close());
window.addEventListener('hashchange',route);window.addEventListener('focus',()=>{if(!currentArticle&&!currentPdf&&!currentSupport&&!activeDocument&&!document.querySelector('dialog[open]'))loadLibrary({quiet:true})});document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!currentArticle&&!currentPdf&&!currentSupport&&!activeDocument&&!document.querySelector('dialog[open]')){e.preventDefault();if($('catalog-toolbar').hidden)selectFilter('all');$('search').focus()}if(e.key==='Escape')closeSidebar()});
$('model-settings').hidden=!capabilities.model;
$('profile-button').onclick=openProfile;$('profile-name').onchange=e=>saveProfile({profileName:e.target.value.trim()});$('profile-colors').onclick=async e=>{const choice=e.target.closest('[data-profile-color]');if(choice){await saveProfile({profileColor:choice.dataset.profileColor});openProfile()}};
window.addEventListener('margem:dados',()=>{if(!currentArticle&&!currentPdf&&!currentSupport&&!activeDocument&&!document.querySelector('dialog[open]'))loadLibrary({quiet:true})});
await start();await loadLibrary();await route();setInterval(()=>{if(!currentArticle&&!currentPdf&&!currentSupport&&!activeDocument&&!document.hidden&&!document.querySelector('dialog[open]'))loadLibrary({quiet:true})},15000);
