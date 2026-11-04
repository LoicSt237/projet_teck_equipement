import { Router, type RequestHandler } from "express";
import { actorOf, authorize } from "../../shared/auth/middleware";
import { ok, paginated } from "../../shared/response";
import { validate } from "../../shared/validate";
import type { OrganizationService } from "./organization.service";
import {
  departmentCreateSchema,
  departmentListQuery,
  departmentUpdateSchema,
  idParams,
  positionCreateSchema,
  positionListQuery,
  positionUpdateSchema,
  type DepartmentListQuery,
  type PositionListQuery,
} from "./organization.schemas";

/** Présentation : routes, validation et garde de rôle (D1). Les règles métier restent dans le service. */
export function createOrganizationRouter(service: OrganizationService, authenticate: RequestHandler) {
  const router = Router();

  const read = authorize("organization:read");
  const write = authorize("organization:write");
  const idOf = (req: { params: Record<string, string | string[] | undefined> }) => String(req.params.id);

  // --- Départements ---
  router.get("/departments", authenticate, read, validate({ query: departmentListQuery }), async (req, res) => {
    const q = req.query as unknown as DepartmentListQuery;
    const { items, total } = await service.listDepartments(q);
    paginated(res, items, q.page, q.limit, total);
  });
  router.get("/departments/:id", authenticate, read, validate({ params: idParams }), async (req, res) => {
    ok(res, await service.getDepartment(idOf(req)));
  });
  router.post("/departments", authenticate, write, validate({ body: departmentCreateSchema }), async (req, res) => {
    ok(res, await service.createDepartment(req.body, actorOf(req).id), 201);
  });
  router.patch(
    "/departments/:id",
    authenticate,
    write,
    validate({ params: idParams, body: departmentUpdateSchema }),
    async (req, res) => {
      ok(res, await service.updateDepartment(idOf(req), req.body, actorOf(req).id));
    },
  );
  router.delete("/departments/:id", authenticate, write, validate({ params: idParams }), async (req, res) => {
    await service.deleteDepartment(idOf(req), actorOf(req).id);
    ok(res, { deleted: true });
  });

  // --- Postes ---
  router.get("/positions", authenticate, read, validate({ query: positionListQuery }), async (req, res) => {
    const q = req.query as unknown as PositionListQuery;
    const { items, total } = await service.listPositions(q);
    paginated(res, items, q.page, q.limit, total);
  });
  router.get("/positions/:id", authenticate, read, validate({ params: idParams }), async (req, res) => {
    ok(res, await service.getPosition(idOf(req)));
  });
  router.post("/positions", authenticate, write, validate({ body: positionCreateSchema }), async (req, res) => {
    ok(res, await service.createPosition(req.body, actorOf(req).id), 201);
  });
  router.patch(
    "/positions/:id",
    authenticate,
    write,
    validate({ params: idParams, body: positionUpdateSchema }),
    async (req, res) => {
      ok(res, await service.updatePosition(idOf(req), req.body, actorOf(req).id));
    },
  );
  router.delete("/positions/:id", authenticate, write, validate({ params: idParams }), async (req, res) => {
    await service.deletePosition(idOf(req), actorOf(req).id);
    ok(res, { deleted: true });
  });

  return router;
}
