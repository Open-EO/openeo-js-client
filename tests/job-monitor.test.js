// @ts-nocheck
const Job = require('../src/job.js');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function fakeConnection(jobHandler) {
	return {
		capabilities: () => ({hasFeature: feature => feature === 'describeJob' || feature === 'debugJob'}),
		_get: async (path) => {
			if (path.endsWith('/logs')) {
				return {data: {logs: [], links: []}};
			}
			return jobHandler();
		}
	};
}

describe('Job.monitorJob', () => {
	test('a transient back-end error is reported to the callback and monitoring continues', async () => {
		let requests = 0;
		const connection = fakeConnection(async () => {
			requests++;
			if (requests === 2) {
				throw new Error('transient back-end error');
			}
			return {data: {id: 'job1', status: requests >= 3 ? 'finished' : 'running', links: []}};
		});
		const job = new Job(connection, 'job1');
		job.status = 'created';
		job.lastRefreshTime = 0;

		const events = [];
		const stop = job.monitorJob((j, logs, error) => {
			events.push({status: j.status, error: error ? error.message : null});
		}, 1);

		// t=0: running, t=1s: error, t=2s: finished (monitoring stops by itself)
		await sleep(3500);
		stop();

		expect(events).toEqual([
			{status: 'running', error: null},
			{status: 'running', error: 'transient back-end error'},
			{status: 'finished', error: null}
		]);
	}, 10000);

	test('slow requests do not overlap', async () => {
		let concurrent = 0;
		let maxConcurrent = 0;
		const connection = fakeConnection(async () => {
			concurrent++;
			maxConcurrent = Math.max(maxConcurrent, concurrent);
			await sleep(1500);
			concurrent--;
			return {data: {id: 'job1', status: 'running', links: []}};
		});
		const job = new Job(connection, 'job1');
		job.status = 'created';
		job.lastRefreshTime = 0;

		const stop = job.monitorJob(() => {}, 1);
		await sleep(3600);
		stop();

		expect(maxConcurrent).toBe(1);
	}, 10000);

	test('stopping prevents further callbacks from in-flight requests', async () => {
		const connection = fakeConnection(async () => {
			await sleep(300);
			return {data: {id: 'job1', status: 'running', links: []}};
		});
		const job = new Job(connection, 'job1');
		job.status = 'created';
		job.lastRefreshTime = 0;

		const events = [];
		const stop = job.monitorJob((j) => events.push(j.status), 1);
		await sleep(100);
		stop();
		await sleep(600);

		expect(events).toEqual([]);
	}, 10000);
});
