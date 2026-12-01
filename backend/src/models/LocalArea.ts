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
