# Durata dei video sulle miniature (16/12/2026)

**Richiesta (Luca, 16/12/2026)**: "Effettua prima miglioria", cioè mostrare la durata del video (es. "0:12") sulla miniatura,
come nelle app di chat.

**Decisione**: sulle miniature dei video (`MediaPreview` in chat, richieste e fine lavoro; `VideoThumb` nelle griglie "dal
telefono" sul computer e sul telefono) la durata compare in basso a destra in una pillola scura (`.media-duration`), accanto al
triangolo play al centro (2026-12-16-anteprima-video-iphone.md). La durata la legge il browser dal video (`loadedmetadata`),
senza chiederla al server; se il browser non la conosce (`Infinity`) la pillola non compare. La durata entra anche
nell'etichetta per i lettori di schermo ("Apri il video, 0:12"). Il triangolo si rimpicciolisce sulle miniature da 72 px
(`min(32px, 38%)`) per non toccare la durata.

**Verifica**: tsc e eslint di `apps/web` puliti; miniature grande e da 72 px viste in una prova a schermo con un video di 12 s.
