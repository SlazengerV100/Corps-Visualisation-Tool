import fs from 'fs'
import csv from 'csv-parser'

/**
 * Read every row of a CSV file, with any byte-order mark stripped from the headers.
 * @returns Rejects naming the file when it cannot be read
 */
export async function readCsv(filePath: string): Promise<Record<string, string>[]> {
    const rows: Record<string, string>[] = []
    await eachCsvRow(filePath, row => rows.push(row))
    return rows
}

/**
 * Stream a CSV file row by row, with any byte-order mark stripped from the headers, so large files need not be held whole.
 * @returns Rejects naming the file when it cannot be read
 */
export function eachCsvRow(filePath: string, onRow: (row: Record<string, string>) => void): Promise<void> {
    return new Promise((resolve, reject) => {
        fs.createReadStream(filePath)
            .on('error', err => reject(new Error(`Failed to read ${filePath}: ${err.message}`)))
            .pipe(csv({ mapHeaders: ({ header }) => header.replace(/^﻿/, '') }))
            .on('data', onRow)
            .on('end', () => resolve())
            .on('error', err => reject(new Error(`Failed to parse ${filePath}: ${err.message}`)))
    })
}

/**
 * Wait for every read to finish.
 * @returns Rejects naming every read that failed
 */
export async function settleReads<T>(reads: Promise<T>[]): Promise<T[]> {
    const results = await Promise.allSettled(reads)
    const failures = results.flatMap(r => r.status === 'rejected' ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : [])
    if (failures.length) {
        throw new Error(failures.join('\n'))
    }
    return results.flatMap(r => r.status === 'fulfilled' ? [r.value] : [])
}

/**
 * Read several CSV files, waiting for every read to finish.
 * @returns Rejects naming every file that cannot be read
 */
export function readCsvs(filePaths: string[]): Promise<Record<string, string>[][]> {
    return settleReads(filePaths.map(readCsv))
}

export const getOrCreate = <K, V>(map: Map<K, V>, key: K, create: () => NoInfer<V>): V => {
    let value = map.get(key)
    if (value === undefined) {
        value = create()
        map.set(key, value)
    }
    return value
}
