import type { AxiosError } from 'axios'

import type { ErrorResponse } from '#/types/response'

import { getMessageByCode } from './map'
import type { ErrorCode } from './map'

export class ApiError extends Error {
  public readonly type: string
  public readonly errors: Array<{
    attr: string | null
    detail: string | null
    code: string | null
  }>
  public readonly timestamp: string
  public readonly path?: string
  public readonly status?: number
  public readonly originalError?: AxiosError

  constructor(
    errorResponse: ErrorResponse,
    status?: number,
    originalError?: AxiosError,
  ) {
    const firstError = errorResponse.errors.at(0)
    const message = firstError?.detail || 'An unknown error occurred'

    super(message)

    this.name = 'ApiError'
    this.type = errorResponse.type
    this.errors = errorResponse.errors
    this.timestamp = errorResponse.timestamp
    this.path = errorResponse.path
    this.status = status
    this.originalError = originalError
  }

  static fromAxiosError(error: AxiosError): ApiError {
    if (error.response?.data && ApiError.isErrorResponse(error.response.data)) {
      return new ApiError(error.response.data, error.response.status, error)
    }

    const fallbackErrorResponse: ErrorResponse = {
      type: 'network_error',
      errors: [
        {
          attr: null,
          detail: error.message || 'Network request failed',
          code: error.code || 'UNKNOWN',
        },
      ],
      timestamp: new Date().toISOString(),
    }

    return new ApiError(fallbackErrorResponse, error.response?.status, error)
  }

  static isErrorResponse(data: unknown): data is ErrorResponse {
    return (
      typeof data === 'object' &&
      data !== null &&
      'type' in data &&
      'errors' in data &&
      'timestamp' in data &&
      typeof (data as ErrorResponse).type === 'string' &&
      Array.isArray((data as ErrorResponse).errors) &&
      typeof (data as ErrorResponse).timestamp === 'string'
    )
  }

  getFirstError() {
    return this.errors.at(0) ?? null
  }

  getErrorsByField(field: string) {
    return this.errors.filter((error) => error.attr === field)
  }

  getErrorCodes() {
    return this.errors.map((error) => error.code).filter(Boolean)
  }

  hasErrorCode(code: ErrorCode) {
    return this.getErrorCodes().includes(code)
  }

  getFieldErrors() {
    const fieldErrors = new Map<string, string[]>()

    this.errors.forEach((error) => {
      if (error.attr && error.detail) {
        const messages = fieldErrors.get(error.attr) ?? []

        fieldErrors.set(error.attr, [...messages, error.detail])
      }
    })

    return Object.fromEntries(fieldErrors)
  }

  getAllDetails(separator: string = '. ') {
    return this.errors
      .map((error) => error.detail)
      .filter(Boolean)
      .join(separator)
  }

  isValidationError() {
    return this.type === 'validationError'
  }

  isAuthenticationError() {
    return this.status === 401
  }

  isConflict() {
    return this.status === 409
  }

  isServerError() {
    return this.status ? this.status >= 500 : false
  }

  isNetworkError() {
    return this.type === 'network_error'
  }

  getLocalizedMessages(
    fallback: string = 'Terjadi kesalahan yang tidak diketahui.',
  ): string[] {
    return this.errors.map((error) =>
      getMessageByCode(error.code, error.detail || fallback),
    )
  }

  getFirstLocalizedMessage(
    fallback: string = 'Terjadi kesalahan yang tidak diketahui.',
  ): string {
    return this.getLocalizedMessages(fallback)[0] || fallback
  }

  getAllLocalizedMessages(
    separator: string = '. ',
    fallback: string = 'Terjadi kesalahan yang tidak diketahui.',
  ): string {
    return this.getLocalizedMessages(fallback).join(separator)
  }
}

export { getMessageByCode }
