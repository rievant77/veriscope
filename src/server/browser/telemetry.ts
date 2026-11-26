import type { Page, Request, Response } from 'playwright';
import type { SlowRequestMetric } from '../../shared/types.js';

export interface NetworkErrorRecord {
  url: string;
  method: string;
  status: number;
  statusText: string;
  resourceType: string;
  responsePreview?: string;
}

export interface TelemetrySummary {
  consoleErrors: string[];
  consoleWarnings: string[];
  pageErrors: string[];
  networkErrors: NetworkErrorRecord[];
  slowRequests: SlowRequestMetric[];
  allRequests: SlowRequestMetric[];
  lastMainResponseHeaders: Record<string, string>;
}

export class PageTelemetryCollector {
  private consoleErrors: string[] = [];
  private consoleWarnings: string[] = [];
  private pageErrors: string[] = [];
  private networkErrors: NetworkErrorRecord[] = [];
  private allRequests: SlowRequestMetric[] = [];
  private requestTimings = new Map<Request, number>();
  private lastMainResponseHeaders: Record<string, string> = {};

  constructor(page: Page) {
    this.attach(page);
  }

  private attach(page: Page): void {
    page.on('console', (msg) => {
      const type = msg.type();
      const text = msg.text();
      if (type === 'error') {
        this.consoleErrors.push(text);
      } else if (type === 'warning') {
        this.consoleWarnings.push(text);
      }
    });

    page.on('pageerror', (err) => {
      this.pageErrors.push(err.stack || err.message || String(err));
    });

    page.on('request', (req) => {
      this.requestTimings.set(req, Date.now());
    });

    page.on('requestfailed', (req) => {
      const failure = req.failure();
      // Ignore benign aborted requests caused by fast navigation
      if (failure?.errorText?.includes('ERR_ABORTED')) return;
      this.networkErrors.push({
        url: req.url(),
        method: req.method(),
        status: 0,
        statusText: failure?.errorText || 'Request Failed',
        resourceType: req.resourceType(),
      });
    });

    page.on('response', async (res: Response) => {
      const req = res.request();
      const started = this.requestTimings.get(req) ?? Date.now();
      const durationMs = Math.max(1, Date.now() - started);
      const status = res.status();
      const resourceType = req.resourceType();

      if (resourceType === 'document' && req.isNavigationRequest()) {
        this.lastMainResponseHeaders = res.headers();
      }

      let sizeBytes = Number(res.headers()['content-length'] || 0);
      if (!sizeBytes) {
        try {
          const body = await res.body();
          sizeBytes = body.byteLength;
        } catch {
          sizeBytes = 0;
        }
      }

      this.allRequests.push({
        url: res.url(),
        method: req.method(),
        status,
        durationMs,
        sizeBytes,
        resourceType,
      });

      if (status >= 400) {
        let preview: string | undefined;
        try {
          const txt = await res.text();
          preview = txt.slice(0, 400);
        } catch {
          // Ignore
        }

        this.networkErrors.push({
          url: res.url(),
          method: req.method(),
          status,
          statusText: res.statusText(),
          resourceType,
          responsePreview: preview,
        });
      }
    });
  }

  getSummary(): TelemetrySummary {
    const slowRequests = [...this.allRequests]
      .filter((r) => r.durationMs >= 800 || r.sizeBytes >= 350_000)
      .sort((a, b) => b.durationMs - a.durationMs)
      .slice(0, 15);

    return {
      consoleErrors: [...this.consoleErrors, ...this.pageErrors],
      consoleWarnings: [...this.consoleWarnings],
      pageErrors: [...this.pageErrors],
      networkErrors: [...this.networkErrors],
      slowRequests,
      allRequests: [...this.allRequests],
      lastMainResponseHeaders: { ...this.lastMainResponseHeaders },
    };
  }
}
