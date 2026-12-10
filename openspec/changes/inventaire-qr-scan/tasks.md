# Tasks

## 1. Numéro d'inventaire (backend)

- [x] 1.1 Migration : colonne `inventoryNumber` + séquence, numérotation de l'existant par date de création, contrainte d'unicité ; fonction de formatage `INV-0042` ; vérifier sur la base de démonstration (aucun doublon, ordre respecté) et en rejouant la migration sur une base vide
- [x] 1.2 Exposer `inventoryNumber` (création, import, listes, fiche, export, fiche publique), l'ignorer en entrée, l'inclure dans la recherche texte ; vérifier par tests d'intégration : créations simultanées sans doublon, numéro non réutilisé après suppression, champ envoyé par le client ignoré
- [x] 1.3 Route `GET /equipments/by-inventory-number/:number` (casse et zéros de tête tolérés, 404 unique) ; vérifier : `inv-42`, `42`, numéro inconnu, forme invalide, droits

## 2. Pointage et inventaire par service (backend)

- [x] 2.1 Migration : `InventoryItem.foundLocation`, `Inventory.departmentId` ; schéma de pointage avec `foundLocation` facultatif ; résultat de ligne dérivé et totaux par résultat (vérifiées, autre localisation, introuvables) ; vérifier chaque résultat et la règle « non vérifiée = introuvable à la clôture »
- [x] 2.2 Création de campagne par département (équipements affectés au département, à ses postes et à ses utilisateurs, une transaction, département inconnu = 404, service vide = campagne vide signalée) ; vérifier avec des affectations aux trois niveaux et sans doublon d'équipement
- [x] 2.3 Équipements fantômes : `GET /inventories/ghosts` (deux derniers inventaires clôturés, délai de non-vérification configurable, motif et dernier pointage) et compteur dans `GET /dashboard/kpis` pour les rôles autorisés ; vérifier : deux absences, retrouvé, affectation récente non signalée, 403 employé
- [x] 2.4 Compléter Postman (`npm run test:api`) et le README ; vérifier que tout passe

## 3. QR code, fiche et étiquettes (frontend)

- [x] 3.1 Ajouter la bibliothèque de QR (import dynamique), le composant `QrCode` (SVG, téléchargement PNG) et la fonction de formatage du numéro partagée ; vérifier que le QR encode exactement `<origine>/e/<id>` et rien d'autre, et la parité de format avec l'API
- [x] 3.2 Page publique `/e/:id` hors coque (fiche publique, lien vers la fiche complète si connecté, « Fiche introuvable » unique) ; vérifier visiteur, connecté, identifiant inconnu et mal formé, et l'absence de champs internes
- [x] 3.3 Afficher n° d'inventaire et QR sur la fiche de l'équipement (télécharger, imprimer) et le n° dans la liste, la recherche et l'import/export ; vérifier en mode `mock` et `api`
- [x] 3.4 Page `/etiquettes` : sélection (depuis la liste ou par recherche), aperçu, planche A4 imprimable sans étiquette coupée ; droits `equipment:write` ; vérifier le rendu d'impression (émulation du média `print`) pour 1, 12 et 50 étiquettes

## 4. Scanner (frontend)

- [x] 4.1 Composant `QrScanner` isolé (flux caméra, choix de la caméra, lampe torche, anti-répétition, arrêt au démontage, messages d'erreur dédiés dont HTTPS) ; vérifier par tests unitaires avec un faux flux et chaque erreur de `getUserMedia`
- [x] 4.2 Écran `/scanner` : scan simple (résumé et lien vers la fiche), saisie manuelle et lecteur externe (numéro, `inv-0042`, adresse du QR), résolution par numéro ou identifiant ; vérifier les trois formes d'entrée, l'inconnu, et l'absence de caméra
- [x] 4.3 Mode inventaire : choix de la campagne, pointage par scan, bip et vibration, compteur, déjà vérifié, hors campagne, campagne clôturée, localisation constatée différente ; vérifier chaque message contre l'API réelle et en mode `mock`
- [x] 4.4 Navigation, droits (`access.ts`, miroir des permissions, test de parité) et page introuvable pour les rôles sans droit ; vérifier employé, auditeur, responsable

## 5. Inventaire par service et fantômes (frontend)

- [x] 5.1 Création de campagne par service dans l'écran Inventaires, résultats détaillés (vérifiés, autre localisation, introuvables) dans le détail ; vérifier le cycle complet contre l'API
- [x] 5.2 Fantômes : carte du tableau de bord (visible selon le droit) et liste filtrable avec motif ; vérifier l'affichage, le lien et le masquage pour un employé

## 6. Fiche PDF (frontend)

- [x] 6.1 Ajouter la bibliothèque PDF (import dynamique) et le module de mise en page d'une fiche (rubriques, « Non renseigné », QR, historique avec en-tête répété, textes longs renvoyés à la ligne) ; vérifier par tests sur le contenu généré (texte extrait du PDF) : équipement complet, équipement sans prix ni garantie, notes très longues, historique de 60 lignes
- [x] 6.2 Bouton « Télécharger la fiche en PDF » sur l'écran d'un équipement et PDF multiple depuis la sélection de la liste (progression, annulation, plafond de 100) ; vérifier : nom du fichier, un fichier unique pour 12 équipements, refus au-delà de la limite, annulation sans fichier

## 7. Tableau de bord d'ensemble

- [x] 7.1 Backend : agrégats de `GET /dashboard/kpis` (répartition par situation en groupes disjoints, valeur du parc et équipements sans prix, top 5 services) ; vérifier par tests d'intégration : somme des groupes égale au total, maintenance non fonctionnelle comptée une fois, retirés exclus de la valeur, équipement compté une seule fois dans un service, parc vide, moins de cinq services
- [x] 7.2 Frontend : blocs « Équipements », « Valeur du parc » et « Top 5 services » ajoutés aux graphiques existants (droits respectés, états vide et erreur, lisible de 360 à 1280 px) ; vérifier chaque chiffre affiché contre la réponse réelle de l'API et l'absence de tout montant de maintenance

## 8. Vérifications d'ensemble

- [x] 8.1 E2E Playwright contre l'API réelle avec caméra simulée (vidéo d'un QR) : scan d'un équipement, pointage d'une campagne de service, fantôme visible, téléchargement d'un PDF de fiche, blocs du tableau de bord ; ajouter les nouveaux écrans aux contrôles de débordement et d'accessibilité (mock et api)
- [x] 8.2 Repasser lint, typecheck, tests unitaires et d'intégration, Newman, build et e2e ; documenter (README, `frontend/ECRANS.md`) le scanner, les fiches PDF, l'exigence HTTPS et le contrôle manuel sur téléphone ; vérifier que le contrôle manuel est décrit pas à pas
