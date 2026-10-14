# Fastify Security Checklist

## Plugin & Middleware Security

### Plugin Registration
```javascript
// ❌ VULNERABLE — plugins from dynamic/untrusted sources
const plugins = require(process.env.PLUGIN_PATH);
await fastify.register(plugins);

// ✅ SECURE — whitelist approved plugins
const approvedPlugins = {
  'cors': require('@fastify/cors'),
  'helmet': require('@fastify/helmet'),
  'jwt': require('@fastify/jwt')
};

const pluginName = process.env.PLUGINS?.split(',')[0];
if (!approvedPlugins[pluginName]) {
  throw new Error(`Unknown plugin: ${pluginName}`);
}
await fastify.register(approvedPlugins[pluginName]);
```

Check for:
- [ ] Dynamic plugin registration without whitelist
- [ ] Plugins installed from untrusted sources
- [ ] Missing plugin version pinning in package.json
- [ ] Plugin order affecting security (JWT before auth check)

---

## Request Validation & Schema

### Fastify Schema Validation
```javascript
// ❌ VULNERABLE — no schema validation
fastify.post('/user', async (request, reply) => {
  const user = await User.create(request.body);
  reply.send(user);
});

// ✅ SECURE — JSON Schema validation
fastify.post('/user', {
  schema: {
    body: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', format: 'email' },
        password: { type: 'string', minLength: 8, pattern: '^(?=.*[A-Z])(?=.*[0-9])' },
        age: { type: 'integer', minimum: 0, maximum: 150 }
      },
      additionalProperties: false  // Reject unknown fields!
    },
    response: {
      200: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          email: { type: 'string' }
          // password NOT included
        }
      }
    }
  }
}, async (request, reply) => {
  const user = await User.create(request.body);
  reply.send(user);
});
```

Check for:
- [ ] Missing `schema` definitions on routes
- [ ] `additionalProperties: true` allowing unknown fields
- [ ] Response schema includes sensitive fields
- [ ] Missing `required` fields list
- [ ] No constraints on string length/format
- [ ] Pattern validation missing for passwords

### Type Safety with TypeScript
```typescript
// ❌ VULNERABLE
interface CreateUserRequest {
  email: string;
  password: string;
  role?: string;  // Optional, not validated!
}

fastify.post<{ Body: CreateUserRequest }>('/user', async (request, reply) => {
  // request.body.role could be anything
  const user = await User.create(request.body);
});

// ✅ SECURE
interface SafeCreateUserRequest {
  email: string;
  password: string;
  // role deliberately omitted — set by system only
}

fastify.post<{ Body: SafeCreateUserRequest }>('/user', {
  schema: { /* ... */ }
}, async (request, reply) => {
  const user = await User.create({
    ...request.body,
    role: 'user'  // Set by system, not user
  });
});
```

Check for:
- [ ] TypeScript interfaces matching JSON Schema
- [ ] Optional fields without validation
- [ ] Role/privilege fields that shouldn't be user-controlled

---

## Hooks & Decorators Security

### Authentication Hooks
```javascript
// ❌ VULNERABLE
fastify.decorate('authenticate', async (request, reply) => {
  const token = request.headers.authorization?.split(' ')[1];
  const decoded = jwt.verify(token, 'secret');  // No error handling!
  request.user = decoded;
});

fastify.post('/admin', { onRequest: [fastify.authenticate] }, async (req, reply) => {
  // User might be undefined if token is invalid
  if (req.user.role === 'admin') { /* ... */ }
});

// ✅ SECURE
fastify.decorate('authenticate', async (request, reply) => {
  try {
    await request.jwtVerify();  // @fastify/jwt plugin
  } catch (error) {
    reply.status(401).send({ error: 'Unauthorized' });
  }
});

fastify.decorate('authorizeAdmin', async (request, reply) => {
  await request.jwtVerify();
  if (request.user.role !== 'admin') {
    reply.status(403).send({ error: 'Forbidden' });
  }
});

fastify.post('/admin', { onRequest: [fastify.authorizeAdmin] }, async (req, reply) => {
  // request.user guaranteed to exist and have admin role
});
```

Check for:
- [ ] Missing `onRequest` authentication hooks
- [ ] Not checking if request.user exists
- [ ] No role/permission validation
- [ ] Error handling in decorators

### Hook Ordering
```javascript
// ❌ VULNERABLE
fastify.addHook('onRequest', async (request, reply) => {
  // Rate limiting happens AFTER auth check
  request.user = await getUser(request.headers.authorization);
});

// ✅ SECURE — order matters!
// 1. Rate limiting (early defense)
fastify.register(require('@fastify/rate-limit'));

// 2. Schema validation (Fastify does this automatically with schema option)

// 3. Authentication (onRequest)
fastify.addHook('onRequest', fastify.authenticate);

// 4. Authorization (route-level decorators)

// 5. Business logic (handler)
```

Check for:
- [ ] Authentication hooks missing on protected routes
- [ ] No rate limiting before expensive operations
- [ ] Authorization checked after data access

---

## Request/Reply Handling

### Query Parameter Injection
```javascript
// ❌ VULNERABLE
fastify.get('/search', async (request, reply) => {
  const { query } = request.query;  // No validation!
  const results = await knex('products')
    .where('name', 'ilike', `%${query}%`);
  reply.send(results);
});

// ✅ SECURE
fastify.get('/search', {
  schema: {
    querystring: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 100 },
        limit: { type: 'integer', maximum: 50, minimum: 1 }
      },
      required: ['query']
    }
  }
}, async (request, reply) => {
  const { query, limit = 10 } = request.query;
  const results = await knex('products')
    .where('name', 'ilike', `%${query}%`)
    .limit(limit);
  reply.send(results);
});
```

Check for:
- [ ] request.query used without schema validation
- [ ] request.params used without constraints
- [ ] LIMIT/OFFSET without max bounds

### Response Serialization
```javascript
// ❌ VULNERABLE
fastify.get('/user/:id', async (request, reply) => {
  const user = await User.findById(request.params.id);
  reply.send(user);  // Sends password hash, salt!
});

// ✅ SECURE — use schema + serialization
fastify.get('/user/:id', {
  schema: {
    response: {
      200: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          email: { type: 'string' },
          name: { type: 'string' }
          // password_hash NOT included
        }
      }
    }
  }
}, async (request, reply) => {
  const user = await User.findById(request.params.id);
  // Schema automatically filters response to only declared properties
  reply.send(user);
});
```

Check for:
- [ ] Sensitive fields in response (password, tokens, private keys)
- [ ] Missing response schema
- [ ] ORM .toJSON() method bypassed

---

## File Upload Security

### Multipart Upload
```javascript
// ❌ VULNERABLE
fastify.register(require('@fastify/multipart'), {
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB — DoS vector!
});

fastify.post('/upload', async (request, reply) => {
  const data = await request.file();
  // No MIME type check, no virus scan
  fs.writeFileSync(`./uploads/${data.filename}`, await data.file.buffer());
});

// ✅ SECURE
fastify.register(require('@fastify/multipart'), {
  limits: { 
    fileSize: 5 * 1024 * 1024,    // 5MB max
    files: 1,                       // 1 file per request
    fields: 10,                     // 10 form fields max
    fieldNameSize: 100,
    fieldSize: 1000000
  }
});

const allowedMimes = ['image/jpeg', 'image/png', 'application/pdf'];

fastify.post('/upload', async (request, reply) => {
  const data = await request.file();
  
  if (!data) return reply.status(400).send({ error: 'No file' });
  if (!allowedMimes.includes(data.mimetype)) {
    return reply.status(400).send({ error: 'Invalid file type' });
  }
  
  const buffer = await data.file.buffer();
  
  // Scan with ClamAV or similar
  const isSafe = await scanForVirus(buffer);
  if (!isSafe) return reply.status(400).send({ error: 'Virus detected' });
  
  // Save with secure name
  const safeFileName = `${crypto.randomUUID()}-${sanitizeFilename(data.filename)}`;
  fs.writeFileSync(`./uploads/${safeFileName}`, buffer);
  
  reply.send({ filename: safeFileName });
});
```

Check for:
- [ ] Missing file size limits
- [ ] No MIME type validation
- [ ] No virus scanning
- [ ] Unsanitized filename in filesystem
- [ ] File stored in web-accessible directory

---

## Error Handling & Logging

### Error Handlers
```javascript
// ❌ VULNERABLE
fastify.setErrorHandler((error, request, reply) => {
  console.log(error); // Stack trace in logs
  reply.status(500).send(error); // Stack trace to client!
});

// ✅ SECURE
fastify.setErrorHandler((error, request, reply) => {
  // Log full error internally
  fastify.log.error(error);
  
  // Send safe error to client
  const statusCode = error.statusCode || 500;
  reply.status(statusCode).send({
    error: statusCode === 500 
      ? 'Internal Server Error' 
      : error.message
  });
  
  // Alert on sensitive errors
  if (error.code === 'EACCES' || error.code === 'ENOENT') {
    fastify.log.warn(`Possible file access abuse from ${request.ip}`);
  }
});
```

Check for:
- [ ] Error details exposed to client
- [ ] Stack traces in error responses
- [ ] Passwords/tokens in logs
- [ ] No security event logging

### Logging Sensitive Data
```javascript
// ❌ VULNERABLE
fastify.addHook('onRequest', async (request, reply) => {
  fastify.log.info(`Request`, { 
    body: request.body,          // May contain password!
    headers: request.headers     // Contains auth token!
  });
});

// ✅ SECURE
function redactSensitive(obj) {
  const redacted = { ...obj };
  const sensitiveFields = ['password', 'authorization', 'token', 'apiKey', 'secret'];
  sensitiveFields.forEach(field => {
    if (redacted[field]) redacted[field] = '[REDACTED]';
  });
  return redacted;
}

fastify.addHook('onRequest', async (request, reply) => {
  fastify.log.debug(`Request`, {
    method: request.method,
    path: request.url,
    headers: redactSensitive(request.headers),
    body: redactSensitive(request.body)
  });
});
```

Check for:
- [ ] Passwords in request logs
- [ ] Authorization headers logged in full
- [ ] User input logged without redaction

---

## CORS & Security Headers

### CORS Configuration
```javascript
// ❌ VULNERABLE
fastify.register(require('@fastify/cors'), {
  origin: '*'  // Allow all origins!
});

// ✅ SECURE
fastify.register(require('@fastify/cors'), {
  origin: (origin, cb) => {
    const allowed = process.env.ALLOWED_ORIGINS?.split(',') || [];
    if (allowed.includes(origin) || allowed.includes('*')) {
      cb(null, true);
    } else {
      cb(new Error('CORS not allowed'), false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
});
```

### Helmet Plugin
```javascript
// ❌ VULNERABLE — no security headers
// (no @fastify/helmet)

// ✅ SECURE
fastify.register(require('@fastify/helmet'), {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],  // Avoid unsafe-inline!
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", 'https://api.example.com']
    }
  },
  hsts: {
    maxAge: 31536000,  // 1 year
    includeSubDomains: true,
    preload: true
  }
});
```

Check for:
- [ ] Missing @fastify/helmet
- [ ] CORS origin: '*'
- [ ] No Content-Security-Policy
- [ ] Missing HSTS header

---

## Fastify Best Practices Checklist

- [ ] All routes have `schema` with validation
- [ ] Authentication decorator prevents unauthenticated access
- [ ] Authorization checks role/permissions
- [ ] Query/body/params validated with JSON Schema
- [ ] Response schema defined (filters sensitive fields)
- [ ] File uploads: size limit, MIME check, virus scan
- [ ] Error handler doesn't expose stack traces
- [ ] Sensitive data redacted from logs
- [ ] CORS configured with whitelist, not '*'
- [ ] Helmet plugin enabled with CSP
- [ ] Rate limiting on auth endpoints
- [ ] Environment variables for secrets
- [ ] Request IDs logged for tracing
- [ ] No hardcoded API keys or credentials
- [ ] Plugin versions pinned in package.json
- [ ] TypeScript strict mode for route handlers
