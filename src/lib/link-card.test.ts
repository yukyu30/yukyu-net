import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchLinkMetadata, getStandaloneLink, parseLinkMetadata } from './link-card'

const link = (href: string, ...children: React.ReactNode[]) => createElement('a', { href }, ...children)

describe('getStandaloneLink', () => {
  it('段落がリンク 1 つだけなら返す', () => {
    expect(getStandaloneLink(link('https://example.com/a', '商品'))).toEqual({
      href: 'https://example.com/a',
      label: '商品'
    })
  })

  it('URL をそのまま貼ったリンクには label を付けない', () => {
    expect(getStandaloneLink([link('https://example.com', 'https://example.com'), '\n'])).toEqual({
      href: 'https://example.com'
    })
  })

  it('大文字のスキームも扱い、URL の後ろに説明がある文字列は label として残す', () => {
    expect(getStandaloneLink(link('HTTPS://example.com', 'HTTPS://example.com'))).toEqual({
      href: 'HTTPS://example.com'
    })
    expect(getStandaloneLink(link('https://example.com', 'https://example.com (説明)'))?.label).toBe(
      'https://example.com (説明)'
    )
  })

  it('文中のリンク・複数リンク・内部リンク・画像リンクは対象外', () => {
    const a = link('https://example.com', 'a')
    expect(getStandaloneLink(['詳しくは', a])).toBeNull()
    expect(getStandaloneLink([a, a])).toBeNull()
    expect(getStandaloneLink(link('/posts/x', 'x'))).toBeNull()
    expect(getStandaloneLink(link('https://example.com', createElement('img')))).toBeNull()
    expect(getStandaloneLink('text')).toBeNull()
  })
})

describe('parseLinkMetadata', () => {
  it('属性の順序や引用符に関係なく OGP を読み、相対画像を解決する', () => {
    const html = `<head><title>fallback</title>
      <meta content='A &amp; B&#x27;s' property='og:title'>
      <meta property="og:description" content="1 > 0
        です">
      <meta property="og:image" content="/img/og.png?a=1&amp;b=2"></head>`
    expect(parseLinkMetadata(html, 'https://example.com/p/1')).toEqual({
      title: "A & B's",
      description: '1 > 0 です',
      image: 'https://example.com/img/og.png?a=1&b=2'
    })
  })

  it('コメントや script 内のタグ、http 以外の画像は使わない', () => {
    const html = `<!-- <meta property="og:title" content="x"> --><title>T</title>
      <script>'<meta property="og:title" content="y">'</script>
      <meta property="og:image" content="data:image/png;base64,AA">`
    expect(parseLinkMetadata(html, 'https://example.com')).toEqual({
      title: 'T',
      description: undefined,
      image: undefined
    })
  })
})

describe('fetchLinkMetadata', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('Shift_JIS のページを読める', async () => {
    const title = new Uint8Array([0x93, 0xfa, 0x96, 0x7b])
    const body = Buffer.concat([
      Buffer.from('<meta charset = "shift_jis"><meta property="og:title" content="'),
      title,
      Buffer.from('">')
    ])
    vi.stubGlobal('fetch', async () => new Response(body, { headers: { 'content-type': 'TEXT/HTML' } }))
    expect((await fetchLinkMetadata('https://example.com'))?.title).toBe('日本')
  })

  it('エラー応答・HTML 以外・通信失敗は null', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 503, headers: { 'content-type': 'text/html' } }))
    expect(await fetchLinkMetadata('https://example.com')).toBeNull()
    vi.stubGlobal('fetch', async () => new Response('{}', { headers: { 'content-type': 'application/json' } }))
    expect(await fetchLinkMetadata('https://example.com')).toBeNull()
    vi.stubGlobal('fetch', async () => { throw new Error('network') })
    expect(await fetchLinkMetadata('https://example.com')).toBeNull()
  })
})
