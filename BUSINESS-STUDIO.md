# Business Studio 2.0 — lot 1
Version de développement, non publiée. Le référentiel financier et les données de clients ne sont pas inclus dans le dépôt.
- Lancer uniquement depuis une copie locale du code ou un environnement de test séparé, jamais depuis le site de production.
- Importer le référentiel privé JSON dans Business Studio. Les paramètres et simulations sont conservés dans une clé localStorage dédiée.
- Les simulations liées à un événement ne modifient pas les fiches du planning. Chaque sauvegarde de simulation est un nouvel instantané.
- Les exports clients sont des propositions non contractuelles (impression PDF via navigateur), pas des devis numérotés.
- La sauvegarde générale contient les événements bruts et les données Business Studio. Pour restaurer le volet Business Studio, utiliser son propre bouton de restauration, qui accepte aussi la sauvegarde générale. Le bouton de restauration historique ne restaure que les événements et les réglages historiques.
- Une sauvegarde de l'ancien format n'a pas besoin de migration pour l'ouverture de l'application : la base IndexedDB et le schéma historique sont inchangés.
- À réaliser : recette navigateur / Mac / iPhone, registre détaillé des actifs, devis numérotés et cycle d'acceptation, conversion contrôlée en réservation, tableau de bord avancé, validation fiscale et juridique, intégration complète des sauvegardes.

## Lot 2 — registre matériel
Importer le fichier privé d'inventaire dans Business > Parc matériel. L'inventaire et ses journaux sont compris dans la sauvegarde Business Studio. L'application des coûts au catalogue est volontaire et ne change ni les prix de vente ni les instantanés. Les équipements prévisionnels ou au statut inconnu peuvent être simulés, mais signalés. Les valeurs inconnues sont exclues uniquement après confirmation. Le capital restant et les sorties réelles sont saisis manuellement. Le journal d'entretien ne modifie pas automatiquement les charges fixes. Aucun inventaire privé n'est présent dans le dépôt.

Tests reproductibles (Node.js) : `node tests/business.test.cjs`. Les coûts modifiés dans l'inventaire sont signalés jusqu'à leur application explicite au catalogue.
