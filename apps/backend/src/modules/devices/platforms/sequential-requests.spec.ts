import { MAX_SEQUENTIAL_COMMAND_MS, SequentialRequests, sequentialCommandTimeoutMs } from './sequential-requests';

describe('sequential requests of one command', () => {
	let time = 0;
	const take =
		<T>(duration: number, answer: () => Promise<T>) =>
		() => {
			time += duration;
			return answer();
		};

	beforeEach(() => {
		time = 1_000_000;
		jest.spyOn(Date, 'now').mockImplementation(() => time);
	});
	afterEach(() => jest.restoreAllMocks());

	it('declares a time for every request, limited to what a client waits for', () => {
		expect(sequentialCommandTimeoutMs(5_000, 0)).toBe(0);
		expect(sequentialCommandTimeoutMs(5_000, 3)).toBe(15_000);
		expect(sequentialCommandTimeoutMs(5_000, 30)).toBe(MAX_SEQUENTIAL_COMMAND_MS);
		expect(sequentialCommandTimeoutMs(120_000, 1)).toBe(MAX_SEQUENTIAL_COMMAND_MS);
	});

	it('goes on after slow and refused requests', async () => {
		const requests = new SequentialRequests(10_000, 20_000);

		await expect(requests.send(take(9_000, () => Promise.resolve(false)))).resolves.toBe(false);
		expect(requests.canSend()).toBe(true);
		await expect(requests.send(take(9_000, () => Promise.reject(new Error('refused'))))).rejects.toThrow('refused');
		expect(requests.canSend()).toBe(true);
	});

	it.each([
		['answered with a failure', () => Promise.resolve(false)],
		['threw', () => Promise.reject(new Error('timeout'))],
	])('stops after a request that ran into its limit and %s', async (_label, answer) => {
		const requests = new SequentialRequests(5_000, 20_000);

		await requests.send(take(5_000, answer)).catch(() => undefined);

		expect(requests.canSend()).toBe(false);
	});

	it('stops when the time of the whole command is used up', async () => {
		const requests = new SequentialRequests(10_000, 20_000);

		for (let sent = 0; sent < 3; sent++) await requests.send(take(7_000, () => Promise.resolve(true)));

		expect(requests.canSend()).toBe(false);
	});
});
