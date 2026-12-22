// One caption per cue. The optional second string expands units for the narrator.
export const SCENES = [
  ['problem', 'THE EXPERIMENT', [
    ['Can storing cold make a school’s power peak worse?'],
    ['This is Sacramento on September 6, 2022, during record heat.', 'This is Sacramento on September sixth, twenty twenty-two, during record heat.'],
    ['Meltline lets us test that question in a simulated school.'],
  ]],
  ['forecast', 'THE SCHOOL', [
    ['A neural network takes hourly weather and predicts how much power the chiller needs.'],
    ['With the other loads included, the school peaks at 282 kW.', 'With the other loads included, the school peaks at two hundred eighty-two kilowatts.'],
    ['Add a tank of phase-change material. Freeze it when there’s room, then melt it to cool the school.'],
  ]],
  ['timer', 'THE TIMER', [
    ['A simple timer starts freezing at 9 PM. What happens to the peak?', 'A simple timer starts freezing at nine p.m. What happens to the peak?'],
    ['The chiller switches on while the school is still drawing power.'],
    ['It hits 286 kW that night. We just made the peak worse.', 'It hits two hundred eighty-six kilowatts that night. We just made the peak worse.'],
  ]],
  ['plan', 'THE OPTIMIZER', [
    ['Now give Meltline exactly the same tank.'],
    ['A separate optimizer works out when to freeze and melt, within the limits of the tank and chiller.'],
    ['Follow the schedule through the morning as the tank fills, then into the afternoon as it releases cold.'],
    ['The daily peak drops to 215 kW, about 24% below the original school.', 'The daily peak drops to two hundred fifteen kilowatts, about twenty-four percent below the original school.'],
  ]],
  ['goals', 'A DIFFERENT GOAL', [
    ['What if we only care about the busiest evening hours?'],
    ['A different schedule cuts the 4 to 9 PM peak by 44%.', 'A different schedule cuts the four to nine p.m. peak by forty-four percent.'],
    ['The tradeoff is clear. The daily peak goes back up.'],
  ]],
  ['physics', 'FORECAST ERROR', [
    ['Back on the daily plan, let’s make the weather forecast wrong.'],
    ['If the day runs 2 °C hotter, that original plan still cuts the peak.', 'If the day runs two degrees Celsius hotter, that original plan still cuts the peak.'],
    ['This heat exceeds the training range, so treat these results as estimates.'],
  ]],
  ['city', 'ACROSS THE DISTRICT', [
    ['Now zoom out to downtown Sacramento. Each building type has its own cooling model.'],
    ['Scrub the timeline to see buildings freeze in blue and melt in green.'],
    ['The busiest hour can move. Compare both peaks before choosing a schedule.'],
    ['Some building details are estimates. Change the assumptions to see how much they matter.'],
  ]],
  ['evidence', 'WHERE IT MISSES', [
    ['On 41 unseen school days, a simpler model sometimes won. Look at July 13.', 'On forty-one unseen school days, a simpler model sometimes won. Look at July thirteenth.'],
    ['In Florida we used real cooling demand and archived forecasts. The tank and electricity use are simulated.'],
    ['The median cut was 7.4%. Knowing July 26’s load and weather would have cut another 62 kW.', 'The median cut was seven point four percent. Knowing the load and weather for July twenty-sixth would have cut another sixty-two kilowatts.'],
    ['On July 14, even the timer beat the forecast plan.', 'On July fourteenth, even the timer beat the forecast plan.'],
  ]],
  ['end', 'THE NEXT TEST', [
    ['Next, test a real tank and meter the chiller.'],
    ['Try Meltline in your browser and see if you can beat the timer.'],
  ]],
]
