import { ThreadsClient } from './threads.client'

describe('threads.client (ADR-0014)', () => {
  // Hanya verifikasi mapping param yang bisa diuji tanpa HTTP: melalui adapter/instance
  it('is instantiable and exposes publish API methods', () => {
    const client = new ThreadsClient()
    expect(typeof client.createContainer).toBe('function')
    expect(typeof client.listPosts).toBe('function')
    expect(typeof client.publishContainer).toBe('function')
  })
})
