import React, { useEffect, useRef, useState } from 'react';
import type {
  AIProviderStatus,
  AIProviderType,
  BrowserMode,
  CreateProjectInput,
  Project,
  TestPillar,
} from '../../shared/types.js';

interface ProjectSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (input: CreateProjectInput, existingId?: string) => Promise<void>;
  providers: AIProviderStatus[];
  editingProject?: Project | null;
}

const ALL_PILLARS: Array<{ id: TestPillar; label: string; desc: string }> = [
  {
    id: 'functional',
    label: 'Functional & User Flow',
    desc: 'Interaksi tombol, form, navigasi, dan validasi alur halaman',
  },
  {
    id: 'prd-compliance',
    label: 'Ketidaksesuaian Fitur (PRD Compliance)',
    desc: 'Membandingkan fitur halaman aktual terhadap spesifikasi PRD & source code',
  },
  {
    id: 'console-network',
    label: 'Bug Console & Network 4xx/5xx',
    desc: 'Menangkap uncaught JS exception, console.error, dan request API gagal',
  },
  {
    id: 'performance',
    label: 'Kecepatan & Core Web Vitals',
    desc: 'Mengukur TTFB, FCP, LCP, CLS, beban transfer, dan endpoint lambat',
  },
  {
    id: 'ui-security',
    label: 'UI Responsif (Mobile/Desktop), A11y & Security',
    desc: 'Mendeteksi overflow layar ponsel, broken image, label form, dan security header',
  },
];

export function ProjectSetupModal({
  isOpen,
  onClose,
  onSave,
  providers,
  editingProject,
}: ProjectSetupModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [name, setName] = useState('');
  const [targetUrl, setTargetUrl] = useState('http://127.0.0.1:4500/demo-target');
  const [repoPath, setRepoPath] = useState('');
  const [prdText, setPrdText] = useState('');
  const [aiProvider, setAiProvider] = useState<AIProviderType>('agy');
  const [aiModel, setAiModel] = useState('default');
  const [customApiBaseUrl, setCustomApiBaseUrl] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingApi, setTestingApi] = useState(false);
  const [apiTestStatus, setApiTestStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [browserMode, setBrowserMode] = useState<BrowserMode>('managed-headless');
  const [cdpUrl, setCdpUrl] = useState('http://127.0.0.1:9222');
  const [loginUrl, setLoginUrl] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pillars, setPillars] = useState<TestPillar[]>([
    'functional',
    'prd-compliance',
    'console-network',
    'performance',
    'ui-security',
  ]);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (editingProject) {
      setName(editingProject.name);
      setTargetUrl(editingProject.targetUrl);
      setRepoPath(editingProject.repoPath || '');
      setPrdText(editingProject.prdText || '');
      setAiProvider(editingProject.aiProvider);
      setAiModel(editingProject.aiModel || 'default');
      setCustomApiBaseUrl(
        editingProject.customApiBaseUrl || editingProject.ollamaBaseUrl || ''
      );
      setCustomApiKey(editingProject.customApiKey || '');
      setBrowserMode(editingProject.browserMode);
      setCdpUrl(editingProject.cdpUrl || 'http://127.0.0.1:9222');
      setLoginUrl(editingProject.auth?.loginUrl || '');
      setAuthUsername(editingProject.auth?.username || '');
      setAuthPassword(editingProject.auth?.password || '');
      setPillars(editingProject.pillars);
    } else {
      setName('');
      setTargetUrl('http://127.0.0.1:4500/demo-target');
      setRepoPath('');
      setPrdText('');
      setAiProvider('agy');
      setAiModel('default');
      setCustomApiBaseUrl('');
      setCustomApiKey('');
      setBrowserMode('managed-headless');
      setCdpUrl('http://127.0.0.1:9222');
      setLoginUrl('');
      setAuthUsername('');
      setAuthPassword('');
      setPillars([
        'functional',
        'prd-compliance',
        'console-network',
        'performance',
        'ui-security',
      ]);
    }
    setUploadedFileName('');
    setApiTestStatus(null);
    setErrorMsg('');
  }, [editingProject, isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const togglePillar = (id: TestPillar) => {
    setPillars((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const handleMarkdownFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg('');

    try {
      const chunks: string[] = [];
      const names: string[] = [];
      for (const file of Array.from(files)) {
        if (!/\.(md|markdown|txt)$/i.test(file.name)) {
          setErrorMsg(
            `Format "${file.name}" tidak didukung. Gunakan file .md, .markdown, atau .txt.`
          );
          return;
        }
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch('/api/prd/upload', {
          method: 'POST',
          body: formData,
        });
        if (!res.ok) {
          const text = await file.text();
          chunks.push(text.trim());
        } else {
          const data = (await res.json()) as { content: string };
          chunks.push(data.content);
        }
        names.push(file.name);
      }

      setUploadedFileName(names.join(', '));
      setPrdText((prev) =>
        prev.trim()
          ? `${prev.trim()}\n\n${chunks.join('\n\n')}`
          : chunks.join('\n\n')
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal membaca file instruksi Markdown (.md).'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleTestCustomApi = async () => {
    if (!customApiBaseUrl.trim()) {
      setApiTestStatus({
        ok: false,
        message: 'Masukkan Base URL Custom API terlebih dahulu.',
      });
      return;
    }
    setTestingApi(true);
    setApiTestStatus(null);
    try {
      const res = await fetch('/api/providers/test-custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: customApiBaseUrl.trim(),
          apiKey: customApiKey.trim() || undefined,
          model: aiModel.trim() || 'gpt-4o-mini',
        }),
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      setApiTestStatus({
        ok: Boolean(data.ok),
        message: data.message || (data.ok ? 'Koneksi berhasil.' : 'Koneksi gagal.'),
      });
    } catch (err) {
      setApiTestStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Gagal menghubungi server.',
      });
    } finally {
      setTestingApi(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !targetUrl.trim()) {
      setErrorMsg('Nama proyek dan Target URL wajib diisi.');
      return;
    }
    if (aiProvider === 'custom-api' && !customApiBaseUrl.trim()) {
      setErrorMsg('Base URL wajib diisi jika menggunakan Custom API.');
      return;
    }
    if (pillars.length === 0) {
      setErrorMsg('Pilih minimal 1 dimensi pengujian.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      await onSave(
        {
          name: name.trim(),
          targetUrl: targetUrl.trim(),
          repoPath: repoPath.trim() || undefined,
          prdText: prdText.trim() || undefined,
          aiProvider,
          aiModel: aiModel.trim() || 'default',
          customApiBaseUrl: customApiBaseUrl.trim() || undefined,
          customApiKey: customApiKey.trim() || undefined,
          browserMode,
          cdpUrl: cdpUrl.trim() || 'http://127.0.0.1:9222',
          pillars,
          auth:
            authUsername.trim() || authPassword || loginUrl.trim()
              ? {
                  loginUrl: loginUrl.trim() || undefined,
                  username: authUsername.trim() || undefined,
                  password: authPassword || undefined,
                }
              : undefined,
        },
        editingProject?.id
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="setup-dialog-title"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center gap-2.5">
            <span className="wat-coord">CFG / PROJECT</span>
            <h1 id="setup-dialog-title" className="text-lg font-bold m-0">
              {editingProject ? 'Konfigurasi Proyek Pengujian' : 'Buat Proyek Pengujian Baru'}
            </h1>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="wat-btn-secondary text-sm"
          >
            Tutup
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded text-sm bg-red-950/60 border border-red-700 text-red-200" role="alert">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="proj-name" className="block text-sm font-medium mb-1">
              Nama Proyek / Aplikasi
            </label>
            <input
              id="proj-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Portal E-Commerce"
              className="wat-input text-sm"
            />
          </div>

          <div>
            <label htmlFor="proj-url" className="block text-sm font-medium mb-1">
              Target URL Website
            </label>
            <input
              id="proj-url"
              name="targetUrl"
              type="url"
              required
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="http://localhost:3000"
              className="wat-input text-sm font-mono"
            />
          </div>
        </div>

        <div>
          <label htmlFor="proj-repo" className="block text-sm font-medium mb-1">
            Folder Source Code Lokal (Opsional, 100% Read-Only untuk Analisis Route & Root Cause)
          </label>
          <input
            id="proj-repo"
            name="repoPath"
            type="text"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={repoPath}
            onChange={(e) => setRepoPath(e.target.value)}
            placeholder="D:/PROJECTS/WEB/nama-aplikasi"
            className="wat-input text-sm font-mono"
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="proj-prd" className="block text-sm font-medium">
              Instruksi Pengujian / Spesifikasi Fitur PRD (.md / Teks)
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="proj-prd-file"
                className="wat-btn-secondary text-xs inline-flex items-center cursor-pointer"
              >
                Upload File Instruksi (.md / .txt)
              </label>
              <input
                id="proj-prd-file"
                name="prdFile"
                type="file"
                accept=".md,.markdown,.txt,text/markdown,text/plain"
                multiple
                onChange={handleMarkdownFileUpload}
                className="sr-only"
              />
              {prdText && (
                <button
                  type="button"
                  onClick={() => {
                    setPrdText('');
                    setUploadedFileName('');
                  }}
                  className="wat-btn-secondary text-xs"
                >
                  Bersihkan
                </button>
              )}
            </div>
          </div>

          {uploadedFileName && (
            <div className="text-xs px-2.5 py-1.5 wat-subtle font-mono" role="status">
              File instruksi dimuat: <strong>{uploadedFileName}</strong> ({prdText.length} karakter)
            </div>
          )}

          <textarea
            id="proj-prd"
            name="prdText"
            rows={4}
            value={prdText}
            onChange={(e) => setPrdText(e.target.value)}
            placeholder="Upload file .md di atas atau ketik langsung daftar fitur, skenario pengujian, dan aturan bisnis..."
            className="wat-input text-sm font-mono"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="proj-provider" className="block text-sm font-medium mb-1">
              AI CLI / Custom API Provider
            </label>
            <select
              id="proj-provider"
              name="aiProvider"
              value={aiProvider}
              onChange={(e) => {
                setAiProvider(e.target.value as AIProviderType);
                setApiTestStatus(null);
              }}
              className="wat-input text-sm"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.available ? '[Ready]' : '[Belum Terdeteksi]'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="proj-mode" className="block text-sm font-medium mb-1">
              Mode Kontrol & Remote Browser
            </label>
            <select
              id="proj-mode"
              name="browserMode"
              value={browserMode}
              onChange={(e) => setBrowserMode(e.target.value as BrowserMode)}
              className="wat-input text-sm"
            >
              <option value="managed-headless">
                Managed Headless (Di Latar Belakang + Live Preview Dashboard)
              </option>
              <option value="managed-headed">
                Managed Visible Window (Buka Jendela Browser Terlihat Langsung)
              </option>
              <option value="cdp-attach">
                Remote Attach via CDP (Kendalikan Chrome/Edge Aktif Anda)
              </option>
            </select>
          </div>
        </div>

        {(aiProvider === 'custom-api' ||
          aiProvider === 'ollama' ||
          aiProvider === 'lmstudio') && (
          <fieldset className="wat-subtle p-3.5 space-y-3">
            <legend className="text-sm font-semibold px-1">
              {aiProvider === 'custom-api'
                ? 'Konfigurasi Custom AI API (OpenAI-Compatible)'
                : `Konfigurasi Endpoint & Model (${aiProvider.toUpperCase()})`}
            </legend>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label htmlFor="proj-custom-api-url" className="block text-xs font-medium mb-1">
                  API Base URL
                </label>
                <input
                  id="proj-custom-api-url"
                  name="customApiBaseUrl"
                  type="url"
                  required={aiProvider === 'custom-api'}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={customApiBaseUrl}
                  onChange={(e) => setCustomApiBaseUrl(e.target.value)}
                  placeholder={
                    aiProvider === 'ollama'
                      ? 'http://127.0.0.1:11434'
                      : aiProvider === 'lmstudio'
                        ? 'http://127.0.0.1:1234/v1'
                        : 'https://api.openai.com/v1 atau https://openrouter.ai/api/v1'
                  }
                  className="wat-input text-sm font-mono"
                />
              </div>

              <div>
                <label htmlFor="proj-ai-model" className="block text-xs font-medium mb-1">
                  Nama Model AI
                </label>
                <input
                  id="proj-ai-model"
                  name="aiModel"
                  type="text"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={aiModel === 'default' ? '' : aiModel}
                  onChange={(e) => setAiModel(e.target.value || 'default')}
                  placeholder={
                    aiProvider === 'ollama'
                      ? 'qwen2.5-coder:7b'
                      : 'gpt-4o-mini / deepseek-chat / claude-3.5-sonnet'
                  }
                  className="wat-input text-sm font-mono"
                />
              </div>
            </div>

            {aiProvider === 'custom-api' && (
              <div className="space-y-2">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="proj-custom-api-key" className="block text-xs font-medium">
                      API Key / Bearer Token (Opsional untuk proxy lokal tanpa auth)
                    </label>
                    <button
                      type="button"
                      aria-pressed={showApiKey}
                      onClick={() => setShowApiKey((prev) => !prev)}
                      className="text-xs underline bg-transparent border-0 p-0 cursor-pointer"
                      style={{ color: 'var(--accent-color)' }}
                    >
                      {showApiKey ? 'Sembunyikan' : 'Tampilkan'}
                    </button>
                  </div>
                  <input
                    id="proj-custom-api-key"
                    name="customApiKey"
                    type={showApiKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={customApiKey}
                    onChange={(e) => setCustomApiKey(e.target.value)}
                    placeholder="sk-..."
                    className="wat-input text-sm font-mono"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={testingApi}
                    onClick={handleTestCustomApi}
                    className="wat-btn-secondary text-xs"
                  >
                    {testingApi ? 'Menguji Koneksi...' : 'Uji Koneksi Custom API'}
                  </button>

                  {apiTestStatus && (
                    <span
                      role="status"
                      className={
                        apiTestStatus.ok
                          ? 'wat-chip-pass text-xs font-mono'
                          : 'wat-chip-crit text-xs font-mono'
                      }
                    >
                      {apiTestStatus.message}
                    </span>
                  )}
                </div>
              </div>
            )}
          </fieldset>
        )}

        {browserMode === 'cdp-attach' && (
          <div>
            <label htmlFor="proj-cdp" className="block text-sm font-medium mb-1">
              Chrome DevTools Protocol (CDP) Endpoint URL
            </label>
            <input
              id="proj-cdp"
              name="cdpUrl"
              type="url"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={cdpUrl}
              onChange={(e) => setCdpUrl(e.target.value)}
              placeholder="http://127.0.0.1:9222"
              className="wat-input text-sm font-mono"
            />
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Jalankan Chrome dengan flag: <code>chrome.exe --remote-debugging-port=9222</code>
            </p>
          </div>
        )}

        <fieldset className="wat-subtle p-3.5 space-y-3">
          <legend className="text-sm font-semibold px-1">
            Autentikasi & Auto-Login Aplikasi Target (Opsional)
          </legend>
          <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
            Isi kredensial akun uji di bawah ini agar sistem login otomatis sebelum menguji halaman terproteksi, atau gunakan tombol &quot;Rekam Sesi Login Manual&quot; di panel kiri jika aplikasi memakai OTP / SSO.
          </p>

          <div>
            <label htmlFor="proj-login-url" className="block text-xs font-medium mb-1">
              URL Halaman Login (Kosongkan jika sama dengan Target URL)
            </label>
            <input
              id="proj-login-url"
              name="loginUrl"
              type="url"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={loginUrl}
              onChange={(e) => setLoginUrl(e.target.value)}
              placeholder="http://localhost:3000/login"
              className="wat-input text-sm font-mono"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor="proj-auth-user" className="block text-xs font-medium mb-1">
                Username / Email Akun Tes
              </label>
              <input
                id="proj-auth-user"
                name="authUsername"
                type="text"
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={authUsername}
                onChange={(e) => setAuthUsername(e.target.value)}
                placeholder="tester@example.com"
                className="wat-input text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="proj-auth-pass" className="block text-xs font-medium">
                  Password Akun Tes
                </label>
                <button
                  type="button"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-xs underline bg-transparent border-0 p-0 cursor-pointer"
                  style={{ color: 'var(--accent-color)' }}
                >
                  {showPassword ? 'Sembunyikan' : 'Tampilkan'}
                </button>
              </div>
              <input
                id="proj-auth-pass"
                name="authPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Masukkan password akun tes"
                className="wat-input text-sm"
              />
            </div>
          </div>
        </fieldset>

        <div>
          <span className="block text-sm font-medium mb-2">
            5 Pilar Dimensi Pengujian Aktif
          </span>
          <div className="space-y-2">
            {ALL_PILLARS.map((pillar) => {
              const checked = pillars.includes(pillar.id);
              return (
                <label
                  key={pillar.id}
                  className="flex items-start gap-3 p-2.5 wat-subtle cursor-pointer text-sm"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => togglePillar(pillar.id)}
                    className="mt-1"
                  />
                  <div>
                    <div className="font-semibold">{pillar.label}</div>
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {pillar.desc}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-3 border-t" style={{ borderColor: 'var(--border-color)' }}>
          <button
            type="button"
            onClick={onClose}
            className="wat-btn-secondary text-sm"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="wat-btn-primary text-sm"
          >
            {submitting ? 'Menyimpan...' : 'Simpan Konfigurasi Proyek'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
