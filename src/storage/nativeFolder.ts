// Плагин Android «FolderStorage» (native/android/FolderStoragePlugin.java): системный выбор папки и запись файла.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { FolderBackend } from './folderStore';

interface FolderStorageApi {
  pickFolder(): Promise<{ uri: string; name: string }>;
  check(o: { uri: string }): Promise<{ access: boolean; name: string }>;
  readFile(o: { uri: string; name: string }): Promise<{ exists: boolean; data?: string }>;
  writeFile(o: { uri: string; name: string; data: string }): Promise<void>;
}

export const isAndroidApp = (): boolean => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export function nativeFolderBackend(): FolderBackend {
  const P = registerPlugin<FolderStorageApi>('FolderStorage');
  return {
    pick: () => P.pickFolder(),
    check: (uri) => P.check({ uri }),
    read: async (uri, name) => {
      const r = await P.readFile({ uri, name });
      return r.exists ? (r.data ?? '') : null; // пустой файл — это оборванная запись, а не «файла нет»
    },
    write: (uri, name, data) => P.writeFile({ uri, name, data }),
  };
}
