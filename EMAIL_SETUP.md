# Email Setup Instructions for OTP

## How to Set Up Email Sending for OTP

### 1. Gmail Setup (Recommended for Development)

#### Step 1: Enable 2-Factor Authentication
1. Go to your Google Account settings
2. Security → 2-Step Verification → Turn on

#### Step 2: Generate App Password
1. Go to Google Account settings
2. Security → 2-Step Verification → App passwords
3. Select "Mail" and "Other (custom name)"
4. Enter "GospelScreen TV" as the name
5. Copy the 16-character password

#### Step 3: Update .env file
```env
EMAIL_USER=your-email@gmail.com
EMAIL_PASS=your-16-character-app-password
```

### 2. Outlook/Hotmail Setup

#### Update .env file
```env
EMAIL_USER=your-email@outlook.com
EMAIL_PASS=your-password
```

### 3. Other Email Providers

#### Update .env file with SMTP settings
```env
EMAIL_HOST=smtp.your-provider.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=your-email@provider.com
EMAIL_PASS=your-password
```

#### Update server.js transporter config
```javascript
const emailTransporter = nodemailer.createTransporter({
    host: process.env.EMAIL_HOST,
    port: process.env.EMAIL_PORT,
    secure: process.env.EMAIL_SECURE === 'true',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});
```

### 4. Testing the Email Setup

1. Start your backend server: `npm start`
2. Use the forgot password feature in your app
3. Check your email for the OTP
4. The OTP will also be logged in the console for development

### 5. Production Considerations

 Use dedicated email services like SendGrid or Mailgun

### 6. Troubleshooting

- **"Authentication failed"**: Check your email credentials
- **"Less secure app blocked"**: Use app passwords for Gmail
- **Emails going to spam**: Check SPF/DKIM records for your domain
- **Connection timeout**: Verify SMTP settings for your provider

### 7. Security Notes

- Never commit email credentials to version control
- Use environment variables for all sensitive data
- Consider using OAuth2 for Gmail in production
- Implement rate limiting and CAPTCHA for production use