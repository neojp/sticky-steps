// Tiny static server for the demo and the test: node scripts/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath( new URL( '..', import.meta.url ) );
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

export function serve( port = 0 ) {
	const server = createServer( async ( req, res ) => {
		const path = normalize( decodeURIComponent( new URL( req.url, 'http://x' ).pathname ) );
		const file = join( root, path.endsWith( '/' ) ? path + 'index.html' : path );
		if ( ! file.startsWith( root ) ) {
			res.writeHead( 403 ).end();
			return;
		}
		try {
			const body = await readFile( file );
			res.writeHead( 200, { 'content-type': types[ extname( file ) ] || 'application/octet-stream' } ).end( body );
		} catch {
			res.writeHead( 404 ).end( 'Not found' );
		}
	} );
	return new Promise( ( resolve ) => server.listen( port, '127.0.0.1', () => resolve( server ) ) );
}

if ( process.argv[ 1 ] === fileURLToPath( import.meta.url ) ) {
	const server = await serve( Number( process.argv[ 2 ] ) || 8080 );
	console.log( `Demo: http://127.0.0.1:${ server.address().port }/demo/` );
}
