// Walk-through test against the demo page, in Chromium:
//   npm test
// Needs Playwright (devDependency) and its Chromium: npx playwright install chromium
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { serve } from '../scripts/serve.mjs';

const { chromium } = createRequire( import.meta.url )( 'playwright' );

const server = await serve();
const url = `http://127.0.0.1:${ server.address().port }/demo/`;
const browser = await chromium.launch();
let failed = 0;

for ( const [ width, height, scale ] of [ [ 1440, 900, 1 ], [ 1366, 768, 1.25 ] ] ) {
	const page = await ( await browser.newContext( { viewport: { width, height }, deviceScaleFactor: scale } ) ).newPage();
	const errors = [];
	page.on( 'pageerror', ( e ) => errors.push( e.message ) );
	await page.goto( url );
	await page.mouse.move( width * 0.75, height / 2 );

	// Index of the step centered below the header, or null
	const current = () =>
		page.evaluate( () => {
			const root = document.querySelector( '[data-sticky-steps]' );
			const top = parseFloat( getComputedStyle( root.querySelector( '[data-sticky-pin]' ) ).top ) || 0;
			const mid = top + ( innerHeight - top ) / 2;
			const i = [ ...root.querySelectorAll( '[data-step]' ) ].findIndex( ( s ) => {
				const r = s.getBoundingClientRect();
				return Math.abs( r.top + r.height / 2 - mid ) <= 3;
			} );
			return i < 0 ? null : i;
		} );
	const swipe = async ( px ) => {
		for ( let i = 0; i < Math.round( Math.abs( px ) / 15 ); i++ ) {
			await page.mouse.wheel( 0, Math.sign( px ) * 15 );
			await page.waitForTimeout( 16 );
		}
	};
	const blockTop = await page.evaluate( () => document.querySelector( '[data-sticky-steps]' ).getBoundingClientRect().top + scrollY );
	await page.evaluate( ( y ) => scrollTo( { top: y, behavior: 'instant' } ), blockTop - 80 - 700 ); // outside the entry zone (60% of the screen)
	await page.waitForTimeout( 800 );

	const checks = [
		[ 'swipe in from above', () => swipe( 450 ), 0 ],
		[ 'wheel notch down', () => page.mouse.wheel( 0, 100 ), 1 ],
		[ 'short swipe down', () => swipe( 45 ), 2 ],
		[ 'wheel notch up', () => page.mouse.wheel( 0, -100 ), 1 ],
		[ 'short swipe up', () => swipe( -45 ), 0 ],
		[ 'click dot 4', () => page.click( '[data-dot-button="3"]' ), 3 ],
		[ 'wheel notch down (leave)', () => page.mouse.wheel( 0, 100 ), null ],
		[ 'wheel notch up (back in)', () => page.mouse.wheel( 0, -100 ), 3 ],
		[ 'click dot 1', () => page.click( '[data-dot-button="0"]' ), 0 ],
	];
	for ( const [ label, act, want ] of checks ) {
		await act();
		await page.waitForTimeout( 1500 );
		const got = await current();
		const ok = got === want;
		failed += ok ? 0 : 1;
		console.log( `${ ok ? 'ok  ' : 'FAIL' } ${ width }x${ height}@${ scale } ${ label }: ${ got } (want ${ want })` );
	}

	// Clicking a dot lights only that dot on the way
	await page.evaluate( () => {
		window.__seen = [];
		const f = () => {
			const s = document.querySelector( '[data-sticky-steps]' ).getAttribute( 'data-active-step' );
			if ( window.__seen.at( -1 ) !== s ) {
				window.__seen.push( s );
			}
			window.__raf = requestAnimationFrame( f );
		};
		f();
	} );
	await page.click( '[data-dot-button="3"]' );
	await page.waitForTimeout( 1500 );
	const seen = await page.evaluate( () => ( cancelAnimationFrame( window.__raf ), window.__seen.join( ',' ) ) );
	const dotOk = seen === '0,3';
	failed += dotOk ? 0 : 1;
	console.log( `${ dotOk ? 'ok  ' : 'FAIL' } ${ width }x${ height }@${ scale } dot click active steps seen: ${ seen } (want 0,3)` );

	// The header grows without any scrolling or window resize: the ResizeObserver
	// must pick up the new offset, so a dot click centers the step below the new header
	await page.evaluate( () => document.querySelector( '.sticky-steps' ).style.setProperty( '--sticky-steps-offset', '160px' ) );
	await page.waitForTimeout( 300 );
	await page.click( '[data-dot-button="1"]' );
	await page.waitForTimeout( 1500 );
	const afterOffset = await current();
	const offsetOk = afterOffset === 1;
	failed += offsetOk ? 0 : 1;
	console.log( `${ offsetOk ? 'ok  ' : 'FAIL' } ${ width }x${ height }@${ scale } header grows to 160px, click dot 2: ${ afterOffset } (want 1)` );

	assert.deepEqual( errors, [], 'page errors' );
	await page.context().close();
}

await browser.close();
server.close();
if ( failed ) {
	console.error( `${ failed } check(s) failed` );
	process.exit( 1 );
}
console.log( 'all checks passed' );
