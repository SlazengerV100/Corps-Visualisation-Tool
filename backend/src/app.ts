import express from 'express'
import dotenv from 'dotenv'
import { SamisCsvMissionRepository } from './repositories/mission/SamisCsvMissionRepository.ts'
import { TechOneCsvFinanceRepository } from './repositories/finance/TechOneCsvFinanceRepository.ts'
import { AddressListCsvDirectoryRepository } from './repositories/directory/AddressListCsvDirectoryRepository.ts'
import { StatsNzCsvStatisticalAreaRepository } from './repositories/area/StatsNzCsvStatisticalAreaRepository.ts'
import { CorpsInsights } from './services/CorpsInsights.ts'
import { InvalidQueryError } from './services/InvalidQueryError.ts'
import { NotFoundError } from './services/NotFoundError.ts'
import { createAccountRoutes } from './routes/accountRoutes.ts'
import { createCatalogueRoutes } from './routes/catalogueRoutes.ts'
import { createCorpsRoutes } from './routes/corpsRoutes.ts'
import { createSnapshotRoutes } from './routes/snapshotRoutes.ts'
import type { Authenticator } from './auth/Authenticator.ts'
import { EasyAuthAuthenticator } from './auth/EasyAuthAuthenticator.ts'
import { NoAuthenticator } from './auth/NoAuthenticator.ts'
import { requireAuthentication } from './auth/requireAuthentication.ts'
import type { PhotoSource } from './photos/PhotoSource.ts'
import { GraphPhotoSource } from './photos/GraphPhotoSource.ts'

// Load environment variables
dotenv.config()

const handleError: express.ErrorRequestHandler = (err, req, res, _next) => {
    if (err instanceof InvalidQueryError) {
        res.status(400).json({ error: err.message })
        return
    }
    if (err instanceof NotFoundError) {
        res.status(404).json({ error: err.message })
        return
    }
    console.error('Unhandled error:', err)
    res.status(500).json({
        error: 'Internal server error',
        message: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
    })
}

/**
 * Create and configure the Express application
 * @param insights - The combined corps insights, or their loading: until it settles the frontend is served, /api/status reports starting and the data routes answer 503. The caller handles a failed load
 * @param authenticator - Identifies the user behind each API request, which is refused with a 401 without one
 * @param staticFolder - Folder holding the built frontend, served for every non-API path
 * @param photoSource - Supplies signed-in users' profile photos, which are left out without one
 * @param environmentLabel - Names a non-production environment, such as Test, for the frontend to show; left out in production
 * @returns Configured Express app
 */
export function createApp(insights: CorpsInsights | Promise<CorpsInsights>, authenticator: Authenticator, staticFolder?: string, photoSource?: PhotoSource, environmentLabel?: string): express.Application {
    const app = express()
    const dataRoutes = express.Router()
    let starting = true
    Promise.resolve(insights).then(loaded => {
        dataRoutes.use('/catalogue', createCatalogueRoutes(loaded))
        dataRoutes.use('/corps', createCorpsRoutes(loaded))
        dataRoutes.use('/snapshots', createSnapshotRoutes(loaded))
        starting = false
    }, () => undefined)

    // Middleware
    app.use(express.json())
    app.use('/api', requireAuthentication(authenticator))

    // Routes
    app.use('/api/me', createAccountRoutes(authenticator, photoSource))
    app.get('/api/status', (req, res) => {
        res.json({ starting, environmentLabel })
    })
    app.use('/api', (req, res, next) => {
        if (starting) {
            res.status(503).json({ error: 'Corps Analytics is starting up' })
            return
        }
        next()
    })
    app.use('/api', dataRoutes)

    // Health check endpoint
    app.get('/health', (req, res) => {
        res.json({ status: 'OK', timestamp: new Date().toISOString() })
    })

    // Frontend, falling back to index.html for client-side routes
    if (staticFolder) {
        app.use(express.static(staticFolder))
        app.get('/{*path}', (req, res) => {
            res.sendFile('index.html', { root: staticFolder })
        })
    }

    // Error handling middleware
    app.use(handleError)

    return app
}

/**
 * Choose how API requests are authenticated
 * @param provider - easy-auth behind Azure Easy Auth, or none to treat every request as one local user
 * @returns Throws naming the accepted values when the provider is missing or unknown
 */
export function createAuthenticator(provider: string | undefined): Authenticator {
    switch (provider) {
        case 'easy-auth':
            return new EasyAuthAuthenticator()
        case 'none':
            return new NoAuthenticator()
        default:
            throw new Error(`AUTH_PROVIDER environment variable must be easy-auth or none, not ${JSON.stringify(provider)}`)
    }
}

/**
 * Choose where signed-in users' profile photos come from
 * @param provider - easy-auth fetches them from Microsoft Graph as the app registration, signed in with the app's managed identity; any other provider has none
 * @param env - Holds the managed identity and the app registration, without which there are no photos
 * @returns Undefined when there are no photos to fetch
 */
export function createPhotoSource(provider: string | undefined, env: NodeJS.ProcessEnv): PhotoSource | undefined {
    if (provider !== 'easy-auth') {
        return undefined
    }
    const {
        IDENTITY_ENDPOINT: identityEndpoint,
        IDENTITY_HEADER: identityHeader,
        MANAGED_IDENTITY_CLIENT_ID: managedIdentityClientId,
        AUTH_TENANT_ID: tenantId,
        AUTH_CLIENT_ID: clientId
    } = env
    if (!identityEndpoint || !identityHeader || !managedIdentityClientId || !tenantId || !clientId) {
        console.warn('No managed identity or app registration, so profile photos are off')
        return undefined
    }
    return new GraphPhotoSource({ identityEndpoint, identityHeader, managedIdentityClientId, tenantId, clientId })
}

/**
 * Load every source once from the data folder and combine them
 * @param dataFolder - Folder holding the source CSV exports
 * @returns Rejects naming any source that cannot be read
 */
export async function createInsights(dataFolder: string | undefined): Promise<CorpsInsights> {
    if (!dataFolder) {
        throw new Error('DATA_FOLDER environment variable is required')
    }
    const [mission, finance, directory, statsNz] = await Promise.all([
        SamisCsvMissionRepository.load(dataFolder),
        TechOneCsvFinanceRepository.load(dataFolder),
        AddressListCsvDirectoryRepository.load(dataFolder),
        StatsNzCsvStatisticalAreaRepository.load(dataFolder)
    ])
    return new CorpsInsights(mission, finance, directory, [statsNz])
}
