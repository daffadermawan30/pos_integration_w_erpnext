# POS Retail + AI Demand Forecasting (Terintegrasi ERPNext)

Aplikasi Point of Sale (POS) berbasis **React + Vite + TanStack (Router, Query, Table) + Dexie.js** dan **Python FastAPI + PostgreSQL** yang terhubung langsung dengan **ERPNext Mini ERP** melalui Frappe REST API.

## Pembagian Role (2 Role di Aplikasi POS)
- **`Sales Officer` (Kasir):** Layar Kasir POS (scan barcode, keranjang, diskon terbatas, bayar, cetak struk, antrean offline IndexedDB) & riwayat transaksi shift sendiri.
- **`Sys Admin` (Kepala Toko / Admin):** Semua fitur kasir + **Dashboard AI Demand Forecasting & Auto-Restock** (1-klik kirim **Draft `Material Request`** ke ERPNext) + pengaturan integrasi ERPNext & manajemen akun.
- **`Procurement`, `Warehouse`, `Finance`:** Tetap bekerja 100% di **ERPNext** dan terhubung otomatis melalui `Sales Invoice (is_pos=1, update_stock=1)` dan `Material Request (Draft)`.

### Akun Demo Bawaan
- **Sales Officer (Kasir):** `sales@pos.local` / `sales123`
- **Sys Admin (Kepala Toko):** `admin@pos.local` / `admin123`

---

## Menjalankan Secara Lokal (Development)

### 1. Backend (FastAPI — default SQLite & Mock Mode)
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8001
```
Uji koneksi ERPNext (Mock atau Live sesuai `.env`):
```powershell
cd backend
.\.venv\Scripts\python.exe -m scripts.test_erpnext
```

### 2. Frontend (React + Vite + TanStack)
```powershell
cd frontend
npm run dev
```
Buka `http://localhost:5173`.

---

## Menghubungkan ke ERPNext di Azure VM Teman (Live Mode)
1. Salin `.env.example` menjadi `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Ubah konfigurasi berikut di `.env`:
   - `ERPNEXT_MODE=live`
   - `ERPNEXT_URL=https://erp-teman-anda.example.com` (atau `http://<IP-AZURE-TEMAN>:8000`)
   - `ERPNEXT_API_KEY=...` dan `ERPNEXT_API_SECRET=...`
   - `ERPNEXT_COMPANY`, `ERPNEXT_WAREHOUSE`, `ERPNEXT_PRICE_LIST`, `ERPNEXT_DEFAULT_CUSTOMER`
3. Jalankan `python -m scripts.test_erpnext` untuk memastikan koneksi dan izin baca katalog berhasil.

---

## Deploy ke Azure VM (GitHub Student)
Di Azure VM Ubuntu Anda (dengan Docker & Docker Compose terpasang):
```bash
git clone <url-repo-github-anda>
cd pos_erp
cp .env.example .env
# Edit .env dengan URL & API Key ERPNext teman + JWT_SECRET_KEY yang aman
docker compose up -d --build
```
Aplikasi langsung dapat diakses di port `80` (Nginx otomatis mem-proxy `/api` ke FastAPI backend).
