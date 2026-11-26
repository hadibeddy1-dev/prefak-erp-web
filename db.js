/* =============================================
   PREFAK db.js — IndexedDB Data Manager
   ============================================= */

const DB_NAME = 'PREFAK_DB';
const DB_VERSION = 1;

const dbRequest = indexedDB.open(DB_NAME, DB_VERSION);

dbRequest.onupgradeneeded = (e) => {
    const db = e.target.result;
    
    // Materials
    if (!db.objectStoreNames.contains('materials')) {
        db.createObjectStore('materials', { keyPath: 'id', autoIncrement: true });
    }
    // History
    if (!db.objectStoreNames.contains('history')) {
        db.createObjectStore('history', { keyPath: 'id', autoIncrement: true });
    }
    // Production
    if (!db.objectStoreNames.contains('production')) {
        db.createObjectStore('production', { keyPath: 'id', autoIncrement: true });
    }
    // Clients
    if (!db.objectStoreNames.contains('clients')) {
        db.createObjectStore('clients', { keyPath: 'id', autoIncrement: true });
    }
    // Sales
    if (!db.objectStoreNames.contains('sales')) {
        db.createObjectStore('sales', { keyPath: 'id', autoIncrement: true });
    }
    // Expenses
    if (!db.objectStoreNames.contains('expenses')) {
        db.createObjectStore('expenses', { keyPath: 'id', autoIncrement: true });
    }
};

const getDB = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
});

// Generic CRUD
async function getAll(storeName) {
    const db = await getDB();
    return new Promise((resolve) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        store.getAll().onsuccess = (e) => resolve(e.target.result);
    });
}

async function getById(storeName, id) {
    const db = await getDB();
    return new Promise((resolve) => {
        const tx = db.transaction(storeName, 'readonly');
        tx.objectStore(storeName).get(id).onsuccess = (e) => resolve(e.target.result);
    });
}

async function save(storeName, data) {
    const db = await getDB();
    return new Promise((resolve) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = data.id ? store.put(data) : store.add(data);
        req.onsuccess = (e) => resolve(e.target.result);
    });
}

async function remove(storeName, id) {
    const db = await getDB();
    return new Promise((resolve) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(id).onsuccess = () => resolve(true);
    });
}

// Export for window
window.db = {
    getAll,
    getById,
    save,
    remove
};
