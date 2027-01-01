import { computed, effect, signal } from '@preact/signals';
import type { Appearance } from '../data/records';

const system = window.matchMedia?.('(prefers-color-scheme: dark)');
const isSystemDark = signal(!!system?.matches);
system?.addEventListener('change', ({ matches }) => void (isSystemDark.value = matches));

/** What the user has chosen. Until the settings are read, Auf looks like everything else on the screen. */
export const appearance = signal<Appearance>('auto');
export const isDark = computed(() => (appearance.value === 'auto' ? isSystemDark.value : appearance.value === 'dark'));

effect(() => document.documentElement.setAttribute('data-mode', isDark.value ? 'dark' : 'light'));
