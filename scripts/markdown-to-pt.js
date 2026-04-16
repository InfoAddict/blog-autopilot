/**
 * markdown-to-pt.js
 * 
 * Converts a markdown string to a Sanity Portable Text array.
 * Handles: h2/h3/h4, blockquote, bullet/numbered lists, paragraphs,
 * inline bold/italic/code, external links, and inline images.
 * 
 * Scoped to the infoaddict.com post schema — no custom marks outside
 * what's defined in post.ts.
 */

'use strict'

const { randomUUID } = require('crypto')

/**
 * @param {string} markdown
 * @returns {Array} Sanity Portable Text blocks
 */
function markdownToPortableText(markdown) {
  if (!markdown || typeof markdown !== 'string') return []

  const lines = markdown.split('\n')
  const blocks = []

  let i = 0
  while (i < lines.length) {
    const line = lines[i]

    // Skip empty lines (they're just paragraph separators)
    if (line.trim() === '') {
      i++
      continue
    }

    // ── Headings ──────────────────────────────────────────────────────────────
    const h4Match = line.match(/^####\s+(.+)$/)
    const h3Match = line.match(/^###\s+(.+)$/)
    const h2Match = line.match(/^##\s+(.+)$/)
    // We skip H1 — the post title is rendered separately

    if (h2Match || h3Match || h4Match) {
      const style = h4Match ? 'h4' : h3Match ? 'h3' : 'h2'
      const text = (h4Match || h3Match || h2Match)[1]
      blocks.push(textBlock(text, style))
      i++
      continue
    }

    // ── Blockquote ────────────────────────────────────────────────────────────
    if (line.match(/^>\s+/)) {
      const quoteLines = []
      while (i < lines.length && lines[i].match(/^>\s*/)) {
        quoteLines.push(lines[i].replace(/^>\s*/, ''))
        i++
      }
      blocks.push(textBlock(quoteLines.join(' '), 'blockquote'))
      continue
    }

    // ── Bullet List ───────────────────────────────────────────────────────────
    if (line.match(/^[-*]\s+/)) {
      while (i < lines.length && lines[i].match(/^[-*]\s+/)) {
        const text = lines[i].replace(/^[-*]\s+/, '')
        blocks.push(listBlock(text, 'bullet'))
        i++
      }
      continue
    }

    // ── Numbered List ─────────────────────────────────────────────────────────
    if (line.match(/^\d+\.\s+/)) {
      while (i < lines.length && lines[i].match(/^\d+\.\s+/)) {
        const text = lines[i].replace(/^\d+\.\s+/, '')
        blocks.push(listBlock(text, 'number'))
        i++
      }
      continue
    }

    // ── Inline image (rare but supported in body) ─────────────────────────────
    // ![alt](url) on its own line
    const imgMatch = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (imgMatch) {
      // We can't upload inline images automatically — insert a placeholder block
      // that flags the image for manual attention
      blocks.push({
        _type: 'block',
        _key: key(),
        style: 'normal',
        markDefs: [],
        children: [{
          _type: 'span',
          _key: key(),
          marks: ['em'],
          text: `[Image: ${imgMatch[1] || imgMatch[2]}]`,
        }],
      })
      i++
      continue
    }

    // ── Paragraph ─────────────────────────────────────────────────────────────
    // Collect consecutive non-empty, non-special lines as one paragraph
    const paraLines = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].match(/^#{1,4}\s/) &&
      !lines[i].match(/^>\s/) &&
      !lines[i].match(/^[-*]\s/) &&
      !lines[i].match(/^\d+\.\s/)
    ) {
      paraLines.push(lines[i])
      i++
    }

    if (paraLines.length > 0) {
      blocks.push(textBlock(paraLines.join(' '), 'normal'))
    }
  }

  return blocks
}

// ─── Block constructors ───────────────────────────────────────────────────────

function textBlock(markdown, style) {
  const { children, markDefs } = parseInline(markdown)
  return {
    _type: 'block',
    _key: key(),
    style,
    markDefs,
    children,
  }
}

function listBlock(markdown, listItem) {
  const { children, markDefs } = parseInline(markdown)
  return {
    _type: 'block',
    _key: key(),
    style: 'normal',
    listItem,
    level: 1,
    markDefs,
    children,
  }
}

// ─── Inline parser ────────────────────────────────────────────────────────────
// Handles: **bold**, _italic_, `code`, [text](url) — in that priority order

function parseInline(text) {
  const markDefs = []
  const children = []

  // Tokenise the inline markdown into segments
  // We use a simple regex-based approach to walk the string
  const pattern = /(\*\*(.+?)\*\*|_(.+?)_|\*(.+?)\*|`(.+?)`|\[(.+?)\]\(([^)]+)\))/g

  let lastIndex = 0
  let match

  while ((match = pattern.exec(text)) !== null) {
    // Text before this match
    if (match.index > lastIndex) {
      const plain = text.slice(lastIndex, match.index)
      if (plain) children.push(span(plain, []))
    }

    const full = match[0]

    if (full.startsWith('**')) {
      // Bold
      children.push(span(match[2], ['strong']))
    } else if (full.startsWith('`')) {
      // Inline code
      children.push(span(match[5], ['code']))
    } else if (full.startsWith('[')) {
      // Link
      const linkText = match[6]
      const href = match[7]
      const isInternal = href.startsWith('/') || href.startsWith('#')

      if (isInternal) {
        const markKey = `internalLink_${key()}`
        markDefs.push({
          _type: 'internalLink',
          _key: markKey,
          href,
        })
        children.push(span(linkText, [markKey]))
      } else {
        const markKey = `link_${key()}`
        markDefs.push({
          _type: 'link',
          _key: markKey,
          href,
          blank: true,
        })
        children.push(span(linkText, [markKey]))
      }
    } else if (full.startsWith('_') || full.startsWith('*')) {
      // Italic
      children.push(span(match[3] || match[4], ['em']))
    }

    lastIndex = match.index + full.length
  }

  // Remaining text after last match
  if (lastIndex < text.length) {
    const remaining = text.slice(lastIndex)
    if (remaining) children.push(span(remaining, []))
  }

  // If nothing was parsed (plain text only)
  if (children.length === 0 && text) {
    children.push(span(text, []))
  }

  return { children, markDefs }
}

function span(text, marks) {
  return { _type: 'span', _key: key(), marks, text }
}

function key() {
  return randomUUID().replace(/-/g, '').slice(0, 12)
}

// ─── Exports ──────────────────────────────────────────────────────────────────

module.exports = { markdownToPortableText }

// ─── Quick test (run directly: node markdown-to-pt.js) ───────────────────────

if (require.main === module) {
  const sample = `## Why Most AI Pilots Stall

Most organisations run a successful AI pilot, declare victory, and then watch the 
second project fail for completely different reasons.

The problem is **context transfer**, not capability. The vendor's model worked 
because your team supplied the right constraints. _Implicitly._ On the next project, 
those constraints aren't written down anywhere.

### The Fix Is Boring

Write the constraints down. Every AI engagement should produce a \`constraints.md\` 
before a line of code is touched:

- What decisions must remain human-made?
- What data is off-limits for training?
- What does failure look like, and who owns it?

> The most expensive AI projects are the ones that answer these questions after 
> they've been violated, not before.

Learn more at [Anthropic's alignment research](https://anthropic.com/research).`

  const result = markdownToPortableText(sample)
  console.log(JSON.stringify(result, null, 2))
  console.log(`\n${result.length} blocks generated`)
}
