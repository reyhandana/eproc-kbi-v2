import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    bastStatusSeverity,
    canDecideBast,
    canEditTop,
    canHandoffLegal,
    canReturnLegal,
    canSubmitBast,
    canTutupSimpleSpk,
    KONTRAK_MSG,
    fase2Stub,
    isJatuhTempo,
    kontrakPolaLabel,
    KONTRAK_STATUS_LABEL,
    kontrakStatusLabel,
    kontrakStatusSeverity,
    legalStatusSeverity,
    parseOptionalDateTime,
    parseTerminJson,
    requireVersiTipe,
    resolveKontrakPola,
    unwrapList,
} from './eprocContractClosureHelpers.js';

describe('resolveKontrakPola', () => {
    it('default MVP pola B bila kosong/invalid', () => {
        assert.equal(resolveKontrakPola(null), 'po_spk_agreement_bast');
        assert.equal(resolveKontrakPola(''), 'po_spk_agreement_bast');
        assert.equal(resolveKontrakPola('unknown'), 'po_spk_agreement_bast');
        assert.equal(resolveKontrakPola('legal_handoff'), 'legal_handoff');
        assert.equal(resolveKontrakPola('simple_spk'), 'simple_spk');
    });
});

describe('bast gates', () => {
    it('submit dari draft/rejected; decide hanya submitted', () => {
        assert.equal(canSubmitBast('draft'), true);
        assert.equal(canSubmitBast('rejected'), true);
        assert.equal(canSubmitBast('submitted'), false);
        assert.equal(canSubmitBast('approved'), false);
        assert.equal(canDecideBast('submitted'), true);
        assert.equal(canDecideBast('draft'), false);
        assert.equal(canDecideBast('approved'), false);
    });
});

describe('canEditTop / ToP', () => {
    it('hanya developer dan tim-pengadaan', () => {
        assert.equal(canEditTop(['tim-pengadaan']), true);
        assert.equal(canEditTop(['developer', 'executive']), true);
        assert.equal(canEditTop(['pemeriksa-bast']), false);
        assert.equal(canEditTop([]), false);
    });

    it('parseTerminJson menerima object/array/string JSON', () => {
        assert.deepEqual(parseTerminJson({ termin: [{ pct: 50 }] }), {
            termin: [{ pct: 50 }],
        });
        assert.deepEqual(parseTerminJson('[{"pct":30}]'), [{ pct: 30 }]);
        assert.equal(parseTerminJson(null), null);
    });
});

describe('isJatuhTempo', () => {
    it('true bila selesai pada/sebelum batas hari', () => {
        const now = new Date('2026-09-07T12:00:00.000Z');
        assert.equal(isJatuhTempo('2026-09-07', 0, now), true);
        assert.equal(isJatuhTempo('2026-09-01', 0, now), true);
        assert.equal(isJatuhTempo('2026-09-10', 0, now), false);
        assert.equal(isJatuhTempo('2026-09-10', 3, now), true);
        assert.equal(isJatuhTempo(null, 0, now), false);
    });
});

describe('legal handoff gates', () => {
    it('handoff hanya pola A dan status legal draft/dikembalikan', () => {
        assert.equal(canHandoffLegal('legal_handoff', 'active', 'draft'), true);
        assert.equal(canHandoffLegal('legal_handoff', 'active', 'dikembalikan'), true);
        assert.equal(canHandoffLegal('legal_handoff', 'active', 'handoff'), false);
        assert.equal(canHandoffLegal('po_spk_agreement_bast', 'active', 'draft'), false);
        assert.equal(canHandoffLegal('legal_handoff', 'completed', 'draft'), false);
        assert.equal(canReturnLegal('handoff'), true);
        assert.equal(canReturnLegal('draft'), false);
    });
});

describe('simple_spk tutup', () => {
    it('boleh tutup bila ada versi dan belum selesai', () => {
        assert.equal(canTutupSimpleSpk('simple_spk', 'active', 1), true);
        assert.equal(canTutupSimpleSpk('simple_spk', 'draft', 2), true);
        assert.equal(canTutupSimpleSpk('simple_spk', 'active', 0), false);
        assert.equal(canTutupSimpleSpk('simple_spk', 'completed', 1), false);
        assert.equal(canTutupSimpleSpk('po_spk_agreement_bast', 'active', 1), false);
    });
});

describe('pola label & legal severity', () => {
    it('label pola dan severity legal', () => {
        assert.equal(kontrakPolaLabel('legal_handoff'), 'Pola A — Handoff Legal');
        assert.equal(kontrakPolaLabel('simple_spk'), 'Pola C — SPK sederhana');
        assert.equal(legalStatusSeverity('handoff'), 'warn');
        assert.equal(legalStatusSeverity('dikembalikan'), 'danger');
    });

    it('parseOptionalDateTime menerima ISO', () => {
        const iso = parseOptionalDateTime('2026-09-07T10:00:00.000Z');
        assert.ok(iso?.includes('2026-09-07'));
        assert.equal(parseOptionalDateTime(null), null);
    });
});

describe('kontrakStatusLabel', () => {
    it('memetakan contract_status ke label Indonesia', () => {
        assert.equal(kontrakStatusLabel('draft'), 'Draf');
        assert.equal(kontrakStatusLabel('active'), 'Berjalan');
        assert.equal(kontrakStatusLabel('completed'), 'Selesai');
        assert.equal(kontrakStatusLabel('cancelled'), 'Dibatalkan');
        assert.equal(kontrakStatusLabel(null), '');
        assert.equal(kontrakStatusLabel('custom'), 'custom');
        assert.deepEqual(KONTRAK_STATUS_LABEL, {
            draft: 'Draf',
            active: 'Berjalan',
            completed: 'Selesai',
            cancelled: 'Dibatalkan',
        });
    });
});

describe('helpers misc', () => {
    it('unwrapList + fase2 stub + severity + versi tipe', () => {
        assert.deepEqual(unwrapList([1]), [1]);
        assert.deepEqual(unwrapList({ result: [2] }), [2]);
        assert.equal(kontrakStatusSeverity('completed'), 'success');
        assert.equal(bastStatusSeverity('submitted'), 'warn');
        assert.equal(requireVersiTipe('addendum'), 'addendum');
        assert.throws(() => requireVersiTipe('x'), (err: Error) => {
            assert.ok(String(err.message).includes(KONTRAK_MSG.VERSI_TIPE_INVALID));
            return true;
        });
        assert.throws(() => fase2Stub(), (err: Error) => {
            assert.ok(String(err.message).includes(KONTRAK_MSG.FASE2_STUB));
            return true;
        });
    });
});
