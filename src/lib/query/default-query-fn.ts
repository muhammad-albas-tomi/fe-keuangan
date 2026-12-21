import type { QueryFunction } from '@tanstack/react-query'

import { api } from '../axios'

export const defaultQueryFn: QueryFunction = async (props) => {
  const { queryKey, signal } = props

  if (
    Array.isArray(queryKey) &&
    Array.isArray(queryKey[0]) &&
    queryKey.length === 1 &&
    (queryKey[0].length === 3 || queryKey[0].length === 2)
  ) {
    const [instance, context, params] = queryKey[0] as [
      string,
      string,
      object | undefined,
    ]

    switch (instance) {
      case 'api': {
        const queryParams = new URLSearchParams()

        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value === undefined || value === null) {
              return
            }

            if (Array.isArray(value)) {
              value.forEach((item) => {
                if (item !== undefined && item !== null) {
                  queryParams.append(key, String(item))
                }
              })
            } else {
              queryParams.append(key, String(value))
            }
          })
        }

        const queryString = queryParams.toString()
        const url = queryString ? `${context}?${queryString}` : context

        const response = await api.get(url, { signal })

        return response.data
      }

      default: {
        throw new Error(`Unknown query instance: ${instance}`)
      }
    }
  }

  throw new Error(
    `Use a specific query function for queryKey: ${JSON.stringify(queryKey)}`,
  )
}
