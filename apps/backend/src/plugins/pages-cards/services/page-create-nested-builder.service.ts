import { validate } from 'class-validator';
import { Repository } from 'typeorm';
import { DataSource as OrmDataSource } from 'typeorm/data-source/DataSource';

import { Injectable } from '@nestjs/common';

import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { CreatePageDto } from '../../../modules/dashboard/dto/create-page.dto';
import { IPageNestedCreateBuilder } from '../../../modules/dashboard/entities/dashboard.relations';
import { CreateCardDto } from '../dto/create-card.dto';
import { CreateCardsPageDto } from '../dto/create-page.dto';
import { CardEntity, CardsPageEntity } from '../entities/pages-cards.entity';
import { PAGES_CARDS_PLUGIN_NAME, PAGES_CARDS_TYPE } from '../pages-cards.constants';
import { PagesCardsValidationException } from '../pages-cards.exceptions';

@Injectable()
export class CardsPageNestedBuilderService implements IPageNestedCreateBuilder {
	private readonly logger: ExtensionLoggerService = createExtensionLogger(
		PAGES_CARDS_PLUGIN_NAME,
		'CardsPageNestedBuilderService',
	);

	constructor(private readonly dataSource: OrmDataSource) {}

	supports(dto: CreatePageDto): boolean {
		return dto.type === PAGES_CARDS_TYPE;
	}

	async build(dto: CreateCardsPageDto, page: CardsPageEntity): Promise<void> {
		const dtoInstance = await this.validateDto<CreateCardsPageDto>(CreateCardsPageDto, dto);

		page['cards'] = (dtoInstance.cards || []).map((createCardDto: CreateCardDto) => {
			const cardRepository: Repository<CardEntity> = this.dataSource.getRepository(CardEntity);

			return cardRepository.create(toInstance(CardEntity, { ...createCardDto, page: page.id }));
		});
	}

	private async validateDto<T extends object>(DtoClass: new () => T, dto: any): Promise<T> {
		const dtoInstance = toInstance(DtoClass, dto, {
			excludeExtraneousValues: false,
		});

		const errors = await validate(dtoInstance, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length > 0) {
			this.logger.error(`[PAGES CARDS][NESTED BUILDER SERVICE] ${describeValidationErrors(errors)}`);

			throw new PagesCardsValidationException('Provided card data are invalid.');
		}

		return dtoInstance;
	}
}
