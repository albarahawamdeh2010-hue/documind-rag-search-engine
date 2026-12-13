import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatBytes } from "./format-bytes";

type Health = {
  status: "ok" | "degraded";
  database: "connected" | "not_configured" | "unavailable";
  timestamp: string;
};

type SearchResult = {
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number | null;
  startOffset: number;
  endOffset: number;
  tokenCount: number;
  snippet: string;
  score: number;
};

type AnswerResponse = {
  answer: string;
  abstained: boolean;
  retrievalMode: "keyword" | "hybrid";
  citations: Array<{
    number: number;
    chunkId: string;
    documentId: string;
    documentName: string;
    pageNumber: number | null;
    startOffset: number;
    endOffset: number;
    excerpt: string;
  }>;
};

type DocumentSummary = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number | null;
  chunkCount: number;
  createdAt: string;
};

const apiBase = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3001/api";

function cleanSnippet(value: string): string {
  return value.replaceAll("<b>", "").replaceAll("</b>", "");
}

export default function App() {
  const formRef = useRef<HTMLFormElement>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [message, setMessage] = useState("Checking API connection…");
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchMode, setSearchMode] = useState<"keyword" | "hybrid" | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState("");
  const [question, setQuestion] = useState("");
  const [answerResult, setAnswerResult] = useState<AnswerResponse | null>(null);
  const [asking, setAsking] = useState(false);
  const [answerMessage, setAnswerMessage] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [documentActionMessage, setDocumentActionMessage] = useState("");

  async function loadDocuments(): Promise<void> {
    const response = await fetch(`${apiBase}/documents`);
    if (!response.ok) throw new Error("Could not load documents.");
    setDocuments((await response.json()) as DocumentSummary[]);
  }

  useEffect(() => {
    const controller = new AbortController();

    fetch(`${apiBase}/health`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`API returned ${response.status}`);
        return (await response.json()) as Health;
      })
      .then((result) => {
        setHealth(result);
        setMessage("API is responding");
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setMessage("API is not reachable. Start the API server and refresh.");
      });

    loadDocuments().catch(() => undefined);
    return () => controller.abort();
  }, []);

  async function handleSearch(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (searchQuery.trim().length < 2) {
      setSearchMessage("Enter at least two characters to search.");
      return;
    }
    setSearching(true);
    setSearchMessage("");
    try {
      const response = await fetch(`${apiBase}/search`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: searchQuery, limit: 8 }),
      });
      const payload = (await response.json()) as {
        mode?: "keyword" | "hybrid";
        results?: SearchResult[];
        message?: string;
      };
      if (!response.ok) throw new Error(payload.message ?? "Search failed.");
      setSearchResults(payload.results ?? []);
      setSearchMode(payload.mode ?? "keyword");
      setSearchMessage(
        payload.results?.length
          ? `Found ${payload.results.length} matching passages.`
          : "No matching passages found. Try different keywords.",
      );
    } catch (error) {
      setSearchMessage(error instanceof Error ? error.message : "Search failed.");
      setSearchResults([]);
      setSearchMode(null);
    } finally {
      setSearching(false);
    }
  }

  async function handleDelete(documentId: string): Promise<void> {
    if (confirmDeleteId !== documentId) {
      setConfirmDeleteId(documentId);
      setDocumentActionMessage("Select Confirm delete to remove this document and its indexed chunks.");
      return;
    }
    setDeletingId(documentId);
    setDocumentActionMessage("");
    try {
      const response = await fetch(`${apiBase}/documents/${documentId}`, { method: "DELETE" });
      const payload = (await response.json()) as { message?: string; originalFileRemoved?: boolean };
      if (!response.ok) throw new Error(payload.message ?? "Could not delete document.");
      setConfirmDeleteId(null);
      setDocumentActionMessage(
        payload.originalFileRemoved === false
          ? "Document and chunks deleted, but the original file could not be removed."
          : "Document and indexed chunks deleted.",
      );
      await loadDocuments();
    } catch (error) {
      setDocumentActionMessage(error instanceof Error ? error.message : "Could not delete document.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleAsk(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (question.trim().length < 2) {
      setAnswerMessage("Enter a question with at least two characters.");
      return;
    }
    setAsking(true);
    setAnswerMessage("");
    setAnswerResult(null);
    try {
      const response = await fetch(`${apiBase}/answers`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, limit: 8 }),
      });
      const payload = (await response.json()) as AnswerResponse | { message?: string };
      if (!response.ok) {
        throw new Error("message" in payload ? payload.message ?? "Answer generation failed." : "Answer generation failed.");
      }
      setAnswerResult(payload as AnswerResponse);
    } catch (error) {
      setAnswerMessage(error instanceof Error ? error.message : "Answer generation failed.");
    } finally {
      setAsking(false);
    }
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!selectedFile) {
      setUploadMessage("Choose a PDF or TXT file first.");
      return;
    }

    setUploading(true);
    setUploadMessage("Uploading and extracting text…");
    const body = new FormData();
    body.append("file", selectedFile);

    try {
      const response = await fetch(`${apiBase}/documents/upload`, {
        method: "POST",
        body,
      });
      const result = (await response.json()) as DocumentSummary | { message?: string };
      if (!response.ok) {
        const errorMessage = "message" in result ? result.message : undefined;
        throw new Error(errorMessage ?? "Upload failed. Please try again.");
      }
      setSelectedFile(null);
      formRef.current?.reset();
      setUploadMessage("Document uploaded and text extracted successfully.");
      await loadDocuments();
    } catch (error) {
      setUploadMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <main className="shell">
      <nav className="topbar">
        <a className="brand" href="/" aria-label="DocuMind home">
          <span className="brand-mark">D</span>
          <span>DocuMind</span>
        </a>
        <span className="stage">DEVELOPMENT PREVIEW</span>
      </nav>

      <section className="hero">
        <p className="eyebrow">DOCUMENT INTELLIGENCE WORKSPACE</p>
        <h1>Find the evidence.<br /><span>Understand the context.</span></h1>
        <p className="intro">
          Upload PDF and text documents. DocuMind extracts their text and stores
          document metadata so the content can become searchable in later stages.
        </p>
        <div className="status-card" role="status">
          <span className={health?.status === "ok" ? "status-dot online" : "status-dot"} />
          <div>
            <strong>{message}</strong>
            <p>Database: {health?.database.replaceAll("_", " ") ?? "not checked"}</p>
          </div>
        </div>
      </section>

      <section className="workspace" aria-labelledby="upload-title">
        <div className="section-heading">
          <p className="eyebrow">MILESTONE 1 · DOCUMENT INGESTION</p>
          <h2 id="upload-title">Add a document</h2>
          <p className="section-description">
            Supported formats: PDF and UTF-8 TXT. Maximum file size: 10 MB.
          </p>
        </div>
        <form ref={formRef} className="upload-panel" onSubmit={handleUpload}>
          <label className="file-picker">
            <span className="file-picker-title">
              {selectedFile ? selectedFile.name : "Choose a PDF or TXT file"}
            </span>
            <span className="file-picker-hint">
              {selectedFile ? formatBytes(selectedFile.size) : "Your original file is stored locally by the API during development."}
            </span>
            <input
              type="file"
              accept=".pdf,.txt,application/pdf,text/plain"
              onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <button className="upload-button" type="submit" disabled={!selectedFile || uploading}>
            {uploading ? "Processing…" : "Upload document"}
          </button>
          {uploadMessage && <p className="upload-message" role="status">{uploadMessage}</p>}
        </form>
      </section>

      <section className="search-section" aria-labelledby="search-title">
        <div className="section-heading">
          <p className="eyebrow">EVIDENCE RETRIEVAL</p>
          <h2 id="search-title">Search your documents</h2>
          <p className="section-description">
            Search indexed passages with PostgreSQL full-text ranking. Configure local Ollama embeddings to enable hybrid keyword and semantic retrieval.
          </p>
        </div>
        <form className="search-form" onSubmit={handleSearch}>
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Ask a question or enter keywords…"
            aria-label="Search documents"
          />
          <button className="upload-button" type="submit" disabled={searching || searchQuery.trim().length < 2}>
            {searching ? "Searching…" : "Search"}
          </button>
        </form>
        {searchMessage && <p className="search-message" role="status">{searchMessage}{searchMode ? ` · ${searchMode} retrieval` : ""}</p>}
        {searchResults.length > 0 && (
          <div className="search-results">
            {searchResults.map((result) => (
              <article className="search-result" key={result.chunkId}>
                <div className="search-result-source">
                  <strong>{result.documentName}</strong>
                  <span>{result.pageNumber === null ? "Text document" : `Page ${result.pageNumber}`}</span>
                </div>
                <p>{cleanSnippet(result.snippet)}</p>
                <span className="search-result-meta">{result.tokenCount} words · source offsets {result.startOffset}–{result.endOffset}</span>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="answer-section" aria-labelledby="answer-title">
        <div className="section-heading">
          <p className="eyebrow">GROUNDED QUESTION ANSWERING</p>
          <h2 id="answer-title">Ask with source evidence</h2>
          <p className="section-description">
            Uses a locally running Ollama chat model and retrieved passages. Answers without valid source citations are withheld.
          </p>
        </div>
        <form className="search-form" onSubmit={handleAsk}>
          <input
            type="text"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask a question about your uploaded documents…"
            aria-label="Ask a question about your documents"
          />
          <button className="upload-button" type="submit" disabled={asking || question.trim().length < 2}>
            {asking ? "Generating…" : "Ask DocuMind"}
          </button>
        </form>
        {answerMessage && <p className="search-message" role="status">{answerMessage}</p>}
        {answerResult && (
          <article className="answer-card" aria-live="polite">
            <div className="answer-heading">
              <strong>{answerResult.abstained ? "Insufficient verified evidence" : "Answer"}</strong>
              <span>{answerResult.retrievalMode} retrieval</span>
            </div>
            <p>{answerResult.answer}</p>
            {answerResult.citations.length > 0 && (
              <div className="answer-citations">
                <strong>Sources</strong>
                {answerResult.citations.map((citation) => (
                  <div className="answer-citation" key={citation.chunkId}>
                    <span>[{citation.number}] {citation.documentName}{citation.pageNumber === null ? "" : ` · Page ${citation.pageNumber}`}</span>
                    <p>{citation.excerpt}</p>
                    <small>Source offsets {citation.startOffset}–{citation.endOffset}</small>
                  </div>
                ))}
              </div>
            )}
          </article>
        )}
      </section>

      <section className="documents-section" aria-labelledby="documents-title">
        <div className="section-heading">
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h2 id="documents-title">Uploaded documents</h2>
        </div>
        {documents.length === 0 ? (
          <div className="empty-state">
            <strong>No documents yet</strong>
            <p>Uploaded documents will appear here after successful text extraction.</p>
          </div>
        ) : (
          <div className="document-list">
            {documents.map((document) => (
              <article className="document-row" key={document.id}>
                <span className="document-icon">{document.mimeType === "application/pdf" ? "PDF" : "TXT"}</span>
                <div className="document-details">
                  <strong>{document.originalName}</strong>
                  <p>
                    {formatBytes(document.sizeBytes)}
                    {document.pageCount === null ? "" : ` · ${document.pageCount} pages`}{` · ${document.chunkCount} chunks`}
                  </p>
                </div>
                <time dateTime={document.createdAt}>
                  {new Date(document.createdAt).toLocaleDateString()}
                </time>
                {confirmDeleteId === document.id ? (
                  <div className="delete-actions">
                    <button
                      className="delete-button"
                      type="button"
                      disabled={deletingId === document.id}
                      onClick={() => void handleDelete(document.id)}
                    >
                      {deletingId === document.id ? "Deleting…" : "Confirm delete"}
                    </button>
                    <button
                      className="cancel-button"
                      type="button"
                      disabled={deletingId === document.id}
                      onClick={() => {
                        setConfirmDeleteId(null);
                        setDocumentActionMessage("");
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    className="delete-button"
                    type="button"
                    disabled={deletingId === document.id}
                    onClick={() => void handleDelete(document.id)}
                  >
                    Delete
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
        {documentActionMessage && <p className="search-message" role="status">{documentActionMessage}</p>}
      </section>

      <footer>
        <span>DocuMind · Portfolio project</span>
        <span>Local Ollama is optional · No paid AI API required.</span>
      </footer>
    </main>
  );
}
