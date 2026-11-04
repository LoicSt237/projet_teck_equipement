import { Router, type RequestHandler } from "express";
import { actorOf, authorize } from "../../shared/auth/middleware";
import { ok, paginated } from "../../shared/response";
import { validate } from "../../shared/validate";
import {
  addItemsSchema,
  checkItemSchema,
  idParams,
  inventoryCreateSchema,
  inventoryListQuery,
  itemParams,
  type InventoryListQuery,
} from "./inventories.schemas";
import type { InventoriesService } from "./inventories.service";

const idOf = (req: { params: Record<string, string | string[] | undefined> }) => String(req.params.id);

/** Création, ajout et pointage : ADMIN, RESPONSABLE, AUDITEUR. Clôture : ADMIN et RESPONSABLE. Lecture : ces trois rôles. */
export function createInventoriesRouter(service: InventoriesService, authenticate: RequestHandler) {
  const router = Router();

  router.get("/inventories", authenticate, authorize("inventory:read"), validate({ query: inventoryListQuery }), async (req, res) => {
    const q = req.query as unknown as InventoryListQuery;
    const { items, total } = await service.list(q);
    paginated(res, items, q.page, q.limit, total);
  });

  router.post("/inventories", authenticate, authorize("inventory:write"), validate({ body: inventoryCreateSchema }), async (req, res) => {
    ok(res, await service.create(req.body.title, actorOf(req)), 201);
  });

  router.get("/inventories/:id", authenticate, authorize("inventory:read"), validate({ params: idParams }), async (req, res) => {
    ok(res, await service.get(idOf(req)));
  });

  router.post(
    "/inventories/:id/items",
    authenticate,
    authorize("inventory:write"),
    validate({ params: idParams, body: addItemsSchema }),
    async (req, res) => {
      ok(res, await service.addItems(idOf(req), req.body.equipmentIds, actorOf(req)), 201);
    },
  );

  router.patch(
    "/inventories/:id/items/:itemId",
    authenticate,
    authorize("inventory:write"),
    validate({ params: itemParams, body: checkItemSchema }),
    async (req, res) => {
      ok(res, await service.checkItem(idOf(req), String(req.params.itemId), req.body));
    },
  );

  router.post("/inventories/:id/close", authenticate, authorize("inventory:close"), validate({ params: idParams }), async (req, res) => {
    ok(res, await service.close(idOf(req), actorOf(req)));
  });

  return router;
}
