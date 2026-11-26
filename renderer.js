/* =============================================
   PREFAK renderer.js — Web Edition
   ============================================= */

// --- STATE ---
let currentPage = 'dashboard';
let activeCharts = [];
let prodItems = []; 
let scanner = null;

// --- DOM REFS ---
const content = document.getElementById('content');
const pageTitle = document.getElementById('page-title');

// --- INIT ---
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('current-date').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    setupNav();
    setupModalCloseButtons();
    setupForms();
    navigate('dashboard');
});

// --- NAVIGATION ---
function setupNav() {
    document.querySelectorAll('.nav-item').forEach(el => {
        el.addEventListener('click', () => navigate(el.dataset.page));
    });
}

function navigate(page) {
    activeCharts.forEach(c => c.destroy());
    activeCharts = [];
    currentPage = page;
    document.querySelectorAll('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.page === page));
    const titles = { dashboard: 'Tableau de bord', inventory: 'Inventaire', production: 'Production', history: 'Historique Stock', clients: 'Clients', sales: 'Ventes', expenses: 'Dépenses', analytics: 'Analyses Financières', settings: 'Paramètres' };
    pageTitle.textContent = titles[page] || page;
    const pages = { dashboard: renderDashboard, inventory: renderInventory, production: renderProduction, history: renderHistory, clients: renderClients, sales: renderSales, expenses: renderExpenses, analytics: renderAnalytics, settings: renderSettings };
    if (pages[page]) pages[page]();
}

// --- MODAL HELPERS ---
function setupModalCloseButtons() {
    document.querySelectorAll('[data-close]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.close;
            if (id === 'modal-scanner' && html5QrCode) {
                html5QrCode.stop().then(() => { html5QrCode = null; closeModal(id); }).catch(() => { html5QrCode = null; closeModal(id); });
            } else {
                closeModal(id);
            }
        });
    });
    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
        backdrop.addEventListener('click', e => { 
            if (e.target === backdrop) {
                if (backdrop.id === 'modal-scanner' && html5QrCode) {
                    html5QrCode.stop().then(() => { html5QrCode = null; closeModal(backdrop.id); }).catch(() => { html5QrCode = null; closeModal(backdrop.id); });
                } else {
                    closeModal(backdrop.id); 
                }
            }
        });
    });
}
function openModal(id) { document.getElementById(id).style.display = 'flex'; }
function closeModal(id) { document.getElementById(id).style.display = 'none'; }

// --- CORE UTILS ---
const fmt = (val) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2 }).format(val || 0);
const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// --- DASHBOARD ---
async function renderDashboard() {
    const mats = await db.getAll('materials');
    const sales = await db.getAll('sales');
    const expenses = await db.getAll('expenses');

    const totalStockVal = mats.reduce((s, m) => s + (m.quantity * m.unit_price), 0);
    const totalSales = sales.filter(s => s.status === 'PAID').reduce((s, x) => s + x.total_amount, 0);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

    content.innerHTML = `
        <div class="stat-grid">
            <div class="stat-card">
                <div class="stat-label">Valeur Stock</div>
                <div class="stat-value text-green">${fmt(totalStockVal)} <span class="stat-unit">MAD</span></div>
            </div>
            <div class="stat-card">
                <div class="stat-label">Ventes (Payées)</div>
                <div class="stat-value text-blue">${fmt(totalSales)} <span class="stat-unit">MAD</span></div>
            </div>
            <div class="stat-card">
                <div class="stat-label">Dépenses Totales</div>
                <div class="stat-value text-danger">${fmt(totalExpenses)} <span class="stat-unit">MAD</span></div>
            </div>
        </div>
        <div class="dashboard-grid">
            <div class="chart-card">
                <h3>Aperçu Financier</h3>
                <div class="chart-wrap"><canvas id="chart-main"></canvas></div>
            </div>
            <div class="table-card">
                <h3>Stocks Faibles</h3>
                <table class="table">
                    <thead><tr><th>Matériau</th><th>Stock</th><th>Action</th></tr></thead>
                    <tbody>${mats.filter(m => m.quantity <= m.low_stock_threshold).map(m => `<tr><td>${m.name}</td><td class="text-danger fw-600">${m.quantity}</td><td><button class="btn btn-primary btn-sm" onclick="openStockModal(${m.id},'IN','${m.name}','${m.unit}')">+ Réappro</button></td></tr>`).join('')}</tbody>
                </table>
            </div>
        </div>`;

    const ctx = document.getElementById('chart-main').getContext('2d');
    activeCharts.push(new Chart(ctx, {
        type: 'bar',
        data: { labels: ['Ventes', 'Dépenses', 'Valeur Stock'], datasets: [{ data: [totalSales, totalExpenses, totalStockVal], backgroundColor: ['#2563eb', '#dc2626', '#16a34a'] }] },
        options: { responsive: true, plugins: { legend: { display: false } } }
    }));
}

// --- INVENTORY ---
async function renderInventory() {
    const mats = await db.getAll('materials');
    content.innerHTML = `
        <div class="page-header">
            <h3>Matières Premières (${mats.length})</h3>
            <div class="page-header-actions">
                <button class="btn btn-secondary btn-sm" onclick="exportMatExcel()">📊 Excel</button>
                <button class="btn btn-secondary btn-sm" onclick="exportMatPDF()">📄 PDF</button>
                <button class="btn btn-secondary btn-sm" onclick="startScanner()">🔍 Scan QR</button>
                <button class="btn btn-primary" onclick="openMatModal()">+ Nouveau Matériau</button>
            </div>
        </div>
        <div class="table-card">
            <table class="table">
                <thead><tr><th>Image</th><th>Nom</th><th>Code QR</th><th>Stock</th><th>Prix/Unité</th><th>Valeur</th><th>Statut</th><th>Actions</th></tr></thead>
                <tbody>${mats.map(m => {
                    const isLow = m.quantity <= m.low_stock_threshold;
                    const img = m.image_data ? `<img src="${m.image_data}" class="mat-thumb">` : `<div class="mat-thumb-placeholder">📦</div>`;
                    return `<tr class="${isLow ? 'stock-low' : ''}">
                        <td>${img}</td>
                        <td class="fw-600">${m.name}</td>
                        <td><button class="btn btn-secondary btn-sm" onclick="showQR(${m.id},'${m.name.replace(/'/g,"\\'")}')">🔍 Voir QR</button></td>
                        <td>${m.quantity} <span class="text-muted">${m.unit || 'unité'}</span></td>
                        <td>${fmt(m.unit_price)} MAD</td>
                        <td class="text-green">${fmt(m.quantity * m.unit_price)} MAD</td>
                        <td>${isLow ? '<span class="badge badge-red">⚠ Faible</span>' : '<span class="badge badge-green">OK</span>'}</td>
                        <td><div class="actions-cell">
                            <button class="btn btn-secondary btn-sm" onclick="openStockModal(${m.id},'IN','${m.name}','${m.unit}')">+IN</button>
                            <button class="btn btn-secondary btn-sm" onclick="openStockModal(${m.id},'OUT','${m.name}','${m.unit}')">−OUT</button>
                            <button class="btn btn-secondary btn-icon" onclick="openMatModal(${m.id})" title="Modifier">✏️</button>
                            <button class="btn btn-secondary btn-icon text-danger" onclick="deleteMat(${m.id})" title="Supprimer">🗑️</button>
                        </div></td>
                    </tr>`;
                }).join('')}</tbody>
            </table>
        </div>`;
}

// --- FORMS & CRUD ---
function setupForms() {
    document.getElementById('form-material').onsubmit = saveMaterial;
    document.getElementById('form-stock').onsubmit = confirmStockMove;
    document.getElementById('form-production').onsubmit = saveProduction;
    document.getElementById('form-client').onsubmit = saveClient;
    document.getElementById('form-sale').onsubmit = saveSale;
    document.getElementById('form-expense').onsubmit = saveExpense;
}

async function openMatModal(id = null) {
    document.getElementById('form-material').reset();
    document.getElementById('preview-img').src = '';
    document.getElementById('mat-img-preview').style.display = 'none';
    
    if (id) {
        const m = await db.getById('materials', id);
        document.getElementById('mat-id').value = m.id;
        document.getElementById('mat-name').value = m.name;
        document.getElementById('mat-unit').value = m.unit;
        document.getElementById('mat-price').value = m.unit_price;
        document.getElementById('mat-low').value = m.low_stock_threshold;
        document.getElementById('group-initial-stock').style.display = 'none';
        if (m.image_data) {
            document.getElementById('preview-img').src = m.image_data;
            document.getElementById('mat-img-preview').style.display = 'block';
        }
        document.getElementById('modal-mat-title').textContent = 'Modifier Matériau';
    } else {
        document.getElementById('mat-id').value = '';
        document.getElementById('mat-qty').value = 0;
        document.getElementById('group-initial-stock').style.display = 'block';
        document.getElementById('modal-mat-title').textContent = 'Nouveau Matériau';
    }
    openModal('modal-material');
}

async function saveMaterial(e) {
    e.preventDefault();
    const id = document.getElementById('mat-id').value;
    const file = document.getElementById('mat-image').files[0];
    let imageData = null;

    if (file) {
        imageData = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.readAsDataURL(file);
        });
    } else if (id) {
        const old = await db.getById('materials', parseInt(id));
        imageData = old.image_data;
    }

    const isNew = !id;
    const initialQty = parseFloat(document.getElementById('mat-qty').value) || 0;

    const data = {
        name: document.getElementById('mat-name').value,
        unit: document.getElementById('mat-unit').value,
        unit_price: parseFloat(document.getElementById('mat-price').value) || 0,
        low_stock_threshold: parseFloat(document.getElementById('mat-low').value) || 0,
        image_data: imageData,
        quantity: isNew ? initialQty : (await db.getById('materials', parseInt(id))).quantity
    };
    if (id) data.id = parseInt(id);

    const savedId = await db.save('materials', data);
    
    if (isNew && initialQty > 0) {
        await db.save('history', {
            material_id: savedId,
            material_name: data.name,
            type: 'IN',
            quantity: initialQty,
            remaining_stock: initialQty,
            description: 'Stock initial à la création',
            created_at: new Date().toISOString()
        });
    }

    closeModal('modal-material');
    renderInventory();
}

async function deleteMat(id) {
    if (confirm('Supprimer ce matériau ?')) {
        await db.remove('materials', id);
        renderInventory();
    }
}

// --- STOCK MOVE ---
function openStockModal(id, type, name, unit) {
    document.getElementById('stock-mat-id').value = id;
    document.getElementById('stock-type').value = type;
    document.getElementById('stock-mat-info').textContent = `${name} (${unit})`;
    document.getElementById('modal-stock-title').textContent = type === 'IN' ? 'Entrée de Stock' : 'Sortie de Stock';
    document.getElementById('stock-label-qty').textContent = `Quantité à ${type === 'IN' ? 'ajouter' : 'retirer'} *`;
    openModal('modal-stock');
}

async function confirmStockMove(e) {
    e.preventDefault();
    const id = parseInt(document.getElementById('stock-mat-id').value);
    const type = document.getElementById('stock-type').value;
    const qty = parseFloat(document.getElementById('stock-qty').value);
    const note = document.getElementById('stock-note').value;

    const m = await db.getById('materials', id);
    const newQty = type === 'IN' ? m.quantity + qty : m.quantity - qty;
    if (newQty < 0) { alert('Stock insuffisant !'); return; }

    await db.save('materials', { ...m, quantity: newQty });
    await db.save('history', { 
        material_id: id, 
        material_name: m.name, 
        type, 
        quantity: qty, 
        remaining_stock: newQty, 
        description: note,
        created_at: new Date().toISOString()
    });

    closeModal('modal-stock');
    if (currentPage === 'inventory') renderInventory();
    else if (currentPage === 'dashboard') renderDashboard();
}

// --- SCANNER ---
let html5QrCode = null;

async function startScanner() {
    openModal('modal-scanner');
    if (html5QrCode) {
        await html5QrCode.stop().catch(() => {});
        html5QrCode = null;
    }
    
    html5QrCode = new Html5Qrcode("qr-reader");
    const config = { fps: 10, qrbox: { width: 250, height: 250 } };

    html5QrCode.start({ facingMode: "environment" }, config, onScanSuccess)
        .catch(err => {
            console.error("Camera start error:", err);
            document.getElementById('qr-reader').innerHTML = `<p class="text-danger p-16">Erreur Caméra: ${err}</p>`;
        });
}

async function onScanSuccess(decodedText) {
    if (decodedText.startsWith('PREFAK-MAT-')) {
        const id = parseInt(decodedText.split('-').pop());
        const m = await db.getById('materials', id);
        
        if (m) {
            if (html5QrCode) {
                await html5QrCode.stop().catch(() => {});
                html5QrCode = null;
            }
            closeModal('modal-scanner');
            
            document.getElementById('choice-mat-name').textContent = m.name;
            openModal('modal-scan-choice');
            
            document.getElementById('btn-choice-in').onclick = () => { 
                closeModal('modal-scan-choice'); 
                openStockModal(m.id, 'IN', m.name, m.unit); 
            };
            document.getElementById('btn-choice-out').onclick = () => { 
                closeModal('modal-scan-choice'); 
                openStockModal(m.id, 'OUT', m.name, m.unit); 
            };
        }
    }
}

// Porting more functions... (Settings, Sales, etc.)
async function renderSettings() {
    content.innerHTML = `
        <div class="card" style="max-width: 600px;">
            <h3>Configuration & Maintenance</h3>
            <p class="text-muted mb-16">Gérez vos données locales.</p>
            <div class="form-group">
                <button class="btn btn-secondary w-100" onclick="seedData()">🚀 Charger données démo</button>
            </div>
            <div class="form-group">
                <button class="btn btn-secondary w-100" onclick="exportBackup()">📥 Exporter Sauvegarde (JSON)</button>
            </div>
             <div class="form-group">
                <label>Importer Sauvegarde</label>
                <input type="file" id="import-file" accept=".json" onchange="importBackup(this)">
            </div>
        </div>`;
}

async function seedData() {
    if (!confirm("Charger les données démo ? Cela peut écraser vos données.")) return;
    const demoMats = [
        { name: 'Ciment CPJ45', unit: 'sac', unit_price: 75, low_stock_threshold: 20, quantity: 50 },
        { name: 'Gravier 15/25', unit: 'm3', unit_price: 180, low_stock_threshold: 5, quantity: 12 },
        { name: 'Sable de mer', unit: 'm3', unit_price: 220, low_stock_threshold: 5, quantity: 8 }
    ];
    for (const m of demoMats) await db.save('materials', m);
    alert("Données démo chargées !");
    navigate('inventory');
}

// Global Attach
window.navigate = navigate;
window.openModal = openModal;
window.closeModal = closeModal;
window.openMatModal = openMatModal;
window.deleteMat = deleteMat;
window.openStockModal = openStockModal;
window.startScanner = startScanner;
window.seedData = seedData;

// --- PRODUCTION LOGIC ---
async function openProdModal(id = null) {
    const mats = await db.getAll('materials');
    const container = document.getElementById('prod-items-container');
    container.innerHTML = '';
    prodItems = [];
    
    if (id) {
        const p = await db.getById('production', id);
        document.getElementById('prod-id').value = p.id;
        document.getElementById('prod-project').value = p.project_name;
        // For simplicity, we only allow editing project name in this quick migration, 
        // or we can list the items but they are read-only for now to avoid stock mess.
        p.items.forEach(item => {
            const div = document.createElement('div');
            div.className = 'form-grid-3';
            div.innerHTML = `
                <input type="text" value="${item.name}" disabled>
                <input type="text" value="${item.qty} ${item.unit}" disabled>
                <span></span>
            `;
            container.appendChild(div);
        });
        document.querySelector('#modal-production .btn-primary').textContent = 'Mettre à jour';
        document.getElementById('prod-add-item-btn').style.display = 'none';
    } else {
        document.getElementById('prod-id').value = '';
        document.getElementById('prod-project').value = '';
        addProdItemRow();
        document.querySelector('#modal-production .btn-primary').textContent = 'Lancer Production';
        document.getElementById('prod-add-item-btn').style.display = 'block';
    }
    openModal('modal-production');
}

async function addProdItemRow() {
    const mats = await db.getAll('materials');
    const rowId = Date.now();
    const div = document.createElement('div');
    div.className = 'form-grid-3';
    div.id = `prod-row-${rowId}`;
    div.innerHTML = `
        <select class="prod-mat-select" required>
            <option value="">-- Choisir Matière --</option>
            ${mats.map(m => `<option value="${m.id}">${m.name} (Stock: ${m.quantity})</option>`).join('')}
        </select>
        <input type="number" class="prod-qty-input" placeholder="Qté" step="0.01" required>
        <button type="button" class="btn btn-secondary btn-icon text-danger" onclick="document.getElementById('prod-row-${rowId}').remove()">×</button>
    `;
    document.getElementById('prod-items-container').appendChild(div);
}

async function saveProduction(e) {
    e.preventDefault();
    const prodId = document.getElementById('prod-id').value;
    const projectName = document.getElementById('prod-project').value;
    const selects = document.querySelectorAll('.prod-mat-select');
    const qtys = document.querySelectorAll('.prod-qty-input');
    
    if (prodId) {
        const p = await db.getById('production', parseInt(prodId));
        await db.save('production', { ...p, project_name: projectName });
    } else {
        let totalCost = 0;
        const itemsUsed = [];

        for (let i = 0; i < selects.length; i++) {
            const matId = parseInt(selects[i].value);
            const qty = parseFloat(qtys[i].value);
            if (!matId || !qty) continue;

            const m = await db.getById('materials', matId);
            if (m.quantity < qty) {
                alert(`Stock insuffisant pour ${m.name} !`);
                return;
            }
            totalCost += m.unit_price * qty;
            itemsUsed.push({ id: matId, name: m.name, qty, unit: m.unit, price: m.unit_price });
        }

        // Deduct stock and log history
        for (const item of itemsUsed) {
            const m = await db.getById('materials', item.id);
            const newQty = m.quantity - item.qty;
            await db.save('materials', { ...m, quantity: newQty });
            await db.save('history', {
                material_id: item.id,
                material_name: item.name,
                type: 'OUT',
                quantity: item.qty,
                remaining_stock: newQty,
                description: `Production: ${projectName}`,
                created_at: new Date().toISOString()
            });
        }

        await db.save('production', {
            project_name: projectName,
            total_cost: totalCost,
            items: itemsUsed,
            created_at: new Date().toISOString()
        });
    }

    closeModal('modal-production');
    renderProduction();
}

async function deleteProd(id) {
    if (confirm('Supprimer cette production de l\'historique ? (Le stock ne sera pas restauré)')) {
        await db.remove('production', id);
        renderProduction();
    }
}

// --- CLIENT LOGIC ---
async function openClientModal(id = null) {
    document.getElementById('form-client').reset();
    if (id) {
        const c = await db.getById('clients', id);
        document.getElementById('client-id').value = c.id;
        document.getElementById('client-name').value = c.name;
        document.getElementById('client-phone').value = c.phone;
        document.getElementById('client-email').value = c.email;
        document.getElementById('modal-client-title').textContent = 'Modifier Client';
    } else {
        document.getElementById('client-id').value = '';
        document.getElementById('modal-client-title').textContent = 'Nouveau Client';
    }
    openModal('modal-client');
}

async function saveClient(e) {
    e.preventDefault();
    const id = document.getElementById('client-id').value;
    const data = {
        name: document.getElementById('client-name').value,
        phone: document.getElementById('client-phone').value,
        email: document.getElementById('client-email').value
    };
    if (id) data.id = parseInt(id);
    await db.save('clients', data);
    closeModal('modal-client');
    renderClients();
}

async function deleteClient(id) {
    if (confirm('Supprimer ce client ?')) {
        await db.remove('clients', id);
        renderClients();
    }
}

// --- SALE LOGIC ---
async function openSaleModal() {
    const clients = await db.getAll('clients');
    const select = document.getElementById('sale-client');
    select.innerHTML = clients.map(c => `<option value="${c.name}">${c.name}</option>`).join('');
    document.getElementById('form-sale').reset();
    openModal('modal-sale');
}

async function saveSale(e) {
    e.preventDefault();
    const data = {
        client_name: document.getElementById('sale-client').value,
        total_amount: parseFloat(document.getElementById('sale-amount').value),
        status: document.getElementById('sale-status').value,
        sale_date: new Date().toISOString()
    };
    await db.save('sales', data);
    closeModal('modal-sale');
    renderSales();
}

async function deleteSale(id) {
    if (confirm('Supprimer cette vente ?')) {
        await db.remove('sales', id);
        renderSales();
    }
}

// --- EXPENSE LOGIC ---
function openExpenseModal() {
    document.getElementById('form-expense').reset();
    openModal('modal-expense');
}

async function saveExpense(e) {
    e.preventDefault();
    const data = {
        category: document.getElementById('expense-category').value,
        amount: parseFloat(document.getElementById('expense-amount').value),
        description: document.getElementById('expense-note').value,
        expense_date: new Date().toISOString()
    };
    await db.save('expenses', data);
    closeModal('modal-expense');
    renderExpenses();
}

async function deleteExpense(id) {
    if (confirm('Supprimer cette dépense ?')) {
        await db.remove('expenses', id);
        renderExpenses();
    }
}

// Global Attach (Part 3)
window.openProdModal = openProdModal;
window.addProdItemRow = addProdItemRow;
window.openClientModal = openClientModal;
window.openSaleModal = openSaleModal;
window.openExpenseModal = openExpenseModal;
window.deleteProd = deleteProd;
window.deleteClient = deleteClient;
window.deleteSale = deleteSale;
window.deleteExpense = deleteExpense;

// --- PRODUCTION ---
async function renderProduction() {
    const prods = await db.getAll('production');
    content.innerHTML = `
        <div class="page-header">
            <h3>Suivi de Production (${prods.length})</h3>
            <div class="page-header-actions">
                <button class="btn btn-secondary btn-sm" onclick="exportProdExcel()">📊 Excel</button>
                <button class="btn btn-secondary btn-sm" onclick="exportProdPDF()">📄 PDF</button>
                <button class="btn btn-primary" onclick="openProdModal()">+ Nouvelle Production</button>
            </div>
        </div>
        <div class="table-card">
            <table class="table">
                <thead><tr><th>Nom Projet</th><th>Date</th><th>Statut</th><th>Coût Mat.</th><th>Actions</th></tr></thead>
                <tbody>${prods.map(p => `<tr>
                    <td class="fw-600">${p.project_name}</td>
                    <td>${fmtDate(p.created_at)}</td>
                    <td><span class="badge badge-green">Terminé</span></td>
                    <td class="text-blue">${fmt(p.total_cost)} MAD</td>
                    <td><div class="actions-cell">
                        <button class="btn btn-secondary btn-icon" onclick="openProdModal(${p.id})">✏️</button>
                        <button class="btn btn-secondary btn-icon text-danger" onclick="deleteProd(${p.id})">🗑️</button>
                    </div></td>
                </tr>`).join('')}</tbody>
            </table>
        </div>`;
}

// --- CLIENTS ---
async function renderClients() {
    const clients = await db.getAll('clients');
    content.innerHTML = `
        <div class="page-header">
            <h3>Clients (${clients.length})</h3>
            <div class="page-header-actions">
                <button class="btn btn-secondary btn-sm" onclick="exportClientsExcel()">📊 Excel</button>
                <button class="btn btn-secondary btn-sm" onclick="exportClientsPDF()">📄 PDF</button>
                <button class="btn btn-primary" onclick="openClientModal()">+ Nouveau Client</button>
            </div>
        </div>
        <div class="table-card">
            <table class="table">
                <thead><tr><th>Nom</th><th>Téléphone</th><th>Email</th><th>Actions</th></tr></thead>
                <tbody>${clients.map(c => `<tr>
                    <td class="fw-600">${c.name}</td>
                    <td>${c.phone || '-'}</td>
                    <td>${c.email || '-'}</td>
                    <td><div class="actions-cell">
                        <button class="btn btn-secondary btn-icon" onclick="openClientModal(${c.id})">✏️</button>
                        <button class="btn btn-secondary btn-icon text-danger" onclick="deleteClient(${c.id})">🗑️</button>
                    </div></td>
                </tr>`).join('')}</tbody>
            </table>
        </div>`;
}

// --- SALES ---
async function renderSales() {
    const sales = await db.getAll('sales');
    content.innerHTML = `
        <div class="page-header">
            <h3>Journal des Ventes (${sales.length})</h3>
            <div class="page-header-actions">
                <button class="btn btn-secondary btn-sm" onclick="exportSalesExcel()">📊 Excel</button>
                <button class="btn btn-secondary btn-sm" onclick="exportSalesPDF()">📄 PDF</button>
                <button class="btn btn-primary" onclick="openSaleModal()">+ Nouvelle Vente</button>
            </div>
        </div>
        <div class="table-card">
            <table class="table">
                <thead><tr><th>Date</th><th>Client</th><th>Montant</th><th>Statut</th><th>Actions</th></tr></thead>
                <tbody>${sales.map(s => `<tr>
                    <td>${fmtDate(s.sale_date)}</td>
                    <td class="fw-600">${s.client_name}</td>
                    <td class="text-green fw-600">${fmt(s.total_amount)} MAD</td>
                    <td><span class="badge ${s.status === 'PAID' ? 'badge-green' : 'badge-blue'}">${s.status}</span></td>
                    <td><div class="actions-cell">
                        <button class="btn btn-secondary btn-sm" onclick="generateInvoice(${s.id})">🧾 Facture</button>
                        <button class="btn btn-secondary btn-icon text-danger" onclick="deleteSale(${s.id})">🗑️</button>
                    </div></td>
                </tr>`).join('')}</tbody>
            </table>
        </div>`;
}

// --- EXPENSES ---
async function renderExpenses() {
    const expenses = await db.getAll('expenses');
    const total = expenses.reduce((s, e) => s + e.amount, 0);
    content.innerHTML = `
        <div class="page-header">
            <h3>Dépenses — Total: <span class="text-danger">${fmt(total)} MAD</span></h3>
            <div class="page-header-actions">
                <button class="btn btn-secondary btn-sm" onclick="exportExpensesExcel()">📊 Excel</button>
                <button class="btn btn-secondary btn-sm" onclick="exportExpensesPDF()">📄 PDF</button>
                <button class="btn btn-primary" onclick="openExpenseModal()">+ Nouvelle Dépense</button>
            </div>
        </div>
        <div class="table-card">
            <table class="table">
                <thead><tr><th>Date</th><th>Catégorie</th><th>Montant</th><th>Actions</th></tr></thead>
                <tbody>${expenses.map(e => `<tr>
                    <td>${fmtDate(e.expense_date)}</td>
                    <td class="fw-600">${e.category}</td>
                    <td class="text-danger">${fmt(e.amount)} MAD</td>
                    <td><div class="actions-cell">
                        <button class="btn btn-secondary btn-icon text-danger" onclick="deleteExpense(${e.id})">🗑️</button>
                    </div></td>
                </tr>`).join('')}</tbody>
            </table>
        </div>`;
}

// --- HISTORY ---
async function renderHistory() {
    const history = await db.getAll('history');
    const sorted = history.sort((a,b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 500);
    content.innerHTML = `
        <div class="page-header">
            <h3>Historique Mouvements Stock</h3>
            <div class="page-header-actions">
                <button class="btn btn-secondary btn-sm" onclick="exportHistoryExcel()">📊 Excel</button>
                <button class="btn btn-secondary btn-sm" onclick="exportHistoryPDF()">📄 PDF</button>
            </div>
        </div>
        <div class="table-card">
            <table class="table">
                <thead><tr><th>Date</th><th>Matériau</th><th>Type</th><th>Quantité</th><th>Stock après</th></tr></thead>
                <tbody>${sorted.map(h => `<tr>
                    <td>${fmtDate(h.created_at)}</td>
                    <td>${h.material_name}</td>
                    <td><span class="badge ${h.type === 'IN' ? 'badge-green' : 'badge-red'}">${h.type}</span></td>
                    <td class="fw-600">${h.quantity}</td>
                    <td>${h.remaining_stock}</td>
                </tr>`).join('')}</tbody>
            </table>
        </div>`;
}

// --- ANALYTICS ---
async function renderAnalytics() {
    const sales = await db.getAll('sales');
    const expenses = await db.getAll('expenses');
    const prods = await db.getAll('production');

    const revenue = sales.filter(s => s.status === 'PAID').reduce((s, x) => s + x.total_amount, 0);
    const cogs = prods.reduce((s, p) => s + p.total_cost, 0);
    const opExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    const netProfit = revenue - cogs - opExpenses;

    content.innerHTML = `
        <div class="stat-grid">
            <div class="stat-card"><div class="stat-label">Chiffre d'Affaires</div><div class="stat-value">${fmt(revenue)}</div></div>
            <div class="stat-card"><div class="stat-label">Coût Prod (COGS)</div><div class="stat-value text-blue">${fmt(cogs)}</div></div>
            <div class="stat-card"><div class="stat-label">Dépenses Op.</div><div class="stat-value text-danger">${fmt(opExpenses)}</div></div>
            <div class="stat-card"><div class="stat-label">Bénéfice Net</div><div class="stat-value ${netProfit >= 0 ? 'text-green' : 'text-danger'}">${fmt(netProfit)}</div></div>
        </div>
        <div class="chart-grid">
            <div class="chart-card">
                <h3>Structure des Coûts</h3>
                <div class="chart-wrap"><canvas id="chart-pie"></canvas></div>
            </div>
            <div class="chart-card">
                <h3>Rentabilité</h3>
                <div class="chart-wrap"><canvas id="chart-profit"></canvas></div>
            </div>
        </div>`;

    const ctxPie = document.getElementById('chart-pie').getContext('2d');
    activeCharts.push(new Chart(ctxPie, {
        type: 'doughnut',
        data: { labels: ['COGS', 'Dépenses Op.'], datasets: [{ data: [cogs, opExpenses], backgroundColor: ['#2563eb', '#dc2626'] }] }
    }));

    const ctxBar = document.getElementById('chart-profit').getContext('2d');
    activeCharts.push(new Chart(ctxBar, {
        type: 'bar',
        data: { labels: ['Revenue', 'Net Profit'], datasets: [{ data: [revenue, netProfit], backgroundColor: ['#16a34a', netProfit >= 0 ? '#16a34a' : '#dc2626'] }] }
    }));
}

// Global Attach (Part 2)
// Global Attach (Part 2)
window.renderProduction = renderProduction;
window.renderClients = renderClients;
window.renderSales = renderSales;
window.renderExpenses = renderExpenses;
window.renderHistory = renderHistory;
window.renderAnalytics = renderAnalytics;
window.renderSettings = renderSettings;

// --- EXPORTS & UTILS ---
async function exportMatExcel() {
    const mats = await db.getAll('materials');
    const data = mats.map(m => ({
        'Nom': m.name,
        'Stock': m.quantity,
        'Unité': m.unit,
        'Prix Unitaire (MAD)': m.unit_price,
        'Valeur (MAD)': m.quantity * m.unit_price,
        'Seuil Alerte': m.low_stock_threshold
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Inventaire");
    XLSX.writeFile(wb, `PREFAK_Inventaire_${new Date().toISOString().split('T')[0]}.xlsx`);
}

async function exportMatPDF() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const mats = await db.getAll('materials');
    doc.setFontSize(18);
    doc.text("Inventaire des Matières Premières — PREFAK", 14, 20);
    doc.setFontSize(10);
    doc.text(`Généré le : ${new Date().toLocaleString()}`, 14, 28);
    
    const tableData = mats.map(m => [m.name, m.quantity, m.unit, `${fmt(m.unit_price)} MAD`, `${fmt(m.quantity * m.unit_price)} MAD`]);
    doc.autoTable({
        startY: 35,
        head: [['Matériau', 'Stock', 'Unité', 'Prix Unitaire', 'Valeur Totale']],
        body: tableData,
        headStyles: { fillColor: [26, 127, 75] }
    });
    doc.save(`PREFAK_Inventaire_${new Date().toISOString().split('T')[0]}.pdf`);
}

async function exportHistoryExcel() {
    const history = await db.getAll('history');
    const data = history.map(h => ({
        'Date': fmtDate(h.created_at),
        'Matériau': h.material_name,
        'Type': h.type,
        'Quantité': h.quantity,
        'Stock après': h.remaining_stock,
        'Note': h.description || ''
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Historique");
    XLSX.writeFile(wb, `PREFAK_Historique_${new Date().toISOString().split('T')[0]}.xlsx`);
}

async function exportHistoryPDF() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const history = await db.getAll('history');
    doc.setFontSize(18);
    doc.text("Historique des Mouvements Stock — PREFAK", 14, 20);
    const tableData = history.map(h => [fmtDate(h.created_at), h.material_name, h.type, h.quantity, h.remaining_stock]);
    doc.autoTable({
        startY: 30,
        head: [['Date', 'Matériau', 'Type', 'Qté', 'Stock Après']],
        body: tableData,
        headStyles: { fillColor: [26, 127, 75] }
    });
    doc.save(`PREFAK_Historique_${new Date().toISOString().split('T')[0]}.pdf`);
}

async function showQR(id, name) {
    const qrData = `PREFAK-MAT-${id}`;
    const qrContainer = document.createElement('div');
    qrContainer.style.padding = '20px';
    qrContainer.style.background = '#fff';
    qrContainer.style.display = 'flex';
    qrContainer.style.flexDirection = 'column';
    qrContainer.style.alignItems = 'center';
    qrContainer.innerHTML = `
        <h3 style="margin-bottom:15px; font-family:Inter; color:#1a7f4b;">Code QR : ${name}</h3>
        <div id="qr-code-view"></div>
        <button class="btn btn-primary" style="margin-top:20px;" onclick="window.printQR()">🖨️ Imprimer</button>
        <button class="btn btn-ghost" style="margin-top:10px;" onclick="closeModal('modal-generic')">Fermer</button>
    `;
    
    openGenericModal(qrContainer);
    setTimeout(() => {
        new QRCode(document.getElementById("qr-code-view"), {
            text: qrData,
            width: 200,
            height: 200,
            colorDark : "#000000",
            colorLight : "#ffffff"
        });
    }, 50);
}

function openGenericModal(contentNode) {
    let modal = document.getElementById('modal-generic');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-generic';
        modal.className = 'modal-backdrop';
        modal.innerHTML = `<div class="modal modal-sm"><div id="modal-generic-content"></div></div>`;
        document.body.appendChild(modal);
    }
    document.getElementById('modal-generic-content').innerHTML = '';
    document.getElementById('modal-generic-content').appendChild(contentNode);
    modal.style.display = 'flex';
}

window.printQR = () => {
    const content = document.getElementById('modal-generic-content').innerHTML;
    const win = window.open('', '', 'height=500,width=500');
    win.document.write('<html><head><title>Impression QR</title>');
    win.document.write('<style>body{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;font-family:Inter;} button{display:none;}</style>');
    win.document.write('</head><body>');
    win.document.write(content);
    win.document.write('</body></html>');
    win.document.close();
    win.print();
};

async function generateInvoice(id) {
    const sale = await db.getById('sales', id);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    doc.setFontSize(22);
    doc.setTextColor(26, 127, 75);
    doc.text("FACTURE — PREFAK", 14, 25);
    
    doc.setTextColor(100);
    doc.setFontSize(10);
    doc.text(`N° Facture : F-${sale.id.toString().padStart(5, '0')}`, 14, 35);
    doc.text(`Date : ${fmtDate(sale.sale_date)}`, 14, 40);
    doc.text(`Client : ${sale.client_name}`, 14, 45);
    
    doc.autoTable({
        startY: 55,
        head: [['Désignation', 'Total']],
        body: [['Vente de Produits / Services', `${fmt(sale.total_amount)} MAD`]],
        headStyles: { fillColor: [26, 127, 75] },
        foot: [['TOTAL À PAYER', `${fmt(sale.total_amount)} MAD`]],
        footStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: 'bold' }
    });
    
    doc.save(`Facture_PREFAK_${sale.id}.pdf`);
}

// Attach more
window.exportMatExcel = exportMatExcel;
window.exportMatPDF = exportMatPDF;
window.exportHistoryExcel = exportHistoryExcel;
window.exportHistoryPDF = exportHistoryPDF;
window.showQR = showQR;
window.generateInvoice = generateInvoice;

async function exportClientsExcel() {
    const data = await db.getAll('clients');
    const ws = XLSX.utils.json_to_sheet(data.map(c => ({ 'Nom': c.name, 'Tél': c.phone, 'Email': c.email })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Clients");
    XLSX.writeFile(wb, "PREFAK_Clients.xlsx");
}
async function exportClientsPDF() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const data = await db.getAll('clients');
    doc.text("Liste des Clients — PREFAK", 14, 20);
    doc.autoTable({ startY: 25, head: [['Nom', 'Tél', 'Email']], body: data.map(c => [c.name, c.phone, c.email]) });
    doc.save("PREFAK_Clients.pdf");
}
async function exportSalesExcel() {
    const data = await db.getAll('sales');
    const ws = XLSX.utils.json_to_sheet(data.map(s => ({ 'Date': s.sale_date, 'Client': s.client_name, 'Montant': s.total_amount, 'Statut': s.status })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Ventes");
    XLSX.writeFile(wb, "PREFAK_Ventes.xlsx");
}
async function exportSalesPDF() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const data = await db.getAll('sales');
    doc.text("Journal des Ventes — PREFAK", 14, 20);
    doc.autoTable({ startY: 25, head: [['Date', 'Client', 'Montant', 'Statut']], body: data.map(s => [s.sale_date, s.client_name, `${s.total_amount} MAD`, s.status]) });
    doc.save("PREFAK_Ventes.pdf");
}
async function exportProdExcel() {
    const data = await db.getAll('production');
    const ws = XLSX.utils.json_to_sheet(data.map(p => ({ 'Projet': p.project_name, 'Date': p.created_at, 'Coût': p.total_cost })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Production");
    XLSX.writeFile(wb, "PREFAK_Production.xlsx");
}
async function exportProdPDF() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const data = await db.getAll('production');
    doc.text("Suivi de Production — PREFAK", 14, 20);
    doc.autoTable({ startY: 25, head: [['Projet', 'Date', 'Coût']], body: data.map(p => [p.project_name, p.created_at, `${p.total_cost} MAD`]) });
    doc.save("PREFAK_Production.pdf");
}
async function exportExpensesExcel() {
    const data = await db.getAll('expenses');
    const ws = XLSX.utils.json_to_sheet(data.map(e => ({ 'Date': e.expense_date, 'Catégorie': e.category, 'Montant': e.amount })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Dépenses");
    XLSX.writeFile(wb, "PREFAK_Dépenses.xlsx");
}
async function exportExpensesPDF() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const data = await db.getAll('expenses');
    doc.text("Journal des Dépenses — PREFAK", 14, 20);
    doc.autoTable({ startY: 25, head: [['Date', 'Catégorie', 'Montant']], body: data.map(e => [e.expense_date, e.category, `${e.amount} MAD`]) });
    doc.save("PREFAK_Dépenses.pdf");
}

window.exportClientsExcel = exportClientsExcel;
window.exportClientsPDF = exportClientsPDF;
window.exportSalesExcel = exportSalesExcel;
window.exportSalesPDF = exportSalesPDF;
window.exportProdExcel = exportProdExcel;
window.exportProdPDF = exportProdPDF;
window.exportExpensesExcel = exportExpensesExcel;
window.exportExpensesPDF = exportExpensesPDF;
