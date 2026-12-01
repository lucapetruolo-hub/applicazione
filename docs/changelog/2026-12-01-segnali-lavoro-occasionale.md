# Segnali per chi lavora come "Lavoro occasionale"

**Richiesta** (Luca, 1/12/2026, thread "Studiare le sentenze utili per il
sito"): risolvere il punto sul professionista "Lavoro occasionale" che lavora
molto (Corte UE, Kamenova C-105/17). Studio in
`analisi/sentenze-versione-profonda.md`, punto B dell'approfondimento.

**Cosa c'era già**: nei Documenti, sotto le ricevute dell'anno, l'avviso da
4.000 € ("oltre 5.000 € si pagano i contributi INPS").

**Decisione**:
- In Statistiche → Entrate e uscite, per chi ha scelto "Lavoro occasionale" e
  solo per l'anno in corso, due avvisi (`occasionalWorkNotices` in
  `packages/shared/src/accounting.ts`):
  - da 4.000 € di entrate: lo stesso avviso INPS dei Documenti, calcolato
    sulle entrate e non solo sulle ricevute preparate;
  - entrate in almeno 6 mesi diversi (`OCCASIONAL_REGULAR_MONTHS`): "il
    lavoro occasionale è quello che non si fa con regolarità... potrebbe
    servire la partita IVA. Parlane con il tuo commercialista".
- Solo informazione, mai un blocco; il cliente continua a vedere "Privato".

**Perché**: i 5.000 € non sono un tetto del lavoro occasionale ma la soglia
dei contributi INPS (art. 44 c. 2 d.l. 269/2003); il confine vero è
l'abitualità. La legge ci lascia usare la dichiarazione del professionista
(art. 49-bis Codice del consumo), purché non la teniamo ferma davanti a
segnali evidenti del contrario. Il numero di mesi (6) è una proposta: lo
conferma il commercialista (domanda A44); si cambia solo la costante.

**Verifica**: test in `apps/api/src/accounting/fisco-collaudo.test.ts`.
