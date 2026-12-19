// Pontos — funzioni condivise tra le pagine
const DATA_URL = 'data.csv';

// Tag riconosciuti (si scrivono nel CSV con il cancelletto, es. #esterno).
// Ogni tag può avere più grafie equivalenti; i tag sconosciuti vengono mostrati così come sono.
const TAG_DEFS = {
  esterno: {
    name: 'Esterno',
    aliases: ['esterno', 'esterni']
  },
  riferimento: {
    name: 'Centro di riferimento',
    aliases: ['riferimento', 'centro riferimento', 'centro di riferimento']
  }
};

// Celle speciali del CSV che non sono etichette: segnano una riga aggiunta dagli utenti
const USER_MARKERS = ['(utente)', '#utente'];

// Filtri mostrati sotto la barra di ricerca
const FILTERS = [
  { key: 'all', label: 'Tutti' },
  { key: 'interni', label: 'Interni' },
  { key: 'esterno', label: 'Esterni' },
  { key: 'riferimento', label: 'Centri di riferimento' }
];

// Rimuove accenti e uniforma maiuscole/minuscole per un confronto "tollerante"
function normalize(str) {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function escapeHtml(str) {
  return (str || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Evidenzia la parte del testo che corrisponde alla ricerca
function highlight(text, query) {
  if (!query) return escapeHtml(text);
  const norm = normalize(text);
  const q = normalize(query);
  const idx = norm.indexOf(q);
  if (idx === -1) return escapeHtml(text);
  return escapeHtml(text.slice(0, idx)) +
    '<mark>' + escapeHtml(text.slice(idx, idx + q.length)) + '</mark>' +
    escapeHtml(text.slice(idx + q.length));
}

// Parser CSV minimale ma robusto: gestisce campi tra virgolette e virgole al loro interno
function parseCSV(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\r') { /* ignora */ }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(cell => cell.trim() !== ''));
}

// Trasforma "#Centro-di_riferimento" nella sua chiave canonica e nel nome da mostrare
function resolveTag(rawTag) {
  // trattini, underscore e spazi multipli sono equivalenti (#centro-di_riferimento = #centro di riferimento)
  const key = normalize(rawTag.replace(/^#+/, '')).replace(/[-_\s]+/g, ' ');
  if (!key) return null;
  for (const [canonical, def] of Object.entries(TAG_DEFS)) {
    if (def.aliases.includes(key)) return { key: canonical, name: def.name };
  }
  return { key: key, name: key.charAt(0).toUpperCase() + key.slice(1) };
}

// Formatta la data dell'ultimo aggiornamento (accetta anche AAAA-MM-GG)
function formatUpdated(value) {
  const v = (value || '').trim();
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return iso ? iso[3] + '/' + iso[2] + '/' + iso[1] : v;
}

const AGGIUNTE_TIMEOUT_MS = 8000;

// true se in config.js è stato impostato l'indirizzo del servizio che raccoglie i numeri aggiunti
function aggiunteConfigurato() {
  return typeof AGGIUNTE_URL === 'string' && /^https:\/\//i.test(AGGIUNTE_URL.trim());
}

function aggiunteElencoUrl() {
  const base = AGGIUNTE_URL.trim();
  return base + (base.includes('?') ? '&' : '?') + 'azione=elenco';
}

async function fetchTextWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

// Stessa persona/ruolo = stesso numero (a prescindere da spazi) con la stessa prima etichetta
function entryKey(e) {
  return digitsOf(e.number) + '|' + normalize(e.labels[0]);
}

// Carica data.csv e, se configurato, anche i numeri aggiunti dagli utenti.
// Restituisce { entries, updated, extraError }
async function loadData() {
  const basePromise = (async () => {
    const res = await fetch(DATA_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error('impossibile caricare data.csv (' + res.status + ')');
    return parseData(await res.text());
  })();

  const extraPromise = aggiunteConfigurato()
    ? fetchTextWithTimeout(aggiunteElencoUrl(), AGGIUNTE_TIMEOUT_MS)
        .then(text => ({ data: parseData(text) }))
        .catch(() => ({ error: true }))
    : Promise.resolve(null);

  const [base, extra] = await Promise.all([basePromise, extraPromise]);

  const entries = base.entries.slice();
  if (extra && extra.data) {
    // se l'admin ha già copiato una riga in data.csv, non la mostro due volte
    const known = new Set(entries.map(entryKey));
    extra.data.entries.forEach(e => {
      const k = entryKey(e);
      if (!known.has(k)) { known.add(k); entries.push(e); }
    });
  }
  return { entries, updated: base.updated, extraError: !!(extra && extra.error) };
}

function parseData(text) {
  let rows = parseCSV(text);

  // riga speciale "#aggiornamento,gg/mm/aaaa": non è un numero di telefono
  let updated = '';
  rows = rows.filter(r => {
    if (normalize(r[0]).startsWith('#aggiornamento')) {
      updated = formatUpdated(r[1]);
      return false;
    }
    return true;
  });

  // se la prima riga sembra un'intestazione (nessuna cifra nella prima cella), la salta
  if (rows.length && !/\d/.test(rows[0][0] || '')) rows = rows.slice(1);

  const entries = rows
    .map(r => {
      const cells = r.slice(1).map(s => s.trim()).filter(Boolean);
      const labels = [];
      const tags = [];
      let userAdded = false;
      cells.forEach(c => {
        if (USER_MARKERS.includes(normalize(c))) {
          userAdded = true;
        } else if (c.startsWith('#')) {
          const tag = resolveTag(c);
          // #interni è consentito ma non è un badge: i numeri interni sono quelli senza tag esterni
          if (tag && tag.key !== 'interni' && !tags.some(t => t.key === tag.key)) tags.push(tag);
        } else {
          labels.push(c);
        }
      });
      return { number: (r[0] || '').trim(), labels, tags, userAdded };
    })
    .filter(e => e.number && e.labels.length);

  return { entries, updated };
}

function hasTag(entry, key) {
  return entry.tags.some(t => t.key === key);
}

function isExternal(entry) {
  return hasTag(entry, 'esterno') || hasTag(entry, 'riferimento');
}

// Applica il filtro scelto (all / interni / esterno / riferimento)
function matchesFilter(entry, filterKey) {
  if (filterKey === 'all') return true;
  if (filterKey === 'interni') return !isExternal(entry);
  return hasTag(entry, filterKey);
}

// La ricerca guarda sia le etichette sia i nomi dei tag (es. scrivendo "esterno")
function matchesQuery(entry, normalizedQuery) {
  return entry.labels.some(l => normalize(l).includes(normalizedQuery)) ||
    entry.tags.some(t => normalize(t.name).includes(normalizedQuery));
}

function sortEntries(entries) {
  return entries.slice().sort((a, b) =>
    normalize(a.labels[0]).localeCompare(normalize(b.labels[0]), 'it'));
}

function telHref(number) {
  return 'tel:' + number.replace(/[^\d+]/g, '');
}

function resultCardHTML(entry, query) {
  const q = query || '';
  const chips = entry.labels.map(l => {
    const isMatch = q && normalize(l).includes(normalize(q));
    return '<span class="chip' + (isMatch ? ' chip-match' : '') + '">' +
      highlight(l, isMatch ? q : '') + '</span>';
  }).join('');
  const tags = entry.tags.map(t =>
    '<span class="tag tag-' + escapeHtml(t.key.replace(/[^a-z0-9]+/g, '-')) + '">' +
      escapeHtml(t.name) + '</span>'
  ).join('');
  return '<article class="result-card' + (isExternal(entry) ? ' is-external' : '') + '">' +
    '<div class="chips">' + chips + tags + '</div>' +
    '<div class="number-row">' +
      '<a class="number" href="' + telHref(entry.number) + '">' + escapeHtml(entry.number) + '</a>' +
      '<button class="copy-btn" data-number="' + escapeHtml(entry.number) + '" title="Copia numero" aria-label="Copia numero">⧉</button>' +
    '</div>' +
    (entry.userAdded ? '<p class="user-added">Aggiunto dagli utenti</p>' : '') +
  '</article>';
}

function bindCopyButtons(container) {
  container.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.copy-btn');
    if (!btn) return;
    const num = btn.getAttribute('data-number');
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(num).then(() => {
      const original = btn.textContent;
      btn.textContent = '✓';
      setTimeout(() => { btn.textContent = original; }, 1200);
    }).catch(() => {});
  });
}

// Mostra i pulsanti-filtro solo se nel CSV ci sono numeri esterni o centri di riferimento.
// onChange(filterKey) viene chiamata a ogni cambio; restituisce la funzione per leggere il filtro corrente.
function setupFilters(container, entries, onChange) {
  let current = 'all';
  const counts = {
    all: entries.length,
    interni: entries.filter(e => !isExternal(e)).length,
    esterno: entries.filter(e => hasTag(e, 'esterno')).length,
    riferimento: entries.filter(e => hasTag(e, 'riferimento')).length
  };

  if (counts.esterno + counts.riferimento === 0) {
    container.hidden = true;
    return () => 'all';
  }

  const available = FILTERS.filter(f => f.key === 'all' || counts[f.key] > 0);
  container.hidden = false;
  container.innerHTML = available.map(f =>
    '<button type="button" class="filter-btn" data-filter="' + f.key + '" aria-pressed="' +
      (f.key === current) + '">' + escapeHtml(f.label) + '</button>'
  ).join('');

  container.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.filter-btn');
    if (!btn) return;
    current = btn.getAttribute('data-filter');
    container.querySelectorAll('.filter-btn').forEach(b =>
      b.setAttribute('aria-pressed', String(b === btn)));
    onChange(current);
  });

  return () => current;
}

function showLastUpdate(updated) {
  const el = document.getElementById('last-update');
  if (!el) return;
  if (updated) {
    el.textContent = 'Ultimo aggiornamento della rubrica: ' + updated;
    el.hidden = false;
  } else {
    el.hidden = true;
  }
}

// ---- Funzioni per il modulo "Inserisci numero" ----

// Etichette disponibili: quelle già previste (Esterno, Centro di riferimento)
// più tutte quelle già usate nel data.csv. Nessuna etichetta nuova può essere creata dagli utenti.
function availableTags(entries) {
  const list = Object.entries(TAG_DEFS).map(([key, def]) => ({ key: key, name: def.name }));
  entries.forEach(e => e.tags.forEach(t => {
    if (!list.some(x => x.key === t.key)) list.push({ key: t.key, name: t.name });
  }));
  return list;
}

// Solo le cifre di un numero (per riconoscere i duplicati a prescindere da spazi e simboli)
function digitsOf(number) {
  return (number || '').replace(/\D/g, '');
}

// Un campo CSV con virgole o virgolette va racchiuso tra virgolette
function csvField(value) {
  return /[",\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
}

function tagToCsv(tag) {
  return '#' + tag.key.replace(/\s+/g, '-');
}

// Data di aggiornamento + eventuale avviso se i numeri aggiunti dagli utenti non sono raggiungibili
function showFooterInfo(data) {
  showLastUpdate(data.updated);
  const warn = document.getElementById('data-warning');
  if (!warn) return;
  if (data.extraError) {
    warn.textContent = 'I numeri aggiunti dagli utenti non sono disponibili al momento.';
    warn.hidden = false;
  } else {
    warn.hidden = true;
  }
}
