import type { AccountLinks, Authenticator, Principal } from '../../src/auth/Authenticator.ts'

export class FakeAuthenticator implements Authenticator {
    private readonly principal: Principal | undefined
    private readonly links: AccountLinks | undefined

    constructor({ principal, links }: { principal: Principal | undefined, links?: AccountLinks }) {
        this.principal = principal
        this.links = links
    }

    authenticate() {
        return Promise.resolve(this.principal)
    }

    accountLinks() {
        return this.links
    }
}
