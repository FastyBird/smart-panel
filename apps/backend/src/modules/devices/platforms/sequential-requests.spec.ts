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
		jest.spyOn(Date, 'now').mockImplementation(() => time);
	});
	afterEach(() => jest.restoreAllMocks());

	it('declares a time for every request, limited to what a client waits for', () => {
		expect(sequentialCommandTimeoutMs(5_000, 0)).toBe(0);
		expect(sequentialCommandTimeoutMs(5_000, 3)).toBe(15_000);
		expect(sequentialCommandTimeoutMs(5_000, 30)).toBe(MAX_SEQUENTIAL_COMMAND_MS);
		expect(sequentialCommandTimeoutMs(120_000, 1)).toBe(MAX_SEQUENTIAL_COMMAND_MS);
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

	it('sends a request that cannot be shortened only when it fits as a whole', async () => {
		const requests = new SequentialRequests(10_000, 20_000, true);

		await requests.send(take(9_000, succeed));
		await requests.send(take(2_000, succeed));

		await expect(requests.send(take(1, succeed))).resolves.toBe(false);
		expect(limits).toEqual([10_000, 10_000]);

		// The only request of a command does not have to fit into its time limit.
		await expect(new SequentialRequests(60_000, 20_000, true).send(take(1, succeed))).resolves.toBe(true);
	});

	it.each([
		['sends', 9_999, 1],
		['does not send', 10_001, 0],
	])('%s a first request that cannot be shortened after %i ms of preparation', async (_label, preparation, sent) => {
		const requests = new SequentialRequests(10_000, 20_000, true);
		time += preparation;

		await expect(requests.send(take(1, succeed))).resolves.toBe(sent === 1);
		expect(limits).toHaveLength(sent);
	});
});
