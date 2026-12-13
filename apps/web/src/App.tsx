import { useEffect, useState } from "react";

type Health = {
  status: "ok" | "degraded";
  database: "connected" | "not_configured" | "unavailable";
  timestamp: string;
};

const apiBase = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3001/api";

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [message, setMessage] = useState("Checking API connection…");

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

    return () => controller.abort();
  }, []);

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
          A workspace for turning documents into searchable, traceable knowledge.
          Answers will be linked to the passages that support them.
        </p>
        <div className="status-card" role="status">
          <span className={health ? "status-dot online" : "status-dot"} />
          <div>
            <strong>{message}</strong>
            <p>
              Database: {health?.database.replaceAll("_", " ") ?? "not checked"}
            </p>
          </div>
        </div>
      </section>

      <section className="capabilities" aria-labelledby="roadmap-title">
        <div className="section-heading">
          <p className="eyebrow">BUILD ROADMAP</p>
          <h2 id="roadmap-title">Designed around evidence</h2>
        </div>
        <div className="feature-grid">
          <article className="feature">
            <span className="feature-number">01</span>
            <h3>Ingest documents</h3>
            <p>Upload and extract text while preserving document and page metadata.</p>
            <span className="feature-state">Planned</span>
          </article>
          <article className="feature">
            <span className="feature-number">02</span>
            <h3>Search by meaning</h3>
            <p>Retrieve relevant passages using vector embeddings and ranked search.</p>
            <span className="feature-state">Planned</span>
          </article>
          <article className="feature">
            <span className="feature-number">03</span>
            <h3>Verify answers</h3>
            <p>Connect generated answers to source passages and evaluate evidence quality.</p>
            <span className="feature-state">Planned</span>
          </article>
        </div>
      </section>

      <footer>
        <span>DocuMind · Portfolio project</span>
        <span>AI provider integrations are disabled by default.</span>
      </footer>
    </main>
  );
}
