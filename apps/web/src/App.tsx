import { useEffect, useState, type FormEvent } from "react";

type Health = {
  status: "ok" | "degraded";
  database: "connected" | "not_configured" | "unavailable";
  timestamp: string;
};

type DocumentSummary = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number | null;
  createdAt: string;
};

const apiBase = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3001/api";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [message, setMessage] = useState("Checking API connection…");
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");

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
      event.currentTarget.reset();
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
        <form className="upload-panel" onSubmit={handleUpload}>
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
                    {document.pageCount === null ? "" : ` · ${document.pageCount} pages`}
                  </p>
                </div>
                <time dateTime={document.createdAt}>
                  {new Date(document.createdAt).toLocaleDateString()}
                </time>
              </article>
            ))}
          </div>
        )}
      </section>

      <footer>
        <span>DocuMind · Portfolio project</span>
        <span>External AI providers are disabled by default.</span>
      </footer>
    </main>
  );
}
