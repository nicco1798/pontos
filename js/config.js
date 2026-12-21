// Pontos — impostazioni

// Indirizzo (finisce con /exec) dell'app Google Apps Script che raccoglie i numeri aggiunti dagli utenti.
// Si ottiene seguendo la guida nel README (sezione "Inserisci numero").
// Se lasci vuoto, il modulo non salva nulla in rubrica: prepara solo una proposta da inviare via email.
const AGGIUNTE_URL = 'https://script.google.com/macros/s/AKfycbxg96XbT4z012dNRTeegA1v49jWA8L-NIY9MZwWs1UsmdgMfjs_kiqLaNi1BYZQgeF2/exec';

// true = il modulo chiede anche un codice di accesso (da impostare nello script, vedi README).
// Serve a evitare che persone esterne aggiungano numeri, dato che il sito è pubblico.
const RICHIEDI_CODICE = true;

// Usato solo se AGGIUNTE_URL è vuoto: indirizzo che riceve le proposte via email.
// ATTENZIONE: la repository è pubblica, quindi questo indirizzo sarà visibile a chiunque.
const PROPOSTE_EMAIL = '';
