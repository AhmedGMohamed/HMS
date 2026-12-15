/**
 * Lazy pdfmake loader for the Patients module.
 *
 * The package `@digicole/pdfmake-rtl` ships **two** builds:
 *  - `index.js`           — Node CommonJS, exports the `PdfPrinter` class
 *  - `build/pdfmake.js`   — browser UMD bundle that sets `_global.pdfMake`
 *  - `build/vfs_fonts.js` — browser UMD IIFE that registers its VFS via
 *                            `_global.pdfMake.addVirtualFileSystem(vfs)` if
 *                            `pdfMake` is reachable on the global.
 *
 * For the renderer (Vite + Electron Chromium), the explicit URL
 * import of `build/pdfmake.js` is required — the HMS patch-package
 * patch covers only that file; a bare import resolves the unpatched
 * Node entry. We then read back `window.pdfMake` (set by the UMD wrapper).
 *
 * Vite's `optimizeDeps.esbuildOptions` is configured in
 * `vite.config.ts` to recognise `pdfmake` as a CJS dependency which
 * also gives us a working interop, but to keep things explicit we
 * import the bundle URL directly.
 *
 * The `loadPdfMake()` cache is module-level so:
 *  - first print trigger pays the ~150 KB lazy-chunk cost (one time)
 *  - subsequent prints return synchronously
 *  - RTL pre-processing is baked into the printer/process pipeline by
 *    `@digicole/pdfmake-rtl` itself (no per-call setup needed).
 */

export interface PdfMake {
  createPdf: (docDefinition: unknown) => PdfDocument
  addVirtualFileSystem: (vfs: Record<string, string>) => void
  addFonts: (fonts: Record<string, unknown>) => void
  setFonts: (fonts: Record<string, unknown>) => void
  fonts: Record<string, Record<string, string>>
  vfs?: Record<string, string>
}

interface PdfDocument {
  open: () => void
  download: (name?: string) => void
  print: () => void
  getBlob: (cb: (blob: Blob) => void) => void
  getBuffer: (cb: (buffer: ArrayBuffer) => void) => void
}

declare global {
  interface Window {
    pdfMake?: PdfMake,
    vfs?: Record<string, string>;
  }
}

const cache: { ready?: Promise<PdfMake> } = {}

export function loadPdfMake(): Promise<PdfMake> {
  if (cache.ready) return cache.ready

  cache.ready = (async () => {
    /* 1. Import the browser UMD bundle (sets window.pdfMake as a
          side-effect). The Vite-resolved URL lands on
          `build/pdfmake.js` per the package's `browser` field. */
    /* RTL digit-order and RTL line word-order fixes for Arabic PDFs
       ship via patch-package on this UMD bundle — see
       patches/@digicole+pdfmake-rtl+1.2.0.patch. The patch covers ONLY
       build/pdfmake.js (the explicit URL imported below); a bare
       "@digicole/pdfmake-rtl" import would resolve the UNPATCHED Node
       entry (index.js), so keep the explicit URL import. Full npm
       installs are required: postinstall runs patch-package
       (--ignore-scripts installs skip the patch and the
       pdfmakePatch.spec.ts guard fails). */
    await import(
      /* @vite-ignore */
      "@digicole/pdfmake-rtl/build/pdfmake.js"
    )

    /* 2. Import the vfs_fonts bundle. It side-effects:
          if (typeof _global.pdfMake !== 'undefined') {
            _global.pdfMake.addVirtualFileSystem(vfs);
          }
          so we MUST import it AFTER step 1. */
    await import(
      /* @vite-ignore */
      "@digicole/pdfmake-rtl/build/vfs_fonts.js"
    )

    const pdfMake = typeof window !== "undefined" ? window.pdfMake : undefined
    if (!pdfMake) {
      throw new Error(
        "[patients/pdfmake] window.pdfMake did not register after UMD load."
      )
    }

    if (typeof window !== "undefined" && typeof window.pdfMake !== "undefined") {
      window.pdfMake.vfs = { ...window.vfs };
      window.pdfMake.fonts = {
        "Roboto": {
          normal: "Roboto-Regular.ttf",
          bold: "Roboto-Medium.ttf",
          italics: "Roboto-Italic.ttf",
          bolditalics: "Roboto-MediumItalic.ttf"
        },
        "Nillima": {
          normal: "Nillima.ttf",
          bold: "Nillima.ttf",
          italics: "Nillima.ttf",
          bolditalics: "Nillima.ttf"
        },
        "Noto Sans": {
          normal: "NotoSansArabic-Regular.ttf",
          bold: "NotoSansArabic-Bold.ttf",
          italics: "NotoSansArabic-Bold.ttf",
          bolditalics: "NotoSansArabic-Bold.ttf"
        }
      };
    }
    return pdfMake
  })()

  return cache.ready
}

/** Test-only escape hatch — Vite hot-reloads occasionally leave us
 *  with a half-initialised cache. Resets the lazy promise so a
 *  re-mount triggers a fresh load. */
export function resetPdfMakeForTest() {
  cache.ready = undefined
}
