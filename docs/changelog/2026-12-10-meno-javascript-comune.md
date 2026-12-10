# Meno JavaScript comune sulle pagine con accesso

**Richiesta** (Luca, 10/12/2026, thread "Riportare in piedi il sito"):
"effettua miglioria come meglio ritieni da massimo esperto del settore", cioè
mandare meno JavaScript comune a tutte le pagine dopo la cornice dell'area
account (`2026-12-10-cornice-area-account.md`).

**Misura** (mappa dei pacchetti con `productionBrowserSourceMaps` solo in
locale): oltre a React, Next e Tamagui (scelte dello stack, già alleggerite in
`2026-11-09-meno-javascript-comune.md`), ogni pagina con l'accesso scaricava:
- i testi di tutte le notifiche (`notificationCopy`, ~48 KB di sorgente) per
  la campanella, anche senza aprirla;
- il percorso "Completa il profilo" del professionista (`SetupJourney` con
  piani e regole dei profili) anche per il cliente, per i pallini del menu;
- per il cliente, tre elenchi completi (richieste, lavori, chat) chiesti
  all'API subito all'apertura solo per il pallino "Tocca a te" del menu.

**Decisione**:
- `NotificationRows.tsx`: l'elenco della campanella si scarica alla prima
  apertura (parte già passando sopra la campanella o col fuoco). Righe,
  gruppi Oggi/Ieri/Prima e "Non avvisarmi più" restano uguali.
- `lib/journeyMenu.ts`: i pallini del percorso nel menu hanno un modulo
  leggero; il calcolo (`SetupJourney`) si scarica solo per il professionista
  e quando il browser è libero. `OPTIONAL_JOURNEY_MENU_HREF` sta lì.
- `clientToDoCount.ts`: il conto "Tocca a te" parte quando il browser è libero
  (al massimo dopo 3 secondi), non più insieme alla pagina.

**Verifica**: tipi e lint puliti. JavaScript scaricato (non compresso):
Professionisti salvati 1162 → 1108 KB, Messaggi 1235 → 1184 KB, Notifiche
1316 → 1301 KB, home uguale. Lighthouse alternato prima/dopo (5 giri per
misura): blocco medio Le mie richieste 503 → 344 ms, Messaggi 194 → 174 ms,
Professionisti salvati 201 → 186 ms. Provati dal vivo: campanella aperta con
le righe, pallino "Tocca a te" del cliente, pallini del percorso del
professionista in Agenda, nessun errore in console.
