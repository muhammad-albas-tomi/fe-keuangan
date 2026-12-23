import { createRequire } from 'node:module'
import { join } from 'node:path'

import { BE_DIR, DATABASE_NAME, databaseConnection } from './env.ts'
import type { DatabaseConnection } from './env.ts'

// Driver `pg` dipinjam dari repo BE (sudah wajib ada untuk menjalankan API),
// jadi FE tidak menambah dependensi. Hanya bagian API `pg` yang dipakai.
type PgClient = {
  connect: () => Promise<void>
  query: (
    text: string,
    values?: readonly unknown[],
  ) => Promise<{ rows: unknown[]; rowCount: number | null }>
  end: () => Promise<void>
}

type PgModule = {
  Client: new (
    config: DatabaseConnection & { connectionTimeoutMillis: number },
  ) => PgClient
}

let pg: PgModule | undefined

function loadPg(): PgModule {
  pg ??= createRequire(join(BE_DIR, 'package.json'))('pg') as PgModule

  return pg
}

/** Satu koneksi untuk `fn`, selalu ditutup. `database` bawaan DB uji. */
export async function withDatabase<T>(
  fn: (client: PgClient) => Promise<T>,
  database: string = DATABASE_NAME,
): Promise<T> {
  const { Client } = loadPg()
  const client = new Client({
    ...databaseConnection(database),
    connectionTimeoutMillis: 5_000,
  })

  await client.connect()

  try {
    return await fn(client)
  } finally {
    await client.end()
  }
}

/**
 * Jalankan SQL ber-parameter (`$1`, `$2`, …) di DB uji, kembalikan barisnya.
 * Tipe baris adalah janji pemanggil; kolom `bigint`/`numeric` datang sebagai
 * string dari `pg`.
 */
export async function sql<TRow = Record<string, unknown>>(
  text: string,
  values: readonly unknown[] = [],
): Promise<TRow[]> {
  const result = await withDatabase((client) => client.query(text, values))

  return result.rows as TRow[]
}
