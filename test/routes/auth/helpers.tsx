import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { AxiosError } from 'axios'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'

import { ApiError } from '#/lib/errors/api-error'
import { getRouter } from '#/router'

import { makeUser } from '../../lib/auth/fixtures'

export async function renderAt(path: string) {
  const router = getRouter()

  router.update({ history: createMemoryHistory({ initialEntries: [path] }) })
  await act(async () => {
    render(<RouterProvider router={router} />)
  })

  return router
}

export function typeInto(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

export async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByTestId('submit-button'))
  })
}

/** Hasil gagal `registerAction`/`loginAction` dari respons error BE. */
export function failure(
  status: number,
  type: string,
  errors: Array<{ code: string; detail: string; attr: string | null }>,
  message: string,
) {
  const response = {
    status,
    data: { type, errors, timestamp: '2026-12-21T03:00:00.000Z' },
  } as AxiosResponse
  const error = new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    {} as InternalAxiosRequestConfig,
    undefined,
    response,
  )

  return { ok: false as const, message, error: ApiError.fromAxiosError(error) }
}

export function networkFailure(message: string) {
  const error = new AxiosError('Network Error', 'ERR_NETWORK')

  return { ok: false as const, message, error: ApiError.fromAxiosError(error) }
}

export const successResult = { ok: true as const, data: makeUser() }
