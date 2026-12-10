# "Messaggi" più leggera

**Richiesta** (Luca, 10/12/2026, thread "Riportare in piedi il sito"): sì alle
due migliorie proposte dopo "Le mie richieste" più leggera
(`2026-12-09-le-mie-richieste-leggera.md`): la stessa cura per "Messaggi"
(blocco della pagina 220-300 ms, obiettivo 200) e l'Elenco a gruppi quando un
cliente ha molte richieste.

**Misura** (Lighthouse locale, 5 giri): `/chat` 170-245 ms, quasi tutto lavoro
di React all'apertura. Le pagine più semplici dell'area cliente stanno allo
stesso livello (Professionisti salvati 128, Notifiche 162, Le mie recensioni
165 ms): il resto è la cornice comune dell'area, non la pagina dei messaggi.

**Decisione**:
- La conversazione (`ConversationView`) si scarica con `next/dynamic` solo
  quando se ne apre una: da telefono la pagina parte dall'elenco e non prepara
  più la chat. Da computer si apre come prima l'ultima conversazione (provato).
- L'elenco arriva con `startTransition`, come le altre pagine dell'area
  (`2026-11-02-oggi-piu-leggera.md`).
- Elenco a gruppi: c'era già (gruppi per fase con "Mostra altre", 20 righe da
  computer e 10 da telefono, `ClientRequestList.tsx`). Nessuna modifica.

**Verifica**: tipi e lint puliti; `/chat` da computer con la conversazione
aperta e nessun errore in console; Lighthouse `/chat` 113-244 ms (sotto il
tetto di 500, intorno all'obiettivo di 200).
