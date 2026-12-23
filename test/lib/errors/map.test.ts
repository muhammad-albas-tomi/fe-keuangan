import {
  errorMessages,
  getErrorItemMessage,
  getMessageByCode,
  isErrorCode,
} from '#/lib/errors/map'

// Katalog §2.5 sprint1-breakdown, §3.7 sprint2-breakdown, §8 sprint3, dan §11
// sprint4: setiap kode BE wajib punya pesan.
const CONTRACT_CODES = [
  'invalidCredentials',
  'emailTaken',
  'usernameTaken',
  'refreshTokenInvalid',
  'refreshTokenReused',
  'originNotAllowed',
  'reauthFailed',
  'notAuthenticated',
  'tokenInvalid',
  'tooManyRequests',
  'notFound',
  'accountNameTaken',
  'categoryNameTaken',
  'whitelistValidation',
  'isEmail',
  'minLength',
  'isInt',
  'min',
  'max',
  'isIn',
  'isTimeZone',
  'matches',
  // Sprint 2 (§3.7).
  'accountHasTransactions',
  'budgetNotFound',
  'incomeRequired',
  'allocationExceedsFund',
  'allocationInsufficient',
  'allocationSameCategory',
  'categoryNotFlexible',
  'fixedItemCategoryInvalid',
  'goalLimitReached',
  'goalUnrealistic',
  'deadlineInPast',
  'savedAmountNotAllowed',
  'cursorInvalid',
  'idConflict',
  'accountNotFound',
  'categoryNotFound',
  'categoryRequired',
  'categoryNotAllowed',
  'transferInvalid',
  'adjustmentInvalid',
  'occurredOnInFuture',
  'isDateString',
  'isISO8601',
  'isUUID',
  'isArray',
  'arrayMinSize',
  'arrayMaxSize',
  // Sprint 3 (§8 kontrak sprint3).
  'dateInFuture',
  'snapshotNotFound',
  'startOnInPast',
  'scheduleFieldInvalid',
  'recurringLimitReached',
  'recurringTypeImmutable',
  'accountHasRecurringRules',
  'sourceNotAllowed',
  'sourceImmutable',
  // Sprint 4 (§11 kontrak sprint4).
  'pushEndpointNotAllowed',
  'pushNotConfigured',
  'noPushSubscription',
  // Validasi `keys` langganan push (BE-2, `attr: keys`).
  'isPushKeys',
  'dateRangeInvalid',
  'exportTooLarge',
]

describe('errors/map', () => {
  it('setiap kode katalog kontrak punya pesan', () => {
    for (const code of CONTRACT_CODES) {
      expect(isErrorCode(code)).toBe(true)
      expect(getMessageByCode(code)).not.toBe(
        'Terjadi kesalahan. Silakan coba lagi.',
      )
    }
  })

  it('emailTaken dan usernameTaken dibedakan (D-25)', () => {
    expect(getMessageByCode('emailTaken')).toBe('Email sudah terdaftar.')
    expect(getMessageByCode('usernameTaken')).toBe('Username sudah dipakai.')
  })

  it('kode e-boss lama tidak lagi dikenali', () => {
    expect(isErrorCode('USER_NOT_FOUND')).toBe(false)
    expect(isErrorCode('INVALID_CREDENTIAL')).toBe(false)
  })

  it('properti bawaan Object tidak dianggap kode', () => {
    expect(isErrorCode('toString')).toBe(false)
    expect(getMessageByCode('constructor', 'fallback')).toBe('fallback')
  })

  it('memakai fallback bawaan untuk kode yang tidak terdaftar', () => {
    expect(getMessageByCode('KODE_APA_AJA')).toBe(
      'Terjadi kesalahan. Silakan coba lagi.',
    )
  })

  describe('getErrorItemMessage', () => {
    it('goalUnrealistic + meta.maxRealistic: pesan katalog + maksimum dari meta', () => {
      expect(
        getErrorItemMessage({
          code: 'goalUnrealistic',
          meta: { maxRealistic: 5_000_000 },
        }),
      ).toBe(
        `${errorMessages.goalUnrealistic} Maksimal Rp\u00a05.000.000 per bulan.`,
      )
      expect(
        getErrorItemMessage({
          code: 'goalUnrealistic',
          meta: { maxRealistic: 0 },
        }),
      ).toBe(`${errorMessages.goalUnrealistic} Maksimal Rp\u00a00 per bulan.`)
    })

    it('tanpa meta, meta bukan number, atau kode lain: sama dengan getMessageByCode', () => {
      expect(getErrorItemMessage({ code: 'goalUnrealistic' })).toBe(
        errorMessages.goalUnrealistic,
      )
      expect(
        getErrorItemMessage({
          code: 'goalUnrealistic',
          meta: { maxRealistic: '5000000' },
        }),
      ).toBe(errorMessages.goalUnrealistic)
      expect(
        getErrorItemMessage({
          code: 'goalLimitReached',
          meta: { maxRealistic: 5_000_000 },
        }),
      ).toBe(errorMessages.goalLimitReached)
      expect(getErrorItemMessage({ code: 'KODE_BARU' }, 'dari detail')).toBe(
        'dari detail',
      )
    })
  })

  it('memakai fallback kustom untuk kode tidak valid', () => {
    expect(getMessageByCode(null, 'fallback')).toBe('fallback')
    expect(getMessageByCode(undefined, 'fallback')).toBe('fallback')
    expect(getMessageByCode(123, 'fallback')).toBe('fallback')
    expect(getMessageByCode('', 'fallback')).toBe('fallback')
    expect(getMessageByCode('   ', 'fallback')).toBe('fallback')
  })
})
