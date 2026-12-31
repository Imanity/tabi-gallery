import { useEffect, useState } from 'react'
import { getPhotoReviewLocale } from '../shared/photo-review.mjs'
import type { PhotoFootprintPreset } from './utils/footprintRange'

export type TabiLocale = 'zh-CN' | 'en' | 'ja'

export type TabiMessages = {
  mapTitle: string
  tagsTitle: string
  clear: string
  clearAllFilters: string
  selectedCount: (count: number) => string
  showAllTags: string
  noTags: string
  noLocatedPhotos: string
  noMapResults: string
  photoLocations: string
  mapLoading: string
  mapError: string
  nearbyPlaces: string
  listSeparator: string
  viewPhoto: string
  noMatchingPhotos: string
  photoTotal: (total: number) => string
  photoBrowser: string
  photoFilters: string
  searchLabel: string
  searchPlaceholder: string
  locationPickerLabel: string
  openFullscreen: string
  closeFullscreen: string
  fullscreenPreview: (title: string) => string
  tags: string
  takenAt: string
  location: string
  coordinates: string
  shootingLocation: string
  photoLocation: (title: string) => string
  footprintTitle: string
  footprintRange: string
  footprintPresets: Record<PhotoFootprintPreset, string>
  footprintCustom: string
  footprintFrom: string
  footprintTo: string
  footprintSummary: (photoCount: number, placeCount: number) => string
  footprintEmpty: string
  footprintFewer: string
  footprintMore: string
  footprintSpot: (label: string, photoCount: number) => string
  footprintShowAll: (hiddenCount: number) => string
}

const messages: Record<TabiLocale, TabiMessages> = {
  'zh-CN': {
    mapTitle: '地图',
    tagsTitle: '标签',
    clear: '清除',
    clearAllFilters: '清除全部筛选',
    selectedCount: (count) => `${count} 已选`,
    showAllTags: '展开全部标签',
    noTags: '暂无标签',
    noLocatedPhotos: '暂无带位置信息的照片',
    noMapResults: '当前结果没有可显示在地图上的位置信息。',
    photoLocations: '照片地点分布',
    mapLoading: '正在加载地图…',
    mapError: '地图加载失败，请检查网络连接或底图配置。',
    nearbyPlaces: '附近地点',
    listSeparator: '、',
    viewPhoto: '查看照片',
    noMatchingPhotos: '没有匹配的照片。',
    photoTotal: (total) => `/ ${total} 张照片`,
    photoBrowser: '照片浏览器',
    photoFilters: '照片筛选',
    searchLabel: '搜索照片',
    searchPlaceholder: '标题、地点或标签',
    locationPickerLabel: '照片位置',
    openFullscreen: '全屏查看照片',
    closeFullscreen: '关闭全屏预览',
    fullscreenPreview: (title) => `${title}全屏预览`,
    tags: '标签',
    takenAt: '拍摄时间',
    location: '地点',
    coordinates: '坐标',
    shootingLocation: '拍摄地点',
    photoLocation: (title) => `${title}的拍摄地点`,
    footprintTitle: '足迹',
    footprintRange: '拍摄时间范围',
    footprintPresets: { '1m': '近一个月', '3m': '近三个月', '6m': '近半年', '1y': '近一年', all: '全部' },
    footprintCustom: '自定义',
    footprintFrom: '开始日期',
    footprintTo: '结束日期',
    footprintSummary: (photoCount, placeCount) => `${placeCount} 个地点，${photoCount} 张照片`,
    footprintEmpty: '这段时间没有带位置信息的照片，换个时间范围试试。',
    footprintFewer: '少',
    footprintMore: '多',
    footprintSpot: (label, photoCount) => `${label}，${photoCount} 张照片`,
    footprintShowAll: (hiddenCount) => `显示其余 ${hiddenCount} 张照片`,
  },
  ja: {
    mapTitle: '地図',
    tagsTitle: 'タグ',
    clear: 'クリア',
    clearAllFilters: '絞り込みをすべて解除',
    selectedCount: (count) => `${count} 件選択中`,
    showAllTags: 'すべてのタグを表示',
    noTags: 'タグはありません',
    noLocatedPhotos: '位置情報のある写真はありません',
    noMapResults: '地図に表示できる位置情報がありません。',
    photoLocations: '撮影地の分布',
    mapLoading: '地図を読み込み中…',
    mapError: '地図を読み込めませんでした。ネットワーク接続か地図タイルの設定を確認してください。',
    nearbyPlaces: '周辺の撮影地',
    listSeparator: '、',
    viewPhoto: '写真を見る',
    noMatchingPhotos: '条件に合う写真はありません。',
    photoTotal: (total) => `/ ${total} 枚`,
    photoBrowser: '写真ブラウザ',
    photoFilters: '写真の絞り込み',
    searchLabel: '写真を検索',
    searchPlaceholder: 'タイトル・場所・タグ',
    locationPickerLabel: '撮影地',
    openFullscreen: '写真を全画面で表示',
    closeFullscreen: '全画面表示を閉じる',
    fullscreenPreview: (title) => `${title}の全画面表示`,
    tags: 'タグ',
    takenAt: '撮影日時',
    location: '場所',
    coordinates: '座標',
    shootingLocation: '撮影地',
    photoLocation: (title) => `${title}の撮影地`,
    footprintTitle: '足あと',
    footprintRange: '撮影時期',
    footprintPresets: { '1m': '1か月', '3m': '3か月', '6m': '半年', '1y': '1年', all: 'すべて' },
    footprintCustom: '期間指定',
    footprintFrom: '開始日',
    footprintTo: '終了日',
    footprintSummary: (photoCount, placeCount) => `${placeCount} か所・${photoCount} 枚`,
    footprintEmpty: 'この期間に位置情報のある写真はありません。別の期間を選んでください。',
    footprintFewer: '少',
    footprintMore: '多',
    footprintSpot: (label, photoCount) => `${label}、写真 ${photoCount} 枚`,
    footprintShowAll: (hiddenCount) => `残り ${hiddenCount} 枚を表示`,
  },
  en: {
    mapTitle: 'Map',
    tagsTitle: 'Tags',
    clear: 'Clear',
    clearAllFilters: 'Clear all filters',
    selectedCount: (count) => `${count} selected`,
    showAllTags: 'Show all tags',
    noTags: 'No tags yet',
    noLocatedPhotos: 'No photos with a location yet',
    noMapResults: 'None of these photos has a location to show on the map.',
    photoLocations: 'Photo locations',
    mapLoading: 'Loading map…',
    mapError: "The map couldn't load. Check your connection or the tile settings.",
    nearbyPlaces: 'Nearby places',
    listSeparator: ', ',
    viewPhoto: 'View photo',
    noMatchingPhotos: 'No photos match.',
    photoTotal: (total) => `/ ${total} ${total === 1 ? 'photo' : 'photos'}`,
    photoBrowser: 'Photo browser',
    photoFilters: 'Photo filters',
    searchLabel: 'Search photos',
    searchPlaceholder: 'Title, place or tag',
    locationPickerLabel: 'Photo location',
    openFullscreen: 'View photo full screen',
    closeFullscreen: 'Close full screen view',
    fullscreenPreview: (title) => `${title}, full screen`,
    tags: 'Tags',
    takenAt: 'Taken',
    location: 'Place',
    coordinates: 'Coordinates',
    shootingLocation: 'Where it was taken',
    photoLocation: (title) => `Where ${title} was taken`,
    footprintTitle: 'Footprint',
    footprintRange: 'Date range',
    footprintPresets: { '1m': '1 month', '3m': '3 months', '6m': '6 months', '1y': '1 year', all: 'All' },
    footprintCustom: 'Custom',
    footprintFrom: 'Start date',
    footprintTo: 'End date',
    footprintSummary: (photoCount, placeCount) =>
      `${photoCount} ${photoCount === 1 ? 'photo' : 'photos'} from ${placeCount} ${placeCount === 1 ? 'place' : 'places'}`,
    footprintEmpty: 'No photos with a location in this period. Try another date range.',
    footprintFewer: 'Fewer',
    footprintMore: 'More',
    footprintSpot: (label, photoCount) =>
      `${label}, ${photoCount} ${photoCount === 1 ? 'photo' : 'photos'}`,
    footprintShowAll: (hiddenCount) => `Show ${hiddenCount} more ${hiddenCount === 1 ? 'photo' : 'photos'}`,
  },
}

/** Maps any language tag ("ja-JP", "en", "zh-Hans") onto a supported locale. */
export function resolveTabiLocale(locale?: string): TabiLocale {
  return getPhotoReviewLocale(locale)
}

export function getTabiMessages(locale?: string): TabiMessages {
  return messages[resolveTabiLocale(locale)]
}

function readDocumentLanguage() {
  return typeof document === 'undefined' ? 'zh-CN' : document.documentElement.lang || 'zh-CN'
}

/**
 * Uses the given locale, or follows `<html lang>` (including later changes) when none is given.
 */
export function useTabiLocale(locale?: string): TabiLocale {
  const [documentLanguage, setDocumentLanguage] = useState(readDocumentLanguage)

  useEffect(() => {
    if (locale || typeof document === 'undefined') return
    const update = () => setDocumentLanguage(readDocumentLanguage())
    update()
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
    return () => observer.disconnect()
  }, [locale])

  return resolveTabiLocale(locale ?? documentLanguage)
}
