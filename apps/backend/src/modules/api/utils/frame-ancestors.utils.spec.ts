import Fastify, { FastifyInstance } from 'fastify';

import { AdminFrameAncestorsService } from '../services/admin-frame-ancestors.service';

import { markAdminHtml, registerFrameAncestorsHook } from './frame-ancestors.utils';

const service = (ancestors: string[]): AdminFrameAncestorsService =>
	({
		isEmbeddingEnabled: () => ancestors.length > 0,
		frameAncestorsDirective: (adminHtml: boolean) =>
			`frame-ancestors ${(adminHtml ? ["'self'", ...ancestors] : ["'self'"]).join(' ')}`,
	}) as unknown as AdminFrameAncestorsService;

const build = async (ancestors: string[]): Promise<FastifyInstance> => {
	const app = Fastify();

	registerFrameAncestorsHook(app, service(ancestors));

	app.get('/*', (_request, reply) => reply.type('text/html').send('<!doctype html>'));
	app.get('/marked', (request, reply) => {
		markAdminHtml(request);

		return reply.type('text/html').send('<!doctype html>');
	});
	app.get('/other-html', (_request, reply) => reply.type('text/html').send('<!doctype html>'));
	app.get('/json', () => ({ ok: true }));
	app.get('/with-csp', (_request, reply) =>
		reply.header('content-security-policy', "default-src 'self';").type('text/html').send('x'),
	);
	app.get('/with-frame-ancestors', (_request, reply) =>
		reply.header('content-security-policy', "frame-ancestors 'none'").send('x'),
	);

	await app.ready();

	return app;
};

describe('registerFrameAncestorsHook', () => {
	it('applies the allowlist to admin HTML only and drops X-Frame-Options there', async () => {
		const app = await build(['http://ha.local:8123']);

		for (const url of ['/', '/deep/link', '/marked']) {
			const response = await app.inject({ url });

			expect(response.headers['content-security-policy']).toBe("frame-ancestors 'self' http://ha.local:8123");
			expect(response.headers['x-frame-options']).toBeUndefined();
		}

		for (const url of ['/other-html', '/json']) {
			const response = await app.inject({ url });

			expect(response.headers['content-security-policy']).toBe("frame-ancestors 'self'");
			expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
		}

		await app.close();
	});

	it("keeps X-Frame-Options on admin HTML while the policy is 'self' only", async () => {
		const app = await build([]);
		const response = await app.inject({ url: '/' });

		expect(response.headers['content-security-policy']).toBe("frame-ancestors 'self'");
		expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');

		await app.close();
	});

	it('extends a policy a route set, unless it already has frame-ancestors', async () => {
		const app = await build([]);

		expect((await app.inject({ url: '/with-csp' })).headers['content-security-policy']).toBe(
			"default-src 'self'; frame-ancestors 'self'",
		);
		expect((await app.inject({ url: '/with-frame-ancestors' })).headers['content-security-policy']).toBe(
			"frame-ancestors 'none'",
		);

		await app.close();
	});
});
