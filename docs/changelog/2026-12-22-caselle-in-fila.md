# 22/12/2026 — Caselle in fila e niente puntini schiacciati da telefono

**Richiesta.** Luca, 22/12: "si" alle migliorie 12 e 13 proposte dopo la PR #754.

**Decisioni.**
12. Nella finestra "Lavoro terminato" ogni voce ha il preventivo sopra e la casella "Ti paga (€)"
    sotto, per tutte le voci. Prima la riga andava a capo solo quando il preventivo era lungo, e da
    telefono la prima casella stava sotto e le altre di fianco.
13. Nel preventivo della scheda del professionista la riga a puntini tra voce e importo non si
    mostra sotto i 660 px: con il nome a capo restava schiacciata come "▪.▪.▪". Da computer resta.

**Verifica.** e2e in `lavoro-interrotto.spec.ts` (caselle allineate a sinistra, puntini nascosti da
telefono). Foto in `collaudo/2026-12-17-giro-novita/migliorie-22-12-d/`. Prova alla cieca.
