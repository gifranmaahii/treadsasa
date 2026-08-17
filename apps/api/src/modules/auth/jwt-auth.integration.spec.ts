import { UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { JwtStrategy } from './strategies/jwt.strategy'

describe('JWT auth wiring (integration-style unit)', () => {
  const secret = 'test-nextauth-secret-for-jwt'

  it('signs payload Nest JwtService can verify', () => {
    const jwt = new JwtService({ secret })
    const token = jwt.sign(
      { name: 'Test' },
      { subject: 'user-sub-1', expiresIn: '1h' },
    )
    const decoded = jwt.verify(token) as { sub: string; name: string }
    expect(decoded.sub).toBe('user-sub-1')
    expect(decoded.name).toBe('Test')
  })

  it('JwtStrategy.validate loads user by sub', async () => {
    const user = {
      id: 'user-sub-1',
      email: null,
      name: 'Test',
      image: null,
    }
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(user),
        create: jest.fn(),
      },
      account: {
        findUnique: jest.fn(),
      },
    }
    const config = {
      get: (key: string) => (key === 'NEXTAUTH_SECRET' ? secret : undefined),
    }

    const strategy = new JwtStrategy(config as any, prisma as any)
    const result = await strategy.validate({ sub: 'user-sub-1' })
    expect(result).toEqual(user)
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-sub-1' },
      select: {
        id: true,
        email: true,
        name: true,
        image: true,
      },
    })
  })

  it('JwtStrategy.validate rejects empty sub', async () => {
    const prisma = {
      user: { findUnique: jest.fn(), create: jest.fn() },
      account: { findUnique: jest.fn() },
    }
    const config = {
      get: () => secret,
    }
    const strategy = new JwtStrategy(config as any, prisma as any)
    await expect(strategy.validate({ sub: '' } as any)).rejects.toBeInstanceOf(
      UnauthorizedException,
    )
  })

  it('JwtStrategy.validate throws when user not found', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(null) },
      account: { findUnique: jest.fn() },
    }
    const config = {
      get: () => secret,
    }
    const strategy = new JwtStrategy(config as any, prisma as any)
    await expect(strategy.validate({ sub: 'nonexistent' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    )
  })
})
