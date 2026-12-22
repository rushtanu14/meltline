// Each site offers one indivisible, independently sized tank. Delta is its
// change in whole-building kW at each hour, including the cost of charging.
export type Candidate = { id: number; capacity: number; floor: number; delta: number[] }
type Choice = { selected: number[]; capacity: number; peak: number }
export type Allocation = Choice & { limit: number; largestPeak: number; largestCapacity: number; method: 'exact' | 'greedy' }
const EPS = 1e-7
const add = (load: number[], site: Candidate) => load.map((v, h) => v + site.delta[h])
const wins = (a: Choice, b: Choice) => a.peak < b.peak - EPS || (Math.abs(a.peak - b.peak) <= EPS && a.capacity < b.capacity)

function largestFirst(base: number[], sites: Candidate[], limit: number): Choice {
  let capacity = 0, load = base
  const selected: number[] = []
  for (const site of [...sites].sort((a, b) => b.floor - a.floor || a.id - b.id)) {
    if (capacity + site.capacity > limit) continue
    selected.push(site.id)
    capacity += site.capacity
    load = add(load, site)
  }
  return { selected, capacity, peak: Math.max(...load) }
}

// Exact for tiny districts. Every subset is feasible only if its tanks fit.
function exact(base: number[], sites: Candidate[], limit: number): Choice {
  let best: Choice = { selected: [], capacity: 0, peak: Math.max(...base) }
  function explore(start: number, load: number[], selected: number[], capacity: number) {
    const option = { selected, capacity, peak: Math.max(...load) }
    if (wins(option, best)) best = option
    for (let i = start; i < sites.length; i++) {
      const site = sites[i], cost = capacity + site.capacity
      if (cost <= limit) explore(i + 1, add(load, site), [...selected, site.id], cost)
    }
  }
  explore(0, base, [], 0)
  return best
}

// For larger districts re-evaluate the actual peak after every placement.
// A static ranking would miss new peaks that appear as more tanks charge.
function greedy(base: number[], sites: Candidate[], limit: number): Choice {
  let load = base, peak = Math.max(...base), capacity = 0
  const selected = new Set<number>()
  while (true) {
    let pick: Candidate | undefined, ratio = 0
    for (const site of sites) {
      if (selected.has(site.id) || capacity + site.capacity > limit) continue
      let next = -Infinity
      for (let h = 0; h < load.length; h++) next = Math.max(next, load[h] + site.delta[h])
      const gain = (peak - next) / site.capacity
      if (gain > ratio + EPS) { pick = site; ratio = gain }
    }
    if (!pick) break
    selected.add(pick.id)
    capacity += pick.capacity
    load = add(load, pick)
    peak = Math.max(...load)
  }
  return { selected: [...selected], capacity, peak }
}

export function allocate(base: number[], candidates: Candidate[], limit: number): Allocation {
  if (!Number.isFinite(limit) || limit < 0) throw new RangeError('Storage limit must be zero or greater.')
  const sites = candidates.filter(c => c.capacity > 0 && c.capacity <= limit)
  const largest = largestFirst(base, sites, limit)
  const method = sites.length <= 12 ? 'exact' : 'greedy'
  const trial = method === 'exact' ? exact(base, sites, limit) : greedy(base, sites, limit)
  const choice = wins(largest, trial) ? largest : trial
  return { ...choice, limit, largestPeak: largest.peak, largestCapacity: largest.capacity, method }
}
