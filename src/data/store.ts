import { batch, computed, signal } from '@preact/signals';
import type { SetId } from '../algs/library';
import { recounted } from '../timer/recording';
import type { Solve } from '../timer/stats';
import type { Card } from '../train/review';
import { Database, isOutdated, KEYS, type Table } from './db';
import {
  byDate,
  noData,
  readCard,
  readChoice,
  readCross,
  readData,
  readGame,
  readGuided,
  readSettings,
  readSolve,
  readTactic,
  type Attempt,
  type Choice,
  type CrossTry,
  type Data,
  type GameRound,
  type GuidedSolve,
  type Settings,
  type TacticTry,
} from './records';

/** Where the first version of the app kept its solves. They stay there as a safety copy. */
const OLD_SOLVES_KEY = 'cube-timer.solves';
const SETTINGS_KEY = 'cube-timer.settings';
const GUEST_KEY = 'cube-timer.guest';

/** Oldest first. */
export const solves = signal<Solve[]>([]);
export const attempts = signal<Attempt[]>([]);
export const cards = signal<ReadonlyMap<string, Card>>(new Map());
export const choices = signal<ReadonlyMap<string, Choice>>(new Map());
export const crosses = signal<CrossTry[]>([]);
export const guided = signal<GuidedSolve[]>([]);
export const tactics = signal<TacticTry[]>([]);
export const games = signal<GameRound[]>([]);
export const settings = signal<Settings>(loadSettings());

/**
 * Whose results the page shows. A guest and the demo cube have their own, and the user's stay out of sight until they
 * leave. Only the user's are stored for good.
 */
export type PlaceKind = 'own' | 'guest' | 'demo';

interface Place {
  kind: PlaceKind;
  /** What was set aside while another place is on top of this one. */
  data: Data;
  settings: Settings;
}

/** The last one is the one on the page. A guest may try the demo cube, but not the other way round. */
const places: Place[] = [{ kind: 'own', data: noData(), settings: settings.value }];
export const place = signal<PlaceKind>('own');
/** While the demo cube is in use, nothing is stored. */
export const isDemo = computed(() => place.value === 'demo');

export interface Guest {
  /** Empty if they didn't tell. */
  name: string;
  /** ISO date. */
  since: string;
}
/** Who else is solving at the moment. */
export const guest = signal<Guest | null>(null);

/** What is wrong with the storage, for the user. Empty if all is well. */
export const storageProblem = signal('');
/** Counts changes, so that backups know when there is something new. */
export const changes = signal(0);
export const isEmpty = computed(
  () =>
    solves.value.length + attempts.value.length + cards.value.size + choices.value.size + crosses.value.length + guided.value.length + tactics.value.length + games.value.length === 0,
);

type Change = Parameters<Database['change']>[0];

let databaseName: string | undefined;
let database: Database | null = null;
/** Tables that couldn't be read when the page opened. */
let unreadable: ReadonlySet<Table> = new Set();
/** Changes that aren't stored yet: the newest version of each record, or null if it was deleted. */
const unsaved = new Map<string, { table: Table; key: string; record: object | null }>();
let retry: ReturnType<typeof setTimeout> | undefined;
const RETRY_AFTER = 5000;

/** Identifies this browser's data in the backup folder. */
let profile = '';
/** Empty while some data is missing, because a backup would then replace a complete one. */
export const profileId = () => (database || unsaved.size) && unreadable.size === 0 ? profile : '';

/** Tells the app's other tabs about changes. Otherwise they would go on with old data and store that. */
let channel: BroadcastChannel | null = null;

function loadSettings(): Settings {
  try {
    return readSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}'));
  } catch {
    return readSettings({});
  }
}

export function changeSettings(change: Partial<Settings>): void {
  const next = { ...settingsNow(), ...change };
  if (behind) behind.settings = next;
  else settings.value = next;
  if (place.value === 'guest' && !behind) saveGuest();
  if ((behind?.kind ?? place.value) !== 'own') return; // They last as long as the guest or the demo.
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Settings last until the page closes. `openStore` tells about blocked storage.
  }
}

export async function openStore(name?: string): Promise<void> {
  databaseName = name;
  try {
    database = await Database.open(name);
    await adoptOldSolves(database);
  } catch (error) {
    console.error(error);
    database = null;
    profile = '';
    storageProblem.value = isOutdated(error)
      ? 'Your saved data comes from a newer version of Auf, so this one can\'t open it, and nothing you do now is saved. Nothing is deleted. Update Auf, then load this page again.'
      : "Your saved data can't be opened, and nothing you do now is saved. Nothing is deleted. Reload the page, and if that doesn't help, restart Chrome.";
    return;
  }

  const { data, failed } = await load(database);
  show(data);
  unreadable = failed;
  if (failed.size) {
    storageProblem.value =
      "Some of your saved data can't be read, so it's missing here. It isn't deleted. Reload the page, and if that doesn't help, restart Chrome.";
  }
  void navigator.storage?.persist?.().catch(() => {});

  channel = new BroadcastChannel(`${name ?? 'cube-timer'}.changes`);
  channel.onmessage = () => void refresh();
  globalThis.addEventListener?.('storage', ({ key }) => {
    if (key !== SETTINGS_KEY) return;
    if (place.value === 'own') settings.value = loadSettings();
    else places[0].settings = loadSettings();
  });
  globalThis.addEventListener?.('beforeunload', (event) => {
    if (unsaved.size > 0) event.preventDefault();
  });
}

/** Reads every table by itself, so that a problem with one doesn't hide the others. */
async function load(db: Database): Promise<{ data: Data; failed: Set<Table> }> {
  const failed = new Set<Table>();
  const read = async <T>(table: Table): Promise<T[]> => {
    try {
      return await db.all<T>(table);
    } catch (error) {
      console.error(`Can't read ${table}`, error);
      failed.add(table);
      return [];
    }
  };
  const keep = <T>(values: (T | null)[]) => values.filter((value) => value !== null);
  const data = {
    solves: (await read<Solve>('solves')).map(recounted).sort(byDate),
    attempts: (await read<Attempt>('attempts')).map(recounted).sort(byDate),
    cards: keep((await read('cards')).map(readCard)),
    choices: keep((await read('choices')).map(readChoice)),
    crosses: keep((await read('crosses')).map(readCross)).sort(byDate),
    guided: keep((await read('guided')).map(readGuided)).sort(byDate),
    tactics: keep((await read('tactics')).map(readTactic)).sort(byDate),
    games: keep((await read('games')).map(readGame)).sort(byDate),
  };
  return { data, failed };
}

let refreshes = 0;
/** Takes over what another tab has changed. */
async function refresh(): Promise<void> {
  if (!database || unreadable.size) return;
  const mine = ++refreshes;
  const before = changes.value;
  // What is on its way to the database may be missing in what is read now.
  const pending = new Map(unsaved);
  const { data, failed } = await load(database);
  if (failed.size || mine !== refreshes) return;
  // This tab has changed something itself in the meantime, so read it again.
  if (changes.value !== before) return refresh();
  const overlay = <T extends object>(list: T[], table: Table, keyOf: (record: T) => string): T[] => {
    const own = [...pending.values()].filter((change) => change.table === table);
    const touched = new Set(own.map(({ key }) => key));
    return [...list.filter((record) => !touched.has(keyOf(record))), ...own.flatMap(({ record }) => (record ? [record as T] : []))];
  };
  const current: Data = {
    solves: overlay(data.solves, 'solves', ({ id }) => id).sort(byDate),
    attempts: overlay(data.attempts, 'attempts', ({ id }) => id).sort(byDate),
    cards: overlay(data.cards, 'cards', ({ caseId }) => caseId),
    choices: overlay(data.choices, 'choices', ({ caseId }) => caseId),
    crosses: overlay(data.crosses, 'crosses', ({ id }) => id).sort(byDate),
    guided: overlay(data.guided, 'guided', ({ id }) => id).sort(byDate),
    tactics: overlay(data.tactics, 'tactics', ({ id }) => id).sort(byDate),
    games: overlay(data.games, 'games', ({ id }) => id).sort(byDate),
  };
  if (place.value === 'own') show(current);
  else places[0].data = current;
}

/** Copies the solves of the first version, once. */
async function adoptOldSolves(db: Database): Promise<void> {
  const meta = new Map((await db.all<{ key: string; value: string }>('meta')).map(({ key, value }) => [key, value]));
  profile = meta.get('profile') ?? crypto.randomUUID();
  if (meta.has('adopted') && meta.has('profile')) return;

  let old: unknown = [];
  try {
    old = JSON.parse(localStorage.getItem(OLD_SOLVES_KEY) ?? '[]');
  } catch {
    // Nothing readable to take over.
  }
  await db.change({
    put: {
      solves: meta.has('adopted') || !Array.isArray(old) ? [] : old.flatMap((solve) => readSolve(completed(solve)) ?? []),
      meta: [
        { key: 'profile', value: profile },
        { key: 'adopted', value: new Date().toISOString() },
      ],
    },
  });
}

/** Fills in what a solve can do without, so that its time isn't lost. */
function completed(solve: unknown): unknown {
  if (typeof solve !== 'object' || !solve) return solve;
  const { id, turns } = solve as Partial<Solve>;
  return { ...solve, id: id ? String(id) : crypto.randomUUID(), turns: turns ?? 0 };
}

/** Stores a change. The page shows it already. */
function persist({ put = {}, remove = {} }: Change): Promise<void> {
  const { kind } = behind ?? places.at(-1)!;
  if (kind === 'guest') saveGuest();
  if (kind !== 'own') return Promise.resolve();
  for (const [table, records] of Object.entries(put) as [Table, object[]][]) {
    for (const record of records) note(table, (record as Record<string, string>)[KEYS[table]], record);
  }
  for (const [table, keys] of Object.entries(remove) as [Table, string[]][]) {
    for (const key of keys) note(table, key, null);
  }
  changes.value++;
  return save();
}

function note(table: Table, key: string, record: object | null): void {
  // Without knowing the stored version, a new one could replace months of reviews.
  if (unreadable.has(table) && KEYS[table] === 'caseId') return;
  unsaved.set(`${table}/${key}`, { table, key, record });
}

/** Writes everything that isn't stored yet, and tries again later if that fails. */
async function save(): Promise<void> {
  if (!profile || unsaved.size === 0) return;
  const batch = new Map(unsaved);
  const change = { put: {} as Record<string, object[]>, remove: {} as Record<string, string[]> };
  for (const { table, key, record } of batch.values()) {
    if (record) (change.put[table] ??= []).push(record);
    else (change.remove[table] ??= []).push(key);
  }
  const wasAway = !database?.isOpen;
  try {
    if (!database?.isOpen) database = await Database.open(databaseName);
    await database.change(change);
  } catch (error) {
    console.error(error);
    // The connection itself may be broken, so the next try opens a new one.
    database?.close();
    database = null;
    clearTimeout(retry);
    if (isOutdated(error)) {
      storageProblem.value =
        "Auf has been updated in another tab, so this page can't save anything any more. Your last changes are only here: save a backup in the settings, load this page again and restore the backup.";
      return;
    }
    storageProblem.value =
      "Your last changes aren't saved yet. Keep this page open, the app keeps trying. To be safe, save a backup in the settings and check that there is free space on your disk.";
    retry = setTimeout(() => void save(), RETRY_AFTER);
    return;
  }
  // Records that have changed again in the meantime are still open.
  for (const [id, item] of batch) if (unsaved.get(id) === item) unsaved.delete(id);
  if (retry !== undefined && unsaved.size === 0) {
    clearTimeout(retry);
    retry = undefined;
    storageProblem.value = '';
  }
  channel?.postMessage('changed');
  // Without a connection, this tab couldn't read what the others have changed.
  if (wasAway) void refresh();
}

export function addSolve(solve: Solve): Promise<void> {
  solves.value = [...solves.value, solve];
  return persist({ put: { solves: [solve] } });
}

export function changeSolve(id: string, change: Partial<Solve>): Promise<void> {
  const solve = solves.value.find((item) => item.id === id);
  if (!solve) return Promise.resolve();
  const next = { ...solve, ...change, id };
  solves.value = solves.value.map((item) => (item.id === id ? next : item));
  return persist({ put: { solves: [next] } });
}

/** Returns a function that brings the solve back. */
export function removeSolve(id: string): () => void {
  const solve = solves.value.find((item) => item.id === id);
  solves.value = solves.value.filter((item) => item.id !== id);
  void persist({ remove: { solves: [id] } });
  return undoable(() => {
    if (!solve || solves.value.some((item) => item.id === id)) return;
    solves.value = [...solves.value, solve].sort(byDate);
    void persist({ put: { solves: [solve] } });
  });
}

export function addAttempt(attempt: Attempt, card?: Card): Promise<void> {
  attempts.value = [...attempts.value, attempt];
  if (card) cards.value = new Map(cards.value).set(card.caseId, card);
  return persist({ put: { attempts: [attempt], ...(card ? { cards: [card] } : {}) } });
}

/** Replaces an attempt, and its card after the user corrects the grade. */
export function changeAttempt(attempt: Attempt, card?: Card): Promise<void> {
  // A deleted attempt must not come back.
  if (!attempts.value.some((item) => item.id === attempt.id)) return Promise.resolve();
  attempts.value = attempts.value.map((item) => (item.id === attempt.id ? attempt : item));
  if (card) cards.value = new Map(cards.value).set(card.caseId, card);
  return persist({ put: { attempts: [attempt], ...(card ? { cards: [card] } : {}) } });
}

/** Replaces a review card, or removes it. Returns the change to store. */
function setCard(caseId: string, card: Card | null): Change {
  const next = new Map(cards.value);
  if (card) next.set(caseId, card);
  else next.delete(caseId);
  cards.value = next;
  return card ? { put: { cards: [card] } } : { remove: { cards: [caseId] } };
}

/**
 * Deletes an attempt. If it was the latest review of its case, the case comes back as if the answer had never
 * been given. Returns a function that undoes all of that.
 */
export function removeAttempt(id: string): () => void {
  const attempt = attempts.value.find((item) => item.id === id);
  if (!attempt) return () => {};
  // Without one of its cases, a last layer isn't whole any more. The rest stays as single cases.
  const layer = attempts.value.filter((item) => attempt.layer && item.layer === attempt.layer && item.id !== id);
  const replace = (changed: Attempt[]) => {
    const byId = new Map(changed.map((item) => [item.id, item]));
    return attempts.value.map((item) => byId.get(item.id) ?? item);
  };
  const single = layer.map(({ layer: _, finish: __, ...rest }): Attempt => rest);
  const { caseId, before } = attempt;
  const card = cards.value.get(caseId);
  // Later reviews build on this one, so only the latest answer can be taken back.
  const isLatest = before !== undefined && !!card && card.reviews === (before?.reviews ?? 0) + 1;
  batch(() => {
    attempts.value = replace(single).filter((item) => item.id !== id);
    const change = isLatest ? setCard(caseId, before) : {};
    void persist({ put: { attempts: single, ...change.put }, remove: { attempts: [id], ...change.remove } });
  });
  return undoable(() => {
    if (attempts.value.some((item) => item.id === id)) return;
    const back = layer.filter((item) => attempts.value.some((other) => other.id === item.id));
    batch(() => {
      attempts.value = [...replace(back), attempt].sort(byDate);
      // The card stays if the case was reviewed again in the meantime.
      const change = isLatest && cards.value.get(caseId)?.reviews === before?.reviews ? setCard(caseId, card) : {};
      void persist({ put: { attempts: [...back, attempt], ...change.put } });
    });
  });
}

export function addCross(item: CrossTry): Promise<void> {
  crosses.value = [...crosses.value, item];
  return persist({ put: { crosses: [item] } });
}

/** Returns a function that brings the try back. */
export function removeCross(id: string): () => void {
  const item = crosses.value.find((other) => other.id === id);
  crosses.value = crosses.value.filter((other) => other.id !== id);
  void persist({ remove: { crosses: [id] } });
  return undoable(() => {
    if (!item || crosses.value.some((other) => other.id === id)) return;
    crosses.value = [...crosses.value, item].sort(byDate);
    void persist({ put: { crosses: [item] } });
  });
}

export function addGuided(item: GuidedSolve): Promise<void> {
  guided.value = [...guided.value, item];
  return persist({ put: { guided: [item] } });
}

/** Returns a function that brings the guided solve back. */
export function removeGuided(id: string): () => void {
  const item = guided.value.find((other) => other.id === id);
  guided.value = guided.value.filter((other) => other.id !== id);
  void persist({ remove: { guided: [id] } });
  return undoable(() => {
    if (!item || guided.value.some((other) => other.id === id)) return;
    guided.value = [...guided.value, item].sort(byDate);
    void persist({ put: { guided: [item] } });
  });
}

export function addTactic(item: TacticTry): Promise<void> {
  tactics.value = [...tactics.value, item];
  return persist({ put: { tactics: [item] } });
}

export function addGame(item: GameRound): Promise<void> {
  games.value = [...games.value, item];
  return persist({ put: { games: [item] } });
}

export const changeChoice = (caseId: string, change: Partial<Choice>): Promise<void> => changeChoices(new Map([[caseId, change]]));

function changeChoices(changes: Map<string, Partial<Choice>>): Promise<void> {
  const next = [...changes].map(([caseId, change]) => ({ ...choices.value.get(caseId), ...change, caseId }));
  choices.value = new Map([...choices.value, ...next.map((choice) => [choice.caseId, choice] as const)]);
  return persist({ put: { choices: next } });
}

/**
 * Changes which sets are in the review deck, and which of their cases are left out.
 *
 * @returns a function that takes the change back
 */
export function changeDeck(sets: Map<SetId, boolean>, paused: Map<string, boolean>): () => void {
  const setsBefore = new Map([...sets.keys()].map((id) => [id, settings.value.deck.includes(id)]));
  const pausedBefore = new Map([...paused.keys()].map((id) => [id, !!choices.value.get(id)?.paused]));
  const write = (sets: Map<SetId, boolean>, paused: Map<string, boolean>) =>
    batch(() => {
      const others = settingsNow().deck.filter((id) => !sets.has(id));
      changeSettings({ deck: [...others, ...[...sets.keys()].filter((id) => sets.get(id))] });
      if (paused.size) void changeChoices(new Map([...paused].map(([id, isPaused]) => [id, { paused: isPaused }])));
    });
  write(sets, paused);
  return undoable(() => write(setsBefore, pausedBefore));
}

/** Everything on the page. */
const exportData = (): Data => ({
  solves: solves.value,
  attempts: attempts.value,
  cards: [...cards.value.values()],
  choices: [...choices.value.values()],
  crosses: crosses.value,
  guided: guided.value,
  tactics: tactics.value,
  games: games.value,
});

/** The user's own data and settings, whoever is solving at the moment. For backups and comparisons. */
export const ownData = (): Data => (place.value === 'own' ? exportData() : places[0].data);
export const ownSettings = (): Settings => (place.value === 'own' ? settings.value : places[0].settings);
/** The guest's data, while they are here. */
export const guestData = (): Data => (place.value === 'guest' ? exportData() : (places.find(({ kind }) => kind === 'guest')?.data ?? noData()));

export interface ImportResult {
  solves: number;
  attempts: number;
  /** Review cards that were further along in the backup. */
  cards: number;
  /** Algorithms added by the user. */
  algs: number;
  crosses: number;
  guided: number;
  tactics: number;
  games: number;
  /** False if the browser couldn't store them yet. */
  isSaved: boolean;
}

/** Adds data from a backup. Existing solves and decisions stay, and the more advanced review card wins. */
export async function importData(data: Data): Promise<ImportResult> {
  const missing = <T extends { id: string }>(incoming: T[], existing: T[]) => {
    const known = new Set(existing.map((item) => item.id));
    return incoming.filter((item) => !known.has(item.id) && known.add(item.id));
  };
  const newSolves = missing(data.solves, solves.value);
  const newCrosses = missing(data.crosses, crosses.value);
  const newGuided = missing(data.guided, guided.value);
  const newTactics = missing(data.tactics, tactics.value);
  const newGames = missing(data.games, games.value);
  const newCards = data.cards.filter((card) => card.reviews > (cards.value.get(card.caseId)?.reviews ?? -1));
  const theirCards = new Set(newCards.map(({ caseId }) => caseId));
  // A last layer that has lost one of its cases here stays apart, or it would seem faster than it was.
  const layerHere = new Map(attempts.value.map(({ id, layer }) => [id, layer]));
  const apart = new Set(data.attempts.flatMap(({ id, layer }) => (layer && layerHere.has(id) && layerHere.get(id) !== layer ? [layer] : [])));
  const newAttempts = missing(data.attempts, attempts.value).map(({ layer, finish, before, ...attempt }): Attempt => ({
    ...attempt,
    ...(layer && !apart.has(layer) ? { layer, ...(finish === undefined ? {} : { finish }) } : {}),
    // Without its card, an answer can't tell what the card here was like before.
    ...(before !== undefined && theirCards.has(attempt.caseId) ? { before } : {}),
  }));
  // Which cases come up in reviews is a setting, and those only come back on a new computer.
  const isNew = isEmpty.value;
  let algs = 0;
  const newChoices = data.choices.flatMap((choice): Choice[] => {
    const here = choices.value.get(choice.caseId);
    const added = (choice.own ?? []).filter((alg) => !here?.own?.includes(alg));
    algs += added.length;
    if (!here && isNew) return [choice];
    const own = [...(here?.own ?? []), ...added];
    const { paused: _, ...theirs } = choice;
    const merged = { ...theirs, ...here, ...(own.length ? { own } : {}) };
    return added.length || (choice.alg && !here?.alg) ? [merged] : [];
  });

  solves.value = [...solves.value, ...newSolves].sort(byDate);
  attempts.value = [...attempts.value, ...newAttempts].sort(byDate);
  crosses.value = [...crosses.value, ...newCrosses].sort(byDate);
  guided.value = [...guided.value, ...newGuided].sort(byDate);
  tactics.value = [...tactics.value, ...newTactics].sort(byDate);
  games.value = [...games.value, ...newGames].sort(byDate);
  cards.value = new Map([...cards.value, ...newCards.map((card) => [card.caseId, card] as const)]);
  choices.value = new Map([...choices.value, ...newChoices.map((choice) => [choice.caseId, choice] as const)]);
  await persist({
    put: { solves: newSolves, attempts: newAttempts, cards: newCards, choices: newChoices, crosses: newCrosses, guided: newGuided, tactics: newTactics, games: newGames },
  });
  return {
    solves: newSolves.length,
    attempts: newAttempts.length,
    cards: newCards.length,
    crosses: newCrosses.length,
    guided: newGuided.length,
    tactics: newTactics.length,
    games: newGames.length,
    algs,
    isSaved: unsaved.size === 0,
  };
}

/** Set while something is put back into a place that isn't on the page. */
let behind: Place | null = null;
const settingsNow = (): Settings => behind?.settings ?? settings.value;

/** Makes sure that undoing works on the data it is about. Results of a guest or the demo are gone when they leave. */
function undoable(undo: () => void): () => void {
  const about = places.at(-1)!;
  return () => {
    if (about === places.at(-1)) return undo();
    if (!places.includes(about)) return;
    batch(() => {
      const shown = exportData();
      behind = about;
      show(about.data);
      undo();
      about.data = exportData();
      show(shown);
      behind = null;
    });
  };
}

/** Sets what is on the page aside and starts with something else. */
function enter(kind: PlaceKind, data: Data, theirs: Settings): void {
  batch(() => {
    Object.assign(places.at(-1)!, { data: exportData(), settings: settings.value });
    places.push({ kind, data: noData(), settings: theirs });
    place.value = kind;
    settings.value = theirs;
    show(data);
  });
}

/** Goes back to what was there before. */
function leave(): void {
  batch(() => {
    places.pop();
    const { kind, data, settings: before } = places.at(-1)!;
    place.value = kind;
    settings.value = before;
    show(data);
    places.at(-1)!.data = noData();
  });
}

/** Shows an empty practice area for the demo cube. */
export function enterDemo(): void {
  if (place.value !== 'demo') enter('demo', noData(), settings.value);
}

export function leaveDemo(): void {
  if (place.value === 'demo') leave();
}

/** Guests start with the user's settings, but with the first level everywhere. What they change is gone when they leave. */
const forGuest = (own: Settings): Settings => ({ ...own, crossLevel: 0, crossSince: '', blindLevel: 0, blindSince: '' });

/** From now on, everything belongs to somebody else. */
export function enterGuest(name = ''): void {
  if (place.value !== 'own') return;
  batch(() => {
    guest.value = { name: name.trim(), since: new Date().toISOString() };
    enter('guest', noData(), forGuest(settings.value));
  });
  saveGuest();
}

/**
 * Back to the user. The guest's results are gone.
 *
 * @param keep results that were the user's after all
 */
export function leaveGuest(keep?: Partial<Data>): Promise<ImportResult | null> {
  if (place.value !== 'guest') return Promise.resolve(null);
  batch(() => {
    leave();
    guest.value = null;
  });
  saveGuest();
  return keep ? importData({ ...noData(), ...keep }) : Promise.resolve(null);
}

/** Takes the name as it is typed, also with a space at the end that belongs to the next word. */
export function renameGuest(name: string): void {
  if (guest.value) guest.value = { ...guest.value, name };
  saveGuest();
}

/**
 * Notes the guest in this tab, so that loading the page again doesn't end their visit unnoticed. With a new window, the
 * user is back.
 */
function saveGuest(): void {
  try {
    const theirs = places.find(({ kind }) => kind === 'guest');
    if (!theirs) return sessionStorage.removeItem(GUEST_KEY);
    const isHere = (behind ?? places.at(-1)) === theirs;
    const now = isHere ? { settings: behind ? theirs.settings : settings.value, data: exportData() } : { settings: theirs.settings, data: theirs.data };
    sessionStorage.setItem(GUEST_KEY, JSON.stringify({ ...guest.value, ...now }));
  } catch {
    // Too much for the browser. Then the guest stays as long as the page.
  }
}

/** Goes on with the guest from before the page was loaded again. */
export function resumeGuest(): void {
  try {
    const saved = JSON.parse(sessionStorage.getItem(GUEST_KEY) ?? 'null');
    if (!saved || place.value !== 'own') return;
    batch(() => {
      guest.value = { name: String(saved.name ?? ''), since: String(saved.since) };
      enter('guest', readData(saved.data), readSettings(saved.settings));
    });
  } catch {
    // Nothing to go on with.
  }
}

function show(data: Data): void {
  const byCase = <T extends { caseId: string }>(values: T[]) => new Map(values.map((value) => [value.caseId, value]));
  batch(() => {
    solves.value = data.solves;
    attempts.value = data.attempts;
    cards.value = byCase(data.cards);
    choices.value = byCase(data.choices);
    crosses.value = data.crosses;
    guided.value = data.guided;
    tactics.value = data.tactics;
    games.value = data.games;
  });
}
