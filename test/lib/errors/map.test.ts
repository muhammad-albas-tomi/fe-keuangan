import { getMessageByCode, isErrorCode } from '#/lib/errors/map'

// Katalog §2.5 sprint1-breakdown dan §3.7 sprint2-breakdown: setiap kode BE wajib punya pesan.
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

  it('memakai fallback kustom untuk kode tidak valid', () => {
    expect(getMessageByCode(null, 'fallback')).toBe('fallback')
    expect(getMessageByCode(undefined, 'fallback')).toBe('fallback')
    expect(getMessageByCode(123, 'fallback')).toBe('fallback')
    expect(getMessageByCode('', 'fallback')).toBe('fallback')
    expect(getMessageByCode('   ', 'fallback')).toBe('fallback')
  })
})
