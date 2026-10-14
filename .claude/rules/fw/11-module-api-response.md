<!-- Kontrak return handler modul Node & parsing res.result di Vue — cegah double-wrap { result: [...] } -->


# FW-Integra — respons modul (`result` tidak berlapis)

Dispatcher: `handler.handle()` → `normalizeModuleHandlerResult()` (`apps/api/src/framework/apiResponse.ts`) → `sendFwSuccess()` → body HTTP.

## Bentuk body sukses (yang dibaca Vue)

```json
{
  "success": true,
  "message": "ok",
  "result": <payload>,
  "total": 100,
  "page": 1,
  "limit": 25,
  "pages": 5
}
```

- **`result`** = data utama (array baris, satu objek, `{ ok: true }`, string picklist, dll.).
- **`total` / `page` / `limit` / `pages`** hanya untuk list paginasi — di **root body**, bukan di dalam `result`.
- **`message`** di root bisa diganti (mis. dari handler mutasi) lewat field `message` pada return handler.

## Return handler (`apps/mod/{id}/{id}.ts`) — WAJIB

| Jenis action | Return | Jangan |
|--------------|--------|--------|
| List / picklist (tanpa paginasi) | `return await queryRows(...)` — **array** | `return { result: await queryRows() }` |
| List paginasi | `return listResponse(rows, total, page, limit)` dari `apps/mod/_shared/fwModuleHelpers.js` | Array mentah tanpa meta jika UI pakai `AppPaginatorBar` |
| Satu record / detail | `return row` atau objek tunggal | `return { result: row }` kecuali perlu `message` (lihat mutasi) |
| Mutasi + pesan | `return { result: { ok: true }, message: '…' }` | `return { result: { result: … } }` |

Acuan: `apps/mod/dev-sample-customer/dev-sample-customer.ts` (list paginasi), `apps/mod/dev-modules/dev-modules.ts` / `apps/mod/fw-berita/fw-berita.ts` (list array atau listResponse). Modul domain di proyek fork memakai pola yang sama.

**Dilarang** membungkus lagi data yang sudah berupa `listResponse` atau array.

## Parsing di Vue (`apps/mod/**/*.vue`)

Setelah `const res = await module(moduleId, option, action, data)`:

```javascript
/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}
```

| Kebutuhan | Kode |
|-----------|------|
| Baris tabel / picklist | `rows.value = unwrapList(res.result)` |
| List paginasi | `rows.value = unwrapList(res.result)` · `total.value = Number(res.total ?? res.result?.total ?? 0)` |
| Satu objek | `const row = res.result?.result ?? res.result` (atau langsung `res.result` jika handler return objek tunggal) |
| Cek sukses mutasi | `res.result?.ok` atau `res.success` |

**Jangan** mengasumsikan `res.result` selalu array atau selalu `{ result: … }` — gunakan `unwrapList` / akses eksplisit di atas.

## Checklist modul baru / refactor

1. Handler list: array **atau** `listResponse`, tanpa `{ result: data }` ekstra.
2. Vue: `unwrapList(res.result)` untuk daftar; `res.total` untuk paginator server-side.
3. Uji Network: field `result` di response = array/objek final, bukan `{ result: […] }`.
4. Setelah ubah `apps/api/src/framework/`, restart `npm run server:dev`.

Rujukan teknis: `apps/api/src/routes/fwModule.ts`, `apps/api/src/framework/fwReply.ts`, skill **`fw-integra-development`** (API Contract).
