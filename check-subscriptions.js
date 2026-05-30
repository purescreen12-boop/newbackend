const mysql = require('mysql');

const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'gospelscreen'
});

db.connect((err) => {
    if (err) {
        console.error('❌ Database connection failed:', err.message);
        return;
    }
    console.log('✅ Database connected\n');

    // Query all subscriptions with user and plan info
    const sql = `
        SELECT 
            s.id,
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
        INNER JOIN login l ON s.user_id = l.id
        LEFT JOIN plans p ON s.plan_id = p.id
        ORDER BY s.created_at DESC
        LIMIT 20
    `;

    db.query(sql, (err, subscriptions) => {
        if (err) {
            console.error('❌ Query error:', err.message);
            db.end();
            return;
        }

        if (subscriptions.length === 0) {
            console.log('⚠️  No subscriptions found in database');
            db.end();
            return;
        }

        console.log(`📊 Found ${subscriptions.length} subscription(s):\n`);

        subscriptions.forEach((sub, index) => {
            console.log(`${index + 1}. ${sub.name} (${sub.email})`);
            console.log(`   Subscription ID: ${sub.id}`);
            console.log(`   Plan: ${sub.plan_name}`);
            console.log(`   Status: ${sub.status}`);
            console.log(`   Reference: ${sub.transaction_reference}`);
            console.log(`   Active from: ${new Date(sub.subscription_start).toLocaleDateString()}`);
            console.log(`   Active until: ${new Date(sub.subscription_end).toLocaleDateString()}`);
            console.log(`   Created: ${new Date(sub.created_at).toLocaleString()}`);
            console.log('');
        });

        db.end();
    });
});
