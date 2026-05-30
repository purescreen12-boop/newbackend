const mysql = require('mysql');

const db = mysql.createPool({
    connectionLimit: 10,
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'gospelscreen'
});

const email = 'emmanueljoshua1472@gmail.com';

console.log('\n' + '='.repeat(70));
console.log('🔍 DEBUGGING ISSUE FOR:', email);
console.log('='.repeat(70));

// Step 1: Check if user exists in login table
console.log('\n🔍 STEP 1: Checking if user exists in login table...');

const checkUserSql = 'SELECT id, email, name FROM login WHERE email = ?';

db.query(checkUserSql, [email], (err, users) => {
    if (err) {
        console.error('❌ Database error:', err.message);
        process.exit(1);
    }

    if (users.length === 0) {
        console.log(`❌ User NOT found in database for email: ${email}`);
        console.log('\n⚠️  PROBLEM: User does not exist!');
        console.log('\nSOLUTION:');
        console.log('1. Register the user first at /auth');
        console.log('2. Make sure to use this EXACT email during registration');
        console.log('3. Then try payment again');
        db.end();
        process.exit(0);
    }

    const userId = users[0].id;
    console.log(`✅ User found! ID: ${userId}, Name: ${users[0].name}`);

    // Step 2: Check if subscription exists for this user
    console.log('\n🔍 STEP 2: Checking if subscription exists for this user...');

    const checkSubSql = `
        SELECT s.id, s.user_id, s.plan_id, s.subscription_start, s.subscription_end, s.status, s.transaction_reference, p.plan_name
        FROM subscriptions s
        JOIN plans p ON s.plan_id = p.id
        WHERE s.user_id = ?
    `;

    db.query(checkSubSql, [userId], (err, subs) => {
        if (err) {
            console.error('❌ Database error:', err.message);
            process.exit(1);
        }

        if (subs.length === 0) {
            console.log('❌ NO subscription found for this user!');
            console.log('\n⚠️  PROBLEM: Webhook did not create subscription');
            console.log('\nREASONS:');
            console.log('1. Paystack webhook was not called');
            console.log('2. Webhook URL not configured in Paystack');
            console.log('3. Payment failed at Paystack');
            console.log('4. Paystack is sending different email');
            printNextSteps();
        } else {
            console.log(`✅ Found ${subs.length} subscription(s):`);
            subs.forEach(sub => {
                console.log(`\n   Subscription ID: ${sub.id}`);
                console.log(`   Plan: ${sub.plan_name}`);
                console.log(`   Status: ${sub.status}`);
                console.log(`   Reference: ${sub.transaction_reference}`);
                console.log(`   Start: ${new Date(sub.subscription_start).toLocaleString()}`);
                console.log(`   End: ${new Date(sub.subscription_end).toLocaleString()}`);
            });
            console.log('\n✅ Subscription EXISTS! It should appear on dashboard.');
            console.log('   Try refreshing the page: http://localhost:3001/member-dashboard');
        }

        // Step 3: Check all recent subscriptions to see if webhook was called at all
        console.log('\n🔍 STEP 3: Checking all recent subscriptions (last 10)...');

        const allSubsSql = `
            SELECT s.id, l.email, l.name, p.plan_name, s.created_at
            FROM subscriptions s
            JOIN login l ON s.user_id = l.id
            JOIN plans p ON s.plan_id = p.id
            ORDER BY s.created_at DESC
            LIMIT 10
        `;

        db.query(allSubsSql, (err, allSubs) => {
            if (err) {
                console.error('❌ Database error:', err.message);
                process.exit(1);
            }

            if (allSubs.length === 0) {
                console.log('⚠️  No subscriptions at all in database');
            } else {
                console.log(`Found ${allSubs.length} recent subscriptions:`);
                allSubs.forEach(sub => {
                    const isTarget = sub.email === email ? ' ← THIS IS YOUR EMAIL' : '';
                    console.log(`  • ${sub.name} (${sub.email}) - ${sub.plan_name} - ${new Date(sub.created_at).toLocaleString()}${isTarget}`);
                });
            }

            printFinalStatus(subs.length > 0, email);
        });
    });
});

function printNextSteps() {
    console.log('\n' + '='.repeat(70));
    console.log('📋 TROUBLESHOOTING STEPS:\n');
    console.log('1. VERIFY PAYSTACK WEBHOOK URL:');
    console.log('   Go to: https://dashboard.paystack.co');
    console.log('   Settings → Webhooks');
    console.log('   Make sure URL is: http://localhost:8081/api/webhook/paystack');
    console.log('');
    console.log('2. TEST WEBHOOK DIRECTLY:');
    console.log('   In Paystack: Click "Test Webhook"');
    console.log('   Should see 200 OK response');
    console.log('');
    console.log('3. CHECK BACKEND LOGS:');
    console.log('   Look at terminal where backend is running');
    console.log('   Should see "PAYSTACK WEBHOOK RECEIVED" message');
    console.log('');
    console.log('4. TRY PAYMENT AGAIN:');
    console.log('   Go to: http://localhost:3001/membership');
    console.log('   Click Subscribe and complete payment');
    console.log('   Watch backend terminal for webhook logs');
    console.log('');
    console.log('='.repeat(70));
}

function printFinalStatus(hasSubscription, searchEmail) {
    console.log('\n' + '='.repeat(70));
    if (hasSubscription) {
        console.log('✅ CONCLUSION: Subscription FOUND and ACTIVE');
        console.log('   ACTION: Refresh browser to see it on dashboard');
    } else {
        console.log('❌ CONCLUSION: Webhook has not created subscription yet');
        console.log('   ACTION: Check Paystack webhook configuration');
        console.log('   ACTION: Make sure payment was completed successfully');
    }
    console.log('='.repeat(70) + '\n');
    db.end();
    process.exit(0);
}
