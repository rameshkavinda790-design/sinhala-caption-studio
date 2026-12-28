import type { CustomFontAsset } from '../types/caption';

const DB_NAME = 'sinhala_caption_studio_fonts_db';
const STORE_NAME = 'fonts';
const MAX_FONT_BYTES = 15 * 1024 * 1024; // 15 MB limit for 8GB RAM laptops
const VALID_FONT_EXT_RE = /\.(ttf|otf|woff|woff2)$/i;

interface StoredFontRecord extends CustomFontAsset {
  buffer: ArrayBuffer;
}

function openFontDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open font storage'));
  });
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read font file bytes.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read font file.'));
    reader.readAsArrayBuffer(file);
  });
}

async function addFontFaceToDocument(family: string, buffer: ArrayBuffer): Promise<void> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return;
  const face = new FontFace(family, buffer);
  document.fonts.add(face);
  try {
    await face.load();
  } catch {
    document.fonts.delete(face);
    throw new Error('Could not load font file. Make sure it is a valid .ttf, .otf, .woff, or .woff2 font.');
  }
}

/**
 * Loads a local .ttf / .otf / .woff font via browser FontFace API (zero server upload)
 * and persists it in IndexedDB when available.
 */
export async function registerCustomFontFile(file: File): Promise<CustomFontAsset> {
  if (!VALID_FONT_EXT_RE.test(file.name)) {
    throw new Error('Please upload a valid .ttf, .otf, .woff, or .woff2 font file.');
  }
  if (file.size > MAX_FONT_BYTES) {
    throw new Error('Font file is too large (maximum 15 MB).');
  }

  const buffer = await readFileAsArrayBuffer(file);
  const baseName = file.name.replace(/\.[^/.]+$/, '').trim() || 'Custom Sinhala Font';
  const safeId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const family = `CustomSinhala_${safeId}`;

  await addFontFaceToDocument(family, buffer);

  const asset: CustomFontAsset = {
    id: safeId,
    family,
    displayName: baseName.slice(0, 40),
    fileName: file.name,
    createdAt: Date.now(),
  };

  try {
    const db = await openFontDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredFontRecord = { ...asset, buffer };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful fallback: font remains active for this session even if IndexedDB is blocked
  }

  return asset;
}

/**
 * Restores previously uploaded custom fonts from IndexedDB into `document.fonts` on startup.
 */
export async function loadCustomFontsIntoDocument(): Promise<CustomFontAsset[]> {
  try {
    const db = await openFontDb();
    const records = await new Promise<StoredFontRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredFontRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    const loadedAssets: CustomFontAsset[] = [];
    for (const rec of records) {
      try {
        await addFontFaceToDocument(rec.family, rec.buffer);
        loadedAssets.push({
          id: rec.id,
          family: rec.family,
          displayName: rec.displayName,
          fileName: rec.fileName,
          createdAt: rec.createdAt,
        });
      } catch {
        // Skip corrupt font entries
      }
    }
    return loadedAssets.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function deleteStoredCustomFont(font: CustomFontAsset): Promise<void> {
  if (typeof document !== 'undefined') {
    for (const face of document.fonts) {
      const normalized = face.family.replace(/^["']|["']$/g, '');
      if (normalized === font.family) {
        document.fonts.delete(face);
      }
    }
  }

  try {
    const db = await openFontDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(font.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage errors
  }
}
