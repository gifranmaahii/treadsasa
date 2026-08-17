import {
  IsString,
  IsOptional,
  IsBoolean,
  IsIn,
  IsArray,
  IsUrl,
  MaxLength,
  IsInt,
  Min,
  Max,
  IsObject,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator'
import { Type } from 'class-transformer'
import { GOAL_KEYS } from '../goals'

export const PERSONA_TYPES = [
  'founder',
  'company',
  'influencer',
  'reviewer',
  'other',
] as const

export type PersonaType = (typeof PERSONA_TYPES)[number]

export class CtaLinkDto {
  @IsString()
  @MaxLength(120)
  title: string

  /** Wajib kecuali type='bio' (CTA bio = nama produk/jasa tanpa URL, link diarahkan ke bio profile) */
  @IsOptional()
  @IsUrl({ require_protocol: true })
  @MaxLength(500)
  url?: string

  /** affiliate · sponsor · own · bio — HANYA metadata; Threads tidak punya hashtag, tipe tidak menghasilkan tagar/topic apa pun */
  @IsOptional()
  @IsIn(['affiliate', 'sponsor', 'own', 'bio'])
  type?: string
}

export class CreatePersonaDto {
  @IsString()
  @MaxLength(80)
  displayName: string

  @IsOptional()
  @IsString()
  @IsIn(PERSONA_TYPES)
  personaType?: string

  @IsOptional()
  @IsString()
  @MaxLength(200)
  niche?: string

  @IsOptional()
  @IsString()
  @MaxLength(300)
  voiceStyle?: string

  @IsOptional()
  @IsString()
  @MaxLength(500)
  bio?: string

  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string

  @IsOptional()
  @IsObject()
  targetAudience?: Record<string, unknown>

  @IsOptional()
  @IsBoolean()
  isActive?: boolean

  @IsOptional()
  @IsString()
  accountId?: string

  @IsOptional()
  @IsArray()
  @IsIn(GOAL_KEYS, { each: true })
  @ArrayMaxSize(6)
  goals?: string[]

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CtaLinkDto)
  links?: CtaLinkDto[]
}

export class UpdatePersonaDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  displayName?: string

  @IsOptional()
  @IsString()
  @IsIn(PERSONA_TYPES)
  personaType?: string

  @IsOptional()
  @IsString()
  @MaxLength(200)
  niche?: string

  @IsOptional()
  @IsString()
  @MaxLength(300)
  voiceStyle?: string

  @IsOptional()
  @IsString()
  @MaxLength(500)
  bio?: string

  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string

  @IsOptional()
  @IsObject()
  targetAudience?: Record<string, unknown>

  @IsOptional()
  @IsBoolean()
  isActive?: boolean

  @IsOptional()
  @IsString()
  accountId?: string

  @IsOptional()
  @IsString()
  learningNotes?: string

  @IsOptional()
  @IsObject()
  trendNote?: Record<string, unknown> | null

  @IsOptional()
  @IsIn([3, 7, 14])
  trendTtlDays?: number

  @IsOptional()
  @IsArray()
  @IsIn(GOAL_KEYS, { each: true })
  @ArrayMaxSize(6)
  goals?: string[]

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CtaLinkDto)
  links?: CtaLinkDto[]
}

export class GeneratePersonaDto {
  @IsString()
  personaId: string

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3)
  count?: number

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  topic?: string
}
