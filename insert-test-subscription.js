const mysql = require('mysql');

const db = mysql.createPool({
    connectionLimit: 10,
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'gospelscreen'
});

const sql = `
    INSERT INTO subscriptions
    (user_id, plan_id, subscription_start, subscription_end, status, transaction_reference, created_at)
    VALUES
    (1, 1, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 'active', 'test123', NOW())
`;

db.query(sql, (err, result) => {
    if (err) {
        console.error('❌ Error inserting subscription:', err.message);
        process.exit(1);
    }

    console.log('✅ Test subscription inserted successfully!');
    console.log('📌 Subscription ID:', result.insertId);
    console.log('👤 User ID: 1');
    console.log('📦 Plan ID: 1');
    console.log('📌 Reference: test123');
    console.log('📅 Valid for 30 days from now');
    
    db.end();
    process.exit(0);
});
