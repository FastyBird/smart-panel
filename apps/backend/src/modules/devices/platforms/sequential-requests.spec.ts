import { performance } from 'node:perf_hooks';

import { MAX_SEQUENTIAL_COMMAND_MS, SequentialRequests, sequentialCommandTimeoutMs } from './sequential-requests';

describe('sequential requests of one command', () => {
	let time = 0;
	const limits: number[] = [];
	const take =
		<T>(duration: number, answer: () => Promise<T>) =>
		(timeoutMs: number) => {
			limits.push(timeoutMs);
			time += duration;
			return answer();
		};
	const succeed = () => Promise.resolve(true);

	beforeEach(() => {
		time = 1_000_000;
		limits.length = 0;
		jest.spyOn(performance, 'now').mockImplementation(() => time);
	});
	afterEach(() => jest.restoreAllMocks());

	it('declares a time for every request, limited to what a client waits for', () => {
		expect(sequentialCommandTimeoutMs(5_000, 0)).toBe(0);
		expect(sequentialCommandTimeoutMs(5_000, 3)).toBe(15_000);
		expect(sequentialCommandTimeoutMs(5_000, 30)).toBe(MAX_SEQUENTIAL_COMMAND_MS);
		expect(sequentialCommandTimeoutMs(120_000, 1)).toBe(MAX_SEQUENTIAL_COMMAND_MS);
		expect(sequentialCommandTimeoutMs(5_000, 1, 3_000)).toBe(8_000);
		expect(sequentialCommandTimeoutMs(5_000, 0, 3_000)).toBe(0);
	});

	it('goes on after slow and refused requests and gives the last one only the time that is left', async () => {
		const requests = new SequentialRequests(10_000, 20_000);

		await expect(requests.send(take(9_000, () => Promise.resolve(false)))).resolves.toBe(false);
		await expect(requests.send(take(9_000, () => Promise.reject(new Error('refused'))))).rejects.toThrow('refused');
		await expect(requests.send(take(1_500, succeed))).resolves.toBe(true);

		expect(limits).toEqual([10_000, 10_000, 2_000]);
	});

	it.each([
		['answered with a failure', () => Promise.resolve(false)],
		['threw', () => Promise.reject(new Error('timeout'))],
	])('stops after a request that ran into its limit and %s', async (_label, answer) => {
		const requests = new SequentialRequests(5_000, 20_000);

		await requests.send(take(4_999, answer)).catch(() => undefined);

		await expect(requests.send(take(1, succeed))).resolves.toBe(false);
		expect(limits).toHaveLength(1);
	});

	it('does not depend on the time of day, which can be set back during a command', async () => {
		const requests = new SequentialRequests(5_000, 8_000);
		await requests.send(take(4_000, succeed));
		jest.spyOn(Date, 'now').mockReturnValue(0);

		await requests.send(take(5_000, () => Promise.resolve(false)));

		expect(limits).toEqual([5_000, 4_000]);
		await expect(requests.send(take(1, succeed))).resolves.toBe(false);
	});

	it('does not take a success for a missing answer, however long it needed', async () => {
		const requests = new SequentialRequests(5_000, 20_000);

		await requests.send(take(6_000, succeed));

		await expect(requests.send(take(1, succeed))).resolves.toBe(true);
	});

	it('stops when the time of the whole command is used up', async () => {
		const requests = new SequentialRequests(10_000, 20_000);

		await requests.send(take(9_900, succeed));
		await requests.send(take(9_900, succeed));

		await expect(requests.send(take(1, succeed))).resolves.toBe(false);
		expect(limits).toHaveLength(2);
	});

	it('sends a request that cannot be shortened only when it fits as a whole, give or take a second', async () => {
		const requests = new SequentialRequests(10_000, 20_000, true);

		await requests.send(take(9_000, succeed));
		await requests.send(take(2_001, succeed));

		await expect(requests.send(take(1, succeed))).resolves.toBe(false);
		expect(limits).toEqual([10_000, 10_000]);
	});

	it.each([
		['sends', 6_000, 1],
		['does not send', 6_001, 0],
	])('%s a first request that cannot be shortened after %i ms of preparation', async (_label, preparation, sent) => {
		const requests = new SequentialRequests(10_000, 15_000, true);
		time += preparation;

		await expect(requests.send(take(1, succeed))).resolves.toBe(sent === 1);
		expect(limits).toHaveLength(sent);
	});
});
