# Richieste e lavori: "Tutte" di nuovo in vista

**Richiesta** (Luca, 22/12/2026): "nella pagina Richieste e lavori non c'è più
la visualizzazione per tutte?".

**Causa**: dal 30/11/2026 (`2026-11-30-vista-elenco-richieste.md`) i quattro
riquadri hanno preso il posto delle pillole e "Tutte" è sparita. Per tornare a
tutte bisognava ritoccare il riquadro scelto, senza che niente lo dicesse,
mentre alcuni messaggi dicevano ancora "la trovi di nuovo in Tutte".

**Decisione**: un riquadro "Tutte" col numero, primo della fila da computer e
su una riga sua sopra gli altri quattro da telefono (in cinque affiancati i
nomi non ci stanno). È acceso quando si vede tutto. Se ci sono richieste
annullate o chiuse, che non hanno un riquadro loro, lo dice ("anche 3
annullate o chiuse"), così la somma torna. Le archiviate restano fuori, come
prima. Ritoccare il riquadro scelto funziona ancora. Le mie richieste del
cliente ha sempre avuto la pillola "Tutte".

Da computer la parola "Tutte" compariva due volte (riquadro e scelta "Tutte /
A domicilio / Online") e i due lettori della prova alla cieca si confondevano:
la seconda ora dice "A domicilio e online", come già nei Filtri da telefono, in
Richieste e lavori e in Le mie richieste ("Entrambi", provato prima, faceva
chiedere "entrambi cosa?").

**Verifica**: `e2e/tests/vista-elenco-richieste.spec.ts` (telefono e computer)
cerca il riquadro, filtra su Fissati e torna a tutte da lì; senza il riquadro
fallisce. Controlla anche che da computer "Tutte" sia una sola.

**Prova corretta strada facendo**: `voci-prezzo-colonna.spec.ts` è caduta nella
CI di questa PR. Misurava le righe una alla volta mentre la pagina, aperta con
`?open=`, stava ancora scorrendo verso la scheda (fino a 59 px tra un
fotogramma e l'altro, misurato). Ora le misura tutte nello stesso istante, con
gli stessi controlli di prima.
