/** Where the Kleos web API runs. Defaults to the local development server. */
export const API_BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8787').replace(
  /\/+$/,
  '',
)

/** Codes the frontend adds for failures that never reached a proper API answer. */
export type ClientErrorCode = 'network_error' | 'unexpected_response'

/** A failed API call, with the API's machine-readable error code. */
export class ApiError<Code extends string = string> extends Error {
  readonly code: Code | ClientErrorCode
  /** HTTP status, or 0 when the request never got an answer. */
  readonly status: number

  constructor(code: Code | ClientErrorCode, message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

type ErrorBody = { error: { code: string; message: string } }

function isErrorBody(value: unknown): value is ErrorBody {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false
  const { error } = value
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  )
}

/**
 * Sends a request to the API and returns its JSON body.
 * Throws an {@link ApiError} for network failures and non-2xx answers.
 */
export async function requestJson<T, Code extends string = string>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, init)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError<Code>('network_error', 'could not reach the server', 0)
  }

  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    if (isErrorBody(body)) {
      throw new ApiError<Code>(body.error.code as Code, body.error.message, response.status)
    }
    throw new ApiError<Code>('unexpected_response', `unexpected ${response.status} answer`, response.status)
  }
  if (body === null) {
    throw new ApiError<Code>('unexpected_response', 'the answer was not JSON', response.status)
  }
  return body as T
}
