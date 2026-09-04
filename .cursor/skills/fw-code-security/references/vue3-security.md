# Vue 3 Security Checklist

## Template & Reactivity Security

### Rendering HTML Safely
```vue
<!-- ❌ VULNERABLE — v-html with untrusted data -->
<template>
  <div v-html="userComment"></div>
  <!-- XSS vector: userComment = '<img src=x onerror="alert(1)">' -->
</template>

<!-- ✅ SECURE — text interpolation (auto-escaped) -->
<template>
  <div>{{ userComment }}</div>
  <!-- User text displayed safely, HTML tags stripped -->
</template>

<!-- ✅ SECURE — if rich HTML needed, sanitize first -->
<template>
  <div v-html="sanitizeHtml(userComment)"></div>
</template>

<script setup>
import DOMPurify from 'dompurify';

function sanitizeHtml(html) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'a', 'br'],
    ALLOWED_ATTR: ['href', 'target', 'rel']
  });
}
</script>
```

Check for:
- [ ] All `v-html` usages — each is a potential XSS sink
- [ ] v-html bound to user input, API responses, or route params
- [ ] No sanitization before rendering HTML
- [ ] Using `innerHTML` in onMounted/watch

### Dynamic Components
```vue
<!-- ❌ VULNERABLE -->
<template>
  <component :is="userSelectedComponent"></component>
  <!-- User can pass any component, including malicious ones -->
</template>

<!-- ✅ SECURE — whitelist approved components -->
<template>
  <component :is="safeComponent"></component>
</template>

<script setup>
import { computed } from 'vue';
import ComponentA from './ComponentA.vue';
import ComponentB from './ComponentB.vue';

const componentMap = {
  'a': ComponentA,
  'b': ComponentB
};

const safeComponent = computed(() => {
  const name = props.componentName;
  if (!componentMap[name]) {
    throw new Error(`Unknown component: ${name}`);
  }
  return componentMap[name];
});
</script>
```

Check for:
- [ ] Dynamic `:is` binding from user input without whitelist
- [ ] Dynamic template strings from user data
- [ ] Plugins loaded dynamically without validation

---

## Composition API & Setup Security

### Reactive State with Sensitive Data
```vue
<!-- ❌ VULNERABLE -->
<script setup>
import { ref } from 'vue';

const user = ref({
  id: 1,
  password: 'secret123',  // Stored in reactive object!
  token: 'jwt...'
});

// Reactive objects can be accessed/modified by any component
</script>

<!-- ✅ SECURE — separate sensitive from reactive -->
<script setup>
import { ref, computed } from 'vue';

const user = ref({
  id: 1,
  name: 'John',
  email: 'john@example.com'
  // password, token NOT in reactive state
});

// Token stored in HttpOnly cookie (set by server), not accessible to JS
// If needed in memory: const token = sessionStorage.getItem('token'); // Still risky
// Best: let backend handle tokens via cookie
</script>
```

Check for:
- [ ] Auth tokens in reactive state (accessible to window)
- [ ] Passwords stored in component state
- [ ] Private keys or API credentials in refs
- [ ] Sensitive data persisted to localStorage

### Watch & Computed Security
```vue
<!-- ❌ VULNERABLE -->
<script setup>
import { ref, watch } from 'vue';

const userInput = ref('');
const results = ref([]);

watch(userInput, async (newVal) => {
  const response = await fetch(`/api/search?q=${newVal}`);
  results.value = response.json();
  // No XSS protection on results
});
</script>

<!-- ✅ SECURE -->
<script setup>
import { ref, watch, computed } from 'vue';
import DOMPurify from 'dompurify';

const userInput = ref('');
const results = ref([]);

watch(userInput, async (newVal) => {
  // Validate input
  if (newVal.length < 3 || newVal.length > 100) return;
  
  // Use URLSearchParams for safe encoding
  const params = new URLSearchParams({ q: newVal });
  const response = await fetch(`/api/search?${params}`);
  
  // Validate response structure
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('Invalid response');
  
  results.value = data;
  // Template {{ result.name }} auto-escaped
}, {
  debounce: 300  // Prevent DoS with rapid requests
});
</script>
```

Check for:
- [ ] Watch handlers with side effects (XSS, data mutations)
- [ ] No input validation in watch
- [ ] API responses trusted without validation
- [ ] Debouncing missing on user input

---

## Props & Events Security

### Props Validation & Type Safety
```vue
<!-- ❌ VULNERABLE -->
<template>
  <div>{{ userContent }}</div>
</template>

<script setup>
const props = defineProps({
  userContent: String  // No validation!
});

// Parent can pass: <MyComponent :user-content="require('fs')" />
</script>

<!-- ✅ SECURE — validate and type -->
<script setup>
import { PropType } from 'vue';

interface SafeContent {
  id: number;
  text: string;
  createdAt: string;
}

const props = defineProps({
  userContent: {
    type: Object as PropType<SafeContent>,
    required: true,
    validator: (value) => {
      if (typeof value !== 'object') return false;
      if (typeof value.id !== 'number') return false;
      if (typeof value.text !== 'string') return false;
      if (value.text.length > 500) return false;
      return true;
    }
  }
});
</script>
```

### Custom Event Handling
```vue
<!-- ❌ VULNERABLE -->
<template>
  <button @click="$emit('update', userInput)">Save</button>
</template>

<script setup>
import { ref } from 'vue';

const userInput = ref('');
// No validation of what's emitted!
</script>

<!-- ✅ SECURE — validate before emitting -->
<template>
  <button @click="handleSave">Save</button>
</template>

<script setup>
import { ref } from 'vue';

const userInput = ref('');
const emit = defineEmits({
  update: (value) => {
    // Validate payload
    if (typeof value !== 'string') return false;
    if (value.length < 3 || value.length > 100) return false;
    return true;
  }
});

function handleSave() {
  if (!userInput.value.trim()) return;
  emit('update', userInput.value);
}
</script>
```

Check for:
- [ ] Props without validators
- [ ] Emitting without validation
- [ ] No PropType typing
- [ ] Props with default objects (mutation vulnerability)

---

## Lifecycle & Memory Security

### Component Cleanup
```vue
<!-- ❌ VULNERABLE -->
<script setup>
import { onMounted } from 'vue';

onMounted(() => {
  window.addEventListener('message', (event) => {
    // No origin validation!
    const data = event.data;
    if (data.action === 'login') {
      sessionStorage.setItem('token', data.token);
    }
  });
  // No cleanup!
});
</script>

<!-- ✅ SECURE — validate origin, cleanup -->
<script setup>
import { onMounted, onBeforeUnmount } from 'vue';

onMounted(() => {
  const handleMessage = (event) => {
    // Validate origin
    const allowedOrigins = process.env.VITE_ALLOWED_ORIGINS?.split(',') || [];
    if (!allowedOrigins.includes(event.origin)) {
      return;
    }
    
    const data = event.data;
    if (data.action === 'login' && typeof data.token === 'string') {
      sessionStorage.setItem('token', data.token);
    }
  };
  
  window.addEventListener('message', handleMessage);
  
  // Cleanup on unmount
  onBeforeUnmount(() => {
    window.removeEventListener('message', handleMessage);
  });
});
</script>
```

Check for:
- [ ] postMessage without origin validation
- [ ] Event listeners not removed on unmount
- [ ] Timers (setTimeout/setInterval) not cleared
- [ ] No cleanup of external resources

---

## API Integration & Data Fetching

### API Call Security
```vue
<!-- ❌ VULNERABLE -->
<script setup>
import { ref } from 'vue';

const data = ref(null);

async function fetchData(id) {
  const response = await fetch(`/api/data/${id}`);
  data.value = response.json();
}

// No validation of response data
// No error handling
// No CSRF token for POST/PUT/DELETE
</script>

<!-- ✅ SECURE -->
<script setup>
import { ref } from 'vue';
import axios from 'axios';

const data = ref(null);
const error = ref(null);
const loading = ref(false);

// Axios automatically includes CSRF token from cookie
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: true  // Include cookies
});

async function fetchData(id) {
  loading.value = true;
  error.value = null;
  
  try {
    // Validate input
    if (!Number.isInteger(parseInt(id))) {
      throw new Error('Invalid ID');
    }
    
    const response = await api.get(`/data/${id}`);
    
    // Validate response shape
    if (!response.data || typeof response.data !== 'object') {
      throw new Error('Invalid response');
    }
    
    data.value = response.data;
  } catch (err) {
    error.value = err.message;
    // Don't expose error details to user
  } finally {
    loading.value = false;
  }
}
</script>
```

Check for:
- [ ] Fetch without credentials for authenticated endpoints
- [ ] No CSRF token for state-changing requests
- [ ] Trusting API response without validation
- [ ] Error messages exposing server details
- [ ] No timeout on API calls

---

## Store (Pinia) Security

See [pinia-security.md](pinia-security.md) for detailed state management security.

---

## Vue 3 Best Practices Checklist

- [ ] Template interpolation {{ }} used for user data (auto-escaped)
- [ ] v-html avoided or only used with sanitized data (DOMPurify)
- [ ] All props validated with validator functions
- [ ] PropType used for complex prop objects
- [ ] No sensitive data in reactive refs (tokens, passwords)
- [ ] Dynamic components use whitelist, not user input
- [ ] Event listeners cleaned up on unmount
- [ ] postMessage validated origin before processing
- [ ] API responses validated before use
- [ ] CSRF token included in all state-changing requests
- [ ] Environment variables never hardcoded (use import.meta.env)
- [ ] No localStorage for sensitive data
- [ ] Error handling implemented (try-catch, error states)
- [ ] Debouncing/throttling on user input
- [ ] XSS headers in responses (CSP, X-Content-Type-Options)
