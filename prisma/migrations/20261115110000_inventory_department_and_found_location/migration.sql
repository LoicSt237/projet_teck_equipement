-- Campagne d'inventaire par service et localisation constatée lors d'un pointage.
ALTER TABLE "Inventory" ADD COLUMN "departmentId" UUID;
ALTER TABLE "InventoryItem" ADD COLUMN "foundLocation" TEXT;

ALTER TABLE "Inventory"
  ADD CONSTRAINT "Inventory_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Inventory_departmentId_idx" ON "Inventory"("departmentId");
