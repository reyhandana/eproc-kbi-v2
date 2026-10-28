import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul baca rancangan (`workflow-view`) sebagai tab multi-instance.
 *
 * @param {string} [fromModuleId] Modul sumber.
 * @returns {{ openWorkflowView: (row: { id?: unknown, name?: unknown, workflow_key?: unknown }) => void }}
 */
export function useWorkflowView(fromModuleId) {
  const modulesStore = useModulesStore();
  /** Modul yang membuka view. */
  const sourceModuleId = String(fromModuleId ?? '').trim();

  /**
   * @param {{ id?: unknown, name?: unknown, workflow_key?: unknown }} row
   */
  function openWorkflowView(row) {
    const definitionId = String(row?.id ?? '').trim();
    if (!definitionId) return;
    const name = String(row?.name ?? '').trim() || 'Rancangan workflow';
    const key = String(row?.workflow_key ?? '').trim();
    modulesStore.openModule(
      {
        module_id: 'workflow-view',
        name: key ? `${name} · lihat` : name,
        icon: 'pi pi-eye',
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

  return { openWorkflowView };
}
