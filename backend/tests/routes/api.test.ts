import { beforeAll, describe, expect, test, vi } from 'vitest'
import request from 'supertest'
import { createApp, createAuthenticator, createInsights, createPhotoSource } from '../../src/app.ts'
import { GraphPhotoSource } from '../../src/photos/GraphPhotoSource.ts'
import { FakePhotoSource } from '../fakes/FakePhotoSource.ts'
import { EasyAuthAuthenticator } from '../../src/auth/EasyAuthAuthenticator.ts'
import { NoAuthenticator } from '../../src/auth/NoAuthenticator.ts'
import { FakeAuthenticator } from '../fakes/FakeAuthenticator.ts'
import { dataFolder } from '../repositories/scenario.ts'
import type { Application } from 'express'
import type { Corps } from '../../src/models/Corps.ts'
import type { CorpsInsights } from '../../src/services/CorpsInsights.ts'
import type { MonthlyPoint } from '../../src/models/MonthlyPoint.ts'
import type { Snapshot } from '../../src/models/Snapshot.ts'

describe('API', () => {
    const links = { signOut: '/sign-out', switchAccount: '/switch-account' }
    const signedIn = new FakeAuthenticator({ principal: { subject: 'user-1', name: 'Test User', email: 'test@example.com', claims: [] }, links })
    let app: Application

    beforeAll(async () => {
        app = createApp(await createInsights(dataFolder), signedIn)
    })

    describe('createAuthenticator', () => {
        test.each([
            ['easy-auth', EasyAuthAuthenticator],
            ['none', NoAuthenticator]
        ])('should choose the authenticator for %s', (provider, type) => {
            expect(createAuthenticator(provider)).toBeInstanceOf(type)
        })

        test.each([
            ['a missing provider', undefined],
            ['an unknown provider', 'basic']
        ])('should reject %s', (_, provider) => {
            expect(() => createAuthenticator(provider)).toThrow('AUTH_PROVIDER')
        })
    })

    describe('createPhotoSource', () => {
        const identity = {
            IDENTITY_ENDPOINT: 'http://localhost/identity',
            IDENTITY_HEADER: 'identity-secret',
            MANAGED_IDENTITY_CLIENT_ID: 'identity-1',
            AUTH_TENANT_ID: 'tenant-1',
            AUTH_CLIENT_ID: 'app-1'
        }

        test('should fetch photos from Graph behind Easy Auth with a managed identity and app registration', () => {
            expect(createPhotoSource('easy-auth', identity)).toBeInstanceOf(GraphPhotoSource)
        })

        test.each([
            ['without sign-in', 'none', identity],
            ['without a managed identity', 'easy-auth', { ...identity, IDENTITY_ENDPOINT: undefined }],
            ['without its client ID', 'easy-auth', { ...identity, MANAGED_IDENTITY_CLIENT_ID: undefined }],
            ['without the app registration', 'easy-auth', { ...identity, AUTH_CLIENT_ID: undefined }]
        ])('should have no photos %s', (_, provider, env) => {
            vi.spyOn(console, 'warn').mockImplementation(() => undefined)
            expect(createPhotoSource(provider, env)).toBeUndefined()
        })
    })

    describe('without a signed-in user', () => {
        let signedOutApp: Application

        beforeAll(async () => {
            signedOutApp = createApp(await createInsights(dataFolder), new FakeAuthenticator({ principal: undefined }))
        })

        test('should refuse the API with a 401', async () => {
            const res = await request(signedOutApp).get('/api/corps')
            expect(res.status).toBe(401)
            expect(res.body).toEqual({ error: expect.any(String) })
        })

        test('should still report health', async () => {
            const res = await request(signedOutApp).get('/health')
            expect(res.status).toBe(200)
        })
    })

    describe('createInsights', () => {
        test('should reject naming the source that cannot be read', async () => {
            await expect(createInsights('./missing-data')).rejects.toThrow('.csv')
        })

        test('should reject without a data folder', async () => {
            await expect(createInsights(undefined)).rejects.toThrow('DATA_FOLDER')
        })
    })

    describe('GET /health', () => {
        test('should report OK once the data has loaded', async () => {
            const res = await request(app).get('/health')
            expect(res.status).toBe(200)
            expect(res.body.status).toBe('OK')
        })
    })

    describe('GET /api/status', () => {
        const loading = new Promise<CorpsInsights>(() => undefined)

        test('should report ready once the data has loaded', async () => {
            const res = await request(app).get('/api/status')
            expect(res.status).toBe(200)
            expect(res.body).toEqual({ starting: false })
        })

        test('should report starting, with the environment label, while the data loads', async () => {
            const res = await request(createApp(loading, signedIn, undefined, undefined, 'Test')).get('/api/status')
            expect(res.status).toBe(200)
            expect(res.body).toEqual({ starting: true, environmentLabel: 'Test' })
        })

        test('should refuse data with a 503 while the data loads', async () => {
            const res = await request(createApp(loading, signedIn)).get('/api/corps')
            expect(res.status).toBe(503)
            expect(res.body).toEqual({ error: expect.any(String) })
        })

        test('should still return the signed-in user while the data loads', async () => {
            const res = await request(createApp(loading, signedIn)).get('/api/me')
            expect(res.status).toBe(200)
        })

        test('should still serve the frontend while the data loads', async () => {
            const res = await request(createApp(loading, signedIn, './test-data/frontend')).get('/')
            expect(res.status).toBe(200)
            expect(res.text).toContain('Corps Visualisation Tool')
        })
    })

    describe('GET /api/me', () => {
        test('should return the signed-in user and the links to sign out or switch account', async () => {
            const res = await request(app).get('/api/me')
            expect(res.status).toBe(200)
            expect(res.body).toEqual({ name: 'Test User', email: 'test@example.com', links })
        })

        describe('with a photo source', () => {
            const photo = { contentType: 'image/png', data: Buffer.from('photo bytes') }
            let appWithPhotos: Application

            beforeAll(async () => {
                appWithPhotos = createApp(await createInsights(dataFolder), signedIn, undefined, new FakePhotoSource({ 'user-1': photo }))
            })

            test('should link to the signed-in user\'s photo', async () => {
                const res = await request(appWithPhotos).get('/api/me')
                expect(res.body.photo).toBe('/api/me/photo')
            })

            test('should return the signed-in user\'s photo', async () => {
                const res = await request(appWithPhotos).get('/api/me/photo')
                expect(res.status).toBe(200)
                expect(res.type).toBe('image/png')
                expect(res.body).toEqual(photo.data)
            })

            test('should return a 404 for a user without a photo', async () => {
                const otherUser = new FakeAuthenticator({ principal: { subject: 'user-2', name: 'Other User', claims: [] } })
                const res = await request(createApp(await createInsights(dataFolder), otherUser, undefined, new FakePhotoSource({ 'user-1': photo }))).get('/api/me/photo')
                expect(res.status).toBe(404)
            })
        })

        test('should return a 404 for the photo without a photo source', async () => {
            const res = await request(app).get('/api/me/photo')
            expect(res.status).toBe(404)
        })

        test('should leave out the links when the authenticator has none', async () => {
            const res = await request(createApp(await createInsights(dataFolder), new NoAuthenticator())).get('/api/me')
            expect(res.status).toBe(200)
            expect(res.body).toEqual({ name: 'Local user' })
        })
    })

    describe('GET /api/catalogue', () => {
        test('should list every metric and the snapshot years', async () => {
            const res = await request(app).get('/api/catalogue')
            expect(res.status).toBe(200)
            expect(res.body.metrics).toHaveLength(6)
            expect(res.body.snapshots).toEqual({ years: [2023, 2024], scoredYears: [2024] })
            expect(res.body.regions).toEqual(['New Zealand'])
        })
    })

    describe('GET /api/corps', () => {
        test('should list corps with coordinates', async () => {
            const res = await request(app).get('/api/corps')
            expect(res.status).toBe(200)
            expect(res.body.map((c: Corps) => c.id)).toEqual(['100001'])
        })
    })

    describe('GET /api/corps/:centreId/series/:metric', () => {
        test('should return the yearly series by default', async () => {
            const res = await request(app).get('/api/corps/100001/series/congregationalWorship')
            expect(res.status).toBe(200)
            expect(res.body).toEqual([{ year: 2024, metric: 60 }])
        })

        test('should return the months of one financial year', async () => {
            const res = await request(app).get('/api/corps/100001/series/tithing?granularity=month&year=2023')
            expect(res.status).toBe(200)
            expect(res.body.map((p: MonthlyPoint) => `${p.year}-${p.month}`)).toEqual(['2022-7', '2022-8', '2023-6'])
        })

        test.each([
            ['an unknown granularity', '/api/corps/100001/series/tithing?granularity=week'],
            ['a malformed year', '/api/corps/100001/series/tithing?year=24'],
            ['a year outside the data', '/api/corps/100001/series/tithing?year=2030'],
            ['an unknown metric', '/api/corps/100001/series/attendance'],
            ['a granularity the metric lacks', '/api/corps/100001/series/surplusDeficit?granularity=month']
        ])('should reject %s with a 400', async (_, path) => {
            const res = await request(app).get(path)
            expect(res.status).toBe(400)
            expect(res.body).toEqual({ error: expect.any(String) })
        })

        test('should return a 404 for a corps without data', async () => {
            const res = await request(app).get('/api/corps/999999/series/tithing')
            expect(res.status).toBe(404)
            expect(res.body).toEqual({ error: expect.any(String) })
        })
    })

    describe('GET /api/corps/:centreId/projection', () => {
        test('should look up the chosen window, which the test data has too few years of worship for', async () => {
            const res = await request(app).get('/api/corps/100001/projection?window=5')
            expect(res.status).toBe(404)
            expect(res.body.error).toContain('5-year')
        })

        test.each([
            ['a malformed window', '/api/corps/100001/projection?window=two'],
            ['a window length not offered', '/api/corps/100001/projection?window=9']
        ])('should reject %s with a 400', async (_, path) => {
            const res = await request(app).get(path)
            expect(res.status).toBe(400)
        })

        test('should return a 404 for a corps without a window', async () => {
            const res = await request(app).get('/api/corps/999999/projection')
            expect(res.status).toBe(404)
        })
    })

    describe('GET /api/corps/:centreId/local-area', () => {
        test('should return the latest local area, counting other areas by the share of commuters who travel that far', async () => {
            const res = await request(app).get('/api/corps/100001/local-area')
            expect(res.status).toBe(200)
            expect(res.body).toMatchObject({
                year: 2024,
                population: 1520,
                community: 1392,
                worship: 60,
                areas: [
                    { name: 'Alpha Central', population: 1200, reach: 1, share: 1 },
                    { name: 'Alpha East', population: 320, reach: 0.6, share: 1 }
                ],
                trend: [{ year: 2023, community: 1180 }, { year: 2024, community: 1392 }]
            })
            expect(res.body.ageGroups.map((g: { label: string }) => g.label)).toEqual(['0-14 years', '15-39 years', '40-64 years', '65 years and over'])
        })

        test('should return the boundary of each area', async () => {
            const res = await request(app).get('/api/corps/100001/local-area/boundary?year=2023')
            expect(res.status).toBe(200)
            expect(res.body.areas.map((a: { name: string, boundary: unknown[] }) => [a.name, a.boundary.length])).toEqual([['Alpha Central', 1], ['Alpha East', 1]])
        })

        test('should reject a year without population estimates with a 400', async () => {
            const res = await request(app).get('/api/corps/100001/local-area?year=2030')
            expect(res.status).toBe(400)
        })

        test('should return a 404 for a corps without a local area', async () => {
            const res = await request(app).get('/api/corps/100002/local-area')
            expect(res.status).toBe(404)
        })
    })

    describe('GET /api/snapshots', () => {
        test('should return every year without filters', async () => {
            const res = await request(app).get('/api/snapshots')
            expect(res.status).toBe(200)
            expect(res.body.map((s: Snapshot) => `${s.id}-${s.year}`)).toEqual(['100001-2023', '100001-2024', '100002-2024'])
        })

        test('should return only scored records for one year', async () => {
            const res = await request(app).get('/api/snapshots?year=2024&scored=true')
            expect(res.status).toBe(200)
            expect(res.body).toHaveLength(1)
            expect(res.body[0]).toMatchObject({ id: '100001', year: 2024, scores: { size: 60 } })
        })

        test.each([
            ['a malformed scored flag', '/api/snapshots?scored=yes'],
            ['a year outside the data', '/api/snapshots?year=2030']
        ])('should reject %s with a 400', async (_, path) => {
            const res = await request(app).get(path)
            expect(res.status).toBe(400)
        })
    })

    describe('GET /', () => {
        let appWithFrontend: Application

        beforeAll(async () => {
            appWithFrontend = createApp(await createInsights(dataFolder), signedIn, './test-data/frontend')
        })

        test.each([
            ['the index', '/'],
            ['a client-side route', '/map']
        ])('should serve the frontend for %s', async (_, path) => {
            const res = await request(appWithFrontend).get(path)
            expect(res.status).toBe(200)
            expect(res.text).toContain('Corps Visualisation Tool')
        })

        test('should still serve the API', async () => {
            const res = await request(appWithFrontend).get('/api/corps')
            expect(res.status).toBe(200)
            expect(res.body.map((c: Corps) => c.id)).toEqual(['100001'])
        })

        test('should not serve the frontend without a static folder', async () => {
            const res = await request(app).get('/')
            expect(res.status).toBe(404)
        })
    })
})
