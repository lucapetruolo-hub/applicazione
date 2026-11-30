# Sfogo generico in chat e contatore regole/IA

**Richiesta** (Luca, 30/11/2026, thread "Far migliorare il sito da solo ogni
settimana"), sulle migliorie proposte dopo
`2026-11-30-regole-admin-e-dizionario.md`: «sfogo generico; 2 sì».

**Decisione**

- **Sfogo generico** (`CASE_ADVICE_RULES` in
  `apps/api/src/admin/case-advice.service.ts`): uno sfogo non rivolto a una
  persona (per esempio "odio la gente maleducata") si lascia. Un insulto
  personale, una minaccia o una frase razzista restano da nascondere.
- **Contatore regole/IA** (`AiCostService.overview`, campo `proposals` di
  `AiCostOverview`): in Impostazioni → Proposte dell'IA, sotto la spesa, una
  riga dice quante proposte del mese vengono dalle regole fisse del sito (senza
  costi) e quante dall'IA, e di queste quante sono state chieste con "Chiedi
  all'IA" su una proposta delle regole. Conta le righe di
  `admin_case_advice` create dall'inizio del mese, all'ora di Roma.

**Motivo**: il caso 8 del banco era l'unico in cui l'IA chiedeva di correggere
uno sfogo che Luca aveva lasciato. Il contatore fa vedere se le regole fisse
stanno davvero togliendo lavoro, e soldi, all'IA.

**Verifica**

- Admin, 30 casi del banco, 3 giri a maggioranza: 29 su 30 come la scelta
  finale di Luca (prima 27). Il caso 8 ora è "Lascia" 3 volte su 3, nessun caso
  è passato da giusto a sbagliato. Resta diverso il 40 (l'IA chiede all'autore
  di correggere, come dice la regola scritta). Riga in `docs/banco-ia/esiti.md`.
- `ai-cost.test.ts`: prova nuova per il conteggio. Typecheck dell'API e del
  sito verdi.
