import type { Photo, PhotoSource } from '../../src/photos/PhotoSource.ts'

export class FakePhotoSource implements PhotoSource {
    private readonly photos: Map<string, Photo>

    constructor(photos: Record<string, Photo>) {
        this.photos = new Map(Object.entries(photos))
    }

    photo(subject: string) {
        return Promise.resolve(this.photos.get(subject))
    }
}
