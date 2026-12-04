import type { Request } from 'express'
import type { Authenticator, Principal } from './Authenticator.ts'

interface EasyAuthClientPrincipal {
    claims: { typ: string, val: string }[]
}

export class EasyAuthAuthenticator implements Authenticator {
    /**
     * Read the signed-in user from the headers Azure Easy Auth adds to every request it lets through.
     * @returns Undefined when Easy Auth signed no one in
     */
    authenticate(req: Request): Promise<Principal | undefined> {
        const subject = req.get('X-MS-CLIENT-PRINCIPAL-ID')
        const encoded = req.get('X-MS-CLIENT-PRINCIPAL')
        if (!subject || !encoded) {
            return Promise.resolve(undefined)
        }
        const decoded: EasyAuthClientPrincipal = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'))
        return Promise.resolve({
            subject,
            claims: decoded.claims.map(c => ({ type: c.typ, value: c.val }))
        })
    }
}
