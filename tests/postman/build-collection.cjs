// Génère tests/postman/teck-equipement.postman_collection.json.
// Un dossier par module ; chaque scénario des specs OpenSpec a au moins une requête avec assertions
// sur le statut, le code d'erreur et le corps. La collection est la liste de contrôle des specs.
const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------------------------------------------
// Outils de construction
// ---------------------------------------------------------------------------------------------------------------
const test = (name, body) => ({
  listen: "test",
  script: { type: "text/javascript", exec: [`pm.test(${JSON.stringify(name)}, function () {`, ...body.map((l) => "  " + l), "});"] },
});

const prerequest = (lines) => ({ listen: "prerequest", script: { type: "text/javascript", exec: lines } });

/** Corps de réponse JSON déjà parsé dans `body`. */
const withBody = (lines) => ["const body = pm.response.json();", ...lines];

const T = {
  status: (n) => test(`statut ${n}`, [`pm.response.to.have.status(${n});`]),
  statusIn: (list) => test(`statut parmi ${list.join("/")}`, [`pm.expect(${JSON.stringify(list)}).to.include(pm.response.code);`]),
  success: () => test("format de succès", withBody(["pm.expect(body.success).to.eql(true);"])),
  err: (status, code) => [
    test(`statut ${status}`, [`pm.response.to.have.status(${status});`]),
    test(`success=false et code ${code}`, withBody([
      "pm.expect(body.success).to.eql(false);",
      `pm.expect(body.error.code).to.eql(${JSON.stringify(code)});`,
      "pm.expect(body.error.message).to.be.a('string');",
    ])),
  ],
  check: (name, lines) => test(name, withBody(lines)),
  set: (variable, expr) => test(`mémorise ${variable}`, withBody([`pm.collectionVariables.set(${JSON.stringify(variable)}, ${expr});`])),
  noSecrets: () => test("aucun mot de passe ni hachage dans la réponse", [
    "const text = pm.response.text();",
    "pm.expect(text).to.not.match(/passwordHash/i);",
    "pm.expect(text).to.not.include('Secret!2024');",
  ]),
};

/**
 * @param {string} name
 * @param {string} method
 * @param {string} url  chemin relatif (préfixé par {{baseUrl}}) ou, avec `absolute`, URL complète
 * @param {object} o    token: nom de la variable du jeton ; body: objet JSON ; form: [{key,src}] ; pre: lignes ;
 *                      tests: tableau de tests ; headers: [{key,value}] ; absolute: URL complète
 */
const req = (name, method, url, o = {}) => {
  const [rawPath, rawQuery] = url.split("?");
  const header = [...(o.headers ?? [])];
  if (o.token) header.push({ key: "Authorization", value: `Bearer {{${o.token}}}` });
  if (o.body) header.push({ key: "Content-Type", value: "application/json" });
  const full = o.absolute ? url : `{{baseUrl}}${url}`;
  return {
    name,
    event: [...(o.pre ? [prerequest(o.pre)] : []), ...(o.tests ?? [])],
    request: {
      method,
      header,
      url: o.absolute
        ? full
        : {
            raw: full,
            host: ["{{baseUrl}}"],
            path: rawPath.split("/").filter(Boolean),
            ...(rawQuery ? { query: rawQuery.split("&").map((p) => ({ key: p.split("=")[0], value: p.split("=")[1] ?? "" })) } : {}),
          },
      ...(o.body ? { body: { mode: "raw", raw: JSON.stringify(o.body), options: { raw: { language: "json" } } } } : {}),
      ...(o.form ? { body: { mode: "formdata", formdata: o.form.map((f) => (f.src ? { key: f.key, type: "file", src: f.src } : { key: f.key, type: "text", value: f.value })) } } : {}),
    },
  };
};

const folder = (name, description, item) => ({ name, description, item });

/** Variable unique par exécution, pour que les scénarios restent rejouables sans nettoyage. */
const uniq = (...vars) => vars.map((v) => `pm.collectionVariables.set(${JSON.stringify(v.name)}, ${JSON.stringify(v.prefix)} + Date.now().toString(36) + Math.floor(Math.random() * 1000) + ${JSON.stringify(v.suffix ?? "")});`);

const ROLES = [
  ["admin", "ADMIN"],
  ["responsable", "RESPONSABLE"],
  ["auditeur", "AUDITEUR"],
  ["employe", "EMPLOYE"],
];

// ---------------------------------------------------------------------------------------------------------------
// setup — jetons par rôle (4.6)
// ---------------------------------------------------------------------------------------------------------------
const setup = folder("setup", "Prépare les comptes et les jetons de chaque rôle (admin, responsable, auditeur, employé).", [
  req("L'API répond", "GET", "/health", { tests: [T.status(200), T.check("l'API est prête", ["pm.expect(body.data.status).to.eql('ok');"])] }),
  req("Connexion de l'administrateur amorcé", "POST", "/auth/login", {
    body: { email: "{{adminEmail}}", password: "{{adminPassword}}" },
    tests: [
      T.status(200),
      T.check("jeton d'accès présent", ["pm.expect(body.data.accessToken).to.be.a('string');", "pm.expect(body.data.user.role).to.eql('ADMIN');"]),
      T.set("adminToken", "body.data.accessToken"),
      T.set("adminId", "body.data.user.id"),
    ],
  }),
  ...ROLES.filter(([k]) => k !== "admin").flatMap(([key, role]) => [
    req(`Créer le compte ${key} (idempotent)`, "POST", "/users", {
      token: "adminToken",
      body: { email: `${key}@example.test`, password: "{{testPassword}}", firstName: key, lastName: "Test", role },
      tests: [T.statusIn([201, 409])],
    }),
    req(`Connexion ${key}`, "POST", "/auth/login", {
      body: { email: `${key}@example.test`, password: "{{testPassword}}" },
      tests: [
        T.status(200),
        T.check(`rôle ${role}`, [`pm.expect(body.data.user.role).to.eql(${JSON.stringify(role)});`]),
        T.set(`${key}Token`, "body.data.accessToken"),
        T.set(`${key}Id`, "body.data.user.id"),
      ],
    }),
  ]),
]);

// ---------------------------------------------------------------------------------------------------------------
// platform
// ---------------------------------------------------------------------------------------------------------------
const platform = folder("platform", "Spec platform-foundation : format uniforme, santé, routes inconnues.", [
  req("GET /health — succès sans authentification", "GET", "/health", {
    tests: [
      T.status(200),
      T.check("format de succès", ["pm.expect(body.success).to.eql(true);", "pm.expect(body.data.status).to.eql('ok');"]),
      test("réponse JSON", ["pm.expect(pm.response.headers.get('Content-Type')).to.include('application/json');"]),
    ],
  }),
  req("Route inconnue → 404 ROUTE_NOT_FOUND", "GET", "/cette-route-n-existe-pas", { tests: T.err(404, "ROUTE_NOT_FOUND") }),
  req("Route inconnue sans jeton → 404 (pas 401)", "POST", "/audit-logs", { tests: T.err(404, "ROUTE_NOT_FOUND") }),
  req("Aucune route de vidage générale (seules les cinq listes ont la leur)", "DELETE", "/purge", { token: "adminToken", tests: T.err(404, "ROUTE_NOT_FOUND") }),
  req("JSON mal formé → 400 VALIDATION_ERROR", "POST", "/auth/login", {
    headers: [{ key: "Content-Type", value: "application/json" }],
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
]);

// ---------------------------------------------------------------------------------------------------------------
// auth (4.3)
// ---------------------------------------------------------------------------------------------------------------
const auth = folder("auth", "Specs authentication : inscription, connexion indistincte, rafraîchissement, déconnexion.", [
  req("Inscription réussie → compte EMPLOYE actif", "POST", "/auth/register", {
    pre: uniq({ name: "regEmail", prefix: "inscrit.", suffix: "@example.test" }),
    body: { email: "{{regEmail}}", password: "{{testPassword}}", firstName: "Awa", lastName: "Diallo" },
    tests: [
      T.status(201),
      T.check("compte EMPLOYE actif", ["pm.expect(body.data.role).to.eql('EMPLOYE');", "pm.expect(body.data.isActive).to.eql(true);"]),
      T.noSecrets(),
    ],
  }),
  req("Inscription avec role ADMIN → le compte reste EMPLOYE", "POST", "/auth/register", {
    pre: uniq({ name: "elevEmail", prefix: "elev.", suffix: "@example.test" }),
    body: { email: "{{elevEmail}}", password: "{{testPassword}}", firstName: "Eve", lastName: "Pirate", role: "ADMIN" },
    tests: [T.status(201), T.check("rôle forcé à EMPLOYE", ["pm.expect(body.data.role).to.eql('EMPLOYE');"])],
  }),
  req("Inscription avec e-mail déjà utilisé → 409", "POST", "/auth/register", {
    body: { email: "{{regEmail}}", password: "{{testPassword}}", firstName: "Awa", lastName: "Diallo" },
    tests: T.err(409, "EMAIL_ALREADY_USED"),
  }),
  req("Inscription avec mot de passe trop court → 400", "POST", "/auth/register", {
    body: { email: "court@example.test", password: "abc", firstName: "A", lastName: "B" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Inscription avec e-mail invalide → 400", "POST", "/auth/register", {
    body: { email: "pas-un-email", password: "{{testPassword}}", firstName: "A", lastName: "B" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Connexion réussie → jetons et profil", "POST", "/auth/login", {
    body: { email: "{{regEmail}}", password: "{{testPassword}}" },
    tests: [
      T.status(200),
      T.check("jetons et profil", [
        "pm.expect(body.data.accessToken).to.be.a('string');",
        "pm.expect(body.data.refreshToken).to.be.a('string');",
        "pm.expect(body.data.user.email).to.eql(pm.collectionVariables.get('regEmail'));",
      ]),
      T.noSecrets(),
      T.set("regToken", "body.data.accessToken"),
      T.set("regRefresh", "body.data.refreshToken"),
    ],
  }),
  req("Connexion — mauvais mot de passe → 401 INVALID_CREDENTIALS", "POST", "/auth/login", {
    body: { email: "{{regEmail}}", password: "mauvais-mot-de-passe" },
    tests: [...T.err(401, "INVALID_CREDENTIALS"), T.set("refusMessage", "body.error.message")],
  }),
  req("Connexion — e-mail inconnu : réponse identique", "POST", "/auth/login", {
    body: { email: "personne.n.existe@example.test", password: "{{testPassword}}" },
    tests: [...T.err(401, "INVALID_CREDENTIALS"), T.check("même message", ["pm.expect(body.error.message).to.eql(pm.collectionVariables.get('refusMessage'));"])],
  }),
  req("Préparer : créer un compte à désactiver", "POST", "/users", {
    token: "adminToken",
    pre: uniq({ name: "disEmail", prefix: "desactive.", suffix: "@example.test" }),
    body: { email: "{{disEmail}}", password: "{{testPassword}}", firstName: "Dora", lastName: "Desactive", role: "EMPLOYE" },
    tests: [T.status(201), T.set("disId", "body.data.id")],
  }),
  req("Préparer : désactiver ce compte", "POST", "/users/{{disId}}/deactivate", { token: "adminToken", tests: [T.status(200)] }),
  req("Connexion — compte désactivé avec le bon mot de passe : réponse identique", "POST", "/auth/login", {
    body: { email: "{{disEmail}}", password: "{{testPassword}}" },
    tests: [...T.err(401, "INVALID_CREDENTIALS"), T.check("même message", ["pm.expect(body.error.message).to.eql(pm.collectionVariables.get('refusMessage'));"])],
  }),
  req("Connexion — corps incomplet → 400", "POST", "/auth/login", { body: { email: "a@b.c" }, tests: T.err(400, "VALIDATION_ERROR") }),
  req("Rafraîchissement avec un jeton valide → nouveau jeton d'accès", "POST", "/auth/refresh", {
    body: { refreshToken: "{{regRefresh}}" },
    tests: [T.status(200), T.check("nouveau jeton d'accès", ["pm.expect(body.data.accessToken).to.be.a('string');"])],
  }),
  req("Rafraîchissement avec un jeton inconnu → 401", "POST", "/auth/refresh", {
    body: { refreshToken: "jeton-totalement-invalide-0123456789" },
    tests: T.err(401, "INVALID_REFRESH_TOKEN"),
  }),
  req("Vérification du mot de passe — correct", "POST", "/auth/verify-password", {
    token: "regToken",
    body: { password: "{{testPassword}}" },
    tests: [T.status(200), T.check("valid=true", ["pm.expect(body.data.valid).to.eql(true);"])],
  }),
  req("Vérification du mot de passe — incorrect", "POST", "/auth/verify-password", {
    token: "regToken",
    body: { password: "faux" },
    tests: [T.status(200), T.check("valid=false, rien d'autre", ["pm.expect(body.data).to.eql({ valid: false });"])],
  }),
  req("Vérification du mot de passe sans jeton → 401", "POST", "/auth/verify-password", {
    body: { password: "{{testPassword}}" },
    tests: T.err(401, "UNAUTHORIZED"),
  }),
  req("Changement de mot de passe sans jeton → 401", "PATCH", "/auth/password", {
    body: { currentPassword: "{{testPassword}}", newPassword: "Nouveau!Passe2026" },
    tests: T.err(401, "UNAUTHORIZED"),
  }),
  req("Changement de mot de passe — actuel incorrect → 401", "PATCH", "/auth/password", {
    token: "regToken",
    body: { currentPassword: "faux-mot-de-passe", newPassword: "Nouveau!Passe2026" },
    tests: T.err(401, "INVALID_CURRENT_PASSWORD"),
  }),
  req("Changement de mot de passe — nouveau trop court → 400", "PATCH", "/auth/password", {
    token: "regToken",
    body: { currentPassword: "{{testPassword}}", newPassword: "court" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Changement de mot de passe — identique à l'actuel → 400", "PATCH", "/auth/password", {
    token: "regToken",
    body: { currentPassword: "{{testPassword}}", newPassword: "{{testPassword}}" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Changement de mot de passe → 200, session courante conservée", "PATCH", "/auth/password", {
    token: "regToken",
    body: { currentPassword: "{{testPassword}}", newPassword: "Nouveau!Passe2026", refreshToken: "{{regRefresh}}" },
    tests: [T.status(200), T.check("changé", ["pm.expect(body.data.changed).to.eql(true);"])],
  }),
  req("Connexion avec l'ancien mot de passe → 401", "POST", "/auth/login", {
    body: { email: "{{regEmail}}", password: "{{testPassword}}" },
    tests: T.err(401, "INVALID_CREDENTIALS"),
  }),
  req("Connexion avec le nouveau mot de passe → 200", "POST", "/auth/login", {
    body: { email: "{{regEmail}}", password: "Nouveau!Passe2026" },
    tests: [T.status(200)],
  }),
  req("Le jeton de la session courante reste valide après le changement", "POST", "/auth/refresh", {
    body: { refreshToken: "{{regRefresh}}" },
    tests: [T.status(200)],
  }),
  req("Remettre le mot de passe d'origine → 200", "PATCH", "/auth/password", {
    token: "regToken",
    body: { currentPassword: "Nouveau!Passe2026", newPassword: "{{testPassword}}", refreshToken: "{{regRefresh}}" },
    tests: [T.status(200)],
  }),
  req("Déconnexion → jeton révoqué", "POST", "/auth/logout", {
    body: { refreshToken: "{{regRefresh}}" },
    tests: [T.status(200), T.check("déconnecté", ["pm.expect(body.data.loggedOut).to.eql(true);"])],
  }),
  req("Rafraîchissement avec le jeton révoqué → 401", "POST", "/auth/refresh", {
    body: { refreshToken: "{{regRefresh}}" },
    tests: T.err(401, "INVALID_REFRESH_TOKEN"),
  }),
  req("Route protégée sans jeton → 401", "GET", "/users/me", { tests: T.err(401, "UNAUTHORIZED") }),
  req("Jeton d'accès falsifié → 401 INVALID_TOKEN", "GET", "/users/me", {
    headers: [{ key: "Authorization", value: "Bearer abc.def.ghi" }],
    tests: T.err(401, "INVALID_TOKEN"),
  }),
]);

// ---------------------------------------------------------------------------------------------------------------
// users (4.4, 4.5)
// ---------------------------------------------------------------------------------------------------------------
const decodeRole = [
  "const payload = JSON.parse(Buffer.from(body.data.accessToken.split('.')[1], 'base64').toString('utf8'));",
];

const users = folder("users", "Specs user-management et access-control (utilisateurs) : création, profil, rôle, état, suppression.", [
  ...ROLES.map(([key, role]) =>
    req(`GET /users/me — ${key}`, "GET", "/users/me", {
      token: `${key}Token`,
      tests: [T.status(200), T.check(`rôle ${role}`, [`pm.expect(body.data.role).to.eql(${JSON.stringify(role)});`]), T.noSecrets()],
    }),
  ),
  req("Création par un administrateur → 201", "POST", "/users", {
    token: "adminToken",
    pre: uniq({ name: "newEmail", prefix: "nouveau.", suffix: "@example.test" }, { name: "newLast", prefix: "Dupontest" }),
    body: { email: "{{newEmail}}", password: "{{testPassword}}", firstName: "Nina", lastName: "{{newLast}}", role: "AUDITEUR" },
    tests: [
      T.status(201),
      T.check("utilisateur actif avec le rôle demandé", ["pm.expect(body.data.role).to.eql('AUDITEUR');", "pm.expect(body.data.isActive).to.eql(true);"]),
      T.noSecrets(),
      T.set("newUserId", "body.data.id"),
    ],
  }),
  req("Création — e-mail déjà utilisé → 409", "POST", "/users", {
    token: "adminToken",
    body: { email: "{{newEmail}}", password: "{{testPassword}}", firstName: "N", lastName: "N" },
    tests: T.err(409, "EMAIL_ALREADY_USED"),
  }),
  req("Création — rôle inconnu → 400", "POST", "/users", {
    token: "adminToken",
    body: { email: "role.inconnu@example.test", password: "{{testPassword}}", firstName: "N", lastName: "N", role: "SUPERUSER" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Création par un RESPONSABLE → 403", "POST", "/users", {
    token: "responsableToken",
    body: { email: "x1@example.test", password: "{{testPassword}}", firstName: "N", lastName: "N" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Création par un EMPLOYE → 403", "POST", "/users", {
    token: "employeToken",
    body: { email: "x2@example.test", password: "{{testPassword}}", firstName: "N", lastName: "N" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Création sans jeton → 401", "POST", "/users", {
    body: { email: "x3@example.test", password: "{{testPassword}}", firstName: "N", lastName: "N" },
    tests: T.err(401, "UNAUTHORIZED"),
  }),
  req("Liste par un ADMIN → 200 paginée", "GET", "/users?page=1&limit=2", {
    token: "adminToken",
    tests: [
      T.status(200),
      T.check("pagination", ["pm.expect(body.data).to.be.an('array').with.length.of.at.most(2);", "pm.expect(body.meta.limit).to.eql(2);", "pm.expect(body.meta.total).to.be.at.least(4);"]),
      T.noSecrets(),
    ],
  }),
  req("Liste par un RESPONSABLE → 200", "GET", "/users", { token: "responsableToken", tests: [T.status(200)] }),
  req("Liste par un AUDITEUR → 403", "GET", "/users", { token: "auditeurToken", tests: T.err(403, "FORBIDDEN") }),
  req("Liste par un EMPLOYE → 403", "GET", "/users", { token: "employeToken", tests: T.err(403, "FORBIDDEN") }),
  req("Recherche par nom", "GET", "/users?search={{newLast}}", {
    token: "adminToken",
    tests: [
      T.status(200),
      T.check("seuls les utilisateurs correspondants", [
        "pm.expect(body.data.length).to.be.at.least(1);",
        "body.data.forEach(u => pm.expect((u.firstName + u.lastName + u.email).toLowerCase()).to.include(pm.collectionVariables.get('newLast').toLowerCase()));",
      ]),
    ],
  }),
  req("Filtre par rôle", "GET", "/users?role=EMPLOYE", {
    token: "adminToken",
    tests: [T.status(200), T.check("tous EMPLOYE", ["body.data.forEach(u => pm.expect(u.role).to.eql('EMPLOYE'));"])],
  }),
  req("limit excessive → plafonnée", "GET", "/users?limit=100000", {
    token: "adminToken",
    tests: [T.status(200), T.check("limite plafonnée", ["pm.expect(body.meta.limit).to.be.at.most(100);"])],
  }),
  req("Modification de son propre téléphone → 200", "PATCH", "/users/{{employeId}}", {
    token: "employeToken",
    body: { phone: "0600000000" },
    tests: [T.status(200), T.check("téléphone enregistré", ["pm.expect(body.data.phone).to.eql('0600000000');"])],
  }),
  req("Modification du profil d'autrui par un non-administrateur → 403", "PATCH", "/users/{{responsableId}}", {
    token: "employeToken",
    body: { phone: "0611111111" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Modification du profil d'autrui par un administrateur → 200", "PATCH", "/users/{{employeId}}", {
    token: "adminToken",
    body: { country: "Cameroun" },
    tests: [T.status(200), T.check("pays enregistré", ["pm.expect(body.data.country).to.eql('Cameroun');"])],
  }),
  req("Un employé ne change pas son département → 403", "PATCH", "/users/{{employeId}}", {
    token: "employeToken",
    body: { departmentId: "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Modification vide → 400", "PATCH", "/users/{{employeId}}", { token: "employeToken", body: {}, tests: T.err(400, "VALIDATION_ERROR") }),
  req("Lecture de la fiche d'un autre par un employé → 403", "GET", "/users/{{responsableId}}", { token: "employeToken", tests: T.err(403, "FORBIDDEN") }),
  req("Lecture d'une fiche par un RESPONSABLE → 200", "GET", "/users/{{employeId}}", { token: "responsableToken", tests: [T.status(200)] }),
  req("Utilisateur inconnu → 404", "GET", "/users/3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10", { token: "adminToken", tests: T.err(404, "USER_NOT_FOUND") }),
  req("Identifiant mal formé → 400", "GET", "/users/pas-un-uuid", { token: "adminToken", tests: T.err(400, "VALIDATION_ERROR") }),
  req("Changement de rôle par un RESPONSABLE → 403", "PATCH", "/users/{{newUserId}}/role", {
    token: "responsableToken",
    body: { role: "ADMIN" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Changement de rôle par un administrateur → 200", "PATCH", "/users/{{newUserId}}/role", {
    token: "adminToken",
    body: { role: "RESPONSABLE" },
    tests: [T.status(200), T.check("rôle modifié", ["pm.expect(body.data.role).to.eql('RESPONSABLE');"])],
  }),
  req("Le prochain jeton d'accès porte le nouveau rôle", "POST", "/auth/login", {
    body: { email: "{{newEmail}}", password: "{{testPassword}}" },
    tests: [T.status(200), T.check("jeton avec le rôle RESPONSABLE", [...decodeRole, "pm.expect(payload.role).to.eql('RESPONSABLE');"])],
  }),
  req("Changement de rôle — valeur inconnue → 400", "PATCH", "/users/{{newUserId}}/role", {
    token: "adminToken",
    body: { role: "ROOT" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),

  // Désactivation et révocation des sessions
  req("Préparer : créer un utilisateur à désactiver", "POST", "/users", {
    token: "adminToken",
    pre: uniq({ name: "sessEmail", prefix: "session.", suffix: "@example.test" }),
    body: { email: "{{sessEmail}}", password: "{{testPassword}}", firstName: "Sam", lastName: "Session" },
    tests: [T.status(201), T.set("sessId", "body.data.id")],
  }),
  req("Préparer : cet utilisateur se connecte", "POST", "/auth/login", {
    body: { email: "{{sessEmail}}", password: "{{testPassword}}" },
    tests: [T.status(200), T.set("sessRefresh", "body.data.refreshToken")],
  }),
  req("Désactivation par un RESPONSABLE → 403", "POST", "/users/{{sessId}}/deactivate", { token: "responsableToken", tests: T.err(403, "FORBIDDEN") }),
  req("Désactivation par un administrateur → 200", "POST", "/users/{{sessId}}/deactivate", {
    token: "adminToken",
    tests: [T.status(200), T.check("compte inactif", ["pm.expect(body.data.isActive).to.eql(false);"])],
  }),
  req("Son jeton de rafraîchissement est révoqué → 401", "POST", "/auth/refresh", {
    body: { refreshToken: "{{sessRefresh}}" },
    tests: T.err(401, "INVALID_REFRESH_TOKEN"),
  }),
  req("Sa connexion échoue → 401", "POST", "/auth/login", {
    body: { email: "{{sessEmail}}", password: "{{testPassword}}" },
    tests: T.err(401, "INVALID_CREDENTIALS"),
  }),
  req("Réactivation → 200", "POST", "/users/{{sessId}}/reactivate", {
    token: "adminToken",
    tests: [T.status(200), T.check("compte actif", ["pm.expect(body.data.isActive).to.eql(true);"])],
  }),
  req("Après réactivation, il peut se reconnecter", "POST", "/auth/login", {
    body: { email: "{{sessEmail}}", password: "{{testPassword}}" },
    tests: [T.status(200)],
  }),

  // Dernier administrateur actif
  req("Désactiver le dernier administrateur → 409", "POST", "/users/{{adminId}}/deactivate", {
    token: "adminToken",
    tests: T.err(409, "LAST_ADMIN_PROTECTED"),
  }),
  req("Rétrograder le dernier administrateur → 409", "PATCH", "/users/{{adminId}}/role", {
    token: "adminToken",
    body: { role: "EMPLOYE" },
    tests: T.err(409, "LAST_ADMIN_PROTECTED"),
  }),
  req("Supprimer le dernier administrateur → 409", "DELETE", "/users/{{adminId}}", { token: "adminToken", tests: T.err(409, "LAST_ADMIN_PROTECTED") }),
  req("L'administrateur est toujours actif", "GET", "/users/me", {
    token: "adminToken",
    tests: [T.status(200), T.check("ADMIN actif", ["pm.expect(body.data.role).to.eql('ADMIN');", "pm.expect(body.data.isActive).to.eql(true);"])],
  }),

  // Suppression
  req("Suppression par un EMPLOYE → 403", "DELETE", "/users/{{sessId}}", { token: "employeToken", tests: T.err(403, "FORBIDDEN") }),
  req("Suppression d'un utilisateur par un administrateur → 200", "DELETE", "/users/{{sessId}}", {
    token: "adminToken",
    tests: [T.status(200), T.check("supprimé", ["pm.expect(body.data.deleted).to.eql(true);"])],
  }),
  req("L'utilisateur supprimé est introuvable → 404", "GET", "/users/{{sessId}}", { token: "adminToken", tests: T.err(404, "USER_NOT_FOUND") }),

  // Avatar (4.5)
  req("Avatar : faux fichier image refusé → 400 INVALID_IMAGE", "PUT", "/users/{{employeId}}/avatar", {
    token: "employeToken",
    form: [{ key: "file", src: "tests/postman/files/fake-image.png" }],
    tests: T.err(400, "INVALID_IMAGE"),
  }),
  req("Avatar : requête sans fichier → 400", "PUT", "/users/{{employeId}}/avatar", { token: "employeToken", tests: T.err(400, "VALIDATION_ERROR") }),
  req("Avatar : image valide → 200 avec URL", "PUT", "/users/{{employeId}}/avatar", {
    token: "employeToken",
    form: [{ key: "file", src: "tests/postman/files/pixel.png" }],
    tests: [
      T.status(200),
      T.check("URL d'avatar", ["pm.expect(body.data.avatarUrl).to.be.a('string');", "pm.expect(body.data).to.not.have.property('avatarKey');"]),
      T.set("avatarUrl", "body.data.avatarUrl"),
    ],
  }),
  req("Avatar : l'image est servie", "GET", "{{avatarUrl}}", {
    absolute: true,
    tests: [T.status(200), test("type image/png", ["pm.expect(pm.response.headers.get('Content-Type')).to.include('image/png');"])],
  }),
  req("Avatar d'un autre utilisateur par un non-administrateur → 403", "PUT", "/users/{{responsableId}}/avatar", {
    token: "employeToken",
    form: [{ key: "file", src: "tests/postman/files/pixel.png" }],
    tests: T.err(403, "FORBIDDEN"),
  }),
]);

// ---------------------------------------------------------------------------------------------------------------
// organization (5.3)
// ---------------------------------------------------------------------------------------------------------------
const organization = folder("organization", "Spec organization-structure : départements, postes, rattachement, suppressions.", [
  req("Création d'un département par un administrateur → 201", "POST", "/departments", {
    token: "adminToken",
    pre: uniq({ name: "depAName", prefix: "Dept-A-" }, { name: "depBName", prefix: "Dept-B-" }),
    body: { name: "{{depAName}}", description: "Informatique" },
    tests: [
      T.status(201),
      T.check("département actif", ["pm.expect(body.data.name).to.eql(pm.collectionVariables.get('depAName'));", "pm.expect(body.data.isActive).to.eql(true);"]),
      T.set("depAId", "body.data.id"),
    ],
  }),
  req("Création d'un second département → 201", "POST", "/departments", {
    token: "adminToken",
    body: { name: "{{depBName}}" },
    tests: [T.status(201), T.set("depBId", "body.data.id")],
  }),
  req("Nom de département en doublon → 409", "POST", "/departments", {
    token: "adminToken",
    body: { name: "{{depAName}}" },
    tests: T.err(409, "DEPARTMENT_ALREADY_EXISTS"),
  }),
  req("Création d'un département par un RESPONSABLE → 403", "POST", "/departments", {
    token: "responsableToken",
    body: { name: "Interdit" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Création d'un département sans jeton → 401", "POST", "/departments", { body: { name: "Anonyme" }, tests: T.err(401, "UNAUTHORIZED") }),
  req("Nom de département trop court → 400", "POST", "/departments", { token: "adminToken", body: { name: "A" }, tests: T.err(400, "VALIDATION_ERROR") }),
  req("Tout utilisateur connecté lit les départements → 200", "GET", "/departments", {
    token: "employeToken",
    tests: [T.status(200), T.check("liste paginée", ["pm.expect(body.data).to.be.an('array');", "pm.expect(body.meta.total).to.be.at.least(2);"])],
  }),
  req("Lecture d'un département inconnu → 404", "GET", "/departments/3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10", {
    token: "employeToken",
    tests: T.err(404, "DEPARTMENT_NOT_FOUND"),
  }),
  req("Modification d'un département", "PATCH", "/departments/{{depAId}}", {
    token: "adminToken",
    body: { description: "Systèmes d'information" },
    tests: [T.status(200), T.check("description modifiée", ["pm.expect(body.data.description).to.eql(\"Systèmes d'information\");"])],
  }),
  req("Renommer vers le nom d'un autre département → 409", "PATCH", "/departments/{{depAId}}", {
    token: "adminToken",
    body: { name: "{{depBName}}" },
    tests: T.err(409, "DEPARTMENT_ALREADY_EXISTS"),
  }),

  req("Poste « Responsable » dans le département A → 201", "POST", "/positions", {
    token: "adminToken",
    body: { name: "Responsable", departmentId: "{{depAId}}" },
    tests: [T.status(201), T.set("posAId", "body.data.id")],
  }),
  req("Même nom de poste dans un autre département → 201", "POST", "/positions", {
    token: "adminToken",
    body: { name: "Responsable", departmentId: "{{depBId}}" },
    tests: [T.status(201), T.set("posBId", "body.data.id")],
  }),
  req("Nom de poste en doublon dans le même département → 409", "POST", "/positions", {
    token: "adminToken",
    body: { name: "Responsable", departmentId: "{{depAId}}" },
    tests: T.err(409, "POSITION_ALREADY_EXISTS"),
  }),
  req("Poste dans un département inconnu → 404", "POST", "/positions", {
    token: "adminToken",
    body: { name: "Fantôme", departmentId: "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10" },
    tests: T.err(404, "DEPARTMENT_NOT_FOUND"),
  }),
  req("Création d'un poste par un EMPLOYE → 403", "POST", "/positions", {
    token: "employeToken",
    body: { name: "Interdit", departmentId: "{{depAId}}" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Liste des postes filtrée par département", "GET", "/positions?departmentId={{depAId}}", {
    token: "employeToken",
    tests: [T.status(200), T.check("uniquement ce département", ["pm.expect(body.data.length).to.eql(1);", "body.data.forEach(p => pm.expect(p.departmentId).to.eql(pm.collectionVariables.get('depAId')));"])],
  }),

  req("Rattacher un utilisateur à un poste d'un autre département → 400", "POST", "/users", {
    token: "adminToken",
    pre: uniq({ name: "orgBadEmail", prefix: "mauvais.rattachement.", suffix: "@example.test" }),
    body: { email: "{{orgBadEmail}}", password: "{{testPassword}}", firstName: "Max", lastName: "Mauvais", departmentId: "{{depAId}}", positionId: "{{posBId}}" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Rattacher un utilisateur à un département et à son poste → 201", "POST", "/users", {
    token: "adminToken",
    pre: uniq({ name: "orgOkEmail", prefix: "bon.rattachement.", suffix: "@example.test" }),
    body: { email: "{{orgOkEmail}}", password: "{{testPassword}}", firstName: "Bea", lastName: "Bonne", departmentId: "{{depAId}}", positionId: "{{posAId}}" },
    tests: [
      T.status(201),
      T.check("rattachement visible", ["pm.expect(body.data.department.id).to.eql(pm.collectionVariables.get('depAId'));", "pm.expect(body.data.position.id).to.eql(pm.collectionVariables.get('posAId'));"]),
      T.set("orgUserId", "body.data.id"),
    ],
  }),
  req("Supprimer un département par un RESPONSABLE → 403", "DELETE", "/departments/{{depAId}}", { token: "responsableToken", tests: T.err(403, "FORBIDDEN") }),
  req("Supprimer un département sans affectation active → 200", "DELETE", "/departments/{{depAId}}", {
    token: "adminToken",
    tests: [T.status(200), T.check("supprimé", ["pm.expect(body.data.deleted).to.eql(true);"])],
  }),
  req("Ses postes ont été supprimés", "GET", "/positions/{{posAId}}", { token: "adminToken", tests: T.err(404, "POSITION_NOT_FOUND") }),
  req("Ses utilisateurs sont détachés mais conservés", "GET", "/users/{{orgUserId}}", {
    token: "adminToken",
    tests: [T.status(200), T.check("plus de rattachement", ["pm.expect(body.data.departmentId).to.eql(null);", "pm.expect(body.data.positionId).to.eql(null);"])],
  }),
  req("Supprimer un poste sans affectation active → 200", "DELETE", "/positions/{{posBId}}", {
    token: "adminToken",
    tests: [T.status(200)],
  }),
]);

// ---------------------------------------------------------------------------------------------------------------
// equipment (6.4) : équipements, catégories, fournisseurs
// ---------------------------------------------------------------------------------------------------------------
const UNKNOWN_ID = "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10";

const equipment = folder("equipment", "Specs equipment-catalog : équipements, catégories, fournisseurs, image, statut par lot.", [
  // --- Catégories ---
  req("Catégorie : création par un administrateur → 201", "POST", "/categories", {
    token: "adminToken",
    pre: uniq({ name: "catName", prefix: "Laptop-" }, { name: "catName2", prefix: "Ecran-" }),
    body: { name: "{{catName}}", description: "Ordinateurs portables" },
    tests: [T.status(201), T.check("catégorie créée", ["pm.expect(body.data.name).to.eql(pm.collectionVariables.get('catName'));"]), T.set("catId", "body.data.id")],
  }),
  req("Catégorie : même nom avec une autre casse → 409", "POST", "/categories", {
    token: "adminToken",
    pre: ["pm.collectionVariables.set('catUpper', pm.collectionVariables.get('catName').toUpperCase());"],
    body: { name: "{{catUpper}}" },
    tests: T.err(409, "CATEGORY_ALREADY_EXISTS"),
  }),
  req("Catégorie : création par un RESPONSABLE → 403", "POST", "/categories", {
    token: "responsableToken",
    body: { name: "Interdite" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Catégorie : seconde catégorie → 201", "POST", "/categories", {
    token: "adminToken",
    body: { name: "{{catName2}}" },
    tests: [T.status(201), T.set("catId2", "body.data.id")],
  }),
  req("Catégorie : lecture par un EMPLOYE avec décompte des équipements", "GET", "/categories?search={{catName}}", {
    token: "employeToken",
    tests: [T.status(200), T.check("equipmentCount présent", ["pm.expect(body.data[0].equipmentCount).to.eql(0);"])],
  }),
  req("Catégorie inconnue → 404", "GET", `/categories/${UNKNOWN_ID}`, { token: "employeToken", tests: T.err(404, "CATEGORY_NOT_FOUND") }),
  req("Catégorie inconnue en modification → 404", "PATCH", `/categories/${UNKNOWN_ID}`, {
    token: "adminToken",
    body: { name: "Autre" },
    tests: T.err(404, "CATEGORY_NOT_FOUND"),
  }),

  // --- Fournisseurs ---
  req("Fournisseur : création → 201", "POST", "/suppliers", {
    token: "responsableToken",
    pre: uniq({ name: "supName", prefix: "Dell-" }),
    body: { name: "{{supName}}", contact: "Service commercial", email: "contact@dell.example", phone: "0102030405" },
    tests: [T.status(201), T.set("supId", "body.data.id")],
  }),
  req("Fournisseur : nom en doublon → 409", "POST", "/suppliers", {
    token: "adminToken",
    body: { name: "{{supName}}" },
    tests: T.err(409, "SUPPLIER_ALREADY_EXISTS"),
  }),
  req("Fournisseur : écriture par un AUDITEUR → 403", "POST", "/suppliers", {
    token: "auditeurToken",
    body: { name: "Interdit SA" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Fournisseur : lecture par un EMPLOYE → 200", "GET", "/suppliers", { token: "employeToken", tests: [T.status(200)] }),

  // --- Équipements : création ---
  req("Équipement : création → statut AVAILABLE et état FONCTIONNEL par défaut", "POST", "/equipments", {
    token: "adminToken",
    pre: uniq({ name: "serial1", prefix: "SN-" }, { name: "serial2", prefix: "SN-" }),
    body: { name: "Portable Dell", serialNumber: "{{serial1}}", categoryId: "{{catId}}", supplierId: "{{supId}}", brand: "Dell", model: "Latitude 5440", purchasePrice: 650000, purchaseDate: "2026-03-15" },
    tests: [
      T.status(201),
      T.check("valeurs par défaut", [
        "pm.expect(body.data.status).to.eql('AVAILABLE');",
        "pm.expect(body.data.condition).to.eql('FONCTIONNEL');",
        "pm.expect(body.data.purchasePrice).to.eql(650000);",
        "pm.expect(body.data.category.id).to.eql(pm.collectionVariables.get('catId'));",
        "pm.expect(body.data).to.not.have.property('imageKey');",
      ]),
      T.set("eqId", "body.data.id"),
    ],
  }),
  req("Équipement : création par un RESPONSABLE → 201", "POST", "/equipments", {
    token: "responsableToken",
    body: { name: "Écran 24 pouces", serialNumber: "{{serial2}}", categoryId: "{{catId2}}" },
    tests: [T.status(201), T.set("eqId2", "body.data.id")],
  }),
  req("Équipement : numéro de série en doublon → 409", "POST", "/equipments", {
    token: "adminToken",
    body: { name: "Doublon", serialNumber: "{{serial1}}", categoryId: "{{catId}}" },
    tests: T.err(409, "SERIAL_NUMBER_ALREADY_EXISTS"),
  }),
  req("Équipement : création par un EMPLOYE → 403", "POST", "/equipments", {
    token: "employeToken",
    body: { name: "Interdit", serialNumber: "SN-INTERDIT", categoryId: "{{catId}}" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Équipement : création par un AUDITEUR → 403", "POST", "/equipments", {
    token: "auditeurToken",
    body: { name: "Interdit", serialNumber: "SN-INTERDIT2", categoryId: "{{catId}}" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Équipement : création sans jeton → 401", "POST", "/equipments", {
    body: { name: "Anonyme", serialNumber: "SN-ANON", categoryId: "{{catId}}" },
    tests: T.err(401, "UNAUTHORIZED"),
  }),
  req("Équipement : catégorie inexistante → 404", "POST", "/equipments", {
    token: "adminToken",
    body: { name: "Sans catégorie", serialNumber: "SN-NOCAT", categoryId: UNKNOWN_ID },
    tests: T.err(404, "CATEGORY_NOT_FOUND"),
  }),
  req("Équipement : nom trop court → 400", "POST", "/equipments", {
    token: "adminToken",
    body: { name: "A", serialNumber: "SN-COURT", categoryId: "{{catId}}" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Équipement : numéro de série trop court → 400", "POST", "/equipments", {
    token: "adminToken",
    body: { name: "Portable", serialNumber: "ab", categoryId: "{{catId}}" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Équipement : statut inconnu → 400", "POST", "/equipments", {
    token: "adminToken",
    body: { name: "Portable", serialNumber: "SN-STATUT", categoryId: "{{catId}}", status: "CASSE" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Équipement : dates incohérentes → 400 sur decommissionedAt", "POST", "/equipments", {
    token: "adminToken",
    body: { name: "Portable", serialNumber: "SN-DATES", categoryId: "{{catId}}", commissionedAt: "2025-06-01", decommissionedAt: "2025-01-01" },
    tests: [
      ...T.err(400, "VALIDATION_ERROR"),
      T.check("champ decommissionedAt en cause", ["pm.expect(JSON.stringify(body.error.details)).to.include('decommissionedAt');"]),
    ],
  }),
  req("Équipement : création directe en ASSIGNED refusée → 400", "POST", "/equipments", {
    token: "adminToken",
    body: { name: "Portable", serialNumber: "SN-ASSIGNED", categoryId: "{{catId}}", status: "ASSIGNED" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),

  // --- Équipements : statut et état ---
  req("Équipement : passage manuel à ASSIGNED refusé", "PATCH", "/equipments/{{eqId}}", {
    token: "adminToken",
    body: { status: "ASSIGNED" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Équipement : état NON_FONCTIONNEL indépendant du statut", "PATCH", "/equipments/{{eqId}}", {
    token: "adminToken",
    body: { condition: "NON_FONCTIONNEL" },
    tests: [T.status(200), T.check("état changé, statut inchangé", ["pm.expect(body.data.condition).to.eql('NON_FONCTIONNEL');", "pm.expect(body.data.status).to.eql('AVAILABLE');"])],
  }),
  req("Équipement : mise en maintenance", "PATCH", "/equipments/{{eqId}}", {
    token: "adminToken",
    body: { status: "IN_MAINTENANCE", condition: "FONCTIONNEL" },
    tests: [T.status(200), T.check("statut modifié", ["pm.expect(body.data.status).to.eql('IN_MAINTENANCE');"])],
  }),
  req("Équipement : dates de service cohérentes", "PATCH", "/equipments/{{eqId}}", {
    token: "adminToken",
    body: { status: "AVAILABLE", commissionedAt: "2026-04-01", decommissionedAt: "2026-12-31" },
    tests: [T.status(200)],
  }),
  req("Équipement : modifier seulement la mise hors service avant la mise en service → 400", "PATCH", "/equipments/{{eqId}}", {
    token: "adminToken",
    body: { decommissionedAt: "2026-01-01" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Équipement : modification par un EMPLOYE → 403", "PATCH", "/equipments/{{eqId}}", {
    token: "employeToken",
    body: { notes: "interdit" },
    tests: T.err(403, "FORBIDDEN"),
  }),

  // --- Équipements : consultation ---
  req("Équipement : détail par un EMPLOYE → 200", "GET", "/equipments/{{eqId}}", {
    token: "employeToken",
    tests: [T.status(200), T.check("détail", ["pm.expect(body.data.id).to.eql(pm.collectionVariables.get('eqId'));"])],
  }),
  req("Équipement inconnu → 404", "GET", `/equipments/${UNKNOWN_ID}`, { token: "employeToken", tests: T.err(404, "EQUIPMENT_NOT_FOUND") }),
  req("Équipement : filtre par statut AVAILABLE", "GET", "/equipments?status=AVAILABLE&limit=100", {
    token: "employeToken",
    tests: [T.status(200), T.check("uniquement disponibles", ["pm.expect(body.data.length).to.be.at.least(1);", "body.data.forEach(e => pm.expect(e.status).to.eql('AVAILABLE'));"])],
  }),
  req("Équipement : recherche par numéro de série", "GET", "/equipments?search={{serial1}}", {
    token: "employeToken",
    tests: [T.status(200), T.check("un seul résultat", ["pm.expect(body.data.length).to.eql(1);", "pm.expect(body.data[0].serialNumber).to.eql(pm.collectionVariables.get('serial1'));"])],
  }),
  req("Équipement : filtre par catégorie", "GET", "/equipments?categoryId={{catId2}}", {
    token: "employeToken",
    tests: [T.status(200), T.check("catégorie respectée", ["pm.expect(body.data.length).to.be.at.least(1);", "body.data.forEach(e => pm.expect(e.categoryId).to.eql(pm.collectionVariables.get('catId2')));"])],
  }),
  req("Équipement : filtre par fournisseur", "GET", "/equipments?supplierId={{supId}}", {
    token: "employeToken",
    tests: [T.status(200), T.check("fournisseur respecté", ["pm.expect(body.data.length).to.be.at.least(1);", "body.data.forEach(e => pm.expect(e.supplierId).to.eql(pm.collectionVariables.get('supId')));"])],
  }),
  req("Équipement : période d'ajout couvrant aujourd'hui", "GET", "/equipments?createdFrom=2000-01-01&createdTo=2999-12-31&limit=100", {
    token: "employeToken",
    tests: [T.status(200), T.check("tous les équipements créés", ["pm.expect(body.data.length).to.be.at.least(1);", "pm.expect(body.meta.total).to.be.at.least(body.data.length);"])],
  }),
  req("Équipement : période dans le passé lointain → aucun", "GET", "/equipments?createdFrom=1999-01-01&createdTo=1999-12-31", {
    token: "employeToken",
    tests: [T.status(200), T.check("liste vide", ["pm.expect(body.data).to.eql([]);", "pm.expect(body.meta.total).to.eql(0);"])],
  }),
  req("Équipement : période — fin avant début → 400", "GET", "/equipments?createdFrom=2026-03-20&createdTo=2026-03-10", { token: "employeToken", tests: T.err(400, "VALIDATION_ERROR") }),
  req("Équipement : période — date invalide → 400", "GET", "/equipments?createdFrom=hier", { token: "employeToken", tests: T.err(400, "VALIDATION_ERROR") }),
  req("Équipement : statut de filtre inconnu → 400", "GET", "/equipments?status=BIDON", { token: "employeToken", tests: T.err(400, "VALIDATION_ERROR") }),
  req("Équipement : recherche en lot par identifiants", "POST", "/equipments/lookup", {
    token: "employeToken",
    body: { ids: ["{{eqId}}", "{{eqId2}}", UNKNOWN_ID] },
    tests: [T.status(200), T.check("trouvés seulement", ["pm.expect(body.data.length).to.eql(2);"])],
  }),
  req("Équipement : recherche en lot sans identifiant → 400", "POST", "/equipments/lookup", { token: "employeToken", body: { ids: [] }, tests: T.err(400, "VALIDATION_ERROR") }),

  // --- Statut par lot ---
  req("Statut par lot : un identifiant inexistant est détaillé, l'autre est traité", "PATCH", "/equipments/status", {
    token: "adminToken",
    body: { ids: ["{{eqId2}}", UNKNOWN_ID], status: "IN_MAINTENANCE" },
    tests: [
      T.status(200),
      T.check("sort de chaque équipement", [
        "pm.expect(body.data.updated).to.eql(1);",
        "pm.expect(body.data.refused).to.eql(1);",
        "const refused = body.data.results.find(r => r.id !== pm.collectionVariables.get('eqId2'));",
        "pm.expect(refused.ok).to.eql(false);",
        "pm.expect(refused.code).to.eql('EQUIPMENT_NOT_FOUND');",
      ]),
    ],
  }),
  req("Statut par lot : l'équipement traité a bien changé", "GET", "/equipments/{{eqId2}}", {
    token: "adminToken",
    tests: [T.status(200), T.check("en maintenance", ["pm.expect(body.data.status).to.eql('IN_MAINTENANCE');"])],
  }),
  req("Statut par lot : ASSIGNED refusé → 400", "PATCH", "/equipments/status", {
    token: "adminToken",
    body: { ids: ["{{eqId2}}"], status: "ASSIGNED" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Statut par lot par un EMPLOYE → 403", "PATCH", "/equipments/status", {
    token: "employeToken",
    body: { ids: ["{{eqId2}}"], status: "RETIRED" },
    tests: T.err(403, "FORBIDDEN"),
  }),

  // --- Image (6.3) ---
  req("Image : faux fichier image refusé → 400 INVALID_IMAGE", "PUT", "/equipments/{{eqId}}/image", {
    token: "adminToken",
    form: [{ key: "file", src: "tests/postman/files/fake-image.png" }],
    tests: T.err(400, "INVALID_IMAGE"),
  }),
  req("Image : par un EMPLOYE → 403", "PUT", "/equipments/{{eqId}}/image", {
    token: "employeToken",
    form: [{ key: "file", src: "tests/postman/files/pixel.png" }],
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Image : valide → 200 avec URL stable", "PUT", "/equipments/{{eqId}}/image", {
    token: "adminToken",
    form: [{ key: "file", src: "tests/postman/files/pixel.png" }],
    tests: [T.status(200), T.check("URL d'image", ["pm.expect(body.data.imageUrl).to.be.a('string');"]), T.set("eqImageUrl", "body.data.imageUrl")],
  }),
  req("Image : servie par son URL", "GET", "{{eqImageUrl}}", {
    absolute: true,
    tests: [T.status(200), test("type image/png", ["pm.expect(pm.response.headers.get('Content-Type')).to.include('image/png');"])],
  }),

  // --- Suppressions ---
  req("Catégorie utilisée : suppression refusée → 409 avec décompte", "DELETE", "/categories/{{catId}}", {
    token: "adminToken",
    tests: [...T.err(409, "CATEGORY_IN_USE"), T.check("décompte des équipements", ["pm.expect(body.error.details.equipmentCount).to.eql(1);"])],
  }),
  req("Fournisseur utilisé : suppression refusée → 409", "DELETE", "/suppliers/{{supId}}", { token: "adminToken", tests: T.err(409, "SUPPLIER_IN_USE") }),
  req("Équipement : suppression par un EMPLOYE → 403", "DELETE", "/equipments/{{eqId2}}", { token: "employeToken", tests: T.err(403, "FORBIDDEN") }),
  req("Équipement : suppression → 200", "DELETE", "/equipments/{{eqId2}}", {
    token: "adminToken",
    tests: [T.status(200), T.check("supprimé", ["pm.expect(body.data.deleted).to.eql(true);"])],
  }),
  req("Équipement supprimé → 404", "GET", "/equipments/{{eqId2}}", { token: "adminToken", tests: T.err(404, "EQUIPMENT_NOT_FOUND") }),
  req("Catégorie vide : suppression → 200", "DELETE", "/categories/{{catId2}}", { token: "adminToken", tests: [T.status(200)] }),
]);

// ---------------------------------------------------------------------------------------------------------------
// assignments (7.4)
// ---------------------------------------------------------------------------------------------------------------
/** Crée un équipement disponible et mémorise son identifiant dans la variable `varName`. */
const makeEquipment = (label, varName) =>
  req(`Préparer : équipement ${label}`, "POST", "/equipments", {
    token: "adminToken",
    pre: uniq({ name: `${varName}Serial`, prefix: "AS-" }),
    body: { name: `Matériel ${label}`, serialNumber: `{{${varName}Serial}}`, categoryId: "{{asCatId}}" },
    tests: [T.status(201), T.set(varName, "body.data.id")],
  });
const assertStatus = (name, varName, expected) =>
  req(name, "GET", `/equipments/{{${varName}}}`, {
    token: "adminToken",
    tests: [T.status(200), T.check(`statut ${expected}`, [`pm.expect(body.data.status).to.eql(${JSON.stringify(expected)});`])],
  });

const assignments = folder("assignments", "Spec equipment-assignment : affectation, lot atomique, transfert, retour, résumé.", [
  req("Préparer : catégorie", "POST", "/categories", {
    token: "adminToken",
    pre: uniq({ name: "asCatName", prefix: "Affect-" }),
    body: { name: "{{asCatName}}" },
    tests: [T.status(201), T.set("asCatId", "body.data.id")],
  }),
  req("Préparer : département", "POST", "/departments", {
    token: "adminToken",
    pre: uniq({ name: "asDeptName", prefix: "Dept-Aff-" }),
    body: { name: "{{asDeptName}}" },
    tests: [T.status(201), T.set("asDeptId", "body.data.id")],
  }),
  req("Préparer : poste", "POST", "/positions", {
    token: "adminToken",
    body: { name: "Chef de projet", departmentId: "{{asDeptId}}" },
    tests: [T.status(201), T.set("asPosId", "body.data.id")],
  }),
  ...[["1", "asEq1"], ["2", "asEq2"], ["3", "asEq3"], ["4", "asEq4"], ["5", "asEq5"], ["6", "asEq6"], ["7", "asEq7"]].map(([l, v]) => makeEquipment(l, v)),

  // --- Affectation polymorphe ---
  req("Affecter à un utilisateur → 201, affectation ACTIVE enrichie", "POST", "/assignments", {
    token: "responsableToken",
    body: { equipmentId: "{{asEq1}}", assigneeType: "USER", assigneeId: "{{employeId}}", notes: "Poste de travail" },
    tests: [
      T.status(201),
      T.check("affectation active", [
        "pm.expect(body.data.status).to.eql('ACTIVE');",
        "pm.expect(body.data.equipmentName).to.eql('Matériel 1');",
        "pm.expect(body.data.assigneeName).to.be.a('string');",
      ]),
      T.set("asA1", "body.data.id"),
    ],
  }),
  assertStatus("L'équipement affecté est ASSIGNED", "asEq1", "ASSIGNED"),
  req("Affecter à un département → 201", "POST", "/assignments", {
    token: "adminToken",
    body: { equipmentId: "{{asEq2}}", assigneeType: "DEPARTMENT", assigneeId: "{{asDeptId}}" },
    tests: [T.status(201), T.set("asA2", "body.data.id")],
  }),
  req("Affecter à un poste → 201", "POST", "/assignments", {
    token: "adminToken",
    body: { equipmentId: "{{asEq3}}", assigneeType: "POSITION", assigneeId: "{{asPosId}}" },
    tests: [T.status(201), T.set("asA3", "body.data.id")],
  }),
  req("Équipement déjà affecté → 409 EQUIPMENT_NOT_AVAILABLE", "POST", "/assignments", {
    token: "responsableToken",
    body: { equipmentId: "{{asEq1}}", assigneeType: "USER", assigneeId: "{{auditeurId}}" },
    tests: T.err(409, "EQUIPMENT_NOT_AVAILABLE"),
  }),
  req("Seconde affectation simultanée simulée : toujours une seule active", "GET", "/assignments?equipmentId={{asEq1}}&status=ACTIVE", {
    token: "employeToken",
    tests: [T.status(200), T.check("une seule affectation active", ["pm.expect(body.data.length).to.eql(1);"])],
  }),
  req("Bénéficiaire inexistant → 404 BENEFICIARY_NOT_FOUND", "POST", "/assignments", {
    token: "adminToken",
    body: { equipmentId: "{{asEq4}}", assigneeType: "USER", assigneeId: UNKNOWN_ID },
    tests: T.err(404, "BENEFICIARY_NOT_FOUND"),
  }),
  req("Bénéficiaire désactivé → 409 BENEFICIARY_INACTIVE", "POST", "/assignments", {
    token: "adminToken",
    body: { equipmentId: "{{asEq4}}", assigneeType: "USER", assigneeId: "{{disId}}" },
    tests: T.err(409, "BENEFICIARY_INACTIVE"),
  }),
  assertStatus("Après refus, l'équipement garde son statut AVAILABLE", "asEq4", "AVAILABLE"),
  req("Équipement inexistant → 404", "POST", "/assignments", {
    token: "adminToken",
    body: { equipmentId: UNKNOWN_ID, assigneeType: "USER", assigneeId: "{{employeId}}" },
    tests: T.err(404, "EQUIPMENT_NOT_FOUND"),
  }),
  req("Type de bénéficiaire inconnu → 400", "POST", "/assignments", {
    token: "adminToken",
    body: { equipmentId: "{{asEq4}}", assigneeType: "GROUPE", assigneeId: "{{employeId}}" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),

  // --- Rôles ---
  req("Affectation par un AUDITEUR → 403", "POST", "/assignments", {
    token: "auditeurToken",
    body: { equipmentId: "{{asEq4}}", assigneeType: "USER", assigneeId: "{{employeId}}" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Affectation par un EMPLOYE → 403", "POST", "/assignments", {
    token: "employeToken",
    body: { equipmentId: "{{asEq4}}", assigneeType: "USER", assigneeId: "{{employeId}}" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Affectation sans jeton → 401", "POST", "/assignments", {
    body: { equipmentId: "{{asEq4}}", assigneeType: "USER", assigneeId: "{{employeId}}" },
    tests: T.err(401, "UNAUTHORIZED"),
  }),
  req("Lecture des affectations par un EMPLOYE → 200", "GET", "/assignments", { token: "employeToken", tests: [T.status(200)] }),

  // --- Affectation groupée ---
  req("Lot avec un équipement indisponible → 409 BULK_ASSIGNMENT_REFUSED", "POST", "/assignments/bulk", {
    token: "responsableToken",
    body: { equipmentIds: ["{{asEq4}}", "{{asEq1}}", "{{asEq5}}"], assigneeType: "USER", assigneeId: "{{auditeurId}}" },
    tests: [
      ...T.err(409, "BULK_ASSIGNMENT_REFUSED"),
      T.check("l'équipement refusé est détaillé", [
        "pm.expect(body.error.details.refused).to.have.length(1);",
        "pm.expect(body.error.details.refused[0].equipmentId).to.eql(pm.collectionVariables.get('asEq1'));",
        "pm.expect(body.error.details.refused[0].code).to.eql('EQUIPMENT_NOT_AVAILABLE');",
      ]),
    ],
  }),
  assertStatus("Lot refusé : le premier équipement n'a pas changé", "asEq4", "AVAILABLE"),
  assertStatus("Lot refusé : le dernier équipement n'a pas changé", "asEq5", "AVAILABLE"),
  req("Lot valide → 201, une affectation par équipement", "POST", "/assignments/bulk", {
    token: "responsableToken",
    body: { equipmentIds: ["{{asEq4}}", "{{asEq5}}", "{{asEq6}}"], assigneeType: "USER", assigneeId: "{{auditeurId}}" },
    tests: [T.status(201), T.check("trois affectations actives", ["pm.expect(body.data.count).to.eql(3);", "body.data.assignments.forEach(a => pm.expect(a.status).to.eql('ACTIVE'));"])],
  }),
  assertStatus("Lot valide : équipement ASSIGNED", "asEq5", "ASSIGNED"),
  req("Lot vide → 400", "POST", "/assignments/bulk", {
    token: "adminToken",
    body: { equipmentIds: [], assigneeType: "USER", assigneeId: "{{employeId}}" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),

  // --- Consultation ---
  req("Détail d'une affectation → 200 enrichi", "GET", "/assignments/{{asA1}}", {
    token: "employeToken",
    tests: [T.status(200), T.check("détail", ["pm.expect(body.data.id).to.eql(pm.collectionVariables.get('asA1'));", "pm.expect(body.data.serialNumber).to.be.a('string');"])],
  }),
  req("Détail inconnu → 404 ASSIGNMENT_NOT_FOUND", "GET", `/assignments/${UNKNOWN_ID}`, { token: "employeToken", tests: T.err(404, "ASSIGNMENT_NOT_FOUND") }),
  req("Liste filtrée par bénéficiaire", "GET", "/assignments?assigneeType=USER&assigneeId={{auditeurId}}&status=ACTIVE", {
    token: "employeToken",
    tests: [T.status(200), T.check("uniquement ce bénéficiaire", ["pm.expect(body.data.length).to.eql(3);", "body.data.forEach(a => pm.expect(a.assigneeId).to.eql(pm.collectionVariables.get('auditeurId')));"])],
  }),
  req("Résumé des affectations actives", "GET", "/assignments/active-summary", {
    token: "employeToken",
    tests: [T.status(200), T.check("une entrée par équipement affecté", [
      "const ids = body.data.map(s => s.equipmentId);",
      "pm.expect(new Set(ids).size).to.eql(ids.length);",
      "pm.expect(ids).to.include(pm.collectionVariables.get('asEq1'));",
      "pm.expect(body.data[0].assigneeName).to.be.a('string');",
    ])],
  }),

  // --- Suppressions bloquées par une affectation active (vérificateur inversé) ---
  req("Suppression d'un utilisateur affecté → 409 USER_HAS_ACTIVE_ASSIGNMENTS", "DELETE", "/users/{{employeId}}", {
    token: "adminToken",
    tests: T.err(409, "USER_HAS_ACTIVE_ASSIGNMENTS"),
  }),
  req("Suppression d'un département affecté → 409 DEPARTMENT_HAS_ACTIVE_ASSIGNMENTS", "DELETE", "/departments/{{asDeptId}}", {
    token: "adminToken",
    tests: T.err(409, "DEPARTMENT_HAS_ACTIVE_ASSIGNMENTS"),
  }),
  req("Suppression d'un poste affecté → 409 POSITION_HAS_ACTIVE_ASSIGNMENTS", "DELETE", "/positions/{{asPosId}}", {
    token: "adminToken",
    tests: T.err(409, "POSITION_HAS_ACTIVE_ASSIGNMENTS"),
  }),
  req("Suppression d'un équipement affecté → 409 EQUIPMENT_HAS_ACTIVE_ASSIGNMENT", "DELETE", "/equipments/{{asEq1}}", {
    token: "adminToken",
    tests: T.err(409, "EQUIPMENT_HAS_ACTIVE_ASSIGNMENT"),
  }),
  req("Statut manuel d'un équipement affecté refusé → 409", "PATCH", "/equipments/{{asEq1}}", {
    token: "adminToken",
    body: { status: "AVAILABLE" },
    tests: T.err(409, "EQUIPMENT_ASSIGNED"),
  }),

  // --- Transfert ---
  req("Transfert par un AUDITEUR → 403", "POST", "/assignments/{{asA1}}/transfer", {
    token: "auditeurToken",
    body: { toUserId: "{{responsableId}}" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Transfert vers un utilisateur inactif → 409", "POST", "/assignments/{{asA1}}/transfer", {
    token: "responsableToken",
    body: { toUserId: "{{disId}}" },
    tests: T.err(409, "BENEFICIARY_INACTIVE"),
  }),
  req("Transfert réussi → nouvelle affectation ACTIVE pour le destinataire", "POST", "/assignments/{{asA1}}/transfer", {
    token: "responsableToken",
    body: { toUserId: "{{auditeurId}}", reason: "Changement de poste" },
    tests: [
      T.status(200),
      T.check("nouvelle affectation", ["pm.expect(body.data.status).to.eql('ACTIVE');", "pm.expect(body.data.assigneeId).to.eql(pm.collectionVariables.get('auditeurId'));"]),
      T.set("asA1b", "body.data.id"),
    ],
  }),
  req("L'ancienne affectation est TRANSFERRED", "GET", "/assignments/{{asA1}}", {
    token: "employeToken",
    tests: [T.status(200), T.check("transférée", ["pm.expect(body.data.status).to.eql('TRANSFERRED');"])],
  }),
  assertStatus("Après transfert, l'équipement reste ASSIGNED", "asEq1", "ASSIGNED"),
  req("Transférer une affectation déjà transférée → 409 ASSIGNMENT_NOT_ACTIVE", "POST", "/assignments/{{asA1}}/transfer", {
    token: "responsableToken",
    body: { toUserId: "{{responsableId}}" },
    tests: T.err(409, "ASSIGNMENT_NOT_ACTIVE"),
  }),

  // --- Retour ---
  req("Retour avec condition inconnue → 400", "POST", "/assignments/{{asA1b}}/return", {
    token: "responsableToken",
    body: { condition: "CASSE" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Retour par un EMPLOYE → 403", "POST", "/assignments/{{asA1b}}/return", {
    token: "employeToken",
    body: { condition: "GOOD" },
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Retour en bon état → AVAILABLE", "POST", "/assignments/{{asA1b}}/return", {
    token: "responsableToken",
    body: { condition: "GOOD", notes: "RAS" },
    tests: [T.status(200), T.check("retournée", ["pm.expect(body.data.status).to.eql('RETURNED');", "pm.expect(body.data.returnRecord.condition).to.eql('GOOD');"])],
  }),
  assertStatus("Retour GOOD : l'équipement est AVAILABLE", "asEq1", "AVAILABLE"),
  req("Double retour → 409 ASSIGNMENT_ALREADY_RETURNED", "POST", "/assignments/{{asA1b}}/return", {
    token: "responsableToken",
    body: { condition: "GOOD" },
    tests: T.err(409, "ASSIGNMENT_ALREADY_RETURNED"),
  }),
  req("Retour d'une affectation transférée → 409 ASSIGNMENT_NOT_ACTIVE", "POST", "/assignments/{{asA1}}/return", {
    token: "responsableToken",
    body: { condition: "GOOD" },
    tests: T.err(409, "ASSIGNMENT_NOT_ACTIVE"),
  }),
  req("Retour endommagé → IN_MAINTENANCE", "POST", "/assignments/{{asA2}}/return", {
    token: "responsableToken",
    body: { condition: "DAMAGED", notes: "Charnière cassée" },
    tests: [T.status(200)],
  }),
  assertStatus("Retour DAMAGED : l'équipement est IN_MAINTENANCE", "asEq2", "IN_MAINTENANCE"),
  req("Retour perdu → IN_MAINTENANCE", "POST", "/assignments/{{asA3}}/return", {
    token: "adminToken",
    body: { condition: "LOST" },
    tests: [T.status(200)],
  }),
  assertStatus("Retour LOST : l'équipement est IN_MAINTENANCE", "asEq3", "IN_MAINTENANCE"),
  req("L'équipement retourné peut être affecté de nouveau", "POST", "/assignments", {
    token: "responsableToken",
    body: { equipmentId: "{{asEq1}}", assigneeType: "USER", assigneeId: "{{responsableId}}" },
    tests: [T.status(201)],
  }),
  req("Suppression du département libéré d'affectation → 200", "DELETE", "/departments/{{asDeptId}}", {
    token: "adminToken",
    tests: [T.status(200)],
  }),
]);

// ---------------------------------------------------------------------------------------------------------------
// import-export (8.5)
// ---------------------------------------------------------------------------------------------------------------
const FILES = "tests/postman/files";
const upload = (src, extra = []) => [{ key: "file", src: `${FILES}/${src}` }, ...extra];

const importExport = folder("import-export", "Spec equipment-import-export : aperçu, import tout ou rien, bénéficiaire, catégories, export.", [
  req("Aperçu : décrit l'import sans rien enregistrer → 200", "POST", "/equipments/import/preview", {
    token: "responsableToken",
    form: upload("import-inventory.csv"),
    tests: [
      T.status(200),
      T.check("en-tête en ligne 5 sous un titre, lignes parasites ignorées", [
        "pm.expect(body.data.headerRow).to.eql(5);",
        "pm.expect(body.data.ignoredRowCount).to.eql(4);",
        "pm.expect(body.data.willCreate).to.eql(6);",
        "pm.expect(body.data.errors).to.eql([]);",
        "pm.expect(body.data.mapping.purchaseDate).to.eql(\"DATE D'ACQUISITION\");",
      ]),
    ],
  }),
  req("Aperçu : aucune catégorie n'a été créée", "GET", "/categories?search=CLIMATISEUR-PM", {
    token: "adminToken",
    tests: [T.status(200), T.check("rien d'enregistré", ["pm.expect(body.data).to.have.length(0);"])],
  }),
  req("Aperçu : un fichier invalide liste les erreurs par ligne", "POST", "/equipments/import/preview", {
    token: "responsableToken",
    form: upload("import-invalid.csv"),
    tests: [T.status(200), T.check("erreur à la ligne 5", ["pm.expect(body.data.errors).to.eql([{ row: 5, message: \"Date d'achat invalide\" }]);"])],
  }),
  req("Import refusé en bloc : une date illisible → 400 IMPORT_REJECTED", "POST", "/equipments/import", {
    token: "responsableToken",
    form: upload("import-invalid.csv"),
    tests: [
      ...T.err(400, "IMPORT_REJECTED"),
      T.check("ligne et cause indiquées", ["pm.expect(body.error.details.errors[0].row).to.eql(5);", "pm.expect(body.error.details.errors[0].message).to.include('Date');"]),
    ],
  }),
  req("Import refusé : rien n'a été créé", "GET", "/categories?search=REFUSEE-PM", {
    token: "adminToken",
    tests: [T.status(200), T.check("aucune catégorie", ["pm.expect(body.data).to.have.length(0);"])],
  }),
  req("Import d'un PDF → 400 INVALID_FILE_FORMAT", "POST", "/equipments/import", {
    token: "responsableToken",
    form: upload("not-a-sheet.pdf"),
    tests: T.err(400, "INVALID_FILE_FORMAT"),
  }),
  req("Import sans fichier → 400", "POST", "/equipments/import", { token: "responsableToken", tests: T.err(400, "VALIDATION_ERROR") }),
  req("Import par un EMPLOYE → 403", "POST", "/equipments/import", { token: "employeToken", form: upload("import-inventory.csv"), tests: T.err(403, "FORBIDDEN") }),
  req("Import par un AUDITEUR → 403", "POST", "/equipments/import", { token: "auditeurToken", form: upload("import-inventory.csv"), tests: T.err(403, "FORBIDDEN") }),
  req("Import sans jeton → 401", "POST", "/equipments/import", { form: upload("import-inventory.csv"), tests: T.err(401, "UNAUTHORIZED") }),
  req("Mapping invalide → 400", "POST", "/equipments/import", {
    token: "responsableToken",
    form: upload("import-inventory.csv", [{ key: "mapping", value: JSON.stringify({ Colonne: "champInconnu" }) }]),
    tests: T.err(400, "VALIDATION_ERROR"),
  }),

  req("Import valide → 201 avec rapport complet", "POST", "/equipments/import", {
    token: "responsableToken",
    form: upload("import-inventory.csv"),
    tests: [
      T.status(201),
      T.check("compteurs du rapport", [
        "pm.expect(body.data.created).to.eql(6);",
        "pm.expect(body.data.ignoredRows).to.eql(4);",
        "pm.expect(body.data.headerRow).to.eql(5);",
        "pm.expect(body.data.assigned).to.eql(1);",
        "pm.expect(body.data.unassigned).to.have.length(1);",
        "pm.expect(body.data.unassigned[0].assigneeName).to.eql('Inconnu Personne');",
        "pm.expect(body.data.unassigned[0].reason).to.be.a('string');",
      ]),
    ],
  }),
  req("Import : la catégorie de la ligne a reçu ses équipements (quantité N = 3)", "GET", "/categories?search=CHAISE-PM", {
    token: "employeToken",
    tests: [T.status(200), T.check("trois chaises", ["pm.expect(body.data[0].equipmentCount).to.eql(3);"])],
  }),
  req("Import : les équipements sans numéro de série sont à compléter", "GET", "/equipments?status=A_COMPLETER&limit=100", {
    token: "responsableToken",
    tests: [T.status(200), T.check("statut A_COMPLETER et numéro temporaire", [
      "const mine = body.data.filter(e => e.category.name.endsWith('-PM'));",
      "pm.expect(mine.length).to.be.at.least(5);",
      "mine.forEach(e => pm.expect(e.serialNumber).to.match(/^TMP-/));",
    ])],
  }),
  req("Import : le montant en FCFA est lu en prix unitaire", "GET", "/equipments?search=CHAISE-PM&limit=100", {
    token: "responsableToken",
    tests: [T.status(200), T.check("19 500 par chaise", ["const chairs = body.data.filter(e => e.category.name === 'CHAISE-PM');", "pm.expect(chairs).to.have.length(3);", "chairs.forEach(e => pm.expect(e.purchasePrice).to.eql(19500));"])],
  }),
  req("Import : le bénéficiaire reconnu a reçu l'équipement", "GET", "/assignments?assigneeId={{employeId}}&status=ACTIVE&limit=100", {
    token: "employeToken",
    tests: [T.status(200), T.check("climatiseur affecté automatiquement", [
      "const auto = body.data.filter(a => a.notes && a.notes.includes('automatique'));",
      "pm.expect(auto).to.have.length(1);",
      "pm.expect(auto[0].equipmentName).to.eql('LG HS-C1865SA4');",
      "pm.expect(auto[0].status).to.eql('ACTIVE');",
    ])],
  }),
  req("Rejouer le même import : numéros de série temporaires, aucun conflit → 201", "POST", "/equipments/import", {
    token: "adminToken",
    form: upload("import-inventory.csv"),
    tests: [T.status(201), T.check("six nouveaux équipements", ["pm.expect(body.data.created).to.eql(6);"])],
  }),

  // --- Catégories ---
  req("Import de catégories par un RESPONSABLE → 403", "POST", "/categories/import", {
    token: "responsableToken",
    form: upload("categories.csv"),
    tests: T.err(403, "FORBIDDEN"),
  }),
  req("Import de catégories : créées et doublon du fichier compté", "POST", "/categories/import", {
    token: "adminToken",
    form: upload("categories.csv"),
    tests: [T.status(201), T.check("rapport", [
      "pm.expect(body.data.created).to.eql(2);",
      "pm.expect(body.data.existing).to.eql(0);",
      "pm.expect(body.data.duplicatesInFile).to.eql(1);",
      "pm.expect(body.data.errors).to.eql([]);",
    ])],
  }),
  req("Import de catégories rejoué : déjà existantes, laissées inchangées", "POST", "/categories/import", {
    token: "adminToken",
    form: upload("categories.csv"),
    tests: [T.status(201), T.check("rien de créé", ["pm.expect(body.data.created).to.eql(0);", "pm.expect(body.data.existing).to.eql(2);"])],
  }),
  req("Import de catégories : une ligne invalide refuse tout → 400", "POST", "/categories/import", {
    token: "adminToken",
    form: upload("categories-invalid.csv"),
    tests: T.err(400, "IMPORT_REJECTED"),
  }),
  req("Import de catégories : la catégorie valide du fichier refusé n'existe pas", "GET", "/categories?search=Valide-PM", {
    token: "adminToken",
    tests: [T.status(200), T.check("aucune", ["pm.expect(body.data).to.have.length(0);"])],
  }),

  // --- Export ---
  req("Export CSV avec bénéficiaire actuel", "GET", "/equipments/export?format=csv", {
    token: "responsableToken",
    tests: [
      T.status(200),
      test("fichier CSV téléchargeable", [
        "pm.expect(pm.response.headers.get('Content-Type')).to.include('text/csv');",
        "pm.expect(pm.response.headers.get('Content-Disposition')).to.include('attachment');",
      ]),
      test("équipements et bénéficiaire présents", [
        "const text = pm.response.text();",
        "pm.expect(text).to.include('Numéro de série');",
        "pm.expect(text).to.include('HS-C1865SA4');",
        "pm.expect(text).to.include('employe Test');",
      ]),
    ],
  }),
  req("Export filtré par statut ASSIGNED", "GET", "/equipments/export?format=csv&status=ASSIGNED", {
    token: "responsableToken",
    tests: [
      T.status(200),
      test("uniquement les équipements affectés", [
        "const lines = pm.response.text().split(/\\r?\\n/).filter(l => l.trim().length > 0);",
        "const dataLines = lines.slice(1);",
        "pm.expect(dataLines.length).to.be.at.least(1);",
        "dataLines.forEach(l => pm.expect(l).to.include(';ASSIGNED;'));",
        "pm.expect(pm.response.text()).to.not.include('CLAVIER-PM');",
      ]),
    ],
  }),
  req("Export Excel par défaut", "GET", "/equipments/export", {
    token: "adminToken",
    tests: [T.status(200), test("type Excel", ["pm.expect(pm.response.headers.get('Content-Type')).to.include('spreadsheetml');"])],
  }),
  req("Export par un EMPLOYE → 403", "GET", "/equipments/export", { token: "employeToken", tests: T.err(403, "FORBIDDEN") }),
  req("Export : format inconnu → 400", "GET", "/equipments/export?format=pdf", { token: "adminToken", tests: T.err(400, "VALIDATION_ERROR") }),
]);

// ---------------------------------------------------------------------------------------------------------------
// inventories (9.1)
// ---------------------------------------------------------------------------------------------------------------
const inventories = folder("inventories", "Spec inventory-campaigns : campagne, ajout, pointage, clôture, droits.", [
  makeEquipment("inventaire 1", "invEq1"),
  makeEquipment("inventaire 2", "invEq2"),
  makeEquipment("inventaire 3", "invEq3"),
  req("Création par un AUDITEUR → 201 IN_PROGRESS", "POST", "/inventories", {
    token: "auditeurToken",
    pre: uniq({ name: "invTitle", prefix: "Inventaire T4 " }),
    body: { title: "{{invTitle}}" },
    tests: [
      T.status(201),
      T.check("campagne en cours", ["pm.expect(body.data.status).to.eql('IN_PROGRESS');", "pm.expect(body.data.createdById).to.eql(pm.collectionVariables.get('auditeurId'));", "pm.expect(body.data.startedAt).to.be.a('string');"]),
      T.set("invId", "body.data.id"),
    ],
  }),
  req("Création par un EMPLOYE → 403", "POST", "/inventories", { token: "employeToken", body: { title: "Interdit" }, tests: T.err(403, "FORBIDDEN") }),
  req("Création sans jeton → 401", "POST", "/inventories", { body: { title: "Anonyme" }, tests: T.err(401, "UNAUTHORIZED") }),
  req("Création avec un titre trop court → 400", "POST", "/inventories", { token: "auditeurToken", body: { title: "ab" }, tests: T.err(400, "VALIDATION_ERROR") }),
  req("Lecture des inventaires par un EMPLOYE → 403", "GET", "/inventories", { token: "employeToken", tests: T.err(403, "FORBIDDEN") }),
  req("Lecture des inventaires par un AUDITEUR → 200", "GET", "/inventories", {
    token: "auditeurToken",
    tests: [T.status(200), T.check("liste avec totaux", ["pm.expect(body.data.length).to.be.at.least(1);", "pm.expect(body.data[0].totals).to.include.keys('total', 'found', 'missing', 'verified', 'otherLocation', 'notFound', 'unverified');"])],
  }),

  req("Ajout de deux équipements → 201", "POST", "/inventories/{{invId}}/items", {
    token: "auditeurToken",
    body: { equipmentIds: ["{{invEq1}}", "{{invEq2}}"] },
    tests: [T.status(201), T.check("deux lignes", ["pm.expect(body.data.added).to.eql(2);"])],
  }),
  req("Ajout d'un équipement déjà présent → 409", "POST", "/inventories/{{invId}}/items", {
    token: "auditeurToken",
    body: { equipmentIds: ["{{invEq2}}"] },
    tests: T.err(409, "INVENTORY_ITEM_ALREADY_EXISTS"),
  }),
  req("Ajout d'un lot mêlant nouveau et déjà présent : rien n'est ajouté", "POST", "/inventories/{{invId}}/items", {
    token: "auditeurToken",
    body: { equipmentIds: ["{{invEq3}}", "{{invEq1}}"] },
    tests: T.err(409, "INVENTORY_ITEM_ALREADY_EXISTS"),
  }),
  req("Ajout d'un équipement inexistant → 404", "POST", "/inventories/{{invId}}/items", {
    token: "auditeurToken",
    body: { equipmentIds: [UNKNOWN_ID] },
    tests: T.err(404, "EQUIPMENT_NOT_FOUND"),
  }),
  req("Ajout par un EMPLOYE → 403", "POST", "/inventories/{{invId}}/items", { token: "employeToken", body: { equipmentIds: ["{{invEq3}}"] }, tests: T.err(403, "FORBIDDEN") }),
  req("Ajout au troisième équipement (le lot refusé n'avait rien ajouté) → 201", "POST", "/inventories/{{invId}}/items", {
    token: "responsableToken",
    body: { equipmentIds: ["{{invEq3}}"] },
    tests: [T.status(201)],
  }),
  req("Campagne inconnue → 404", "GET", `/inventories/${UNKNOWN_ID}`, { token: "auditeurToken", tests: T.err(404, "INVENTORY_NOT_FOUND") }),

  req("Détail : trois lignes « non trouvé », totaux manquants = 3", "GET", "/inventories/{{invId}}", {
    token: "auditeurToken",
    tests: [
      T.status(200),
      T.check("lignes et totaux", [
        "pm.expect(body.data.items).to.have.length(3);",
        "body.data.items.forEach(i => pm.expect(i.found).to.eql(false));",
        "pm.expect(body.data.totals).to.include({ total: 3, found: 0, missing: 3, verified: 0, otherLocation: 0, notFound: 0, unverified: 3 });",
        "pm.expect(body.data.items[0].equipmentName).to.be.a('string');",
      ]),
      T.set("invItem1", "body.data.items[0].id"),
      T.set("invItem2", "body.data.items[1].id"),
    ],
  }),

  req("Pointage : équipement trouvé avec une note", "PATCH", "/inventories/{{invId}}/items/{{invItem1}}", {
    token: "auditeurToken",
    body: { found: true, note: "Vu en salle A" },
    tests: [T.status(200), T.check("trouvé et daté", ["pm.expect(body.data.found).to.eql(true);", "pm.expect(body.data.checkedAt).to.be.a('string');", "pm.expect(body.data.note).to.eql('Vu en salle A');"])],
  }),
  req("Pointage : champ « found » manquant → 400", "PATCH", "/inventories/{{invId}}/items/{{invItem1}}", { token: "auditeurToken", body: { note: "x" }, tests: T.err(400, "VALIDATION_ERROR") }),
  req("Pointage par un EMPLOYE → 403", "PATCH", "/inventories/{{invId}}/items/{{invItem1}}", { token: "employeToken", body: { found: true }, tests: T.err(403, "FORBIDDEN") }),
  req("Pointage d'une ligne inconnue → 404", "PATCH", `/inventories/{{invId}}/items/${UNKNOWN_ID}`, { token: "auditeurToken", body: { found: true }, tests: T.err(404, "INVENTORY_ITEM_NOT_FOUND") }),
  req("Détail : totaux trouvés = 1, manquants = 2", "GET", "/inventories/{{invId}}", {
    token: "responsableToken",
    tests: [T.status(200), T.check("totaux mis à jour", ["pm.expect(body.data.totals).to.include({ total: 3, found: 1, missing: 2 });"])],
  }),

  req("Clôture par un AUDITEUR → 403", "POST", "/inventories/{{invId}}/close", { token: "auditeurToken", tests: T.err(403, "FORBIDDEN") }),
  req("Clôture par un RESPONSABLE → 200 COMPLETED avec date de fin", "POST", "/inventories/{{invId}}/close", {
    token: "responsableToken",
    tests: [
      T.status(200),
      T.check("campagne clôturée", ["pm.expect(body.data.status).to.eql('COMPLETED');", "pm.expect(body.data.endedAt).to.be.a('string');", "pm.expect(body.data.totals.total).to.eql(3);"]),
    ],
  }),
  req("Pointage après clôture → 409 INVENTORY_CLOSED", "PATCH", "/inventories/{{invId}}/items/{{invItem2}}", {
    token: "auditeurToken",
    body: { found: true },
    tests: T.err(409, "INVENTORY_CLOSED"),
  }),
  req("Ajout après clôture → 409 INVENTORY_CLOSED", "POST", "/inventories/{{invId}}/items", {
    token: "auditeurToken",
    body: { equipmentIds: ["{{asEq7}}"] },
    tests: T.err(409, "INVENTORY_CLOSED"),
  }),
  req("Seconde clôture → 409 INVENTORY_CLOSED", "POST", "/inventories/{{invId}}/close", { token: "adminToken", tests: T.err(409, "INVENTORY_CLOSED") }),
  req("Filtre par statut COMPLETED", "GET", "/inventories?status=COMPLETED", {
    token: "adminToken",
    tests: [T.status(200), T.check("toutes clôturées", ["pm.expect(body.data.length).to.be.at.least(1);", "body.data.forEach(i => pm.expect(i.status).to.eql('COMPLETED'));"])],
  }),
]);

// ---------------------------------------------------------------------------------------------------------------
// dashboard (9.2) — exécuté juste après « setup », avant que les autres dossiers ne créent des équipements
// ---------------------------------------------------------------------------------------------------------------
const kpiCheck = (name, token, lines, extra = []) =>
  req(name, "GET", "/dashboard/kpis", { token, tests: [T.status(200), T.success(), T.check(name, lines), ...extra] });

// ---------------------------------------------------------------------------------------------------------------
// inventory-tracking — numéro d'inventaire, campagne par service, résultats détaillés, fantômes
// (specs equipment-inventory-number et physical-inventory-tracking)
// ---------------------------------------------------------------------------------------------------------------
const inventoryTracking = folder("inventory-tracking", "Numéro d'inventaire, campagne par service, pointage avec localisation, équipements fantômes.", [
  makeEquipment("suivi", "trkEq"),
  req("Le numéro d'inventaire est attribué à la création (INV-xxxx) et ne fuit pas la séquence interne", "GET", "/equipments/{{trkEq}}", {
    token: "adminToken",
    tests: [
      T.status(200),
      T.check("numéro formaté", ["pm.expect(body.data.inventoryNumber).to.match(/^INV-\\d{4,}$/);", "pm.expect(body.data).to.not.have.property('inventorySeq');", "pm.collectionVariables.set('trkNumber', body.data.inventoryNumber);"]),
    ],
  }),
  req("Un numéro envoyé par le client est ignoré", "POST", "/equipments", {
    token: "adminToken",
    pre: uniq({ name: "trkEq2Serial", prefix: "TRK-" }),
    body: { name: "Matériel suivi 2", serialNumber: "{{trkEq2Serial}}", categoryId: "{{asCatId}}", inventoryNumber: "INV-9999" },
    tests: [T.status(201), T.check("numéro attribué par le serveur", ["pm.expect(body.data.inventoryNumber).to.not.eql('INV-9999');"])],
  }),
  req("Recherche par numéro d'inventaire → 200", "GET", "/equipments/by-inventory-number/{{trkNumber}}", {
    token: "employeToken",
    tests: [T.status(200), T.check("même équipement", ["pm.expect(body.data.id).to.eql(pm.collectionVariables.get('trkEq'));"])],
  }),
  req("Numéro inconnu → 404 EQUIPMENT_NOT_FOUND", "GET", "/equipments/by-inventory-number/INV-999999", { token: "adminToken", tests: T.err(404, "EQUIPMENT_NOT_FOUND") }),
  req("Numéro mal formé → même 404", "GET", "/equipments/by-inventory-number/pas-un-numero", { token: "adminToken", tests: T.err(404, "EQUIPMENT_NOT_FOUND") }),
  req("Recherche par numéro sans jeton → 401", "GET", "/equipments/by-inventory-number/{{trkNumber}}", { tests: T.err(401, "UNAUTHORIZED") }),
  req("La recherche textuelle trouve l'équipement par son numéro", "GET", "/equipments?search={{trkNumber}}", {
    token: "adminToken",
    tests: [T.status(200), T.check("présent", ["pm.expect(body.data.map((e) => e.id)).to.include(pm.collectionVariables.get('trkEq'));"])],
  }),
  req("La fiche publique porte le numéro d'inventaire", "GET", "/public/equipments/{{trkEq}}", {
    tests: [T.status(200), T.check("numéro public", ["pm.expect(body.data.inventoryNumber).to.eql(pm.collectionVariables.get('trkNumber'));"])],
  }),

  req("Préparer : département du suivi", "POST", "/departments", {
    token: "adminToken",
    pre: uniq({ name: "trkDeptName", prefix: "Dept-Suivi-" }),
    body: { name: "{{trkDeptName}}" },
    tests: [T.status(201), T.set("trkDeptId", "body.data.id")],
  }),
  req("Préparer : affecter l'équipement au département", "POST", "/assignments", {
    token: "responsableToken",
    body: { equipmentId: "{{trkEq}}", assigneeType: "DEPARTMENT", assigneeId: "{{trkDeptId}}" },
    tests: [T.status(201)],
  }),
  req("Campagne par service : les équipements du département sont ajoutés → 201", "POST", "/inventories", {
    token: "auditeurToken",
    pre: uniq({ name: "trkInvTitle", prefix: "Inventaire service " }),
    body: { title: "{{trkInvTitle}}", departmentId: "{{trkDeptId}}" },
    tests: [
      T.status(201),
      T.check("une ligne attendue", ["pm.expect(body.data.departmentId).to.eql(pm.collectionVariables.get('trkDeptId'));", "pm.expect(body.data.totals.total).to.eql(1);"]),
      T.set("trkInvId", "body.data.id"),
    ],
  }),
  req("Campagne par service : département inconnu → 404", "POST", "/inventories", {
    token: "auditeurToken",
    body: { title: "Service inconnu", departmentId: UNKNOWN_ID },
    tests: T.err(404, "DEPARTMENT_NOT_FOUND"),
  }),
  req("Campagne par service : identifiant mal formé → 400", "POST", "/inventories", {
    token: "auditeurToken",
    body: { title: "Service mal formé", departmentId: "pas-un-uuid" },
    tests: T.err(400, "VALIDATION_ERROR"),
  }),
  req("Détail de la campagne : ligne non vérifiée avec son numéro d'inventaire", "GET", "/inventories/{{trkInvId}}", {
    token: "auditeurToken",
    tests: [
      T.status(200),
      T.check("ligne non vérifiée", [
        "pm.expect(body.data.items).to.have.length(1);",
        "pm.expect(body.data.items[0].result).to.eql('UNVERIFIED');",
        "pm.expect(body.data.items[0].inventoryNumber).to.eql(pm.collectionVariables.get('trkNumber'));",
        "pm.collectionVariables.set('trkItemId', body.data.items[0].id);",
      ]),
    ],
  }),
  req("Pointage trouvé dans une autre localisation → OTHER_LOCATION", "PATCH", "/inventories/{{trkInvId}}/items/{{trkItemId}}", {
    token: "auditeurToken",
    body: { found: true, foundLocation: "Salle de réunion B" },
    tests: [T.status(200)],
  }),
  req("Totaux détaillés après pointage", "GET", "/inventories/{{trkInvId}}", {
    token: "auditeurToken",
    tests: [
      T.status(200),
      T.check("autre localisation", [
        "pm.expect(body.data.items[0].result).to.eql('OTHER_LOCATION');",
        "pm.expect(body.data.items[0].foundLocation).to.eql('Salle de réunion B');",
        "pm.expect(body.data.totals).to.include({ total: 1, found: 1, otherLocation: 1, verified: 0, notFound: 0, unverified: 0 });",
      ]),
    ],
  }),
  req("Clôture de la campagne par service → 200", "POST", "/inventories/{{trkInvId}}/close", { token: "responsableToken", tests: [T.status(200)] }),

  req("Fantômes : lecture par un AUDITEUR → 200", "GET", "/inventories/ghosts", {
    token: "auditeurToken",
    tests: [T.status(200), T.check("liste", ["pm.expect(body.data).to.be.an('array');", "body.data.forEach((g) => pm.expect(g).to.include.keys('equipmentId', 'inventoryNumber', 'reason'));"])],
  }),
  req("Fantômes : délai réglable (?months=1) → 200", "GET", "/inventories/ghosts?months=1", { token: "responsableToken", tests: [T.status(200)] }),
  req("Fantômes : délai invalide → 400", "GET", "/inventories/ghosts?months=0", { token: "auditeurToken", tests: T.err(400, "VALIDATION_ERROR") }),
  req("Fantômes : EMPLOYE → 403", "GET", "/inventories/ghosts", { token: "employeToken", tests: T.err(403, "FORBIDDEN") }),
  req("Fantômes : sans jeton → 401", "GET", "/inventories/ghosts", { tests: T.err(401, "UNAUTHORIZED") }),
  req("Vue d'ensemble : la somme des groupes égale le total, valeur et classement présents", "GET", "/dashboard/kpis", {
    token: "employeToken",
    tests: [
      T.status(200),
      T.check("groupes disjoints", [
        "const o = body.data.overview;",
        "pm.expect(Object.keys(o.situation).sort()).to.eql(['broken', 'inMaintenance', 'inService', 'inStock', 'retired', 'toComplete']);",
        "pm.expect(Object.values(o.situation).reduce((a, b) => a + b, 0)).to.eql(body.data.equipments.total);",
      ]),
      T.check("valeur du parc", ["const v = body.data.overview.parkValue;", "pm.expect(v.total).to.be.a('number');", "pm.expect(v.currency).to.eql('FCFA');", "pm.expect(v.pricedCount + v.unpricedCount).to.be.at.most(body.data.equipments.total);"]),
      T.check("top des services", ["const top = body.data.overview.topDepartments;", "pm.expect(top.length).to.be.at.most(5);", "for (let i = 1; i < top.length; i++) pm.expect(top[i - 1].count).to.be.at.least(top[i].count);"]),
    ],
  }),
  req("Vue d'ensemble : sans jeton → 401", "GET", "/dashboard/kpis", { tests: T.err(401, "UNAUTHORIZED") }),
  req("Tableau de bord : compteur de fantômes pour un AUDITEUR", "GET", "/dashboard/kpis", {
    token: "auditeurToken",
    tests: [T.status(200), T.check("compteur présent", ["pm.expect(body.data.inventories.ghostEquipments).to.be.a('number');"])],
  }),
  req("Tableau de bord : pas de compteur de fantômes pour un EMPLOYE", "GET", "/dashboard/kpis", {
    token: "employeToken",
    tests: [T.status(200), T.check("compteur absent", ["pm.expect(body.data.inventories).to.not.have.property('ghostEquipments');"])],
  }),
]);

const dashboard = folder("dashboard", "Spec equipment-dashboard : agrégation SQL à chaque lecture, cohérence immédiate, base vide.", [
  kpiCheck("Base vide : totaux à zéro et répartitions vides", "employeToken", [
    "pm.expect(body.data.equipments.total).to.eql(0);",
    "pm.expect(body.data.equipments.byStatus).to.eql({});",
    "pm.expect(body.data.equipments.byCategory).to.eql([]);",
    "pm.expect(body.data.assignments.active).to.eql(0);",
    "pm.expect(body.data.assignments.byAssigneeType).to.eql({ USER: 0, DEPARTMENT: 0, POSITION: 0 });",
  ]),
  req("Sans jeton → 401", "GET", "/dashboard/kpis", { tests: T.err(401, "UNAUTHORIZED") }),
  ...ROLES.map(([key, role]) =>
    req(`Lecture par ${role} → 200`, "GET", "/dashboard/kpis", { token: `${key}Token`, tests: [T.status(200)] }),
  ),
  req("Libellés lisibles présents", "GET", "/dashboard/kpis", {
    token: "employeToken",
    tests: [T.status(200), T.check("libellés", ["pm.expect(body.data.labels.status.AVAILABLE).to.eql('Disponible');", "pm.expect(body.data.labels.assigneeType.USER).to.eql('Utilisateurs');"])],
  }),

  req("Préparer : catégorie", "POST", "/categories", {
    token: "adminToken",
    pre: uniq({ name: "dashCatName", prefix: "Dash-" }),
    body: { name: "{{dashCatName}}" },
    tests: [T.status(201), T.set("dashCatId", "body.data.id")],
  }),
  ...["dashEq1", "dashEq2"].map((v, i) =>
    req(`Préparer : équipement ${i + 1}`, "POST", "/equipments", {
      token: "adminToken",
      pre: uniq({ name: `${v}Serial`, prefix: "DB-" }),
      body: { name: `Dash ${i + 1}`, serialNumber: `{{${v}Serial}}`, categoryId: "{{dashCatId}}" },
      tests: [T.status(201), T.set(v, "body.data.id")],
    }),
  ),
  kpiCheck("Après création : 2 équipements disponibles dans la catégorie", "employeToken", [
    "pm.expect(body.data.equipments.total).to.eql(2);",
    "pm.expect(body.data.equipments.byStatus).to.eql({ AVAILABLE: 2 });",
    "const cat = body.data.equipments.byCategory.find(c => c.categoryId === pm.collectionVariables.get('dashCatId'));",
    "pm.expect(cat).to.include({ total: 2, available: 2 });",
    "pm.expect(body.data.assignments.active).to.eql(0);",
  ]),
  req("Affecter un équipement", "POST", "/assignments", {
    token: "responsableToken",
    body: { equipmentId: "{{dashEq1}}", assigneeType: "USER", assigneeId: "{{responsableId}}" },
    tests: [T.status(201), T.set("dashAssignmentId", "body.data.id")],
  }),
  kpiCheck("Après affectation : actives +1, disponibles −1", "employeToken", [
    "pm.expect(body.data.assignments.active).to.eql(1);",
    "pm.expect(body.data.assignments.byAssigneeType.USER).to.eql(1);",
    "pm.expect(body.data.equipments.byStatus).to.eql({ AVAILABLE: 1, ASSIGNED: 1 });",
    "const cat = body.data.equipments.byCategory.find(c => c.categoryId === pm.collectionVariables.get('dashCatId'));",
    "pm.expect(cat).to.include({ total: 2, available: 1 });",
  ]),
  req("Retour en bon état", "POST", "/assignments/{{dashAssignmentId}}/return", {
    token: "responsableToken",
    body: { condition: "GOOD" },
    tests: [T.status(200)],
  }),
  kpiCheck("Après retour : actives −1, disponibles +1", "employeToken", [
    "pm.expect(body.data.assignments.active).to.eql(0);",
    "pm.expect(body.data.equipments.byStatus).to.eql({ AVAILABLE: 2 });",
    "const cat = body.data.equipments.byCategory.find(c => c.categoryId === pm.collectionVariables.get('dashCatId'));",
    "pm.expect(cat).to.include({ total: 2, available: 2 });",
  ]),
  req("Passage en maintenance visible immédiatement", "PATCH", "/equipments/{{dashEq2}}", {
    token: "adminToken",
    body: { status: "IN_MAINTENANCE" },
    tests: [T.status(200)],
  }),
  kpiCheck("Après changement de statut : répartition mise à jour", "employeToken", [
    "pm.expect(body.data.equipments.byStatus).to.eql({ AVAILABLE: 1, IN_MAINTENANCE: 1 });",
  ]),
  req("Suppression d'un équipement", "DELETE", "/equipments/{{dashEq2}}", { token: "adminToken", tests: [T.status(200)] }),
  kpiCheck("Après suppression : total −1", "employeToken", ["pm.expect(body.data.equipments.total).to.eql(1);"]),
  req("Ancienne route de reconstruction → 404", "POST", "/dashboard/kpis/rebuild", { token: "adminToken", tests: T.err(404, "ROUTE_NOT_FOUND") }),
]);

// ---------------------------------------------------------------------------------------------------------------
// audit (9.3)
// ---------------------------------------------------------------------------------------------------------------
const audit = folder("audit", "Spec audit-trail : consultation filtrée, droits, journal immuable, aucune écriture HTTP.", [
  // --- Droits ---
  req("Lecture par un AUDITEUR → 200", "GET", "/audit-logs", { token: "auditeurToken", tests: [T.status(200), T.success()] }),
  req("Lecture par un RESPONSABLE → 200", "GET", "/audit-logs", { token: "responsableToken", tests: [T.status(200)] }),
  req("Lecture par un ADMIN → 200", "GET", "/audit-logs", { token: "adminToken", tests: [T.status(200)] }),
  req("Lecture par un EMPLOYE → 403", "GET", "/audit-logs", { token: "employeToken", tests: T.err(403, "FORBIDDEN") }),
  req("Lecture sans jeton → 401", "GET", "/audit-logs", { tests: T.err(401, "UNAUTHORIZED") }),
  req("Résumé par un EMPLOYE → 403", "GET", "/audit-logs/summary", { token: "employeToken", tests: T.err(403, "FORBIDDEN") }),

  // --- Enregistrement des actions sensibles ---
  req("Préparer : catégorie", "POST", "/categories", {
    token: "adminToken",
    pre: uniq({ name: "audCatName", prefix: "Audit-" }),
    body: { name: "{{audCatName}}" },
    tests: [T.status(201), T.set("audCatId", "body.data.id")],
  }),
  req("Préparer : créer un équipement", "POST", "/equipments", {
    token: "responsableToken",
    pre: uniq({ name: "audSerial", prefix: "AUD-" }),
    body: { name: "Équipement audité", serialNumber: "{{audSerial}}", categoryId: "{{audCatId}}" },
    tests: [T.status(201), T.set("audEqId", "body.data.id")],
  }),
  req("La création d'équipement est consignée avec l'auteur", "GET", "/audit-logs?search=EQUIPMENT_CREATED&limit=100", {
    token: "auditeurToken",
    tests: [
      T.status(200),
      T.check("EQUIPMENT_CREATED désigne l'équipement et l'auteur", [
        "const entry = body.data.find(l => l.entityId === pm.collectionVariables.get('audEqId'));",
        "pm.expect(entry).to.be.an('object');",
        "pm.expect(entry.action).to.eql('EQUIPMENT_CREATED');",
        "pm.expect(entry.actorId).to.eql(pm.collectionVariables.get('responsableId'));",
        "pm.expect(entry.module).to.eql('equipment');",
        "pm.expect(entry.actorName).to.be.a('string');",
      ]),
    ],
  }),
  req("Préparer : une connexion échoue", "POST", "/auth/login", {
    body: { email: "responsable@example.test", password: "MotDePasseSecretFaux123" },
    tests: T.err(401, "INVALID_CREDENTIALS"),
  }),
  req("L'échec de connexion est consigné sans mot de passe", "GET", "/audit-logs?search=LOGIN_FAILED&limit=100", {
    token: "auditeurToken",
    tests: [
      T.status(200),
      T.check("entrée présente", ["pm.expect(body.data.length).to.be.at.least(1);"]),
      test("aucun mot de passe dans le journal", [
        "const text = pm.response.text();",
        "pm.expect(text).to.not.include('MotDePasseSecretFaux123');",
        "pm.expect(text).to.not.include('Secret!2024');",
        "pm.expect(text).to.not.match(/passwordHash/i);",
      ]),
    ],
  }),
  req("Préparer : changer un rôle", "POST", "/users", {
    token: "adminToken",
    pre: uniq({ name: "audUserEmail", prefix: "audit.role." , suffix: "@example.test" }),
    body: { email: "{{audUserEmail}}", password: "{{testPassword}}", firstName: "Rita", lastName: "Role" },
    tests: [T.status(201), T.set("audUserId", "body.data.id")],
  }),
  req("Préparer : promotion", "PATCH", "/users/{{audUserId}}/role", { token: "adminToken", body: { role: "AUDITEUR" }, tests: [T.status(200)] }),
  req("Le changement de rôle consigne l'utilisateur, l'ancien et le nouveau rôle, et l'auteur", "GET", "/audit-logs?search=USER_ROLE_CHANGED&limit=100", {
    token: "auditeurToken",
    tests: [
      T.status(200),
      T.check("métadonnées du changement", [
        "const entry = body.data.find(l => l.entityId === pm.collectionVariables.get('audUserId'));",
        "pm.expect(entry).to.be.an('object');",
        "pm.expect(entry.metadata).to.eql({ from: 'EMPLOYE', to: 'AUDITEUR' });",
        "pm.expect(entry.actorId).to.eql(pm.collectionVariables.get('adminId'));",
      ]),
    ],
  }),

  // --- Consultation filtrée ---
  req("Tri : du plus récent au plus ancien", "GET", "/audit-logs?limit=50", {
    token: "auditeurToken",
    tests: [
      T.status(200),
      T.check("dates décroissantes", [
        "const times = body.data.map(l => new Date(l.createdAt).getTime());",
        "pm.expect(times).to.eql([...times].sort((a, b) => b - a));",
      ]),
    ],
  }),
  req("Filtre par catégorie", "GET", "/audit-logs?category=auth&limit=100", {
    token: "auditeurToken",
    tests: [T.status(200), T.check("uniquement auth", ["pm.expect(body.data.length).to.be.at.least(1);", "body.data.forEach(l => pm.expect(l.module).to.eql('auth'));"])],
  }),
  req("Filtre par date du jour", "GET", "/audit-logs?limit=100", {
    token: "auditeurToken",
    pre: ["pm.collectionVariables.set('auditToday', new Date().toISOString().slice(0, 10));"],
    tests: [T.status(200)],
  }),
  req("Filtre par date : seules les entrées de ce jour", "GET", "/audit-logs?date={{auditToday}}&limit=100", {
    token: "auditeurToken",
    tests: [
      T.status(200),
      T.check("entrées du jour", [
        "pm.expect(body.data.length).to.be.at.least(1);",
        "body.data.forEach(l => pm.expect(l.createdAt.slice(0, 10)).to.eql(pm.collectionVariables.get('auditToday')));",
      ]),
    ],
  }),
  req("Filtre par une date sans activité → liste vide", "GET", "/audit-logs?date=2001-01-01", {
    token: "auditeurToken",
    tests: [T.status(200), T.check("aucune entrée", ["pm.expect(body.data).to.eql([]);", "pm.expect(body.meta.total).to.eql(0);"])],
  }),
  req("Date mal formée → 400", "GET", "/audit-logs?date=03/11/2026", { token: "auditeurToken", tests: T.err(400, "VALIDATION_ERROR") }),
  req("Catégorie inconnue → 400", "GET", "/audit-logs?category=inconnue", { token: "auditeurToken", tests: T.err(400, "VALIDATION_ERROR") }),
  req("Pagination des entrées", "GET", "/audit-logs?page=1&limit=2", {
    token: "auditeurToken",
    tests: [T.status(200), T.check("deux entrées au plus", ["pm.expect(body.data.length).to.be.at.most(2);", "pm.expect(body.meta.total).to.be.at.least(3);"])],
  }),
  req("Résumé de compteurs", "GET", "/audit-logs/summary", {
    token: "auditeurToken",
    tests: [T.status(200), T.check("compteurs", [
      "pm.expect(body.data.total).to.be.at.least(1);",
      "pm.expect(body.data.today).to.be.at.least(1);",
      "pm.expect(body.data.byModule).to.be.an('object');",
      "pm.expect(body.data.failedLoginsToday).to.be.at.least(1);",
    ])],
  }),
  req("Lecture d'une entrée par identifiant", "GET", "/audit-logs?limit=1", {
    token: "auditeurToken",
    tests: [T.status(200), T.set("auditEntryId", "body.data[0].id")],
  }),
  req("Détail d'une entrée → 200", "GET", "/audit-logs/{{auditEntryId}}", {
    token: "auditeurToken",
    tests: [T.status(200), T.check("même entrée", ["pm.expect(body.data.id).to.eql(pm.collectionVariables.get('auditEntryId'));"])],
  }),
  req("Entrée inconnue → 404", "GET", `/audit-logs/${UNKNOWN_ID}`, { token: "auditeurToken", tests: T.err(404, "AUDIT_ENTRY_NOT_FOUND") }),

  // --- Journal non falsifiable et immuable ---
  req("POST /audit-logs → 404 (la route n'existe pas)", "POST", "/audit-logs", {
    token: "adminToken",
    body: { action: "FAUSSE_ACTION", module: "auth" },
    tests: T.err(404, "ROUTE_NOT_FOUND"),
  }),
  req("PATCH d'une entrée → 404", "PATCH", "/audit-logs/{{auditEntryId}}", { token: "adminToken", body: { action: "X" }, tests: T.err(404, "ROUTE_NOT_FOUND") }),
  req("DELETE d'une entrée → 404", "DELETE", "/audit-logs/{{auditEntryId}}", { token: "adminToken", tests: T.err(404, "ROUTE_NOT_FOUND") }),
  req("La fausse entrée n'existe pas", "GET", "/audit-logs?search=FAUSSE_ACTION", {
    token: "adminToken",
    tests: [T.status(200), T.check("aucune", ["pm.expect(body.data).to.eql([]);"])],
  }),
]);

// ---------------------------------------------------------------------------------------------------------------
// public-sheet (9.4)
// ---------------------------------------------------------------------------------------------------------------
const NO_SECRETS_IN_SHEET = test("aucun prix, note, fournisseur ni date d'achat dans la réponse", [
  "const text = pm.response.text();",
  "['purchasePrice', 'purchaseDate', 'supplier', 'notes', 'NOTE-CONFIDENTIELLE', '750000', 'Fournisseur-Secret'].forEach(w => pm.expect(text).to.not.include(w));",
]);

const publicSheet = folder("public-sheet", "Spec equipment-public-sheet : fiche sans connexion, champs exposés et masqués, 404 indistinct.", [
  req("Préparer : catégorie", "POST", "/categories", {
    token: "adminToken",
    pre: uniq({ name: "pubCatName", prefix: "Pub-" }),
    body: { name: "{{pubCatName}}" },
    tests: [T.status(201), T.set("pubCatId", "body.data.id")],
  }),
  req("Préparer : fournisseur secret", "POST", "/suppliers", {
    token: "adminToken",
    pre: uniq({ name: "pubSupName", prefix: "Fournisseur-Secret-" }),
    body: { name: "{{pubSupName}}" },
    tests: [T.status(201), T.set("pubSupId", "body.data.id")],
  }),
  req("Préparer : équipement avec prix, notes et fournisseur", "POST", "/equipments", {
    token: "adminToken",
    pre: uniq({ name: "pubSerial", prefix: "PUB-" }),
    body: {
      name: "Portable public", serialNumber: "{{pubSerial}}", categoryId: "{{pubCatId}}", supplierId: "{{pubSupId}}",
      brand: "Dell", model: "Latitude", barcode: "BC-PUB-1", location: "Salle A",
      purchasePrice: 750000, purchaseDate: "2026-01-10", notes: "NOTE-CONFIDENTIELLE",
      commissionedAt: "2026-02-01", warrantyEndDate: "2028-02-01",
    },
    tests: [T.status(201), T.set("pubEqId", "body.data.id")],
  }),

  req("Fiche publique sans jeton → 200", "GET", "/public/equipments/{{pubEqId}}", {
    tests: [
      T.status(200),
      T.success(),
      T.check("champs exposés", [
        "pm.expect(body.data).to.have.keys('name', 'category', 'brand', 'model', 'serialNumber', 'inventoryNumber', 'barcode', 'status', 'condition', 'location', 'imageUrl', 'commissionedAt', 'decommissionedAt', 'warrantyEndDate', 'assignee');",
        "pm.expect(body.data.name).to.eql('Portable public');",
        "pm.expect(body.data.category).to.eql(pm.collectionVariables.get('pubCatName'));",
        "pm.expect(body.data.status).to.eql('AVAILABLE');",
        "pm.expect(body.data.assignee).to.eql(null);",
      ]),
      NO_SECRETS_IN_SHEET,
    ],
  }),
  req("Fiche publique avec un jeton invalide : toujours accessible", "GET", "/public/equipments/{{pubEqId}}", {
    headers: [{ key: "Authorization", value: "Bearer jeton-invalide" }],
    tests: [T.status(200)],
  }),

  req("Préparer : affecter l'équipement", "POST", "/assignments", {
    token: "responsableToken",
    body: { equipmentId: "{{pubEqId}}", assigneeType: "USER", assigneeId: "{{employeId}}" },
    tests: [T.status(201), T.set("pubAssignmentId", "body.data.id")],
  }),
  req("Équipement affecté : type et nom du bénéficiaire, sans identifiant", "GET", "/public/equipments/{{pubEqId}}", {
    tests: [
      T.status(200),
      T.check("bénéficiaire", ["pm.expect(body.data.status).to.eql('ASSIGNED');", "pm.expect(body.data.assignee).to.eql({ type: 'USER', name: 'employe Test' });"]),
      test("aucun identifiant d'affectation ni d'utilisateur", [
        "const text = pm.response.text();",
        "pm.expect(text).to.not.include(pm.collectionVariables.get('pubAssignmentId'));",
        "pm.expect(text).to.not.include(pm.collectionVariables.get('employeId'));",
      ]),
      NO_SECRETS_IN_SHEET,
    ],
  }),
  req("Préparer : retour de l'équipement", "POST", "/assignments/{{pubAssignmentId}}/return", { token: "responsableToken", body: { condition: "GOOD" }, tests: [T.status(200)] }),
  req("Après retour : bénéficiaire nul", "GET", "/public/equipments/{{pubEqId}}", {
    tests: [T.status(200), T.check("plus de bénéficiaire", ["pm.expect(body.data.assignee).to.eql(null);", "pm.expect(body.data.status).to.eql('AVAILABLE');"])],
  }),

  req("UUID inconnu → 404", "GET", `/public/equipments/${UNKNOWN_ID}`, {
    tests: [...T.err(404, "PUBLIC_SHEET_NOT_FOUND"), T.set("pubNotFoundMessage", "body.error.message")],
  }),
  req("Identifiant mal formé → même 404, même message", "GET", "/public/equipments/pas-un-uuid", {
    tests: [...T.err(404, "PUBLIC_SHEET_NOT_FOUND"), T.check("message identique", ["pm.expect(body.error.message).to.eql(pm.collectionVariables.get('pubNotFoundMessage'));"])],
  }),
  req("Injection dans l'identifiant → même 404", "GET", "/public/equipments/1%27%20OR%20%271%27=%271", {
    tests: [...T.err(404, "PUBLIC_SHEET_NOT_FOUND")],
  }),
  req("La fiche est en lecture seule : POST → 404", "POST", "/public/equipments/{{pubEqId}}", { body: { name: "x" }, tests: T.err(404, "ROUTE_NOT_FOUND") }),
  req("La fiche est en lecture seule : DELETE → 404", "DELETE", "/public/equipments/{{pubEqId}}", { tests: T.err(404, "ROUTE_NOT_FOUND") }),
]);

// ---------------------------------------------------------------------------------------------------------------
// purge — vidage des listes (spec list-purge). DERNIER dossier : destructif, il vide les données des dossiers précédents.
// ---------------------------------------------------------------------------------------------------------------
const PURGES = ["equipments", "categories", "users", "departments", "positions"];
const purgeBody = { password: "{{adminPassword}}" };
const purge = folder("purge", "Spec list-purge : droits, mot de passe, règles de refus, résultat et audit. À exécuter en dernier.", [
  ...PURGES.map((list) => req(`Sans jeton → 401 (${list})`, "POST", `/${list}/purge`, { body: purgeBody, tests: T.err(401, "UNAUTHORIZED") })),
  ...PURGES.map((list) => req(`Responsable → 403, rien n'est vérifié ni supprimé (${list})`, "POST", `/${list}/purge`, { token: "responsableToken", body: purgeBody, tests: T.err(403, "FORBIDDEN") })),
  req("Mot de passe faux → 401 INVALID_PASSWORD", "POST", "/categories/purge", { token: "adminToken", body: { password: "mot-de-passe-faux" }, tests: T.err(401, "INVALID_PASSWORD") }),
  req("Corps sans mot de passe → 400", "POST", "/categories/purge", { token: "adminToken", body: {}, tests: T.err(400, "VALIDATION_ERROR") }),

  req("Catégories refusées tant qu'il reste des équipements → 409", "POST", "/categories/purge", {
    token: "adminToken",
    body: purgeBody,
    tests: [...T.err(409, "CATEGORY_LIST_HAS_EQUIPMENTS"), T.check("nombre d'équipements", ["pm.expect(body.error.details.equipments).to.be.above(0);"])],
  }),
  req("Vider les équipements (et leurs affectations)", "POST", "/equipments/purge", {
    token: "adminToken",
    body: purgeBody,
    tests: [T.status(200), T.check("nombre supprimé", ["pm.expect(body.data.deletedCount).to.be.a('number');", "pm.expect(body.data.deletedCount).to.be.above(0);"])],
  }),
  req("Plus aucun équipement", "GET", "/equipments?limit=1", { token: "adminToken", tests: [T.status(200), T.check("total nul", ["pm.expect(body.meta.total).to.eql(0);"])] }),
  req("Vider les catégories une fois les équipements supprimés", "POST", "/categories/purge", {
    token: "adminToken",
    body: purgeBody,
    tests: [T.status(200), T.check("nombre supprimé", ["pm.expect(body.data.deletedCount).to.be.above(0);"])],
  }),
  req("Vider les postes", "POST", "/positions/purge", { token: "adminToken", body: purgeBody, tests: [T.status(200), T.check("résultat", ["pm.expect(body.data.deletedCount).to.be.a('number');"])] }),
  req("Vider les départements", "POST", "/departments/purge", { token: "adminToken", body: purgeBody, tests: [T.status(200), T.check("résultat", ["pm.expect(body.data.deletedCount).to.be.a('number');"])] }),
  req("Vider les utilisateurs : les ADMIN et le compte connecté restent", "POST", "/users/purge", {
    token: "adminToken",
    body: purgeBody,
    tests: [T.status(200), T.check("résultat", ["pm.expect(body.data.deletedCount).to.be.above(0);"])],
  }),
  req("Le compte administrateur existe toujours", "GET", "/users/me", { token: "adminToken", tests: [T.status(200), T.check("rôle", ["pm.expect(body.data.role).to.eql('ADMIN');"])] }),
  req("Le vidage est tracé dans l'audit, sans mot de passe", "GET", "/audit-logs?search=LIST_PURGED&limit=20", {
    token: "adminToken",
    tests: [
      T.status(200),
      T.check("entrées de vidage", ["pm.expect(body.data.length).to.be.above(0);", "pm.expect(body.data.every((e) => /LIST_PURGED$/.test(e.action))).to.eql(true);"]),
      test("aucun mot de passe dans l'audit", ["pm.expect(pm.response.text()).to.not.include('Secret!2024');"]),
    ],
  }),
]);

// ---------------------------------------------------------------------------------------------------------------
const collection = {
  info: {
    name: "Teck Équipement API",
    description: "Collection de vérification des specs OpenSpec. Exécutée par Newman en local et en CI.",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  variable: [
    { key: "baseUrl", value: "http://localhost:3000" },
    { key: "adminEmail", value: "admin@example.test" },
    { key: "adminPassword", value: "Secret!2024" },
    { key: "testPassword", value: "Secret!2024" },
  ],
  item: [setup, dashboard, platform, auth, users, organization, equipment, assignments, importExport, inventories, inventoryTracking, audit, publicSheet, purge],
};

fs.writeFileSync(path.join(__dirname, "teck-equipement.postman_collection.json"), JSON.stringify(collection, null, 2) + "\n");
console.log(`collection générée : ${collection.item.map((f) => `${f.name} (${f.item.length})`).join(", ")}`);
