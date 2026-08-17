import { IsString, IsOptional, IsIn, MaxLength } from 'class-validator'

export interface GenerateDraftDto {
  topic: string
  tone?: string
  length?: string
  context?: string
  accountId?: string
}

export class GenerateDraftBodyDto implements GenerateDraftDto {
  @IsString()
  @MaxLength(1000)
  topic: string

  @IsOptional()
  @IsString()
  tone?: string

  @IsOptional()
  @IsIn(['short', 'medium', 'long'])
  length?: string

  @IsOptional()
  @IsString()
  context?: string

  @IsOptional()
  @IsString()
  accountId?: string
}
