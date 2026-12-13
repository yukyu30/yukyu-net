import { accessSync, cpSync } from 'node:fs'

// Next.js の standalone 出力には静的ファイルが含まれないため、Pagefind の生成後に揃える。
accessSync('.next/standalone/server.js')
for (const dir of ['public', '.next/static']) {
  cpSync(dir, `.next/standalone/${dir}`, { recursive: true })
}
