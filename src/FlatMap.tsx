import { useMemo } from 'react'
import { colorOf, placeName, type ColorMode, type Scan } from './district'
import './flat-map.css'

type Props = {
  scan: Scan; mode: ColorMode; hour: number; selected: number | null
  center: [number, number]; onSelect: (id: number | null) => void
}

// Project directly from the same footprint coordinates as the 3D view. No tiles,
// additional chunks or WebGL context are needed for the venue-safe replay.
export default function FlatMap({ scan, mode, hour, selected, center: [lon, lat], onSelect }: Props) {
  const { buildings } = scan
  const { paths, viewBox, choices } = useMemo(() => {
    const kx = 111320 * Math.cos(lat * Math.PI / 180)
    let extent = 1
    const project = ([x, y]: [number, number]) => {
      const dx = (x - lon) * kx, dy = (lat - y) * 110574
      extent = Math.max(extent, Math.abs(dx), Math.abs(dy))
      return dx.toFixed(2) + ',' + dy.toFixed(2)
    }
    const paths = buildings.map(b => [b.ring, ...b.holes].map(r => 'M' + r.map(project).join('L') + 'Z').join(''))
    const pad = Math.ceil(extent * 1.03)
    const choices = buildings.map(b => <option key={b.id} value={b.id}>{placeName(b)} · #{b.id + 1}</option>)
    return { paths, viewBox: [-pad, -pad, pad * 2, pad * 2].join(' '), choices }
  }, [buildings, lon, lat])

  return (
    <figure className="district-flat">
      <figcaption>2D map · 3D unavailable</figcaption>
      <svg viewBox={viewBox} aria-hidden="true" fillRule="evenodd">
        {buildings.map(b => <path key={b.id} d={paths[b.id]}
          fill={selected === b.id ? '#E2E8F0' : colorOf(b, scan, mode, hour)}
          onClick={() => onSelect(selected === b.id ? null : b.id)}>
          <title>{placeName(b)}</title>
        </path>)}
      </svg>
      <select aria-label="Select a building" value={selected ?? ''} onChange={e => onSelect(e.target.value === '' ? null : Number(e.target.value))}>
        <option value="">Select a building</option>
        {choices}
      </select>
    </figure>
  )
}
