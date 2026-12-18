# Spiegazioni dietro la "i" (prima prova: richiesta e profilo)

**Richiesta** (Luca, 17/12/2026): le pagine sembrano confusionarie per le
tante spiegazioni sotto ogni voce; il sito deve sembrare semplice, in stile
Apple, senza perdere informazioni su soldi, tempi o dati. Tre livelli: A una
riga sempre visibile per soldi, tempi e obblighi; B una "i" da toccare,
accessibile da tastiera e lettore di schermo, senza passaggio del mouse; C la
pagina "Scopri di più". Un solo componente "i" in tutto il sito, prima prova su
tre pagine, conteggio delle parole prima e dopo, limite di parole nel glossario
controllato in automatico (sì di Luca alle migliorie 1-3).

**Decisione**:
- `InfoTip` in `packages/ui` (`InfoTip.web.tsx`): lo stesso fumetto dei bollini
  (`BadgeInfo`), con la parte comune in `bubble.web.ts`. Si apre col tocco o con
  Invio/Spazio, prende il fuoco (il lettore di schermo lo legge), la x
  "Chiudi", Esc o Tab oltre l'ultimo elemento lo chiudono e il fuoco torna sulla
  "i"; tocco fuori lo chiude. Area di tocco 44 px. Nome per il lettore: "Più
  informazioni: …".
- Richiesta di preventivo: le foto dicono sempre chi le vede e cosa non metterci
  (dati delle persone), come caricarle va nella "i"; per l'online "la città non è
  obbligatoria" resta scritto, il perché va nella "i".
- Profilo: "Lavora da privato: i diritti del consumatore non valgono." resta
  scritto (Codice del consumo art. 49-bis); il testo intero passa da "Scopri di
  più" che apriva un riquadro alla "i", con il link ai Termini (recesso).
- Accettazione e scelta del pagamento: non toccate qui. Le frasi dei soldi sono
  decise da Luca e quei file sono nella PR del thread "Imparare da TaskRabbit,
  Thumbtack e simili"; le proposte A/B/C sono nell'elenco per Luca.
- Glossario: sezione "Righe sempre visibili e i", al massimo 20 parole per riga
  sempre visibile, contate dalla prova automatica sulle righe `data-riga-breve`.

**Prova alla cieca** (6 lettori nuovi, solo foto e testo letto da VoiceOver):
- Primo giro (cliente, babysitter, persona di 74 anni con VoiceOver): tre errori.
  "Le vede il professionista: niente numeri di telefono…" letto anche "il
  professionista non vedrà i miei numeri" e al singolare (dati): ora "Non
  fotografare numeri di telefono, documenti o persone: le foto le vedono i
  professionisti che ricevono la richiesta." Nessun modo visibile di chiudere il
  fumetto con VoiceOver o ingrandendo: aggiunta la x "Chiudi". "i" piccola: ora
  22 px con area di tocco di 44 px. Titolo del fumetto del privato allineato al
  bollino ("Privato", prima "Lavoro occasionale": tre nomi per la stessa cosa).
- Secondo giro (cliente, dogsitter, persona di 70 anni con VoiceOver): tutti e
  tre capiscono giusto chi vede le foto, cosa fa la "i" e come si chiude. Corretti
  ancora "le vedono" → "le foto le vedono" e il titolo letto due volte dal lettore
  di schermo.
- Restano, non di questa PR (proposti a Luca): la riga del privato suona come un
  avvertimento e "recesso" non si capisce (testo legale, domanda A71 all'avvocato);
  matita al posto della foto mancante, freccia in su sulla copertina, "1 di 3",
  "Se il materiale ce l'hai già" anche per babysitter e dogsitter.

**Verifica**: prova `e2e/tests/spiegazioni-dietro-la-i.spec.ts` (tocco,
tastiera, Esc, Tab, tocco fuori, mouse che non apre, axe, limite di parole),
foto prima e dopo da telefono e da computer, conteggio delle parole visibili,
prova alla cieca con tre lettori (registro `analisi/prove-alla-cieca.md`).
