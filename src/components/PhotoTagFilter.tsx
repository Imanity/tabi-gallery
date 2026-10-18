import { classNames } from '../utils/classNames'

export type PhotoTagFilterProps = {
  className?: string
  emptyMessage?: string
  onClear?: () => void
  onToggle: (tag: string) => void
  selectedTags: string[]
  tags: string[]
  title?: string
}

export function PhotoTagFilter({
  className,
  emptyMessage = '暂无标签',
  onClear,
  onToggle,
  selectedTags,
  tags,
  title = '按标签浏览',
}: PhotoTagFilterProps) {
  return (
    <section className={classNames('tg-filter-panel', 'tg-tag-filter', className)}>
      <header className="tg-filter-heading">
        <div>
          <p>Tags</p>
          <h2>{title}</h2>
        </div>
        {onClear && selectedTags.length > 0 ? (
          <button className="tg-text-button" onClick={onClear} type="button">
            清除
          </button>
        ) : null}
      </header>

      {tags.length > 0 ? (
        <div className="tg-filter-options" aria-label={title}>
          {tags.map((tag) => (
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
        </div>
      ) : (
        <p className="tg-empty tg-filter-empty">{emptyMessage}</p>
      )}
    </section>
  )
}
