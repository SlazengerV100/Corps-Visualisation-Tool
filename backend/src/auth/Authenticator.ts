import type { Request } from 'express'

export interface Claim {
    type: string
    value: string
}

export interface Principal {
    subject: string
    name: string
    email?: string
    claims: Claim[]
}

export interface AccountLinks {
    signOut: string
    switchAccount: string
}

export interface Authenticator {
    authenticate(req: Request): Promise<Principal | undefined>
    accountLinks(): AccountLinks | undefined
}

declare global {
    namespace Express {
        interface Request {
            principal?: Principal
        }
    }
}
