# Node.js Security Checklist

## A1 — Injection

### SQL Injection (PostgreSQL / Knex)
```javascript
// ❌ VULNERABLE — string concatenation
const query = `SELECT * FROM users WHERE username = '${username}' AND password = '${password}'`;
db.query(query, callback);

// ✅ SECURE — parameterized queries with mysql2/promise
const [rows] = await pool.execute(
  'SELECT * FROM users WHERE username = ? AND password_hash = ?',
  [username, passwordHash]
);
```

Check for:
- [ ] Template literals building SQL strings with user data
- [ ] String concatenation in SQL queries
- [ ] `.query()` calls without parameterized statements
- [ ] ORM `.raw()` or `.sequelize.literal()` with user input
- [ ] SQL string built from route parameters or request body

### NoSQL Injection (MongoDB)
```javascript
// ❌ VULNERABLE
const user = await User.findOne({ username: req.body.username });
// If username is { $ne: null }, query becomes { username: { $ne: null } } = find any

// ✅ SECURE — validate input type first
const user = await User.findOne({ username: String(req.body.username) });
// Or use schema validation (mongoose schema, joi, zod, etc.)
```

Check for:
- [ ] MongoDB queries built directly from request data
- [ ] Missing input validation before query operators ($ne, $gt, $in, etc.)
- [ ] `.find()`, `.updateOne()`, `.deleteOne()` with unsanitized objects from request

### Command Injection
```javascript
// ❌ VULNERABLE
const { exec } = require('child_process');
exec(`convert ${req.body.filename} output.jpg`, callback);

// ✅ SECURE — use spawning with args array
const { spawn } = require('child_process');
const child = spawn('convert', [filename, 'output.jpg']);
```

Check for:
- [ ] `exec()`, `execSync()`, `shell: true` in `spawn()` / `execFile()` with user data
- [ ] Backticks or string interpolation in command arguments
- [ ] `eval()`, `Function()` constructors with user input

### Template Injection (EJS, Pug, Handlebars)
```javascript
// ❌ VULNERABLE — EJS
res.render('template', { user: req.body.userInput });
// If EJS processes <%= userInput %> and user provides <%= 1+1 %>, code executes

// ✅ SECURE — validate input, use template filters
// In EJS: <%- (auto-escapes with -%>) or <%= h(variable) %>
res.render('template', { user: sanitize(req.body.userInput) });
```

Check for:
- [ ] User data passed directly to templating engine
- [ ] Missing use of auto-escape directives (EJS `%>` vs `-%>`)
- [ ] Custom template data from untrusted sources

---

## A2 — Broken Authentication

### Password Hashing
```javascript
// ❌ VULNERABLE
const hash = crypto.createHash('sha256').update(password).digest('hex');
const hash = md5(password);

// ✅ SECURE — bcrypt or argon2
const bcrypt = require('bcrypt');
const hash = await bcrypt.hash(password, 12);
const isMatch = await bcrypt.compare(password, hash);
```

Check for:
- [ ] MD5, SHA1, SHA256 used for password hashing
- [ ] Plaintext passwords in database
- [ ] Password stored in code comments or logs
- [ ] `crypto.createHash()` instead of bcrypt/argon2

### JWT Vulnerabilities
```javascript
// ❌ VULNERABLE
const token = jwt.sign({ id: user.id }, 'secret', { algorithm: 'HS256' });
// OR
const decoded = jwt.verify(token, 'secret', { algorithms: ['HS256', 'none'] });

// ✅ SECURE
const token = jwt.sign({ id: user.id }, privateKey, { algorithm: 'RS256', expiresIn: '1h' });
const decoded = jwt.verify(token, publicKey, { algorithms: ['RS256'] });
```

Check for:
- [ ] JWT signed with weak secret (< 64 chars, hardcoded)
- [ ] Accepting `alg: 'none'` in verification
- [ ] Missing `expiresIn` claim
- [ ] Secrets in environment files committed to git

### Session Management
```javascript
// ❌ VULNERABLE
app.use(session({ secret: 'hardcoded', cookie: { secure: false } }));

// ✅ SECURE
app.use(session({
  secret: process.env.SESSION_SECRET, // 32+ random bytes
  cookie: { 
    secure: true,      // HTTPS only
    httpOnly: true,    // No JS access
    sameSite: 'strict',
    maxAge: 3600000
  },
  store: new RedisStore() // Don't use memory store in production
}));
```

Check for:
- [ ] Hardcoded session secrets
- [ ] `secure: false` on cookies
- [ ] Missing `httpOnly` flag (allows XSS to steal cookie)
- [ ] Memory store in production (not shared across instances)
- [ ] Missing `sameSite` attribute

---

## A3 — Injection (API/Input Validation)

### Request Validation
```javascript
// ❌ VULNERABLE — no validation
app.post('/user', (req, res) => {
  const user = new User(req.body); // Accepts anything!
  user.save();
});

// ✅ SECURE — schema validation with joi or zod
const schema = Joi.object({
  email: Joi.string().email().required(),
  age: Joi.number().integer().min(0).max(150),
  password: Joi.string().min(8).pattern(/[A-Z]/).pattern(/[0-9]/)
});

app.post('/user', async (req, res) => {
  const { error, value } = await schema.validateAsync(req.body);
  if (error) return res.status(400).send(error.details);
  // use `value`, not `req.body`
});
```

Check for:
- [ ] POST/PATCH endpoints accepting `req.body` without validation
- [ ] Missing schema validation (joi, yup, zod, etc.)
- [ ] Type coercion issues (`"true"` → boolean true)

---

## A7 — Cross-Site Scripting (XSS) in Express/API Responses

### JSON Response Encoding
```javascript
// ❌ VULNERABLE
app.get('/api/user', (req, res) => {
  res.json({ comment: userComment }); // If embedded in HTML, could be XSS
});

// ✅ SECURE
// Express.json() encodes by default, but ensure content-type is application/json
app.use(express.json());
app.get('/api/user', (req, res) => {
  res.json({ comment: userComment });
  // Browser will parse as JSON, not HTML
});
```

### HTML Templating (Server-Side)
```javascript
// ❌ VULNERABLE
app.get('/', (req, res) => {
  res.send(`<h1>Welcome ${req.query.name}</h1>`);
});

// ✅ SECURE
// Option 1: use templating engine with auto-escape
app.set('view engine', 'ejs');
app.get('/', (req, res) => {
  res.render('welcome', { name: req.query.name });
  // In template: <%= name %> (auto-escaped)
});

// Option 2: explicitly escape
const escapeHtml = require('escape-html');
app.get('/', (req, res) => {
  res.send(`<h1>Welcome ${escapeHtml(req.query.name)}</h1>`);
});
```

Check for:
- [ ] `res.send()` with unsanitized user data
- [ ] Template injection (see A1 above)
- [ ] Missing Content-Security-Policy header

---

## A4 — Insecure Deserialization

```javascript
// ❌ VULNERABLE
const data = JSON.parse(userInput);
app.use(express.json({ limit: '50mb' })); // Can parse huge payloads → DoS

// ❌ VULNERABLE — YAML can execute code
const yaml = require('yaml');
const obj = yaml.parse(userInput); // Unsafe by default

// ✅ SECURE
try {
  const data = JSON.parse(userInput);
} catch (e) {
  return res.status(400).send('Invalid JSON');
}

// Limit payload size
app.use(express.json({ limit: '1mb' }));

// For YAML
const obj = yaml.parse(userInput, { maxAliasCount: 10, maxLength: 1000 });
```

Check for:
- [ ] `JSON.parse()` without try-catch
- [ ] Large request body limits (DoS vector)
- [ ] Unsafe YAML/pickle parsing

---

## A5 — Broken Access Control

### Authorization Checks
```javascript
// ❌ VULNERABLE
app.delete('/post/:id', (req, res) => {
  Post.findByIdAndDelete(req.params.id); // No ownership check!
});

// ✅ SECURE
app.delete('/post/:id', authMiddleware, async (req, res) => {
  const post = await Post.findById(req.params.id);
  if (!post || post.userId !== req.user.id) {
    return res.status(403).send('Forbidden');
  }
  await post.deleteOne();
});
```

Check for:
- [ ] Endpoints missing authorization checks
- [ ] Checking `req.user` set by authentication middleware
- [ ] No role-based checks (`req.user.role !== 'admin'`)
- [ ] Direct object reference (IDOR): using user-supplied ID without permission check

---

## A6 — Security Misconfiguration

### Middleware & Headers
```javascript
// ❌ VULNERABLE
app.use(cors()); // Allows all origins
app.set('trust proxy', true); // Without verification

// ✅ SECURE
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(','),
  credentials: true
}));

// Security headers
const helmet = require('helmet');
app.use(helmet()); // Sets CSP, X-Frame-Options, etc.

// Additionally:
app.use(helmet.contentSecurityPolicy({
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "https://cdn.example.com"],
    imgSrc: ["'self'", 'data:', 'https:'],
  },
}));
```

Check for:
- [ ] `cors()` without origin whitelist
- [ ] Missing helmet middleware
- [ ] Missing CSP headers
- [ ] `.env` files not in .gitignore
- [ ] Debug mode enabled in production (`app.set('env', 'development')`)

---

## A8 — Software Supply Chain / Dependencies

### Vulnerable Dependencies
```javascript
// ❌ VULNERABLE — outdated lodash
const lodash = require('lodash@4.17.15'); // Prototype pollution

// ✅ SECURE
// npm audit fix
// Regularly: npm update, dependabot, snyk
```

Check for:
- [ ] Outdated packages with known CVEs
- [ ] Unused dependencies (dead code)
- [ ] Package-lock.json / yarn.lock committed (reproducible builds)
- [ ] Private npm registry credentials in .npmrc

---

## A9 — Logging & Monitoring

```javascript
// ❌ VULNERABLE
console.log(`User login: ${password}`); // Password in logs!
app.use(bodyParser.json());
// No request logging

// ✅ SECURE
// Use logger with redaction
const winston = require('winston');
const logger = winston.createLogger({
  transports: [new winston.transports.File({ filename: 'app.log' })]
});

app.use((req, res, next) => {
  const safeBody = { ...req.body, password: '[REDACTED]' };
  logger.info(`${req.method} ${req.path}`, safeBody);
  next();
});

// Never log passwords, tokens, SSNs, credit cards
```

Check for:
- [ ] Sensitive data in logs (passwords, tokens, PII)
- [ ] No request/response logging
- [ ] Logs written to world-readable files
- [ ] Error stack traces exposed to clients

---

## Express.js Best Practices Checklist

- [ ] Use `helmet()` for security headers
- [ ] Validate all input with Joi/Yup/Zod
- [ ] Use parameterized queries for all database calls
- [ ] Hash passwords with bcrypt or argon2
- [ ] Set secure session cookies (httpOnly, secure, sameSite)
- [ ] Implement rate limiting on auth endpoints
- [ ] Use HTTPS only (secure cookies, HSTS)
- [ ] Implement CSRF protection for state-changing operations
- [ ] Sanitize error messages (don't expose stack traces)
- [ ] Log security events (failed logins, admin actions)
- [ ] Regularly update dependencies (`npm audit`)
- [ ] Use environment variables for secrets
- [ ] Implement request size limits
- [ ] Use Content-Security-Policy headers
- [ ] Implement file upload validation (MIME type, size, scan with antivirus)
- [ ] Use API versioning
- [ ] Implement authentication (JWT, sessions, OAuth)
- [ ] Implement authorization (RBAC, ABAC)
