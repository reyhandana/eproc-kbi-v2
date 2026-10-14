# Pinia State Management Security Checklist

## Store Definition & Data Privacy

### Sensitive Data in Store
```typescript
// ❌ VULNERABLE — sensitive data in reactive store
export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: localStorage.getItem('token'),      // Should be HttpOnly cookie!
    refreshToken: localStorage.getItem('refresh_token'),
    user: {
      id: 1,
      email: 'user@example.com',
      password: 'hashed_pwd',                  // Never store
      apiKey: 'sk-123456'                      // Never store
    },
    rememberMe: true
  }),
  
  actions: {
    login(credentials) {
      // Credentials visible in all components
      return api.post('/login', credentials);
    }
  }
});

// In component:
const auth = useAuthStore();
console.log(auth.token);  // ❌ Can be accessed/logged
const jwt = atob(auth.token.split('.')[1]);  // ❌ Can be decoded
```

```typescript
// ✅ SECURE — only necessary, non-sensitive data in store
export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as { id: number; email: string; name: string } | null,
    isAuthenticated: false,
    loading: false
  }),
  
  getters: {
    isAdmin(): boolean {
      // Computed, not from API — refresh user first!
      return this.user?.role === 'admin' || false;
    }
  },
  
  actions: {
    async login(email: string, password: string) {
      this.loading = true;
      try {
        // Server returns token in HttpOnly cookie, not in response body
        const response = await api.post('/login', { email, password });
        
        // Store only public user data
        this.user = response.data.user;  // { id, email, name }
        this.isAuthenticated = true;
      } finally {
        this.loading = false;
      }
    },
    
    logout() {
      this.user = null;
      this.isAuthenticated = false;
      // Token in cookie is cleared by server
    }
  }
});
```

Check for:
- [ ] Auth tokens in store (should be HttpOnly cookies)
- [ ] Passwords, private keys, API secrets in state
- [ ] PII (phone, SSN, credit card) in unencrypted state
- [ ] Sensitive data persisted with `pinia-plugin-persistedstate`

---

## Store Persistence Security

### pinia-plugin-persistedstate

```typescript
// ❌ VULNERABLE — persisting everything to localStorage
import { createPinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';

const pinia = createPinia();
pinia.use(piniaPluginPersistedstate);

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: '',
    user: {},
    preferences: {}
  }),
  persist: true  // ❌ Persists all data to localStorage (XSS-readable!)
});

// ❌ VULNERABLE — custom serialization with secrets
export const useAppStore = defineStore('app', {
  state: () => ({
    apiKeys: { production: 'sk-prod', staging: 'sk-stage' },
    settings: {}
  }),
  persist: {
    serializer: {
      serialize: JSON.stringify,
      deserialize: JSON.parse
    }
  }
});
```

```typescript
// ✅ SECURE — only persist non-sensitive data
export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null,
    isAuthenticated: false,
    token: undefined  // Never persisted!
  }),
  persist: {
    paths: ['user', 'isAuthenticated']  // Whitelist what to persist
    // token is NOT persisted
  }
});

// ✅ SECURE — preference store is safe to persist
export const usePreferenceStore = defineStore('preferences', {
  state: () => ({
    theme: 'light',
    language: 'en',
    sidebarCollapsed: false
  }),
  persist: true  // Non-sensitive data OK to persist
});

// ✅ SECURE — encrypt sensitive persisted data
import { encrypt, decrypt } from '@/utils/encryption';

export const useConfigStore = defineStore('config', {
  state: () => ({
    secretKey: ''
  }),
  persist: {
    serializer: {
      serialize: (data) => {
        return encrypt(JSON.stringify(data), process.env.VITE_ENCRYPTION_KEY);
      },
      deserialize: (data) => {
        try {
          return JSON.parse(decrypt(data, process.env.VITE_ENCRYPTION_KEY));
        } catch {
          return {};
        }
      }
    }
  }
});
```

Check for:
- [ ] Entire store persisted (should whitelist specific paths)
- [ ] Auth tokens persisted to localStorage
- [ ] API keys or secrets persisted unencrypted
- [ ] No validation after deserialization from localStorage
- [ ] Persisted data structure assumptions (can be manipulated)

---

## Getters & Computed Security

### Exposing Private Data in Getters
```typescript
// ❌ VULNERABLE
export const useUserStore = defineStore('user', {
  state: () => ({
    users: [
      { id: 1, email: 'user@example.com', passwordHash: 'bcrypt...' },
      { id: 2, email: 'admin@example.com', passwordHash: 'bcrypt...', role: 'admin' }
    ]
  }),
  
  getters: {
    allUsers(): typeof this.users {
      return this.users;  // ❌ Returns entire objects with password hashes!
    },
    
    getUserEmails(): string[] {
      return this.users.map(u => u.email);
    }
  }
});

// In component:
const userStore = useUserStore();
const hashes = userStore.allUsers.map(u => u.passwordHash);  // ❌ Accessible!
```

```typescript
// ✅ SECURE — getters return safe subsets
export const useUserStore = defineStore('user', {
  state: () => ({
    users: [
      { id: 1, email: 'user@example.com', passwordHash: 'bcrypt...' },
      { id: 2, email: 'admin@example.com', passwordHash: 'bcrypt...', role: 'admin' }
    ]
  }),
  
  getters: {
    publicUsers(): Array<{ id: number; email: string }> {
      return this.users.map(({ id, email }) => ({ id, email }));
      // ❌ passwordHash NOT included
    },
    
    getUserEmails(): string[] {
      return this.users.map(u => u.email);
    }
  }
});
```

Check for:
- [ ] Getters returning full entities with sensitive fields
- [ ] No filtering of passwords, tokens, private keys
- [ ] Getters accessing state that shouldn't be exported

---

## Actions & Side Effects

### Action Input Validation
```typescript
// ❌ VULNERABLE
export const useProductStore = defineStore('product', {
  state: () => ({
    products: [] as any[]
  }),
  
  actions: {
    updateProduct(id: any, data: any) {
      const product = this.products.find(p => p.id === id);
      if (product) {
        Object.assign(product, data);  // ❌ No validation!
      }
    }
  }
});

// From component:
const store = useProductStore();
store.updateProduct(1, { 
  price: -999,           // Invalid
  isAdmin: true,         // Should not exist
  __proto__: { isAdmin: true }  // Prototype pollution
});
```

```typescript
// ✅ SECURE — validate all inputs
interface Product {
  id: number;
  name: string;
  price: number;
  description: string;
}

export const useProductStore = defineStore('product', {
  state: () => ({
    products: [] as Product[]
  }),
  
  actions: {
    updateProduct(id: number, data: Partial<Product>) {
      // Validate input
      if (typeof id !== 'number' || id <= 0) {
        throw new Error('Invalid ID');
      }
      
      // Whitelist allowed fields
      const allowed = ['name', 'price', 'description'];
      const updates: Partial<Product> = {};
      
      for (const [key, value] of Object.entries(data)) {
        if (!allowed.includes(key)) continue;
        
        // Type-specific validation
        if (key === 'price') {
          if (typeof value !== 'number' || value < 0 || value > 999999) {
            throw new Error('Invalid price');
          }
          updates[key as keyof Product] = value;
        } else if (typeof value === 'string' && value.length < 1000) {
          updates[key as keyof Product] = value as any;
        }
      }
      
      const product = this.products.find(p => p.id === id);
      if (product) {
        Object.assign(product, updates);
      }
    }
  }
});
```

Check for:
- [ ] Actions accepting any/unknown without validation
- [ ] No type checking in actions
- [ ] Object.assign() with unsanitized data (prototype pollution risk)
- [ ] Missing __proto__ checks

### Race Conditions in Actions
```typescript
// ❌ VULNERABLE
export const useDataStore = defineStore('data', {
  state: () => ({
    data: null,
    loading: false
  }),
  
  actions: {
    async fetchData(id) {
      this.loading = true;
      const response = await api.get(`/data/${id}`);
      this.data = response.data;  // ❌ Race condition if called again!
      this.loading = false;
    }
  }
});

// Scenario: user clicks twice
// 1. fetchData(1) → loading=true
// 2. fetchData(2) → loading=true, request sent
// 3. First request (id=1) returns, sets data = result1, loading=false
// 4. Second request (id=2) returns, sets data = result2, loading=false
// But user now sees result2, though UI might be expecting result1
```

```typescript
// ✅ SECURE — prevent concurrent requests
export const useDataStore = defineStore('data', {
  state: () => ({
    data: null,
    loading: false,
    currentRequestId: null
  }),
  
  actions: {
    async fetchData(id: number) {
      // Cancel previous request
      if (this.loading && this.currentRequestId !== id) {
        return;  // Request already in progress for different ID
      }
      
      this.loading = true;
      this.currentRequestId = id;
      
      try {
        const response = await api.get(`/data/${id}`);
        
        // Only update if this is still the current request
        if (this.currentRequestId === id) {
          this.data = response.data;
        }
      } finally {
        if (this.currentRequestId === id) {
          this.loading = false;
          this.currentRequestId = null;
        }
      }
    }
  }
});
```

Check for:
- [ ] No protection against concurrent action calls
- [ ] State updates that can race
- [ ] Loading flag not properly managed

---

## Store Composition & Dependencies

### Circular Dependencies
```typescript
// ❌ VULNERABLE — circular store dependencies
// userStore.ts
export const useUserStore = defineStore('user', {
  actions: {
    async fetchUser() {
      const profileStore = useProfileStore();  // Import inside action
      // ...
    }
  }
});

// profileStore.ts
export const useProfileStore = defineStore('profile', {
  actions: {
    updateProfile() {
      const userStore = useUserStore();  // Circular import!
      // ...
    }
  }
});
```

```typescript
// ✅ SECURE — use watch or separate concern
// userStore.ts
export const useUserStore = defineStore('user', {
  state: () => ({
    userId: null
  })
});

// profileStore.ts
export const useProfileStore = defineStore('profile', {
  actions: {
    loadProfileForUser(userId: number) {
      // Direct call, no store dependency
      return api.get(`/profiles/${userId}`);
    }
  }
});

// composable
export function useUserProfile() {
  const userStore = useUserStore();
  const profileStore = useProfileStore();
  
  watch(() => userStore.userId, async (userId) => {
    if (userId) {
      const profile = await profileStore.loadProfileForUser(userId);
      // Handle profile
    }
  });
  
  return { userStore, profileStore };
}
```

Check for:
- [ ] Stores importing other stores
- [ ] No clear dependency direction
- [ ] Circular imports preventing tree-shaking

---

## Pinia Best Practices Checklist

- [ ] No auth tokens in store (use HttpOnly cookies)
- [ ] No passwords, API keys, or secrets in state
- [ ] Only non-sensitive data in persist paths
- [ ] Getters return filtered/safe subsets
- [ ] All action inputs validated with types
- [ ] No Object.assign with untrusted data
- [ ] __proto__ validation to prevent pollution
- [ ] Race condition protection for async actions
- [ ] No circular store dependencies
- [ ] localStorage/sessionStorage assumption removal after deserialize
- [ ] Error handling in all async actions
- [ ] Type-safe state with strict TypeScript
- [ ] Environment variables never hardcoded
- [ ] API calls within actions, not template
