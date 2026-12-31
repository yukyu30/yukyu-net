import nextra from 'nextra'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))

const withNextra = nextra({
  contentDirBasePath: '/',
  search: {
    codeblocks: false
  }
})

export default withNextra({
  output: 'standalone',
  reactStrictMode: true,
  async redirects() {
    return [
      // 公開後に日付とスラッグを変更した記事
      {
        source: '/posts/2026-12-31-my-2026',
        destination: '/posts/2027-01-01-my-2026',
        permanent: true
      }
    ]
  },
  outputFileTracingExcludes: {
    '*': [
      'content/posts/**/*.{gif,png,jpg,jpeg,svg,webp,avif}'
    ]
  },
  turbopack: {
    root: __dirname,
    rules: {
      './content/posts/*/*.{gif,png,jpg,jpeg,svg,webp,avif}': {
        loaders: ['./scripts/post-image-loader.cjs'],
        as: '*.js'
      }
    }
  }
})
