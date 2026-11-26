import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  scanTargetCodebaseReadOnly,
  assertSafeOutputWrite,
} from '../src/server/context/code-scanner.js';
import {
  generateStandardizedPRDAndPlan,
  resolvePrdInstructionInput,
  extractStructuredPrdContext,
} from '../src/server/context/prd-generator.js';
import type { AIProvider } from '../src/server/ai/provider.js';

describe('Read-Only Target Codebase Scanner & PRD Generator', () => {
  let tempTargetRepo: string;

  beforeEach(() => {
    tempTargetRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'wat-target-repo-'));
    fs.mkdirSync(path.join(tempTargetRepo, 'src', 'pages'), { recursive: true });
    fs.mkdirSync(path.join(tempTargetRepo, 'src', 'app', 'dashboard'), { recursive: true });

    fs.writeFileSync(
      path.join(tempTargetRepo, 'package.json'),
      JSON.stringify({
        name: 'sample-crm',
        dependencies: { react: '^19.0.0', next: '^15.0.0' },
      })
    );

    fs.writeFileSync(
      path.join(tempTargetRepo, 'src', 'pages', 'login.tsx'),
      `export default function Login() {
        return (
          <form action="/api/auth">
            <input name="email" type="email" />
            <input name="password" type="password" />
            <button type="submit">Sign In</button>
          </form>
        );
      }`
    );

    fs.writeFileSync(
      path.join(tempTargetRepo, 'src', 'app', 'dashboard', 'page.tsx'),
      `export default function DashboardPage() {
        return <div><h1>Sales Overview</h1><a href="/reports">Reports</a></div>;
      }`
    );
  });

  afterEach(() => {
    fs.rmSync(tempTargetRepo, { recursive: true, force: true });
  });

  it('enforces 100% read-only protection and blocks any write path inside the target repo', () => {
    expect(() =>
      assertSafeOutputWrite(
        path.join(tempTargetRepo, 'reports', 'bug-report.md'),
        tempTargetRepo
      )
    ).toThrow(/READ-ONLY GUARD/);

    // Writing to web-app-tester's own data directory must be allowed
    expect(() =>
      assertSafeOutputWrite(
        path.resolve(process.cwd(), 'data', 'runs', 'run-1', 'report.md'),
        tempTargetRepo
      )
    ).not.toThrow();
  });

  it('scans routes, components, and forms without modifying anything in target directory', () => {
    const beforeFiles = fs.readdirSync(tempTargetRepo, { recursive: true });
    const summary = scanTargetCodebaseReadOnly(tempTargetRepo);
    const afterFiles = fs.readdirSync(tempTargetRepo, { recursive: true });

    expect(afterFiles).toEqual(beforeFiles);
    expect(summary.projectName).toBe('sample-crm');
    expect(summary.detectedRoutes).toContain('/login');
    expect(summary.detectedRoutes).toContain('/dashboard');
    expect(summary.sourceFiles.some((f) => f.relativePath.endsWith('login.tsx'))).toBe(true);
  });

  it('generates Standardized PRD and 5-pillar Test Plan using AI provider', async () => {
    const summary = scanTargetCodebaseReadOnly(tempTargetRepo);

    const mockAI: AIProvider = {
      id: 'agy',
      name: 'Mock Agy',
      isAvailable: async () => true,
      generateText: async () => '',
      generateStructured: async <T>() =>
        ({
          prd: {
            projectOverview: 'Sample CRM with Login and Sales Dashboard',
            targetUrl: 'http://localhost:3000',
            detectedRoutes: ['/login', '/dashboard'],
            generatedAt: new Date().toISOString(),
            features: [
              {
                id: 'feat-auth',
                name: 'User Authentication',
                description: 'Users log in with email and password',
                expectedRoutes: ['/login'],
                acceptanceCriteria: ['Valid login redirects to /dashboard'],
              },
            ],
          },
          testCases: [
            {
              id: 'tc-1',
              pillar: 'functional',
              title: 'Verify Login Form Submission',
              featureId: 'feat-auth',
              targetRoute: '/login',
              objective: 'Test email and password login fields',
              steps: ['Open /login', 'Fill email and password', 'Click Sign In'],
              expectedOutcome: 'Form submits without error',
            },
          ],
        }) as unknown as T,
    };

    const plan = await generateStandardizedPRDAndPlan({
      targetUrl: 'http://localhost:3000',
      codebaseSummary: summary,
      prdText: 'CRM must have login and export report button on dashboard.',
      pillars: ['functional', 'prd-compliance', 'performance'],
      aiProvider: mockAI,
    });

    expect(plan.prd.projectOverview).toContain('Sample CRM');
    expect(plan.prd.features).toHaveLength(1);
    expect(plan.testCases.length).toBeGreaterThanOrEqual(1);
    expect(plan.testCases[0].targetRoute).toBe('/login');
  });

  it('loads test instructions from a .md file via resolvePrdInstructionInput', () => {
    const mdFilePath = path.join(tempTargetRepo, 'instruksi-pengujian.md');
    fs.writeFileSync(
      mdFilePath,
      '# Instruksi Pengujian Checkout\n1. Pastikan form voucher diskon tampil.\n2. Cek tombol bayar.',
      'utf8'
    );

    const loadedFromFileArg = resolvePrdInstructionInput(undefined, mdFilePath);
    expect(loadedFromFileArg).toContain('# Instruksi Pengujian Checkout');
    expect(loadedFromFileArg).toContain('form voucher diskon');

    // Also auto-detects when the first argument itself is a path to an existing .md file
    const loadedAuto = resolvePrdInstructionInput(mdFilePath);
    expect(loadedAuto).toContain('Instruksi Pengujian Checkout');
  });

  it('extracts features, routes, and test cases from a large Markdown PRD even if AI falls back', async () => {
    const sampleLargePrd = `# Product Requirements Document (PRD) — Aplikasi Iuran Warga
### F-01: Tampilkan Halaman Login & Toggle Visibilitas Kata Sandi
Route: \`/login\`
- Form login menerima email dan password.
- Tombol toggle password mengubah input type.

### F-05: Muat Halaman Matriks Penagihan
Route: \`GET /penagihan\`
- Menampilkan daftar warga dan status iuran mingguan.

### F-10: Manajemen Data Warga
Route: \`/warga\`
- Menampilkan daftar warga, filter status, dan tombol tambah warga.

### F-20: Dashboard Laporan & Ekspor CSV
Route: \`GET /laporan\`
- Menampilkan rekapitulasi kas dan tombol ekspor CSV.
`;

    const parsed = extractStructuredPrdContext(sampleLargePrd);
    expect(parsed.routes).toContain('/login');
    expect(parsed.routes).toContain('/penagihan');
    expect(parsed.routes).toContain('/warga');
    expect(parsed.routes).toContain('/laporan');
    expect(parsed.features.length).toBeGreaterThanOrEqual(4);

    const failingAI: AIProvider = {
      id: 'agy',
      name: 'Failing AI',
      isAvailable: async () => false,
      generateText: async () => {
        throw new Error('CLI failed');
      },
      generateStructured: async () => {
        throw new Error('CLI failed');
      },
    };

    const plan = await generateStandardizedPRDAndPlan({
      targetUrl: 'http://iuran-warga.test',
      prdText: sampleLargePrd,
      pillars: ['functional', 'prd-compliance', 'performance'],
      aiProvider: failingAI,
    });

    expect(plan.prd.detectedRoutes).toContain('/penagihan');
    expect(plan.prd.detectedRoutes).toContain('/warga');
    expect(plan.prd.features.some((f) => f.name.includes('F-05'))).toBe(true);
    expect(plan.testCases.some((tc) => tc.targetRoute === '/penagihan')).toBe(true);
    expect(plan.testCases.some((tc) => tc.targetRoute === '/warga')).toBe(true);
  });
});
