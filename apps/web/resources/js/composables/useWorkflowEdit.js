import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul ubah rancangan (`workflow-edit`) sebagai tab multi-instance.
 *
 * @param {string} [fromModuleId] Modul sumber.
 * @returns {{ openWorkflowEdit: (row: { id?: unknown, name?: unknown, workflow_key?: unknown }) => void }}
 */
export function useWorkflowEdit(fromModuleId) {
  const modulesStore = useModulesStore();
  /** Modul yang membuka form rancangan. */
  const sourceModuleId = String(fromModuleId ?? '').trim();

  /**
   * @param {{ id?: unknown, name?: unknown, workflow_key?: unknown }} row
   */
  function openWorkflowEdit(row) {
    const definitionId = String(row?.id ?? '').trim();
    if (!definitionId) return;
    const name = String(row?.name ?? '').trim() || 'Ubah rancangan';
    const key = String(row?.workflow_key ?? '').trim();
    modulesStore.openModule(
      {
        module_id: 'workflow-edit',
        name: key ? `${name} · ubah` : name,
        icon: 'pi pi-pencil',
      },
      false,
      {
        definition_id: definitionId,
        workflow_name: name,
        workflow_key: key,
        ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
      },
      true,
    );
  }

  return { openWorkflowEdit };
}
