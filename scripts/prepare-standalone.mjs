import { accessSync, cpSync } from 'node:fs'

// ローカルの npm start でも静的ファイルと Pagefind の検索インデックスを配信する。
accessSync('.next/standalone/server.js')
for (const dir of ['public', '.next/static']) {
  cpSync(dir, `.next/standalone/${dir}`, { recursive: true })
}
