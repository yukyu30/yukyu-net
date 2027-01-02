import { existsSync } from 'node:fs'
import { readdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const QUALITY = 80
/** 長辺の上限（px）。本文の表示幅に対して十分大きく、原寸の写真を配信しないための値 */
export const MAX_EDGE = 2400
const SOURCE = /\.(?:jpe?g|png)$/i

export interface Converted {
  slug: string
  from: string
  to: string
  before: number
  after: number
}

/** 同名の .webp が既にある場合は元の拡張子を残した名前（a-jpg.webp）にする */
export function webpName(name: string, taken: ReadonlySet<string>): string {
  const ext = extname(name)
  const stem = name.slice(0, -ext.length)
  const candidates = [`${stem}.webp`, `${stem}-${ext.slice(1).toLowerCase()}.webp`]
  const free = candidates.find((candidate) => !taken.has(candidate))
  if (!free) throw new Error(`${name} の変換先が既に存在します: ${candidates.join(', ')}`)
  return free
}

/**
 * 画像の参照先だけを書き換える。alt などに書かれたファイル名は変えない。
 * 相対パス（./a.jpg）は同じ記事の中だけ、/posts/{slug}/a.jpg はどの記事でも対象。
 */
export function rewriteReferences(
  body: string,
  slug: string,
  converted: ReadonlyArray<Pick<Converted, 'slug' | 'from' | 'to'>>
): string {
  let next = body
  // 別ファイルの参照を壊さないよう、前後に続きがある文字列（../a.jpg、a.jpg.webp、他サイトの URL）は除く
  const ABSOLUTE = String.raw`(?<=^|[\s"'(<]|https://yukyu\.net)`
  const RELATIVE = String.raw`(?<![\w./])`
  const replacePath = (before: string, from: string, to: string) => {
    const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    next = next.replace(new RegExp(`${before}${escaped}(?!\\.?\\w)`, 'g'), () => to)
  }
  for (const { slug: owner, from, to } of converted) {
    const encodings = [(s: string) => s, encodeURI, encodeURIComponent]
    for (const encode of encodings) {
      replacePath(ABSOLUTE, `/posts/${owner}/${encode(from)}`, `/posts/${owner}/${encode(to)}`)
      if (owner === slug) replacePath(RELATIVE, `./${encode(from)}`, `./${encode(to)}`)
    }
  }
  return next
}

export async function convertPosts(postsDir: string) {
  const entries = await readdir(postsDir, { withFileTypes: true })
  const slugs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)

  const jobs: Array<{ slug: string; from: string; to: string }> = []
  for (const slug of slugs) {
    const names = await readdir(join(postsDir, slug))
    const taken = new Set(names)
    for (const from of names.filter((name) => SOURCE.test(name)).sort()) {
      const to = webpName(from, taken)
      taken.add(to)
      jobs.push({ slug, from, to })
    }
  }

  const converted: Converted[] = []
  const skipped: string[] = []
  const queue = [...jobs]
  await Promise.all(
    Array.from({ length: availableParallelism() }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const source = await readFile(join(postsDir, job.slug, job.from))
        // EXIF の回転を画素に反映する。EXIF（位置情報など）は出力に残らない
        const output = await sharp(source)
          .autoOrient()
          .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: QUALITY })
          .toBuffer()
        if (output.length >= source.length) {
          skipped.push(`${job.slug}/${job.from}`)
          continue
        }
        await writeFile(join(postsDir, job.slug, job.to), output)
        converted.push({ ...job, before: source.length, after: output.length })
      }
    })
  )

  // 参照を書き換え終えてから元画像を消す
  for (const slug of slugs) {
    const path = join(postsDir, slug, 'index.mdx')
    if (!existsSync(path)) continue
    const body = await readFile(path, 'utf8')
    const next = rewriteReferences(body, slug, converted)
    if (next !== body) await writeFile(path, next)
  }
  await Promise.all(converted.map(({ slug, from }) => unlink(join(postsDir, slug, from))))

  return { converted, skipped }
}

async function main() {
  const { converted, skipped } = await convertPosts(resolve(process.cwd(), 'content/posts'))
  const mb = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)}MB`
  const sum = (key: 'before' | 'after') => converted.reduce((total, item) => total + item[key], 0)
  console.log(`${converted.length}枚を変換: ${mb(sum('before'))} -> ${mb(sum('after'))}`)
  for (const name of skipped) console.log(`WebPのほうが大きいため元の画像のまま: ${name}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main()
}
