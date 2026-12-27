# Krikbuzz Live

Production-oriented real-time cricket companion platform (**Steps 1–4 implemented**).

> **Note on root directory:** This workspace (`Krikbuz/`) serves as the `Krikbuzz-Live/` project root.

## Project Architecture

```text
Krikbuzz-Live/
├── frontend/              # React 19 + TypeScript + Vite + Tailwind CSS v4
│   └── src/
│       ├── components/    # common, layout, ui, auth guards
│       ├── context/       # AuthContext with session restore & logout
│       ├── hooks/         # useAuth, useHealthCheck, useMatches, useLiveMatchSocket
│       ├── pages/         # Home, Matches, Live Match Centre, Auth, Profile, Admin, shells
│       ├── services/      # apiClient, authService, matchService, websocketService
│       └── test/          # Vitest + React Testing Library suites
├── backend/               # FastAPI + SQLAlchemy 2 + Alembic + PostgreSQL
│   ├── alembic/versions/  # 0001_auth_users -> 0002_match_models
│   ├── scripts/           # create_admin.py CLI
│   └── app/
│       ├── api/           # deps.py, ws.py, v1/endpoints/ (health, auth, rbac, matches)
│       ├── core/          # config, security (Argon2 + JWT), rate_limit, logging, errors
│       ├── database/      # Declarative Base & SessionLocal
│       ├── models/        # User, RevokedToken, Team, Player, Match, Innings, Ball
│       ├── schemas/
│       ├── repositories/
│       ├── services/      # auth_service, scoring (pure cricket rules engine)
│       ├── simulator/     # generator, engine, manager (always-live demo match)
│       ├── websockets/    # events.py, manager.py (race-safe replay & bounded queues)
│       └── tests/
├── docker-compose.yml
├── .env.example
└── README.md
```

## Quick Start (Local Development)

### 1. Environment variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Key environment variables:
- `DATABASE_URL` — PostgreSQL connection string (`postgresql+psycopg://...`)
- `JWT_SECRET`, `JWT_ALGORITHM`, `JWT_EXPIRE_MINUTES` — JWT signing & lifetime
- `LOGIN_RATE_LIMIT_ATTEMPTS`, `LOGIN_RATE_LIMIT_WINDOW_SECONDS` — Login throttling
- `DEMO_SIMULATOR_ENABLED` (default `true`), `DEMO_SIMULATOR_INTERVAL_SECONDS` (default `3.0`)
- `WS_CLIENT_QUEUE_SIZE` (default `128`) — Bounded per-client queue before slow consumer disconnect
- `WS_SEND_TIMEOUT_SECONDS` (default `2.0`) — Per-frame send timeout
- `WS_HEARTBEAT_SECONDS` (default `25.0`) — Idle server ping interval
- `WS_REPLAY_BATCH_SIZE` (default `200`) — Database replay chunk size

### 2. Backend (FastAPI)

```powershell
cd backend
.venv\Scripts\alembic.exe upgrade head
.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

- Health check: `GET http://127.0.0.1:8000/api/health` -> `{"status": "ok"}`
- OpenAPI docs: `http://127.0.0.1:8000/api/docs`

### 3. Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

App URL: `http://localhost:5173` (proxies `/api` and `/ws` to `127.0.0.1:8000`).

### 4. Docker Compose

```bash
docker compose up --build
```

## Real-Time WebSocket Streaming (`/ws`)

### Endpoint & Query Parameters

```text
ws://localhost:8000/ws?matchId=demo&since=<seq>
```

- `matchId` (required): Valid match ID matching `^[a-zA-Z0-9_-]{1,64}$` (e.g. `demo`). Unknown IDs receive a JSON error frame and close with code `4404`.
- `since` (optional, default `0`): Non-negative integer sequence cursor. Only deliveries with `seq > since` are replayed.

### Ball Event JSON Example

```json
{
  "type": "ball",
  "seq": 12,
  "match_id": "demo",
  "innings_id": 1,
  "over_number": 1,
  "ball_number": 5,
  "batter": "Rohan Deshmukh",
  "bowler": "Kabir Khanna",
  "runs_batter": 4,
  "extras": 0,
  "total_runs": 4,
  "extra_type": null,
  "is_legal": true,
  "wicket": false,
  "dismissal_type": null,
  "created_at": "2026-12-21T16:10:03+00:00",
  "innings_number": 1,
  "score": 21,
  "wickets": 1,
  "legal_balls": 11,
  "innings_extras": 1,
  "overs": "1.5",
  "run_rate": 11.45,
  "batting_team": "mum",
  "bowling_team": "blr"
}
```

### Race-Safe Historical Replay

1. On connection, the client is registered in `ConnectionManager` **with `replaying=True`** *before* querying the database.
2. Live broadcasts arriving mid-replay are buffered in the client's `replay_buffer`.
3. Persisted balls with `seq > since` are streamed from the database in ascending `seq` order in bounded batches (`WS_REPLAY_BATCH_SIZE`).
4. `finish_replay()` synchronously sorts the buffer, enqueues only events with `seq > last_sent_seq`, clears the buffer, and switches `replaying=False` with zero awaits in between — preventing gaps or duplicates.
5. Idle connections receive `{"type": "ping"}` every `WS_HEARTBEAT_SECONDS`; clients sending `{"type": "ping"}` receive `{"type": "pong"}`.

### Reconnection & Backpressure

- Each client has a bounded `asyncio.Queue` (`WS_CLIENT_QUEUE_SIZE`) and its own writer task, so a slow client never blocks broadcast or other clients.
- Clients that overflow their queue or exceed `WS_SEND_TIMEOUT_SECONDS` are closed with code `1013` so they can reconnect from their last received `seq`.
- The frontend hook `useLiveMatchSocket` tracks the latest monotonic `seq`, ignores duplicate/out-of-order deliveries, reconnects with exponential backoff (`1s` → `15s`), resumes with `?since=<lastSeq>`, and reconciles gaps via `GET /api/matches/{id}/balls?since=<seq>`.

### Testing Multiple Clients

- **Automated manager + API tests:** `cd backend && .venv\Scripts\pytest.exe -v -s`
- **Live 50-client test:** Run the backend, then connect 50 concurrent WebSocket clients to `ws://127.0.0.1:8000/ws?matchId=demo&since=0` using Python `websockets` (see `backend/app/tests/test_websocket.py`).

## Prediction System & Live Leaderboard

### Endpoints

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/matches/{id}/predictions` | Fan/Admin JWT | Submit `{ "innings": 1, "over": 5, "bucket": "6-10" }` |
| `GET` | `/api/matches/{id}/predictions/me` | Fan/Admin JWT | Fetch caller's predictions with status & points |
| `GET` | `/api/matches/{id}/leaderboard?limit=20&offset=0` | Public | Ranked standings (`rank`, `user_id`, `display_name`, `total_points`, `correct_predictions`, `total_predictions`) |

### Locking, Scoring & Ranking Rules

- **Allowed buckets:** `0-5`, `6-10`, `11+` (enforced via Pydantic + DB check constraint).
- **One prediction per over:** Enforced by `UNIQUE (user_id, match_id, innings_number, over_number)`.
- **Server-side locking:** Predictions are allowed only before the first delivery of that over is committed (including wides and no-balls). Pending predictions are automatically marked `locked` when the over begins.
- **Scoring:** When an over completes (6 legal deliveries, or earlier innings end), actual total runs (`SUM(total_runs)` including batter runs and all extras) are computed from persisted balls:
  - Exact bucket match: **10 points**
  - Adjacent bucket (`0-5`↔`6-10` or `6-10`↔`11+`): **3 points**
  - Non-adjacent bucket: **0 points**
- **Idempotency:** Already-`scored` predictions are skipped so restarts or repeated events never award points twice.
- **Leaderboard tie-breakers:** `total_points DESC`, `correct_predictions DESC`, `display_name ASC`, `user_id ASC`.
- **WebSocket event:** When an over finishes scoring, the backend broadcasts:
  ```json
  { "type": "prediction_scored", "match_id": "demo", "innings_number": 1, "over_number": 5 }
  ```

## Admin Dashboard & Match Management

All `/api/admin/*` routes enforce server-side **admin RBAC** (`401` unauthenticated, `403` fan).

- **Overview:** `GET /api/admin/dashboard`
- **Matches CRUD:** `GET/POST /api/admin/matches`, `GET/PUT/DELETE /api/admin/matches/{id}` (`DELETE` archives safely by default; `demo` cannot be permanently deleted)
- **Live Controls:** `POST /api/admin/matches/{id}/{start|pause|resume|stop}` (reuses the single existing simulator engine & WebSocket publisher)
- **Users:** `GET /api/admin/users`, `GET /api/admin/users/{id}`, `PATCH /api/admin/users/{id}/{status|role}` (prevents self-deactivation and self-demotion; never exposes password hashes or JWTs)
- **Predictions & Analytics:** `GET /api/admin/predictions` (read-only audit & filters), `GET /api/admin/analytics?days=30`

Frontend console lives at `/admin` with sidebar navigation for **Dashboard, Match Management, Live Match Control, User Management, Prediction Monitoring, Analytics,** and **Settings**.

## Phase 7: Fan Chat & AI-Powered Moderation

- **Authenticated WebSocket:** `ws://localhost:8000/ws/chat?matchId=demo&token=<jwt>`
  - Client → Server events: `JOIN_ROOM`, `LEAVE_ROOM`, `SEND_MESSAGE`, `TYPING_START`, `TYPING_STOP`, `REACT_MESSAGE`, `REPORT_MESSAGE`, `PING`
  - Server → Client events: `NEW_MESSAGE`, `MESSAGE_APPROVED`, `MESSAGE_BLOCKED`, `USER_JOINED`, `USER_LEFT`, `ONLINE_COUNT`, `TYPING_UPDATE`, `MESSAGE_REACTION`, `USER_MUTED`, `MODERATION_WARNING`, `REPORT_SUBMITTED`, `PONG`
- **REST Endpoints:**
  - `GET /api/matches/{id}/chat/messages?before_seq=&after_seq=&limit=40`
  - `POST /api/matches/{id}/chat/messages`
  - `POST /api/chat/messages/{message_id}/reactions`
  - `POST /api/chat/messages/{message_id}/report`
  - Admin Moderation: `GET /api/admin/moderation/overview`, `POST /api/admin/moderation/reports/{id}/review`, `DELETE /api/admin/moderation/messages/{id}`, `POST /api/admin/moderation/messages/{id}/approve`, `POST /api/admin/moderation/users/{id}/{mute|unmute}`
- **AI Moderation Pipeline:** Deterministic spam/link/obfuscation filters → Gemini REST API contextual analysis (`GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_SECONDS`) → safe fallback when AI is unavailable. Blocked messages are never broadcast; first violation warns, repeated violations trigger a temporary mute (configurable via `CHAT_WARNINGS_BEFORE_MUTE`, `CHAT_MUTE_DURATION_MINUTES`).
- **Database Migration:** `0005_fan_chat_and_moderation` (`chat_rooms`, `chat_messages`, `chat_message_reactions`, `chat_reports`, `chat_moderation_logs`, `chat_user_restrictions`).

## Verification Commands

- Backend tests: `cd backend && .venv\Scripts\pytest.exe -v`
- Frontend tests: `cd frontend && npm test`
- Frontend typecheck & build: `cd frontend && npm run typecheck && npm run build`


## Phase 8: AI Commentary & Ask the Match

Phase 8 adds grounded AI-generated ball-by-ball commentary, live match insights (with explicit probability estimate disclaimers), match summaries, and the authenticated **Ask the Match** conversational analyst.

### Architecture & Commentary Pipeline
- **Shared Gemini REST Client** (`backend/app/ai/gemini.py`): Uses `httpx.AsyncClient` with `x-goog-api-key`, configurable timeout, and single transient retry on `429`/`5xx`. No extra SDK dependency required.
- **Match Context Service** (`backend/app/services/match_context.py`): TTL-cached snapshot (`AI_CONTEXT_CACHE_TTL_SECONDS`, keyed by `(cached_at, last_seq)`) aggregating current score, batting/bowling leaders, unbroken partnership, last 5 overs, turning points, target, and required run rate from existing match/innings/ball tables.
- **Non-blocking Commentary Worker** (`backend/app/services/ai_commentary.py`): `CommentaryBackgroundWorker` runs on an `asyncio.Queue` so commentary generation never blocks live scoring or WebSocket delivery. Invokes Gemini only for important events (`four`, `six`, `wicket`, milestones, powerplay, maiden, innings/match completion) when `GEMINI_API_KEY` is configured; falls back cleanly to deterministic zero-hallucination broadcast commentary otherwise. Enforces idempotency via `UNIQUE (match_id, ball_sequence)`.
- **Ask the Match & Insights** (`backend/app/services/ask_match.py`): Private per-user conversations, sliding-window rate limiting (`AI_ASK_RATE_LIMIT_PER_MIN`), prompt-injection sanitization, 6-turn follow-up window, and deterministic grounded fallback answers.

### Database Migration
- `0006_ai_commentary_and_ask` (revises `0005_fan_chat_and_moderation`):
  - `ai_commentaries` (`uq_ai_commentary_match_seq`)
  - `ai_match_conversations`
  - `ai_match_messages`

### Phase 8 API Endpoints (available under `/api` and `/api/v1`)
- `GET /api/matches/{match_id}/commentary?filter=all|ai|important&before_seq=&limit=40`
- `GET /api/matches/{match_id}/commentary/latest`
- `GET /api/matches/{match_id}/ai/summary?mode=short|detailed`
- `GET /api/matches/{match_id}/ai/insights`
- `POST /api/matches/{match_id}/ai/ask` *(authenticated fan/admin, rate-limited)*
- `GET /api/matches/{match_id}/ai/conversations` *(caller's own only)*
- `GET /api/matches/{match_id}/ai/conversations/{conversation_id}` *(owner check)*
- `DELETE /api/matches/{match_id}/ai/conversations/{conversation_id}` *(owner check)*

### WebSocket Events (on `/ws?matchId=<id>&since=<seq>`)
Preserves existing `type: "ball"` and `type: "prediction_scored"` contracts and adds:
- `AI_COMMENTARY_UPDATE`
- `AI_COMMENTARY_READY`
- `MATCH_INSIGHT_UPDATE`
- `MATCH_SUMMARY_READY`

### Environment Variables
```env
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.0-flash
GEMINI_TIMEOUT_SECONDS=5.0
AI_COMMENTARY_ENABLED=true
AI_ASK_RATE_LIMIT_PER_MIN=12
AI_CONTEXT_CACHE_TTL_SECONDS=3.0
```
Never commit real API keys.


## Phase 9: Mobile-First Frontend, UI/UX Enhancement & Dashboard Polish

Phase 9 transforms Krikbuzz Live into a cohesive, mobile-first dark sports dashboard while keeping Phases 1–8 intact and connected to live backend APIs.

### Visual Design System
- Unified palette in `frontend/src/styles/globals.css`:
  - Primary background `#0B1120`, Secondary `#111827`, Card `#172033`
  - Primary accent `#22C55E` (pitch green), Secondary `#38BDF8` (sky electric)
  - Primary text `#F8FAFC`, Secondary `#94A3B8`
- Reusable UI components (`frontend/src/components/ui/`): `Button`, `Badge`, `Card`, `Input`, `Skeleton`, plus new accessible **`Modal`**, **`Dropdown`**, and **`ToastProvider`** / `useToast`.
- Motion respects `@media (prefers-reduced-motion: reduce)`.

### Key Screens Upgraded
- **Navigation (`Navbar`, `MobileNav`, `Footer`, `AppShell`)**: Sticky desktop header with expandable match search, live notifications bell dropdown, user profile dropdown, skip-to-content link, compact mobile header + drawer, and safe-area bottom navigation bar.
- **Home Page (`HomePage`)**: Live hero banner featuring real match telemetry and estimated probability bar, plus Live Matches, Upcoming Matches, Recent Results, AI Cricket Insights strip, and platform feature cards.
- **Live Match Centre (`LiveMatchCentrePage`)**: Supports `?matchId=<id>`, team crests, CRR/Extras/Target/RRR scoreboard strip, last-6-deliveries pills, and scrollable tabs (**Overview**, **Scorecard**, **Commentary**, **Fan Chat**, **AI Insights**).
- **Real Scorecard API (`GET /api/matches/{match_id}/scorecard`)**: Zero-migration backend aggregation computing batting rows (`R, B, 4s, 6s, SR`, dismissal), bowling rows (`O, M, R, W, ECON`), extras breakdown, and fall of wickets from persisted `balls`.
- **User Dashboard (`ProfilePage`)**: Personalized welcome header with live total points, leaderboard rank, exact calls, total picks, and recent prediction activity.
- **Matches Page (`MatchesPage`)**: Syncs `?status=` and `?q=` URL filters, team crests, and deep-links to `/live?matchId=<id>`.

### Performance & Code Splitting
- Route-level `React.lazy` + `Suspense` fallbacks in `frontend/src/App.tsx`.
- Manual vendor chunks (`vendor-react`, `vendor-query`, `vendor-icons`) in `frontend/vite.config.ts`.
