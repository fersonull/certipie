/** A small key-value store in IndexedDB, so uploaded files survive a reload. Nothing leaves the browser. */
const NAME = "certipie";
const TABLE = "files";

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (table: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(TABLE, mode);
      const request = work(transaction.objectStore(TABLE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export const load = <T>(key: string) => run<T | undefined>("readonly", (table) => table.get(key));
/** Saving nothing removes the entry. */
export const save = (key: string, value: unknown) => run<unknown>("readwrite", (table) => (value === undefined ? table.delete(key) : table.put(value, key)) as IDBRequest<unknown>);
export const clear = () => run("readwrite", (table) => table.clear());
