-- D7 : un équipement a au plus une affectation ACTIVE, garanti en base (y compris sous concurrence).
-- Prisma ne sait pas exprimer un index unique partiel : il est créé ici en SQL.
CREATE UNIQUE INDEX "Assignment_equipmentId_active_key"
  ON "Assignment" ("equipmentId")
  WHERE "status" = 'ACTIVE';
