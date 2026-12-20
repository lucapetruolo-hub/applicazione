# Spiegazioni nella "i", secondo gruppo (20/12/2026)

**Richiesta.** Luca, scelta 4 del thread "Semplificare le spiegazioni in stile
Apple" ("1-5" del 18/12/2026) e scheda del 20/12/2026 "Sì, 720 e le prossime":
estendere la "i" con PR piccole e unirle a controlli verdi e prova alla cieca
superata.

**Decisione.**
- Entrate e uscite, "Imposta stimata" del forfettario: il "Scopri di più" che
  apriva il testo sotto diventa la "i" "Come è calcolata la stima". Dopo la
  prova alla cieca "Non comprende i contributi INPS da pagare." resta scritto
  nella riga (sono soldi da mettere da parte: livello A); nella "i" restano le
  spese che non abbassano le tasse, i contributi già pagati e dove si cambiano
  coefficiente e aliquota (5% o 15%, Impostazioni).
- Modifica della richiesta del cliente, campo Città per l'online: stessa frase
  della richiesta nuova, "Per una consulenza online la città non è
  obbligatoria."

**Prova alla cieca.** Giro 1 (idraulico 50 anni; dogsitter 40 anni): la "i"
trovata e chiusa, frase della città chiara; errore: i contributi INPS esclusi
dalla stima stavano solo nella "i" ("rischio di mettere da parte troppo poco"),
corretto. Giro 2 (elettricista 62 anni; babysitter 30 anni): capito giusto che
oltre alla cifra c'è l'INPS. Restano come proposte: nessuna scadenza né a chi
si paga, nessuna cifra dell'INPS, "circa 13 € ogni 100 €" al posto della
formula, il fumetto che da computer copre la riga.

**Verifica.** `e2e/tests/spiegazioni-dietro-la-i.spec.ts` (forfettario con la
stima attiva: riga dell'INPS visibile, "i" che apre e si chiude con Esc), lint e
typecheck.

## Le cinque scelte di Luca del 20/12/2026 ("si")

**Richiesta.** Luca ha detto sì alle cinque proposte del thread:
1. "Il lavoro è finito e va bene?": "il sito non può più rimborsare" resta
   scritto (va contro "poche parole" del 19/11, sono soldi).
2. Richiesta in attesa di un mestiere che nessuno fa: 60 giorni e chi vede
   telefono e indirizzo scritti, il resto nella "i".
3. Stima delle tasse: "circa 13 € ogni 100 € incassati" al posto della formula.
4. Messaggio d'invito: niente doppio punto dopo "S.r.l.".
5. IBAN: "Lo conserviamo cifrato, solo per la comunicazione al fisco." scritto.

**Decisione.**
- `ClientCompleteModal`: la riga cambia con il modo di pagamento. Online:
  "Confermando accetti il lavoro: dopo, il sito non può più rimborsare. Se
  qualcosa non va, non confermare."; diretto (il sito non ha i soldi):
  "Confermando accetti il lavoro. Se qualcosa non va, non confermare.". Nella
  "i": Annulla chiude la finestra e non cancella il lavoro, si scrive in chat,
  "C'è un problema" c'è solo dopo l'orario del lavoro (come nel codice:
  `onReportProblem` è null prima).
- `ProblemBand`: "Resta valida 60 giorni. Telefono e indirizzo solo dopo che
  accetti un preventivo." + "i" (quando arriva qualcuno, domanda a metà dopo 30
  giorni e se non rispondi resta valida, cosa vede il professionista). Tolto il
  "Scopri di più".
- Entrate e uscite: "circa {coefficiente × aliquota} € ogni 100 € incassati";
  i contributi già pagati "la abbassano" (non "meno": la cifra tolta è
  contributi × aliquota). La formula resta nella "i".
- `personalLink.ts`: `nameBeforeDot` toglie i punti finali dal nome prima del
  punto della frase.
- `PayoutIbanCard`: frase della cifratura nella riga visibile.

**Prova alla cieca.** Giro 1 (pensionata 68 anni; giardiniere 57 anni): errori
"il sito non può più rimborsare" anche col pagamento diretto (il sito non ha i
soldi) e 30/60 giorni confusi; corretti. Giro 2 (cliente 70 anni; dogsitter 50
anni): soldi e giorni capiti; errori "Telefono e indirizzo solo a chi accetti"
letto "a chi accetta la mia richiesta" e "premi Annulla" letto come annullare
il lavoro, più "C'è un problema" che prima dell'orario non c'è; corretti. Giro 3
(cliente 45 anni; babysitter 58 anni): tutti e due capiscono giusto soldi, dati
e tempi. Dubbi fuori da questa PR: importo pagato con la carta non scritto
nella finestra, "Privato" senza spiegazione (aspetta A71), nomi e mappa della
copia di prova.

**Verifica.** e2e `richiesta-in-attesa.spec.ts`, `sposta-e-terminato-in-anticipo.spec.ts`
(diretto senza "non può più rimborsare"; nuova prova con pagamento online che
lo vuole scritto), `spiegazioni-dietro-la-i.spec.ts` ("circa 13 €"),
`personalLink.test.ts`; lint e typecheck.

## Le tre migliorie del 20/12/2026 ("si") e la "i" della conferma

**Richiesta.** Luca, sì a: 1) "i" del privato con la prima risposta ad A71; 2) quanto
si è pagato con la carta nella finestra di conferma; 3) dire di chi sono telefono
e indirizzo nella richiesta in attesa.

**Decisione.**
- `TRADER_STATUS_COPY.PRIVATE.note` (profilo, PDF, condizioni accettate) e il
  fumetto del bollino "Privato": "ripensarci (recesso) entro 14 giorni", mai "per
  esempio" (prima risposta ad A71, da far confermare all'avvocato); nella "i"
  anche che lo ha dichiarato all'iscrizione e che valgono le regole del Codice
  civile. Da telefono l'ultima parola resta attaccata alla "i".
- `ClientCompleteModal`: "Con la carta finora hai pagato X €." (pagato meno
  rimborsato). Nella "i": la chat NON ferma i 7 giorni dopo cui il lavoro conta
  come terminato (`COMPLETION_AUTO_CLOSE_DAYS`); serve "C'è un problema", entro 7
  giorni dall'orario di fine o da quando il professionista lo segna come
  terminato, se dopo (`jobIssueRefundDeadline`). Prima dell'orario il pulsante
  non c'è: chat.
- `ProblemBand`: "Il professionista vede telefono e indirizzo solo se accetti il
  suo preventivo." (stessa frase della home).
- `personalLink.ts`: ciclo al posto di `/\.+$/` (avviso CodeQL "polynomial
  regular expression"), con prova di velocità.

**Prova alla cieca.** Giro 4 (cliente 62; dogsitter 35): 7 giorni, 30 €, privato
capiti; dubbi su da quando contano i giorni e su "a chi" vede i dati → frasi
precisate. Giro 5 (cliente 74; babysitter 45): capito giusto da quando contano i
7 giorni, cosa succede se non si fa nulla, chi vede i dati e quando. Restano
proposte per Luca: frase del rimborso in positivo e "C'è un problema" nella
finestra; "finora" fa chiedere quanto manca; cosa resta al cliente con un privato.
