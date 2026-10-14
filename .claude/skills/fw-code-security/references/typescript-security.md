# TypeScript Security Checklist

## Type Safety & Type-Related Vulnerabilities

### Using `any` Type Incorrectly
```typescript
// ❌ VULNERABLE — any bypasses type checking
function processUser(data: any) {
  db.query(`SELECT * FROM users WHERE id = ${data.id}`);
  // No type guarantee, data.id could be SQL injection
}

// ✅ SECURE — proper typing catches issues at compile time
interface UserRequest {
  id: number; // number, not string that could be ' OR '1'='1
}

function processUser(data: UserRequest) {
  const stmt = db.prepare('SELECT * FROM users WHERE id = ?');
  stmt.run(data.id); // Type-safe, and parameterized
}
```

Check for:
- [ ] Widespread use of `any` type (defeats purpose of TypeScript)
- [ ] API endpoints accepting `any` in function signatures
- [ ] `// @ts-ignore` comments (bypasses type checking)
- [ ] Casting to `any` to silence type errors instead of fixing them

### Type Casting Abuse
```typescript
// ❌ VULNERABLE
const user = req.body as User; // Trusts input without validation
if (user.role === 'admin') { /* privileged */ }

// ✅ SECURE — validate first, then cast with confidence
const validatedData = await userSchema.validate(req.body);
const user = validatedData as User;
```

Check for:
- [ ] `as` keyword (type assertion) used to bypass checks
- [ ] Casting user-supplied data without prior validation
- [ ] Using `as unknown as T` (double-cast trick to bypass type checking)

---

## Generics & Type Parameters

### Unsafe Generic Constraints
```typescript
// ❌ VULNERABLE — generic with no constraints
function getValue<T>(key: string): T {
  return localStorage.getItem(key) as T; // User data cast as anything
}
const token: JWTPayload = getValue('token'); // Unsafe

// ✅ SECURE — validate and constrain types
function getValue<T extends Record<string, unknown>>(key: string, schema: z.ZodSchema<T>): T {
  const raw = localStorage.getItem(key);
  return schema.parse(JSON.parse(raw));
}
```

Check for:
- [ ] Generic types used with user data without runtime validation
- [ ] No type constraints on generic parameters
- [ ] Assuming generic type invariants at runtime

---

## Type Guards & Narrowing

### Missing Type Guards
```typescript
// ❌ VULNERABLE
function handleInput(input: string | object) {
  db.query(`SELECT * FROM users WHERE id = ${input.id}`); // input could be string!
}

// ✅ SECURE — type guard
function handleInput(input: string | object) {
  if (typeof input !== 'object' || input === null) {
    throw new Error('Invalid input');
  }
  const id = (input as Record<string, unknown>).id;
  if (typeof id !== 'number') {
    throw new Error('Invalid ID');
  }
  const stmt = db.prepare('SELECT * FROM users WHERE id = ?');
  stmt.run(id);
}

// Or use type predicate
function isUserObject(obj: unknown): obj is { id: number } {
  return typeof obj === 'object' && obj !== null && typeof (obj as any).id === 'number';
}
```

Check for:
- [ ] Assuming type narrowing without checks (`if (input.id)` doesn't narrow type)
- [ ] Missing validation of discriminated unions
- [ ] Direct property access without type guard

---

## Module & Dependency Injection Issues

### Importing from Untrusted Sources
```typescript
// ❌ VULNERABLE
import * as config from '../config.json'; // May contain user-modified data

// ❌ VULNERABLE — dynamic require
const module = require(userInput);

// ✅ SECURE — static imports only
import * as config from '../config.json';
// with proper validation

// For dynamic code loading, use whitelist
const allowedModules = { 'handler-a': './handlers/a', 'handler-b': './handlers/b' };
const modulePath = allowedModules[userInput];
if (!modulePath) throw new Error('Unknown module');
```

Check for:
- [ ] Dynamic `require()` with user input
- [ ] Importing from user-controlled paths
- [ ] `eval()` or `new Function()` with user data (even in TypeScript)

---

## Enum Security

### Enum Abuse
```typescript
// ❌ VULNERABLE
enum UserRole {
  Admin = 'admin',
  User = 'user'
}

function checkRole(role: UserRole) {
  // At runtime, role is just a string!
  if (role === 'admin') { /* ... */ }
}

// User can pass role: 'superadmin' (or any string)
const user: any = req.body;
checkRole(user.role); // type check passes in some cases
```

Check for:
- [ ] TypeScript enums used as authorization checks
- [ ] Assumption that enum values are exhaustive at runtime
- [ ] Missing validation that received value is a valid enum member

---

## Class & OOP Security

### Property Visibility Issues
```typescript
// ❌ VULNERABLE
class User {
  public password: string; // Should be private!
  constructor(password: string) {
    this.password = password;
  }
}

const user = new User('secret');
console.log(user.password); // Exposed!

// ❌ VULNERABLE — private is compile-time only!
class Secret {
  private apiKey: string;
  constructor(key: string) {
    this.apiKey = key;
  }
}

// At runtime, private is ignored:
const secret = new Secret('key');
console.log((secret as any).apiKey); // Still accessible!
```

Check for:
- [ ] Sensitive fields marked `public` when they should be `private`
- [ ] Relying on `private` keyword for runtime security (it's compile-time only)
- [ ] Storing secrets in class properties (should use environment variables)

### Constructor Injection Vulnerabilities
```typescript
// ❌ VULNERABLE
class UserService {
  constructor(private db: Database) {}
  
  getUser(userId: string) {
    // db.query built from userId without validation
  }
}

// ✅ SECURE
interface IUserRepository {
  getUser(id: number): Promise<User>;
}

class UserService {
  constructor(private repo: IUserRepository) {}
  
  async getUser(userId: unknown) {
    const id = await validateUserId(userId); // validate input
    return this.repo.getUser(id);
  }
}
```

Check for:
- [ ] Direct database objects passed to services (tight coupling)
- [ ] Missing validation in service methods
- [ ] No interface/abstract class definitions for dependencies

---

## Conditional Type & Utility Type Pitfalls

### Type Extraction Issues
```typescript
// ❌ VULNERABLE — exposes implementation detail
type UserKeys = keyof User; // 'password', 'id', 'email' — could leak schema

// If exposed in API response type, client knows structure

// ✅ SECURE — controlled API types
interface PublicUserData {
  id: number;
  name: string;
  // password, email NOT included
}

type UserKeys = keyof PublicUserData; // 'id', 'name' only
```

Check for:
- [ ] Exposing internal entity types to API responses
- [ ] Using `Pick<Entity, keyof Entity>` which may include sensitive fields
- [ ] Type definitions that leak database schema details

---

## TypeScript Configuration Security

### Compiler Options
```json
// ❌ VULNERABLE tsconfig.json
{
  "compilerOptions": {
    "noImplicitAny": false,         // Allows any without explicit
    "skipLibCheck": true,            // Doesn't check dependencies
    "allowJs": true,                 // Mixes JS and TS (hard to audit)
    "allowSyntheticDefaultImports": true, // Can hide import issues
    "sourceMap": true                // Maps in production expose source
  }
}

// ✅ SECURE tsconfig.json
{
  "compilerOptions": {
    "strict": true,
    "noImplicitAny": true,
    "noImplicitThis": true,
    "alwaysStrict": true,
    "strictNullChecks": true,
    "strictFunctionTypes": true,
    "strictPropertyInitialization": true,
    "noImplicitReturns": true,
    "skipLibCheck": false,            // Check dependencies
    "allowJs": false,                 // TS only
    "sourceMap": false,               // No maps in production
    "noUnusedLocals": true,
    "noUnusedParameters": true
  }
}
```

Check for:
- [ ] `noImplicitAny: false` (allows implicit any)
- [ ] `strict: false` (disables all strict checks)
- [ ] `sourceMap: true` in production builds
- [ ] `allowJs: true` (if code should be TS-only)

---

## Async/Promise Security

### Type Errors in Async Handlers
```typescript
// ❌ VULNERABLE
app.post('/user', async (req, res) => {
  const user = User.create(req.body); // Not awaited, but look like sync!
  res.send(user); // May not have saved
});

// ❌ VULNERABLE — unhandled rejection
app.get('/data', (req, res) => {
  asyncFunction().then(res.send); // Error not caught, crashes server
});

// ✅ SECURE
app.post('/user', async (req, res, next) => {
  try {
    const user = await User.create(req.body);
    res.send(user);
  } catch (error) {
    next(error); // Pass to error middleware
  }
});

app.get('/data', async (req, res, next) => {
  try {
    const data = await asyncFunction();
    res.send(data);
  } catch (error) {
    next(error);
  }
});
```

Check for:
- [ ] Missing `await` on promises
- [ ] Unhandled promise rejections
- [ ] Missing try-catch in async handlers
- [ ] Error middlewares not handling async errors

---

## Declaration Merging & Augmentation

### Unsafe Module Augmentation
```typescript
// ❌ VULNERABLE
declare module 'express' {
  interface Request {
    user?: User; // Optional, might not exist
  }
}

app.get('/', (req, res) => {
  res.send(req.user.id); // TypeScript allows, but user might be undefined!
});

// ✅ SECURE
declare module 'express' {
  interface Request {
    user: User; // Required, not optional
  }
}

// With middleware that ensures user exists
app.use((req, res, next) => {
  if (!req.user) return res.status(401).send();
  next();
});

app.get('/', (req, res) => {
  res.send(req.user.id); // Now guaranteed to exist
});
```

Check for:
- [ ] Request.user declared as optional when it should be required
- [ ] Missing middleware that sets declared properties
- [ ] Type declarations not matching actual runtime guarantees

---

## TypeScript Best Practices Checklist

- [ ] Enable `strict: true` in tsconfig.json
- [ ] No `any` types (use unknown with type guards)
- [ ] No `// @ts-ignore` comments
- [ ] All promises are awaited
- [ ] All async functions are awaited
- [ ] Error handling in try-catch for async operations
- [ ] Input validation before type casting
- [ ] Private/sensitive fields marked as `private readonly`
- [ ] No secrets in compiled JavaScript
- [ ] sourceMap disabled in production builds
- [ ] Dependency types (@types) regularly updated
- [ ] No dynamic require() with user input
- [ ] Interfaces/classes for all API request/response types
- [ ] Constructor injection of dependencies
- [ ] Type-safe environment variable access (e.g., with zod)
- [ ] No reliance on private keyword for security (compile-time only)
- [ ] Regular tsc strict mode checks in CI/CD
