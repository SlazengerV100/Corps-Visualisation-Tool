import { describe, expect, test } from 'vitest'
import express from 'express'
import request from 'supertest'
import { EasyAuthAuthenticator } from '../../src/auth/EasyAuthAuthenticator.ts'

describe('EasyAuthAuthenticator', () => {
    const app = express()
    app.get('/', (req, res, next) => {
        new EasyAuthAuthenticator().authenticate(req)
            .then(principal => res.json({ principal: principal ?? null }))
            .catch(next)
    })

    const encodedPrincipal = Buffer.from(JSON.stringify({
        auth_typ: 'aad',
        name_typ: 'name',
        role_typ: 'roles',
        claims: [
            { typ: 'name', val: 'Test User' },
            { typ: 'preferred_username', val: 'test@example.com' }
        ]
    })).toString('base64')

    test('should read the user and their claims from the Easy Auth headers', async () => {
        const res = await request(app).get('/')
            .set('X-MS-CLIENT-PRINCIPAL-ID', 'user-1')
            .set('X-MS-CLIENT-PRINCIPAL', encodedPrincipal)

        expect(res.body.principal).toEqual({
            subject: 'user-1',
            name: 'Test User',
            email: 'test@example.com',
            claims: [
                { type: 'name', value: 'Test User' },
                { type: 'preferred_username', value: 'test@example.com' }
            ]
        })
    })

    test.each([
        ['their email without a name claim', [{ typ: 'preferred_username', val: 'test@example.com' }], 'test@example.com'],
        ['their user ID without a name or email claim', [], 'user-1']
    ])('should name the user by %s', async (_, claims, name) => {
        const res = await request(app).get('/')
            .set('X-MS-CLIENT-PRINCIPAL-ID', 'user-1')
            .set('X-MS-CLIENT-PRINCIPAL', Buffer.from(JSON.stringify({ claims })).toString('base64'))

        expect(res.body.principal.name).toBe(name)
    })

    test.each([
        ['without the headers', {}],
        ['without the user ID', { 'X-MS-CLIENT-PRINCIPAL': encodedPrincipal }],
        ['without the claims', { 'X-MS-CLIENT-PRINCIPAL-ID': 'user-1' }]
    ])('should sign no one in %s', async (_, headers) => {
        const res = await request(app).get('/').set(headers)

        expect(res.body.principal).toBeNull()
    })
})
