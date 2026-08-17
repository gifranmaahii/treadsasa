import { ExecutionContext, UnauthorizedException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtAuthGuard } from './jwt-auth.guard'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'

describe('JwtAuthGuard', () => {
  it('allows public routes without calling passport', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(true),
    } as unknown as Reflector
    const guard = new JwtAuthGuard(reflector)
    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
    } as ExecutionContext

    expect(guard.canActivate(ctx)).toBe(true)
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
      expect.anything(),
      expect.anything(),
    ])
  })

  it('handleRequest throws when user missing', () => {
    const guard = new JwtAuthGuard({
      getAllAndOverride: jest.fn(),
    } as unknown as Reflector)

    expect(() => guard.handleRequest(null, null)).toThrow(
      UnauthorizedException,
    )
  })

  it('handleRequest returns user when present', () => {
    const guard = new JwtAuthGuard({
      getAllAndOverride: jest.fn(),
    } as unknown as Reflector)
    const user = { id: 'u1' }
    expect(guard.handleRequest(null, user)).toBe(user)
  })
})
