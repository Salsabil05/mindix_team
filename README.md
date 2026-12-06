# AI Performance & Energy Intelligence Platform

A SaaS that predicts AI model **performance (latency)** and **energy consumption** using the project's own scikit-learn models, plus an intelligent recommendation engine that ranks alternative configurations.

## Project Resources

- 🎥 **Project Demonstration:** [Watch the demo](demo.zip)
- 📊 **Project Presentation:** [View the presentation (PDF)](presentation.pdf)

## Stack

- **Frontend** : React 19 + Vite + Tailwind CSS 4 + Recharts + Lucide + Axios + React Router
- **Backend** : FastAPI + SQLite
- **ML** : the user's own scikit-learn models (`.joblib`) in `data/` + the master dataset

## Scope

Performance (latency) + energy (Wh/request) + recommendations. The three user-trained
models are wired in directly — there is no separate model-training pipeline.

## Models

All artifacts live in `data/` and are loaded lazily by `backend/ml/user_models.py`:

| File | What it is | Predicts |
|---|---|---|
| `best_model.joblib` | `TransformedTargetRegressor` (29 features) | latency in **seconds** |
| `extra_trees.joblib` | `ExtraTreesRegressor` (24 features) | energy in **Wh/request** |
| `recommendation_system.joblib` | bundle: both models + feature lists + policy | — (policy: min energy s.t. latency ≤ limit) |
| `master_environmental_dataset.csv` | ~60k rows, 109 cols | source for options, benchmark lookup, candidate pool |

### Feature engineering (`backend/ml/user_models.py`)

- **Energy model** — 24 features: `ContextWindow` parsed to tokens,
  `length` mapped to an order (Short/Medium/Long/Extra Long), raw numerics
  (`Query Length`, power draws, GPU utils, `PUE`), one-hot `Size`/`Hardware`/`Host`.
- **Performance model** — 29 features: the above plus `Company` (looked up per
  `Model` from the dataset), `ctx_k`, `is_reasoning` (regex on the model name),
  and 16 benchmark scores (GPQA Diamond, AIME 2025, LiveCodeBench, …) taken as
  the per-model median from the master dataset.
- **Recommendations** — every unique configuration in the dataset is scored by
  both models once (cached). Priorities: `lowest_energy` (min energy subject to
  the bundle's `latency_limit_s`), `best_performance` (min latency), `balanced`
  (0.5/0.5 min-max normalized energy + latency).

## Running locally

```bash
# Backend (project root)
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt          # Windows
.venv/Scripts/python -m uvicorn backend.main:app --port 8000

# Frontend
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api -> :8000; use :5174 if busy)
```

Python env used during development: Python 3.10, scikit-learn 1.7.x,
numpy 2.x, pandas 2.x, joblib, FastAPI, python-jose, passlib-free PBKDF2 auth.

## API

| Method | Path | Description |
|---|---|---|
| POST | `/api/auth/register` · `/api/auth/login` | Auth (JWT) |
| POST | `/api/auth/forgot-password` · `/reset-password` | Password reset (dev code in response) |
| GET | `/api/auth/me` | Current user + analyses count |
| GET | `/api/options` | Form options: 82 models, categories, numeric ranges |
| POST | `/api/predict/performance` | `{inputs}` → `predicted_latency_s`, `is_reasoning` |
| POST | `/api/predict/energy` | `{inputs}` → `predicted_energy_wh` |
| POST | `/api/recommend` | `{config, priority}` → ranked alternatives + your rank |
| GET/DELETE | `/api/analyses[/{id}]` | History |

Form `inputs` fields: `Model`, `Size`, `Hardware`, `Host`, `ContextWindow`,
`length`, `Query Length`, `GPUs Power Draw`, `Non-GPUs Power Draw`,
`Max GPU Power Utilization`, `Min GPU Power Utilization`,
`Non-GPU Power Utilization`, `PUE`.

Interactive API docs: http://localhost:8000/docs

## License

Apache License 2.0 — see [LICENSE](LICENSE).
# Documentation technique complète

**Système intelligent de prédiction et de recommandation énergie--performance des LLM**

**Version :** documentation consolidée\
**Périmètre :** prédiction de latence, prédiction énergétique et moteur
de recommandation multiobjectif\
**Environnement de développement :** Python, Jupyter Notebook / Google
Colab, Google Drive

------------------------------------------------------------------------

## Table des matières

1.  [Résumé exécutif](#1-résumé-exécutif)
2.  [Problématique et objectifs](#2-problématique-et-objectifs)
3.  [Vue d'ensemble de
    l'architecture](#3-vue-densemble-de-larchitecture)
4.  [Données et ressources d'entrée](#4-données-et-ressources-dentrée)
5.  [Prédiction de la consommation
    énergétique](#5-prédiction-de-la-consommation-énergétique)
6.  [Prédiction de la latence](#6-prédiction-de-la-latence)
7.  [Intégration et préparation des
    données](#7-intégration-et-préparation-des-données)
8.  [Moteur de recommandation](#8-moteur-de-recommandation)
9.  [Résultats observés](#9-résultats-observés)
10. [Fichiers générés et
    organisation](#10-fichiers-générés-et-organisation)
11. [Technologies utilisées](#11-technologies-utilisées)
12. [Exécution et utilisation](#12-exécution-et-utilisation)
13. [Évaluation du système complet](#13-évaluation-du-système-complet)
14. [Limites, risques et
    précautions](#14-limites-risques-et-précautions)
15. [Améliorations futures](#15-améliorations-futures)
16. [Conclusion générale](#16-conclusion-générale)

------------------------------------------------------------------------

## 1. Résumé exécutif

Ce projet vise à développer un système intelligent d'aide à la décision
permettant de comparer différentes configurations d'exécution de grands
modèles de langage (*Large Language Models*, ou LLM) selon deux critères
principaux : la rapidité de réponse et la consommation énergétique.

La solution repose sur trois composants complémentaires :

1.  **Un modèle de prédiction de latence**, qui estime le temps total de
    réponse d'une requête en secondes.
2.  **Un modèle de prédiction énergétique**, qui estime l'énergie
    moyenne consommée par une requête en watt-heures (Wh).
3.  **Un moteur de recommandation**, qui combine les deux prédictions,
    applique des contraintes et classe les configurations candidates
    afin de proposer des options adaptées aux objectifs de
    l'utilisateur.

Le système évalue les configurations disponibles dans les données,
estime pour chacune sa latence et son énergie, puis identifie les
options qui respectent un seuil de rapidité. Il peut ensuite proposer la
configuration la moins énergivore parmi les options admissibles, un
compromis pondéré entre énergie et latence, ainsi que la configuration
la plus rapide. Il calcule également le front de Pareto afin de mettre
en évidence les compromis non dominés.

**Point de définition :** dans cette version, la « performance » désigne
uniquement la rapidité, approximée par la latence. Elle ne représente
pas directement la qualité, l'exactitude ou la pertinence du texte
généré. La qualité doit être ajoutée comme critère distinct si le projet
doit garantir un niveau minimal de qualité des réponses.

Le moteur de recommandation n'est pas un troisième modèle supervisé
entraîné sur des préférences d'utilisateurs. En l'absence de labels de
satisfaction ou de recommandations validées, il s'agit d'une **politique
de décision multiobjectif déterministe**, alimentée par les prédictions
de deux modèles ML.

------------------------------------------------------------------------

## 2. Problématique et objectifs

### 2.1 Problématique

Les entreprises qui déploient des LLM doivent souvent choisir entre
plusieurs modèles, matériels, hébergeurs et paramètres d'exécution. Une
configuration très rapide peut consommer davantage d'énergie, tandis
qu'une configuration économe peut présenter une latence trop élevée pour
certains usages.

L'objectif est donc de répondre à la question suivante :

> Comment sélectionner une configuration d'exécution d'un LLM qui réduit
> la consommation énergétique tout en respectant un niveau de rapidité
> acceptable ?

### 2.2 Objectifs fonctionnels

Le système doit :

-   évaluer les configurations présentes dans les jeux de données ;
-   estimer la latence totale de chaque configuration en secondes ;
-   estimer l'énergie moyenne par requête en Wh ;
-   appliquer un seuil maximal de latence ;
-   sélectionner l'option la moins énergivore parmi les options qui
    respectent ce seuil ;
-   proposer un compromis entre énergie et rapidité ;
-   identifier l'option la plus rapide ;
-   calculer et visualiser le front de Pareto ;
-   expliquer les critères utilisés pour chaque recommandation ;
-   enregistrer les prédictions et recommandations dans des fichiers
    réutilisables.

### 2.3 Périmètre et interprétation

Le système effectue une comparaison prédictive à partir des
configurations présentes dans les données. Les valeurs affichées sont
des estimations produites par les modèles, et non des mesures physiques
réalisées en temps réel.

Le système ne démontre pas, à lui seul, qu'un changement de
configuration entraînera causalement la baisse prédite. Cette relation
doit être vérifiée par des essais réels dans l'environnement de
déploiement.

------------------------------------------------------------------------

## 3. Vue d'ensemble de l'architecture

La chaîne fonctionnelle est la suivante :

``` text
Jeux de données et configurations candidates
                  |
                  v
       Préparation et validation
                  |
          +-------+-------+
          |               |
          v               v
 Modèle de latence   Modèle énergétique
          |               |
          v               v
 Latence prédite     Énergie prédite
     (secondes)          (Wh)
          |               |
          +-------+-------+
                  |
                  v
       Moteur de recommandation
                  |
       +----------+----------+
       |          |          |
       v          v          v
  Énergie     Compromis   Option la
  minimale    pondéré     plus rapide
  sous SLA
       |          |          |
       +----------+----------+
                  |
                  v
        Front de Pareto et
      recommandations finales
                  |
                  v
       Exports CSV / bundle joblib
       et visualisation des résultats
```

### 3.1 Rôle des composants

  -----------------------------------------------------------------------
  Composant         Entrée            Sortie            Rôle
  ----------------- ----------------- ----------------- -----------------
  Modèle de latence Variables         Latence prédite   Estimer la
                    descriptives,     (s)               rapidité
                    requête,                            
                    contexte, mesures                   
                    et benchmarks                       

  Modèle            Configuration,    Énergie prédite   Estimer l'énergie
  énergétique       contexte,         (Wh)              par requête
                    longueur,                           
                    puissance,                          
                    utilisation et                      
                    PUE                                 

  Moteur de         Latence et        Classements et    Aider à choisir
  recommandation    énergie prédites, configurations    une configuration
                    contraintes et    recommandées      
                    poids                               
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 4. Données et ressources d'entrée

### 4.1 Ressources utilisées par le notebook de recommandation

Le notebook de recommandation attend les quatre ressources suivantes
dans le dossier Google Drive configuré, par défaut :

``` text
MyDrive/hackton/LLM_Recommendation/
```

  ----------------------------------------------------------------------------------------
  Fichier                                              Rôle
  ---------------------------------------------------- -----------------------------------
  `final_training_dataset.csv`                         Configurations candidates et
                                                       variables attendues par le modèle
                                                       de latence ; la version documentée
                                                       contient 42 029 lignes.

  `master_environmental_dataset_X_Y_environment.csv`   Données environnementales,
                                                       notamment PUE, puissance,
                                                       utilisation et énergie.

  `best_model.joblib`                                  Modèle pré-entraîné de prédiction
                                                       de la latence totale.

  `extra_trees.joblib`                                 Modèle pré-entraîné de prédiction
                                                       de l'énergie.
  ----------------------------------------------------------------------------------------

Les noms, chemins et nombres de lignes doivent être vérifiés avec les
versions réellement utilisées lors de chaque exécution.

**Sécurité :** les fichiers `.joblib` reposent sur la sérialisation
Python. Il ne faut charger que des fichiers provenant d'une source de
confiance, car un fichier pickle/joblib malveillant peut exécuter du
code lors du chargement.

### 4.2 Dataset environnemental original

Le fichier original utilisé pour le modèle énergétique est :

``` text
master_environmental_dataset_X_Y_environment.csv
```

Dimensions rapportées :

``` text
59 926 lignes
47 colonnes
```

Il contient des informations liées notamment :

-   à la taille du modèle ;
-   au type de matériel ;
-   à l'hébergeur ;
-   à la fenêtre de contexte ;
-   à la longueur de la requête ;
-   à la puissance GPU et non-GPU ;
-   à l'utilisation des ressources ;
-   au PUE du data center ;
-   à l'énergie ;
-   aux émissions carbone ;
-   à la consommation d'eau.

### 4.3 Catégories observées dans le dataset énergétique

**Tailles de modèle :**

``` text
Nano
Micro
Small
Medium
Large
```

**Matériels :**

``` text
DGX A100
DGX H200/H100
DGX H800
TPU V6e
```

**Hébergeurs :**

``` text
AWS
Anthropic
Azure
DeepSeek
Google
xAI
```

**Fenêtres de contexte :**

``` text
4k
8k
33k
64k
128k
131k
200k
256k
400k
1m
```

**Longueurs de requête :**

``` text
Short
Medium
Long
Extra Long
```

------------------------------------------------------------------------

## 5. Prédiction de la consommation énergétique

### 5.1 Objectif et target

Le modèle énergétique estime la consommation moyenne d'énergie associée
à une requête.

La cible est :

``` text
Mean Combined Energy (Wh)
```

Elle est exprimée en watt-heures (Wh) et représente l'énergie moyenne
par requête selon la définition du dataset source.

### 5.2 Différence entre puissance et énergie

La puissance mesure un débit instantané de consommation et s'exprime en
watts (W). L'énergie représente une quantité cumulée sur une durée et
s'exprime en watt-heures (Wh).

``` text
Énergie (Wh) = Puissance (W) × Durée (h)
```

Le modèle prédit l'énergie, et non directement la puissance instantanée.
Les mesures de puissance peuvent être utilisées comme variables d'entrée
lorsqu'elles sont disponibles.

Variables de puissance et d'utilisation présentes dans les données :

``` text
GPUs Power Draw
Non-GPUs Power Draw
Max GPU Power Utilization
Min GPU Power Utilization
Non-GPU Power Utilization
```

### 5.3 Nettoyage du dataset énergétique

Le dataset original contenait cinq lignes avec des valeurs manquantes
dans les variables environnementales calculées, principalement dans les
groupes énergie, carbone et eau.

Comme `Mean Combined Energy (Wh)` est la cible, les lignes dont cette
cible était manquante ont été supprimées.

Dimensions après nettoyage rapportées :

``` text
59 921 lignes
0 valeur manquante dans le dataset final utilisé
```

Le nettoyage a été limité afin de préserver les observations
disponibles. Les variables carbone et eau n'ont pas été utilisées comme
features, car elles sont liées aux mesures énergétiques et pourraient
introduire une fuite de données.

### 5.4 Sélection des features énergétiques

Les 12 variables logiques utilisées sont :

**Informations sur le modèle et l'infrastructure :**

``` text
Size
Hardware
Host
```

**Informations sur la requête :**

``` text
ContextWindow_tokens
length_order
Query Length
```

**Puissance et utilisation :**

``` text
GPUs Power Draw
Non-GPUs Power Draw
Max GPU Power Utilization
Min GPU Power Utilization
Non-GPU Power Utilization
PUE
```

La cible est :

``` text
Mean Combined Energy (Wh)
```

### 5.5 Transformation des variables

La fenêtre de contexte textuelle est convertie en nombre de tokens :

  Valeur d'origine     Valeur numérique
  ------------------ ------------------
  4k                              4 000
  8k                              8 000
  33k                            33 000
  64k                            64 000
  128k                          128 000
  131k                          131 000
  200k                          200 000
  256k                          256 000
  400k                          400 000
  1m                          1 000 000

La longueur de requête est transformée en variable ordinale :

  Catégorie      Code
  ------------ ------
  Short             1
  Medium            2
  Long              3
  Extra Long        4

Les variables nominales `Size`, `Hardware` et `Host` sont encodées avec
One-Hot Encoding.

**Colonnes de taille :**

``` text
Size_Large
Size_Medium
Size_Micro
Size_Nano
Size_Small
```

**Colonnes matérielles :**

``` text
Hardware_DGX A100
Hardware_DGX H200/H100
Hardware_DGX H800
Hardware_TPU V6e
```

**Colonnes d'hébergeur :**

``` text
Host_AWS
Host_Anthropic
Host_Azure
Host_DeepSeek
Host_Google
Host_xAI
```

Après transformation, le dataset énergétique final comporte :

``` text
59 921 lignes
25 colonnes
24 features numériques + 1 target
```

### 5.6 Séparation Train / Validation / Test

Les données ont été mélangées avec `random_state=42`, puis séparées :

  Ensemble       Proportion   Nombre de lignes rapporté Usage
  ------------ ------------ --------------------------- --------------------------
  Train                70 %                      41 944 Entraînement
  Validation           15 %                       8 988 Comparaison et sélection
  Test                 15 %                       8 989 Évaluation finale

Les fichiers créés sont :

``` text
train.csv
validation.csv
test.csv
```

### 5.7 Modèles énergétiques testés

Treize modèles de régression ont été évalués :

1.  Random Forest Regressor
2.  Extra Trees Regressor
3.  XGBoost Regressor
4.  Linear Regression
5.  Ridge
6.  Lasso
7.  ElasticNet
8.  Decision Tree
9.  Gradient Boosting
10. HistGradientBoosting
11. AdaBoost
12. K-Nearest Neighbors
13. Huber Regression

Configurations principales documentées :

**Random Forest :**

``` python
RandomForestRegressor(
    n_estimators=300,
    max_features="sqrt",
    random_state=42,
    n_jobs=-1
)
```

**Extra Trees :**

``` python
ExtraTreesRegressor(
    n_estimators=300,
    max_features=1.0,
    random_state=42,
    n_jobs=-1
)
```

**XGBoost :**

``` python
XGBRegressor(
    n_estimators=500,
    learning_rate=0.05,
    max_depth=8,
    subsample=0.8,
    colsample_bytree=0.8,
    objective="reg:squarederror",
    eval_metric="rmse",
    random_state=42,
    n_jobs=-1
)
```

**Decision Tree :**

``` python
DecisionTreeRegressor(
    max_depth=20,
    min_samples_leaf=2,
    random_state=42
)
```

Les modèles sensibles à l'échelle, notamment Ridge, Lasso, ElasticNet,
KNN et Huber, ont été utilisés avec `StandardScaler`.

### 5.8 Métriques d'évaluation énergétique

-   **MAE (Mean Absolute Error)** : erreur absolue moyenne entre la
    valeur réelle et la prédiction, exprimée ici en Wh.
-   **RMSE (Root Mean Squared Error)** : racine de l'erreur quadratique
    moyenne, qui pénalise davantage les grandes erreurs.
-   **R² (coefficient de détermination)** : proportion de variance
    expliquée par le modèle.

Résultats de la première comparaison des trois modèles principaux :

  Modèle            RMSE validation   RMSE test   R² test
  --------------- ----------------- ----------- ---------
  XGBoost                    4.5101      4.6657    0.5522
  Random Forest              4.5109      4.6663    0.5521
  Extra Trees                4.5109      4.6660    0.5521

Résultats rapportés sur un échantillon supplémentaire extrait de
`test.csv` :

    Rang Modèle                      MAE     RMSE       R²
  ------ ---------------------- -------- -------- --------
       1 Extra Trees              2.6119   4.5742   0.5796
       2 Decision Tree            2.6119   4.5742   0.5796
       3 Random Forest            2.6123   4.5749   0.5795
       4 Gradient Boosting        2.6113   4.5750   0.5794
       5 XGBoost                  2.6122   4.5758   0.5793
       6 HistGradientBoosting     2.6142   4.5774   0.5790
       7 K-Nearest Neighbors      2.7363   4.8355   0.5302
       8 Ridge                    3.6599   5.5822   0.3739
       9 Linear Regression        3.6600   5.5822   0.3739
      10 ElasticNet               3.6527   5.5827   0.3738
      11 Lasso                    3.6531   5.5830   0.3737
      12 Huber Regression         3.3049   5.8588   0.3103
      13 AdaBoost                 4.2950   5.8851   0.3041

Ces deux tableaux proviennent de protocoles d'évaluation décrits
séparément. Ils ne doivent pas être fusionnés comme s'ils représentaient
exactement le même test. L'échantillon supplémentaire provient de
`test.csv` et ne constitue donc pas un jeu de test externe indépendant.

Le modèle énergétique utilisé dans le pipeline de recommandation décrit
plus loin est `extra_trees.joblib`. Même si XGBoost a été légèrement
meilleur dans la première comparaison, le fichier XGBoost n'était pas
disponible parmi les ressources de cette exécution du système de
recommandation. Le choix d'Extra Trees correspond donc au modèle
effectivement fourni et chargé, et non à une affirmation qu'il est
systématiquement supérieur.

### 5.9 Sauvegarde des modèles énergétiques

Les modèles ont été sauvegardés au format `.joblib`, avec un fichier
`metadata.json` contenant notamment le target, les features, les modèles
et des informations de sélection.

Exemples de fichiers :

``` text
random_forest.joblib
extra_trees.joblib
xgboost.joblib
linear_regression.joblib
ridge.joblib
lasso.joblib
elasticnet.joblib
decision_tree.joblib
gradient_boosting.joblib
histgradientboosting.joblib
adaboost.joblib
k_nearest_neighbors.joblib
huber_regression.joblib
metadata.json
```

Le notebook principal documenté est :

``` text
energy_prediction_3_models.ipynb
```

Le notebook indépendant de test des modèles sauvegardés est :

``` text
test_saved_energy_models.ipynb
```

------------------------------------------------------------------------

## 6. Prédiction de la latence

### 6.1 Objectif et cible

Le modèle de performance estime le temps total de réponse d'une requête.

La cible est :

``` text
latence_totale_s
```

L'unité est la seconde (s). Une valeur prédite plus faible indique une
réponse estimée plus rapide, mais ne garantit pas une meilleure qualité
de génération.

### 6.2 Modèle pré-entraîné utilisé

Le fichier :

``` text
best_model.joblib
```

contient un `TransformedTargetRegressor` avec transformation `log1p` /
`expm1`, autour d'un pipeline de prétraitement et d'un
`HistGradientBoostingRegressor`.

Le modèle attend 29 variables :

**Variables descriptives :**

``` text
Company
Size
Hardware
Host
length
```

**Requête et contexte :**

``` text
Query Length
ctx_k
is_reasoning
```

**Puissance et utilisation du matériel :**

``` text
GPUs Power Draw
Non-GPUs Power Draw
Max GPU Power Utilization
Min GPU Power Utilization
Non-GPU Power Utilization
```

**Benchmarks :**

``` text
AA-LCR (Long Context Reasoning)
AA-OmniscienceAccuracy
AA-OmniscienceNon-HallucinationRate
AIME 2025 (Competition Math)
Artificial Analysis Intelligence Index
ArtificialAnalysisOmniscience Index
CritPt (Physics Reasoning)
GPQA Diamond (Scientific Reasoning)
Humanity's Last Exam (Reasoning & Knowledge)
IFBench (Instruction Following)
LiveCodeBench (Coding)
MMMU-Pro (Visual Reasoning)
SciCode (Coding)
Terminal-Bench Hard (Agentic Coding & Terminal Use)
𝜏²-Bench Telecom (Agentic Tool Use)
GDPval-AA
```

Les valeurs manquantes des benchmarks sont prises en charge par le
prétraitement déjà ajusté dans le pipeline du modèle, notamment par une
imputation médiane avec indicateurs de valeurs manquantes. Le notebook
ne doit pas remplacer ces valeurs par des scores inventés.

### 6.3 Interprétation

Le modèle prédit une latence totale en secondes. La latence est utilisée
comme approximation de la rapidité dans le moteur de recommandation.

Les benchmarks présents en entrée sont des variables descriptives du
modèle ou de ses capacités. Leur présence ne signifie pas que la sortie
de latence mesure la qualité de chaque réponse individuelle.

------------------------------------------------------------------------

## 7. Intégration et préparation des données

### 7.1 Entrées du modèle de latence

Les 29 variables attendues sont lues depuis :

``` text
final_training_dataset.csv
```

Les valeurs manquantes des benchmarks sont laissées manquantes à
l'entrée du modèle, puis traitées par le pipeline de prétraitement déjà
entraîné.

### 7.2 Préparation des entrées du modèle énergétique

Les variables énergétiques ne sont pas toutes présentes sous le même nom
dans le dataset de performance. Le notebook effectue les conversions
suivantes :

-   `ctx_k` est exprimé en milliers de tokens et devient
    `ContextWindow_tokens = ctx_k × 1000` ;
-   `length` est transformé en `length_order` avec l'ordre `Short=1`,
    `Medium=2`, `Long=3`, `Extra Long=4` ;
-   `Size`, `Hardware` et `Host` sont convertis en indicatrices one-hot
    correspondant exactement aux 24 features attendues par le modèle
    énergétique ;
-   les variables de puissance et d'utilisation sont conservées ;
-   le `PUE` est récupéré depuis le dataset environnemental.

### 7.3 Rapprochement du PUE

Le `PUE` est joint au dataset de performance à l'aide d'une clé de
configuration exacte comprenant :

-   `Size` ;
-   `Hardware` ;
-   `Host` ;
-   le contexte ;
-   `length` ;
-   `Query Length` ;
-   les deux mesures de puissance ;
-   les trois mesures d'utilisation.

Le notebook vérifie qu'un PUE unique correspond à chaque clé, que la
jointure est de type plusieurs-vers-un et que toutes les lignes
candidates ont une correspondance.

Si une clé ne trouve aucune correspondance ou correspond à plusieurs
valeurs de PUE, le notebook doit s'arrêter plutôt que d'inventer ou de
deviner une valeur.

### 7.4 Schémas d'entrée des modèles

**Modèle énergétique : 24 features**

``` text
ContextWindow_tokens
length_order
Query Length
GPUs Power Draw
Non-GPUs Power Draw
Max GPU Power Utilization
Min GPU Power Utilization
Non-GPU Power Utilization
PUE
Size_Large
Size_Medium
Size_Micro
Size_Nano
Size_Small
Hardware_DGX A100
Hardware_DGX H200/H100
Hardware_DGX H800
Hardware_TPU V6e
Host_AWS
Host_Anthropic
Host_Azure
Host_DeepSeek
Host_Google
Host_xAI
```

**Modèle de latence : 29 features**

La liste complète est fournie à la section 6.2. L'ordre, les noms, les
types et les transformations doivent rester conformes au schéma utilisé
lors de l'entraînement.

### 7.5 Disponibilité des variables et moment de prédiction

Une distinction importante doit être faite entre deux cas :

-   **Estimation avant exécution :** seules les variables connues avant
    de lancer la requête peuvent être utilisées. Les mesures réelles de
    puissance et d'utilisation ne sont généralement pas encore
    disponibles.
-   **Estimation pendant ou après exécution :** les mesures de puissance
    et d'utilisation peuvent être disponibles. Le résultat est alors une
    estimation assistée par télémétrie, et non une prédiction
    entièrement préalable.

Si le système doit recommander une configuration avant exécution, il
faut déterminer comment obtenir les variables de puissance et
d'utilisation attendues par le modèle énergétique : valeurs de référence
mesurées, profils historiques ou modèle complémentaire. Il ne faut pas
utiliser des mesures futures ou inconnues au moment de la décision.

------------------------------------------------------------------------

## 8. Moteur de recommandation

### 8.1 Pourquoi un moteur de décision plutôt qu'un troisième modèle supervisé ?

Aucune colonne annotée ne fournit des évaluations telles que « bonne
recommandation », « préférence utilisateur », « satisfaction » ou «
configuration recommandée ». Il n'existe donc pas de cible supervisée
permettant d'entraîner honnêtement un troisième modèle de recommandation
à partir des données décrites.

Le système utilise un **moteur de décision multiobjectif**. Les deux
modèles ML prédisent les critères d'intérêt, puis une politique
explicite filtre et classe les configurations.

Cette approche est transparente : les seuils, poids et règles peuvent
être expliqués, contrôlés et modifiés.

### 8.2 Entrées du moteur

Pour chaque configuration candidate, le moteur reçoit au minimum :

``` text
Predicted_Performance_Latency_s
Predicted_Energy_Wh
```

Il conserve également les caractéristiques descriptives permettant
d'identifier la configuration recommandée, notamment :

``` text
Company
Size
Hardware
Host
length
Query Length
ctx_k
```

Les paramètres de décision sont :

``` text
MAX_LATENCY_S
ENERGY_WEIGHT
N_TOP
```

-   `MAX_LATENCY_S` : seuil maximal de latence accepté.
-   `ENERGY_WEIGHT` : poids donné à l'énergie dans le score équilibré.
-   `N_TOP` : nombre d'options à afficher dans certains tableaux ou
    classements.

### 8.3 Critères d'optimisation

Deux objectifs sont minimisés :

1.  la latence prédite, en secondes ;
2.  l'énergie prédite, en Wh par requête.

Le système applique une contrainte de latence afin d'éviter de
recommander une configuration trop lente.

### 8.4 Détermination du seuil de latence

Par défaut, le seuil de latence est calculé comme le 25e percentile des
latences prédites. Cela signifie que le seuil est défini à partir de la
distribution des candidats et correspond approximativement au quart le
plus rapide.

L'utilisateur peut remplacer cette valeur par un SLA concret, par
exemple :

``` python
MAX_LATENCY_S = 10
```

Le seuil par défaut est relatif aux candidats évalués : il peut donc
changer si le jeu de configurations change. Un SLA métier explicite est
préférable lorsque l'entreprise dispose d'une exigence de temps de
réponse définie.

### 8.5 Les trois recommandations

#### A. Énergie minimale sous contrainte de latence

Le système :

1.  conserve les configurations dont la latence prédite est inférieure
    ou égale au seuil ;
2.  classe ces configurations par énergie prédite croissante ;
3.  sélectionne celle qui présente l'énergie prédite la plus faible.

C'est la recommandation principale lorsque l'objectif est de réduire la
consommation tout en respectant une limite de rapidité.

#### B. Meilleur compromis pondéré

Le système normalise les deux critères entre 0 et 1, puis calcule un
score pondéré.

Le poids par défaut est :

``` python
ENERGY_WEIGHT = 0.50
```

Un poids proche de 1 privilégie l'énergie ; un poids proche de 0
privilégie la rapidité.

#### C. Option la plus rapide

Le système sélectionne la configuration dont la latence prédite est la
plus faible, même si sa consommation énergétique est potentiellement
plus élevée.

Cette option permet de comparer le meilleur temps de réponse estimé aux
options plus économes.

### 8.6 Formule du score pondéré

Pour une métrique `x`, la normalisation min-max est :

``` text
x_norm = (x - min(x)) / (max(x) - min(x))
```

Le score équilibré à minimiser est :

``` text
score = ENERGY_WEIGHT × énergie_norm
      + (1 - ENERGY_WEIGHT) × latence_norm
```

Si une métrique est constante sur l'ensemble des candidats, le code doit
gérer le cas où `max(x) = min(x)` afin d'éviter une division par zéro.

La recommandation principale « énergie minimale sous seuil » ne dépend
pas uniquement de ce score : elle applique d'abord le seuil de latence,
puis minimise l'énergie parmi les options admissibles.

### 8.7 Front de Pareto

Le front de Pareto identifie les configurations non dominées.

Une configuration est dominée lorsqu'une autre configuration est à la
fois :

-   au moins aussi rapide ;
-   et au moins aussi économe ;
-   avec une amélioration stricte sur au moins l'un des deux critères.

Les configurations du front de Pareto représentent donc des compromis
intéressants entre énergie et latence.

Le graphique place :

-   la latence en abscisse ;
-   l'énergie en ordonnée.

Les configurations situées vers le bas à gauche présentent généralement
des compromis favorables.

### 8.8 Justification des recommandations

Chaque recommandation doit idéalement présenter :

-   l'identification de la configuration ;
-   sa latence prédite ;
-   son énergie prédite ;
-   le seuil de latence appliqué ;
-   le type de recommandation ;
-   le score ou le critère de classement ;
-   une explication textuelle du choix.

Le moteur recommande parmi les configurations candidates disponibles. Il
ne doit pas inventer une combinaison matérielle ou un hébergeur absent
des données.

------------------------------------------------------------------------

## 9. Résultats observés

### 9.1 Résultats du modèle énergétique

Les évaluations rapportées dans la section 5.8 donnent des erreurs
d'environ :

``` text
MAE  ≈ 2.61 Wh
RMSE ≈ 4.57 Wh
R²   ≈ 0.58
```

Ces valeurs proviennent du test supplémentaire extrait de `test.csv`, et
doivent être interprétées avec la réserve qu'il ne s'agit pas d'un jeu
de test externe indépendant.

### 9.2 Résultats du système de recommandation

Sur la version actuelle des données, le système a évalué :

``` text
42 029 lignes candidates
```

Avec le seuil de latence calculé au 25e percentile :

``` text
Seuil de latence ≈ 11.18 secondes
```

Le nombre de candidats respectant ce seuil était :

``` text
489 candidats
```

La configuration ayant l'énergie prédite minimale parmi les candidats
admissibles était :

  Attribut          Valeur rapportée
  ----------------- --------------------------
  Company           Meta
  Size              Micro
  Hardware          DGX H200/H100
  Host              AWS
  Length            Short
  Query Length      300
  Latence prédite   Environ 1,43 s
  Énergie prédite   Environ 0,084 Wh/requête

Les trois catégories de recommandations ont abouti à la même
configuration dans cette exécution. Le fichier `recommendations.csv` ne
contenait donc qu'une seule ligne distincte.

Ces valeurs sont des prédictions issues des modèles et des données
utilisés. Elles ne sont pas des mesures physiques garanties. Elles
doivent être réévaluées dans l'environnement réel avant toute décision
opérationnelle.

### 9.3 Interprétation

Le système démontre qu'il est possible de combiner deux modèles
prédictifs pour classer des configurations selon des critères multiples.

Le fait que les trois méthodes aboutissent à la même configuration ne
signifie pas nécessairement que les méthodes sont équivalentes. Cela
signifie seulement que, dans cette exécution et avec ces paramètres,
elles ont sélectionné le même candidat. Il est utile d'examiner les
classements Top-N et les différences de scores pour mieux comprendre les
résultats.

------------------------------------------------------------------------

## 10. Fichiers générés et organisation

### 10.1 Fichiers du module énergétique

Les modèles énergétiques sauvegardés peuvent inclure :

``` text
random_forest.joblib
extra_trees.joblib
xgboost.joblib
linear_regression.joblib
ridge.joblib
lasso.joblib
elasticnet.joblib
decision_tree.joblib
gradient_boosting.joblib
histgradientboosting.joblib
adaboost.joblib
k_nearest_neighbors.joblib
huber_regression.joblib
metadata.json
```

Les notebooks documentés sont :

``` text
energy_prediction_3_models.ipynb
test_saved_energy_models.ipynb
```

### 10.2 Fichiers produits par le système de recommandation

  --------------------------------------------------------------------------
  Fichier                                Contenu
  -------------------------------------- -----------------------------------
  `performance_energy_predictions.csv`   Features requises par les deux
                                         modèles et colonnes de prédiction
                                         de latence et d'énergie.

  `recommendations.csv`                  Recommandations retenues,
                                         configurations, prédictions et
                                         justifications.

  `recommendation_system.joblib`         Bundle contenant les deux modèles,
                                         leurs schémas de features et la
                                         politique de recommandation.
  --------------------------------------------------------------------------

Les noms exacts et le dossier de sortie doivent être confirmés dans le
notebook exécuté.

### 10.3 Structure de dossiers suggérée

``` text
LLM_Recommendation/
|
|-- data/
|   |-- final_training_dataset.csv
|   |-- master_environmental_dataset_X_Y_environment.csv
|
|-- models/
|   |-- best_model.joblib
|   |-- extra_trees.joblib
|   |-- energy_metadata.json
|
|-- notebooks/
|   |-- energy_prediction_3_models.ipynb
|   |-- test_saved_energy_models.ipynb
|   |-- Recommendation_System_Energy_Performance.ipynb
|
|-- results/
|   |-- performance_energy_predictions.csv
|   |-- recommendations.csv
|   |-- recommendation_system.joblib
|
|-- documentation/
|   |-- Complete_Project_Documentation.md
```

Cette structure est une proposition d'organisation ; elle peut être
adaptée aux chemins réellement utilisés dans Google Drive.

------------------------------------------------------------------------

## 11. Technologies utilisées

  -----------------------------------------------------------------------
  Technologie                         Utilisation
  ----------------------------------- -----------------------------------
  Python 3                            Langage principal

  Jupyter Notebook / Google Colab     Développement et exécution
                                      interactive

  Google Drive                        Stockage des données, modèles et
                                      résultats

  pandas                              Chargement, préparation, jointures
                                      et validation tabulaire

  NumPy                               Transformations numériques et
                                      calculs

  scikit-learn                        Prétraitement, modèles et métriques

  XGBoost                             Modèle de régression énergétique
                                      testé

  Extra Trees                         Modèle énergétique chargé par le
                                      système de recommandation

  HistGradientBoostingRegressor       Modèle de latence utilisé

  joblib                              Sérialisation et chargement des
                                      modèles

  Matplotlib                          Visualisations, notamment le
                                      compromis énergie--latence

  IPython                             Affichage des tableaux et résultats
                                      dans le notebook
  -----------------------------------------------------------------------

### 11.1 Compatibilité logicielle

Le fichier `extra_trees.joblib` a été sérialisé avec scikit-learn 1.6.1.
Le notebook Colab documenté installe ou utilise cette version afin de
réduire les risques d'incompatibilité.

Toute utilisation dans un autre environnement doit vérifier les versions
de Python et des bibliothèques utilisées lors de l'entraînement, puis
tester les prédictions après rechargement.

------------------------------------------------------------------------

## 12. Exécution et utilisation

### 12.1 Exécution dans Google Colab

1.  Importer le notebook
    `Recommendation_System_Energy_Performance.ipynb` dans Google Colab.
2.  Placer les ressources d'entrée dans le dossier Google Drive
    configuré.
3.  Exécuter les cellules dans l'ordre ou utiliser « Tout exécuter ».
4.  Autoriser le montage de Google Drive lorsque cela est demandé.
5.  Vérifier la version de scikit-learn requise pour charger
    `extra_trees.joblib`.
6.  Vérifier que les quatre ressources d'entrée sont trouvées.
7.  Vérifier les conversions et la jointure du PUE.
8.  Exécuter les deux modèles de prédiction.
9.  Examiner les prédictions, le tableau des recommandations et le front
    de Pareto.
10. Récupérer les fichiers générés dans le dossier de sortie.

### 12.2 Paramètres modifiables

Les principaux paramètres sont :

``` python
MAX_LATENCY_S = None
ENERGY_WEIGHT = 0.50
N_TOP = 10
```

Dans cette configuration, `MAX_LATENCY_S = None` peut représenter
l'utilisation du seuil automatique au 25e percentile, si le notebook
implémente cette convention. Si une valeur numérique est fournie, elle
peut servir de seuil SLA explicite.

Il faut vérifier le comportement exact dans le code du notebook avant de
modifier ces paramètres.

### 12.3 Rechargement du bundle

Le bundle de recommandation peut être rechargé ainsi :

``` python
import joblib

bundle = joblib.load(
    "/chemin/vers/recommendation_system.joblib"
)

latency_model = bundle["performance_model"]
energy_model = bundle["energy_model"]
policy = bundle["policy"]
```

Il contient également les schémas `performance_features` et
`energy_features`, selon la description du notebook.

Pour produire des recommandations sur de nouveaux candidats, il faut
appliquer les mêmes conversions, le même rapprochement du PUE et les
mêmes transformations que dans le notebook d'origine avant d'appeler les
modèles.

------------------------------------------------------------------------

## 13. Évaluation du système complet

L'évaluation doit couvrir séparément les prédicteurs et le moteur de
recommandation.

### 13.1 Évaluation des prédicteurs

Pour le modèle énergétique :

-   MAE en Wh ;
-   RMSE en Wh ;
-   R² ;
-   erreurs par taille de modèle ;
-   erreurs par type de matériel ;
-   erreurs par hébergeur ;
-   erreurs selon la longueur de requête et la fenêtre de contexte.

Pour le modèle de latence :

-   MAE en secondes ;
-   RMSE en secondes ;
-   R² ;
-   erreurs par type de matériel ;
-   erreurs par taille de modèle ;
-   erreurs selon la longueur de requête et le contexte.

Les résultats détaillés du modèle de latence doivent être ajoutés à
cette documentation lorsqu'ils sont disponibles. La description du
modèle seul ne remplace pas un tableau de métriques.

### 13.2 Évaluation du moteur de recommandation

Le moteur étant déterministe et non entraîné sur des labels de
préférence, il ne convient pas d'évaluer sa qualité avec une précision
(*accuracy*) ou un F1-score sans disposer de véritables labels de
référence.

Des évaluations adaptées peuvent inclure :

-   le respect du seuil de latence par les options recommandées ;
-   la différence d'énergie prédite entre la recommandation et une
    configuration de référence ;
-   le rang de la configuration recommandée dans l'ensemble des
    candidats admissibles ;
-   la stabilité des recommandations lorsque le seuil ou les poids
    changent ;
-   la proportion de recommandations situées sur le front de Pareto ;
-   la comparaison entre prédictions et mesures réelles après exécution.

### 13.3 Calcul de l'économie énergétique estimée

Pour une configuration de référence et une configuration recommandée :

``` text
Économie estimée (Wh)
= Énergie de référence prédite
  - Énergie recommandée prédite
```

``` text
Économie estimée (%)
= (Économie estimée / Énergie de référence prédite) × 100
```

Ces calculs doivent utiliser une configuration de référence
explicitement définie et des prédictions comparables. Si l'énergie de
référence est nulle ou manquante, le pourcentage ne doit pas être
calculé.

Pour un volume de `N` requêtes, une estimation simple est :

``` text
Énergie totale estimée (Wh)
= Énergie estimée par requête (Wh) × N
```

Cette extrapolation suppose que la consommation moyenne par requête
reste représentative du volume considéré.

### 13.4 Validation réelle

Une validation opérationnelle devrait exécuter des requêtes comparables
sur les configurations recommandées et de référence, mesurer la latence
et l'énergie réelles, puis comparer ces mesures aux prédictions.

Il faut contrôler autant que possible :

-   le modèle et sa version ;
-   le prompt et les données d'entrée ;
-   le nombre de tokens d'entrée et de sortie ;
-   les paramètres de génération ;
-   la charge concurrente ;
-   la durée et les conditions de mesure ;
-   la configuration matérielle et logicielle.

------------------------------------------------------------------------

## 14. Limites, risques et précautions

### 14.1 Latence différente de qualité

Une latence faible n'assure ni une réponse exacte, ni une réponse utile,
ni un bon raisonnement. Pour intégrer la qualité à la décision, il faut
ajouter un score pertinent et comparable, par exemple une mesure issue
d'un benchmark ou d'une évaluation métier, puis définir un seuil minimal
acceptable.

### 14.2 Qualité et comparabilité des données

Les performances dépendent de la couverture du dataset, de la qualité
des mesures et de la représentativité des configurations. Les
configurations éloignées des données d'entraînement peuvent conduire à
des prédictions peu fiables.

### 14.3 Test supplémentaire non indépendant

Le test supplémentaire décrit dans le module énergétique a été créé à
partir de `test.csv`. Il ne s'agit donc pas d'un dataset externe
indépendant. Une validation externe nécessite de nouvelles observations
issues d'exécutions ou de configurations non présentes dans les données
d'origine.

### 14.4 Variables de télémétrie et fuite temporelle

Les mesures de puissance et d'utilisation peuvent être liées au calcul
de l'énergie. Leur utilisation est pertinente si elles sont disponibles
au moment de l'estimation. En revanche, si le système doit prédire avant
l'exécution, des mesures obtenues pendant ou après la requête ne doivent
pas être utilisées comme si elles étaient connues à l'avance.

### 14.5 Associations et causalité

Les différences de prédiction entre matériels, hébergeurs ou tailles de
modèles sont des associations apprises à partir des données. Elles ne
prouvent pas qu'un changement isolé produira causalement la même baisse
d'énergie dans un environnement réel.

### 14.6 Incertitude des prédictions

Les valeurs affichées sont des estimations ponctuelles. Le système ne
fournit pas nécessairement d'intervalle de confiance ou de prédiction.
Il est recommandé d'ajouter une estimation d'incertitude, notamment pour
les configurations peu représentées.

### 14.7 Égalité inattendue entre modèles énergétiques

Une comparaison antérieure a rapporté des métriques exactement
identiques pour Extra Trees et Decision Tree sur un échantillon
supplémentaire. Cette égalité doit être vérifiée en comparant les
prédictions, les objets chargés et les fichiers `.joblib`, afin
d'écarter une erreur de sauvegarde ou de chargement.

### 14.8 Unités et périmètre énergétique

L'énergie est exprimée en Wh par requête selon la définition de la
cible. Il ne faut pas la confondre avec la puissance exprimée en W. Les
comparaisons et extrapolations doivent conserver le même périmètre
énergétique et les mêmes conventions de mesure.

------------------------------------------------------------------------

## 15. Améliorations futures

### 15.1 Amélioration des données

-   Collecter davantage de mesures réelles.
-   Ajouter le nombre exact de tokens d'entrée et de sortie.
-   Ajouter la durée réelle d'exécution.
-   Ajouter le modèle IA et sa version exacte.
-   Ajouter le nombre et le type précis de GPU.
-   Ajouter la région du data center.
-   Ajouter l'intensité carbone de l'électricité si l'impact carbone est
    étudié.
-   Vérifier les unités, les valeurs atypiques et les doublons.
-   Créer un jeu de test externe indépendant.

### 15.2 Amélioration des modèles prédictifs

-   Effectuer une validation croisée adaptée.
-   Optimiser les hyperparamètres.
-   Comparer les modèles sur des splits identiques.
-   Analyser les erreurs par sous-groupe.
-   Étudier une transformation `log1p` de la cible énergétique.
-   Ajouter des intervalles d'incertitude.
-   Vérifier la généralisation à des configurations jamais vues.
-   Comparer les résultats avec et sans variables de télémétrie.

### 15.3 Amélioration du moteur de recommandation

-   Ajouter un critère de qualité du LLM.
-   Ajouter un budget maximal ou un coût financier.
-   Permettre à l'utilisateur de définir ses priorités.
-   Ajouter des contraintes métier et des SLA.
-   Présenter les Top-N options plutôt qu'une seule configuration.
-   Expliquer les compromis entre énergie, rapidité et qualité.
-   Estimer les économies par rapport à une configuration de référence.
-   Valider les recommandations par des expérimentations réelles.
-   Ajouter des méthodes de recommandation apprises si des retours ou
    labels fiables deviennent disponibles.

### 15.4 Interface utilisateur

Un dashboard pourrait permettre à l'utilisateur de :

-   sélectionner ou saisir une configuration ;
-   définir un seuil maximal de latence ;
-   régler le poids donné à l'énergie ;
-   visualiser les prédictions de latence et d'énergie ;
-   comparer plusieurs configurations ;
-   afficher les recommandations et leurs justifications ;
-   visualiser le front de Pareto ;
-   consulter les économies énergétiques estimées ;
-   exporter les résultats.

------------------------------------------------------------------------

## 16. Conclusion générale

Le projet développe un système de prédiction et de recommandation
destiné à comparer des configurations d'exécution de LLM selon deux
dimensions : la rapidité de réponse et la consommation énergétique.

Le premier modèle estime la latence totale en secondes. Le deuxième
estime l'énergie moyenne par requête en Wh. Le moteur de recommandation
combine ces deux estimations pour appliquer une contrainte de rapidité,
minimiser l'énergie parmi les options admissibles, identifier un
compromis pondéré et mettre en évidence les configurations non dominées
avec le front de Pareto.

La chaîne globale est :

``` text
Données candidates et environnementales
                 |
                 v
      Nettoyage et préparation
                 |
          +------+------+
          |             |
          v             v
   Prédiction       Prédiction
   de latence       énergétique
          |             |
          v             v
   Latence (s)      Énergie (Wh)
          |             |
          +------+------+
                 |
                 v
       Moteur de recommandation
                 |
                 v
   Filtrage par seuil de latence
                 |
                 v
   Classement multiobjectif et Pareto
                 |
                 v
       Recommandations finales
```

Le prototype fournit ainsi une aide à la décision transparente et
reproductible à partir des configurations présentes dans les données.
Les résultats restent des estimations dépendantes des modèles et de la
qualité des données. Avant une utilisation en production, il faudra
renforcer la validation externe, vérifier la disponibilité des variables
au moment de la prédiction, intégrer éventuellement un critère de
qualité des réponses et confronter les recommandations à des mesures
réelles.

> **Conclusion scientifique :** le système montre la faisabilité d'une
> approche combinant prédiction de latence, prédiction énergétique et
> optimisation multiobjectif pour guider le choix de configurations LLM.
> Il constitue un prototype d'aide à la décision, et non un mécanisme
> garantissant à lui seul une réduction causale de la consommation en
> environnement réel.
