## Why

Un équipement n'a aujourd'hui qu'un identifiant technique (UUID) et un numéro de série, ce qui rend impossible de coller une étiquette lisible, de scanner un équipement sur place ou de faire un inventaire physique sans saisie. La fiche publique existe côté API (prévue pour être l'adresse d'un QR code) mais aucune étiquette ni aucune page n'y mène, et l'écran « Inventaires » oblige à cocher les lignes à la main.

## What Changes

- **Numéro d'inventaire** : chaque équipement reçoit un numéro stable et lisible (`INV-0042`), attribué automatiquement, unique, jamais réutilisé ; les équipements existants sont numérotés par la migration. Il apparaît partout (liste, fiche, import/export, fiche publique) et se recherche.
- **QR code et étiquettes** : génération du QR code d'un équipement (adresse de sa fiche), page d'étiquettes imprimables (une ou plusieurs, planche A4) avec QR, n° d'inventaire en clair, nom et service.
- **Fiche accessible par scan** : page publique de la fiche (sans connexion, champs actuels de l'API) ; pour un utilisateur connecté, le même QR ouvre en plus la fiche complète (historique des affectations).
- **Scanner** (écran `/scanner`) : lecture de QR code par la **caméra du PC et celle du téléphone** (choix de la caméra, lampe torche si possible, erreurs de permission expliquées), avec **saisie du numéro d'inventaire** comme alternative (lecteur USB/Bluetooth compris). Scan simple : ouvre la fiche. **Mode inventaire** : chaque scan pointe l'équipement dans la campagne choisie (bip, vibration, sans doublon, refus des équipements hors campagne), avec le compteur « 4/5 vérifiés ».
- **Inventaire par service** : créer une campagne pour un département ; les équipements qui lui sont affectés (directement, par ses postes ou ses utilisateurs) y sont ajoutés. Le suivi distingue vérifiés, **trouvés dans une autre localisation** et introuvables.
- **Équipements « fantômes »** : indicateur des équipements introuvables lors des deux dernières campagnes qui les contenaient, ou non vérifiés depuis un délai (par défaut 6 mois) alors qu'ils sont affectés ; visible sur le tableau de bord et filtrable dans le parc.
- **Fiche PDF** : téléchargement de la fiche complète d'un équipement (identité, QR, achat, garantie, détenteur, historique des affectations), et d'un PDF de plusieurs fiches depuis la sélection de la liste, généré dans le navigateur.
- **Tableau de bord d'ensemble** (en plus des graphiques existants) : total et répartition en groupes qui ne se chevauchent pas (en service, en stock, en maintenance, en panne), valeur du parc (prix d'achat) et cinq services qui détiennent le plus d'équipements.
- Hors périmètre (tranches suivantes) : tickets d'incident et maintenance, **coût de maintenance du mois** (aucun coût n'est encore enregistré : le bloc n'est pas affiché), score de santé, prédiction de remplacement.

## Capabilities

### New Capabilities

- `equipment-inventory-number`: numéro d'inventaire unique, automatique et stable de chaque équipement, et recherche par ce numéro.
- `equipment-qr-labels`: QR code d'un équipement, page publique de sa fiche et planche d'étiquettes imprimables.
- `qr-scanner`: écran de scan (caméra PC et téléphone, saisie manuelle), scan simple et mode inventaire.
- `equipment-sheet-pdf`: PDF de la fiche complète d'un équipement et PDF multiple depuis la sélection.
- `dashboard-overview`: répartition du parc par situation, valeur du parc et classement des services.
- `physical-inventory-tracking`: inventaire par service, résultat de pointage « autre localisation », détection des équipements fantômes.

### Modified Capabilities

<!-- Les specs principales existantes (design-system, screen-mockups) ne couvrent pas ces comportements. -->

## Impact

- Code : `prisma/schema.prisma` + migration (numéro d'inventaire, séquence, lieu constaté sur `InventoryItem`), modules `equipment`, `inventories`, `public-sheet`, `dashboard`, `import-export` ; frontend `pages/scanner`, `pages/labels`, `pages/public`, génération des PDF, écrans Équipements, Inventaires, Tableau de bord, `access.ts`, navigation.
- Dépendances : une bibliothèque de génération de QR et une de décodage de QR par caméra (compatibles tous navigateurs ; `BarcodeDetector` natif utilisé seulement comme accélérateur) et une de génération de PDF, toutes chargées à la demande.
- API : champ `inventoryNumber` ajouté aux réponses, `GET /equipments/by-inventory-number/:number`, création de campagne par département, indicateur de fantômes, nouveaux agrégats de `GET /dashboard/kpis` (répartition, valeur du parc, top services) ; rétro-compatible.
- Contraintes : la caméra exige HTTPS (sauf `localhost`) ; le plan B (saisie) fonctionne partout. Le contrôle d'une vraie caméra de téléphone se fait à la main une fois le HTTPS disponible.
- Tests : unitaires, intégration (numérotation concurrente, migration), Newman, tests frontend `api`, e2e Playwright avec caméra simulée (vidéo contenant un QR).
