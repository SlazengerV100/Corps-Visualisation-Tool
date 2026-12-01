import express from 'express'
import { InvalidQueryError } from '../services/InvalidQueryError.ts'
import { parseYear } from './parseYear.ts'
import type { CorpsInsights } from '../services/CorpsInsights.ts'

/**
 * Create corps routes with dependency injection for services
 * @param insights - The combined corps insights
 * @returns Express router with corps routes
 */
export function createCorpsRoutes(insights: CorpsInsights): express.Router {
    const router = express.Router()

    // Get all corps with valid coordinates
    router.get('/', (req, res) => {
        res.json(insights.corps())
    })

    // Get a metric for a corps by year or by month, optionally for one financial year
    router.get('/:centreId/series/:metric', (req, res) => {
        const { granularity = 'year' } = req.query
        if (granularity !== 'year' && granularity !== 'month') {
            throw new InvalidQueryError(`Invalid granularity ${JSON.stringify(granularity)}`)
        }
        res.json(insights.series(req.params.centreId, req.params.metric, { granularity, year: parseYear(req.query.year) }))
    })

    // Get a corps' metrics projected from similar corps, matched over a window of years
    router.get('/:centreId/projection', (req, res) => {
        const { window } = req.query
        if (window !== undefined && (typeof window !== 'string' || !/^\d+$/.test(window))) {
            throw new InvalidQueryError(`Invalid window ${JSON.stringify(window)}`)
        }
        res.json(insights.projection(req.params.centreId, window === undefined ? undefined : parseInt(window, 10)))
    })

    // Get a corps' local area and its population, for one financial year or the latest
    router.get('/:centreId/local-area', (req, res) => {
        res.json(insights.localArea(req.params.centreId, parseYear(req.query.year)))
    })

    // Get the boundaries of a corps' local area, for one financial year or the latest
    router.get('/:centreId/local-area/boundary', (req, res) => {
        res.json(insights.localAreaBoundary(req.params.centreId, parseYear(req.query.year)))
    })

    return router
}
