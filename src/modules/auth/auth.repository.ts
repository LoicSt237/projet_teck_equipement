import type { Db } from "../../db/client";

/** Persistance des jetons de rafraîchissement ; la table appartient à ce module. */
export function createAuthRepository(db: Db) {
  return {
    createRefreshToken: (data: { userId: string; tokenHash: string; expiresAt: Date }) =>
      db.refreshToken.create({ data }),

    findRefreshToken: (tokenHash: string) => db.refreshToken.findUnique({ where: { tokenHash } }),

    async revokeByHash(tokenHash: string) {
      await db.refreshToken.updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: new Date() } });
    },

    /** Révoque toutes les sessions de l'utilisateur sauf celle dont l'empreinte est donnée (celle qui change son mot de passe). */
    async revokeAllExcept(userId: string, keepTokenHash: string) {
      await db.refreshToken.updateMany({
        where: { userId, revokedAt: null, tokenHash: { not: keepTokenHash } },
        data: { revokedAt: new Date() },
      });
    },

    async revokeAllForUser(userId: string) {
      await db.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    },
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
