import { assertSupportedDay } from './engine'
import { isKind, planKind, scanDistrict, STOREY_M, type Building, type Kind, type KindPlan, type Scan, type Weather } from './district'

export type DistrictOptions = { assumedType: Kind; floorFactor: number; budgetKwh: number | null }
export const DEFAULT_OPTIONS: DistrictOptions = { assumedType: 'office', floorFactor: 1, budgetKwh: null }
export type DistrictInput = { buildings: Building[]; weather: Weather; options: DistrictOptions }
export type DistrictResult = Scan & { defaultPeak: number }
export type DistrictRequest = DistrictInput & { id: number }
export type DistrictReply = { id: number; scan: DistrictResult } | { id: number; error: string }

// Vary one assumption at a time. Retain every explicit building use and
// number of levels, and never feed a previous estimate back into a new run.
export function estimate(buildings: Building[], options: DistrictOptions) {
  return buildings.map(b => {
    const use = b.guessed ? options.assumedType : b.use
    if (!b.levelsGuessed || options.floorFactor === 1) return { ...b, use }
    const levels = Math.max(1, Math.round(b.levels * options.floorFactor))
    return { ...b, use, levels, heightM: levels * STOREY_M, floorM2: b.footM2 * levels }
  })
}

export function createPlanner() {
  // Keep at most eight distinct weather inputs. A type's plan depends on
  // the weather, not which district supplied the buildings or the budget.
  const cache = new Map<string, Partial<Record<Kind, KindPlan>>>()
  return ({ buildings, weather, options }: DistrictInput): DistrictResult => {
    assertSupportedDay(weather)
    const key = JSON.stringify([weather.rows, weather.tempC, weather.clock, weather.modelClock, weather.weekend, weather.modelWeekend])
    const cached = cache.get(key) ?? {}
    const scenario = estimate(buildings, options)
    const plansFor = (list: Building[]) => {
      const plans: Partial<Record<Kind, KindPlan>> = {}
      for (const b of list) {
        if (isKind(b.use)) plans[b.use] = cached[b.use] ??= planKind(b.use, weather)
      }
      return plans
    }
    const result = scanDistrict(scenario, plansFor(scenario), weather, options.budgetKwh)
    const defaultPeak = options.assumedType === 'office' && options.floorFactor === 1
      ? result.uncappedPeak : scanDistrict(buildings, plansFor(buildings), weather).planPeak
    cache.set(key, cached)
    if (cache.size > 8) cache.delete(cache.keys().next().value!)
    return { ...result, defaultPeak }
  }
}

export function planError(error: unknown) {
  return error instanceof RangeError ? error.message : 'District planning failed. Retry or select another place.'
}
