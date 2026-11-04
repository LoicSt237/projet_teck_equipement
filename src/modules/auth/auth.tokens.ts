import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import type { AuthUser } from "../../shared/auth/middleware";
import { ROLES, type Role } from "../../shared/auth/permissions";

export interface TokenConfig {
  JWT_SECRET: string;
  ACCESS_TOKEN_TTL: string;
  REFRESH_TOKEN_TTL_DAYS: number;
}

const ALGORITHM = "HS256" as const;

/** Hachage SHA-256 d'un jeton opaque : seule l'empreinte est stockée, jamais le jeton lui-même. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function createTokenService(config: TokenConfig) {
  return {
    signAccessToken(user: { id: string; role: Role; email: string }): string {
      return jwt.sign({ role: user.role, email: user.email }, config.JWT_SECRET, {
        subject: user.id,
        expiresIn: config.ACCESS_TOKEN_TTL as jwt.SignOptions["expiresIn"],
        algorithm: ALGORITHM,
      });
    },

    /** Renvoie l'utilisateur du jeton, ou null s'il est invalide, falsifié ou expiré. */
    verifyAccessToken(token: string): AuthUser | null {
      try {
        const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: [ALGORITHM] });
        if (typeof payload === "string" || !payload.sub) return null;
        const role = payload.role as Role | undefined;
        if (!role || !ROLES.includes(role)) return null;
        return { id: payload.sub, role, email: typeof payload.email === "string" ? payload.email : undefined };
      } catch {
        return null;
      }
    },

    /** Jeton de rafraîchissement opaque (48 octets aléatoires) avec son empreinte et son expiration. */
    newRefreshToken() {
      const token = randomBytes(48).toString("base64url");
      const expiresAt = new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
      return { token, tokenHash: hashToken(token), expiresAt };
    },
  };
}

export type TokenService = ReturnType<typeof createTokenService>;
