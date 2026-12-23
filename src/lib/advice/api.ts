import { api } from '#/lib/axios'
import type { AdviceDto, AdviceFeedbackInput } from '#/types/api/advice'
import type { Response } from '#/types/response'

/** `GET /advice` (#36): saran hari ini (maks 2), terbaru dulu. */
export async function fetchAdvice() {
  const response = await api.get<Response<AdviceDto[]>>('/advice')

  return response.data.data
}

/** `POST /advice/:id/feedback` (#37). Memanggil lagi menimpa umpan balik. */
export async function sendAdviceFeedback(
  id: string,
  input: AdviceFeedbackInput,
) {
  const response = await api.post<Response<AdviceDto>>(
    `/advice/${id}/feedback`,
    input,
  )

  return response.data.data
}
