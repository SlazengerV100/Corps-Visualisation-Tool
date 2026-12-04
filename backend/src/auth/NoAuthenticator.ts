import type { Authenticator, Principal } from './Authenticator.ts'

export class NoAuthenticator implements Authenticator {
    /**
     * Treat every request as the same local user, for running without a sign-in provider.
     */
    authenticate(): Promise<Principal> {
        return Promise.resolve({ subject: 'local', claims: [] })
    }
}
