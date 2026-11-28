// @ts-nocheck
const { Connection } = require('../src/openeo.js');

describe('Listing all resources', () => {
	function mockConnection() {
		const con = new Connection('https://openeo.example');
		con.requests = [];
		con._get = async (path, query) => {
			con.requests.push({path, query: Object.assign({}, query)});
			return {data: {processes: [], collections: [], links: []}};
		};
		return con;
	}

	test('listProcesses requests all processes, not only the first page', async () => {
		const con = mockConnection();
		await con.listProcesses();
		expect(con.requests).toHaveLength(1);
		expect(con.requests[0].path).toBe('/processes');
		expect(con.requests[0].query).not.toHaveProperty('limit');
	});

	test('listCollections requests all collections', async () => {
		const con = mockConnection();
		await con.listCollections();
		expect(con.requests).toHaveLength(1);
		expect(con.requests[0].query).not.toHaveProperty('limit');
	});
});
