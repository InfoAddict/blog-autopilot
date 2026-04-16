# Sanity Publish Skill

This skill teaches agents how to publish a post to the infoaddict.com Sanity CMS.
All posts are created as **staged drafts** (`drafts.*` prefix). Dan publishes from
Sanity Studio when ready.

## Schema Reference

The `post` document type has these fields (all required fields marked *):

| Field | Type | Notes |
|-------|------|-------|
| `title` * | string | Max 100 chars |
| `slug` * | `{ _type: 'slug', current: string }` | URL-safe, max 96 chars, auto from title |
| `excerpt` * | string | 150–160 chars ideal, max 300 |
| `category` * | string | Must be one of the valid values below |
| `tags` | string[] | Keywords, e.g. `["AI", "automation"]` |
| `readTime` | number | Minutes (1–120) |
| `publishedAt` | datetime | ISO8601 string |
| `featured` | boolean | Default `false` |
| `mainImage` | image object | See structure below |
| `body` * | Portable Text array | Converted from markdown |
| `seo` | object | metaTitle, metaDescription, etc. |

### Valid category values
```
"Digital Strategy"
"Emerging Tech"
"Leadership"
"Case Studies"
```

### mainImage structure
```json
{
  "_type": "image",
  "asset": { "_type": "reference", "_ref": "image-<assetId>-<dimensions>-<format>" },
  "alt": "Descriptive alt text for screen readers",
  "caption": "Optional caption"
}
```

### seo object structure
```json
{
  "metaTitle": "Max 60 chars, overrides title in <title> tag",
  "metaDescription": "Max 160 chars, overrides excerpt in Google snippets",
  "noIndex": false
}
```

## Publishing Process

**Always use the Node.js script** — do not attempt to construct Sanity API calls
manually. Run:

```bash
node scripts/publish-to-sanity.js --input post.json
```

Where `post.json` is the structured post object from Research Writer (see format below).
The script handles: image download → Sanity asset upload → markdown-to-PT conversion →
document creation.

## Input Format for publish-to-sanity.js

```json
{
  "title": "string",
  "slug": "url-safe-string",
  "excerpt": "150–160 char summary",
  "category": "Digital Strategy",
  "tags": ["AI", "automation"],
  "readTime": 5,
  "body": "## Markdown body string\n\nWith full content...",
  "seo": {
    "metaTitle": "Optional override title",
    "metaDescription": "Optional override description"
  },
  "imageUrl": "https://dalle-image-url.png",
  "imageAlt": "Descriptive alt text"
}
```

## What the Script Does

1. Downloads the image from `imageUrl`
2. Uploads it to Sanity asset pipeline → gets `_ref`
3. Converts `body` markdown string to Portable Text array
4. Constructs the full Sanity document
5. Runs `createOrReplace` mutation with `drafts.<uuid>` ID
6. Returns the draft URL: `https://[projectId].sanity.studio/desk/post;drafts.<id>`

## Error Handling

| Error | Action |
|-------|--------|
| 401 Unauthorized | Report to Content Director — do not retry. Check `SANITY_API_TOKEN`. |
| Image download fails | Retry once. If still failing, create post without image and flag for manual upload. |
| Markdown conversion error | Log the problematic markdown block and skip it. Post body may be incomplete — flag for review. |
| Network timeout | Retry with 5s delay, max 2 retries. If still failing, save `post.json` to disk and report path. |

## Verification

After publish, confirm by fetching:
```
GET https://{SANITY_PROJECT_ID}.api.sanity.io/v{SANITY_API_VERSION}/data/doc/{SANITY_DATASET}/drafts.{id}
```
A `200` response with the document confirms success.
