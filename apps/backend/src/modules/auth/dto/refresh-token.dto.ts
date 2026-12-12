import { Expose, Type } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, ValidateNested } from 'class-validator';

import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';

@ApiSchema({ name: 'AuthModuleRefreshToken' })
export class RefreshTokenDto {
	@ApiPropertyOptional({
		description:
			'JWT refresh token. Optional for a browser that holds the refresh token in the session cookie set by login; ' +
			'required for every other client.',
		type: 'string',
		example:
			'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDMyfQ.ysGR_iIUp1O2wrUaKzIlr0eKufYUhdNFV156bA_FoFw',
	})
	@Expose()
	@IsOptional()
	@IsNotEmpty({ message: '[{"field":"token","reason":"Token must be a non-empty string."}]' })
	@IsString({ message: '[{"field":"token","reason":"Token must be a non-empty string."}]' })
	token?: string;
}

@ApiSchema({ name: 'AuthModuleReqRefreshToken' })
export class ReqRefreshDto {
	@ApiPropertyOptional({
		description: 'Refresh token data. May be omitted (send `{}`) when the session cookie carries the token.',
		type: () => RefreshTokenDto,
	})
	@Expose()
	@IsOptional()
	@ValidateNested()
	@Type(() => RefreshTokenDto)
	data?: RefreshTokenDto;
}
