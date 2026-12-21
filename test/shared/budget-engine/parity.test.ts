import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as engine from '#/shared/budget-engine/budget-engine'

const ENGINE_DIR = join(process.cwd(), 'src/shared/budget-engine')

type FixtureCase = {
  id: string
  fn: string
  input: unknown
  expected?: unknown
  expectedError?: string
}

const fixtures = JSON.parse(
  readFileSync(join(ENGINE_DIR, 'fixtures.json'), 'utf8'),
) as { version: number; cases: Array<FixtureCase> }

const engineFns = engine as unknown as Record<
  string,
  (input: unknown) => unknown
>

// Fungsi publik engine. Fungsi baru di sumber kanonik wajib didaftarkan di sini
// dan punya kasus di fixtures, supaya paritas FE tidak diam-diam melewatkannya.
const ENGINE_FUNCTIONS = [
  'dailyLimit',
  'dailySnapshot',
  'flexibleFund',
  'periodAfter',
  'periodFor',
  'periodProgress',
  'savingsNeed',
  'toLocalDate',
]

describe('paritas engine batas harian', () => {
  it('semua fungsi engine terdaftar dan punya kasus fixtures', () => {
    const exported = Object.entries(engineFns)
      .filter(([, value]) => typeof value === 'function')
      .map(([name]) => name)
      .sort()

    expect(exported).toEqual(ENGINE_FUNCTIONS)

    const covered = new Set(fixtures.cases.map((c) => c.fn))

    expect(ENGINE_FUNCTIONS.filter((name) => !covered.has(name))).toEqual([])
  })

  it('ENGINE_SHA256 cocok dengan budget-engine.ts dan fixtures.json', () => {
    const recorded = new Map(
      readFileSync(join(ENGINE_DIR, 'ENGINE_SHA256'), 'utf8')
        .trim()
        .split('\n')
        .map((line) => {
          const [hash, file] = line.split(/\s+/)
          return [file, hash] as const
        }),
    )

    for (const file of ['budget-engine.ts', 'fixtures.json']) {
      const actual = createHash('sha256')
        .update(readFileSync(join(ENGINE_DIR, file)))
        .digest('hex')
      expect(recorded.get(file)).toBe(actual)
    }
  })

  it('memuat fixtures dengan kasus', () => {
    expect(fixtures.cases.length).toBeGreaterThan(0)
  })

  describe.each(fixtures.cases.map((c) => [c.id, c] as const))(
    '%s',
    (_id, testCase) => {
      it('menghasilkan nilai expected atau melempar expectedError', () => {
        const fn = engineFns[testCase.fn]
        expect(typeof fn).toBe('function')

        if (testCase.expectedError !== undefined) {
          let thrown: unknown
          try {
            fn(testCase.input)
          } catch (error) {
            thrown = error
          }
          expect(thrown).toBeInstanceOf(Error)
          expect((thrown as Error).name).toBe(testCase.expectedError)
          return
        }

        expect(fn(testCase.input)).toEqual(testCase.expected)
      })
    },
  )
})
