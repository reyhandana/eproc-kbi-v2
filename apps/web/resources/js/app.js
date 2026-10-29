import '../css/app.css';
import './bootstrap';
import './themes/base.css';
import '../css/tabler-icons-fw.css';
import 'vue3-toastify/dist/index.css';
import 'vue3-colorpicker/style.css';

import { createApp } from 'vue';
import { createPinia } from 'pinia';
import piniaPersistedstate from 'pinia-plugin-persistedstate';
import axios from 'axios';

import PrimeVue from 'primevue/config';
import Lara from '@primeuix/themes/lara';
import 'primeicons/primeicons.css';

import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import Dialog from 'primevue/dialog';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import AppColumn from './components/ui/AppColumn.vue';
import Toolbar from 'primevue/toolbar';
import Tag from 'primevue/tag';
import Toast from 'primevue/toast';
import ToastService from 'primevue/toastservice';
import Panel from 'primevue/panel';
import Fieldset from 'primevue/fieldset';
import Card from 'primevue/card';
import Avatar from 'primevue/avatar';
import Message from 'primevue/message';
import InputSwitch from 'primevue/inputswitch';
import Checkbox from 'primevue/checkbox';
import Dropdown from 'primevue/dropdown';
import Select from 'primevue/select';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import PanelMenu from 'primevue/panelmenu';
import TabView from 'primevue/tabview';
import TabPanel from 'primevue/tabpanel';
import Tabs from 'primevue/tabs';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanels from 'primevue/tabpanels';
import ProgressSpinner from 'primevue/progressspinner';
import InputNumber from 'primevue/inputnumber';
import SelectButton from 'primevue/selectbutton';
import Password from 'primevue/password';
import Paginator from 'primevue/paginator';
import Divider from 'primevue/divider';
import MultiSelect from 'primevue/multiselect';
import Skeleton from 'primevue/skeleton';
import Popover from 'primevue/popover';
import FloatLabel from 'primevue/floatlabel';
import Menubar from 'primevue/menubar';
import ContextMenu from 'primevue/contextmenu';
import ToggleSwitch from 'primevue/toggleswitch';
import DatePicker from 'primevue/datepicker';
import SplitButton from 'primevue/splitbutton';
import router from './router';
import App from './App.vue';
import { useAuthStore } from './stores/auth';
import { installVueFilters } from './plugins/vueFilters.js';
import { NAMA_BULAN, NAMA_HARI } from './utils/formatters.js';
import AppSelect from './components/ui/AppSelect.vue';
import AppColorPicker from './components/ui/AppColorPicker.vue';
import AppTable from './components/ui/AppTable.vue';
import AppTableToolbar from './components/ui/AppTableToolbar.vue';
import AppTableSearchBar from './components/ui/AppTableSearchBar.vue';
import AppTableFooterbar from './components/ui/AppTableFooterbar.vue';
import AppPaginatorBar from './components/ui/AppPaginatorBar.vue';
import AppIconPicker from './components/ui/AppIconPicker.vue';
import AppHighlightText from './components/ui/AppHighlightText.vue';
import AppPageAlert from './components/ui/AppPageAlert.vue';
import AppModalDialog from './components/ui/AppModalDialog.vue';
import AppFormDialog from './components/ui/AppFormDialog.vue';
import AppFileDropzone from './components/ui/AppFileDropzone.vue';
import AppDocumentPreview from './components/ui/AppDocumentPreview.vue';
import AppFilePreview from './components/ui/AppFilePreview.vue';
import { installDocumentViewer } from './plugins/documentViewer.js';
import AppStatusBadge from './components/ui/AppStatusBadge.vue';
import AppFilterActions from './components/ui/AppFilterActions.vue';
import Splitter from 'primevue/splitter';
import SplitterPanel from 'primevue/splitterpanel';
import Badge from 'primevue/badge';
const app = createApp(App);

installVueFilters(app);

app.use(PrimeVue, {
    theme: {
        preset: Lara,
        options: {
            darkModeSelector: '.p-dark',
        },
    },
    ripple: true,
    pt: {
        password: {
            root: 'relative flex w-full',
            input: 'w-full px-3 py-2 pr-10 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 dark:bg-gray-800 dark:border-gray-600',
            toggleMaskButton:
                'absolute right-0 top-0 h-full px-3 flex items-center text-gray-400 hover:text-gray-600',
        },
    },
});

// Locale Indonesia untuk komponen PrimeVue (DatePicker: "15 Oktober 2026", hari Senin–Minggu).
// Digabung ke locale bawaan agar kunci lain (filter DataTable, aria) tetap ada.
const primeConfig = app.config.globalProperties.$primevue?.config;
if (primeConfig) {
    primeConfig.locale = {
        ...primeConfig.locale,
        firstDayOfWeek: 1,
        dayNames: NAMA_HARI,
        dayNamesShort: NAMA_HARI.map((h) => h.slice(0, 3)),
        dayNamesMin: NAMA_HARI.map((h) => h.slice(0, 2)),
        monthNames: NAMA_BULAN,
        monthNamesShort: NAMA_BULAN.map((b) => b.slice(0, 3)),
        today: 'Hari ini',
        clear: 'Bersihkan',
        weekHeader: 'Mg',
        dateFormat: 'dd/mm/yy',
    };
}

app.use(ToastService);

app.component('Button', Button);
app.component('InputText', InputText);
app.component('Textarea', Textarea);
app.component('Dialog', Dialog);
app.component('DataTable', DataTable);
app.component('Column', Column);
app.component('Toolbar', Toolbar);
app.component('Tag', Tag);
app.component('Toast', Toast);
app.component('Panel', Panel);
app.component('Fieldset', Fieldset);
app.component('Card', Card);
app.component('Avatar', Avatar);
app.component('Message', Message);
app.component('InputSwitch', InputSwitch);
app.component('Checkbox', Checkbox);
app.component('Dropdown', Dropdown);
app.component('Select', Select);
app.component('IconField', IconField);
app.component('InputIcon', InputIcon);
app.component('InputGroup', InputGroup);
app.component('InputGroupAddon', InputGroupAddon);
app.component('PanelMenu', PanelMenu);
app.component('TabView', TabView);
app.component('TabPanel', TabPanel);
app.component('Tabs', Tabs);
app.component('Tab', Tab);
app.component('TabList', TabList);
app.component('TabPanels', TabPanels);
app.component('ProgressSpinner', ProgressSpinner);
app.component('InputNumber', InputNumber);
app.component('SelectButton', SelectButton);
app.component('Password', Password);
app.component('Paginator', Paginator);
app.component('Divider', Divider);
app.component('MultiSelect', MultiSelect);
app.component('Skeleton', Skeleton);
app.component('Popover', Popover);
app.component('AppSelect', AppSelect);
app.component('AppColorPicker', AppColorPicker);
app.component('AppTable', AppTable);
app.component('AppColumn', AppColumn);
app.component('AppTableToolbar', AppTableToolbar);
app.component('AppTableSearchBar', AppTableSearchBar);
app.component('AppTableFooterbar', AppTableFooterbar);
app.component('AppPaginatorBar', AppPaginatorBar);
app.component('AppIconPicker', AppIconPicker);
app.component('AppHighlightText', AppHighlightText);
app.component('AppPageAlert', AppPageAlert);
app.component('AppModalDialog', AppModalDialog);
app.component('AppFormDialog', AppFormDialog);
app.component('AppFileDropzone', AppFileDropzone);
app.component('AppDocumentPreview', AppDocumentPreview);
app.component('AppFilePreview', AppFilePreview);
app.component('AppStatusBadge', AppStatusBadge);
app.component('AppFilterActions', AppFilterActions);
app.component('FloatLabel', FloatLabel);
app.component('DatePicker', DatePicker);
app.component('SplitButton', SplitButton);
app.component('Splitter', Splitter);
app.component('SplitterPanel', SplitterPanel);
app.component('Badge', Badge);
app.component('Menubar', Menubar);
app.component('ContextMenu', ContextMenu);
app.component('ToggleSwitch', ToggleSwitch);
const pinia = createPinia();
pinia.use(piniaPersistedstate);

app.use(pinia);
app.use(router);

axios.defaults.baseURL = import.meta.env.VITE_API_BASE_URL || '';
axios.defaults.headers.common.Accept = 'application/json';
axios.defaults.withCredentials = true;

/** Antrian refresh token tunggal (A7) — hindari race 401 paralel. */
let refreshSessionPromise = null;

/**
 * Coba refresh sesi sekali lalu ulangi request asal.
 */
async function retryAfterRefresh(failedConfig, pinia) {
    const auth = useAuthStore(pinia);
    if (!refreshSessionPromise) {
        refreshSessionPromise = auth.tryRestoreSession().finally(() => {
            refreshSessionPromise = null;
        });
    }
    const ok = await refreshSessionPromise;
    if (!ok) {
        return null;
    }

    const retryConfig = { ...failedConfig, __fwRetried: true };
    retryConfig.headers = {
        ...(failedConfig.headers ?? {}),
        Authorization: `Bearer ${auth.token}`,
        'X-Session-Id': auth.session_id ?? '',
    };

    return axios(retryConfig);
}

/** Selaraskan header auth dari Pinia pada setiap request (hindari 401 setelah HMR / refresh partial). */
axios.interceptors.request.use((config) => {
    const auth = useAuthStore(pinia);
    if (auth.token) {
        config.headers.Authorization = `Bearer ${auth.token}`;
    }
    if (auth.session_id) {
        config.headers['X-Session-Id'] = auth.session_id;
    }
    return config;
});

/** Sesi invalid (401) — coba refresh token lalu redirect login (kecuali login/refresh). */
axios.interceptors.response.use(
    (response) => response,
    async (error) => {
        const status = error?.response?.status;
        const config = error?.config;
        const url = String(config?.url ?? '');
        const isAuthEndpoint = url.includes('/api/auth/login') || url.includes('/api/auth/refresh');

        if (
            status === 401 &&
            config &&
            !config.__fwRetried &&
            !isAuthEndpoint
        ) {
            const auth = useAuthStore(pinia);
            const retried = await retryAfterRefresh(config, pinia);
            if (retried !== null) {
                return retried;
            }
            if (auth.token || auth.session_id) {
                auth.clearClientSession();
                const base = (typeof import.meta.env.BASE_URL === 'string' ? import.meta.env.BASE_URL : '/').replace(
                    /\/$/,
                    '',
                );
                const path = window.location.pathname ?? '';
                if (!path.endsWith('/login')) {
                    window.location.replace(`${base}/login`);
                }
            }
        }

        return Promise.reject(error);
    },
);

installDocumentViewer(app)
    .catch((err) => {
        console.error(err);
    })
    .finally(() => {
        app.mount('#app');
    });

