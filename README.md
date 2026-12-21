# Pontos — Rubrica telefonica ospedaliera

Pontos è un sito statico (solo HTML/CSS/JS, nessun server necessario) che permette di
cercare rapidamente i numeri di telefono interni digitando anche solo una parte del
ruolo o del reparto cercato (es. "anes" trova "Anestesista").

## Struttura del progetto

```
index.html        pagina di ricerca (pagina principale)
rubrica.html       elenco alfabetico completo
inserisci.html     modulo per aggiungere un nuovo numero
data.csv            i numeri di telefono — È QUESTO IL FILE DA AGGIORNARE
css/style.css       grafica
js/utils.js         funzioni condivise (caricamento e ricerca dei dati)
js/search.js        logica della pagina di ricerca
js/rubrica.js        logica della pagina rubrica
js/inserisci.js      logica del modulo "Inserisci numero"
js/config.js         impostazioni (indirizzo del servizio per i numeri aggiunti)
apps-script/Code.gs  script Google che salva i numeri aggiunti dagli utenti
assets/logo.svg      logo Pontos
```

## Come aggiornare i numeri

1. Apri `data.csv` — puoi modificarlo anche direttamente da Excel.
2. **Colonna A** = numero di telefono. **Colonne successive** (B, C, D, …) = tutte le
   etichette/ruoli associati a quel numero (quante ne servono, anche una sola).
3. Non serve una riga di intestazione: ogni riga è già un numero. Se per errore la
   lasci, il sito la ignora automaticamente.
4. Se lavori da Excel, salva con **"Salva con nome" → "CSV UTF-8 (delimitato da
   virgola) (*.csv)"**, sovrascrivendo `data.csv`.
5. Se un'etichetta contiene una virgola, lasciala pure così: Excel la racchiuderà tra
   virgolette automaticamente durante l'esportazione CSV.
6. **Zero iniziale:** i numeri fissi italiani iniziano con 0 e Excel lo cancella se la
   colonna A è in formato "Generale". Prima di scrivere i numeri, seleziona la colonna A
   e impostala come **Testo** (Formato celle → Testo).
7. Fai commit/push del file aggiornato: il sito online si aggiorna da solo in pochi
   minuti, senza toccare nient'altro.

### Controllare che i file siano aggiornati

In fondo a ogni pagina compare, molto piccola, la scritta **versione AAAA-MM-GG.n**. Dopo aver
caricato i file su GitHub, se la scritta non cambia vuol dire che il browser sta ancora usando
una copia vecchia: attendi un paio di minuti e ricarica la pagina senza usare la cache
(**Ctrl+F5** sul computer; sul telefono chiudi e riapri la scheda). Le pagine caricano i
file con un numero di versione per evitare che il browser mescoli file vecchi e nuovi.
Quando aggiorni il sito carica **tutti** i file della cartella (tranne `data.csv` e
`js/config.js`, che contengono i tuoi dati e le tue impostazioni): se ne dimentichi qualcuno
le pagine possono funzionare in modo diverso l'una dall'altra.

### Ricerca intelligente e sinonimi nascosti

La barra di ricerca cerca tra i nomi di ogni numero, i nomi dei suoi tag e i suoi sinonimi:

- **Più parole**, in qualsiasi ordine: "reparto capo" trova "Capo reparto". Le parole possono
  stare anche in nomi diversi dello stesso numero ("neonatologia circolo").
- **Parole parziali**: "anes" trova "Anestesista" (da 3 lettere in poi anche a metà parola;
  con 1-2 lettere si cerca solo l'inizio delle parole).
- **Piccoli errori di battitura**: "anestesita", "anestesitsa" (lettere scambiate) o
  "radiolgia" funzionano. Si tollera 1 errore per le parole di 4-7 lettere e 2 per quelle di
  8 o più; sotto le 4 lettere non si tollera nessun errore. Sulle parole corte la prima
  lettera deve essere giusta.
- **Corrispondenze simili solo se serve**: se esiste almeno un risultato esatto, i risultati
  "simili ma con errore" non vengono mostrati (scrivendo "pedi" compare Pediatria, non
  Medicina). Se non c'è nulla di esatto, compaiono i più simili con l'avviso "Nessuna
  corrispondenza esatta per «…»: ecco i risultati più simili."
- **Parole attaccate o staccate**: "prontosoccorso" trova "Pronto soccorso".
- **Cifre**: scrivendo almeno 3 cifre si cerca anche tra i numeri di telefono, per scoprire
  a chi appartiene un numero ("2345").
- I risultati sono ordinati per **pertinenza**: prima i nomi uguali o che iniziano come ciò
  che hai scritto, poi gli altri.

**Sinonimi nascosti.** In `data.csv` puoi aggiungere a ogni numero parole alternative con cui
deve essere trovato, che però **non vengono mai mostrate** sulla scheda. Si scrivono in una
cella che inizia con `~`; più sinonimi nella stessa cella si separano con `;`:

```
0221008100,Coordinatore infermieristico,~caposala;capo sala
0221006789,Pronto soccorso,Triage,~PS;p.s.
```

Qui scrivendo "caposala" (o "capo sala", o "capo sala" con un errore) compare "Coordinatore
infermieristico", ma la scheda mostra solo il suo nome vero. Puoi usare più celle `~` oppure
una sola con i `;`, come preferisci. I sinonimi valgono anche per le sigle (`~PS`, `~TIN`) e
non servono per le maiuscole o gli accenti, che la ricerca ignora già. A parità di pertinenza
un nome vero viene prima di un sinonimo.

### Numeri di altri ospedali e centri di riferimento (tag)

Per segnalare un numero che non è interno, aggiungi in una qualsiasi delle colonne
delle etichette un tag che inizia con `#`:

| Tag | Cosa fa |
|---|---|
| `#esterno` | mostra il badge **Esterno** (ospedali limitrofi, altre strutture) |
| `#riferimento` | mostra il badge **Centro di riferimento** |

Un numero può avere entrambi i tag. Quando nel file c'è almeno un numero con tag,
sotto la barra di ricerca (e in rubrica) compaiono i filtri **Tutti / Interni /
Esterni / Centri di riferimento**; "Interni" sono i numeri senza nessuno dei due tag.
Scegliendo un filtro senza scrivere nulla nella ricerca si vede l'elenco di quella
categoria. Scrivere "esterno" nella barra di ricerca trova comunque i numeri con
quel tag.

**Tag personalizzati (#NPI, #DH, #PS, #pedia, …):** puoi usare qualsiasi altro tag scritto
con `#`. Per ognuno il sito crea **in automatico** un badge sulla scheda e un pulsante di
filtro accanto a Tutti / Interni / Esterni (in ordine alfabetico), senza dover configurare
nulla: basta scrivere il tag nel `data.csv`.

- Il nome mostrato è quello che scrivi: `#NPI` → **NPI**, `#DH` → **DH**; se lo scrivi tutto
  minuscolo viene messa la maiuscola iniziale (`#pedia` → **Pedia**); trattini e underscore
  diventano spazi (`#pronto-soccorso` → **Pronto soccorso**).
- `#NPI` e `#npi` sono lo stesso tag: se compare scritto in modi diversi, ovunque viene
  mostrata la prima grafia trovata nel file.
- "Interni" sono i numeri senza i tag `#esterno` e `#riferimento`: un numero `#NPI` è quindi
  sia tra gli Interni sia nel filtro NPI. Il pulsante "Interni" compare solo se nel file ci
  sono anche numeri esterni.
- Se nessun numero ha un tag, la barra dei filtri non viene mostrata.
- **Colori:** ogni tag ha un colore suo, usato per il badge sulla scheda, per il puntino nel
  filtro e per le etichette del modulo "Inserisci numero". `#esterno` è ambra e
  `#riferimento` è azzurro; gli altri ricevono un colore da una tavolozza di **20 colori**
  (10 tonalità, ognuna in versione chiara e in versione più vivace). Il colore è stabile (lo
  stesso tag ha sempre lo stesso colore) e non si ripete finché ci sono colori liberi, cioè
  fino a 22 tag in totale; oltre, i colori si riutilizzano. Il nome del tag è sempre scritto
  nel badge, quindi il colore non è l'unico modo per riconoscerlo.

### Data di ultimo aggiornamento

In fondo a ogni pagina compare "Ultimo aggiornamento della rubrica: …". La data si
scrive in una riga speciale di `data.csv` (in qualsiasi punto del file):

```
#aggiornamento,11/12/2026
```

Quando modifichi i numeri, ricordati di cambiare anche questa data. Se la riga non c'è,
la scritta semplicemente non compare.

### Inserisci numero (numeri aggiunti dagli utenti)

Dalla pagina di ricerca il bottone **Inserisci numero** apre un modulo con tre campi:
numero, nome ed etichetta facoltativa. Le etichette offerte sono solo quelle esistenti
(Esterno, Centro di riferimento e le altre già usate in `data.csv`): gli utenti non
possono crearne di nuove.

Il numero inserito **compare subito in rubrica per tutti**, con sotto la scritta in
corsivo *Aggiunto dagli utenti*. Il sito da solo non può scrivere in `data.csv` (è un file
della repository), quindi i numeri aggiunti vengono salvati in un **Foglio Google**
gratuito, tramite un piccolo script (`apps-script/Code.gs`). Il sito legge `data.csv` e
quel foglio e li unisce.

**Configurazione (una volta sola, circa 10 minuti, serve un account Google personale):**

1. Crea un nuovo **Foglio Google** (puoi chiamarlo "Pontos aggiunte").
2. Menu **Estensioni → Apps Script**. Cancella il codice di esempio e incolla il
   contenuto di `apps-script/Code.gs`. Salva.
3. Dal menu delle funzioni in alto scegli `inizializza` e premi **Esegui**. Google chiederà
   i permessi: concedili (la schermata "app non verificata" è normale per i propri script:
   *Avanzate → Vai a… (non sicuro)*). Nel foglio comparirà la scheda **Aggiunte**.
4. **Distribuisci → Nuova distribuzione →** tipo **App web**. Imposta *Esegui come:* **Me** e
   *Chi può accedere:* **Chiunque**. Premi Distribuisci e copia l'indirizzo che finisce
   con `/exec`.
5. Apri `js/config.js` e incolla l'indirizzo in `AGGIUNTE_URL`. Fai push: da quel momento il
   modulo salva davvero.

Se modifichi lo script in futuro, devi fare **Distribuisci → Gestisci distribuzioni →
modifica → Nuova versione**, altrimenti il sito continua a usare la versione vecchia.

**Cosa trovi nel foglio e come riportarlo in `data.csv`:**

- Ogni numero aggiunto è una riga della scheda *Aggiunte*, con la colonna **Origine**
  uguale a `(utente)`.
- Per avere le righe già nel formato di `data.csv`, apri nel browser
  `IL-TUO-INDIRIZZO/exec?azione=elenco`: vedrai un testo del tipo
  `0332278111,Guardia medica,#interni,(utente)` da copiare in fondo a `data.csv`
  (con il Blocco note). Il sito non mostra due volte lo stesso numero con lo stesso nome,
  quindi puoi poi cancellare le righe dal foglio quando vuoi.
- `(utente)` (oppure `#utente`) è la casella che segna una riga come aggiunta dagli
  utenti: finché c'è, sotto la scheda compare "Aggiunto dagli utenti". Quando hai
  verificato il numero, cancella `(utente)` dalla riga di `data.csv` e la scritta sparisce.
- `#interni` è accettato per indicare un numero interno; non mostra nessun badge.
- Per **togliere** un numero sbagliato aggiunto da un utente basta cancellare la sua riga
  nel foglio: sparisce subito dalla rubrica.

**Scrittura automatica in `data.csv` su GitHub (facoltativa):**

Con questa opzione ogni numero aggiunto viene scritto anche in fondo a `data.csv`, già con
`(utente)`, senza che tu debba copiare niente. Il numero resta comunque visibile subito
dal foglio: la rubrica online su GitHub Pages si aggiorna dopo circa 1-2 minuti, e quando
succede il sito non mostra il numero due volte.

1. Su GitHub: foto profilo → **Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token**.
   - *Repository access:* **Only select repositories** → scegli solo la repository di Pontos.
   - *Repository permissions:* **Contents → Read and write** (nessun altro permesso).
   - *Expiration:* scegli una scadenza e segnala la data sul calendario: da quel giorno il
     token smette di funzionare e va rifatto.
   - Genera e **copia il token** (inizia con `github_pat_`): lo vedi una volta sola.
2. In Apps Script: **Impostazioni progetto** (ingranaggio) → **Proprietà dello script →
   Aggiungi proprietà**:

   | Nome | Valore |
   |---|---|
   | `GITHUB_TOKEN` | il token copiato |
   | `GITHUB_REPO` | `tuoutente/nome-repo` |
   | `GITHUB_BRANCH` | facoltativo: il ramo (se vuoto usa quello principale) |
   | `GITHUB_FILE` | facoltativo: se vuoto usa `data.csv` |

3. Incolla la versione aggiornata di `apps-script/Code.gs`, salva, esegui `inizializza`
   e pubblica una **nuova versione** (Distribuisci → Gestisci distribuzioni → matita →
   Nuova versione).
4. Prova: aggiungi un numero dal modulo. Dopo pochi secondi in GitHub compare un commit
   "Pontos: numero aggiunto da un utente" e la riga in fondo a `data.csv`.

Da sapere:

- Il token **non va mai scritto** nei file della repository (sono pubblici): resta solo
  nelle Proprietà dello script. Con quel permesso chi lo possedesse potrebbe modificare i
  file della repository, quindi proteggi l'account Google con la verifica in due passaggi e
  non condividere il progetto Apps Script.
- Se la scrittura su GitHub non riesce (token scaduto, GitHub non raggiungibile), il numero
  non si perde: resta nel foglio e in rubrica, e nella colonna **Su GitHub** compare `no`.
  Sistemato il problema, esegui `riprovaGitHub` dall'editor di Apps Script e le righe
  mancanti vengono scritte.
- **Prima di modificare `data.csv` sul tuo PC, scarica sempre l'ultima versione da GitHub**
  (oppure modificalo direttamente su github.com). Se carichi una copia vecchia, cancelli le
  righe aggiunte nel frattempo dallo script: restano visibili dal foglio, ma non sono più nel
  file.
- La data `#aggiornamento` non cambia da sola quando si aggiunge un numero: la aggiorni tu
  quando ritocchi la rubrica.

**Protezioni contro gli abusi** (il sito è pubblico, quindi chiunque ne conosca l'indirizzo
può provare a scrivere):

- lo script ricontrolla tutto lato server: numero valido, nome ripulito e solo etichette
  dell'**elenco fisso** `ETICHETTE_AMMESSE` (in cima a `Code.gs`, riga 19):
  `const ETICHETTE_AMMESSE = ['esterno', 'riferimento', 'npi', 'dh', 'ps', 'pedia'];`
  Scrivi le etichette in minuscolo, senza `#`, tra apici e separate da virgole (con più
  parole usa lo spazio: `'pronto soccorso'`). Il modulo "Inserisci numero" mostra **solo** le
  etichette di questo elenco, quindi non propone mai ciò che lo script rifiuterebbe. Quando
  crei una nuova etichetta nel `data.csv` e vuoi che gli utenti possano usarla, aggiungila a
  questo elenco e crea una nuova versione dello script (vedi sotto). Facoltativo: se scrivi
  in `DATA_CSV_URL` l'indirizzo pubblico del `data.csv`, lo script aggiunge all'elenco anche
  le etichette che trova nel file (richiede un permesso in più di Google: di solito conviene
  lasciarlo vuoto e usare l'elenco fisso);
- massimo 30 aggiunte all'ora e 500 righe in totale (modificabili in `Code.gs`);
- un campo invisibile blocca molti programmi automatici;
- **codice di accesso (consigliato)**: nello script apri *Impostazioni progetto →
  Proprietà dello script → Aggiungi proprietà*, nome `CODICE`, valore a tua scelta. Poi in
  `js/config.js` metti `RICHIEDI_CODICE = true` e comunica il codice al personale: il
  modulo lo chiederà e senza codice lo script rifiuta le aggiunte.

Se `AGGIUNTE_URL` resta vuoto, il modulo funziona in modalità di riserva: non salva nulla
in rubrica, ma prepara una proposta da inviare via email (con `PROPOSTE_EMAIL`) o da
copiare a mano.

Nota: se il servizio Google non risponde, la rubrica continua a funzionare con `data.csv`
e in fondo alla pagina compare l'avviso che i numeri aggiunti dagli utenti non sono
disponibili.

### Segnalare un numero errato

Su ogni scheda, al posto del vecchio pulsante "copia", c'è una **bandierina**. Toccandola si
apre un fumetto con tre opzioni da spuntare — *Nome errato*, *Numero errato*, *Etichetta
errata* — e un piccolo spazio per scrivere. Serve il servizio Google già configurato (se
`AGGIUNTE_URL` è vuoto la bandierina non compare e resta il pulsante di copia).

- La segnalazione finisce nella scheda **Segnalazioni** del Foglio Google: numero, nome,
  motivi, note, quante persone l'hanno segnalato, data dell'ultima e **Stato**.
- Finché lo Stato è `aperta` (o vuoto), la scheda di quel numero mostra per tutti un punto
  esclamativo rosso e la scritta "Segnalato come possibile errore (…): in attesa di
  verifica". Nel fumetto l'utente vede subito il ringraziamento e il segnale compare
  anche sul suo schermo.
- Più segnalazioni sullo stesso numero e stesso nome si **uniscono in una sola riga**
  (il contatore sale, i motivi e le note si sommano): il foglio resta ordinato anche se
  qualcuno insiste.
- **Le note scritte dagli utenti le vedi solo tu nel foglio**: sul sito pubblico compaiono
  solo il punto esclamativo e i motivi spuntati.
- **Come chiudere una segnalazione dopo la verifica:** correggi il numero (in `data.csv`,
  oppure nella scheda *Aggiunte* se l'ha aggiunto un utente) e nella riga della segnalazione
  scrivi `risolta` nella colonna **Stato** (oppure cancella la riga): il segnale sparisce
  subito per tutti. Una nuova segnalazione sullo stesso numero crea una riga nuova.
- Limiti anti-abuso (modificabili in `Code.gs`): 60 segnalazioni all'ora e 500 righe in
  totale. Le segnalazioni **non richiedono il codice di accesso**: sono innocue (mettono solo
  un segnale che puoi togliere in un attimo) e chiedere il codice a ogni segnalazione le
  scoraggerebbe.
- Il collegamento tra segnalazione e scheda si basa su numero + prima etichetta (il nome):
  se modifichi il nome di un numero segnalato, la segnalazione non si aggancia più alla
  scheda e il segnale sparisce da sé.

**Come capire se lo script Google è aggiornato (e cosa fare se non lo è)**

In fondo a ogni pagina del sito, nella riga piccola della versione, compare anche quella dello
script: `versione 2026-12-21.1 · servizio Google 2026-12-21`. Se invece c'è scritto
*"servizio Google: versione vecchia"* (e in rosso "Il servizio Google non è aggiornato…"), le
segnalazioni rispondono "Codice di accesso non valido" e il modulo non accetta le nuove
etichette: lo script attivo è ancora una versione vecchia. Lo stesso controllo si può fare
aprendo nel browser `IL-TUO-INDIRIZZO/exec?azione=elenco`: nello script aggiornato la prima
riga inizia con `#servizio,2026-12-21,…`.

Salvare il codice **non basta**: il sito usa la *versione pubblicata*, che va rinnovata a mano.

1. Foglio Google → **Estensioni → Apps Script**. Seleziona tutto il codice (Ctrl+A), incolla il
   nuovo `Code.gs` e controlla l'elenco `ETICHETTE_AMMESSE` (riga 19). Salva (Ctrl+S).
2. In alto a destra: **Esegui il deployment → Gestisci deployment**. Clicca la **matita**
   accanto al deployment esistente, in *Versione* scegli **Nuova versione** e premi
   **Esegui il deployment**. **Non** scegliere "Nuovo deployment": creerebbe un indirizzo
   diverso e il sito continuerebbe a usare quello vecchio.
3. Controlla che l'indirizzo "App web" mostrato dopo la pubblicazione sia **identico** a quello
   scritto in `AGGIUNTE_URL` nel file `js/config.js` su GitHub. Se è diverso, copia quello nuovo
   in `config.js`.
4. Esegui una volta `inizializza` (crea la scheda *Segnalazioni*, se manca) e ricarica il sito
   con Ctrl+F5: in fondo alla pagina deve comparire "servizio Google 2026-12-21".

**Perché CSV e non il file Excel direttamente:** ho scelto questo formato perché è il
più semplice da mantenere (si esporta da Excel con un clic), pesa pochissimo e il sito
lo legge in modo affidabile senza bisogno di librerie aggiuntive per interpretare il
formato `.xlsx`.

⚠️ **Nota sulla privacy:** questa repository sarà pubblica, quindi anche `data.csv`
sarà visibile a chiunque su GitHub, non solo al personale dell'ospedale. Se preferisci
che i numeri non siano pubblicamente consultabili, valuta una di queste alternative
prima di caricare i dati reali:
- rendere la repository **privata** (GitHub Pages è disponibile anche sui repository
  privati con un piano GitHub a pagamento);
- aggiungere una protezione ad accesso (es. una password lato client, oppure hosting
  su una rete/intranet interna dell'ospedale anziché su GitHub Pages pubblico).

## Come pubblicare online (GitHub Pages)

1. Crea una repository pubblica su GitHub e carica tutti questi file mantenendo la
   struttura delle cartelle (compresa `css/`, `js/` e `assets/`).
2. Vai su **Settings → Pages**.
3. In "Source" seleziona il branch (es. `main`) e la cartella `/root`, poi salva.
4. Dopo qualche minuto il sito sarà online all'indirizzo mostrato in quella pagina
   (del tipo `https://tuoutente.github.io/nome-repo/`).
5. Da quel momento, ogni volta che aggiorni `data.csv` e fai push, il sito si
   aggiorna automaticamente in pochi minuti — non serve ripubblicare nulla a mano.

## Anteprima in locale (facoltativo)

Aprendo `index.html` con un doppio click il caricamento dei dati potrebbe non
funzionare: i browser bloccano per sicurezza il caricamento di file locali (`file://`)
tramite `fetch`. Per testare in locale prima di pubblicare:

- Se hai Python installato, apri il terminale nella cartella del progetto e digita
  `python -m http.server`, poi apri `http://localhost:8000` nel browser.
- In alternativa usa un'estensione come "Live Server" di Visual Studio Code.

Una volta pubblicato su GitHub Pages (servito via https), questo problema non si
presenta più.
