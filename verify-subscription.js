const mysql = require('mysql');

const db = mysql.createPool({
    connectionLimit: 10,
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'gospelscreen'
});

console.log('🔍 Checking subscriptions table...\n');

const sql = `SELECT id, user_id, plan_id, transaction_reference, subscription_start, subscription_end, status FROM subscriptions ORDER BY created_at DESC`;

db.query(sql, (err, results) => {
    if (err) {
        console.error('❌ Error:', err.message);
        process.exit(1);
    }

    if (results.length === 0) {
        console.log('⚠️  No subscriptions found');
    } else {
        console.log(`✅ Found ${results.length} subscription(s):\n`);
        results.forEach((row, idx) => {
            console.log(`${idx + 1}. ID: ${row.id} | User: ${row.user_id} | Plan: ${row.plan_id} | Ref: ${row.transaction_reference}`);
            console.log(`   Start: ${row.subscription_start} | End: ${row.subscription_end} | Status: ${row.status}\n`);
        });
    }
    
    db.end();
    process.exit(0);
});
