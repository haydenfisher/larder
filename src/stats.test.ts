import test from 'node:test'
import assert from 'node:assert/strict'
import { lastDays, size, top } from './stats.ts'
test('lists days across a year end', () => assert.deepEqual(lastDays(3, Date.UTC(2027, 0, 1, 23)), ['2026-12-30', '2026-12-31', '2027-01-01']))
test('rounds chart tops up', () => assert.deepEqual([[0], [1], [3], [7], [12], [43], [80], [101]].map(top), [1, 1, 4, 10, 20, 50, 100, 200]))
test('shows storage plainly', () => assert.deepEqual([10, 45056, 2_340_000].map(size), ['1 KB', '45 KB', '2.3 MB']))
