/* Chess2 piece artwork (original SVG), colour palettes and CSS class generation. */
(function () {
  'use strict';
  const BASE = '<path d="M10.5 38.5h24v-2.6c0-1.5-1.2-2.4-2.7-2.4H13.2c-1.5 0-2.7.9-2.7 2.4z"/>';
  const ART = {
    P: '<circle cx="22.5" cy="13" r="5.6"/><path d="M18.2 18.6h8.6l-1.6 3.2c3.6 2.6 5.6 6.6 5.9 11.7H13.9c.3-5.1 2.3-9.1 5.9-11.7z"/>' + BASE,
    R: '<path d="M12.5 9.5h4.2v3.2h3.6V9.5h4.4v3.2h3.6V9.5h4.2v7.2l-3.1 2.6v11.3l3.1 2.9H12.5l3.1-2.9V19.3l-3.1-2.6z"/>' + BASE +
       '<path class="d" fill="none" d="M15.6 19.3h13.8M15.6 30.6h13.8"/>',
    N: '<path d="M14.5 33.5c-.2-4.5 1.6-7.6 4.6-10.4 1.9-1.8 2.9-3.4 2.6-5.4-1.4 1.6-3.4 2.4-5.4 2.1l-2.2 2.3c-1.6.8-3.5-.4-3.3-2.2.5-3.3 2.6-6.2 5.3-8.9l.3-3.6 2.6 2.4 2.1-3.1 1.4 3.4c6.5 1.2 11.5 6.8 12.1 14.3.4 4.6-.3 8.4-1.5 11.1z"/>' + BASE +
       '<circle class="e" cx="17.6" cy="13.8" r="1.3"/><path class="d" fill="none" d="M26 12.5c2.6 2.4 3.9 6 3.6 10.6"/>',
    B: '<circle cx="22.5" cy="7.3" r="2.6"/><path d="M22.5 10.2c-5.7 4.2-8.6 9.4-7.4 14.4l1 2.9h12.8l1-2.9c1.2-5-1.7-10.2-7.4-14.4z"/><path d="M15.2 27.5h14.6l1.3 6H13.9z"/>' + BASE +
       '<path class="d" fill="none" d="M25.4 15.2l-4.6 5.6M19 20.2h7"/>',
    Q: '<circle cx="8.6" cy="12.6" r="2.4"/><circle cx="15.4" cy="9.2" r="2.4"/><circle cx="22.5" cy="7.8" r="2.4"/><circle cx="29.6" cy="9.2" r="2.4"/><circle cx="36.4" cy="12.6" r="2.4"/>' +
       '<path d="M9.4 14.8l4.4 14.6h17.4l4.4-14.6-6.4 8.6-.8-11.6-5.2 10.4-.7-12.4-.7 12.4-5.2-10.4-.8 11.6z"/><path d="M13.8 29.4h17.4l1.3 4.1H12.5z"/>' + BASE,
    K: '<path d="M21 3.8h3v3.6h3.4v2.9H24v3.4h-3v-3.4h-3.4V7.4H21z"/><path d="M22.5 14.6c-2.6 0-4.1 1.6-4.4 3.4-3.7-1.9-9.3-.3-9.3 4.7 0 3.6 2.3 6.4 5.2 9.2h17c2.9-2.8 5.2-5.6 5.2-9.2 0-5-5.6-6.6-9.3-4.7-.3-1.8-1.8-3.4-4.4-3.4z"/><path d="M14 31.9h17l1.3 3.6H12.7z"/>' + BASE +
       '<path class="d" fill="none" d="M22.5 18v13.6M15 26.5h15"/>',
    // Thane: horned war-helm of a northern lord
    T: '<path d="M11.6 21.3c-4.8-1.4-6.8-6.4-5.2-12 1.1 3.8 3.8 6.3 7.6 6.9z"/><path d="M33.4 21.3c4.8-1.4 6.8-6.4 5.2-12-1.1 3.8-3.8 6.3-7.6 6.9z"/>' +
       '<path d="M22.5 10.3c-6.8 0-11.4 4.9-11.4 11.8v11.4h22.8V22.1c0-6.9-4.6-11.8-11.4-11.8z"/>' + BASE +
       '<path class="d" fill="none" d="M22.5 10.6v8.2M15.2 23.6h14.6M17.4 27.6h3.2M24.4 27.6h3.2"/>',
    // Wyvern: winged dragon head
    W: '<path d="M30.8 33.5c1.9-4.3 2.1-8.9.4-13.2l4.3-1.1-3.5-2.3 5.3-2.7-5.9-1.1 2.4-4.6-5.6 2.2c-2.2-1.9-5.3-2.7-8.5-1.9l-6.2 1.6-4.9 5.1 1.6 2.4 4.9-.7c1.9.1 3.1 1.1 3.1 3.1-3.3 3.1-5.4 7.6-5.1 13.2z"/>' + BASE +
       '<circle class="e" cx="19.2" cy="12.9" r="1.3"/><path class="d" fill="none" d="M24 18.5c2.8 1.5 4.3 4.5 4.1 9M12.2 16.6l3.6-.3"/>'
  };

  // fill, stroke, detail
  const PALETTES = {
    classic: [['#f9f9f9', '#1d1d1d', '#1d1d1d'], ['#3d3a37', '#0e0e0e', '#d9d9d9']],
    three: [['#e2483d', '#4a0f0b', '#fde5e2'], ['#3c7be0', '#0c2557', '#e2ecff'], ['#4cae4f', '#0f3b10', '#e6f7e6']],
    four: [['#e2483d', '#4a0f0b', '#fde5e2'], ['#3c7be0', '#0c2557', '#e2ecff'], ['#f1c232', '#5a4200', '#3a2c00'], ['#4cae4f', '#0f3b10', '#e6f7e6']],
    ow: [['#f9f9f9', '#1d1d1d', '#1d1d1d'], ['#d9433a', '#3e0b08', '#ffe3e0'], ['#3a78d6', '#0b234f', '#e2ecff'], ['#9a52d1', '#2e0f45', '#f2e6ff'], ['#8b7a62', '#2b231a', '#efe7da']],
    br: [['#f9f9f9', '#1d1d1d', '#1d1d1d'], ['#e2483d', '#4a0f0b', '#fde5e2'], ['#3c7be0', '#0c2557', '#e2ecff'], ['#4cae4f', '#0f3b10', '#e6f7e6'],
         ['#f1c232', '#5a4200', '#3a2c00'], ['#a259d9', '#2e0f45', '#f2e6ff'], ['#f08a2c', '#5a2b00', '#fff0e0'], ['#2fc3c3', '#0a3d3d', '#e0ffff']],
    dead: ['#a8a6a3', '#4b4a48', '#ecebe9']
  };

  function svg(t, c) {
    const [fill, stroke, detail] = c;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45"><g fill="' + fill + '" stroke="' + stroke +
      '" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">' +
      ART[t].replace(/class="d"/g, 'stroke="' + detail + '" stroke-width="1.3"').replace(/class="e"/g, 'fill="' + stroke + '" stroke="none"') +
      '</g></svg>';
  }

  const cache = {};
  let sheet = null;
  // Returns a CSS class name for piece t in colour c ([fill,stroke,detail])
  function cls(t, c) {
    const key = t + c[0].slice(1);
    if (!cache[key]) {
      if (!sheet) { const el = document.createElement('style'); document.head.appendChild(el); sheet = el.sheet; }
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(t, c));
      sheet.insertRule('.pc-' + key + '{background-image:url("' + url + '")}', sheet.cssRules.length);
      cache[key] = 'pc-' + key;
    }
    return cache[key];
  }
  function img(t, c, size) {
    return '<span class="pc ' + cls(t, c) + '" style="width:' + size + 'px;height:' + size + 'px;display:inline-block;position:relative;flex:none;vertical-align:middle"></span>';
  }

  window.C2Pieces = { svg, cls, img, PALETTES, ART };
})();
