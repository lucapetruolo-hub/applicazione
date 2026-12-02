# Proposte dell'IA nell'Admin cancellate dopo un anno, DPA nella checklist

**Richiesta** (Luca, 2/12/2026, thread "Studiare le sentenze utili per il
sito"): sì alle due migliorie "cancellare dopo 1 anno i casi letti dall'IA
dell'Admin" e "rifare i DPA con gli account della società al lancio".

**Cosa c'era**: le proposte dell'IA per l'admin (`admin_case_advice`, con il
testo del caso già senza contatti) restavano nel database per sempre, mentre
il banco di prova (`AiBankCase`) si cancella dopo un anno.

**Decisione**:
- Ogni notte (`removeOldCases` di
  `apps/api/src/ai-learning/ai-learning.service.ts`, giro delle 3:50) si
  cancellano le proposte decise dall'admin da più di un anno
  (`BANK_RETENTION_DAYS`) e i tentativi non riusciti fermi da un anno. Quelle
  ancora da decidere restano. I conti di "Andamento" e dei costi dell'IA
  guardano al massimo gli ultimi mesi, quindi non cambiano.
- Privacy, punto 5: riga "Proposte dell'intelligenza artificiale per il nostro
  team: 1 anno dalla decisione".
- Checklist del lancio, punto 51: DPA di Didit e Anthropic da riaccettare con
  gli account della società e le due impostazioni della console Didit da
  rifare (addestramento spento, conservazione 1 mese).

**Perché**: GDPR art. 5.1.e (dati tenuti solo per il tempo che serve) e
coerenza con quanto scritto nella Privacy
(docs/changelog/2026-12-02-dati-didit-e-ia.md).

**Verifica**: test in `apps/api/src/ai-learning/ai-learning.test.ts`;
typecheck dell'API e lint del sito.
