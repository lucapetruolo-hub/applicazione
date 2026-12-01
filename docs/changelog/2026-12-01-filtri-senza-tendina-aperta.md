# Filtri: nessuna tendina si apre da sola

**Richiesta** (Luca, 01/12/2026, thread "Correggere i filtri delle
richieste"): "Quando apro i filtri nel menu delle richieste si apre subito il
filtro per decidere a domicilio o online senza averlo cliccato".

**Causa**: tutte le finestre del sito usano `useDialogFocus`
(`apps/web/src/lib/useDialogFocus.ts`), che all'apertura mette il fuoco sul
primo comando. Nei Filtri di "Richieste e lavori" (professionista) e di "Le mie
richieste" (cliente), da telefono il primo comando è la tendina "Modalità"
(A domicilio / Online). Su iPhone il fuoco dato a una tendina subito dopo un
tocco la apre: per questo si apriva senza essere toccata. Da computer la
tendina "Modalità" è nascosta e il fuoco finiva su "Mostra", senza aprirla.

**Decisione**: se il primo comando di una finestra è una tendina, il fuoco va
sulla finestra stessa (come già succedeva per le finestre senza comandi). Un
elemento con `data-autofocus` resta scelto per primo come prima. Il resto non
cambia: Tab porta al primo comando e gira solo dentro la finestra, Esc chiude
e il fuoco torna sul pulsante "Filtri". Vale per ogni finestra con una
tendina in cima, non solo per i Filtri.

Controllati anche gli altri pannelli filtri: l'Agenda ha i filtri in una
colonna a lato (caselle, nessuna finestra), quindi non aveva il difetto.

**Verifica**: `e2e/tests/filtri-fuoco.spec.ts` (telefono e computer,
professionista e cliente: la finestra ha il fuoco, nessuna tendina, Tab entra,
Esc chiude e torna su "Filtri").
