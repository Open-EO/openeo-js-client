// @ts-nocheck
const http = require('http');
const { Connection } = require('../src/openeo');

describe('Connection authorization header', () => {
	let backend;
	let otherOrigin;
	let backendRequests;
	let otherRequests;

	const startServer = (handler) => new Promise((resolve) => {
		const server = http.createServer((req, res) => {
			// Allow requests from the jsdom test environment as well
			res.setHeader('Access-Control-Allow-Origin', '*');
			res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
			if (req.method === 'OPTIONS') {
				res.writeHead(204);
				res.end();
				return;
			}
			handler(req, res);
		});
		server.listen(0, '127.0.0.1', () => resolve(server));
	});

	const json = (res, data) => {
		res.writeHead(200, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify(data));
	};

	beforeEach(async () => {
		backendRequests = [];
		otherRequests = [];
		otherOrigin = await startServer((req, res) => {
			otherRequests.push({ url: req.url, authorization: req.headers.authorization || null });
			json(res, { jobs: [{ id: 'job-2' }], links: [] });
		});
		backend = await startServer((req, res) => {
			backendRequests.push({ url: req.url, authorization: req.headers.authorization || null });
			if (req.url === '/') {
				json(res, {
					api_version: '1.2.0',
					backend_version: 'test',
					endpoints: [{ path: '/jobs', methods: ['GET'] }],
					links: []
				});
			}
			else if (req.url.startsWith('/jobs')) {
				json(res, {
					jobs: [{ id: 'job-1' }],
					links: [{ rel: 'next', href: `http://127.0.0.1:${otherOrigin.address().port}/jobs?page=2` }]
				});
			}
			else {
				json(res, {});
			}
		});
	});

	afterEach(async () => {
		await Promise.all([
			new Promise((resolve) => backend.close(resolve)),
			new Promise((resolve) => otherOrigin.close(resolve))
		]);
	});

	test('the token is not sent to a different origin when following a next link', async () => {
		const con = new Connection(`http://127.0.0.1:${backend.address().port}`);
		await con.init();
		con.setAuthToken('oidc', 'test-provider', 'secret-token');

		const pages = con.paginateJobs(1);
		const page1 = await pages.nextPage();
		expect(page1.map((job) => job.id)).toEqual(['job-1']);
		// The back-end itself still receives the token
		expect(backendRequests.find((r) => r.url.startsWith('/jobs')).authorization)
			.toContain('secret-token');

		const page2 = await pages.nextPage();
		expect(page2.map((job) => job.id)).toEqual(['job-2']);
		// The different origin must not receive the token
		expect(otherRequests).toHaveLength(1);
		expect(otherRequests[0].authorization).toBeNull();
	});

	test('the token is still sent for an explicitly authorized download', async () => {
		const con = new Connection(`http://127.0.0.1:${backend.address().port}`);
		await con.init();
		con.setAuthToken('oidc', 'test-provider', 'secret-token');

		await con.download(`http://127.0.0.1:${otherOrigin.address().port}/file.tif`, true);
		expect(otherRequests).toHaveLength(1);
		expect(otherRequests[0].authorization).toContain('secret-token');
	});
});
