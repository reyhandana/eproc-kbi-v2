<!-- Highlight pencarian tabel — pola di dev-ref-customer (RefHighlightText / AppHighlightText) -->


# Highlight pencarian tabel

**Acuan:** [`apps/mod/dev-ref-customer/components/RefHighlightText.vue`](apps/mod/dev-ref-customer/components/RefHighlightText.vue) + `appliedKeyword` di `CustomerListView` / detail orders.

Bila list punya search teks: tandai kecocokan di sel teks yang relevan. Boleh komponen lokal (seperti acuan) atau global **`AppHighlightText`**. Util SSOT: `apps/web/resources/js/utils/highlight.js` (hindari XSS / regex duplikat).

## Pola state

```js
const keyword = ref('');
/** Keyword terakhir diterapkan ke list — untuk highlight. */
const appliedKeyword = ref('');

async function loadList() {
  appliedKeyword.value = keyword.value.trim();
  // ... API
}
```

Jangan highlight dari input sebelum Cari/load selesai.

Skill: **`fw-formatters-utils`**. Rule UI: **`fw/03-ui-primevue.md`**.
