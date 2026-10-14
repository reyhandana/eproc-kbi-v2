# Knex.js Query Builder Security Checklist

## Query Construction & SQL Injection

### Basic Query Safety
```javascript
// ❌ VULNERABLE — string interpolation
const userId = req.body.id;
const query = knex.raw(`SELECT * FROM users WHERE id = ${userId}`);
// If userId = "1 OR 1=1", all users returned!

// ❌ VULNERABLE — template literals
const email = req.query.email;
knex('users').where(knex.raw(`email = '${email}'`));

// ✅ SECURE — parameter binding
const userId = req.body.id;
knex('users').where('id', '=', userId);
// OR
knex('users').where('id', userId);
// OR with raw (parameterized)
knex.raw('SELECT * FROM users WHERE id = ?', [userId]);
```

Check for:
- [ ] String concatenation in `.raw()` queries
- [ ] Template literals with user variables
- [ ] No parameter binding with `?` or named parameters
- [ ] String interpolation in WHERE, ORDER BY, GROUP BY
- [ ] Table/column names from user input (must use allowlist)

### Table and Column Whitelisting
```javascript
// ❌ VULNERABLE — column name from user input
const column = req.query.sortBy;
knex('users').orderBy(column);
// User can pass: 'id); DROP TABLE users; --'

// ✅ SECURE — whitelist columns
const allowedColumns = ['id', 'name', 'email', 'createdAt'];
const column = req.query.sortBy;

if (!allowedColumns.includes(column)) {
  throw new Error(`Invalid sort column: ${column}`);
}

knex('users').orderBy(column);

// ✅ SECURE — with direction validation
const allowedColumns = ['id', 'name', 'email'];
const column = req.query.sortBy || 'id';
const direction = req.query.direction;

if (!allowedColumns.includes(column)) {
  throw new Error('Invalid column');
}

if (!['asc', 'desc'].includes(direction?.toLowerCase())) {
  throw new Error('Invalid direction');
}

knex('users').orderBy(column, direction);
```

Check for:
- [ ] Table/column names from request without allowlist
- [ ] Dynamic LIMIT/OFFSET without bounds
- [ ] User input in raw SQL for identifiers
- [ ] No validation of ORDER BY column

---

## Complex Queries & Joins

### Subquery Injection
```javascript
// ❌ VULNERABLE
const subquery = req.body.filter;
knex('orders').where(knex.raw(`total > (${subquery})`));
// User can inject: SELECT password FROM users

// ✅ SECURE
knex('orders').where('total', '>', knex('order_items').sum('price').where(...));

// OR with parameters
const minTotal = req.body.minTotal;
if (typeof minTotal !== 'number' || minTotal < 0) {
  throw new Error('Invalid minTotal');
}
knex('orders').where('total', '>', minTotal);
```

### Join Operations
```javascript
// ❌ VULNERABLE
const joinColumn = req.query.join;
knex('users').join('posts', `users.id = ${joinColumn}`);

// ✅ SECURE
const joinMap = {
  'author': { table: 'posts', on: 'users.id = posts.user_id' },
  'comments': { table: 'comments', on: 'posts.id = comments.post_id' }
};

const joinType = req.query.join;
if (!joinMap[joinType]) {
  throw new Error('Invalid join');
}

const { table, on } = joinMap[joinType];
knex('users').join(table, knex.raw(on));
// Better: use explicit join
knex('users').join('posts', 'users.id', '=', 'posts.user_id');
```

---

## Aggregation & Group By

### GROUP BY Injection
```javascript
// ❌ VULNERABLE
const groupBy = req.query.groupBy;
knex('orders').select('user_id').sum('total').groupByRaw(groupBy);
// User: "1; UPDATE users SET admin=true; --"

// ✅ SECURE
const allowedGroupBy = ['user_id', 'status', 'created_date'];
const groupBy = req.query.groupBy;

if (!allowedGroupBy.includes(groupBy)) {
  throw new Error('Invalid groupBy');
}

knex('orders')
  .select('user_id')
  .sum('total as total_amount')
  .groupBy(groupBy);
```

### HAVING Clause
```javascript
// ❌ VULNERABLE
const havingClause = req.body.having;
knex('orders').groupBy('user_id').havingRaw(havingClause);

// ✅ SECURE
knex('orders')
  .groupBy('user_id')
  .sum('total as total_amount')
  .having(knex.raw('SUM(total)'), '>', req.body.minAmount);
```

---

## Insert & Update Operations

### Bulk Operations
```javascript
// ❌ VULNERABLE
const records = req.body.records;  // No validation
knex('users').insert(records);

// ✅ SECURE
const schema = yup.array().of(
  yup.object().shape({
    email: yup.string().email().required(),
    name: yup.string().max(100).required(),
    age: yup.number().min(0).max(150)
  })
);

const records = await schema.validate(req.body.records);
await knex('users').insert(records);
```

### Returning/Fetch Data After Insert
```javascript
// ❌ VULNERABLE — returns password hash
const result = await knex('users')
  .insert({ email, password: hashedPwd })
  .returning('*');

// ✅ SECURE — return only safe fields
const result = await knex('users')
  .insert({ email, password: hashedPwd })
  .returning(['id', 'email']);
```

Check for:
- [ ] `.insert()` with unvalidated request body
- [ ] `.returning('*')` exposing all columns
- [ ] No schema validation before insert/update
- [ ] Password fields in returning clause

---

## Transaction Safety

### Race Conditions in Transactions
```javascript
// ❌ VULNERABLE — lost update
const transaction = await knex.transaction();
try {
  const balance = await transaction('accounts')
    .where('id', accountId)
    .select('balance')
    .first();
  
  // Another transaction could modify balance here!
  
  await transaction('accounts')
    .where('id', accountId)
    .update({ balance: balance.balance - 100 });
  
  await transaction.commit();
} catch (error) {
  await transaction.rollback();
}

// ✅ SECURE — use atomic update
await knex('accounts')
  .where('id', accountId)
  .where('balance', '>=', 100)  // Atomic check
  .update({ balance: knex.raw('balance - 100') });

// Or with transaction + proper isolation
const transaction = await knex.transaction();
try {
  const result = await transaction('accounts')
    .where('id', accountId)
    .increment('balance', -100);
  
  if (result === 0) {
    throw new Error('Insufficient balance');
  }
  
  await transaction.commit();
} catch (error) {
  await transaction.rollback();
  throw error;
}
```

### Long-Running Transactions
```javascript
// ❌ VULNERABLE — locks tables for too long
const trx = await knex.transaction();
try {
  await knex('users').transacting(trx).where('id', userId).update({ status: 'processing' });
  
  await someLongRunningOperation();  // 30 seconds!
  
  await knex('users').transacting(trx).where('id', userId).update({ status: 'done' });
  
  await trx.commit();
} catch (error) {
  await trx.rollback();
}

// ✅ SECURE — keep transactions short
const trx = await knex.transaction();
try {
  // Only database operations in transaction
  await knex('users').transacting(trx)
    .where('id', userId)
    .update({ status: 'processing', processedAt: knex.fn.now() });
  await trx.commit();
  
  // Long-running operation OUTSIDE transaction
  await someLongRunningOperation();
  
  // Update status after operation completes
  await knex('users').where('id', userId).update({ status: 'done' });
} catch (error) {
  await knex('users').where('id', userId).update({ status: 'failed' });
  throw error;
}
```

---

## Query Logging & Monitoring

### Logging Sensitive Data
```javascript
// ❌ VULNERABLE — logs full queries with user data
knex.on('query', (query) => {
  console.log(query.sql);  // "INSERT INTO users (email, password) VALUES ('user@example.com', 'cleartext')"
});

// ✅ SECURE — log without sensitive data
knex.on('query', (query) => {
  // Log only table and operation type
  const sql = query.sql;
  const operation = sql.split(' ')[0].toUpperCase();
  const table = sql.match(/FROM|INTO|UPDATE\s+(\w+)/)?.[1] || 'unknown';
  
  logger.debug(`[${operation}] Table: ${table}`, {
    duration: query.duration,
    client: query.__knexUid
  });
  
  // Never log query.sql in production
});
```

### Query Timeout Protection
```javascript
// ❌ VULNERABLE — no timeout
knex.select('*').from('large_table').where(knex.raw('LIKE "%%"'));

// ✅ SECURE — set timeout
knex.select('*')
  .from('large_table')
  .timeout(5000)  // 5 second timeout
  .catch((error) => {
    if (error.code === 'QUERY_CANCELLED') {
      throw new Error('Query took too long');
    }
    throw error;
  });
```

---

## Connection Pool & Configuration

### Connection String Security
```javascript
// ❌ VULNERABLE
const knex = require('knex')({
  client: 'pg',
  connection: 'postgres://user:password@localhost/db'  // Password in code!
});

// ✅ SECURE
const knex = require('knex')({
  client: 'pg',
  connection: {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 5432,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: process.env.NODE_ENV === 'production'  // Require SSL in production
  },
  pool: {
    min: 2,
    max: 10,
    validateConnection: (connection) => {
      return connection.query('SELECT 1');  // Validate connection health
    }
  }
});
```

### Connection Pooling DoS
```javascript
// ❌ VULNERABLE — unbounded connections
const knex = require('knex')({
  client: 'pg',
  connection: { /* ... */ },
  pool: { max: 100 }  // Too many! DoS vector
});

// ✅ SECURE
const knex = require('knex')({
  client: 'pg',
  connection: { /* ... */ },
  pool: {
    min: 2,
    max: 20,  // Conservative
    acquireTimeoutMillis: 30000,
    idleTimeoutMillis: 30000,
    reapIntervalMillis: 1000
  }
});
```

Check for:
- [ ] Connection strings with hardcoded passwords
- [ ] No SSL/TLS for remote connections
- [ ] Unbounded connection pool
- [ ] No query timeout protection
- [ ] No connection health validation

---

## Knex Best Practices Checklist

- [ ] All parameterized queries (no raw concatenation)
- [ ] Table/column names validated with allowlist
- [ ] LIMIT/OFFSET have max bounds
- [ ] INSERT/UPDATE validated with schema
- [ ] `.returning()` doesn't expose sensitive columns
- [ ] Transactions kept short and focused
- [ ] No race conditions in multi-step updates
- [ ] Query timeouts configured
- [ ] Connection pool size conservative
- [ ] SSL required for remote databases
- [ ] Sensitive data not logged
- [ ] Error messages don't reveal schema
- [ ] JOIN conditions explicit, not dynamic
- [ ] GROUP BY/HAVING use parameterization
- [ ] Subqueries built with Knex methods, not raw SQL
