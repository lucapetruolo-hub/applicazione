# Lavori su più giorni: diario del giorno con "No, solo per oggi" (B5)

**Richiesta** (Luca, 9/12/2026): "tutte sì tranne C2-C3" dello studio in
`analisi/lavori-piu-giorni/`; 10/12 "Unisci e passa al successivo" → B5.

**Decisione presa**
- In "Hai finito tutto il lavoro?" il tasto **No, solo per oggi** apre la
  finestra **Cosa hai fatto oggi?**: una riga (fino a 300 caratteri) e fino a 3
  foto, tutte facoltative. Il tasto dice "Manda al cliente" se c'è qualcosa,
  altrimenti "Avvisa il cliente" come prima.
- La riga va nell'avviso e nell'email al cliente ("Fatto oggi", con "Vedi le
  foto" se ci sono foto) e nella cronologia della richiesta. Mai WhatsApp.
- Il cliente legge il **Diario del lavoro** nella scheda del lavoro ("Giorno 2 ·
  giovedì 10 dicembre"), il professionista lo vede in Agenda ("Il tuo diario ·
  lo vede il cliente").
- Premendo di nuovo lo stesso giorno il diario si aggiorna, senza un secondo
  avviso.
- Il diario (righe e foto) entra nel fascicolo delle contestazioni in banca.

**Motivo**: prova del lavoro fatto giorno per giorno (art. 1665 c.c., verifica
dell'opera); il cliente vede l'avanzamento senza chiedere in chat.

**Codice**: `BookingDayLog` (unico per lavoro e giorno), migrazione
`20261210210000_diario_del_giorno`; `POST /bookings/:id/day-done` accetta
`{ note, photoUrls }` (`dayDoneSchema`, `OwnMediaUrlsPipe`); componente
`apps/web/src/components/JobDayLogs.tsx`.

**Verifica**: prova API in `lavoro-piu-giorni.test.ts` (salvataggio, niente
senza contenuto, aggiornamento senza secondo avviso), suite API 2027 ok;
e2e `lavori-diario-del-giorno.spec.ts` da telefono e computer,
`lavoro-terminato-piu-giorni.spec.ts` aggiornata al nuovo passaggio. Foto in
`anteprime/lavori-piu-giorni/diario-*.png`. Le foto del diario non si provano
in e2e (serve Cloudinary): stesso caricamento delle foto di fine lavoro.
