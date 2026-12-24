import { battery } from './cube';

/** From here on, the cube should be charged soon. */
const LOW = 20;

/** How full the battery of the cube is, once the cube has told it. */
export function Battery() {
  const level = battery.value;
  if (level === null) return null;
  const isLow = level <= LOW;
  return (
    <span
      class="battery"
      data-low={isLow}
      role="img"
      aria-label={`Battery of your cube: ${level}%`}
      title={isLow ? 'Charge your cube soon' : 'Battery of your cube'}
    >
      <svg viewBox="0 0 24 12" width="24" height="12" aria-hidden="true">
        <rect class="shell" x="0.75" y="0.75" width="19.5" height="10.5" rx="3" />
        <path class="shell" d="M22.8 4.3v3.4" />
        <rect x="2.75" y="2.75" width={Math.max(1.5, 0.155 * level)} height="6.5" rx="1.25" />
      </svg>
      {level}%
    </span>
  );
}
