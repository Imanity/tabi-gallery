# tabi-gallery

Reusable React gallery components for npm consumers.

## Documentation

- [Technical overview](docs/technical.md)
- [Project progress](docs/progress.md)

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
        <PhotoTagFilter
          tags={gallery.facets.tags}
          selectedTags={gallery.search.selectedTags}
          onToggle={gallery.toggleTag}
        />
        <PhotoMapFilter
          apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY}
          photos={photos}
          selectedLocations={gallery.search.selectedLocations}
          onToggleLocation={gallery.toggleLocation}
        />
      </aside>
    </div>
  )
}
```

Use `PhotoDetail` to build a single-photo route. `PhotoExplorer` remains available
as a ready-made masonry-and-sidebar composition.

`PhotoMap` and `PhotoMapFilter` use the Google Maps JavaScript API. Pass a
browser-restricted key through the `apiKey` prop; do not hard-code it in source.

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

The manager provides a gallery list, gallery creation, path selection, batch
imports, previews, and autosaved JSON metadata editing. Its vocabulary section
can add tags/countries, configure locales and translations, and assign them to
photos with tag checkboxes and a country selector. The selected country is also
kept as an automatic photo tag, so it participates in tag filtering without
duplicating country selection in the editor.

When started from the library repository, the manager auto-detects a sibling
consumer that already has `public/data/galleries/index.json`. Use
`--project <dir>` to select the consumer explicitly.

## Publish

The package is configured as a public scoped npm package.

```shell
npm publish --access public
```

For GitHub Actions publishing, configure npm Trusted Publishing for this package before enabling release automation.
