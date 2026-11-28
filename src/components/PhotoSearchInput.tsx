import { getTabiMessages, useTabiLocale } from '../i18n'
import { classNames } from '../utils/classNames'

export type PhotoSearchInputProps = {
  className?: string
  label?: string
  locale?: string
  onQueryChange: (query: string) => void
  placeholder?: string
  query: string
}

export function PhotoSearchInput({
  className,
  label,
  locale,
  onQueryChange,
  placeholder,
  query,
}: PhotoSearchInputProps) {
  const t = getTabiMessages(useTabiLocale(locale))
  return (
    <label className={classNames('tg-search', className)}>
      <span>{label ?? t.searchLabel}</span>
      <input
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder={placeholder ?? t.searchPlaceholder}
        type="search"
        value={query}
      />
    </label>
  )
}
