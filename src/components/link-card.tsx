import type { ReactNode } from 'react'
import { fetchLinkMetadata, type StandaloneLink } from '@/lib/link-card'

interface LinkCardProps {
  link: StandaloneLink
  /** 元の段落に付いていた id（ページ内リンクの移動先） */
  id?: string
  /** OG 画像を取得できなかったときに表示する通常のリンク */
  fallback: ReactNode
}

export async function LinkCard({ link, id, fallback }: LinkCardProps) {
  const metadata = await fetchLinkMetadata(link.href)
  if (!metadata?.image) return fallback

  return (
    <a id={id} className="link-card" href={link.href} target="_blank" rel="noopener noreferrer">
      <span className="link-card__text">
        <span className="link-card__title">{link.label ?? metadata.title ?? link.href}</span>
        {metadata.description && (
          <span className="link-card__description">{metadata.description}</span>
        )}
        <span className="link-card__host">{new URL(link.href).hostname.replace(/^www\./, '')}</span>
      </span>
      <img
        className="link-card__image"
        src={metadata.image}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
      />
    </a>
  )
}
