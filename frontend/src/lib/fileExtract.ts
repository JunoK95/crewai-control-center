// Extract plain text from an uploaded file entirely in the browser, so the
// resulting Data node carries self-contained text (no server upload needed).
export async function extractText(file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf" || file.type === "application/pdf") {
    return extractPdf(file);
  }
  // Everything else (txt, md, csv, tsv, json, log, yaml, html, …) is read as text.
  return file.text();
}

async function extractPdf(file: File): Promise<string> {
  // Loaded on demand so pdf.js stays out of the main bundle.
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(
      content.items
        .map((it) => ("str" in it ? (it as { str: string }).str : ""))
        .join(" "),
    );
  }
  return pages.join("\n\n").trim();
}
