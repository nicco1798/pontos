(async function () {
  const form = document.getElementById('add-form');
  const numberEl = document.getElementById('f-number');
  const nameEl = document.getElementById('f-name');
  const codeEl = document.getElementById('f-code');
  const honeypotEl = document.getElementById('f-website');
  const fieldCode = document.getElementById('field-code');
  const tagBox = document.getElementById('tag-options');
  const tagsNote = document.getElementById('tags-note');
  const errNumber = document.getElementById('err-number');
  const errName = document.getElementById('err-name');
  const errCode = document.getElementById('err-code');
  const sendError = document.getElementById('send-error');
  const dupNote = document.getElementById('note-dup');
  const btnSend = document.getElementById('btn-send');
  const formHint = document.getElementById('form-hint');

  // pannello "numero aggiunto" (modalità normale)
  const done = document.getElementById('done');
  const doneTitle = document.getElementById('done-title');
  const doneMsg = document.getElementById('done-msg');
  const btnAgain = document.getElementById('btn-again');

  // pannello "proposta" (modalità di riserva, senza servizio configurato)
  const result = document.getElementById('result');
  const resultTitle = document.getElementById('result-title');
  const resultMsg = document.getElementById('result-msg');
  const proposalText = document.getElementById('proposal-text');
  const mailLink = document.getElementById('mail-link');
  const btnCopy = document.getElementById('btn-copy');
  const btnNew = document.getElementById('btn-new');
  const copyStatus = document.getElementById('copy-status');

  const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  const NUMBER_RE = /^[0-9+\s().\/-]+$/;

  // Modalità normale: il numero viene salvato subito e compare in rubrica.
  // Modalità di riserva (AGGIUNTE_URL vuoto): si prepara solo una proposta da inviare via email.
  const instant = aggiunteConfigurato();
  const needCode = instant && typeof RICHIEDI_CODICE !== 'undefined' && RICHIEDI_CODICE === true;
  const emailConfigured = typeof PROPOSTE_EMAIL === 'string' && EMAIL_RE.test(PROPOSTE_EMAIL.trim());
  let sending = false;

  if (instant) {
    btnSend.textContent = 'Aggiungi alla rubrica';
    formHint.textContent = 'Il numero comparirà subito in rubrica, con la dicitura «aggiunto dagli utenti».';
  } else {
    btnSend.textContent = emailConfigured ? 'Invia proposta per email' : 'Prepara proposta';
    formHint.textContent = 'Le proposte vengono controllate prima di comparire in rubrica.';
  }
  fieldCode.hidden = !needCode;

  // Le etichette di base compaiono subito; quelle già usate nel data.csv (#NPI, #DH, ...)
  // si aggiungono appena la rubrica è stata letta.
  let entries = [];
  let tags = availableTags(entries);

  function renderTags(checkedKeys) {
    tagBox.innerHTML = tags.map(t =>
      '<label class="tag-choice" style="' + colorStyle(t.color) + '"><input type="checkbox" class="sr-only" name="tag" value="' +
        escapeHtml(t.key) + '"' + (checkedKeys.includes(t.key) ? ' checked' : '') + '><span>' + escapeHtml(t.name) + '</span></label>'
    ).join('');
  }
  renderTags([]);

  // La lettura della rubrica avviene in sottofondo (parte in fondo al file): il modulo è già utilizzabile
  async function caricaRubrica() {
    try {
      const data = await loadData();
      entries = data.entries;
      showFooterInfo(data);
      const checked = [...tagBox.querySelectorAll('input:checked')].map(i => i.value);
      tags = formTags(entries, data.serviceTags);
      renderTags(checked);
      updateDuplicateNote();
    } catch (err) {
      // il modulo funziona comunque, ma avviso che mancano le etichette personalizzate
      tagsNote.textContent = 'Non sono riuscito a leggere le etichette della rubrica: ricarica la pagina per vedere anche quelle personalizzate.';
      tagsNote.hidden = false;
    }
  }

  function selectedTags() {
    const keys = [...tagBox.querySelectorAll('input:checked')].map(i => i.value);
    return tags.filter(t => keys.includes(t.key));
  }

  function findDuplicates() {
    const d = digitsOf(numberEl.value);
    if (d.length < 3) return [];
    return entries.filter(e => digitsOf(e.number) === d);
  }

  function duplicateText(found) {
    return 'Questo numero è già in rubrica come: ' +
      found.map(e => e.labels.join(', ')).join('; ') + '.';
  }

  function updateDuplicateNote() {
    const found = findDuplicates();
    if (found.length) {
      dupNote.textContent = duplicateText(found) + ' Puoi comunque aggiungere un nome diverso.';
      dupNote.hidden = false;
    } else {
      dupNote.hidden = true;
    }
  }

  function setError(el, input, message) {
    el.textContent = message || '';
    el.hidden = !message;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  // Controlla i campi e restituisce i valori ripuliti (oppure null se qualcosa non va)
  function validate() {
    let ok = true;

    const number = numberEl.value.trim().replace(/\s+/g, ' ');
    const digits = digitsOf(number);
    let numberError = '';
    if (!number) numberError = 'Inserisci il numero di telefono.';
    else if (!NUMBER_RE.test(number)) numberError = 'Il numero può contenere solo cifre, spazi e i simboli + ( ) - / .';
    else if (digits.length < 3) numberError = 'Il numero sembra troppo corto.';
    else if (digits.length > 15) numberError = 'Il numero sembra troppo lungo.';
    setError(errNumber, numberEl, numberError);
    if (numberError) ok = false;

    // pulizia del nome: niente a capo, e niente caratteri iniziali che Excel potrebbe leggere come formula
    const name = nameEl.value
      .replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(/^[=+\-@#\s]+/, '');
    let nameError = '';
    if (!nameEl.value.trim()) nameError = 'Inserisci il nome.';
    else if (!name) nameError = 'Il nome deve iniziare con una lettera o un numero.';
    setError(errName, nameEl, nameError);
    if (nameError) ok = false;

    if (needCode) {
      const codeError = codeEl.value.trim() ? '' : 'Inserisci il codice di accesso.';
      setError(errCode, codeEl, codeError);
      if (codeError) ok = false;
    }

    return ok ? { number, name, tags: selectedTags() } : null;
  }

  // ---------- Modalità normale: salvataggio immediato ----------

  function setBusy(busy) {
    sending = busy;
    btnSend.disabled = busy;
    btnSend.textContent = busy ? 'Invio in corso…' : 'Aggiungi alla rubrica';
    form.setAttribute('aria-busy', String(busy));
  }

  function showDone(out) {
    doneMsg.textContent = out.duplicato
      ? 'Questo numero con questo nome era già stato aggiunto: non l\'ho duplicato.'
      : 'Il numero è ora in rubrica, con la dicitura «aggiunto dagli utenti».';
    form.hidden = true;
    done.hidden = false;
    doneTitle.focus();
    done.scrollIntoView({ block: 'start' });
  }

  async function sendToServer(values) {
    sendError.hidden = true;
    setBusy(true);
    try {
      const res = await fetch(AGGIUNTE_URL.trim(), {
        method: 'POST',
        // text/plain evita la richiesta preliminare che Google Apps Script non gestisce
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          numero: values.number,
          nome: values.name,
          etichette: values.tags.map(t => t.key),
          codice: codeEl.value.trim(),
          sito: honeypotEl.value
        })
      });
      const out = await res.json();
      if (out && out.ok) {
        showDone(out);
      } else {
        sendError.textContent = (out && out.errore) || 'Non è stato possibile aggiungere il numero.';
        sendError.hidden = false;
      }
    } catch (err) {
      sendError.textContent = 'Non sono riuscito a contattare il servizio. Controlla la connessione e riprova.';
      sendError.hidden = false;
    } finally {
      setBusy(false);
    }
  }

  // ---------- Modalità di riserva: proposta da inviare via email ----------

  function buildProposal(p) {
    const tagNames = p.tags.map(t => t.name);
    const row = [csvField(p.number), csvField(p.name)].concat(p.tags.map(tagToCsv)).join(',');
    const lines = [
      'Proposta di nuovo numero per Pontos',
      '',
      'Numero: ' + p.number,
      'Nome: ' + p.name,
      'Etichette: ' + (tagNames.length ? tagNames.join(', ') : 'nessuna (numero interno)')
    ];
    const found = findDuplicates();
    if (found.length) lines.push('Nota: ' + duplicateText(found));
    lines.push('', 'Riga pronta per data.csv:', row);
    return {
      text: lines.join('\n'),
      subject: 'Pontos - proposta nuovo numero: ' + p.name
    };
  }

  function mailtoUrl(subject, text) {
    return 'mailto:' + PROPOSTE_EMAIL.trim() +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(text.replace(/\n/g, '\r\n'));
  }

  function showResult(proposal) {
    proposalText.value = proposal.text;
    copyStatus.hidden = true;

    if (emailConfigured) {
      mailLink.href = mailtoUrl(proposal.subject, proposal.text);
      mailLink.hidden = false;
      resultMsg.textContent = 'Si è aperta la tua app di posta con la proposta già compilata: premi Invia per mandarla. ' +
        'Se non si è aperta, usa «Apri email» oppure copia il testo qui sotto.';
    } else {
      mailLink.hidden = true;
      resultMsg.textContent = 'Copia il testo qui sotto e invialo al referente della rubrica: lo controllerà prima di aggiungerlo.';
    }

    form.hidden = true;
    result.hidden = false;
    resultTitle.focus();
    result.scrollIntoView({ block: 'start' });
  }

  // ---------- Eventi ----------

  function resetForm() {
    form.reset();
    setError(errNumber, numberEl, '');
    setError(errName, nameEl, '');
    setError(errCode, codeEl, '');
    sendError.hidden = true;
    dupNote.hidden = true;
    result.hidden = true;
    done.hidden = true;
    form.hidden = false;
    numberEl.focus();
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (sending) return;
    sendError.hidden = true;

    const values = validate();
    if (!values) {
      const firstInvalid = form.querySelector('[aria-invalid="true"]');
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    if (instant) {
      await sendToServer(values);
      return;
    }

    const proposal = buildProposal(values);
    showResult(proposal);
    if (emailConfigured) {
      try { window.location.href = mailtoUrl(proposal.subject, proposal.text); } catch (e) { /* resta il pulsante manuale */ }
    }
  });

  numberEl.addEventListener('input', () => { updateDuplicateNote(); if (!errNumber.hidden) validate(); });
  nameEl.addEventListener('input', () => { if (!errName.hidden) validate(); });
  codeEl.addEventListener('input', () => { if (!errCode.hidden) validate(); });

  btnCopy.addEventListener('click', async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(proposalText.value);
      copied = true;
    } catch (e) {
      proposalText.focus();
      proposalText.select();
      try { copied = document.execCommand('copy'); } catch (e2) { copied = false; }
    }
    copyStatus.textContent = copied ? 'Testo copiato.' : 'Non sono riuscito a copiare: seleziona il testo e copialo a mano.';
    copyStatus.hidden = false;
  });

  btnNew.addEventListener('click', resetForm);
  btnAgain.addEventListener('click', resetForm);

  caricaRubrica();
})();
