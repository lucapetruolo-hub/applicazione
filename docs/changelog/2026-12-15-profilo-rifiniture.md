# Profilo a metà: rifiniture dopo la prova di Luca

**Richiesta** (Luca, 15/12/2026, prova a mano delle PR #654 e #656): tre
differenze. Il popup "Profilo salvato!" si allunga un secondo dopo l'apertura
(arriva la riga sui dati fiscali) e il primo tocco su "Continua il profilo" va
a vuoto; dopo "Continua il profilo" nome e città scendono di ~250 px perché
compare il riquadro della copertina; in Oggi quattro tappe accanto a "1 di 3
fatti".

**Decisione** (sì di Luca a 1, 2, 3):
1. Il popup si apre solo dopo l'anteprima del profilo (`loadPreview` restituisce
   la promessa e si aspetta insieme all'abbonamento): niente righe che arrivano
   dopo.
2. `stayOnProfile` tiene fermo il primo campo in vista: misura la sua posizione,
   cambia lo stato con `flushSync` e scorre della differenza. Chrome lo fa già
   da solo (scroll anchoring), Safari no: la prova toglie l'anchoring per
   comportarsi come Safari.
3. Nella barra del percorso (Oggi e pagine dei passi) "facoltativo" sotto il
   nome della tappa facoltativa, come nella versione a elenco.

Non fatto: le due colonne di Oggi da finestre più strette (partono da ~1.100 px
di finestra); Luca non l'ha chiesto.

**Verifica**: nuova prova in `profilo-resta-sulla-pagina.spec.ts` (anteprima
rallentata di 1,5 s e campo fermo entro 3 px) e riga "facoltativo" in
`completa-profilo-passo-giusto.spec.ts`: senza la correzione falliscono (riga
fiscale assente all'apertura, campo spostato di 195-212 px, "PagamentiDopo"
senza "facoltativo"), con la correzione 18 prove verdi su telefono e computer.
