import { useState, type FormEvent } from 'react'
import { KINDS, PROFILES, mw, type Kind, type Scan } from './district'
import { DEFAULT_OPTIONS, type DistrictOptions, type DistrictResult } from './districtPlanner'
import { clockLabel, num } from './format'

function AllocationTable({ scan }: { scan: DistrictResult }) {
  const a = scan.allocation
  if (!a) return null
  const capacity = (kwh: number) => (kwh / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 }) + ' MWh'
  return (
    <div className="allocation-comparison">
      <p><b>{a.selected.length} buildings selected</b> under a {capacity(a.limit)} limit. Each site gets its full tank or none.</p>
      <p>{a.method === 'exact' ? 'Compared every feasible combination.' : 'Compared adding sites by district peak reduction per kWh against largest floor area first and keeping the tanks off. This is an estimate, not a guaranteed optimum.'}</p>
      <dl>
        <div><dt>Selected plan</dt><dd>{mw(scan.planPeak)} · {capacity(scan.tankKwh)}</dd></div>
        <div><dt>Largest first</dt><dd>{mw(a.largestPeak)} · {capacity(a.largestCapacity)}</dd></div>
        <div><dt>Uncapped</dt><dd>{mw(scan.uncappedPeak)}</dd></div>
      </dl>
    </div>
  )
}

export function DistrictControls({ scan, excluded, applied, onApply }: {
  scan?: DistrictResult; excluded: number; applied: DistrictOptions; onApply: (o: DistrictOptions) => void
}) {
  const [type, setType] = useState<Kind>(applied.assumedType)
  const [floors, setFloors] = useState(applied.floorFactor)
  const [limit, setLimit] = useState(applied.budgetKwh === null ? '' : String(applied.budgetKwh / 1000))
  function submit(event: FormEvent) {
    event.preventDefault()
    onApply({ assumedType: type, floorFactor: floors, budgetKwh: limit === '' ? null : Number(limit) * 1000 })
  }
  function reset() {
    setType('office'); setFloors(1); setLimit('')
    onApply(DEFAULT_OPTIONS)
  }
  const assumed = scan?.buildings.filter(b => b.kind && b.guessed) ?? []
  const area = assumed.reduce((v, b) => v + b.floorM2, 0)
  return (
    <section className="panel district-options" aria-labelledby="estimates-heading">
      <h3 id="estimates-heading">Test the district assumptions</h3>
      {scan && <p>{assumed.length} of {scan.modeled} modeled buildings have an assumed type ({Math.round(100 * area / scan.floorM2)}% of floor area).
        {' '}{scan.buildings.filter(b => b.kind && b.levelsGuessed).length} have estimated floor counts.
        {' '}{excluded} source records were excluded or merged and {scan.buildings.length - scan.modeled} footprints are outside the models.</p>}
      <form onSubmit={submit}>
        <label>Untyped buildings
          <select value={type} onChange={e => setType(e.target.value as Kind)}>
            {KINDS.map(k => <option key={k} value={k}>{PROFILES[k].label}</option>)}
          </select>
        </label>
        <label>Estimated floors
          <select value={floors} onChange={e => setFloors(Number(e.target.value))}>
            <option value="0.5">Low · 50%</option><option value="1">Standard · 100%</option><option value="1.5">High · 150%</option>
          </select>
        </label>
        <label>Storage limit (MWh)
          <input type="number" min="0" max="1000000" step="0.001" value={limit} placeholder="Uncapped" onChange={e => setLimit(e.target.value)} />
        </label>
        <button type="submit" className="recalculate">Recalculate district</button>
        <button type="button" className="link" onClick={reset}>Reset estimates</button>
      </form>
      <div aria-live="polite">
        {scan ? <>
          <p>With no limit, the daily peak after storage is <b>{mw(scan.uncappedPeak)}</b> under these assumptions and <b>{mw(scan.defaultPeak)}</b> under the defaults. Reported uses and heights stay fixed.</p>
          <AllocationTable scan={scan} />
        </> : <p>Updating estimates…</p>}
      </div>
    </section>
  )
}

export function HourlyTable({ scan }: { scan: Scan }) {
  return (
    <details className="panel hourly-district">
      <summary>Hourly district load</summary>
      <table>
        <caption>Modeled electricity demand · {scan.weather.label}</caption>
        <thead><tr><th scope="col">Local hour</th><th scope="col">No tank (kW)</th><th scope="col">With tanks (kW)</th></tr></thead>
        <tbody>{scan.weather.clock.map((c, i) => <tr key={i}>
          <th scope="row">{clockLabel(c)}</th><td>{num(scan.baseKw[i])}</td><td>{num(scan.planKw[i])}</td>
        </tr>)}</tbody>
      </table>
    </details>
  )
}
