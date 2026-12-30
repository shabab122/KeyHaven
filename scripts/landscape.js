// Build a small local SVG from repeatable mountain contours, trees and water.
// No external asset requests are made when someone opens a login form.
export function landscape() {
  let seed = 3502;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const round = Math.round;
  function ridge(points, rough = 0.13) {
    const output = [];
    function split(x, y, X, Y) {
      if (X - x < 7) {
        output.push([x, y]);
        return;
      }
      const mid = round((X + x) / 2);
      const h = round((y + Y) / 2 + (rand() - 0.5) * rough * (X - x));
      split(x, y, mid, h);
      split(mid, h, X, Y);
    }
    for (let i = 1; i < points.length; i++) split(...points[i - 1], ...points[i]);
    return [...output, points.at(-1)];
  }
  function hill(points, color, trees = 0) {
    const pts = ridge(points);
    let p =
      '<path fill="' + color + '" d="M' + pts.map((a) => a.join(' ')).join('L') + 'V1200H-20Z"/>';
    if (trees) {
      let d = '';
      for (let i = 0; i < pts.length - 1; i++) {
        const [x, y] = pts[i];
        const height = round(trees * (0.18 + rand() * 0.86));
        const w = round(height * (0.1 + rand() * 0.08));
        d += 'M' + x + ' ' + (y - height) + 'l' + w + ' ' + (height + 7) + 'h-' + w * 2 + 'Z';
      }
      p += '<path fill="' + color + '" d="' + d + '"/>';
    }
    return p;
  }
  function pine(x, y, h, color) {
    const w = h * 0.13;
    let path = 'M' + x + ' ' + (y - h);
    for (let i = 1; i <= 11; i++) {
      const f = i / 12;
      path +=
        ' L' +
        round(x + w * f * (1 + rand() * 0.4)) +
        ' ' +
        round(y - h + f * h) +
        ' l-' +
        round(w * f * 0.55) +
        ' -' +
        round(h * 0.026);
    }
    path += ' L' + x + ' ' + round(y - 0.13 * h);
    for (let i = 11; i >= 1; i--) {
      const f = i / 12;
      path +=
        ' L' +
        round(x - w * f * 0.54) +
        ' ' +
        round(y - h + f * h - h * 0.03) +
        ' L' +
        round(x - w * f * (1 + rand() * 0.4)) +
        ' ' +
        round(y - h + f * h);
    }
    return (
      '<path fill="' +
      color +
      '" d="' +
      path +
      'Z"/><rect x="' +
      (x - 2) +
      '" y="' +
      (y - h * 0.25) +
      '" width="4" height="' +
      round(h * 0.29) +
      '" fill="' +
      color +
      '"/>'
    );
  }
  let sky = '',
    water = '';
  for (let i = 0; i < 112; i++) {
    const x = round(rand() * 800),
      y = round(rand() * 375);
    sky +=
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      (0.5 + rand() * 1.3).toFixed(1) +
      '" opacity="' +
      (0.26 + rand() * 0.5).toFixed(1) +
      '" fill="#ffffdf"/>';
  }
  for (const [x, y] of [
    [221, 245],
    [647, 137],
    [475, 172],
    [122, 370],
    [710, 312],
    [318, 105],
  ]) {
    sky += '<path d="M' + x + ' ' + y + 'l1.3 6 5 1-5 1-1.3 6-1.3-6-5-1 5-1z" fill="#fff6d8"/>';
  }
  for (let i = 0; i < 160; i++) {
    const x = round(rand() * 800),
      y = round(592 + rand() * 215),
      w = round(6 + rand() * 100);
    water += 'M' + x + ' ' + y + 'h' + w;
  }
  let light = '';
  for (let i = 0; i < 68; i++) {
    const y = round(594 + rand() * 165),
      w = round(6 + rand() * (y - 485) * 0.36);
    const x = round(444 + (rand() - 0.5) * (0.72 * (y - 565) + 38) - w / 2);
    light += 'M' + x + ' ' + y + 'h' + w;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1100" preserveAspectRatio="xMidYMid slice">
<defs>
 <linearGradient id="sky" x2=".2" y2="1">
  <stop stop-color="#082d36"/><stop offset=".4" stop-color="#176569"/><stop offset=".68" stop-color="#68b1a0"/><stop offset="1" stop-color="#f9d59e"/>
 </linearGradient>
 <linearGradient id="lake" x2="0" y2="1">
  <stop stop-color="#9fc8ae"/><stop offset=".33" stop-color="#4d9990"/><stop offset="1" stop-color="#0b454b"/>
 </linearGradient>
 <linearGradient id="dark" x2="0" y2="1">
  <stop stop-color="#052b30" stop-opacity="0"/><stop offset=".85" stop-color="#03272c"/>
 </linearGradient>
 <radialGradient id="glow">
  <stop stop-color="#fff2b9" stop-opacity=".62"/><stop offset=".5" stop-color="#fddd99" stop-opacity=".22"/><stop offset="1" stop-color="#ffdd9b" stop-opacity="0"/>
 </radialGradient>
</defs>
<rect width="800" height="625" fill="url(#sky)"/>
${sky}
<circle cx="445" cy="398" r="240" fill="url(#glow)"/>
<circle cx="445" cy="398" r="87" fill="#fff3ca"/>
<path fill="#ffecc3" opacity=".28" d="M0 385q42-7 122-5l149 6H0ZM800 340q-53-6-110-3l-134 4H800ZM300 438l178-2 130 4H212Z"/>
<path d="M231 332q6-3 13 5 3-9 12-9M195 309q8-2 14 4 4-9 11-10M276 295q6-2 10 4 3-8 10-8" fill="none" stroke="#153f47" stroke-width="2.3" stroke-linecap="round"/>
${hill(
  [
    [0, 436],
    [120, 405],
    [224, 458],
    [311, 410],
    [353, 451],
    [390, 443],
    [480, 500],
    [605, 391],
    [640, 410],
    [717, 340],
    [800, 369],
  ],
  '#7fb1a0'
)}
${hill(
  [
    [0, 415],
    [130, 474],
    [197, 451],
    [298, 524],
    [335, 516],
    [405, 537],
    [520, 474],
    [543, 482],
    [600, 438],
    [778, 537],
    [800, 510],
  ],
  '#57948a'
)}
${hill(
  [
    [0, 365],
    [85, 394],
    [171, 486],
    [226, 489],
    [279, 522],
    [431, 561],
    [545, 520],
    [614, 501],
    [745, 423],
    [800, 437],
  ],
  '#317477',
  10
)}
${hill(
  [
    [0, 441],
    [94, 461],
    [150, 517],
    [235, 546],
    [370, 581],
    [470, 578],
    [568, 561],
    [654, 533],
    [800, 468],
  ],
  '#1f5c61',
  17
)}
<rect y="591" width="800" height="509" fill="url(#lake)"/>
<path d="${water}" fill="none" stroke="#dcf4d2" opacity=".24" stroke-width="1.7"/>
<path d="${light}" fill="none" stroke="#ffe19e" opacity=".68" stroke-width="2" stroke-linecap="round"/>
<path d="M0 533 299 606 0 632M800 496 647 589 543 609 800 638" fill="#124f53" opacity=".58"/>
<g fill="#134a4c"><path d="M800 498 642 552 606 578 521 608H800Z"/>${Array.from({ length: 48 }, (_, i) => pine(550 + i * 5, 604 - i * 1.6, round(17 + i * 1.4 * rand()), '#134a4c')).join('')}</g>
<path d="M0 461 139 562 324 619 0 640" fill="#103e43"/>
${Array.from({ length: 45 }, (_, i) => pine(3 + i * 6, 535 + i * 1.9, round((0.34 + rand() * 0.78) * (150 - i * 2.6)), '#103e43')).join('')}
<path d="M800 611 690 636 672 666 531 698H800" fill="#0d4043"/>
<g transform="translate(634 596)">
 <path d="M0 75V42L36 13 101 44V75Z" fill="#795443"/>
 <path d="M32 75V36L45 20 102 49V75Z" fill="#3c3f3b"/>
 <path d="M1 40 31 13 80 18 111 49 55 46 28 21 0 47 -7 46Z" fill="#082e35"/>
 <path d="M69 24v-15h9v23" fill="#102f35"/>
 <path d="M12 48h15v17H12zM52 51h15v13H52zM77 51h13v13H77z" fill="#ffe697"/>
 <path d="M19 47v20M60 50v15M83 50v15" stroke="#7a5742" stroke-width="2"/>
</g>
<path d="M651 694h13m24 0h10m-44 7h18m-30 9h20m18-4h23m-65 9h17m22 1h18m-31 9h15m-32-1h9" stroke="#ffd488" stroke-width="2.7" opacity=".65"/>
${[pine(755, 671, 183, '#0c3b3f'), pine(785, 664, 235, '#0c373a'), pine(600, 686, 85, '#0d4043'), pine(73, 745, 212, '#092f36'), pine(124, 746, 153, '#092f36'), pine(17, 728, 289, '#092f36')].join('')}
${hill(
  [
    [0, 668],
    [140, 713],
    [230, 766],
    [350, 812],
    [443, 829],
    [522, 804],
    [639, 758],
    [800, 726],
  ],
  '#0a383a',
  15
)}
${hill(
  [
    [0, 740],
    [130, 800],
    [330, 818],
    [535, 855],
    [634, 827],
    [800, 780],
  ],
  '#052b30',
  24
)}
<rect y="713" width="800" height="388" fill="url(#dark)"/>
</svg>`;
}
