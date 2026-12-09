# Mesi gratis "per chi si iscrive ora" e prova del recesso nel browser

**Richiesta** (Luca, 9/12/2026, thread "Studiare le sentenze utili per il
sito"): sì alle due migliorie rimaste dopo l'ispezione simulata del 2/12
(analisi/ispezione-simulata-2026-12-02.md nei file del progetto).

**Decisione**:
- **Banda verde di /per-professionisti**: "Per i primi 100 professionisti che
  si iscrivono" diventa "Per chi si iscrive ora", tolto il riquadro "100
  posti". La banda resta finché c'è un'offerta di mesi gratis in Admin, non più
  finché restano posti. Il bollino del livello Base dice sempre "Offerta di
  lancio". Va contro la decisione del 29/10 (banda con i 100 posti, §363):
  Luca l'ha cambiata sapendolo.
- **Admin**: le righe su "primi 100" in Professionisti e nell'offerta dei mesi
  gratis dicono che il sito non scrive più il numero. L'elenco dei primi 100
  resta, solo per noi.
- **Prova del recesso** in `e2e/carta/iscrizione-carta.spec.ts` (job
  `iscrizione-carta`, Stripe di prova): un professionista senza partita IVA
  mette la 4242, i mesi gratis finiscono subito e Stripe addebita il Base;
  poi "Recedi dal contratto qui", motivo e "Conferma recesso". Si controlla
  che l'abbonamento sia chiuso su Stripe e nel database in quel momento, la
  ricevuta con data e ora, nessun secondo pulsante; poi la Finanza approva
  dall'Admin, Stripe rimborsa la cifra proposta e arriva l'avviso.
- **Correzione trovata dalla prova**: dopo "Conferma recesso" la pagina
  Abbonamento si ricaricava con l'abbonamento chiuso e il riquadro del recesso
  spariva, ricevuta con data e ora compresa (compariva solo con l'abbonamento
  pagato). Ora il riquadro c'è per chi lavora senza partita IVA e decide il
  server: resta "Recesso ricevuto il ... alle ..." finché il rimborso non è
  approvato.

**Motivo**: i mesi gratis valgono per tutti. Dire che un'offerta è riservata a
pochi quando non lo è è una pratica sempre vietata (Codice del consumo, art. 23
lett. g; direttiva 2005/29/CE, allegato I n. 7). Il recesso tocca Stripe, la
pagina e l'Admin: solo una prova da capo a fondo vede che i pezzi stanno
insieme.

**Verifica**: typecheck del sito e delle prove; lint del sito; la prova del
recesso gira nella CI con la chiave di Stripe di prova.
