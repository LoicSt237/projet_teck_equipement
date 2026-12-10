import { Router, type RequestHandler } from "express";
import { actorOf, authorize } from "../../shared/auth/middleware";
import { ok, paginated } from "../../shared/response";
import { imageUpload } from "../../shared/storage/image-upload";
import { validate } from "../../shared/validate";
import {
  batchStatusSchema,
  categoryCreateSchema,
  categoryListQuery,
  categoryUpdateSchema,
  equipmentCreateSchema,
  equipmentListQuery,
  equipmentUpdateSchema,
  idParams,
  lookupSchema,
  supplierCreateSchema,
  supplierListQuery,
  supplierUpdateSchema,
  type CategoryListQuery,
  type EquipmentListQuery,
  type SupplierListQuery,
} from "./equipment.schemas";
import type { EquipmentService } from "./equipment.service";

type Params = { params: Record<string, string | string[] | undefined> };
const idOf = (req: Params) => String(req.params.id);

/** Routes du catalogue : équipements, catégories, fournisseurs. Garde de rôle sur chaque route. */
export function createEquipmentRouter(service: EquipmentService, authenticate: RequestHandler) {
  const router = Router();

  // ------------------------------------------------------------------ Équipements
  router.get("/equipments", authenticate, authorize("equipment:read"), validate({ query: equipmentListQuery }), async (req, res) => {
    const q = req.query as unknown as EquipmentListQuery;
    const { items, total } = await service.list(q);
    paginated(res, items, q.page, q.limit, total);
  });

  router.post("/equipments", authenticate, authorize("equipment:write"), validate({ body: equipmentCreateSchema }), async (req, res) => {
    ok(res, await service.create(req.body, actorOf(req)), 201);
  });

  // Routes statiques déclarées avant « /equipments/:id ».
  router.post("/equipments/lookup", authenticate, authorize("equipment:read"), validate({ body: lookupSchema }), async (req, res) => {
    ok(res, await service.lookup(req.body.ids));
  });

  router.get("/equipments/by-inventory-number/:number", authenticate, authorize("equipment:read"), async (req, res) => {
    ok(res, await service.getByInventoryNumber(String(req.params.number)));
  });

  router.patch("/equipments/status", authenticate, authorize("equipment:write"), validate({ body: batchStatusSchema }), async (req, res) => {
    ok(res, await service.batchStatus(req.body.ids, req.body.status, actorOf(req)));
  });

  router.get("/equipments/:id", authenticate, authorize("equipment:read"), validate({ params: idParams }), async (req, res) => {
    ok(res, await service.get(idOf(req)));
  });

  router.patch(
    "/equipments/:id",
    authenticate,
    authorize("equipment:write"),
    validate({ params: idParams, body: equipmentUpdateSchema }),
    async (req, res) => {
      ok(res, await service.update(idOf(req), req.body, actorOf(req)));
    },
  );

  router.put(
    "/equipments/:id/image",
    authenticate,
    authorize("equipment:write"),
    validate({ params: idParams }),
    imageUpload("file"),
    async (req, res) => {
      // `req.image` : signature binaire vérifiée et taille bornée par imageUpload.
      ok(res, await service.setImage(idOf(req), req.image!, actorOf(req)));
    },
  );

  router.delete("/equipments/:id", authenticate, authorize("equipment:write"), validate({ params: idParams }), async (req, res) => {
    await service.remove(idOf(req), actorOf(req));
    ok(res, { deleted: true });
  });

  // ------------------------------------------------------------------ Catégories
  router.get("/categories", authenticate, authorize("category:read"), validate({ query: categoryListQuery }), async (req, res) => {
    const q = req.query as unknown as CategoryListQuery;
    const { items, total } = await service.listCategories(q);
    paginated(res, items, q.page, q.limit, total);
  });
  router.get("/categories/:id", authenticate, authorize("category:read"), validate({ params: idParams }), async (req, res) => {
    ok(res, await service.getCategory(idOf(req)));
  });
  router.post("/categories", authenticate, authorize("category:write"), validate({ body: categoryCreateSchema }), async (req, res) => {
    ok(res, await service.createCategory(req.body, actorOf(req)), 201);
  });
  router.patch(
    "/categories/:id",
    authenticate,
    authorize("category:write"),
    validate({ params: idParams, body: categoryUpdateSchema }),
    async (req, res) => {
      ok(res, await service.updateCategory(idOf(req), req.body, actorOf(req)));
    },
  );
  router.delete("/categories/:id", authenticate, authorize("category:write"), validate({ params: idParams }), async (req, res) => {
    await service.deleteCategory(idOf(req), actorOf(req));
    ok(res, { deleted: true });
  });

  // ------------------------------------------------------------------ Fournisseurs
  router.get("/suppliers", authenticate, authorize("supplier:read"), validate({ query: supplierListQuery }), async (req, res) => {
    const q = req.query as unknown as SupplierListQuery;
    const { items, total } = await service.listSuppliers(q);
    paginated(res, items, q.page, q.limit, total);
  });
  router.get("/suppliers/:id", authenticate, authorize("supplier:read"), validate({ params: idParams }), async (req, res) => {
    ok(res, await service.getSupplier(idOf(req)));
  });
  router.post("/suppliers", authenticate, authorize("supplier:write"), validate({ body: supplierCreateSchema }), async (req, res) => {
    ok(res, await service.createSupplier(req.body, actorOf(req)), 201);
  });
  router.patch(
    "/suppliers/:id",
    authenticate,
    authorize("supplier:write"),
    validate({ params: idParams, body: supplierUpdateSchema }),
    async (req, res) => {
      ok(res, await service.updateSupplier(idOf(req), req.body, actorOf(req)));
    },
  );
  router.delete("/suppliers/:id", authenticate, authorize("supplier:write"), validate({ params: idParams }), async (req, res) => {
    await service.deleteSupplier(idOf(req), actorOf(req));
    ok(res, { deleted: true });
  });

  return router;
}
