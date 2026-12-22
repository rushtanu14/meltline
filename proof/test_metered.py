"""Run with python3 -m unittest discover -s proof -p test_metered.py."""
import datetime as dt
import json
from pathlib import Path
import unittest

import metered as m


class MeteredTest(unittest.TestCase):
    def test_station_run_precedes_decision_and_interpolates_in_utc(self):
        start = dt.datetime(2017, 7, 1, 21, tzinfo=m.LOCAL)
        cycle = dt.datetime(2017, 7, 1, 12, tzinfo=m.UTC)
        early = {cycle + h*m.HOUR: h for h in range(12, 37, 3)}
        later = {t: -999 for t in early}
        temps = m.forecast(start, {cycle: early, cycle + 12*m.HOUR: later})
        self.assertEqual(temps, list(range(13, 37)))
        del early[cycle + 18*m.HOUR]
        with self.assertRaisesRegex(ValueError, 'missing'):
            m.forecast(start, {cycle: early, cycle + 12*m.HOUR: later})

    def test_bad_inputs_do_not_silently_become_zero_or_a_forecast(self):
        for v in ['', 'NaN', 'inf', '-1']:
            with self.assertRaises(ValueError):
                m.number(v, 0, 2000)
        self.assertEqual(m.number('0', 0, 2000), 0)
        self.assertRaises(ValueError, m.forecast, m.START, {})

    def test_training_excludes_future_readings(self):
        readings = {m.TRAIN + h*m.HOUR: (20 + h%5, 100 + h%5) for h in range(24*61)}
        a = m.fit(readings)
        readings[m.START] = (39, 900)
        self.assertEqual(a, m.fit(readings))
        del readings[m.TRAIN]
        with self.assertRaisesRegex(ValueError, 'missing'):
            m.fit(readings)

    def test_multiple_days_carry_charge_and_cap_the_timer(self):
        # First day has no cooling to discharge into. Its nine-hour timer fills the tank.
        rows = [dict(start=str(i), tempC=[26]*24, forecastC=[25]*24,
                     thermal=[q]*24, predicted=[0]*12 + [300]*12, profile=[0]*12 + [200]*12)
                for i, q in enumerate([0, 100])]
        a, b = m.dispatch(rows)
        self.assertAlmostEqual(a['timerEnd'], 1)
        self.assertEqual(b['timerStart'], a['timerEnd'])
        self.assertEqual(b['planStart'], a['planEnd'])
        self.assertGreater(a['planEnd'], 0)
        self.assertGreater(a['profileEnd'], 0)
        self.assertEqual(b['profileStart'], a['profileEnd'])
        self.assertEqual(b['hindsightStart'], a['hindsightEnd'])
        self.assertLessEqual(b['hindsightKw'], b['baselineKw'])
        self.assertLessEqual(a['maxTimerChargeKwThermal'], 100.000001)
        self.assertAlmostEqual(a['baselineKw'], 0)
        self.assertGreater(b['baselineKw'], 0)

    @unittest.skipUnless((m.CACHE / 'chilledwater.csv').is_file(), 'run metered.py --download first')
    def test_published_replay(self):
        report = m.evaluate(m.read_inputs(m.CACHE))
        self.assertEqual(report, json.loads(Path(m.OUT).read_text()))
        self.assertEqual(report['hours'], 720)
        for prev, current in zip(report['days'], report['days'][1:]):
            self.assertEqual(current['timerStart'], prev['timerEnd'])
            self.assertEqual(current['planStart'], prev['planEnd'])
        self.assertEqual(report['higher'] + report['lower'] + report['unchanged'], 30)


if __name__ == '__main__':
    unittest.main()
