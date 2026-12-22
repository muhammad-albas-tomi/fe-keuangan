import type { LocalDate } from './transaction'

// Kontrak §4 sprint4 (F09, K-S4-4, K-S4-8). Jangan ubah tanpa mengubah kontrak BE.
// Saran dihitung BE (aturan murni R01–R05); FE tidak menghitung saran.
export type AdviceRuleCode = 'R01' | 'R02' | 'R03' | 'R04' | 'R05'

export type AdviceFeedback = 'helpful' | 'not_helpful'

export type AdviceDto = {
  id: string
  ruleCode: AdviceRuleCode
  // Bahasa Indonesia, sudah memuat angka rupiah konkret.
  message: string
  // Angka rupiah utama pada pesan; null bila tidak ada.
  amount: number | null
  shownOn: LocalDate
  feedback: AdviceFeedback | null
}

// POST /advice/:id/feedback. Memanggil lagi menimpa umpan balik sebelumnya.
export type AdviceFeedbackInput = {
  feedback: AdviceFeedback
}
