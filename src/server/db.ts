import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Project,
  CreateProjectInput,
  TestRun,
  CreateRunInput,
  CompleteRunInput,
  Finding,
  CreateFindingInput,
} from '../shared/types.js';

export class AppDatabase {
  private db: DatabaseSync;

  constructor(dbPath = path.resolve(process.cwd(), 'data', 'web-tester.sqlite')) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        target_url TEXT NOT NULL,
        repo_path TEXT,
        prd_text TEXT,
        ai_provider TEXT NOT NULL,
        ai_model TEXT,
        ollama_base_url TEXT,
        custom_api_base_url TEXT,
        custom_api_key TEXT,
        browser_mode TEXT NOT NULL,
        cdp_url TEXT,
        pillars_json TEXT NOT NULL,
        auth_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS test_runs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        target_url TEXT NOT NULL,
        repo_path TEXT,
        ai_provider TEXT NOT NULL,
        ai_model TEXT,
        browser_mode TEXT NOT NULL,
        cdp_url TEXT,
        pillars_json TEXT NOT NULL,
        status TEXT NOT NULL,
        health_score INTEGER,
        summary TEXT,
        test_plan_json TEXT,
        performance_json TEXT,
        remediations_json TEXT,
        execution_report_json TEXT,
        steps_log_json TEXT,
        generated_specs_json TEXT,
        created_at TEXT NOT NULL,
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS findings (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        pillar TEXT NOT NULL,
        severity TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        expected_behavior TEXT NOT NULL,
        actual_behavior TEXT NOT NULL,
        url TEXT NOT NULL,
        steps_json TEXT NOT NULL,
        evidence_json TEXT NOT NULL,
        suspected_source_file TEXT,
        remediation TEXT NOT NULL,
        ai_fix_prompt TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    // Safe migration for existing SQLite databases created before custom-api support
    const cols = this.db
      .prepare('PRAGMA table_info(projects)')
      .all() as Array<{ name: string }>;
    const colNames = new Set(cols.map((c) => c.name));
    if (!colNames.has('custom_api_base_url')) {
      this.db.exec('ALTER TABLE projects ADD COLUMN custom_api_base_url TEXT');
    }
    if (!colNames.has('custom_api_key')) {
      this.db.exec('ALTER TABLE projects ADD COLUMN custom_api_key TEXT');
    }

    const runCols = this.db
      .prepare('PRAGMA table_info(test_runs)')
      .all() as Array<{ name: string }>;
    const runColNames = new Set(runCols.map((c) => c.name));
    if (!runColNames.has('execution_report_json')) {
      this.db.exec('ALTER TABLE test_runs ADD COLUMN execution_report_json TEXT');
    }
  }

  createProject(input: CreateProjectInput): Project {
    const id = randomUUID();
    const now = new Date().toISOString();
    const project: Project = {
      id,
      name: input.name,
      targetUrl: input.targetUrl,
      repoPath: input.repoPath,
      prdText: input.prdText,
      aiProvider: input.aiProvider,
      aiModel: input.aiModel,
      ollamaBaseUrl: input.ollamaBaseUrl,
      customApiBaseUrl: input.customApiBaseUrl,
      customApiKey: input.customApiKey,
      browserMode: input.browserMode,
      cdpUrl: input.cdpUrl,
      pillars: input.pillars,
      auth: input.auth,
      createdAt: now,
      updatedAt: now,
    };

    const stmt = this.db.prepare(`
      INSERT INTO projects (
        id, name, target_url, repo_path, prd_text,
        ai_provider, ai_model, ollama_base_url, custom_api_base_url, custom_api_key,
        browser_mode, cdp_url, pillars_json, auth_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      project.id,
      project.name,
      project.targetUrl,
      project.repoPath ?? null,
      project.prdText ?? null,
      project.aiProvider,
      project.aiModel ?? null,
      project.ollamaBaseUrl ?? null,
      project.customApiBaseUrl ?? null,
      project.customApiKey ?? null,
      project.browserMode,
      project.cdpUrl ?? null,
      JSON.stringify(project.pillars),
      project.auth ? JSON.stringify(project.auth) : null,
      project.createdAt,
      project.updatedAt
    );

    return project;
  }

  updateProject(id: string, input: Partial<CreateProjectInput>): Project | null {
    const existing = this.getProject(id);
    if (!existing) return null;

    const updated: Project = {
      ...existing,
      ...input,
      updatedAt: new Date().toISOString(),
    };

    const stmt = this.db.prepare(`
      UPDATE projects SET
        name = ?, target_url = ?, repo_path = ?, prd_text = ?,
        ai_provider = ?, ai_model = ?, ollama_base_url = ?,
        custom_api_base_url = ?, custom_api_key = ?,
        browser_mode = ?, cdp_url = ?, pillars_json = ?, auth_json = ?,
        updated_at = ?
      WHERE id = ?
    `);

    stmt.run(
      updated.name,
      updated.targetUrl,
      updated.repoPath ?? null,
      updated.prdText ?? null,
      updated.aiProvider,
      updated.aiModel ?? null,
      updated.ollamaBaseUrl ?? null,
      updated.customApiBaseUrl ?? null,
      updated.customApiKey ?? null,
      updated.browserMode,
      updated.cdpUrl ?? null,
      JSON.stringify(updated.pillars),
      updated.auth ? JSON.stringify(updated.auth) : null,
      updated.updatedAt,
      id
    );

    return updated;
  }

  getProject(id: string): Project | null {
    const stmt = this.db.prepare('SELECT * FROM projects WHERE id = ?');
    const row = stmt.get(id) as Record<string, unknown> | undefined;
    return row ? this.mapProjectRow(row) : null;
  }

  listProjects(): Project[] {
    const stmt = this.db.prepare('SELECT * FROM projects ORDER BY updated_at DESC');
    const rows = stmt.all() as Record<string, unknown>[];
    return rows.map((r) => this.mapProjectRow(r));
  }

  deleteProject(id: string): { deleted: boolean; runIds: string[] } {
    const existing = this.getProject(id);
    if (!existing) return { deleted: false, runIds: [] };

    const runIds = this.deleteRunsByProject(id);
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    return { deleted: true, runIds };
  }

  createRun(input: CreateRunInput): TestRun {
    const id = randomUUID();
    const now = new Date().toISOString();
    const run: TestRun = {
      id,
      projectId: input.projectId,
      targetUrl: input.targetUrl,
      repoPath: input.repoPath,
      aiProvider: input.aiProvider,
      aiModel: input.aiModel,
      browserMode: input.browserMode,
      cdpUrl: input.cdpUrl,
      pillars: input.pillars,
      status: 'running',
      createdAt: now,
    };

    const stmt = this.db.prepare(`
      INSERT INTO test_runs (
        id, project_id, target_url, repo_path, ai_provider, ai_model,
        browser_mode, cdp_url, pillars_json, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      run.id,
      run.projectId,
      run.targetUrl,
      run.repoPath ?? null,
      run.aiProvider,
      run.aiModel ?? null,
      run.browserMode,
      run.cdpUrl ?? null,
      JSON.stringify(run.pillars),
      run.status,
      run.createdAt
    );

    return run;
  }

  updateRunPlan(runId: string, testPlan: TestRun['testPlan']): void {
    const stmt = this.db.prepare('UPDATE test_runs SET test_plan_json = ? WHERE id = ?');
    stmt.run(testPlan ? JSON.stringify(testPlan) : null, runId);
  }

  completeRun(runId: string, input: CompleteRunInput): TestRun | null {
    const now = new Date().toISOString();
    const existing = this.getRun(runId);
    if (!existing) return null;

    const stmt = this.db.prepare(`
      UPDATE test_runs SET
        status = ?,
        health_score = ?,
        summary = ?,
        test_plan_json = COALESCE(?, test_plan_json),
        performance_json = ?,
        remediations_json = ?,
        execution_report_json = ?,
        steps_log_json = ?,
        generated_specs_json = ?,
        completed_at = ?
      WHERE id = ?
    `);

    stmt.run(
      input.status,
      input.healthScore ?? null,
      input.summary ?? null,
      input.testPlan ? JSON.stringify(input.testPlan) : null,
      input.performance ? JSON.stringify(input.performance) : null,
      input.remediations ? JSON.stringify(input.remediations) : null,
      input.executionReport ? JSON.stringify(input.executionReport) : null,
      input.stepsLog ? JSON.stringify(input.stepsLog) : null,
      input.generatedSpecPaths ? JSON.stringify(input.generatedSpecPaths) : null,
      now,
      runId
    );

    return this.getRun(runId);
  }

  getRun(runId: string): TestRun | null {
    const stmt = this.db.prepare('SELECT * FROM test_runs WHERE id = ?');
    const row = stmt.get(runId) as Record<string, unknown> | undefined;
    return row ? this.mapRunRow(row) : null;
  }

  listRuns(projectId?: string): TestRun[] {
    if (projectId) {
      const stmt = this.db.prepare('SELECT * FROM test_runs WHERE project_id = ? ORDER BY created_at DESC');
      return (stmt.all(projectId) as Record<string, unknown>[]).map((r) => this.mapRunRow(r));
    }
    const stmt = this.db.prepare('SELECT * FROM test_runs ORDER BY created_at DESC');
    return (stmt.all() as Record<string, unknown>[]).map((r) => this.mapRunRow(r));
  }

  deleteRun(runId: string): boolean {
    const existing = this.getRun(runId);
    if (!existing) return false;
    this.db.prepare('DELETE FROM findings WHERE run_id = ?').run(runId);
    this.db.prepare('DELETE FROM test_runs WHERE id = ?').run(runId);
    return true;
  }

  deleteRunsByProject(projectId: string): string[] {
    const runs = this.listRuns(projectId);
    const runIds = runs.map((r) => r.id);
    for (const rid of runIds) {
      this.db.prepare('DELETE FROM findings WHERE run_id = ?').run(rid);
    }
    this.db.prepare('DELETE FROM test_runs WHERE project_id = ?').run(projectId);
    return runIds;
  }

  clearRunLogsAndReports(runId: string): TestRun | null {
    const existing = this.getRun(runId);
    if (!existing) return null;
    this.db.prepare('DELETE FROM findings WHERE run_id = ?').run(runId);
    this.db
      .prepare(
        `UPDATE test_runs SET
          health_score = NULL,
          summary = 'Log dan laporan sesi ini telah dibersihkan.',
          performance_json = NULL,
          remediations_json = NULL,
          execution_report_json = NULL,
          steps_log_json = NULL,
          generated_specs_json = NULL
        WHERE id = ?`
      )
      .run(runId);
    return this.getRun(runId);
  }

  addFinding(input: CreateFindingInput): Finding {
    const id = randomUUID();
    const now = new Date().toISOString();
    const safeTitle = String(input.title || 'Temuan Pengujian Tanpa Judul').trim();
    const safeUrl = String(input.url || '').trim();
    const safeDescription = String(
      input.description || safeTitle
    ).trim();
    const safeExpected = String(
      input.expectedBehavior || 'Perilaku sesuai dengan spesifikasi PRD dan standar kualitas web.'
    ).trim();
    const safeActual = String(
      input.actualBehavior || safeDescription
    ).trim();
    const safeRemediation = String(
      input.remediation || 'Periksa implementasi fitur pada halaman terkait dan sesuaikan dengan kriteria PRD.'
    ).trim();
    const safeAiFixPrompt = String(
      input.aiFixPrompt || `Fix the issue "${safeTitle}" on ${safeUrl || 'target page'}. Expected: ${safeExpected}. Actual: ${safeActual}.`
    ).trim();
    const safeSteps = Array.isArray(input.stepsToReproduce)
      ? input.stepsToReproduce.map((s) => String(s))
      : [];
    const safeEvidence =
      input.evidence && typeof input.evidence === 'object'
        ? {
            ...input.evidence,
            consoleErrors: Array.isArray(input.evidence.consoleErrors)
              ? input.evidence.consoleErrors
              : [],
            networkErrors: Array.isArray(input.evidence.networkErrors)
              ? input.evidence.networkErrors
              : [],
          }
        : { consoleErrors: [], networkErrors: [] };

    const finding: Finding = {
      ...input,
      id,
      pillar: input.pillar || 'prd-compliance',
      severity: input.severity || 'medium',
      title: safeTitle,
      description: safeDescription,
      expectedBehavior: safeExpected,
      actualBehavior: safeActual,
      url: safeUrl,
      stepsToReproduce: safeSteps,
      evidence: safeEvidence,
      remediation: safeRemediation,
      aiFixPrompt: safeAiFixPrompt,
      createdAt: now,
    };

    const stmt = this.db.prepare(`
      INSERT INTO findings (
        id, run_id, pillar, severity, title, description,
        expected_behavior, actual_behavior, url, steps_json,
        evidence_json, suspected_source_file, remediation, ai_fix_prompt, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      finding.id,
      finding.runId,
      finding.pillar,
      finding.severity,
      finding.title,
      finding.description,
      finding.expectedBehavior,
      finding.actualBehavior,
      finding.url,
      JSON.stringify(finding.stepsToReproduce),
      JSON.stringify(finding.evidence),
      finding.suspectedSourceFile ?? null,
      finding.remediation,
      finding.aiFixPrompt,
      finding.createdAt
    );

    return finding;
  }

  getFindingsByRun(runId: string): Finding[] {
    const stmt = this.db.prepare('SELECT * FROM findings WHERE run_id = ? ORDER BY created_at ASC');
    const rows = stmt.all(runId) as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      runId: String(row.run_id),
      pillar: row.pillar as Finding['pillar'],
      severity: row.severity as Finding['severity'],
      title: String(row.title),
      description: String(row.description),
      expectedBehavior: String(row.expected_behavior),
      actualBehavior: String(row.actual_behavior),
      url: String(row.url),
      stepsToReproduce: JSON.parse(String(row.steps_json)),
      evidence: JSON.parse(String(row.evidence_json)),
      suspectedSourceFile: row.suspected_source_file ? String(row.suspected_source_file) : undefined,
      remediation: String(row.remediation),
      aiFixPrompt: String(row.ai_fix_prompt),
      createdAt: String(row.created_at),
    }));
  }

  close(): void {
    this.db.close();
  }

  private mapProjectRow(row: Record<string, unknown>): Project {
    return {
      id: String(row.id),
      name: String(row.name),
      targetUrl: String(row.target_url),
      repoPath: row.repo_path ? String(row.repo_path) : undefined,
      prdText: row.prd_text ? String(row.prd_text) : undefined,
      aiProvider: row.ai_provider as Project['aiProvider'],
      aiModel: row.ai_model ? String(row.ai_model) : undefined,
      ollamaBaseUrl: row.ollama_base_url ? String(row.ollama_base_url) : undefined,
      customApiBaseUrl: row.custom_api_base_url ? String(row.custom_api_base_url) : undefined,
      customApiKey: row.custom_api_key ? String(row.custom_api_key) : undefined,
      browserMode: row.browser_mode as Project['browserMode'],
      cdpUrl: row.cdp_url ? String(row.cdp_url) : undefined,
      pillars: JSON.parse(String(row.pillars_json)),
      auth: row.auth_json ? JSON.parse(String(row.auth_json)) : undefined,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapRunRow(row: Record<string, unknown>): TestRun {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      targetUrl: String(row.target_url),
      repoPath: row.repo_path ? String(row.repo_path) : undefined,
      aiProvider: row.ai_provider as TestRun['aiProvider'],
      aiModel: row.ai_model ? String(row.ai_model) : undefined,
      browserMode: row.browser_mode as TestRun['browserMode'],
      cdpUrl: row.cdp_url ? String(row.cdp_url) : undefined,
      pillars: JSON.parse(String(row.pillars_json)),
      status: row.status as TestRun['status'],
      healthScore: typeof row.health_score === 'number' ? row.health_score : undefined,
      summary: row.summary ? String(row.summary) : undefined,
      testPlan: row.test_plan_json ? JSON.parse(String(row.test_plan_json)) : undefined,
      performance: row.performance_json ? JSON.parse(String(row.performance_json)) : undefined,
      remediations: row.remediations_json ? JSON.parse(String(row.remediations_json)) : undefined,
      executionReport: row.execution_report_json
        ? JSON.parse(String(row.execution_report_json))
        : undefined,
      stepsLog: row.steps_log_json ? JSON.parse(String(row.steps_log_json)) : undefined,
      generatedSpecPaths: row.generated_specs_json ? JSON.parse(String(row.generated_specs_json)) : undefined,
      createdAt: String(row.created_at),
      completedAt: row.completed_at ? String(row.completed_at) : undefined,
    };
  }
}
