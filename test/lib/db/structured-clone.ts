import { deserialize, serialize } from 'node:v8'

// jsdom tidak menyediakan structuredClone, padahal fake-indexeddb memakainya
// untuk menyalin nilai yang disimpan. Impor modul ini sebelum
// `fake-indexeddb/auto` di setiap tes IndexedDB.
globalThis.structuredClone = <T>(value: T): T => deserialize(serialize(value))
