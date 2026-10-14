# PostgreSQL Security Checklist

## Connection & Authentication

### Connection String & SSL/TLS
```javascript
// ❌ VULNERABLE
const connectionString = 'postgres://user:password@localhost:5432/mydb';
// Password in plaintext!

// ❌ VULNERABLE — no SSL
const client = new Client({
  host: 'db.example.com',
  port: 5432,
  user: 'app_user',
  password: process.env.DB_PASSWORD,
  database: 'production',
  ssl: false  // Unencrypted over network!
});

// ✅ SECURE
const client = new Client({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: process.env.NODE_ENV === 'production' ? {
    rejectUnauthorized: true,  // Validate certificate
    ca: fs.readFileSync(process.env.DB_CA_CERT),
    cert: fs.readFileSync(process.env.DB_CLIENT_CERT),
    key: fs.readFileSync(process.env.DB_CLIENT_KEY)
  } : false
});
```

Check for:
- [ ] Passwords in connection strings
- [ ] SSL/TLS not enforced for remote connections
- [ ] rejectUnauthorized = false (disables cert validation)
- [ ] Secrets stored in environment variables

### User Privileges & Role Management
```sql
-- ❌ VULNERABLE
CREATE ROLE app_user WITH PASSWORD 'password123';
GRANT ALL ON DATABASE mydb TO app_user;  -- Too permissive!

-- ❌ VULNERABLE — reused app password
CREATE ROLE app_user LOGIN PASSWORD 'app_password';
GRANT ALL ON SCHEMA public TO app_user;

-- ✅ SECURE — minimal privileges per role
CREATE ROLE app_user LOGIN PASSWORD 'generated-random-strong-password';

-- Only grant specific permissions
GRANT CONNECT ON DATABASE mydb TO app_user;
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE ON public.users TO app_user;
GRANT SELECT ON public.sessions TO app_user;

-- Never grant SUPERUSER
-- Never grant CREATEDB, CREATEROLE, INHERIT

-- ✅ SECURE — separate roles for different operations
CREATE ROLE app_reader;
GRANT CONNECT ON DATABASE mydb TO app_reader;
GRANT USAGE ON SCHEMA public TO app_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_reader;

CREATE ROLE app_writer;
GRANT CONNECT ON DATABASE mydb TO app_writer;
GRANT USAGE ON SCHEMA public TO app_writer;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.users TO app_writer;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_writer;
```

Check for:
- [ ] SUPERUSER privileges granted to app user
- [ ] GRANT ALL on sensitive tables
- [ ] *(Opsional)* Missing RLS — hanya relevan jika produk multi-tenant isolasi di level DB; FW-Integra default memakai RBAC aplikasi (`fw_*`)
- [ ] Password authentication used (should use certificates in production)

---

## Row-Level Security (RLS) — opsional

RLS berguna untuk isolasi multi-tenant di level database. **Bukan wajib** pada boilerplate FW-Integra (otorisasi lewat `fw_groups` / `fw_actions`). Evaluasi hanya jika produk mendefinisikan tenant isolation di Postgres.

### Multi-Tenant Isolation (jika memakai RLS)
```sql
-- ❌ VULNERABLE — no row-level security (saat desain multi-tenant DB)
CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  customer_id INT,
  amount DECIMAL,
  details TEXT
);

-- Any user can see/modify any customer's orders!
SELECT * FROM orders WHERE customer_id = 5;  -- Works for all users

-- ✅ SECURE — enable RLS (opsional)
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

-- Create policy for individual users
CREATE POLICY orders_isolation ON orders
  USING (customer_id = current_user_id())  -- Custom function
  WITH CHECK (customer_id = current_user_id());

-- Secure function to get current user ID
CREATE OR REPLACE FUNCTION current_user_id() RETURNS INT AS $$
BEGIN
  RETURN (current_setting('app.user_id'))::INT;
END;
$$ LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER;

-- In app:
SELECT set_config('app.user_id', '123', false);  // Set before query
SELECT * FROM orders;  // Only returns customer_id = 123

-- ✅ SECURE — role-based RLS
CREATE POLICY orders_access ON orders
  USING (
    customer_id = current_user_id()
    OR EXISTS (
      SELECT 1 FROM administrators 
      WHERE admin_id = current_user_id()
    )
  );
```

Check for:
- [ ] *(Opsional)* Multi-tenant data without RLS — hanya jika desain produk memakai isolasi tenant di Postgres
- [ ] *(Opsional)* Missing RLS policies on sensitive tables (bila RLS diaktifkan)
- [ ] *(Opsional)* RLS policies not tested/validated (bila RLS diaktifkan)
- [ ] No audit logging of data access

---

## Stored Procedures & Functions

### SQL Injection in Functions
```sql
-- ❌ VULNERABLE
CREATE OR REPLACE FUNCTION search_users(search_term text)
RETURNS TABLE(id INT, email VARCHAR) AS $$
DECLARE
  query TEXT;
BEGIN
  query := 'SELECT id, email FROM users WHERE email LIKE ''%' || search_term || '%''';
  -- search_term = '%'; DROP TABLE users; -- '
  RETURN QUERY EXECUTE query;
END;
$$ LANGUAGE plpgsql;

-- ✅ SECURE — parameterized function
CREATE OR REPLACE FUNCTION search_users(search_term text)
RETURNS TABLE(id INT, email VARCHAR) AS $$
BEGIN
  RETURN QUERY
  SELECT u.id, u.email 
  FROM users u 
  WHERE u.email ILIKE '%' || search_term || '%'
  LIMIT 100;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- ✅ SECURE — with proper escaping
CREATE OR REPLACE FUNCTION get_user_data(user_id INT)
RETURNS TABLE(id INT, name VARCHAR, email VARCHAR) AS $$
BEGIN
  RETURN QUERY
  SELECT u.id, u.name, u.email 
  FROM users u 
  WHERE u.id = user_id;
END;
$$ LANGUAGE plpgsql STABLE;
```

### Function Security
```sql
-- ❌ VULNERABLE
CREATE FUNCTION admin_delete_user(user_id INT) RETURNS void AS $$
BEGIN
  DELETE FROM users WHERE id = user_id;
  DELETE FROM sessions WHERE user_id = user_id;
END;
$$ LANGUAGE plpgsql;

-- No access control!

-- ✅ SECURE
CREATE FUNCTION admin_delete_user(user_id INT) RETURNS void AS $$
BEGIN
  -- Check if current user is admin
  IF NOT is_admin(current_user_id()) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  
  DELETE FROM users WHERE id = user_id;
  DELETE FROM sessions WHERE user_id = user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Only admin role can execute
GRANT EXECUTE ON FUNCTION admin_delete_user(INT) TO admin_role;
REVOKE EXECUTE ON FUNCTION admin_delete_user(INT) FROM public;
```

Check for:
- [ ] EXECUTE privilege on functions granted to public
- [ ] No SECURITY DEFINER (executes with function owner's privileges)
- [ ] SQL injection via dynamic query building
- [ ] Missing permission checks in functions

---

## Passwords & Authentication

### Password Security
```sql
-- ❌ VULNERABLE
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255),
  password VARCHAR(255)  -- Plaintext or weak hash!
);

-- ❌ VULNERABLE — MD5
INSERT INTO users (email, password) 
VALUES ('user@example.com', md5('password123'));

-- ✅ SECURE — bcrypt or argon2 (via application)
-- Never hash passwords in SQL!
-- Hash in application with bcrypt/argon2, store hash

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,  -- Bcrypt/Argon2 hash
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ✅ SECURE — pgcrypto for encryption (not password hashing)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Encrypt sensitive fields
CREATE TABLE user_secrets (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id),
  api_key BYTEA NOT NULL,  -- Encrypted
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert with encryption
INSERT INTO user_secrets (user_id, api_key)
VALUES (1, pgp_sym_encrypt('secret-api-key', 'encryption-key'));

-- Decrypt
SELECT pgp_sym_decrypt(api_key, 'encryption-key') FROM user_secrets WHERE user_id = 1;
```

Check for:
- [ ] Plaintext passwords in database
- [ ] MD5/SHA1 for password hashing
- [ ] Password hashing in SQL (should be in app)
- [ ] No encryption for sensitive fields

---

## Query & Performance Security

### Query Limits & DoS Prevention
```sql
-- ❌ VULNERABLE
SELECT * FROM large_table WHERE description LIKE '%search%';
-- If large_table has 10M rows and search is '%', full table scan!

-- ✅ SECURE — limits and indexes
CREATE INDEX idx_description_search ON large_table USING GIN(description gin_trgm_ops);

SELECT * FROM large_table 
WHERE description ILIKE '%search%' 
LIMIT 100;

-- ✅ SECURE — configure statement timeout
SET statement_timeout = '5s';

SELECT * FROM large_table WHERE description ILIKE '%search%';
```

### N+1 Query Prevention
```sql
-- ❌ VULNERABLE — N+1 queries
-- Query 1: SELECT * FROM orders WHERE customer_id = 123 LIMIT 10;
-- Query 2-11: SELECT * FROM customers WHERE id = ? (10 times)

-- ✅ SECURE — join or fetch related data
SELECT o.id, o.amount, c.name, c.email
FROM orders o
JOIN customers c ON o.customer_id = c.id
WHERE o.customer_id = 123
LIMIT 10;

-- OR use array aggregation
SELECT o.id, o.amount, 
  jsonb_agg(c.*) as customer
FROM orders o
JOIN customers c ON o.customer_id = c.id
WHERE o.customer_id = 123
GROUP BY o.id
LIMIT 10;
```

Check for:
- [ ] No LIMIT on user queries
- [ ] No indexes on frequently searched columns
- [ ] LIKE queries without index support
- [ ] Statement timeout not configured
- [ ] N+1 queries in application

---

## Audit & Logging

### Query Auditing
```sql
-- Enable query logging
ALTER SYSTEM SET log_statement = 'mod';  -- Log DDL + DML
ALTER SYSTEM SET log_duration = 'on';   -- Log query duration
ALTER SYSTEM SET log_lock_waits = 'on'; -- Log lock waits

-- In postgresql.conf:
-- log_connections = on
-- log_disconnections = on
-- log_statement = 'mod'  -- all, mod, ddl, none
-- log_duration = on
-- log_checkpoints = on

-- ✅ SECURE — audit critical operations
CREATE TABLE audit_log (
  id SERIAL PRIMARY KEY,
  operation VARCHAR(50),
  table_name VARCHAR(255),
  user_name VARCHAR(255),
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE OR REPLACE FUNCTION audit_trigger() RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO audit_log (operation, table_name, user_name, old_data, new_data)
  VALUES (
    TG_OP,
    TG_TABLE_NAME,
    current_user,
    row_to_json(OLD),
    row_to_json(NEW)
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_audit AFTER INSERT OR UPDATE OR DELETE ON users
FOR EACH ROW EXECUTE FUNCTION audit_trigger();
```

---

## PostgreSQL Best Practices Checklist

- [ ] SSL/TLS required for all connections
- [ ] App user has minimal required privileges
- [ ] *(Opsional)* Row-level security (RLS) enabled for multi-tenant data — hanya jika produk memakai isolasi tenant di Postgres
- [ ] No SUPERUSER privileges for app user
- [ ] Password hashing done in application (bcrypt/argon2)
- [ ] Encrypted sensitive fields (pgcrypto, client-side)
- [ ] Functions with SECURITY DEFINER have proper access control
- [ ] No EXECUTE permission on functions for public
- [ ] LIMIT clauses on all user-facing queries
- [ ] Indexes on searched/joined columns
- [ ] Statement timeout configured
- [ ] Query logging enabled (log_statement, log_duration)
- [ ] Audit triggers on sensitive tables
- [ ] Connection pool sized appropriately
- [ ] Regular backups tested for recovery
- [ ] Prepared statements used by ORM/query builder
