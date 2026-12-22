import { theme } from '../views/theme';

const C = theme.drawing;
const NS = 'http://www.w3.org/2000/svg';

/** Rysunek SVG z tekstu. Treść pochodzi wyłącznie z plików aplikacji, nigdy od użytkownika. */
export function svg(width: number, height: number, label: string, body: string): SVGSVGElement {
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('viewBox', `0 0 ${width} ${height}`);
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', label);
  node.innerHTML = body;
  return node;
}
/** Gotowy rysunek z `public/pictures/`. */
export function picture(name: string, label: string): HTMLImageElement {
  const img = document.createElement('img');
  img.src = `pictures/${name}.webp`;
  img.alt = label;
  return img;
}

export const text = (x: number, y: number, s: string, size = 15, extra = ''): string =>
  `<text x="${x}" y="${y}" fill="${C.text}" font-size="${size}" text-anchor="middle" ${extra}>${s}</text>`;

/** Dłoń z podpisanymi palcami, od grzbietu. `labels` od kciuka do małego; pusty napis pomija palec. */
export function handDrawing(left: boolean, labels: string[], active?: number): SVGSVGElement {
  // Prawa dłoń palcami w górę: kciuk po lewej. Lewa jest jej odbiciem.
  const fingers = [[34, 98], [96, 20], [126, 6], [156, 18], [186, 46]];
  const mx = (x: number): number => left ? 220 - x : x;
  return svg(220, 206, left ? 'Lewa dłoń' : 'Prawa dłoń', `
    <g fill="${C.skin}">
      <rect x="${mx(144) - 62}" y="98" width="124" height="92" rx="30"/>
      ${fingers.slice(1).map(([x, top]) => `<rect x="${mx(x) - 12}" y="${top}" width="24" height="${160 - top}" rx="12"/>`).join('')}
      <rect x="${mx(62) - 13}" y="78" width="26" height="92" rx="13" transform="rotate(${left ? 38 : -38} ${mx(62)} 136)"/>
    </g>
    ${fingers.map(([x, top], i) => labels[i] ? `<circle cx="${mx(x)}" cy="${top + 14}" r="12" fill="${active === undefined || active === i ? C.active : C.nut}"/>
      <text x="${mx(x)}" y="${top + 19.5}" fill="${C.hole}" font-size="16" font-weight="700" text-anchor="middle">${labels[i]}</text>` : '').join('')}`);
}
