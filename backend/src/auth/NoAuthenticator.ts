import type { Authenticator, Principal } from './Authenticator.ts'

export class NoAuthenticator implements Authenticator {
    /**
     * Treat every request as the same local user, for running without a sign-in provider.
     */
    authenticate(): Promise<Principal> {
        return Promise.resolve({ subject: 'local', name: 'Local user', claims: [] })
    }

    /**
     * Undefined, as there is no session to sign out of or account to switch to.
     */
    accountLinks(): undefined {
        return undefined
    }
}
