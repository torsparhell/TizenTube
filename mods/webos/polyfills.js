// Tor: LG (webOS). Eldre LG-TVer har gamle nettlesere (webOS 4 = Chromium 53, webOS 3 = Chromium 38).
import 'core-js/stable/array';
import 'core-js/stable/object';
import 'core-js/stable/string';
import 'core-js/stable/number';
import 'core-js/stable/symbol';
import 'core-js/stable/set';
import 'core-js/stable/map';
import 'core-js/stable/weak-map';
import 'core-js/stable/url';
import 'core-js/stable/url-search-params';
import 'core-js/stable/dom-collections';

const element = window.Element && window.Element.prototype;
if (element) {
    if (!element.matches) element.matches = element.webkitMatchesSelector;
    if (!element.closest) element.closest = function (selector) {
        for (let el = this; el && el.nodeType === 1; el = el.parentNode) if (el.matches(selector)) return el;
        return null;
    };
    if (!element.remove) element.remove = function () { if (this.parentNode) this.parentNode.removeChild(this); };
    const node = (value) => typeof value === 'string' ? document.createTextNode(value) : value;
    if (!element.append) element.append = function () {
        for (let i = 0; i < arguments.length; i++) this.appendChild(node(arguments[i]));
    };
    if (!element.prepend) element.prepend = function () {
        const first = this.firstChild;
        for (let i = 0; i < arguments.length; i++) this.insertBefore(node(arguments[i]), first);
    };
}
