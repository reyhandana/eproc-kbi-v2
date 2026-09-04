import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    isExplicitTransactionBatch,
    isReadQueryInMultiStatementBatch,
    isTransactionControlKeyword,
    splitSqlStatements,
} from './sql-split-statements.js';

describe('isExplicitTransactionBatch', () => {
    it('mengenali BEGIN … COMMIT (PostgreSQL / MySQL)', () => {
        const sql = 'BEGIN;\nUPDATE t SET x = 1;\nCOMMIT;';
        assert.equal(isExplicitTransactionBatch(sql), true);
    });

    it('mengenali START TRANSACTION … ROLLBACK (MySQL)', () => {
        const sql = 'START TRANSACTION;\nDELETE FROM t WHERE id = 1;\nROLLBACK;';
        assert.equal(isExplicitTransactionBatch(sql), true);
    });

    it('mengenali BEGIN … END (PostgreSQL)', () => {
        const sql = 'BEGIN;\nINSERT INTO t (a) VALUES (1);\nEND;';
        assert.equal(isExplicitTransactionBatch(sql), true);
    });

    it('mengenali BEGIN TRANSACTION … COMMIT TRANSACTION (SQL Server)', () => {
        const sql = 'BEGIN TRANSACTION;\nUPDATE t SET x = 1;\nCOMMIT TRANSACTION;';
        assert.equal(isExplicitTransactionBatch(sql), true);
    });

    it('mengenali BEGIN TRAN … COMMIT TRAN (SQL Server)', () => {
        const sql = 'BEGIN TRAN;\nUPDATE t SET x = 1;\nCOMMIT TRAN;';
        assert.equal(isExplicitTransactionBatch(sql), true);
    });

    it('mengenali BEGIN TRAN … ROLLBACK TRAN (SQL Server)', () => {
        const sql = 'BEGIN TRAN;\nDELETE FROM t WHERE id = 1;\nROLLBACK TRAN;';
        assert.equal(isExplicitTransactionBatch(sql), true);
    });

    it('menolak batch tanpa penutup transaksi', () => {
        const sql = 'BEGIN;\nUPDATE t SET x = 1;';
        assert.equal(isExplicitTransactionBatch(sql), false);
    });

    it('menolak batch tanpa awal transaksi', () => {
        const sql = 'UPDATE t SET x = 1;\nCOMMIT;';
        assert.equal(isExplicitTransactionBatch(sql), false);
    });
});

describe('isTransactionControlKeyword', () => {
    it('mengenali kata kunci kontrol transaksi', () => {
        assert.equal(isTransactionControlKeyword('BEGIN'), true);
        assert.equal(isTransactionControlKeyword('START'), true);
        assert.equal(isTransactionControlKeyword('COMMIT'), true);
        assert.equal(isTransactionControlKeyword('ROLLBACK'), true);
        assert.equal(isTransactionControlKeyword('INSERT'), false);
    });
});

describe('isReadQueryInMultiStatementBatch', () => {
    it('mengizinkan SELECT di dalam BEGIN … COMMIT', () => {
        const sql = 'BEGIN;\nSELECT 1;\nCOMMIT;';
        assert.equal(isReadQueryInMultiStatementBatch(sql), false);
    });

    it('tetap menolak SELECT multi-query tanpa transaksi eksplisit', () => {
        const sql = 'SELECT 1;\nSELECT 2;';
        assert.equal(isReadQueryInMultiStatementBatch(sql), true);
    });
});

describe('splitSqlStatements', () => {
    it('memecah statement transaksi', () => {
        const parts = splitSqlStatements('BEGIN; UPDATE t SET x=1; COMMIT;');
        assert.deepEqual(parts, ['BEGIN', 'UPDATE t SET x=1', 'COMMIT']);
    });

    it('memecah BEGIN TRAN / COMMIT TRAN SQL Server', () => {
        const parts = splitSqlStatements('BEGIN TRAN; UPDATE t SET x=1; COMMIT TRAN;');
        assert.deepEqual(parts, ['BEGIN TRAN', 'UPDATE t SET x=1', 'COMMIT TRAN']);
    });
});
