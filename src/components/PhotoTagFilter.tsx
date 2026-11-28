import { useId, useRef, useState } from 'react'
import { getTabiMessages, useTabiLocale } from '../i18n'
import { classNames } from '../utils/classNames'

export type PhotoTagFilterProps = {
  className?: string
  collapsedTagLimit?: number
  emptyMessage?: string
  /** Defaults to `<html lang>`; zh-CN, en and ja are built in. */
  locale?: string
  onClear?: () => void
  onToggle: (tag: string) => void
  selectedTags: string[]
  tags: string[]
  title?: string
}

export function PhotoTagFilter({
  className,
  collapsedTagLimit = 5,
  emptyMessage,
  locale,
  onClear,
  onToggle,
  selectedTags,
  tags,
  title,
}: PhotoTagFilterProps) {
  const t = getTabiMessages(useTabiLocale(locale))
  const heading = title ?? t.tagsTitle
  const [expanded, setExpanded] = useState(false)
  const optionsId = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const visibleTags = expanded ? tags : tags.slice(0, Math.max(0, collapsedTagLimit))

  return (
    <section className={classNames('tg-filter-panel', 'tg-tag-filter', className)}>
      <header className="tg-filter-heading">
        <h2>
          <button
            aria-controls={optionsId}
            aria-expanded={expanded}
            className="tg-tag-toggle"
            onClick={() => setExpanded((value) => !value)}
            ref={toggleRef}
            type="button"
          >
            <span>{heading}</span>
            <span className="tg-tag-toggle-meta">
              {selectedTags.length > 0 ? (
                <span className="tg-tag-count">{t.selectedCount(selectedTags.length)}</span>
              ) : null}
              <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
                <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </span>
          </button>
        </h2>
        {onClear && selectedTags.length > 0 ? (
          <button className="tg-text-button" onClick={onClear} type="button">
            {t.clear}
          </button>
        ) : null}
      </header>

      <div id={optionsId}>
        {tags.length > 0 ? (
          <div className="tg-filter-options" aria-label={heading}>
            {visibleTags.map((tag) => (
              <button
                aria-pressed={selectedTags.includes(tag)}
                className="tg-filter-chip"
                key={tag}
                onClick={() => onToggle(tag)}
                type="button"
              >
                <span>{tag}</span>
                <span aria-hidden="true">{selectedTags.includes(tag) ? '×' : '+'}</span>
              </button>
            ))}
            {!expanded && visibleTags.length < tags.length ? (
              <button
                aria-controls={optionsId}
                aria-expanded={false}
                aria-label={t.showAllTags}
                className="tg-tag-more"
                onClick={() => {
                  setExpanded(true)
                  toggleRef.current?.focus()
                }}
                type="button"
              >
                <svg aria-hidden="true" viewBox="0 0 18 18" width="18" height="18" fill="currentColor">
                  <circle cx="4" cy="9" r="1.5" />
                  <circle cx="9" cy="9" r="1.5" />
                  <circle cx="14" cy="9" r="1.5" />
                </svg>
              </button>
            ) : null}
          </div>
        ) : (
          <p className="tg-empty tg-filter-empty">{emptyMessage ?? t.noTags}</p>
        )}
      </div>
    </section>
  )
}
