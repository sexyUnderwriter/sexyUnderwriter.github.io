export function validateTranscriptions(data, scans) {
  if (data?.schemaVersion !== 1 || data.status !== "draft" || !Array.isArray(data.pages)) {
    throw new Error("Expected version 1 draft transcription data");
  }
  if (typeof data.reviewDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.reviewDate)) {
    throw new Error("Expected a recorded transcription review date");
  }
  if (data.pages.length !== scans.length) {
    throw new Error(`Expected reading text for all ${scans.length} scans; found ${data.pages.length}`);
  }
  const numbers = new Set(scans.map((scan) => scan.number));
  const pages = new Map();
  for (const page of data.pages) {
    if (!numbers.has(page.number) || pages.has(page.number)) {
      throw new Error(`Unknown or duplicate transcription scan: ${page.number}`);
    }
    if (typeof page.text !== "string" || !page.text.trim()) {
      throw new Error(`Empty reading text for scan ${page.number}`);
    }
    if (!["transcription", "description"].includes(page.kind) ||
        !["image-checked", "partial", "not-checked"].includes(page.comparison)) {
      throw new Error(`Invalid transcription kind or comparison for scan ${page.number}`);
    }
    if (page.sourceFile !== null && (typeof page.sourceFile !== "string" || !/^[a-z0-9-]+\.md$/.test(page.sourceFile))) {
      throw new Error(`Invalid draft source filename for scan ${page.number}`);
    }
    if (page.kind === "transcription" && !page.sourceFile) {
      throw new Error(`Missing draft source for scan ${page.number}`);
    }
    if (!Array.isArray(page.notes) || page.notes.some((note) => typeof note !== "string")) {
      throw new Error(`Invalid editorial notes for scan ${page.number}`);
    }
    pages.set(page.number, page);
  }
  return pages;
}
