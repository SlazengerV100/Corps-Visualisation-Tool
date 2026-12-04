export interface Photo {
    contentType: string
    data: Buffer
}

export interface PhotoSource {
    photo(subject: string): Promise<Photo | undefined>
}
