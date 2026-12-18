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
  ['timer', 'THE NAIVE TIMER', [
    ['Test the naive timer: freeze all night, then melt from 4 to 9 PM.', 'Test the naive timer. Freeze all night, then melt from four to nine p.m.'],
    ['It rebounds into a new peak at 9 PM: 286 kW, worse than no tank at all.', 'It rebounds into a new peak at nine p.m. Two hundred eighty-six kilowatts, worse than no tank at all.'],
    ['The hatched hours do nothing: by 1 AM the tank is full, and by 8 PM it is empty.', 'The hatched hours do nothing. By one a.m. the tank is full, and by eight p.m. it is empty.'],
  ]],
  ['plan', "MELTLINE'S PLAN", [
    ["Now, apply Meltline's optimal plan.", "Now, apply Meltline's optimal plan."],
    ['Its optimizer searches every way the tank could freeze and melt, within the limits of the chiller and the packs.'],
    ['It waits until 3 AM, freezes through the cool morning, then melts all afternoon.', 'It waits until three a.m., freezes through the cool morning, then melts all afternoon.'],
    ["The peak drops to 215 kW. That's 24% lower.", "The peak drops to two hundred fifteen kilowatts. That's twenty-four percent lower."],
    ['Hover any hour, and the chart, the schedule and the tank all follow.'],
  ]],
  ['goals', 'CHANGE THE GOAL', [
    ['Switch the goal to help the grid, and the demand slides out of the 4 to 9 PM window.', 'Switch the goal to help the grid, and the demand slides out of the four to nine p.m. window.'],
    ["That's when California's grid is tightest. Those hours drop by 118 kW, or 44%.", "That's when California's grid is tightest. Those hours drop by a hundred eighteen kilowatts, or forty-four percent."],
    ['Cutting carbon is honest about a small win: 14 kg on this day.', 'Cutting carbon is honest about a small win. Fourteen kilograms, on this day.'],
  ]],
  ['physics', 'THE PHYSICS', [
    ['Thicker packs melt more slowly. With 40 mm packs, the peak only falls to 240 kW.', 'Thicker packs melt more slowly. With forty millimeter packs, the peak only falls to two hundred forty.'],
    ['And forecasts are never perfect.'],
    ['If the day runs 2 °C hotter than forecast, the same plan still cuts the peak from 296 to 235 kW.', 'If the day runs two degrees hotter than forecast, the same plan still cuts the peak from two ninety-six to two thirty-five.'],
  ]],
  ['trust', 'CAN I TRUST IT?', [
    ['Can you trust it?'],
    ['The forecast is the AI. The schedule is exact math, not AI.'],
    ['On the ten hottest days it never saw, the forecast misses by under 8 kW on average, and beats simple baselines and boosted trees.', 'On the ten hottest days it never saw, the forecast misses by under eight kilowatts on average, and beats simple baselines and boosted trees.'],
    ['Every assumption is listed, and every result is labeled as simulated.'],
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
