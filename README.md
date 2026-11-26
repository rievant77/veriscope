# Web-App-Tester (Offline AI Autonomous Web Testing Platform)

Aplikasi pengujian web otonom bergaya **TestSprite** yang berjalan **100% lokal/offline** di mesin Anda, menggabungkan **Local Web Dashboard** dan **CLI Runner**.

## Fitur Utama

1. **Autentikasi Mengikuti AI CLI yang Terinstal (Antigravity `agy` Default)**:
   - Otomatis mendeteksi dan menggunakan sesi login `agy` (`C:\Users\spm\AppData\Local\agy\bin\agy.exe`) tanpa memerlukan konfigurasi API key terpisah.
   - Mendukung adapter modular untuk `claude`, `gemini`, `codex`, serta Local LLM (`Ollama` dan `LM Studio`).
2. **Playwright Dual-Mode Browser Control & Remote Attach**:
   - **Managed Headless**: Berjalan di latar belakang sambil men-stream live preview browser ke Dashboard via WebSocket.
   - **Managed Visible (`headed`)**: Membuka jendela browser Chrome/Edge secara langsung agar Anda dapat melihat AI mengklik dan mengisi form.
   - **CDP Remote Attach (`connectOverCDP`)**: Me-remote browser Chrome/Edge Anda yang sedang terbuka (`chrome.exe --remote-debugging-port=9222`) sehingga langsung menggunakan sesi/cookie login Anda.
3. **100% Read-Only terhadap Source Code Proyek Target**:
   - Memindai route, komponen, dan form pada folder repo lokal secara read-only untuk menyusun **Standardized PRD**, **Test Plan**, dan **Root Cause Analysis** tanpa pernah memodifikasi file proyek target.
4. **5 Pilar Pengujian Otonom**:
   - **Functional & User Flows**: Uji klik, pengisian form, navigasi, dan interaksi halaman (`Observe -> Think -> Act -> Verify`).
   - **Ketidaksesuaian Fitur (PRD Compliance)**: Membandingkan perilaku aplikasi aktual terhadap spesifikasi PRD & source code.
   - **Bug Console & Network 4xx/5xx**: Menangkap uncaught JS exception, `console.error`, dan kegagalan endpoint API.
   - **Kecepatan & Core Web Vitals**: Mengukur `TTFB`, `FCP`, `LCP`, `CLS`, `DOM Complete`, beban jaringan, dan request lambat.
   - **UI Responsif (Desktop & Mobile), Accessibility & Security Hygiene**: Mendeteksi horizontal overflow pada viewport mobile (`390x844`), broken images, form tanpa label, security header yang hilang, serta kebocoran stack trace / `SQLSTATE`.
5. **Generator Skrip Regresi Playwright (`.spec.ts`) & Laporan Multi-Format**:
   - Menghasilkan file `.spec.ts` yang dapat diputar ulang kapan saja tanpa biaya token AI.
   - Menyusun **"Hal yang Harus Diperbaiki" (Prioritized Remediation Roadmap)** lengkap dengan tombol **Salin AI Fix Prompt** serta fitur export ke **Markdown (`.md`)**, **HTML (`.html`)**, dan **JSON (`.json`)**.

## Cara Menjalankan

### 1. Menjalankan Local Web Dashboard
```powershell
npm run dev
# Atau menjalankan server produksi setelah npm run build:
npx tsx bin/web-tester.ts ui --port 4500
```
- **Dashboard UI** (mode dev): `http://localhost:5173` (atau `http://127.0.0.1:4500` setelah `npm run build`)
- **Built-in Demo Target App**: `http://127.0.0.1:4500/demo-target`

### 2. Memeriksa Status AI CLI yang Terinstal
```powershell
npx tsx bin/web-tester.ts providers
```

### 3. Menjalankan Pengujian Otonom Langsung dari CLI
```powershell
npx tsx bin/web-tester.ts run --url http://127.0.0.1:4500/demo-target --provider agy --mode managed-headless
```
