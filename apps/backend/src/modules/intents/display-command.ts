import { AsyncLocalStorage } from 'node:async_hooks';
import { Observable } from 'rxjs';

import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';

import { TokenOwnerType } from '../auth/auth.constants';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard';

// Neither the command's context.display_id nor a scene's source identifies its caller.
// Carry the authenticated principal to creation, then bind it to the record (including expiry
// from the cleanup timer) and bus payload. No new fields on the wire or in time-series storage.
export interface DisplayRecipient {
	displayId: string;
	tokenId: string;
}

const caller = new AsyncLocalStorage<DisplayRecipient>();
export const displayRecipients = new WeakMap<object, DisplayRecipient>();

export function asDisplay<T>(recipient: DisplayRecipient, operation: () => T): T {
	return caller.run(recipient, operation);
}

export function bindDisplayIntent(record: object): void {
	const recipient = caller.getStore();
	if (recipient) displayRecipients.set(record, recipient);
}

@Injectable()
export class DisplayCommandInterceptor implements NestInterceptor {
	intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
		if (context.getType() !== 'http') return next.handle();
		const { auth, method } = context.switchToHttp().getRequest<AuthenticatedRequest>();
		if (method === 'GET' || auth?.type !== 'token' || auth.ownerType !== TokenOwnerType.DISPLAY || !auth.ownerId)
			return next.handle();
		return new Observable((observer) =>
			asDisplay({ displayId: auth.ownerId, tokenId: auth.tokenId }, () => next.handle().subscribe(observer)),
		);
	}
}
