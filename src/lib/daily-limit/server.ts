import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useOnlineStatus } from '#/hooks/use-online-status'
import { api } from '#/lib/axios'
import { useAuth } from '#/lib/auth/context'
import { DAILY_LIMIT_SERVER_KEY } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import { ApiError } from '#/lib/errors/api-error'
import type { DailyLimitDto } from '#/types/api/daily-limit'
import type { LocalDate } from '#/types/api/transaction'
import type { Response } from '#/types/response'

import { resolveTimeZone, useToday } from './today'

export type ServerDailyLimitSnapshot = {
  dailyLimit: DailyLimitDto
  /** `cache`: API tidak terjangkau, hasil `live` hari ini dari kv (baca-saja). */
  source: 'server' | 'cache'
}

/**
 * `GET /daily-limit?date=` (#23). Tanpa `date`: hari ini menurut zona efektif
 * server (`source: 'live'`); tanggal lampau: snapshot (`source: 'snapshot'`).
 */
export async function fetchServerDailyLimit(date?: LocalDate) {
  const response = await api.get<Response<DailyLimitDto>>('/daily-limit', {
    params: { date },
  })

  return response.data.data
}

/** Cache kv hanya sah untuk `today`; hasil hari lain (kemarin dst.) diabaikan. */
async function readCache(today: LocalDate) {
  const cached = await kvGet<DailyLimitDto>(DAILY_LIMIT_SERVER_KEY)

  return cached?.date === today ? cached : undefined
}

/**
 * Mengambil batas harian versi server. Hasil `live` (hari ini) ditulis ke kv
 * `dailyLimit.server` beserta tanggalnya. Offline atau gagal jaringan untuk
 * hari ini: kv dipakai bila tanggalnya sama dengan `today`; tanggal lampau
 * tidak di-cache, jadi error diteruskan.
 */
export async function loadServerDailyLimit({
  date,
  today,
}: {
  date?: LocalDate
  today: LocalDate
}): Promise<ServerDailyLimitSnapshot> {
  const forToday = (date ?? today) === today

  if (!navigator.onLine && forToday) {
    const cached = await readCache(today)

    if (cached) return { dailyLimit: cached, source: 'cache' }
  }

  try {
    const dailyLimit = await fetchServerDailyLimit(date)

    if (dailyLimit.source === 'live') {
      await kvSet(DAILY_LIMIT_SERVER_KEY, dailyLimit)
    }

    return { dailyLimit, source: 'server' }
  } catch (error) {
    if (!(error instanceof ApiError) || !error.isNetworkError() || !forToday) {
      throw error
    }

    const cached = await readCache(today)

    if (!cached) throw error

    return { dailyLimit: cached, source: 'cache' }
  }
}

export const serverDailyLimitQueryKey: string[] = ['dailyLimit', 'server']

/**
 * Batas harian dari server (F07), dipakai sebagai pengganti sementara selama
 * riwayat lokal belum lengkap (T7). `enabled` dikendalikan pemanggil. Tanpa
 * `date`: hari ini; kunci kueri memuat tanggal hari ini sehingga berganti
 * (dan diambil ulang) pada tengah malam lokal. Tidak menyentuh `useDailyLimit`.
 */
export function useServerDailyLimit({
  enabled,
  date,
}: {
  enabled: boolean
  date?: LocalDate
}) {
  const online = useOnlineStatus()
  const timeZone = useAuth((store) => resolveTimeZone(store.user?.timezone))
  const today = useToday(timeZone)
  const query = useQuery({
    queryKey: [...serverDailyLimitQueryKey, date ?? today],
    queryFn: () => loadServerDailyLimit({ date, today }),
    enabled,
    networkMode: 'always',
    retry: false,
  })
  const { refetch } = query
  const source = query.data?.source

  // Koneksi kembali sementara yang tampil masih cache: ambil data terbaru.
  useEffect(() => {
    if (enabled && online && source === 'cache') void refetch()
  }, [enabled, online, source, refetch])

  return query
}
