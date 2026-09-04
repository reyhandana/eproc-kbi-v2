import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertEoMgtReadOnly, EO_MGT_GROUP_ID } from './eoMgtReadOnly.js';

describe('assertEoMgtReadOnly', () => {
  it('mengizinkan data.list untuk eo-mgt', () => {
    assert.doesNotThrow(() => assertEoMgtReadOnly(EO_MGT_GROUP_ID, 'data', 'list'));
  });

  it('menolak surat.insert untuk eo-mgt', () => {
    assert.throws(
      () => assertEoMgtReadOnly(EO_MGT_GROUP_ID, 'surat', 'insert'),
      (e: Error) => e.message.startsWith('ERR_RBAC_403'),
    );
  });

  it('mengizinkan mutasi untuk grup lain', () => {
    assert.doesNotThrow(() => assertEoMgtReadOnly('eo-adm', 'surat', 'insert'));
  });

  it('mengizinkan mutasi bila activeGroupId null', () => {
    assert.doesNotThrow(() => assertEoMgtReadOnly(null, 'surat', 'insert'));
  });
});
