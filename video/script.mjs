// The demo script: one caption per sentence, read aloud in the same words. [caption, how to say it if different]
export const SCENES = [
  ['problem', 'THE PROBLEM', [
    ["September 6, 2022: Sacramento hit 47 °C, and California's grid hit its all-time demand record.", "September sixth, twenty twenty-two. Sacramento hit forty-seven degrees Celsius, and California's grid hit its all-time demand record."],
    ['On days like this, every air conditioner peaks at the same time.'],
    ['Meltline is a simulator for beating that peak with stored cold.'],
  ]],
  ['forecast', 'AI FORECAST', [
    ["First, a small neural network predicts how much power this school's chiller needs each hour, from the weather."],
    ['With no tank, the school peaks at 282 kW at 2 PM.', 'With no tank, the school peaks at two hundred eighty-two kilowatts, at two p.m.'],
  ]],
  ['tank', 'THE TANK', [
    ['Now add a tank of phase-change material: freeze it when power is easy, melt it to cool the building later.'],
    ['The hard part is deciding when.'],
  ]],
  ['try', 'TRY IT YOURSELF', [
    ['The usual timer freezes all night, then melts from 4 to 9 PM.', 'The usual timer freezes all night, then melts from four to nine p.m.'],
    ['That makes a new peak at 9 PM: 286 kW, worse than no tank at all.', 'That makes a new peak at nine p.m. Two hundred eighty-six kilowatts, worse than no tank at all.'],
    ['The striped hours did nothing. The tank was already full.'],
  ]],
  ['plan', "MELTLINE'S PLAN", [
    ["Now, Meltline's plan.", "Now, Meltline's plan."],
    ['Its optimizer searches every way the tank could freeze and melt, within the limits of the chiller and the packs.'],
    ['It waits until 3 AM, freezes through the cool morning, then melts all afternoon.', 'It waits until three a.m., freezes through the cool morning, then melts all afternoon.'],
    ["The peak drops to 215 kW. That's 24% lower.", "The peak drops to two hundred fifteen kilowatts. That's twenty-four percent lower."],
  ]],
  ['goals', 'CHANGE THE GOAL', [
    ['Change the goal to help the grid, and the plan changes.'],
    ["It saves the cold for 4 to 9 PM, when California's grid is tightest, and cuts those hours by 118 kW.", "It saves the cold for four to nine p.m., when California's grid is tightest, and cuts those hours by a hundred eighteen kilowatts."],
    ['Cutting carbon is honest about a small win: 14 kg on this day.', 'Cutting carbon is honest about a small win. Fourteen kilograms, on this day.'],
  ]],
  ['physics', 'THE PHYSICS', [
    ['Thicker packs melt more slowly. With 40 mm packs, the peak only falls to 240 kW.', 'Thicker packs melt more slowly. With forty millimeter packs, the peak only falls to two hundred forty.'],
    ['And forecasts are never perfect.'],
    ['If the day runs 2 °C hotter than forecast, the same plan still cuts the peak from 296 to 235 kW.', 'If the day runs two degrees hotter than forecast, the same plan still cuts the peak from two ninety-six to two thirty-five.'],
  ]],
  ['trust', 'CAN I TRUST IT?', [
    ['Can you trust it?'],
    ['On the ten hottest days it never saw, the neural net beat simple baselines and boosted trees.'],
    ['Every assumption and limit is listed, and every result is labeled as simulated.'],
  ]],
  ['live', 'LIVE FORECAST', [
    ["It also plans tomorrow, from a live weather forecast."],
    ["Here's the same school, placed in Perth, where it's summer right now."],
  ]],
  ['end', 'TAKEAWAY', [
    ['Meltline turns a weather forecast into a plan anyone can test.'],
    ["It's free, open source, and runs in your browser."],
    ["It's a simulation, so the next step is testing it on a real tank."],
  ]],
]
export const OUT = new URL('./out/', import.meta.url).pathname
