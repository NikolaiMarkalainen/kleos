import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'

export type RequestState =
  | { status: 'idle' }
  | { status: 'working' }
  | { status: 'failed'; errorCode: string }

/**
 * Runs one slow request at a time: a new run, `cancel`, or unmounting aborts the one in
 * flight, and an aborted request never reports back. Failures give the API's error code
 * (or `generic`).
 */
export function useCancellableRequest() {
  const [state, setState] = useState<RequestState>({ status: 'idle' })
  const inFlight = useRef<AbortController | null>(null)

  useEffect(() => () => inFlight.current?.abort(), [])

  const run = useCallback(
    async <T>(request: (signal: AbortSignal) => Promise<T>, onDone: (result: T) => void) => {
      inFlight.current?.abort()
      const controller = new AbortController()
      inFlight.current = controller
      setState({ status: 'working' })
      try {
        const result = await request(controller.signal)
        if (controller.signal.aborted) return
        onDone(result)
        setState({ status: 'idle' })
      } catch (error) {
        if (controller.signal.aborted) return
        setState({ status: 'failed', errorCode: error instanceof ApiError ? error.code : 'generic' })
      }
    },
    [],
  )

  const cancel = useCallback(() => {
    inFlight.current?.abort()
    setState({ status: 'idle' })
  }, [])

  return { state, run, cancel }
}
