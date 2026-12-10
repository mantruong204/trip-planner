export type ButtonVariant='primary'|'secondary'|'quiet'|'danger'|'positive';
export function styleButton<T extends HTMLElement>(node:T,variant:ButtonVariant='secondary'):T{node.classList.add('ui-button');node.dataset.variant=variant;return node;}
