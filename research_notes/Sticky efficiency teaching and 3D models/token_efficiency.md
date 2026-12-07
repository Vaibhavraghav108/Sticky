# Token efficiency: fewer tokens and less Claude/Codex usage per Sticky lesson without losing quality

Research date: 2026-12-05. Platform for local measurements: Linux, Claude Code 2.1.337. Local evidence comes from the repository (read-only) and from a local analysis of `~/.config/stickman-tutor/usage.jsonl` (315 rows, 2026-11-27 to 2026-12-05) and of the lesson cache folder (197 cached scripts). Nothing from those files was sent anywhere. The log is mostly development and tester traffic (prompt versions changed often during that week), so its cache-miss rate is probably worse than a steady user's. `costUsd` is Claude Code's client-side estimate; for a subscription login it represents plan usage, not a bill.

## 1. How Sticky calls the CLIs today, and what CLI overhead is left

### Takeaway
Sticky's Claude Code invocation is already close to the minimum the CLI allows (custom system prompt, no tools, no MCP/settings/skills, no session file, effort low, pre-warmed process that sends nothing until asked). The remaining CLI-side levers are cache TTL control (`CLAUDE_CODE_PROMPT_CACHE_TTL` / `FORCE_PROMPT_CACHING_5M`), the `__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__` split, and, on Codex, the model choice and the per-thread cache key. `--bare` is not usable because it does not read OAuth logins.

### Cited Findings
- Sticky spawns `claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages --system-prompt <prompt> --tools "" --strict-mcp-config --setting-sources "" --disable-slash-commands --no-session-persistence --model haiku|sonnet|opus --effort low`, in an empty private temp directory; the comment records "a warm process answers ~0.9 s sooner" and a pre-started process sends nothing to the API until the question is written — [brain/claude.js](brain/claude.js)
- Tiers: fast = Haiku, smart = Sonnet, best = Opus, all at effort `low`; the comment notes Opus gave "clearer lessons than Haiku, ~40x the cost" — [brain/claude.js](brain/claude.js)
- Codex: an App Server per request (`codex app-server --listen stdio://` with apps, hooks, in-app browser, memories, plugins and shell tool disabled, web search off, `project_doc_max_bytes=0`), a new `ephemeral: true` thread per lesson with `baseInstructions: system` and `developerInstructions` "Do not run commands or read files…"; tiers only change `effort` (low/medium/high), never the model; fallback is `codex exec --json --ephemeral --ignore-user-config --ignore-rules -s read-only` — [brain/codex.js](brain/codex.js), [brain/codex-server.js](brain/codex-server.js)
- `--system-prompt` "Replace[s] the entire system prompt with custom text"; `--tools ""` disables all built-in tools; `--strict-mcp-config` skips configured MCP servers; `--no-session-persistence` "sessions are not saved to disk" — [Claude Code CLI reference](https://code.claude.com/docs/en/cli-reference) (fetched 2026-12-05)
- A line containing only `__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__` inside a `--system-prompt` splits it: "The text above that line gets its own cache breakpoint. Requires Claude Code v2.1.275 or later" — [Claude Code CLI reference](https://code.claude.com/docs/en/cli-reference); the SDK sends the parts as two text blocks "each with its own cache breakpoint" — [Modifying system prompts](https://code.claude.com/docs/en/agent-sdk/modifying-system-prompts)
- `--bare` / `CLAUDE_CODE_SIMPLE=1`: minimal prompt, but "OAuth tokens and keychain credentials aren't read, so for the Anthropic API, set `ANTHROPIC_API_KEY`" — [Claude Code env vars](https://code.claude.com/docs/en/env-vars)
- `--exclude-dynamic-system-prompt-sections` "Only applies with the default system prompt; ignored when `--system-prompt` … is set" — [CLI reference](https://code.claude.com/docs/en/cli-reference)
- CLAUDE.md content and environment details are delivered "in the conversation, not the system prompt"; Claude Code adds system reminders (CLAUDE.md, skills list, task nudges) to the conversation even with a custom system prompt; `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1` and `CLAUDE_CODE_DISABLE_ATTACHMENTS=1` turn off pieces — [Modifying system prompts](https://code.claude.com/docs/en/agent-sdk/modifying-system-prompts)
- `--json-schema` gives "validated JSON output … after the agent completes its workflow (print mode only)"; `--max-turns` limits agentic turns; `--max-budget-usd` stops a run at an estimated spend; `--fallback-model` falls back when the primary is overloaded — [CLI reference](https://code.claude.com/docs/en/cli-reference)
- `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` disables auto-updates, telemetry, error reporting, release notes and feature-flag fetching; `CLAUDE_CODE_DISABLE_TERMINAL_TITLE` "skips the background small/fast-model request that generates a session title" — [Claude Code env vars](https://code.claude.com/docs/en/env-vars)
- `MAX_THINKING_TOKENS=0` disables thinking "except on Opus 5.5, Sonnet 5.5, Haiku 5.5, and the Fable models, which can't have thinking turned off" — [Claude Code env vars](https://code.claude.com/docs/en/env-vars)
- Claude Code's attribution block "carries the client version and a prompt fingerprint" at the start of the system prompt; "Caching on a direct connection to the Anthropic API is unaffected either way" — [Claude Code env vars](https://code.claude.com/docs/en/env-vars)

### Inferences
- The per-call fixed overhead Claude Code adds on top of Sticky's prompt is small. A two-point fit of the history's live measurements (quick prompt 9,121 chars → 4,289 cache-write tokens; board-fast 24,766 chars → 10,144, per [history.md D-020](history.md)) gives roughly 0.37 tokens per character of prompt plus ~880 tokens of everything else (user message, CLI additions). The fixed CLI overhead is therefore at most a few hundred tokens, and it is cached.
- Sticky's prompts tokenize at ~2.7 characters per token (dense `key=value` syntax and examples), not the 4 characters/token the app's `approxTokens` assumes, so real prompt sizes are about 3.4k tokens (quick), ~9.3k (board, Haiku), ~11k (auto), up to ~12.5k (Circle board with pictures, photos and voice). Estimate, not counted with a tokenizer.
- `--json-schema` is the wrong tool for lessons: it returns only after the run completes (breaks line streaming, which the app depends on for ~1.5 s first action) and JSON is more verbose than the line DSL.
- `--max-turns 1` and `--max-budget-usd` are cheap safety rails (no tools are available, so turns cannot multiply today), not savings.
- Setting `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` and `CLAUDE_CODE_DISABLE_TERMINAL_TITLE=1` in the spawned env is hygiene that may shave startup work; whether `-p` mode makes any background Haiku call at all is unverified (the Haiku cost fit below has a few rows with large residuals, which could be extra calls or noise).

### Gaps
- Whether Claude Code in `-p` mode with `--system-prompt` makes any extra model request (title, classifier) that is billed but not visible: not documented for print mode; would need `OTEL_LOG_RAW_API_BODIES=file:<dir>` on one run to confirm.
- The exact Codex hidden/system token overhead: Codex lessons log ~12.7k input tokens versus ~9–10k on Claude for the same prompts, but tokenizers differ, so the overhead cannot be separated from the logs.

## 2. Prompt caching: how it works through the CLIs, and what Sticky's logs show

### Takeaway
Caching works on Claude (warm Sonnet lessons read ~7k cached tokens), but it is not the cheap part: cache writes are ~45% of Sticky's measured Claude spend because subscription Claude Code writes the 1-hour cache at 2x input price, every rarely-used path (Opus lessons, drawn pictures) writes its whole prompt cold, and every lesson writes its own never-reused user message. On Codex only ~4.7–6k of ~12.7k input tokens are cached, probably because every lesson starts a new thread (new cache key).

### Cited Findings
- Current prices per MTok: Haiku 5.5 $0.10 in / $0.50 out; Sonnet 5.5 $2 / $10, cache read $0.10; Opus 5.5 $4 / $20, cache read $0.20 — Claude API skill model table (cached 2026-11-03), [Pricing](https://platform.claude.com/docs/en/about-claude/pricing.md)
- "Cache writes cost 1.25× for 5-minute TTL, 2× for 1-hour TTL"; reads are 0.05× on Opus 5.5 and Sonnet 5.5; with 1-hour TTL "you need at least three requests" to break even; "A cache read refreshes the entry's timer"; minimum cacheable prefix is 512 tokens on Opus 5.5, Sonnet 5.5 and Haiku 5.5 — Claude API skill `shared/prompt-caching.md`, [Prompt caching docs](https://platform.claude.com/docs/en/build-with-claude/prompt-caching.md)
- "For subscription users within included usage, Claude Code requests the 1-hour TTL automatically on the main conversation"; `CLAUDE_CODE_PROMPT_CACHE_TTL` accepts `5m` or `1h` (v2.1.242+); `FORCE_PROMPT_CACHING_5M=1` forces 5 minutes; `DISABLE_PROMPT_CACHING[_HAIKU|_SONNET|_OPUS]` disables it — [Claude Code env vars](https://code.claude.com/docs/en/env-vars)
- Local regression of logged `costUsd` on token counts (input is always 2 tokens, so omitted): Sonnet 5.5 → cache write $4.00, cache read $0.10, output $10.00 per MTok (median relative error 0.01%); Opus 5.5 → $8.00 / $0.20 / $20.00 (exact); Haiku 5.5 → ~$0.20 / ~$0.006 / ~$0.56 (noisier). Cache writes are billed at exactly 2x input, i.e. the 1-hour TTL — local analysis of usage.jsonl
- Cost shares of Sticky's measured Claude spend ($5.96 total): output 53%, cache writes 45%, cache reads ~2%. Cache writes split into $2.03 on 120 cold calls (cache read < 1,000 tokens) and $0.67 of per-lesson tail writes on 127 warm calls — local analysis of usage.jsonl
- Medians by kind (cache write / cache read / output tokens; cost): Haiku lessons 1,351 / 5,009 / 474, $0.0006 (n=53 desktop questions); Sonnet desktop lessons 2,280 / 7,009 / 866, $0.018 (n=44); Sonnet Circle 2,280 / 8,074 / 777, $0.019 (n=42); Opus desktop 8,374 / 0 / 1,080, $0.089 (n=7); Opus Circle 12,932 / 0 / 868, $0.113 (n=5); Sonnet pictures 1,289 / 0 / 3,388, $0.038 (n=19); Opus pictures 665 / 593 / 2,394, $0.056 (n=18); Sonnet 3D models 715 / 2,314 / 3,795, $0.046 (n=13) — local analysis of usage.jsonl
- Cache reads vs time since the previous lesson on the same model: 115 hits (81 within 5 min, 31 at 5–60 min, 3 over 60 min); 62 misses (12 within 5 min, 17 at 5–60 min, 33 over 60 min). The 5–60 min hits confirm the 1-hour TTL is in effect; misses inside an hour are prompt-variant or prompt-version changes — local analysis of usage.jsonl
- Opus lessons miss the cache 75% of the time; for the median Opus desktop lesson the cold write (8,374 tokens × $8/MTok ≈ $0.067) is ~75% of its $0.089 cost — local analysis of usage.jsonl
- Sticky builds one static system prompt per answer form and setting (quick/board/auto × Circle × pictures × photos × voice); "Switching the Whiteboard, Pictures or Photos setting starts a new cached prefix (one cache write)" — [history.md D-020](history.md), [brain/prompt.js](brain/prompt.js) `systemFor`
- Measured variant sizes (characters): quick 9,121; quick+voice 10,168; board 22,886; board+pictures+photos 26,651; +voice 27,698; auto 29,957; Circle quick 14,625; Circle board+pictures+photos+voice 33,663; reader 13,401; chat 13,863; 3D modeller 5,163; drawn picture 1,461 (compact 688) — local measurement with `node` on [brain/prompt.js](brain/prompt.js), [brain/model3d.js](brain/model3d.js), [brain/picture.js](brain/picture.js)
- OpenAI caching: cached reads 0.1x (0.05x on some GPT-6.x models); routing uses "a hash of the initial tokens … and `prompt_cache_key` on models before GPT-5.6"; earlier models have no write charge; GPT-5.6+ minimum lifetime 30 min — [OpenAI prompt caching guide](https://developers.openai.com/api/docs/guides/prompt-caching) (undated page, fetched 2026-12-05)
- Codex credit table per MTok: GPT-6.2 Sol 50 in / 2.5 cached / 250 out; GPT-6 Luna 2.5 / 0.25 / 12.5; "Codex credit billing has no separate cache-write charge" — [ChatGPT/Codex pricing](https://learn.chatgpt.com/docs/pricing) (undated; mentions a promotion that ended after 2026-11-21)
- Codex sets `prompt_cache_key = conversation_id`, constant within a session; only new or forked sessions get a new key (secondary source citing `codex-rs/core/src/client.rs`) — [omux prompt-cache design spec](https://raw.githubusercontent.com/Happenmass/omux/main/docs/prompt-cache-design-spec.md); a reported issue found 0% hits replaying Codex bodies even with a fixed key — [openai/codex#35300](https://github.com/openai/codex/issues/35300) (unverified)
- Sticky's Codex rows: lessons input 12,727 / cached 6,016 median (29% cached share overall); pictures, moves, 3D models and a PDF page all show exactly 4,736 cached tokens despite different system prompts — local analysis of usage.jsonl

### Inferences
- The constant 4,736 cached tokens across Codex calls with different instructions suggests only a Codex-internal prefix is being cached, and Sticky's own ~8–10k-token instructions are recomputed each lesson because each ephemeral thread gets a new cache key. Reusing one thread per prompt variant is not an option (history would accumulate), so the practical Codex lever is model choice (below), not caching. Needs one experiment to confirm.
- Lever A — TTL per call type: set `CLAUDE_CODE_PROMPT_CACHE_TTL=5m` (or `FORCE_PROMPT_CACHING_5M=1`) in the spawn env for calls that are almost never within an hour of each other (Opus tier, drawn pictures, 3D modeller and repairs, photo vision checks, learned moves). Cold writes drop from 2x to 1.25x input (−37.5% of the write). For an Opus lesson that is ≈ $0.025 of $0.089 (~28%). A simulation over the whole log (treating every 5–60 min hit as a miss under 5m) gives $2.37 vs $2.77 of input-side cost, ~7% of total spend; per-call-type TTL should beat both pure settings. Requires CLI ≥ 2.1.242.
- Lever B — share one cached core across variants: order the system prompt as [common core: INTRO, BOARD_RULES, AUDIENCE, ANSWER/CODE rules] → `__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__` → [variant parts: recipes, pictures, photos, voice, screen rules]. Toggling Pictures/Photos/Voice then re-reads the core at 0.05x and writes only the small variant block. Caveat: the boundary block is cached as its own breakpoint, so variant blocks are still written once each; it must stay byte-stable; and history D-020 rejected "rules in the user message" because they would not be cached — this design keeps them in the system prompt.
- Lever C — don't fragment: the same tier/answer-form/settings combination keeps caches warm. Opus is cold 75% of the time; a design that runs Opus only for parts (e.g. 3D model) while the lesson stays on Sonnet already avoids that.
- The per-lesson tail write (~2.3k tokens at 2x, $0.67 of $5.96) cannot be suppressed through the CLI without losing reads (`DISABLE_PROMPT_CACHING` disables everything). It can be reduced only by shortening the user message (thread summaries, audience lines, the long last-line reminders, the Circle image) or by the 5m TTL (1.25x).
- Pre-warming with `max_tokens: 0` is an API feature; Sticky's pre-warm only starts the process and sends nothing, which is correct for the CLI (no free way to pre-write the cache).

### Gaps
- Whether cache writes count against subscription plan limits at the 2x rate (the CLI's estimate says so; plan accounting is not documented in the sources found).
- Whether Codex App Server accepts a client-chosen `prompt_cache_key` or a `model` override on `thread/start`/`turn/start`: the App Server README fetched did not document `baseInstructions`, `model`, `outputSchema` or cache keys.
- Exact tokens per prompt variant: no tokenizer was run (no API key; `count_tokens` needs one).

## 3. Output compression: DSL design, defaults, structured output

### Takeaway
Output is the largest single cost (53% of Claude spend; output is 5x input price, ~100x cache-read price). In cached scripts 64% of characters are quoted human text (bubbles, labels, speak lines), 16% key names, 5% action names, 3% numbers, so DSL syntax trimming can save perhaps 10–20% of lesson output, while the larger levers are duplicated text (voice `speak=`), lesson length, hidden thinking, and the 3–4k-token picture/3D calls.

### Cited Findings
- Output-token share: Sonnet 53%, Opus 54% of cost; Haiku ~40% — local regression on usage.jsonl
- Lesson output medians: 699 tokens (IQR 377–1,062); script lines median 22 (IQR 10–38); billed output tokens per script line: Haiku 24.0, Sonnet 33.5, Opus 31.3, Codex 30.4; cached scripts average 59 characters per line — local analysis of usage.jsonl and the lesson cache
- Composition of 80 recent cached scripts (151,517 chars): quoted strings 63.7%, `key=` names 15.9%, action names 5.2%, numbers 3.3%; most common keys `id` (825), `text` (796), `who` (671), `label` (333), `part` (302), `speak` (264), `at` (195), `mood` (191); most common actions `say` (549), `show` (302), `send` (92), `title` (90), `note` (82) — local analysis of the lesson cache
- Voice on: "every say of me also gets speak=\"...\" with what a warm teacher says aloud (10 to 25 words …)" — [brain/prompt.js](brain/prompt.js) `voiceAsk`; architecture: no `speak=` when voice is off "so no tokens are spent" — [architecture.md](docs/explanation/architecture.md)
- Recipes already let one line play a whole event, and accept positional params (`battle north south`) — [brain/prompt.js](brain/prompt.js) `RECIPE_RULES`
- Historic comparison: engine script output 266/289 tokens vs raw JavaScript 3,251/1,965 tokens, which motivated the DSL — [history.md](history.md)
- Thinking cannot be turned off on Haiku/Sonnet/Opus 5.5; it is billed as output; effort is the only control (Opus 5.5 and Haiku 5.5 default `medium`) — Claude API skill (thinking table), [Claude Code env vars](https://code.claude.com/docs/en/env-vars)
- Drawn pictures output 2.4k–3.4k tokens, 3D models ~3.8k (history: one model 4,758 tokens, $0.059) — local analysis; [history.md D-019](history.md)

### Inferences
- 59 visible characters per line at ~2.7–3.5 chars/token is ~17–22 tokens, versus 24–33 billed: roughly 25–40% of lesson output may be hidden adaptive thinking (or lines not counted, such as `meta`/`memo`). Logging the answer's visible character count next to `output` would measure it. Effort is already `low` (the lowest), so the lever is the prompt's "start writing script lines immediately" wording, already present in reader prompts.
- Defaults that let the model omit fields (low risk, engine-side): `say` defaulting to `who=me` and a bare first quoted string as `text` (`say "…"`), `show p1 fan` positional, `+` concurrency already exists. `who=` + `text=` alone are ~1,500 occurrences × ~4 tokens in the sample, ~5–8% of output. Must stay forgiving (unknown forms warn/skip) and keep old scripts parsing; bump the prompt version.
- Voice: deriving the spoken line locally from `text` when they would be near-identical, or asking for `speak=` only on key lines, could save roughly a third of `say` output with voice on; quality tradeoff (the teacher-style speech is a deliberate feature), so it needs an A/B on the lesson bench.
- Length caps belong in the user message's last line, where Haiku follows best (the app already does this for DEPTH short: "at most 24 lines"); a similar cap for medium depth would bound the long tail (75th percentile is 38 lines).
- Structured output (JSON schema) would increase tokens (quotes, braces, repeated keys) and break streaming; keep the line DSL.
- Pictures: the compact SVG prompt (under 3,000 characters vs 9,000) is used only on Codex; using it on Claude too would roughly halve picture output, with a visual-quality tradeoff to check.

### Gaps
- No measurement of how much of `output_tokens` is thinking versus visible text; the CLI's stream does not expose thinking text by default.
- No A/B data yet on lesson quality when key names are dropped.

## 4. Model routing: Haiku vs Sonnet vs Opus, cascades

### Takeaway
The cheapest big win is routing by request type rather than by slider alone: Haiku is 20x cheaper per token than Sonnet and the median Haiku lesson cost $0.0006 vs $0.018 on Sonnet. A generate-then-check cascade is a poor fit for a streamed, already-playing lesson, but Sticky already has a cheap quality checker (`lessoncheck.js`) that could drive offline routing rules.

### Cited Findings
- Haiku 5.5 $0.10/$0.50, Sonnet 5.5 $2/$10, Opus 5.5 $4/$20 per MTok — Claude API skill model table
- Measured median lesson cost: Haiku $0.0006, Sonnet $0.018–0.025, Opus $0.089–0.113 — local analysis of usage.jsonl
- Slider choice applies to everything; "The tier is never upgraded for images"; pictures follow the tier (Low none, Medium one, High one per scene); photo vision uses Haiku for Low (~$0.0004) and Sonnet otherwise (~$0.008) — [settings-and-data.md](docs/reference/settings-and-data.md)
- The 3D modeller is always Sonnet (Opus on High); "Haiku's 3D code was not tried: the owner chose quality over tokens for models" — [brain/model3d.js](brain/model3d.js)
- "Before building a multi-model cost cascade, measure the simpler alternative first - the most capable model at lower effort … caches are model-scoped, so a cascade forfeits cache reuse across its models" — Claude API skill (effort guidance)
- RouteLLM (learned router between a strong and weak model): cost reductions of over 85% on MT Bench, 45% on MMLU, 35% on GSM8K versus always using the strong model — [RouteLLM project page](https://sky.cs.berkeley.edu/project/routellm/), [arXiv 2406.18665](https://arxiv.org/html/2406.18665v2)
- FrugalGPT cascade: "match the performance of the best individual LLM (e.g. GPT-4) with up to 98% cost reduction" (best case) — [FrugalGPT, arXiv 2305.05176](https://arxiv.org/pdf/2305.05176)
- Cascades depend on a quality estimate; "everything rests on the quality estimate" — [Stanford review of routing vs cascades](https://web.stanford.edu/~shuhuiq/blog/review-routing-cascades.html)
- Codex tiers only change effort on the user's default model; GPT-6 Luna costs 2.5/12.5 credits per MTok vs GPT-6.2 Sol 50/250 (20x), with Plus estimates of 350–3,000 vs 17–180 local messages per five hours — [ChatGPT/Codex pricing](https://learn.chatgpt.com/docs/pricing); [brain/codex.js](brain/codex.js)
- Existing routing signals in the app: `QUICK_WORDS`, `BOARD_WORDS`, `DRAW_WORDS`, `WANTS_3D` regexes; `lessoncheck.js` scores whiteboard lessons (bench mean 76–87/100) — [brain/prompt.js](brain/prompt.js), [issues.md I-72](issues.md)

### Inferences
- Rule-based routing (no extra call): quick answers (whiteboard off, definitions, "what does this mean") on Haiku even when the slider is Medium; Sonnet for board lessons and Circle; Opus only for the 3D modeller on High. Expected saving: every quick answer moved from Sonnet to Haiku is ~30x cheaper. Quality risk: Haiku rule-following issues recorded in history (I-86, I-97); quick answers have the smallest prompt and fewest rules, so they are the safest to move.
- Offline cascade: run the Haiku-vs-Sonnet lesson bench (`tools/lesson-bench.js`) by question category and route only categories where Haiku's `lessoncheck` score is within a margin. That is RouteLLM's idea without a learned router.
- Live cascade (Haiku first, re-run on Sonnet if `lessoncheck` fails) doubles cost on failures and breaks the streaming experience; not recommended for lessons, possibly fine for background parts (e.g. learned moves).
- Codex: add a per-tier model (light model for Low) on `thread/start`, if the App Server accepts it; this is the Codex equivalent of Haiku and likely the biggest Codex usage saver.

### Gaps
- No quality data comparing Haiku vs Sonnet per question category beyond the 5–10-question benches in issues.md.
- Codex App Server `model` parameter support not confirmed in the fetched README.

## 5. Reusing lessons and sub-assets (lesson cache, semantic cache, 3D/picture library)

### Takeaway
Sticky's lesson cache is an exact-match cache keyed by prompt version, provider/tier and the full user message (plus image hash), so it hit only ~13 of ~300 requests in the log. 3D models and drawn pictures (the most expensive calls, 2.4–4.8k output tokens each) are cached only inside their lesson, so the same "heart" or "jet engine" is regenerated for every new lesson.

### Cited Findings
- Cache key: `sha256(version + tier + user message [+ screenshot hash][+ context image hash])`; reader/chat keys add file/page/question/depth — [brain/index.js](brain/index.js)
- "a changed thread or audience can change the cache key. Very short answers are not always cached" — [architecture.md](docs/explanation/architecture.md); cache holds up to 400 files; "a cached lesson replays only for the same form" — [settings-and-data.md](docs/reference/settings-and-data.md)
- Cache hits in the log: 13 (question 6, screen 5, web page 1, pdf 1) — local analysis of usage.jsonl
- "The script and its model are cached together, so a replay is free"; 3D model cost $0.033–0.059 each; I-94 already stopped paying for both a picture and a 3D model of the same thing — [brain/model3d.js](brain/model3d.js), [history.md D-019](history.md), [issues.md I-94](issues.md)
- Real photos from Wikimedia Commons cost ~$0.0004 (Haiku) to $0.008 (Sonnet) versus ~$0.03–0.07 for a drawn picture — [history.md](history.md)
- Product constraint: "Build general animation verbs and reusable data/recipes, not topic-specific engine code" — [AGENTS.md](AGENTS.md)

### Inferences
- 3D model library (highest value per asset): key generated models by `MODEL3D_VERSION` + normalized `make=` text + part list, store them outside the lesson cache, and on a later `model3d … make=` with the same key (or the same id/part names) replay from the library. Saves one Sonnet/Opus call (~$0.03–0.06, ~20–30 s) per repeat. A shipped starter set of common teaching models (heart, cell, jet engine, lungs…) as data files fits the "reusable data" constraint; licensing is clean because the app generated them. Quality risk: a library model's parts may not match a new lesson's part names; mitigate by letting the lesson prompt see the library's available models and their part names (adds input tokens, cached) or by matching only on exact part sets.
- Same for drawn pictures (keyed by `about` + parts), with lower value since photos and 3D models already replace many pictures.
- Semantic lesson cache: an embedding search is not available dependency-free, but a normalized key (lowercase, punctuation/stopwords removed, same variant/tier/audience level, no thread, no screen content) would catch rephrased repeats like "how does dns work?" vs "How DNS works". Offer replay as a choice ("Replay your earlier lesson?") rather than silently, because audience and thread context matter for quality.
- GPTCache-style semantic caching was not researched further (no primary source fetched); it requires an embedding model, which conflicts with the dependency-free constraint unless a provider call is used.

### Gaps
- No data on how often real users repeat topics; the log is development traffic.
- No source fetched on semantic caching accuracy (false-hit rates) for teaching content.

## 6. Context trimming and image token costs

### Takeaway
Page/selection content is already trimmed to ~1,100 estimated tokens (1,400 for code), which, given the ~2.7 chars/token of real text, is closer to ~1,600 real tokens. Circle crops cost `ceil(w/28) × ceil(h/28)` visual tokens (a 1024×581 crop ≈ 777 tokens) and they are in the per-lesson tail, so they are written at 2x and never reused. Image downscaling and dropping the resent earlier circle are modest but real savings.

### Cited Findings
- `BUDGET_TOKENS = 1100` (≈ 4,400 characters), paragraphs most related to the selection/title kept in order; code 1,400; focus ≤ 600 characters; question ≤ 500 characters — [brain/context.js](brain/context.js)
- Circle crop: resized to max width 1280, JPEG quality 82; raw pixels for snapping stay local — [brain/screenshot.js](brain/screenshot.js), [architecture.md](docs/explanation/architecture.md)
- "An image costs `ceil(width / 28) * ceil(height / 28)` visual tokens"; high-resolution tier (Claude 4.7 and later) max long edge 2576 px / 4,784 visual tokens; images over the limit are downscaled — Claude API skill `shared/vision-coordinates.md`, [Vision docs](https://platform.claude.com/docs/en/build-with-claude/vision.md)
- Logged Circle crops 1024×581 → Sonnet cache write 2,949–2,952 tokens; 1024×592 → 3,235–4,180 — local analysis of usage.jsonl
- "A follow-up within 10 minutes of a circle resends the circled image, so it runs on Sonnet (~$0.014-0.04) even for 'give me a short note' that only needs the thread text" — [issues.md I-36](issues.md)
- LLMLingua-2 compresses prompts 2x–5x with a BERT-level token classifier — [LLMLingua-2, arXiv 2403.12968](https://arxiv.org/pdf/2403.12968); accuracy with Claude Haiku 4.5 fell from ~90% at 0.75 retention to ~75% at 0.50 in one audit — [arXiv 2608.26175](https://arxiv.org/pdf/2608.26175) (as summarized by search; full paper not read)

### Inferences
- Image: a full-width crop at 1280×720 is 46×26 = 1,196 tokens; capping the long edge at ~1000 px (≈ 36×21 = 756 tokens for 16:9) saves ~35–40% of image tokens. On Sonnet that is ~440 tokens × $4/MTok ≈ $0.002 per Circle lesson, ~10% of a Sonnet Circle lesson. Tradeoff: small text and thin strokes on the page; mark coordinates are rescaled anyway (`map.sentW/sentH`). Should be tested on text-heavy crops; keep 1280 for crops with small text, or choose size by measured text height.
- I-36: send the earlier circled image only when the follow-up asks for details (code, numbers, "this line"), otherwise rely on the memo line (≤ 200 chars) that already describes it.
- Learned-content compression (LLMLingua) is a poor fit: content is already ≤ ~1.6k tokens, the static prompt is cached at 0.05x, and it needs a Python/BERT dependency. The only input cost that matters is the uncached tail and cold writes.
- Fix `approxTokens` (chars/4) to reflect real tokenization if the budget is meant in real tokens; this is a calibration, not a saving.

### Gaps
- No measured quality impact of smaller Circle crops on Sticky's mark/snap accuracy.

## 7. External projects and write-ups with applicable techniques

### Takeaway
The applicable external ideas are prompt-prefix discipline and TTL choice (Anthropic and OpenAI caching guides), keep-alive pings (aider), router/cascade design (RouteLLM, FrugalGPT), and per-request-type model choice; prompt compression (LLMLingua) and structured outputs do not fit Sticky.

### Cited Findings
- Aider caches system prompt, read-only files, repo map and chat files with `--cache-prompts`; `--cache-keepalive-pings N` pings every 5 minutes up to N times after each message to keep the cache warm — [aider caching docs](https://aider.chat/docs/usage/caching.html)
- Anthropic guidance: keep stable content first, volatile content after the last breakpoint; choose TTL by the start-to-start gap; under 5 minutes the 1-hour TTL "buys nothing … except the doubled write price"; a keep-alive with `max_tokens: 0` is cheaper than 1-hour TTL on some models — Claude API skill `shared/prompt-caching.md`
- OpenAI guidance: stable prefix first, consistent tools and schemas, stable `prompt_cache_key` (pre-GPT-5.6), monitor `cached_tokens` — [OpenAI prompt caching guide](https://developers.openai.com/api/docs/guides/prompt-caching)
- RouteLLM and FrugalGPT results as in section 4 — [RouteLLM](https://sky.cs.berkeley.edu/project/routellm/), [FrugalGPT](https://arxiv.org/pdf/2305.05176)

### Inferences
- Keep-alive pings are not usable through the CLI (no `max_tokens: 0`; a ping would be a real request with output), and Claude Code's 1-hour TTL already plays that role for subscription users.
- The Anthropic and OpenAI advice confirms Sticky's main design (static per-variant system prompt, volatile content in the user message); the gaps are TTL per call type, a shared core with a boundary, and fewer variants.

### Gaps
- No good primary source found on token-efficient DSL design for LLM output; the evidence for DSL savings is Sticky's own history.

## 8. Ranked techniques for Sticky (savings and tradeoffs)

### Takeaway
Ordered by expected saving per unit of quality risk, using the measured cost mix (output 53%, cold cache writes 34%, tail writes 11%, reads 2%).

### Cited Findings
- Cost mix and per-kind medians as in section 2 — local analysis of usage.jsonl
- Code locations as cited in sections 1–6 — [brain/claude.js](brain/claude.js), [brain/codex.js](brain/codex.js), [brain/prompt.js](brain/prompt.js), [brain/index.js](brain/index.js), [brain/model3d.js](brain/model3d.js), [brain/picture.js](brain/picture.js), [brain/screenshot.js](brain/screenshot.js)

### Inferences
1. Per-call TTL (`CLAUDE_CODE_PROMPT_CACHE_TTL=5m` in the spawn env for Opus tier, pictures, 3D modeller/repairs, photo vision, moves). Where: `startClaude` env in brain/claude.js, passed via `runModel` options. Saving: −37.5% on cold writes for those calls; ~28% of an Opus lesson; low quality risk (none). Needs CLI ≥ 2.1.242 and a version check.
2. Route quick answers to Haiku regardless of slider (and Codex Low to a light model). Where: `explain()` tier selection in brain/index.js; Codex `thread/start`. Saving: ~30x on each moved quick answer; medium quality risk, bench first.
3. 3D model (and picture) library keyed by normalized `make=`/parts. Where: `startModel3d` path in brain/index.js and a library folder in userData. Saving: ~$0.03–0.06 and 20–30 s per repeated model; low risk for exact matches.
4. Shared cached core + `__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__` before variant sections. Where: `systemFor` in brain/prompt.js. Saving: avoids a full 9–12k-token cold write (≈ $0.04–0.05 on Sonnet at 2x) on each settings toggle; low risk if the text is unchanged, only reordered; must re-run prompt tests and bump versions.
5. DSL defaults (`say "…"` = `who=me text=`, positional `show`). Where: engine parser and prompt grammar. Saving: ~5–10% of lesson output; low-medium risk; keep old forms working.
6. Voice `speak=` only where it differs from the bubble (or derived locally). Saving: up to roughly a third of `say` output with voice on; medium quality risk (teacher voice is a feature).
7. Measure thinking overhead (log visible chars) and keep "start writing immediately" wording in every prompt. Saving: unknown, possibly 25–40% of output is hidden thinking.
8. Circle image long edge ~1000 px when the crop has no small text; I-36 conditional image resend. Saving: ~$0.002 per Sonnet Circle lesson, more on follow-ups; low-medium risk on fine detail.
9. Normalized-question lesson replay offered to the user. Saving: depends on repeat rate (unknown); no quality risk if offered, not forced.
10. Compact SVG prompt on Claude too. Saving: roughly half of picture output (~$0.02 per Sonnet picture); medium visual-quality risk.
Not recommended: `--bare` (needs API key), `--json-schema` (no streaming, more tokens), live Haiku→Sonnet cascades for lessons (double cost on failure, streaming already shown), LLMLingua (dependency, little uncached input to compress), disabling caching.

### Gaps
- All savings above are estimates from one week of development logs; each should be verified with the lesson bench (quality) and a before/after usage.jsonl comparison (cost), as the project's testing rules require.
