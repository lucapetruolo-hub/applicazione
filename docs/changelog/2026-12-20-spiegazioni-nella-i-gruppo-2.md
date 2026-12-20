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
