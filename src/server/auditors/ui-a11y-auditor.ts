import type { Page } from 'playwright';
import type { CreateFindingInput } from '../../shared/types.js';

/**
 * Audits UI responsiveness across Desktop (1280x800) and Mobile (390x844) viewports,
 * checking for horizontal scroll overflow, broken images, unlabeled form fields, and empty buttons.
 */
export async function auditUiAndAccessibility(
  page: Page,
  runId: string
): Promise<CreateFindingInput[]> {
  const findings: CreateFindingInput[] = [];
  const currentUrl = page.url();
  const originalViewport = page.viewportSize() ?? { width: 1280, height: 800 };

  try {
    // 1. Check broken images and accessibility labels on current viewport
    const domAudit = await page.evaluate(() => {
      const brokenImages = Array.from(document.querySelectorAll('img'))
        .filter((img) => {
          const src = img.getAttribute('src');
          if (!src) return true;
          return img.complete && img.naturalWidth === 0;
        })
        .map((img) => img.outerHTML.slice(0, 140));

      const unlabeledInputs = Array.from(
        document.querySelectorAll<HTMLInputElement>(
          'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea'
        )
      )
        .filter((el) => {
          const id = el.id;
          const hasForLabel = id
            ? Boolean(document.querySelector(`label[for="${CSS.escape(id)}"]`))
            : false;
          const hasParentLabel = Boolean(el.closest('label'));
          const hasAria =
            Boolean(el.getAttribute('aria-label')) ||
            Boolean(el.getAttribute('aria-labelledby'));
          const hasPlaceholder = Boolean(el.getAttribute('placeholder'));
          return !hasForLabel && !hasParentLabel && !hasAria && !hasPlaceholder;
        })
        .map((el) => el.outerHTML.slice(0, 140));

      const emptyButtons = Array.from(
        document.querySelectorAll('button, [role="button"]')
      )
        .filter((btn) => {
          const text = (btn.textContent || '').trim();
          const aria =
            btn.getAttribute('aria-label') ||
            btn.getAttribute('title') ||
            btn.getAttribute('aria-labelledby');
          return !text && !aria;
        })
        .map((btn) => btn.outerHTML.slice(0, 140));

      return { brokenImages, unlabeledInputs, emptyButtons };
    });

    if (domAudit.brokenImages.length > 0) {
      findings.push({
        runId,
        pillar: 'ui-security',
        severity: 'medium',
        title: `Broken Image Terdeteksi (${domAudit.brokenImages.length} elemen)`,
        description: `Ditemukan ${domAudit.brokenImages.length} elemen <img> yang gagal dimuat (naturalWidth === 0).`,
        expectedBehavior: 'Semua elemen gambar termuat dengan valid dan memiliki atribut alt',
        actualBehavior: `Gambar gagal dimuat: ${domAudit.brokenImages.join(', ')}`,
        url: currentUrl,
        stepsToReproduce: [`Buka ${currentUrl}`, 'Periksa elemen gambar yang rusak'],
        evidence: {
          consoleErrors: [],
          networkErrors: [],
          domSnippet: domAudit.brokenImages.join('\n'),
        },
        remediation:
          'Pastikan path asset gambar benar, file tersedia di folder public/static, dan tambahkan fallback/alt text.',
        aiFixPrompt: `Fix broken image elements on ${currentUrl}:\n${domAudit.brokenImages.join('\n')}\nVerify asset paths and add descriptive alt attributes.`,
      });
    }

    if (
      domAudit.unlabeledInputs.length > 0 ||
      domAudit.emptyButtons.length > 0
    ) {
      const snippets = [
        ...domAudit.unlabeledInputs,
        ...domAudit.emptyButtons,
      ].slice(0, 5);
      findings.push({
        runId,
        pillar: 'ui-security',
        severity: 'low',
        title: `Masalah Accessibility Form / Tombol Tanpa Label (${snippets.length} elemen)`,
        description:
          'Ditemukan field input atau tombol interaktif yang tidak memiliki label (<label>, aria-label, atau teks) sehingga menyulitkan screen reader dan pengujian otomatis.',
        expectedBehavior:
          'Setiap input form dan tombol memiliki accessible name (<label for="..."> atau aria-label)',
        actualBehavior: `Elemen tanpa label: ${snippets.join(' | ')}`,
        url: currentUrl,
        stepsToReproduce: [
          `Buka ${currentUrl}`,
          'Inspeksi elemen form dan tombol pada Accessibility tree',
        ],
        evidence: {
          consoleErrors: [],
          networkErrors: [],
          domSnippet: snippets.join('\n'),
        },
        remediation:
          'Tambahkan elemen <label for="..."> pada setiap input form dan aria-label atau teks pada tombol ikon.',
        aiFixPrompt: `Improve accessibility on ${currentUrl} by adding proper <label> or aria-label attributes to these elements:\n${snippets.join('\n')}`,
      });
    }

    // 2. Check Mobile Responsiveness (390x844 viewport) for Horizontal Overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(80);

    const mobileOverflow = await page.evaluate(() => {
      const docWidth = document.documentElement.scrollWidth;
      const winWidth = window.innerWidth;
      if (docWidth <= winWidth + 4) {
        return null;
      }

      const offending = Array.from(document.querySelectorAll<HTMLElement>('body *'))
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.right > winWidth + 4;
        })
        .slice(0, 4)
        .map(
          (el) =>
            `<${el.tagName.toLowerCase()} class="${el.className || ''}"> (width: ${Math.round(el.getBoundingClientRect().width)}px)`
        );

      return {
        docWidth,
        winWidth,
        offending,
      };
    });

    if (mobileOverflow) {
      findings.push({
        runId,
        pillar: 'ui-security',
        severity: 'medium',
        title: `Mobile Responsive Horizontal Overflow (${mobileOverflow.docWidth}px pada layar ${mobileOverflow.winWidth}px)`,
        description: `Saat diuji pada ukuran layar mobile (390x844), konten halaman melebar hingga ${mobileOverflow.docWidth}px dan menyebabkan scroll horizontal yang merusak tampilan mobile.`,
        expectedBehavior:
          'Lebar konten menyesuaikan viewport mobile (<= 390px) tanpa horizontal scroll bleed',
        actualBehavior: `Document scrollWidth = ${mobileOverflow.docWidth}px. Elemen pemicu: ${mobileOverflow.offending.join(', ')}`,
        url: currentUrl,
        stepsToReproduce: [
          `Buka ${currentUrl}`,
          'Ubah ukuran viewport browser ke Mobile (390x844)',
          'Geser layar ke kanan untuk melihat elemen yang keluar batas',
        ],
        evidence: {
          consoleErrors: [],
          networkErrors: [],
          domSnippet: mobileOverflow.offending.join('\n'),
        },
        remediation:
          'Gunakan max-width: 100%, flex-wrap, atau overflow-x: auto pada tabel/kontainer lebar agar responsif di layar ponsel.',
        aiFixPrompt: `Fix mobile horizontal overflow on ${currentUrl} (scrollWidth ${mobileOverflow.docWidth}px at 390px viewport). Offending elements:\n${mobileOverflow.offending.join('\n')}`,
      });
    }
  } finally {
    await page.setViewportSize(originalViewport).catch(() => {});
  }

  return findings;
}
