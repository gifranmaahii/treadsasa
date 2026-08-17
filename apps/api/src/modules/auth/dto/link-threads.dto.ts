import { IsString, IsOptional, IsNumber } from 'class-validator'

export class LinkThreadsDto {
  @IsString()
  accessToken: string

  @IsOptional()
  @IsString()
  refreshToken?: string

  @IsString()
  threadsId: string

  @IsOptional()
  @IsNumber()
  expiresAt?: number

  @IsOptional()
  @IsString()
  username?: string

  @IsOptional()
  @IsString()
  name?: string

  @IsOptional()
  @IsString()
  image?: string
}
