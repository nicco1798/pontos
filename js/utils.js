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

// Carica data.csv e lo trasforma in { entries: [{ number, labels, tags }], updated }
async function loadData() {
  const res = await fetch(DATA_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error('impossibile caricare data.csv (' + res.status + ')');
  const text = await res.text();
  return parseData(text);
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
      cells.forEach(c => {
        if (c.startsWith('#')) {
          const tag = resolveTag(c);
          if (tag && !tags.some(t => t.key === tag.key)) tags.push(tag);
        } else {
          labels.push(c);
        }
      });
      return { number: (r[0] || '').trim(), labels, tags };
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
