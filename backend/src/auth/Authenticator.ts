import type { Request } from 'express'

export interface Claim {
    type: string
    value: string
}

export interface Principal {
    subject: string
    claims: Claim[]
}

export interface Authenticator {
    authenticate(req: Request): Promise<Principal | undefined>
}

declare global {
    namespace Express {
        interface Request {
            principal?: Principal
        }
    }
}
