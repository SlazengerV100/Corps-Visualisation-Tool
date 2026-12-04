import type { Photo, PhotoSource } from './PhotoSource.ts'

export interface GraphPhotoSourceOptions {
    identityEndpoint: string
    identityHeader: string
    managedIdentityClientId: string
    tenantId: string
    clientId: string
    loginUrl?: string
    graphUrl?: string
}

export class GraphPhotoSource implements PhotoSource {
    private readonly photos = new Map<string, Promise<Photo | undefined>>()
    private readonly options: Required<GraphPhotoSourceOptions>

    constructor(options: GraphPhotoSourceOptions) {
        this.options = { loginUrl: 'https://login.microsoftonline.com', graphUrl: 'https://graph.microsoft.com', ...options }
    }

    /**
     * Fetch the user's Entra profile photo as the app registration, keeping it for the life of the process.
     * @param subject - The user's Entra object ID
     * @returns Undefined when the user has no photo, or when Graph can't be asked, which is logged and tried again next time
     */
    photo(subject: string): Promise<Photo | undefined> {
        let photo = this.photos.get(subject)
        if (!photo) {
            photo = this.fetchPhoto(subject)
            this.photos.set(subject, photo)
            photo.catch((error: unknown) => {
                this.photos.delete(subject)
                console.error(`Failed to fetch the profile photo for ${subject}:`, error)
            })
        }
        return photo.catch(() => undefined)
    }

    private async fetchPhoto(subject: string): Promise<Photo | undefined> {
        const token = await this.fetchGraphToken()
        const response = await fetch(`${this.options.graphUrl}/v1.0/users/${encodeURIComponent(subject)}/photo/$value`, {
            headers: { Authorization: `Bearer ${token}` }
        })
        if (response.status === 404) {
            return undefined
        }
        if (!response.ok) {
            throw new Error(`Graph returned ${response.status}`)
        }
        return {
            contentType: response.headers.get('Content-Type') ?? 'image/jpeg',
            data: Buffer.from(await response.arrayBuffer())
        }
    }

    private async fetchGraphToken(): Promise<string> {
        const response = await fetch(`${this.options.loginUrl}/${this.options.tenantId}/oauth2/v2.0/token`, {
            method: 'POST',
            body: new URLSearchParams({
                grant_type: 'client_credentials',
                client_id: this.options.clientId,
                scope: `${this.options.graphUrl}/.default`,
                client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
                client_assertion: await this.fetchManagedIdentityToken()
            })
        })
        if (!response.ok) {
            throw new Error(`Microsoft sign-in returned ${response.status}: ${await response.text()}`)
        }
        const { access_token: token }: { access_token: string } = await response.json()
        return token
    }

    private async fetchManagedIdentityToken(): Promise<string> {
        const url = new URL(this.options.identityEndpoint)
        url.searchParams.set('resource', 'api://AzureADTokenExchange')
        url.searchParams.set('client_id', this.options.managedIdentityClientId)
        url.searchParams.set('api-version', '2019-08-01')
        const response = await fetch(url, { headers: { 'X-IDENTITY-HEADER': this.options.identityHeader } })
        if (!response.ok) {
            throw new Error(`Managed identity endpoint returned ${response.status}`)
        }
        const { access_token: token }: { access_token: string } = await response.json()
        return token
    }
}
