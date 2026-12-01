import path from 'path'
import { eachCsvRow, getOrCreate, settleReads } from '../csv.ts'
import type { StatisticalAreaRepository } from './StatisticalAreaRepository.ts'
import type { AgeGroup, Boundary, CommuterFlow, LatLng, PopulationCell, StatisticalArea } from '../../models/StatisticalArea.ts'

const STATS_NZ_FOLDER = 'Stats NZ'
const BOUNDARIES_FILE = 'SA2 boundaries.csv'
const CENTRES_FILE = 'SA2 centres.csv'
const ESTIMATES_FILE = 'SA2 population estimates.csv'
const TRAVEL_TO_WORK_FILE = 'Travel to work.csv'
const POPULATION_GRID_FILE = 'new-zealand-estimated-resident-population-grid-250-metre.csv'

// NZTM2000 projection parameters, on the GRS80 ellipsoid, as published by LINZ
const NZTM = { semiMajorAxis: 6378137, flattening: 1 / 298.257222101, centralMeridian: 173, scaleFactor: 0.9996, falseEasting: 1600000, falseNorthing: 10000000 }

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

// Inverse transverse Mercator, after Snyder's Map Projections: A Working Manual
const fromNztm = (easting: number, northing: number): LatLng => {
    const { semiMajorAxis: a, flattening: f, centralMeridian, scaleFactor: k0, falseEasting, falseNorthing } = NZTM
    const e2 = 2 * f - f * f
    const ep2 = e2 / (1 - e2)
    const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2))
    const mu = (northing - falseNorthing) / k0 / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256))
    const phi1 = mu
        + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
        + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
        + (151 * e1 ** 3 / 96) * Math.sin(6 * mu)
        + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu)
    const [sin1, cos1, tan1] = [Math.sin(phi1), Math.cos(phi1), Math.tan(phi1)]
    const c1 = ep2 * cos1 ** 2
    const t1 = tan1 ** 2
    const n1 = a / Math.sqrt(1 - e2 * sin1 ** 2)
    const r1 = a * (1 - e2) / (1 - e2 * sin1 ** 2) ** 1.5
    const d = (easting - falseEasting) / (n1 * k0)
    const lat = phi1 - (n1 * tan1 / r1) * (d ** 2 / 2
        - (5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4 / 24
        + (61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6 / 720)
    const lng = (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5 / 120) / cos1
    return { lat: lat * 180 / Math.PI, lng: centralMeridian + lng * 180 / Math.PI }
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
 * StatisticalAreaRepository backed by Stats NZ's SA2 boundaries and centres, travel to work, population estimates and population grid.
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
        const flows: CommuterFlow[] = []
        const populationByArea = new Map<string, Map<number, number>>()
        const ageGroupsByCode = new Map<string, Map<number, Map<string, AgeGroup>>>()
        const gridCells: { easting: number, northing: number, cell: PopulationCell }[] = []

        await settleReads([
            readColumns(file(BOUNDARIES_FILE), { id: /^SA2\d{4}_V1_00$/, shape: /^shape$/i }, column => {
                shapes.set(column('id'), parseWkt(column('shape')))
            }),
            readColumns(file(CENTRES_FILE), { id: /^SA2\d{4}_V1_00$/, name: /^SA2\d{4}_V1_00_NAME$/, lat: /^LATITUDE$/, lng: /^LONGITUDE$/ }, column => {
                centres.set(column('id'), { name: column('name'), centre: { lat: Number(column('lat')), lng: Number(column('lng')) } })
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
            // One column of estimates per year, so the columns are found from the headers rather than by readColumns
            (async () => {
                const gridFile = file(POPULATION_GRID_FILE)
                let yearColumns: [string, number][] | null = null
                await eachCsvRow(gridFile, row => {
                    yearColumns ??= Object.keys(row).flatMap(header => {
                        const year = /^PopEst(\d{4})$/.exec(header)?.[1]
                        return year ? [[header, parseInt(year, 10)] as [string, number]] : []
                    })
                    const [easting, northing] = [Number(row.CENTROID_X), Number(row.CENTROID_Y)]
                    gridCells.push({
                        easting,
                        northing,
                        cell: {
                            centre: fromNztm(easting, northing),
                            estimates: yearColumns.map(([header, year]) => ({ year, value: Number(row[header]) || 0 }))
                        }
                    })
                })
                if (!(yearColumns as [string, number][] | null)?.length || gridCells.some(({ easting, northing }) => Number.isNaN(easting) || Number.isNaN(northing))) {
                    throw new Error(`${gridFile} has no CENTROID_X, CENTROID_Y and PopEst year columns`)
                }
            })()
        ])

        // Walking the grid column by column, a cell usually shares an area with the one south of it or, failing that, west of it
        const shapeList = [...shapes]
        const cellsByArea = new Map<string, PopulationCell[]>()
        const matchByNorthing = new Map<number, [string, Shape]>()
        let last: [string, Shape] | undefined
        for (const { northing, cell } of gridCells.toSorted((a, b) => a.easting - b.easting || a.northing - b.northing)) {
            const west = matchByNorthing.get(northing)
            const match = [last, west].find(guess => guess && contains(guess[1], cell.centre)) ?? shapeList.find(([, shape]) => contains(shape, cell.centre))
            if (match) {
                getOrCreate(cellsByArea, match[0], () => []).push(cell)
                matchByNorthing.set(northing, match)
            }
            last = match
        }

        const areasById = new Map([...centres].map(([id, { name, centre }]) => [id, { id, name, centre }]))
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
