import path from 'path'
import { eachCsvRow, getOrCreate, settleReads } from '../csv.ts'
import type { StatisticalAreaRepository } from './StatisticalAreaRepository.ts'
import type { AgeGroup, Boundary, CommuterFlow, LatLng, PopulationCell, StatisticalArea } from '../../models/StatisticalArea.ts'

const STATS_NZ_FOLDER = 'Stats NZ'
const BOUNDARIES_FILE = 'SA2 boundaries.csv'
const CENTRES_FILE = 'SA2 centres.csv'
const GEOGRAPHIC_AREAS_FILE = 'Geographic areas.csv'
const ESTIMATES_FILE = 'SA2 population estimates.csv'
const TRAVEL_TO_WORK_FILE = 'Travel to work.csv'
const SA1_GEOGRAPHIES_FILE = 'SA1 higher geographies.csv'
const SA1_CENTRES_FILE = 'SA1 centres.csv'
const SA1_POPULATION_FILE = 'SA1 population.csv'

// Stats NZ's urban-rural indicator codes for major, large, medium and small urban areas
const URBAN_INDICATOR = /^1\d$/
const TOTAL_AGE = '999999'

interface Shape {
    polygons: Float64Array[][]
    bbox: [number, number, number, number]
}

// Data Explorer writes each dimension as "code: label"
const codeOf = (value: string) => value.split(': ')[0]
const labelOf = (value: string) => value.slice(value.indexOf(': ') + 2)

const parseWkt = (wkt: string): Shape => {
    const body = wkt.slice(wkt.indexOf('('), wkt.lastIndexOf(')') + 1)
    const bbox: Shape['bbox'] = [Infinity, Infinity, -Infinity, -Infinity]
    const polygons = (wkt.startsWith('MULTIPOLYGON') ? body.slice(1, -1) : body)
        .split(/\)\s*\)\s*,\s*\(\s*\(/)
        .map(polygon => polygon.replace(/^[\s(]+|[\s)]+$/g, '').split(/\)\s*,\s*\(/).map(text => {
            const positions = text.split(',')
            const ring = new Float64Array(positions.length * 2)
            positions.forEach((position, i) => {
                const [lng, lat] = position.trim().split(/\s+/).map(Number)
                ring[i * 2] = lng
                ring[i * 2 + 1] = lat
                bbox[0] = Math.min(bbox[0], lng)
                bbox[1] = Math.min(bbox[1], lat)
                bbox[2] = Math.max(bbox[2], lng)
                bbox[3] = Math.max(bbox[3], lat)
            })
            return ring
        }))
    return { polygons, bbox }
}

const contains = ({ polygons, bbox }: Shape, { lat, lng }: LatLng) => {
    if (lng < bbox[0] || lat < bbox[1] || lng > bbox[2] || lat > bbox[3]) {
        return false
    }
    return polygons.some(rings => {
        let inside = false
        for (const ring of rings) {
            for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
                const yi = ring[i + 1]
                const yj = ring[j + 1]
                if ((yi > lat) !== (yj > lat) && lng < (ring[j] - ring[i]) * (lat - yi) / (yj - yi) + ring[i]) {
                    inside = !inside
                }
            }
        }
        return inside
    })
}

/**
 * Stream a Stats NZ CSV, finding each column by a pattern so the year in its headers can change between releases, and taking the last, latest-year column when several match.
 * @returns Rejects naming the file when it cannot be read or lacks a column
 */
const readColumns = async <K extends string>(filePath: string, patterns: Record<K, RegExp>, onRow: (column: (key: K) => string) => void) => {
    let headers: Map<K, string> | undefined
    const missing: string[] = []
    await eachCsvRow(filePath, row => {
        if (!headers) {
            headers = new Map()
            for (const key in patterns) {
                const header = Object.keys(row).findLast(name => patterns[key].test(name))
                if (header === undefined) {
                    missing.push(patterns[key].source)
                } else {
                    headers.set(key, header)
                }
            }
        }
        const found = headers
        if (!missing.length) {
            onRow(key => row[found.get(key) ?? ''])
        }
    })
    if (missing.length) {
        throw new Error(`${filePath} has no column matching ${missing.join(', ')}`)
    }
}

/**
 * StatisticalAreaRepository backed by Stats NZ's SA2 boundaries and centres, geographic areas table, travel to work and population estimates, with SA1 centres and census populations as its cells.
 */
export class StatsNzCsvStatisticalAreaRepository implements StatisticalAreaRepository {
    readonly country = 'New Zealand'
    private readonly areasById: Map<string, StatisticalArea>
    private readonly shapes: Map<string, Shape>
    private readonly populationByArea: Map<string, Map<number, number>>
    private readonly ageGroupsByArea: Map<string, Map<number, AgeGroup[]>>
    private readonly flows: CommuterFlow[]
    private readonly cellsByArea: Map<string, PopulationCell[]>

    constructor(areasById: Map<string, StatisticalArea>, shapes: Map<string, Shape>, populationByArea: Map<string, Map<number, number>>, ageGroupsByArea: Map<string, Map<number, AgeGroup[]>>, flows: CommuterFlow[], cellsByArea: Map<string, PopulationCell[]>) {
        this.areasById = areasById
        this.shapes = shapes
        this.populationByArea = populationByArea
        this.ageGroupsByArea = ageGroupsByArea
        this.flows = flows
        this.cellsByArea = cellsByArea
    }

    /**
     * Read the Stats NZ files once from their folder in the data folder.
     * @returns Rejects naming every file that cannot be read
     */
    static async load(dataFolder: string): Promise<StatsNzCsvStatisticalAreaRepository> {
        const file = (name: string) => path.join(dataFolder, STATS_NZ_FOLDER, name)
        const shapes = new Map<string, Shape>()
        const centres = new Map<string, { name: string, centre: LatLng }>()
        const towns = new Map<string, Set<string>>()
        const flows: CommuterFlow[] = []
        const populationByArea = new Map<string, Map<number, number>>()
        const ageGroupsByCode = new Map<string, Map<number, Map<string, AgeGroup>>>()
        const areaOfSa1 = new Map<string, string>()
        const sa1Centres = new Map<string, LatLng>()
        const sa1Estimates = new Map<string, PopulationCell['estimates']>()

        await settleReads([
            readColumns(file(BOUNDARIES_FILE), { id: /^SA2\d{4}_V1_00$/, shape: /^shape$/i }, column => {
                shapes.set(column('id'), parseWkt(column('shape')))
            }),
            readColumns(file(CENTRES_FILE), { id: /^SA2\d{4}_V1_00$/, name: /^SA2\d{4}_V1_00_NAME$/, lat: /^LATITUDE$/, lng: /^LONGITUDE$/ }, column => {
                centres.set(column('id'), { name: column('name'), centre: { lat: Number(column('lat')), lng: Number(column('lng')) } })
            }),
            readColumns(file(GEOGRAPHIC_AREAS_FILE), { area: /^SA2\d{4}_code$/, town: /^UR\d{4}_name$/, indicator: /^IUR\d{4}_code$/ }, column => {
                if (URBAN_INDICATOR.test(column('indicator'))) {
                    getOrCreate(towns, column('area'), () => new Set()).add(column('town'))
                }
            }),
            readColumns(file(TRAVEL_TO_WORK_FILE), {
                from: /^SA2\d{4}_V1_00_usual_residence_address$/,
                to: /^SA2\d{4}_V1_00_workplace_address$/,
                total: /^_?\d{4}_Total_stated$/,
                atHome: /^_?\d{4}_Work_at_home$/
            }, column => {
                // Suppressed counts are written as negative numbers
                const [total, atHome] = [Number(column('total')), Number(column('atHome'))].map(count => count > 0 ? count : 0)
                if (total - atHome > 0) {
                    flows.push({ from: column('from'), to: column('to'), people: total - atHome })
                }
            }),
            readColumns(file(ESTIMATES_FILE), { year: /^YEAR_/, age: /^AGE_/, area: /^AREA_/, value: /^OBS_VALUE$/ }, column => {
                const value = Number(column('value'))
                if (column('value') === '' || Number.isNaN(value)) {
                    return
                }
                const [area, year, age] = [codeOf(column('area')), parseInt(codeOf(column('year')), 10), codeOf(column('age'))]
                if (age === TOTAL_AGE) {
                    getOrCreate(populationByArea, area, () => new Map()).set(year, value)
                } else {
                    getOrCreate(getOrCreate(ageGroupsByCode, area, () => new Map()), year, () => new Map()).set(age, { label: labelOf(column('age')), value })
                }
            }),
            readColumns(file(SA1_GEOGRAPHIES_FILE), { sa1: /^SA1\d{4}_V1_00$/, area: /^SA2\d{4}_V1_00$/ }, column => {
                areaOfSa1.set(column('sa1'), column('area'))
            }),
            readColumns(file(SA1_CENTRES_FILE), { sa1: /^SA1\d{4}_V1_00$/, lat: /^LATITUDE$/, lng: /^LONGITUDE$/ }, column => {
                sa1Centres.set(column('sa1'), { lat: Number(column('lat')), lng: Number(column('lng')) })
            }),
            // Stats NZ's SA1 totals by topic name the 2013, 2018 and 2023 census usually resident population counts VAR_1_1 to VAR_1_3
            readColumns(file(SA1_POPULATION_FILE), { sa1: /^SA1\d{4}_V1_00$/, census2013: /^VAR_1_1$/, census2018: /^VAR_1_2$/, census2023: /^VAR_1_3$/ }, column => {
                const counts: [number, string][] = [[2013, column('census2013')], [2018, column('census2018')], [2023, column('census2023')]]
                // Suppressed counts are written as negative numbers
                sa1Estimates.set(column('sa1'), counts.map(([year, count]) => ({ year, value: Math.max(Number(count) || 0, 0) })))
            })
        ])

        // Each SA1 lies wholly in one SA2, so its centre and census counts place the SA2's people
        const cellsByArea = new Map<string, PopulationCell[]>()
        for (const [sa1, centre] of sa1Centres) {
            const area = areaOfSa1.get(sa1)
            const estimates = sa1Estimates.get(sa1)
            if (area !== undefined && estimates !== undefined) {
                getOrCreate(cellsByArea, area, () => []).push({ centre, estimates })
            }
        }

        const areasById = new Map([...centres].map(([id, { name, centre }]) => [id, {
            id,
            name,
            centre,
            towns: [...towns.get(id) ?? []].toSorted()
        }]))
        const ageGroupsByArea = new Map([...ageGroupsByCode].map(([area, byYear]) => [area, new Map([...byYear].map(([year, byCode]) => [
            year,
            [...byCode].toSorted(([a], [b]) => Number(a) - Number(b)).map(([, group]) => group)
        ]))]))
        return new StatsNzCsvStatisticalAreaRepository(areasById, shapes, populationByArea, ageGroupsByArea, flows, cellsByArea)
    }

    cells(areaId: string) {
        return this.cellsByArea.get(areaId) ?? []
    }

    commuterFlows() {
        return this.flows
    }

    years() {
        return [...new Set([...this.populationByArea.values()].flatMap(byYear => [...byYear.keys()]))].toSorted((a, b) => a - b)
    }

    areas() {
        return [...this.areasById.values()]
    }

    areaAt(point: LatLng) {
        const id = [...this.shapes].find(([, shape]) => contains(shape, point))?.[0]
        return id === undefined ? null : this.areasById.get(id) ?? null
    }

    population(areaId: string, year: number) {
        return this.populationByArea.get(areaId)?.get(year) ?? null
    }

    ageGroups(areaId: string, year: number) {
        return this.ageGroupsByArea.get(areaId)?.get(year) ?? []
    }

    boundary(areaId: string): Boundary | null {
        const shape = this.shapes.get(areaId)
        return shape ? shape.polygons.map(rings => rings.map(ring => Array.from({ length: ring.length / 2 }, (_, i) => [ring[i * 2], ring[i * 2 + 1]]))) : null
    }
}
