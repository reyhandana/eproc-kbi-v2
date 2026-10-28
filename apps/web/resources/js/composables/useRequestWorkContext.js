import { useActorWorkContext } from '@/composables/useActorWorkContext';

/**
 * Alias kompatibilitas modul request* — delegasi ke `useActorWorkContext`.
 * Storage key tetap `fw:request:user_jabatan_id` agar pilihan jabatan saling dipakai antar tab request.
 *
 * @param {string} [jabatanListModuleId] Modul terdaftar action `user_jabatan_list` (default `request`).
 */
export function useRequestWorkContext(jabatanListModuleId = 'request') {
  return useActorWorkContext(jabatanListModuleId, {
    storageKey: 'fw:request:user_jabatan_id',
  });
}
