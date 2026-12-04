import express from 'express'
import type { Authenticator } from '../auth/Authenticator.ts'
import type { PhotoSource } from '../photos/PhotoSource.ts'
import { NotFoundError } from '../services/NotFoundError.ts'

/**
 * Create routes describing the signed-in user
 * @param authenticator - Supplies the links to sign out and switch account, which are left out when it has none
 * @param photoSource - Supplies the user's profile photo, whose link is left out without one
 * @returns Express router with account routes
 */
export function createAccountRoutes(authenticator: Authenticator, photoSource?: PhotoSource): express.Router {
    const router = express.Router()

    // Get who is signed in, where to find their photo, and where to go to sign out or switch account
    router.get('/', (req, res) => {
        const { name, email } = req.principal!
        res.json({ name, email, photo: photoSource && `${req.baseUrl}/photo`, links: authenticator.accountLinks() })
    })

    // Get the signed-in user's profile photo
    router.get('/photo', (req, res, next) => {
        Promise.resolve(photoSource?.photo(req.principal!.subject))
            .then(photo => {
                if (!photo) {
                    throw new NotFoundError('No profile photo')
                }
                res.type(photo.contentType).send(photo.data)
            })
            .catch(next)
    })

    return router
}
