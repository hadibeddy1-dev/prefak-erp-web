# 🏭 PREFAK — mini-ERP logistique web

Application web de **gestion d'entreprise** (stock, production, ventes, finances) qui fonctionne entièrement dans le navigateur, **hors ligne**, sans installation. Projet personnel.

## ✨ Fonctionnalités
- **Tableau de bord** avec indicateurs clés
- **Inventaire** des matières premières : entrées et sorties de stock, historique des mouvements
- **Production** : ordres de fabrication et consommation des matériaux
- **Clients et ventes**
- **Dépenses** et **analyse financière** avec graphiques
- **Scanner de QR codes** par la caméra pour les mouvements de stock
- **Exports PDF et Excel**

## 🏗️ Architecture
- `index.html` : interface (navigation par pages : tableau de bord, inventaire, production, clients, ventes, dépenses, historique, analyses, paramètres)
- `renderer.js` : logique de l'application (environ 1 000 lignes)
- `db.js` : couche d'accès aux données avec **IndexedDB** (stockage local, 6 tables)
- `lib/` : Chart.js, SheetJS (Excel), jsPDF, html5-qrcode

## ▶️ Lancer le projet
Ouvrir `index.html` dans un navigateur, c'est tout. Les données restent stockées localement.

## 🛠️ Technologies
JavaScript · IndexedDB · Chart.js · jsPDF · SheetJS · HTML / CSS
