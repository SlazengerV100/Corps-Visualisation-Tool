import type { StatisticalAreaRepository } from '../../src/repositories/area/StatisticalAreaRepository.ts'
import type { CommuterFlow, LatLng, PopulationCell, StatisticalArea } from '../../src/models/StatisticalArea.ts'

export interface FakeArea extends StatisticalArea {
    contains: LatLng[]
    population: Record<number, number>
    cells: PopulationCell[]
}

export class FakeStatisticalAreaRepository implements StatisticalAreaRepository {
    readonly country = 'New Zealand'
    private readonly fakeAreas: FakeArea[]
    private readonly flows: CommuterFlow[]

    constructor({ areas, flows = [] }: { areas: FakeArea[], flows?: CommuterFlow[] }) {
        this.fakeAreas = areas
        this.flows = flows
    }

    years() {
        return [...new Set(this.fakeAreas.flatMap(area => Object.keys(area.population).map(Number)))].toSorted((a, b) => a - b)
    }

    areas() {
        return this.fakeAreas
    }

    areaAt(point: LatLng) {
        return this.fakeAreas.find(area => area.contains.some(p => p.lat === point.lat && p.lng === point.lng)) ?? null
    }

    population(areaId: string, year: number) {
        return this.fakeAreas.find(area => area.id === areaId)?.population[year] ?? null
    }

    ageGroups() {
        return []
    }

    boundary() {
        return null
    }

    cells(areaId: string) {
        return this.fakeAreas.find(area => area.id === areaId)?.cells ?? []
    }

    commuterFlows() {
        return this.flows
    }
}
