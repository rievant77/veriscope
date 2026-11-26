import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import { BrowserController } from '../src/server/browser/controller.js';
import { PageTelemetryCollector } from '../src/server/browser/telemetry.js';
import { auditPagePerformance } from '../src/server/auditors/performance-auditor.js';
import { auditUiAndAccessibility } from '../src/server/auditors/ui-a11y-auditor.js';
import { auditSecurityHygiene } from '../src/server/auditors/security-auditor.js';

describe('5-Pillar Speed, UI/Responsive & Security Auditors', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/broken-image.png') {
        res.writeHead(404);
        res.end();
        return;
      }

      if (req.url === '/api/leak') {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('SQLSTATE[42S02]: Base table or view not found at /var/www/app/db.php:42');
        return;
      }

      // Intentionally omit security headers like X-Content-Type-Options and CSP
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!DOCTYPE html>
<html>
<head><title>Defective App</title></head>
<body style="margin:0;">
  <div style="width: 1600px; background: red;">Wide banner causing mobile horizontal overflow</div>
  <img src="/broken-image.png" />
  <form>
    <input type="text" name="unlabeled_field" />
    <button type="button"></button>
  </form>
  <script>fetch('/api/leak');</script>
</body>
</html>`);
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('collects Core Web Vitals performance report and detects UI overflow, broken images, missing labels, and security issues', async () => {
    const controller = new BrowserController({ mode: 'managed-headless' });
    const page = await controller.launch();
    const telemetry = new PageTelemetryCollector(page);

    try {
      await controller.navigateWithPreflight(baseUrl);
      await page.waitForTimeout(200);

      // 1. Performance Auditor
      const { report: perfReport } = await auditPagePerformance(
        page,
        telemetry.getSummary(),
        'run-test-1'
      );
      expect(perfReport.ttfbMs).toBeGreaterThanOrEqual(0);
      expect(perfReport.domCompleteMs).toBeGreaterThanOrEqual(0);
      expect(perfReport.score).toBeGreaterThan(0);
      expect(perfReport.score).toBeLessThanOrEqual(100);

      // 2. UI, Mobile Responsiveness & Accessibility Auditor
      const uiFindings = await auditUiAndAccessibility(page, 'run-test-1');
      expect(uiFindings.some((f) => f.title.toLowerCase().includes('overflow'))).toBe(true);
      expect(uiFindings.some((f) => f.title.toLowerCase().includes('image'))).toBe(true);
      expect(uiFindings.some((f) => f.title.toLowerCase().includes('accessibility') || f.title.toLowerCase().includes('label'))).toBe(true);

      // 3. Security Hygiene Auditor
      const secFindings = await auditSecurityHygiene(
        page,
        telemetry.getSummary(),
        'run-test-1'
      );
      expect(secFindings.some((f) => f.title.toLowerCase().includes('header'))).toBe(true);
      expect(secFindings.some((f) => f.title.toLowerCase().includes('stack trace') || f.title.toLowerCase().includes('sqlstate') || f.title.toLowerCase().includes('sensitive'))).toBe(true);
    } finally {
      await controller.close();
    }
  });
});
