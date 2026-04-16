# InfoAddict Blog Autopilot

A Paperclip skill that runs the full blog content pipeline for infoaddict.com:
daily ideation → topic selection → research & writing → image generation → staged Sanity publish.

---

## Prerequisites

- Paperclip running locally (`npx paperclipai onboard --yes`)
- Node.js 20+
- A Sanity.io editor-level API token for the infoaddict.com project
- A Google AI Studio API key (free at https://aistudio.google.com/apikey)

---

## Directory Structure

```
blog-autopilot/
├── SKILL.md                        ← Paperclip skill root
├── README.md                       ← This file
├── test-post.json                  ← Sample post for testing
├── .paperclip/
│   └── topic-memory.json           ← Rolling topic history (auto-managed)
├── agents/
│   ├── content-director.md         ← Orchestrator agent definition
│   ├── idea-scout.md               ← Daily ideation agent
│   └── research-writer.md          ← Research + writing agent
├── skills/
│   ├── infoaddict-voice.md         ← Voice and tone guide
│   ├── sanity-publish.md           ← Sanity integration guide
│   └── topic-memory.md             ← Topic deduplication guide
└── scripts/
    ├── publish-to-sanity.js        ← Sanity publisher (run at approval)
    └── markdown-to-pt.js           ← Markdown → Portable Text converter
```

---

## Setup

### 1. Place the skill files

Copy this `blog-autopilot/` directory into your Paperclip working directory,
or into the repo your Paperclip agents have access to.

### 2. Set environment variables

In Paperclip's env config (or your `.env` file):

```
SANITY_PROJECT_ID=your_project_id
SANITY_DATASET=production
SANITY_API_TOKEN=your_editor_token
SANITY_API_VERSION=2024-01-01
GEMINI_API_KEY=your_gemini_key
```

To get your Sanity token:
1. Go to sanity.io/manage → your project → API → Tokens
2. Add a new token with **Editor** permissions
3. Copy the token value (shown once)

To get your Gemini key:
- Visit https://aistudio.google.com/apikey
- Create a new key (free tier available, paid for production use)

### 3. Test the publisher

Before wiring up Paperclip, confirm the scripts work:

```bash
# Validate markdown conversion and document structure (no API calls)
node blog-autopilot/scripts/publish-to-sanity.js --input blog-autopilot/test-post.json --dry-run

# Full test with real API calls (creates a Sanity draft + generates an image)
SANITY_PROJECT_ID=xxx SANITY_DATASET=production SANITY_API_TOKEN=xxx GEMINI_API_KEY=xxx \
  node blog-autopilot/scripts/publish-to-sanity.js --input blog-autopilot/test-post.json
```

A successful run prints a Sanity Studio URL at the end. Check the draft appears in your studio.

### 4. Create the Paperclip company

In the Paperclip UI:
- **Name:** InfoAddict Content Engine
- **Goal:** Publish 3+ high-quality blog posts per week on infoaddict.com that establish Dan Crane's authority as a fractional CTO and digital transformation executive.

### 5. Add agents

| Agent | Runtime | Trigger | Budget | Skills path |
|-------|---------|---------|--------|-------------|
| Content Director | Claude Sonnet | Heartbeat: `30 7 * * *` (AEST) | $5/mo | `blog-autopilot/agents/content-director.md` |
| Idea Scout | Claude Haiku | Task assignment | $2/mo | `blog-autopilot/agents/idea-scout.md` |
| Research Writer | Claude Sonnet | Task assignment | $15/mo | `blog-autopilot/agents/research-writer.md` |

The Visual Producer from the original PRD is no longer a separate agent — image generation
is handled automatically by `publish-to-sanity.js` via the Gemini API.

### 6. First run

Trigger the Content Director heartbeat manually once from the Paperclip UI to confirm:
- Daily brief ticket is created
- Ideas look appropriate for infoaddict.com
- Notification arrives as expected

Then pick a topic and run through the full cycle once before enabling the daily schedule.

---

## Daily Workflow (once live)

```
07:30 AEST  Content Director fires
            → Idea Scout generates 5 ideas
            → Brief ticket posted in Paperclip

Dan's morning   Review brief in Paperclip (mobile or desktop)
                Reply: 1, 2, 3, 4, 5, or "custom: <topic>"

~20 mins    Research Writer completes draft
            → Approval ticket posted with full markdown + image prompt

Dan reviews     Reply "approve" (or "approve: <edits>")

~2 mins     publish-to-sanity.js runs:
            → Nano Banana 2 generates featured image
            → Post staged as draft in Sanity Studio
            → Studio URL posted to ticket

Dan's time  Open Sanity Studio → review → publish when ready
```

---

## Adjusting the Schedule

The heartbeat cron `30 7 * * *` fires at 07:30 in the timezone configured in Paperclip.

- **Currently:** AEST (UTC+10) — set during Penang-to-Sapphire Coast transition
- **Adjust to:** whatever suits your morning routine post-relocation
- **To change:** update the Content Director agent's heartbeat config in Paperclip UI

---

## Costs

| Component | Estimated monthly |
|-----------|-----------------|
| Content Director (Claude Sonnet, orchestration only) | ~$3–5 |
| Idea Scout (Claude Haiku, 30 calls/month) | ~$1–2 |
| Research Writer (Claude Sonnet, 3 searches + writing per post) | ~$10–15 |
| Nano Banana 2 image generation (~20 images/month) | ~$1–2 |
| **Total** | **~$15–24/month** |

Actual costs depend on post frequency and Research Writer query depth.
Monitor via Paperclip's budget dashboard and adjust agent budgets accordingly.

---

## Troubleshooting

**Dry-run passes but live publish fails with 401**
→ Check `SANITY_API_TOKEN` is set and has Editor (not Viewer) permissions.

**Image generation returns no `inlineData`**
→ Gemini occasionally returns a text refusal instead of an image for certain prompts.
   The script logs the response. Adjust the `imagePrompt` to be less specific about
   colours or style references if this happens repeatedly.

**Portable Text body looks empty in Sanity Studio**
→ Run the dry-run and check the block count output. If 0 blocks, the `body` field
   in the post JSON may have escaped newlines (`\\n` instead of `\n`). The Research
   Writer should return actual newlines in the JSON string.

**Topic memory grows too large**
→ The `topic-memory.md` skill trims to 60 entries automatically. If the file gets
   corrupted, delete it and recreate with `{ "topics": [] }`.
