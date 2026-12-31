# Business Studio 2.0 — lot 1
Version de développement, non publiée. Le référentiel financier et les données de clients ne sont pas inclus dans le dépôt.
- Lancer uniquement depuis une copie locale du code ou un environnement de test séparé, jamais depuis le site de production.
- Importer le référentiel privé JSON dans Business Studio. Les paramètres et simulations sont conservés dans une clé localStorage dédiée.
- Les simulations liées à un événement ne modifient pas les fiches du planning. Chaque sauvegarde de simulation est un nouvel instantané.
- Les exports clients sont des propositions non contractuelles (impression PDF via navigateur), pas des devis numérotés.
- La sauvegarde générale contient les événements bruts et les données Business Studio. Pour restaurer le volet Business Studio, utiliser son propre bouton de restauration, qui accepte aussi la sauvegarde générale. Le bouton de restauration historique ne restaure que les événements et les réglages historiques.
- Une sauvegarde de l'ancien format n'a pas besoin de migration pour l'ouverture de l'application : la base IndexedDB et le schéma historique sont inchangés.
- À réaliser : recette navigateur / Mac / iPhone, registre détaillé des actifs, devis numérotés et cycle d'acceptation, conversion contrôlée en réservation, tableau de bord avancé, validation fiscale et juridique, intégration complète des sauvegardes.
