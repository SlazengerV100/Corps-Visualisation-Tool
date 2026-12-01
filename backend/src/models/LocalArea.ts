import type { FinancialYear } from './FinancialYear.ts'
import type { AgeGroup, Boundary } from './StatisticalArea.ts'

export interface LocalAreaPart {
    name: string
    population: number
    reach: number
    share: number
}

export interface LocalArea {
    year: FinancialYear
    population: number
    community: number
    worship: number | null
    engagement: number | null
    areas: LocalAreaPart[]
    ageGroups: AgeGroup[]
    trend: { year: FinancialYear, community: number }[]
}

export interface LocalAreaBoundary {
    year: FinancialYear
    areas: (LocalAreaPart & { boundary: Boundary })[]
}

export interface CoverageArea {
    name: string
    lat: number
    lng: number
    population: number
    reach: number
    share: number
    // null when the nearest corps is further than at least half of commuters travel
    corps: string | null
}

export interface TownCoverage {
    name: string
    population: number
    reached: number
    corps: number
}

export interface Coverage {
    year: FinancialYear
    areas: CoverageArea[]
    towns: TownCoverage[]
}
