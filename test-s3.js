const AWS = require('aws-sdk');
const multer = require('multer');
const multerS3 = require('multer-s3');
require('dotenv').config();

// Configure AWS
const s3 = new AWS.S3({
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    region: process.env.AWS_REGION
});

// Test S3 connection
s3.listBuckets((err, data) => {
    if (err) {
        console.error('❌ S3 Connection Failed:', err.message);
        process.exit(1);
    }

    console.log('✅ S3 Connection Successful!');
    console.log('📦 Available buckets:', data.Buckets.map(b => b.Name));

    // Check if our bucket exists
    const bucketExists = data.Buckets.some(b => b.Name === process.env.S3_BUCKET_NAME);
    if (bucketExists) {
        console.log('🎯 Target bucket found:', process.env.S3_BUCKET_NAME);
        console.log('🚀 S3 upload configuration is ready!');
    } else {
        console.log('⚠️  Target bucket not found:', process.env.S3_BUCKET_NAME);
        console.log('📝 Make sure the bucket exists and the name is correct in .env');
    }

    process.exit(0);
});