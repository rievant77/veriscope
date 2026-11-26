import React, { useEffect, useState } from 'react';
import type {
  AgentStepRecord,
  AIProviderStatus,
  CreateProjectInput,
  CursorTelemetryEvent,
  Finding,
  PrdStepsOutline,
  Project,
  TestPlan,
  TestRun,
  WSMessage,
} from '../shared/types.js';
import type { TelemetrySummary } from '../server/browser/telemetry.js';
import { ProjectSetupModal } from './components/ProjectSetupModal.js';
import { ConfirmDialog } from './components/ConfirmDialog.js';
import { LiveRunnerView } from './components/LiveRunnerView.js';
import { ReportDashboard } from './components/ReportDashboard.js';
import { RemediationPanel } from './components/RemediationPanel.js';
import { TestPlanView } from './components/TestPlanView.js';
import { VeriScopeLogo } from './components/VeriScopeLogo.js';

type ActiveTab = 'live' | 'report' | 'remediation' | 'plan';

type ConfirmActionState =
  | { kind: 'delete-project'; project: Project }
  | { kind: 'delete-run'; runId: string }
  | { kind: 'delete-all-runs'; projectId: string; count: number }
  | { kind: 'clear-logs'; runId: string }
  | null;

export function App() {
  const [providers, setProviders] = useState<AIProviderStatus[]>([]);
  const [projects, setProjects] = useState<
    Array<Project & { hasSavedSession?: boolean }>
  >([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [prdOutline, setPrdOutline] = useState<PrdStepsOutline | null>(null);
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [currentRun, setCurrentRun] = useState<TestRun | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [generatedSpecCode, setGeneratedSpecCode] = useState<string>('');

  const [activeTab, setActiveTab] = useState<ActiveTab>('live');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmActionState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [phaseText, setPhaseText] = useState('Siap');
  const [liveScreenshot, setLiveScreenshot] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [liveCursor, setLiveCursor] = useState<CursorTelemetryEvent | null>(null);
  const [liveSteps, setLiveSteps] = useState<AgentStepRecord[]>([]);
  const [liveTelemetry, setLiveTelemetry] = useState<TelemetrySummary | null>(
    null
  );
  const [livePlan, setLivePlan] = useState<TestPlan | undefined>(undefined);
  const [loadingError, setLoadingError] = useState('');
  const [quickUploadStatus, setQuickUploadStatus] = useState('');
  const [recordingLogin, setRecordingLogin] = useState(false);
  const [maxSteps, setMaxSteps] = useState(12);

  const selectedProject =
    projects.find((p) => p.id === selectedProjectId) ?? null;

  // Toggle light/dark theme via <meta name="color-scheme"> per modern-web-guidance (dark-mode-toggle)
  const handleToggleTheme = () => {
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="color-scheme"]'
    );
    if (!meta) return;
    const systemDark = window.matchMedia(
      '(prefers-color-scheme: dark)'
    ).matches;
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

  const fetchInitialData = async (preferredProjectId?: string) => {
    try {
      const [provRes, projRes] = await Promise.all([
        fetch('/api/providers'),
        fetch('/api/projects'),
      ]);
      const provData = (await provRes.json()) as {
        providers: AIProviderStatus[];
      };
      const projData = (await projRes.json()) as {
        projects: Array<Project & { hasSavedSession?: boolean }>;
      };

      const nextProjects = projData.projects || [];
      setProviders(provData.providers || []);
      setProjects(nextProjects);

      const targetId = preferredProjectId ?? selectedProjectId;
      if (targetId && nextProjects.some((p) => p.id === targetId)) {
        setSelectedProjectId(targetId);
      } else if (nextProjects.length > 0) {
        setSelectedProjectId(nextProjects[0].id);
      } else {
        setSelectedProjectId('');
        setPrdOutline(null);
        setRuns([]);
        setSelectedRunId('');
        setCurrentRun(null);
        setFindings([]);
        setGeneratedSpecCode('');
      }
    } catch (err) {
      setLoadingError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat data awal dari server lokal.'
      );
    }
  };

  const fetchPrdStepsOutline = async (projectId: string) => {
    if (!projectId) {
      setPrdOutline(null);
      return;
    }
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/prd-steps`
      );
      if (res.ok) {
        const data = (await res.json()) as PrdStepsOutline;
        setPrdOutline(data);
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (!selectedProjectId) return;
    fetchPrdStepsOutline(selectedProjectId);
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
          setLiveSteps([]);
          setLivePlan(undefined);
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
        } else if (msg.type === 'run:cursor') {
          setLiveCursor(msg.payload as CursorTelemetryEvent);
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
          setLiveCursor(null);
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
    await fetchInitialData(data.project.id);
    await fetchPrdStepsOutline(data.project.id);
  };

  const handleConfirmAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    setLoadingError('');

    try {
      if (confirmState.kind === 'delete-project') {
        const res = await fetch(`/api/projects/${confirmState.project.id}`, {
          method: 'DELETE',
        });
        if (!res.ok) throw new Error('Gagal menghapus proyek.');
        setQuickUploadStatus(
          `Proyek "${confirmState.project.name}" beserta riwayatnya telah dihapus.`
        );
        await fetchInitialData('');
      } else if (confirmState.kind === 'delete-run') {
        const res = await fetch(`/api/runs/${confirmState.runId}`, {
          method: 'DELETE',
        });
        if (!res.ok) throw new Error('Gagal menghapus riwayat sesi.');
        const remaining = runs.filter((r) => r.id !== confirmState.runId);
        setRuns(remaining);
        if (selectedRunId === confirmState.runId) {
          if (remaining.length > 0) {
            setSelectedRunId(remaining[0].id);
          } else {
            setSelectedRunId('');
            setCurrentRun(null);
            setFindings([]);
            setGeneratedSpecCode('');
            setLiveSteps([]);
            setLiveScreenshot('');
            setLivePlan(undefined);
          }
        }
        setQuickUploadStatus('Riwayat sesi pengujian berhasil dihapus.');
      } else if (confirmState.kind === 'delete-all-runs') {
        const res = await fetch(
          `/api/runs?projectId=${encodeURIComponent(confirmState.projectId)}`,
          { method: 'DELETE' }
        );
        if (!res.ok) throw new Error('Gagal menghapus seluruh riwayat.');
        setRuns([]);
        setSelectedRunId('');
        setCurrentRun(null);
        setFindings([]);
        setGeneratedSpecCode('');
        setLiveSteps([]);
        setLiveScreenshot('');
        setLivePlan(undefined);
        setQuickUploadStatus('Seluruh riwayat sesi proyek ini telah dihapus.');
      } else if (confirmState.kind === 'clear-logs') {
        const res = await fetch(`/api/runs/${confirmState.runId}/clear-logs`, {
          method: 'POST',
        });
        if (!res.ok) throw new Error('Gagal membersihkan log dan laporan.');
        const data = (await res.json()) as { run: TestRun };
        setCurrentRun(data.run);
        setFindings([]);
        setGeneratedSpecCode('');
        setLiveSteps([]);
        setLiveScreenshot('');
        setLiveTelemetry(null);
        setRuns((prev) =>
          prev.map((r) => (r.id === data.run.id ? data.run : r))
        );
        setQuickUploadStatus(
          'Log aksi, tangkapan layar, dan laporan sesi ini telah dibersihkan.'
        );
      }
      setConfirmState(null);
    } catch (err) {
      setLoadingError(err instanceof Error ? err.message : String(err));
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleStartRun = async () => {
    if (!selectedProject) return;
    setLoadingError('');
    setIsRunning(true);
    setLiveCursor(null);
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
          maxSteps,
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
      await fetchInitialData(selectedProject.id);
      await fetchPrdStepsOutline(selectedProject.id);
      setQuickUploadStatus(
        `Instruksi "${data.fileName || file.name}" berhasil dimuat.`
      );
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
      const res = await fetch(
        `/api/projects/${selectedProject.id}/record-login`,
        {
          method: 'POST',
        }
      );
      const data = (await res.json()) as { saved?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal merekam sesi login manual.');
      }
      await fetchInitialData(selectedProject.id);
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

  const confirmDialogProps = (() => {
    if (!confirmState) {
      return { title: '', description: '', confirmLabel: '' };
    }
    switch (confirmState.kind) {
      case 'delete-project':
        return {
          title: `Hapus Proyek "${confirmState.project.name}"?`,
          description:
            'Seluruh konfigurasi proyek, sesi login tersimpan, riwayat pengujian, log, tangkapan layar, dan laporan terkait proyek ini akan dihapus permanen.',
          confirmLabel: 'Ya, Hapus Proyek',
        };
      case 'delete-run':
        return {
          title: `Hapus Riwayat Sesi #${confirmState.runId.slice(0, 8)}?`,
          description:
            'Data riwayat sesi ini beserta seluruh log, temuan bug, tangkapan layar, dan file laporan ekspornya akan dihapus permanen.',
          confirmLabel: 'Ya, Hapus Riwayat',
        };
      case 'delete-all-runs':
        return {
          title: `Hapus Semua Riwayat (${confirmState.count} Sesi)?`,
          description:
            'Seluruh riwayat pengujian, log langkah agen, dan laporan pada proyek ini akan dihapus permanen. Konfigurasi proyek tetap tersimpan.',
          confirmLabel: 'Ya, Hapus Semua Riwayat',
        };
      case 'clear-logs':
        return {
          title: `Hapus Log & Laporan Sesi #${confirmState.runId.slice(0, 8)}?`,
          description:
            'Log langkah agen, tangkapan layar, temuan bug, skor performa, dan file laporan untuk sesi ini akan dibersihkan.',
          confirmLabel: 'Ya, Hapus Log & Laporan',
        };
    }
  })();

  return (
    <div className="min-h-screen flex flex-col">
      {/* Precision Telemetry Top Instrument Bar */}
      <header
        className="wat-panel rounded-none border-x-0 border-t-0 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <VeriScopeLogo size={36} />
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-lg tracking-tight leading-none">
                VeriScope
              </span>
              <span className="wat-coord">STUDIO</span>
            </div>
            <span
              className="text-xs font-mono mt-0.5 hidden sm:inline"
              style={{ color: 'var(--text-muted)' }}
            >
              AUTONOMOUS WEB QA &amp; TELEMETRY STUDIO
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 px-2.5 py-1.5 wat-subtle text-xs font-mono">
            <span>CLI ENGINE:</span>
            <strong
              className={
                defaultAgy?.available ? 'wat-chip-pass' : 'wat-chip-warn'
              }
            >
              {defaultAgy?.available ? 'AGY [AUTH READY]' : 'AGY [OFFLINE]'}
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
          className="mx-4 mt-3 p-3 rounded wat-chip-crit text-sm flex flex-wrap items-center justify-between gap-2"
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

      {/* Main 3-State Responsive Workbench Grid */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-3 sm:p-4 max-w-[1600px] w-full mx-auto">
        {/* Left Command & Chronicle Rail */}
        <aside className="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-4 self-start">
          {/* 00 / Target & Execution Deck */}
          <div className="wat-panel-flagship p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="wat-coord">00</span>
                <h2 className="text-sm font-bold m-0">Target &amp; Eksekusi</h2>
              </div>
              {selectedProject && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProject(selectedProject);
                      setIsModalOpen(true);
                    }}
                    className="text-xs font-semibold underline cursor-pointer bg-transparent border-0 p-1"
                    style={{ color: 'var(--accent-color)' }}
                  >
                    Ubah
                  </button>
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() =>
                      setConfirmState({
                        kind: 'delete-project',
                        project: selectedProject,
                      })
                    }
                    className="text-xs font-semibold underline cursor-pointer bg-transparent border-0 p-1"
                    style={{ color: 'var(--status-crit-text)' }}
                  >
                    Hapus Proyek
                  </button>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="active-project-select" className="sr-only">
                Pilih Proyek Pengujian
              </label>
              <select
                id="active-project-select"
                aria-label="Pilih Proyek Pengujian"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="wat-input text-sm font-semibold"
              >
                {projects.length === 0 ? (
                  <option value="">Belum ada proyek</option>
                ) : (
                  projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {selectedProject && (
              <dl className="wat-subtle p-3 text-xs space-y-2 m-0 font-mono">
                <div className="flex flex-col">
                  <dt style={{ color: 'var(--text-muted)' }}>TARGET ORIGIN</dt>
                  <dd className="m-0 font-semibold break-all">
                    {selectedProject.targetUrl}
                  </dd>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t" style={{ borderColor: 'var(--border-color)' }}>
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>AI PROVIDER</dt>
                    <dd className="m-0 font-semibold uppercase">
                      {selectedProject.aiProvider}
                      {selectedProject.aiModel &&
                      selectedProject.aiModel !== 'default'
                        ? ` (${selectedProject.aiModel})`
                        : ''}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>BROWSER</dt>
                    <dd className="m-0 font-semibold">
                      {selectedProject.browserMode}
                    </dd>
                  </div>
                </div>
                {selectedProject.repoPath && (
                  <div className="pt-1 border-t" style={{ borderColor: 'var(--border-color)' }}>
                    <dt style={{ color: 'var(--text-muted)' }}>
                      REPO (100% READ-ONLY)
                    </dt>
                    <dd className="m-0 break-all">{selectedProject.repoPath}</dd>
                  </div>
                )}
                <div className="pt-1 border-t" style={{ borderColor: 'var(--border-color)' }}>
                  <dt style={{ color: 'var(--text-muted)' }}>
                    INSTRUKSI / PRD (.MD)
                  </dt>
                  <dd className="m-0 font-semibold">
                    {selectedProject.prdText
                      ? `${prdOutline?.stepsList.length ?? 0} fitur PRD (${selectedProject.prdText.length} karakter)`
                      : 'Eksplorasi Otomatis'}
                  </dd>
                </div>
                <div className="pt-1 border-t" style={{ borderColor: 'var(--border-color)' }}>
                  <dt style={{ color: 'var(--text-muted)' }}>STATUS LOGIN</dt>
                  <dd className="m-0 font-semibold">
                    {selectedProject.auth?.username
                      ? `Auto-Login (${selectedProject.auth.username})`
                      : selectedProject.hasSavedSession
                        ? 'Sesi Tersimpan (Cookies Aktif)'
                        : selectedProject.browserMode === 'cdp-attach'
                          ? 'Mengikuti Sesi Browser CDP'
                          : 'Tanpa Login'}
                  </dd>
                </div>
              </dl>
            )}

            {/* Execution Depth Selector (Max Steps) & Primary Trigger */}
            <div className="space-y-2.5">
              <div>
                <label
                  htmlFor="run-max-steps"
                  className="block text-xs font-mono mb-1"
                  style={{ color: 'var(--text-muted)' }}
                >
                  KEDALAMAN LANGKAH UJI (PRD COVERAGE)
                </label>
                <select
                  id="run-max-steps"
                  name="maxSteps"
                  value={maxSteps}
                  onChange={(e) => setMaxSteps(Number(e.target.value))}
                  disabled={isRunning}
                  className="wat-input text-xs font-semibold"
                >
                  <option value={6}>6 Langkah (Smoke Test Cepat)</option>
                  <option value={12}>12 Langkah (Standar PRD Multi-Halaman)</option>
                  <option value={20}>20 Langkah (Audit PRD Mendalam)</option>
                  <option value={30}>30 Langkah (Eksplorasi Penuh)</option>
                </select>
              </div>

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
                  className="wat-btn-secondary w-full text-sm wat-chip-crit"
                >
                  Hentikan Pengujian Aktif
                </button>
              )}
            </div>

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
                  <div
                    className="text-xs mt-1.5 p-2 wat-subtle font-mono"
                    role="status"
                  >
                    {quickUploadStatus}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Session Chronicle (Riwayat Sesi Pengujian + Hapus Riwayat) */}
          <div className="wat-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="wat-coord">LOG</span>
                <h2 className="text-sm font-bold m-0">
                  Riwayat Sesi ({runs.length})
                </h2>
              </div>

              {runs.length > 0 && selectedProject && !isRunning && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmState({
                      kind: 'delete-all-runs',
                      projectId: selectedProject.id,
                      count: runs.length,
                    })
                  }
                  className="text-xs font-semibold underline cursor-pointer bg-transparent border-0 p-1"
                  style={{ color: 'var(--status-crit-text)' }}
                >
                  Hapus Semua Riwayat
                </button>
              )}
            </div>

            {runs.length === 0 ? (
              <div
                className="text-xs p-3.5 wat-subtle"
                style={{ color: 'var(--text-muted)' }}
              >
                Belum ada riwayat pengujian untuk proyek ini. Tekan tombol &quot;Jalankan Pengujian Otonom&quot; untuk merekam sesi pertama.
              </div>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {runs.map((r) => {
                  const isSelected = selectedRunId === r.id;
                  const score =
                    typeof r.healthScore === 'number' ? r.healthScore : null;
                  return (
                    <div
                      key={r.id}
                      className={`p-2.5 rounded text-xs border space-y-2 ${
                        isSelected
                          ? 'wat-panel-flagship font-semibold'
                          : 'wat-subtle'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedRunId(r.id)}
                        className="w-full text-left bg-transparent border-0 p-0 cursor-pointer space-y-1.5"
                        style={{ color: 'inherit' }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono wat-tabular">
                            RUN #{r.id.slice(0, 8)}
                          </span>
                          <span
                            className={
                              score !== null
                                ? score >= 85
                                  ? 'wat-chip-pass wat-tabular'
                                  : score >= 65
                                    ? 'wat-chip-warn wat-tabular'
                                    : 'wat-chip-crit wat-tabular'
                                : 'wat-coord uppercase'
                            }
                          >
                            {score !== null ? `Skor: ${score}/100` : r.status}
                          </span>
                        </div>

                        {score !== null && (
                          <div className="wat-meter-track" aria-hidden="true">
                            <div
                              className="wat-meter-fill"
                              style={{ width: `${score}%` }}
                            />
                          </div>
                        )}
                      </button>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: 'var(--border-color)' }}>
                        <span
                          className="truncate font-mono text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {new Date(r.createdAt).toLocaleString('id-ID')}
                        </span>
                        <button
                          type="button"
                          disabled={isRunning && r.id === currentRun?.id}
                          onClick={() =>
                            setConfirmState({ kind: 'delete-run', runId: r.id })
                          }
                          className="text-[11px] font-semibold underline cursor-pointer bg-transparent border-0 p-1"
                          style={{ color: 'var(--status-crit-text)' }}
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Right Main Inspection Deck (9 cols) */}
        <main className="lg:col-span-9 space-y-4 min-w-0">
          {/* Coordinate Navigation Tabs & Export / Clear Logs Actions */}
          <div className="wat-panel p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'live'}
                onClick={() => setActiveTab('live')}
                className="wat-tab-btn text-xs"
              >
                <span className="wat-coord">01</span>
                <span>1. Live Browser &amp; Agen AI</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'report'}
                onClick={() => setActiveTab('report')}
                className="wat-tab-btn text-xs"
              >
                <span className="wat-coord">02</span>
                <span>
                  2. Laporan Bug, Fitur &amp; Kecepatan ({findings.length})
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'remediation'}
                onClick={() => setActiveTab('remediation')}
                className="wat-tab-btn text-xs"
              >
                <span className="wat-coord">03</span>
                <span>
                  3. Hal yang Harus Diperbaiki &amp; .spec.ts (
                  {currentRun?.remediations?.length ?? 0})
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'plan'}
                onClick={() => setActiveTab('plan')}
                className="wat-tab-btn text-xs"
              >
                <span className="wat-coord">04</span>
                <span>
                  4. Daftar Langkah PRD &amp; Test Plan (
                  {prdOutline?.stepsList.length ?? 0})
                </span>
              </button>
            </div>

            {currentRun && !isRunning && (
              <div className="flex flex-wrap gap-1.5">
                {currentRun.status === 'completed' && (
                  <>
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
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setConfirmState({
                      kind: 'clear-logs',
                      runId: currentRun.id,
                    })
                  }
                  className="wat-btn-secondary text-xs"
                >
                  Hapus Log &amp; Laporan
                </button>
              </div>
            )}
          </div>

          {/* Active Module Surface */}
          {activeTab === 'live' && (
            <LiveRunnerView
              isRunning={isRunning}
              phaseText={phaseText}
              liveScreenshot={liveScreenshot}
              liveUrl={liveUrl || selectedProject?.targetUrl || ''}
              liveCursor={liveCursor}
              steps={liveSteps}
              telemetry={liveTelemetry}
              prdOutline={prdOutline}
              testPlan={livePlan}
              onRequestClearLogs={
                currentRun
                  ? () =>
                      setConfirmState({
                        kind: 'clear-logs',
                        runId: currentRun.id,
                      })
                  : undefined
              }
            />
          )}

          {activeTab === 'report' && (
            <ReportDashboard
              healthScore={currentRun?.healthScore}
              summary={currentRun?.summary}
              performance={currentRun?.performance}
              executionReport={currentRun?.executionReport}
              findings={findings}
            />
          )}

          {activeTab === 'remediation' && (
            <RemediationPanel
              remediations={currentRun?.remediations || []}
              generatedSpecCode={generatedSpecCode}
            />
          )}

          {activeTab === 'plan' && (
            <TestPlanView testPlan={livePlan} prdOutline={prdOutline} />
          )}
        </main>
      </div>

      <ProjectSetupModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveProject}
        providers={providers}
        editingProject={editingProject}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmState)}
        title={confirmDialogProps.title}
        description={confirmDialogProps.description}
        confirmLabel={confirmDialogProps.confirmLabel}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState(null)}
        busy={confirmBusy}
      />
    </div>
  );
}
