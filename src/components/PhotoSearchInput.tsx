import { classNames } from '../utils/classNames'

export type PhotoSearchInputProps = {
  className?: string
  label?: string
  onQueryChange: (query: string) => void
  placeholder?: string
  query: string
}

export function PhotoSearchInput({
  className,
  label = '搜索照片',
  onQueryChange,
  placeholder = '标题、地点或标签',
  query,
}: PhotoSearchInputProps) {
  return (
    <label className={classNames('tg-search', className)}>
      <span>{label}</span>
      <input
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder={placeholder}
        type="search"
        value={query}
      />
    </label>
  )
}
