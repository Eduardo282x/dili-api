import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsObject,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { UserRole } from '../../generated/prisma/enums';
import { DeviceInfoDto } from './device-info.dto';

export class CompleteSocialRegistrationDto {
  @IsString()
  @IsNotEmpty()
  registrationToken!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  firstName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  lastName!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(30)
  nationalId!: string;

  @IsString()
  @MinLength(7)
  @MaxLength(30)
  phone!: string;

  @IsIn([UserRole.passenger, UserRole.driver], {
    message: 'role must be passenger or driver',
  })
  role!: Extract<UserRole, 'passenger' | 'driver'>;

  @IsObject()
  @ValidateNested()
  @Type(() => DeviceInfoDto)
  device!: DeviceInfoDto;
}
