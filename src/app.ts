import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { Config } from "./config";
import type { Db } from "./db/client";
import { authenticate } from "./shared/auth/middleware";
import { consoleLogger, createErrorHandler, notFoundHandler, type Logger } from "./shared/errors";
import { publicRoute } from "./shared/auth/middleware";
import { createLimiters, type Limiters } from "./shared/rate-limit";
import type { FileStorage } from "./shared/storage/file-storage";
import { createAssignmentChecker, createAssignmentsModule } from "./modules/assignments";
import { createAuditQueryModule, createAuditRepository, createAuditService } from "./modules/audit";
import { createAuthModule, createTokenService } from "./modules/auth";
import { createDashboardModule } from "./modules/dashboard";
import { createEquipmentModule } from "./modules/equipment";
import { createImportExportModule } from "./modules/import-export";
import { createInventoriesModule } from "./modules/inventories";
import { createOrganizationModule } from "./modules/organization";
import { createPurgeModule } from "./modules/purge";
import { createPublicSheetModule } from "./modules/public-sheet";
import { createUsersModule } from "./modules/users";

export interface AppDeps {
  config: Config;
  db: Db;
  storage: FileStorage;
  /** Doit rejeter si la base est injoignable. */
  checkDb: () => Promise<void>;
  logger?: Logger;
}

export interface BuiltApp {
  app: Express;
  limiters: Limiters;
}

/**
 * Composition Express. C'est ici que les modules sont assemblés et que les interfaces inversées (D3) sont
 * branchées : `assignments` implémente `ActiveAssignmentChecker`, `auth` implémente `SessionRevoker`.
 */
export function createApp({ config, db, storage, checkDb, logger = consoleLogger }: AppDeps): BuiltApp {
  const app = express();
  const limiters = createLimiters(config);

  // Derrière le proxy de l'hébergeur : IP réelle du client pour la limitation de débit.
  app.set("trust proxy", config.TRUST_PROXY);
  app.disable("x-powered-by");

  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(
    cors({
      origin: config.CORS_ORIGIN ? config.CORS_ORIGIN.split(",").map((o) => o.trim()) : false,
      credentials: true,
      // Sans cela, le navigateur masque ces en-têtes au frontend (téléchargement d'un export : nom du fichier et nombre de lignes).
      exposedHeaders: ["Content-Disposition", "X-Total-Count"],
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  // Sonde de santé : avant le limiteur global pour que la sonde de l'hébergeur ne soit jamais bloquée.
  app.get("/health", publicRoute(), async (_req, res) => {
    try {
      await checkDb();
      res.status(200).json({ success: true, data: { status: "ok" } });
    } catch (error) {
      logger.error("Sonde de santé : base injoignable", error);
      res.status(503).json({ success: false, error: { code: "SERVICE_UNAVAILABLE", message: "Base de données injoignable" } });
    }
  });

  app.use(limiters.global);

  // Fichiers téléversés en mode disque local (le mode S3 les sert depuis son propre domaine).
  if (config.STORAGE_DRIVER === "local") app.use("/uploads", express.static(config.UPLOAD_DIR, { index: false }));

  // --- Composition des modules ---------------------------------------------------------------------------
  const tokens = createTokenService(config);
  const authenticateRequests = authenticate(tokens.verifyAccessToken);

  const audit = createAuditService(createAuditRepository(db), logger);
  // Construit en premier : users, organization et equipment en dépendent (le service d'affectation, lui, vient après).
  const activeAssignments = createAssignmentChecker(db);

  const organization = createOrganizationModule({
    db,
    audit,
    activeAssignments,
    authenticate: authenticateRequests,
  });

  const users = createUsersModule({
    db,
    audit,
    organization: organization.service,
    activeAssignments,
    // `auth` est construit après `users` (il en dépend) : liaison tardive pour éviter le cycle.
    sessions: { revokeAllForUser: (userId) => auth.sessions.revokeAllForUser(userId) },
    storage,
    bcryptRounds: config.BCRYPT_ROUNDS,
    authenticate: authenticateRequests,
  });

  const auth = createAuthModule({
    db,
    audit,
    users: users.service,
    tokens,
    accessTokenTtl: config.ACCESS_TOKEN_TTL,
    bcryptRounds: config.BCRYPT_ROUNDS,
    authLimiter: limiters.auth,
    authenticate: authenticateRequests,
  });

  const equipment = createEquipmentModule({
    db,
    audit,
    activeAssignments,
    storage,
    authenticate: authenticateRequests,
  });

  const assignments = createAssignmentsModule({
    db,
    audit,
    equipment: equipment.service,
    users: users.service,
    organization: organization.service,
    authenticate: authenticateRequests,
  });

  const importExport = createImportExportModule({
    db,
    audit,
    equipment: equipment.service,
    users: users.service,
    assignments: assignments.service,
    authenticate: authenticateRequests,
  });

  const inventories = createInventoriesModule({
    db,
    audit,
    equipment: equipment.service,
    users: users.service,
    organization: organization.service,
    assignments: assignments.service,
    authenticate: authenticateRequests,
  });

  const dashboard = createDashboardModule({ db, authenticate: authenticateRequests, ghostCount: () => inventories.service.ghostCount() });

  // Consultation seule du journal ; les noms des auteurs viennent de `users` par un résolveur injecté.
  const auditLogs = createAuditQueryModule({
    db,
    authenticate: authenticateRequests,
    resolveActorNames: (ids) => users.service.displayNames(ids),
  });

  const publicSheet = createPublicSheetModule({
    equipment: equipment.service,
    assignments: assignments.service,
    storage,
    publicLimiter: limiters.publicSheet,
  });

  const purge = createPurgeModule({ db, audit, authenticate: authenticateRequests, limiter: limiters.auth });

  app.use(auth.router);
  app.use(purge.router);
  app.use(users.router);
  app.use(organization.router);
  app.use(importExport.router);
  app.use(equipment.router);
  app.use(assignments.router);
  app.use(inventories.router);
  app.use(dashboard.router);
  app.use(auditLogs.router);
  app.use(publicSheet.router);

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return { app, limiters };
}
