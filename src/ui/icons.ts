import { createElement, type IconNode } from 'lucide';
import { h } from './dom';

export function icon(node: IconNode, size = 18) {
  return createElement(node, { width: size, height: size, 'stroke-width': 1.85, 'aria-hidden': 'true', focusable: 'false' });
}

export function tool(label: string, node: IconNode, run: () => void) {
  return h('button', { type: 'button', class: 'cv-tool', title: label, 'aria-label': label, onclick: run }, icon(node, 19));
}
