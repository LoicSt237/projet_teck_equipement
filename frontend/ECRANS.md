# Écrans : maquette d'origine, couverture par l'API, décisions attendues

Ce fichier suit chaque écran refait : sa maquette d'origine (`projet_gestion_equipement/design_interface`), ce que l'API actuelle
couvre, et ce qui reste à décider au recodage. Chaque écran refait ajoute ou met à jour sa ligne.

Légende de la couverture : **couvert** (l'API fournit tout ce que montre l'écran), **partiel** (une partie de l'écran n'a pas
d'équivalent), **sans équivalent** (aucun module backend ne correspond).

## Vue d'ensemble

| Écran | Adresse | Maquette d'origine | Couverture API | État |
|---|---|---|---|---|
| Connexion | `/connexion` | `connexion_equip_core` | partielle | refait |
| Inscription | `/inscription` | `inscription_equip_core` | partielle | refait |
| Tableau de bord | `/` | `tableau_de_bord_analytics_performance` | partielle | refait |
| Rapports et analyses | `/rapports` | `rapports_analyses` | sans équivalent | à faire |

## Tableau de bord — `GET /dashboard` et `GET /audit-logs`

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
