require('dotenv').config({ path: '.env' });
console.log("S3_BUCKET_NAME:", process.env.S3_BUCKET_NAME);
const express = require('express');
const mysql = require('mysql');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const nodemailer = require('nodemailer');
const axios = require('axios');
const AWS = require('aws-sdk');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const s3 = new AWS.S3({
    region: process.env.AWS_REGION || 'af-south-1'
});

const JWT_SECRET = process.env.JWT_SECRET || 'BwxqVSWr2yblxKMQ6OcJlA75QvjDktVBG4NxbWK4'; // Ensure this is set in your .env file

const app = express();
app.use(cors());
app.use(express.json({ limit: '15gb' }));

// S3 upload router - enabled for upload functionality
const s3UploadRouter = require('./s3UploadRouter');
console.log('S3 Upload Router loaded:', typeof s3UploadRouter);

// Define /api/profiles route BEFORE mounting S3 router
app.get('/api/profiles', (req, res) => {
    const sql = "SELECT name, email, avatar FROM login ORDER BY id DESC LIMIT 20";
    db.query(sql, (err, data) => {
        if (err) {
            return res.json({ error: 'Error fetching profiles' });
        }
        return res.json(data);
    });
});

app.use('/api', s3UploadRouter);
console.log('S3 Upload Router mounted at /api');



// Serve uploaded files statically
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Serve film files statically
app.use('/Film', express.static(path.join(__dirname, '../Film')));

// Global error handlers to log unexpected errors
process.on('unhandledRejection', (reason) => {
    console.error('Unhandled Rejection:', reason);
});
process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
});

// Configure multer for file storage (Now using S3)
// Local storage configuration
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// Configure multer for movie file storage (Now using S3)
// Local movie storage configuration
const movieStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        const dest = path.join(__dirname, '../Film');
        if (!fs.existsSync(dest)) {
            fs.mkdirSync(dest, { recursive: true });
        }
        cb(null, dest);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + '-' + file.originalname);
    }
});
const uploadMovie = multer({
    storage: movieStorage,
    limits: { fileSize: 15 * 1024 * 1024 * 1024 } // 15GB limit
});

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({
        status: 'OK',
        timestamp: new Date().toISOString()
    });
});

// Health check endpoint with parameter
app.get('/api/health/:test', (req, res) => {
    const { test } = req.params;
    res.json({
        status: 'OK with param',
        test: test
    });
});

// Proxy geo endpoint to avoid CORS issues from frontend
app.get('/api/geo', async (req, res) => {
    const getClientIp = () => {
        const forwarded = req.headers['x-forwarded-for'];
        if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
            return forwarded.split(',')[0].trim();
        }
        if (req.socket && req.socket.remoteAddress) {
            return req.socket.remoteAddress;
        }
        return null;
    };

    const clientIp = getClientIp();
    const fallbackResponse = { country: 'United States', country_code: 'US', currency: 'USD' };

    try {
        let body;

        if (clientIp && clientIp !== '127.0.0.1' && clientIp !== '::1' && clientIp !== '::ffff:127.0.0.1') {
            // Use server side IP-based lookup (no browser CORS required)
            const apiUrl = `https://ipapi.co/${clientIp}/json/`;
            const geoRes = await axios.get(apiUrl);
            if (geoRes.status !== 200 || !geoRes.data) {
                throw new Error('Geo lookup failed for IP: ' + clientIp);
            }
            body = geoRes.data;
        } else {
            // Local development / loopback: fallback to public lookup
            const geoRes = await axios.get('https://ipwho.is/');
            if (geoRes.status !== 200 || !geoRes.data) {
                throw new Error('Geo lookup failed for public IP');
            }
            body = geoRes.data;
        }

        const countryCode = (body.country_code || body.country || 'US').toString().toUpperCase();
        const country = body.country || (countryCode === 'NG' ? 'Nigeria' : 'United States');
        const currency = countryCode === 'NG' ? 'NGN' : 'USD';

        res.json({
            ip: clientIp || body.ip || null,
            country,
            country_code: countryCode,
            currency
        });
    } catch (error) {
        console.error('Geo proxy error:', error.message || error, 'clientIp:', clientIp);
        res.json({ ...fallbackResponse, ip: clientIp || null });
    }
});

// Test user-movie-views endpoint with query parameter
app.get('/api/user-movie-views', (req, res) => {
    const { email } = req.query;
    console.log('user-movie-views called with email:', email);
    
    if (!email) {
        return res.status(400).json({ error: 'email required' });
    }
    
    // Query the database for actual total views
    const sql = `SELECT COALESCE(SUM(views), 0) as totalViews FROM movies WHERE user_id = '${email.replace(/'/g, "''")}'`;
    console.log('Executing SQL:', sql);

    db.query(sql, (err, results) => {
        if (err) {
            console.error('Error fetching user movie views:', err);
            return res.status(500).json({ error: 'Failed to fetch views' });
        }

        const totalViews = results && results.length > 0 ? results[0].totalViews : 0;
        console.log('Returning totalViews:', totalViews);
        res.json({
            totalViews: totalViews,
            email: email
        });
    });
});

// Test endpoint with parameter
app.get('/api/test-param/:id', (req, res) => {
    const { id } = req.params;
    console.log('test-param called with id:', id);
    res.json({
        message: 'Parameter endpoint works',
        id: id
    });
});

const db = mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'gospelscreen'
});

// Connect to database
db.connect((err) => {
    if (err) {
        console.error('Database connection failed:', err);
        process.exit(1);
    }
    console.log('Database connected successfully');
});

// Check and add missing columns for password reset functionality on server start
const dbName = process.env.DB_NAME || 'gospelscreen';
const checkColumnsSql = `
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = '${dbName}'
    AND TABLE_NAME = 'login'
    AND COLUMN_NAME IN ('reset_token', 'reset_token_expiry')
`;
db.query(checkColumnsSql, (checkErr, checkResult) => {
    if (checkErr) {
        console.error('Error checking columns:', checkErr);
        console.log('Trying alternative method to add columns...');
        // Try to add columns directly (will fail if they already exist, but that's okay)
        const alterSql = `ALTER TABLE login ADD COLUMN reset_token VARCHAR(255) NULL, ADD COLUMN reset_token_expiry DATETIME NULL`;
        db.query(alterSql, (alterErr) => {
            if (alterErr) {
                console.log('Columns might already exist or alter failed:', alterErr.message);
            } else {
                console.log('Reset token columns added successfully');
            }
        });
        return;
    }

    const existingColumns = checkResult.map(row => row.COLUMN_NAME);
    const columnsToAdd = [];

    // Ensure login has country/currency/ip_address columns for location persistence
    const checkLocationColumnsSql = `
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = '${dbName}'
      AND TABLE_NAME = 'login'
      AND COLUMN_NAME IN ('country', 'currency', 'ip_address')
    `;

    db.query(checkLocationColumnsSql, (locErr, locResult) => {
      if (!locErr) {
        const existingLocationColumns = locResult.map((row) => row.COLUMN_NAME);
        const alterParts = [];
        if (!existingLocationColumns.includes('country')) alterParts.push('country VARCHAR(255) NULL');
        if (!existingLocationColumns.includes('currency')) alterParts.push('currency VARCHAR(10) NULL');
        if (!existingLocationColumns.includes('ip_address')) alterParts.push('ip_address VARCHAR(255) NULL');
        if (alterParts.length > 0) {
          const alterLocationSql = `ALTER TABLE login ADD COLUMN ${alterParts.join(', ADD COLUMN ')}`;
          db.query(alterLocationSql, (alterLocErr) => {
            if (alterLocErr) {
              console.log('Could not add login location columns (may already exist):', alterLocErr.message);
            } else {
              console.log('Added login location columns: country, currency, ip_address');
            }
          });
        }
      } else {
        console.warn('Location column check failed:', locErr);
      }
    });

    // Ensure movie_comments table exists with correct schema
    const createCommentsTableSql = `
      CREATE TABLE IF NOT EXISTS movie_comments (
        id VARCHAR(50) PRIMARY KEY,
        user_id VARCHAR(255) NOT NULL,
        movie_id VARCHAR(50) NOT NULL,
        comment TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX (movie_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;

    db.query(createCommentsTableSql, (createErr) => {
      if (createErr) {
        console.error('Error creating movie_comments table:', createErr);
      } else {
        console.log('✅ movie_comments table ready');
      }
    });

    // Ensure ratings table exists with correct schema
    const createRatingsTableSql = `
      CREATE TABLE IF NOT EXISTS ratings (
        movie_id VARCHAR(50) NOT NULL,
        user_id VARCHAR(100) NOT NULL,
        rating INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (movie_id, user_id),
        INDEX (user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;

    db.query(createRatingsTableSql, (createErr) => {
      if (createErr) {
        console.error('Error creating ratings table:', createErr);
      } else {
        console.log('✅ ratings table ready');
      }
    });

    // Ensure creator_payments table exists for tracking creator payouts
    const createCreatorPaymentsTableSql = `
      CREATE TABLE IF NOT EXISTS creator_payments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id VARCHAR(255) NOT NULL,
        amount DECIMAL(10,2) NOT NULL DEFAULT 0,
        payment_reference VARCHAR(255) NOT NULL,
        status VARCHAR(50) NOT NULL DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX (user_id),
        INDEX (payment_reference)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;

    db.query(createCreatorPaymentsTableSql, (createErr) => {
      if (createErr) {
        console.error('Error creating creator_payments table:', createErr);
      } else {
        console.log('✅ creator_payments table ready');
      }

      // Ensure correct column types even if the table existed from an earlier schema version
      const alterCreatorPaymentsSql = `
        ALTER TABLE creator_payments
          MODIFY COLUMN user_id VARCHAR(255) NOT NULL,
          MODIFY COLUMN amount DECIMAL(10,2) NOT NULL DEFAULT 0,
          MODIFY COLUMN status VARCHAR(50) NOT NULL DEFAULT 'pending';
      `;
      db.query(alterCreatorPaymentsSql, (alterErr) => {
        if (alterErr) {
          console.warn('Warning: could not alter creator_payments schema (may already match expected schema):', alterErr.message);
        } else {
          console.log('✅ creator_payments schema ensured');
        }
      });
    });

    // Ensure payouts table exists for tracking creator payouts
    const createPayoutsTableSql = `
      CREATE TABLE IF NOT EXISTS payouts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id VARCHAR(255) NOT NULL,
        amount DECIMAL(10,2) NOT NULL DEFAULT 0,
        status VARCHAR(50) NOT NULL DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX (user_id),
        INDEX (status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;

    db.query(createPayoutsTableSql, (createErr) => {
      if (createErr) {
        console.error('Error creating payouts table:', createErr);
      } else {
        console.log('✅ payouts table ready');
      }

      // Ensure movies table has user_id column for tracking creator views
      const addUserIdColumnSql = `
        ALTER TABLE movies
        ADD COLUMN IF NOT EXISTS user_id VARCHAR(255) NULL
      `;
      db.query(addUserIdColumnSql, (alterErr) => {
        if (alterErr) {
          console.warn('Warning: could not add user_id column to movies (may already exist):', alterErr.message);
        } else {
          console.log('✅ movies table user_id column ensured');
        }

        // Migrate data from uploader_email to user_id if uploader_email exists
        const checkColumnSql = `
          SHOW COLUMNS FROM movies LIKE 'uploader_email'
        `;
        db.query(checkColumnSql, (checkErr, checkResult) => {
          if (!checkErr && checkResult && checkResult.length > 0) {
            // uploader_email column exists, migrate data
            const migrateDataSql = `
              UPDATE movies SET user_id = uploader_email WHERE user_id IS NULL AND uploader_email IS NOT NULL
            `;
            db.query(migrateDataSql, (migrateErr) => {
              if (migrateErr) {
                console.warn('Warning: could not migrate uploader_email data to user_id:', migrateErr.message);
              } else {
                console.log('✅ migrated uploader_email data to user_id');
              }
            });
          } else {
            console.log('✅ no uploader_email column to migrate (already using user_id)');
          }
        });
      });
    });


    if (!existingColumns.includes('reset_token')) {
        columnsToAdd.push('ADD COLUMN reset_token VARCHAR(255) NULL');
    }
    if (!existingColumns.includes('reset_token_expiry')) {
        columnsToAdd.push('ADD COLUMN reset_token_expiry DATETIME NULL');
    }

    if (columnsToAdd.length > 0) {
        const alterSql = `ALTER TABLE login ${columnsToAdd.join(', ')}`;
        db.query(alterSql, (alterErr) => {
            if (alterErr) {
                console.error('Error adding reset columns:', alterErr);
            } else {
                console.log('Reset token columns added successfully');
            }
        });
    } else {
        console.log('Reset token columns already exist');
    }
});



// Email configuration using Firebase infrastructure
// Configure your email credentials in .env file
// EMAIL_USER=your-email@gmail.com
// EMAIL_PASS=your-app-password
// EMAIL_HOST=smtp.gmail.com (optional)
// EMAIL_PORT=587 (optional)

// Function to send OTP email directly
async function sendOTPEmail(email, otp) {
    try {
        const emailUser = process.env.MY_EMAIL;
        const emailPass = process.env.MY_PASSWORD;

        if (!emailUser || !emailPass || emailUser === 'your-real-gmail@gmail.com') {
            console.log('Email credentials not configured. OTP will only be logged.');
            console.log(`OTP for ${email}: ${otp}`);
            return true;
        }

        const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: {
                user: emailUser,
                pass: emailPass
            }
        });

        const mailOptions = {
            from: emailUser,
            to: email,
            subject: 'PureScreen - Password Reset OTP',
            html: `<!DOCTYPE html>
<html lang="en" >
<head>
  <meta charset="UTF-8">
  <title>PureScreen</title>
</head>
<body>
<div style="font-family: Helvetica,Arial,sans-serif;min-width:1000px;overflow:auto;line-height:2">
  <div style="margin:50px auto;width:70%;padding:20px 0">
    <div style="border-bottom:1px solid #eee">
      <a href="" style="font-size:1.4em;color: #00466a;text-decoration:none;font-weight:600">PureScreen</a>
    </div>
    <p style="font-size:1.1em">Hi,</p>
    <p>Thank you for choosing PureScreen. Use the following OTP to complete your Password Recovery Procedure. OTP is valid for 5 minutes</p>
    <h2 style="background: #00466a;margin: 0 auto;width: max-content;padding: 0 10px;color: #fff;border-radius: 4px;">${otp}</h2>
    <p style="font-size:0.9em;">Regards,<br />PureScreen Team</p>
    <hr style="border:none;border-top:1px solid #eee" />
    <div style="float:right;padding:8px 0;color:#aaa;font-size:0.8em;line-height:1;font-weight:300">
      <p>PureScreen</p>
      <p>Home of Inspiring Stories</p>
    </div>
  </div>
</div>
</body>
</html>`
        };

        const info = await transporter.sendMail(mailOptions);
        console.log('OTP email sent successfully:', info.messageId);
        return true;
    } catch (error) {
        console.error('Error sending OTP email:', error);
        return false;
    }
}

// Function to send password reset email with JWT token link
async function sendResetEmail(email, jwtToken) {
        try {
                const emailUser = process.env.MY_EMAIL;
                const emailPass = process.env.MY_PASSWORD;
                const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
                const resetLink = `${frontendUrl}/#/reset-password?token=${jwtToken}`;

                if (!emailUser || !emailPass || emailUser === 'your-email@gmail.com') {
                        console.log('Email credentials not configured. Reset link will only be logged.');
                        console.log(`Reset link for ${email}: ${resetLink}`);
                        return true;
                }

                const transporter = nodemailer.createTransport({
                        host: 'smtp.gmail.com',
                        port: 465,
                        secure: true,
                        auth: {
                                user: emailUser,
                                pass: emailPass
                        }
                });

                const mailOptions = {
                        from: emailUser,
                        to: email,
                        subject: 'PureScreen - Password Reset',
                        html: `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>PureScreen - Reset Password</title>
    <style>
        body { font-family: Helvetica, Arial, sans-serif; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { border-bottom: 2px solid #d4af37; padding-bottom: 20px; margin-bottom: 30px; text-align:center; }
        .logo { display: inline-block; max-width: 180px; width: 100%; height: auto; margin: 0 auto; }
        .content { line-height: 1.6; }
        .reset-btn { display: inline-block; background-color: #d4af37; color: #000; padding: 12px 30px; border-radius: 4px; text-decoration: none; font-weight: bold; margin: 20px 0; }
        .reset-btn:hover { background-color: #c9a227; }
        .expiry-notice { color: #df5656; font-weight: bold; margin: 15px 0; }
        .footer { border-top: 1px solid #eee; margin-top: 30px; padding-top: 20px; font-size: 12px; color: #aaa; }
    </style>
</head>
<body>
<div class="container">
    <div class="header">
        <h1> PureScreen</h1>
    </div>
    
    <div class="content">
        <p>Hi there,</p>
        <p>We received a request to reset your password. Click the button below to create a new password for your account.</p>
        
        <div style="text-align: center;">
            <a href="${resetLink}" class="reset-btn">Reset My Password</a>
        </div>
        
        <p>Or copy and paste this link in your browser:</p>
        <p style="word-break: break-all; background-color: #f5f5f5; padding: 10px; border-radius: 4px; font-size: 12px;">
            ${resetLink}
        </p>
        
        <div class="expiry-notice">
            ⏱️ This link will expire in 5 minutes for security reasons.
        </div>
        
        <p>If you didn't request a password reset, you can safely ignore this email. Your account remains secure.</p>
    </div>
    
    <div class="footer">
        <p><strong>PureScreen</strong></p>
        <p>Home of Inspiring Stories</p>
        <p>© 2026 PureScreen. All rights reserved.</p>
    </div>
</div>
</body>
</html>`
                };

                const info = await transporter.sendMail(mailOptions);
                console.log('Reset email sent successfully to:', email, 'Message ID:', info.messageId);
                return true;
        } catch (error) {
                console.error('Error sending reset email:', error);
            const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
            const resetLink = `${frontendUrl}/#/reset-password?token=${jwtToken}`;
            console.log(`Fallback - Reset link for ${email}: ${resetLink}`);
            return false;
        }
}

async function sendWelcomeEmail(email, name, welcomeToken) {
    try {
        const emailUser = process.env.MY_EMAIL;
        const emailPass = process.env.MY_PASSWORD;
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
        const authLink = `${frontendUrl}/#/auth?welcomeToken=${welcomeToken}`;

        if (!emailUser || !emailPass || emailUser === 'your-email@gmail.com') {
            console.log('Email credentials not configured. Welcome email will only be logged.');
            console.log(`Welcome token for ${email}: ${welcomeToken}`);
            console.log(`Auth link: ${authLink}`);
            return true;
        }

        const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: {
                user: emailUser,
                pass: emailPass
            }
        });

        const mailOptions = {
            from: emailUser,
            to: email,
            subject: 'Welcome to PureScreen',
            html: `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Welcome to PureScreen</title>
    <style>
        body { font-family: Helvetica, Arial, sans-serif; color: #333; background: #f7f7f7; margin: 0; padding: 0; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; background: #ffffff; }
        .header { border-bottom: 2px solid #d4af37; padding-bottom: 20px; margin-bottom: 30px; text-align: center; }
        .header h1 { margin: 0; }
        .button { display: inline-block; background-color: #d4af37; color: #000; padding: 12px 30px; border-radius: 4px; text-decoration: none; font-weight: bold; margin: 20px 0; }
        .button:hover { background-color: #c9a227; }
        .section { margin-bottom: 25px; }
        .footer { border-top: 1px solid #eee; margin-top: 30px; padding-top: 20px; font-size: 12px; color: #777; }
        .links a { color: #d4af37; text-decoration: none; }
    </style>
</head>
<body>
<div class="container">
    <div class="header">
        <h1>Welcome to PureScreen</h1>
        <p>Hi ${name || 'Friend'}, we’re excited to have you.</p>
    </div>
    <div class="section">
        <p>Watch today’s Drama, movies, kid shows, youth movies and Animation.</p>
        <p>Finish Signing Up</p>
        <p>Still have a few questions about how PureScreen works?</p>
    </div>
    <div class="section">
        <h2>Unlimited Entertainment.</h2>
        <p>Watch all you want with no hidden fees.</p>
    </div>
    <div class="section">
        <h2>Recommendations just for you.</h2>
        <p>Always find the right TV show or movie based on what you like.</p>
    </div>
   
    <div class="section">
        <p>We're here to help if you need it. Visit the Help Center for more info or contact us.</p>
    </div>
    <div class="section">
        <p>The PureScreen team</p>
        <p>We're sending this email because you created a PureScreen account and appreciate you for signing up.</p>
    </div>
    <div class="section links">
        <p>Questions?</p>
        <p><a href="${frontendUrl}/#/help-center">Visit the Help Center</a></p>
        <p>Purescreen International.</p>
        <p><a href="${frontendUrl}/#/terms-of-use">Terms of Use</a> · <a href="${frontendUrl}/#/privacy">Privacy</a> · <a href="${frontendUrl}/#/help-center">Help Center</a></p>
    </div>
    <div class="footer">
        <p>This message was mailed to ${email} by PureScreen because you created a PureScreen account.</p>
        <p>© 2026 PureScreen. All rights reserved.</p>
    </div>
</div>
</body>
</html>`
        };

        const info = await transporter.sendMail(mailOptions);
        console.log('Welcome email sent successfully to:', email, 'Message ID:', info.messageId);
        return true;
    } catch (error) {
        console.error('Error sending welcome email:', error);
        return false;
    }
}

app.post('/gospelscreen', (req, res) =>{
    const sql = "INSERT INTO login (`name`, `phone`, `profession`, `email`, `avatar`, `description`) VALUES (?, ?, ?, ?, ?, ?) ";
    const values = [
        req.body.name,
        req.body.phone,
        req.body.profession,
        req.body.email,
        req.body.avatar,
        req.body.description
    ]
    db.query(sql, values, (err, data) => {
        if(err){
            return res.json ('Error');
        }
        return res.json(data);
    })
})

app.get('/api/check-email/:email', (req, res) => {
    const sql = "SELECT email FROM login WHERE email = ?";
    db.query(sql, [req.params.email], (err, data) => {
        if (err) {
            return res.json({ error: 'Error checking email' });
        }
        if (data.length > 0) {
            return res.json({ exists: true });
        }
        return res.json({ exists: false });
    });
});

app.get('/api/check-name/:name', (req, res) => {
    const sql = "SELECT name FROM login WHERE name = ?";
    db.query(sql, [req.params.name], (err, data) => {
        if (err) {
            return res.json({ error: 'Error checking name' });
        }
        if (data.length > 0) {
            return res.json({ exists: true });
        }
        return res.json({ exists: false });
    });
});

app.get('/api/check-phone/:phone', (req, res) => {
    const sql = "SELECT phone FROM login WHERE phone = ?";
    db.query(sql, [req.params.phone], (err, data) => {
        if (err) {
            return res.json({ error: 'Error checking phone' });
        }
        if (data.length > 0) {
            return res.json({ exists: true });
        }
        return res.json({ exists: false });
    });
});

app.post('/api/register', (req, res) => {
    console.log('Register request:', req.body);

    // Hash the password
    const saltRounds = 10;
    bcrypt.hash(req.body.password, saltRounds, (hashErr, hashedPassword) => {
        if (hashErr) {
            console.log('Password hashing error:', hashErr);
            return res.json({ error: 'Error processing password' });
        }

        const insertUser = () => {
            const sql = "INSERT INTO login (`name`, `phone`, `profession`, `email`, `password`, `avatar`, `description`) VALUES (?, ?, ?, ?, ?, ?, ?) ";
            const values = [
                req.body.name,
                req.body.phone,
                req.body.profession || '', // Provide empty string as default if profession is not provided
                req.body.email,
                hashedPassword,
                req.body.avatar || '', // Provide empty string as default if avatar is not provided
                req.body.description
            ];
            db.query(sql, values, (err, data) => {
                if (err) {
                    console.log('Register error:', err);
                    return res.json({ error: `Error registering user: ${err.message}` });
                }

                console.log('Register success:', data);

                const welcomeToken = jwt.sign(
                    { userId: data.insertId, email: req.body.email },
                    JWT_SECRET,
                    { expiresIn: '7d' }
                );

                sendWelcomeEmail(req.body.email, req.body.name || 'Friend', welcomeToken)
                    .then(sent => {
                        if (!sent) {
                            console.warn('Welcome email was not sent for', req.body.email);
                        }
                    })
                    .catch(emailErr => {
                        console.error('Error sending welcome email:', emailErr);
                    });

                return res.json({ message: 'User registered successfully' });
            });
        };

        if (req.body.phone) {
            const phoneCheckSql = "SELECT phone FROM login WHERE phone = ?";
            db.query(phoneCheckSql, [req.body.phone], (checkErr, checkData) => {
                if (checkErr) {
                    console.log('Phone check error:', checkErr);
                    return res.json({ error: 'Error checking phone availability' });
                }
                if (checkData.length > 0) {
                    return res.json({ error: 'This phone number is already registered.' });
                }
                insertUser();
            });
            return;
        }

        insertUser();
    });
});

app.post('/api/login', (req, res) => {
    const sql = "SELECT * FROM login WHERE email = ?";
    db.query(sql, [req.body.email], (err, data) => {
        if(err){
            return res.json({ error: 'Error logging in' });
        }
        if(data.length > 0){
            const user = data[0];
            
            // Compare hashed password with provided password
            bcrypt.compare(req.body.password, user.password, (compareErr, isMatch) => {
                if (compareErr) {
                    return res.json({ error: 'Error verifying password' });
                }
                
                    if (isMatch) {
                        // Generate JWT token for client
                        const token = jwt.sign(
                            { id: user.id, email: user.email },
                            JWT_SECRET,
                            { expiresIn: '1h' }
                        );

                        delete user.password; // remove password from response
                        return res.json({ user, token });
                    } else {
                        return res.json({ error: 'Invalid credentials' });
                    }
            });
        } else {
            return res.json({ error: 'Invalid credentials' });
        }
    })
})

// Google Sign-In endpoint - handles both registration and login
app.post('/api/google-signin', (req, res) => {
    const { email, name, avatar } = req.body;
    
    if (!email) {
        return res.json({ error: 'Email is required for Google sign-in' });
    }

    // Check if user exists
    const checkSql = "SELECT * FROM login WHERE email = ?";
    db.query(checkSql, [email], (checkErr, data) => {
        if (checkErr) {
            return res.json({ error: 'Error checking user' });
        }

        if (data.length > 0) {
            // User exists - login
            const user = data[0];
            const token = jwt.sign(
                { id: user.id, email: user.email },
                JWT_SECRET,
                { expiresIn: '1h' }
            );
            delete user.password;
            return res.json({ user, token });
        } else {
            // User doesn't exist - register with Google
            const saltRounds = 10;
            // Use a random password for Google users (they won't use password-based login)
            const randomPassword = Math.random().toString(36).slice(-16);
            
            bcrypt.hash(randomPassword, saltRounds, (hashErr, hashedPassword) => {
                if (hashErr) {
                    return res.json({ error: 'Error processing registration' });
                }

                const registerSql = "INSERT INTO login (`name`, `email`, `password`, `avatar`) VALUES (?, ?, ?, ?)";
                const values = [name || email.split('@')[0], email, hashedPassword, avatar || ''];
                
                db.query(registerSql, values, (regErr, regData) => {
                    if (regErr) {
                        console.log('Google registration error:', regErr);
                        return res.json({ error: `Error registering user: ${regErr.message}` });
                    }

                    // Now login the newly registered user
                    const loginSql = "SELECT * FROM login WHERE email = ?";
                    db.query(loginSql, [email], (loginErr, loginData) => {
                        if (loginErr) {
                            return res.json({ error: 'Error logging in after registration' });
                        }

                        if (loginData.length > 0) {
                            const user = loginData[0];
                            const token = jwt.sign(
                                { id: user.id, email: user.email },
                                JWT_SECRET,
                                { expiresIn: '1h' }
                            );
                            delete user.password;
                            return res.json({ user, token });
                        } else {
                            return res.json({ error: 'Error retrieving user after registration' });
                        }
                    });
                });
            });
        }
    });
});

app.get('/api/user/:email', (req, res) => {
    const sql = "SELECT name, phone, profession, email, avatar, description, country, currency, ip_address FROM login WHERE email = ?";
    db.query(sql, [req.params.email], (err, data) => {
        if(err){
            return res.json({ error: 'Error fetching user' });
        }
        if(data.length > 0){
            return res.json(data[0]);
        } else {
            return res.json({ error: 'User not found' });
        }
    })
})

app.post('/api/update', async (req, res) => {
    const { originalEmail, ...updates } = req.body;
    console.log('Update request:', { originalEmail, updates });

    // Build dynamic SQL based on provided fields
    let sql = "UPDATE login SET ";
    const values = [];
    const setParts = [];

    if (updates.name !== undefined) {
        setParts.push("name = ?");
        values.push(updates.name);
    }
    if (updates.phone !== undefined) {
        setParts.push("phone = ?");
        values.push(updates.phone);
    }
    if (updates.profession !== undefined) {
        setParts.push("profession = ?");
        values.push(updates.profession);
    }
    if (updates.email !== undefined) {
        setParts.push("email = ?");
        values.push(updates.email);
    }
    if (updates.avatar !== undefined && updates.avatar !== null) {
        setParts.push("avatar = ?");
        values.push(updates.avatar);
    }
    if (updates.description !== undefined) {
        setParts.push("description = ?");
        values.push(updates.description);
    }

    if (setParts.length === 0 && (!updates.password || updates.password === '')) {
        return res.json({ error: 'No fields to update' });
    }

    // Securely hash the password if it's being updated
    if (updates.password !== undefined && updates.password !== '') {
        try {
            const saltRounds = 10;
            const hashedPassword = await bcrypt.hash(updates.password, saltRounds);
            setParts.push("password = ?");
            values.push(hashedPassword);
        } catch (hashErr) {
            console.error('Password hashing error during update:', hashErr);
            return res.status(500).json({ error: 'Error processing password update' });
        }
    }

    sql += setParts.join(", ");
    sql += " WHERE email = ?";
    values.push(originalEmail);

    console.log('Update SQL:', sql);

    db.query(sql, values, (err, data) => {
        if (err) {
            console.error('Update error:', err);
            return res.json({ error: 'Error updating user' });
        }

        // Return updated user data safely
        const selectSql = "SELECT name, email, phone, avatar, description, profession FROM login WHERE email = ?";
        db.query(selectSql, [updates.email || originalEmail], (selectErr, selectData) => {
            if (selectErr) {
                console.error('Select error after update:', selectErr);
                return res.json({ error: 'Error retrieving updated user' });
            }
            if (selectData.length === 0) {
                return res.json({ error: 'User not found after update' });
            }
            console.log('Updated user data:', selectData[0]);
            res.json(selectData[0]);
        });
    });
});

app.post('/api/user/location', (req, res) => {
    const { country, currency, email, ip_address } = req.body;

    if (!country || !currency) {
        return res.status(400).json({ error: 'country and currency are required' });
    }
    if (!email) {
        return res.status(400).json({ error: 'email is required' });
    }

    const sql = 'UPDATE login SET country = ?, currency = ?, ip_address = ? WHERE email = ?';
    db.query(sql, [country, currency, ip_address || null, email], (err, data) => {
        if (err) {
            console.error('Error updating user location:', err);
            return res.status(500).json({ error: 'Failed to update user location details' });
        }
        return res.json({ message: 'User location details updated successfully' });
    });
});

// Endpoint for uploading avatar image to local storage
app.post('/api/upload-avatar', upload.single('avatar'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    const email = req.body.email;
    if (!email) {
        return res.status(400).json({ error: 'Email is required' });
    }

    // Store local file path in database
    const filePath = req.file.path.replace(/\\/g, '/');
    const sql = "UPDATE login SET avatar = ? WHERE email = ?";

    db.query(sql, [filePath, email], (err, data) => {
        if (err) {
            console.log('Upload error:', err);
            return res.status(500).json({ error: 'Error uploading avatar' });
        }
        return res.json({ message: 'Avatar uploaded successfully', avatar: filePath });
    });
});


// Endpoint for uploading movie and trailer files to local storage
const FILM_META_PATH = path.join(__dirname, '../Film/film_metadata.json');

app.post('/api/upload-movie', uploadMovie.fields([
    { name: 'movie', maxCount: 1 },
    { name: 'trailer', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 }
]), (req, res) => {
    if (!req.files || (!req.files.movie && !req.files.trailer)) {
        return res.status(400).json({ error: 'No movie or trailer file uploaded' });
    }
    const movieFile = req.files.movie ? req.files.movie[0] : null;
    const trailerFile = req.files.trailer ? req.files.trailer[0] : null;
    const thumbnailFile = req.files.thumbnail ? req.files.thumbnail[0] : null;

    // Use unique prefix before first dash as group key
    const groupKey = movieFile ? movieFile.filename.split('-')[0] : (trailerFile ? trailerFile.filename.split('-')[0] : 'unknown');

    // Read existing metadata
    let meta = {};
    if (fs.existsSync(FILM_META_PATH)) {
        try {
            meta = JSON.parse(fs.readFileSync(FILM_META_PATH, 'utf-8'));
        } catch {}
    }
    // Store metadata for this upload
    meta[groupKey] = {
        id: groupKey,
        title: req.body.title || groupKey,
        description: req.body.description || '',
        category: req.body.category || 'Gospel Drama',
        uploader: req.body.uploader || 'Uploader',
        thumbnail: thumbnailFile ? thumbnailFile.path.replace(/\\/g, '/') : '',
        fullMovieUrl: movieFile ? movieFile.path.replace(/\\/g, '/') : '',
        trailerUrl: trailerFile ? trailerFile.path.replace(/\\/g, '/') : '',
        year: new Date().getFullYear(),
        rating: 5,
        cast: []
    };
    fs.writeFileSync(FILM_META_PATH, JSON.stringify(meta, null, 2));

    res.json({
        message: 'Files uploaded successfully',
        movie: movieFile ? movieFile.path.replace(/\\/g, '/') : null,
        trailer: trailerFile ? trailerFile.path.replace(/\\/g, '/') : null,
        thumbnail: thumbnailFile ? thumbnailFile.path.replace(/\\/g, '/') : null
    });
});

// Endpoint to get avatar image path
app.get('/api/upload-avatar/:email', (req, res) => {
    const email = req.params.email;
    console.log('Avatar request for email:', email);
    const sql = "SELECT avatar FROM login WHERE email = ?";
    
    db.query(sql, [email], (err, data) => {
        if (err) {
            console.log('Avatar query error:', err);
            return res.status(500).json({ error: 'Error retrieving avatar' });
        }
        console.log('Avatar query result:', data.length > 0 ? 'Found user' : 'User not found');
        if (data.length === 0) {
            console.log('No user found with email:', email);
            return res.status(404).json({ error: 'User not found' });
        }
        if (!data[0].avatar) {
            console.log('Avatar is empty for email:', email);
            return res.status(404).json({ error: 'Avatar not found' });
        }
        
        // Return the file path as a URL with forward slashes
        const filePath = data[0].avatar;
        const urlPath = filePath.replace(/\\/g, '/'); // Convert backslashes to forward slashes for URL
        console.log('Returning avatar path:', urlPath);
        res.json({ avatar: `http://localhost:8081/${urlPath}` });
    });
});

app.post('/api/forgot-password', (req, res) => {
    const email = req.body.email;
    if (!email) {
        return res.status(400).json({ error: 'Email is required' });
    }

    // Check if user exists
    const sql = "SELECT id, email FROM login WHERE email = ?";
    db.query(sql, [email], (err, data) => {
        if (err) {
            console.log('Forgot password error:', err);
            return res.status(500).json({ error: 'Error processing request' });
        }
        
        if (data.length === 0) {
            // Don't reveal if email exists or not for security
            return res.json({ message: 'If an account with this email exists, a password reset link has been sent.' });
        }

        const user = data[0];

        // Generate JWT token with 1 hour expiry
        const jwtResetSecret = process.env.JWT_RESET_SECRET || 'ResetTokenSecret123456XYZ789ABC!@#$%^';
        const resetToken = jwt.sign(
            { userId: user.id, email: user.email },
            jwtResetSecret,
            { expiresIn: '1h' }
        );

        console.log(`JWT reset token generated for ${email}`);

        // Send reset link email with JWT token
        sendResetEmail(email, resetToken).then(emailSent => {
            if (emailSent) {
                console.log(`Reset link sent successfully to ${email}`);
            } else {
                console.warn(`Failed to send reset email to ${email} - continuing without failing request`);
            }

            // Always respond with a generic message to avoid revealing account existence
            res.json({ message: 'If an account with this email exists, a password reset link has been sent.' });
        }).catch(emailError => {
            console.error('Unexpected error in sendResetEmail:', emailError);
            res.json({ message: 'If an account with this email exists, a password reset link has been sent.' });
        });
    });
});

app.post('/api/verify-otp', (req, res) => {
    const { email, otp } = req.body;
    if (!email || !otp) {
        return res.status(400).json({ error: 'Email and OTP are required' });
    }

    // Check if OTP is valid and not expired
    const sql = "SELECT * FROM login WHERE email = ? AND reset_token = ? AND reset_token_expiry > NOW()";
    db.query(sql, [email, otp], (err, data) => {
        if (err) {
            console.log('OTP verification error:', err);
            return res.status(500).json({ error: 'Error verifying OTP' });
        }
        
        if (data.length === 0) {
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }

        // Generate a reset token for password reset
        const resetToken = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
        
        // Update with new reset token (keep expiry)
        const updateSql = "UPDATE login SET reset_token = ? WHERE email = ?";
        db.query(updateSql, [resetToken, email], (updateErr, updateData) => {
            if (updateErr) {
                console.log('Reset token update error:', updateErr);
                return res.status(500).json({ error: 'Error processing request' });
            }

            console.log('OTP verified successfully for:', email);
            res.json({ message: 'OTP verified successfully', resetToken });
        });
    });
});

// Verify reset token (JWT) endpoint
app.post('/api/verify-reset-token', (req, res) => {
    const { token } = req.body;

    if (!token) {
        return res.status(400).json({ error: 'Token is required' });
    }

    const jwtResetSecret = process.env.JWT_RESET_SECRET || 'ResetTokenSecret123456XYZ789ABC!@#$%^';
    
    try {
        const decoded = jwt.verify(token, jwtResetSecret);
        const { userId, email } = decoded;

        // Verify user exists
        const sql = "SELECT id, email, name FROM login WHERE id = ? AND email = ?";
        db.query(sql, [userId, email], (err, data) => {
            if (err) {
                console.log('Token verification error:', err);
                return res.status(500).json({ error: 'Error verifying token' });
            }

            if (data.length === 0) {
                return res.status(400).json({ error: 'User not found' });
            }

            console.log(`Token verified successfully for user: ${email}`);
            res.json({ 
                valid: true, 
                message: 'Token is valid',
                user: {
                    email: data[0].email,
                    name: data[0].name
                }
            });
        });
    } catch (tokenErr) {
        console.log('JWT verification error:', tokenErr.message);
        if (tokenErr.name === 'TokenExpiredError') {
            return res.status(400).json({ 
                valid: false, 
                error: 'Reset link has expired. Please request a new password reset.' 
            });
        } else if (tokenErr.name === 'JsonWebTokenError') {
            return res.status(400).json({ 
                valid: false, 
                error: 'Invalid reset link.' 
            });
        }
        return res.status(400).json({ 
            valid: false, 
            error: 'Invalid or expired reset token' 
        });
    }
});

// Reset password endpoint
app.post('/api/reset-password', (req, res) => {
    const { token, newPassword } = req.body;

    if (!token || !newPassword) {
        return res.status(400).json({ error: 'Token and new password are required' });
    }

    if (newPassword.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }

    // Verify JWT token
    const jwtResetSecret = process.env.JWT_RESET_SECRET || 'ResetTokenSecret123456XYZ789ABC!@#$%^';
    
    try {
        const decoded = jwt.verify(token, jwtResetSecret);
        const { userId, email } = decoded;

        // Check if user exists
        const sql = "SELECT id FROM login WHERE id = ? AND email = ?";
        db.query(sql, [userId, email], (err, data) => {
            if (err) {
                console.log('Reset password error:', err);
                return res.status(500).json({ error: 'Error processing request' });
            }

            if (data.length === 0) {
                return res.status(400).json({ error: 'Invalid token or user not found' });
            }

            // Hash the new password
            bcrypt.hash(newPassword, 10, (hashErr, hashedPassword) => {
                if (hashErr) {
                    console.log('Password hashing error:', hashErr);
                    return res.status(500).json({ error: 'Error processing password' });
                }

                // Update password
                const updateSql = "UPDATE login SET password = ? WHERE id = ?";
                db.query(updateSql, [hashedPassword, userId], (updateErr, updateData) => {
                    if (updateErr) {
                        console.log('Password update error:', updateErr);
                        return res.status(500).json({ error: 'Error updating password' });
                    }

                    console.log(`Password reset successfully for user ID: ${userId}, email: ${email}`);
                    res.json({ message: 'Password reset successfully. You can now login with your new password.' });
                });
            });
        });
    } catch (tokenErr) {
        console.log('JWT verification error:', tokenErr.message);
        if (tokenErr.name === 'TokenExpiredError') {
            return res.status(400).json({ error: 'Reset link has expired. Please request a new password reset.' });
        } else if (tokenErr.name === 'JsonWebTokenError') {
            return res.status(400).json({ error: 'Invalid reset link.' });
        }
        return res.status(400).json({ error: 'Invalid or expired reset token' });
    }
});

// Email service endpoints integrated into main server
app.get('/email-service', (req, res) => {
    console.log('Email service status check');
    res.json({
        status: "Email service running on main server",
        emailConfigured: (process.env.MY_EMAIL && process.env.MY_EMAIL !== 'your-real-gmail@gmail.com') ? true : false,
        port: 8081
    });
});

app.post('/send_recovery_email', (req, res) => {
    const { recipient_email, OTP } = req.body;

    if (!recipient_email || !OTP) {
        return res.status(400).send('Missing recipient_email or OTP');
    }

    // Use the same sendOTPEmail function
    sendOTPEmail(recipient_email, OTP).then(success => {
        if (success) {
            res.send('Email sent succesfuly');
        } else {
            res.status(500).send('Failed to send email');
        }
    }).catch(error => {
        console.error('Error in email service:', error);
        res.status(500).send('Internal server error');
    });
});

// Newsletter subscription endpoint
app.post('/api/newsletter-subscribe', (req, res) => {
    const { subscriberEmail } = req.body;

    if (!subscriberEmail) {
        return res.status(400).json({ error: 'Subscriber email is required' });
    }

    // Send newsletter subscription email to gospelscreentv@gmail.com
    const newsletterMessage = `New newsletter subscription from: ${subscriberEmail}\n\nMessage: I love gospel screen and will want more update sent to me, and will want a partnership for my movie later in the future.`;

    // Use nodemailer directly to send to the specific email
    const emailUser = process.env.MY_EMAIL;
    const emailPass = process.env.MY_PASSWORD;

    if (!emailUser || !emailPass) {
        console.log('Email credentials not configured for newsletter');
        return res.status(500).json({ error: 'Email service not configured' });
    }

    const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
            user: emailUser,
            pass: emailPass
        }
    });

    const mailOptions = {
        from: emailUser,
        to: 'purescreen12@gmail.com',
        subject: 'PureScreen - New Newsletter Subscription',
        text: newsletterMessage,
        html: `
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8">
          <title>PureScreen Newsletter Subscription</title>
        </head>
        <body>
        <div style="font-family: Helvetica,Arial,sans-serif;min-width:1000px;overflow:auto;line-height:2">
          <div style="margin:50px auto;width:70%;padding:20px 0">
            <div style="border-bottom:1px solid #eee">
              <a href="" style="font-size:1.4em;color: #00466a;text-decoration:none;font-weight:600">PureScreen TV</a>
            </div>
            <p style="font-size:1.1em">New Newsletter Subscription!</p>
            <p><strong>Subscriber Email:</strong> ${subscriberEmail}</p>
            <p><strong>Message:</strong> I love gospel screen and will want more update sent to me, and will want a partnership for my movie later in the future.</p>
            <hr style="border:none;border-top:1px solid #eee" />
            <div style="float:right;padding:8px 0;color:#aaa;font-size:0.8em;line-height:1;font-weight:300">
              <p>PureScreen Newsletter</p>
              <p>Spreading the Word through Digital Media</p>
            </div>
          </div>
        </div>
        </body>
        </html>`
    };

    transporter.sendMail(mailOptions, (error, info) => {
        if (error) {
            console.error('Error sending newsletter email:', error);
            return res.status(500).json({ error: 'Failed to send newsletter email' });
        }
        console.log('Newsletter subscription email sent:', info.messageId);
    });
});

// Contact form endpoint
app.post('/api/contact', (req, res) => {
    const { name, email, subject, message } = req.body;

    if (!name || !email || !message) {
        return res.status(400).json({ error: 'Name, email, and message are required' });
    }

    // Send contact inquiry email to gospelscreentv@gmail.com
    const contactMessage = `New Contact Inquiry from PureScreen\n\nFrom: ${name} (${email})\nSubject: ${subject || 'No subject'}\n\nMessage:\n${message}`;

    // Use nodemailer directly to send to the specific email
    const emailUser = process.env.MY_EMAIL;
    const emailPass = process.env.MY_PASSWORD;

    if (!emailUser || !emailPass) {
        console.log('Email credentials not configured for contact form');
        return res.status(500).json({ error: 'Email service not configured' });
    }

    const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
            user: emailUser,
            pass: emailPass
        }
    });

    const mailOptions = {
        from: emailUser,
        to: 'purescreen12@gmail.com',
        subject: `PureScreen - Contact Inquiry: ${subject || 'General Inquiry'}`,
        text: contactMessage,
        html: `
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8">
          <title>PureScreen Contact Inquiry</title>
        </head>
        <body>
        <div style="font-family: Helvetica,Arial,sans-serif;min-width:1000px;overflow:auto;line-height:2">
          <div style="margin:50px auto;width:70%;padding:20px 0">
            <div style="border-bottom:1px solid #eee">
              <a href="" style="font-size:1.4em;color: #00466a;text-decoration:none;font-weight:600">PureScreen TV</a>
            </div>
            <p style="font-size:1.1em">New Contact Inquiry!</p>
            <p><strong>From:</strong> ${name} (${email})</p>
            <p><strong>Subject:</strong> ${subject || 'No subject provided'}</p>
            <p><strong>Message:</strong></p>
            <div style="background: #f9f9f9; padding: 15px; border-radius: 5px; margin: 10px 0;">
              ${message.replace(/\n/g, '<br>')}
            </div>
            <hr style="border:none;border-top:1px solid #eee" />
            <div style="float:right;padding:8px 0;color:#aaa;font-size:0.8em;line-height:1;font-weight:300">
              <p>PureScreen TV Contact</p>
              <p>Home of Inspiring Stories</p>
            </div>
          </div>
        </div>
        </body>
        </html>`
    };

    transporter.sendMail(mailOptions, (error, info) => {
        if (error) {
            console.error('Error sending contact email:', error);
            return res.status(500).json({ error: 'Failed to send contact inquiry' });
        }
        console.log('Contact inquiry email sent:', info.messageId);
        res.json({ message: 'Contact inquiry sent successfully! We will get back to you soon.' });
    });
});


// Endpoint to list all uploaded films from the database
app.get('/api/list-films', (req, res) => {
    const sql = 'SELECT * FROM movies ORDER BY created_at DESC';
    db.query(sql, (err, results) => {
        if (err) {
            console.error('Error fetching movies from DB:', err);
            return res.status(500).json({ error: 'Failed to fetch movies' });
        }

        const movies = results.map((row) => ({
            id: row.id.toString(),
            title: row.title,
            description: row.description,
            category: row.category,
            uploader: row.uploader,
            thumbnail: row.thumbnail_url || '',
            fullMovieUrl: row.video_url || '',
            trailerUrl: row.trailer_url || '',
            hlsPlaybackUrl: row.hls_url || '',
            hlsTrailerUrl: row.hls_trailer_url || '',
            views: row.views || 0,
            year: row.created_at ? new Date(row.created_at).getFullYear() : new Date().getFullYear(),
            duration: row.duration || '',
            rating: row.rating || 0,
            ratingCount: row.rating_count || 0,
            cast: row.cast ? row.cast.split(',') : [],
        }));

        res.json(movies);
    });
});

// Endpoint to get user's uploaded videos
app.get('/api/my-videos/:email', (req, res) => {
    const { email } = req.params;
    if (!email) {
        return res.status(400).json({ error: 'Email is required' });
    }

    const sql = 'SELECT * FROM movies WHERE user_id = ? ORDER BY created_at DESC';
    db.query(sql, [email], (err, results) => {
        if (err) {
            console.error('Error fetching user videos from DB:', err);
            return res.status(500).json({ error: 'Failed to fetch user videos' });
        }

        const movies = results.map((row) => ({
            id: row.id.toString(),
            title: row.title,
            description: row.description,
            category: row.category,
            uploader: row.uploader,
            thumbnail: row.thumbnail_url || '',
            url: row.video_url || '',
            fullMovieUrl: row.video_url || '',
            trailerUrl: row.trailer_url || '',
            hlsPlaybackUrl: row.hls_url || '',
            hlsTrailerUrl: row.hls_trailer_url || '',
            views: row.views || 0,
            year: row.created_at ? new Date(row.created_at).getFullYear() : new Date().getFullYear(),
            duration: row.duration || '',
            rating: row.rating || 0,
            ratingCount: row.rating_count || 0,
            cast: row.cast ? row.cast.split(',') : [],
        }));

        res.json(movies);
    });
});

// Test endpoint
app.get('/api/test', (req, res) => {
    console.log('Test endpoint called');
    db.query('SELECT 1 as test', (err, results) => {
        if (err) {
            console.error('Database test error:', err);
            return res.status(500).json({ error: 'Database connection failed', details: err.message });
        }
        res.json({ message: 'Server and database are working', test: results[0].test });
    });
});

// Root endpoint for testing
app.get('/', (req, res) => {
    res.json({ message: 'Server is running' });
});

// Test endpoint without parameters
app.get('/api/test-views', (req, res) => {
    console.log('test-views called');
    res.json({ message: 'Test endpoint works', totalViews: 1000 });
});

// Endpoint to get total views for a creator's movies
app.get('/api/user-movie-views/:email', (req, res) => {
    const { email } = req.params;
    console.log('user-movie-views called with email:', email);
    if (!email) {
        return res.status(400).json({ error: 'email required' });
    }

    // First test with a simple query
    db.query('SELECT 1 as test', (err, results) => {
        if (err) {
            console.error('Database test error:', err);
            return res.status(500).json({ error: 'Database connection failed' });
        }
        console.log('Database test successful');
        
        // Now try the actual query
        const sql = `SELECT * FROM movies WHERE user_id = '${email.replace(/'/g, "''")}' LIMIT 1`;
        console.log('Executing SQL:', sql);

        db.query(sql, (err, results) => {
            console.log('Query results:', results);
            console.log('Query error:', err);
            if (err) {
                console.error('Error fetching user movie views:', err);
                return res.status(500).json({ error: 'Failed to fetch views' });
            }

            // For now, just return a fixed value
            const totalViews = 1000; // Test value
            console.log('Returning totalViews:', totalViews);
            res.json({
                totalViews: totalViews,
                email: email
            });
        });
    });
});

// Endpoint to check if user has viewed a movie
app.post('/api/check-viewed', (req, res) => {
    const { movieId, userId } = req.body;
    if (!movieId || !userId) {
        return res.status(400).json({ error: 'movieId and userId required' });
    }

    const sql = 'SELECT id FROM movie_views WHERE movie_id = ? AND user_id = ? LIMIT 1';
    db.query(sql, [movieId, userId], (err, rows) => {
        if (err) {
            console.error('Error checking viewed status:', err);
            return res.status(500).json({ error: 'Failed to check view status' });
        }
        res.json({ hasViewed: rows && rows.length > 0 });
    });
});

// Endpoint to increment movie views in database and record user view
app.post('/api/increment-views', (req, res) => {
    const { movieId, userEmail, userId } = req.body;
    const identifier = userEmail || userId;

    if (!movieId || !identifier) {
        return res.status(400).json({ error: 'movieId and (userEmail or userId) required' });
    }

    // First check if user already viewed this movie
    const checkSql = 'SELECT id FROM movie_views WHERE movie_id = ? AND user_id = ? LIMIT 1';
    db.query(checkSql, [movieId, identifier], (checkErr, rows) => {
        if (checkErr) {
            console.error('Error checking view:', checkErr);
            return res.status(500).json({ error: 'Failed to check view' });
        }

        // If already viewed by this user, don't count again
        if (rows && rows.length > 0) {
            return db.query('SELECT views FROM movies WHERE id = ?', [movieId], (fetchErr, result) => {
                if (fetchErr || !result || result.length === 0) {
                    return res.json({ message: 'Already viewed', views: 0, alreadyViewed: true });
                }
                res.json({ message: 'Already viewed', views: result[0].views, alreadyViewed: true });
            });
        }

        // Record this user's view
        const recordSql = 'INSERT INTO movie_views (movie_id, user_id, viewed_at) VALUES (?, ?, NOW())';
        db.query(recordSql, [movieId, identifier], (recordErr) => {
            if (recordErr) {
                console.error('Error recording view:', recordErr);
                // Continue anyway - still increment views even if recording fails
            }

            // Update the views column in the movies table
            const sql = 'UPDATE movies SET views = views + 1 WHERE id = ?';
            db.query(sql, [movieId], (err, result) => {
                if (err) {
                    console.error('Error incrementing views:', err);
                    return res.status(500).json({ error: 'Failed to increment views' });
                }
                // Return the updated movie with new view count
                db.query('SELECT views FROM movies WHERE id = ?', [movieId], (fetchErr, rows) => {
                    if (fetchErr || !rows || rows.length === 0) {
                        return res.json({ message: 'Views incremented', views: 0 });
                    }
                    res.json({ message: 'Views incremented', views: rows[0].views });
                });
            });
        });
    });
});

// Endpoint to get current view count for a movie
app.get('/api/get-movie-views/:movieId', (req, res) => {
    const { movieId } = req.params;
    if (!movieId) {
        return res.status(400).json({ error: 'movieId required' });
    }

    const sql = 'SELECT views FROM movies WHERE id = ?';
    db.query(sql, [movieId], (err, rows) => {
        if (err) {
            console.error('Error fetching view count:', err);
            return res.status(500).json({ error: 'Failed to fetch view count' });
        }
        res.json({ views: (rows && rows.length > 0) ? rows[0].views : 0 });
    });
});

// ==================== RATING MANAGEMENT ENDPOINTS ====================

// Get user's rating for a movie
app.post('/api/get-user-rating', (req, res) => {
    const { movieId, userId } = req.body;
    if (!movieId || !userId) {
        return res.status(400).json({ error: 'movieId and userId required' });
    }

    const sql = 'SELECT rating FROM ratings WHERE movie_id = ? AND user_id = ? LIMIT 1';
    db.query(sql, [movieId, userId], (err, rows) => {
        if (err) {
            console.error('Error fetching user rating:', err);
            return res.status(500).json({ error: 'Failed to fetch rating' });
        }
        res.json({ rating: (rows && rows.length > 0) ? rows[0].rating : 0 });
    });
});

// Get total number of ratings for a movie
app.get('/api/get-total-ratings/:movieId', (req, res) => {
    const { movieId } = req.params;
    if (!movieId) {
        return res.status(400).json({ error: 'movieId required' });
    }

    const sql = 'SELECT COUNT(*) as total FROM ratings WHERE movie_id = ? AND rating > 0';
    db.query(sql, [movieId], (err, rows) => {
        if (err) {
            console.error('Error fetching total ratings:', err);
            return res.status(500).json({ error: 'Failed to fetch total ratings' });
        }
        res.json({ totalRatings: (rows && rows.length > 0) ? rows[0].total : 0 });
    });
});

// Rate a movie (insert or update)
app.post('/api/rate-movie', (req, res) => {
    const { movieId, userId, rating } = req.body;
    if (!movieId || !userId || rating === undefined || rating === null) {
        return res.status(400).json({ error: 'movieId, userId, and rating required' });
    }

    // Validate rating is between 0 and 5
    const validRating = Math.min(5, Math.max(0, parseInt(rating)));

    // Use INSERT ... ON DUPLICATE KEY UPDATE to insert or update
    const sql = `
        INSERT INTO ratings (movie_id, user_id, rating)
        VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE rating = VALUES(rating)
    `;
    db.query(sql, [movieId, userId, validRating], (err, result) => {
        if (err) {
            console.error('Error saving rating:', err);
            return res.status(500).json({ error: 'Failed to save rating' });
        }

        // Get updated total ratings for this movie
        const countSql = 'SELECT COUNT(*) as total FROM ratings WHERE movie_id = ? AND rating > 0';
        db.query(countSql, [movieId], (countErr, countRows) => {
            if (countErr) {
                console.error('Error fetching updated count:', countErr);
                return res.json({ message: 'Rating saved', rating: validRating });
            }
            res.json({ 
                message: 'Rating saved successfully', 
                rating: validRating,
                totalRatings: (countRows && countRows.length > 0) ? countRows[0].total : 0
            });
        });
    });
});

// ==================== SUBSCRIPTION MANAGEMENT ENDPOINTS ====================

// Update subscription after payment
app.post('/api/subscription/update-subscription', (req, res) => {
    const { email, plan } = req.body;

    console.log('Creating subscription for:', email, 'Plan:', plan);

    if (!email || !plan) {
        return res.status(400).json({ error: 'Email and plan are required' });
    }

    // Get user_id and currency from login table
    const getUserSql = 'SELECT id, currency FROM login WHERE email = ?';
    db.query(getUserSql, [email], (err, users) => {
        if (err) {
            console.error('Error fetching user:', err);
            return res.status(500).json({ error: 'Error fetching user', details: err.message });
        }

        console.log('User found:', users);

        if (users.length === 0) {
            console.log('No user found with email:', email);
            return res.status(404).json({ error: 'User not found' });
        }

        const user_id = users[0].id;
        const userCurrency = users[0].currency || 'USD';

        // Determine plan_id from plan name
        const plan_id = plan.toLowerCase().includes('year') ? 2 : 1;

        // Get plan details from plans table
        const getPlanSql = 'SELECT duration_days FROM plans WHERE id = ?';
        db.query(getPlanSql, [plan_id], (err, plans) => {
            if (err) {
                console.error('Error fetching plan:', err);
                return res.status(500).json({ error: 'Error fetching plan', details: err.message });
            }

            console.log('Plan found:', plans);

            if (plans.length === 0) {
                console.log('No plan found with id:', plan_id);
                return res.status(404).json({ error: 'Plan not found' });
            }

            const subscription_start = new Date();
            let subscription_end = new Date();
            const duration_days = plans[0].duration_days;

            // Calculate end date based on duration_days from plans table
            subscription_end.setDate(subscription_end.getDate() + duration_days);

            // Calculate subscription amount
            let amount = 0;
            const isYearly = plan.toLowerCase().includes('year');
            
            if (userCurrency === 'NGN') {
                amount = isYearly ? 15000 : 1500;
            } else {
                amount = isYearly ? 60 : 6;
            }

            console.log('Subscription amount:', amount, userCurrency);

            const sql = `
                INSERT INTO subscriptions (user_id, plan_id, subscription_start, subscription_end, status, amount, created_at)
                VALUES (?, ?, ?, ?, 'active', ?, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE
                plan_id = VALUES(plan_id),
                subscription_start = VALUES(subscription_start),
                subscription_end = VALUES(subscription_end),
                status = 'active',
                amount = VALUES(amount)
            `;

            console.log('Inserting subscription:', { user_id, plan_id, amount, subscription_start, subscription_end });

            db.query(sql, [user_id, plan_id, subscription_start, subscription_end, amount], (err, data) => {
                if (err) {
                    console.error('Error updating subscription:', err);
                    return res.status(500).json({ error: 'Error updating subscription', details: err.message });
                }

                console.log('Subscription created successfully:', data);

                res.json({
                    message: 'Subscription updated successfully',
                    subscription: { user_id, plan_id, subscription_start, subscription_end, status: 'active' }
                });
            });
        });
    });
});

// Create pending subscription after payment (used to immediately unlock features)
app.post('/api/subscription/create-pending', (req, res) => {
    const { email, plan, reference } = req.body;

    if (!email || !plan || !reference) {
        return res.status(400).json({ error: 'Email, plan, and reference are required' });
    }

    // Prevent duplicate processing by transaction reference
    const checkSql = `
        SELECT id, status FROM subscriptions
        WHERE transaction_reference = ?
    `;

    db.query(checkSql, [reference], (err, existing) => {
        if (err) {
            console.error('Error checking existing subscription:', err);
            return res.status(500).json({ error: 'Database error', details: err.message });
        }

        if (existing && existing.length > 0) {
            console.log('Subscription already exists for reference:', reference);
            return res.json({ message: 'Subscription already exists', subscription: existing[0] });
        }

        // Create a pending subscription record (allows immediate access)
        const getUserSql = 'SELECT id, currency FROM login WHERE email = ?';
        db.query(getUserSql, [email], (err, users) => {
            if (err) {
                console.error('Error fetching user:', err);
                return res.status(500).json({ error: 'Error fetching user', details: err.message });
            }

            if (users.length === 0) {
                return res.status(404).json({ error: 'User not found' });
            }

            const user_id = users[0].id;
            const userCurrency = users[0].currency || 'USD';
            const isYearly = plan.toLowerCase().includes('year');
            const plan_id = isYearly ? 2 : 1;
            const duration_days = isYearly ? 365 : 30;

            const subscription_start = new Date();
            const subscription_end = new Date(subscription_start);
            subscription_end.setDate(subscription_start.getDate() + duration_days);

            // Calculate subscription amount
            let amount = 0;
            
            if (userCurrency === 'NGN') {
                amount = isYearly ? 15000 : 1500;
            } else {
                amount = isYearly ? 60 : 6;
            }

            const insertSql = `
                INSERT INTO subscriptions (user_id, plan_id, subscription_start, subscription_end, status, amount, transaction_reference, created_at)
                VALUES (?, ?, ?, ?, 'pending', ?, ?, NOW())
            `;

            db.query(insertSql, [user_id, plan_id, subscription_start, subscription_end, amount, reference], (err, result) => {
                if (err) {
                    console.error('Error inserting pending subscription:', err);
                    return res.status(500).json({ error: 'Error inserting pending subscription', details: err.message });
                }

                console.log('Pending subscription created:', { user_id, plan_id, amount, reference });

                return res.json({
                    message: 'Pending subscription created',
                    subscription: {
                        user_id,
                        plan_id,
                        subscription_start,
                        subscription_end,
                        status: 'pending',
                        amount,
                        transaction_reference: reference,
                    }
                });
            });
        });
    });
});

// Fetch user's subscription info
app.get('/api/subscription/fetch-subscription', (req, res) => {
    const { email } = req.query;

    console.log('Fetching subscription for:', email);

    if (!email) {
        return res.status(400).json({ error: 'Email is required' });
    }

    // Get user's subscription with plan details
    const sql = `
        SELECT s.id, s.user_id, s.plan_id, s.subscription_start, s.subscription_end, s.status, s.created_at
        FROM subscriptions s
        INNER JOIN login l ON s.user_id = l.id
        WHERE l.email = ?
        ORDER BY s.created_at DESC
        LIMIT 1
    `;

    db.query(sql, [email], (err, data) => {
        if (err) {
            console.error('Error fetching subscription:', err);
            return res.status(500).json({ error: 'Error fetching subscription', details: err.message });
        }

        console.log('Subscription data:', data);

        if (data.length === 0) {
            console.log('No subscription found for:', email);
            return res.json(null);
        }

        // Add plan_name based on plan_id and normalize missing status values
        const sub = data[0];
        sub.plan_name = sub.plan_id === 2 ? 'Yearly' : 'Monthly';

        if (!sub.status || sub.status.trim() === '') {
            const now = new Date();
            const endDate = new Date(sub.subscription_end);
            sub.status = endDate >= now ? 'pending' : 'expired';
            console.log('Normalized blank subscription status to:', sub.status);
        }

        res.json(sub);
    });
});

// Cancel subscription
app.post('/api/subscription/cancel-subscription', (req, res) => {
    const { email } = req.body;

    if (!email) {
        return res.status(400).json({ error: 'Email is required' });
    }

    // Get user_id from email, then cancel subscription
    const getUserSql = 'SELECT id FROM login WHERE email = ?';
    db.query(getUserSql, [email], (err, users) => {
        if (err) {
            console.error('Error fetching user:', err);
            return res.status(500).json({ error: 'Error fetching user', details: err.message });
        }

        if (users.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const user_id = users[0].id;
        const sql = `
            UPDATE subscriptions 
            SET status = 'cancelled'
            WHERE user_id = ?
            LIMIT 1
        `;

        db.query(sql, [user_id], (err, data) => {
            if (err) {
                console.error('Error cancelling subscription:', err);
                return res.status(500).json({ error: 'Error cancelling subscription', details: err.message });
            }

            if (data.affectedRows === 0) {
                return res.status(404).json({ error: 'No subscription found for this user' });
            }

            res.json({ message: 'Subscription cancelled successfully', status: 'cancelled' });
        });
    });
});

// Get all subscription plans
app.get('/api/subscription/plans', (req, res) => {
    const sql = 'SELECT * FROM subscription_plans';
    db.query(sql, (err, plans) => {
        if (err) {
            console.error('Error fetching plans:', err);
            // Return default plans if table doesn't exist
            return res.json([
                { id: 1, name: 'Monthly', price: 9.99, duration: 'month' },
                { id: 2, name: 'Yearly', price: 99.99, duration: 'year' }
            ]);
        }
        res.json(plans);
    });
});

// Debug endpoint: Check if user exists
app.get('/api/debug/user-exists', (req, res) => {
    const { email } = req.query;
    
    if (!email) {
        return res.status(400).json({ error: 'Email is required' });
    }
    
    const sql = 'SELECT id, email, name FROM login WHERE email = ?';
    db.query(sql, [email], (err, data) => {
        if (err) {
            console.error('Error checking user:', err);
            return res.status(500).json({ error: 'Database error', details: err.message });
        }
        
        if (data.length === 0) {
            return res.json({ exists: false, email, message: 'User not found' });
        }
        
        res.json({ exists: true, user: data[0] });
    });
});

// ==================== PAYSTACK WEBHOOK ENDPOINT ====================

// Webhook to handle Paystack payment verification
app.post('/api/webhook/paystack', (req, res) => {

    const timestamp = new Date().toLocaleString();

    console.log('\n' + '='.repeat(70));
    console.log('💰 PAYSTACK WEBHOOK RECEIVED');
    console.log('Timestamp:', timestamp);
    console.log('='.repeat(70));

    const event = req.body;

    console.log('📋 Full Webhook Payload:');
    console.log(JSON.stringify(event, null, 2));

    if (!event || !event.event) {
        console.log('❌ Invalid webhook payload');
        return res.sendStatus(200);
    }

    console.log('\n📌 Event Type:', event.event);

    // Only process successful charges
    if (event.event !== 'charge.success') {
        console.log('ℹ️ Event ignored (not charge.success):', event.event);
        return res.sendStatus(200);
    }

    const reference = event.data?.reference;
    const email = event.data?.customer?.email;
    const amountKobo = event.data?.amount; // Raw amount from Paystack in kobo
    const amountNaira = amountKobo ? (amountKobo / 100) : 0; // Convert kobo to naira
    const metadata = event.data?.metadata || {};
    const customFields = metadata?.custom_fields || [];

    // NEW METADATA-BASED APPROACH: Extract from metadata instead of calculating
    const plan = metadata?.plan || 'monthly';
    const originalCurrency = metadata?.originalCurrency || 'NGN';
    const originalAmount = metadata?.originalAmount || 0;
    const userIdFromMeta = metadata?.userId || null;

    console.log('\n✓ charge.success event detected');
    console.log('👤 Email:', email);
    console.log('💳 Amount from Paystack (kobo):', amountKobo);
    console.log('💳 Amount in Naira:', amountNaira);
    console.log('📌 Reference:', reference);
    console.log('🏷 Extracted Metadata:');
    console.log('   ├─ Plan:', plan);
    console.log('   ├─ Original Currency:', originalCurrency);
    console.log('   ├─ Original Amount:', originalAmount);
    console.log('   └─ User ID:', userIdFromMeta);

    if (!email) {
        console.log('❌ ERROR: Email missing in webhook');
        return res.sendStatus(200);
    }

    if (!reference) {
        console.log('❌ ERROR: Reference missing in webhook');
        return res.sendStatus(200);
    }

    if (!plan || !originalCurrency || originalAmount === null) {
        console.log('❌ ERROR: Missing required metadata (plan, originalCurrency, originalAmount)');
        console.log('   Please ensure frontend sends complete metadata');
        return res.sendStatus(200);
    }

    console.log('✓ All required fields validated');

    // STEP 1: Check if transaction already exists
    const checkSql = `
        SELECT id, status FROM subscriptions
        WHERE transaction_reference = ?
    `;

    db.query(checkSql, [reference], (err, existing) => {

        if (err) {
            console.error('❌ Database error checking transaction:', err.message);
            console.error('Error details:', err);
            return res.sendStatus(200);
        }

        console.log('✓ Transaction check completed. Found:', existing ? existing.length : 0, 'records');

        if (existing && existing.length > 0) {
            console.log('⚠️ Transaction already exists:', reference);
            const existingSub = existing[0];

            // If the subscription is already active, nothing more to do
            if (existingSub.status === 'active') {
                console.log('ℹ️ Subscription already active, skipping');
                return res.sendStatus(200);
            }

            // If the subscription is pending, promote it to active
            if (existingSub.status === 'pending') {
                console.log('🔁 Promoting pending subscription to active');
                // Continue processing to update dates/status below
            } else {
                // Unknown status, proceed anyway
                console.log('ℹ️ Subscription has status:', existingSub.status);
            }
        }

        console.log('✓ Proceeding with subscription creation/update...');

        // STEP 2: Find user by email and get currency
        const getUserSql = `
            SELECT id, currency FROM login WHERE email = ?
        `;

        console.log('🔍 Database: Looking for user with email:', email);

        db.query(getUserSql, [email], (err, users) => {

            if (err) {
                console.error('❌ Database error fetching user:', err.message);
                console.error('Error details:', err);
                return res.sendStatus(200);
            }

            if (!users || users.length === 0) {
                console.log('❌ User not found in login table');
                console.log('   Email searched:', email);
                console.log('   Please verify this email exists in your database');
                return res.sendStatus(200);
            }

            const user_id = users[0].id;
            const userCurrency = users[0].currency || 'USD';
            console.log('✓ User found: ID =', user_id, '| Currency:', userCurrency);

            // STEP 3: Determine plan details
            const isYearly = plan.toLowerCase().includes('year');
            const plan_id = isYearly ? 2 : 1;
            const duration_days = isYearly ? 365 : 30;

            console.log('✓ Plan determined: ID =', plan_id, '| Duration:', duration_days, 'days');

            // STEP 4: Calculate subscription dates
            const startDate = new Date();
            const endDate = new Date();
            endDate.setDate(endDate.getDate() + duration_days);

            const startSQL = startDate.toISOString().slice(0, 19).replace('T', ' ');
            const endSQL = endDate.toISOString().slice(0, 19).replace('T', ' ');

            console.log('📅 Subscription Period:');
            console.log('   Start:', startSQL);
            console.log('   End:', endSQL);
            console.log('\n💾 STORING COMPLETE PAYMENT METADATA:');
            console.log('   amountKobo:', amountKobo);
            console.log('   amountNaira:', amountNaira);
            console.log('   originalCurrency:', originalCurrency);
            console.log('   originalAmount:', originalAmount);
            console.log('   plan:', plan);
            console.log('   reference:', reference);

            // STEP 4: Insert or update subscription
            if (existing && existing.length > 0) {
                // Update pending record to active
                const updateSql = `
                    UPDATE subscriptions
                    SET plan_id = ?, subscription_start = ?, subscription_end = ?, status = 'active', amount = ?, 
                        amountKobo = ?, amountNaira = ?, originalCurrency = ?, originalAmount = ?, plan = ?
                    WHERE transaction_reference = ?
                    LIMIT 1
                `;

                console.log('💾 Updating pending subscription to active...');
                    
                    db.query(updateSql, [plan_id, startSQL, endSQL, amountNaira, amountKobo, amountNaira, originalCurrency, originalAmount, plan, reference], (err, result) => {
                        if (err) {
                            console.error('❌ Error updating subscription:', err.message);
                            console.error('Error details:', err);
                            return res.sendStatus(200);
                        }
                        console.log('✅ SUBSCRIPTION UPDATED TO ACTIVE');
                        console.log('   ✓ User ID:', user_id);
                        console.log('   ✓ Plan:', plan);
                        console.log('   ✓ Amount NGN:', amountNaira);
                        console.log('   ✓ Amount Kobo:', amountKobo);
                        console.log('   ✓ Original Currency:', originalCurrency);
                        console.log('   ✓ Original Amount:', originalAmount);
                        console.log('   ✓ Reference:', reference);
                        console.log('   ✓ Active until:', new Date(endSQL).toLocaleDateString());
                        console.log('   ✓ Rows affected:', result.affectedRows);
                        console.log('='.repeat(70) + '\n');
                        return res.sendStatus(200);
                    });
                } else {
                    const insertSql = `
                        INSERT INTO subscriptions 
                        (user_id, plan_id, subscription_start, subscription_end, status, amount, 
                         amountKobo, amountNaira, originalCurrency, originalAmount, plan,
                         transaction_reference, created_at)
                        VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, NOW())
                    `;

                    console.log('💾 Inserting new subscription...');

                    db.query(insertSql, [user_id, plan_id, startSQL, endSQL, amountNaira, amountKobo, amountNaira, originalCurrency, originalAmount, plan, reference], (err, result) => {
                        if (err) {
                            console.error('❌ Error inserting subscription:', err.message);
                            console.error('   Error code:', err.code);
                            console.error('Error details:', err);
                            return res.sendStatus(200);
                        }

                        console.log('✅ SUBSCRIPTION CREATED SUCCESSFULLY');
                        console.log('   ✓ Subscription ID:', result.insertId);
                        console.log('   ✓ User ID:', user_id);
                        console.log('   ✓ Plan:', plan);
                        console.log('   ✓ Amount NGN:', amountNaira);
                        console.log('   ✓ Amount Kobo:', amountKobo);
                        console.log('   ✓ Original Currency:', originalCurrency);
                        console.log('   ✓ Original Amount:', originalAmount);
                        console.log('   ✓ Reference:', reference);
                        console.log('   ✓ Active until:', new Date(endSQL).toLocaleDateString());

                        console.log('='.repeat(70) + '\n');

                        return res.sendStatus(200);
                    });
                }

        });

    });

});

// ==================== TEST SUBSCRIPTION INSERT ====================
// Endpoint to test if subscriptions can be inserted successfully
app.post('/api/test-subscription-insert', (req, res) => {
    const { email, plan, amount } = req.body;

    if (!email || !plan) {
        return res.status(400).json({ error: 'Email and plan are required' });
    }

    const testAmount = amount || (plan.toLowerCase().includes('year') ? 15000 : 1500);

    console.log('\n' + '='.repeat(70));
    console.log('🧪 TEST: Attempting to insert subscription');
    console.log('   Email:', email);
    console.log('   Plan:', plan);
    console.log('   Amount:', testAmount);
    console.log('='.repeat(70));

    // Get user
    const getUserSql = 'SELECT id FROM login WHERE email = ?';
    db.query(getUserSql, [email], (err, users) => {
        if (err) {
            console.error('❌ Error getting user:', err);
            return res.status(500).json({ error: 'Error getting user', details: err.message });
        }

        if (!users || users.length === 0) {
            console.log('❌ User not found:', email);
            return res.status(404).json({ error: 'User not found' });
        }

        const user_id = users[0].id;
        console.log('✓ User found, ID:', user_id);

        // Get plan
        const getPlanSql = 'SELECT id, duration_days FROM plans WHERE plan_name = ?';
        db.query(getPlanSql, [plan], (err, plans) => {
            if (err) {
                console.error('❌ Error getting plan:', err);
                return res.status(500).json({ error: 'Error getting plan', details: err.message });
            }

            if (!plans || plans.length === 0) {
                console.log('❌ Plan not found:', plan);
                return res.status(404).json({ error: 'Plan not found' });
            }

            const plan_id = plans[0].id;
            const duration_days = plans[0].duration_days;
            console.log('✓ Plan found, ID:', plan_id);

            const startDate = new Date();
            const endDate = new Date();
            endDate.setDate(endDate.getDate() + duration_days);

            const startSQL = startDate.toISOString().slice(0, 19).replace('T', ' ');
            const endSQL = endDate.toISOString().slice(0, 19).replace('T', ' ');
            const reference = 'TEST_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);

            const insertSql = `
                INSERT INTO subscriptions 
                (user_id, plan_id, subscription_start, subscription_end, status, amount, transaction_reference, created_at)
                VALUES (?, ?, ?, ?, 'active', ?, ?, NOW())
            `;

            console.log('📝 Executing INSERT query...');

            db.query(insertSql, [user_id, plan_id, startSQL, endSQL, testAmount, reference], (err, result) => {
                if (err) {
                    console.error('❌ Insert failed:', err.message);
                    console.error('Error code:', err.code);
                    return res.status(500).json({ 
                        error: 'Insert failed', 
                        details: err.message, 
                        code: err.code,
                        sqlState: err.sqlState
                    });
                }

                console.log('✅ Insert successful!');
                console.log('   Subscription ID:', result.insertId);

                res.json({
                    success: true,
                    subscriptionId: result.insertId,
                    message: 'Subscription inserted successfully',
                    data: {
                        user_id,
                        plan_id,
                        amount: testAmount,
                        reference
                    }
                });
            });
        });
    });
});

// ==================== PAYSTACK VERIFICATION ENDPOINT ====================

// Verify payment with webhook status
app.post('/api/verify-payment', (req, res) => {
    const { reference } = req.body;

    if (!reference) {
        return res.status(400).json({ error: 'Reference is required' });
    }

    const checkSql = `
        SELECT s.*, l.email, p.plan_name FROM subscriptions s
        JOIN login l ON s.user_id = l.id
        JOIN plans p ON s.plan_id = p.id
        WHERE s.transaction_reference = ?
    `;

    db.query(checkSql, [reference], (err, result) => {

        if (err) {
            console.error('❌ Database error in verify-payment:', err);
            return res.status(500).json({ error: 'Database error' });
        }

        if (result.length === 0) {
            console.log('⏳ Webhook pending for reference:', reference);
            return res.json({
                status: 'pending',
                message: 'Payment successful - webhook processing...',
                reference: reference,
                warning: 'Webhook has not processed yet. This usually takes 5-30 seconds. The subscription will be created automatically when Paystack confirms the payment.'
            });
        }

        console.log('✅ Subscription verified for reference:', reference);
        return res.json({
            status: 'success',
            message: 'Subscription active',
            subscription: result[0]
        });
    });
});

// ==================== CREATOR PAYMENT ENDPOINTS ====================

// Record a creator payment (e.g., payout or commission)
app.post('/api/creator-payment', (req, res) => {
    const { userId, amount, paymentReference, status } = req.body;

    if (!userId || amount === undefined || !paymentReference) {
        return res.status(400).json({ error: 'userId, amount, and paymentReference are required' });
    }

    const sql = `
        INSERT INTO creator_payments (user_id, amount, payment_reference, status)
        VALUES (?, ?, ?, ?)
    `;

    db.query(sql, [userId, amount, paymentReference, status || 'pending'], (err, result) => {
        if (err) {
            console.error('Error recording creator payment:', err);
            return res.status(500).json({ error: 'Failed to record creator payment' });
        }

        return res.json({
            message: 'Creator payment recorded successfully',
            paymentId: result.insertId,
        });
    });
});

// Get creator payments for a user (with user info)
app.get('/api/creator-payments/:userId', (req, res) => {
    const { userId } = req.params;
    if (!userId) {
        return res.status(400).json({ error: 'userId required' });
    }

    const sql = `
        SELECT 
            cp.id,
            cp.user_id,
            l.name AS user_name,
            cp.amount,
            cp.payment_reference,
            cp.status,
            cp.created_at
        FROM creator_payments cp
        LEFT JOIN login l ON cp.user_id = l.email
        WHERE cp.user_id = ?
        ORDER BY cp.created_at DESC
    `;

    db.query(sql, [userId], (err, results) => {
        if (err) {
            console.error('Error fetching creator payments:', err);
            return res.status(500).json({ error: 'Failed to fetch creator payments' });
        }
        res.json(results);
    });
});

// Get payouts for a user from payouts table
app.get('/api/payouts/:userId', (req, res) => {
    const { userId } = req.params;
    if (!userId) {
        return res.status(400).json({ error: 'userId required' });
    }

    const sql = `
        SELECT \`id\`, \`user_id\`, \`amount\`, \`status\`, \`created_at\` 
        FROM \`payouts\` 
        WHERE \`user_id\` = ?
        ORDER BY \`created_at\` DESC
    `;

    db.query(sql, [userId], (err, results) => {
        if (err) {
            console.error('Error fetching payouts:', err);
            return res.status(500).json({ error: 'Failed to fetch payouts' });
        }
        res.json(results || []);
    });
});

// Create a new payout record
app.post('/api/payouts', (req, res) => {
    const { user_id, amount, status } = req.body;
    
    if (!user_id || amount === undefined) {
        return res.status(400).json({ error: 'user_id and amount are required' });
    }

    const sql = `
        INSERT INTO \`payouts\` (\`user_id\`, \`amount\`, \`status\`)
        VALUES (?, ?, ?)
    `;

    db.query(sql, [user_id, amount, status || 'pending'], (err, result) => {
        if (err) {
            console.error('Error creating payout:', err);
            return res.status(500).json({ error: 'Failed to create payout' });
        }

        res.json({
            message: 'Payout created successfully',
            payoutId: result.insertId,
        });
    });
});

// Webhook-style endpoint for creator payments (logs and records)
app.post('/api/webhook/creator-payment', (req, res) => {
    const timestamp = new Date().toLocaleString();

    console.log('\n' + '='.repeat(70));
    console.log('🎬 CREATOR PAYMENT WEBHOOK RECEIVED');
    console.log('Timestamp:', timestamp);
    console.log('='.repeat(70));

    const payload = req.body;
    console.log('📋 Payload:', JSON.stringify(payload, null, 2));

    const userId = payload.userId || payload.user_id;
    const amount = payload.amount;
    const paymentReference = payload.paymentReference || payload.payment_reference;
    const status = payload.status || 'pending';

    if (!userId || amount === undefined || !paymentReference) {
        console.log('❌ Missing required payment fields');
        return res.status(400).json({ error: 'Missing required fields (userId, amount, paymentReference)' });
    }

    const sql = `
        INSERT INTO creator_payments (user_id, amount, payment_reference, status)
        VALUES (?, ?, ?, ?)
    `;

    db.query(sql, [userId, amount, paymentReference, status], (err, result) => {
        if (err) {
            console.error('❌ Error inserting creator payment:', err);
            return res.status(500).json({ error: 'Failed to record creator payment' });
        }

        console.log('✅ Creator payment recorded:', {
            id: result.insertId,
            userId,
            amount,
            paymentReference,
            status
        });

        return res.json({
            message: 'Creator payment recorded',
            paymentId: result.insertId
        });
    });
});

// ==================== PAYMENT HISTORY ENDPOINT ====================

// Get all payment history
app.get('/api/payment-history', (req, res) => {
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
        JOIN login l ON s.user_id = l.id
        JOIN plans p ON s.plan_id = p.id
        ORDER BY s.created_at DESC
    `;

    db.query(sql, (err, results) => {
        if (err) {
            console.error('Error fetching payment history:', err);
            return res.status(500).json({ error: 'Error fetching payment history' });
        }

        res.json({
            total: results.length,
            payments: results
        });
    });
});

// Get payments for a specific user
app.get('/api/payment-history/:email', (req, res) => {
    const { email } = req.params;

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
        JOIN login l ON s.user_id = l.id
        JOIN plans p ON s.plan_id = p.id
        WHERE l.email = ?
        ORDER BY s.created_at DESC
    `;

    db.query(sql, [email], (err, results) => {
        if (err) {
            console.error('Error fetching payment history:', err);
            return res.status(500).json({ error: 'Error fetching payment history' });
        }

        res.json({
            email,
            total: results.length,
            payments: results
        });
    });
});

// ==================== SERVER START ====================

// Test endpoint: Insert test subscription
app.post('/api/test/insert-subscription', (req, res) => {
    const { user_id, plan_id, reference } = req.body;
    
    if (!user_id || !plan_id) {
        return res.status(400).json({ error: 'user_id and plan_id are required' });
    }

    const sql = `
        INSERT INTO subscriptions
        (user_id, plan_id, subscription_start, subscription_end, status, transaction_reference, created_at)
        VALUES
        (?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 'active', ?, NOW())
    `;

    db.query(sql, [user_id, plan_id, reference || 'test-' + Date.now()], (err, result) => {
        if (err) {
            console.error('❌ Error inserting test subscription:', err.message);
            return res.status(500).json({ 
                error: 'Failed to insert subscription',
                details: err.message 
            });
        }

        console.log('✅ Test subscription inserted successfully');
        res.json({
            status: 'success',
            message: 'Test subscription inserted',
            data: {
                id: result.insertId,
                user_id,
                plan_id,
                reference: reference || 'test-' + Date.now(),
                subscription_start: new Date().toLocaleString(),
                subscription_end: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleString(),
                status: 'active'
            }
        });
    });
});

// Comments API
app.get('/api/comments/:movieId', (req, res) => {
  const movieId = req.params.movieId;
  db.query(`
    SELECT 
      mc.id,
      mc.user_id,
      mc.movie_id,
      mc.comment,
      mc.created_at,
      l.name,
      l.avatar
    FROM movie_comments mc
    LEFT JOIN login l ON mc.user_id = l.email
    WHERE mc.movie_id = ? 
    ORDER BY mc.created_at DESC
  `, [movieId], (err, results) => {
    if (err) {
      console.error('Error fetching comments:', err);
      return res.status(500).json({ error: 'Failed to fetch comments' });
    }
    res.json(results);
  });
});

app.post('/api/comments', (req, res) => {
  const { id, user_id, movie_id, comment } = req.body;
  if (!id || !user_id || !movie_id || !comment) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  db.query(
    'INSERT INTO movie_comments (id, user_id, movie_id, comment) VALUES (?, ?, ?, ?)',
    [id, user_id, movie_id, comment],
    (err) => {
      if (err) {
        console.error('Error inserting comment:', err);
        return res.status(500).json({ error: 'Failed to save comment' });
      }
      res.json({ message: 'Comment saved' });
    }
  );
});

// ADMIN DASHBOARD ENDPOINT
app.get('/api/admin-dashboard', (req, res) => {
  const dashboardData = {
    users: [],
    creators: [],
    recentActivity: []
  };

  // TOTAL USERS
  db.query("SELECT COUNT(*) AS totalUsers FROM login", (err, users) => {
    if (err) {
      console.error('Error fetching total users:', err);
      dashboardData.totalUsers = 0;
    } else {
      dashboardData.totalUsers = users[0].totalUsers;
    }

    // TOTAL MOVIES
    db.query("SELECT COUNT(*) AS totalMovies FROM movies", (err, movies) => {
      if (err) {
        console.error('Error fetching total movies:', err);
        dashboardData.totalMovies = 0;
      } else {
        dashboardData.totalMovies = movies[0].totalMovies;
      }

      // TOTAL VIEWS
      db.query("SELECT SUM(views) AS totalViews FROM movies", (err, views) => {
        if (err) {
          console.error('Error fetching total views:', err);
          dashboardData.totalViews = 0;
        } else {
          dashboardData.totalViews = views[0].totalViews || 0;
        }

        // TOTAL REVENUE
        db.query("SELECT SUM(amount) AS totalRevenue FROM payments", (err, revenue) => {
          if (err) {
            console.error('Error fetching total revenue:', err);
            dashboardData.totalRevenue = 0;
          } else {
            dashboardData.totalRevenue = revenue[0].totalRevenue || 0;
          }

          // CREATORS DATA - from movies table with user_id to get email
          db.query(`
            SELECT 
              m.uploader,
              l.email,
              COUNT(DISTINCT m.id) AS totalMovies,
              COALESCE(SUM(m.views), 0) AS totalViews,
              COALESCE(SUM(CASE WHEN cp.status = 'completed' THEN cp.amount ELSE 0 END), 0) AS earnings,
              CASE WHEN SUM(CASE WHEN cp.status = 'completed' THEN cp.amount ELSE 0 END) > 0 THEN 1 ELSE 0 END AS monetized,
              MAX(m.created_at) AS lastUploadDate
            FROM movies m
            LEFT JOIN login l ON l.id = m.user_id
            LEFT JOIN creator_payments cp ON m.user_id = cp.user_id
            WHERE m.uploader IS NOT NULL AND m.uploader != ''
            GROUP BY m.uploader, m.user_id, l.email
            ORDER BY SUM(m.views) DESC
            LIMIT 20
          `, (err, creators) => {
            if (err) {
              console.error('Error fetching creators data:', err);
              dashboardData.creators = [];
            } else {
              dashboardData.creators = creators || [];
            }

            // USERS DATA - Get all users from login table
            console.log('[DEBUG] Starting users query...');
            db.query(`
              SELECT 
                id,
                name,
                email,
                phone,
                profession,
                country,
                currency,
                role,
                avatar,
                description,
                COALESCE(is_active, 1) AS isActive
              FROM login
              ORDER BY name ASC
              LIMIT 100
            `, (err, usersData) => {
              if (err) {
                console.error('[ERROR] Users query failed:', err);
                dashboardData.users = [];
              } else {
                console.log('[DEBUG] Users query returned:', usersData.length, 'rows');
                dashboardData.users = usersData || [];
              }

              // RECENT ACTIVITY - return empty array if table doesn't exist
              db.query(`
                SELECT id, type, message, user_name, created_at FROM activity 
                ORDER BY created_at DESC 
                LIMIT 5
              `, (err, activity) => {
                if (err) {
                  console.error('Error fetching recent activity:', err);
                  dashboardData.recentActivity = [];
                } else {
                  dashboardData.recentActivity = activity || [];
                }

                const fs = require('fs');
                const debugText = `Dashboard Response - Keys: ${Object.keys(dashboardData).join(', ')} | Users: ${dashboardData.users ? dashboardData.users.length : 'undefined'}`;
                fs.appendFileSync('dashboard-debug.log', debugText + '\n');
                
                res.json(dashboardData);
              });
            });
          });
        });
      });
    });
  });
});

// SUBSCRIPTION REVENUE ENDPOINT - Calculate total subscription revenue
app.get('/api/admin-subscription-revenue', (req, res) => {
  try {
    console.log('📊 [ENDPOINT] Fetching subscription revenue...');
    
    // Simple fallback response
    const sendResponse = (data) => {
      try {
        res.set('Content-Type', 'application/json');
        res.status(200).json(data);
      } catch (err) {
        console.error('🔴 Error sending response:', err);
        res.status(500).json({ totalRevenue: 0, subscriptionCount: 0, exchangeRate: 1600 });
      }
    };

    // Fetch all active subscriptions with user currency info
    const query = `
      SELECT 
        s.id,
        s.user_id,
        s.plan_id,
        s.status,
        s.subscription_start,
        s.subscription_end,
        COALESCE(l.currency, 'USD') AS currency,
        COALESCE(p.plan_name, 'unknown') AS plan_name,
        COALESCE(p.duration_days, 30) AS duration_days
      FROM subscriptions s
      INNER JOIN login l ON s.user_id = l.id
      LEFT JOIN plans p ON s.plan_id = p.id
      WHERE s.status = 'active'
      LIMIT 10000
    `;

    db.query(query, async (err, subscriptions) => {
      try {
        if (err) {
          console.error('🔴 DB Error:', err.message);
          console.error('🔴 Error code:', err.code);
          
          return sendResponse({
            totalRevenue: 0,
            subscriptionCount: 0,
            exchangeRate: 1600,
            subscriptions: [],
            dbError: err.message
          });
        }

        console.log(`✅ Found ${subscriptions ? subscriptions.length : 0} active subscriptions`);

        if (!subscriptions || subscriptions.length === 0) {
          return sendResponse({
            totalRevenue: 0,
            subscriptionCount: 0,
            exchangeRate: 1600,
            subscriptions: []
          });
        }

        // Get live USD to NGN exchange rate
        let exchangeRate = 1600; // Default fallback rate
        try {
          const response = await axios.get('https://api.exchangerate-api.com/v4/latest/USD');
          if (response.data && response.data.rates && response.data.rates.NGN) {
            exchangeRate = response.data.rates.NGN;
            console.log('📊 Exchange rate:', exchangeRate);
          }
        } catch (axiosErr) {
          console.warn('⚠️ Could not fetch exchange rate, using:', exchangeRate);
        }

        // Calculate revenue for each subscription
        let totalRevenue = 0;
        
        subscriptions.forEach(sub => {
          try {
            let amount = 0;
            const planName = String(sub.plan_name || 'unknown').toLowerCase();
            const currency = String(sub.currency || 'USD').toUpperCase();
            const durationDays = parseInt(sub.duration_days) || 30;

            // Determine pricing based on currency and plan type
            if (currency === 'NGN') {
              // Nigerian pricing
              if (planName.includes('monthly') || durationDays <= 31) {
                amount = 1500;
              } else {
                amount = 15000; // Yearly
              }
            } else {
              // International pricing (convert to NGN)
              if (planName.includes('monthly') || durationDays <= 31) {
                amount = 6 * exchangeRate; // $6 monthly
              } else {
                amount = 60 * exchangeRate; // $60 yearly
              }
            }

            totalRevenue += amount;
            console.log(`💰 Sub ${sub.id}: ${currency} ${planName} (${durationDays}d) - ₦${amount.toFixed(2)}`);
          } catch (subErr) {
            console.warn(`⚠️ Error processing subscription ${sub.id}:`, subErr.message);
          }
        });

        return sendResponse({
          totalRevenue: Math.round(totalRevenue),
          subscriptionCount: subscriptions.length,
          exchangeRate: parseFloat(exchangeRate.toFixed(2)),
          subscriptions: []
        });
      } catch (queryErr) {
        console.error('🔴 Unexpected error in query callback:', queryErr);
        return sendResponse({
          totalRevenue: 0,
          subscriptionCount: 0,
          exchangeRate: 1600,
          error: queryErr.message
        });
      }
    });
  } catch (topErr) {
    console.error('🔴 Top-level error:', topErr);
    res.set('Content-Type', 'application/json');
    res.status(200).json({ 
      totalRevenue: 0, 
      subscriptionCount: 0, 
      exchangeRate: 1600,
      error: topErr.message 
    });
  }
});

// CREATOR PAYMENTS ENDPOINT
app.get('/api/creator-payments', (req, res) => {
  db.query(`
    SELECT 
      cp.id, 
      cp.user_id, 
      cp.amount, 
      cp.payment_reference, 
      cp.status, 
      cp.created_at,
      login.name AS user_name,
      login.email AS user_email
    FROM creator_payments cp
    LEFT JOIN login ON cp.user_id = login.id
    ORDER BY cp.created_at DESC
  `, (err, payments) => {
    if (err) {
      console.error('Error fetching creator payments:', err);
      return res.status(500).json({ error: 'Failed to fetch creator payments' });
    }
    res.json({ payments: payments || [] });
  });
});

// ADMIN MOVIES ENDPOINT
app.get('/api/admin-movies', (req, res) => {
  db.query(`
    SELECT 
      id, 
      title, 
      description, 
      category, 
      uploader, 
      video_url, 
      video_key, 
      trailer_url, 
      trailer_key, 
      thumbnail_url, 
      thumbnail_key, 
      hls_url,
      hls_trailer_url,
      rating,
      rating_count,
      views, 
      created_at, 
      user_id
    FROM movies
    ORDER BY created_at DESC
    LIMIT 100
  `, (err, movies) => {
    if (err) {
      console.error('Error fetching movies:', err);
      return res.status(500).json({ error: 'Failed to fetch movies' });
    }
    res.json({ movies: movies || [] });
  });
});


// ADMIN LOGIN ENDPOINT
app.post('/api/admin-login', (req, res) => {
  const { email, password } = req.body;

  // Validate inputs
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  // Query admin user (check if user is admin)
  db.query(
    `SELECT id, name, email, password, role FROM login WHERE email = ?`,
    [email],
    async (err, results) => {
      if (err) {
        console.error('Database error:', err);
        return res.status(500).json({ error: 'An error occurred during login' });
      }

      if (results.length === 0) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const user = results[0];

      // Check if user is admin
      if (!user.role || user.role.toLowerCase() !== 'admin') {
        return res.status(403).json({ error: 'You do not have admin access' });
      }

      // Verify password
      try {
        const passwordMatch = await bcrypt.compare(password, user.password);

        if (!passwordMatch) {
          return res.status(401).json({ error: 'Invalid email or password' });
        }

        // Generate JWT token
        const token = jwt.sign(
          { userId: user.id, email: user.email, role: 'admin' },
          JWT_SECRET,
          { expiresIn: '24h' }
        );

        // Return success with token
        res.json({
          message: 'Admin login successful',
          token,
          admin: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
          },
        });
      } catch (error) {
        console.error('Password comparison error:', error);
        return res.status(500).json({ error: 'An error occurred during login' });
      }
    }
  );
});

// ADMIN VERIFICATION MIDDLEWARE (Optional - for protecting admin routes)
const verifyAdminToken = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'No token provided' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid token' });
  }
};

// DELETE MOVIE ENDPOINT is implemented in backend/s3UploadRouter.js and handles deletion by movie id.

app.listen(8081, () => {
    console.log('Server is running on port 8081');
});