import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import type { BrowserMode } from '../../shared/types.js';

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

  getPage(): Page | undefined {
    return this.page;
  }

  async close(): Promise<void> {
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
