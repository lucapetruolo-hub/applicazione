# Foto private: la firma di Cloudinary nell'indirizzo non fa parte del nome

**Problema** (Luca, 15/12/2026, prova dal vivo dopo la PR #644,
docs/changelog/2026-12-11-foto-private.md): in chat le foto della richiesta e
quelle mandate in chat non si vedevano. Chrome scriveva
`net::ERR_BLOCKED_BY_ORB` e l'indirizzo `/media/…` rispondeva
`{"statusCode":404,"message":"Foto non trovata."}`.

**Causa**: il `secure_url` che Cloudinary restituisce per un caricamento
"authenticated" contiene la sua firma prima della versione
(`…/image/authenticated/s--xxxxxxxx--/v123/guided-requests/nome.jpg`). Le
prove usavano indirizzi senza firma. `privateMediaRef` metteva `s--…--/v123`
dentro il `public_id`, quindi l'API chiedeva a Cloudinary una foto che non
esiste. La stessa svista c'era in `cloudinaryPublicId` e `ownCloudinaryMedia`,
che servono a cancellare le foto (cancellazione dell'account), e nel
fotogramma dei video privati per l'elenco delle chat.

**Correzione**: i tre lettori di indirizzi saltano il pezzo
`s--…--` (`CLOUDINARY_SIGNATURE` in `apps/api/src/cloudinary/private-media.ts`),
così come `request-thumbnail.ts`. Gli indirizzi già salvati funzionano senza
toccare il database.

**Verifica**: prove nuove in `private-media.test.ts`,
`cloudinary-documents.test.ts` e `timeline-thread-photo.test.ts` con indirizzi
firmati come quelli veri; tutte le prove dell'API passano. Dopo il deploy:
Luca riapre la stessa chat e guarda foto e video.
