# Vite Build & Frontend Security Checklist

## Build Configuration & Asset Handling

### Environment Variables Exposure
```javascript
// ❌ VULNERABLE — all .env variables exposed in bundle
// .env
VITE_API_URL=https://api.example.com
VITE_PUBLIC_KEY=sk-12345  // Public, but feels secret
SECRET_KEY=sk-secret      // Not prefixed! Won't be exposed... but confusing
DB_PASSWORD=secret123     // Not prefixed! Won't leak, but risky pattern

// vite.config.js
export default {
  define: {
    __API_URL__: JSON.stringify(process.env.VITE_API_URL),
    __PUBLIC_KEY__: JSON.stringify(process.env.VITE_PUBLIC_KEY),
    __SECRET__: JSON.stringify(process.env.SECRET_KEY)  // ❌ Exposed!
  }
};

// In bundle (visible in source):
const __API_URL__ = "https://api.example.com";
const __PUBLIC_KEY__ = "sk-12345";
const __SECRET__ = "sk-secret";  // ❌ In browser!

// ✅ SECURE — only expose public variables
// .env
VITE_API_URL=https://api.example.com
VITE_ANALYTICS_KEY=analytics-123
# DB_PASSWORD never in .env for frontend!

// vite.config.js
export default {
  define: {
    __API_URL__: JSON.stringify(process.env.VITE_API_URL)
    // Only VITE_ prefixed variables auto-exposed
  },
  
  server: {
    proxy: {
      '/api': {
        target: process.env.BACKEND_URL || 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '')
      }
    }
  }
};

// Access in code:
const apiUrl = import.meta.env.VITE_API_URL;  // "https://api.example.com"
```

Check for:
- [ ] Non-VITE_ prefixed secrets in define/globals
- [ ] API keys hardcoded in config
- [ ] Database credentials in frontend config
- [ ] JWT secrets exposed in Vite config

### Source Maps in Production
```javascript
// ❌ VULNERABLE
// vite.config.js
export default {
  build: {
    sourcemap: true  // Source maps in production! Reveals source code
  }
};

// Production bundle includes .map files
// Users can download app.js.map and see all original source

// ✅ SECURE — disable for production
// vite.config.js
export default {
  build: {
    sourcemap: process.env.NODE_ENV === 'development' ? true : false,
    // OR
    sourcemap: process.env.NODE_ENV === 'development'
  }
};

// ✅ SECURE — keep maps separate with external source map reports
// For error reporting, use external service (Sentry, etc.)
```

Check for:
- [ ] sourcemap: true in production
- [ ] Source maps deployed with bundle
- [ ] No Sentry/error reporting for source maps

---

## Asset & Module Security

### JavaScript Import Security
```javascript
// ❌ VULNERABLE — dynamic imports from user input
const moduleName = new URLSearchParams(window.location.search).get('module');
const module = await import(`./modules/${moduleName}.js`);
// User can request: ?module=../../../etc/passwd (path traversal)

// ✅ SECURE — whitelist module names
const allowedModules = {
  'dashboard': () => import('./modules/dashboard.js'),
  'profile': () => import('./modules/profile.js'),
  'settings': () => import('./modules/settings.js')
};

const moduleName = new URLSearchParams(window.location.search).get('module') || 'dashboard';
const loader = allowedModules[moduleName];
if (!loader) {
  throw new Error('Unknown module');
}
const module = await loader();
```

### Asset Integrity & SRI
```html
<!-- ❌ VULNERABLE — no integrity check -->
<script src="https://cdn.example.com/library.js"></script>
<link rel="stylesheet" href="https://cdn.example.com/styles.css">

<!-- CDN could be compromised, no way to detect -->

<!-- ✅ SECURE — Subresource Integrity (SRI) -->
<script 
  src="https://cdn.example.com/library.js"
  integrity="sha384-abc123...xyz"
  crossorigin="anonymous">
</script>

<link 
  rel="stylesheet"
  href="https://cdn.example.com/styles.css"
  integrity="sha384-def456...xyz"
  crossorigin="anonymous">
</link>
```

Check for:
- [ ] Third-party scripts without integrity checks
- [ ] Dynamic imports from untrusted sources
- [ ] No CSP for script loading

---

## Build Output & Minification

### Code Minification & Tree-Shaking
```javascript
// ❌ VULNERABLE — sensitive data in minified code
export const API_KEY = 'sk-prod-12345abcde';
export const DB_URL = 'postgres://admin:password@db.internal.com/prod';

// Minified as: export const API_KEY='sk-prod-12345abcde';
// Still readable! Minification is NOT encryption.

// ✅ SECURE — never hardcode secrets
// Use environment variables or fetch from server
const API_KEY = import.meta.env.VITE_API_KEY;
// Or
const API_KEY = await fetchPublicConfigFromServer();
```

### Dead Code Elimination
```javascript
// ❌ VULNERABLE — unused but included code with secrets
if (false) {
  // Debugging code with credentials
  const debugToken = 'debug-jwt-token-12345';
  const adminPassword = 'admin123';
}

// Tree-shaking might not remove this, still in bundle

// ✅ SECURE — remove debug code before build
// Use __DEV__ or import.meta.env.DEV
if (import.meta.env.DEV) {
  // This code completely removed in production
}
```

Check for:
- [ ] Hardcoded API keys in source
- [ ] Debug code with credentials
- [ ] Secret strings in dead code branches

---

## Dependency Security

### Vite Plugin Security
```javascript
// ❌ VULNERABLE
// vite.config.js
import unknownPlugin from 'vite-plugin-unknown';

export default {
  plugins: [
    unknownPlugin({
      executeCode: process.env.VITE_CODE || 'console.log("test")'
      // User code from environment!
    })
  ]
};

// ✅ SECURE — vet all plugins, whitelist allowed operations
import { createHtmlPlugin } from 'vite-plugin-html';
import vue from '@vitejs/plugin-vue';

export default {
  plugins: [
    vue(),
    createHtmlPlugin({
      minify: true,
      // Known, trusted plugins with safe config
    })
  ]
};
```

### Dependency Scanning
```json
{
  "scripts": {
    "audit": "npm audit",
    "audit:fix": "npm audit fix",
    "scan": "snyk test"
  },
  "dependencies": {
    "vue": "3.x",
    "vite": "^7.0.0",
    "pinia": "^2.0.0"
  },
  "devDependencies": {
    "typescript": "^5.0.0",
    "@vitejs/plugin-vue": "^5.0.0"
  }
}
```

Check for:
- [ ] Outdated dependencies with CVEs
- [ ] No package-lock.json (npm ci for reproducible builds)
- [ ] Untrusted Vite plugins
- [ ] No vulnerability scanning (npm audit, snyk)

---

## Development Server Security

### Dev Server CORS & Proxying
```javascript
// ❌ VULNERABLE
// vite.config.js
export default {
  server: {
    cors: true,  // Allow all origins in dev
    proxy: {
      '/api': 'http://localhost:3000'  // No auth check
    }
  }
};

// ✅ SECURE
export default {
  server: {
    cors: {
      origin: process.env.DEV_CORS_ORIGIN || 'http://localhost:5173',
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE']
    },
    
    proxy: {
      '/api': {
        target: process.env.API_URL || 'http://localhost:3000',
        changeOrigin: true,
        secure: process.env.NODE_ENV === 'production',
        
        // Only expose safe endpoints
        rewrite: (path) => {
          const forbidden = ['/admin', '/internal', '/__debug'];
          if (forbidden.some(p => path.startsWith(p))) {
            throw new Error(`Forbidden path: ${path}`);
          }
          return path;
        }
      }
    }
  }
};
```

Check for:
- [ ] Dev server CORS: true without origin restriction
- [ ] No credentials: true when needed
- [ ] Proxy exposing internal APIs
- [ ] No request validation in proxy

---

## Production Build Safety

### Build Output Validation
```javascript
// Build script with security checks
// package.json
{
  "scripts": {
    "build": "vite build && npm run build:check",
    "build:check": "node script/check-build.js"
  }
}

// scripts/check-build.js
import fs from 'fs';
import path from 'path';

function checkBuildSecurity() {
  const distDir = 'dist';
  
  // Check for sourcemaps
  const maps = fs.readdirSync(distDir, { recursive: true })
    .filter(f => f.toString().endsWith('.map'));
  if (maps.length > 0) {
    console.error('❌ ERROR: Source maps found in production build!');
    console.error('Maps:', maps);
    process.exit(1);
  }
  
  // Check for exposed secrets
  const files = fs.readdirSync(distDir, { recursive: true })
    .filter(f => !f.toString().endsWith('.html'));
  
  const secrets = ['sk-prod', 'API_KEY', 'SECRET', 'password'];
  for (const file of files) {
    const content = fs.readFileSync(path.join(distDir, file), 'utf8');
    for (const secret of secrets) {
      if (content.includes(secret) && !content.includes('VITE_')) {
        console.warn(`⚠️ WARNING: Possible secret "${secret}" in ${file}`);
      }
    }
  }
  
  console.log('✅ Build security check passed');
}

checkBuildSecurity();
```

---

## Vite Best Practices Checklist

- [ ] Only VITE_ prefixed variables in environment
- [ ] No hardcoded secrets in config
- [ ] sourcemap disabled for production
- [ ] All third-party scripts have SRI integrity hashes
- [ ] Node modules from trusted sources only
- [ ] package-lock.json committed (reproducible builds)
- [ ] npm audit runs in CI/CD
- [ ] Dependency versions pinned in package.json
- [ ] Dev server CORS restricted to localhost
- [ ] Proxy endpoints validated (no internal APIs exposed)
- [ ] Build output checked for sourcemaps
- [ ] Build output checked for exposed secrets
- [ ] CSP headers configured for assets
- [ ] No eval() or Function() constructor
- [ ] Import validation (whitelist dynamic imports)
