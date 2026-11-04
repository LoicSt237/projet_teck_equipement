import { Router, type RequestHandler } from "express";
import { actorOf, authenticatedOnly, authorize, ownerOrAdmin, ownerOrAllowed } from "../../shared/auth/middleware";
import { ok, paginated } from "../../shared/response";
import { imageUpload } from "../../shared/storage/image-upload";
import { validate } from "../../shared/validate";
import {
  idParams,
  profileUpdateSchema,
  roleUpdateSchema,
  userCreateSchema,
  userListQuery,
  type UserListQuery,
} from "./users.schemas";
import type { UsersService } from "./users.service";

/** Présentation : routes, validation et garde de rôle. Les règles métier restent dans le service. */
export function createUsersRouter(service: UsersService, authenticate: RequestHandler) {
  const router = Router();

  const idOf = (req: { params: Record<string, string | string[] | undefined> }) => String(req.params.id);
  const owner = (req: { params: Record<string, string | string[] | undefined> }) => idOf(req);

  router.get("/users", authenticate, authorize("users:read"), validate({ query: userListQuery }), async (req, res) => {
    const q = req.query as unknown as UserListQuery;
    const { items, total } = await service.list(q);
    paginated(res, items, q.page, q.limit, total);
  });

  router.post(
    "/users",
    authenticate,
    authorize("users:write"),
    validate({ body: userCreateSchema }),
    async (req, res) => {
      ok(res, await service.create(req.body, actorOf(req)), 201);
    },
  );

  // Déclarée avant « /users/:id » pour que « me » ne soit pas lu comme un identifiant.
  router.get("/users/me", authenticate, authenticatedOnly(), async (req, res) => {
    ok(res, await service.get(actorOf(req).id));
  });

  router.get(
    "/users/:id",
    authenticate,
    ownerOrAllowed("users:read", owner),
    validate({ params: idParams }),
    async (req, res) => {
      ok(res, await service.get(idOf(req)));
    },
  );

  router.patch(
    "/users/:id",
    authenticate,
    ownerOrAdmin(owner),
    validate({ params: idParams, body: profileUpdateSchema }),
    async (req, res) => {
      ok(res, await service.updateProfile(idOf(req), req.body, actorOf(req)));
    },
  );

  router.put(
    "/users/:id/avatar",
    authenticate,
    ownerOrAdmin(owner),
    validate({ params: idParams }),
    imageUpload("file"),
    async (req, res) => {
      // `req.image` est renseigné par imageUpload : signature binaire vérifiée, taille bornée.
      ok(res, await service.setAvatar(idOf(req), req.image!, actorOf(req)));
    },
  );

  router.patch(
    "/users/:id/role",
    authenticate,
    authorize("users:write"),
    validate({ params: idParams, body: roleUpdateSchema }),
    async (req, res) => {
      ok(res, await service.changeRole(idOf(req), req.body.role, actorOf(req)));
    },
  );

  router.post(
    "/users/:id/deactivate",
    authenticate,
    authorize("users:write"),
    validate({ params: idParams }),
    async (req, res) => {
      ok(res, await service.deactivate(idOf(req), actorOf(req)));
    },
  );

  router.post(
    "/users/:id/reactivate",
    authenticate,
    authorize("users:write"),
    validate({ params: idParams }),
    async (req, res) => {
      ok(res, await service.reactivate(idOf(req), actorOf(req)));
    },
  );

  router.delete(
    "/users/:id",
    authenticate,
    authorize("users:write"),
    validate({ params: idParams }),
    async (req, res) => {
      await service.remove(idOf(req), actorOf(req));
      ok(res, { deleted: true });
    },
  );

  return router;
}
