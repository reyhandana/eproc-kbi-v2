/** Re-ekspor aturan murni pelaksanaan kontrak agar UI dan tes modul memakai satu sumber. */
export {
    CONTRACT_ACTIVATABLE_STATUSES,
    CONTRACT_META_EDITABLE_STATUSES,
    CONTRACT_MSG,
    CONTRACT_PAYMENT_METHODS,
    CONTRACT_PROGRESS_METHODS,
    CONTRACT_SORT_COLUMNS,
    CONTRACT_STATUSES,
    CONTRACT_TYPES,
    assertContractDateOrder,
    canActivateContractStatus,
    canUpdateContractMetaStatus,
    canVendorAccessContract,
    describeContractAktivitas,
    mapLegacyContractStatus,
    parseContractMetaPatch,
    resolveContractSort,
} from '../_shared/eprocContractHelpers.js';
