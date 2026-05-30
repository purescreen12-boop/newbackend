/**
 * Test Payment Flow - Simulates Paystack Webhook
 * This script tests if payment data is correctly saved to MySQL database
 * 
 * Usage: node test-payment-flow.js
 */

const http = require('http');

// Simulate Paystack webhook data
const webhookPayload = {
  event: 'charge.success',
  data: {
    id: 123456789,
    reference: 'TEST_REF_' + Date.now(),
    authorization: { authorization_code: 'AUTH_123456' },
    customer: {
      id: 999,
      email: 'emmanueljoshua1472@gmail.com', // Real user from database
      customer_code: 'CUS_123456',
      first_name: 'Emmanuel',
      last_name: 'Joshua',
      phone: '+2348012345678',
      metadata: null
    },
    amount: 150000, // Amount in kobo
    paid_at: new Date().toISOString(),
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

console.log('🧪 PAYMENT FLOW TEST');
console.log('='.repeat(50));
console.log('📌 Test Payload:');
console.log(JSON.stringify(webhookPayload, null, 2));
console.log('='.repeat(50));

// Send webhook to backend
const options = {
  hostname: 'localhost',
  port: 8081,
  path: '/api/webhook/paystack',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': JSON.stringify(webhookPayload).length
  }
};

const req = http.request(options, (res) => {
  let data = '';

  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    console.log('\n✅ Backend Response:');
    console.log('Status:', res.statusCode);
    console.log('Data:', data);
    
    if (res.statusCode === 200 || res.statusCode === 201) {
      console.log('\n✓ Webhook processed successfully!');
      console.log('→ Check MySQL database for new subscription entry');
      console.log('\n📋 Expected Database Entry:');
      console.log('   user_id: (from email lookup)');
      console.log('   plan_id: 1 (Monthly)');
      console.log('   subscription_start: Now');
      console.log('   subscription_end: 30 days from now');
      console.log('   status: active');
      console.log('   transaction_reference:', webhookPayload.data.reference);
    } else {
      console.log('\n❌ Error processing webhook');
    }
  });
});

req.on('error', (error) => {
  console.error('❌ Request failed:', error.message);
  console.log('\nMake sure:');
  console.log('1. Backend server is running on port 8081');
  console.log('2. MySQL database is connected');
  console.log('3. Test email "testuser@example.com" exists in login table');
});

req.write(JSON.stringify(webhookPayload));
req.end();

console.log('\n⏳ Sending webhook to http://localhost:8081/api/webhook/paystack...\n');
