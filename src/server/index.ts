import { Hono } from 'hono';
import fs from 'node:fs';
import path from 'node:path';
import { AppDatabase } from './db.js';
import { WebSocketHub } from './ws-hub.js';
import { detectInstalledProviders } from './ai/provider.js';
import { CustomOpenAIApiAdapter } from './ai/custom-api-adapter.js';
import { TestOrchestrator } from './runner/orchestrator.js';
import { exportRunReports } from './reporting/exporter.js';
import { synthesizeRemediationAndScore } from './reporting/synthesizer.js';
import { BrowserController } from './browser/controller.js';
import { extractStructuredPrdContext } from './context/prd-generator.js';
import type { CreateProjectInput, PrdStepsOutline } from '../shared/types.js';

export interface AppServerOptions {
  db?: AppDatabase;
  dataDir?: string;
  wsHub?: WebSocketHub;
}

export function createAppServer(options: AppServerOptions = {}) {
  const dataDir = options.dataDir ?? path.resolve(process.cwd(), 'data');
  const db = options.db ?? new AppDatabase(path.join(dataDir, 'web-tester.sqlite'));
  const wsHub = options.wsHub ?? new WebSocketHub();
  const orchestrator = new TestOrchestrator(db, dataDir, {
    onBroadcast: (msg) => wsHub.broadcast(msg),
  });

  // Seed default demo project if database is empty
  if (db.listProjects().length === 0) {
    db.createProject({
      name: 'Demo E-Commerce Checkout (Built-in Target)',
      targetUrl: 'http://127.0.0.1:4500/demo-target',
      prdText:
        '1. Halaman Checkout harus memiliki input kode diskon (voucher) yang menerapkan potongan harga 20%.\n' +
        '2. Form pembayaran harus memvalidasi input nama & email sebelum submit.\n' +
        '3. Tombol "Bayar Sekarang" harus memproses pesanan tanpa error API 500.\n' +
        '4. Tampilan harus responsif di layar Mobile (390px) tanpa scroll horizontal.',
      aiProvider: 'agy',
      aiModel: 'default',
      browserMode: 'managed-headless',
      cdpUrl: 'http://127.0.0.1:9222',
      pillars: [
        'functional',
        'prd-compliance',
        'console-network',
        'performance',
        'ui-security',
      ],
    });
  }

  const app = new Hono();

  // 1. AI Providers status endpoint
  app.get('/api/providers', async (c) => {
    const providers = await detectInstalledProviders();
    return c.json({ providers });
  });

  app.post('/api/providers/test-custom', async (c) => {
    const body = (await c.req.json()) as {
      baseUrl?: string;
      apiKey?: string;
      model?: string;
    };
    if (!body.baseUrl?.trim()) {
      return c.json(
        { ok: false, message: 'Base URL Custom API wajib diisi.' },
        400
      );
    }
    const adapter = new CustomOpenAIApiAdapter({
      baseUrl: body.baseUrl,
      apiKey: body.apiKey,
      model: body.model || 'gpt-4o-mini',
      timeoutMs: 15_000,
    });
    const result = await adapter.testConnection();
    return c.json(result, result.ok ? 200 : 502);
  });

  // 2. Projects CRUD
  app.get('/api/projects', (c) => {
    const projects = db.listProjects().map((p) => {
      const sessionFile = path.join(dataDir, 'sessions', `${p.id}-storage.json`);
      return {
        ...p,
        hasSavedSession: fs.existsSync(sessionFile),
      };
    });
    return c.json({ projects });
  });

  app.post('/api/projects', async (c) => {
    const body = (await c.req.json()) as CreateProjectInput;
    if (!body.name || !body.targetUrl) {
      return c.json({ error: 'Name and targetUrl are required' }, 400);
    }
    const project = db.createProject({
      name: body.name,
      targetUrl: body.targetUrl,
      repoPath: body.repoPath || undefined,
      prdText: body.prdText || undefined,
      aiProvider: body.aiProvider || 'agy',
      aiModel: body.aiModel || 'default',
      ollamaBaseUrl: body.ollamaBaseUrl || undefined,
      customApiBaseUrl: body.customApiBaseUrl || undefined,
      customApiKey: body.customApiKey || undefined,
      browserMode: body.browserMode || 'managed-headless',
      cdpUrl: body.cdpUrl || 'http://127.0.0.1:9222',
      pillars:
        body.pillars?.length
          ? body.pillars
          : [
              'functional',
              'prd-compliance',
              'console-network',
              'performance',
              'ui-security',
            ],
      auth: body.auth,
    });
    return c.json({ project }, 201);
  });

  app.put('/api/projects/:id', async (c) => {
    const id = c.req.param('id');
    const body = (await c.req.json()) as Partial<CreateProjectInput>;
    const updated = db.updateProject(id, body);
    if (!updated) return c.json({ error: 'Project not found' }, 404);
    return c.json({ project: updated });
  });

  app.delete('/api/projects/:id', (c) => {
    const id = c.req.param('id');
    const result = db.deleteProject(id);
    if (!result.deleted) return c.json({ error: 'Project not found' }, 404);

    // Clean up project session & run artifact directories strictly inside dataDir
    const sessionFile = path.join(dataDir, 'sessions', `${id}-storage.json`);
    if (fs.existsSync(sessionFile)) {
      fs.rmSync(sessionFile, { force: true });
    }
    for (const runId of result.runIds) {
      const runDir = path.join(dataDir, 'runs', runId);
      if (fs.existsSync(runDir)) {
        fs.rmSync(runDir, { recursive: true, force: true });
      }
    }

    return c.json({ deleted: true, deletedRunsCount: result.runIds.length });
  });

  // 2a. Structured step-by-step test outline derived directly from the project's PRD
  app.get('/api/projects/:id/prd-steps', (c) => {
    const id = c.req.param('id');
    const project = db.getProject(id);
    if (!project) return c.json({ error: 'Project not found' }, 404);

    const initialPath = (() => {
      try {
        return new URL(project.targetUrl).pathname || '/';
      } catch {
        return '/';
      }
    })();

    if (!project.prdText?.trim()) {
      const emptyOutline: PrdStepsOutline = {
        projectId: project.id,
        hasPrd: false,
        overview:
          'Belum ada dokumen PRD yang diunggah untuk proyek ini. Unggah file .md atau tulis deskripsi fitur pada konfigurasi proyek untuk menghasilkan daftar langkah uji berbasis PRD.',
        routes: [initialPath],
        stepsList: [],
      };
      return c.json(emptyOutline);
    }

    const parsed = extractStructuredPrdContext(project.prdText);
    const stepsList = parsed.features.map((feat, idx) => {
      const targetRoute = feat.expectedRoutes[0] || initialPath;
      const steps: string[] = [
        `Buka halaman ${targetRoute}`,
        ...feat.acceptanceCriteria.map((ac) => `Verifikasi: ${ac}`),
      ];
      return {
        index: idx + 1,
        featureId: feat.id,
        featureName: feat.name,
        description: feat.description,
        targetRoute,
        steps,
        acceptanceCriteria: feat.acceptanceCriteria,
      };
    });

    const outline: PrdStepsOutline = {
      projectId: project.id,
      hasPrd: true,
      overview: parsed.overview,
      routes: parsed.routes,
      stepsList,
    };

    return c.json(outline);
  });

  // 2b. Upload Markdown (.md / .markdown / .txt) instruction file
  app.post('/api/prd/upload', async (c) => {
    const body = await c.req.parseBody();
    const uploadedFile = body['file'];
    const projectId = typeof body['projectId'] === 'string' ? body['projectId'] : undefined;
    const mode = typeof body['mode'] === 'string' ? body['mode'] : 'replace';

    if (!uploadedFile || typeof uploadedFile === 'string') {
      return c.json({ error: 'File instruksi (.md / .txt) wajib diunggah' }, 400);
    }

    const fileName = uploadedFile.name || 'instructions.md';
    if (!/\.(md|markdown|txt)$/i.test(fileName)) {
      return c.json(
        { error: 'Format file tidak didukung. Gunakan file .md, .markdown, atau .txt' },
        400
      );
    }

    const content = (await uploadedFile.text()).trim();
    if (!content) {
      return c.json({ error: 'File instruksi kosong' }, 400);
    }

    // Persist uploaded instruction file in data/instructions/
    const instructionsDir = path.join(dataDir, 'instructions');
    fs.mkdirSync(instructionsDir, { recursive: true });
    const safeName = `${Date.now()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const savedPath = path.join(instructionsDir, safeName);
    fs.writeFileSync(savedPath, content, 'utf8');

    let updatedProject = undefined;
    if (projectId) {
      const existing = db.getProject(projectId);
      if (existing) {
        const mergedPrd =
          mode === 'append' && existing.prdText
            ? `${existing.prdText}\n\n<!-- File: ${fileName} -->\n${content}`
            : content;
        updatedProject = db.updateProject(projectId, { prdText: mergedPrd }) ?? undefined;
      }
    }

    return c.json({
      fileName,
      content,
      byteLength: Buffer.byteLength(content, 'utf8'),
      savedPath,
      project: updatedProject,
    });
  });

  // 2c. Interactive Manual Login Session Recorder & Session Reset
  app.post('/api/projects/:id/record-login', async (c) => {
    const id = c.req.param('id');
    const project = db.getProject(id);
    if (!project) return c.json({ error: 'Project not found' }, 404);

    const storageStatePath = path.join(dataDir, 'sessions', `${project.id}-storage.json`);
    const loginUrl = project.auth?.loginUrl || project.targetUrl;

    const result = await BrowserController.recordInteractiveLoginSession(
      loginUrl,
      storageStatePath
    );

    return c.json({
      saved: result.saved,
      storageStatePath: result.storageStatePath,
      finalUrl: result.finalUrl,
    });
  });

  app.delete('/api/projects/:id/login-session', (c) => {
    const id = c.req.param('id');
    const storageStatePath = path.join(dataDir, 'sessions', `${id}-storage.json`);
    if (fs.existsSync(storageStatePath)) {
      fs.rmSync(storageStatePath, { force: true });
    }
    return c.json({ cleared: true });
  });

  // 3. Test Runs endpoints
  app.get('/api/runs', (c) => {
    const projectId = c.req.query('projectId');
    const runs = db.listRuns(projectId || undefined);
    return c.json({ runs });
  });

  app.get('/api/runs/:id', (c) => {
    const runId = c.req.param('id');
    const run = db.getRun(runId);
    if (!run) return c.json({ error: 'Run not found' }, 404);
    const findings = db.getFindingsByRun(runId);

    // Backfill rich ExecutionReport & proactive recommendations for previously completed runs
    if (run.status === 'completed' && !run.executionReport) {
      const synthesized = synthesizeRemediationAndScore({
        findings,
        performance: run.performance,
        targetUrl: run.targetUrl,
        testPlan: run.testPlan,
        stepsLog: run.stepsLog,
      });
      run.executionReport = synthesized.executionReport;
    }

    let generatedSpecCode = '';
    if (run.generatedSpecPaths?.[0] && fs.existsSync(run.generatedSpecPaths[0])) {
      generatedSpecCode = fs.readFileSync(run.generatedSpecPaths[0], 'utf8');
    }

    return c.json({ run, findings, generatedSpecCode });
  });

  app.post('/api/runs', async (c) => {
    const body = (await c.req.json()) as {
      projectId: string;
      maxSteps?: number;
      waitForCompletion?: boolean;
    };
    const project = db.getProject(body.projectId);
    if (!project) {
      return c.json({ error: 'Project not found' }, 404);
    }

    const runRecord = db.createRun({
      projectId: project.id,
      targetUrl: project.targetUrl,
      repoPath: project.repoPath,
      aiProvider: project.aiProvider,
      aiModel: project.aiModel,
      browserMode: project.browserMode,
      cdpUrl: project.cdpUrl,
      pillars: project.pillars,
    });

    if (body.waitForCompletion) {
      const result = await orchestrator.executeProjectRun(
        project,
        runRecord.id,
        body.maxSteps ?? 4
      );
      return c.json(result, 201);
    }

    // Background async run streaming via WebSocket
    orchestrator
      .executeProjectRun(project, runRecord.id, body.maxSteps ?? 4)
      .catch(() => {
        // Error already persisted and broadcast by orchestrator
      });

    return c.json({ run: runRecord }, 202);
  });

  app.post('/api/runs/:id/cancel', (c) => {
    const runId = c.req.param('id');
    orchestrator.cancelRun(runId);
    return c.json({ cancelled: true });
  });

  app.post('/api/runs/:id/clear-logs', (c) => {
    const runId = c.req.param('id');
    const cleared = db.clearRunLogsAndReports(runId);
    if (!cleared) return c.json({ error: 'Run not found' }, 404);

    // Delete stored screenshots, reports, and generated specs for this run
    const runDir = path.join(dataDir, 'runs', runId);
    for (const sub of ['screenshots', 'reports', 'specs']) {
      const subDir = path.join(runDir, sub);
      if (fs.existsSync(subDir)) {
        fs.rmSync(subDir, { recursive: true, force: true });
      }
    }

    return c.json({ cleared: true, run: cleared });
  });

  app.delete('/api/runs/:id', (c) => {
    const runId = c.req.param('id');
    const deleted = db.deleteRun(runId);
    if (!deleted) return c.json({ error: 'Run not found' }, 404);

    const runDir = path.join(dataDir, 'runs', runId);
    if (fs.existsSync(runDir)) {
      fs.rmSync(runDir, { recursive: true, force: true });
    }
    return c.json({ deleted: true });
  });

  app.delete('/api/runs', (c) => {
    const projectId = c.req.query('projectId');
    if (!projectId) {
      return c.json({ error: 'projectId query parameter is required' }, 400);
    }
    const deletedIds = db.deleteRunsByProject(projectId);
    for (const runId of deletedIds) {
      const runDir = path.join(dataDir, 'runs', runId);
      if (fs.existsSync(runDir)) {
        fs.rmSync(runDir, { recursive: true, force: true });
      }
    }
    return c.json({ deleted: true, deletedCount: deletedIds.length });
  });

  app.get('/api/runs/:id/export/:format', (c) => {
    const runId = c.req.param('id');
    const format = c.req.param('format');
    const run = db.getRun(runId);
    if (!run) return c.json({ error: 'Run not found' }, 404);
    const findings = db.getFindingsByRun(runId);

    const reportsDir = path.join(dataDir, 'runs', runId, 'reports');
    const paths = exportRunReports(run, findings, reportsDir, run.repoPath);

    if (format === 'md') {
      const content = fs.readFileSync(paths.markdownPath, 'utf8');
      return new Response(content, {
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename="report-${runId.slice(0, 8)}.md"`,
        },
      });
    }
    if (format === 'html') {
      const content = fs.readFileSync(paths.htmlPath, 'utf8');
      return new Response(content, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `attachment; filename="report-${runId.slice(0, 8)}.html"`,
        },
      });
    }
    const content = fs.readFileSync(paths.jsonPath, 'utf8');
    return new Response(content, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="report-${runId.slice(0, 8)}.json"`,
      },
    });
  });

  // 4. Built-in Demo Target Web App (contains realistic intentional bugs, PRD mismatch, overflow & 500 API error)
  app.get('/demo-target/api/pay', (c) => {
    return c.text(
      'SQLSTATE[23000]: Integrity constraint violation: payment_gateway_token is null at /app/controllers/CheckoutController.ts:88',
      500
    );
  });

  app.get('/demo-target', (c) => {
    return c.html(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Demo E-Commerce Checkout</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; background: #f8fafc; color: #0f172a; }
    .promo-banner { width: 1180px; background: #1e293b; color: #f8fafc; padding: 12px 20px; border-radius: 6px; margin-bottom: 20px; }
    .checkout-box { max-width: 540px; background: #ffffff; border: 1px solid #cbd5e1; padding: 24px; border-radius: 8px; }
    .row { margin-bottom: 14px; }
    input { width: 100%; padding: 10px; border: 1px solid #94a3b8; border-radius: 4px; box-sizing: border-box; }
    button { padding: 10px 18px; background: #0284c7; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: 600; }
    #payment-result { margin-top: 16px; padding: 12px; border-radius: 4px; background: #f1f5f9; }
  </style>
</head>
<body>
  <div class="promo-banner">
    Flash Sale Akhir Tahun: Gratis Ongkir Seluruh Indonesia untuk Pembelian Hari Ini
  </div>

  <div class="checkout-box">
    <h1>Demo E-Commerce Checkout</h1>
    <p>Total Tagihan: <strong>Rp 1.250.000</strong></p>
    <!-- Intentional Broken Image -->
    <img src="/demo-target/missing-product-thumb.png" width="80" height="80" />

    <!-- Note: Discount code input required by PRD is intentionally omitted so PRD Compliance catches it -->
    <form id="checkout-form" onsubmit="handleCheckout(event)">
      <div class="row">
        <label for="customer-name">Nama Lengkap</label>
        <input id="customer-name" name="customerName" type="text" placeholder="Masukkan nama lengkap" />
      </div>
      <div class="row">
        <!-- Intentionally missing label and placeholder for accessibility auditor -->
        <input id="customer-phone" name="customerPhone" type="text" />
      </div>
      <button id="pay-btn" type="submit">Bayar Sekarang</button>
    </form>

    <div id="payment-result">Menunggu konfirmasi pembayaran...</div>
  </div>

  <script>
    async function handleCheckout(e) {
      e.preventDefault();
      const name = document.getElementById('customer-name').value || 'Tamu';
      document.getElementById('payment-result').textContent = 'Memproses pembayaran untuk ' + name + '...';
      console.error('Uncaught TypeError: window.AnalyticsTracker.trackPurchase is not a function');
      await fetch('/demo-target/api/pay');
    }
  </script>
</body>
</html>`);
  });

  // 5. Serve built frontend static assets in production mode
  const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
  app.get('/*', (c) => {
    const reqPath = new URL(c.req.url).pathname;
    if (reqPath.startsWith('/api/')) {
      return c.json({ error: 'Not Found' }, 404);
    }

    if (fs.existsSync(clientDistDir)) {
      const candidate = path.join(
        clientDistDir,
        reqPath === '/' ? 'index.html' : reqPath
      );
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        const ext = path.extname(candidate).toLowerCase();
        const mime =
          ext === '.html'
            ? 'text/html; charset=utf-8'
            : ext === '.js'
              ? 'application/javascript; charset=utf-8'
              : ext === '.css'
                ? 'text/css; charset=utf-8'
                : ext === '.svg'
                  ? 'image/svg+xml'
                  : 'application/octet-stream';
        return new Response(fs.readFileSync(candidate), {
          headers: { 'Content-Type': mime },
        });
      }
      const indexHtml = path.join(clientDistDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        return new Response(fs.readFileSync(indexHtml), {
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
    }

    return c.text(
      'Web-App-Tester API Server is running. Run "npm run dev" or "npm run build" for the Web Dashboard.',
      200
    );
  });

  return { app, db, wsHub, orchestrator };
}
