import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common'
import { Response } from 'express'
import { Prisma } from '@prisma/client'

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name)

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const response = ctx.getResponse<Response>()

    let status = HttpStatus.INTERNAL_SERVER_ERROR
    let code = 'INTERNAL_ERROR'
    let message = 'An unexpected error occurred'

    if (exception instanceof HttpException) {
      status = exception.getStatus()
      const res = exception.getResponse()
      code = this.mapStatusToCode(status)
      const rawMessage = (res as any)?.message
      message =
        typeof rawMessage === 'string'
          ? rawMessage
          : Array.isArray(rawMessage)
            ? (rawMessage[0] as string)
            : (rawMessage ?? message)
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      status = HttpStatus.BAD_REQUEST
      code = 'DATABASE_ERROR'
      message = this.handlePrismaError(exception)
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST
      code = 'VALIDATION_ERROR'
      message = 'Invalid data provided'
    } else if (exception instanceof Error) {
      message = exception.message
    }

    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `Unhandled exception: ${exception instanceof Error ? exception.message : exception}`,
        exception instanceof Error ? exception.stack : undefined,
      )
    }

    response.status(status).json({
      success: false,
      error: {
        code,
        message,
        ...(status === HttpStatus.TOO_MANY_REQUESTS
          ? { retryAfter: 60 }
          : {}),
      },
    })
  }

  private mapStatusToCode(status: number): string {
    const map: Record<number, string> = {
      400: 'VALIDATION_ERROR',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      413: 'MEDIA_TOO_LARGE',
      429: 'RATE_LIMIT_EXCEEDED',
      502: 'THREADS_API_ERROR',
      503: 'SERVICE_UNAVAILABLE',
    }
    return map[status] || 'INTERNAL_ERROR'
  }

  private handlePrismaError(
    error: Prisma.PrismaClientKnownRequestError,
  ): string {
    switch (error.code) {
      case 'P2002':
        return 'A record with this value already exists'
      case 'P2025':
        return 'Record not found'
      case 'P2003':
        return 'Referenced record not found'
      default:
        return `Database error: ${error.message}`
    }
  }
}
