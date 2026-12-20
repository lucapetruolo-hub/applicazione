# Detrazione fiscale dietro la "i" (18/12/2026)

**Richiesta.** Luca, 18/12/2026, "1-5" sulle scelte del thread "Semplificare le
spiegazioni in stile Apple": scelta 1, nella finestra "Accetta il preventivo" la
riga della detrazione diventa corta e il bonifico parlante va nella "i".

**Decisione.** Riga sempre visibile (livello A, riguarda il modo di pagare
prima di accettare): "Detrazione fiscale? Di solito serve il pagamento
diretto." Nella "i" (`InfoTip`, titolo "Detrazione fiscale"): "Per i bonus su
ristrutturazioni e risparmio energetico di solito serve un bonifico fatto
apposta per le detrazioni (la banca lo chiama bonifico parlante), non la carta.
Se ti interessa, scegli il pagamento diretto e chiedi al professionista i dati
per il bonifico." Tolto il vecchio "Scopri di più" che allungava la riga.
L'ultima parola resta attaccata alla "i", perché da telefono la "i" da sola a
capo non sembrava da toccare. Testi in `packages/shared/src/accounting.ts`
(`TAX_BONUS_PAYMENT_NOTE`).

**Prova alla cieca.** Primo giro: un cliente e un signore di 72 anni (per
l'elettricista) hanno capito giusto la riga e la "i" (scegliere il diretto,
chiedere i dati del bonifico parlante). Difetto: da telefono la "i" andava a
capo da sola, corretto. Secondo giro con lettori nuovi (una cliente di 45 anni,
un imbianchino di 58): capito giusto. I dubbi sulla detrazione con l'acconto
con la carta e sui lavori piccoli sono nella domanda C59 al commercialista.
Altri dubbi dei lettori (le prime due scelte simili, "Diretto al
professionista" senza riga, "Scegli come pagare", nessun totale prima di
scegliere) riguardano la finestra com'era già e sono passati come proposte.

**Verifica.** `e2e/tests/scritte-pagamenti-chiare.spec.ts`: riga visibile con
`data-riga-breve` (limite di 20 parole), "i" che apre "Detrazione fiscale" con
il bonifico parlante, Esc chiude solo la "i" e la finestra resta aperta; foto da
telefono e da computer.
