import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const MAX_EXTRACTED_CHARACTERS = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 500;

export type ExtractedPage = {
  pageNumber: number;
  text: string;
};

export type ExtractionResult = {
  text: string;
  pageCount: number | null;
  pages: ExtractedPage[];
};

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

    const text = pages.map((page) =>
      `[Page ${page.pageNumber}]\n${page.text}`,
    ).join("\n\n").trim();

    if (!text.replace(/\[Page \d+\]/g, "").trim()) {
      throw new Error("No extractable text was found in this PDF.");
    }
    return { text, pageCount: pdf.numPages, pages };
  } finally {
    await pdf.destroy();
  }
}
