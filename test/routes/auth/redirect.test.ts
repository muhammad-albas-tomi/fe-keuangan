import { parseRedirect } from '#/routes/(auth)/-components/redirect'

describe('parseRedirect', () => {
  it.each(['/', '/?aksi=catat', '/akun/tambah?x=1#y'])(
    'menerima path internal %s',
    (value) => {
      expect(parseRedirect(value)).toBe(value)
    },
  )

  it.each([
    '//evil.example',
    '/\\evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    'sign-in',
    '',
    undefined,
    1,
    ['/a'],
  ])('menolak %p', (value) => {
    expect(parseRedirect(value)).toBeUndefined()
  })
})
