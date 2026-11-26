import {
  chromium,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
} from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthCredentials, BrowserMode } from '../../shared/types.js';

export interface AutoLoginResult {
  attempted: boolean;
  filledUsername: boolean;
  filledPassword: boolean;
  submitted: boolean;
  finalUrl: string;
}

export interface BrowserControllerOptions {
  mode: BrowserMode;
  cdpUrl?: string;
  storageStatePath?: string;
  viewport?: { width: number; height: number };
}

export class BrowserController {
  private options: BrowserControllerOptions;
  private browser?: Browser;
  private context?: BrowserContext;
  private page?: Page;
  private isCdpAttached = false;
  private cdpSession?: CDPSession;
  private screencastFallbackTimer?: ReturnType<typeof setInterval>;
  private screencastActive = false;

  constructor(options: BrowserControllerOptions) {
    this.options = options;
  }

  async launch(): Promise<Page> {
    const viewport = this.options.viewport ?? { width: 1280, height: 800 };

    if (this.options.mode === 'cdp-attach') {
      const cdpEndpoint = this.options.cdpUrl || 'http://127.0.0.1:9222';
      try {
        this.browser = await chromium.connectOverCDP(cdpEndpoint, {
          timeout: 6000,
        });
        this.isCdpAttached = true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(
          `Gagal terhubung ke browser melalui CDP di ${cdpEndpoint} (${msg}). ` +
            `Pastikan Chrome/Edge dibuka dengan flag: chrome.exe --remote-debugging-port=9222`
        );
      }

      const existingContexts = this.browser.contexts();
      this.context =
        existingContexts[0] ?? (await this.browser.newContext({ viewport }));
      const existingPages = this.context.pages();
      this.page = existingPages[0] ?? (await this.context.newPage());
      return this.page;
    }

    const headless = this.options.mode === 'managed-headless';
    this.browser = await this.launchManagedChromium(headless);

    const hasStorageState =
      this.options.storageStatePath &&
      fs.existsSync(this.options.storageStatePath);

    this.context = await this.browser.newContext({
      viewport,
      storageState: hasStorageState ? this.options.storageStatePath : undefined,
      ignoreHTTPSErrors: true,
    });

    this.page = await this.context.newPage();
    return this.page;
  }

  private async launchManagedChromium(headless: boolean): Promise<Browser> {
    const channels: Array<'chrome' | 'msedge' | undefined> = [
      'chrome',
      'msedge',
      undefined,
    ];
    let lastError: unknown;

    for (const channel of channels) {
      try {
        return await chromium.launch({
          headless,
          channel,
          args: ['--disable-dev-shm-usage', '--no-first-run'],
        });
      } catch (err) {
        lastError = err;
      }
    }

    throw new Error(
      `Tidak dapat meluncurkan browser Chromium/Chrome/Edge lokal: ${
        lastError instanceof Error ? lastError.message : String(lastError)
      }`
    );
  }

  async navigateWithPreflight(url: string, timeoutMs = 15_000): Promise<void> {
    if (!this.page) {
      throw new Error('Browser belum diluncurkan. Panggil launch() terlebih dahulu.');
    }

    try {
      const response = await this.page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      });
      if (!response && !url.startsWith('data:')) {
        throw new Error(`Tidak ada respons HTTP dari ${url}`);
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Target URL "${url}" tidak dapat diakses (${detail}). Pastikan server aplikasi web target sedang berjalan.`
      );
    }
  }

  async captureScreenshotDataUrl(saveFilePath?: string): Promise<string> {
    if (!this.page) return '';
    try {
      const buffer = await this.page.screenshot({
        type: 'jpeg',
        quality: 75,
        fullPage: false,
      });
      if (saveFilePath) {
        fs.mkdirSync(path.dirname(saveFilePath), { recursive: true });
        fs.writeFileSync(saveFilePath, buffer);
      }
      return `data:image/jpeg;base64,${buffer.toString('base64')}`;
    } catch {
      return '';
    }
  }

  async saveStorageState(filePath: string): Promise<void> {
    if (!this.context) return;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    await this.context.storageState({ path: filePath });
  }

  /**
   * Streams real-time JPEG frames via Chrome DevTools Protocol (Page.startScreencast)
   * so users see live cursor movement, typing, animations, and page updates in real time.
   */
  async startLiveScreencast(
    onFrame: (dataUrl: string, url: string) => void
  ): Promise<void> {
    if (!this.page || !this.context || this.screencastActive) return;
    this.screencastActive = true;

    let lastEmittedAt = 0;
    try {
      this.cdpSession = await this.context.newCDPSession(this.page);
      this.cdpSession.on(
        'Page.screencastFrame',
        async (event: { data: string; sessionId: number }) => {
          try {
            await this.cdpSession?.send('Page.screencastFrameAck', {
              sessionId: event.sessionId,
            });
          } catch {
            // Session may already be closed
          }
          const now = Date.now();
          if (now - lastEmittedAt < 75) return; // Cap ~13 FPS to keep UI smooth
          lastEmittedAt = now;
          if (event.data && this.page && !this.page.isClosed()) {
            onFrame(`data:image/jpeg;base64,${event.data}`, this.page.url());
          }
        }
      );

      await this.cdpSession.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 65,
        maxWidth: 1280,
        maxHeight: 800,
        everyNthFrame: 1,
      });
    } catch {
      // Graceful fallback to periodic screenshots if CDP screencast is unavailable
      this.screencastFallbackTimer = setInterval(async () => {
        if (!this.page || this.page.isClosed()) return;
        const shot = await this.captureScreenshotDataUrl();
        if (shot) onFrame(shot, this.page.url());
      }, 450);
    }
  }

  async stopLiveScreencast(): Promise<void> {
    this.screencastActive = false;
    if (this.screencastFallbackTimer) {
      clearInterval(this.screencastFallbackTimer);
      this.screencastFallbackTimer = undefined;
    }
    if (this.cdpSession) {
      try {
        await this.cdpSession.send('Page.stopScreencast');
      } catch {
        // Ignore if already stopped
      }
      try {
        await this.cdpSession.detach();
      } catch {
        // Ignore
      }
      this.cdpSession = undefined;
    }
  }

  /**
   * Automatically navigates to the login URL (if specified), locates username/email
   * and password inputs, fills credentials, and submits the login form.
   */
  async performAutoLogin(auth?: AuthCredentials): Promise<AutoLoginResult> {
    if (!this.page || !auth || (!auth.username && !auth.password)) {
      return {
        attempted: false,
        filledUsername: false,
        filledPassword: false,
        submitted: false,
        finalUrl: this.page?.url() || '',
      };
    }

    if (auth.loginUrl) {
      await this.navigateWithPreflight(auth.loginUrl);
    }

    let filledUsername = false;
    let filledPassword = false;
    let submitted = false;

    if (auth.username) {
      const userCandidates = [
        auth.usernameField,
        'input[type="email"]',
        'input[name*="email" i]',
        'input[name*="user" i]',
        'input[name*="login" i]',
        'input[id*="email" i]',
        'input[id*="user" i]',
        'input[autocomplete="username"]',
        'input[autocomplete="email"]',
        'input[type="text"]',
      ].filter(Boolean) as string[];

      for (const selector of userCandidates) {
        const loc = this.page.locator(selector).first();
        if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => false))) {
          await loc.fill(auth.username, { timeout: 4000 });
          filledUsername = true;
          break;
        }
      }
    }

    if (auth.password) {
      const passCandidates = [
        auth.passwordField,
        'input[type="password"]',
        'input[name*="pass" i]',
        'input[id*="pass" i]',
      ].filter(Boolean) as string[];

      for (const selector of passCandidates) {
        const loc = this.page.locator(selector).first();
        if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => false))) {
          await loc.fill(auth.password, { timeout: 4000 });
          filledPassword = true;
          break;
        }
      }
    }

    if (filledUsername || filledPassword) {
      const submitCandidates = [
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("Login")',
        'button:has-text("Log in")',
        'button:has-text("Sign in")',
        'button:has-text("Masuk")',
      ];

      for (const selector of submitCandidates) {
        const btn = this.page.locator(selector).first();
        if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
          await btn.click({ timeout: 5000 }).catch(() => {});
          submitted = true;
          break;
        }
      }

      if (!submitted) {
        await this.page.keyboard.press('Enter').catch(() => {});
        submitted = true;
      }

      await this.page.waitForLoadState('domcontentloaded', { timeout: 6000 }).catch(() => {});
      await this.page.waitForTimeout(350);
    }

    return {
      attempted: true,
      filledUsername,
      filledPassword,
      submitted,
      finalUrl: this.page.url(),
    };
  }

  /**
   * Opens a visible (headed) browser window so the user can manually log in
   * (supporting OTP, 2FA, SSO/OAuth, CAPTCHA handled by the human user),
   * and saves the authenticated cookies + localStorage to `storageStatePath`.
   */
  static async recordInteractiveLoginSession(
    loginUrl: string,
    storageStatePath: string,
    maxWaitMs = 120_000
  ): Promise<{ saved: boolean; storageStatePath: string; finalUrl: string }> {
    const controller = new BrowserController({
      mode: 'managed-headed',
      storageStatePath,
    });

    const page = await controller.launch();
    try {
      await controller.navigateWithPreflight(loginUrl);

      // Inject a floating top toolbar button so the user can save & finish with 1 click
      await page.exposeFunction('__watSaveLoginSession', async () => {
        await controller.saveStorageState(storageStatePath);
      });

      const injectBanner = async () => {
        await page
          .evaluate(() => {
            if (document.getElementById('wat-login-recorder-bar')) return;
            const bar = document.createElement('div');
            bar.id = 'wat-login-recorder-bar';
            bar.style.cssText =
              'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#0f172a;color:#f8fafc;padding:10px 16px;display:flex;justify-content:space-between;align-items:center;font-family:system-ui,sans-serif;font-size:13px;border-bottom:2px solid #38bdf8;box-shadow:0 4px 12px rgba(0,0,0,0.4);';
            bar.innerHTML = `
              <div><strong>Web-App-Tester:</strong> Silakan login ke aplikasi Anda. Setelah berhasil masuk, klik tombol simpan di kanan.</div>
              <button id="wat-finish-login-btn" type="button" style="background:#0284c7;color:#fff;border:none;padding:8px 14px;border-radius:4px;font-weight:700;cursor:pointer;">
                Simpan Sesi Login & Tutup
              </button>
            `;
            document.body.appendChild(bar);
            document
              .getElementById('wat-finish-login-btn')
              ?.addEventListener('click', async () => {
                const win = window as unknown as {
                  __watSaveLoginSession?: () => Promise<void>;
                };
                if (win.__watSaveLoginSession) {
                  await win.__watSaveLoginSession();
                }
                window.close();
              });
          })
          .catch(() => {});
      };

      await injectBanner();
      page.on('load', () => {
        injectBanner().catch(() => {});
      });

      // Wait until the user closes the window or clicks "Simpan Sesi Login & Tutup"
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => resolve(), maxWaitMs);
        page.on('close', () => {
          clearTimeout(timer);
          resolve();
        });
      });

      const finalUrl = page.isClosed() ? loginUrl : page.url();
      await controller.saveStorageState(storageStatePath).catch(() => {});
      return {
        saved: fs.existsSync(storageStatePath),
        storageStatePath,
        finalUrl,
      };
    } finally {
      await controller.close();
    }
  }

  getPage(): Page | undefined {
    return this.page;
  }

  async close(): Promise<void> {
    await this.stopLiveScreencast();
    try {
      if (this.isCdpAttached) {
        // Disconnect without killing the user's open Chrome browser
        await this.browser?.close();
      } else {
        await this.context?.close();
        await this.browser?.close();
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
