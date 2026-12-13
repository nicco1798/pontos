(async function () {
  const input = document.getElementById('search');
  const resultsEl = document.getElementById('results');
  const emptyState = document.getElementById('empty-state');
  const noResults = document.getElementById('no-results');
  const filtersEl = document.getElementById('filters');

  let entries = [];
  let loadError = null;

  try {
    const data = await loadData();
    entries = data.entries;
    showLastUpdate(data.updated);
  } catch (err) {
    loadError = err;
    filtersEl.hidden = true;
  }

  bindCopyButtons(resultsEl);

  let getFilter = () => 'all';

  function render() {
    const query = input.value.trim();
    const filter = getFilter();

    if (loadError) {
      resultsEl.innerHTML = '<p class="error">Dati non disponibili: ' +
        escapeHtml(loadError.message) +
        '. Controlla che il file data.csv sia presente nella stessa cartella (e che la pagina sia servita via http/https, non aperta da file locale).</p>';
      emptyState.hidden = true;
      noResults.hidden = true;
      return;
    }

    // nessun testo e nessun filtro: invito a cercare
    if (!query && filter === 'all') {
      resultsEl.innerHTML = '';
      emptyState.hidden = false;
      noResults.hidden = true;
      return;
    }
    emptyState.hidden = true;

    const nq = normalize(query);
    const matches = sortEntries(entries.filter(e =>
      matchesFilter(e, filter) && (!nq || matchesQuery(e, nq))
    ));

    if (!matches.length) {
      resultsEl.innerHTML = '';
      noResults.hidden = false;
      noResults.innerHTML = 'Nessun risultato per «' + escapeHtml(query) + '»' +
        (filter !== 'all' ? ' con il filtro selezionato' : '') +
        '. Prova un altro termine oppure consulta la <a href="rubrica.html">rubrica completa</a>.';
      return;
    }
    noResults.hidden = true;

    resultsEl.innerHTML = matches.map(e => resultCardHTML(e, query)).join('');
  }

  if (!loadError) {
    getFilter = setupFilters(filtersEl, entries, render);
  }

  input.addEventListener('input', render);
  render();
})();
