import { ConfigService } from '@nestjs/config'
import { EncryptionService } from './encryption.service'

describe('EncryptionService', () => {
  let service: EncryptionService

  beforeEach(() => {
    const config = {
      get: (key: string) =>
        key === 'ENCRYPTION_KEY' ? 'test-encryption-key-32chars!!' : undefined,
    } as ConfigService
    service = new EncryptionService(config)
  })

  it('throws when ENCRYPTION_KEY is missing', () => {
    const config = { get: () => undefined } as unknown as ConfigService
    expect(() => new EncryptionService(config)).toThrow(
      'ENCRYPTION_KEY is not set',
    )
  })

  it('roundtrips encrypt/decrypt', () => {
    const plain = 'threads-oauth-access-token'
    const encrypted = service.encrypt(plain)
    expect(encrypted).toMatch(/^[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/)
    expect(service.decrypt(encrypted)).toBe(plain)
  })

  it('produces different ciphertext for same plaintext (random IV)', () => {
    const plain = 'same-token'
    expect(service.encrypt(plain)).not.toBe(service.encrypt(plain))
  })

  it('rejects invalid ciphertext format', () => {
    expect(() => service.decrypt('not-valid')).toThrow(
      'Invalid encrypted token format',
    )
  })
})
