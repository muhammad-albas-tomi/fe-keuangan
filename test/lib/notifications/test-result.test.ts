import { describeTestResult } from '#/lib/notifications/test-result'

describe('lib/notifications/test-result', () => {
  it('satu perangkat: terkirim', () => {
    expect(describeTestResult({ sent: 1, removed: 0, failed: 0 })).toEqual({
      ok: true,
      text: 'Notifikasi uji terkirim. Seharusnya muncul sebentar lagi.',
    })
  })

  it('beberapa perangkat dengan yang gagal dan yang dilepas', () => {
    expect(describeTestResult({ sent: 2, removed: 1, failed: 1 })).toEqual({
      ok: true,
      text: 'Notifikasi uji terkirim ke 2 perangkat. Seharusnya muncul sebentar lagi. 1 perangkat belum bisa dihubungi. 1 perangkat lama sudah tidak aktif, jadi dilepas dari akunmu.',
    })
  })

  it('tidak ada yang terkirim: gagal dengan saran', () => {
    expect(describeTestResult({ sent: 0, removed: 1, failed: 0 })).toEqual({
      ok: false,
      text: 'Notifikasi uji belum sampai ke perangkat mana pun. 1 perangkat lama sudah tidak aktif, jadi dilepas dari akunmu. Coba matikan lalu aktifkan lagi notifikasi di perangkat ini.',
    })
  })
})
