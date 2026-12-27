// @ts-nocheck
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const Environment = require('../src/node.js');

describe('Node downloadResults', () => {
	let targetFolder;

	beforeEach(() => {
		targetFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'openeo-download-'));
	});

	afterEach(() => {
		fs.rmSync(targetFolder, {recursive: true, force: true});
	});

	// Serves the given contents per URL as a stream, like Connection.download does in Node
	const fakeConnection = (contents) => ({
		download: async (url) => Readable.from([contents[url]])
	});

	test('assets with the same file name do not overwrite each other', async () => {
		const con = fakeConnection({
			'https://example.com/tile1/data.tif': 'TILE-ONE',
			'https://example.com/tile2/data.tif': 'TILE-TWO'
		});
		const files = await Environment.downloadResults(con, [
			{href: 'https://example.com/tile1/data.tif'},
			{href: 'https://example.com/tile2/data.tif'}
		], targetFolder);
		expect(files).toHaveLength(2);
		expect(new Set(files).size).toBe(2);
		const downloaded = files.map(file => fs.readFileSync(file, 'utf8')).sort();
		expect(downloaded).toEqual(['TILE-ONE', 'TILE-TWO']);
	});

	test('rejects instead of hanging when the download stream fails', async () => {
		const con = {
			download: async () => new Readable({
				read() {
					this.push('PARTIAL');
					this.destroy(new Error('connection dropped'));
				}
			})
		};
		await expect(Environment.downloadResults(con, [
			{href: 'https://example.com/result.tif'}
		], targetFolder)).rejects.toThrow('connection dropped');
	});

	test('rejects instead of crashing when the file cannot be written', async () => {
		const con = fakeConnection({'https://example.com/result.tif': 'DATA'});
		const missingFolder = path.join(targetFolder, 'does-not-exist');
		await expect(Environment.downloadResults(con, [
			{href: 'https://example.com/result.tif'}
		], missingFolder)).rejects.toThrow(/ENOENT/);
	});
});
