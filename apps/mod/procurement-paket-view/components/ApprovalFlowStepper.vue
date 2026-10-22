<script setup>
/**
 * Stepper vertikal alur persetujuan paket (sidebar mockup).
 */
import { computed } from 'vue';

const props = defineProps({
  /** Hasil approval dari proc_req_get: { status, alur_nama, steps: [...] }. */
  approval: { type: Object, default: null },
  /** Label langkah awal penyusun (selalu selesai jika detail ada). */
  penyusunLabel: { type: String, default: 'Penyusun paket' },
  /** Subteks langkah penyusun. */
  penyusunSub: { type: String, default: 'Draft disiapkan' },
});

/** Label status langkah. */
const STEP_LABEL = {
  menunggu: 'Menunggu Persetujuan',
  tertunda: 'Menunggu tahapan sebelumnya',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Revisi',
  dilewati: 'Dilewati',
};

/** Nada visual per status langkah. */
const STEP_TONE = {
  menunggu: 'current',
  tertunda: 'pending',
  disetujui: 'done',
  ditolak: 'danger',
  dikembalikan: 'danger',
  dilewati: 'pending',
};

/** Langkah alur + penyusun di depan. */
const steps = computed(() => {
  const raw = Array.isArray(props.approval?.steps) ? props.approval.steps : [];
  const out = [
    {
      key: 'penyusun',
      langkah: props.penyusunLabel,
      status: 'disetujui',
      sub: props.penyusunSub,
      synthetic: true,
    },
  ];
  let seenCurrent = false;
  raw.forEach((s, i) => {
    let status = String(s.status || 'tertunda');
    // Setelah langkah aktif, langkah berikutnya tetap "tertunda" untuk label mockup
    if (status === 'menunggu') seenCurrent = true;
    else if (!seenCurrent && status === 'tertunda' && i === 0) status = 'menunggu';
    out.push({
      key: s.approval_tugas_id || `s-${i}`,
      langkah: s.langkah || `Langkah ${s.urutan || i + 1}`,
      status,
      sub: STEP_LABEL[status] || status,
      approver_nama: s.approver_nama,
      synthetic: false,
    });
  });
  return out;
});
</script>

<template>
  <div class="ppv-flow">
    <p v-if="approval?.alur_nama" class="ppv-flow-alur">{{ approval.alur_nama }}</p>
    <p v-if="!approval?.steps?.length && steps.length <= 1" class="ppv-flow-empty">
      Belum ada alur persetujuan. Ajukan paket untuk memulai.
    </p>
    <ol v-else class="ppv-flow-steps">
      <li
        v-for="(s, i) in steps"
        :key="s.key"
        class="ppv-flow-step"
        :class="`ppv-flow-step--${STEP_TONE[s.status] || 'pending'}`"
      >
        <div class="ppv-flow-node" aria-hidden="true">
          <span class="ppv-flow-dot">
            <i v-if="s.status === 'disetujui'" class="pi pi-check" />
            <i v-else-if="s.status === 'ditolak'" class="pi pi-times" />
            <i v-else-if="s.status === 'dikembalikan'" class="pi pi-replay" />
            <template v-else>{{ i + 1 }}</template>
          </span>
          <span v-if="i < steps.length - 1" class="ppv-flow-line" />
        </div>
        <div class="ppv-flow-body">
          <strong class="ppv-flow-title">{{ s.langkah }}</strong>
          <span class="ppv-flow-status">{{ s.sub }}</span>
          <span v-if="s.approver_nama" class="ppv-flow-who">{{ s.approver_nama }}</span>
        </div>
      </li>
    </ol>
  </div>
</template>
