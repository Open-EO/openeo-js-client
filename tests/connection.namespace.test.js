// @ts-nocheck
const { Connection } = require('../src/openeo');

describe('Connection namespace normalisation', () => {
	// Records the requested paths instead of sending requests
	const fakeConnection = () => {
		const con = new Connection('https://example.org/openeo/1.2.0');
		const paths = [];
		con._get = async (path) => {
			paths.push(path);
			if (path.endsWith('/CORSAcompression')) {
				return {data: {id: 'CORSAcompression', parameters: [], returns: {schema: {type: 'object'}}}};
			}
			return {data: {processes: [{id: 'CORSAcompression', parameters: [], returns: {schema: {type: 'object'}}}], links: []}};
		};
		return {con, paths};
	};

	test('namespace with @ (EGI Check-in) is not truncated when given as shareable URL', async () => {
		const {con, paths} = fakeConnection();
		// Example from https://github.com/Open-EO/openeo-js-client/issues/60
		const namespace = 'u:63d26122aec1fc5ae2c16a045570e4d90e89fb3a51081c0d9d6047c270f72940@egi.eu';
		const sharedUrl = 'https://openeo.vito.be/openeo/processes/' + namespace + '/CORSAcompression';

		const list = await con.listProcesses(sharedUrl);
		expect(list.processes.map(p => p.id)).toEqual(['CORSAcompression']);

		const process = await con.describeProcess('CORSAcompression', sharedUrl);
		expect(process.id).toBe('CORSAcompression');

		expect(paths).toEqual([
			'/processes/' + namespace,
			'/processes/' + namespace + '/CORSAcompression'
		]);
	});

	test('previously working namespaces keep working', async () => {
		const {con, paths} = fakeConnection();
		await con.listProcesses('https://example.org/processes/@m.mohr');
		await con.listProcesses('https://example.org/processes/vito/');
		await con.listProcesses('vito');
		expect(paths).toEqual([
			'/processes/@m.mohr',
			'/processes/vito',
			'/processes/vito'
		]);
	});
});
