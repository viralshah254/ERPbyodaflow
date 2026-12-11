import { fetchApiBinary } from "@/lib/api/client";

/**
 * Print a PDF through the browser print dialog.
 * Uses a hidden iframe so the file is not downloaded.
 */
export async function printPdfBlob(
  blob: Blob,
  options?: { title?: string; onError?: (message: string) => void },
): Promise<boolean> {
  const title = options?.title?.trim() || "Document";
  const onError = options?.onError;
  try {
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

    const cleanup = () => {
      iframe.remove();
      URL.revokeObjectURL(url);
    };

    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      const triggerPrint = () => {
        try {
          const previousTitle = document.title;
          if (title) document.title = title;
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          window.setTimeout(() => {
            document.title = previousTitle;
          }, 1000);
          finish(true);
          window.setTimeout(cleanup, 60_000);
        } catch (error) {
          cleanup();
          onError?.(error instanceof Error ? error.message : "Could not print.");
          finish(false);
        }
      };

      iframe.onload = () => {
        window.setTimeout(triggerPrint, 400);
      };
      iframe.onerror = () => {
        cleanup();
        onError?.("Could not load the PDF for printing.");
        finish(false);
      };

      document.body.appendChild(iframe);
      iframe.src = url;

      // Firefox can miss onload for blob PDFs; retry once.
      window.setTimeout(() => {
        if (!settled) triggerPrint();
      }, 1200);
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
