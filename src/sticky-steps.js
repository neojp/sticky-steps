/**
 * sticky-steps
 *
 * A scroll story: a pinned (position: sticky) media column next to a column of steps,
 * each one screen tall. Scrolling stays native and free. When a scroll ends between two
 * steps, the page glides to the next step in the direction of the whole scroll, so a
 * single mouse-wheel notch or a short swipe moves exactly one step, and it never pulls
 * back against the user. Scrolling in from above or below settles on the first or last
 * step once it is mostly in view; leaving past either end, nothing pulls the page.
 *
 * Optional pagination dots: buttons that glide to their step. While a dot's glide runs,
 * only that dot is active (the steps passed on the way don't light up).
 *
 * Why not CSS scroll snapping: `scroll-snap-type: y proximity` pulls a short scroll back
 * to the step it started from, so mouse users get stuck, and `mandatory` traps the page
 * inside the block. CSS can't snap by scroll direction.
 *
 * No dependencies. Works with any markup that follows the data attributes below.
 */

const DEFAULTS = {
	// Hooks inside the root element
	stepSelector: '[data-step]',
	pinSelector: '[data-sticky-pin]',
	dotSelector: '[data-dot]',
	dotButtonSelector: '[data-dot-button]',

	// Class(es) added to the active dot and step, for utility-class CSS (e.g. Tailwind).
	// The active dot and step also get a `data-active` attribute, and the active dot
	// button gets aria-current="step", so plain CSS needs no class.
	activeClass: '',

	// Only settle while this media query matches (the layout is pinned). Set it to the
	// same breakpoint as the CSS. null = always.
	media: '(min-width: 1024px)',

	// Height covered at the top of the screen (a fixed header). null reads the pinned
	// element's computed `top`, so it always matches the CSS. A number, or a function
	// returning one, overrides it.
	offset: null,

	settleDelay: 150, // ms without scroll events before settling (browsers without scrollend)
	endDelay: 90, // ms after scrollend, so a gesture that carries on cancels the settle
	tolerance: 3, // px: a step this close to the middle counts as reached
	fixUp: 40, // px: a glide that stops this close to its target is corrected exactly
	enterRatio: 0.6, // share of the screen: from this close to the first/last step, settle on it

	smooth: true, // glide with smooth scrolling (always instant for prefers-reduced-motion)

	// Called when the active step changes: onChange(index, { root, source })
	// source: 'scroll' | 'dot' | 'api'
	onChange: null,
};

const USER_INPUT_EVENTS = [ 'wheel', 'touchstart', 'keydown', 'pointerdown' ];

/**
 * Set up one sticky-steps block.
 *
 * @param {Element} root    The block's root element
 * @param {Object}  options See DEFAULTS
 * @return {{ goTo: Function, refresh: Function, destroy: Function, readonly index: number } | null}
 */
export function createStickySteps( root, options = {} ) {
	if ( typeof window === 'undefined' || ! root ) {
		return null;
	}

	const o = { ...DEFAULTS, ...options };
	const steps = Array.from( root.querySelectorAll( o.stepSelector ) );
	if ( ! steps.length ) {
		return null;
	}
	const pin = root.querySelector( o.pinSelector );
	const dots = Array.from( root.querySelectorAll( o.dotSelector ) );
	const dotButtons = Array.from( root.querySelectorAll( o.dotButtonSelector ) );
	const activeClasses = String( o.activeClass || '' ).split( /\s+/ ).filter( Boolean );

	const media = typeof o.media === 'string' ? window.matchMedia( o.media ) : o.media;
	const reduceMotion = window.matchMedia( '(prefers-reduced-motion: reduce)' );
	const supportsScrollEnd = 'onscrollend' in window;
	const controller = new AbortController();
	const listen = { passive: true, signal: controller.signal };

	let top = 0; // px covered at the top of the screen
	let restY = window.scrollY; // where the page last came to rest: direction is measured from here
	let glideTarget = null; // scrollY our own glide is heading to
	let dotJump = null; // index of the clicked dot while the page glides to its step
	let active = -1;
	let timer = null;

	const isOn = () => ! media || media.matches;

	function measureTop() {
		if ( typeof o.offset === 'function' ) {
			top = Number( o.offset() ) || 0;
		} else if ( typeof o.offset === 'number' ) {
			top = o.offset;
		} else {
			top = pin ? parseFloat( window.getComputedStyle( pin ).top ) || 0 : 0;
		}
	}

	// The middle of the screen area below the offset
	function middle() {
		return top + ( window.innerHeight - top ) / 2;
	}

	// For each step, the scrollY that puts its center in the middle of the screen
	function targets() {
		const y = window.scrollY;
		const center = middle();
		return steps.map( ( step ) => {
			const rect = step.getBoundingClientRect();
			return y + rect.top + rect.height / 2 - center;
		} );
	}

	function glideTo( target ) {
		glideTarget = target;
		window.scrollTo( { top: target, behavior: o.smooth && ! reduceMotion.matches ? 'smooth' : 'auto' } );
	}

	function setActive( index, source ) {
		if ( index === active ) {
			return;
		}
		active = index;
		const mark = ( el, on ) => {
			activeClasses.forEach( ( c ) => el.classList.toggle( c, on ) );
			el.toggleAttribute( 'data-active', on );
		};
		steps.forEach( ( step, i ) => mark( step, i === index ) );
		dots.forEach( ( dot, i ) => mark( dot, i === index ) );
		dotButtons.forEach( ( button, i ) => {
			if ( i === index ) {
				button.setAttribute( 'aria-current', 'step' );
			} else {
				button.removeAttribute( 'aria-current' );
			}
		} );
		root.setAttribute( 'data-active-step', String( index ) );
		if ( typeof o.onChange === 'function' ) {
			o.onChange( index, { root, source } );
		}
		root.dispatchEvent( new CustomEvent( 'sticky-steps:change', { detail: { index, source } } ) );
	}

	// The step closest to the middle of the screen
	function track() {
		// A dot was clicked: keep it active while the page glides past the steps in between
		if ( dotJump !== null ) {
			return;
		}
		const center = middle();
		let index = 0;
		let best = Infinity;
		steps.forEach( ( step, i ) => {
			const rect = step.getBoundingClientRect();
			const d = Math.abs( rect.top + rect.height / 2 - center );
			if ( d < best ) {
				best = d;
				index = i;
			}
		} );
		setActive( index, 'scroll' );
	}

	// Glide to a step. Returns false when there's nothing to do.
	function goTo( index, source = 'api' ) {
		const list = targets();
		if ( list[ index ] === undefined ) {
			return false;
		}
		// Already there: nothing to glide, so nothing would release the dot lock
		if ( Math.abs( list[ index ] - window.scrollY ) < 1 ) {
			setActive( index, source );
			return false;
		}
		dotJump = index;
		setActive( index, source );
		glideTo( list[ index ] );
		return true;
	}

	// The user takes over: if our glide was running, it stops here, and the user's
	// scroll is measured from this point
	function userInput( event ) {
		window.clearTimeout( timer );
		// A click on a dot starts with pointerdown: that's the dot's own glide, not the user scrolling
		if ( event && event.target instanceof Element && dotButtons.some( ( b ) => b.contains( event.target ) ) ) {
			return;
		}
		dotJump = null;
		if ( glideTarget !== null ) {
			glideTarget = null;
			restY = window.scrollY;
		}
	}

	function settle() {
		if ( ! isOn() ) {
			glideTarget = null;
			dotJump = null;
			restY = window.scrollY;
			return;
		}

		const y = window.scrollY;

		// Our glide finished: fix the last few pixels (display scaling, rounding)
		if ( glideTarget !== null ) {
			const target = glideTarget;
			glideTarget = null;
			if ( dotJump !== null ) {
				dotJump = null;
				track();
			}
			const off = Math.abs( y - target );
			if ( off > 0.5 && off <= o.fixUp ) {
				window.scrollTo( { top: target, behavior: 'auto' } );
				restY = target;
			} else {
				restY = y;
			}
			return;
		}

		// Direction of the whole scroll since the page last rested, not of its last event
		// (a trackpad's momentum can wobble at the end, and a wheel event can reach the
		// page after the scroll it caused)
		const direction = Math.sign( y - restY );
		restY = y;
		if ( ! direction ) {
			return;
		}

		const list = targets();
		if ( list.some( ( t ) => Math.abs( t - y ) <= o.tolerance ) ) {
			return;
		}

		const first = list[ 0 ];
		const last = list[ list.length - 1 ];
		const reach = ( window.innerHeight - top ) * o.enterRatio;
		let target = null;

		if ( direction > 0 ) {
			if ( y < first ) {
				// Scrolling in from above: settle on the first step once it's mostly in view
				target = y > first - reach ? first : null;
			} else if ( y < last ) {
				// Inside: the next step down, however short the scroll was
				target = Math.min( ...list.filter( ( t ) => t > y ) );
			}
			// Past the last step: let the page scroll on
		} else if ( y > last ) {
			// Scrolling in from below: settle on the last step once it's mostly in view
			target = y < last + reach ? last : null;
		} else if ( y > first ) {
			target = Math.max( ...list.filter( ( t ) => t < y ) );
		}
		// Above the first step going up: let the page scroll on

		if ( target !== null ) {
			glideTo( target );
		}
	}

	function onScroll() {
		// Measured on every scroll, not only on resize: a header can change height
		measureTop();
		track();
		window.clearTimeout( timer );
		if ( ! supportsScrollEnd ) {
			timer = window.setTimeout( settle, o.settleDelay );
		}
	}

	function refresh() {
		measureTop();
		track();
	}

	// Crossing the breakpoint: drop any glide in progress and start fresh
	function reset() {
		window.clearTimeout( timer );
		glideTarget = null;
		dotJump = null;
		restY = window.scrollY;
		refresh();
	}

	// Layout changes that don't resize the window (a banner closing, fonts or images
	// loading, a header changing height) resize the pin or the root: the pin is
	// 100svh minus the offset, and the root is as tall as the steps
	const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver( refresh );

	function destroy() {
		window.clearTimeout( timer );
		controller.abort();
		if ( observer ) {
			observer.disconnect();
		}
	}

	dotButtons.forEach( ( button, i ) => {
		button.addEventListener(
			'click',
			() => {
				const value = Number.parseInt( button.getAttribute( 'data-dot-button' ), 10 );
				goTo( Number.isNaN( value ) ? i : value, 'dot' );
			},
			{ signal: controller.signal }
		);
	} );

	USER_INPUT_EVENTS.forEach( ( type ) => window.addEventListener( type, userInput, listen ) );
	window.addEventListener( 'scroll', onScroll, listen );
	if ( supportsScrollEnd ) {
		// Fires once the user lets go and any momentum or smooth scrolling has stopped
		window.addEventListener(
			'scrollend',
			() => {
				window.clearTimeout( timer );
				timer = window.setTimeout( settle, o.endDelay );
			},
			listen
		);
	}
	if ( observer ) {
		observer.observe( root );
		if ( pin ) {
			observer.observe( pin );
		}
	} else {
		window.addEventListener( 'resize', refresh, listen );
	}
	if ( media && typeof media.addEventListener === 'function' ) {
		media.addEventListener( 'change', reset, { signal: controller.signal } );
	}
	refresh();

	return {
		goTo: ( index ) => goTo( index, 'api' ),
		refresh,
		destroy,
		get index() {
			return active;
		},
	};
}

/**
 * Set up every block on the page that matches a selector.
 *
 * @param {string} selector Root selector (default `[data-sticky-steps]`)
 * @param {Object} options  See DEFAULTS
 * @return {Array} The controllers (blocks without steps are skipped)
 */
export function initStickySteps( selector = '[data-sticky-steps]', options = {} ) {
	if ( typeof document === 'undefined' ) {
		return [];
	}
	return Array.from( document.querySelectorAll( selector ) )
		.map( ( root ) => createStickySteps( root, options ) )
		.filter( Boolean );
}

export { DEFAULTS };
