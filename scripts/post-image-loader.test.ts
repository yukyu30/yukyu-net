import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import postImageLoader from './post-image-loader.cjs'

async function loadImage(background: string) {
  const buffer = await sharp({
    create: { width: 32, height: 19, channels: 3, background }
  }).png().toBuffer()
  const resourcePath = 'content/posts/sample/記事 1.png'
  const code = await postImageLoader.call({ resourcePath }, buffer)
  return JSON.parse(code.replace(/^export default /, ''))
}

describe('post image loader', () => {
  it('uses the static post route and preserves image dimensions', async () => {
    expect(await loadImage('red')).toEqual({
      src: expect.stringMatching(/^\/posts\/sample\/%E8%A8%98%E4%BA%8B%201\.png\?v=[a-f0-9]{16}$/),
      width: 32,
      height: 19
    })
  })

  it('changes the cache key only when the image changes', async () => {
    const { src } = await loadImage('red')
    expect((await loadImage('red')).src).toBe(src)
    expect((await loadImage('blue')).src).not.toBe(src)
  })
})
