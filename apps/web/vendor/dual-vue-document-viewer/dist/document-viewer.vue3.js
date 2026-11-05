/* Universal Document Viewer · VUE3 · browser/no-build · MIT */
/*
 * Universal Document Viewer for Vue 2 / Vue 3 (JavaScript / browser script / no bundler)
 * License: MIT. Dependencies loaded lazily from configurable CDNs.
 * Usage: <script src="document-viewer.js"></script>
 *        <document-viewer :src="file" :locked="true"></document-viewer>
 * Also exposed as window.DocumentViewer for components: { DocumentViewer: window.DocumentViewer }
 */
(function (global) {
  'use strict';

  if (!global.Vue || typeof global.Vue.createApp !== 'function') {
    throw new Error('[DocumentViewer] Muat Vue 3.x (full global build) sebelum document-viewer.vue3.js.');
  }

  var urls = {
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
    jszip: 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
    docx: 'https://cdn.jsdelivr.net/npm/docx-preview@0.4.1/dist/docx-preview.min.js',
    xlsx: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'
  };
  var scriptPromises = {};
  var docxInstanceSequence = 0;
  // Non-reactive internal resources live outside Vue component proxies.
  // Required because Vue 3 does not expose properties prefixed with '_' on this.
  var privateState = new WeakMap();
  function runtime(vm) {
    var s = privateState.get(vm);
    if (!s) {
      s = { generation: 0, paintId: 0, renderTask: null, pdfDoc: null,
        workbook: null, blob: null, ownedUrls: [], officeTimer: null,
        onFullscreenChange: null, disposed: false };
      privateState.set(vm, s);
    }
    return s;
  }

  function addScript(url) {
    if (scriptPromises[url]) return scriptPromises[url];
    scriptPromises[url] = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.async = true;
      script.src = url;
      script.onload = resolve;
      script.onerror = function () {
        delete scriptPromises[url];
        reject(new Error('Gagal memuat library dari: ' + url + '. Pastikan CDN dapat diakses atau atur DocumentViewer.configure().'));
      };
      document.head.appendChild(script);
    });
    return scriptPromises[url];
  }

  function extension(name) {
    var match = /\.([a-z0-9]+)$/i.exec(name || '');
    return match ? match[1].toLowerCase() : '';
  }

  function guessFilename(src) {
    if (src && typeof src === 'object' && src.name) return src.name;
    if (typeof src === 'string') {
      try {
        var last = src.split(/[?#]/)[0].split('/').pop();
        return decodeURIComponent(last || '') || 'document';
      } catch (_) { return 'document'; }
    }
    return 'document';
  }

  function detectKind(name, mime) {
    var ext = extension(name);
    var images = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'svg'];
    if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
    if (images.indexOf(ext) !== -1 || /^image\//i.test(mime)) return 'image';
    if (['doc', 'docx', 'xls', 'xlsx', 'xlsm', 'ppt', 'pptx'].indexOf(ext) !== -1) return 'office';
    if (['csv', 'ods'].indexOf(ext) !== -1) return 'excel';
    if (['txt', 'log', 'json', 'xml', 'md', 'markdown', 'yaml', 'yml', 'sql', 'js', 'css'].indexOf(ext) !== -1 || /^text\//i.test(mime)) return 'text';
    if (['mp4', 'webm', 'ogv', 'mov'].indexOf(ext) !== -1 || /^video\//i.test(mime)) return 'video';
    if (['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].indexOf(ext) !== -1 || /^audio\//i.test(mime)) return 'audio';
    return 'unknown';
  }

  function excelColumn(index) {
    var label = '';
    index += 1;
    while (index > 0) {
      index--;
      label = String.fromCharCode(65 + index % 26) + label;
      index = Math.floor(index / 26);
    }
    return label;
  }

  // External previews require a direct HTTPS URL reachable by provider servers.
  // This is an eligibility heuristic, NOT a guarantee that a URL is truly public.
  function publicFileUrl(src) {
    if (typeof src !== 'string' || !/^https:\/\//i.test(src)) return '';
    try {
      var url = new URL(src);
      var host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
      if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local') ||
          /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
          /^169\.254\./.test(host) || /^127\./.test(host)) return '';
      return src;
    } catch (_) { return ''; }
  }

  function publicOfficeUrl(src) {
    var url = publicFileUrl(src);
    return url ? 'https://view.officeapps.live.com/op/embed.aspx?src=' + encodeURIComponent(url) : '';
  }

  function publicGoogleUrl(src) {
    var url = publicFileUrl(src);
    return url ? 'https://docs.google.com/gview?embedded=true&url=' + encodeURIComponent(url) : '';
  }

  var DocumentViewer = {
    name: 'DocumentViewer',
    props: {
      src: { default: null },
      filename: { type: String, default: '' },
      mimeType: { type: String, default: '' },
      width: { type: String, default: '100%' },
      height: { type: String, default: '650px' },
      locked: { type: Boolean, default: false },
      allowDownload: { type: Boolean, default: true },
      // Office engine choice: local | microsoft | google (no auto-fallback chain).
      viewerDefault: { type: String, default: 'local' },
      docxFitWidth: { type: Boolean, default: true },
      docxOptions: { type: Object, default: function () { return {}; } },
      maxRows: { type: Number, default: 250 },
      maxColumns: { type: Number, default: 30 },
      requestHeaders: { type: Object, default: function () { return {}; } },
      requestCredentials: { type: String, default: 'same-origin' },
      watermark: { type: String, default: '' },
      showToolbar: { type: Boolean, default: true }
    },
    data: function () {
      return {
        status: 'idle',
        engine: '',
        errorMessage: '',
        page: 1,
        pageCount: 0,
        zoom: 1,
        sheets: [],
        activeSheet: 0,
        rows: [],
        columns: [],
        firstRow: 1,
        totalRows: 0,
        totalColumns: 0,
        textContent: '',
        mediaUrl: '',
        isFullscreen: false,
        officeState: 'idle',
        officeAttemptId: 0,
        activeViewer: 'local',
        docxRendering: false,
        docxRenderKey: 0,
        docxClass: 'dv-docx-' + (++docxInstanceSequence)
      };
    },
    computed: {
      displayName: function () { return this.filename || guessFilename(this.src); },
      fileExt: function () { return extension(this.displayName); },
      kind: function () {
        return detectKind(this.displayName, this.mimeType || (this.src instanceof Blob ? this.src.type : ''));
      },
      downloadEnabled: function () { return this.allowDownload && !this.locked; },
      showOfficeViewerSwitch: function () { return this.kind === 'office' && !!this.src; },
      onlineSourceUrl: function () {
        if (this.kind !== 'office' || Object.keys(this.requestHeaders || {}).length || this.requestCredentials === 'include') return '';
        return publicFileUrl(this.src);
      },
      canOnlineViewer: function () { return !!this.onlineSourceUrl; },
      canLocalOffice: function () {
        return this.fileExt === 'docx' || ['xls', 'xlsx', 'xlsm'].indexOf(this.fileExt) !== -1;
      },
      // The iframe URL changes with the active provider; both versions use the same logic.
      officeEmbedUrl: function () {
        if (!this.onlineSourceUrl) return '';
        if (this.engine === 'microsoft') return publicOfficeUrl(this.src);
        if (this.engine === 'google') return publicGoogleUrl(this.src);
        return '';
      },
      engineLabel: function () {
        return { pdf: 'PDF.js', image: 'Gambar', microsoft: 'Microsoft Office', google: 'Google Docs Viewer', docx: 'Word lokal', excel: 'Spreadsheet lokal', text: 'Teks', audio: 'Audio', video: 'Video' }[this.engine] || 'Pratinjau';
      },
      viewerSwitchName: function () { return 'dv-viewer-' + this.docxClass; },
      isBusy: function () { return this.status === 'loading'; }
    },
    watch: {
      src: function () { this.open(); },
      filename: function () { this.open(); },
      mimeType: function () { this.open(); },
      viewerDefault: function (value) {
        if (this.normalizeViewer(value) === this.activeViewer) return;
        this.open();
      },
      docxOptions: { deep: true, handler: function () { if (this.kind === 'office' && this.engine === 'docx') this.open(); } },
      docxFitWidth: function (newValue) { if (this.engine === 'docx' && newValue) this.$nextTick(this.fitDocxWidth); },
      requestHeaders: { deep: true, handler: function () { this.open(); } },
      requestCredentials: function () { this.open(); },
      maxRows: function () { if (this.engine === 'excel') this.showSheet(this.activeSheet); },
      maxColumns: function () { if (this.engine === 'excel') this.showSheet(this.activeSheet); }
    },
    mounted: function () {
      runtime(this).onFullscreenChange = this.syncFullscreen.bind(this);
      document.addEventListener('fullscreenchange', runtime(this).onFullscreenChange);
      this.open();
    },
    // Vue 2 lifecycle
    beforeDestroy: function () { this.disposeViewer(); },
    // Vue 3 lifecycle
    beforeUnmount: function () { this.disposeViewer(); },
    methods: {
      disposeViewer: function () {
        if (runtime(this).disposed) return;
        runtime(this).disposed = true;
        runtime(this).generation++;
        this.resetResources();
        document.removeEventListener('fullscreenchange', runtime(this).onFullscreenChange);
        privateState.delete(this);
      },
      resetResources: function () {
        runtime(this).paintId++;
        if (runtime(this).renderTask) {
          try { runtime(this).renderTask.cancel(); } catch (_) { /* Ignore cancellation */ }
          runtime(this).renderTask = null;
        }
        if (runtime(this).pdfDoc) {
          try { runtime(this).pdfDoc.destroy(); } catch (_) { /* Ignore cleanup error */ }
          runtime(this).pdfDoc = null;
        }
        runtime(this).workbook = null;
        runtime(this).blob = null;
        runtime(this).ownedUrls.forEach(function (url) { URL.revokeObjectURL(url); });
        runtime(this).ownedUrls = [];
      },
      normalizeViewer: function (value) {
        var mode = String(value || 'local').toLowerCase();
        if (mode === 'microsoft' || mode === 'google' || mode === 'local') return mode;
        return 'local';
      },
      resolveOfficeViewer: function () {
        var wanted = this.normalizeViewer(this.activeViewer || this.viewerDefault);
        if (wanted === 'local') return 'local';
        if (!this.onlineSourceUrl) return 'local';
        return wanted;
      },
      selectViewer: function (mode) {
        var next = this.normalizeViewer(mode);
        if (next !== 'local' && !this.canOnlineViewer) {
          this.$emit('provider-status', {
            engine: next,
            status: 'skipped',
            reason: 'source-not-public-https',
            verified: false,
            filename: this.displayName,
            attemptId: runtime(this).generation
          });
          return;
        }
        if (next === 'local' && !this.canLocalOffice && this.kind === 'office') {
          this.$emit('provider-status', {
            engine: 'local',
            status: 'skipped',
            reason: 'local-unsupported',
            verified: false,
            filename: this.displayName,
            attemptId: runtime(this).generation
          });
          return;
        }
        if (this.activeViewer === next && (
          (next === 'local' && (this.engine === 'docx' || this.engine === 'excel')) ||
          this.engine === next
        )) return;
        this.activeViewer = next;
        this.$emit('update:viewerDefault', next);
        this.$emit('viewer-change', { viewer: next, filename: this.displayName });
        this.open(true);
      },
      open: async function (keepActiveViewer) {
        var token = ++runtime(this).generation;
        this.resetResources();
        this.errorMessage = '';
        this.status = this.src ? 'loading' : 'idle';
        this.engine = '';
        this.page = 1;
        this.pageCount = 0;
        this.zoom = 1;
        this.sheets = [];
        this.rows = [];
        this.columns = [];
        this.mediaUrl = '';
        this.textContent = '';
        this.officeState = 'idle';
        this.officeAttemptId = 0;
        this.docxRendering = false;
        this.docxRenderKey++;
        if (!keepActiveViewer) this.activeViewer = this.normalizeViewer(this.viewerDefault);
        if (!this.src) return;
        if (this.kind !== 'office') {
          await this.loadLocal(token);
          return;
        }
        var viewer = this.resolveOfficeViewer();
        if (viewer !== this.activeViewer) {
          this.$emit('provider-status', {
            engine: this.activeViewer,
            status: 'skipped',
            reason: !this.onlineSourceUrl ? 'source-not-public-https' : 'viewer-unavailable',
            verified: false,
            filename: this.displayName,
            attemptId: token
          });
          this.activeViewer = viewer;
        }
        if (viewer === 'microsoft' || viewer === 'google') {
          this.activateOnline(viewer, token);
          return;
        }
        this.$emit('provider-change', { engine: 'local', filename: this.displayName });
        await this.loadLocal(token);
      },
      // Provider events distinguish an iframe's network lifecycle from document rendering.
      // Browser same-origin policy prevents checking Office/Google's actual document content.
      emitOfficeStatus: function (state, reason) {
        this.officeState = state;
        this.$emit('provider-status', {
          engine: this.engine,
          status: state,
          reason: reason,
          verified: false,
          filename: this.displayName,
          attemptId: this.officeAttemptId
        });
      },
      isCurrentOfficeAttempt: function (provider, attemptId) {
        return (provider === 'microsoft' || provider === 'google') &&
          this.engine === provider && this.officeAttemptId === attemptId &&
          attemptId === runtime(this).generation && !runtime(this).disposed;
      },
      activateOnline: function (provider, token) {
        if (token !== runtime(this).generation || runtime(this).disposed) return;
        this.activeViewer = provider;
        this.engine = provider;
        this.officeAttemptId = token;
        this.status = 'ready'; // Keeps iframe mounted. NOT a verified render-success state.
        this.errorMessage = '';
        this.$emit('provider-change', { engine: provider, filename: this.displayName });
        this.emitOfficeStatus('loading', 'iframe-pending');
      },
      onOfficeLoad: function (provider, attemptId) {
        // Arguments are captured when the iframe is rendered; ignore stale iframe events.
        if (provider && typeof provider === 'object' && provider.currentTarget) {
          if (provider.currentTarget.src !== this.officeEmbedUrl) return;
          provider = this.engine;
          attemptId = this.officeAttemptId;
        }
        if (provider == null) provider = this.engine;
        if (attemptId == null) attemptId = this.officeAttemptId;
        if (!this.isCurrentOfficeAttempt(provider, attemptId) || this.officeState !== 'loading') return;
        // iframe.onload only indicates the outer shell navigated — content is unverified.
        // No auto-fallback: user switches via header radio buttons.
        this.emitOfficeStatus('unverified', 'iframe-load');
      },
      onOfficeError: function (provider, attemptId) {
        if (provider && typeof provider === 'object' && provider.currentTarget) {
          if (provider.currentTarget.src !== this.officeEmbedUrl) return;
          provider = this.engine;
          attemptId = this.officeAttemptId;
        }
        if (provider == null) provider = this.engine;
        if (attemptId == null) attemptId = this.officeAttemptId;
        if (!this.isCurrentOfficeAttempt(provider, attemptId)) return;
        this.emitOfficeStatus('failed', 'iframe-error');
      },
      useLocal: function (token) {
        this.activeViewer = 'local';
        if (token == null) {
          if (this.engine === 'microsoft' || this.engine === 'google') this.emitOfficeStatus('skipped', 'manual-local');
          token = ++runtime(this).generation;
        }
        this.officeState = 'idle';
        if (!this.canLocalOffice && this.kind === 'office') {
          this.engine = '';
          this.fail(new Error('Preview lokal ' + (this.fileExt || 'Office').toUpperCase() + ' belum tersedia. Pilih Microsoft atau Google Docs bila URL HTTPS publik tersedia, atau konversikan ke PDF/DOCX/XLSX.'), token);
          return Promise.resolve();
        }
        this.engine = '';
        this.status = 'loading';
        this.errorMessage = '';
        this.$emit('provider-change', { engine: 'local', filename: this.displayName });
        return this.loadLocal(token);
      },
      ensureLibrary: async function (type) {
        if (type === 'pdf') {
          if (!global.pdfjsLib) await addScript(urls.pdf);
          if (!global.pdfjsLib) throw new Error('PDF.js tidak tersedia.');
          global.pdfjsLib.GlobalWorkerOptions.workerSrc = urls.pdfWorker;
        } else if (type === 'docx') {
          if (!global.JSZip) await addScript(urls.jszip);
          if (!global.docx || !global.docx.renderAsync) await addScript(urls.docx);
          if (!global.docx || !global.docx.renderAsync) throw new Error('docx-preview tidak tersedia.');
        } else if (type === 'excel') {
          if (!global.XLSX) await addScript(urls.xlsx);
          if (!global.XLSX) throw new Error('SheetJS tidak tersedia.');
        }
      },
      readBlob: async function (token) {
        var run = token == null ? runtime(this).generation : token;
        var source = this.src;
        if (runtime(this).blob) return runtime(this).blob;
        if (source instanceof Blob) {
          if (run === runtime(this).generation) runtime(this).blob = source;
          return source;
        }
        if (typeof source !== 'string') throw new Error('Sumber file harus URL, File, atau Blob.');
        // Encode spaces/parentheses in relative paths (e.g. local demo samples) for reliable fetch().
        var requestUrl = source;
        try {
          if (typeof location !== 'undefined' && location.href) {
            requestUrl = new URL(source, location.href).href;
          }
        } catch (_) { requestUrl = source; }
        var res;
        try {
          res = await fetch(requestUrl, {
            method: 'GET',
            headers: this.requestHeaders,
            credentials: this.requestCredentials
          });
        } catch (err) {
          var detail = (err && err.message) || String(err);
          if (/Failed to fetch|NetworkError|Load failed|CORS/i.test(detail)) {
            throw new Error('Gagal mengambil file (kemungkinan diblokir CORS). Host file harus mengizinkan origin halaman ini, atau muat lewat proxy/same-origin.');
          }
          throw new Error('Gagal mengambil file: ' + detail);
        }
        if (!res.ok) throw new Error('Gagal mengambil file (HTTP ' + res.status + ').');
        var blob = await res.blob();
        if (run === runtime(this).generation && this.src === source) runtime(this).blob = blob;
        return blob;
      },
      createMediaUrl: function (blob) {
        var u = URL.createObjectURL(blob);
        runtime(this).ownedUrls.push(u);
        return u;
      },
      loaded: function (token, name) {
        if (token !== runtime(this).generation) return;
        this.status = 'ready';
        this.$emit('loaded', { engine: name, filename: this.displayName });
      },
      fail: function (err, token) {
        if (token !== runtime(this).generation) return;
        this.status = 'error';
        this.errorMessage = (err && err.message) || String(err);
        this.$emit('error', this.errorMessage);
      },
      loadLocal: async function (token) {
        try {
          var fileType = this.kind;
          if (fileType === 'office') {
            if (this.fileExt === 'docx') fileType = 'docx';
            else if (['xls', 'xlsx', 'xlsm'].indexOf(this.fileExt) !== -1) fileType = 'excel';
            else throw new Error('Preview lokal untuk ' + this.fileExt.toUpperCase() + ' belum didukung. Gunakan file DOCX/XLSX/PDF, atau URL publik HTTPS untuk Microsoft Office.');
          }
          if (fileType === 'unknown') throw new Error('Format file tidak didukung. Pastikan filename berisi ekstensi yang benar.');

          // Loading renderers and downloading the file concurrently minimizes latency.
          var prepared = await Promise.all([this.ensureLibrary(fileType), this.readBlob(token)]);
          if (token !== runtime(this).generation) return;
          var blob = prepared[1];
          this.engine = fileType;

          if (fileType === 'pdf') {
            var bytes = new Uint8Array(await blob.arrayBuffer());
            if (token !== runtime(this).generation) return;
            var pdf = await global.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
            if (token !== runtime(this).generation) { pdf.destroy(); return; }
            runtime(this).pdfDoc = pdf;
            this.pageCount = pdf.numPages;
            this.status = 'ready';
            await this.$nextTick();
            await this.paintPage();
          } else if (fileType === 'docx') {
            // Mount an isolated view and style host before the asynchronous DOCX renderer starts.
            // DOCX can include embedded fonts, table widths, images, margins, headers and footers.
            this.docxRenderKey++;
            this.docxRendering = true;
            this.status = 'ready';
            await this.$nextTick();
            if (token !== runtime(this).generation) return;
            var element = this.$refs.docxBody;
            var styleHost = this.$refs.docxStyles;
            if (!element || !styleHost) throw new Error('Area DOCX tidak ditemukan.');
            element.innerHTML = '';
            styleHost.innerHTML = '';
            var renderOptions = Object.assign({
              inWrapper: true,
              breakPages: true,
              ignoreLastRenderedPageBreak: false,
              ignoreWidth: false,
              ignoreHeight: false,
              ignoreFonts: false,
              renderHeaders: true,
              renderFooters: true,
              renderFootnotes: true,
              renderEndnotes: true,
              renderAltChunks: false,
              useBase64URL: true,
              experimental: false
            }, this.docxOptions || {}, {
              // Keep generated Word styles isolated from other document viewer instances.
              className: this.docxClass,
              inWrapper: true
            });
            await global.docx.renderAsync(blob, element, styleHost, renderOptions);
            if (token !== runtime(this).generation) return;
            this.enhanceDocxFidelity(element, styleHost);
            var pages = this.getDocxPages();
            this.pageCount = pages.length || 1;
            this.page = 1;
            this.zoom = 1;
            this.docxRendering = false;
            await this.$nextTick();
            if (token !== runtime(this).generation) return;
            if (this.docxFitWidth) this.fitDocxWidth();
          } else if (fileType === 'excel') {
            var book = global.XLSX.read(await blob.arrayBuffer(), { type: 'array', cellDates: false });
            if (token !== runtime(this).generation) return;
            runtime(this).workbook = book;
            this.sheets = book.SheetNames.slice();
            this.activeSheet = 0;
            this.showSheet(0);
          } else if (fileType === 'text') {
            var text = await blob.text();
            if (token !== runtime(this).generation) return;
            if (this.fileExt === 'json') {
              try { text = JSON.stringify(JSON.parse(text), null, 2); } catch (_) { /* original text */ }
            }
            this.textContent = text;
          } else if (['image', 'audio', 'video'].indexOf(fileType) !== -1) {
            this.mediaUrl = this.createMediaUrl(blob);
          }
          this.loaded(token, fileType);
        } catch (err) { if (token === runtime(this).generation) this.docxRendering = false; this.fail(err, token); }
      },
      showSheet: function (index) {
        if (!runtime(this).workbook || !runtime(this).workbook.SheetNames[index]) return;
        var XLSX = global.XLSX;
        this.activeSheet = index;
        var sheet = runtime(this).workbook.Sheets[runtime(this).workbook.SheetNames[index]];
        var range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
        this.firstRow = range.s.r + 1;
        this.totalRows = range.e.r - range.s.r + 1;
        this.totalColumns = range.e.c - range.s.c + 1;
        var lastRow = Math.min(range.e.r, range.s.r + Math.max(1, this.maxRows) - 1);
        var lastColumn = Math.min(range.e.c, range.s.c + Math.max(1, this.maxColumns) - 1);
        var limited = { s: { r: range.s.r, c: range.s.c }, e: { r: lastRow, c: lastColumn } };
        var data = XLSX.utils.sheet_to_json(sheet, {
          header: 1,
          range: limited,
          raw: false,
          blankrows: true,
          defval: ''
        });
        var colCount = lastColumn - range.s.c + 1;
        this.columns = [];
        for (var c = 0; c < colCount; c++) this.columns.push(excelColumn(range.s.c + c));
        this.rows = data.map(function (row) {
          var values = [];
          for (var i = 0; i < colCount; i++) values.push(row[i] == null ? '' : String(row[i]));
          return values;
        });
      },
      paintPage: async function () {
        if (this.engine !== 'pdf' || !runtime(this).pdfDoc) return;
        var renderId = ++runtime(this).paintId;
        var oldTask = runtime(this).renderTask;
        if (oldTask) {
          try { oldTask.cancel(); await oldTask.promise; } catch (_) { /* render cancelled */ }
        }
        if (renderId !== runtime(this).paintId || !runtime(this).pdfDoc) return;
        try {
          var pdfPage = await runtime(this).pdfDoc.getPage(this.page);
          if (renderId !== runtime(this).paintId || !this.$refs.pdfCanvas) return;
          var canvas = this.$refs.pdfCanvas;
          var viewport = pdfPage.getViewport({ scale: 1 });
          var parent = this.$refs.pdfStage;
          var available = parent ? Math.max(200, parent.clientWidth - 48) : viewport.width;
          var fitting = Math.min(1.6, available / viewport.width);
          viewport = pdfPage.getViewport({ scale: fitting * this.zoom });
          var pixelRatio = Math.min(global.devicePixelRatio || 1, 2);
          canvas.width = Math.floor(viewport.width * pixelRatio);
          canvas.height = Math.floor(viewport.height * pixelRatio);
          canvas.style.width = viewport.width + 'px';
          canvas.style.height = viewport.height + 'px';
          var ctx = canvas.getContext('2d');
          var task = pdfPage.render({ canvasContext: ctx, viewport: viewport, transform: [pixelRatio, 0, 0, pixelRatio, 0, 0] });
          runtime(this).renderTask = task;
          await task.promise;
          if (runtime(this).renderTask === task) runtime(this).renderTask = null;
        } catch (err) {
          if (err && err.name === 'RenderingCancelledException') return;
          if (renderId === runtime(this).paintId) this.fail(err, runtime(this).generation);
        }
      },
      enhanceDocxFidelity: function (element, styleHost) {
        // Reinforce image/header visibility after docx-preview injects its own stylesheet.
        // Letterhead logos often use wp:anchor + wrapNone with a 0×0 host and negative offsets.
        // Any max-width:100% rule then collapses the <img> to zero width.
        // Negative offsets can also spill outside the page card and paint over box-shadow.
        var doc = (element && element.ownerDocument) || (typeof document !== 'undefined' ? document : null);
        if (doc && styleHost && typeof styleHost.appendChild === 'function' && typeof doc.createElement === 'function') {
          var style = doc.createElement('style');
          var prefix = this.docxClass || 'docx';
          if (typeof style.setAttribute === 'function') style.setAttribute('data-dv-docx-fidelity', prefix);
          style.textContent = [
            'section.' + prefix + '{overflow:hidden!important;position:relative;}',
            // Keep docx-preview absolute header/footer — do NOT force position:relative
            // (that pulled large behindDoc background images into document flow).
            'section.' + prefix + '>header,section.' + prefix + '>footer{overflow:visible!important;z-index:1;}',
            // Body above header watermarks so behindDoc backgrounds stay behind text.
            'section.' + prefix + '>article{position:relative;z-index:3;background:transparent;}',
            'section.' + prefix + ' img,section.' + prefix + ' svg,section.' + prefix + ' image{max-width:none!important;max-height:none!important;}'
          ].join('');
          styleHost.appendChild(style);
        }
        if (!element || typeof element.querySelectorAll !== 'function') return;

        function bumpStyle(host, prop, deltaPx) {
          if (!deltaPx || !host || !host.style) return;
          var raw = host.style[prop] || '0px';
          var num = parseFloat(raw);
          if (isNaN(num)) num = 0;
          host.style[prop] = /pt/i.test(raw)
            ? (num + deltaPx * 72 / 96) + 'pt'
            : (num + deltaPx) + 'px';
        }

        function cssLengthToPx(raw) {
          if (raw == null || raw === '') return null;
          var num = parseFloat(raw);
          if (isNaN(num)) return null;
          if (/pt/i.test(String(raw))) return num * 96 / 72;
          return num;
        }

        function isAbsoluteHost(host) {
          if (!host || !host.style) return false;
          var pos = (host.style.position || '').toLowerCase();
          if (pos === 'absolute' || pos === 'fixed') return true;
          var attr = (host.getAttribute && host.getAttribute('style')) || '';
          return /position\s*:\s*(absolute|fixed)/i.test(attr);
        }

        function layoutBox(img, host) {
          // Prefer the host box after size restore. Avoid img.getBoundingClientRect():
          // docx-preview applies srcRect as CSS transform, which inflates that rect (~4×)
          // and made nudge/stack logic pull already-correct page offsets into the center.
          if (host && typeof host.getBoundingClientRect === 'function') {
            var hb = host.getBoundingClientRect();
            if (hb.width > 1 && hb.height > 1) {
              return { left: hb.left, top: hb.top, right: hb.right, bottom: hb.bottom, width: hb.width, height: hb.height };
            }
            var w = (img && img.offsetWidth) || cssLengthToPx(img && img.style && img.style.width) || 0;
            var h = (img && img.offsetHeight) || cssLengthToPx(img && img.style && img.style.height) || 0;
            if (w > 0 && h > 0) {
              return { left: hb.left, top: hb.top, right: hb.left + w, bottom: hb.top + h, width: w, height: h };
            }
          }
          if (!img || typeof img.getBoundingClientRect !== 'function') {
            return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
          }
          var w2 = img.offsetWidth || cssLengthToPx(img.style && img.style.width) || 0;
          var h2 = img.offsetHeight || cssLengthToPx(img.style && img.style.height) || 0;
          var ib = img.getBoundingClientRect();
          if (w2 > 0 && h2 > 0) {
            return { left: ib.left, top: ib.top, right: ib.left + w2, bottom: ib.top + h2, width: w2, height: h2 };
          }
          return { left: ib.left, top: ib.top, right: ib.right, bottom: ib.bottom, width: ib.width, height: ib.height };
        }

        function isPageBackgroundImage(img, section) {
          if (!img || !section || typeof section.getBoundingClientRect !== 'function') return false;
          var sec = section.getBoundingClientRect();
          var host = img.parentElement;
          var box = layoutBox(img, host);
          var secH = sec.height || parseFloat((section.style && section.style.minHeight) || '0') || 0;
          var secW = sec.width || parseFloat((section.style && section.style.width) || '0') || 0;
          if (!box.height || !sec.height) {
            // Before layout/natural size: use authored CSS size when present.
            var h = cssLengthToPx((img.style && img.style.height) || '0') || 0;
            var w = cssLengthToPx((img.style && img.style.width) || '0') || 0;
            if (secH && h >= secH * 0.4) return true;
            if (secW && secH && w >= secW * 0.7 && h >= secH * 0.35) return true;
            if (!box.height) return false;
          }
          if (secH && box.height >= secH * 0.4) return true;
          if (secW && secH && box.width >= secW * 0.7 && box.height >= secH * 0.35) return true;
          return false;
        }

        function demoteBehindDocWatermark(img) {
          // Large images in header/footer are usually Word behindDoc page backgrounds.
          // Keep them out of flow and below body text / letterhead logos.
          if (!img) return false;
          var band = img.closest ? img.closest('header, footer') : null;
          var host = img.parentElement;
          var section = img.closest ? img.closest('section') : null;
          if (!band || !host || !host.style || !section) return false;
          if (!isPageBackgroundImage(img, section)) return false;
          host.style.position = 'absolute';
          host.style.zIndex = '0';
          host.style.pointerEvents = 'none';
          img.style.pointerEvents = 'none';
          return true;
        }

        function nudgeInsidePage(img) {
          // Keep floating letterhead artwork inside the white page so page shadow stays visible.
          if (!img) return;
          var section = img.closest ? img.closest('section') : null;
          var host = img.parentElement;
          if (!section || !host || typeof section.getBoundingClientRect !== 'function') return;
          var sec = section.getBoundingClientRect();
          var box = layoutBox(img, host);
          if (!sec.width || !box.width) return;
          var dx = 0;
          var dy = 0;
          if (box.left < sec.left) dx += sec.left - box.left;
          if (box.top < sec.top) dy += sec.top - box.top;
          if (box.right > sec.right) dx += sec.right - box.right;
          if (box.bottom > sec.bottom) dy += sec.bottom - box.bottom;
          // Keep Word page posOffset letterheads put; clamping dual logos pulls them together.
          var authoredLeft = cssLengthToPx(host.style.left);
          if (authoredLeft != null && Math.abs(authoredLeft) >= 24) dx = 0;
          if (Math.abs(dx) < 0.5) dx = 0;
          if (Math.abs(dy) < 0.5) dy = 0;
          bumpStyle(host, 'left', dx);
          bumpStyle(host, 'top', dy);
        }

        function repairSrcRectCrop(img, host) {
          // docx-preview encodes a:srcRect as clip-path + scale() with default transform-origin.
          // Dual crops from one letterhead banner then paint in the wrong place (often stacked).
          // Re-express the crop with overflow:hidden on the host + absolute offset on the img.
          if (!img || !img.style || !host || !host.style) return false;
          var transform = img.style.transform || '';
          var clip = img.style.clipPath || img.style.clip || '';
          var scaleMatch = /scale\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*\)/i.exec(transform);
          var clipMatch = /rect\(\s*([0-9.]+)%\s+([0-9.]+)%\s+([0-9.]+)%\s+([0-9.]+)%\s*\)/i.exec(clip);
          if (!scaleMatch || !clipMatch) return false;
          var sx = parseFloat(scaleMatch[1]);
          var sy = parseFloat(scaleMatch[2]);
          if (!(sx > 1.01 || sy > 1.01)) return false;
          // clip-path rect(top, rightEdge, bottom, left) — mirrors docx-preview renderImage.
          var topFrac = parseFloat(clipMatch[1]) / 100;
          var rightEdge = parseFloat(clipMatch[2]) / 100;
          var leftFrac = parseFloat(clipMatch[4]) / 100;
          var dispW = cssLengthToPx(img.style.width) || img.offsetWidth || 0;
          var dispH = cssLengthToPx(img.style.height) || img.offsetHeight || 0;
          if (!dispW || !dispH) return false;
          if (!isAbsoluteHost(host)) host.style.position = 'absolute';
          host.style.overflow = 'hidden';
          host.style.width = img.style.width || (dispW + 'px');
          host.style.height = img.style.height || (dispH + 'px');
          img.style.clipPath = 'none';
          img.style.clip = 'auto';
          img.style.transform = 'none';
          img.style.transformOrigin = '';
          img.style.position = 'absolute';
          img.style.left = (-dispW * sx * leftFrac) + 'px';
          img.style.top = (-dispH * sy * topFrac) + 'px';
          img.style.width = (dispW * sx) + 'px';
          img.style.height = (dispH * sy) + 'px';
          return true;
        }

        function isAuthoredPageSized(img, section) {
          // Before host size restore / layout, detect behindDoc page backgrounds from CSS size.
          if (!img || !img.style || !section || typeof section.getBoundingClientRect !== 'function') return false;
          var sec = section.getBoundingClientRect();
          var w = cssLengthToPx(img.style.width) || 0;
          var h = cssLengthToPx(img.style.height) || 0;
          var secH = sec.height || parseFloat((section.style && section.style.minHeight) || '0') || 0;
          var secW = sec.width || parseFloat((section.style && section.style.width) || '0') || 0;
          if (secH && h >= secH * 0.35) return true;
          if (secW && secH && w >= secW * 0.7 && h >= secH * 0.3) return true;
          return false;
        }

        function repairFloatingHost(img) {
          if (!img || !img.style) return;
          img.style.maxWidth = 'none';
          img.style.maxHeight = 'none';
          var host = img.parentElement;
          if (!host || !host.style) return;
          var hostStyle = (host.getAttribute && host.getAttribute('style')) || '';
          var isZeroHost = host.style.width === '0px' || /width:\s*0px/.test(hostStyle);
          var section = img.closest ? img.closest('section') : null;
          // srcRect crop rewrite is for letterhead crops; page watermarks must keep docx-preview's
          // clip-path/scale or they become opaque clipped slabs over the body.
          var repairedCrop = section && isAuthoredPageSized(img, section) ? false : repairSrcRectCrop(img, host);
          if (isZeroHost && !repairedCrop) {
            // Floating wrapNone hosts must stay absolutely positioned when size is restored,
            // otherwise a page-sized behindDoc image inflates the header and pushes body text down.
            // docx-preview uses position:relative + 0×0 and ignores wp:align left/right for wrapNone.
            if (!isAbsoluteHost(host)) host.style.position = 'absolute';
            if (img.style.width) host.style.width = img.style.width;
            if (img.style.height) host.style.height = img.style.height;
            if ((!host.style.width || host.style.width === '0px') && img.naturalWidth) host.style.width = img.naturalWidth + 'px';
            if ((!host.style.height || host.style.height === '0px') && img.naturalHeight) host.style.height = img.naturalHeight + 'px';
          } else if (isZeroHost && repairedCrop) {
            // Host size already set by repairSrcRectCrop; still promote out of flow.
            if (!isAbsoluteHost(host)) host.style.position = 'absolute';
          }
          var isBackground = demoteBehindDocWatermark(img);
          // Page backgrounds keep authored offsets; only nudge small letterhead logos.
          if (!isBackground) nudgeInsidePage(img);
        }

        function repairTableGridBorders(root) {
          // docx-preview always emits `table.*_tablegrid td { border: 0.5pt solid }`. When a table
          // overrides tblBorders to none (common for Kepada/Dari/Perihal), inline styles clear
          // top/left/right but often leave border-bottom to the stylesheet — fake row lines appear.
          if (!root || typeof root.querySelectorAll !== 'function') return;
          Array.prototype.forEach.call(root.querySelectorAll('table'), function (table) {
            var cells = table.querySelectorAll('td, th');
            if (!cells.length) return;
            var cleared = 0;
            Array.prototype.forEach.call(cells, function (cell) {
              var s = ((cell.getAttribute && cell.getAttribute('style')) || '').toLowerCase();
              if (!s) return;
              var noneSides = 0;
              if (/border-top-style\s*:\s*none/.test(s) || /border-top\s*:\s*none/.test(s)) noneSides++;
              if (/border-left-style\s*:\s*none/.test(s) || /border-left\s*:\s*none/.test(s)) noneSides++;
              if (/border-right-style\s*:\s*none/.test(s) || /border-right\s*:\s*none/.test(s)) noneSides++;
              if (/border-bottom-style\s*:\s*none/.test(s) || /border-bottom\s*:\s*none/.test(s)) noneSides++;
              if (noneSides >= 3) cleared++;
            });
            if (cleared < cells.length * 0.6) return;
            var rows = table.querySelectorAll('tr');
            Array.prototype.forEach.call(rows, function (tr, ri) {
              var keepBottom = ri === rows.length - 1;
              Array.prototype.forEach.call(tr.querySelectorAll('td, th'), function (cell) {
                var s = ((cell.getAttribute && cell.getAttribute('style')) || '').toLowerCase();
                if (!/border-top-style\s*:\s*none/.test(s) || !/border-left-style\s*:\s*none/.test(s)) return;
                if (keepBottom) return;
                cell.style.borderBottomStyle = 'none';
                cell.style.borderBottomWidth = '0';
              });
            });
          });
        }

        function readTextAlign(el) {
          if (!el) return '';
          var align = (el.style && el.style.textAlign) || '';
          if (align) return String(align).toLowerCase();
          var st = ((el.getAttribute && el.getAttribute('style')) || '').toLowerCase();
          var m = /text-align\s*:\s*([^;]+)/.exec(st);
          return m ? m[1].trim() : '';
        }

        function repairTitleBlocks(root) {
          // Two common Word patterns for memo titles (NOTA DINAS, etc.):
          // 1) Narrow table with jc=center + tblInd — docx-preview ignores tblInd/@w (only left/start),
          //    so the block stays left; center the table with margin:auto when paragraphs are centered.
          // 2) Full-width cell / paragraph title without jc — center obvious memo titles only.
          // Left-aligned meta tables (Kepada/Dari) and right-indented signature tables are untouched.
          if (!root || typeof root.querySelectorAll !== 'function') return;

          Array.prototype.forEach.call(root.querySelectorAll('table'), function (table) {
            var section = table.closest ? table.closest('section') : null;
            if (!section || typeof section.getBoundingClientRect !== 'function') return;
            if (table.style && /auto/i.test(table.style.marginLeft || '') && /auto/i.test(table.style.marginRight || '')) return;
            var sec = section.getBoundingClientRect();
            var box = typeof table.getBoundingClientRect === 'function' ? table.getBoundingClientRect() : null;
            var tableW = (box && box.width) || table.offsetWidth || 0;
            if (!sec.width || !tableW || tableW >= sec.width * 0.72) return;
            var paras = table.querySelectorAll('p');
            if (!paras.length) return;
            var centered = 0;
            Array.prototype.forEach.call(paras, function (p) {
              if (readTextAlign(p) === 'center') centered++;
            });
            if (centered < paras.length * 0.75) return;
            table.style.marginLeft = 'auto';
            table.style.marginRight = 'auto';
          });

          Array.prototype.forEach.call(root.querySelectorAll('article p, section > article p'), function (p) {
            var text = ((p.textContent || p.innerText || '') + '').replace(/\s+/g, ' ').trim();
            if (!text || text.length > 48) return;
            if (!/^(NOTA\s+DINAS|SURAT\s+(DINAS|EDARAN|TUGAS|KEPUTUSAN)|MEMORANDUM)$/i.test(text)) return;
            var align = readTextAlign(p);
            if (align && align !== 'left' && align !== 'start' && align !== 'justify') return;
            p.style.textAlign = 'center';
          });
        }

        function pinHeaderLogoPair(first, last) {
          first.host.style.position = 'absolute';
          first.host.style.left = '0px';
          first.host.style.right = 'auto';
          last.host.style.position = 'absolute';
          last.host.style.left = 'auto';
          last.host.style.right = '0px';
        }

        function layoutStackedHeaderLogos(root) {
          // docx-preview drops horizontal wp:align (left/right) on wrapNone anchors, so dual
          // letterhead logos often stack. Also, page posOffset left values are applied relative to
          // the inset header (not the page), so dual crops sit too far toward the center — pin L/R.
          if (!root || typeof root.querySelectorAll !== 'function') return;
          Array.prototype.forEach.call(root.querySelectorAll('header'), function (band) {
            var section = band.closest ? band.closest('section') : null;
            if (!section || typeof section.getBoundingClientRect !== 'function') return;
            var sec = section.getBoundingClientRect();
            if (!sec.width) return;
            var candidates = [];
            Array.prototype.forEach.call(band.querySelectorAll('img'), function (img, index) {
              if (!img) return;
              if (isPageBackgroundImage(img, section)) return;
              var host = img.parentElement;
              if (!host || !host.style) return;
              var pos = (host.style.position || '').toLowerCase();
              if (pos !== 'absolute' && pos !== 'fixed' && pos !== 'relative' && !isAbsoluteHost(host)) return;
              var box = layoutBox(img, host);
              if (!box.width || !box.height) return;
              if (box.height >= sec.height * 0.35) return;
              candidates.push({ img: img, host: host, box: box, index: index, leftPx: cssLengthToPx(host.style.left) });
            });
            if (candidates.length < 2) return;

            var byOffset = candidates.filter(function (c) { return c.leftPx != null; });
            if (byOffset.length >= 2) {
              byOffset.sort(function (a, b) {
                var dx = a.leftPx - b.leftPx;
                if (Math.abs(dx) > 1) return dx;
                return a.index - b.index;
              });
              var leftMost = byOffset[0];
              var rightMost = byOffset[byOffset.length - 1];
              if (Math.abs(rightMost.leftPx - leftMost.leftPx) >= 48) {
                pinHeaderLogoPair(leftMost, rightMost);
                return;
              }
            }

            candidates.sort(function (a, b) {
              var dx = a.box.left - b.box.left;
              if (Math.abs(dx) > 8) return dx;
              return a.index - b.index;
            });
            var first = candidates[0];
            var last = candidates[candidates.length - 1];
            var span = Math.abs(last.box.left - first.box.left);
            var overlap = first.box.left < last.box.right && last.box.left < first.box.right;
            var stacked = span < 48 || (overlap && span < Math.min(first.box.width, last.box.width) * 0.55);
            if (!stacked) return;
            pinHeaderLogoPair(first, last);
          });
        }

        var media = element.querySelectorAll('header img, footer img, header svg image, footer svg image, [style*="width: 0px"] img, [style*="width:0px"] img');
        Array.prototype.forEach.call(media, function (node) {
          if (node.tagName !== 'IMG' && node.tagName !== 'img') return;
          repairFloatingHost(node);
          if (!node.complete && typeof node.addEventListener === 'function') {
            node.addEventListener('load', function () {
              repairFloatingHost(node);
              layoutStackedHeaderLogos(element);
            }, { once: true });
          }
        });
        layoutStackedHeaderLogos(element);
        repairTableGridBorders(element);
        repairTitleBlocks(element);

        // docx-preview emits min-height: calc(negative) when header distance > top margin; browsers treat it as invalid/0.
        Array.prototype.forEach.call(element.querySelectorAll('header, footer'), function (band) {
          if (band.style && band.style.minHeight && /calc\(\s*-/.test(band.style.minHeight)) {
            band.style.minHeight = '0px';
          }
        });
      },
      getDocxPages: function () {
        var body = this.$refs.docxBody;
        return body && typeof body.querySelectorAll === 'function'
          ? Array.prototype.slice.call(body.querySelectorAll('section.' + this.docxClass)) : [];
      },
      fitDocxWidth: function () {
        if (this.engine !== 'docx' || this.docxRendering) return;
        var stage = this.$refs.docxStage;
        var body = this.$refs.docxBody;
        var first = this.getDocxPages()[0];
        if (!stage || !first || !body) return;
        // Temporarily measure at 100% so scaling does not compound across repeated fits.
        this.zoom = 1;
        body.style.zoom = '1';
        var naturalWidth = first.getBoundingClientRect ? first.getBoundingClientRect().width : first.offsetWidth;
        var available = Math.max(150, stage.clientWidth - 40);
        if (naturalWidth > 0) this.zoom = Math.max(0.3, Math.min(1, Math.floor(available / naturalWidth * 100) / 100));
      },
      onDocxScroll: function () {
        if (this.engine !== 'docx' || this.docxRendering) return;
        var stage = this.$refs.docxStage;
        if (!stage || !stage.getBoundingClientRect) return;
        var pages = this.getDocxPages();
        var stageTop = stage.getBoundingClientRect().top;
        for (var i = pages.length - 1; i >= 0; i--) {
          if (pages[i].getBoundingClientRect && pages[i].getBoundingClientRect().top <= stageTop + 48) {
            this.page = i + 1;
            return;
          }
        }
        if (pages.length) this.page = 1;
      },
      goPage: function (delta) {
        var next = this.page + delta;
        if (next < 1 || next > this.pageCount) return;
        this.page = next;
        if (this.engine === 'docx') {
          var stage = this.$refs.docxStage;
          var section = this.getDocxPages()[next - 1];
          if (stage && section && stage.getBoundingClientRect && section.getBoundingClientRect) {
            stage.scrollTop += section.getBoundingClientRect().top - stage.getBoundingClientRect().top - 16;
          }
        } else if (this.engine === 'pdf') this.paintPage();
      },
      changeZoom: function (delta) {
        var minimum = this.engine === 'docx' ? 0.3 : 0.5;
        this.zoom = Math.max(minimum, Math.min(3, Math.round((this.zoom + delta) * 100) / 100));
        if (this.engine === 'pdf') this.paintPage();
      },
      download: async function () {
        if (!this.downloadEnabled || !this.src) return;
        try {
          var blob = await this.readBlob();
          var url = URL.createObjectURL(blob);
          var anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = this.displayName;
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
          this.$emit('download', { filename: this.displayName });
        } catch (err) { this.fail(err, runtime(this).generation); }
      },
      toggleFullscreen: function () {
        var el = this.$refs.root;
        if (document.fullscreenElement === el) {
          if (document.exitFullscreen) document.exitFullscreen();
        } else if (el && el.requestFullscreen) {
          el.requestFullscreen().catch(function () { /* browser blocked fullscreen */ });
        } else {
          this.isFullscreen = !this.isFullscreen;
        }
      },
      syncFullscreen: function () { this.isFullscreen = document.fullscreenElement === this.$refs.root; },
      preventContextMenu: function (event) { if (this.locked && this.engine === 'pdf') event.preventDefault(); }
    },
    template: `
      <div ref="root" class="dv-root" :class="{'dv-root--fullscreen': isFullscreen, 'dv-root--locked': locked}"
           :style="{width:width, height:height}" @contextmenu="preventContextMenu">
        <div v-if="showToolbar" class="dv-toolbar">
          <div class="dv-file" :title="displayName">
            <span class="dv-file-icon">▤</span>
            <div class="dv-file-label"><strong>{{ displayName }}</strong><small>{{ engineLabel }}<span v-if="locked"> · Terkunci</span></small></div>
          </div>
          <div v-if="showOfficeViewerSwitch" class="dv-viewer-switch" role="radiogroup" aria-label="Pilih viewer Office">
            <label class="dv-viewer-option" :class="{ 'is-active': activeViewer === 'microsoft', 'is-disabled': !canOnlineViewer }" :title="canOnlineViewer ? 'Microsoft Office Online' : 'Butuh URL HTTPS publik'">
              <input type="radio" :name="viewerSwitchName" value="microsoft" :checked="activeViewer === 'microsoft'" :disabled="!canOnlineViewer" @change="selectViewer('microsoft')">
              <span>Microsoft</span>
            </label>
            <label class="dv-viewer-option" :class="{ 'is-active': activeViewer === 'google', 'is-disabled': !canOnlineViewer }" :title="canOnlineViewer ? 'Google Docs Viewer' : 'Butuh URL HTTPS publik'">
              <input type="radio" :name="viewerSwitchName" value="google" :checked="activeViewer === 'google'" :disabled="!canOnlineViewer" @change="selectViewer('google')">
              <span>GDocs</span>
            </label>
            <label class="dv-viewer-option" :class="{ 'is-active': activeViewer === 'local', 'is-disabled': !canLocalOffice }" :title="canLocalOffice ? 'Preview lokal di browser' : 'Format ini tidak punya renderer lokal'">
              <input type="radio" :name="viewerSwitchName" value="local" :checked="activeViewer === 'local'" :disabled="!canLocalOffice" @change="selectViewer('local')">
              <span>Local</span>
            </label>
          </div>
          <div class="dv-tools">
            <template v-if="(engine === 'pdf' || engine === 'docx') && status === 'ready' && !docxRendering && pageCount > 1">
              <button type="button" class="dv-btn" :disabled="page <= 1" @click="goPage(-1)" title="Halaman sebelumnya">‹</button>
              <span class="dv-counter">{{ page }} / {{ pageCount }}</span>
              <button type="button" class="dv-btn" :disabled="page >= pageCount" @click="goPage(1)" title="Halaman berikutnya">›</button>
            </template>
            <template v-if="(engine === 'pdf' || engine === 'image' || engine === 'docx') && status === 'ready' && !docxRendering">
              <span class="dv-separator"></span>
              <button type="button" class="dv-btn" :disabled="zoom <= (engine === 'docx' ? 0.3 : 0.5)" @click="changeZoom(-0.2)" title="Perkecil">−</button>
              <span class="dv-counter">{{ Math.round(zoom * 100) }}%</span>
              <button type="button" class="dv-btn" :disabled="zoom >= 3" @click="changeZoom(0.2)" title="Perbesar">+</button>
            </template>
            <button v-if="engine === 'docx' && !docxRendering && docxFitWidth" type="button" class="dv-btn dv-btn--local" @click="fitDocxWidth" title="Sesuaikan lebar kertas Word ke viewer">Pas lebar</button>
            <button v-if="downloadEnabled && src" type="button" class="dv-btn" @click="download" title="Download">↓</button>
            <button type="button" class="dv-btn" @click="toggleFullscreen" :title="isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'">⛶</button>
          </div>
        </div>
        <div class="dv-content">
          <div v-if="status === 'idle'" class="dv-empty"><div class="dv-empty-symbol">▧</div><strong>Belum ada dokumen</strong><span>Masukkan URL atau pilih file untuk dipreview.</span></div>
          <div v-else-if="status === 'loading'" class="dv-empty"><span class="dv-spinner"></span><strong>Memuat dokumen...</strong><span>Menyiapkan preview {{ displayName }}</span></div>
          <div v-else-if="status === 'error'" class="dv-empty dv-empty--error"><div class="dv-empty-symbol">!</div><strong>Preview tidak tersedia</strong><span>{{ errorMessage }}</span><button type="button" class="dv-action" @click="open">Coba lagi</button></div>
          <template v-else>
            <div v-if="engine === 'microsoft' || engine === 'google'" class="dv-office-wrapper">
              <iframe :key="engine + ':' + officeAttemptId + ':' + onlineSourceUrl" class="dv-office-frame" :src="officeEmbedUrl" frameborder="0"
                      allow="fullscreen" allowfullscreen
                      :title="engine === 'microsoft' ? 'Microsoft Office document preview' : 'Google Docs document preview'"
                      @load="onOfficeLoad($event)" @error="onOfficeError($event)"></iframe>
            </div>
            <div v-else-if="engine === 'pdf'" ref="pdfStage" class="dv-stage dv-pdf-stage"><canvas ref="pdfCanvas" class="dv-pdf-canvas"></canvas></div>
            <div v-else-if="engine === 'image'" class="dv-stage dv-image-stage"><img :src="mediaUrl" :alt="displayName" :style="{transform:'scale('+zoom+')'}"></div>
            <div v-else-if="engine === 'docx'" ref="docxStage" class="dv-stage dv-docx-stage" @scroll.passive="onDocxScroll">
              <div v-if="docxRendering" class="dv-docx-loading" role="status"><span class="dv-mini-spinner" aria-hidden="true"></span> Merender isi dokumen Word...</div>
              <div :key="docxRenderKey" class="dv-docx-document" :style="{zoom: zoom}">
                <div ref="docxStyles" class="dv-docx-style-host" aria-hidden="true"></div>
                <div ref="docxBody" class="dv-docx-body"></div>
              </div>
              <div v-if="!docxRendering && pageCount" class="dv-docx-pagehint">{{ pageCount }} bagian halaman terdeteksi · Tampilan lokal mungkin berbeda dari Microsoft Word</div>
            </div>
            <div v-else-if="engine === 'excel'" class="dv-excel-view">
              <div class="dv-sheets"><button v-for="(s, i) in sheets" :key="i" type="button" class="dv-sheet-button" :class="{'active':activeSheet === i}" @click="showSheet(i)">{{s}}</button></div>
              <div class="dv-spreadsheet"><table class="dv-table"><thead><tr><th class="dv-corner"></th><th v-for="col in columns" :key="col">{{ col }}</th></tr></thead>
              <tbody><tr v-for="(row, ri) in rows" :key="ri"><th>{{ firstRow + ri }}</th><td v-for="(cell, ci) in row" :key="ci" :title="cell" v-text="cell"></td></tr></tbody></table></div>
              <div class="dv-sheet-footer">{{ sheets[activeSheet] }} · Ditampilkan {{ rows.length }} / {{ totalRows }} baris dan {{ columns.length }} / {{ totalColumns }} kolom. <span v-if="rows.length < totalRows || columns.length < totalColumns">Preview dibatasi demi performa.</span></div>
            </div>
            <pre v-else-if="engine === 'text'" class="dv-text" v-text="textContent"></pre>
            <div v-else-if="engine === 'video'" class="dv-stage dv-media-stage"><video :src="mediaUrl" controls playsinline></video></div>
            <div v-else-if="engine === 'audio'" class="dv-stage dv-media-stage"><audio :src="mediaUrl" controls></audio></div>
            <div v-if="watermark" class="dv-watermark" aria-hidden="true"><span v-for="n in 9" :key="n">{{ watermark }}</span></div>
          </template>
        </div>
      </div>
    `
  };

  // Override CDN URLs before mounting a component, for intranet/offline use.
  DocumentViewer.configure = function (settings) {
    Object.keys(settings || {}).forEach(function (key) {
      if (Object.prototype.hasOwnProperty.call(urls, key) && typeof settings[key] === 'string') urls[key] = settings[key];
    });
  };
  DocumentViewer.install = function (vueOrApp) {
    if (!vueOrApp || typeof vueOrApp.component !== 'function') {
      throw new Error('[DocumentViewer] Gunakan Vue.use(DocumentViewer) (Vue 2) atau app.use(DocumentViewer) (Vue 3).');
    }
    vueOrApp.component('document-viewer', DocumentViewer);
  };
  // Exposed for light smoke tests and integrations.
  DocumentViewer.detectKind = detectKind;
  DocumentViewer.getExtension = extension;
  global.DocumentViewer = DocumentViewer;
  // Vue 3 registration is per-app; call app.use(window.DocumentViewer) or app.component('document-viewer', window.DocumentViewer).
})(window);
