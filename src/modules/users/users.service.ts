import { AppError } from "../../shared/errors";
import type { AuthUser } from "../../shared/auth/middleware";
import type { Role } from "../../shared/auth/permissions";
import { hashPassword } from "../../shared/passwords";
import type { ActiveAssignmentChecker, SessionRevoker } from "../../shared/ports";
import type { FileStorage } from "../../shared/storage/file-storage";
import type { DetectedImage } from "../../shared/storage/image-signature";
import type { AuditRecorder } from "../audit";
import type { OrganizationService } from "../organization";
import type { UserRecord, UsersRepository } from "./users.repository";
import type { ProfileUpdate, UserCreate, UserListQuery } from "./users.schemas";

export interface UsersDeps {
  repository: UsersRepository;
  audit: AuditRecorder;
  organization: Pick<OrganizationService, "assertPlacement">;
  activeAssignments: ActiveAssignmentChecker;
  sessions: SessionRevoker;
  storage: FileStorage;
  bcryptRounds: number;
}

export function createUsersService(deps: UsersDeps) {
  const { repository, audit, organization, activeAssignments, sessions, storage, bcryptRounds } = deps;

  const notFound = () => AppError.notFound("USER_NOT_FOUND", "Utilisateur introuvable");
  const emailTaken = () => AppError.conflict("EMAIL_ALREADY_USED", "Cet e-mail est déjà utilisé");
  const lastAdmin = () =>
    AppError.conflict("LAST_ADMIN_PROTECTED", "Impossible : il s'agit du dernier administrateur actif");

  /** Forme publique : jamais de hachage, et l'avatar est exposé par son URL. */
  const toPublic = ({ avatarKey, ...user }: UserRecord) => {
    // Ceinture et bretelles : `select` exclut déjà le hachage, mais un enregistrement complet ne doit jamais fuiter.
    const { passwordHash: _omitted, ...safe } = user as typeof user & { passwordHash?: string };
    return { ...safe, avatarUrl: avatarKey ? storage.url(avatarKey) : null };
  };

  const mustFind = async (id: string) => {
    const user = await repository.findById(id);
    if (!user) throw notFound();
    return user;
  };

  const isActiveAdmin = (u: { role: Role; isActive: boolean }) => u.role === "ADMIN" && u.isActive;

  const service = {
    toPublic,

    async list(q: UserListQuery) {
      const { items, total } = await repository.list(q);
      return { items: items.map(toPublic), total };
    },

    async get(id: string) {
      return toPublic(await mustFind(id));
    },

    /** Identifiants des utilisateurs rattachés à un département (périmètre d'une campagne d'inventaire par service). */
    idsOfDepartment: (departmentId: string) => repository.idsOfDepartment(departmentId),

    /** Noms d'affichage en lot (identifiant -> « Prénom Nom »), pour enrichir les listes des autres modules. */
    async displayNames(ids: string[]) {
      const rows = ids.length ? await repository.findNames([...new Set(ids)]) : [];
      return new Map(rows.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
    },

    /**
     * Utilisateurs actifs correspondant EXACTEMENT à un nom (« Prénom Nom » ou « Nom Prénom », sans tenir compte de
     * la casse ni des accents) ou à une adresse e-mail. Sert à l'affectation automatique de l'import.
     */
    async matchActiveByName(name: string) {
      const fold = (v: string) =>
        v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9@.]+/g, " ").trim();
      const wanted = fold(name);
      const tokens = wanted.split(" ").filter((t) => t.length >= 2);
      if (!wanted || tokens.length === 0) return [];
      const candidates = await repository.searchActiveByTokens(tokens);
      return candidates
        .filter((u) => {
          const first = fold(u.firstName);
          const last = fold(u.lastName);
          return wanted === fold(u.email) || wanted === `${first} ${last}` || wanted === `${last} ${first}`;
        })
        .map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}`.trim() }));
    },

    // ----- Création -----
    /** Création par un administrateur : rôle choisi, rattachement facultatif. */
    async create(input: UserCreate, actor: AuthUser) {
      const email = input.email.trim().toLowerCase();
      if (await repository.emailExists(email)) throw emailTaken();
      await organization.assertPlacement(input.departmentId, input.positionId);
      const passwordHash = await hashPassword(input.password, bcryptRounds);
      try {
        const created = await repository.create({
          email,
          passwordHash,
          role: input.role,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone ?? null,
          country: input.country ?? null,
          departmentId: input.departmentId ?? null,
          positionId: input.positionId ?? null,
        });
        await audit.record({
          action: "USER_CREATED",
          module: "users",
          entity: "User",
          entityId: created.id,
          actorId: actor.id,
          metadata: { role: created.role },
        });
        return toPublic(created);
      } catch (error) {
        if ((error as { code?: string }).code === "P2002") throw emailTaken();
        throw error;
      }
    },

    /** Inscription publique : le rôle est TOUJOURS `EMPLOYE`, quoi que fournisse l'appelant (spec authentication). */
    async registerEmployee(input: { email: string; password: string; firstName: string; lastName: string }) {
      const email = input.email.trim().toLowerCase();
      if (await repository.emailExists(email)) throw emailTaken();
      const passwordHash = await hashPassword(input.password, bcryptRounds);
      try {
        return toPublic(
          await repository.create({
            email,
            passwordHash,
            role: "EMPLOYE",
            isActive: true,
            firstName: input.firstName,
            lastName: input.lastName,
          }),
        );
      } catch (error) {
        if ((error as { code?: string }).code === "P2002") throw emailTaken();
        throw error;
      }
    },

    // ----- Accès par l'authentification (seul point qui expose le hachage) -----
    findCredentialsByEmail: (email: string) => repository.findWithCredentialsByEmail(email.trim().toLowerCase()),
    findCredentialsById: (id: string) => repository.findWithCredentialsById(id),
    /** Enregistre le hachage d'un nouveau mot de passe ; la vérification de l'ancien est faite par `auth`. */
    async setPassword(id: string, plain: string) {
      await repository.setPasswordHash(id, await hashPassword(plain, bcryptRounds));
    },

    // ----- Profil -----
    async updateProfile(id: string, input: ProfileUpdate, actor: AuthUser) {
      const current = await mustFind(id);
      const touchesPlacement = input.departmentId !== undefined || input.positionId !== undefined;
      if (touchesPlacement && actor.role !== "ADMIN") {
        throw AppError.forbidden("Seul un administrateur peut modifier le département et le poste");
      }
      const data: Record<string, unknown> = { ...input };
      if (touchesPlacement) {
        const departmentId = input.departmentId !== undefined ? input.departmentId : current.departmentId;
        // Changer de département sans préciser de poste détache l'ancien poste (il appartenait à l'autre département).
        const positionId =
          input.positionId !== undefined
            ? input.positionId
            : input.departmentId !== undefined && input.departmentId !== current.departmentId
              ? null
              : current.positionId;
        await organization.assertPlacement(departmentId, positionId);
        data.departmentId = departmentId;
        data.positionId = positionId;
      }
      const updated = await repository.update(id, data);
      await audit.record({
        action: "USER_UPDATED",
        module: "users",
        entity: "User",
        entityId: id,
        actorId: actor.id,
        metadata: { fields: Object.keys(input) },
      });
      return toPublic(updated);
    },

    // ----- Rôle et état (administrateurs) -----
    async changeRole(id: string, role: Role, actor: AuthUser) {
      const target = await mustFind(id);
      if (target.role === role) return toPublic(target);
      const demotesLastAdmin = isActiveAdmin(target) && role !== "ADMIN";
      const updated = demotesLastAdmin
        ? await repository.withAdminLock(async (section) => {
            if ((await section.countOtherActiveAdmins(id)) === 0) throw lastAdmin();
            return section.update(id, { role });
          })
        : await repository.update(id, { role });
      await audit.record({
        action: "USER_ROLE_CHANGED",
        module: "users",
        entity: "User",
        entityId: id,
        actorId: actor.id,
        metadata: { from: target.role, to: role },
      });
      return toPublic(updated);
    },

    async deactivate(id: string, actor: AuthUser) {
      const target = await mustFind(id);
      if (!target.isActive) return toPublic(target);
      const updated = isActiveAdmin(target)
        ? await repository.withAdminLock(async (section) => {
            if ((await section.countOtherActiveAdmins(id)) === 0) throw lastAdmin();
            return section.update(id, { isActive: false });
          })
        : await repository.update(id, { isActive: false });
      // Les sessions existantes ne doivent plus pouvoir se renouveler. Un compte désactivé est de toute façon
      // refusé au rafraîchissement : si cette révocation échoue, l'erreur remonte au lieu d'être masquée.
      await sessions.revokeAllForUser(id);
      await audit.record({
        action: "USER_DEACTIVATED",
        module: "users",
        entity: "User",
        entityId: id,
        actorId: actor.id,
      });
      return toPublic(updated);
    },

    async reactivate(id: string, actor: AuthUser) {
      const target = await mustFind(id);
      if (target.isActive) return toPublic(target);
      const updated = await repository.update(id, { isActive: true });
      await audit.record({
        action: "USER_REACTIVATED",
        module: "users",
        entity: "User",
        entityId: id,
        actorId: actor.id,
      });
      return toPublic(updated);
    },

    async remove(id: string, actor: AuthUser) {
      const target = await mustFind(id);
      const active = await activeAssignments.countActiveForAssignees("USER", [id]);
      if (active > 0) {
        throw AppError.conflict("USER_HAS_ACTIVE_ASSIGNMENTS", "Des équipements sont actuellement affectés à cet utilisateur", {
          activeAssignments: active,
        });
      }
      try {
        if (isActiveAdmin(target)) {
          await repository.withAdminLock(async (section) => {
            if ((await section.countOtherActiveAdmins(id)) === 0) throw lastAdmin();
            await section.remove(id);
          });
        } else {
          await repository.remove(id);
        }
      } catch (error) {
        // Clé étrangère : l'utilisateur apparaît encore dans l'historique (transferts).
        if ((error as { code?: string }).code === "P2003") {
          throw AppError.conflict(
            "USER_HAS_HISTORY",
            "Cet utilisateur figure dans l'historique des affectations : désactivez-le plutôt que de le supprimer",
          );
        }
        throw error;
      }
      if (target.avatarKey) await storage.delete(target.avatarKey).catch(() => undefined);
      await audit.record({ action: "USER_DELETED", module: "users", entity: "User", entityId: id, actorId: actor.id });
    },

    // ----- Avatar -----
    async setAvatar(id: string, image: DetectedImage & { buffer: Buffer }, actor: AuthUser) {
      const current = await mustFind(id);
      const key = await storage.save({
        folder: "avatars",
        buffer: image.buffer,
        contentType: image.contentType,
        extension: image.extension,
      });
      let updated;
      try {
        updated = await repository.update(id, { avatarKey: key });
      } catch (error) {
        await storage.delete(key).catch(() => undefined);
        throw error;
      }
      if (current.avatarKey) await storage.delete(current.avatarKey).catch(() => undefined);
      await audit.record({
        action: "USER_AVATAR_UPDATED",
        module: "users",
        entity: "User",
        entityId: id,
        actorId: actor.id,
      });
      return toPublic(updated);
    },
  };

  return service;
}

export type UsersService = ReturnType<typeof createUsersService>;
