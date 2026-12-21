import type { InternalAxiosRequestConfig } from 'axios'

import { api } from '#/lib/axios'
import { fetchProfile, updateProfile } from '#/lib/profile/api'

import { makeUser, ok } from '../auth/fixtures'

let seen: Array<InternalAxiosRequestConfig> = []

beforeEach(() => {
  seen = []
  api.defaults.adapter = async (config) => {
    seen.push(config)

    return ok(config, { data: makeUser({ name: 'Dari server' }) })
  }
})

describe('lib/profile/api', () => {
  it('GET /me mengembalikan UserDto tanpa pembungkus', async () => {
    await expect(fetchProfile()).resolves.toMatchObject({ name: 'Dari server' })
    expect(seen[0]).toMatchObject({ method: 'get', url: '/me' })
  })

  it('PATCH /me mengirim hanya field yang diberikan', async () => {
    await updateProfile({ periodStartDay: 25 })

    expect(seen[0]).toMatchObject({ method: 'patch', url: '/me' })
    expect(JSON.parse(seen[0].data as string)).toEqual({ periodStartDay: 25 })
  })
})
