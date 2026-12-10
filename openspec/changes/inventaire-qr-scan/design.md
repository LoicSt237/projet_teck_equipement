# Design

## Context

Voir `proposal.md` pour la motivation. État observé :

- `Equipment` n'a que `id` (UUID) et `serialNumber` ; `location` et `barcode` existent. `Inventory` et `InventoryItem` (`found`, `note`, `checkedAt`) existent avec création, ajout par lot, pointage (`PATCH /inventories/:id/items/:itemId`), clôture ; l'API accepte de clôturer une campagne incomplète.
- `GET /public/equipments/:id` (liste blanche de champs, sans connexion, limiteur dédié) existe ; le frontend affiche seulement le chemin `/public/equipements/:id`, **sans page publique** correspondante.
- Aucune bibliothèque de QR n'est installée ; la caméra du navigateur exige un contexte sécurisé (HTTPS ou `localhost`).
- Droits : `inventory:read/write` (ADMIN, RESPONSABLE, AUDITEUR), `inventory:close` (ADMIN, RESPONSABLE), `equipment:write` (ADMIN, RESPONSABLE).

## Goals / Non-Goals

**Goals:**
- Identité lisible de l'équipement (n° d'inventaire) et QR imprimable qui mène à sa fiche.
- Scanner utilisable au bureau (webcam) et sur le terrain (téléphone), avec un plan B sans caméra.
- Résultats d'inventaire exploitables (vérifié / déplacé / introuvable) et fantômes calculés, sans table dédiée.

**Non-Goals:**
- Pas de tickets, maintenance, score de santé ni prédiction (tranches suivantes).
- Pas de mode hors ligne ni de synchronisation différée des pointages.
- Pas d'application mobile native ni de génération d'étiquettes côté serveur.

## Decisions

1. **Numéro d'inventaire par séquence PostgreSQL.** Colonne `inventoryNumber Int @unique` alimentée par une séquence dédiée (`DEFAULT nextval`), exposée sous la forme `INV-` + au moins 4 chiffres. La séquence garantit l'unicité sous concurrence et l'absence de réutilisation (aucun `MAX()+1`). La migration SQL ajoute la colonne nullable, numérote l'existant par `createdAt`, puis impose `NOT NULL` et le défaut. Le numéro est formaté par une seule fonction utilisée par l'API et le frontend (test de parité). *Alternative écartée* : numéro texte stocké (redondant, risque d'incohérence de format).
2. **QR = adresse de la fiche par identifiant (`/e/<uuid>`), numéro d'inventaire imprimé en clair.** L'UUID est déjà la clé de la fiche publique, ne révèle rien de plus, et le QR reste valable si le numéro est un jour reformaté. Le numéro sert à la saisie manuelle et aux lecteurs externes. Le scanner accepte donc trois contenus : adresse `/e/<uuid>`, UUID seul, numéro d'inventaire.
3. **Lookup authentifié par numéro** : `GET /equipments/by-inventory-number/:number` (normalise casse et zéros de tête, 404 unique). Le scan d'une adresse `/e/<uuid>` utilise `GET /equipments/:id` ; le scan simple d'un employé retombe sur la fiche publique si le droit de lecture manque (tous les rôles lisent les équipements, donc cas théorique).
4. **Page publique `/e/:id`** hors coque d'application, calquée sur la liste blanche de `public-sheet` ; le numéro d'inventaire est ajouté à cette liste. Un utilisateur connecté voit en plus le lien vers la fiche complète. Sans cette page, le QR ne mènerait nulle part : elle est donc dans le périmètre.
5. **Génération du QR côté client** avec une bibliothèque légère (sortie SVG pour l'écran et l'impression, PNG pour le téléchargement) : aucune donnée n'est envoyée à un tiers, aucun appel serveur, fonctionne hors ligne.
6. **Décodage par caméra** : `getUserMedia` + décodage image par image avec une bibliothèque JS compatible Chrome, Firefox et Safari (iPhone) ; `BarcodeDetector` est utilisé s'il existe, comme accélérateur seulement. Le scanner est un composant isolé (`QrScanner`) qui ne connaît ni l'API ni le routeur : il émet un texte lu, ce qui permet de le tester avec une caméra simulée et de le remplacer. Anti-répétition : même texte ignoré pendant 3 secondes et tant qu'il reste visible. Les erreurs de `getUserMedia` (`NotAllowedError`, `NotFoundError`, `NotReadableError`, contexte non sécurisé) sont traduites en messages dédiés.
7. **Lecteurs externes** : un champ de saisie unique, toujours visible ; la validation par Entrée suit le même chemin qu'un scan. Aucune configuration (un lecteur USB se comporte comme un clavier).
8. **Pointage enrichi** : `InventoryItem.foundLocation String?` (localisation constatée) ; le résultat d'une ligne est dérivé, jamais stocké : non vérifiée (`checkedAt` nul), introuvable (`found=false` avec `checkedAt`), autre localisation (`found=true` et `foundLocation` renseignée), vérifiée sinon. `foundLocation` n'est enregistrée qu'au pointage, et seulement si elle diffère (casse et espaces ignorés) de la localisation de l'équipement à cet instant : le résultat reste stable même si la localisation de l'équipement est modifiée ensuite. `checkItemSchema` accepte `foundLocation` facultatif. À la clôture, les lignes non vérifiées comptent comme introuvables dans les totaux (sans réécrire les lignes).
9. **Pointage par scan** : l'écran résout l'équipement puis cherche sa ligne dans la campagne (`GET /inventories/:id` déjà chargé), appelle `PATCH …/items/:itemId`. Pas de nouvelle route : les refus (« hors campagne », « déjà vérifié », « campagne clôturée ») sont décidés à partir des données de la campagne et de `INVENTORY_CLOSED`. *Alternative écartée* : route `POST /inventories/:id/scan` (duplique la logique de pointage).
10. **Campagne par service** : `Inventory.departmentId String?` (clé étrangère `SetNull`) ; à la création, les équipements sont sélectionnés par les affectations actives dont le bénéficiaire est le département, un de ses postes ou un de ses utilisateurs, dans la même transaction que la création. La requête de sélection vit dans le module `assignments` (propriétaire de ces données) et est injectée à `inventories` par un port, comme `activeAssignments`.
11. **Fantômes : calcul à la lecture** (pas de table) dans `inventories`, par une requête sur les deux dernières lignes de campagnes clôturées par équipement et sur le dernier `checkedAt` des équipements affectés ; seuil de 6 mois par défaut, réglable par le paramètre `?months=` (1 à 60) de la route ; le compteur du tableau de bord utilise le défaut (pas de variable d'environnement : un réglage par requête suffit et reste testable). Route `GET /inventories/ghosts` (`inventory:read`) et compteur ajouté à `GET /dashboard/kpis` seulement pour les rôles qui peuvent lire les inventaires. *Alternative écartée* : table matérialisée (risque de désynchronisation, inutile à cette échelle).
12. **Étiquettes imprimables** : page dédiée avec feuille de style d'impression (`@media print`, A4, grille de colonnes fixes, `break-inside: avoid`), prévisualisée à l'écran à l'identique. Aucune génération de PDF côté serveur (l'impression du navigateur suffit, y compris « Enregistrer en PDF »).
13. **Rôles** : étiquettes = `equipment:write` ; scanner = tout utilisateur connecté, mode inventaire = `inventory:write` ; fantômes = `inventory:read`. Ajoutés à `access.ts` et au miroir des permissions (test de parité).

14. **PDF généré dans le navigateur** avec une bibliothèque de dessin PDF chargée à la demande (import dynamique) : le document est composé à partir des données déjà lues par l'API (fiche, historique des affectations) et du QR de la décision 5, donc aucun nouveau service ni droit. Un module de mise en page unique (`sheetPdf`) dessine une fiche ; le PDF multiple l'appelle en boucle, une page de départ par équipement, en cédant la main au navigateur entre deux fiches (progression et annulation). Plafond de 100 fiches par fichier. Police intégrée avec les accents français. *Alternatives écartées* : PDF côté serveur (nouvelle dépendance lourde à déployer sur Render) ; impression du navigateur (rendu variable, pas de nom de fichier ni de fichier unique pour un lot).
15. **Agrégats du tableau de bord** dans `dashboard.repository` (lecture seule, SQL à chaque lecture, comme l'existant) : répartition par situation avec `CASE` dans l'ordre de priorité de la spec (somme garantie par construction, testée), valeur du parc par `SUM(purchasePrice)` hors retirés avec `COUNT` des prix absents, top 5 services par jointure sur les affectations actives du département, de ses postes et de ses utilisateurs (même requête que la campagne par service, partagée via le module `assignments`, équipements dédoublonnés). Le coût de maintenance du mois n'existe pas : voir la tranche maintenance. Réponse additive (anciens champs conservés).

## Risks / Trade-offs

- **Caméra de téléphone non testable ici** : couvert par un test e2e avec flux simulé (vidéo contenant un QR) et par un contrôle manuel documenté une fois en HTTPS. Mitigation permanente : saisie manuelle.
- **Lecture instable** (reflets, QR petit) : l'étiquette impose une taille minimale et une marge calme ; le scanner affiche un conseil si rien n'est lu après 10 secondes.
- **Migration sur données existantes** : numérotation par `createdAt` ; testée sur une base peuplée (jeu de démonstration) et rejouable sans doublon.
- **Fiche publique sur un QR collé** : n'importe qui peut la lire ; la liste blanche reste inchangée à l'exception du numéro d'inventaire, non sensible.
- **Fantômes approximatifs** : un équipement jamais inventorié et affecté depuis peu ne doit pas être signalé : le délai se compte depuis la dernière date entre l'affectation, le dernier pointage et la création.
- **Valeur du parc** : somme des prix d'achat, sans amortissement ni devise multiple ; l'écran l'indique et signale les équipements sans prix pour ne pas faire croire à une valeur complète.
- **PDF volumineux** : 100 fiches avec QR peuvent peser plusieurs secondes de calcul ; d'où la progression, l'annulation et le plafond.
- **Poids du frontend** : les trois bibliothèques (QR, décodage, PDF) sont chargées à la demande par les écrans qui les utilisent (import dynamique), pas dans le bundle principal.
