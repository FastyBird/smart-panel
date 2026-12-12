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

	// Mimics `@fastify/static` with `wildcard: true`: files with an ETag and `304` revalidation (no content type), and
	// the not-found filter's SPA fallback (which marks the request) for paths without a file.
	app.get('/*', (request, reply) => {
		const pathname = request.url.split('?')[0];
		const type =
			pathname.endsWith('/') || pathname.endsWith('.html')
				? 'text/html'
				: pathname.endsWith('.js')
					? 'text/javascript'
					: null;

		if (type === null) {
			markAdminHtml(request);

			return reply.type('text/html').send('<!doctype html>');
		}

		if (request.headers['if-none-match'] === '"v1"' || request.headers['if-modified-since'] !== undefined) {
			return reply.code(304).header('etag', '"v1"').send();
		}

		return reply
			.type(type)
			.header('etag', '"v1"')
			.send(type === 'text/html' ? '<!doctype html>' : 'void 0;');
	});
	app.get('/api/v1/thing/', () => ({ ok: true }));
	app.get('/missing.html', (_request, reply) => reply.code(404).type('text/html').send('gone'));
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

		for (const url of ['/other-html', '/json', '/assets/app.js', '/api/v1/thing/', '/missing.html']) {
			const response = await app.inject({ url });

			expect(response.headers['content-security-policy']).toBe("frame-ancestors 'self'");
			expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
		}

		await app.close();
	});

	it('applies the allowlist to a 304 revalidation of the admin page, which has no content type', async () => {
		const app = await build(['http://ha.local:8123']);

		for (const headers of [{ 'if-none-match': '"v1"' }, { 'if-modified-since': new Date().toUTCString() }]) {
			for (const url of ['/', '/index.html']) {
				const response = await app.inject({ url, headers });

				expect(response.statusCode).toBe(304);
				expect(response.headers['content-type']).toBeUndefined();
				expect(response.headers['content-security-policy']).toBe("frame-ancestors 'self' http://ha.local:8123");
				expect(response.headers['x-frame-options']).toBeUndefined();
			}
		}

		const asset = await app.inject({ url: '/assets/app.js', headers: { 'if-none-match': '"v1"' } });

		expect(asset.statusCode).toBe(304);
		expect(asset.headers['content-security-policy']).toBe("frame-ancestors 'self'");
		expect(asset.headers['x-frame-options']).toBe('SAMEORIGIN');

		await app.close();
	});

	it('applies the same policy to HEAD as to GET', async () => {
		const app = await build(['http://ha.local:8123']);

		for (const url of ['/', '/index.html', '/deep/link']) {
			const response = await app.inject({ method: 'HEAD', url });

			expect(response.headers['content-security-policy']).toBe("frame-ancestors 'self' http://ha.local:8123");
			expect(response.headers['x-frame-options']).toBeUndefined();
		}

		const asset = await app.inject({ method: 'HEAD', url: '/assets/app.js' });

		expect(asset.headers['content-security-policy']).toBe("frame-ancestors 'self'");
		expect(asset.headers['x-frame-options']).toBe('SAMEORIGIN');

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
