# RAG setup

The retrieval-augmented assistant lives in `backend/app/rag/`:

- `embeddings.py` — OpenAI-compatible embeddings client
- `ingest.py` — PDF/TXT/MD/CSV text extraction, chunking, embedding storage
- `retriever.py` — pgvector similarity search
- `chat.py` — plant context builder, grounded prompt, LLM call, conversation storage

## 1. Configure providers

In `backend/.env`:

```ini
EMBEDDINGS_API_URL=https://api.openai.com/v1/embeddings
EMBEDDINGS_API_KEY=sk-...
EMBEDDINGS_MODEL=text-embedding-3-small
EMBEDDINGS_DIMENSIONS=1536
LLM_API_URL=https://api.openai.com/v1/chat/completions
LLM_API_KEY=sk-...
LLM_MODEL=gpt-4o-mini
```

Any OpenAI-compatible endpoints work (OpenAI, Azure OpenAI, Groq, Ollama, vLLM).
If your embedding model returns a different dimension than 1536, update both
`EMBEDDINGS_DIMENSIONS` and the `vector(1536)` columns/function in
`supabase/migrations/0001_schema.sql` before applying it.

Without `EMBEDDINGS_API_KEY`, ingestion returns 503 and retrieval returns no
excerpts. Without `LLM_API_KEY`, chat returns `unavailable: true` with a clear
message. Nothing is faked.

## 2. Embed the seed knowledge documents

`supabase/seed.sql` inserts six original care documents (watering, light,
temperature/humidity, Monstera care, reading soil sensors, interpreting ML
predictions). Create their chunks and embeddings:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python scripts/ingest_knowledge.py
```

The script only processes documents that have no chunks yet and is safe to re-run.

## 3. Add your own documents

- **API**: `POST /api/rag/documents` (multipart `file`, `title`, `species`,
  `source_url`, `license_note`). Supports `.pdf`, `.txt`, `.md`, `.csv`.
  A `.csv` is converted to one line per row (`column: value, ...`).
- **Plain text**: `POST /api/rag/documents/text` with `{title, content, ...}`.
- Original uploaded files are archived in the `plantcare-knowledge` Storage
  bucket under `documents/<user_id>/` when the bucket exists.

## 4. How retrieval works

- Text is normalised and split into ~900-character chunks with 120-character
  overlap, preferring sentence boundaries.
- Each chunk is embedded and stored in `knowledge_chunks.embedding` (pgvector).
- `match_knowledge_chunks(query_embedding, match_count, p_user_id)` ranks by
  cosine distance and returns shared documents (`user_id is null`) plus the
  caller's own documents. Chunks below similarity 0.15 are discarded.
- Top 4 chunks are inserted into the prompt as the only citable sources.

## 5. What the assistant receives

For the selected plant:

- name, species, location, care notes, self-reported growth stage
- latest reading with source (`device` / `sample`) and timestamp
- species ranges (or a note that fallback ranges were used)
- latest health assessment and open alerts
- last 7 days of readings summarised per metric (avg/min/max/count)
- latest ML prediction with confidence, labelled as a model output

System instructions require the model to separate measured sensor values, model
predictions and general horticulture advice, to cite excerpt titles, and to say
plainly when the excerpts do not cover a question.

## 6. Conversations

Each successful answer is stored in `chat_messages` (question, answer, sources
JSON, grounded flag, retrieval note) under a `chat_sessions` row. Passing
`session_id` keeps follow-ups in the same session.

`GET /api/rag/status` reports whether embeddings/LLM are configured and how many
documents and chunks are visible — the Assistant page shows this banner so a
misconfiguration is obvious instead of silent.
