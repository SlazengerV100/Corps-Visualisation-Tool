import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import express from 'express'
import type { Server } from 'node:http'
import { GraphPhotoSource } from '../../src/photos/GraphPhotoSource.ts'

describe('GraphPhotoSource', () => {
    const photo = Buffer.from('photo bytes')
    let identityStatus: number
    let photoRequests: { subject: string, authorization: string | undefined }[]
    let server: Server
    let baseUrl: string

    beforeAll(async () => {
        const app = express()
        app.get('/identity', (req, res) => {
            if (req.get('X-IDENTITY-HEADER') !== 'identity-secret') {
                res.sendStatus(401)
                return
            }
            const query = new URLSearchParams(req.url.split('?')[1])
            res.status(identityStatus).json({ access_token: `assertion-for-${query.get('client_id')}-to-${query.get('resource')}` })
        })
        app.post('/tenant-1/oauth2/v2.0/token', (req, res) => {
            let raw = ''
            req.setEncoding('utf8')
            req.on('data', (chunk: string) => {
                raw += chunk
            })
            req.on('end', () => {
                const body = new URLSearchParams(raw)
                if (body.get('grant_type') !== 'client_credentials' || body.get('client_assertion_type') !== 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer') {
                    res.sendStatus(400)
                    return
                }
                res.json({ access_token: `${body.get('client_id')}-for-${body.get('scope')}-with-${body.get('client_assertion')}` })
            })
        })
        app.get('/v1.0/users/:subject/photo/\\$value', (req, res) => {
            photoRequests.push({ subject: req.params.subject, authorization: req.get('Authorization') })
            if (req.params.subject === 'without-photo') {
                res.sendStatus(404)
                return
            }
            if (req.params.subject === 'forbidden') {
                res.sendStatus(403)
                return
            }
            res.type('image/png').send(photo)
        })
        server = await new Promise(resolve => {
            const listening = app.listen(0, () => resolve(listening))
        })
        const address = server.address()
        if (!address || typeof address === 'string') {
            throw new Error('The fake Graph server has no port')
        }
        baseUrl = `http://localhost:${address.port}`
    })

    afterAll(() => {
        server.close()
    })

    beforeEach(() => {
        identityStatus = 200
        photoRequests = []
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
    })

    const createSource = () => new GraphPhotoSource({
        identityEndpoint: `${baseUrl}/identity`,
        identityHeader: 'identity-secret',
        managedIdentityClientId: 'identity-1',
        tenantId: 'tenant-1',
        clientId: 'app-1',
        loginUrl: baseUrl,
        graphUrl: baseUrl
    })

    test('should fetch the photo as the app registration, signed in with the managed identity', async () => {
        await expect(createSource().photo('user-1')).resolves.toEqual({ contentType: 'image/png', data: photo })
        expect(photoRequests).toEqual([{
            subject: 'user-1',
            authorization: `Bearer app-1-for-${baseUrl}/.default-with-assertion-for-identity-1-to-api://AzureADTokenExchange`
        }])
    })

    test('should keep each photo, so Graph is asked once per user', async () => {
        const source = createSource()
        await source.photo('user-1')
        await source.photo('user-1')
        await source.photo('without-photo')
        await source.photo('without-photo')
        expect(photoRequests.map(r => r.subject)).toEqual(['user-1', 'without-photo'])
    })

    test('should return no photo for a user without one', async () => {
        await expect(createSource().photo('without-photo')).resolves.toBeUndefined()
    })

    test('should log and return no photo when Graph refuses, and ask again next time', async () => {
        const source = createSource()
        await expect(source.photo('forbidden')).resolves.toBeUndefined()
        await source.photo('forbidden')
        expect(console.error).toHaveBeenCalledTimes(2)
        expect(photoRequests).toHaveLength(2)
    })

    test('should log and return no photo when the managed identity fails, and ask again next time', async () => {
        identityStatus = 500
        const source = createSource()
        await expect(source.photo('user-1')).resolves.toBeUndefined()
        expect(console.error).toHaveBeenCalledOnce()
        identityStatus = 200
        await expect(source.photo('user-1')).resolves.toEqual({ contentType: 'image/png', data: photo })
    })
})
