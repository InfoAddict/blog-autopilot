# Topic Memory Skill

This skill manages a rolling list of recently used blog post topics to prevent
repetition in daily idea generation.

## Storage

Topic memory is stored in a local JSON file at:
```
.paperclip/topic-memory.json
```

If the file doesn't exist, create it with an empty array.

## Schema

```json
{
  "topics": [
    {
      "title": "string — the post title",
      "slug": "string — the url slug",
      "publishedAt": "ISO8601 date string or null if still draft",
      "addedAt": "ISO8601 date string — when added to memory"
    }
  ]
}
```

## Operations

### Read (before idea generation)

```bash
cat .paperclip/topic-memory.json
```

Extract the `title` field from the last 30 entries and pass them to Idea Scout
as context to avoid.

### Write (after successful Sanity publish)

Append a new entry to the `topics` array:
```json
{
  "title": "Post Title Here",
  "slug": "post-title-here",
  "publishedAt": null,
  "addedAt": "2026-04-16T07:30:00+10:00"
}
```

Update `publishedAt` when Dan confirms the post has gone live (optional).

### Trim (keep manageable)

If the `topics` array exceeds 60 entries, remove the oldest 10 before writing.
The rolling window covers roughly 2–3 months of posts.

## Using in Idea Scout Prompt

Inject the recent titles into the idea generation prompt like this:

```
Recently covered topics (do not repeat or closely overlap these):
- [title 1]
- [title 2]
- [title 3]
... (up to 30)

Generate 5 *distinct* post ideas that cover different ground.
```
