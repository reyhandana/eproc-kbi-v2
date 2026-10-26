import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isModuleTabClosable, planStartupModuleOpen, resolveHomeModuleId } from './fwStartupModule.js';

describe('planStartupModuleOpen', () => {
    it('tidak membuka bila tidak ada module_id startup', () => {
        assert.deepEqual(
            planStartupModuleOpen({
                startupModuleId: '',
                deepLinkModuleId: 'dev-user-group-management',
                alreadyOpen: false,
            }),
            { open: false, activate: false },
        );
    });

    it('tidak membuka ulang bila tab startup sudah ada', () => {
        assert.deepEqual(
            planStartupModuleOpen({
                startupModuleId: 'dashboard',
                deepLinkModuleId: 'dev-user-group-management',
                alreadyOpen: true,
            }),
            { open: false, activate: false },
        );
    });

    it('membuka dan mengaktifkan startup saat tidak ada deep-link', () => {
        assert.deepEqual(
            planStartupModuleOpen({
                startupModuleId: 'dashboard',
                deepLinkModuleId: null,
                alreadyOpen: false,
            }),
            { open: true, activate: true },
        );
    });

    it('membuka startup tanpa mengaktifkan saat URL menunjuk modul lain', () => {
        assert.deepEqual(
            planStartupModuleOpen({
                startupModuleId: 'dashboard',
                deepLinkModuleId: 'dev-user-group-management',
                alreadyOpen: false,
            }),
            { open: true, activate: false },
        );
    });

    it('membuka dan mengaktifkan bila deep-link adalah modul startup itu sendiri', () => {
        assert.deepEqual(
            planStartupModuleOpen({
                startupModuleId: 'dashboard',
                deepLinkModuleId: 'dashboard',
                alreadyOpen: false,
            }),
            { open: true, activate: true },
        );
    });
});

describe('isModuleTabClosable', () => {
    it('mengunci tab first-load agar dashboard selalu terbuka', () => {
        assert.equal(isModuleTabClosable('dashboard', 'tabpanel', 'dashboard'), false);
    });

    it('mengikuti onview tab-no-close untuk modul lain', () => {
        assert.equal(isModuleTabClosable('fw-berita', 'tab-no-close', 'dashboard'), false);
        assert.equal(isModuleTabClosable('fw-berita', 'tabpanel', 'dashboard'), true);
    });
});

describe('resolveHomeModuleId', () => {
    it('memakai first_load_module grup bila ada', () => {
        assert.equal(
            resolveHomeModuleId({
                groups: [{ group_id: 'developer', level: 9, meta: { first_load_module: 'dashboard' } }],
                active_group_id: 'developer',
            }),
            'dashboard',
        );
    });

    it('fallback ke dashboard bila first-load kosong', () => {
        assert.equal(
            resolveHomeModuleId({
                groups: [{ group_id: 'developer', level: 9, meta: {} }],
                active_group_id: 'developer',
                user: { param10: '' },
            }),
            'dashboard',
        );
    });

    it('memakai default sistem hanya bila grup dan param10 kosong', () => {
        assert.equal(
            resolveHomeModuleId({
                groups: [{ group_id: 'developer', level: 9, meta: {} }],
                active_group_id: 'developer',
                user: { param10: '' },
                config: { ui_startup_module_id: 'plan' },
            }),
            'plan',
        );
    });

    it('modul grup mengalahkan default sistem', () => {
        assert.equal(
            resolveHomeModuleId({
                groups: [{ group_id: 'developer', level: 9, meta: { first_load_module: 'dashboard' } }],
                active_group_id: 'developer',
                user: { param10: 'plan' },
                config: { ui_startup_module_id: 'request' },
            }),
            'dashboard',
        );
    });
});
