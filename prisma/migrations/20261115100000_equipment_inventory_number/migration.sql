-- Numéro d'inventaire : séquence PostgreSQL (unique, croissante, jamais réutilisée même après suppression).
-- Les équipements existants sont numérotés par ordre de création (puis par identifiant pour départager).
CREATE SEQUENCE "Equipment_inventorySeq_seq";

ALTER TABLE "Equipment" ADD COLUMN "inventorySeq" INTEGER;

UPDATE "Equipment" e
SET "inventorySeq" = n.rank
FROM (SELECT "id", ROW_NUMBER() OVER (ORDER BY "createdAt", "id")::int AS rank FROM "Equipment") n
WHERE e."id" = n."id";

-- Le prochain numéro suit le dernier attribué (séquence vide : premier appel = 1).
SELECT setval('"Equipment_inventorySeq_seq"', COALESCE((SELECT MAX("inventorySeq") FROM "Equipment"), 1), (SELECT COUNT(*) > 0 FROM "Equipment"));

ALTER TABLE "Equipment" ALTER COLUMN "inventorySeq" SET DEFAULT nextval('"Equipment_inventorySeq_seq"');
ALTER TABLE "Equipment" ALTER COLUMN "inventorySeq" SET NOT NULL;
ALTER SEQUENCE "Equipment_inventorySeq_seq" OWNED BY "Equipment"."inventorySeq";

CREATE UNIQUE INDEX "Equipment_inventorySeq_key" ON "Equipment"("inventorySeq");
