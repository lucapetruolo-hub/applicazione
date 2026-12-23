# Clausole pesanti dei Termini approvate a parte (23/12/2026)

**Richiesta** (Luca, 23/12, "5 si"): una seconda conferma dei professionisti
sulle clausole più pesanti dei Termini, con i 20 € della contestazione scritti.

**Perché**: tra imprese le clausole che limitano la responsabilità, permettono
di sospendere o chiudere il contratto, lo rinnovano in automatico o danno
termini brevi valgono solo se approvate in modo specifico (artt. 1341 e 1342
c.c.). Una spunta sola su tutti i Termini non basta. È una lettura nostra, non
un parere firmato: elenco esatto e metodo restano da confermare con l'avvocato
(domanda A1).

**Decisione**
- Pagina `/dashboard/clausole` "Clausole da approvare": sei punti dei Termini
  (2, 4, 5, 6, 9 e 10) spiegati uno per uno, una casella, poi un codice di 6
  cifre mandato per email. Rispetto alla proposta si aggiunge il punto 6: le 48
  e 72 ore per rispondere e i 30 giorni per il ricorso sono termini brevi.
- Solo con partita IVA o come azienda. Per chi lavora come privato vale il
  Codice del consumo: una seconda firma non cambierebbe nulla.
- Serve prima di un preventivo **nuovo**, come la verifica dell'identità;
  quelli già inviati restano modificabili. È un passo di "Completa il profilo".
- Si salva in `clause_approvals` il testo letto, la versione, il tipo di
  attività, la data e l'ora; del codice solo l'impronta, tolta dopo l'uso.
- Cambiando una regola tra quelle elencate si cambia `CLAUSES_VERSION`
  (`packages/shared/src/clauseApproval.ts`) e tutti riapprovano.
- Il passo si accende con `EMAIL_VERIFICATION_REQUIRED=true`: finché le email
  non arrivano a tutti (serve il dominio) nessuno potrebbe confermare.
- Termini: punto 4 (approvazione a parte) e punto 5 (oggi 20 € invece di "listino").

**Verifica**: `clause-approval.test.ts` (codice, tentativi, scadenza,
versione), `other-professional-chosen.test.ts` (il preventivo nuovo si ferma),
`e2e/verifica/clausole-da-approvare.spec.ts` da telefono e da computer.
