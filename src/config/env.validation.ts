import { plainToInstance, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
  validateSync,
} from 'class-validator';

export enum NodeEnvironment {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

export class EnvironmentVariables {
  @IsEnum(NodeEnvironment)
  NODE_ENV: NodeEnvironment = NodeEnvironment.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  @IsString()
  @Matches(/^postgres(?:ql)?:\/\/\S+$/, {
    message: 'DATABASE_URL must be a PostgreSQL connection string',
  })
  DATABASE_URL!: string;

  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  @IsString()
  @MinLength(32, {
    message: 'JWT_ACCESS_SECRET must be at least 32 characters',
  })
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @MinLength(1)
  JWT_ISSUER = 'dili-api';

  @IsString()
  @MinLength(1)
  JWT_AUDIENCE = 'dili-clients';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  JWT_ACCESS_TTL_MINUTES = 15;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  REFRESH_TOKEN_TTL_DAYS = 30;

  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(15)
  BCRYPT_ROUNDS = 12;

  @ValidateIf(
    (env: EnvironmentVariables) => env.NODE_ENV === NodeEnvironment.Production,
  )
  @IsString()
  @IsNotEmpty({ message: 'GOOGLE_CLIENT_IDS is required in production' })
  GOOGLE_CLIENT_IDS?: string;

  @ValidateIf(
    (env: EnvironmentVariables) => env.NODE_ENV === NodeEnvironment.Production,
  )
  @IsString()
  @IsNotEmpty({ message: 'APPLE_CLIENT_IDS is required in production' })
  APPLE_CLIENT_IDS?: string;
}

export function validateEnvironment(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    exposeDefaultValues: true,
  });
  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    const details = errors
      .map((error) => Object.values(error.constraints ?? {}).join(', '))
      .join('; ');

    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return validatedConfig;
}
