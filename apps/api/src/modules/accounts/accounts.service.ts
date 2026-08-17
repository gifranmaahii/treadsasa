import { Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../config/database/prisma.service'

@Injectable()
export class AccountsService {
  constructor(private prisma: PrismaService) {}

  async findAll(userId: string) {
    return this.prisma.account.findMany({
      where: { userId },
      select: {
        id: true,
        provider: true,
        providerAccountId: true,
        threadsUsername: true,
        threadsName: true,
        threadsImage: true,
        threadsFollowerCount: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { posts: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    })
  }

  async findOne(id: string, userId: string) {
    const account = await this.prisma.account.findFirst({
      where: { id, userId },
      select: {
        id: true,
        provider: true,
        providerAccountId: true,
        threadsUsername: true,
        threadsName: true,
        threadsImage: true,
        threadsFollowerCount: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { posts: true },
        },
      },
    })

    if (!account) {
      throw new NotFoundException('Account not found')
    }

    return account
  }

  async update(
    id: string,
    userId: string,
    data: { threadsName?: string; threadsUsername?: string },
  ) {
    const account = await this.prisma.account.findFirst({
      where: { id, userId },
    })

    if (!account) {
      throw new NotFoundException('Account not found')
    }

    return this.prisma.account.update({
      where: { id },
      data: {
        ...(data.threadsName && { threadsName: data.threadsName }),
        ...(data.threadsUsername && { threadsUsername: data.threadsUsername }),
      },
      select: {
        id: true,
        provider: true,
        threadsUsername: true,
        threadsName: true,
        threadsImage: true,
      },
    })
  }

  async updatePreferences(
    userId: string,
    preferences: Record<string, unknown>,
  ) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { preferences: preferences as any },
      select: {
        id: true,
        preferences: true,
      },
    })
  }

  async remove(id: string, userId: string) {
    const account = await this.prisma.account.findFirst({
      where: { id, userId },
    })

    if (!account) {
      throw new NotFoundException('Account not found')
    }

    await this.prisma.account.delete({ where: { id } })
    return { success: true }
  }
}
