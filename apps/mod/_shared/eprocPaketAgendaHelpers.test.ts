/**
 * Tes map agenda: tahap → event, range, validasi field.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    manualToEvent,
    overlapsRange,
    parseRange,
    resolveTahapBounds,
    tahapToEvent,
    toDate,
    validateAgendaFields,
    warnaTahapHex,
} from './eprocPaketAgendaHelpers.js';

describe('warnaTahapHex', () => {
    it('mengembalikan hex untuk pengumuman dan fallback', () => {
        assert.match(warnaTahapHex('pengumuman'), /^#[0-9a-fA-F]{6}$/);
        assert.match(warnaTahapHex('kode_tidak_ada'), /^#[0-9a-fA-F]{6}$/);
    });
});

describe('resolveTahapBounds / tahapToEvent', () => {
    const now = new Date('2026-10-27T12:00:00+07:00');
    it('pakai rencana mulai/selesai', () => {
        const b = resolveTahapBounds({
            paket_tahap_mulai: '2026-10-01',
            paket_tahap_selesai: '2026-10-05',
            paket_tahap_dibuka_pada: null,
            paket_tahap_ditutup_pada: null,
            paket_tahap_status: 'pending',
        }, now);
        assert.ok(b);
        assert.equal(b!.start.getTime(), toDate('2026-10-01')!.getTime());
        assert.equal(b!.end.getTime(), toDate('2026-10-05')!.getTime());
    });
    it('satu ujung → satu hari', () => {
        const b = resolveTahapBounds({
            paket_tahap_mulai: '2026-10-10T00:00:00+07:00',
            paket_tahap_selesai: null,
            paket_tahap_dibuka_pada: null,
            paket_tahap_ditutup_pada: null,
            paket_tahap_status: 'pending',
        }, now);
        assert.ok(b);
        assert.equal(b!.start.getTime(), b!.end.getTime());
    });
    it('ongoing tanpa tutup → end = now', () => {
        const b = resolveTahapBounds({
            paket_tahap_mulai: null,
            paket_tahap_selesai: null,
            paket_tahap_dibuka_pada: '2026-10-01T00:00:00+07:00',
            paket_tahap_ditutup_pada: null,
            paket_tahap_status: 'ongoing',
        }, now);
        assert.ok(b);
        assert.equal(b!.end.getTime(), now.getTime());
    });
    it('tanpa tanggal → null event', () => {
        assert.equal(tahapToEvent({
            paket_tahap_id: 'a',
            paket_id: 'p',
            paket_judul: 'X',
            paket_kode: null,
            tahap_kode: 'aanwijzing',
            tahap_nama: 'Aanwijzing',
            paket_tahap_mulai: null,
            paket_tahap_selesai: null,
            paket_tahap_dibuka_pada: null,
            paket_tahap_ditutup_pada: null,
            paket_tahap_status: 'pending',
        }, now), null);
    });
    it('judul tahap · paket', () => {
        const ev = tahapToEvent({
            paket_tahap_id: 't1',
            paket_id: 'p1',
            paket_judul: 'Paket A',
            paket_kode: 'PK-1',
            tahap_kode: 'aanwijzing',
            tahap_nama: 'Aanwijzing',
            paket_tahap_mulai: '2026-10-01T00:00:00+07:00',
            paket_tahap_selesai: '2026-10-02T00:00:00+07:00',
            paket_tahap_dibuka_pada: null,
            paket_tahap_ditutup_pada: null,
            paket_tahap_status: 'pending',
        }, now);
        assert.equal(ev?.id, 'tahap:t1');
        assert.equal(ev?.editable, false);
        assert.match(String(ev?.title), /Aanwijzing/);
        assert.equal(ev?.extendedProps.source, 'tahap');
    });
});

describe('manualToEvent / validate / range', () => {
    it('manual id prefix dan editable true', () => {
        const ev = manualToEvent({
            paket_agenda_id: 'm1',
            paket_id: 'p1',
            paket_judul: 'Paket A',
            paket_kode: null,
            paket_tahap_id: null,
            tahap_kode: null,
            paket_agenda_judul: 'Rapat',
            paket_agenda_uraian: null,
            paket_agenda_mulai: '2026-10-10T09:00:00+07:00',
            paket_agenda_selesai: '2026-10-10T10:00:00+07:00',
            paket_agenda_all_day: false,
            paket_agenda_warna: '#336699',
        });
        assert.equal(ev.id, 'manual:m1');
        assert.equal(ev.editable, true);
        assert.equal(ev.backgroundColor, '#336699');
        assert.equal(ev.extendedProps.source, 'manual');
    });
    it('validate menolak judul kosong dan selesai < mulai', () => {
        assert.equal(validateAgendaFields({
            judul: '  ',
            mulai: '2026-10-01',
            selesai: '2026-10-02',
            paket_id: 'p',
        }).ok, false);
        assert.equal(validateAgendaFields({
            judul: 'X',
            mulai: '2026-10-05',
            selesai: '2026-10-01',
            paket_id: 'p',
        }).ok, false);
    });
    it('parseRange dan overlaps', () => {
        const r = parseRange({ range_start: '2026-10-01', range_end: '2026-10-31' });
        assert.ok(overlapsRange(new Date('2026-10-15'), new Date('2026-10-16'), r.start, r.end));
        assert.equal(overlapsRange(new Date('2026-09-01'), new Date('2026-09-02'), r.start, r.end), false);
        assert.throws(() => parseRange({}), /INVALID_RANGE/);
    });
});
