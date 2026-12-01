import { calculateGrowth, calculateSustainability } from '../utils/calculations.ts'
import { InvalidQueryError } from './InvalidQueryError.ts'
import { NotFoundError } from './NotFoundError.ts'
import { defaultWindowYears, isProjected, projectFromSimilarCorps, trendIndex, windowYearOptions } from './similarCorps.ts'
import type { MissionRepository } from '../repositories/mission/MissionRepository.ts'
import type { FinanceRepository } from '../repositories/finance/FinanceRepository.ts'
import type { CorpsDirectoryRepository } from '../repositories/directory/CorpsDirectoryRepository.ts'
import type { StatisticalAreaRepository } from '../repositories/area/StatisticalAreaRepository.ts'
import { getOrCreate } from '../repositories/csv.ts'
import type { Catalogue } from '../models/Catalogue.ts'
import type { Coverage, CoverageArea, LocalArea, LocalAreaBoundary } from '../models/LocalArea.ts'
import type { AgeGroup, LatLng, StatisticalArea } from '../models/StatisticalArea.ts'
import type { RegionalCorps } from '../models/Corps.ts'
import type { FinancialYear } from '../models/FinancialYear.ts'
import type { Granularity, MetricDefinition, MetricName, Unit } from '../models/Metric.ts'
import type { MissionIndicator } from '../models/MissionIndicator.ts'
import type { MonthlyPoint } from '../models/MonthlyPoint.ts'
import type { Projection } from '../models/Projection.ts'
import type { Snapshot, YearPair } from '../models/Snapshot.ts'
import type { YearlyPoint } from '../models/YearlyPoint.ts'

type YearlyFigure = (centreId: string, year: FinancialYear) => number | null

type MonthlySeries = (centreId: string, year: FinancialYear) => MonthlyPoint[]

interface Metric {
    definition: MetricDefinition
    yearlyByCorps: Map<string, YearlyPoint[]>
    monthly: MonthlySeries | null
}

const outOfRange = (years: FinancialYear[], year: FinancialYear | undefined) => year !== undefined && (years.length === 0 || year < years[0] || year > years[years.length - 1])

const PACIFIC_COUNTRIES = new Set(['Fiji', 'Samoa', 'Tonga'])

const regionOf = (country: string) => PACIFIC_COUNTRIES.has(country) ? 'Pacific' : country

const EARTH_RADIUS_KM = 6371

// Great-circle distance
const distanceKm = (a: LatLng, b: LatLng) => {
    const [lat1, lat2] = [a.lat, b.lat].map(lat => lat * Math.PI / 180)
    const dLat = lat2 - lat1
    const dLng = (b.lng - a.lng) * Math.PI / 180
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h))
}

/**
 * Combines the mission, finance and directory repositories into the views the API serves, computed once at construction.
 */
export class CorpsInsights {
    private readonly metrics: Map<string, Metric>
    private readonly snapshotsByYear: Map<FinancialYear, Snapshot[]>
    private readonly catalogueView: Catalogue
    private readonly mappableCorps: RegionalCorps[]
    private readonly projectionsByWindow: Map<number, Map<string, Projection>>
    private readonly localAreasByYear: Map<FinancialYear, Map<string, { repository: StatisticalAreaRepository, areas: { area: StatisticalArea, reach: number, share: number }[] }>>
    private readonly coverageByYear: Map<FinancialYear, Coverage>
    private readonly localAreaYears: FinancialYear[]
    private readonly localAreaViews: Map<string, Map<FinancialYear, LocalArea>>

    constructor(mission: MissionRepository, finance: FinanceRepository, directory: CorpsDirectoryRepository, areaRepositories: StatisticalAreaRepository[]) {
        const monthlyAverage = (indicator: MissionIndicator): YearlyFigure => (centreId, year) => {
            const points = mission.monthly(centreId, year, indicator)
            return points.length ? points.reduce((sum, p) => sum + p.metric, 0) / points.length : null
        }

        const monthlyIndicator = (indicator: MissionIndicator): MonthlySeries => (centreId, year) => mission.monthly(centreId, year, indicator)

        const sources: { name: MetricName, label: string, unit: Unit, yearly: YearlyFigure, monthly: MonthlySeries | null }[] = [
            {
                name: 'congregationalWorship',
                label: 'Congregational Worship',
                unit: 'people',
                yearly: monthlyAverage('congregationalWorship'),
                monthly: monthlyIndicator('congregationalWorship')
            },
            {
                name: 'firstTimeDecisions',
                label: 'First Time Decisions',
                unit: 'decisions',
                yearly: (centreId, year) => {
                    const indicators = mission.yearly(centreId, year)
                    return indicators && (indicators.congregationalWorship ?? 0) > 0 ? indicators.firstTimeDecisions ?? 0 : null
                },
                monthly: null
            },
            {
                name: 'kidsChurch',
                label: 'Kid\'s Church',
                unit: 'people',
                yearly: monthlyAverage('kidsChurch'),
                monthly: monthlyIndicator('kidsChurch')
            },
            {
                name: 'youthDiscipleship',
                label: 'Youth Discipleship',
                unit: 'people',
                yearly: monthlyAverage('youthDiscipleship'),
                monthly: monthlyIndicator('youthDiscipleship')
            },
            {
                name: 'tithing',
                label: 'Tithing',
                unit: 'dollars',
                yearly: (centreId, year) => finance.tithing(centreId, year),
                monthly: (centreId, year) => finance.monthlyTithing(centreId, year)
            },
            {
                name: 'surplusDeficit',
                label: 'Surplus/Deficit',
                unit: 'dollars',
                yearly: (centreId, year) => finance.surplusDeficit(centreId, year),
                monthly: null
            }
        ]

        const years = [...new Set([...mission.years(), ...finance.years()])].toSorted((a, b) => a - b)
        const centreIds = [...new Set([...mission.corps(), ...finance.corps()].map(c => c.id))]

        this.metrics = new Map(sources.map(source => {
            const yearlyByCorps = new Map<string, YearlyPoint[]>()
            const metricYears = new Set<FinancialYear>()
            for (const centreId of centreIds) {
                const points: YearlyPoint[] = []
                for (const year of years) {
                    const metric = source.yearly(centreId, year)
                    if (metric !== null) {
                        points.push({ year, metric })
                        metricYears.add(year)
                    }
                }
                if (points.length) {
                    yearlyByCorps.set(centreId, points)
                }
            }
            const granularities: Granularity[] = source.monthly ? ['year', 'month'] : ['year']
            return [source.name, {
                definition: {
                    name: source.name,
                    label: source.label,
                    unit: source.unit,
                    granularities,
                    years: [...metricYears].toSorted((a, b) => a - b),
                    projected: isProjected(source.name)
                },
                yearlyByCorps,
                monthly: source.monthly
            }]
        }))

        const financeYears = new Set(finance.years())

        const regionById = new Map(directory.all().map(c => [c.id, regionOf(c.country)]))

        const yearlyByMetric = new Map([...this.metrics.values()].map(m => [m.definition.name, m.yearlyByCorps]))
        const projectedCorps = new Map([...mission.corps(), ...finance.corps()].map(c => [c.id, { name: c.name, region: regionById.get(c.id) ?? null }]))
        const index = trendIndex(yearlyByMetric, projectedCorps)
        this.projectionsByWindow = new Map(windowYearOptions.map(window => [window, projectFromSimilarCorps(yearlyByMetric, projectedCorps, window, index)]))

        this.snapshotsByYear = new Map()
        for (const year of mission.years()) {
            const snapshots: Snapshot[] = []
            for (const { id, name } of mission.corps()) {
                const current = mission.yearly(id, year)
                const previous = mission.yearly(id, year - 1)
                if (!current && !previous) {
                    continue
                }

                const pair = (indicator: MissionIndicator, missing: number | null): YearPair => ({
                    currentYear: current?.[indicator] ?? missing,
                    prevYear: previous?.[indicator] ?? missing
                })

                const worship = pair('congregationalWorship', null)
                const currentTithing = finance.tithing(id, year)
                const tithing = currentTithing === null ? null : { currentYear: currentTithing, prevYear: finance.tithing(id, year - 1) }

                const snapshot: Snapshot = {
                    id,
                    name,
                    region: regionById.get(id) ?? null,
                    year,
                    metrics: {
                        congregationalWorship: worship,
                        firstTimeDecisions: pair('firstTimeDecisions', 0),
                        kidsChurch: pair('kidsChurch', null),
                        youthDiscipleship: pair('youthDiscipleship', null),
                        tithing,
                        surplusDeficit: finance.surplusDeficit(id, year),
                        population: directory.population(id, year)
                    }
                }

                if (tithing && financeYears.has(year - 1) && worship.currentYear !== null && worship.prevYear !== null && worship.prevYear !== 0) {
                    const growth = calculateGrowth(snapshot.metrics)
                    if (growth !== null) {
                        // No tithing figure last year scores as none given
                        const sustainability = calculateSustainability(
                            { tithing: { ...tithing, prevYear: tithing.prevYear ?? 0 }, surplusDeficit: snapshot.metrics.surplusDeficit },
                            worship.currentYear
                        )
                        snapshot.scores = {
                            growth: growth.score,
                            sustainability: sustainability.score,
                            size: worship.currentYear,
                            breakdown: { growth: growth.breakdown, sustainability: sustainability.breakdown }
                        }
                    }
                }

                snapshots.push(snapshot)
            }
            if (snapshots.length) {
                this.snapshotsByYear.set(year, snapshots)
            }
        }

        const snapshotYears = [...this.snapshotsByYear.keys()]

        this.catalogueView = {
            metrics: [...this.metrics.values()].map(m => m.definition),
            snapshots: {
                years: snapshotYears,
                scoredYears: snapshotYears.filter(y => this.snapshotsByYear.get(y)?.some(s => s.scores))
            },
            regions: [...new Set(regionById.values())].toSorted(),
            projection: { windows: windowYearOptions, defaultWindow: defaultWindowYears }
        }

        this.mappableCorps = directory.all()
            .filter(c => c.lat !== null && c.lng !== null)
            .map(c => ({ ...c, region: regionOf(c.country) }))

        // A corps opens with its first figure in any metric
        const firstYearById = new Map<string, FinancialYear>()
        for (const { yearlyByCorps } of this.metrics.values()) {
            for (const [id, points] of yearlyByCorps) {
                firstYearById.set(id, Math.min(firstYearById.get(id) ?? points[0].year, points[0].year))
            }
        }

        this.localAreasByYear = new Map()
        const coverageAreas = new Map<FinancialYear, CoverageArea[]>()
        const townsByYear = new Map<FinancialYear, Map<string, { population: number, reached: number, corps: Set<string> }>>()
        for (const repository of areaRepositories) {
            const areas = repository.areas()
            const centres = new Map(areas.map(area => [area.id, area.centre]))
            const cellsByArea = new Map(areas.map(area => [area.id, repository.cells(area.id)]))
            // How far people travel to work, between the same area centres distances are measured from
            const trips = repository.commuterFlows()
                .flatMap(flow => {
                    const [from, to] = [centres.get(flow.from), centres.get(flow.to)]
                    return from && to ? [{ distance: distanceKm(from, to), people: flow.people }] : []
                })
                .toSorted((a, b) => a.distance - b.distance)
            const tripDistances = trips.map(trip => trip.distance)
            const peopleWithin: number[] = []
            trips.reduce((sum, trip) => {
                peopleWithin.push(sum + trip.people)
                return sum + trip.people
            }, 0)
            const travellers = peopleWithin.at(-1) ?? 0
            // The share of commuters who travel further than a distance
            const reachAt = (distance: number) => {
                let [low, high] = [0, tripDistances.length]
                while (low < high) {
                    const middle = (low + high) >> 1
                    if (tripDistances[middle] <= distance) {
                        low = middle + 1
                    } else {
                        high = middle
                    }
                }
                return travellers ? (travellers - (low ? peopleWithin[low - 1] : 0)) / travellers : 0
            }

            const located = directory.all().flatMap(corps => {
                const firstYear = firstYearById.get(corps.id)
                if (corps.country !== repository.country || corps.lat === null || corps.lng === null || firstYear === undefined) {
                    return []
                }
                const point = { lat: corps.lat, lng: corps.lng }
                const area = repository.areaAt(point)
                return area ? [{ corps, point, area, firstYear }] : []
            })
            // Every cell carries the same estimate years, and each financial year uses the nearest of them
            const cellYears = [...cellsByArea.values()].find(cells => cells.length)?.[0].estimates.map(estimate => estimate.year) ?? []
            // Where an area's people live in one cell year, on a plane scaled to its latitude, or its centre when it has no cells
            const peopleOf = (area: StatisticalArea, yearIndex: number) => {
                const scale = Math.cos(area.centre.lat * Math.PI / 180)
                const cellPeople = (cellsByArea.get(area.id) ?? []).flatMap(({ centre, estimates }) => {
                    const weight = estimates[yearIndex]?.value ?? 0
                    return weight > 0 ? [{ point: centre, weight }] : []
                })
                return (cellPeople.length ? cellPeople : [{ point: area.centre, weight: 1 }]).map(person => ({ ...person, x: person.point.lng * scale, y: person.point.lat }))
            }
            // An area's split between corps depends only on its people and the corps that could be nearest them, which rarely change between years
            const boundsByArea = new Map<string, { scale: number, west: number, east: number, south: number, north: number }>()
            const claimsByCandidates = new Map<string, { candidate: (typeof located)[number], share: number, reach: number, centre: LatLng }[]>()

            const estimateYears = new Set(repository.years())
            for (const year of years.filter(y => estimateYears.has(y))) {
                // Open on 30 June, the date of that year's population estimate
                const estimateDate = new Date(year, 5, 30)
                const open = located.filter(({ corps, firstYear }) => firstYear <= year && (corps.closingDate === null || corps.closingDate > estimateDate))
                const yearIndex = cellYears.reduce((best, cellYear, i) => Math.abs(cellYear - year) < Math.abs(cellYears[best] - year) ? i : best, 0)
                const byCorps = getOrCreate(this.localAreasByYear, year, () => new Map())
                const coverage = getOrCreate(coverageAreas, year, () => [])
                const towns = getOrCreate(townsByYear, year, () => new Map())
                const townOf = (name: string) => getOrCreate(towns, name, () => ({ population: 0, reached: 0, corps: new Set<string>() }))
                for (const { corps, area } of open) {
                    area.towns.forEach(town => townOf(town).corps.add(corps.id))
                }
                for (const area of areas) {
                    const population = repository.population(area.id, year)
                    if (!population || !open.length) {
                        continue
                    }
                    const { scale, west, east, south, north } = getOrCreate(boundsByArea, `${area.id}:${yearIndex}`, () => {
                        const bounds = { scale: Math.cos(area.centre.lat * Math.PI / 180), west: Infinity, east: -Infinity, south: Infinity, north: -Infinity }
                        for (const { x, y } of peopleOf(area, yearIndex)) {
                            bounds.west = Math.min(bounds.west, x)
                            bounds.east = Math.max(bounds.east, x)
                            bounds.south = Math.min(bounds.south, y)
                            bounds.north = Math.max(bounds.north, y)
                        }
                        return bounds
                    })

                    // Only corps that could be nearest to some of those people
                    const bounded = open.map(candidate => {
                        const [x, y] = [candidate.point.lng * scale, candidate.point.lat]
                        return {
                            candidate,
                            x,
                            y,
                            closest: Math.hypot(Math.max(west - x, 0, x - east), Math.max(south - y, 0, y - north)),
                            furthest: Math.hypot(Math.max(Math.abs(x - west), Math.abs(x - east)), Math.max(Math.abs(y - south), Math.abs(y - north)))
                        }
                    })
                    const limit = bounded.reduce((min, b) => Math.min(min, b.furthest), Infinity)
                    const candidates = bounded.filter(b => b.closest <= limit)

                    const claimed = getOrCreate(claimsByCandidates, `${area.id}:${yearIndex}:${candidates.map(b => b.candidate.corps.id).join()}`, () => {
                        // Each person goes to the corps nearest where they live
                        const claims = new Map<(typeof located)[number], { weight: number, lat: number, lng: number }>()
                        for (const { point, weight, x, y } of peopleOf(area, yearIndex)) {
                            const nearest = candidates.reduce((best, b) => (b.x - x) ** 2 + (b.y - y) ** 2 < (best.x - x) ** 2 + (best.y - y) ** 2 ? b : best)
                            const claim = getOrCreate(claims, nearest.candidate, () => ({ weight: 0, lat: 0, lng: 0 }))
                            claim.weight += weight
                            claim.lat += point.lat * weight
                            claim.lng += point.lng * weight
                        }
                        const total = [...claims.values()].reduce((sum, claim) => sum + claim.weight, 0)
                        return [...claims].map(([candidate, claim]) => {
                            const share = claim.weight / total
                            const centre = share === 1 ? area.centre : { lat: claim.lat / claim.weight, lng: claim.lng / claim.weight }
                            // The corps' own area counts in full; others by the share of commuters who travel that far
                            const reach = candidate.area.id === area.id ? 1 : reachAt(distanceKm(centre, candidate.point))
                            return { candidate, share, reach, centre }
                        })
                    })
                    for (const { candidate, share, reach, centre } of claimed) {
                        const people = Math.round(population * share)
                        if (people === 0) {
                            continue
                        }
                        // Kept only while at least half of commuters travel that far
                        if (reach < 0.5) {
                            coverage.push({ name: area.name, lat: centre.lat, lng: centre.lng, population: people, reach: 0, share, corps: null })
                            continue
                        }
                        getOrCreate(byCorps, candidate.corps.id, () => ({ repository, areas: [] })).areas.push({ area, reach, share })
                        coverage.push({ name: area.name, lat: centre.lat, lng: centre.lng, population: people, reach, share, corps: candidate.corps.name })
                        for (const town of area.towns) {
                            townOf(town).reached += population * share * reach
                        }
                    }
                    for (const town of area.towns) {
                        townOf(town).population += population
                    }
                }
            }
        }
        this.localAreaYears = [...this.localAreasByYear.keys()].toSorted((a, b) => a - b)
        this.coverageByYear = new Map([...coverageAreas].map(([year, areas]) => [year, {
            year,
            areas,
            towns: [...townsByYear.get(year) ?? []]
                .map(([name, town]) => ({ name, population: town.population, reached: Math.round(town.reached), corps: town.corps.size }))
                .toSorted((a, b) => b.population - a.population)
        }]))

        // Estimates are at 30 June, the last day of the financial year named by the same year
        const worship = this.metrics.get('congregationalWorship')?.yearlyByCorps
        this.localAreaViews = new Map()
        const trendById = new Map<string, LocalArea['trend']>()
        for (const year of this.localAreaYears) {
            for (const [id, { repository, areas }] of this.localAreasByYear.get(year) ?? []) {
                const shared = areas.map(({ area, reach, share }) => ({ name: area.name, people: (repository.population(area.id, year) ?? 0) * share, reach, share }))
                const parts = shared
                    .map(({ name, people, reach, share }) => ({ name, population: Math.round(people), reach, share }))
                    .toSorted((a, b) => b.reach - a.reach || a.name.localeCompare(b.name))
                const population = Math.round(shared.reduce((sum, part) => sum + part.people, 0))
                const community = Math.round(shared.reduce((sum, part) => sum + part.people * part.reach, 0))
                const ageGroups = new Map<string, AgeGroup>()
                for (const { area, reach, share } of areas) {
                    for (const group of repository.ageGroups(area.id, year)) {
                        getOrCreate(ageGroups, group.label, () => ({ label: group.label, value: 0 })).value += group.value * reach * share
                    }
                }
                const attendance = worship?.get(id)?.find(point => point.year === year)?.metric ?? null
                const trend = getOrCreate(trendById, id, () => [])
                trend.push({ year, community })
                getOrCreate(this.localAreaViews, id, () => new Map()).set(year, {
                    year,
                    population,
                    community,
                    worship: attendance,
                    engagement: attendance !== null && community ? attendance / community : null,
                    areas: parts,
                    ageGroups: [...ageGroups.values()].map(group => ({ ...group, value: Math.round(group.value) })),
                    trend
                })
            }
        }
    }

    /**
     * Every registered metric with its granularities and years, the years with snapshots and with scores, and the directory's regions.
     */
    catalogue(): Catalogue {
        return this.catalogueView
    }

    /**
     * Corps from the directory that have coordinates, with the region their country falls in.
     */
    corps(): RegionalCorps[] {
        return this.mappableCorps
    }

    /**
     * One corps' points for a metric, by year or by month, optionally limited to one financial year.
     * @returns Throws InvalidQueryError for an invalid filter, NotFoundError when there is no data
     */
    series(centreId: string, metricName: string, { granularity = 'year', year }: { granularity?: Granularity, year?: FinancialYear } = {}): YearlyPoint[] | MonthlyPoint[] {
        const metric = this.metrics.get(metricName)
        if (!metric) {
            throw new InvalidQueryError(`Unknown metric ${metricName}`)
        }
        if (outOfRange(metric.definition.years, year)) {
            throw new InvalidQueryError(`${metricName} has no data for ${year}`)
        }

        let points: YearlyPoint[] | MonthlyPoint[]
        if (granularity === 'year') {
            points = (metric.yearlyByCorps.get(centreId) ?? []).filter(p => year === undefined || p.year === year)
        } else if (metric.monthly) {
            const monthly = metric.monthly
            points = (year === undefined ? metric.definition.years : [year]).flatMap(y => monthly(centreId, y))
        } else {
            throw new InvalidQueryError(`${metricName} has no ${granularity} data`)
        }

        if (!points.length) {
            throw new NotFoundError(`${metricName} is not available for corps ${centreId}`)
        }
        return points
    }

    /**
     * One corps' metrics projected forward from the corps whose earlier years most resemble its latest window of years.
     * @returns Throws InvalidQueryError for a window length not offered, NotFoundError when the corps lacks worship in every year of its latest window
     */
    projection(centreId: string, window = defaultWindowYears): Projection {
        const projections = this.projectionsByWindow.get(window)
        if (!projections) {
            throw new InvalidQueryError(`No projection over a ${window}-year window`)
        }
        const projection = projections.get(centreId)
        if (!projection) {
            throw new NotFoundError(`Corps ${centreId} has no worship in every year of its latest ${window}-year window`)
        }
        return projection
    }

    /**
     * Per-corps records for every year, or one year, optionally only those with growth and sustainability scores.
     * @returns Throws InvalidQueryError for a year outside the snapshot years
     */
    snapshots({ year, scored = false }: { year?: FinancialYear, scored?: boolean } = {}): Snapshot[] {
        if (outOfRange(this.catalogueView.snapshots.years, year)) {
            throw new InvalidQueryError(`No snapshots for ${year}`)
        }
        const snapshots = year === undefined ? [...this.snapshotsByYear.values()].flat() : this.snapshotsByYear.get(year) ?? []
        return scored ? snapshots.filter(s => s.scores) : snapshots
    }

    /**
     * One corps' local area in a financial year, or its latest: the areas, or shares of areas, whose people live nearest it, each with its reach, the community they add up to, its engagement, age groups and trend.
     * @returns Throws InvalidQueryError for a year without population estimates, NotFoundError when the corps has no local area that year
     */
    localArea(centreId: string, year?: FinancialYear): LocalArea {
        if (outOfRange(this.localAreaYears, year)) {
            throw new InvalidQueryError(`No local areas for ${year}`)
        }
        const byYear = this.localAreaViews.get(centreId)
        const view = year === undefined ? [...byYear?.values() ?? []].at(-1) : byYear?.get(year)
        if (!view) {
            throw new NotFoundError(`Corps ${centreId} has no local area${year === undefined ? '' : ` in ${year}`}`)
        }
        return view
    }

    /**
     * The boundary of each area in one corps' local area in a financial year, or its latest.
     * @returns Throws as localArea does
     */
    localAreaBoundary(centreId: string, year?: FinancialYear): LocalAreaBoundary {
        const view = this.localArea(centreId, year)
        const { repository, areas } = this.localAreasByYear.get(view.year)?.get(centreId) ?? { repository: null, areas: [] }
        return {
            year: view.year,
            areas: areas.map(({ area, reach, share }) => ({
                name: area.name,
                population: Math.round((repository?.population(area.id, view.year) ?? 0) * share),
                reach,
                share,
                boundary: repository?.boundary(area.id) ?? []
            }))
        }
    }

    /**
     * How strongly each area's nearest corps reaches it in a financial year, or the latest, and each town's population, people reached and open corps.
     * @returns Throws InvalidQueryError for a year without population estimates
     */
    coverage(year = this.localAreaYears.at(-1)): Coverage {
        const coverage = year === undefined ? undefined : this.coverageByYear.get(year)
        if (!coverage) {
            throw new InvalidQueryError(`No coverage for ${year}`)
        }
        return coverage
    }
}
