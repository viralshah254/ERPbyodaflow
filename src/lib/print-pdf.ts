import { fetchApiBinary } from "@/lib/api/client";

/** Upper bound for "copies of each" so a typo like 200 cannot flood the printer. */
export const MAX_PRINT_COPIES = 20;

export function clampCopies(copies: number): number {
  return Math.max(1, Math.min(MAX_PRINT_COPIES, Math.floor(copies) || 1));
}

/**
 * Join several PDFs into one print job, in the order given. Each source is
 * repeated `copies` times back to back (A, A, B, B …) so each customer's copies
 * come off the printer together.
 */
export async function mergePdfBlobs(blobs: Blob[], copies = 1): Promise<Blob> {
  const count = clampCopies(copies);
  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();
  const sources = await Promise.all(
    blobs.map(async (blob) =>
      PDFDocument.load(new Uint8Array(await blob.arrayBuffer()), {
        ignoreEncryption: true,
        updateMetadata: false,
      }),
    ),
  );
  for (const src of sources) {
    const indices = src.getPageIndices();
    // pdf-lib cannot add the same page object twice, so copy once per copy.
    for (let copy = 0; copy < count; copy += 1) {
      const pages = await out.copyPages(src, indices);
      for (const page of pages) out.addPage(page);
    }
  }
  const bytes = await out.save();
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}

/** Warm the pdf-lib chunk so the first merge does not wait on a download. */
export function preloadPdfMerge(): void {
  void import("pdf-lib").catch(() => undefined);
}

let activePrintFrame: { frame: HTMLIFrameElement; url: string } | null = null;

function clearActivePrintFrame() {
  if (!activePrintFrame) return;
  activePrintFrame.frame.remove();
  URL.revokeObjectURL(activePrintFrame.url);
  activePrintFrame = null;
}

/**
 * Print a PDF through the browser print dialog.
 * Uses a hidden iframe so the file is not downloaded. Opens the dialog exactly once.
 */
export async function printPdfBlob(
  blob: Blob,
  options?: { title?: string; onError?: (message: string) => void },
): Promise<boolean> {
  const title = options?.title?.trim() || "Document";
  const onError = options?.onError;
  try {
    // A new print replaces any frame left from the last one.
    clearActivePrintFrame();
    const typed =
      blob.type && blob.type.toLowerCase().includes("pdf")
        ? blob
        : new Blob([blob], { type: "application/pdf" });
    const url = URL.createObjectURL(typed);
    const iframe = document.createElement("iframe");
    iframe.setAttribute("title", title);
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText =
      "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none";
    const entry = { frame: iframe, url };
    activePrintFrame = entry;

    const cleanup = () => {
      if (activePrintFrame === entry) clearActivePrintFrame();
    };

    return await new Promise<boolean>((resolve) => {
      let triggered = false;
      let fallbackTimer: number | undefined;

      const triggerPrint = () => {
        if (triggered) return;
        triggered = true;
        window.clearTimeout(fallbackTimer);
        try {
          const previousTitle = document.title;
          document.title = title;
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          window.setTimeout(() => {
            document.title = previousTitle;
          }, 1000);
          // Keep the frame alive while the dialog may still be spooling; the next print replaces it.
          window.setTimeout(cleanup, 5 * 60_000);
          resolve(true);
        } catch (error) {
          cleanup();
          onError?.(error instanceof Error ? error.message : "Could not print.");
          resolve(false);
        }
      };

      iframe.onload = () => {
        // Give the PDF viewer a moment to render before printing.
        window.setTimeout(triggerPrint, 300);
      };
      iframe.onerror = () => {
        if (triggered) return;
        triggered = true;
        window.clearTimeout(fallbackTimer);
        cleanup();
        onError?.("Could not load the PDF for printing.");
        resolve(false);
      };

      document.body.appendChild(iframe);
      iframe.src = url;

      // Some browsers miss onload for blob PDFs; only then print from the fallback.
      fallbackTimer = window.setTimeout(triggerPrint, 4000);
    });
  } catch (error) {
    onError?.(error instanceof Error ? error.message : "Could not print.");
    return false;
  }
}

/** Fetch a PDF from the API and open the browser print dialog. */
export async function printPdfFromApi(
  path: string,
  options?: {
    title?: string;
    onError?: (message: string) => void;
    beforeFetch?: () => Promise<void>;
  },
): Promise<boolean> {
  try {
    if (options?.beforeFetch) await options.beforeFetch();
    const blob = await fetchApiBinary(path);
    if (!blob || blob.size === 0) {
      options?.onError?.("Could not load the PDF for printing.");
      return false;
    }
    return printPdfBlob(blob, options);
  } catch (error) {
    options?.onError?.(error instanceof Error ? error.message : "Could not print.");
    return false;
  }
}
