const http = require('http');

console.log('\n' + '='.repeat(70));
console.log('🔍 DIAGNOSTIC TEST - Checking System Status');
console.log('='.repeat(70));

// Test 1: Check if backend is responding
console.log('\n📡 TEST 1: Checking if backend is running...');

const options = {
    hostname: 'localhost',
    port: 8081,
    path: '/api/health',
    method: 'GET'
};

const req = http.request(options, (res) => {
    console.log(`✅ Backend is responding (Status: ${res.statusCode})`);

    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
        console.log('Response:', data);
        listAllSubscriptions();
    });
});

req.on('error', (err) => {
    console.error('❌ Backend is NOT responding!');
    console.error('Error:', err.message);
    console.error('\n⚠️ SOLUTION: Make sure backend is running with: cd backend && node server.js');
    process.exit(1);
});

req.end();

// Test 2: List all subscriptions
function listAllSubscriptions() {
    console.log('\n📊 TEST 2: Checking database for subscriptions...');

    const mysql = require('mysql');
    const db = mysql.createPool({
        connectionLimit: 10,
        host: 'localhost',
        user: 'root',
        password: '',
        database: 'gospelscreen'
    });

    const sql = `
        SELECT 
            s.id,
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
        ORDER BY s.created_at DESC
        LIMIT 5
    `;

    db.query(sql, (err, results) => {
        if (err) {
            console.error('❌ Database error:', err.message);
            process.exit(1);
        }

        if (results.length === 0) {
            console.log('⚠️  No subscriptions found in database');
            console.log('\nPossible reasons:');
            console.log('1. Webhook is not being called by Paystack');
            console.log('2. Webhook URL is not configured correctly in Paystack');
            console.log('3. Payment has not been completed yet');
        } else {
            console.log(`✅ Found ${results.length} subscription(s):`);
            results.forEach((sub, idx) => {
                console.log(`\n   ${idx + 1}. ${sub.name} (${sub.email})`);
                console.log(`      Plan: ${sub.plan_name}`);
                console.log(`      Status: ${sub.status}`);
                console.log(`      Created: ${new Date(sub.created_at).toLocaleString()}`);
            });
        }

        // Test 3: Check webhook endpoint
        testWebhookEndpoint();
    });
}

// Test 3: Test webhook endpoint
function testWebhookEndpoint() {
    console.log('\n🌐 TEST 3: Testing webhook endpoint directly...');

    const webhookPayload = {
        event: 'charge.success',
        data: {
            reference: `test-diagnostic-${Date.now()}`,
            customer: {
                email: 'diagnostic@test.com'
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
        console.log(`✅ Webhook endpoint is accessible (Status: ${res.statusCode})`);

        if (res.statusCode !== 200) {
            console.log('⚠️  Webhook returned non-200 status');
        }

        res.on('data', () => {});
        res.on('end', () => {
            console.log('\n' + '='.repeat(70));
            printNextSteps();
            process.exit(0);
        });
    });

    req.on('error', (err) => {
        console.error('❌ Webhook endpoint is NOT accessible!');
        console.error('Error:', err.message);
        process.exit(1);
    });

    req.write(postData);
    req.end();
}

function printNextSteps() {
    console.log('\n✅ SYSTEM STATUS CHECKLIST:\n');
    console.log('If webhook is not working, check:');
    console.log('');
    console.log('1. ✅ Backend running on port 8081');
    console.log('   Command: cd backend && node server.js');
    console.log('');
    console.log('2. ✅ Paystack webhook URL configured');
    console.log('   Dashboard → Settings → Webhooks');
    console.log('   URL: http://localhost:8081/api/webhook/paystack');
    console.log('');
    console.log('3. ✅ charge.success event enabled in Paystack');
    console.log('   Settings → Webhooks → Test webhook');
    console.log('');
    console.log('4. ❓ Payment completed successfully');
    console.log('   Check Paystack dashboard for successful payment');
    console.log('');
    console.log('5. ⏱️  Wait for webhook to process (< 5 seconds)');
    console.log('');
    console.log('='.repeat(70));
}
