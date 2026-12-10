import { AppError } from "../../shared/errors";
import { verifyAgainstDummy, verifyPassword } from "../../shared/passwords";
import type { SessionRevoker } from "../../shared/ports";
import type { AuditRecorder } from "../audit";
import type { UsersService } from "../users";
import { hashToken, type TokenService } from "./auth.tokens";
import type { AuthRepository } from "./auth.repository";
import type { ChangePasswordInput, LoginInput, RegisterInput } from "./auth.schemas";

export interface AuthDeps {
  repository: AuthRepository;
  tokens: TokenService;
  users: Pick<UsersService, "registerEmployee" | "findCredentialsByEmail" | "findCredentialsById" | "setPassword" | "get">;
  audit: AuditRecorder;
  bcryptRounds: number;
  accessTokenTtl: string;
}

export function createAuthService({ repository, tokens, users, audit, bcryptRounds, accessTokenTtl }: AuthDeps) {
  // Une seule et même erreur pour e-mail inconnu, mauvais mot de passe et compte désactivé.
  const invalidCredentials = () => AppError.unauthorized("INVALID_CREDENTIALS", "E-mail ou mot de passe incorrect");
  const invalidRefreshToken = () => AppError.unauthorized("INVALID_REFRESH_TOKEN", "Session expirée ou révoquée");

  async function issueSession(user: { id: string; role: Parameters<TokenService["signAccessToken"]>[0]["role"]; email: string }) {
    const refresh = tokens.newRefreshToken();
    await repository.createRefreshToken({ userId: user.id, tokenHash: refresh.tokenHash, expiresAt: refresh.expiresAt });
    return {
      accessToken: tokens.signAccessToken(user),
      refreshToken: refresh.token,
      expiresIn: accessTokenTtl,
    };
  }

  const service = {
    /** Inscription publique : le compte est toujours `EMPLOYE` (forcé par `users.registerEmployee`). */
    async register(input: RegisterInput) {
      const user = await users.registerEmployee(input);
      await audit.record({ action: "USER_REGISTERED", module: "auth", entity: "User", entityId: user.id, actorId: user.id });
      return user;
    },

    async login(input: LoginInput) {
      const credentials = await users.findCredentialsByEmail(input.email);
      let authenticated = false;
      if (!credentials) {
        // Même coût de calcul qu'un vrai compte, pour ne pas révéler l'existence de l'e-mail (D5).
        await verifyAgainstDummy(input.password, bcryptRounds);
      } else {
        const matches = await verifyPassword(input.password, credentials.passwordHash);
        authenticated = matches && credentials.isActive;
      }

      if (!credentials || !authenticated) {
        // Jamais de mot de passe dans le journal ; l'e-mail saisi suffit pour détecter une attaque.
        await audit.record({
          action: "LOGIN_FAILED",
          module: "auth",
          entity: "User",
          entityId: credentials?.id ?? null,
          metadata: { email: input.email },
        });
        throw invalidCredentials();
      }

      const session = await issueSession(credentials);
      await audit.record({ action: "LOGIN_SUCCEEDED", module: "auth", entity: "User", entityId: credentials.id, actorId: credentials.id });
      return { ...session, user: await users.get(credentials.id) };
    },

    /** Nouveau jeton d'accès sur présentation d'un jeton de rafraîchissement valide d'un compte actif. */
    async refresh(refreshToken: string) {
      const stored = await repository.findRefreshToken(hashToken(refreshToken));
      if (!stored || stored.revokedAt || stored.expiresAt.getTime() <= Date.now()) throw invalidRefreshToken();

      const user = await users.get(stored.userId).catch(() => null);
      if (!user || !user.isActive) throw invalidRefreshToken();

      // Le rôle est relu en base : un changement de rôle est effectif dès le prochain jeton d'accès.
      return { accessToken: tokens.signAccessToken(user), expiresIn: accessTokenTtl };
    },

    /** Révoque le jeton transmis ; idempotent (un jeton inconnu ou déjà révoqué ne produit pas d'erreur). */
    async logout(refreshToken: string) {
      await repository.revokeByHash(hashToken(refreshToken));
    },

    /** Vérifie le mot de passe actuel avant une opération sensible, sans rien révéler d'autre. */
    async verifyCurrentPassword(userId: string, password: string) {
      const credentials = await users.findCredentialsById(userId);
      if (!credentials) return { valid: await verifyAgainstDummy(password, bcryptRounds) };
      return { valid: await verifyPassword(password, credentials.passwordHash) };
    },

    /**
     * Change le mot de passe de l'utilisateur connecté : vérifie l'actuel, enregistre le nouveau (haché), puis révoque les
     * autres sessions (toutes si le jeton de la session en cours n'est pas fourni). Aucun mot de passe n'est journalisé.
     */
    async changePassword(userId: string, input: ChangePasswordInput) {
      const credentials = await users.findCredentialsById(userId);
      const valid = credentials?.isActive ? await verifyPassword(input.currentPassword, credentials.passwordHash) : await verifyAgainstDummy(input.currentPassword, bcryptRounds);
      if (!credentials || !valid) {
        await audit.record({ action: "PASSWORD_CHANGE_FAILED", module: "auth", entity: "User", entityId: userId, actorId: userId });
        throw AppError.unauthorized("INVALID_CURRENT_PASSWORD", "Le mot de passe actuel est incorrect");
      }
      await users.setPassword(userId, input.newPassword);
      if (input.refreshToken) await repository.revokeAllExcept(userId, hashToken(input.refreshToken));
      else await repository.revokeAllForUser(userId);
      await audit.record({ action: "PASSWORD_CHANGED", module: "auth", entity: "User", entityId: userId, actorId: userId });
      return { changed: true };
    },

    /** Contrat `SessionRevoker` consommé par `users` (inversion de dépendance, D3). */
    sessionRevoker: { revokeAllForUser: (userId: string) => repository.revokeAllForUser(userId) } satisfies SessionRevoker,
  };

  return service;
}

export type AuthService = ReturnType<typeof createAuthService>;
