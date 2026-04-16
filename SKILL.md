# InfoAddict Blog Autopilot — Skill

This skill gives your agents everything they need to run the InfoAddict blog
content pipeline end-to-end: daily ideation, research, writing, image generation,
and staged publishing to Sanity.io.

## Skill Files

| File | Purpose |
|------|---------|
| `skills/infoaddict-voice.md` | Voice, tone, and structure rules for all written output |
| `skills/sanity-publish.md` | How to construct and publish a Sanity document |
| `skills/topic-memory.md` | How to read/write the topic history to avoid repetition |
| `scripts/publish-to-sanity.js` | Node.js script — run this to push a post to Sanity |
| `scripts/markdown-to-pt.js` | Converts markdown body string to Sanity Portable Text array |
| `agents/content-director.md` | Content Director agent definition and workflow |

## Quick Reference — Full Pipeline

```
1. [07:30 AEST heartbeat]
   → Read topic-memory to get recently used topics
   → Generate 5 ideas (avoiding repeats)
   → Post daily brief as Paperclip ticket + comment
   → Set ticket status: AWAITING_SELECTION

2. [Dan replies with 1–5, "custom: <topic>", or "skip"]
   → Delegate research + writing task
   → Research Writer: web search (max 3 queries) → draft JSON
   → Delegate image generation task
   → Visual Producer: DALL·E 3 → image URL
   → Attach draft + image to approval ticket
   → Set ticket status: AWAITING_APPROVAL

3. [Dan replies "approve", "approve: <edits>", or "reject"]
   → On approve: run scripts/publish-to-sanity.js
   → Sanity document created in drafts.* (staged)
   → Write topic to topic-memory
   → Close ticket with Sanity draft URL

4. [Dan publishes from Sanity Studio when ready]
```

## Environment Variables Required

```
SANITY_PROJECT_ID=          # Your Sanity project ID
SANITY_DATASET=production
SANITY_API_TOKEN=           # Editor-level token
SANITY_API_VERSION=2024-01-01
OPENAI_API_KEY=             # For DALL·E 3 image generation
```

## Costs (Estimated Monthly)

| Agent | Budget |
|-------|--------|
| Content Director (orchestration) | $5 |
| Idea Scout (Haiku ideation) | $2 |
| Research Writer (Sonnet writing) | $15 |
| Visual Producer (DALL·E 3 images) | $5 |
| **Total** | **~$27** |
