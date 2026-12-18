import { act, renderHook } from '@testing-library/react'
import { ApiError } from '../api/client'
import { useCancellableRequest } from './useCancellableRequest'

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useCancellableRequest', () => {
  it('reports the result, then goes back to idle', async () => {
    const { result } = renderHook(() => useCancellableRequest())
    const answer = deferred<string>()
    const onDone = vi.fn()
    let running: Promise<void> = Promise.resolve()
    act(() => {
      running = result.current.run(() => answer.promise, onDone)
    })
    expect(result.current.state.status).toBe('working')
    await act(async () => {
      answer.resolve('ok')
      await running
    })
    expect(onDone).toHaveBeenCalledWith('ok')
    expect(result.current.state.status).toBe('idle')
  })

  it('gives the API error code on failure', async () => {
    const { result } = renderHook(() => useCancellableRequest())
    await act(() =>
      result.current.run(() => Promise.reject(new ApiError('rate_limited', 'x', 429)), vi.fn()),
    )
    expect(result.current.state).toEqual({ status: 'failed', errorCode: 'rate_limited' })
  })

  it('aborts on cancel and never reports back', async () => {
    const { result } = renderHook(() => useCancellableRequest())
    const answer = deferred<string>()
    const onDone = vi.fn()
    let signal: AbortSignal | undefined
    let running: Promise<void> = Promise.resolve()
    act(() => {
      running = result.current.run((s) => {
        signal = s
        return answer.promise
      }, onDone)
    })
    act(() => result.current.cancel())
    await act(async () => {
      answer.resolve('late')
      await running
    })
    expect(signal?.aborted).toBe(true)
    expect(onDone).not.toHaveBeenCalled()
    expect(result.current.state.status).toBe('idle')
  })
})
