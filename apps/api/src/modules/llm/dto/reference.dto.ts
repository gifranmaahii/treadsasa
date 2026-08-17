import { IsString, IsOptional, IsIn, MaxLength } from 'class-validator'

export class AnalyzeReferenceDto {
  @IsIn(['markdown', 'csv', 'url'])
  type: 'markdown' | 'csv' | 'url'

  @IsOptional()
  @IsString()
  content?: string

  @IsOptional()
  @IsString()
  @MaxLength(500)
  url?: string

  @IsOptional()
  @IsString()
  accountId?: string

  @IsOptional()
  @IsString()
  personaId?: string
}

export class AnalyzeThreadsProfileDto {
  @IsString()
  @MaxLength(500)
  url: string

  @IsOptional()
  @IsString()
  accountId?: string
}

export class AnalyzeTrendDto {
  @IsString()
  @MaxLength(50_000)
  content: string
}
