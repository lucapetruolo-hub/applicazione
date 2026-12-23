/**
 * Anni per cui resta l'impronta dell'email di un account chiuso
 * (`User.deletedEmailHash`, controllo pre-lancio 08/11/2026, E4-06): serve
 * solo a un admin che scrive l'email esatta per ritrovare "Account chiuso il
 * …" in una contestazione o su richiesta dell'autorità. 10 anni come la
 * prescrizione ordinaria (art. 2946 c.c.) e i documenti contabili collegati;
 * poi AccountClosuresService la cancella. Vale solo per chi ha avuto un lavoro
 * o un pagamento: per gli altri DELETED_EMAIL_HASH_UNUSED_RETENTION_MONTHS.
 * Cambiandolo, cambia anche la Privacy, che lo legge da qui.
 */
export const DELETED_EMAIL_HASH_RETENTION_YEARS = 10;

/**
 * Mesi della stessa impronta per chi non ha mai avuto lavori né pagamenti: i 10
 * anni non hanno un motivo (domanda A22, docs/changelog/2026-12-23-scadenze-chat-foto.md).
 */
export const DELETED_EMAIL_HASH_UNUSED_RETENTION_MONTHS = 24;

/**
 * Mesi dopo la fine di un lavoro (o l'ultima modifica di una richiesta senza
 * lavoro) in cui restano indirizzo esatto, telefono e nome di chi apre la
 * porta (decisione di Luca del 09/12/2026, revisione di sicurezza del 02/12,
 * docs/changelog/2026-12-09-contatti-bloccati-ovunque.md). 26 mesi = i 2 anni
 * della garanzia sui lavori (art. 1667 c.c.; art. 133 Codice del consumo)
 * più il tempo per l'azione; poi restano città, CAP, descrizione, date e
 * importi, che servono a fatture e statistiche. Mai con una segnalazione
 * aperta sul lavoro. Lo conferma l'avvocato (domanda nel file delle domande);
 * cambiandolo cambia anche la Privacy, che lo legge da qui.
 */
export const CLIENT_CONTACT_RETENTION_MONTHS = 26;

/** Mesi per cui restano i messaggi arrivati da Contatti (stessa decisione). */
export const CONTACT_MESSAGE_RETENTION_MONTHS = 24;

/**
 * Mesi dopo la fine di un lavoro (o l'ultimo messaggio di una richiesta senza
 * lavoro) in cui restano chat, foto e video: gli stessi dell'indirizzo, 2 anni
 * per i difetti più un margine (domanda A40, sì di Luca del 23/12/2026,
 * docs/changelog/2026-12-23-scadenze-chat-foto.md). Li cancella JobContentRetentionService.
 */
export const JOB_CONTENT_RETENTION_MONTHS = CLIENT_CONTACT_RETENTION_MONTHS;

/** Mesi dalla decisione per una richiesta eliminata dal cliente ma segnalata (domanda A21): copre un ricorso e chi ci riprova. */
export const REPORTED_REQUEST_RETENTION_MONTHS = 12;
