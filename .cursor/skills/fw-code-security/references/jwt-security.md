# JWT (JSON Web Token) Security Checklist

> **Stack Context**: HS256 with claims: `sub = fw_users.user_id`, `sid = fw_sessions.session_id`; JTI revocation via `fw_jwt_revoked_jti` table

## Token Generation & Signing

### Algorithm & Secret Management
```javascript
// ❌ VULNERABLE — weak secret with HS256
const token = jwt.sign(
  { sub: userId, sid: sessionId },
  'my-secret-key',  // Too short, hardcoded!
  { algorithm: 'HS256', expiresIn: '24h' }
);

// ❌ VULNERABLE — no expiration
const token = jwt.sign(
  { sub: userId },
  process.env.JWT_SECRET,
  { algorithm: 'HS256' }
  // No expiresIn!
);

// ✅ SECURE — strong secret, proper algorithm
// .env
JWT_SECRET=<generated-random-64-char-string>  // Minimum 32 bytes for HS256

// Code
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be 32+ characters');
}

const token = jwt.sign(
  {
    sub: userId,           // User ID
    sid: sessionId,        // Session ID
    iat: Math.floor(Date.now() / 1000),  // Issued at
    jti: crypto.randomUUID()             // JWT ID for revocation
  },
  jwtSecret,
  {
    algorithm: 'HS256',
    expiresIn: '1h',       // Short-lived tokens
    issuer: 'auth-service',
    audience: 'api'
  }
);

return token;
```

Check for:
- [ ] JWT_SECRET hardcoded (use environment variables)
- [ ] JWT_SECRET less than 32 characters
- [ ] No expiresIn (tokens never expire)
- [ ] Using 'none' algorithm
- [ ] Algorithm negotiation (accepts any algorithm)
- [ ] No iat (issued at) claim
- [ ] No jti (JWT ID) for revocation

---

## Token Claims & Payload

### Claims Validation
```javascript
// ❌ VULNERABLE — no claim validation
const decoded = jwt.verify(token, secret);
console.log(decoded.role);  // Could be anything!
// User can forge: { sub: 1, role: 'admin' }

// ❌ VULNERABLE — trusting custom claims
if (decoded.role === 'admin') {
  // User modified token offline and changed role
  res.send(adminData);
}

// ✅ SECURE — validate against database
const decoded = jwt.verify(token, secret, {
  algorithms: ['HS256'],
  issuer: 'auth-service',
  audience: 'api'
});

// Always fetch fresh role from database
const user = await db('fw_users').where('user_id', decoded.sub).first();
if (!user) {
  throw new Error('User not found');
}

if (user.role !== 'admin') {
  return res.status(403).send('Forbidden');
}

res.send(adminData);
```

### Sensitive Data in Tokens
```javascript
// ❌ VULNERABLE — password hash in token
const token = jwt.sign({
  sub: user.id,
  email: user.email,
  passwordHash: user.password_hash,  // ❌ In token!
  apiKey: user.api_key                // ❌ In token!
}, secret);

// Token is Base64 encoded (not encrypted)
// User can decode: echo "eyJ..." | base64 -d

// ✅ SECURE — only store ID references
const token = jwt.sign(
  {
    sub: user.id,           // User ID only
    sid: session.id,        // Session ID only
    jti: crypto.randomUUID(),
    scopes: ['read:profile', 'write:posts']  // Explicit permissions
  },
  secret,
  {
    expiresIn: '1h',
    issuer: 'auth-service'
  }
);

// Fetch additional data from session table
// SELECT * FROM fw_sessions WHERE session_id = ?
```

Check for:
- [ ] Passwords or hashes in token payload
- [ ] API keys or secrets in token
- [ ] PII (SSN, phone, credit card) in token
- [ ] Assuming token data is fresh (should validate against DB)

---

## Token Verification & Validation

### Algorithm Whitelisting
```javascript
// ❌ VULNERABLE
const decoded = jwt.verify(token, secret, {
  algorithms: ['HS256', 'RS256', 'none']  // 'none' allows unverified tokens!
});

// ❌ VULNERABLE — default verification too lenient
const decoded = jwt.verify(token, secret);  // May accept unexpected algorithms

// ✅ SECURE — strict algorithm validation
const decoded = jwt.verify(token, secret, {
  algorithms: ['HS256'],  // Only HS256
  issuer: 'auth-service',
  audience: 'api',
  clockTolerance: 10      // 10 seconds skew tolerance only
});
```

### Token Signature Validation
```javascript
// ❌ VULNERABLE
const decoded = jwt.decode(token);  // NO VERIFICATION
const user = await getUser(decoded.sub);

// User can create fake token: jwt.sign({ sub: 999 }, 'wrong-key')

// ✅ SECURE
try {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  const user = await getUser(decoded.sub);
} catch (error) {
  if (error.name === 'TokenExpiredError') {
    return res.status(401).send({ error: 'Token expired' });
  }
  if (error.name === 'JsonWebTokenError') {
    return res.status(401).send({ error: 'Invalid token' });
  }
  throw error;
}
```

Check for:
- [ ] Using jwt.decode() instead of jwt.verify()
- [ ] Accepting 'none' algorithm
- [ ] No algorithm whitelist
- [ ] No issuer validation
- [ ] No audience validation
- [ ] No error handling for expired/invalid tokens

---

## Token Refresh & Rotation

### Access Token + Refresh Token Pattern
```javascript
// ❌ VULNERABLE — single long-lived token
const token = jwt.sign(
  { sub: userId },
  secret,
  { expiresIn: '7d' }  // Too long! If compromised, 7 days access
);

// ✅ SECURE — short-lived access + refresh
// 1. Generate short-lived access token (1 hour)
const accessToken = jwt.sign(
  { sub: user.id, sid: session.id, jti: crypto.randomUUID() },
  process.env.JWT_SECRET,
  { expiresIn: '1h', issuer: 'auth-service' }
);

// 2. Generate refresh token (7 days, separate secret)
const refreshToken = jwt.sign(
  { sub: user.id, sid: session.id, type: 'refresh' },
  process.env.JWT_REFRESH_SECRET,
  { expiresIn: '7d', issuer: 'auth-service' }
);

// 3. Store refresh token in HTTP-only cookie
res.cookie('refreshToken', refreshToken, {
  httpOnly: true,
  secure: true,  // HTTPS only
  sameSite: 'strict',
  maxAge: 7 * 24 * 60 * 60 * 1000
});

// Send access token in response
res.json({ accessToken });

// 4. Refresh endpoint
app.post('/refresh', (req, res) => {
  const refreshToken = req.cookies.refreshToken;
  if (!refreshToken) {
    return res.status(401).send('No refresh token');
  }
  
  try {
    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    
    // Verify session still exists
    const session = await db('fw_sessions')
      .where('session_id', decoded.sid)
      .first();
    if (!session) {
      return res.status(401).send('Session revoked');
    }
    
    // Issue new access token
    const newAccessToken = jwt.sign(
      { sub: decoded.sub, sid: decoded.sid, jti: crypto.randomUUID() },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    
    res.json({ accessToken: newAccessToken });
  } catch (error) {
    res.status(401).send('Invalid refresh token');
  }
});
```

Check for:
- [ ] No refresh token mechanism (single long-lived token)
- [ ] Refresh tokens stored in localStorage (should be HTTP-only cookie)
- [ ] No refresh token rotation on use
- [ ] No ability to revoke all tokens

---

## Token Revocation (JTI Blacklist)

### JTI-Based Revocation
```javascript
// Table schema
CREATE TABLE fw_jwt_revoked_jti (
  jti VARCHAR(255) PRIMARY KEY,
  user_id INT NOT NULL REFERENCES fw_users(user_id),
  revoked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  reason VARCHAR(255)
);

CREATE INDEX idx_revoked_user ON fw_jwt_revoked_jti(user_id, revoked_at);

// Middleware to check JTI blacklist
async function verifyTokenNotRevoked(req, res, next) {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
      return res.status(401).send('No token');
    }
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Check if JTI is revoked
    const revoked = await db('fw_jwt_revoked_jti')
      .where('jti', decoded.jti)
      .first();
    
    if (revoked) {
      return res.status(401).send('Token revoked');
    }
    
    req.user = decoded;
    next();
  } catch (error) {
    res.status(401).send('Invalid token');
  }
}

// Logout: revoke token
app.post('/logout', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      ignoreExpiration: true  // Revoke even if expired
    });
    
    // Add JTI to blacklist
    await db('fw_jwt_revoked_jti').insert({
      jti: decoded.jti,
      user_id: decoded.sub,
      reason: 'logout'
    });
    
    // Revoke all session tokens
    await db('fw_jwt_revoked_jti').insert(
      await db('fw_jwt_revoked_jti')
        .where('user_id', decoded.sub)
        .select('jti')
    );
    
    res.send({ message: 'Logged out' });
  } catch (error) {
    res.status(400).send('Logout failed');
  }
});

// Cleanup old revoked JTIs (older than 7 days)
setInterval(async () => {
  await db('fw_jwt_revoked_jti')
    .where('revoked_at', '<', db.raw("CURRENT_TIMESTAMP - INTERVAL '7 days'"))
    .delete();
}, 24 * 60 * 60 * 1000);  // Daily
```

Check for:
- [ ] No JTI (JWT ID) claim
- [ ] No revocation mechanism (logout doesn't invalidate token)
- [ ] Revoked JTI table not cleaned up (grows unbounded)
- [ ] No session revocation (user remains "logged in" after password change)

---

## Token Storage & Transmission

### Token in Requests
```javascript
// ❌ VULNERABLE — token in query parameter
GET /api/user?token=eyJhbGc...
// Logs: GET /api/user?token=eyJhbGc... [in access logs!]
// Browsers send Referer header [to third parties!]

// ❌ VULNERABLE — token in localStorage
localStorage.setItem('token', token);  // XSS-accessible
// Any injected script can read: localStorage.getItem('token')

// ✅ SECURE — token in Authorization header
Authorization: Bearer eyJhbGc...
// If HTTPS, not in logs or Referer

// ✅ SECURE — token in HTTP-only cookie
res.cookie('accessToken', token, {
  httpOnly: true,   // Not accessible to JS (XSS-safe)
  secure: true,     // HTTPS only
  sameSite: 'strict',
  maxAge: 3600000   // 1 hour
});

// Browser auto-includes in requests (for same-site)
```

### CSRF & Token Misuse
```javascript
// ❌ VULNERABLE — no CSRF protection
app.post('/action', (req, res) => {
  const decoded = jwt.verify(req.headers.authorization?.split(' ')[1], secret);
  // Attacker could POST from different origin
});

// ✅ SECURE — include CSRF token + SameSite cookie
app.post('/action', (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  const csrfToken = req.headers['x-csrf-token'];
  
  if (!csrfToken || req.session.csrfToken !== csrfToken) {
    return res.status(403).send('CSRF validation failed');
  }
  
  const decoded = jwt.verify(token, secret);
  // Process action
});

// Set SameSite on all cookies
res.cookie('sessionId', id, { sameSite: 'strict' });
```

Check for:
- [ ] Token in query parameters
- [ ] Token in localStorage (should be HTTP-only cookie)
- [ ] No CSRF protection on state-changing operations
- [ ] No SameSite cookie attribute

---

## JWT Best Practices Checklist

- [ ] JWT_SECRET >= 32 characters
- [ ] JWT_SECRET in environment variables, not hardcoded
- [ ] Algorithm whitelist: only HS256 (or specific algorithm)
- [ ] Always verify signature with jwt.verify(), not jwt.decode()
- [ ] expiresIn set to short duration (1 hour for access tokens)
- [ ] jti (JWT ID) claim included for revocation
- [ ] sub (subject) = user ID only, no sensitive data
- [ ] No passwords, API keys, or tokens in payload
- [ ] Issuer validation (iss claim)
- [ ] Audience validation (aud claim)
- [ ] Access token + refresh token pattern
- [ ] Refresh tokens in HTTP-only cookies
- [ ] JTI revocation on logout (fw_jwt_revoked_jti table)
- [ ] All tokens revoked on password change
- [ ] Revocation table cleaned up (old entries deleted)
- [ ] Token in Authorization header, not query/cookie (for API)
- [ ] Or token in HTTP-only cookie (for web apps)
- [ ] CSRF protection on state-changing operations
- [ ] SameSite cookie attribute set
- [ ] HTTPS enforced for all requests
