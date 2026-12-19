/**
 * Pontos — raccolta dei numeri aggiunti dagli utenti
 *
 * Va incollato in Google Apps Script, collegato a un Foglio Google (vedi README).
 * Riceve i numeri dal modulo "Inserisci numero", li salva nel foglio "Aggiunte"
 * (così compaiono subito in rubrica) e, se configurato, li scrive anche in fondo
 * al file data.csv della repository GitHub.
 */

// Nome del foglio in cui vengono salvati i numeri
const NOME_FOGLIO = 'Aggiunte';

// Etichette che gli utenti possono scegliere (nomi in minuscolo, come i tag del data.csv senza #).
// Se crei una nuova etichetta nel data.csv e vuoi che gli utenti possano usarla, aggiungila anche qui.
const ETICHETTE_AMMESSE = ['esterno', 'riferimento'];

// Limiti anti-abuso
const MAX_PER_ORA = 30;   // aggiunte accettate in un'ora (tutti gli utenti insieme)
const MAX_TOTALE = 500;   // righe massime nel foglio

// Colonne del foglio: A numero | B nome | C etichette | D origine | E inserito il | F su GitHub
const INTESTAZIONE = ['Numero', 'Nome', 'Etichette', 'Origine', 'Inserito il', 'Su GitHub'];

/** Eseguila una volta dall'editor (e dopo ogni aggiornamento dello script) per preparare il foglio. */
function inizializza() {
  const sh = foglio_();
  sh.getRange(1, 1, 1, INTESTAZIONE.length).setValues([INTESTAZIONE]);
  // tutto testo: così lo zero iniziale dei numeri non viene perso
  sh.getRange('A:F').setNumberFormat('@');
}

function foglio_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(NOME_FOGLIO);
  if (!sh) {
    sh = ss.insertSheet(NOME_FOGLIO);
    sh.getRange(1, 1, 1, INTESTAZIONE.length).setValues([INTESTAZIONE]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function normalizza_(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function cifre_(s) {
  return String(s || '').replace(/\D/g, '');
}

function csvCampo_(v) {
  v = String(v);
  return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Trasforma una riga del foglio nella riga di testo nel formato del data.csv (oppure null). */
function rigaCsv_(r) {
  const numero = String(r[0]).trim();
  const nome = String(r[1]).trim();
  if (!numero || !nome) return null;
  const celle = [numero, nome];
  String(r[2]).split(/\s+/).filter(Boolean).forEach(function (t) { celle.push(t); });
  const origine = String(r[3]).trim();
  if (origine) celle.push(origine);
  return celle.map(csvCampo_).join(',');
}

/** Il sito legge da qui l'elenco, nello stesso formato del data.csv. */
function doGet(e) {
  const azione = (e && e.parameter && e.parameter.azione) || 'elenco';
  if (azione !== 'elenco') return json_({ ok: false, errore: 'Azione non valida.' });

  const sh = foglio_();
  const ultima = sh.getLastRow();
  const righe = [];
  if (ultima >= 2) {
    sh.getRange(2, 1, ultima - 1, INTESTAZIONE.length).getValues().forEach(function (r) {
      const riga = rigaCsv_(r);
      if (riga) righe.push(riga);
    });
  }
  return ContentService.createTextOutput(righe.join('\n')).setMimeType(ContentService.MimeType.TEXT);
}

/** Controlla i dati ricevuti (le stesse regole del modulo, ma lato server). */
function valida_(dati) {
  const numero = String(dati.numero || '').trim().replace(/\s+/g, ' ');
  const cif = cifre_(numero);
  if (!numero || numero.length > 30 || !/^[0-9+\s().\/-]+$/.test(numero) || cif.length < 3 || cif.length > 15) {
    return { errore: 'Numero di telefono non valido.' };
  }

  // niente a capo e niente caratteri iniziali che Excel leggerebbe come formula
  const nome = String(dati.nome || '')
    .replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^[=+\-@#\s]+/, '');
  if (!nome || nome.length > 80) return { errore: 'Nome non valido.' };

  const richieste = Array.isArray(dati.etichette) ? dati.etichette : [];
  const tag = [];
  for (let i = 0; i < richieste.length; i++) {
    const k = normalizza_(richieste[i]);
    if (ETICHETTE_AMMESSE.indexOf(k) === -1) return { errore: 'Etichetta non consentita.' };
    if (tag.indexOf(k) === -1) tag.push(k);
  }
  return { numero: numero, nome: nome, tag: tag };
}

// ---------- Scrittura su GitHub (facoltativa) ----------
// Si attiva solo se nelle Proprietà dello script ci sono GITHUB_TOKEN e GITHUB_REPO (vedi README).

function githubConfig_() {
  const p = PropertiesService.getScriptProperties();
  const token = p.getProperty('GITHUB_TOKEN');
  const repo = p.getProperty('GITHUB_REPO');
  if (!token || !repo) return null;
  return {
    token: token,
    repo: repo,                                        // es. mionome/pontos
    branch: p.getProperty('GITHUB_BRANCH') || '',      // vuoto = ramo principale
    file: p.getProperty('GITHUB_FILE') || 'data.csv'
  };
}

function githubRichiesta_(cfg, metodo, payload) {
  const url = 'https://api.github.com/repos/' + cfg.repo + '/contents/' + encodeURI(cfg.file) +
    (metodo === 'get' && cfg.branch ? '?ref=' + encodeURIComponent(cfg.branch) : '');
  const opzioni = {
    method: metodo,
    muteHttpExceptions: true,
    headers: {
      'Authorization': 'Bearer ' + cfg.token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Pontos-AppsScript'
    }
  };
  if (payload) {
    opzioni.contentType = 'application/json';
    opzioni.payload = JSON.stringify(payload);
  }
  const r = UrlFetchApp.fetch(url, opzioni);
  return { codice: r.getResponseCode(), corpo: r.getContentText() };
}

/** Aggiunge una riga in fondo al file su GitHub. Restituisce { ok, errore }. */
function aggiungiRigaGitHub_(riga) {
  const cfg = githubConfig_();
  if (!cfg) return { ok: false, errore: 'GitHub non configurato.' };

  for (let tentativo = 0; tentativo < 2; tentativo++) {
    const lettura = githubRichiesta_(cfg, 'get');
    if (lettura.codice !== 200) return { ok: false, errore: 'GitHub (lettura): errore ' + lettura.codice };

    const info = JSON.parse(lettura.corpo);
    const testo = Utilities.newBlob(Utilities.base64Decode(String(info.content).replace(/\s/g, ''))).getDataAsString('UTF-8');
    const aCapo = testo.indexOf('\r\n') !== -1 ? '\r\n' : '\n';

    // se la riga c'è già (per esempio copiata a mano) non la duplico
    if (testo.split(/\r?\n/).indexOf(riga) !== -1) return { ok: true, giaPresente: true };

    const nuovo = testo + (testo === '' || /\n$/.test(testo) ? '' : aCapo) + riga + aCapo;
    const payload = {
      message: 'Pontos: numero aggiunto da un utente',
      content: Utilities.base64Encode(nuovo, Utilities.Charset.UTF_8),
      sha: info.sha
    };
    if (cfg.branch) payload.branch = cfg.branch;

    const scrittura = githubRichiesta_(cfg, 'put', payload);
    if (scrittura.codice === 200 || scrittura.codice === 201) return { ok: true };
    if (scrittura.codice !== 409 && scrittura.codice !== 422) {
      return { ok: false, errore: 'GitHub (scrittura): errore ' + scrittura.codice };
    }
    // 409/422: il file è cambiato nel frattempo, rileggo e riprovo una volta
  }
  return { ok: false, errore: 'GitHub: il file è stato modificato nel frattempo.' };
}

/**
 * Riprova a scrivere su GitHub le righe che non ce l'hanno fatta (colonna "Su GitHub" = no).
 * Eseguila a mano dall'editor dopo aver sistemato il problema (token scaduto, ecc.).
 */
function riprovaGitHub() {
  if (!githubConfig_()) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = foglio_();
    const ultima = sh.getLastRow();
    if (ultima < 2) return;
    sh.getRange(2, 1, ultima - 1, INTESTAZIONE.length).getValues().forEach(function (r, i) {
      if (String(r[5]).trim() !== 'no') return;
      const riga = rigaCsv_(r);
      if (!riga) return;
      if (aggiungiRigaGitHub_(riga).ok) sh.getRange(i + 2, 6).setValue('sì');
    });
  } finally {
    lock.releaseLock();
  }
}

// ---------- Ricezione dei nuovi numeri ----------

/** Il modulo del sito invia qui i nuovi numeri. */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
  } catch (err) {
    return json_({ ok: false, errore: 'Servizio occupato, riprova tra poco.' });
  }

  try {
    let dati;
    try {
      dati = JSON.parse(e.postData.contents);
    } catch (err) {
      return json_({ ok: false, errore: 'Richiesta non valida.' });
    }

    // campo trappola: i veri utenti non lo vedono né lo compilano
    if (dati.sito) return json_({ ok: true });

    const codiceAtteso = PropertiesService.getScriptProperties().getProperty('CODICE');
    if (codiceAtteso && String(dati.codice || '').trim() !== codiceAtteso) {
      return json_({ ok: false, errore: 'Codice di accesso non valido.' });
    }

    const v = valida_(dati);
    if (v.errore) return json_({ ok: false, errore: v.errore });

    const sh = foglio_();
    const ultima = sh.getLastRow();
    const esistenti = ultima >= 2 ? sh.getRange(2, 1, ultima - 1, INTESTAZIONE.length).getValues() : [];

    if (esistenti.length >= MAX_TOTALE) {
      return json_({ ok: false, errore: 'Limite di numeri raggiunto: contatta il referente della rubrica.' });
    }

    const unOraFa = Date.now() - 60 * 60 * 1000;
    const recenti = esistenti.filter(function (r) {
      const t = new Date(String(r[4])).getTime();
      return !isNaN(t) && t > unOraFa;
    }).length;
    if (recenti >= MAX_PER_ORA) {
      return json_({ ok: false, errore: 'Troppe aggiunte in poco tempo: riprova più tardi.' });
    }

    // lo stesso numero con lo stesso nome non viene duplicato (es. doppio tocco sul pulsante)
    const chiave = cifre_(v.numero) + '|' + normalizza_(v.nome);
    const doppio = esistenti.some(function (r) {
      return cifre_(r[0]) + '|' + normalizza_(r[1]) === chiave;
    });
    if (doppio) return json_({ ok: true, duplicato: true });

    const tokens = v.tag.length
      ? v.tag.map(function (t) { return '#' + t.replace(/\s+/g, '-'); })
      : ['#interni'];
    const riga = [v.numero, v.nome].concat(tokens, ['(utente)']).map(csvCampo_).join(',');
    const suGitHub = githubConfig_() ? 'no' : '';

    // 1) salvo nel foglio: da questo momento il numero è visibile in rubrica
    const posizione = ultima + 1;
    sh.getRange(posizione, 1, 1, INTESTAZIONE.length).setNumberFormat('@').setValues([[
      v.numero, v.nome, tokens.join(' '), '(utente)', new Date().toISOString(), suGitHub
    ]]);

    // 2) se configurato, lo scrivo anche in data.csv su GitHub; un errore qui non perde il numero
    if (suGitHub) {
      let esito;
      try {
        esito = aggiungiRigaGitHub_(riga);
      } catch (err) {
        esito = { ok: false };
      }
      if (esito.ok) sh.getRange(posizione, 6).setValue('sì');
    }
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, errore: 'Errore del servizio, riprova più tardi.' });
  } finally {
    lock.releaseLock();
  }
}
