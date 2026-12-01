import type { AgeGroup, Boundary, CommuterFlow, LatLng, PopulationCell, StatisticalArea } from '../../models/StatisticalArea.ts'

export interface StatisticalAreaRepository {
    readonly country: string
    years(): number[]
    areas(): StatisticalArea[]
    areaAt(point: LatLng): StatisticalArea | null
    population(areaId: string, year: number): number | null
    ageGroups(areaId: string, year: number): AgeGroup[]
    boundary(areaId: string): Boundary | null
    cells(areaId: string): PopulationCell[]
    commuterFlows(): CommuterFlow[]
}
