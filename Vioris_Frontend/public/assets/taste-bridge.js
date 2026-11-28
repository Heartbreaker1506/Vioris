import fx from './effects/fx.js';
import dg from './diagrams/diagram.js';

window.__VIORIS_TASTE_KIT__ = { fx, dg };
window.dispatchEvent(new CustomEvent('vioris-taste-kit-ready'));
