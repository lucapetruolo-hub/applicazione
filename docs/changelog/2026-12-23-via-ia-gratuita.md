# Via l'IA gratuita di riserva (OpenRouter)

**Richiesta** (Luca, 23/12/2026, sì al punto 11 dei cambi legali): spegnere
l'intelligenza artificiale gratuita di riserva prima degli utenti veri.

**Decisione**:
- Tolto dal codice tutto il percorso di OpenRouter
  (`apps/api/src/problem-match/problem-match.service.ts`) e le variabili
  `OPENROUTER_API_KEY` e `OPENROUTER_MODEL`. Senza `ANTHROPIC_API_KEY` risponde
  solo il dizionario, come già succede quando Anthropic non risponde. Le
  istruzioni dell'IA non cambiano.
- Privacy (23 dicembre 2026): tolte le tre frasi su OpenRouter e sui modelli
  gratuiti. Registro dei trattamenti e checklist aggiornati.

**Motivo**: i fornitori dei modelli gratuiti possono tenere e usare i testi dei
clienti. In produzione risponde già Claude Haiku dall'11/11/2026 (checklist
punto 42), ma bastava che la chiave di Anthropic sparisse perché i testi
partissero di nuovo per quel servizio. Togliendo il codice non può più
succedere per sbaglio. Supera la decisione del 28/10/2026
(`2026-10-28-ia-gratuita-fino-al-lancio.md`), che valeva solo fino al lancio.

**Verifica**: prova automatica nuova in `problem-match.service.test.ts`: con la
sola chiave di OpenRouter risponde il dizionario e nessun testo esce (con il
codice di prima falliva).
