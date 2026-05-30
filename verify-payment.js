const mysql = require('mysql');

const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'gospelscreen'
});

db.connect((err) => {
  if (err) {
    console.log('❌ Database Connection Error:', err.message);
    return;
  }

  console.log('✓ Connected to MySQL');
  console.log('\n📊 CHECKING SUBSCRIPTION DATA...\n');

  // Query for Emmanuel's subscriptions
  const sql = `
    SELECT 
      s.id as subscription_id,
      s.user_id,
      l.email,
      l.name,
      p.plan_name,
      s.subscription_start,
      s.subscription_end,
      s.status,
      s.transaction_reference,
      s.created_at
    FROM subscriptions s
    JOIN login l ON s.user_id = l.id
    JOIN plans p ON s.plan_id = p.id
    WHERE l.email = 'emmanueljoshua1472@gmail.com'
    ORDER BY s.created_at DESC
    LIMIT 5
  `;

  db.query(sql, (err, results) => {
    if (err) {
      console.log('❌ Query Error:', err);
      db.end();
      return;
    }

    if (results.length === 0) {
      console.log('⚠️  No subscriptions found for this user');
    } else {
      console.log(`✅ Found ${results.length} subscription(s):\n`);
      results.forEach((sub, idx) => {
        console.log(`📋 Subscription ${idx + 1}:`);
        console.log(`   ID: ${sub.subscription_id}`);
        console.log(`   User: ${sub.name} (${sub.email})`);
        console.log(`   Plan: ${sub.plan_name}`);
        console.log(`   Start: ${new Date(sub.subscription_start).toLocaleDateString()}`);
        console.log(`   End: ${new Date(sub.subscription_end).toLocaleDateString()}`);
        console.log(`   Status: ${sub.status}`);
        console.log(`   Payment Reference: ${sub.transaction_reference}`);
        console.log(`   Created: ${new Date(sub.created_at).toLocaleString()}`);
        console.log('');
      });
    }

    // Also show all subscriptions count
    db.query('SELECT COUNT(*) as total FROM subscriptions', (err, countResult) => {
      if (!err) {
        console.log(`\n📈 Total subscriptions in database: ${countResult[0].total}`);
      }
      db.end();
    });
  });
});
