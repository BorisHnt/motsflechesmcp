# Dictionnaires de Mots fléchés

- `themes/index.json` : liste des identifiants de thèmes affichés.
- `themes/<identifiant>.json` : un thème, avec `id`, `label`, `group`, `adult` (facultatif) et `rows`.
- `complements/2.json` à `5.json` : mots de complément classés selon leur longueur.
- `complements/longs.json` : mots de six lettres et plus.

Chaque entrée de `rows` ou d'un fichier de complément est un tableau JSON : `["CHAT","Félin domestique"]`.
Les mots sont écrits sans accent, sans espace et en majuscules. Il faut une définition courte, exacte et non répétée. Les accents restent dans les définitions.

Pour ajouter un thème, créer son JSON puis ajouter son identifiant à l'index. Pour le menu +18, préciser `"adult": true` et `"group": "Thèmes +18"`.
Le site charge directement ces fichiers sur GitHub Pages et exécute la génération localement dans un Web Worker JavaScript. Aucune IA et aucun serveur de génération ne sont nécessaires.

Pour tester en local, lancer un serveur HTTP statique (par exemple `python3 -m http.server 8000`) à la racine du dépôt, puis ouvrir `http://localhost:8000`. L'ouverture directe en `file://` ne charge pas les modules.
