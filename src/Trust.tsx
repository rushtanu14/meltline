import { useRef } from 'react'
import { ASSUMED, copCool, copFreeze, MATERIALS, type Tank } from './engine'
import modelJson from '../proof/out/model.json'
import metricsJson from '../proof/out/metrics.json'

const { unseen_weeks: weeks, ten_hottest_days: hot } = modelJson.card
const pct = (v: number) => v.toFixed(1) + '%', kw = (v: number) => v.toFixed(1)
const ROWS: [string, number, number][] = [
  ['Same hour yesterday', weeks.same_hour_yesterday, hot.same_hour_yesterday],
  ['Straight line on temperature', weeks.temperature_line, hot.temperature_line],
  ['Boosted trees', weeks.boosted_trees, hot.boosted_trees],
  ["Meltline's neural net", weeks.neural_net, hot.neural_net],
]
const SETS = [['Weeks never seen', metricsJson.unseen_weeks], ['Ten hottest days', metricsJson.ten_hottest_days]] as const
const MAX = 15 // kW, the end of the interval scale

// One error estimate with its 95% bootstrap interval, on a shared 0-15 kW scale.
function Band({ v, ci }: { v: number; ci: number[] }) {
  const x = (k: number) => 4 + (k / MAX) * 152
  return <svg className="ci" viewBox="0 0 160 14" width="160" height="14" aria-hidden="true">
    <line className="ci-axis" x1="4" x2="156" y1="7" y2="7" /><rect className="ci-band" x={x(ci[0])} y="3" width={x(ci[1]) - x(ci[0])} height="8" rx="1" /><circle className="ci-dot" cx={x(v)} cy="7" r="3" />
  </svg>
}

// The slide-over transparency panel: what is AI and what isn't, how good the forecast is, and every assumption.
export function Trust({ tank }: { tank: Tank }) {
  const dialog = useRef<HTMLDialogElement>(null), mat = MATERIALS[tank.mat]
  return (
    <>
      <button type="button" className="ghost trust-open" onClick={() => dialog.current?.showModal()}>Can I trust this?</button>
      <dialog ref={dialog} id="trust" className="trust" aria-labelledby="trust-title" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <div className="trust-body">
          <header><h2 id="trust-title">Can I trust this?</h2><button type="button" className="ghost" onClick={() => dialog.current?.close()} autoFocus>Close</button></header>
          <p>Every number in Meltline is <b>simulated</b>. No real-world building measurements are used anywhere in the app.</p>

          <div className="split">
            <div><span className="badge ai">Forecast = neural net</span><p>Predicts the school chiller's power each hour from the weather. 929 parameters, trained on a simulated year, run in your browser.</p></div>
            <div><span className="badge math">Schedule = math optimizer · not AI</span><p>Exact dynamic programming over every freeze-and-melt path, checked against brute force and a linear-programming solver.</p></div>
          </div>

          <h3>Forecast accuracy</h3>
          <p>Error in the chiller's power on hours the network never trained on, with 95% intervals from resampling whole days.</p>
          <div className="table-wrap"><table className="acc">
            <thead><tr><th scope="col">Test set</th><th scope="col">MAE (kW)</th><th scope="col">RMSE (kW)</th><th scope="col"><span className="vh">95% intervals: </span>MAE 95% interval, 0–{MAX} kW</th></tr></thead>
            <tbody>{SETS.map(([name, m]) => <tr key={name}>
              <th scope="row">{name}<small>{m.hours} h · average load {Math.round(m.mean_kw)} kW</small></th>
              <td>{kw(m.mae_kw)}<small>{kw(m.mae_ci[0])}–{kw(m.mae_ci[1])}</small></td>
              <td>{kw(m.rmse_kw)}<small>{kw(m.rmse_ci[0])}–{kw(m.rmse_ci[1])}</small></td>
              <td><Band v={m.mae_kw} ci={m.mae_ci} /></td>
            </tr>)}</tbody>
          </table></div>
          <p>Against simpler methods (CV RMSE, share of average load; lower is better):</p>
          <div className="table-wrap"><table>
            <thead><tr><th scope="col">Method</th><th scope="col">Weeks never seen</th><th scope="col">Ten hottest days</th></tr></thead>
            <tbody>{ROWS.map(([name, a, b]) => <tr key={name}><th scope="row">{name}</th><td>{pct(a)}</td><td>{pct(b)}</td></tr>)}</tbody>
          </table></div>
          <p>Trees win in normal weeks. The net wins on extreme heat, which is what Meltline is for. On the hottest days it misses the daily peak by {pct(hot.neural_net_daily_peak_error)} on average.</p>

          <h3>Simulation assumptions</h3>
          <ul>
            <li>Tank: {tank.capKwh.toLocaleString('en-US')} kWh of {mat.name} (melts at {mat.melt} °C) in {tank.thickMm} mm packs, your current setting. It starts empty at 9 PM each night.</li>
            <li>Chiller efficiency (COP) is fitted to the building's design value of 2.5 at 35 °C. At 47 °C it falls to {copCool(47).toFixed(1)} for cooling; freezing this tank at 25 °C runs at {copFreeze(25, tank.mat).toFixed(1)}.</li>
            <li>The condenser runs {ASSUMED.condenserDt} °C above outside air. Freezing runs {ASSUMED.chargeDt} °C below the melting point, with a {ASSUMED.approach} °C evaporator approach.</li>
            <li>Water film coefficient {ASSUMED.film} W/m²K, average water loop {ASSUMED.loop} °C. The packs use a one-dimensional melting model.</li>
            <li>Building loads are simulated by NREL ComStock: a 35,000 sq ft secondary school with a 156-ton air-cooled chiller. No real-world building measurements.</li>
          </ul>

          <h3>Limits</h3>
          <ul>
            <li>The Sept 6, 2022 heat wave (47 °C) is hotter than any hour the model trained on (42.7 °C), so treat that day as a rough estimate.</li>
            <li>Meltline's plan trusts the forecast. Tick "Forecast was 2 °C too low" to see what happens when it's wrong.</li>
            <li>Grid carbon is known only for the two Sacramento days. Live cities don't offer "Cut carbon".</li>
            <li>A real tank would need testing.</li>
          </ul>

          <h3>Sources</h3>
          <ul>
            <li>School loads: NREL ComStock 2025 Release 2, building 39231 (<a href="https://data.openei.org/submissions/4520">data.openei.org</a>, CC BY 4.0)</li>
            <li>Weather and forecasts: <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0)</li>
            <li>Grid demand and carbon: <a href="https://www.caiso.com/todays-outlook">CAISO Today's Outlook</a></li>
            <li>Phase-change material properties ({Object.values(MATERIALS).map((m) => m.name).join(', ')}): Messenger et al. 2026, J. Thermal Sci. Eng. Appl. (<a href="https://doi.org/10.1115/1.4072008">doi.org/10.1115/1.4072008</a>, CC BY 4.0); ice from standard tables</li>
          </ul>
        </div>
      </dialog>
    </>
  )
}
