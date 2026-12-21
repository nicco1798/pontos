// Pontos — funzioni condivise tra le pagine
const DATA_URL = 'data.csv';

// Versione dei file (compare piccola in fondo alle pagine: serve a controllare che siano aggiornati tutti)
const PONTOS_VERSION = '2026-12-21.1';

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

// Evidenzia nel testo ogni parola cercata (solo dove compare identica, non per le corrispondenze "simili")
function highlight(text, query) {
  const tokens = searchTokens(query);
  if (!tokens.length) return escapeHtml(text);
  const norm = normalize(text);
  if (norm.length !== text.length) return escapeHtml(text);
  const marked = new Array(text.length).fill(false);
  tokens.forEach(t => {
    const i = norm.indexOf(t);
    if (i >= 0) for (let k = i; k < i + t.length; k++) marked[k] = true;
  });
  let out = '';
  let open = false;
  for (let i = 0; i < text.length; i++) {
    if (marked[i] && !open) { out += '<mark>'; open = true; }
    if (!marked[i] && open) { out += '</mark>'; open = false; }
    out += escapeHtml(text[i]);
  }
  return open ? out + '</mark>' : out;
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
  const typed = rawTag.replace(/^#+/, '').replace(/[-_\s]+/g, ' ').trim();
  const key = normalize(typed);
  if (!key) return null;
  for (const [canonical, def] of Object.entries(TAG_DEFS)) {
    if (def.aliases.includes(key)) return { key: canonical, name: def.name };
  }
  // tag nuovo: se l'hai scritto tutto minuscolo metto la maiuscola iniziale (#pedia -> Pedia),
  // altrimenti lo mostro come l'hai scritto (#NPI -> NPI, #DH -> DH)
  const name = typed === typed.toLowerCase() ? typed.charAt(0).toUpperCase() + typed.slice(1) : typed;
  return { key: key, name: name };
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

// Segna le schede segnalate come possibile errore (stesso numero + stessa prima etichetta)
function applyReports(entries, reports) {
  const byKey = new Map();
  reports.forEach(r => byKey.set(digitsOf(r.number) + '|' + normalize(r.name), r));
  entries.forEach(e => {
    const r = byKey.get(entryKey(e));
    if (r) e.report = r;
  });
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
  unifyTagNames(entries);
  assignTagColors(entries);
  const reports = base.reports.concat(extra && extra.data ? extra.data.reports : []);
  applyReports(entries, reports);
  // informazioni sullo script Google: se la risposta non contiene la riga "#servizio" lo script è una versione vecchia
  const serviceOk = !!(extra && extra.data);
  const service = serviceOk ? extra.data.service : null;
  return {
    entries,
    updated: base.updated,
    extraError: !!(extra && extra.error),
    serviceOld: serviceOk && !service,
    serviceVersion: service ? service.version : '',
    serviceTags: service && service.tags.length ? service.tags : null
  };
}

function parseData(text) {
  let rows = parseCSV(text);

  // righe speciali che non sono numeri di telefono:
  //   "#aggiornamento,gg/mm/aaaa"                       data di ultimo aggiornamento
  //   "#segnalazione,numero,nome,motivi,conteggio"      numero segnalato come possibile errore (dal servizio)
  let updated = '';
  let service = null;
  const reports = [];
  rows = rows.filter(r => {
    const first = normalize(r[0]);
    if (first.startsWith('#servizio')) {
      // "#servizio,versione,etichette;ammesse": informazioni sullo script Google
      service = {
        version: (r[1] || '').trim(),
        tags: (r[2] || '').split(';').map(x => normalize(x).replace(/[-_\s]+/g, ' ')).filter(Boolean)
      };
      return false;
    }
    if (first.startsWith('#aggiornamento')) {
      updated = formatUpdated(r[1]);
      return false;
    }
    if (first.startsWith('#segnalazione')) {
      reports.push({
        number: (r[1] || '').trim(),
        name: (r[2] || '').trim(),
        motives: (r[3] || '').split('+').map(x => normalize(x)).filter(Boolean),
        count: parseInt(r[4], 10) || 1
      });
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
      const synonyms = [];
      cells.forEach(c => {
        if (USER_MARKERS.includes(normalize(c))) {
          userAdded = true;
        } else if (c.startsWith('~')) {
          // sinonimi nascosti: servono solo per la ricerca e non vengono mai mostrati (~caposala;capo sala)
          c.slice(1).split(';').map(x => x.trim()).filter(Boolean).forEach(x => synonyms.push(x));
        } else if (c.startsWith('#')) {
          const tag = resolveTag(c);
          // #interni è consentito ma non è un badge: i numeri interni sono quelli senza tag esterni
          if (tag && tag.key !== 'interni' && !tags.some(t => t.key === tag.key)) tags.push(tag);
        } else {
          labels.push(c);
        }
      });
      return { number: (r[0] || '').trim(), labels, tags, synonyms, userAdded };
    })
    .filter(e => e.number && e.labels.length);

  return { entries, updated, reports, service };
}

// Se lo stesso tag è scritto in modi diversi (#NPI e #npi) mostro ovunque la prima grafia incontrata
function unifyTagNames(entries) {
  const names = {};
  entries.forEach(e => e.tags.forEach(t => { if (!names[t.key]) names[t.key] = t.name; }));
  entries.forEach(e => e.tags.forEach(t => { t.name = names[t.key]; }));
}

// Colori dei tag: ogni tag ha un colore suo {h: tonalità, s: saturazione, l: luminosità}.
// Esterno e Centro di riferimento hanno colori fissi; gli altri ne ricevono uno da una tavolozza di
// 20 colori (10 tonalità x 2 intensità, una chiara e una più vivace), in modo stabile (stesso tag =
// stesso colore) e senza ripetizioni finché ci sono colori liberi: oltre 22 tag in totale si ripetono.
const FIXED_COLORS = {
  esterno: { h: 38, s: 72, l: 70 },
  riferimento: { h: 215, s: 75, l: 72 }
};
const CUSTOM_HUES = [66, 93, 120, 147, 174, 250, 278, 306, 334, 2];
const CUSTOM_TONES = [{ s: 62, l: 87 }, { s: 80, l: 75 }];
const CUSTOM_PALETTE = [];
CUSTOM_TONES.forEach(tone => CUSTOM_HUES.forEach(h => CUSTOM_PALETTE.push({ h: h, s: tone.s, l: tone.l })));
let TAG_COLORS = {};

function hashKey(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h;
}

function assignTagColors(entries) {
  const keys = [];
  entries.forEach(e => e.tags.forEach(t => { if (!keys.includes(t.key)) keys.push(t.key); }));
  keys.sort();
  const colors = {};
  const used = new Set();
  keys.forEach(k => { if (FIXED_COLORS[k]) colors[k] = FIXED_COLORS[k]; });
  keys.filter(k => !FIXED_COLORS[k]).forEach(k => {
    let i = hashKey(k) % CUSTOM_PALETTE.length;
    for (let step = 0; step < CUSTOM_PALETTE.length && used.has(i); step++) i = (i + 1) % CUSTOM_PALETTE.length;
    used.add(i);
    colors[k] = CUSTOM_PALETTE[i];
  });
  TAG_COLORS = colors;
  entries.forEach(e => e.tags.forEach(t => { t.color = colors[t.key]; }));
}

function tagColor(key) {
  return TAG_COLORS[key] || FIXED_COLORS[key] || CUSTOM_PALETTE[hashKey(key) % CUSTOM_PALETTE.length];
}

// Stile in linea con il colore di un tag, usato dal CSS (--h --s --l)
function colorStyle(c) {
  return '--h:' + Number(c.h) + ';--s:' + Number(c.s) + '%;--l:' + Number(c.l) + '%';
}

function hasTag(entry, key) {
  return entry.tags.some(t => t.key === key);
}

function isExternal(entry) {
  return hasTag(entry, 'esterno') || hasTag(entry, 'riferimento');
}

// Applica il filtro scelto: all, interni oppure tag:<nome del tag>
function matchesFilter(entry, filterKey) {
  if (filterKey === 'all') return true;
  if (filterKey === 'interni') return !isExternal(entry);
  if (filterKey.startsWith('tag:')) return hasTag(entry, filterKey.slice(4));
  return false;
}

// ---- Ricerca ----
//
// Cosa cerca: le etichette (nome) di ogni numero, i nomi dei suoi tag e i suoi sinonimi nascosti.
// Come:
//  - più parole: ogni parola scritta deve comparire da qualche parte nello stesso numero (in qualsiasi ordine);
//  - parole parziali: "anes" trova "Anestesista" (da 3 lettere in poi anche a metà parola);
//  - piccoli errori: "anestesita" o "anestesitsa" trovano "Anestesista" (vedi tolleranza sotto), ma solo se
//    non c'è nessuna corrispondenza esatta, per non riempire i risultati di cose simili ma sbagliate;
//  - parole attaccate o staccate: "prontosoccorso" trova "Pronto soccorso", "capo sala" trova "caposala";
//  - cifre: scrivere almeno 3 cifre cerca anche tra i numeri di telefono (per sapere chi è un numero).

// Parole di una ricerca: minuscole, senza accenti né punteggiatura
function searchTokens(query) {
  return normalize(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

// Distanza di modifica (inserimenti, cancellazioni, sostituzioni e scambi di lettere vicine)
function editDistance(a, b) {
  const al = a.length, bl = b.length;
  if (!al) return bl;
  if (!bl) return al;
  const d = [];
  for (let i = 0; i <= al; i++) { d[i] = [i]; }
  for (let j = 0; j <= bl; j++) { d[0][j] = j; }
  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[al][bl];
}

// Quanti errori si tollerano in base alla lunghezza di ciò che si cerca
function maxTypos(len) {
  return len <= 3 ? 0 : (len <= 7 ? 1 : 2);
}

// Distanza tra ciò che si cerca e l'inizio di una parola (così funziona anche mentre si scrive)
function prefixDistance(t, w, max) {
  let best = Infinity;
  const from = Math.max(1, t.length - max);
  const to = Math.min(w.length, t.length + max);
  for (let len = from; len <= to; len++) {
    const dist = editDistance(t, w.slice(0, len));
    if (dist < best) best = dist;
  }
  return best;
}

// Confronta una parola cercata con una parola presente nei dati: { score, exact } oppure null
function tokenAgainstWord(t, w) {
  if (w === t) return { score: 100, exact: true };
  if (w.startsWith(t)) return { score: 90, exact: true };
  if (t.length >= 3 && w.includes(t)) return { score: 70, exact: true };
  const max = maxTypos(t.length);
  if (!max) return null;
  if (t.length < 8 && t[0] !== w[0]) return null; // sulle parole corte la prima lettera deve essere giusta
  const dist = prefixDistance(t, w, max);
  return dist <= max ? { score: 55 - 10 * dist, exact: false } : null;
}

// Indice di ricerca di un numero: etichette, nomi dei tag e sinonimi nascosti, già normalizzati
function buildSearchIndex(entry) {
  const fields = [];
  entry.labels.forEach(l => fields.push({ text: l, penalty: 0 }));
  (entry.synonyms || []).forEach(x => fields.push({ text: x, penalty: 5 }));
  entry.tags.forEach(t => fields.push({ text: t.name, penalty: 10 }));
  fields.forEach(f => {
    f.words = searchTokens(f.text);
    f.compact = f.words.join('');
  });
  entry.searchFields = fields;
}

function tokenAgainstEntry(t, entry) {
  let best = null;
  entry.searchFields.forEach(f => {
    const found = [];
    f.words.forEach(w => { const m = tokenAgainstWord(t, w); if (m) found.push(m); });
    // parole scritte attaccate: "prontosoccorso" dentro "pronto soccorso"
    if (t.length >= 4 && f.words.length > 1 && f.compact.includes(t)) found.push({ score: 75, exact: true });
    found.forEach(m => {
      const score = m.score - f.penalty;
      if (!best || score > best.score) best = { score: score, exact: m.exact };
    });
  });
  return best;
}

// Vale per questo numero? Restituisce { score, exact } oppure null
function searchEntry(entry, tokens, query) {
  if (!entry.searchFields) buildSearchIndex(entry);

  let total = 0;
  let exact = true;
  let matched = true;
  for (const t of tokens) {
    const m = tokenAgainstEntry(t, entry);
    if (!m) { matched = false; break; }
    total += m.score;
    if (!m.exact) exact = false;
  }
  let result = matched ? { score: total / tokens.length, exact: exact } : null;

  // ricerca per cifre: "2345" trova chi ha quel numero di telefono
  const qDigits = digitsOf(query);
  if (qDigits.length >= 3 && /^[\d\s+()./-]+$/.test(query) && digitsOf(entry.number).includes(qDigits)) {
    if (!result || result.score < 95) result = { score: 95, exact: true };
  }
  if (!result) return null;

  // bonus se ciò che scrivi coincide con un nome o ne è l'inizio
  const nq = normalize(query);
  const names = entry.labels.map(normalize);
  if (names.some(n => n === nq)) result.score += 50;
  else if (names.some(n => n.startsWith(nq))) result.score += 20;
  return result;
}

// Numeri trovati per una ricerca, dal più pertinente. `approximate` = nessuna corrispondenza esatta,
// quindi si mostrano quelli più simili (piccoli errori di battitura).
function searchEntries(entries, query, filterKey) {
  const tokens = searchTokens(query);
  if (!tokens.length) return { entries: [], approximate: false };

  const hits = [];
  entries.forEach(e => {
    if (!matchesFilter(e, filterKey)) return;
    const m = searchEntry(e, tokens, query);
    if (m) hits.push({ entry: e, score: m.score, exact: m.exact });
  });

  const exactHits = hits.filter(h => h.exact);
  const chosen = exactHits.length ? exactHits : hits;
  // a parità di pertinenza: nomi più corti per primi (Pediatria prima di "Ambulatorio pediatria"), poi alfabetico
  chosen.sort((a, b) =>
    b.score - a.score ||
    a.entry.labels[0].length - b.entry.labels[0].length ||
    normalize(a.entry.labels[0]).localeCompare(normalize(b.entry.labels[0]), 'it'));
  return { entries: chosen.map(h => h.entry), approximate: !exactHits.length && chosen.length > 0 };
}

// Questa etichetta contiene (anche con piccoli errori) qualcosa di ciò che è stato cercato?
function labelMatches(label, tokens) {
  const words = searchTokens(label);
  const compact = words.join('');
  return tokens.some(t =>
    words.some(w => tokenAgainstWord(t, w)) || (t.length >= 4 && words.length > 1 && compact.includes(t)));
}

function sortEntries(entries) {
  return entries.slice().sort((a, b) =>
    normalize(a.labels[0]).localeCompare(normalize(b.labels[0]), 'it'));
}

function telHref(number) {
  return 'tel:' + number.replace(/[^\d+]/g, '');
}

const FLAG_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22V4"/><path d="M4 4h13l-2.5 4.5L17 13H4"/></svg>';

const REPORT_MOTIVES = {
  nome: { label: 'Nome errato', short: 'nome' },
  numero: { label: 'Numero errato', short: 'numero' },
  etichetta: { label: 'Etichetta errata', short: 'etichetta' }
};

function resultCardHTML(entry, query) {
  const q = query || '';
  const tokens = searchTokens(q);
  const chips = entry.labels.map(l => {
    const isMatch = tokens.length > 0 && labelMatches(l, tokens);
    return '<span class="chip' + (isMatch ? ' chip-match' : '') + '">' +
      (isMatch ? highlight(l, q) : escapeHtml(l)) + '</span>';
  }).join('');
  const tags = entry.tags.map(t =>
    '<span class="tag tag-' + escapeHtml(t.key.replace(/[^a-z0-9]+/g, '-')) + '" style="' +
      colorStyle(t.color || tagColor(t.key)) + '">' + escapeHtml(t.name) + '</span>'
  ).join('');

  // pulsante di segnalazione (se è attivo il servizio) oppure, in alternativa, copia del numero
  const action = aggiunteConfigurato()
    ? '<div class="report-wrap"><button type="button" class="report-btn" data-key="' + escapeHtml(entryKey(entry)) +
        '" aria-label="Segnala un problema con questo numero" aria-haspopup="dialog" aria-expanded="false" ' +
        'title="Segnala un problema">' + FLAG_SVG + '</button></div>'
    : '<button class="copy-btn" data-number="' + escapeHtml(entry.number) +
        '" title="Copia numero" aria-label="Copia numero">⧉</button>';

  const rep = entry.report;
  const motives = rep ? rep.motives.filter(m => REPORT_MOTIVES[m]).map(m => REPORT_MOTIVES[m].short) : [];
  const warnBadge = rep
    ? '<span class="warn-badge" role="img" aria-label="Segnalato come possibile errore" ' +
      'title="Segnalato come possibile errore: in attesa di verifica">!</span>'
    : '';
  const warnNote = rep
    ? '<p class="reported-note">Segnalato come possibile errore' +
      (motives.length ? ' (' + motives.join(', ') + ')' : '') + ': in attesa di verifica.</p>'
    : '';

  return '<article class="result-card' + (isExternal(entry) ? ' is-external' : '') + (rep ? ' is-reported' : '') + '">' +
    '<div class="chips">' + chips + tags + '</div>' +
    '<div class="number-row">' +
      '<div class="number-main">' +
        '<a class="number" href="' + telHref(entry.number) + '">' + escapeHtml(entry.number) + '</a>' +
        warnBadge +
      '</div>' +
      action +
    '</div>' +
    warnNote +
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

// Costruisce l'elenco dei filtri a partire dai tag presenti nei dati:
// Tutti, Interni (solo se esistono anche numeri esterni), Esterni, Centri di riferimento
// e poi un filtro per ogni altro tag trovato (#NPI, #DH, #PS, ...), in ordine alfabetico.
function filterList(entries) {
  const list = [{ key: 'all', label: 'Tutti' }];
  const external = entries.filter(isExternal).length;
  if (external > 0 && external < entries.length) list.push({ key: 'interni', label: 'Interni' });
  if (entries.some(e => hasTag(e, 'esterno'))) list.push({ key: 'tag:esterno', label: 'Esterni', color: tagColor('esterno') });
  if (entries.some(e => hasTag(e, 'riferimento'))) list.push({ key: 'tag:riferimento', label: 'Centri di riferimento', color: tagColor('riferimento') });

  const custom = {};
  entries.forEach(e => e.tags.forEach(t => {
    if (t.key !== 'esterno' && t.key !== 'riferimento') custom[t.key] = t.name;
  }));
  Object.keys(custom)
    .sort((a, b) => custom[a].localeCompare(custom[b], 'it'))
    .forEach(k => list.push({ key: 'tag:' + k, label: custom[k], color: tagColor(k) }));
  return list;
}

// Mostra i pulsanti-filtro solo se c'è almeno un tag nei dati.
// onChange(filterKey) viene chiamata a ogni cambio; restituisce la funzione per leggere il filtro corrente.
function setupFilters(container, entries, onChange) {
  let current = 'all';
  const available = filterList(entries);

  if (available.length < 2) {
    container.hidden = true;
    return () => 'all';
  }

  container.hidden = false;
  container.innerHTML = available.map(f =>
    '<button type="button" class="filter-btn' + (f.color ? ' filter-tag' : '') + '"' +
      (f.color ? ' style="' + colorStyle(f.color) + '"' : '') +
      ' data-filter="' + escapeHtml(f.key) + '" aria-pressed="' + (f.key === current) + '">' +
      escapeHtml(f.label) + '</button>'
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
  const list = Object.entries(TAG_DEFS).map(([key, def]) => ({ key: key, name: def.name, color: tagColor(key) }));
  entries.forEach(e => e.tags.forEach(t => {
    if (!list.some(x => x.key === t.key)) list.push({ key: t.key, name: t.name, color: tagColor(t.key) });
  }));
  return list;
}

// Etichette da offrire nel modulo: se lo script Google comunica l'elenco di quelle consentite,
// si mostrano solo queste (così il modulo non propone mai ciò che lo script rifiuterebbe)
function formTags(entries, serviceTags) {
  const all = availableTags(entries);
  if (!serviceTags || !serviceTags.length) return all;
  const out = all.filter(t => serviceTags.includes(t.key));
  serviceTags.forEach(k => {
    if (!out.some(t => t.key === k)) out.push({ key: k, name: k.charAt(0).toUpperCase() + k.slice(1), color: tagColor(k) });
  });
  return out;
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

// Data di aggiornamento + eventuali avvisi sul servizio dei numeri aggiunti dagli utenti
function showFooterInfo(data) {
  showLastUpdate(data.updated);
  showVersion(data);
  const warn = document.getElementById('data-warning');
  if (!warn) return;
  if (data.extraError) {
    warn.textContent = 'I numeri aggiunti dagli utenti non sono disponibili al momento.';
    warn.hidden = false;
  } else if (data.serviceOld) {
    warn.textContent = 'Il servizio Google non è aggiornato all\'ultima versione: segnalazioni ed etichette potrebbero non funzionare.';
    warn.hidden = false;
  } else {
    warn.hidden = true;
  }
}

// ---- Segnalazione di un numero errato (fumetto con opzioni) ----

// Collega i pulsanti di segnalazione presenti in `container`.
// `entries` sono i numeri mostrati; `rerender()` ridisegna la pagina dopo una segnalazione.
function setupReports(container, entries, rerender) {
  if (!aggiunteConfigurato()) return;

  const byKey = new Map(entries.map(e => [entryKey(e), e]));
  let open = null; // { btn, pop, card, entry }

  function close(returnFocus) {
    if (!open) return;
    open.pop.remove();
    open.btn.setAttribute('aria-expanded', 'false');
    open.card.classList.remove('has-popover');
    if (returnFocus) open.btn.focus();
    open = null;
  }

  function openFor(btn) {
    close(false);
    const entry = byKey.get(btn.getAttribute('data-key'));
    if (!entry) return;
    const wrap = btn.closest('.report-wrap');
    const card = btn.closest('.result-card');

    const pop = document.createElement('div');
    pop.className = 'report-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Segnala un problema con questo numero');
    pop.innerHTML =
      '<p class="report-title">Cosa c\'è di sbagliato?</p>' +
      Object.keys(REPORT_MOTIVES).map(k =>
        '<label class="report-opt"><input type="checkbox" value="' + k + '"> ' + REPORT_MOTIVES[k].label + '</label>'
      ).join('') +
      '<label class="report-text"><span class="sr-only">Note (facoltative)</span>' +
        '<textarea rows="2" maxlength="200" placeholder="Scrivi qui (facoltativo)"></textarea></label>' +
      '<p class="report-error" role="alert" hidden></p>' +
      '<div class="report-actions">' +
        '<button type="button" class="btn-secondary btn-small" data-act="cancel">Annulla</button>' +
        '<button type="button" class="btn-primary btn-small" data-act="send">Invia segnalazione</button>' +
      '</div>';
    wrap.appendChild(pop);
    card.classList.add('has-popover');
    btn.setAttribute('aria-expanded', 'true');
    open = { btn, pop, card, entry };
    pop.querySelector('input').focus();
  }

  async function send() {
    if (!open) return;
    const { pop, entry } = open;
    const err = pop.querySelector('.report-error');
    const sendBtn = pop.querySelector('[data-act="send"]');
    const motives = [...pop.querySelectorAll('input[type="checkbox"]:checked')].map(i => i.value);
    const note = pop.querySelector('textarea').value.trim();

    if (!motives.length && !note) {
      err.textContent = 'Scegli almeno un motivo o scrivi una nota.';
      err.hidden = false;
      return;
    }
    err.hidden = true;
    sendBtn.disabled = true;
    sendBtn.textContent = 'Invio…';

    try {
      const res = await fetch(AGGIUNTE_URL.trim(), {
        method: 'POST',
        // text/plain evita la richiesta preliminare che Google Apps Script non gestisce
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          azione: 'segnala',
          numero: entry.number,
          nome: entry.labels[0],
          motivi: motives,
          nota: note,
          sito: ''
        })
      });
      const out = await res.json();
      if (!(out && out.ok)) throw new Error((out && out.errore) || 'Non è stato possibile inviare la segnalazione.');

      // subito visibile anche qui: il numero risulta segnalato
      const prev = entry.report;
      entry.report = {
        number: entry.number,
        name: entry.labels[0],
        motives: [...new Set((prev ? prev.motives : []).concat(motives))],
        count: (prev ? prev.count : 0) + 1
      };
      pop.innerHTML = '<p class="report-thanks">Grazie! Segnalazione inviata: il numero resterà contrassegnato finché non sarà verificato.</p>';
      setTimeout(() => {
        if (open && open.pop === pop) close(false);
        rerender();
      }, 1800);
    } catch (e) {
      err.textContent = (e.name === 'TypeError' || e.name === 'SyntaxError')
        ? 'Non sono riuscito a contattare il servizio. Riprova tra poco.'
        : (e.message === 'Codice di accesso non valido.'
            // la vecchia versione dello script Google trattava ogni invio come un nuovo numero
            ? 'Il servizio Google non è ancora aggiornato per le segnalazioni: avvisa il referente della rubrica.'
            : e.message);
      err.hidden = false;
      sendBtn.disabled = false;
      sendBtn.textContent = 'Invia segnalazione';
    }
  }

  container.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.report-btn');
    if (btn) {
      if (open && open.btn === btn) close(true);
      else openFor(btn);
      return;
    }
    const act = ev.target.closest('[data-act]');
    if (!act || !open || !open.pop.contains(act)) return;
    if (act.getAttribute('data-act') === 'cancel') close(true);
    else if (act.getAttribute('data-act') === 'send') send();
  });

  // clic fuori dal fumetto o tasto Esc lo chiudono
  document.addEventListener('click', (ev) => {
    if (open && !open.pop.contains(ev.target) && !open.btn.contains(ev.target)) close(false);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && open) close(true);
  });
}

// Piccola scritta con la versione dei file (e dello script Google, se è configurato)
function showVersion(data) {
  const el = document.getElementById('app-version');
  if (!el) return;
  let text = 'versione ' + PONTOS_VERSION;
  if (data && aggiunteConfigurato()) {
    if (data.serviceVersion) text += ' · servizio Google ' + data.serviceVersion;
    else if (data.serviceOld) text += ' · servizio Google: versione vecchia';
  }
  el.textContent = text;
}

if (typeof document !== 'undefined') showVersion();
