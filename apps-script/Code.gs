/**
 * Pontos — numeri aggiunti dagli utenti e segnalazioni di errori
 *
 * Va incollato in Google Apps Script, collegato a un Foglio Google (vedi README).
 *  - Scheda "Aggiunte":     numeri inseriti dal modulo "Inserisci numero" (compaiono subito in rubrica)
 *  - Scheda "Segnalazioni": errori segnalati dagli utenti con il pulsante a forma di bandierina
 */

// Nomi delle schede del foglio
const NOME_FOGLIO = 'Aggiunte';
const NOME_FOGLIO_SEGNALAZIONI = 'Segnalazioni';

// Etichette che gli utenti possono scegliere (nomi in minuscolo, come i tag del data.csv senza #).
const ETICHETTE_AMMESSE = ['esterno', 'riferimento'];

// Indirizzo pubblico del tuo data.csv, ad esempio https://nomeutente.github.io/nome-repo/data.csv
// Se lo imposti, tutte le etichette già usate nel data.csv (#NPI, #DH, #PS, ...) vengono accettate
// in automatico, senza doverle elencare qui sopra. Se lo lasci vuoto valgono solo quelle di ETICHETTE_AMMESSE.
const DATA_CSV_URL = '';

// Limiti anti-abuso
const MAX_PER_ORA = 30;                // numeri aggiunti in un'ora (tutti gli utenti insieme)
const MAX_TOTALE = 500;                // righe massime nella scheda Aggiunte
const MAX_SEGNALAZIONI_ORA = 60;       // segnalazioni accettate in un'ora
const MAX_SEGNALAZIONI_TOTALE = 500;   // righe massime nella scheda Segnalazioni

// Motivi di segnalazione ammessi (devono coincidere con quelli del sito)
const MOTIVI_SEGNALAZIONE = ['nome', 'numero', 'etichetta'];

// Colonne "Aggiunte":     A numero | B nome | C etichette | D origine | E inserito il
const INTESTAZIONE = ['Numero', 'Nome', 'Etichette', 'Origine', 'Inserito il'];
// Colonne "Segnalazioni": A numero | B nome | C motivi | D note | E n. segnalazioni | F ultima segnalazione | G stato
const INTESTAZIONE_SEGN = ['Numero', 'Nome', 'Motivi', 'Note', 'Segnalazioni', 'Ultima segnalazione', 'Stato'];

/** Eseguila una volta dall'editor per creare le schede e concedere i permessi. */
function inizializza() {
  // tutto testo: così lo zero iniziale dei numeri non viene perso
  foglio_().getRange('A:E').setNumberFormat('@');
  foglioSegnalazioni_().getRange('A:G').setNumberFormat('@');
}

function creaFoglio_(nome, intestazione) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    sh.getRange(1, 1, 1, intestazione.length).setValues([intestazione]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function foglio_() {
  return creaFoglio_(NOME_FOGLIO, INTESTAZIONE);
}

function foglioSegnalazioni_() {
  return creaFoglio_(NOME_FOGLIO_SEGNALAZIONI, INTESTAZIONE_SEGN);
}

function righe_(sh, colonne) {
  const ultima = sh.getLastRow();
  return ultima >= 2 ? sh.getRange(2, 1, ultima - 1, colonne).getValues() : [];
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

// Testo "pulito": niente a capo e niente caratteri iniziali che Excel leggerebbe come formula
function pulisciTesto_(s) {
  return String(s || '')
    .replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^[=+\-@#\s]+/, '');
}

function segnalazioneAperta_(r) {
  const stato = normalizza_(r[6]);
  return stato === '' || stato === 'aperta';
}

/** Il sito legge da qui l'elenco, nello stesso formato del data.csv. */
function doGet(e) {
  const azione = (e && e.parameter && e.parameter.azione) || 'elenco';
  if (azione !== 'elenco') return json_({ ok: false, errore: 'Azione non valida.' });

  const righe = [];

  // numeri aggiunti dagli utenti
  righe_(foglio_(), INTESTAZIONE.length).forEach(function (r) {
    const numero = String(r[0]).trim();
    const nome = String(r[1]).trim();
    if (!numero || !nome) return;
    const celle = [numero, nome];
    String(r[2]).split(/\s+/).filter(Boolean).forEach(function (t) { celle.push(t); });
    const origine = String(r[3]).trim();
    if (origine) celle.push(origine);
    righe.push(celle.map(csvCampo_).join(','));
  });

  // segnalazioni ancora aperte: il sito mostra un punto esclamativo sul numero
  // (le note scritte dagli utenti restano solo nel foglio, non vengono pubblicate)
  righe_(foglioSegnalazioni_(), INTESTAZIONE_SEGN.length).forEach(function (r) {
    if (!segnalazioneAperta_(r)) return;
    const numero = String(r[0]).trim();
    const nome = String(r[1]).trim();
    if (!numero || !nome) return;
    const motivi = String(r[2]).split(',').map(function (m) { return m.trim(); }).filter(Boolean).join('+');
    righe.push(['#segnalazione', numero, nome, motivi, String(r[4] || 1)].map(csvCampo_).join(','));
  });

  return ContentService.createTextOutput(righe.join('\n')).setMimeType(ContentService.MimeType.TEXT);
}

// Porta un'etichetta alla forma standard: "#Pronto-Soccorso" -> "pronto soccorso"
function chiaveEtichetta_(s) {
  let k = normalizza_(String(s).replace(/^#+/, '')).replace(/[-_\s]+/g, ' ').trim();
  if (k === 'esterni') k = 'esterno';
  if (k === 'centro riferimento' || k === 'centro di riferimento') k = 'riferimento';
  return k;
}

// Etichette che gli utenti possono usare: quelle elencate sopra + quelle trovate nel data.csv online
function etichetteAmmesse_() {
  const ammesse = ETICHETTE_AMMESSE.map(chiaveEtichetta_);
  if (!DATA_CSV_URL) return ammesse;

  const cache = CacheService.getScriptCache();
  let dalFile = null;
  const salvate = cache.get('etichette_data_csv');
  if (salvate) {
    dalFile = JSON.parse(salvate);
  } else {
    try {
      const risposta = UrlFetchApp.fetch(DATA_CSV_URL, { muteHttpExceptions: true });
      if (risposta.getResponseCode() === 200) {
        dalFile = [];
        const testo = risposta.getContentText();
        const cerca = /(?:^|,)[ \t]*#([^,\r\n"]+)/gm;
        let m;
        while ((m = cerca.exec(testo)) !== null) {
          const k = chiaveEtichetta_(m[1]);
          if (k && ['interni', 'utente', 'aggiornamento', 'segnalazione'].indexOf(k) === -1 && dalFile.indexOf(k) === -1) {
            dalFile.push(k);
          }
        }
        cache.put('etichette_data_csv', JSON.stringify(dalFile), 600); // si aggiorna ogni 10 minuti
      }
    } catch (err) {
      dalFile = null;
    }
  }
  (dalFile || []).forEach(function (k) { if (ammesse.indexOf(k) === -1) ammesse.push(k); });
  return ammesse;
}

/** Controlla i dati di un nuovo numero (le stesse regole del modulo, ma lato server). */
function valida_(dati) {
  const numero = String(dati.numero || '').trim().replace(/\s+/g, ' ');
  const cif = cifre_(numero);
  if (!numero || numero.length > 30 || !/^[0-9+\s().\/-]+$/.test(numero) || cif.length < 3 || cif.length > 15) {
    return { errore: 'Numero di telefono non valido.' };
  }

  const nome = pulisciTesto_(dati.nome);
  if (!nome || nome.length > 80) return { errore: 'Nome non valido.' };

  const richieste = Array.isArray(dati.etichette) ? dati.etichette : [];
  const tag = [];
  if (richieste.length) {
    const ammesse = etichetteAmmesse_();
    for (let i = 0; i < richieste.length; i++) {
      const k = chiaveEtichetta_(richieste[i]);
      if (ammesse.indexOf(k) === -1) return { errore: 'Etichetta non consentita.' };
      if (tag.indexOf(k) === -1) tag.push(k);
    }
  }
  return { numero: numero, nome: nome, tag: tag };
}

/** Aggiunge un nuovo numero alla scheda "Aggiunte". */
function aggiungi_(dati) {
  const codiceAtteso = PropertiesService.getScriptProperties().getProperty('CODICE');
  if (codiceAtteso && String(dati.codice || '').trim() !== codiceAtteso) {
    return { ok: false, errore: 'Codice di accesso non valido.' };
  }

  const v = valida_(dati);
  if (v.errore) return { ok: false, errore: v.errore };

  const sh = foglio_();
  const ultima = sh.getLastRow();
  const esistenti = righe_(sh, INTESTAZIONE.length);

  if (esistenti.length >= MAX_TOTALE) {
    return { ok: false, errore: 'Limite di numeri raggiunto: contatta il referente della rubrica.' };
  }

  const unOraFa = Date.now() - 60 * 60 * 1000;
  const recenti = esistenti.filter(function (r) {
    const t = new Date(String(r[4])).getTime();
    return !isNaN(t) && t > unOraFa;
  }).length;
  if (recenti >= MAX_PER_ORA) {
    return { ok: false, errore: 'Troppe aggiunte in poco tempo: riprova più tardi.' };
  }

  // lo stesso numero con lo stesso nome non viene duplicato (es. doppio tocco sul pulsante)
  const chiave = cifre_(v.numero) + '|' + normalizza_(v.nome);
  const doppio = esistenti.some(function (r) {
    return cifre_(r[0]) + '|' + normalizza_(r[1]) === chiave;
  });
  if (doppio) return { ok: true, duplicato: true };

  const etichette = v.tag.length
    ? v.tag.map(function (t) { return '#' + t.replace(/\s+/g, '-'); }).join(' ')
    : '#interni';
  sh.getRange(ultima + 1, 1, 1, INTESTAZIONE.length).setNumberFormat('@').setValues([[
    v.numero, v.nome, etichette, '(utente)', new Date().toISOString()
  ]]);
  return { ok: true };
}

/** Registra una segnalazione nella scheda "Segnalazioni". */
function segnala_(dati) {
  const numero = String(dati.numero || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (cifre_(numero).length < 3) return { ok: false, errore: 'Numero non valido.' };

  const nome = pulisciTesto_(dati.nome).slice(0, 80);
  if (!nome) return { ok: false, errore: 'Nome non valido.' };

  const richiesti = Array.isArray(dati.motivi) ? dati.motivi : [];
  const motivi = [];
  for (let i = 0; i < richiesti.length; i++) {
    const m = normalizza_(richiesti[i]);
    if (MOTIVI_SEGNALAZIONE.indexOf(m) === -1) return { ok: false, errore: 'Motivo non valido.' };
    if (motivi.indexOf(m) === -1) motivi.push(m);
  }
  const nota = pulisciTesto_(dati.nota).slice(0, 200);
  if (!motivi.length && !nota) return { ok: false, errore: 'Scegli almeno un motivo o scrivi una nota.' };

  const sh = foglioSegnalazioni_();
  const esistenti = righe_(sh, INTESTAZIONE_SEGN.length);
  const adesso = new Date().toISOString();

  const unOraFa = Date.now() - 60 * 60 * 1000;
  const recenti = esistenti.filter(function (r) {
    const t = new Date(String(r[5])).getTime();
    return !isNaN(t) && t > unOraFa;
  }).length;
  if (recenti >= MAX_SEGNALAZIONI_ORA) {
    return { ok: false, errore: 'Troppe segnalazioni in poco tempo: riprova più tardi.' };
  }

  // se esiste già una segnalazione aperta per questo numero e questo nome, la aggiorno
  const chiave = cifre_(numero) + '|' + normalizza_(nome);
  let indice = -1;
  for (let i = 0; i < esistenti.length; i++) {
    if (segnalazioneAperta_(esistenti[i]) && cifre_(esistenti[i][0]) + '|' + normalizza_(esistenti[i][1]) === chiave) {
      indice = i;
      break;
    }
  }

  if (indice >= 0) {
    const r = esistenti[indice];
    const motiviUniti = String(r[2]).split(',').map(function (m) { return m.trim(); }).filter(Boolean);
    motivi.forEach(function (m) { if (motiviUniti.indexOf(m) === -1) motiviUniti.push(m); });
    let note = String(r[3]);
    if (nota && note.indexOf(nota) === -1) note = (note ? note + ' | ' : '') + nota;
    sh.getRange(indice + 2, 3, 1, 4).setNumberFormat('@').setValues([[
      motiviUniti.join(', '), note.slice(0, 500), String((parseInt(r[4], 10) || 1) + 1), adesso
    ]]);
    return { ok: true };
  }

  if (esistenti.length >= MAX_SEGNALAZIONI_TOTALE) {
    return { ok: false, errore: 'Troppe segnalazioni in attesa: contatta il referente della rubrica.' };
  }
  sh.getRange(sh.getLastRow() + 1, 1, 1, INTESTAZIONE_SEGN.length).setNumberFormat('@').setValues([[
    numero, nome, motivi.join(', '), nota, '1', adesso, 'aperta'
  ]]);
  return { ok: true };
}

/** Il modulo e il pulsante di segnalazione del sito inviano qui i loro dati. */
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

    const azione = String(dati.azione || 'aggiungi');
    if (azione === 'segnala') return json_(segnala_(dati));
    if (azione === 'aggiungi') return json_(aggiungi_(dati));
    return json_({ ok: false, errore: 'Azione non valida.' });
  } catch (err) {
    return json_({ ok: false, errore: 'Errore del servizio, riprova più tardi.' });
  } finally {
    lock.releaseLock();
  }
}
