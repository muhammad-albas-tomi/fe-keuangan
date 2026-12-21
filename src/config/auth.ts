import { env } from '#/config/env'

export const authConfig = {
  cookie: {
    name: env.AUTH_COOKIES_NAME || 'auth_token',
  },
}
