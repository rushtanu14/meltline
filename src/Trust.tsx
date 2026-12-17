import { useRef } from 'react'
import { ASSUMED, MATERIALS } from './engine'
import modelJson from '../proof/out/model.json'

const { unseen_weeks: weeks, ten_hottest_days: hot } = modelJson.card
const pct = (v: number) => v.toFixed(1) + '%'
const ROWS: [string, number, number][] = [
  ['Same hour yesterday', weeks.same_hour_yesterday, hot.same_hour_yesterday],
  ['Straight line on temperature', weeks.temperature_line, hot.temperature_line],
  ['Boosted trees', weeks.boosted_trees, hot.boosted_trees],
  ["Meltline's neural net", weeks.neural_net, hot.neural_net],
]

export function Trust() {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" className="ghost" onClick={() => dialog.current?.showModal()}>Can I trust this?</button>
      <dialog ref={dialog} className="trust" aria-labelledby="trust-title" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <div className="trust-body">
          <header><h2 id="trust-title">Can I trust this?</h2><button type="button" className="ghost" onClick={() => dialog.current?.close()} autoFocus>Close</button></header>
          <p>Every number in Meltline is <b>simulated</b>. No lab or field measurements are used anywhere in the app.</p>

          <h3>What the AI does</h3>
          <p>A small neural network (929 parameters) forecasts how much electricity the school's chiller needs each hour, from the weather. It learned from a full year of the building simulated in 2018 weather, and it runs in your browser. Finding the best freeze-and-melt plan is not AI: it's exact dynamic programming, checked against brute force and a separate linear-programming solver.</p>

          <h3>How well the forecast works</h3>
          <p>Typical miss as a share of average demand (CV RMSE), on weather the model never saw. Lower is better.</p>
          <div className="table-wrap"><table>
            <thead><tr><th scope="col">Method</th><th scope="col">Weeks never seen ({weeks.hours} h)</th><th scope="col">Ten hottest days ({hot.hours} h)</th></tr></thead>
            <tbody>{ROWS.map(([name, a, b]) => <tr key={name}><th scope="row">{name}</th><td>{pct(a)}</td><td>{pct(b)}</td></tr>)}</tbody>
          </table></div>
          <p>Trees win in normal weeks. The net wins on extreme heat, which is what Meltline is for. On the hottest days it misses the daily peak by {pct(hot.neural_net_daily_peak_error)} on average.</p>

          <h3>Assumed, not sourced</h3>
          <ul>
            <li>Water film coefficient {ASSUMED.film} W/m²K, average water loop {ASSUMED.loop} °C</li>
            <li>Freezing runs {ASSUMED.chargeDt} °C below the melting point, with a {ASSUMED.approach} °C evaporator approach</li>
            <li>The condenser runs {ASSUMED.condenserDt} °C above outside air; chiller efficiency is fitted to the building's design value of 2.5 at 35 °C</li>
            <li>The tank starts empty at 9 PM each night</li>
          </ul>

          <h3>Limits</h3>
          <ul>
            <li>One building: a 35,000 sq ft secondary school with a 156-ton air-cooled chiller, from NREL's ComStock simulations.</li>
            <li>The Sept 6, 2022 heat wave (47 °C) is hotter than any hour the model trained on (42.7 °C), so treat that day as a rough estimate.</li>
            <li>Meltline's plan trusts the forecast. Tick "Forecast was 2 °C too low" to see what happens when it's wrong.</li>
            <li>The packs use a simple one-dimensional melting model. A real tank would need testing.</li>
            <li>Grid carbon is known only for the two Sacramento days. Other cities don't offer "Cut carbon".</li>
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
