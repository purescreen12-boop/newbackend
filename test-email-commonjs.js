const nodemailer = require('nodemailer');
require('dotenv').config();

async function testEmail() {
  console.log('Testing nodemailer configuration...');
  console.log('MY_EMAIL:', process.env.MY_EMAIL);
  console.log('MY_PASSWORD:', process.env.MY_PASSWORD ? 'Set (' + process.env.MY_PASSWORD.length + ' chars)' : 'Not set');

  if (!process.env.MY_EMAIL || !process.env.MY_PASSWORD ||
      process.env.MY_EMAIL === 'your-actual-gmail@gmail.com' ||
      process.env.MY_PASSWORD === 'your-16-char-app-password') {
    console.log('❌ Email credentials not configured properly');
    console.log('Please update your .env file with real Gmail credentials');
    return;
  }

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.MY_EMAIL,
        pass: process.env.MY_PASSWORD,
      },
    });

    const mailOptions = {
      from: process.env.MY_EMAIL,
      to: process.env.MY_EMAIL, // Send to yourself for testing
      subject: 'PureScreen - Email Test',
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px;">
          <h2>✅ Email Test Successful!</h2>
          <p>Your nodemailer configuration is working correctly.</p>
          <p>Time: ${new Date().toISOString()}</p>
        </div>
      `,
    };

    console.log('📧 Sending test email...');
    const info = await transporter.sendMail(mailOptions);
    console.log('✅ Email sent successfully!');
    console.log('Message ID:', info.messageId);
    console.log('Response:', info.response);

  } catch (error) {
    console.error('❌ Email sending failed:', error.message);
    console.error('Full error:', error);
  }
}

testEmail();