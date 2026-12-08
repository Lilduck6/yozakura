# Yozakura 夜桜

Site d'un ryokan (auberge japonaise) imaginaire dans l'Estérel : un cerisier en 3D, de nuit, et le défilement mène jusqu'à l'aube. **Maquette de démonstration** : la maison, les tarifs et les contacts sont inventés.

https://github.com/user-attachments/assets/267cd335-b5f2-4e22-9de3-ec00a6fb45fb

Visite complète : 52 secondes, avec musique.

## Ce que montre la vidéo

1. L'accueil : le cerisier sur son île de roche, la lune et la lanterne.
2. Un ruban de pétales qui suit le défilement et forme un portique.
3. Les tarifs, puis les huit chambres : survoler un nom allume sa lanterne.
4. L'aube qui se lève et le bouton « Réserver une nuit ».

## Technique

- JavaScript sans framework ni étape de construction ; scène 3D avec Three.js, chargé par import map.
- Ciel, eau, lune et pétales dessinés par des shaders écrits pour le projet.
- La qualité s'ajuste à la machine ; si la 3D n'est pas disponible, un décor dessiné la remplace.
- Mouvement réduit respecté, textes lisibles sans JavaScript.

## Lancer le site chez soi

Il faut [Node.js](https://nodejs.org). Aucune dépendance à installer.

```
git clone https://github.com/Lilduck6/yozakura.git
cd yozakura
npm run serveur
```

Puis ouvrir <http://127.0.0.1:8890/yozakura/>. Les tests se lancent avec `npm test`.

## Crédits

- Direction visuelle inspirée d'une courte vidéo de @BuildWithSeth ; code écrit pour ce projet.
- Musique de la vidéo : « Sakura Dreaming », AbXtra (Pixabay).

## Auteur

Conçu et développé par Alexandre Ducret. [Voir les autres projets](https://github.com/Lilduck6).
