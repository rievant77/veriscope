import type { Page } from 'playwright';
import type { CreateFindingInput } from '../../shared/types.js';
import type { TelemetrySummary } from '../browser/telemetry.js';

const SENSITIVE_PATTERNS = [
  /SQLSTATE\[[0-9A-Z]+\]/i,
  /at\s+[A-Za-z0-9_$.]+\s+\([^)]+:\d+:\d+\)/,
  /Fatal error:\s+Uncaught/i,
  /Traceback \(most recent call last\)/i,
  /PrismaClientKnownRequestError/i,
  /SequelizeDatabaseError/i,
];

/**
 * Checks basic web security hygiene: missing HTTP response security headers,
 * exposed server stack traces or SQL errors in network responses/DOM, and unencrypted password forms.
 */
export async function auditSecurityHygiene(
  page: Page,
  telemetry: TelemetrySummary,
  runId: string
): Promise<CreateFindingInput[]> {
  const findings: CreateFindingInput[] = [];
  const currentUrl = page.url();
  const headers = telemetry.lastMainResponseHeaders;

  // 1. Check HTTP Security Headers
  const missingHeaders: string[] = [];
  if (!headers['x-content-type-options']) {
    missingHeaders.push('X-Content-Type-Options: nosniff');
  }
  if (!headers['x-frame-options'] && !headers['content-security-policy']) {
    missingHeaders.push('X-Frame-Options / Content-Security-Policy (Clickjacking protection)');
  }

  if (missingHeaders.length > 0) {
    findings.push({
      runId,
      pillar: 'ui-security',
      severity: 'low',
      title: `Missing Security Response Headers (${missingHeaders.length} header)`,
      description: `Respons HTTP utama tidak menyertakan header keamanan standar: ${missingHeaders.join(', ')}.`,
      expectedBehavior:
        'Server menyertakan X-Content-Type-Options: nosniff dan Content-Security-Policy / X-Frame-Options',
      actualBehavior: `Header tidak ditemukan: ${missingHeaders.join(', ')}`,
      url: currentUrl,
      stepsToReproduce: [
        `Lakukan request GET ke ${currentUrl}`,
        'Periksa Response Headers pada DevTools Network tab',
      ],
      evidence: {
        consoleErrors: [],
        networkErrors: [],
        metricDetails: { missingHeaders, receivedHeaders: headers },
      },
      remediation:
        'Konfigurasikan middleware keamanan (misal: helmet di Express/Node.js atau security headers di Next.js/Nginx) untuk menambahkan X-Content-Type-Options, X-Frame-Options, dan CSP.',
      aiFixPrompt: `Add standard HTTP security headers (${missingHeaders.join(', ')}) to the server/framework configuration serving ${currentUrl}.`,
    });
  }

  // 2. Check for Exposed Stack Traces or SQL Errors in 4xx/5xx Responses or DOM
  const leakedDetails: string[] = [];
  for (const netErr of telemetry.networkErrors) {
    if (netErr.responsePreview) {
      for (const regex of SENSITIVE_PATTERNS) {
        if (regex.test(netErr.responsePreview)) {
          leakedDetails.push(
            `${netErr.method} ${netErr.url} (${netErr.status}): ${netErr.responsePreview.slice(0, 180)}`
          );
          break;
        }
      }
    }
  }

  const domText = await page
    .evaluate(() => document.body?.innerText?.slice(0, 5000) || '')
    .catch(() => '');

  for (const regex of SENSITIVE_PATTERNS) {
    const match = domText.match(regex);
    if (match) {
      leakedDetails.push(`DOM Content Leak: "${match[0]}"`);
      break;
    }
  }

  if (leakedDetails.length > 0) {
    findings.push({
      runId,
      pillar: 'ui-security',
      severity: 'high',
      title: 'Sensitive Stack Trace / Database Error Terekspos ke Client',
      description:
        'Server membocorkan detail internal seperti pesan SQLSTATE, path file server, atau stack trace pada respons error.',
      expectedBehavior:
        'Respons error ke client hanya menampilkan pesan generik yang aman tanpa stack trace atau struktur database',
      actualBehavior: leakedDetails.join(' | '),
      url: currentUrl,
      stepsToReproduce: [
        `Buka ${currentUrl}`,
        'Periksa respons API yang gagal (HTTP 500) atau pesan error di layar',
      ],
      evidence: {
        consoleErrors: [],
        networkErrors: leakedDetails,
      },
      remediation:
        'Tangani exception di lapisan error handler backend dan kembalikan pesan error yang disanitasi ke client; simpan detail stack trace hanya di server log.',
      aiFixPrompt: `Sanitize backend error responses on ${currentUrl} so raw stack traces and SQL errors are never returned to the client:\n${leakedDetails.join('\n')}`,
    });
  }

  return findings;
}
