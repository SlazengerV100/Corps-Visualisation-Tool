import express from 'express'
import { parseYear } from './parseYear.ts'
import type { CorpsInsights } from '../services/CorpsInsights.ts'

/**
 * Create coverage routes with dependency injection for services
 * @param insights - The combined corps insights
 * @returns Express router with coverage routes
 */
export function createCoverageRoutes(insights: CorpsInsights): express.Router {
    const router = express.Router()

    // Get how strongly corps reach each area and town, for one financial year or the latest
    router.get('/', (req, res) => {
        res.json(insights.coverage(parseYear(req.query.year)))
    })

    return router
}
