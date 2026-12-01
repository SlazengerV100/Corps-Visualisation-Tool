import type { Population } from './Population.ts'

export interface LatLng {
    lat: number
    lng: number
}

export interface StatisticalArea {
    id: string
    name: string
    centre: LatLng
    towns: string[]
}

export interface PopulationCell {
    centre: LatLng
    estimates: Population[]
}

export interface CommuterFlow {
    from: string
    to: string
    people: number
}

export interface AgeGroup {
    label: string
    value: number
}

export type Boundary = number[][][][]
