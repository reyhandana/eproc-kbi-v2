import { defineStore } from 'pinia';

export const useLayoutStore = defineStore('layout', {
    state: () => ({
        sidebarCollapsed: false,
        sidebarRightVisible: true,
    }),
    actions: {
        toggleSidebar() {
            this.sidebarCollapsed = !this.sidebarCollapsed;
        },
        toggleSidebarRight() {
            this.sidebarRightVisible = !this.sidebarRightVisible;
        },
    },
    persist: true,
});
