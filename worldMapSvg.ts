import type { CountrySpec, BiomeType } from '../types.ts';

/**
 * Generates an interactive stylized SVG world map with continental silhouettes,
 * subtle graticule grid, route arcs, and clickable destination pins for all 20 countries.
 */
export function renderWorldMapSvg(
  countries: CountrySpec[],
  selectedId: BiomeType,
  isUnlocked: (c: CountrySpec) => boolean,
): string {
  const routes: string[] = [];
  for (let i = 0; i < countries.length - 1; i++) {
    const a = countries[i];
    const b = countries[i + 1];
    const mx = (a.mapX + b.mapX) / 2;
    const my = Math.min(a.mapY, b.mapY) - 24;
    const active = a.id === selectedId || b.id === selectedId;
    routes.push(
      `<path d="M ${a.mapX} ${a.mapY} Q ${mx} ${my} ${b.mapX} ${b.mapY}" fill="none" stroke="${
        active ? '#f0cf65' : 'rgba(212,175,55,0.22)'
      }" stroke-width="${active ? 2 : 1}" stroke-dasharray="4 4"/>`,
    );
  }

  const pins = countries
    .map((c) => {
      const selected = c.id === selectedId;
      const unlocked = isUnlocked(c);
      const fill = selected ? '#ffd166' : unlocked ? '#00d9ff' : '#555d6b';
      const r = selected ? 9 : 6;
      return `
        <g class="map-pin" data-country-id="${c.id}">
          ${selected ? `<circle cx="${c.mapX}" cy="${c.mapY}" r="18" fill="rgba(212,175,55,0.22)" stroke="#f0cf65" stroke-width="1.5"/>` : ''}
          <circle cx="${c.mapX}" cy="${c.mapY}" r="${r}" fill="${fill}" stroke="#090a0d" stroke-width="2"/>
          <text x="${c.mapX}" y="${c.mapY - (selected ? 14 : 10)}" text-anchor="middle" fill="${
            selected ? '#fff2bd' : '#cbd5e1'
          }" font-family="Rajdhani, sans-serif" font-size="${selected ? 13 : 10}" font-weight="700">${
            c.city
          }</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 1000 500" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Shadow Racing World Tour Map">
      <defs>
        <linearGradient id="landGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#222a38"/>
          <stop offset="100%" stop-color="#141923"/>
        </linearGradient>
      </defs>
      <!-- Subtle latitude/longitude grid -->
      <g stroke="rgba(255,255,255,0.04)" stroke-width="1">
        <line x1="0" y1="125" x2="1000" y2="125"/>
        <line x1="0" y1="250" x2="1000" y2="250"/>
        <line x1="0" y1="375" x2="1000" y2="375"/>
        <line x1="250" y1="0" x2="250" y2="500"/>
        <line x1="500" y1="0" x2="500" y2="500"/>
        <line x1="750" y1="0" x2="750" y2="500"/>
      </g>
      <!-- Stylized world continents -->
      <g fill="url(#landGrad)" stroke="rgba(212,175,55,0.22)" stroke-width="1.2">
        <!-- North America -->
        <path d="M 85 95 L 180 72 L 290 78 L 325 128 L 280 185 L 235 205 L 195 245 L 160 220 L 125 182 L 75 138 Z"/>
        <!-- Greenland -->
        <path d="M 335 45 L 405 42 L 420 82 L 365 92 Z"/>
        <!-- South America -->
        <path d="M 248 265 L 315 268 L 372 318 L 355 375 L 308 438 L 280 422 L 265 348 L 238 302 Z"/>
        <!-- Europe -->
        <path d="M 455 112 L 542 86 L 592 108 L 575 162 L 520 184 L 468 175 Z"/>
        <!-- Africa -->
        <path d="M 462 195 L 555 190 L 608 232 L 595 318 L 552 396 L 515 392 L 486 312 L 452 252 Z"/>
        <!-- Asia -->
        <path d="M 565 92 L 785 78 L 892 122 L 875 192 L 820 250 L 758 292 L 705 264 L 660 240 L 605 215 L 575 155 Z"/>
        <!-- Japan / SE Islands -->
        <path d="M 845 165 L 866 162 L 862 206 L 844 198 Z"/>
        <path d="M 758 286 L 806 292 L 818 312 L 764 306 Z"/>
        <!-- Australia -->
        <path d="M 792 336 L 885 332 L 908 386 L 842 406 L 786 382 Z"/>
        <!-- New Zealand -->
        <path d="M 926 392 L 948 390 L 946 420 L 924 416 Z"/>
      </g>
      <!-- Tour route arcs -->
      ${routes.join('')}
      <!-- Country destination pins -->
      ${pins}
    </svg>
  `;
}
