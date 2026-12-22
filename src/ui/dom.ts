export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, className = '', ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

export function button(label: string, onClick: () => void, className = ''): HTMLButtonElement {
  const b = el('button', className, label);
  b.type = 'button';
  // Po kliknięciu oddajemy fokus, żeby spacja i Enter nie wciskały przycisku podczas grania.
  b.addEventListener('click', () => { b.blur(); onClick(); });
  return b;
}

export const errorText = (e: unknown): string => e instanceof Error ? e.message : String(e);
