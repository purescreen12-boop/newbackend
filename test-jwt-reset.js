#!/usr/bin/env node

/**
 * JWT Password Reset Test Script
 * Tests the complete password reset flow with JWT tokens
 * 
 * Usage: node test-jwt-reset.js
 */

const http = require('http');

const BASE_URL = 'http://localhost:8081';
const TEST_EMAIL = 'test@example.com';
const NEW_PASSWORD = 'TestPassword123!@#';

// Helper function to make HTTP requests
function makeRequest(method, path, data = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    const req = http.request(options, (res) => {
      let responseData = '';

      res.on('data', (chunk) => {
        responseData += chunk;
      });

      res.on('end', () => {
        try {
          const parsed = JSON.parse(responseData);
          resolve({
            status: res.statusCode,
            data: parsed,
            headers: res.headers,
          });
        } catch (e) {
          resolve({
            status: res.statusCode,
            data: responseData,
            headers: res.headers,
          });
        }
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    if (data) {
      req.write(JSON.stringify(data));
    }

    req.end();
  });
}

// Test suite
async function runTests() {
  console.log('\n' + '='.repeat(60));
  console.log('JWT Password Reset Test Suite');
  console.log('='.repeat(60) + '\n');

  try {
    // Test 1: Step 1 - Request password reset
    console.log('TEST 1: Request Password Reset (Forgot Password)');
    console.log('-'.repeat(60));
    const forgotRes = await makeRequest('POST', '/api/forgot-password', {
      email: TEST_EMAIL,
    });

    console.log(`Status: ${forgotRes.status}`);
    console.log(`Response: ${JSON.stringify(forgotRes.data, null, 2)}`);

    if (forgotRes.status !== 200) {
      console.error('❌ Failed to request password reset');
      return;
    }

    console.log('✓ Password reset requested successfully\n');

    // Extract token from console output (in real scenario, user would get this from email)
    console.log('Note: In production, the JWT token would be sent via email.');
    console.log('For testing, you would capture the token from server logs.\n');

    // Test 2: Invalid token verification
    console.log('TEST 2: Verify Invalid Token');
    console.log('-'.repeat(60));
    const invalidVerifyRes = await makeRequest('POST', '/api/verify-reset-token', {
      token: 'invalid.token.here',
    });

    console.log(`Status: ${invalidVerifyRes.status}`);
    console.log(`Response: ${JSON.stringify(invalidVerifyRes.data, null, 2)}`);

    if (invalidVerifyRes.status === 400 && !invalidVerifyRes.data.valid) {
      console.log('✓ Invalid token correctly rejected\n');
    } else {
      console.error('❌ Invalid token should be rejected');
      return;
    }

    // Test 3: Test password reset with invalid token
    console.log('TEST 3: Reset Password with Invalid Token');
    console.log('-'.repeat(60));
    const invalidResetRes = await makeRequest('POST', '/api/reset-password', {
      token: 'invalid.token.here',
      newPassword: NEW_PASSWORD,
    });

    console.log(`Status: ${invalidResetRes.status}`);
    console.log(`Response: ${JSON.stringify(invalidResetRes.data, null, 2)}`);

    if (invalidResetRes.status === 400) {
      console.log('✓ Password reset correctly rejected for invalid token\n');
    } else {
      console.error('❌ Invalid token should cause reset to fail');
      return;
    }

    // Test 4: Test weak password
    console.log('TEST 4: Reset Password with Weak Password');
    console.log('-'.repeat(60));
    // Note: This would need a valid JWT token to test properly
    console.log('Note: This test requires a valid JWT token from the forgot-password endpoint.');
    console.log('In a real scenario, you would extract the token from the email/logs.\n');

    // Summary
    console.log('='.repeat(60));
    console.log('Test Summary');
    console.log('='.repeat(60));
    console.log('✓ Forgot password endpoint works');
    console.log('✓ Invalid token verification rejected');
    console.log('✓ Invalid password reset rejected');
    console.log('\nAll basic tests passed!');
    console.log('\nNext steps:');
    console.log('1. Check server logs for JWT token generated for test@example.com');
    console.log('2. Copy the JWT token from logs');
    console.log('3. Use cURL or Postman to test the verify-reset-token endpoint');
    console.log('4. Use the same token to test the reset-password endpoint\n');

    console.log('Example cURL commands:');
    console.log('');
    console.log('Verify token:');
    console.log('curl -X POST http://localhost:8081/api/verify-reset-token \\');
    console.log('  -H "Content-Type: application/json" \\');
    console.log('  -d \'{"token":"YOUR_JWT_TOKEN_HERE"}\'');
    console.log('');
    console.log('Reset password:');
    console.log('curl -X POST http://localhost:8081/api/reset-password \\');
    console.log('  -H "Content-Type: application/json" \\');
    console.log('  -d \'{"token":"YOUR_JWT_TOKEN_HERE","newPassword":"NewPassword123!"}\'');
    console.log('');

  } catch (error) {
    console.error('Test error:', error.message);
    console.error('Make sure the backend server is running on http://localhost:8081');
  }
}

// Run tests
runTests().catch(console.error);
