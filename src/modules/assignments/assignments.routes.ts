import { Router, type RequestHandler } from "express";
import { actorOf, authorize } from "../../shared/auth/middleware";
import { ok, paginated } from "../../shared/response";
import { validate } from "../../shared/validate";
import {
  assignmentCreateSchema,
  assignmentListQuery,
  bulkAssignmentSchema,
  idParams,
  returnSchema,
  transferSchema,
  type AssignmentListQuery,
} from "./assignments.schemas";
import type { AssignmentsService } from "./assignments.service";

const idOf = (req: { params: Record<string, string | string[] | undefined> }) => String(req.params.id);

export function createAssignmentsRouter(service: AssignmentsService, authenticate: RequestHandler) {
  const router = Router();

  router.get("/assignments", authenticate, authorize("assignment:read"), validate({ query: assignmentListQuery }), async (req, res) => {
    const q = req.query as unknown as AssignmentListQuery;
    const { items, total } = await service.list(q);
    paginated(res, items, q.page, q.limit, total);
  });

  // Routes statiques avant « /assignments/:id ».
  router.get("/assignments/active-summary", authenticate, authorize("assignment:read"), async (_req, res) => {
    ok(res, await service.activeSummary());
  });

  router.post("/assignments/bulk", authenticate, authorize("assignment:write"), validate({ body: bulkAssignmentSchema }), async (req, res) => {
    ok(res, await service.createBulk(req.body, actorOf(req)), 201);
  });

  router.post("/assignments", authenticate, authorize("assignment:write"), validate({ body: assignmentCreateSchema }), async (req, res) => {
    ok(res, await service.create(req.body, actorOf(req)), 201);
  });

  router.get("/assignments/:id", authenticate, authorize("assignment:read"), validate({ params: idParams }), async (req, res) => {
    ok(res, await service.get(idOf(req)));
  });

  router.post(
    "/assignments/:id/transfer",
    authenticate,
    authorize("assignment:write"),
    validate({ params: idParams, body: transferSchema }),
    async (req, res) => {
      ok(res, await service.transfer(idOf(req), req.body, actorOf(req)));
    },
  );

  router.post(
    "/assignments/:id/return",
    authenticate,
    authorize("assignment:write"),
    validate({ params: idParams, body: returnSchema }),
    async (req, res) => {
      ok(res, await service.returnEquipment(idOf(req), req.body, actorOf(req)));
    },
  );

  return router;
}
