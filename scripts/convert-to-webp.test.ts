import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { convertPosts, MAX_EDGE, rewriteReferences, webpName } from './convert-to-webp'

describe('webpName', () => {
  it('拡張子を webp に変え、衝突したら元の拡張子を残す', () => {
    expect(webpName('a.JPG', new Set())).toBe('a.webp')
    expect(webpName('a.jpeg', new Set(['a.webp']))).toBe('a-jpeg.webp')
    expect(() => webpName('a.jpg', new Set(['a.webp', 'a-jpg.webp']))).toThrow()
  })
})

describe('rewriteReferences', () => {
  const converted = [{ slug: 's', from: 'a (1).jpg', to: 'a (1).webp' }]

  it('参照先だけを書き換え、alt と外部 URL は残す', () => {
    const body = '![a (1).jpg](./a%20(1).jpg) <img src="./a (1).jpg" /> https://example.com/a%20(1).jpg'
    expect(rewriteReferences(body, 's', converted)).toBe(
      '![a (1).jpg](./a%20(1).webp) <img src="./a (1).webp" /> https://example.com/a%20(1).jpg'
    )
  })

  it('他サイトの URL と親ディレクトリの参照は変えない', () => {
    const jpg = [{ slug: 's', from: 'a.jpg', to: 'a.webp' }]
    const keep = 'https://example.com/posts/s/a.jpg ![](../a.jpg)'
    expect(rewriteReferences(keep, 's', jpg)).toBe(keep)
    expect(rewriteReferences('thumbnail: /posts/s/a.jpg\nhttps://yukyu.net/posts/s/a.jpg', 's', jpg)).toBe(
      'thumbnail: /posts/s/a.webp\nhttps://yukyu.net/posts/s/a.webp'
    )
  })

  it('名前が前方一致する別ファイルの参照は変えない', () => {
    const jpg = [{ slug: 's', from: 'a.jpg', to: 'a.webp' }]
    expect(rewriteReferences('![](./a.jpg) ![](./a.jpg.webp)', 's', jpg)).toBe('![](./a.webp) ![](./a.jpg.webp)')
  })

  it('別の記事では絶対パスだけを書き換える', () => {
    expect(rewriteReferences('./a (1).jpg /posts/s/a (1).jpg', 'other', converted)).toBe(
      './a (1).jpg /posts/s/a (1).webp'
    )
  })
})

describe('convertPosts', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'webp-'))
    await mkdir(join(dir, 's'))
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  it('回転を反映して置き換え、2回目は何もしない', async () => {
    const jpeg = await sharp({ create: { width: 80, height: 40, channels: 3, background: '#002ced' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer()
    await writeFile(join(dir, 's/a.jpg'), jpeg)
    await writeFile(join(dir, 's/index.mdx'), 'thumbnail: /posts/s/a.jpg\n![a.jpg](./a.jpg)\n')

    expect((await convertPosts(dir)).converted).toHaveLength(1)
    expect((await readdir(join(dir, 's'))).sort()).toEqual(['a.webp', 'index.mdx'])
    expect(await readFile(join(dir, 's/index.mdx'), 'utf8')).toBe(
      'thumbnail: /posts/s/a.webp\n![a.jpg](./a.webp)\n'
    )
    const meta = await sharp(join(dir, 's/a.webp')).metadata()
    expect([meta.format, meta.width, meta.height, meta.exif]).toEqual(['webp', 40, 80, undefined])

    expect((await convertPosts(dir)).converted).toHaveLength(0)
  })

  it('長辺を上限まで縮め、PNG の透過を保ち、小さい画像は拡大しない', async () => {
    const png = (width: number, height: number) =>
      sharp({ create: { width, height, channels: 4, background: { r: 0, g: 44, b: 237, alpha: 0.5 } } })
        .png({ compressionLevel: 0 })
        .toBuffer()
    await writeFile(join(dir, 's/big.png'), await png(1000, MAX_EDGE * 2))
    await writeFile(join(dir, 's/small.PNG'), await png(80, 40))

    expect((await convertPosts(dir)).converted).toHaveLength(2)
    const big = await sharp(join(dir, 's/big.webp')).metadata()
    const small = await sharp(join(dir, 's/small.webp')).metadata()
    expect([big.width, big.height, big.hasAlpha]).toEqual([500, MAX_EDGE, true])
    expect([small.width, small.height]).toEqual([80, 40])
  })

  it('WebP のほうが大きければ JPEG のまま残す', async () => {
    const noise = Buffer.from(Array.from({ length: 64 * 64 * 3 }, (_, i) => (i * 7919) % 251))
    const jpeg = await sharp(noise, { raw: { width: 64, height: 64, channels: 3 } }).jpeg({ quality: 1 }).toBuffer()
    await writeFile(join(dir, 's/a.jpg'), jpeg)
    await writeFile(join(dir, 's/index.mdx'), '![](./a.jpg)')

    expect((await convertPosts(dir)).skipped).toEqual(['s/a.jpg'])
    expect((await readdir(join(dir, 's'))).sort()).toEqual(['a.jpg', 'index.mdx'])
    expect(await readFile(join(dir, 's/index.mdx'), 'utf8')).toBe('![](./a.jpg)')
  })
})
