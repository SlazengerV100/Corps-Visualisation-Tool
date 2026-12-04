import express from 'express'
import type { Authenticator } from '../auth/Authenticator.ts'

/**
 * Create routes describing the signed-in user
 * @param authenticator - Supplies the links to sign out and switch account, which are left out when it has none
 * @returns Express router with account routes
 */
export function createAccountRoutes(authenticator: Authenticator): express.Router {
    const router = express.Router()

    // Get who is signed in, and where to go to sign out or switch account
    router.get('/', (req, res) => {
        const { name, email } = req.principal!
        res.json({ name, email, links: authenticator.accountLinks() })
    })

    return router
}
