import {
  IsString,
  IsOptional,
  IsBoolean,
  IsInt,
  Min,
  Max,
  IsArray,
  ArrayMaxSize,
  MaxLength,
} from 'class-validator'
import { isValidTime } from '../audience-timing'

export class UpsertAutomationDto {
  @IsString()
  accountId: string

  @IsOptional()
  @IsBoolean()
  enabled?: boolean

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  postsPerDay?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  ctaRate?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  bioRate?: number

  @IsOptional()
  @IsBoolean()
  withImages?: boolean

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(10)
  preferredTimes?: string[]

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string

  @IsOptional()
  @IsString()
  personaId?: string
}

/** Validasi format HH:mm per item — dijalankan di service. */
export function assertValidTimes(times: string[] | undefined) {
  if (!times) return
  for (const t of times) {
    if (!isValidTime(t)) {
      throw new Error(`Invalid preferredTime "${t}" — use HH:mm format`)
    }
  }
}
