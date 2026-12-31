export type HeatPoint = {
  /** Pixel position on the canvas. */
  x: number
  y: number
  weight: number
}

/** Densities below this are invisible, so kernels stop there. */
const minimumDensity = 0.004
/** A wide, faint glow around the heat ties neighboring places into one region. */
export const heatGlowSpread = 2.8
/** Peaks below this keep the low end of the ramp, so a lone photo never looks like a hotspot. */
const minimumPeak = 6

/** Blur radius (standard deviation, in pixels): wider when zoomed in, so places stay soft. */
export function getHeatSigma(zoom: number) {
  return Math.min(24, Math.max(8, 5 + zoom * 1.15))
}

/** Kernel radius at which even stacked photos have faded out; a fixed one would show an edge. */
export function getHeatReach(sigma: number, peak: number) {
  return sigma * Math.sqrt(2 * Math.log(Math.max(1, peak) / minimumDensity))
}

/** Adds one Gaussian per point; a single photo contributes 1 at its own position. */
export function accumulateHeat(
  grid: Float32Array,
  width: number,
  height: number,
  points: readonly HeatPoint[],
  sigma: number,
  reach: number,
) {
  const falloff = -1 / (2 * sigma * sigma)
  const row = new Float32Array(Math.ceil(reach * 2) + 2)

  for (const { x, y, weight } of points) {
    if (weight <= 0) continue
    const left = Math.max(0, Math.ceil(x - reach))
    const right = Math.min(width - 1, Math.floor(x + reach))
    const top = Math.max(0, Math.ceil(y - reach))
    const bottom = Math.min(height - 1, Math.floor(y + reach))
    if (left > right || top > bottom) continue

    // The kernel is separable: compute one row and scale it per line.
    for (let column = left; column <= right; column += 1) {
      row[column - left] = Math.exp((column - x) ** 2 * falloff)
    }
    for (let line = top; line <= bottom; line += 1) {
      const scale = weight * Math.exp((line - y) ** 2 * falloff)
      const offset = line * width
      for (let column = left; column <= right; column += 1) {
        grid[offset + column] += scale * row[column - left]
      }
    }
  }
}

/** Highest density at any photo location, used to scale colors for the whole zoom level. */
export function getPeakHeat(points: readonly HeatPoint[], sigma: number) {
  const falloff = -1 / (2 * sigma * sigma)
  let peak = 0
  for (const target of points) {
    let density = 0
    for (const { x, y, weight } of points) {
      density += weight * Math.exp(((x - target.x) ** 2 + (y - target.y) ** 2) * falloff)
    }
    if (density > peak) peak = density
  }
  return peak
}

/** Position on the color ramp (0–1). Logarithmic, so busy cities do not flatten the rest. */
export function getHeatLevel(density: number, peak: number) {
  return Math.min(1, Math.log1p(density) / Math.log1p(Math.max(peak, minimumPeak)))
}

/** Opacity says "was here" and saturates early, so even a single photo is clearly visible. */
export function getHeatOpacity(density: number, glow = 0) {
  const core = 0.92 * (1 - Math.exp(-1.7 * density))
  const halo = 0.34 * (1 - Math.exp(-0.45 * glow))
  return core + halo * (1 - core)
}
