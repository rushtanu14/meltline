import { useState } from 'react'
import school from '../proof/out/holdout.json'
import meter from '../proof/out/metered.json'
import './evidence.css'

const median = (nums: number[]) => [...nums].sort((a,b) => a-b)[Math.floor(nums.length / 2)]
const reduction = median(school.map(d => d.net_reduction_pct)).toFixed(1)
const wins = school.filter(d => d.net_kw < d.line_kw).length
const losses = school.filter(d => d.net_kw > d.line_kw).length
const biggestLoss = school.reduce((a, b) => a.net_kw - a.line_kw > b.net_kw - b.line_kw ? a : b)
const gap = (d: typeof meter.days[number]) => d.planKw - d.hindsightKw
const largestGap = meter.days.reduce((a, b) => gap(a) > gap(b) ? a : b)
const profileWins = meter.days.filter(d => d.profileKw < d.planKw).length

function Peaks({ series, label }: { series: [string, number][]; label: string }) {
  const max = Math.max(...series.map(([, n]) => n))
  return <figure className="peak-comparison">
    <figcaption>{label} · kW</figcaption>
    {series.map(([name, value]) => <div key={name}>
      <span>{name}</span><i aria-hidden="true" style={{ width: (100 * value / max) + '%' }} />
      <b>{value.toFixed(1)} kW</b>
    </div>)}
  </figure>
}

function SchoolResults() {
  const [date, select] = useState(biggestLoss.date)
  const d = school.find(row => row.date === date)!
  const diff = d.net_kw - d.line_kw
  return <>
    <div>
      <h2>{reduction}% median peak cut</h2>
      <p>We withheld {school.length} days of simulated school demand from training and supplied the recorded weather. The neural network beat a simple temperature model on {wins} days, tied on {school.length - wins - losses} and lost on {losses}. Both used the same optimizer.</p>
      <p>These six blocks in 2018 test demand prediction with known weather. Each run starts with an empty 800 kWh tank. Hindsight gives the optimizer the actual simulated load in advance.</p>
      <label>Window ending<select value={date} onChange={e => select(e.target.value)}>
        {school.map(row => <option key={row.date}>{row.date}</option>)}
      </select></label>
    </div>
    <div>
      <Peaks label="Whole-school peak" series={[
        ['No tank', d.no_tank_kw], ['Naive timer', d.timer_kw], ['Temperature model', d.line_kw],
        ['Neural network', d.net_kw], ['Hindsight', d.perfect_load_kw],
      ]} />
      <p aria-live="polite">{d.high_c.toFixed(1)} °C high. {diff === 0 ? 'Both models tied.' :
        (diff > 0 ? 'The temperature model' : 'The neural network') + ' did better by ' + Math.abs(diff).toFixed(1) + ' kW.'}</p>
    </div>
  </>
}

function MeterResults() {
  const [date, select] = useState(largestGap.start)
  const d = meter.days.find(row => row.start === date)!
  return <>
    <div>
      <h2>{meter.medianCutPct.toFixed(1)}% median chiller peak cut</h2>
      <p>We used {meter.hours} hours of measured chilled water demand from a Florida classroom, archived forecasts and a local model. Chiller electricity and tank behavior are simulated. Each day starts at the previous day’s final charge.</p>
      <p>Against no tank, the forecast plan lowered the peak in {meter.lower} windows, tied in {meter.unchanged} and raised it in {meter.higher}. A simpler demand estimate based on time and day type beat it {profileWins} times.</p>
      <p>Largest gap to hindsight on {largestGap.start.slice(0,10)} · {gap(largestGap).toFixed(1)} kW. The median gap was {meter.medianGapKw.toFixed(1)} kW.</p>
      <label>Window starting<select value={date} onChange={e => select(e.target.value)}>
        {meter.days.map(row => <option key={row.start} value={row.start}>{row.start.slice(0,10)}</option>)}
      </select></label>
    </div>
    <div>
      <Peaks label="Simulated chiller peak" series={[
        ['No tank', d.baselineKw], ['Capped timer', d.timerKw], ['Time only', d.profileKw],
        ['Forecast plan', d.planKw], ['Hindsight', d.hindsightKw],
      ]} />
      <p aria-live="polite">The forecast plan {d.planKw === d.timerKw ? 'tied the timer' :
        (d.planKw < d.timerKw ? 'beat' : 'lost to') + ' the timer by ' + Math.abs(d.planKw - d.timerKw).toFixed(1) + ' kW'}.
        {' '}Hindsight uses the actual weather and load for these 24 hours.</p>
      <details>
        <summary>Meter and forecast sources</summary>
        <p>Meter readings from Miller and coauthors’ <a href="https://doi.org/10.1038/s41597-020-00712-x">Building Data Genome 2</a>.
          We selected one classroom and simulated daily schedules. The derived results use <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p>
        <p>Weather forecasts from the <a href="https://mesonet.agron.iastate.edu/mos/">Iowa Environmental Mesonet MOS archive</a>.</p>
      </details>
    </div>
  </>
}

export function Evidence() {
  const [experiment, set] = useState('school')
  return <section id="evidence" aria-label="Validation results">
    <div className="evidence-heading">
      <p className="eyebrow">Validation · 24-hour windows from 9 PM</p>
      <label>Experiment<select value={experiment} onChange={e => set(e.target.value)}>
        <option value="school">Sacramento · simulated school</option>
        <option value="meter">Orlando · cooling meter</option>
      </select></label>
    </div>
    <div className="evidence-grid">{experiment === 'school' ? <SchoolResults /> : <MeterResults />}</div>
  </section>
}
