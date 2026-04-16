#!/usr/bin/env node

/**
 * publish-to-sanity.js
 * 
 * Publishes a structured post JSON to infoaddict.com's Sanity CMS as a staged draft.
 * 
 * Usage:
 *   node publish-to-sanity.js --input post.json
 *   node publish-to-sanity.js --input post.json --dry-run
 * 
 * Requires env vars:
 *   SANITY_PROJECT_ID, SANITY_DATASET, SANITY_API_TOKEN, SANITY_API_VERSION
 *   OPENAI_API_KEY (only needed if imageUrl points to OpenAI)
 */

const fs = require('fs')
const https = require('https')
const http = require('http')
const path = require('path')
const { randomUUID } = require('crypto')
const { markdownToPortableText } = require('./markdown-to-pt')

// ─── Config ──────────────────────────────────────────────────────────────────

const {
  SANITY_PROJECT_ID,
  SANITY_DATASET = 'production',
  SANITY_API_TOKEN,
  SANITY_API_VERSION = '2024-01-01',
} = process.env

const RETRY_DELAY_MS = 5000
const MAX_RETRIES = 2

// ─── CLI Args ─────────────────────────────────────────────────────────────────

const args = process.argv.slice(2)
const inputFlag = args.indexOf('--input')
const dryRun = args.includes('--dry-run')

if (inputFlag === -1 || !args[inputFlag + 1]) {
  console.error('Usage: node publish-to-sanity.js --input post.json')
  process.exit(1)
}

const inputPath = path.resolve(args[inputFlag + 1])

// ─── Validation ───────────────────────────────────────────────────────────────

function validateEnv() {
  const missing = ['SANITY_PROJECT_ID', 'SANITY_DATASET', 'SANITY_API_TOKEN']
    .filter(k => !process.env[k])
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
  }
}

function validatePost(post) {
  const required = ['title', 'slug', 'excerpt', 'category', 'body']
  const missing = required.filter(k => !post[k])
  if (missing.length) {
    throw new Error(`Post JSON is missing required fields: ${missing.join(', ')}`)
  }

  const validCategories = ['Digital Strategy', 'Emerging Tech', 'Leadership', 'Case Studies']
  if (!validCategories.includes(post.category)) {
    throw new Error(
      `Invalid category "${post.category}". Must be one of: ${validCategories.join(', ')}`
    )
  }

  if (post.excerpt.length > 300) {
    console.warn(`⚠️  Excerpt is ${post.excerpt.length} chars (max 300). Will be truncated.`)
    post.excerpt = post.excerpt.slice(0, 297) + '...'
  }

  if (post.slug.length > 96) {
    throw new Error(`Slug is ${post.slug.length} chars (max 96).`)
  }
}

// ─── HTTP Helpers ─────────────────────────────────────────────────────────────

function fetchBuffer(url) {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http
    protocol.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchBuffer(res.headers.location).then(resolve).catch(reject)
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`HTTP ${res.statusCode} fetching ${url}`))
      }
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => resolve({ buffer: Buffer.concat(chunks), contentType: res.headers['content-type'] }))
      res.on('error', reject)
    }).on('error', reject)
  })
}

async function fetchWithRetry(url, retries = MAX_RETRIES) {
  try {
    return await fetchBuffer(url)
  } catch (err) {
    if (retries > 0) {
      console.log(`Retrying fetch (${retries} left)...`)
      await sleep(RETRY_DELAY_MS)
      return fetchWithRetry(url, retries - 1)
    }
    throw err
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function sanityRequest({ method, path: urlPath, body, contentType = 'application/json' }) {
  return new Promise((resolve, reject) => {
    const isBuffer = Buffer.isBuffer(body)
    const bodyData = isBuffer ? body : (body ? JSON.stringify(body) : null)

    const options = {
      hostname: `${SANITY_PROJECT_ID}.api.sanity.io`,
      path: urlPath,
      method,
      headers: {
        Authorization: `Bearer ${SANITY_API_TOKEN}`,
        'Content-Type': contentType,
        ...(bodyData && { 'Content-Length': Buffer.byteLength(bodyData) }),
      },
    }

    const req = https.request(options, (res) => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString()
        if (res.statusCode === 401) {
          return reject(new Error('Sanity 401 Unauthorized — check SANITY_API_TOKEN'))
        }
        try {
          resolve({ status: res.statusCode, body: JSON.parse(text) })
        } catch {
          resolve({ status: res.statusCode, body: text })
        }
      })
      res.on('error', reject)
    })

    req.on('error', reject)
    if (bodyData) req.write(bodyData)
    req.end()
  })
}

// ─── Step 1: Upload image to Sanity ──────────────────────────────────────────

async function uploadImage(imageUrl, altText) {
  if (!imageUrl) {
    console.log('⚠️  No image URL provided — post will be created without featured image.')
    return null
  }

  console.log('📸 Downloading image...')
  let imageData
  try {
    imageData = await fetchWithRetry(imageUrl)
  } catch (err) {
    console.warn(`⚠️  Image download failed: ${err.message}`)
    console.warn('   Post will be created without featured image.')
    return null
  }

  // Detect format from content-type
  const ct = imageData.contentType || 'image/png'
  const ext = ct.includes('jpeg') || ct.includes('jpg') ? 'jpg' : 'png'

  console.log(`📤 Uploading image to Sanity (${Math.round(imageData.buffer.length / 1024)}KB)...`)

  const uploadPath = `/v1/assets/images/${SANITY_PROJECT_ID}/${SANITY_DATASET}?filename=featured-image.${ext}`

  const result = await sanityRequest({
    method: 'POST',
    path: uploadPath,
    body: imageData.buffer,
    contentType: ct,
  })

  if (result.status !== 200 || !result.body.document?._id) {
    throw new Error(`Image upload failed (HTTP ${result.status}): ${JSON.stringify(result.body)}`)
  }

  const assetRef = result.body.document._id
  console.log(`✅ Image uploaded: ${assetRef}`)

  return {
    _type: 'image',
    asset: { _type: 'reference', _ref: assetRef },
    alt: altText || 'Featured image',
  }
}

// ─── Step 2: Build Sanity document ───────────────────────────────────────────

function buildDocument(post, mainImage, documentId) {
  const portableTextBody = markdownToPortableText(post.body)

  const doc = {
    _type: 'post',
    _id: `drafts.${documentId}`,

    title: post.title.slice(0, 100),
    slug: { _type: 'slug', current: post.slug.slice(0, 96) },
    excerpt: post.excerpt,
    category: post.category,
    tags: Array.isArray(post.tags) ? post.tags : [],
    readTime: post.readTime || Math.round(post.body.split(/\s+/).length / 200) || 5,
    publishedAt: post.publishedAt || new Date().toISOString(),
    featured: post.featured || false,

    body: portableTextBody,
  }

  if (mainImage) {
    doc.mainImage = mainImage
  }

  if (post.seo) {
    doc.seo = {
      ...(post.seo.metaTitle && { metaTitle: post.seo.metaTitle.slice(0, 60) }),
      ...(post.seo.metaDescription && { metaDescription: post.seo.metaDescription.slice(0, 160) }),
      noIndex: post.seo.noIndex || false,
    }
  }

  return doc
}

// ─── Step 3: Create Sanity document ──────────────────────────────────────────

async function createDocument(doc, retries = MAX_RETRIES) {
  const mutatePath = `/v${SANITY_API_VERSION}/data/mutate/${SANITY_DATASET}?returnIds=true&returnDocuments=false`

  const payload = {
    mutations: [{ createOrReplace: doc }],
  }

  try {
    const result = await sanityRequest({ method: 'POST', path: mutatePath, body: payload })

    if (result.status === 401) {
      throw new Error('Sanity 401 — do not retry, check token.')
    }

    if (result.status !== 200) {
      throw new Error(`Sanity mutation failed (HTTP ${result.status}): ${JSON.stringify(result.body)}`)
    }

    return result.body
  } catch (err) {
    if (err.message.includes('401') || retries === 0) throw err
    console.log(`Retrying document creation (${retries} left)...`)
    await sleep(RETRY_DELAY_MS)
    return createDocument(doc, retries - 1)
  }
}

// ─── Step 4: Verify ───────────────────────────────────────────────────────────

async function verifyDocument(documentId) {
  const verifyPath = `/v${SANITY_API_VERSION}/data/doc/${SANITY_DATASET}/drafts.${documentId}`
  const result = await sanityRequest({ method: 'GET', path: verifyPath })
  return result.status === 200
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('🚀 InfoAddict → Sanity Publisher')
  console.log('─'.repeat(40))

  if (!dryRun) validateEnv()

  // Load post JSON
  let post
  try {
    post = JSON.parse(fs.readFileSync(inputPath, 'utf8'))
  } catch (err) {
    console.error(`Failed to read input file: ${err.message}`)
    process.exit(1)
  }

  console.log(`📄 Post: "${post.title}"`)
  validatePost(post)

  const documentId = randomUUID()
  console.log(`🆔 Document ID: drafts.${documentId}`)

  if (dryRun) {
    console.log('\n🧪 DRY RUN — No changes will be made to Sanity.')
    const ptBody = markdownToPortableText(post.body)
    console.log(`\nPortable Text preview (${ptBody.length} blocks):`)
    console.log(JSON.stringify(ptBody.slice(0, 3), null, 2))
    console.log('...')
    console.log('\n✅ Dry run complete. Remove --dry-run to publish.')
    return
  }

  // Upload image
  const mainImage = await uploadImage(post.imageUrl, post.imageAlt)

  // Build document
  console.log('🔨 Building Sanity document...')
  const doc = buildDocument(post, mainImage, documentId)

  // Publish
  console.log('📡 Creating Sanity draft...')
  const result = await createDocument(doc)
  console.log(`✅ Mutation result: ${JSON.stringify(result.results || result)}`)

  // Verify
  console.log('🔍 Verifying document...')
  const verified = await verifyDocument(documentId)
  if (!verified) {
    console.warn('⚠️  Verification fetch returned non-200. Document may still exist — check Sanity Studio.')
  }

  const studioUrl = `https://${SANITY_PROJECT_ID}.sanity.studio/desk/post;drafts.${documentId}`

  console.log('\n' + '─'.repeat(40))
  console.log('🎉 Post staged successfully!')
  console.log(`\n📝 Review and publish in Sanity Studio:`)
  console.log(`   ${studioUrl}`)
  console.log('\n💾 Tip: Save this URL to the Paperclip approval ticket.')

  // Output machine-readable result for Paperclip agent to capture
  const output = {
    success: true,
    documentId,
    draftId: `drafts.${documentId}`,
    studioUrl,
    title: post.title,
    slug: post.slug,
  }
  console.log('\n__RESULT__')
  console.log(JSON.stringify(output))
}

main().catch(err => {
  console.error('\n❌ Fatal error:', err.message)
  if (err.message.includes('401')) {
    console.error('   → Check your SANITY_API_TOKEN has editor permissions.')
    process.exit(2)
  }
  process.exit(1)
})
