const mysql = require('mysql');
const http = require('http');

const db = mysql.createPool({
    connectionLimit: 10,
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'gospelscreen'
});

console.log('\n' + '='.repeat(70));
console.log('🧪 TESTING COMPLETE PAYMENT FLOW');
console.log('='.repeat(70));

// Step 1: Create test user
const TEST_EMAIL = 'flowtest@example.com';
const TEST_NAME = 'Flow Test User';

console.log('\n📝 STEP 1: Creating test user...');

const checkUserSql = 'SELECT id FROM login WHERE email = ?';

db.query(checkUserSql, [TEST_EMAIL], (checkErr, existingUser) => {
    if (checkErr) {
        console.error('❌ Error checking user:', checkErr.message);
        process.exit(1);
    }

    let userId;

    const proceedWithWebhookTest = (id) => {
        userId = id;
        console.log(`✅ Using user ID: ${userId}`);

        // Step 2: Simulate webhook call
        console.log('\n🌐 STEP 2: Simulating Paystack webhook call...');

        const webhookPayload = {
            event: 'charge.success',
            data: {
                reference: `test-flow-${Date.now()}`,
                customer: {
                    email: TEST_EMAIL
                },
                amount: 150000,
                metadata: {
                    custom_fields: [
                        {
                            display_name: 'Membership',
                            variable_name: 'membership_type',
                            value: '1 Month'
                        }
                    ]
                }
            }
        };

        const postData = JSON.stringify(webhookPayload);

        const options = {
            hostname: 'localhost',
            port: 8081,
            path: '/api/webhook/paystack',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': postData.length
            }
        };

        const req = http.request(options, (res) => {
            console.log(`✅ Webhook response status: ${res.statusCode}`);

            if (res.statusCode === 200) {
                console.log('✅ Webhook accepted');
                
                // Step 3: Wait a moment and then check if subscription was created
                setTimeout(() => {
                    checkSubscription(TEST_EMAIL);
                }, 1000);
            } else {
                console.error('❌ Webhook returned error:', res.statusCode);
                process.exit(1);
            }
        });

        req.on('error', (e) => {
            console.error('❌ Error sending webhook:', e.message);
            process.exit(1);
        });

        req.write(postData);
        req.end();
    };

    if (existingUser && existingUser.length > 0) {
        console.log(`✅ User already exists with ID: ${existingUser[0].id}`);
        proceedWithWebhookTest(existingUser[0].id);
    } else {
        console.log('⚠️  Creating new test user...');
        const createUserSql = `
            INSERT INTO login (name, email, phone, password, profession)
            VALUES (?, ?, ?, ?, ?)
        `;

        db.query(createUserSql, [
            TEST_NAME,
            TEST_EMAIL,
            '08000000000',
            'Test123456!',
            'Tester'
        ], (createErr, createResult) => {
            if (createErr) {
                console.error('❌ Error creating user:', createErr.message);
                process.exit(1);
            }

            console.log(`✅ User created with ID: ${createResult.insertId}`);
            proceedWithWebhookTest(createResult.insertId);
        });
    }
});

// Check if subscription was created
function checkSubscription(email) {
    console.log('\n🔍 STEP 3: Checking if subscription was created...');

    const checkSubSql = `
        SELECT s.id, s.user_id, s.subscription_start, s.subscription_end, s.status, p.plan_name
        FROM subscriptions s
        JOIN login l ON s.user_id = l.id
        JOIN plans p ON s.plan_id = p.id
        WHERE l.email = ?
        ORDER BY s.created_at DESC
        LIMIT 1
    `;

    db.query(checkSubSql, [email], (err, result) => {
        if (err) {
            console.error('❌ Error checking subscription:', err.message);
            process.exit(1);
        }

        if (!result || result.length === 0) {
            console.error('❌ FAILED: No subscription found after webhook!');
            console.error('   This means the webhook did not create a subscription.');
            process.exit(1);
        }

        const sub = result[0];

        console.log('\n' + '='.repeat(70));
        console.log('✅ SUCCESS! Complete flow works!');
        console.log('='.repeat(70));
        console.log('\n📋 Subscription Details:');
        console.log(`   Subscription ID: ${sub.id}`);
        console.log(`   User ID: ${sub.user_id}`);
        console.log(`   Plan: ${sub.plan_name}`);
        console.log(`   Status: ${sub.status}`);
        console.log(`   Start: ${new Date(sub.subscription_start).toLocaleString()}`);
        console.log(`   End: ${new Date(sub.subscription_end).toLocaleString()}`);

        console.log('\n✅ Now you can:');
        console.log(`   1. Login with: ${email} / Test123456!`);
        console.log(`   2. Go to /member-dashboard`);
        console.log(`   3. Your subscription should display immediately!`);
        console.log('\n' + '='.repeat(70) + '\n');

        db.end();
        process.exit(0);
    });
}
