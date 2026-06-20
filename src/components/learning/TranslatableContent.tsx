'use client'

import { useState } from 'react'

type Props = {
  itemId: string
  content: string
  className?: string
}

type Status = 'idle' | 'loading' | 'shown' | 'error'

export function TranslatableContent({
  itemId,
  content,
  className = 'mt-3',
}: Props) {
  const [status, setStatus] = useState<Status>('idle')
  const [translatedContent, setTranslatedContent] = useState<string | null>(
    null
  )

  async function handleToggle() {
    if (status === 'shown') {
      setStatus('idle')
      return
    }

    if (translatedContent) {
      setStatus('shown')
      return
    }

    setStatus('loading')

    try {
      const response = await fetch(
        `/api/today/items/${itemId}/translate`,
        { method: 'POST' }
      )

      if (!response.ok) {
        throw new Error('Failed to translate content')
      }

      const data: { translatedContent: string } = await response.json()

      setTranslatedContent(data.translatedContent)
      setStatus('shown')
    } catch (error) {
      console.error(error)
      setStatus('error')
    }
  }

  return (
    <div>
      <p className={`${className} whitespace-pre-wrap text-ink-soft`}>
        {content}
      </p>

      {status === 'shown' && translatedContent && (
        <p className="mt-2 whitespace-pre-wrap text-sm italic text-muted">
          {translatedContent}
        </p>
      )}

      <button
        type="button"
        onClick={handleToggle}
        disabled={status === 'loading'}
        className="mt-2 text-sm font-medium text-ink-soft transition-colors hover:text-accent disabled:opacity-50"
      >
        {status === 'loading'
          ? 'Đang dịch...'
          : status === 'shown'
            ? 'Ẩn nghĩa tiếng Việt'
            : 'Xem nghĩa tiếng Việt'}
      </button>

      {status === 'error' && (
        <p className="mt-1 text-xs text-terracotta">
          Không dịch được, thử lại.
        </p>
      )}
    </div>
  )
}
