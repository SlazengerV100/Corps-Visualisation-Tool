import type { Request } from 'express'
import type { AccountLinks, Authenticator, Principal } from './Authenticator.ts'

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
        const claims = decoded.claims.map(c => ({ type: c.typ, value: c.val }))
        const email = claims.find(c => c.type === 'preferred_username')?.value
        return Promise.resolve({
            subject,
            name: claims.find(c => c.type === 'name')?.value ?? email ?? subject,
            email,
            claims
        })
    }

    /**
     * Easy Auth's own endpoints, which return to the app afterwards; switching account asks Microsoft to show its account picker.
     */
    accountLinks(): AccountLinks {
        return {
            signOut: '/.auth/logout?post_logout_redirect_uri=/',
            switchAccount: '/.auth/login/aad?prompt=select_account&post_login_redirect_uri=/'
        }
    }
}
