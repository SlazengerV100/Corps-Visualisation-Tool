import { describe, expect, test } from 'vitest'
import { CorpsInsights } from '../../src/services/CorpsInsights.ts'
import { InvalidQueryError } from '../../src/services/InvalidQueryError.ts'
import { NotFoundError } from '../../src/services/NotFoundError.ts'
import { calculateGrowth, calculateSustainability } from '../../src/utils/calculations.ts'
import { FakeMissionRepository } from '../fakes/FakeMissionRepository.ts'
import { FakeFinanceRepository } from '../fakes/FakeFinanceRepository.ts'
import { FakeCorpsDirectoryRepository } from '../fakes/FakeCorpsDirectoryRepository.ts'
import { FakeStatisticalAreaRepository } from '../fakes/FakeStatisticalAreaRepository.ts'
import type { MissionIndicators } from '../../src/models/MissionIndicator.ts'

const alpha = { id: '100001', name: 'Alpha Corps' }
const beta = { id: '100002', name: 'Beta Corps' }
const gamma = { id: '100003', name: 'Gamma Corps' }
const delta = { id: '100004', name: 'Delta Corps' }
const epsilon = { id: '100005', name: 'Epsilon Corps' }

const indicators = (congregationalWorship: number | null, firstTimeDecisions: number | null, kidsChurch: number | null, youthDiscipleship: number | null): MissionIndicators =>
    ({ congregationalWorship, firstTimeDecisions, kidsChurch, youthDiscipleship })

const alphaListing = {
    ...alpha,
    area: 'Area Officer - North',
    address: '1 Main Street',
    closingDate: null,
    city: 'Kaitaia',
    country: 'New Zealand',
    lat: -35.1,
    lng: 173.2,
    population: [{ year: 2024, value: 1200 }]
}

const cell = (lng: number, value: number) => ({ centre: { lat: -41, lng }, estimates: [{ year: 2024, value }] })

const insights = new CorpsInsights(
    new FakeMissionRepository({
        corps: [alpha, beta, gamma, delta, epsilon],
        yearly: {
            [alpha.id]: { 2023: indicators(100, 3, 10, 5), 2024: indicators(110, null, null, 6) },
            [beta.id]: { 2024: indicators(0, 4, null, null) },
            [gamma.id]: { 2022: indicators(40, 1, null, null) },
            [delta.id]: { 2023: indicators(0, 0, null, null), 2024: indicators(20, 0, null, null) },
            [epsilon.id]: { 2022: indicators(50, 0, null, null), 2023: indicators(60, 0, null, null) }
        },
        monthly: {
            [alpha.id]: {
                2023: { congregationalWorship: [{ year: 2022, month: 7, metric: 90 }, { year: 2023, month: 6, metric: 110 }] },
                2024: { congregationalWorship: [{ year: 2023, month: 7, metric: 100 }, { year: 2024, month: 6, metric: 120 }] }
            }
        }
    }),
    new FakeFinanceRepository({
        corps: [alpha, beta, delta, epsilon],
        tithing: {
            [alpha.id]: { 2023: 50000, 2024: 60000 },
            [beta.id]: { 2024: 1000 },
            [delta.id]: { 2024: 500 },
            [epsilon.id]: { 2023: 700 }
        },
        monthlyTithing: {
            [alpha.id]: { 2024: [{ year: 2023, month: 7, metric: 30000 }, { year: 2024, month: 6, metric: 30000 }] }
        },
        surplusDeficit: { [alpha.id]: { 2024: 0 } }
    }),
    new FakeCorpsDirectoryRepository({
        corps: [alphaListing, { ...alphaListing, ...beta, country: 'Fiji', lat: null, lng: null, population: [] }]
    }),
    []
)

describe('CorpsInsights', () => {
    describe('catalogue', () => {
        test('should list every metric with its granularities, the years it has data and whether it is projected', () => {
            const metrics = insights.catalogue().metrics
            expect(metrics.map(m => m.name)).toEqual([
                'congregationalWorship', 'firstTimeDecisions', 'kidsChurch', 'youthDiscipleship', 'tithing', 'surplusDeficit'
            ])
            expect(metrics[0]).toEqual({
                name: 'congregationalWorship',
                label: 'Congregational Worship',
                unit: 'people',
                granularities: ['year', 'month'],
                years: [2023, 2024],
                projected: true
            })
            expect(metrics[1]).toMatchObject({ granularities: ['year'], years: [2022, 2023, 2024], projected: false })
            expect(metrics[5]).toMatchObject({ unit: 'dollars', granularities: ['year'], years: [2024] })
        })

        test('should list the years with snapshots and the years with scores', () => {
            expect(insights.catalogue().snapshots).toEqual({ years: [2022, 2023, 2024], scoredYears: [2024] })
        })

        test('should list each directory region once, in order, with the Pacific countries as one', () => {
            expect(insights.catalogue().regions).toEqual(['New Zealand', 'Pacific'])
        })

        test('should list the projection window lengths and the default', () => {
            expect(insights.catalogue().projection).toEqual({ windows: [5], defaultWindow: 5 })
        })
    })

    describe('projection', () => {
        test('should reject a window length not offered', () => {
            expect(() => insights.projection(alpha.id, 2)).toThrow(InvalidQueryError)
        })

        test('should report a corps without worship in every year of its latest window as not found', () => {
            expect(() => insights.projection(alpha.id)).toThrow(NotFoundError)
            expect(() => insights.projection('999999')).toThrow(NotFoundError)
        })
    })

    describe('corps', () => {
        test('should list only corps with coordinates', () => {
            expect(insights.corps()).toEqual([{ ...alphaListing, region: 'New Zealand' }])
        })
    })

    describe('series', () => {
        test('should average the monthly values into each financial year', () => {
            expect(insights.series(alpha.id, 'congregationalWorship')).toEqual([
                { year: 2023, metric: 100 },
                { year: 2024, metric: 110 }
            ])
        })

        test('should count missing first time decisions as zero only in years with worship', () => {
            expect(insights.series(alpha.id, 'firstTimeDecisions')).toEqual([
                { year: 2023, metric: 3 },
                { year: 2024, metric: 0 }
            ])
            expect(() => insights.series(beta.id, 'firstTimeDecisions')).toThrow(NotFoundError)
        })

        test('should keep a surplus/deficit of zero', () => {
            expect(insights.series(alpha.id, 'surplusDeficit')).toEqual([{ year: 2024, metric: 0 }])
        })

        test('should filter to one financial year', () => {
            expect(insights.series(alpha.id, 'congregationalWorship', { year: 2024 })).toEqual([{ year: 2024, metric: 110 }])
        })

        test('should return the months of one financial year', () => {
            expect(insights.series(alpha.id, 'tithing', { granularity: 'month', year: 2024 })).toEqual([
                { year: 2023, month: 7, metric: 30000 },
                { year: 2024, month: 6, metric: 30000 }
            ])
        })

        test('should return every month in date order without a year filter', () => {
            expect(insights.series(alpha.id, 'congregationalWorship', { granularity: 'month' })).toMatchObject([
                { year: 2022, month: 7 },
                { year: 2023, month: 6 },
                { year: 2023, month: 7 },
                { year: 2024, month: 6 }
            ])
        })

        test('should reject an unknown metric, an unsupported granularity or a year outside the data', () => {
            expect(() => insights.series(alpha.id, 'attendance')).toThrow(InvalidQueryError)
            expect(() => insights.series(alpha.id, 'surplusDeficit', { granularity: 'month' })).toThrow(InvalidQueryError)
            expect(() => insights.series(alpha.id, 'congregationalWorship', { year: 2030 })).toThrow(InvalidQueryError)
        })

        test('should report a corps without data as not found', () => {
            expect(() => insights.series('999999', 'congregationalWorship')).toThrow(NotFoundError)
        })
    })

    describe('snapshots', () => {
        test('should combine mission, finance and directory figures with scores for one year', () => {
            const worship = { currentYear: 110, prevYear: 100 }
            const tithing = { currentYear: 60000, prevYear: 50000 }
            const missionIndicators = {
                congregationalWorship: worship,
                firstTimeDecisions: { currentYear: 0, prevYear: 3 },
                kidsChurch: { currentYear: null, prevYear: 10 },
                youthDiscipleship: { currentYear: 6, prevYear: 5 }
            }
            const growth = calculateGrowth(missionIndicators)
            const sustainability = calculateSustainability({ tithing, surplusDeficit: 0 }, 110)
            expect(insights.snapshots({ year: 2024 }).find(s => s.id === alpha.id)).toEqual({
                ...alpha,
                region: 'New Zealand',
                year: 2024,
                metrics: {
                    ...missionIndicators,
                    tithing,
                    surplusDeficit: 0,
                    population: 1200
                },
                scores: {
                    growth: growth?.score,
                    sustainability: sustainability.score,
                    size: 110,
                    breakdown: { growth: growth?.breakdown, sustainability: sustainability.breakdown }
                }
            })
            expect(insights.snapshots({ year: 2024 }).find(s => s.id === beta.id)?.region).toBe('Pacific')
            expect(insights.snapshots({ year: 2024 }).find(s => s.id === delta.id)?.region).toBeNull()
        })

        test('should show tithing without a surplus/deficit figure or a previous year', () => {
            const snapshot = insights.snapshots({ year: 2024 }).find(s => s.id === beta.id)
            expect(snapshot?.metrics.tithing).toEqual({ currentYear: 1000, prevYear: null })
            expect(snapshot?.metrics.surplusDeficit).toBeNull()
        })

        test('should leave a corps unscored when the previous year has no or zero worship', () => {
            const snapshots = insights.snapshots({ year: 2024 })
            expect(snapshots.find(s => s.id === beta.id)).not.toHaveProperty('scores')
            expect(snapshots.find(s => s.id === delta.id)).not.toHaveProperty('scores')
        })

        test('should leave the first year of finance data unscored, having no previous year of tithing', () => {
            expect(insights.snapshots({ year: 2023 }).find(s => s.id === epsilon.id)).not.toHaveProperty('scores')
        })

        test('should include a corps the year after its last data, but not later', () => {
            expect(insights.snapshots({ year: 2023 }).map(s => s.id)).toContain(gamma.id)
            expect(insights.snapshots({ year: 2024 }).map(s => s.id)).not.toContain(gamma.id)
        })

        test('should return every year without a year filter, and only scored records when asked', () => {
            expect(insights.snapshots()).toHaveLength(10)
            expect(insights.snapshots({ scored: true }).map(s => `${s.id}-${s.year}`)).toEqual([`${alpha.id}-2024`])
        })

        test('should reject a year outside the snapshot years', () => {
            expect(() => insights.snapshots({ year: 2030 })).toThrow(InvalidQueryError)
        })
    })

    describe('localArea', () => {
        const west = { ...alphaListing, id: '200001', name: 'West Corps', lat: -41, lng: 174 }
        const east = { ...alphaListing, id: '200002', name: 'East Corps', lat: -41, lng: 174.2 }
        const area = (id: string, name: string, lng: number, population: number, cells: ReturnType<typeof cell>[], contains: { lat: number, lng: number }[] = []) =>
            ({ id, name, centre: { lat: -41, lng }, towns: [], contains, population: { 2024: population }, cells })
        const shared = new CorpsInsights(
            new FakeMissionRepository({
                corps: [west, east],
                yearly: { [west.id]: { 2024: indicators(50, 0, null, null) }, [east.id]: { 2024: indicators(30, 0, null, null) } }
            }),
            new FakeFinanceRepository({ corps: [] }),
            new FakeCorpsDirectoryRepository({ corps: [west, east] }),
            [new FakeStatisticalAreaRepository({
                areas: [
                    area('1', 'West Central', 174, 1000, [cell(174, 10)], [west]),
                    area('2', 'East Central', 174.2, 2000, [cell(174.2, 10)], [east]),
                    area('3', 'Between', 174.1001, 4000, [cell(174.05, 3), cell(174.15, 1)]),
                    area('4', 'Unmapped', 174.19, 500, []),
                    area('5', 'Far', 174.5, 800, [cell(174.5, 10)])
                ],
                // About 0.8 km, 8 km and 17 km, so a quarter of commuters travel no further than 0.8 km and none beyond 17 km
                flows: [{ from: '4', to: '2', people: 5 }, { from: '1', to: '3', people: 10 }, { from: '1', to: '2', people: 5 }]
            })]
        )

        test('should share an area between corps by where its people live nearest each', () => {
            expect(shared.localArea(west.id, 2024).areas).toEqual([
                { name: 'West Central', population: 1000, reach: 1, share: 1 },
                { name: 'Between', population: 3000, reach: 0.75, share: 0.75 }
            ])
            expect(shared.localArea(east.id, 2024).areas).toEqual([
                { name: 'East Central', population: 2000, reach: 1, share: 1 },
                { name: 'Between', population: 1000, reach: 0.75, share: 0.25 },
                { name: 'Unmapped', population: 500, reach: 0.75, share: 1 }
            ])
            expect(shared.coverage(2024).towns).toEqual([])
            expect(shared.coverage(2024).areas.filter(a => a.name === 'Between').map(a => [a.corps, a.population, a.share])).toEqual([
                ['West Corps', 3000, 0.75],
                ['East Corps', 1000, 0.25]
            ])
        })

        test('should leave an area unreached when its nearest corps is further than at least half of commuters travel', () => {
            expect(shared.localArea(east.id, 2024).areas.map(a => a.name)).not.toContain('Far')
            expect(shared.localArea(east.id, 2024).community).toBe(3125)
            expect(shared.coverage(2024).areas.filter(a => a.name === 'Far').map(a => [a.corps, a.population, a.reach])).toEqual([[null, 800, 0]])
        })
    })
})
