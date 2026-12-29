import { useState } from "react";
import { Bot, Send, Sparkles } from "lucide-react";
import { apiPost } from "../lib/api";
import { useApi } from "../lib/hooks";
import { Badge, Button, Card, InlineMessage, SectionHeader, Select, Textarea } from "../components/ui";

const SUGGESTIONS = [
  "Does my plant need watering?",
  "Is its current temperature suitable?",
  "Is the light intensity sufficient?",
  "What do the latest readings indicate?",
  "What changed in the last seven days?",
  "Why did the model predict dry stress?",
  "What care action should I take?",
];

export default function AssistantPage() {
  const plants = useApi("/api/plants");
  const status = useApi("/api/rag/status");
  const [plantId, setPlantId] = useState("");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [sessionId, setSessionId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function ask(text) {
    const value = (text ?? question).trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    setQuestion("");
    try {
      const result = await apiPost("/api/rag/chat", {
        question: value,
        plant_id: plantId || undefined,
        session_id: sessionId || undefined,
      });
      if (result.unavailable) {
        setMessages((prev) => [
          ...prev,
          { question: value, unavailable: true, answer: result.message, retrieval_note: result.retrieval_note, sources: [] },
        ]);
      } else {
        setSessionId(result.session_id);
        setMessages((prev) => [
          ...prev,
          {
            question: value,
            answer: result.answer,
            sources: result.sources || [],
            grounded: result.grounded,
            retrieval_note: result.retrieval_note,
          },
        ]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    ask();
  }

  const ragStatus = status.data;
  const selectedPlant = (plants.data || []).find((plant) => plant.id === plantId);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Assistant</p>
        <h1 className="font-heading text-3xl">AI plant assistant</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Pick a plant and ask about it. The backend combines that plant's readings, seven-day trends, species ranges,
          health status and latest model prediction with excerpts retrieved from your knowledge documents, then asks the
          configured language model for an answer. Sources are cited and every answer is stored with its session.
        </p>
      </div>

      {ragStatus ? (
        <Card className="space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={ragStatus.embeddings_configured ? "healthy" : "warning"}>
              Embeddings {ragStatus.embeddings_configured ? `on · ${ragStatus.embeddings_model}` : "not configured"}
            </Badge>
            <Badge tone={ragStatus.llm_configured ? "healthy" : "warning"}>
              LLM {ragStatus.llm_configured ? `on · ${ragStatus.llm_model}` : "not configured"}
            </Badge>
            <Badge tone="info">{ragStatus.document_count} document(s)</Badge>
            <Badge tone="info">{ragStatus.chunk_count} chunk(s)</Badge>
          </div>
          {!ragStatus.embeddings_configured ? (
            <p className="text-muted-foreground">
              Retrieval is inactive until EMBEDDINGS_API_KEY is set on the backend. Answers will use plant data only and
              are marked as not grounded.
            </p>
          ) : null}
          {!ragStatus.llm_configured ? (
            <p className="text-muted-foreground">
              No answer can be generated until LLM_API_KEY, LLM_API_URL and LLM_MODEL are set on the backend.
            </p>
          ) : null}
          {ragStatus.document_count === 0 ? (
            <p className="text-muted-foreground">
              The knowledge base is empty. Apply supabase/seed.sql and run backend/scripts/ingest_knowledge.py, or upload
              documents through POST /api/rag/documents.
            </p>
          ) : null}
        </Card>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Plant context</span>
          <Select value={plantId} onChange={(event) => setPlantId(event.target.value)} className="w-64">
            <option value="">No specific plant (general question)</option>
            {(plants.data || []).map((plant) => (
              <option key={plant.id} value={plant.id}>
                {plant.name}
              </option>
            ))}
          </Select>
        </label>
        {selectedPlant ? (
          <p className="pb-2 text-xs text-muted-foreground">
            {selectedPlant.species || "Species not recorded"} · health: {selectedPlant.health_status}
          </p>
        ) : null}
      </div>

      {messages.length ? (
        <div className="space-y-4">
          {messages.map((message, index) => (
            <div key={index} className="space-y-2">
              <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-sm text-primary-foreground">
                {message.question}
              </div>
              <Card className={message.unavailable ? "border-amber-200 bg-amber-50/60" : ""}>
                {message.unavailable ? (
                  <p className="text-sm text-amber-900">{message.answer}</p>
                ) : (
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.answer}</p>
                )}
                {!message.unavailable ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge tone={message.grounded ? "healthy" : "warning"}>
                      {message.grounded ? "Grounded in documents" : "Not grounded in documents"}
                    </Badge>
                    {message.sources?.map((source) => (
                      <span key={source.title} className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] text-secondary-foreground">
                        {source.url ? (
                          <a href={source.url} target="_blank" rel="noreferrer" className="hover:underline">
                            {source.title}
                          </a>
                        ) : (
                          source.title
                        )}
                      </span>
                    ))}
                  </div>
                ) : null}
                {message.retrieval_note ? (
                  <p className="mt-2 text-xs text-muted-foreground">{message.retrieval_note}</p>
                ) : null}
              </Card>
            </div>
          ))}
        </div>
      ) : (
        <SectionHeader eyebrow="Try asking" title="Suggested questions" />
      )}

      {!messages.length ? (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => ask(suggestion)}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> {suggestion}
            </button>
          ))}
        </div>
      ) : null}

      {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}

      <Card>
        <form className="space-y-3" onSubmit={handleSubmit}>
          <Textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask about your plant, e.g. “Does my Monstera need watering today?”"
            maxLength={2000}
            rows={3}
          />
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Answers separate measured readings, model predictions and general advice. {sessionId ? "Follow-ups stay in this session." : "A new session starts with your first question."}
            </p>
            <Button type="submit" disabled={busy || !question.trim()}>
              <Send className="h-4 w-4" /> {busy ? "Thinking…" : "Ask"}
            </Button>
          </div>
        </form>
      </Card>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Bot className="h-4 w-4" /> The assistant never invents sensor readings or citations. If a model or retrieval
        provider is not configured, it says so instead of guessing.
      </p>
    </div>
  );
}