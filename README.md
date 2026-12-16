# Simulateur KCl — Séparation sélective du chlorure de potassium à partir de saumures multisalines (G02)

Application de simulation de génie des procédés pour la séparation sélective du **KCl** à partir de saumures **NaCl–KCl–MgCl₂–H₂O** par **évaporation triple effet (`EV-103 → EV-102 → EV-101`)** et **cristallisation fractionnée à 3 étages (`CR-201 → CR-202 → CR-203`)**, dans un thème **Beige & Blanc**.

## Fonctionnalités principales

1. **Grand Dashboard Dynamique** :
   - Paramètres d'entrée en temps réel (débit S1, T/P, fractions massiques NaCl/KCl/MgCl₂, températures/pressions EV-103..101 et CR-201..203, puissance chaudière S20, taux de purge SPL-101, eau d'appoint S9).
   - 8 KPIs dynamiques, 4 graphiques interactifs (évaporation/précipitation NaCl, cristallisation KCl, profil T/P, bilan énergétique), alertes de risque carnallite (`MgCl₂ > 10%`), tableau complet des 24 courants et export CSV.
2. **Simulateur DWSIM (Flowsheet + Paramètres & Réactions + BDD)** :
   - PFD interactif complet (zoom, pan, animation des flux liquides/vapeurs/solides, sélection de tout courant ou opération unitaire).
   - Inspecteur DWSIM à 3 onglets : *Propriétés Objet*, *Paramètres & Réactions* (constantes `log K`, ΔH°, facteurs Ksp, courbe de convergence boucle `S16`), *Base de Données Modérée SQLite* (`database/process_db.sqlite` éditable + scénarios).
3. **Courbes de Solubilité** :
   - Solubilité binaire $S(T)$ ($0\text{–}120^\circ\text{C}$), diagramme ternaire isotherme $\text{NaCl–KCl–H}_2\text{O}$ ($25, 50, 75, 100^\circ\text{C}$), effet salting-out de $\text{MgCl}_2$ & limite carnallite, avec superposition dynamique du trajet du procédé.
4. **Étude des Opérations Unitaires DWSIM (Animations 3D)** :
   - Catalogue de 22 opérations unitaires DWSIM avec principe physique, équations de bilan, paramètres DWSIM, rôle dans le procédé et animation 3D interactive pour chacune.
5. **Bouton `Ursina pour la 3D + phreeqpython`** :
   - Exécute la vérification d'équilibre ionique Pitzer via `phreeqpython` (`pitzer.dat`) et lance le jumeau 3D interactif du procédé dans **Ursina Engine** (`ursina_3d_process.py`) + aperçu 3D intégré.

## Installation & Lancement

```powershell
cd "c:\Users\admin\Desktop\FstS6\PROJET\Cristalisation app"
pip install -r requirements.txt
python app.py
```

Ou double-cliquez simplement sur `run_app.bat`. L'interface s'ouvre automatiquement sur `http://127.0.0.1:8055`.

## Données d'entrée du PFD G02 et dimensionnement (mise à jour)

- **Toutes les données du PFD sont pré-remplies** dans le Dashboard (aucune case vide) : S1, estimation initiale du recyclage S16 (5 228 kg/h ; w = 0,7029 / 0,1158 / 0,0814 / 0,1000), pompes (2 bar, η 75 %), pressions EV-103/102/101 (14,2 / 32,8 / 65,5 kPa), vapeur S20 saturée 2 bar (1,93 MW), HX-101 25 → 47 °C, CR-201/202 (25,3 / 8,3 kPa), CR-203 25 °C, S9 106 kg/h, purge 8,73 %.
- Le bouton **« Données PFD G02 »** remet toutes les valeurs du PFD ; chaque champ reste modifiable (curseur ou saisie), avec recalcul automatique ou bouton **« Lancer la simulation »**.
- **Solveur** : boucle S16 résolue par Newton-Raphson (Jacobien numérique), bilan matière global fermé (< 0,01 %). Les facteurs d'efficacité des 3 effets et du flash CR-201/202 sont calés une fois sur les débits du PFD (V1 = 2 810, V2 = 2 423, V3 = 2 121, V4 = 468 kg/h).
- **Mode chaudière** : « Puissance imposée (PFD) » ou « ADJ » (puissance calculée pour tenir MgCl₂ dans S14 à la consigne, comme un bloc Adjust DWSIM). Le mode ADJ est recommandé dès qu'on s'éloigne du cas nominal.
- **Tableau Simulation ↔ PFD** et **dimensionnement** : surfaces d'échange (EV, HX-101, C-101, CR-203), diamètres/hauteurs des corps, volumes des cristalliseurs, pompes (débit, hauteur, puissance), sécheur, diamètres de conduites. Hypothèses (U, temps de séjour, vitesses…) modifiables dans la barre latérale ; export CSV.
