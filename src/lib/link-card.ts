import { isValidElement, type ReactNode } from 'react'

export interface StandaloneLink {
  href: string
  /** 記事に書かれたリンク文字列。URL をそのまま貼った場合は undefined */
  label?: string
}

export interface LinkMetadata {
  title?: string
  description?: string
  image?: string
}

const FETCH_TIMEOUT_MS = 8000

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  middot: '·',
  times: '×',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”'
}

function decodeEntities(value: string): string {
  return value.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (raw, hex, dec, name) => {
    if (name) return NAMED_ENTITIES[name.toLowerCase()] ?? raw
    const code = hex ? parseInt(hex, 16) : parseInt(dec, 10)
    return code <= 0x10ffff ? String.fromCodePoint(code) : raw
  })
}

function cleanText(value: string | undefined): string | undefined {
  if (!value) return undefined
  return decodeEntities(value).replace(/\s+/g, ' ').trim() || undefined
}

function plainText(node: ReactNode): string | undefined {
  if (typeof node === 'string') return node
  if (Array.isArray(node) && node.every(child => typeof child === 'string')) return node.join('')
  return undefined
}

/** 段落の中身が外部リンク 1 つだけなら、そのリンクを返す */
export function getStandaloneLink(children: ReactNode): StandaloneLink | null {
  const nodes = (Array.isArray(children) ? children : [children]).filter(
    child => child != null && !(typeof child === 'string' && child.trim() === '')
  )
  if (nodes.length !== 1 || !isValidElement<{ href?: unknown; children?: ReactNode }>(nodes[0])) {
    return null
  }

  const { href, children: linkChildren } = nodes[0].props
  if (typeof href !== 'string' || !/^https?:\/\//i.test(href) || !URL.canParse(href)) return null

  const text = plainText(linkChildren)?.trim()
  if (!text) return null
  return /^https?:\/\/\S+$/i.test(text) ? { href } : { href, label: text }
}

/** HTML から OGP を読み取る。相対パスの画像は pageUrl を基準に解決する */
export function parseLinkMetadata(html: string, pageUrl: string): LinkMetadata {
  const source = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/gi, '')
  const meta = new Map<string, string>()

  for (const [tag] of source.matchAll(/<meta\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
    const attrs: Record<string, string> = {}
    for (const m of tag.matchAll(/([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) {
      attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4]
    }
    const key = (attrs.property ?? attrs.name)?.toLowerCase()
    if (key && attrs.content && !meta.has(key)) meta.set(key, attrs.content)
  }

  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = cleanText(meta.get(key))
      if (value) return value
    }
    return undefined
  }

  const image = pick('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image')
  const imageUrl = image && URL.canParse(image, pageUrl) ? new URL(image, pageUrl) : undefined

  return {
    title: pick('og:title', 'twitter:title') ?? cleanText(source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]),
    description: pick('og:description', 'twitter:description', 'description'),
    image: imageUrl && /^https?:$/.test(imageUrl.protocol) ? imageUrl.href : undefined
  }
}

function decodeHtml(body: ArrayBuffer, contentType: string): string {
  const head = new TextDecoder('latin1').decode(body.slice(0, 2048))
  const charset =
    contentType.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ?? head.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1]
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(body)
  } catch {
    return new TextDecoder().decode(body)
  }
}

/** リンク先の OGP を取得する。取得できないときは null（呼び出し側は通常のリンクで表示する） */
export async function fetchLinkMetadata(url: string): Promise<LinkMetadata | null> {
  try {
    const response = await fetch(url, {
      cache: 'force-cache',
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'accept-language': 'ja,en;q=0.8',
        'user-agent': 'Mozilla/5.0 (compatible; yukyu.net link card)'
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    })
    const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
    if (!response.ok || !contentType.includes('html')) return null
    return parseLinkMetadata(decodeHtml(await response.arrayBuffer(), contentType), response.url || url)
  } catch {
    return null
  }
}
