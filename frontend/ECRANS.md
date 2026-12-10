# Écrans : maquette d'origine, couverture par l'API, décisions attendues

Ce fichier suit chaque écran refait : sa maquette d'origine (`projet_gestion_equipement/design_interface`), ce que l'API actuelle
couvre, et ce qui reste à décider au recodage. Chaque écran refait ajoute ou met à jour sa ligne.

**Mode `api`** (liaison faite) : tous les écrans ci-dessous sont branchés sur l'API, sauf **Maintenance** et **Rapports**, masqués
(page introuvable) tant que l'API n'a pas de module correspondant. Les décisions de la liaison :

- les champs sans équivalent sont retirés ou masqués en mode `api` (recherche texte des affectations, statut « actif » des départements
  filtré à l'écran, indicateurs que le tableau de bord n'agrège pas) ;
- ajouts backend faits pour la liaison : `PATCH /auth/password` et `createdFrom` / `createdTo` sur `GET /equipments` ;
- le droit d'afficher une action ou un écran reprend `src/shared/auth/permissions.ts` (un test compare les deux) ; le serveur reste
  l'autorité, un 403 d'action est affiché sur place et un 403 au chargement d'un écran donne la page introuvable ;
- ajout absent des maquettes : « Ajouter des équipements » à une campagne d'inventaire (une campagne vide est inutilisable) ;
- l'API autorise de clôturer une campagne incomplète et de désactiver un compte qui détient du matériel : l'écran **avertit** sans bloquer.

**Import et vidage (repris de l'ancien projet)** : « Importer » (équipements : aperçu et correspondance des colonnes ; catégories : rapport créées / existantes) et « Vider la liste » sur Équipements, Catégories, Utilisateurs et Départements (plus « Vider les postes »), confirmé par le mot de passe de l'administrateur. Écart voulu : le vidage des utilisateurs, départements et postes est refusé tant que des affectations actives les visent (l'ancien projet laissait des affectations orphelines). Les vidages sont irréversibles et tracés dans l'audit.

Légende de la couverture : **couvert** (l'API fournit tout ce que montre l'écran), **partiel** (une partie de l'écran n'a pas
d'équivalent), **sans équivalent** (aucun module backend ne correspond).

## Vue d'ensemble

| Écran | Adresse | Maquette d'origine | Couverture API | État |
|---|---|---|---|---|
| Connexion | `/connexion` | `connexion_equip_core` | partiel | refait |
| Inscription | `/inscription` | `inscription_equip_core` | partiel | refait |
| Tableau de bord | `/` | `tableau_de_bord_analytics_performance` | partiel | refait |
| Parc d'équipements (tri par date, période, actions par ligne) | `/equipements` | `parc_d_quipements` | partiel (période d'ajout simulée) | refait |
| Détail d'un équipement | `/equipements/:id` | `d_tail_quipement_srv_042` | partiel | refait |
| Affectations | `/affectations` | `affectations_des_ressources` | couvert | refait |
| Nouvel équipement / Modifier | `/equipements/nouveau`, `/equipements/:id/modifier` | `Nouveau_equip_core` | partiel | refait |
| Rapports et analyses | `/rapports` | `rapports_analyses` | sans équivalent (calculé côté client) | refait |
| Scanner | `/scanner` | (sans maquette) | couvert (numéro d'inventaire, pointage) | ajouté |
| Étiquettes imprimables | `/etiquettes` | (sans maquette) | couvert | ajouté (hors navigation) |
| Fiche ouverte par le QR code | `/e/:id` | (sans maquette) | couvert (fiche publique de l'API) | ajouté (sans connexion) |
| Équipements à surveiller | `/inventaires/fantomes` | (sans maquette) | couvert (`GET /inventories/ghosts`) | ajouté |
| Inventaires (liste et détail) | `/inventaires`, `/inventaires/:id` | `gestion_des_stocks_inventaires` | partiel (campagnes de contrôle) | refait |
| Maintenance | `/maintenance` | `maintenance_r_parations` | sans équivalent (statut seul) | refait |
| Catégories (liste, formulaire, import, vidage) | `/categories` | (sans maquette ; reprise de l'ancien projet) | couvert | ajouté, ADMIN seulement |
| Départements et Nouveau département | `/departements` | `d_partements`, `nouveau_d_partement_equip_core` | couvert | refait |
| Utilisateurs et Nouvel utilisateur | `/utilisateurs` | `gestion_des_utilisateurs`, `nouvel_utilisateur_equip_core` | partiel | refait |
| Audit et journaux système | `/audit` | `audits_journaux_syst_me` | couvert | refait |
| Paramètres (préférences, sécurité, rôles) | `/parametres` | `param_tres_s_curit`, `param_tres_s_curit_equip_core`, `pr_f_rences_syst_me_equip_core` | partiel (droits en lecture seule ; MFA et liste blanche d'IP sans équivalent) | refait, branché |
| Page introuvable, accès refusé | `*`, `/acces-refuse` | (sans maquette) | sans objet | ajouté |

## Détail d'un équipement — `GET /equipments/:id` et `GET /assignments?equipmentId=`

- **Fourni par l'API** (affiché) : la fiche complète (identité, caractéristiques, achat, garantie, état, dates de mise en service et de
  retrait, notes, photo), l'historique des affectations (début, fin, bénéficiaire, retour et son état), la fiche publique
  (`GET /public/equipments/:id`, sans connexion). Le **cycle de vie** est composé côté client à partir de la fiche et de ses
  affectations : enregistrement, achat, mise en service, affectations (début et fin), mise hors service.
- **Actions selon le statut, comme le backend** : disponible → Affecter ; affecté → Retourner / Transférer ; en maintenance → Remettre en
  service ; à compléter → Compléter la fiche ; retiré → aucune. Le menu propose Modifier, Mettre en maintenance (si disponible) et
  Supprimer ou Retirer.
- **Suppression : les deux refus de l'API sont expliqués** avant l'appel :
  - équipement **affecté** (`EQUIPMENT_HAS_ACTIVE_ASSIGNMENT`) : « Suppression impossible », avec le chemin pour le retourner d'abord ;
  - équipement **avec historique** d'affectations ou d'inventaires (`EQUIPMENT_HAS_HISTORY`) : on propose de le **retirer du parc** (statut
    Retiré) au lieu de le supprimer. L'écran ne connaît que l'historique d'affectations ; l'appartenance à un inventaire n'est pas visible
    sans appel supplémentaire, le backend reste l'autorité.
- **Dans la maquette mais absent de l'écran refait** :
  - onglets **« Journal de maintenance »** et **« Historique »** détaillé (microprogramme, diagnostics, interventions) : aucun module de
    maintenance, aucun journal d'événements par équipement (`GET /audit-logs` n'est pas filtrable par équipement) ;
  - caractéristiques techniques (**adresse MAC**, fabricant distinct de la marque, numéro de bon de commande) : absentes du modèle ;
  - bouton **« Signaler un problème »** : pas d'équivalent ; remplacé par « Mettre en maintenance » (changement de statut) ;
  - **code QR dessiné** : la fiche affiche l'adresse de la fiche publique et un bouton « Copier le lien ». Le tracé du QR demande une
    bibliothèque côté frontend (le backend ne génère aucune image) ; à ajouter au recodage ;
  - garantie « Premium Support SLA » : pas de niveau de service dans le modèle.
- **Modification** : le lien « Modifier la fiche » mène à une adresse (`/equipements/:id/modifier`) dont l'écran reste à faire ; il partagera le
  formulaire de la tâche 6.3.
- **Rôles** : l'écriture (affecter, retourner, modifier, supprimer) est réservée aux gestionnaires ; l'écran devra masquer ces actions aux
  autres rôles (non simulé ici).

## Parc d'équipements — `GET /equipements`

- **Fourni par l'API** (affiché) : recherche (`search`), filtres statut et catégorie, tri (`sortBy` : date de création, nom, numéro de série,
  statut), pagination, export CSV/XLSX qui respecte les filtres, affectation groupée. L'état de la liste (recherche, filtres, tri, page)
  est porté par l'adresse : bouton retour, rechargement et partage de lien restituent la même liste.
- **Dans la maquette mais absent de l'écran refait** :
  - filtres **« Marque / fabricant »** et **« Centre de coût »** : l'API ne filtre pas sur la marque et le centre de coût n'existe pas dans
    le modèle (la marque est seulement cherchable par le champ de recherche) ;
  - colonne **« Utilisateur actuel »** : la liste des équipements ne renvoie pas le bénéficiaire de l'affectation en cours ; l'obtenir
    exigerait un appel par équipement ou une jointure côté backend. À décider au recodage (le détail d'un équipement affiche son
    historique d'affectations) ;
  - statut **« En réparation / Opérationnel »** : les statuts réels sont Disponible, Affecté, En maintenance, À compléter, Retiré ;
  - « Exporter la sélection » : la route d'export prend des **filtres**, pas une liste d'identifiants. Seul l'export de la liste
    filtrée est proposé ; l'export d'une sélection n'a pas d'équivalent.
- **Tri par date et période d'ajout** : « Plus récents » et « Plus anciens » utilisent `sortBy=createdAt` avec `sortOrder=desc|asc`
  (**couvert**). Le filtre de **période « Ajouté du / au »** (calendrier natif, bornes incluses, porté par `?du=…&au=…`) **n'a pas
  d'équivalent** : `GET /equipments` n'accepte aucun filtre de dates. Il est **simulé** sur les données fictives
  (`createdFrom` / `createdTo` dans `data/providers/resources.ts`). **Décision au recodage** : ajouter ces deux paramètres côté API (ils
  portent sur la date de création de la fiche, pas sur la date d'achat), ou retirer le filtre. Une fin antérieure au début est refusée
  à la saisie (message, liste inchangée) et ignorée si elle arrive par un lien.
- **Colonne « Actions »** : voir le détail, modifier, supprimer, en boutons à icône (liens pour voir et modifier, bouton pour supprimer).
  La suppression réutilise les règles de la fiche (`EquipmentDeleteDialog`) : refusée si l'équipement est affecté
  (`EQUIPMENT_HAS_ACTIVE_ASSIGNMENT`), « retrait du parc » s'il a un historique (`EQUIPMENT_HAS_HISTORY`), sinon suppression
  définitive après confirmation ; simulée (aucune donnée n'est modifiée). Pour que la colonne reste visible sans défilement, la
  **catégorie** n'apparaît qu'à partir de 1280 px et l'**emplacement** qu'à partir de 1536 px (toujours présents dans les cartes mobiles
  et sur la fiche). Le masquage de l'action selon le rôle (`equipment:write`) n'est pas simulé.
- **Sélection et affectation groupée** : l'affectation groupée du backend est « tout ou rien » (`BULK_ASSIGNMENT_REFUSED`) et
  n'accepte que des équipements disponibles ; l'écran désactive donc « Affecter la sélection » dès qu'un équipement non disponible est
  coché, et dit pourquoi. La sélection est propre à la page affichée et se vide quand la liste change.
- **Recherche** : la saisie s'affiche tout de suite et la requête part après une pause de 250 ms ; pendant le rechargement, la liste
  précédente reste visible, atténuée, au lieu d'un squelette à chaque filtre.
- **Rôles** : la création, l'export et l'affectation dépendent des permissions (`equipment:export`, etc.) ; l'écran devra masquer les
  actions que le rôle ne peut pas faire (non simulé ici).

## Rapports — **aucune route de rapports** dans l'API

- **Écran sans équivalent backend** : la maquette (« Analytics Hub ») repose sur des coûts mensuels (exploitation et investissement),
  l'efficacité de la maintenance (MTTR, MTBF, taux d'utilisation des techniciens), le cycle de vie des actifs (achat → sortie) et un
  générateur de graphiques par glisser-déposer. **Aucune de ces données n'existe** : le backend n'a ni module de maintenance, ni
  historique de coûts, ni amortissement, ni agrégat temporel. Ces éléments sont **retirés** de l'écran refait plutôt que simulés.
- **Ce que l'écran affiche à la place** : uniquement des rapports calculables **côté client** à partir de `GET /equipments` et
  `GET /assignments` (aucune route dédiée à créer, mais le calcul se fait sur des listes complètes) :
  - **valeur d'acquisition par catégorie** (somme des prix d'achat en FCFA ; les équipements sans prix sont signalés et exclus de la
    somme, jamais comptés pour zéro en silence) ;
  - **garanties à échéance** (expirées ou expirant sous 90 jours, équipements retirés exclus) ;
  - **retours en retard** (affectations en cours dont le retour prévu est dépassé) ;
  - **équipements à compléter** (numéro de série provisoire `TMP-`).
- **Export** : seule la route `GET /equipments/export?format=csv|xlsx` existe. Elle couvre les rapports sur les équipements (garanties,
  à compléter) mais **pas** les affectations en retard : l'export de ce rapport n'a pas d'équivalent API.
- **Décisions attendues au recodage** :
  - calculer ces rapports côté client (volumes limités) ou ajouter des routes d'agrégation côté backend ;
  - créer un module de maintenance et un historique de coûts si les rapports de la maquette doivent exister, ou les abandonner ;
  - ajouter une route d'export des affectations si le rapport « retours en retard » doit être exportable.
- **Rôles** : la lecture des équipements et des affectations dépend des permissions du rôle ; l'écran devra masquer les rapports qu'un rôle
  ne peut pas lire (non simulé ici).

## Tableau de bord — `GET /dashboard/kpis` et `GET /audit-logs`

- **Fourni par l'API** (affiché) : total d'équipements, répartition par statut (avec les libellés de l'API), équipements par catégorie
  (total et disponibles), affectations en cours par type de bénéficiaire, inventaires en cours, et l'activité récente (huit
  dernières entrées du journal d'audit, réservé aux rôles Administrateur, Responsable et Auditeur).
- **Dans la maquette mais absent de l'écran refait** (aucune donnée côté API) :
  - **« Évolution du parc »** (courbe ajouté / actif / retiré sur 30 jours) : le tableau de bord n'agrège que l'instant présent, pas
    d'historique ;
  - **« Équipements par département »** : l'API agrège par type de bénéficiaire (utilisateur, département, poste), pas par département ;
  - **« Alertes et tâches »** (serveurs hors ligne, maintenances à traiter, affectations à clôturer) : aucun module d'alerte ni de
    maintenance ; l'indicateur « Alertes » de la maquette est donc retiré ;
  - **sélecteur de période** (« 30 jours ») et **recherche globale** de la barre haute : aucune route ne les alimente.
- **Décisions attendues au recodage** : ajouter une série temporelle au backend (évolution du parc) ou renoncer à ce graphique ;
  décider si « alertes » doit exister (par exemple garanties expirées, affectations en retard : les données existent, l'agrégat non).
- **Actions** : « Exporter le parc » (route d'export CSV/XLSX existante, simulée ici) et « Ajouter un équipement ».
- **Pas de « chiffre héros »** : trois chiffres clés réunis dans une seule carte, qui mènent chacun à leur écran, plutôt que six tuiles
  identiques.
- **Autorisations** : le journal d'audit n'est pas lisible par le rôle Employé ; la carte « Activité récente » devra être masquée
  pour lui au recodage (non simulé ici).

## Connexion — `POST /auth/login`

- **Champs de l'API** : `email`, `password` (aucune règle de longueur à la connexion). Réponse d'échec identique quel que soit le
  compte (`INVALID_CREDENTIALS`) : l'écran affiche le même message dans tous les cas.
- **Dans la maquette mais absent de l'écran refait** (aucun équivalent API ni besoin avéré) :
  - connexion unique « Google Workspace » et « Azure Active Directory » : **pas d'authentification externe** dans le backend ;
  - « Récupérer l'accès » (mot de passe oublié) : **aucune route** de réinitialisation. À décider : l'ajouter au backend ou garder un
    contact administrateur.
- **Conservé** : « Rester connecté sur cet appareil » (choix du stockage du jeton de rafraîchissement, côté frontend uniquement).
- **Données fictives** : tout couple valide est accepté, sauf le mot de passe `incorrect` (identifiants refusés). `?etat=erreur`
  simule un serveur injoignable.

## Inscription — `POST /auth/register`

- **Champs de l'API** : `email`, `password` (8 à 128 caractères), `firstName`, `lastName` (1 à 100). Le rôle est **toujours** `EMPLOYE`
  (l'écran le dit).
- **Dans la maquette mais absent** : « Nom de l'entreprise » et « Poste » (le modèle utilisateur n'a que le rattachement à un
  département et à un poste, attribués par un administrateur, pas à l'inscription) ; jauge de force du mot de passe (l'API n'impose
  que la longueur) ; connexion unique externe (voir ci-dessus).
- **Données fictives** : l'adresse `admin@equipcore.example` est « déjà utilisée » (erreur de champ renvoyée par le serveur).
  `?etat=erreur` simule un serveur injoignable.

## Nouvel équipement et modification — `POST /equipments` et `PATCH /equipments/:id`

- **Fourni par l'API** (saisi) : nom, numéro de série, catégorie, fournisseur, marque, modèle, code-barres, emplacement, statut, état,
  date d'achat, prix (FCFA), fin de garantie, mise en service et hors service, notes. La validation reprend les règles du schéma du
  backend (longueurs, prix positif, dates ISO, hors service non antérieur à la mise en service) avec des messages qui disent quoi faire.
- **Statut « Affecté »** jamais proposé : réservé au module d'affectation. Un équipement déjà affecté garde son statut (champ verrouillé).
- **Soumission simulée** : numéro de série déjà utilisé → erreur sur le champ (`SERIAL_NUMBER_ALREADY_EXISTS`) avec lien vers la fiche
  existante ; `?etat=erreur` → message général, saisies conservées ; double envoi ignoré ; « Annuler » demande confirmation si la saisie
  a été modifiée.
- **Sans équivalent API** (non repris) : glisser-déposer de la photo à la création (la photo s'ajoute depuis la fiche via
  `PUT /equipments/:id/image`), adresse MAC et autres champs techniques de la maquette.

## Affectations — `GET /assignments`, `POST /assignments`, `POST /assignments/bulk`, `POST /assignments/:id/transfer`, `POST /assignments/:id/return`

- **Fourni par l'API** (affiché) : liste filtrable par statut (en cours, retournées, transférées) avec recherche, bénéficiaire résolu
  (utilisateur, département ou poste), dates d'affectation et de retour prévu, état à la remise. Indicateurs « en cours », « retours en
  retard » et « à rendre sous 7 jours » : l'API fournit `GET /assignments/active-summary`, ici calculés sur les affectations en cours.
- **Affecter** : un ou plusieurs équipements, tout ou rien (`BULK_ASSIGNMENT_REFUSED` si l'un n'est plus disponible), bénéficiaire
  de type utilisateur, département ou poste. **Transférer** : vers un utilisateur seulement, jamais le détenteur actuel.
  **Retourner** : l'état au retour (bon, endommagé, perdu) est obligatoire.
- **Entrées** : « Affecter » / « Retourner » / « Transférer » depuis la fiche d'un équipement, « Affecter la sélection » depuis la liste.
- **Simulation** : les enregistrements ne modifient pas les données fictives (notification « simulation ») ; `?etat=erreur` affiche
  l'échec du serveur dans la modale.
- **Sans équivalent API** (non repris) : export rapide, notifications et aide du bandeau de la maquette, avatars des bénéficiaires.

## Scanner, étiquettes, fiches PDF et équipements à surveiller

- **Numéro d'inventaire** (`INV-0042`) : champ `inventoryNumber` de l'API (séquence, jamais réutilisé, non modifiable). Colonne de la liste du parc, recherche, export, fiche publique.
- **QR code** : adresse `/e/<identifiant>` générée dans le navigateur ; la page publique n'affiche que les champs de la fiche publique de l'API.
- **Scanner** : caméra (PC, téléphone) ou saisie ; scan simple = résumé ; mode inventaire = `PATCH /inventories/:id/items/:itemId` avec `found: true` et, si besoin, `foundLocation`. La caméra exige HTTPS ; sans elle, la saisie du numéro reste disponible.
- **Résultat d'une ligne** : `result` (`VERIFIED`, `OTHER_LOCATION`, `NOT_FOUND`, `UNVERIFIED`) ; à la clôture, une ligne jamais pointée compte comme introuvable. Campagne par service : `departmentId` à la création.
- **Fiche PDF** : générée dans le navigateur (historique lu par `GET /assignments?equipmentId=`), 100 fiches au plus par fichier.
- **Équipements à surveiller** : `GET /inventories/ghosts?months=` (introuvables aux deux derniers inventaires, ou affectés sans vérification depuis N mois) ; compteur `inventories.ghostEquipments` du tableau de bord pour les rôles qui lisent les inventaires.
- **Tableau de bord, vue d'ensemble** : `overview.situation` (groupes disjoints dont la somme égale le total), `overview.parkValue` (prix d'achat des équipements non retirés, sans amortissement ; équipements sans prix comptés à part), `overview.topDepartments`. **Pas de coût de maintenance** : aucun coût n'est enregistré (tranche maintenance).

## Mobile et application installable — aucun appel d’API nouveau

- **Barre basse** : Accueil, Parc, Scanner (centre), Inventaires (ou Affectations), Plus. Les destinations que le rôle ne peut pas ouvrir n’y figurent pas.
- **Scanner sur téléphone** : mêmes appels qu’avant (`PATCH /inventories/:id/items/:itemId`) ; la feuille de résultat traduit l’issue (identifié, vérifié, déjà vérifié, hors campagne, campagne clôturée, introuvable, serveur injoignable).
- **Accueil réduit** (`MobileHomeSummary`) : maquette seulement (`/design/mobile`), non branché au tableau de bord pour ne pas dupliquer ses chiffres.
- **PWA niveau A** : installable, aucune donnée en cache, page « Connexion requise » hors ligne. Détails et contrôle manuel : `README.md` du frontend.

## Inventaires — `GET /inventories`, `POST /inventories`, `GET /inventories/:id`, `PATCH /inventories/:id/items/:itemId`, `POST /inventories/:id/close`

- **Fourni par l'API** (affiché) : campagnes (titre, statut en cours / clôturée, dates, créateur), totaux trouvés / non trouvés,
  lignes par équipement avec pointage (trouvé ou non), note (500 max) et date de contrôle. « À contrôler » = non trouvé et jamais
  pointé ; « Introuvable » = pointé non trouvé (l'API regroupe les deux dans `missing`).
- **Actions simulées** : nouvelle campagne (titre de 3 à 150 caractères), marquer trouvé / introuvable (avec note), clôturer
  (prévient du nombre d'équipements non contrôlés ; ensuite lecture seule, `INVENTORY_CLOSED`).
- **Non repris dans l'écran** : ajout d'équipements à une campagne (`POST /inventories/:id/items`, jusqu'à 500), à brancher au recodage.
- **Sans équivalent API — maquette « gestion des stocks »** : quantités en stock, seuil minimal, valeur unitaire, alertes de rupture,
  réapprovisionnement, répartition des stocks par famille. L'API suit des équipements individuels (un numéro de série chacun),
  pas des stocks de consommables : l'écran de la maquette n'est pas reproduit.

## Maintenance — statut `IN_MAINTENANCE` seulement

- **Fourni par l'API** (affiché) : les équipements au statut « En maintenance » (`GET /equipments?status=IN_MAINTENANCE`), leur
  nombre et leur part du parc. « Remettre en service » correspond à un changement de statut (simulé).
- **Sans équivalent API** (non repris) : tickets d'intervention, priorité, technicien assigné, date planifiée, avancement (À faire /
  En cours / Terminé), vue calendrier, audit planifié. Une vraie gestion de la maintenance demanderait un nouveau module backend.

## Départements — `GET /departments`, `POST /departments`, `PATCH /departments/:id`, `DELETE /departments/:id`

- **Fourni par l'API** (affiché) : nom, description, actif ou non, nombre d'utilisateurs et de postes. Création et modification dans une
  même modale (nom de 2 à 100 caractères, description 500 max, `DEPARTMENT_ALREADY_EXISTS` en erreur de champ).
  Suppression : refusée tant que des équipements sont affectés au département ou à l'un de ses postes
  (`DEPARTMENT_HAS_ACTIVE_ASSIGNMENTS`) ; sinon les postes sont supprimés et les utilisateurs détachés, ce que la confirmation annonce.
- **Sans équivalent API** (non repris) : responsable du département, code (« DPT-ENG-01 »), nombre d'actifs gérés et courbe d'évolution.
- **Postes** : gérés par `GET/POST/PATCH/DELETE /positions`, sans écran dédié dans les maquettes ; non repris ici.

## Utilisateurs — `GET /users`, `POST /users`, `PATCH /users/:id/role`, `POST /users/:id/deactivate|reactivate`

- **Fourni par l'API** (affiché) : nom, e-mail, département, rôle (en toutes lettres) et statut, filtres par rôle et statut, recherche,
  pagination. Création (rôle Employé par défaut, poste limité au département choisi, `EMAIL_ALREADY_USED`), changement de rôle,
  désactivation / réactivation. Refus simulés comme l'API : `LAST_ADMIN_PROTECTED`, `USER_HAS_ACTIVE_ASSIGNMENTS`.
- **Sans équivalent API** (non repris) : dernière connexion, statut « verrouillé », rôles « Éditeur » / « Lecteur » de la maquette
  (l'API a Administrateur, Responsable, Auditeur, Employé), avatars photo (initiales à la place), export rapide.
- **Non repris dans l'écran** : modification du profil, photo de profil (`PUT /users/:id/avatar`), suppression d'un compte.

## Audit — `GET /audit-logs`

- **Fourni par l'API** (affiché) : date et heure, action (libellé français + code technique), auteur, module, objet concerné,
  métadonnées dans une modale de détail. Filtres : recherche, module (catégorie), jour exact. Pagination.
- **Sans équivalent API** (non repris) : identifiant de journal « LOG-892A-4B », statut succès / échec de l'action, export du rapport,
  plage de dates (l'API filtre un seul jour).

## Paramètres

- **Préférences** : choix du thème clair / sombre / système, appliqué immédiatement et mémorisé sur l'appareil (stockage local,
  aucune API). Non repris : langue, fuseau, unités, format de date, contraste élevé, accélération matérielle, cache, sauvegarde automatique.
- **Sécurité** : changement de mot de passe (actuel, nouveau de 8 à 128 caractères, confirmation) par `PATCH /auth/password` (route
  ajoutée pour la liaison : la session en cours reste ouverte, les autres sont fermées). Non repris : authentification multifacteur, liste blanche d'adresses IP.
- **Rôles et droits** : matrice en lecture seule, reprise de `src/shared/auth/permissions.ts`. Non repris : création de rôles
  personnalisés, matrice modifiable, notifications, intégrations API, profil et organisation.

## Pages d'erreur

- « Page introuvable » : toute adresse inconnue, tout écran masqué (Maintenance, Rapports en mode `api`) et toute route interdite au rôle
  (sans révéler que la page existe). Un visiteur sans session est renvoyé à la connexion. Elle garde la coque et propose le retour au
  tableau de bord. « Accès refusé » (`/acces-refuse`) reste disponible comme page.

## Synthèse : ce que les maquettes demandent et que l'API n'a pas

À trancher au recodage, du plus structurant au plus léger. Chaque point est détaillé dans la section de son écran.

| Besoin des maquettes | Écrans | Décision attendue |
|---|---|---|
| Gestion de la maintenance (tickets, priorité, technicien, planification) | Maintenance | Nouveau module backend, ou rester sur le simple statut « En maintenance » |
| Stocks de consommables (quantités, seuils, valeur, réapprovisionnement) | Inventaires | Nouveau module backend, ou abandonner : l'API suit des équipements individuels |
| MFA, liste blanche d'IP | Paramètres | Selon la priorité (le changement de mot de passe existe : `PATCH /auth/password`) |
| Rapports (répartitions, tendances, export) | Rapports | Aujourd'hui calculés côté client sur les listes : ajouter des routes d'agrégation si le volume le justifie |
| Rôles « Éditeur » / « Lecteur », rôles personnalisés, matrice modifiable | Utilisateurs, Paramètres | Garder les 4 rôles actuels (recommandé) ou étendre le modèle |
| Dernière connexion, compte verrouillé | Utilisateurs | Ajouter les champs au modèle utilisateur |
| Statut de succès / échec et identifiant de journal | Audit | Ajouter un résultat aux entrées du journal |
| Responsable et code d'un département | Départements | Ajouter les champs au modèle d'organisation |
| Photo à la création d'un équipement, adresse MAC | Nouvel équipement | Photo : enchaîner création puis `PUT /equipments/:id/image` ; MAC : champ à ajouter si utile |
| Recherche texte des affectations | Affectations | Retirée en mode `api` : ajouter un paramètre `search` à `GET /assignments` si elle doit revenir |
| Cookie `HttpOnly` pour le jeton de rafraîchissement | Session | À faire au déploiement (aujourd'hui `localStorage`) |

## Coque d'application : pied de page

- Pied de page minimal sous le contenu de chaque écran de la coque (pas sur connexion et inscription) : produit, mention © de l'année et
  numéro de version lu dans `package.json` à la compilation. **Aucun lien** (aide, contact, mentions légales) : ces pages n'existent
  pas ; à ajouter avec leur contenu si le besoin se confirme.
- Il reste en bas de la fenêtre quand le contenu est court, et réserve sur mobile la hauteur de la barre de navigation basse.
- Aucun équivalent dans les maquettes d'origine, aucun lien avec l'API.
