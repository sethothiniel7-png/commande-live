# Projet : LiveShop

Outil pour les vendeuses qui vendent en live (TikTok, Facebook) à Abidjan :
catalogue, boutique publique à partager, puis commandes, acompte, paiement Wave
et confirmation de livraison.
Objectif principal : limiter les litiges et la fraude (fausses commandes,
paiements contestés, livraisons niées) avec un historique fiable.

@AGENTS.md

## Stack
- Next.js 16 (App Router) + React 19 + TypeScript + Tailwind 3 + shadcn/ui
- Supabase (supabase-js) : PostgreSQL, Auth, Storage. Déploiement Netlify.
- Alias `@` = racine du projet (pas `src/`).
- Next 16 diffère de ce que tu connais : lis `node_modules/next/dist/docs/` avant d'utiliser une API Next.

## Structure
- `app/` : pages (`/`, `/auth`, `/dashboard`, `/dashboard/produits`, `/s/[handle]` boutique publique)
- `app/api/` : routes serveur (vendor, products, photos, variants, shop)
- `lib/server/` : code serveur uniquement (`auth.ts` session et droits, `http.ts` réponses et lecture du corps)
- `lib/supabase-client.ts` : client navigateur (clé publique), seulement pour la connexion
- `components/` : composants ; `components/ui/` : shadcn généré (ne pas modifier sans raison)
- `docs/specs/` : décisions produit ; `docs/security/`, `docs/tests/` : SQL de vérification
- `supabase/migrations/` : un fichier SQL par changement de base

## Vérifications (à lancer après chaque tâche)
- `npm run typecheck`
- `npm run lint`
- `npm run build`
Une tâche n'est terminée que si les trois passent. La CI (`.github/workflows/ci.yml`) les relance à chaque push.

## Architecture de sécurité (ne pas contourner)
- RLS est activé sans policy : le navigateur ne lit ni n'écrit jamais les tables directement.
  Toute donnée passe par une route `app/api/`.
- Chaque route vérifie la session avec `authenticateUser` ou `authorizeVendorProduct` (`lib/server/auth.ts`),
  puis filtre toujours par la vendeuse connectée (`vendor_id = userId`).
- Le client admin (clé secrète) n'existe que dans `lib/server/`. Ne jamais importer `lib/server/` depuis un fichier `'use client'`.
- Entrées validées avec zod `.strict()`, taille du corps limitée (`readJsonBody`, `readBodyBytes`).
- Réponses `Cache-Control: no-store`. Format d'erreur : `{ error: { code, message } }`
  (exception historique : `/api/vendor` renvoie `{ error: "texte" }`, lu ainsi par `/auth` et `/dashboard`).
- Vérifie toujours `error` après chaque appel Supabase. N'affiche jamais « succès » si l'appel a échoué.

## Règles de travail
- Une seule tâche à la fois. Avant de coder, donne un plan de 3 à 5 lignes. Attends mon accord si la tâche touche la base de données, la sécurité ou plus de 2 fichiers.
- Ne modifie que les fichiers demandés. N'ajoute aucune dépendance sans me demander.
- Après chaque tâche : montre `git diff --stat`, explique chaque choix en français simple (je suis en apprentissage) et propose un message de commit.
- Ne lis, n'affiche et ne modifie jamais `.env`, `.env.local` ni aucun fichier de secrets.
- Ne demande jamais et n'écris jamais dans le projet : clé secrète Supabase, mot de passe de base de données, token.
- Ne supprime aucun fichier et ne lance aucune commande destructive (`rm -r`, `git reset --hard`, `git clean`, `DROP TABLE`) sans me demander.
- N'applique jamais de SQL sur la base. Écris seulement des fichiers dans `supabase/migrations/` (nom : `AAAAMMJJHHMMSS_description.sql`). Je les relis et je les applique moi-même.
- N'utilise jamais `supabase db push` : la base a été initialisée à la main et l'historique des migrations n'est pas encore aligné.
- Pas de copies de sauvegarde dans le projet : Git sert à ça.
- Commits en français, petits, avec préfixe (`feat`, `fix`, `chore`, `refactor`, `docs`, `ci`, `feat(db)`).

## Règles du métier
- Montants en FCFA, en entiers. Textes de l'interface en français, avec accents (fichiers en UTF-8).
- Le paiement Wave est une déclaration manuelle de la vendeuse, jamais présentée comme une preuve automatique.
- Paiement et remise du colis sont deux faits séparés. Une déclaration manuelle ne doit jamais apparaître comme un clic de la cliente.
- L'historique ne se modifie pas : corriger = ajouter un événement (`order_events`), avec qui, quand, quoi, pourquoi.
- Acompte choisi par commande (pas par produit). Montant convenu et montant reçu sont deux informations distinctes.
- Stock : si un produit a des variantes, utiliser le stock des variantes, jamais le stock simple. Toute mise à jour passe par `stock_version` (version ancienne refusée).
- Boutique publique : un produit n'est visible que si la boutique et le produit sont actifs, `published_at` renseigné et au moins une photo. N'invente jamais de chiffres (stock, ventes, avis).
- Photos : bucket privé `product-photos`, servies par URL signées temporaires.
- Lien de livraison : jeton aléatoire stocké haché, lié à une commande, 24 h, usage unique, révocable. Ouvrir ou prévisualiser le lien ne confirme rien.

## Ne pas utiliser / ne pas supposer
- `place_order` et `confirm_delivery` sont bloquées (OTP défectueux, ancien parcours). Ne pas les réactiver.
- Les tables Bolt `sellers`, `wallet`, `transactions` n'existent pas.
- Pas encore fait : création de commande (fonction SQL transactionnelle, prix calculé côté serveur, stock décrémenté), confirmation de paiement, lien de livraison, tableau des commandes, alignement des migrations. Voir `docs/specs/`.
