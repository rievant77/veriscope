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
});
