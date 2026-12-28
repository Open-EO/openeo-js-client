// @ts-nocheck
const http = require('http');
const { OpenEO } = require('../src/openeo');

// A mock back-end that paginates its list responses with rel="next" links,
// as the openEO API requires when pagination is implemented. The server
// applies its own page size, so this also happens when no limit is sent.
describe('list*() pagination', () => {
	let server;
	let con;
	let hits;

	const page = (key, items, next) => ({ [key]: items, links: next ? [{ rel: 'next', href: next }] : [] });

	beforeAll(async () => {
		hits = [];
		server = http.createServer((req, res) => {
			hits.push(req.url);
			res.setHeader('Content-Type', 'application/json');
			const u = req.url;
			if (u === '/') {
				return res.end(JSON.stringify({
					api_version: '1.2.0',
					endpoints: [
						{ path: '/jobs', methods: ['GET'] },
						{ path: '/processes', methods: ['GET'] },
						{ path: '/collections', methods: ['GET'] },
						{ path: '/services', methods: ['GET'] }
					]
				}));
			}
			if (u.startsWith('/jobs')) {
				if (u.includes('page=2')) {
					return res.end(JSON.stringify(page('jobs', [{ id: 'job-3', status: 'finished' }])));
				}
				return res.end(JSON.stringify(page('jobs', [
					{ id: 'job-1', status: 'finished' },
					{ id: 'job-2', status: 'running' }
				], '/jobs?page=2')));
			}
			if (u.startsWith('/processes')) {
				const mk = id => ({ id, description: id, parameters: [], returns: { schema: { type: 'object' } } });
				if (u.includes('page=2')) {
					return res.end(JSON.stringify({ ...page('processes', [mk('save_result')]), namespaces: [] }));
				}
				return res.end(JSON.stringify({ ...page('processes', [mk('load_collection')], '/processes?page=2'), namespaces: [] }));
			}
			if (u.startsWith('/collections')) {
				if (u.includes('page=2')) {
					return res.end(JSON.stringify(page('collections', [{ id: 'COL-B' }])));
				}
				return res.end(JSON.stringify(page('collections', [{ id: 'COL-A' }], '/collections?page=2')));
			}
			if (u.startsWith('/services')) {
				// Broken back-end: the next link points to itself.
				return res.end(JSON.stringify(page('services', [{ id: 'svc-1' }], '/services')));
			}
			res.statusCode = 404;
			return res.end('{}');
		});
		await new Promise(r => server.listen(0, '127.0.0.1', r));
		con = await OpenEO.connectDirect(`http://127.0.0.1:${server.address().port}`);
	});

	afterAll(() => server.close());

	test('listJobs() returns jobs from all pages', async () => {
		const jobs = await con.listJobs();
		expect(jobs.map(j => j.id)).toEqual(['job-1', 'job-2', 'job-3']);
	});

	test('listProcesses() returns processes from all pages and registers them', async () => {
		const procs = await con.listProcesses();
		expect(procs.processes.map(p => p.id)).toEqual(['load_collection', 'save_result']);
		const described = await con.describeProcess('save_result');
		expect(described).not.toBeNull();
		expect(described.id).toBe('save_result');
	});

	test('listCollections() returns collections from all pages', async () => {
		const colls = await con.listCollections();
		expect(colls.collections.map(c => c.id)).toEqual(['COL-A', 'COL-B']);
	});

	test('a cyclic next link throws instead of looping forever', async () => {
		await expect(con.listServices()).rejects.toThrow(/Pagination loop/);
	});
});
