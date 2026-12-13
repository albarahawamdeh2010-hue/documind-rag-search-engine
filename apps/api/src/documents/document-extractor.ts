import { spawn } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const MAX_EXTRACTED_CHARACTERS = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 500;
const MAX_OCR_SIDECAR_BYTES = MAX_EXTRACTED_CHARACTERS;
const DEFAULT_OCR_TIMEOUT_MS = 120_000;

export type ExtractedPage = {
  pageNumber: number;
  text: string;
};

export type ExtractionResult = {
  text: string;
  pageCount: number | null;
  pages: ExtractedPage[];
};

export function parseOcrSidecar(
  sidecar: string,
  pageCount: number,
): ExtractedPage[] {
  const normalized = sidecar.replace(/\r\n?/g, "\n");
  const pageTexts = normalized.split("\f");
  if (pageCount > 1 && pageTexts.length === 1) {
    throw new Error("OCR output did not preserve page boundaries; refusing to create inaccurate page citations.");
  }

  return Array.from({ length: pageCount }, (_, index) => ({
    pageNumber: index + 1,
    text: (pageTexts[index] ?? "").replace(/\s+/g, " ").trim(),
  }));
}

function getOcrTimeoutMs(): number {
  const configured = Number(process.env.OCR_TIMEOUT_MS ?? DEFAULT_OCR_TIMEOUT_MS);
  if (!Number.isInteger(configured) || configured < 1_000 || configured > 300_000) {
    throw new Error("OCR_TIMEOUT_MS must be an integer between 1000 and 300000.");
  }
  return configured;
}

async function runOcrmyPdf(filePath: string, pageCount: number): Promise<ExtractedPage[]> {
  if (process.env.OCR_ENABLED !== "true") {
    throw new Error(
      "No extractable text was found in this PDF. To process scanned PDFs, install OCRmyPDF and Tesseract, then set OCR_ENABLED=true.",
    );
  }

  const directory = await mkdtemp(join(tmpdir(), "documind-ocr-"));
  const inputPath = join(directory, "input.pdf");
  const outputPath = join(directory, "searchable.pdf");
  const sidecarPath = join(directory, "ocr.txt");

  try {
    await copyFile(filePath, inputPath);
    const command = process.env.OCRMY_PDF_PATH?.trim() || "ocrmypdf";
    const timeoutMs = getOcrTimeoutMs();

    await new Promise<void>((resolvePromise, rejectPromise) => {
      const child = spawn(
        command,
        [
          "--skip-text",
          "--sidecar", sidecarPath,
          "--jobs", "1",
          "--tesseract-timeout", "30",
          "--max-image-mpixels", "50",
          "--skip-big", "20",
          "--output-type", "pdf",
          inputPath,
          outputPath,
        ],
        { shell: false, stdio: ["ignore", "ignore", "pipe"] },
      );

      let stderr = "";
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) rejectPromise(error);
        else resolvePromise();
      };

      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        finish(new Error(`OCR exceeded the ${timeoutMs} ms processing time limit.`));
      }, timeoutMs);

      child.stderr.on("data", (chunk: Buffer) => {
        if (stderr.length < 8_192) stderr += chunk.toString("utf8").slice(0, 8_192 - stderr.length);
      });
      child.once("error", (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") {
          finish(new Error("OCR is enabled but OCRmyPDF was not found. Install OCRmyPDF and Tesseract, or set OCRMY_PDF_PATH to the executable."));
        } else {
          finish(new Error(`Could not start OCRmyPDF: ${error.message}`));
        }
      });
      child.once("close", (code) => {
        if (code === 0) {
          finish();
        } else {
          finish(new Error(`OCRmyPDF failed with exit code ${code ?? "unknown"}.${stderr.trim() ? ` ${stderr.trim()}` : ""}`));
        }
      });
    });

    const sidecarStats = await stat(sidecarPath);
    if (sidecarStats.size > MAX_OCR_SIDECAR_BYTES) {
      throw new Error("OCR output exceeds the 5 MB processing limit.");
    }
    const sidecar = await readFile(sidecarPath, "utf8");
    const pages = parseOcrSidecar(sidecar, pageCount);
    const extractedCharacters = pages.reduce((total, page) => total + page.text.length, 0);
    if (extractedCharacters > MAX_EXTRACTED_CHARACTERS) {
      throw new Error("OCR output exceeds the 5 MB processing limit.");
    }
    if (!pages.some((page) => page.text.length > 0)) {
      throw new Error("OCR completed but did not recognize readable text in this PDF.");
    }
    return pages;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function extractDocument(
  filePath: string,
  mimeType: string,
): Promise<ExtractionResult> {
  const file = await readFile(filePath);

  if (mimeType === "text/plain") {
    if (file.includes(0)) {
      throw new Error("Text documents cannot contain null bytes.");
    }
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(file);
    } catch {
      throw new Error("The text document must use valid UTF-8 encoding.");
    }
    if (!text.trim()) throw new Error("The uploaded document contains no text.");
    if (text.length > MAX_EXTRACTED_CHARACTERS) {
      throw new Error("The extracted document text exceeds the 5 MB processing limit.");
    }
    return {
      text: text.replace(/\r\n?/g, "\n"),
      pageCount: null,
      pages: [],
    };
  }

  if (mimeType !== "application/pdf") {
    throw new Error("Only PDF and plain-text documents are supported.");
  }
  if (file.length < 5 || file.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("The uploaded file is not a valid PDF document.");
  }

  const loadingTask = getDocument({
    data: new Uint8Array(file),
    useSystemFonts: true,
    isEvalSupported: false,
  });
  const pdf = await loadingTask.promise;
  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new Error(`PDFs cannot exceed ${MAX_PDF_PAGES} pages.`);
    }
    const pages: ExtractedPage[] = [];
    let extractedCharacters = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageText = content.items
        .filter((item): item is typeof item & { str: string } => "str" in item)
        .map((item) => item.str)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      extractedCharacters += pageText.length;
      if (extractedCharacters > MAX_EXTRACTED_CHARACTERS) {
        throw new Error("The extracted document text exceeds the 5 MB processing limit.");
      }
      pages.push({ pageNumber, text: pageText });
      page.cleanup();
    }

    if (!pages.some((page) => page.text.length > 0)) {
      const ocrPages = await runOcrmyPdf(filePath, pdf.numPages);
      const text = ocrPages.map((page) => `[Page ${page.pageNumber}]\n${page.text}`).join("\n\n").trim();
      return { text, pageCount: pdf.numPages, pages: ocrPages };
    }

    const text = pages.map((page) =>
      `[Page ${page.pageNumber}]\n${page.text}`,
    ).join("\n\n").trim();

    return { text, pageCount: pdf.numPages, pages };
  } finally {
    await pdf.destroy();
  }
}
