# Menu "+" della chat: icone e scritte leggibili (15/12/2026)

**Richiesta (Luca, 15/12/2026, con una foto del sito)**: "si leggono male, e non hanno le icone, sembra rotto" e "ci sono doppioni di
cosa fanno i vari nell'elenco".

**Causa**: il menu sta sopra il pulsante "+" (piccolo) e prendeva la sua larghezza: con le righe di spiegazione più lunghe arrivate con
"Dal telefono" (docs/changelog/2026-12-15-video-dal-telefono.md) si stringeva, le icone si schiacciavano a zero e le scritte si tagliavano.
"Dal telefono · Foto o video con il codice QR" e "Foto o video" sembravano la stessa cosa.

**Decisione**: menu largo 300 px fissi, icona che non si stringe mai, spiegazioni diverse: "Dal telefono · Con il codice QR" e, da
computer, "Foto o video · Dal computer, video al massimo 1 minuto" (dal telefono resta "Video al massimo 1 minuto").

**Verifica**: e2e `video-dal-telefono.spec.ts` con schermata del menu da computer.
