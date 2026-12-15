# 15/12/2026 — Città con gli angoli tondi e "Continua il profilo" alla parte giusta

**Richiesta (Luca, prova a mano su iPhone Safari):**
1. Il campo "Città in cui operi" non mostrava i quattro angoli tondi come gli altri campi.
2. "Continua il profilo" nel riquadro "Profilo a metà" di Oggi apriva il profilo all'altezza di "Esperienza e affidabilità".

**Cause e correzioni:**
1. Il campo bianco dentro il bordo aveva angoli da 6 px, il bordo da 10 px: il bianco copriva gli angoli tondi. Classe `guided-city-round` (angoli da 9 px) sui campi città con bordo da 10 px: profilo, Account, Le mie richieste → Modifica.
2. Il profilo portava il campo in cima allo schermo, ma lì restano ferme l'intestazione e l'indice delle parti del profilo: la scritta "Presentazione" e il campo finivano sotto. Ora la pagina si ferma con l'inizio della parte (scritta compresa) 16 px sotto l'indice (`id="profilo-presentazione"`); il cursore resta nel campo.

**Verifica:** `e2e/tests/profilo-resta-sulla-pagina.spec.ts` ("la città ha gli angoli tondi come gli altri campi") e `e2e/tests/oggi-profilo-a-meta.spec.ts` (la parte giusta è sotto l'indice). Senza la correzione la seconda falliva: la scritta "Presentazione" stava 109 px sopra lo schermo. 26 prove dei quattro file del profilo verdi su telefono e computer.
