const { createHash } = require('node:crypto')
const { basename, dirname } = require('node:path')
const sharp = require('sharp')

// 記事画像の実体は /posts/[slug]/[file] が静的生成する。
// MDX からの import には表示に必要な情報だけを渡す。
module.exports = async function postImageLoader(buffer) {
  const slug = basename(dirname(this.resourcePath))
  const file = basename(this.resourcePath)
  const version = createHash('sha256').update(buffer).digest('hex').slice(0, 16)
  const src = `/posts/${encodeURIComponent(slug)}/${encodeURIComponent(file)}?v=${version}`
  const { width, height } = await sharp(buffer).metadata()
  return `export default ${JSON.stringify({ src, width, height })}`
}

module.exports.raw = true
