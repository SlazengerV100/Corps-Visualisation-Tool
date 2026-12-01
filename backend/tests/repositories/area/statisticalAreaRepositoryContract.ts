import { beforeAll, describe, expect, test } from 'vitest'
import { byId } from '../scenario.ts'
import type { StatisticalAreaRepository } from '../../../src/repositories/area/StatisticalAreaRepository.ts'

export function describeStatisticalAreaRepositoryContract(loadRepository: () => Promise<StatisticalAreaRepository>) {
    describe('StatisticalAreaRepository contract', () => {
        let repository: StatisticalAreaRepository

        beforeAll(async () => {
            repository = await loadRepository()
        })

        describe('years', () => {
            test('should list the years with a population figure', () => {
                expect(repository.years()).toEqual([2023, 2024])
            })
        })

        describe('areas', () => {
            test('should list every area with its centre and the urban areas it lies in', () => {
                expect(repository.areas().toSorted(byId)).toEqual([
                    { id: '100100', name: 'Alpha Central', centre: { lat: -35.1, lng: 173.18 }, towns: ['Kaitaia'] },
                    { id: '100200', name: 'Alpha East', centre: { lat: -35.1, lng: 173.3 }, towns: [] }
                ])
            })
        })

        describe('areaAt', () => {
            test('should return the area containing a point', () => {
                expect(repository.areaAt({ lat: -35.1, lng: 173.2 })?.id).toBe('100100')
                expect(repository.areaAt({ lat: -35.1, lng: 173.3 })?.id).toBe('100200')
            })

            test('should return null for a point outside every area', () => {
                expect(repository.areaAt({ lat: -41.29, lng: 174.78 })).toBeNull()
            })
        })

        describe('population', () => {
            test('should return the population for a year with a figure', () => {
                expect(repository.population('100100', 2024)).toBe(1200)
            })

            test('should return null for a year or area without a figure', () => {
                expect(repository.population('100200', 2025)).toBeNull()
                expect(repository.population('999999', 2024)).toBeNull()
            })
        })

        describe('ageGroups', () => {
            test('should return the age groups youngest first', () => {
                expect(repository.ageGroups('100100', 2024)).toEqual([
                    { label: '0-14 years', value: 250 },
                    { label: '15-39 years', value: 350 },
                    { label: '40-64 years', value: 400 },
                    { label: '65 years and over', value: 200 }
                ])
            })

            test('should return no groups for a year or area without them', () => {
                expect(repository.ageGroups('100100', 2023)).toEqual([])
                expect(repository.ageGroups('999999', 2024)).toEqual([])
            })
        })

        describe('boundary', () => {
            test('should return the polygons as longitude and latitude pairs', () => {
                expect(repository.boundary('100200')).toEqual([[[[173.25, -35.15], [173.35, -35.15], [173.35, -35.05], [173.25, -35.05], [173.25, -35.15]]]])
            })

            test('should return null for an unknown area', () => {
                expect(repository.boundary('999999')).toBeNull()
            })
        })

        describe('cells', () => {
            test('should return the population cells inside an area, leaving out those without a centre and counting suppressed figures as none', () => {
                expect(repository.cells('100200')).toEqual([{
                    centre: { lat: -35.1, lng: 173.3 },
                    estimates: [{ year: 2013, value: 2 }, { year: 2018, value: 0 }, { year: 2023, value: 3 }]
                }])
            })

            test('should return no cells for an area without any', () => {
                expect(repository.cells('999999')).toEqual([])
            })
        })

        describe('commuterFlows', () => {
            test('should count the latest census commuters, leaving out those working at home and suppressed counts', () => {
                expect(repository.commuterFlows()).toEqual([
                    { from: '100200', to: '100100', people: 30 },
                    { from: '100100', to: '100100', people: 20 }
                ])
            })
        })
    })
}
