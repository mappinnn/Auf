/** A thin layer over IndexedDB: a few tables with one record per solve, attempt, card and so on. */

export type Table = 'solves' | 'attempts' | 'cards' | 'choices' | 'crosses' | 'guided' | 'tactics' | 'games' | 'meta';

/** The field that identifies a record. */
export const KEYS: Record<Table, string> = {
  solves: 'id',
  attempts: 'id',
  cards: 'caseId',
  choices: 'caseId',
  crosses: 'id',
  guided: 'id',
  tactics: 'id',
  games: 'id',
  meta: 'key',
};

/** Goes up when a table is added. */
const VERSION = 4;

/** Whether a newer version of the app has changed the storage, so that this one can't use it any more. */
export const isOutdated = (error: unknown): boolean => (error as DOMException | null)?.name === 'VersionError';

/** Where the records are. In a browser, that is always a `Database`. */
export type Records = Pick<Database, 'isOpen' | 'all' | 'change' | 'close'> & {
  /** No other tab can change anything, so the page always knows the most. */
  isAlone?: boolean;
};

let elsewhere: Records | null = null;
/** From now on, records go to another place than the browser's storage. */
export const keepRecordsIn = (place: Records): void => void (elsewhere = place);

export class Database {
  /** False as soon as nothing can be read or written any more. */
  isOpen = true;

  private constructor(private readonly db: IDBDatabase) {
    // Another tab with a newer version of the app may need to change the tables.
    db.onversionchange = () => this.close();
    db.onclose = () => void (this.isOpen = false);
  }

  static open(name = 'cube-timer'): Promise<Records> {
    if (elsewhere) return Promise.resolve(elsewhere);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(name, VERSION);
      request.onupgradeneeded = () => {
        const { result: db } = request;
        for (const [table, keyPath] of Object.entries(KEYS)) {
          // Tables of an earlier version stay as they are.
          if (!db.objectStoreNames.contains(table)) db.createObjectStore(table, { keyPath });
        }
      };
      request.onsuccess = () => resolve(new Database(request.result));
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Another tab blocks the storage.'));
    });
  }

  all<T>(table: Table): Promise<T[]> {
    return new Promise((resolve, reject) => {
      const request = this.db.transaction(table).objectStore(table).getAll();
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error);
    });
  }

  /** Writes and deletes in one step: either everything is stored or nothing. */
  change(changes: { put?: Partial<Record<Table, object[]>>; remove?: Partial<Record<Table, string[]>> }): Promise<void> {
    const { put = {}, remove = {} } = changes;
    const tables = [...new Set([...Object.keys(put), ...Object.keys(remove)])] as Table[];
    if (tables.length === 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(tables, 'readwrite', { durability: 'strict' });
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('The browser refused to store the data.'));
      for (const table of tables) {
        const store = transaction.objectStore(table);
        put[table]?.forEach((record) => store.put(record));
        remove[table]?.forEach((key) => store.delete(key));
      }
    });
  }

  close(): void {
    this.isOpen = false;
    this.db.close();
  }
}
