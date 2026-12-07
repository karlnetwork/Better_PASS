<p align="center"><img src="docs/logo.png" width="96" alt=""></p>

<h1 align="center">Better PASS</h1>
<p align="center"><b>PASS (IMT Atlantique), en mieux.</b><br>Extension Firefox et Chrome qui modernise pass.imt-atlantique.fr, l'espace des élèves d'IMT Atlantique.</p>

<p align="center"><img src="docs/captures/1-agenda.png" width="820" alt="L'agenda de Better PASS"></p>

## Fonctionnalités

- **Un vrai agenda** : ouverture quasi instantanée, navigation fluide entre les semaines, une couleur par matière, vues jour, semaine et mois, export `.ics`.
- **Le cours en cours** mis en avant : compte à rebours, salle, prof, et ce qui vient ensuite. L'icône de l'extension affiche ta journée.
- **Alertes** quand un cours est ajouté, annulé, déplacé ou change de salle, et rappel avant chaque cours.
- **Menu du RAK** directement dans l'agenda, midi et soir, avec les horaires d'ouverture.
- **Plan du campus de Brest** avec ta position et le temps à pied jusqu'à ta salle.
- **Amis** : ajoute-les depuis la liste des élèves d'un cours et vois les cours que vous partagez.
- **Mes résultats** : grades, crédits ECTS et UE validées depuis le tableau de bord IMT Atlantique.
- **Récap e-mail** du dimanche via ton propre script Google (optionnel).
- **Recherche ⌘K** dans tout PASS et connexion SSO express.

| | |
|---|---|
| <img src="docs/captures/2-cours.png" alt="Détail d'un cours"> | <img src="docs/captures/7-plan-campus.png" alt="Plan du campus"> |
| <img src="docs/captures/4-amis.png" alt="Amis"> | <img src="docs/captures/8-aujourdhui.png" alt="Popup Aujourd'hui"> |

## Installation

- **Firefox** : [https://addons.mozilla.org/en-US/firefox/addon/better-pass/](https://addons.mozilla.org/en-US/firefox/addon/better-pass/)
- **Chrome** : depuis le Chrome Web Store (lien à venir).

### Depuis les sources

- **Firefox** : `about:debugging` → *Ce Firefox* → *Charger un module complémentaire temporaire* → choisir `manifest.json` à la racine du dépôt.
- **Chrome** : lancer `./release/build-chrome.sh`, puis `chrome://extensions` → *Mode développeur* → *Charger l'extension non empaquetée* → choisir `dist/better-pass-<version>-chrome/`.

## Construire les paquets

Aucune dépendance à installer : `zsh`, `python3`, `node` et `zip` suffisent.

```sh
./release/build.sh          # Firefox : dist/better-pass-<version>.zip
./release/build-chrome.sh   # Chrome  : dist/better-pass-<version>-chrome.zip
```

Pas de bundler ni de minification : le paquet est le code source sans les commentaires. Détails dans [BUILD.md](BUILD.md).

## Vie privée

Aucun serveur : tout reste dans ton navigateur. L'extension lit PASS et le hub avec ta propre session, uniquement pour les afficher autrement. Voir [CONFIDENTIALITE.md](CONFIDENTIALITE.md).

## Avertissement

Projet étudiant indépendant, **non affilié** à IMT Atlantique ni à l'éditeur de PASS.

## Licence

Code sous licence [MIT](LICENSE). Plan du campus © contributeurs OpenStreetMap (ODbL). Polices Inter et Geist Mono sous SIL Open Font License.
