# "Telefono confermato" sulla richiesta, e invito al cliente a confermarlo

**Richiesta** (Luca, 16/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"): dal confronto con i siti simili, la proposta 11 era verificare il
telefono del cliente. Valutate tre strade (codice obbligatorio per chiedere un
preventivo; etichetta per chi lo ha già confermato; codice obbligatorio solo
accettando con pagamento diretto), Luca ha scelto la seconda: "scelta numero
2, da farglielo notare al cliente e incentivarlo".

**Perché non obbligatorio**: i siti a contatti a pagamento verificano il
telefono di ogni cliente perché vendono quel numero al professionista. Qui il
numero si vede solo dopo l'accettazione (CLAUDE.md §5.9) e rispondere non
costa nulla: un passo in più prima della richiesta farebbe solo perdere
richieste vere.

**Decisione**:
- `clientPhoneConfirmed` (`packages/shared/src/clientPhoneConfirmed.ts`): vero
  se il numero confermato con il codice su WhatsApp
  (docs/changelog/2026-10-28-promemoria-whatsapp.md) è ancora quello
  dell'account e, quando la richiesta ha un suo numero di contatto, è lo
  stesso.
- L'API lo aggiunge alle richieste del professionista
  (`guidedRequest.clientPhoneConfirmed`): solo il fatto, mai il numero.
- Sulla scheda della richiesta il professionista legge "Telefono confermato"
  accanto a "Email confermata", con lo stesso aspetto.
- Il cliente con una richiesta ancora aperta vede in "Le mie richieste" una
  riga sola, `PhoneConfirmInvite`: "Conferma il telefono: i professionisti
  vedono "Telefono confermato" sulla tua richiesta.", che porta alla scheda
  WhatsApp di Notifiche. Solo con WhatsApp acceso sul sito
  (`WhatsAppStatus.available`) e numero non ancora confermato: oggi, senza le
  chiavi di Meta, non compare.
- L'incentivo è l'etichetta stessa: nessuna promessa di più risposte, che non
  potremmo dimostrare.

**Dati**: nessun dato nuovo raccolto; un dato già raccolto (la conferma del
numero) viene mostrato al professionista come sì o no. Detto dove si conferma
(scheda WhatsApp, "Scopri di più"), nella Privacy al punto sui destinatari
(datata 16 dicembre 2026, copia in `docs/legale/versioni/`) e nel registro dei
trattamenti. Nessun costo nuovo: il codice è quello che già parte per i
promemoria.
La base giuridica (legittimo interesse: meno richieste finte) è la domanda
A67 per l'avvocato, in `analisi/domande-commercialista-avvocato.md` dei file
del progetto.

**Verifica**:
- `packages/shared/src/clientPhoneConfirmed.test.ts`: mai confermato, numero
  dell'account cambiato dopo la conferma, numero diverso nella richiesta,
  account eliminato, stesso numero scritto in due modi.
- `e2e/tests/telefono-confermato.spec.ts`, da telefono e da computer: il
  professionista vede l'etichetta solo sulla richiesta di chi ha confermato e
  il numero non compare nella pagina; il cliente vede l'invito solo con
  WhatsApp acceso e numero non confermato.
- Non verificato dal vivo: il percorso completo con un codice vero, perché
  WhatsApp si accende con la società.
