# "Nuovo" solo sulle richieste da preventivare, "Novità" sui lavori fissati

**Richiesta** (Luca, 30/11/2026, thread "Rendere chiaro Lavoro terminato"):
nella scheda di "Richieste e lavori" del professionista un lavoro già fissato
(preventivo accettato) mostrava l'etichetta "Nuovo" sotto il nome del
cliente, e confondeva: sembrava una richiesta appena arrivata.

**Decisione**: l'etichetta si accende come prima (aggiornamenti non letti o
"Segna come da leggere"), ma dice "Nuovo" solo quando la richiesta è ancora
da preventivare ("Da rispondere"). Dopo, con il preventivo inviato o il lavoro
fissato, dice "Novità": la scheda non è nuova, è successo qualcosa da leggere
(un messaggio, l'accettazione, una data proposta). È la stessa parola che usa
già la scheda del cliente in "Le mie richieste" (collaudo dell'8/11, E6-15).
Restano spente, come prima, sui lavori annullati, terminati, scaduti o chiusi.

**Perché non toglierla del tutto**: a scheda chiusa è l'unico segno che c'è
qualcosa da leggere (il numero sui "Messaggi" si vede solo aprendola).

**Verifica**: `e2e/tests/novita-lavori-fissati.spec.ts`, da telefono e da
computer: lavoro fissato da leggere con "Novità" e senza "Nuovo", richiesta
da preventivare con "Nuovo". Sul codice di prima la prova fallisce. Foto prima
e dopo nella cartella del progetto `anteprime/nuovo-lavori-fissati/`.
