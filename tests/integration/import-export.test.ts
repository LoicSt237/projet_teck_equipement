import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildTestApp, createUserWithToken, type TestApp } from "./app-helpers";
import { resetDb } from "./helpers";

const HEADER = "IDENTIFIANT;CATEGORIE;MARQUE;MODELE;QUANTITE;NUMERO DE SERIE;DATE D'ACQUISITION;ETAT;MONTANT;MIS A LA DISPOSITION DE";
const csv = (...lines: string[]) => Buffer.from(["INVENTAIRE DU SITE", "", HEADER, ...lines].join("\n"), "utf8");

describe("import / export d'équipements sur une vraie base", () => {
  let t: TestApp;
  let manager: { token: string };
  let employee: { token: string };

  beforeAll(() => {
    t = buildTestApp();
  });
  afterAll(async () => {
    await t.db.$disconnect();
  });
  beforeEach(async () => {
    await resetDb(t.db);
    manager = await createUserWithToken(t, "RESPONSABLE");
    employee = await createUserWithToken(t, "EMPLOYE", "simple");
  });

  const importFile = (buffer: Buffer, filename = "inventaire.csv", token = manager.token) =>
    t.api.post("/equipments/import").set(bearer(token)).attach("file", buffer, filename);

  const namedUser = (firstName: string, lastName: string, email: string, isActive = true) =>
    t.db.user.create({ data: { email, passwordHash: "x", firstName, lastName, isActive } });

  describe("aperçu", () => {
    it("décrit ce qui serait créé sans rien enregistrer", async () => {
      const res = await t.api
        .post("/equipments/import/preview")
        .set(bearer(manager.token))
        .attach("file", csv("a;PORTABLE;Dell;Latitude;3;;;FONCTIONNEL;650.000 F;", "b;ECRAN;LG;;1;SN-APERCU-1;;;;"), "inventaire.csv");
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ headerRow: 3, willCreate: 4, rowCount: 2, errors: [] });
      expect(res.body.data.mapping.category).toBe("CATEGORIE");
      expect(res.body.data.sample).toHaveLength(4);
      expect(await t.db.equipment.count()).toBe(0);
      expect(await t.db.category.count()).toBe(0);
    });

    it("signale les erreurs ligne par ligne", async () => {
      const res = await t.api
        .post("/equipments/import/preview")
        .set(bearer(manager.token))
        .attach("file", csv("a;PORTABLE;Dell;;1;;demain;;;"), "inventaire.csv");
      expect(res.status).toBe(200);
      expect(res.body.data.errors).toEqual([{ row: 4, message: "Date d'achat invalide" }]);
    });
  });

  describe("import tout ou rien", () => {
    it("crée les équipements, les catégories, applique le prix unitaire et génère N équipements pour une quantité N", async () => {
      const res = await importFile(csv("a;PORTABLE;Dell;Latitude;10;;15/03/2026;NON-FONCTIONNEL;19.500 F;"));
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ created: 10, assigned: 0, headerRow: 3, unassigned: [] });
      const items = await t.db.equipment.findMany();
      expect(items).toHaveLength(10);
      expect(new Set(items.map((e) => e.serialNumber)).size).toBe(10);
      expect(items.every((e) => e.status === "A_COMPLETER" && e.condition === "NON_FONCTIONNEL")).toBe(true);
      expect(items.every((e) => Number(e.purchasePrice) === 19500)).toBe(true);
      expect(await t.db.category.count({ where: { name: "PORTABLE" } })).toBe(1);
    });

    it("une seule ligne invalide : aucun équipement ni catégorie n'est créé", async () => {
      const res = await importFile(csv("a;PORTABLE;Dell;;1;SN-OK-1;;;;", "b;ECRAN;LG;;1;SN-OK-2;pas une date;;;"));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("IMPORT_REJECTED");
      expect(res.body.error.details.errors).toEqual([{ row: 5, message: "Date d'achat invalide" }]);
      expect(await t.db.equipment.count()).toBe(0);
      expect(await t.db.category.count()).toBe(0);
    });

    it("un numéro de série déjà présent en base refuse l'import entier", async () => {
      await importFile(csv("a;PORTABLE;Dell;;1;SN-DEJA-LA;;;;"));
      const res = await importFile(csv("b;ECRAN;LG;;1;SN-NEUF;;;;", "c;ECRAN;LG;;1;SN-DEJA-LA;;;;"));
      expect(res.status).toBe(400);
      expect(res.body.error.details.errors[0]).toMatchObject({ row: 5 });
      expect(await t.db.equipment.count({ where: { serialNumber: "SN-NEUF" } })).toBe(0);
    });

    it("un doublon de numéro de série dans le fichier refuse l'import", async () => {
      const res = await importFile(csv("a;PORTABLE;Dell;;1;SN-DOUBLE;;;;", "b;PORTABLE;Dell;;1;SN-DOUBLE;;;;"));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("IMPORT_REJECTED");
      expect(await t.db.equipment.count()).toBe(0);
    });

    it("fichier vide de données → IMPORT_EMPTY", async () => {
      const res = await importFile(csv(";;;;;;;;;"));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("IMPORT_EMPTY");
    });
  });

  describe("affectation automatique du bénéficiaire", () => {
    it("bénéficiaire reconnu : l'équipement est créé puis affecté à l'utilisateur", async () => {
      const awa = await namedUser("Awa", "Diallo", "awa@example.test");
      const res = await importFile(csv("a;PORTABLE;Dell;;1;SN-AFF-1;;;;Awa Diallo"));
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ created: 1, assigned: 1, unassigned: [] });
      const equipment = await t.db.equipment.findUniqueOrThrow({ where: { serialNumber: "SN-AFF-1" } });
      expect(equipment.status).toBe("ASSIGNED");
      const assignment = await t.db.assignment.findFirstOrThrow({ where: { equipmentId: equipment.id } });
      expect(assignment).toMatchObject({ assigneeType: "USER", assigneeId: awa.id, status: "ACTIVE" });
    });

    it("reconnaît « Nom Prénom », sans tenir compte de la casse ni des accents", async () => {
      await namedUser("Zoé", "Müller", "zoe@example.test");
      const res = await importFile(csv("a;PORTABLE;Dell;;1;SN-AFF-2;;;;MULLER zoe"));
      expect(res.body.data.assigned).toBe(1);
    });

    it("bénéficiaire ambigu : équipement créé sans affectation, le rapport mentionne l'ambiguïté", async () => {
      await namedUser("Moussa", "Traore", "moussa.a@example.test");
      await namedUser("Moussa", "Traore", "moussa.b@example.test");
      const res = await importFile(csv("a;PORTABLE;Dell;;1;SN-AMBIGU;;;;Moussa Traore"));
      expect(res.status).toBe(201);
      expect(res.body.data.created).toBe(1);
      expect(res.body.data.assigned).toBe(0);
      expect(res.body.data.unassigned).toEqual([
        expect.objectContaining({ row: 4, assigneeName: "Moussa Traore", reason: expect.stringContaining("ambigu"), equipmentCount: 1 }),
      ]);
      const equipment = await t.db.equipment.findUniqueOrThrow({ where: { serialNumber: "SN-AMBIGU" } });
      expect(equipment.status).toBe("AVAILABLE");
      expect(await t.db.assignment.count()).toBe(0);
    });

    it("bénéficiaire inconnu ou désactivé : équipement créé sans affectation, avec la raison", async () => {
      await namedUser("Paul", "Parti", "paul@example.test", false);
      const res = await importFile(csv("a;PORTABLE;Dell;;1;SN-INCONNU;;;;Zoé Inconnue", "b;PORTABLE;Dell;;1;SN-PARTI;;;;Paul Parti"));
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ created: 2, assigned: 0 });
      expect(res.body.data.unassigned.map((u: { assigneeName: string }) => u.assigneeName).sort()).toEqual(["Paul Parti", "Zoé Inconnue"]);
      expect(await t.db.assignment.count()).toBe(0);
    });

    it("une quantité N avec un bénéficiaire reconnu affecte les N équipements", async () => {
      await namedUser("Awa", "Diallo", "awa@example.test");
      const res = await importFile(csv("a;CHAISE;;;3;;;;;Awa Diallo"));
      expect(res.body.data).toMatchObject({ created: 3, assigned: 3 });
      expect(await t.db.assignment.count({ where: { status: "ACTIVE" } })).toBe(3);
    });

    it("consigne l'import dans l'audit", async () => {
      await importFile(csv("a;PORTABLE;Dell;;1;SN-AUDIT;;;;"));
      const logs = await t.db.auditLog.findMany({ where: { action: "EQUIPMENT_IMPORTED" } });
      expect(logs).toHaveLength(1);
      expect(logs[0]!.module).toBe("import-export");
    });
  });

  describe("droits et formats", () => {
    it("un EMPLOYE ne peut pas importer (403)", async () => {
      const res = await importFile(csv("a;PORTABLE;Dell;;1;SN-X;;;;"), "inventaire.csv", employee.token);
      expect(res.status).toBe(403);
    });

    it("un PDF est refusé, même renommé en .csv", async () => {
      const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
      const asPdf = await importFile(pdf, "inventaire.pdf");
      const renamed = await importFile(pdf, "inventaire.csv");
      expect(asPdf.status).toBe(400);
      expect(asPdf.body.error.code).toBe("INVALID_FILE_FORMAT");
      expect(renamed.status).toBe(400);
      expect(renamed.body.error.code).toBe("INVALID_FILE_FORMAT");
    });

    it("un faux .xlsx (texte) est refusé", async () => {
      const res = await importFile(Buffer.from("a;b;c"), "faux.xlsx");
      expect(res.body.error.code).toBe("INVALID_FILE_FORMAT");
    });

    it("un fichier trop volumineux est refusé (413)", async () => {
      const big = Buffer.alloc(5 * 1024 * 1024 + 10, "a");
      const res = await importFile(big, "gros.csv");
      expect(res.status).toBe(413);
      expect(res.body.error.code).toBe("FILE_TOO_LARGE");
    });

    it("le mapping fourni corrige une colonne non reconnue", async () => {
      const buffer = Buffer.from("Désignation interne;CATEGORIE;NUMERO DE SERIE\nPortable maison;PORTABLE;SN-MAP-1\n", "utf8");
      const res = await t.api
        .post("/equipments/import")
        .set(bearer(manager.token))
        .field("mapping", JSON.stringify({ "Désignation interne": "name" }))
        .attach("file", buffer, "inventaire.csv");
      expect(res.status).toBe(201);
      expect((await t.db.equipment.findUniqueOrThrow({ where: { serialNumber: "SN-MAP-1" } })).name).toBe("Portable maison");
    });

    it("un mapping invalide est refusé (400)", async () => {
      const res = await t.api
        .post("/equipments/import")
        .set(bearer(manager.token))
        .field("mapping", JSON.stringify({ Colonne: "champInconnu" }))
        .attach("file", csv("a;PORTABLE;Dell;;1;SN-Z;;;;"), "inventaire.csv");
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("import de catégories", () => {
    const categories = (...lines: string[]) => Buffer.from(["NOM;DESCRIPTION", ...lines].join("\n"), "utf8");
    const importCategories = (buffer: Buffer, token: string) =>
      t.api.post("/categories/import").set(bearer(token)).attach("file", buffer, "categories.csv");

    it("réservé aux administrateurs : un RESPONSABLE reçoit 403", async () => {
      expect((await importCategories(categories("Écrans;Moniteurs"), manager.token)).status).toBe(403);
    });

    it("distingue créées, déjà existantes et doublons du fichier, sans modifier l'existant", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      await t.db.category.create({ data: { name: "Laptop", nameKey: "laptop", description: "d'origine" } });
      const res = await importCategories(categories("laptop;remplacée ?", "Écrans;Moniteurs", "ÉCRANS;doublon", "Câbles;"), admin.token);
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ created: 2, existing: 1, duplicatesInFile: 1, errors: [] });
      expect((await t.db.category.findUniqueOrThrow({ where: { nameKey: "laptop" } })).description).toBe("d'origine");
      expect(await t.db.category.count()).toBe(3);
    });

    it("une ligne invalide refuse l'import entier", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const res = await importCategories(categories("Écrans;ok", ";sans nom"), admin.token);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("IMPORT_REJECTED");
      expect(await t.db.category.count()).toBe(0);
    });
  });

  describe("exportation", () => {
    it("exporte en CSV les équipements avec leur bénéficiaire actuel, en respectant les filtres", async () => {
      await namedUser("Awa", "Diallo", "awa@example.test");
      await importFile(csv("a;PORTABLE;Dell;;1;SN-EXP-1;;;;Awa Diallo", "b;ECRAN;LG;;1;SN-EXP-2;;;;"));
      const all = await t.api.get("/equipments/export?format=csv").set(bearer(manager.token));
      expect(all.status).toBe(200);
      expect(all.headers["content-type"]).toContain("text/csv");
      expect(all.headers["content-disposition"]).toContain("attachment");
      const text = all.text;
      expect(text).toContain("SN-EXP-1");
      expect(text).toContain("Awa Diallo");
      expect(text).toContain("SN-EXP-2");

      const filtered = await t.api.get("/equipments/export?format=csv&status=ASSIGNED").set(bearer(manager.token));
      expect(filtered.text).toContain("SN-EXP-1");
      expect(filtered.text).not.toContain("SN-EXP-2");
    });

    it("respecte la période d'ajout (createdFrom / createdTo), comme la liste", async () => {
      await importFile(csv("a;PORTABLE;Dell;;1;SN-PER-1;;;;", "b;ECRAN;LG;;1;SN-PER-2;;;;"));
      await t.db.equipment.updateMany({ where: { serialNumber: "SN-PER-1" }, data: { createdAt: new Date("2026-01-10T12:00:00Z") } });
      await t.db.equipment.updateMany({ where: { serialNumber: "SN-PER-2" }, data: { createdAt: new Date("2026-05-20T12:00:00Z") } });
      const early = await t.api.get("/equipments/export?format=csv&createdFrom=2026-01-01&createdTo=2026-01-31").set(bearer(manager.token));
      expect(early.status).toBe(200);
      expect(early.text).toContain("SN-PER-1");
      expect(early.text).not.toContain("SN-PER-2");
      const late = await t.api.get("/equipments/export?format=csv&createdFrom=2026-05-01").set(bearer(manager.token));
      expect(late.text).toContain("SN-PER-2");
      expect(late.text).not.toContain("SN-PER-1");
    });

    it("refuse une période incohérente ou une date invalide (400)", async () => {
      const inverted = await t.api.get("/equipments/export?format=csv&createdFrom=2026-03-20&createdTo=2026-03-10").set(bearer(manager.token));
      expect(inverted.status).toBe(400);
      expect(inverted.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ field: "query.createdTo" })]));
      expect((await t.api.get("/equipments/export?format=csv&createdFrom=hier").set(bearer(manager.token))).status).toBe(400);
    });

    it("expose le nom du fichier et le total au navigateur d'une autre origine (CORS)", async () => {
      await importFile(csv("a;PORTABLE;Dell;;1;SN-CORS-1;;;;"));
      // Application dédiée avec une origine autorisée : le reste de la suite tourne sans CORS.
      const cors = buildTestApp(t.db, { CORS_ORIGIN: "http://localhost:5173" });
      const res = await cors.api.get("/equipments/export?format=csv").set(bearer(manager.token)).set("Origin", "http://localhost:5173");
      expect(res.headers["x-total-count"]).toBe("1");
      // Sans en-tête d'exposition, le navigateur masquerait ces deux en-têtes au frontend.
      const exposed = String(res.headers["access-control-expose-headers"] ?? "").toLowerCase();
      expect(exposed).toContain("content-disposition");
      expect(exposed).toContain("x-total-count");
    });

    it("exporte en Excel (archive .xlsx valide)", async () => {
      await importFile(csv("a;PORTABLE;Dell;;1;SN-XLS-1;;;;"));
      const res = await t.api.get("/equipments/export").set(bearer(manager.token)).buffer(true).parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("spreadsheetml");
      expect((res.body as Buffer).subarray(0, 2).toString()).toBe("PK");
    });

    it("un EMPLOYE ne peut pas exporter (403) et « export » n'est pas lu comme un identifiant", async () => {
      expect((await t.api.get("/equipments/export").set(bearer(employee.token))).status).toBe(403);
      expect((await t.api.get("/equipments/export?format=pdf").set(bearer(manager.token))).status).toBe(400);
    });
  });
});
