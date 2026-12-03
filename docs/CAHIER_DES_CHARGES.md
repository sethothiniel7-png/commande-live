# Cahier des charges — LiveShop

> **Pour l'agent de code :** ce document est la référence du projet. Respecte-le dans chaque tâche.
> Si une demande le contredit, ou si un point n'y est pas précisé, **demande avant de coder**, au lieu de deviner.
> Version de référence : le document partagé du 3 décembre 2026. Ce fichier en est une copie : en cas de différence, c'est le document partagé qui fait foi.

## 1. Présentation

LiveShop permet aux vendeuses qui font des lives (TikTok, Facebook, WhatsApp) de noter leurs commandes en quelques secondes, de suivre les acomptes Wave et la livraison, et aux clientes de suivre leur commande jusqu'à la réception.

**Le problème.** Pendant un live, la vendeuse note les commandes à la main ou de mémoire dans les commentaires. Elle oublie des clientes, vend deux fois la dernière pièce, perd la trace des acomptes et des colis envoyés. La cliente, elle, ne sait pas où en est sa commande.

**Objectifs de la V1 :**

- Noter une commande pendant un live en 5 secondes maximum.
- Ne jamais vendre une pièce qui n'est plus en stock.
- Savoir à tout moment ce qui est encaissé et ce qui reste à encaisser.
- Suivre chaque commande de la réservation à la réception confirmée par la cliente.
- Laisser une trace de chaque étape : rien n'est modifié ni effacé.

**Référence visuelle :** la maquette validée (écrans 0 à 18). En cas de doute entre ce document et la maquette, on tranche ensemble et on met à jour les deux.

## 2. Utilisateurs et rôles

Trois profils utilisent l'appli ; chacun ne voit que ses propres données.

| Rôle | Qui | Compte | Ce qu'il peut faire |
| --- | --- | --- | --- |
| Vendeuse | Commerçante qui vend en live | Obligatoire (numéro + code SMS) | Gérer catalogue et stock, noter les commandes en live, confirmer acomptes et livraisons, voir ses chiffres |
| Cliente avec compte | Acheteuse régulière | Facultatif (numéro + code SMS) | Voir toutes ses commandes, suivre des boutiques, être prévenue des lives, profil pré-rempli |
| Cliente sans compte | Acheteuse occasionnelle | Aucun | Voir les boutiques, suivre une commande et confirmer la réception via le lien reçu sur WhatsApp |

Un rôle administrateur (modération, support) n'est pas dans la V1.

## 3. Périmètre de la V1

La V1 couvre le parcours complet d'une vente, du live à la réception, sans paiement intégré dans l'appli.

**Dans la V1 :**

- Connexion et inscription par numéro de téléphone et code (vendeuse et cliente).
- Création de la boutique et lien public de boutique.
- Catalogue : produits, codes (ex. ROBE-12), variantes (taille, pointure), stock, liste d'attente quand un produit est épuisé.
- Mode live : saisie express d'une commande.
- Liste et détail des commandes, avec historique des étapes.
- Confirmation manuelle de l'acompte par la vendeuse (elle vérifie son Wave), avec la capture d'écran du paiement jointe par la cliente comme preuve.
- Envoi du lien de suivi à la cliente par WhatsApp (lien pré-rempli, envoyé par la vendeuse).
- Suivi de commande et confirmation de réception côté cliente.
- Découverte des boutiques (en live ou non) et suivi de boutiques.
- Tableau de bord simple de la vendeuse (ventes, encaissé, reste à encaisser).

**Hors V1 (plus tard) — ne pas coder sans accord :**

- Paiement Wave ou Orange Money intégré (API, Wave Business) et vérification automatique des acomptes.
- Diffusion du live dans l'appli : le live reste sur TikTok ou Facebook.
- Gestion des livreurs dans l'appli, suivi GPS.
- Abonnements payants, factures, multi-utilisateurs par boutique.
- Envoi automatique de messages WhatsApp (API WhatsApp Business).

## 4. Fonctionnalités par écran

Chaque écran reprend la maquette. Une fonctionnalité est terminée quand tous ses critères d'acceptation sont vérifiés par le chef de projet, pas seulement par l'agent.

### Ouverture et connexion

| N° | Écran | Ce qu'il fait | Critères d'acceptation |
| --- | --- | --- | --- |
| 0 | Ouverture | Choix : acheter, vendre, regarder sans compte | Les 3 boutons mènent aux écrans 16, 8 et 13 |
| 8 | Connexion vendeuse | Numéro +225, mode « déjà un compte » ou « nouvelle » | Bouton actif seulement avec 10 chiffres ; numéro jamais montré aux clientes |
| 9 | Code SMS vendeuse | Code à 6 chiffres, renvoi, option WhatsApp | Code expiré après 10 min ; 5 essais max puis blocage 15 min ; renvoi possible après 60 s |
| 10 | Créer ta boutique | Prénom, nom de boutique, catégories, quartier | Lien `liveshop.ci/<nom>` unique, généré automatiquement ; au moins 1 catégorie |
| 11 | Premier jour | Liste de 4 étapes de démarrage, lien boutique à partager | Les étapes se cochent seules quand l'action est faite (ex. 3 produits ajoutés) |
| 12 | Mon compte | Numéro Wave, Orange Money, alertes, déconnexion | Le numéro Wave est obligatoire avant le premier live |
| 16 | Connexion cliente | Numéro WhatsApp, « déjà commandé » ou « première fois » | « Plus tard » et « Regarder sans compte » ne demandent rien |
| 17 | Code cliente | Même fonctionnement que l'écran 9 | Une cliente connue va à « Mes commandes », une nouvelle à l'inscription |
| 18 | Inscription cliente | Prénom + initiale, quartier, repère, intérêts, alertes | Le repère n'est visible que par la vendeuse et le livreur |

### Côté vendeuse

| N° | Écran | Ce qu'il fait | Critères d'acceptation |
| --- | --- | --- | --- |
| 1 | Accueil | Bouton live, chiffres du jour / 7 jours, liste « À faire maintenant » | Chiffres calculés depuis les commandes, jamais saisis à la main |
| 2 | Mode live | Recherche produit, choix variante, quantité, cliente, acompte, enregistrement | Commande enregistrée en ≤ 3 touches après le choix du produit ; stock réservé immédiatement ; variante épuisée non sélectionnable |
| 3 | Commandes | Liste filtrable par statut | Compteur par statut à jour ; tri du plus récent au plus ancien |
| 4 | Détail commande | Statut, historique, confirmer acompte, envoyer lien de livraison | Chaque action ajoute une ligne d'historique datée ; aucune ligne modifiable |
| 5 | Catalogue | Produits, codes, variantes, stock | Code produit unique dans la boutique ; stock jamais négatif |

### Côté cliente

| N° | Écran | Ce qu'il fait | Critères d'acceptation |
| --- | --- | --- | --- |
| 6 | Boutique publique | Produits par catégorie, fiche produit, bouton WhatsApp | Accessible sans compte par le lien ; produit épuisé affiché « Épuisé » avec un bouton « Me prévenir » (liste d'attente) |
| 7 | Confirmation de réception | « Oui, reçu » ou « Problème » avec motif | Lien personnel, à usage unique, expire 24 h après envoi |
| 13 | Découvrir | Boutiques en live en haut, autres en dessous, recherche, suivre | Une boutique passe « en live » quand la vendeuse active le mode live |
| 14 | Mes commandes | Commandes en cours et terminées, toutes boutiques | Retrouvées par le numéro vérifié ; aucune commande d'un autre numéro visible |
| 15 | Suivi d'une commande | 5 étapes, numéro Wave, livreur, reste à payer | Les étapes reflètent l'historique réel de la commande ; la cliente peut joindre la capture de son paiement Wave |

## 5. Règles métier

Une commande passe par 5 statuts dans un ordre fixe ; chaque changement ajoute une ligne à son historique et rien n'est jamais modifié ni effacé.

**Cycle de vie d'une commande** (qui déclenche le passage entre parenthèses) :

```
En attente d'acompte --(cliente)--> Acompte déclaré --(vendeuse)--> Acompte confirmé --(vendeuse)--> En livraison --(cliente)--> Livrée

Sorties qui arrêtent la commande :
- En attente d'acompte --(24 h sans acompte)--> Annulée (stock remis en vente)
- Acompte déclaré      --(paiement non reçu)---> Annulée (stock remis en vente)
- En livraison         --(problème signalé)----> Litige (la vendeuse rappelle)
```

**Commandes et statuts**

- Une commande appartient à une seule boutique et à un seul numéro de cliente.
- Seule la vendeuse peut confirmer un acompte : la cliente déclare l'avoir envoyé, la vendeuse vérifie sur son Wave et saisit le montant reçu.
- Une commande sans acompte déclaré passe en « Annulée » 24 h après sa création (délai réglable par boutique).
- La vendeuse peut annuler à tout moment avant « En livraison », avec un motif obligatoire.
- « Livrée » n'est atteint que par la confirmation de la cliente (écran 7) ou, à défaut, par la vendeuse 72 h après l'envoi, avec la mention « confirmé par la vendeuse ».

**Historique (journal)**

- Chaque ligne d'historique contient : date et heure, auteur (vendeuse, cliente, système), action, montant éventuel.
- Une erreur se corrige par une nouvelle ligne (ex. « Acompte corrigé : 2 000 F → 2 500 F »), jamais en modifiant l'ancienne.

**Stock**

- Le stock est réservé dès l'enregistrement de la commande en live.
- Une commande annulée remet sa quantité en stock automatiquement.
- Deux commandes enregistrées en même temps ne peuvent pas prendre la dernière pièce : la seconde est refusée avec un message clair.

**Argent**

- Tous les montants sont en francs CFA (XOF), en nombres entiers, affichés avec espace des milliers : « 15 000 F ».
- Reste à encaisser = total − acomptes confirmés. Le solde se paie à la livraison, hors appli en V1.

## 6. Modèle de données (cible)

> **Pour l'agent :** ce modèle est la **cible fonctionnelle**. La base réelle (Supabase, dossier `supabase/migrations/`) utilise parfois d'autres noms (ex. `vendors` au lieu de `shops`). **Ne renomme jamais une table ou une colonne existante** pour coller à ce document : signale l'écart et propose une solution.

Onze tables suffisent pour la V1 ; la table `order_events` est le journal qui rend l'historique impossible à effacer.

| Table | Rôle | Champs principaux | Liens |
| --- | --- | --- | --- |
| `users` | Toute personne connectée | id, phone (unique), role (seller / customer), created_at | — |
| `otp_codes` | Codes de connexion | phone, code_hash, expires_at, attempts | — |
| `shops` | Boutique d'une vendeuse | id, owner_id, name, slug (unique), categories, area, wave_number, accepts_orange_money, is_live | owner_id → users |
| `products` | Article du catalogue | id, shop_id, code, name, price, description, photos, is_active | shop_id → shops ; (shop_id, code) unique |
| `variants` | Taille, pointure… | id, product_id, label, stock (≥ 0) | product_id → products |
| `customers` | Profil cliente | id, user_id (vide si sans compte), phone, display_name, area, landmark | user_id → users |
| `orders` | Une commande | id, public_ref (ex. LS-7F3K2A), shop_id, customer_id, status, total, deposit_expected, created_at | shop_id → shops ; customer_id → customers |
| `order_items` | Lignes de la commande | order_id, variant_id, quantity, unit_price (copié au moment de la commande) | order_id → orders ; variant_id → variants |
| `order_events` | Journal des étapes | id, order_id, type, actor (seller / customer / system), amount, proof_url (capture Wave), note, created_at | order_id → orders ; ajout seulement, jamais de modification |
| `waitlist` | Clientes à prévenir quand un produit épuisé revient | variant_id, customer_id, created_at, notified_at | → variants, → customers |
| `follows` | Boutiques suivies | customer_id, shop_id | → customers, → shops |

Trois choix à retenir :

- **Le prix est copié dans `order_items`** : si la vendeuse change le prix demain, les anciennes commandes gardent le bon montant.
- **Le statut de `orders` est déduit du dernier événement** de `order_events`, et mis à jour dans la même transaction.
- **Les liens envoyés aux clientes** (suivi, confirmation) contiennent un jeton secret à usage unique, jamais l'id de la commande.

## 7. Exigences non fonctionnelles et design

L'appli doit marcher sur un téléphone Android d'entrée de gamme, en 3G, pendant qu'un live tourne sur le même téléphone.

| Domaine | Exigence |
| --- | --- |
| Mobile d'abord | Conçu pour 360 à 430 px de large ; utilisable à une main |
| Performance | Premier affichage < 3 s en 3G ; enregistrement d'une commande < 1 s |
| Réseau faible | Message clair si la connexion coupe ; aucune commande perdue ni enregistrée deux fois |
| Sécurité | Codes de connexion hashés ; limite d'essais ; chaque requête vérifie que la donnée appartient à l'utilisateur ; aucun secret dans le code envoyé au navigateur |
| Données personnelles | Numéros masqués partout sauf pour la vendeuse concernée (07 •• •• 56 78) |
| Accessibilité | Zones tactiles ≥ 44 px ; contraste du texte ≥ 4,5:1 ; vrais boutons et champs avec libellés |
| Langue | Français, tutoiement, mots simples, accents corrects ; montants en F CFA |
| Qualité du code | TypeScript strict, lint sans erreur, tests sur les règles métier (stock, statuts, montants) |

**Design (repris de la maquette)**

| Élément | Valeur |
| --- | --- |
| Fond | `#F6F4F1` (crème) ; cartes `#FFFFFF`, bordure `#ECE7E1` |
| Texte | `#17141C` ; texte secondaire `#6B6573` |
| Action principale / live | Rouge `#D61F45` |
| Argent, WhatsApp, succès | Vert `#0B7A50` |
| Attente, alerte | Orange texte `#9A4A00` sur fond `#FFF0E0` |
| Polices | Space Grotesk (titres, chiffres) ; Inter (texte) |
| Formes | Cartes arrondies 18 à 24 px ; boutons 16 px ; pastilles 999 px |
| Icônes | Trait fin (lucide-react), jamais d'emoji |

Ces valeurs doivent vivre à **un seul endroit** du code (`tailwind.config.ts`, préfixe `ls-`), jamais recopiées écran par écran. **Aucune couleur en dur** dans les composants.

## 8. Stack technique et méthode de travail

| Couche | Choix | Statut |
| --- | --- | --- |
| Front-end | Next.js 16 (App Router), React 19, TypeScript strict | Confirmé |
| Styles | Tailwind CSS 3, couleurs `ls-` dans `tailwind.config.ts` ; 62 couleurs encore en dur à centraliser | Confirmé, à nettoyer (lot 1) |
| Back-end et base de données | Supabase : PostgreSQL, routes `app/api/`, fonctions SQL `SECURITY DEFINER` pour le cycle de commande ; RLS active sans policy (le navigateur n'accède jamais directement à la base) | Confirmé |
| Connexion par code | Supabase Auth : vendeuse en e-mail + mot de passe (écart avec la maquette), cliente par SMS ; fournisseur SMS à configurer | À décider |
| Hébergement | Netlify, CI GitHub (typecheck, lint, build) | Confirmé |
| Tests | Script `docs/tests/03-verification-base.sql` à relancer après chaque migration ; aucun test automatique côté code | À compléter |

**Rôles dans l'équipe**

- **Le chef de projet (humain)** : relecteur final. Rien n'est validé sans sa relecture. Il fait les commits et les fusions.
- **Claude** : dev senior full stack, designer front-end, rédacteur des prompts et relecteur de code.
- **Agent VS Code** : exécute un prompt à la fois.

**Règles pour l'agent (valables pour chaque tâche)**

- Une seule tâche par prompt ; ne pas toucher aux fichiers hors périmètre.
- Pas de nouvelle dépendance sans le dire et expliquer pourquoi.
- Toute nouvelle migration SQL : ajouter ses vérifications dans `docs/tests/03-verification-base.sql`.
- Lancer `npm run typecheck` et `npm run lint`, et coller leur résultat.
- Ne pas faire de commit : le chef de projet relit d'abord.
- Dire clairement ce qui n'est pas fini ou pas sûr, au lieu de deviner.

## 9. Plan de livraison

| Lot | Contenu | Écrans |
| --- | --- | --- |
| 0 | État des lieux du code existant (rapport de l'agent, revue) | Tous |
| 1 | Base saine : thème centralisé, composants partagés, nettoyage des dépendances et fichiers inutiles | Tous |
| 2 | Base de données : tables manquantes de la section 6, migrations, données de test | — |
| 3 | Connexion et inscription par code | 0, 8, 9, 16, 17 |
| 4 | Boutique et catalogue | 10, 11, 12, 5, 6 |
| 5 | Mode live et commandes côté vendeuse | 2, 3, 4, 1 |
| 6 | Parcours cliente | 13, 14, 15, 7, 18 |
| 7 | Finitions : réseau faible, accessibilité, tests de bout en bout, test réel avec 2 ou 3 vendeuses | Tous |

Le suivi des statuts se fait dans le document partagé, pas dans ce fichier.

## 10. Questions encore ouvertes

Les délais et limites de ce document (24 h, 72 h, 10 min, 5 essais) sont des propositions non encore validées.

- Appli web installée sur le téléphone (PWA) ou appli native Android ?
- Code de connexion par SMS, par WhatsApp, ou les deux ? Quel fournisseur, à quel coût par code ?
- Délai avant annulation sans acompte : 24 h pour toutes les boutiques, ou réglable ?
- Montant de l'acompte : fixe, pourcentage du total, ou choisi par la vendeuse à chaque commande ?
- Frais de livraison : gérés dans l'appli dès la V1 ou ajoutés à la main ?
- Une boutique peut-elle avoir plusieurs utilisatrices (vendeuse + assistante) ?
- Nom de domaine et nom de marque.
- Modèle économique : gratuit pour la V1, puis abonnement ou commission ?
