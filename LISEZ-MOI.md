# DJ Planner V1.4.0 — Synchronisation Google Calendar

## Architecture
DJ Planner reste la source principale.

Flux :
**DJ Planner → Google Calendar → Calendrier Apple**

Agenda Google cible :
`DJ Planner`

Compte Google attendu :
`edouardkinner.event@gmail.com`

## Données synchronisées
Pour les prestations en option ou confirmées :
- date ;
- heure d'arrivée / début ;
- heure de fin ;
- lieu et adresse ;
- contact et téléphone ;
- public ;
- styles ;
- préconisations ;
- matériel à apporter ;
- notes opérationnelles.

Pour les journées verrouillées :
- événement journée entière « INDISPONIBLE DJ » ;
- motif et note.

## Données jamais envoyées
- cachet ;
- frais de déplacement ;
- acompte ;
- solde ;
- statut de paiement ;
- facture ;
- calcul de charges ;
- données fiscales.

## Règles
- OPTION : crée/met à jour `OPTION DJ • Lieu`.
- CONFIRMÉE : crée/met à jour `DJ • Lieu`.
- ANNULÉE : supprime l'événement Google associé.
- INDISPONIBLE : crée un événement journée entière.
- DÉVERROUILLAGE : supprime l'indisponibilité de Google.
- Les anciennes prestations passées non encore synchronisées ne sont pas envoyées automatiquement.
- Les événements Google déjà liés conservent leur identifiant pour éviter les doublons.
- Une propriété privée `djPlannerId` est aussi stockée dans Google Calendar pour retrouver un événement si nécessaire.

## Connexion
La PWA utilise Google Identity Services et le scope :
`https://www.googleapis.com/auth/calendar.events.owned`

Le Client ID OAuth peut être présent dans une application Web publique.
**Aucun client secret n'est intégré dans DJ Planner.**

Le jeton d'accès Google reste uniquement en mémoire de la session.
À l'expiration ou après fermeture de la PWA, il faut utiliser « Reconnecter Google ».
Les modifications réalisées hors connexion Google restent locales et passent en attente.

## Premier test
1. Mettre à jour GitHub Pages avec la V1.4.0.
2. Sur iPhone, recharger une fois le site/PWA.
3. Plus > Google Calendar > Connecter Google.
4. Choisir `edouardkinner.event@gmail.com`.
5. Accepter l'accès Calendar.
6. La première connexion synchronise les options, prestations confirmées et indisponibilités futures.
7. Vérifier l'agenda secondaire `DJ Planner`.

## Mise à jour GitHub
1. Décompresse `DJ_Planner_V1_4_0.zip`.
2. GitHub > `dj-planner`.
3. `Add file` > `Upload files`.
4. Dépose tout le contenu, y compris `google-sync.js`.
5. Commit conseillé : `DJ Planner V1.4.0 - Google Calendar sync`.
6. Attends GitHub Pages.
7. Recharge Safari puis relance la PWA.

Cache PWA : `dj-planner-v1-4-0`.
