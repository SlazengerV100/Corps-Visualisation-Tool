import type { Authenticator, Principal } from '../../src/auth/Authenticator.ts'

export class FakeAuthenticator implements Authenticator {
    private readonly principal: Principal | undefined

    constructor({ principal }: { principal: Principal | undefined }) {
        this.principal = principal
    }

    authenticate() {
        return Promise.resolve(this.principal)
    }
}
