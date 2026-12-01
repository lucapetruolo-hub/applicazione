# Riquadro dei pagamenti: quello che passa dal sito e quello in mano

**Richiesta** (Luca, 01/12/2026): nella scheda del lavoro del professionista il
riquadro "Acconto online con Stripe, saldo diretto" confondeva i pagamenti.
Importo finale, acconto online, saldo diretto, trattenuta e "Ti arriverà in
banca" stavano in un'unica colonna, e la barra Pagato/Bloccato/Sbloccato/In banca
sembrava valere per tutto, mentre vale solo per l'acconto.

**Controllo dei calcoli**: erano giusti. La trattenuta si calcola solo sull'acconto
online (7% di 30 € = 2,10 € + IVA 22% = 2,56 €, in banca 27,44 €), sul saldo
diretto non c'è nessuna trattenuta. "Sostituzione sifone 100–2.000 €" sopra
"Importo finale 150 €" torna: il preventivo andava da 150 a 2.050 € e il prezzo è
stato chiuso al minimo. Il riquadro però non lo diceva.

**Decisione** (Luca ha scelto la proposta A fra due, con tutte le migliorie):
- Col saldo diretto il riquadro si divide in due parti, affiancate da computer e
  una sotto l'altra da telefono: "Acconto online · Passa dal sito" (pagato,
  trattenuta, cosa arriva in banca, barra e data dello sblocco) e "Saldo ·
  Direttamente dal cliente" (importo, o la forbice finché il prezzo non è chiuso,
  "Trattenuta: nessuna", "In contanti, con un bonifico o come vi accordate: non
  passa dal sito"). In fondo "In tutto ricevi" (bonifico + saldo), solo quando le
  due cifre sono esatte e i soldi non sono fermi per una segnalazione.
- La stessa divisione vale per il cliente ("Direttamente al professionista",
  "Lo paghi al professionista").
- Il riquadro dei pagamenti non ripete più "Importo finale" e "Totale del
  preventivo": stanno nel riquadro del preventivo subito sopra.
- Nel riquadro del preventivo del professionista, a lavoro chiuso, la riga
  "Prezzo del preventivo" (da… a…) sta sopra "Importo finale".
- In Agenda, col saldo diretto, le righe dicono da dove arriva ogni cifra:
  "Acconto online, dal sito" e "Saldo, in mano dal cliente".
- Col pagamento tutto online il riquadro resta uno solo.

**Secondo giro** (Luca, 01/12, "effettua le tre migliorie"):
- Nella parte "Acconto online" la riga è "Trattenuta 7% + IVA" (senza il nome
  del sito, già detto da "Passa dal sito"): da telefono sta su una riga.
- Anche nella scheda del cliente, a lavoro chiuso, "Prezzo del preventivo"
  sta sopra il totale dell'importo finale.
- "In tutto ricevi" nel pagamento tutto online non è stato aggiunto: lì "Ti
  arriva in banca" è già il totale (acconto e saldo passano entrambi dal sito),
  una seconda riga con la stessa cifra lo ripeterebbe.

**Verifica**: `pnpm typecheck` di `apps/web`; pagina di prova temporanea con
quattro casi (professionista a lavoro chiuso e con solo l'acconto, cliente, tutto
online) fotografata da telefono e da computer (anteprime/riquadro-pagamenti/dopo/
nei file del progetto), poi tolta.
