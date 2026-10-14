# Vue.js 2 & JavaScript Security Checklist

## XSS in Vue.js 2

### v-html Directive
```html
<!-- ❌ VULNERABLE — arbitrary HTML injection -->
<div v-html="userComment"></div>

<!-- ✅ SECURE — use text interpolation (auto-escaped) -->
<div>{{ userComment }}</div>

<!-- If rich text is truly needed, sanitize first -->
<div v-html="sanitized(userComment)"></div>
```

```javascript
// Install: npm install dompurify
import DOMPurify from 'dompurify';

methods: {
  sanitized(html) {
    return DOMPurify.sanitize(html, { ALLOWED_TAGS: ['b', 'i', 'em', 'strong'] });
  }
}
```

Check for:
- [ ] All `v-html` usages — each one is a potential XSS sink
- [ ] `v-html` bound to data that flows from user input, API responses, or route params

### Template Injection
```javascript
// ❌ VULNERABLE — user input in template string
new Vue({ template: `<div>${userInput}</div>` });

// ✅ SECURE — never build templates dynamically from user data
```

Check for:
- [ ] Dynamic component templates built from user data
- [ ] `$compile` with user-controlled strings

---

## DOM-Based XSS (Vanilla JS)

```javascript
// ❌ VULNERABLE
document.getElementById('output').innerHTML = location.hash.slice(1);
document.write(location.search);
element.insertAdjacentHTML('beforeend', userValue);

// ✅ SECURE
document.getElementById('output').textContent = location.hash.slice(1);
// Or sanitize with DOMPurify before innerHTML
element.textContent = userValue;
```

Check for:
- [ ] `.innerHTML`, `.outerHTML`, `document.write()`, `insertAdjacentHTML()` with dynamic data
- [ ] `eval()`, `Function()`, `setTimeout(string)`, `setInterval(string)`
- [ ] jQuery `$(userInput)`, `.html(userValue)`, `.append(userValue)`

---

## Sensitive Data Storage

```javascript
// ❌ VULNERABLE
localStorage.setItem('auth_token', token);       // XSS-accessible
localStorage.setItem('user_password', password); // Never store passwords

// ✅ SECURE — tokens in HttpOnly cookies (set by server)
// Vuex state is in-memory only — fine for session data
// Do NOT persist sensitive Vuex state to localStorage via vuex-persistedstate
```

Check for:
- [ ] Auth tokens in `localStorage` / `sessionStorage`
- [ ] User passwords, credit card numbers, SSNs in storage
- [ ] Sensitive data persisted via `vuex-persistedstate`

---

## Hardcoded Secrets

```javascript
// ❌ VULNERABLE — secrets in frontend bundle = publicly readable
const API_KEY = "sk-prod-abc123secretkey";
axios.defaults.headers.common['Authorization'] = `Bearer ${API_KEY}`;

// ✅ SECURE — use environment variables (build-time; still public for VITE_/VUE_APP_ prefixed)
// For truly secret keys: proxy through your backend
// process.env.VUE_APP_PUBLIC_KEY  ← OK for public keys only
```

Check for:
- [ ] Hardcoded API keys, database credentials, JWT secrets in JS/Vue files
- [ ] `.env` files committed to git
- [ ] Secret keys in `vue.config.js`

---

## Open Redirect

```javascript
// ❌ VULNERABLE
const redirect = this.$route.query.redirect;
this.$router.push(redirect); // Attacker can redirect to phishing site

// ✅ SECURE — validate redirect is internal
const redirect = this.$route.query.redirect;
if (redirect && redirect.startsWith('/') && !redirect.startsWith('//')) {
  this.$router.push(redirect);
} else {
  this.$router.push('/dashboard');
}
```

---

## CSRF with Axios

```javascript
// ✅ SECURE — attach CSRF token from cookie to every mutating request
import axios from 'axios';

function getCsrfToken() {
  return document.cookie
    .split('; ')
    .find(row => row.startsWith('XSRF-TOKEN='))
    ?.split('=')[1];
}

axios.interceptors.request.use(config => {
  if (['post', 'put', 'patch', 'delete'].includes(config.method)) {
    config.headers['X-CSRF-TOKEN'] = getCsrfToken();
  }
  return config;
});
```

Check for:
- [ ] State-changing API calls without CSRF token
- [ ] SameSite cookie not set on session cookie (if not using token-based CSRF)

---

## Prototype Pollution

```javascript
// ❌ VULNERABLE
function merge(target, source) {
  for (let key in source) {
    target[key] = source[key]; // if key = "__proto__", this pollutes Object prototype
  }
}

// ✅ SECURE
function merge(target, source) {
  for (let key of Object.keys(source)) {
    if (key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
      target[key] = source[key];
    }
  }
}
// Or use: lodash _.merge (patched), structuredClone(), Object.assign() carefully
```

Check for:
- [ ] Custom deep-merge / deep-clone utilities
- [ ] JSON parsed objects passed to merge functions
- [ ] Outdated lodash / jQuery versions (known prototype pollution CVEs)

---

## Dependency Vulnerabilities

Check for:
- [ ] Run `npm audit` — note Critical and High findings
- [ ] Vue.js 2 is end-of-life (Dec 2023) — check if security patches are still applied
- [ ] Outdated axios (known SSRF/CSRF bypass versions)
- [ ] `serialize-javascript` for SSR (XSS if outdated)

---

## postMessage Security

```javascript
// ❌ VULNERABLE
window.addEventListener('message', (event) => {
  document.getElementById('content').innerHTML = event.data;
});

// ✅ SECURE
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://trusted-domain.com') return;
  // Sanitize before use
  document.getElementById('content').textContent = event.data;
});
```

---

## External Links

```html
<!-- ❌ VULNERABLE — tab-napping attack vector -->
<a href="https://external.com" target="_blank">Link</a>

<!-- ✅ SECURE -->
<a href="https://external.com" target="_blank" rel="noopener noreferrer">Link</a>
```

In Vue:
```html
<a :href="externalUrl" target="_blank" rel="noopener noreferrer">{{ linkText }}</a>
```
