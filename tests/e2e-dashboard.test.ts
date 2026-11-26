import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { serve } from '@hono/node-server';
import type { Server as HttpServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createAppServer } from '../src/server/index.js';
import { BrowserController } from '../src/server/browser/controller.js';

describe('End-to-End Dashboard UI & Autonomous Run Verification', () => {
  let httpServer: HttpServer;
  let serverUrl = '';
  let tempDataDir = '';
  let closeDb: (() => void) | undefined;

  beforeAll(async () => {
    tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wat-e2e-'));
    const { app, wsHub, db } = createAppServer({ dataDir: tempDataDir });
    closeDb = () => db.close();

    await new Promise<void>((resolve) => {
      const s = serve(
        {
          fetch: app.fetch,
          port: 0,
          hostname: '127.0.0.1',
        },
        (info) => {
          serverUrl = `http://127.0.0.1:${info.port}`;
          resolve();
        }
      );
      httpServer = s as unknown as HttpServer;
      wsHub.attach(httpServer);
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    closeDb?.();
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  });

  it('executes full autonomous run against /demo-target and verifies every Dashboard UI interaction, theme toggle, and mobile responsiveness', async () => {
    // 1. Trigger a synchronous autonomous test run against the live /demo-target endpoint
    const createProjRes = await fetch(`${serverUrl}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'E2E Demo Checkout Audit',
        targetUrl: `${serverUrl}/demo-target`,
        prdText: 'Checkout page must have discount code input and pay without 500 error.',
        aiProvider: 'ollama', // Uses fast deterministic fallback when local server is not running
        browserMode: 'managed-headless',
        pillars: [
          'functional',
          'prd-compliance',
          'console-network',
          'performance',
          'ui-security',
        ],
      }),
    });
    const { project } = (await createProjRes.json()) as { project: { id: string } };

    const runRes = await fetch(`${serverUrl}/api/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: project.id,
        maxSteps: 3,
        waitForCompletion: true,
      }),
    });
    expect(runRes.status).toBe(201);
    const runResult = (await runRes.json()) as {
      run: { id: string; healthScore: number };
      findings: Array<{ title: string; pillar: string }>;
    };
    expect(runResult.run.healthScore).toBeGreaterThan(0);
    expect(runResult.findings.length).toBeGreaterThanOrEqual(3);

    // 2. Open the Dashboard UI in Playwright and click through every control
    const controller = new BrowserController({ mode: 'managed-headless' });
    const page = await controller.launch();
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    const artifactDir =
      'C:/Users/spm/.gemini/antigravity/brain/9c18ac59-8175-4a1a-b22e-8bf775a1f532';

    try {
      await page.goto(serverUrl, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);

      // Select our newly tested project
      await page.selectOption('select[aria-label="Pilih Proyek Pengujian"]', project.id);
      await page.waitForTimeout(300);

      // Capture Live Browser & Agent Tab screenshot
      if (fs.existsSync(artifactDir)) {
        await page.screenshot({
          path: path.join(artifactDir, 'dashboard-live-runner.png'),
          fullPage: true,
        });
      }

      // Click Tab 2: Laporan Bug, Fitur & Kecepatan
      await page.getByRole('tab', { name: /2\. Laporan Bug/i }).click();
      await page.waitForTimeout(200);
      const bodyTextReport = await page.locator('body').innerText();
      expect(bodyTextReport).toContain('VeriScope');
      expect(bodyTextReport).toContain('Kecepatan & Core Web Vitals');
      expect(bodyTextReport).toContain('Laporan Hasil Pengujian PRD');
      expect(bodyTextReport).toContain('Rekomendasi Peningkatan');

      if (fs.existsSync(artifactDir)) {
        await page.screenshot({
          path: path.join(artifactDir, 'dashboard-report-5pillars.png'),
          fullPage: true,
        });
      }

      // Click filter buttons in ReportDashboard
      await page.getByRole('button', { name: /Console & Network/i }).click();
      await page.getByRole('button', { name: /UI \/ Mobile \/ Security/i }).click();
      await page.getByRole('button', { name: /^Semua\s*\(/i }).click();

      // Click Tab 3: Hal yang Harus Diperbaiki & .spec.ts
      await page.getByRole('tab', { name: /3\. Hal yang Harus Diperbaiki/i }).click();
      await page.waitForTimeout(200);
      const bodyTextRem = await page.locator('body').innerText();
      expect(bodyTextRem).toContain('Hal yang Harus Diperbaiki');
      expect(bodyTextRem).toContain('Generated Playwright Regression Script');

      if (fs.existsSync(artifactDir)) {
        await page.screenshot({
          path: path.join(artifactDir, 'dashboard-remediation-spec.png'),
          fullPage: true,
        });
      }

      // Click Tab 4: Daftar Langkah PRD & Test Plan
      await page.getByRole('tab', { name: /4\. Daftar Langkah PRD/i }).click();
      await page.waitForTimeout(200);
      expect(await page.locator('body').innerText()).toContain(
        'Daftar Langkah Pengujian Sesuai PRD'
      );

      // Test Theme Toggle button
      await page.getByRole('button', { name: /Ubah Tema/i }).click();
      const schemeAfterToggle = await page
        .locator('meta[name="color-scheme"]')
        .getAttribute('content');
      expect(['light', 'dark', 'light dark']).toContain(schemeAfterToggle);

      // Test + Proyek Baru native <dialog> modal open, .md file upload, and close
      await page.getByRole('button', { name: /\+ Proyek Baru/i }).click();
      expect(await page.locator('dialog[open]').count()).toBe(1);

      const sampleMdPath = path.join(tempDataDir, 'sample-instruksi.md');
      fs.writeFileSync(
        sampleMdPath,
        '# Instruksi Tes Upload\n### F-01: Cek Halaman Produk\nRoute: `/produk`\n- Cek tombol beli\n### F-02: Cek Keranjang\nRoute: `/keranjang`\n- Cek total harga',
        'utf8'
      );
      await page.locator('#proj-prd-file').setInputFiles(sampleMdPath);
      await page.waitForTimeout(200);
      const prdTextareaValue = await page.locator('#proj-prd').inputValue();
      expect(prdTextareaValue).toContain('# Instruksi Tes Upload');

      // Select Custom AI API provider and verify Base URL, Model & API Key inputs render
      await page.selectOption('#proj-provider', 'custom-api');
      expect(await page.locator('#proj-custom-api-url').isVisible()).toBe(true);
      expect(await page.locator('#proj-custom-api-key').isVisible()).toBe(true);
      expect(await page.locator('#proj-ai-model').isVisible()).toBe(true);

      await page.locator('dialog[open]').getByRole('button', { name: 'Batal' }).click();
      expect(await page.locator('dialog[open]').count()).toBe(0);

      // Test quick .md upload directly from the left project card & verify PRD steps update
      await page.locator('#quick-prd-upload').setInputFiles(sampleMdPath);
      await page.waitForTimeout(300);
      expect(await page.locator('body').innerText()).toContain('sample-instruksi.md');
      expect(await page.locator('body').innerText()).toContain('F-01: Cek Halaman Produk');

      // Test Hapus Log & Laporan via native ConfirmDialog
      await page.getByRole('button', { name: 'Hapus Log & Laporan' }).click();
      expect(await page.locator('dialog[open]').count()).toBe(1);
      await page
        .locator('dialog[open]')
        .getByRole('button', { name: 'Ya, Hapus Log & Laporan' })
        .click();
      await page.waitForTimeout(250);
      expect(await page.locator('body').innerText()).toContain('telah dibersihkan');

      // Test Hapus Semua Riwayat via native ConfirmDialog
      await page.getByRole('button', { name: 'Hapus Semua Riwayat' }).click();
      expect(await page.locator('dialog[open]').count()).toBe(1);
      await page
        .locator('dialog[open]')
        .getByRole('button', { name: 'Ya, Hapus Semua Riwayat' })
        .click();
      await page.waitForTimeout(250);
      expect(await page.locator('body').innerText()).toContain('Riwayat Sesi (0)');

      // Test Hapus Proyek via native ConfirmDialog
      await page.getByRole('button', { name: 'Hapus Proyek' }).click();
      expect(await page.locator('dialog[open]').count()).toBe(1);
      await page
        .locator('dialog[open]')
        .getByRole('button', { name: 'Ya, Hapus Proyek' })
        .click();
      await page.waitForTimeout(250);
      expect(await page.locator('body').innerText()).toContain('telah dihapus');

      // Test Mobile Breakpoint (390x844) for zero horizontal overflow
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(100);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 4
      );
      expect(hasOverflow).toBe(false);

      expect(consoleErrors).toEqual([]);
    } finally {
      await controller.close();
    }
  });
});
