# tabi-gallery

Reusable React gallery components for npm consumers.

## Documentation

- [Technical overview](docs/technical.md)
- [Project progress](docs/progress.md)
- [AI photo reviews](docs/ai-photo-reviews.md)

This package owns gallery behavior:

- waterfall layout
- multidimensional search
- map-oriented photo exploration
- future photo asset pipeline helpers

It does not own the homepage photos. Photo files and metadata should live in the consuming site, then be passed into the exported components.

## Local Development

```shell
npm install
npm run dev
```

## Component Composition

Gallery parts are exported independently, so consumers own the page layout and
can style each part with `className` or the `--tg-*` CSS variables.

```tsx
import {
  PhotoMapFilter,
  PhotoMasonry,
  PhotoTagFilter,
  usePhotoSearch,
  type Photo,
} from '@imanity/tabi-gallery'
import '@imanity/tabi-gallery/style.css'

export function GalleryPage({ photos }: { photos: Photo[] }) {
  const gallery = usePhotoSearch(photos)

  return (
    <div className="my-gallery-layout">
      <PhotoMasonry photos={gallery.results} />
      <aside>
        <PhotoMapFilter
          photos={photos}
          selectedPhotoIds={gallery.search.selectedPhotoIds}
          onSelectPhotos={gallery.selectMapPhotos}
          onClear={gallery.clearMapSelection}
        />
        <PhotoTagFilter
          tags={gallery.facets.tags}
          selectedTags={gallery.search.selectedTags}
          onToggle={gallery.toggleTag}
        />
      </aside>
    </div>
  )
}
```

Use `PhotoDetail` to build a single-photo route. `PhotoExplorer` remains available
as a ready-made masonry-and-sidebar composition.

The default sidebar places a large map above the tag filter. `PhotoTagFilter`
starts collapsed and keeps the first five tags visible; `collapsedTagLimit` sets
that limit. `usePhotoSearch` orders tags by photo count, descending, with names
breaking ties. The heading toggles the full list and shows the selected count.
When more tags are hidden, a dashed ellipsis button after the visible tags
expands the full list without a text hint.
Both panels use a single heading, Map or Tags, without a subtitle.
`PhotoMapFilter` filters through the map circles and does not render a separate
location list.

All map markers use the same fixed 24px size. Markers containing multiple photos
show their photo count; a single photo uses a camera icon without a count. Existing
markers are reused; cluster changes animate by moving and fading between parent
and child locations. Hover labels show country or place names in horizontal
text, wrapping long labels within a readable width, with a small gap from the marker.
Single-photo markers also show a thumbnail below the name, loaded only when the
tooltip opens. Previews fit the available map width and retain the full image;
multi-photo markers keep a text-only label. Animations
respect the system's reduced-motion preference. Locations are grouped by exact coordinates,
then clustered by geographic distance with Supercluster as the map zooms.
At zoom levels 0–3 each known country has one marker; intermediate levels split
into nearby locations; the provider's maximum zoom shows every exact coordinate.
Photos at the same coordinate share one location. Country grouping uses the
existing `location.country` metadata; missing countries use spatial clustering.

Clicking a marker selects its member photos. Clicking another marker replaces
the selection; clicking the selected marker again or using the clear button removes
the map filter. Other filters remain active. The map does not filter by place
label. Existing consumers should replace `selectedLocations` / `onToggleLocation`
with `selectedPhotoIds` / `onSelectPhotos`; the search hook now exposes
`selectMapPhotos` and `clearMapSelection`.

`PhotoMap`, `PhotoMapFilter`, and the maps in `PhotoDetail` / `PhotoExplorer`
use Leaflet with OpenStreetMap raster tiles by default. No API key or environment
variable is required. Leaflet is loaded when a map mounts; its CSS is included in
`@imanity/tabi-gallery/style.css`.

All four components accept optional `mapOptions: PhotoMapOptions`:

```tsx
<PhotoExplorer
  photos={photos}
  mapOptions={{
    tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }}
/>
```

When using another raster tile provider, configure its URL, attribution HTML,
and maximum zoom together. Attribution must remain visible. The default public
OSM service has a [tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
and no availability guarantee; use another provider or self-hosted tiles if your
traffic or availability requirements need it. Maps use the browser's normal
caching and referrer behavior, without offline downloads or tile prefetching.

Attribution uses smaller, subdued text and a text-only Leaflet link without a flag.
Hovering or focusing the attribution restores full opacity; provider credits and
links remain visible.

### Footprint heat map

`PhotoFootprint` shows where photos were taken over a period of time as a
continuous heat surface, without markers or numbers on the map:

```tsx
<PhotoFootprint
  photos={photos}
  defaultRange="1y"
  getPhotoHref={(photo) => `/photos/${photo.id}`}
/>
```

Opacity shows that photos were taken somewhere, and color shows how many (on a
logarithmic scale), so a single photo stays visible next to a busy city. The range
can be the past 1, 3 or 6 months, the past year, everything, or custom dates;
undated photos only appear in "all". Hovering the heat opens a card with
thumbnails that link to `getPhotoHref`, highest rated first. Clicking the heat opens
a single photo or zooms into a place with several. On touch screens the first tap
opens the card. Places in view are also reachable with Tab and Enter.

`onRangeChange` / `onViewChange` report the current state, and `defaultRange` /
`defaultView` restore it; `parsePhotoFootprintRange` and
`stringifyPhotoFootprintRange` convert ranges to and from URL text. Set the height
through `className`, the four ramp colors with `--tg-heat-1` (few) to `--tg-heat-4`
(many), and the base map treatment with `--tg-footprint-tile-filter`. Colors are
read again when the page theme changes. `PhotoMapFilter` accepts `actions` for a
link to the footprint page in its heading.

When migrating existing consumers, remove the former `apiKey`, `mapApiKey`, and
`googleMapsApiKey` props. The `Photo` data format is unchanged; selection updates
do not recreate the map. Mouse-wheel zoom, zoom buttons, double-click, keyboard
navigation, dragging, and pinch zoom are enabled.

## Build

```shell
npm run build
```

## Image Tools

Convert a directory of images, resize to JPEG, and append it to a gallery JSON:

```shell
npm run tools:images -- --input ./raw --output ./public/assets/photos/travel --config ./public/data/galleries/travel.json --gallery travel --title "Travel"
```

Defaults:

- longest side: `1920`
- JPEG quality: `85`
- output name format: `{index}`, producing `00001.jpg`, `00002.jpg`
- config file: `public/data/galleries/default.json`, relative to the command working directory
- import mode: `append`; existing photos and edited metadata are preserved
- duplicate detection: SHA-256 of the source image content

`--name-format` supports `{index}`, `{name}`, and `{dir}`:

```shell
npm run tools:images -- --input ./raw --output ./public/assets/photos/travel --config ./public/data/galleries/travel.json --name-format "{dir}/{index}-{name}"
```

Each config has `{ version, id, title, photos }`. The tool also updates the
sibling `index.json` manifest. Use a separate config and output directory per
gallery. Re-running the command adds new photos; `--mode replace` explicitly
replaces the config's photo list.

Tags and countries use stable IDs from `public/data/gallery-taxonomy.json`.
Each item provides localized labels such as `{ "zh-CN": "梯田", "en":
"Terraces", "ja": "棚田" }`; gallery configs store the ID (`terraces`) instead of a display
language. The consumer resolves IDs using its active locale. Legacy labels are
supported through taxonomy aliases.

Launch the local visual manager:

```shell
npm run tools:gallery -- --open
```

Choose a configuration directory to see its JSON galleries as a selectable list
with filenames, titles, photo counts, and the active selection. The list also
includes galleries not yet registered in `index.json`; invalid JSON files are
shown with an error. A separate creation form writes `<ID>.json` into that
directory and registers it without replacing existing files. Pending edits are
saved before switching configurations or directories.

The manager provides path selection, batch imports, previews, and autosaved JSON
metadata editing. Both imports and photo editing support a map location picker:
click the map, drag its marker, or enter latitude and longitude, then apply the
position. Import locations apply only to newly added photos. The picker reuses
the same Leaflet + OSM canvas as the gallery and does not need an API key.
Its vocabulary section
can add tags/countries, configure locales and translations, and assign them to
photos with tag checkboxes and a country selector. The selected country is also
kept as an automatic photo tag, so it participates in tag filtering without
duplicating country selection in the editor.

When started from the library repository, the manager auto-detects a sibling
consumer that already has `public/data/galleries/index.json`. Use
`--project <dir>` to select the consumer explicitly.

`npm run build` also builds the manager into `dist/manager` for npm consumers.
`npm run tools:gallery` rebuilds the manager before starting it; when running
`node tools/galleryManager/server.mjs` directly from a checkout, run
`npm run build:manager` first after editing the manager sources.

## Publish

The package is configured as a public scoped npm package.

```shell
npm publish --access public
```

For GitHub Actions publishing, configure npm Trusted Publishing for this package before enabling release automation.
