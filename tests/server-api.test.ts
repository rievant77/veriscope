import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createAppServer } from '../src/server/index.js';
import { AppDatabase } from '../src/server/db.js';

describe('Hono HTTP Server & REST API', () => {
  let db: AppDatabase;
  let tempDataDir: string;

  beforeEach(() => {
    db = new AppDatabase(':memory:');
    tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wat-api-data-'));
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  });

  it('lists detected AI providers with Antigravity (agy) as default', async () => {
    const { app } = createAppServer({ db, dataDir: tempDataDir });
    const res = await app.request('/api/providers');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { providers: Array<{ id: string; isDefault?: boolean }> };
    expect(Array.isArray(body.providers)).toBe(true);
    const agy = body.providers.find((p) => p.id === 'agy');
    expect(agy?.isDefault).toBe(true);
  });

  it('creates, lists, and updates projects via /api/projects', async () => {
    const { app } = createAppServer({ db, dataDir: tempDataDir });

    const createRes = await app.request('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Inventory System',
        targetUrl: 'http://127.0.0.1:4500/demo-target',
        aiProvider: 'agy',
        browserMode: 'managed-headless',
        pillars: ['functional', 'prd-compliance', 'performance'],
      }),
    });

    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { project: { id: string; name: string } };
    expect(created.project.name).toBe('Inventory System');

    const listRes = await app.request('/api/projects');
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as { projects: Array<{ id: string }> };
    expect(listed.projects.length).toBeGreaterThanOrEqual(1);
  });

  it('serves a built-in /demo-target application page for offline self-testing', async () => {
    const { app } = createAppServer({ db, dataDir: tempDataDir });
    const res = await app.request('/demo-target');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Demo E-Commerce Checkout');
  });

  it('accepts uploaded .md instruction files via POST /api/prd/upload and updates project instructions', async () => {
    const { app } = createAppServer({ db, dataDir: tempDataDir });
    const projectsRes = await app.request('/api/projects');
    const { projects } = (await projectsRes.json()) as { projects: Array<{ id: string }> };
    const projectId = projects[0].id;

    const formData = new FormData();
    const mdBlob = new Blob(
      ['# Spesifikasi Fitur Login\n- Harus ada tombol Lupa Password\n- Validasi email wajib aktif'],
      { type: 'text/markdown' }
    );
    formData.append('file', mdBlob, 'instruksi-login.md');
    formData.append('projectId', projectId);

    const uploadRes = await app.request('/api/prd/upload', {
      method: 'POST',
      body: formData,
    });

    expect(uploadRes.status).toBe(200);
    const uploaded = (await uploadRes.json()) as {
      fileName: string;
      content: string;
      project?: { prdText?: string };
    };
    expect(uploaded.fileName).toBe('instruksi-login.md');
    expect(uploaded.content).toContain('Harus ada tombol Lupa Password');
    expect(uploaded.project?.prdText).toContain('Harus ada tombol Lupa Password');
  });

  it('returns PRD step-by-step list via GET /api/projects/:id/prd-steps and supports deleting runs, clearing logs/reports, and deleting projects', async () => {
    const { app } = createAppServer({ db, dataDir: tempDataDir });

    const createRes = await app.request('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'PRD Steps Project',
        targetUrl: 'http://127.0.0.1:4500/demo-target',
        prdText:
          '# PRD App\n### F-01: Login Pengguna\nRoute: `/login`\n- Isi email dan password\n- Klik tombol Masuk\n### F-02: Halaman Laporan\nRoute: `/laporan`\n- Cek grafik pemasukan',
        aiProvider: 'agy',
        browserMode: 'managed-headless',
        pillars: ['functional', 'prd-compliance'],
      }),
    });
    const { project } = (await createRes.json()) as { project: { id: string } };

    // 1. Get PRD Steps list directly from project PRD
    const stepsRes = await app.request(`/api/projects/${project.id}/prd-steps`);
    expect(stepsRes.status).toBe(200);
    const stepsData = (await stepsRes.json()) as {
      routes: string[];
      stepsList: Array<{ featureName: string; targetRoute: string; steps: string[] }>;
    };
    expect(stepsData.routes).toContain('/login');
    expect(stepsData.routes).toContain('/laporan');
    expect(stepsData.stepsList.length).toBeGreaterThanOrEqual(2);
    expect(stepsData.stepsList[0].featureName).toContain('F-01');

    // Create a run and clear its logs/reports, then delete it
    const run = db.createRun({
      projectId: project.id,
      targetUrl: 'http://127.0.0.1:4500/demo-target',
      aiProvider: 'agy',
      browserMode: 'managed-headless',
      pillars: ['functional'],
    });

    const clearRes = await app.request(`/api/runs/${run.id}/clear-logs`, {
      method: 'POST',
    });
    expect(clearRes.status).toBe(200);

    const delRunRes = await app.request(`/api/runs/${run.id}`, {
      method: 'DELETE',
    });
    expect(delRunRes.status).toBe(200);

    // Delete project
    const delProjRes = await app.request(`/api/projects/${project.id}`, {
      method: 'DELETE',
    });
    expect(delProjRes.status).toBe(200);
    expect(db.getProject(project.id)).toBeNull();
  });
});
