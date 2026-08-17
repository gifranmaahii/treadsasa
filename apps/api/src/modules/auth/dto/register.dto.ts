import { IsEmail, IsString, MinLength, IsOptional } from 'class-validator'
import { Transform } from 'class-transformer'

export class RegisterDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.toLowerCase().trim() : value))
  @IsEmail()
  email: string

  @IsString()
  @MinLength(8)
  password: string

  @IsOptional()
  @IsString()
  name?: string
}
