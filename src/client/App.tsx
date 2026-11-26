import React, { useEffect, useState } from 'react';
import type {
  AgentStepRecord,
  AIProviderStatus,
  CreateProjectInput,
  Finding,
  Project,
  TestPlan,
  TestRun,
  WSMessage,
} from '../shared/types.js';
import type { TelemetrySummary } from '../server/browser/telemetry.js';
import { ProjectSetupModal } from './components/ProjectSetupModal.js';
import { LiveRunnerView } from './components/LiveRunnerView.js';
import { ReportDashboard } from './components/ReportDashboard.js';
import { RemediationPanel } from './components/RemediationPanel.js';
import { TestPlanView } from './components/TestPlanView.js';

type ActiveTab = 'live' | 'report' | 'remediation' | 'plan';

export function App() {
  const [providers, setProviders] = useState<AIProviderStatus[]>([]);
  const [projects, setProjects] = useState<Array<Project & { hasSavedSession?: boolean }>>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [currentRun, setCurrentRun] = useState<TestRun | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [generatedSpecCode, setGeneratedSpecCode] = useState<string>('');

  const [activeTab, setActiveTab] = useState<ActiveTab>('live');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const [phaseText, setPhaseText] = useState('Siap');
  const [liveScreenshot, setLiveScreenshot] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [liveSteps, setLiveSteps] = useState<AgentStepRecord[]>([]);
  const [liveTelemetry, setLiveTelemetry] = useState<TelemetrySummary | null>(null);
  const [livePlan, setLivePlan] = useState<TestPlan | undefined>(undefined);
  const [loadingError, setLoadingError] = useState('');
  const [quickUploadStatus, setQuickUploadStatus] = useState('');
  const [recordingLogin, setRecordingLogin] = useState(false);

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  // Toggle light/dark theme via <meta name="color-scheme"> per modern-web-guidance (dark-mode-toggle)
  const handleToggleTheme = () => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (!meta) return;
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const stored = localStorage.getItem('color-scheme');
    const currentlyDark = stored ? stored === 'dark' : systemDark;
    const target = currentlyDark ? 'light' : 'dark';
    const matchesSystem = (target === 'dark') === systemDark;

    if (matchesSystem) {
      localStorage.removeItem('color-scheme');
      meta.content = 'light dark';
    } else {
      localStorage.setItem('color-scheme', target);
      meta.content = target;
    }
  };

  const fetchInitialData = async () => {
    try {
      const [provRes, projRes] = await Promise.all([
        fetch('/api/providers'),
        fetch('/api/projects'),
      ]);
      const provData = (await provRes.json()) as { providers: AIProviderStatus[] };
      const projData = (await projRes.json()) as { projects: Project[] };

      setProviders(provData.providers || []);
      setProjects(projData.projects || []);

      if (projData.projects?.length > 0 && !selectedProjectId) {
        setSelectedProjectId(projData.projects[0].id);
      }
    } catch (err) {
      setLoadingError(
        err instanceof Error ? err.message : 'Gagal memuat data awal dari server lokal.'
      );
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (!selectedProjectId) return;
    fetch(`/api/runs?projectId=${encodeURIComponent(selectedProjectId)}`)
      .then((r) => r.json())
      .then((data: { runs: TestRun[] }) => {
        setRuns(data.runs || []);
        if (data.runs?.length > 0) {
          setSelectedRunId(data.runs[0].id);
        } else {
          setSelectedRunId('');
          setCurrentRun(null);
          setFindings([]);
          setGeneratedSpecCode('');
        }
      })
      .catch(() => {});
  }, [selectedProjectId]);

  useEffect(() => {
    if (!selectedRunId) return;
    fetch(`/api/runs/${encodeURIComponent(selectedRunId)}`)
      .then((r) => r.json())
      .then(
        (data: {
          run: TestRun;
          findings: Finding[];
          generatedSpecCode: string;
        }) => {
          if (data.run) {
            setCurrentRun(data.run);
            setFindings(data.findings || []);
            setGeneratedSpecCode(data.generatedSpecCode || '');
            setLiveSteps(data.run.stepsLog || []);
            setLivePlan(data.run.testPlan);
            setIsRunning(data.run.status === 'running');
          }
        }
      )
      .catch(() => {});
  }, [selectedRunId]);

  // Connect to real-time WebSocket stream
  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as WSMessage;
        if (msg.type === 'run:status') {
          const p = msg.payload as { status: string; phase: string };
          setIsRunning(p.status === 'running');
          setPhaseText(p.phase);
        } else if (msg.type === 'run:screenshot') {
          const p = msg.payload as { screenshotDataUrl: string; url: string };
          setLiveScreenshot(p.screenshotDataUrl);
          setLiveUrl(p.url);
        } else if (msg.type === 'run:step') {
          const step = msg.payload as AgentStepRecord;
          setLiveSteps((prev) => [...prev, step]);
        } else if (msg.type === 'run:telemetry') {
          setLiveTelemetry(msg.payload as TelemetrySummary);
        } else if (msg.type === 'run:plan') {
          setLivePlan(msg.payload as TestPlan);
        } else if (msg.type === 'run:finding') {
          const f = msg.payload as Finding;
          setFindings((prev) => [...prev, f]);
        } else if (msg.type === 'run:completed') {
          const p = msg.payload as { run: TestRun; findings: Finding[] };
          setIsRunning(false);
          setPhaseText('Selesai');
          setCurrentRun(p.run);
          setFindings(p.findings || []);
          setSelectedRunId(p.run.id);
          setRuns((prev) => [p.run, ...prev.filter((r) => r.id !== p.run.id)]);
          setActiveTab('report');
        } else if (msg.type === 'run:error') {
          const p = msg.payload as { error: string; run: TestRun };
          setIsRunning(false);
          setPhaseText(`Error: ${p.error}`);
          setLoadingError(p.error);
        }
      } catch {
        // Ignore malformed WS frames
      }
    };

    return () => {
      ws.close();
    };
  }, []);

  const handleSaveProject = async (
    input: CreateProjectInput,
    existingId?: string
  ) => {
    const url = existingId ? `/api/projects/${existingId}` : '/api/projects';
    const method = existingId ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error || 'Gagal menyimpan proyek');
    }
    const data = (await res.json()) as { project: Project };
    await fetchInitialData();
    setSelectedProjectId(data.project.id);
  };

  const handleStartRun = async () => {
    if (!selectedProject) return;
    setLoadingError('');
    setIsRunning(true);
    setPhaseText('Meluncurkan sesi browser & analisis AI...');
    setLiveSteps([]);
    setFindings([]);
    setLiveTelemetry(null);
    setActiveTab('live');

    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: selectedProject.id,
          maxSteps: 4,
        }),
      });
      const data = (await res.json()) as { run?: TestRun; error?: string };
      if (!res.ok || !data.run) {
        throw new Error(data.error || 'Gagal memulai pengujian');
      }
      setCurrentRun(data.run);
      setSelectedRunId(data.run.id);
      setRuns((prev) => [data.run!, ...prev]);
    } catch (err) {
      setIsRunning(false);
      setLoadingError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCancelRun = async () => {
    if (!currentRun) return;
    await fetch(`/api/runs/${currentRun.id}/cancel`, { method: 'POST' });
    setIsRunning(false);
    setPhaseText('Dibatalkan oleh pengguna');
  };

  const handleQuickPrdUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !selectedProject) return;
    setLoadingError('');
    setQuickUploadStatus('');

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('projectId', selectedProject.id);

      const res = await fetch('/api/prd/upload', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as {
        fileName?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengunggah file instruksi .md');
      }
      await fetchInitialData();
      setQuickUploadStatus(`Instruksi "${data.fileName || file.name}" berhasil dimuat.`);
    } catch (err) {
      setLoadingError(err instanceof Error ? err.message : String(err));
    } finally {
      e.target.value = '';
    }
  };

  const handleRecordManualLogin = async () => {
    if (!selectedProject) return;
    setRecordingLogin(true);
    setLoadingError('');
    setQuickUploadStatus(
      'Jendela browser dibuka. Silakan login lalu klik "Simpan Sesi Login & Tutup" di bagian atas browser...'
    );
    try {
      const res = await fetch(`/api/projects/${selectedProject.id}/record-login`, {
        method: 'POST',
      });
      const data = (await res.json()) as { saved?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal merekam sesi login manual.');
      }
      await fetchInitialData();
      setQuickUploadStatus(
        data.saved
          ? 'Sesi login (Cookies & LocalStorage) berhasil disimpan untuk proyek ini.'
          : 'Jendela login ditutup.'
      );
    } catch (err) {
      setLoadingError(err instanceof Error ? err.message : String(err));
    } finally {
      setRecordingLogin(false);
    }
  };

  const defaultAgy = providers.find((p) => p.id === 'agy');

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Workbench Header */}
      <header
        className="wat-panel rounded-none border-x-0 border-t-0 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <div className="font-bold text-lg tracking-tight">
            Web-App-Tester
          </div>
          <span className="text-xs px-2 py-0.5 rounded wat-subtle font-mono">
            Offline AI Autonomous QA Workbench
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="text-xs px-2.5 py-1.5 rounded wat-subtle font-mono">
            AI CLI Default:{' '}
            <strong>
              {defaultAgy?.available
                ? 'agy (Terautentikasi)'
                : 'agy (Tidak Terdeteksi)'}
            </strong>
          </div>

          <button
            type="button"
            onClick={handleToggleTheme}
            className="wat-btn-secondary text-xs"
          >
            Ubah Tema (Terang / Gelap)
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingProject(null);
              setIsModalOpen(true);
            }}
            className="wat-btn-secondary text-xs"
          >
            + Proyek Baru
          </button>
        </div>
      </header>

      {loadingError && (
        <div
          className="mx-4 mt-3 p-3 rounded bg-red-950/70 border border-red-700 text-red-200 text-sm flex items-center justify-between"
          role="alert"
        >
          <span>{loadingError}</span>
          <button
            type="button"
            onClick={() => setLoadingError('')}
            className="wat-btn-secondary text-xs"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Main Two-Column Workbench Layout */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
        {/* Left Project & Run History Rail (3 cols) */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="wat-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold m-0">Proyek Target</h2>
              {selectedProject && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingProject(selectedProject);
                    setIsModalOpen(true);
                  }}
                  className="text-xs underline cursor-pointer bg-transparent border-0 p-1"
                  style={{ color: 'var(--accent-color)' }}
                >
                  Edit Konfigurasi
                </button>
              )}
            </div>

            <select
              aria-label="Pilih Proyek Pengujian"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="wat-input text-sm"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            {selectedProject && (
              <div className="text-xs space-y-1.5 pt-1" style={{ color: 'var(--text-muted)' }}>
                <div className="font-mono break-all">
                  <strong>URL:</strong> {selectedProject.targetUrl}
                </div>
                <div>
                  <strong>AI Provider:</strong> <code>{selectedProject.aiProvider}</code>
                </div>
                <div>
                  <strong>Mode Browser:</strong> <code>{selectedProject.browserMode}</code>
                </div>
                {selectedProject.repoPath && (
                  <div className="font-mono break-all">
                    <strong>Repo (Read-Only):</strong> {selectedProject.repoPath}
                  </div>
                )}
                <div>
                  <strong>Instruksi / PRD:</strong>{' '}
                  {selectedProject.prdText
                    ? `${selectedProject.prdText.length} karakter aktif`
                    : 'Belum diatur (Eksplorasi otomatis)'}
                </div>
                <div>
                  <strong>Status Login:</strong>{' '}
                  {selectedProject.auth?.username
                    ? `Auto-Login (${selectedProject.auth.username})`
                    : selectedProject.hasSavedSession
                      ? 'Sesi Tersimpan (Cookies Aktif)'
                      : selectedProject.browserMode === 'cdp-attach'
                        ? 'Mengikuti Sesi Browser CDP'
                        : 'Tanpa Login'}
                </div>
              </div>
            )}

            {selectedProject && (
              <div className="pt-1 space-y-2">
                <label
                  htmlFor="quick-prd-upload"
                  className="wat-btn-secondary w-full text-xs inline-flex items-center justify-center cursor-pointer"
                >
                  Upload File Instruksi (.md / .txt)
                </label>
                <input
                  id="quick-prd-upload"
                  name="quickPrdFile"
                  type="file"
                  accept=".md,.markdown,.txt,text/markdown,text/plain"
                  onChange={handleQuickPrdUpload}
                  className="sr-only"
                />

                <button
                  type="button"
                  disabled={recordingLogin || isRunning}
                  onClick={handleRecordManualLogin}
                  className="wat-btn-secondary w-full text-xs"
                >
                  {recordingLogin
                    ? 'Menunggu Login di Browser...'
                    : 'Buka Browser & Rekam Login Manual'}
                </button>

                {quickUploadStatus && (
                  <div className="text-xs mt-1.5 p-2 wat-subtle font-mono" role="status">
                    {quickUploadStatus}
                  </div>
                )}
              </div>
            )}

            <div className="pt-2">
              {!isRunning ? (
                <button
                  type="button"
                  onClick={handleStartRun}
                  disabled={!selectedProject}
                  className="wat-btn-primary w-full text-sm"
                >
                  Jalankan Pengujian Otonom
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCancelRun}
                  className="wat-btn-secondary w-full text-sm text-red-400"
                >
                  Hentikan Pengujian
                </button>
              )}
            </div>
          </div>

          {/* Run History List */}
          <div className="wat-panel p-4 space-y-3">
            <h2 className="text-sm font-bold m-0">
              Riwayat Sesi Pengujian ({runs.length})
            </h2>

            {runs.length === 0 ? (
              <div className="text-xs p-3 wat-subtle" style={{ color: 'var(--text-muted)' }}>
                Belum ada riwayat pengujian untuk proyek ini. Klik &quot;Jalankan Pengujian Otonom&quot; untuk memulai.
              </div>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto">
                {runs.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRunId(r.id)}
                    className={`w-full text-left p-2.5 rounded text-xs cursor-pointer border ${
                      selectedRunId === r.id ? 'wat-panel font-semibold' : 'wat-subtle'
                    }`}
                    style={{
                      borderColor:
                        selectedRunId === r.id
                          ? 'var(--accent-color)'
                          : 'var(--border-color)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono">#{r.id.slice(0, 8)}</span>
                      <span className="uppercase font-bold">
                        {typeof r.healthScore === 'number'
                          ? `Skor: ${r.healthScore}/100`
                          : r.status}
                      </span>
                    </div>
                    <div className="mt-1 truncate" style={{ color: 'var(--text-muted)' }}>
                      {new Date(r.createdAt).toLocaleString('id-ID')}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Right Main Inspection Area (9 cols) */}
        <main className="lg:col-span-9 space-y-4">
          {/* Navigation Tabs & Export Actions */}
          <div className="wat-panel p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'live'}
                onClick={() => setActiveTab('live')}
                className={
                  activeTab === 'live'
                    ? 'wat-btn-primary text-xs'
                    : 'wat-btn-secondary text-xs'
                }
              >
                1. Live Browser & Agen AI
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'report'}
                onClick={() => setActiveTab('report')}
                className={
                  activeTab === 'report'
                    ? 'wat-btn-primary text-xs'
                    : 'wat-btn-secondary text-xs'
                }
              >
                2. Laporan Bug, Fitur & Kecepatan ({findings.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'remediation'}
                onClick={() => setActiveTab('remediation')}
                className={
                  activeTab === 'remediation'
                    ? 'wat-btn-primary text-xs'
                    : 'wat-btn-secondary text-xs'
                }
              >
                3. Hal yang Harus Diperbaiki & .spec.ts (
                {currentRun?.remediations?.length ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'plan'}
                onClick={() => setActiveTab('plan')}
                className={
                  activeTab === 'plan'
                    ? 'wat-btn-primary text-xs'
                    : 'wat-btn-secondary text-xs'
                }
              >
                4. Standardized PRD & Test Plan
              </button>
            </div>

            {currentRun && currentRun.status === 'completed' && (
              <div className="flex flex-wrap gap-2">
                <a
                  href={`/api/runs/${currentRun.id}/export/md`}
                  className="wat-btn-secondary text-xs no-underline inline-flex items-center"
                >
                  Export Markdown (.md)
                </a>
                <a
                  href={`/api/runs/${currentRun.id}/export/html`}
                  className="wat-btn-secondary text-xs no-underline inline-flex items-center"
                >
                  Export HTML (.html)
                </a>
                <a
                  href={`/api/runs/${currentRun.id}/export/json`}
                  className="wat-btn-secondary text-xs no-underline inline-flex items-center"
                >
                  Export JSON
                </a>
              </div>
            )}
          </div>

          {/* Active Tab Content */}
          {activeTab === 'live' && (
            <LiveRunnerView
              isRunning={isRunning}
              phaseText={phaseText}
              liveScreenshot={liveScreenshot}
              liveUrl={liveUrl || selectedProject?.targetUrl || ''}
              steps={liveSteps}
              telemetry={liveTelemetry}
            />
          )}

          {activeTab === 'report' && (
            <ReportDashboard
              healthScore={currentRun?.healthScore}
              summary={currentRun?.summary}
              performance={currentRun?.performance}
              findings={findings}
            />
          )}

          {activeTab === 'remediation' && (
            <RemediationPanel
              remediations={currentRun?.remediations || []}
              generatedSpecCode={generatedSpecCode}
            />
          )}

          {activeTab === 'plan' && <TestPlanView testPlan={livePlan} />}
        </main>
      </div>

      <ProjectSetupModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveProject}
        providers={providers}
        editingProject={editingProject}
      />
    </div>
  );
}
