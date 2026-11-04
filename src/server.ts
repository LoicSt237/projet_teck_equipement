import { createApp } from "./app";
import { ConfigError, loadConfig } from "./config";
import { prisma } from "./db/client";
import { createStorage } from "./shared/storage/create-storage";

function main() {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }

  const { app } = createApp({
    config,
    db: prisma,
    storage: createStorage(config),
    checkDb: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
  });

  const server = app.listen(config.PORT, () => {
    console.info(`API démarrée sur le port ${config.PORT} (${config.NODE_ENV})`);
  });

  // Arrêt propre : cesse d'accepter des connexions, termine les requêtes en cours, ferme la base.
  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.info(`${signal} reçu, arrêt en cours…`);
    const force = setTimeout(() => {
      console.error("Arrêt forcé après délai dépassé");
      process.exit(1);
    }, 10_000);
    force.unref();
    server.close(async () => {
      await prisma.$disconnect();
      clearTimeout(force);
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main();
