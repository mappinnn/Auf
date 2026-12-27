import type { Face } from '../cube/geometry';
import { ROW, type Hop, type Tile as Turn } from '../game/hop';
import { FACE_COLORS } from '../view/colors';

/** A small picture of a tile, as it lies on the way. */
function Tile({ name, kind }: { name: string; kind?: 'double' | 'blind' | 'spare' }) {
  return (
    <i class="tile-key" data-kind={kind} data-face={kind ? undefined : name[0]} style={kind === 'blind' || kind === 'spare' ? undefined : { background: FACE_COLORS[name[0] as Face] }}>
      {name}
    </i>
  );
}

type Special = 'double' | 'trigger' | 'blind';

const SPECIALS = {
  double: { name: 'Double', text: 'A half turn in one go, either way.', picture: <Tile name="R2" kind="double" /> },
  trigger: {
    name: 'Trigger',
    text: 'Quick turns on a white ribbon, two on every beat.',
    picture: (
      <span class="ribbon">
        <Tile name="R" />
        <Tile name="U" />
        <Tile name="R'" />
      </span>
    ),
  },
  blind: { name: 'Blind', text: 'It goes dark before you land. Remember the letter.', picture: <Tile name="?" kind="blind" /> },
  spare: { name: 'Spare sticker', text: `After a mistake, ${ROW} right turns in a row bring one back.`, picture: <Tile name="" kind="spare" /> },
};

/** Every special tile with a picture. */
export function Specials() {
  return (
    <ul class="specials" aria-label="Special tiles">
      {Object.values(SPECIALS).map(({ name, text, picture }) => (
        <li key={name}>
          {picture}
          <b>{name}</b>
          <small>{text}</small>
        </li>
      ))}
    </ul>
  );
}

const HAS: Record<Special, (tile: Turn) => boolean> = {
  double: ({ way }) => !way,
  trigger: ({ trigger }) => trigger !== null,
  blind: ({ isBlind }) => isBlind,
};

/** After so many turns of a part, everybody has read it. */
const READ = 3;

/** What is new in this part: another tide, or a tile that wasn't there before. */
function newsOf({ leg, legs }: Hop, isNew: boolean): { name: string; text: string } | null {
  if (!leg || leg.tiles.filter(({ grade }) => grade).length >= READ) return null;
  const before = legs.slice(0, legs.indexOf(leg));
  if (before.at(-1)?.round !== leg.round) return { name: leg.tide.name, text: leg.tide.about };
  // Whoever has played for a while knows them.
  const special = isNew && (['trigger', 'blind', 'double'] as const).find((one) => leg.tiles.some(HAS[one]) && !before.some(({ tiles }) => tiles.some(HAS[one])));
  return special ? SPECIALS[special] : null;
}

/** It comes while the cube crosses an island, so there is time to read. */
export function News({ hop, isNew }: { hop: Hop; isNew: boolean }) {
  const news = newsOf(hop, isNew);
  if (!news) return null;
  return (
    <p class="hop-news" key={`${hop.leg!.index}${news.name}`} role="status">
      <b>{news.name}</b>
      <span>{news.text}</span>
    </p>
  );
}
