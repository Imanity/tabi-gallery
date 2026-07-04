# tabi-gallery

Reusable React gallery components for npm consumers.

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

## Build

```shell
npm run build
```

## Image Tools

Convert a directory of images, resize to JPEG, and generate a `photos.ts` config:

```shell
npm run tools:images -- --input xx/ --output yy/ --config zz/photos.ts
```

Defaults:

- longest side: `1920`
- JPEG quality: `85`
- output name format: `{index}`, producing `00001.jpg`, `00002.jpg`
- config file: `src/content/photos.ts`, relative to the command working directory

`--name-format` supports `{index}`, `{name}`, and `{dir}`:

```shell
npm run tools:images -- --input ./raw --output ./export --name-format "{dir}/{index}-{name}"
```

Launch the local visual manager:

```shell
npm run tools:gallery -- --open
```

The manager provides path selection, image export, config generation, and live editing for the generated `photos.ts` file.

## Publish

The package is configured as a public scoped npm package.

```shell
npm publish --access public
```

For GitHub Actions publishing, configure npm Trusted Publishing for this package before enabling release automation.
