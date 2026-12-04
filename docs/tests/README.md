# Tests SQL de LiveShop

Ces fichiers vérifient la base Supabase. Ils ne font partie ni de l'appli ni des migrations.
Il n'existe pas de base de test séparée : ils se lancent sur la vraie base. C'est pour ça que ceux qui écrivent des données annulent tout à la fin.

## Les fichiers, dans l'ordre où les lancer

| Ordre | Fichier | À quoi il sert | Modifie la base ? |
| --- | --- | --- | --- |
| 1 | `03-verification-base.sql` | Vérifie que la base correspond aux migrations du dépôt : tables, RLS, droits, fonctions. Une ligne par vérification. | Non : lecture seule (un seul `SELECT`). |
| 2 | `04-test-creation-commande.sql` | 26 tests de `create_order` : totaux calculés par la base, stock décrémenté, variantes, erreurs métier, refus d'appel depuis le navigateur. | Oui pendant le test, puis tout est annulé (un seul bloc `DO` qui s'annule lui-même, entouré de `BEGIN` … `ROLLBACK`). |
| 3 | `05-test-cycle-commande.sql` | 54 tests du cycle de commande : acompte et solde, livreurs, expédition, lien de réception (jeton, expiration, usage unique), confirmation par appel, litige, annulation avec remise en stock, live. | Oui pendant le test, puis tout est annulé (un seul bloc `DO` qui s'annule lui-même, entouré de `BEGIN` … `ROLLBACK`). |

**Quand les lancer :**
- `03` après chaque migration appliquée.
- `04` et `05` après chaque migration qui touche les commandes, le stock ou le cycle de commande.

**Ce qu'il faut avant :**
- `04` demande que les lignes 100 à 104 de `03` soient « OK ».
- `05` demande que les lignes 110 à 114 de `03` soient « OK » : la migration `20261202120000_cycle_commande.sql` doit être appliquée.

## Comment les lancer (éditeur SQL de Supabase)

1. Ouvre le projet Supabase, puis **SQL Editor** et **New query**.
2. Copie **tout** le fichier et colle-le dans l'éditeur. Ne lance jamais une partie seulement : sans le `ROLLBACK` final, les données de test resteraient.
3. Clique sur **Run**.
4. Lis le résultat :
   - **`03`** : un tableau. Toutes les lignes doivent être « OK ». Une ligne « A CORRIGER » ou « INCONNU » est à signaler.
   - **`04` et `05`** : une seule ligne, `TOUS LES TESTS PASSENT`, avec `donnees_de_test_restantes = 0`.
   - **En cas d'échec** : une erreur `ECHEC <nom du test>` s'affiche à la place, et rien n'est enregistré. Copie le message pour le signaler.

Pour les lancer en ligne de commande, `psql` doit s'arrêter à la première erreur. Sinon la ligne de succès s'afficherait même après un échec :

```
psql "<connexion>" -v ON_ERROR_STOP=1 -f docs/tests/05-test-cycle-commande.sql
```

## Données utilisées par `04` et `05`

Toutes les données sont fictives et supprimées par le `ROLLBACK` :
- boutiques : « Boutique Test A/B/C », adresses `test-liveshop-a/b/c` ;
- clientes : « Cliente Test », « Cliente Un » à « Quatre » ;
- livreur : « Livreur Test » ;
- numéros : `+225 07 00 00 00 ..` et `+225 05 00 00 00 ..` ;
- identifiants fixes : `aaaaaaaa-0000-…`, `11111111-0000-…`.

Pendant le test, les fichiers créent aussi :
- trois utilisateurs dans `auth.users`, car une boutique doit être reliée à un compte ;
- un schéma temporaire `liveshop_test` qui contient les outils de vérification.

Aucun SMS ni message n'est envoyé : ce sont seulement des lignes en base, annulées à la fin.
