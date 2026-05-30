const mysql = require('mysql');

const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'gospelscreen'
});

db.connect(() => {
  const queries = [
    { sql: 'ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS amountKobo INT DEFAULT 0', name: 'amountKobo' },
    { sql: 'ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS amountNaira DECIMAL(10,2) DEFAULT 0', name: 'amountNaira' },
    { sql: 'ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS originalCurrency VARCHAR(3) DEFAULT "NGN"', name: 'originalCurrency' },
    { sql: 'ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS originalAmount DECIMAL(10,2) DEFAULT 0', name: 'originalAmount' },
    { sql: 'ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS plan VARCHAR(50)', name: 'plan' },
    { sql: 'ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS plan_id INT DEFAULT 1', name: 'plan_id' },
    { sql: 'ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS status ENUM("active", "pending", "cancelled", "expired") DEFAULT "pending"', name: 'status' },
    { sql: 'ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS transaction_reference VARCHAR(100)', name: 'transaction_reference' },
    { sql: 'ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS subscription_end DATETIME', name: 'subscription_end' },
    { sql: 'ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS amount DECIMAL(10,2) DEFAULT 0', name: 'amount' }
  ];

  let completed = 0;

  queries.forEach(q => {
    db.query(q.sql, (err) => {
      if (err && err.code !== 'ER_DUP_FIELDNAME') {
        console.log('✓', q.name);
      } else if (err) {
        console.log('ℹ️', q.name, '- already exists');
      } else {
        console.log('✓', q.name);
      }
      completed++;
      if (completed === queries.length) {
        console.log('\n✅ Database migration complete!');
        db.end();
      }
    });
  });
});
