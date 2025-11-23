import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { Book, Annotation } from '../types';

interface LuminaDB extends DBSchema {
  books: {
    key: string;
    value: Book;
    indexes: { 'by-date': number };
  };
  annotations: {
    key: string;
    value: Annotation;
    indexes: { 'by-book': string };
  };
}

const DB_NAME = 'lumina-reader-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<LuminaDB>> | null = null;

const getDB = () => {
  if (!dbPromise) {
    dbPromise = openDB<LuminaDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const bookStore = db.createObjectStore('books', { keyPath: 'id' });
        bookStore.createIndex('by-date', 'addedAt');

        const noteStore = db.createObjectStore('annotations', { keyPath: 'id' });
        noteStore.createIndex('by-book', 'bookId');
      },
    });
  }
  return dbPromise;
};

export const saveBook = async (book: Book): Promise<void> => {
  const db = await getDB();
  await db.put('books', book);
};

export const getAllBooks = async (): Promise<Book[]> => {
  const db = await getDB();
  return db.getAllFromIndex('books', 'by-date');
};

export const getBook = async (id: string): Promise<Book | undefined> => {
  const db = await getDB();
  return db.get('books', id);
};

export const deleteBook = async (id: string): Promise<void> => {
  const db = await getDB();
  await db.delete('books', id);
  // Also delete annotations for this book
  const tx = db.transaction('annotations', 'readwrite');
  const index = tx.store.index('by-book');
  let cursor = await index.openCursor(IDBKeyRange.only(id));
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  await tx.done;
};

export const updateBookProgress = async (id: string, cfi: string, percentage: number): Promise<void> => {
  const db = await getDB();
  const book = await db.get('books', id);
  if (book) {
    book.progressCfi = cfi;
    book.percentage = percentage;
    book.lastRead = Date.now();
    await db.put('books', book);
  }
};

export const saveAnnotation = async (annotation: Annotation): Promise<void> => {
  const db = await getDB();
  await db.put('annotations', annotation);
};

export const getAnnotations = async (bookId: string): Promise<Annotation[]> => {
  const db = await getDB();
  return db.getAllFromIndex('annotations', 'by-book', bookId);
};

export const deleteAnnotation = async (id: string): Promise<void> => {
  const db = await getDB();
  await db.delete('annotations', id);
};