// Met à jour les réponses d'API enregistrées (src/test/fixtures/api) après l'ajout de champs côté API : les équipements reçoivent
// leur VRAI numéro d'inventaire (lu sur l'API locale), les campagnes et le tableau de bord sont relus tels que l'API les renvoie.
// Usage : API_URL=http://localhost:3100 node scripts/refresh-fixtures.cjs  (API locale lancée, base de démonstration).
const fs = require("fs");
const path = require("path");

const API = process.env.API_URL ?? "http://localhost:3100";
const DIR = path.join(__dirname, "..", "src", "test", "fixtures", "api");
const read = (name) => JSON.parse(fs.readFileSync(path.join(DIR, name), "utf8"));
const write = (name, value) => fs.writeFileSync(path.join(DIR, name), JSON.stringify(value, null, 2) + "\n");

async function call(token, pathname) {
  const response = await fetch(API + pathname, { headers: token ? { Authorization: "Bearer " + token } : {} });
  return response.json();
}

(async () => {
  const login = await (await fetch(API + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "admin@demo.local", password: "Demo!2026pass" }) })).json();
  const token = login.data.accessToken;

  const isEquipment = (value) => value && typeof value === "object" && "serialNumber" in value && "categoryId" in value && "imageUrl" in value;
  const numbers = new Map();
  async function numberOf(id) {
    if (!numbers.has(id)) {
      const got = await call(token, `/equipments/${id}`);
      if (!got.success) throw new Error(`Équipement ${id} introuvable sur l'API locale`);
      numbers.set(id, got.data.inventoryNumber);
    }
    return numbers.get(id);
  }

  for (const name of ["equipment-assigned.json", "equipment-free.json", "equipments-available.json", "equipments-lookup.json", "equipments-page.json"]) {
    const file = read(name);
    const list = Array.isArray(file.data) ? file.data : [file.data];
    for (const item of list) if (isEquipment(item)) item.inventoryNumber = await numberOf(item.id);
    write(name, file);
  }

  const detail = read("inventory-detail.json");
  write("inventory-detail.json", await call(token, `/inventories/${detail.data.id}`));
  // La liste ne garde que la campagne du détail enregistré : les tests en dépendent (la base locale en compte d'autres).
  const list = await call(token, "/inventories?limit=100");
  list.data = list.data.filter((i) => i.id === detail.data.id);
  list.meta = { page: 1, limit: 20, total: list.data.length, totalPages: 1 };
  write("inventories.json", list);
  write("dashboard-kpis.json", await call(token, "/dashboard/kpis"));
  console.log("fixtures mises à jour");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
