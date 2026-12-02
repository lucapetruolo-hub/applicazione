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

## Recensioni scelte in home e nelle pagine città

**Richiesta** (Luca, 2/12/2026): dopo lo studio sulle linee guida AGCM
(delibera n. 32067 del 13/10/2026, par. 18 e 25) e il confronto con altri
siti (TaskRabbit: "happy customers"; Trustpilot dopo la multa: anche 1
stella; MioDottore: solo numeri), "vetrina ovunque" con un titolo che dica
che sono recensioni scelte. Studio in `analisi/sentenze-versione-profonda.md`.

**Decisione**:
- Titolo "Cosa dicono i clienti soddisfatti" in home (`RecentReviews.tsx`,
  prima "Chi ha già trovato il professionista giusto") e "Cosa dicono i
  clienti soddisfatti a {città}" nelle pagine mestiere + città
  (`CityFacts.tsx`, prima "Le ultime recensioni a {città}", che non erano le
  ultime perché mancavano quelle sotto le 3 stelle).
- Solo da **4 stelle** in su (`HOME_MIN_RATING` in
  `apps/api/src/reviews/reviews.service.ts`, prima 3 stelle, §232): una da 3
  stelle non è di un cliente soddisfatto.
- Accanto resta la media di tutte le recensioni: in home da 10 recensioni in
  su (§232), nelle pagine città sempre.

**Perché**: il criterio di scelta si legge subito nel titolo, senza aprire un
fumetto o un link (AGCM Trustpilot PS12962, par. 66).
