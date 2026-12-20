-- La specializzazione "infissi" sotto Falegname è diventata il mestiere
-- "Infissi e serramenti" (docs/changelog/2026-12-15-mestiere-infissi.md).
-- Chi l'aveva salvata riceve il mestiere nuovo se ha un posto libero (al
-- massimo 3 mestieri), poi la specializzazione vecchia si toglie a tutti
-- (scelta 3 della versione profonda, Luca 15/12 e 20/12/2026,
-- docs/changelog/2026-12-20-specializzazioni-spostate.md). Oggi nel database ci
-- sono solo account di prova.
INSERT INTO "_ProfessionalExtraCategories" ("A", "B")
SELECT c."id", p."id"
FROM "professional_profiles" p
JOIN "categories" c ON c."slug" = 'infissi'
WHERE 'infissi' = ANY(p."subTags")
  AND p."categoryId" <> c."id"
  AND NOT EXISTS (SELECT 1 FROM "_ProfessionalExtraCategories" e WHERE e."B" = p."id" AND e."A" = c."id")
  AND (SELECT COUNT(*) FROM "_ProfessionalExtraCategories" e WHERE e."B" = p."id") < 2;

UPDATE "professional_profiles" SET "subTags" = array_remove("subTags", 'infissi') WHERE 'infissi' = ANY("subTags");
