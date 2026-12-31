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

## Lot 3 — Devis & propositions
- Accès depuis Business ou Plus. Créer un brouillon à partir d'une simulation sauvegardée. L'identité et les conditions applicables sont à renseigner dans le registre privé. L'émission est bloquée jusqu'à la confirmation de la vérification juridique et fiscale.
- Numéros uniques dans le registre local : D-AAAA-SERIE-0001. Choisir une série différente par appareil ; ne pas émettre simultanément depuis des copies d'une même sauvegarde. L'identité, les lignes, les totaux et les conditions du devis émis sont figés. Une révision issue d'une simulation du même événement reçoit son propre numéro ; elle remplace l'ancienne à l'émission.
- Le suivi de statut et la relance sont manuels ; pas d'envoi ni de notification automatique. Une seule offre acceptée par événement identifié. Les offres alternatives ne sont pas cumulées.
- PDF via impression navigateur. L'e-mail est préparé par mailto ; joindre le PDF manuellement, puis marquer envoyé. Pas de signature électronique, ni validation juridique automatique. Les documents réimprimés annulés/refusés/expirés/remplacés sont identifiés comme historiques.
- Conversion d'un devis accepté : vérification de date, création par IndexedDB add() sans écrasement et aucun encaissement. Si une fiche est déjà associée, seul un lien vers une réservation confirmée de même date et montant est autorisé ; pas de changement de statut, de montant ou d'historique. Une journée déjà occupée est bloquée pour une création. Le devis reste accepté si la conversion échoue. Pour les devis avec TVA, conversion bloquée jusqu'à évolution du tableau financier HT/TTC. La checklist matériel doit être vérifiée manuellement ; aucune synchronisation Google immédiate lors de cette création.
- Sauvegarde : les devis et leurs instantanés figurent dans les sauvegardes Business Studio et générale. La restauration du volet commercial reste dans Business. La numérotation n'est pas synchronisée entre appareils.
- Tests : node tests/quotes.test.cjs (en plus de tests/business.test.cjs).

Le logo est facultatif et importé localement (PNG/JPEG/WebP, 150 Ko maximum). Il est figé dans chaque devis émis. Le comparateur refuse les destinataires, lieux/dates ou identités juridiques différents. Les copies expirées sont signalées même si le statut n'a pas encore été actualisé.

## Lot 4 — pilotage financier
Année civile, réservations par date de prestation et recettes par date de paiement. Le planning conserve les montants TTC, sans réécriture des historiques. La TVA est saisie par fiche (vide = inconnue, 0 = franchise confirmée). Les hypothèses temporaires du pilotage ne modifient aucune fiche. Les devis avec TVA peuvent créer une nouvelle réservation TTC avec instantané HT/TVA exact ; association à une fiche existante seulement si TTC, HT et taux concordent. Les montants issus d'un devis sont verrouillés dans le formulaire historique. Le tableau historique conserve sa période mai-avril et provisionne maintenant tous les encaissements HT connus, indépendamment de la case facture. Les montants inconnus sont exclus des provisions et signalés. La rentabilité utilise coûts et temps saisis ou estimation de simulation compatible ; couverture affichée. Les projections restent distinctes des recettes et du disponible réellement constaté. TVA brute estimée avant déduction, taux de prélèvement hypothétiques, aucune déclaration automatique. Les paramètres et analyses sont inclus dans la sauvegarde Business Studio.

Tests du pilotage : `node tests/finance.test.cjs`. Les graphiques de rentabilité conservent les valeurs négatives. La mention facture envoyée est un indicateur documentaire, pas une preuve d'émission de facture.
