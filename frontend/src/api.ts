/**
 * Fetch from the API, reloading the page when the sign-in in front of it redirects because the session has expired; the promise then never settles
 */
export async function apiFetch(path: string): Promise<Response> {
    const response = await fetch(path, { redirect: 'manual' })
    if (response.type === 'opaqueredirect') {
        window.location.reload()
        return new Promise(() => {})
    }
    return response
}
