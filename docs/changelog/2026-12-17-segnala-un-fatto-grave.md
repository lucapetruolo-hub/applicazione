# "Segnala un fatto grave" durante un lavoro

**Richiesta** (Luca, 17/12/2026, thread "Adattare il sito a babysitter e
dogsitter", terza di cinque PR; studio in
`analisi/mestieri-di-cura-babysitter-dogsitter.md` nella cartella del progetto):
proposta 6 ("fatto grave, 112, esame entro 24 ore"), con il "sì" di Luca delle
09:14.

**Decisione**:
- **Dove si trova**: sul lavoro, sia per il cliente sia per il professionista,
  voce "Segnala un fatto grave" nel menu delle azioni. Per Babysitter e
  Dogsitter il cliente ha anche un pulsante in vista sul lavoro. Si può usare da
  un'ora prima dell'inizio fino a 30 giorni dopo (`seriousIncidentReportable`
  in `packages/shared/src/seriousIncident.ts`).
- **Finestra**: in cima un riquadro rosso "Se qualcuno è in pericolo o si è
  fatto male, chiama subito il 112" con il pulsante "Chiama il 112"
  (`tel:112`), ripetuto dopo l'invio. Cinque tipi di fatto (persona ferita;
  animale perso, ferito o che ha morso; furto o danno voluto; violenza,
  molestie o minacce; altro), racconto obbligatorio di almeno 20 caratteri,
  dichiarazione di buona fede obbligatoria. Niente foto, per non raccogliere
  immagini di bambini. Per un lavoro fatto male si rimanda a "Segnala un
  problema".
- **Cosa succede**: nasce una segnalazione di contenuto (DSA) segnata come
  illegale secondo chi segnala, con motivo "Fatto grave: …". In Admin >
  Segnalazioni va in cima con l'etichetta "Fatto grave: decidi entro 24 ore";
  agli admin arriva l'email "(da esaminare entro 24 ore)".
- **Richieste ferme** (solo se segnala il cliente): il professionista non
  riceve richieste nuove finché un admin non decide, al massimo 7 giorni
  (`requestsBlockedUntil`, già filtrato ovunque, e `ContentReport.requestsHeldUntil`
  per sapere quale fermata è nostra). I lavori già fissati restano. Il
  professionista riceve subito un'email con il motivo e la regola (Termini,
  punto 6) e l'invito a scriverci. Alla decisione dell'admin le richieste
  ripartono se nessun altro fatto grave aperto le tiene e nessun'altra misura
  ha cambiato la data (`releaseSeriousIncidentHold` in
  `apps/api/src/admin/admin.service.ts`).
- **Se segnala il professionista**: il cliente non riceve nulla e non ha
  fermate.
- **Termini**, punto 6: frase nuova sul fatto grave e sul 112; la versione del
  17/12 resta una sola (stesso giorno, prima del lancio).

**Motivo**: per babysitter e dogsitter il rischio vero non è il lavoro fatto
male ma un bambino o un animale feriti o una violenza. Prima si chiama il 112;
noi fermiamo le richieste nuove per il tempo minimo che serve a guardare il
caso, senza togliere i lavori già fissati né decidere al posto di un admin.

**Correzione trovata durante le prove**: con le etichette nuove la riga delle
etichette in Admin > Segnalazioni non andava a capo e allargava la pagina a
870 px su un telefono da 412, coprendo "Risolvi" (la prova
`segnalazioni.spec.ts` si fermava lì). Ora la riga si stringe e va a capo.

**Verifica**:
- prove interne: `seriousIncident.test.ts` (4), `serious-incident-hold.test.ts`
  (2), `bookings.service.test.ts` "reportSeriousIncident" (4);
- prove dal browser `e2e/tests/fatto-grave.spec.ts` (5): cliente di una
  babysitter da telefono e computer (pulsante, 112, errore senza dichiarazione,
  invio, fermata nel database, axe), professionista dal menu senza fermata,
  idraulico solo nel menu, Admin da telefono con pagina larga quanto lo schermo;
  `segnalazioni.spec.ts` di nuovo verde.
