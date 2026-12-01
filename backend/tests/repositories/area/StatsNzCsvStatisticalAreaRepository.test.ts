import { describe, expect, test } from 'vitest'
import { StatsNzCsvStatisticalAreaRepository } from '../../../src/repositories/area/StatsNzCsvStatisticalAreaRepository.ts'
import { describeStatisticalAreaRepositoryContract } from './statisticalAreaRepositoryContract.ts'
import { dataFolder } from '../scenario.ts'

describe('StatsNzCsvStatisticalAreaRepository', () => {
    describeStatisticalAreaRepositoryContract(() => StatsNzCsvStatisticalAreaRepository.load(dataFolder))

    describe('load', () => {
        test('should reject naming the files that cannot be read', async () => {
            await expect(StatsNzCsvStatisticalAreaRepository.load('./missing-data')).rejects.toThrow('SA2 boundaries.csv')
        })
    })
})
