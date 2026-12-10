/**
 * Lance l'API sur la base de TEST (jamais celle de développement) pour les tests Playwright contre l'API réelle.
 * Le client Prisma lit DATABASE_URL : on la remplace avant de charger le serveur.
 */
const url = process.env.TEST_DATABASE_URL;
if (!url || !/_test(\?|$)/.test(url)) {
  console.error("TEST_DATABASE_URL doit désigner une base dont le nom se termine par _test.");
  process.exit(1);
}
process.env.DATABASE_URL = url;
void import("../src/server.js");
