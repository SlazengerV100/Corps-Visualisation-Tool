import type { RequestHandler } from 'express'
import type { Authenticator } from './Authenticator.ts'

/**
 * Attach the signed-in user to the request as principal, or refuse the request with a 401 when there is none.
 */
export function requireAuthentication(authenticator: Authenticator): RequestHandler {
    return (req, res, next) => {
        authenticator.authenticate(req)
            .then(principal => {
                if (!principal) {
                    res.status(401).json({ error: 'Not signed in' })
                    return
                }
                req.principal = principal
                next()
            })
            .catch(next)
    }
}
