# Stesse parole per "Com'è andata?" nella scheda del lavoro (11/12/2026)

**Richiesta (Luca, 11/12/2026):** "sì" alla miglioria: nella scheda del lavoro del cliente i pulsanti
erano "Lavoro terminato" e "C'è un problema", mentre in "Tocca a te", nelle email e nella campanella sono
"Tutto bene" e "C'è stato un problema".

**Decisione:** nella scheda (`BookingSection.tsx`), quando il riquadro è "Com'è andata?" (orario del lavoro
finito), i pulsanti usano `CLIENT_TO_DO_WORDS`: **Tutto bene** e **C'è stato un problema**, e la riga sotto
il titolo diventa "Se è tutto a posto confermalo; se qualcosa non va, segnalalo.".

Restano come prima, perché lì la domanda è un'altra:
- "Lavoro in corso" e "Il lavoro è già finito?" → "Lavoro terminato" (si conferma che è finito, non com'è andata);
- "Lavoro interrotto" → "Conferma";
- "C'è un problema" durante un lavoro di più giorni (al presente: il lavoro non è finito).
La finestra che si apre è la stessa ("Il lavoro è finito e va bene?").

**Verifica:** `schede-lavoro.spec.ts` aggiornata (06 aspetta "Tutto bene"; 14 controlla che non ci sia neanche "Tutto bene"); typecheck e lint del sito; prove nel browser del cliente passate in locale
(tocca-a-te-cliente, tocca-a-te-dalle-email, sposta-e-terminato-in-anticipo, lavoro-terminato-piu-giorni,
tempi-compiti, lavori-aggiungi-al-lavoro, lavori-diario-del-giorno, oggi-ti-stanno-aspettando).
