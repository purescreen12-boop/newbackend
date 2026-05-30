const AWS = require('aws-sdk');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const s3 = new AWS.S3({
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    region: process.env.AWS_REGION
});

function uploadMetadataToS3(meta, groupKey, callback) {
    const fileContent = Buffer.from(JSON.stringify(meta, null, 2));
    const params = {
        Bucket: process.env.S3_BUCKET_NAME,
        Key: `metadata/${groupKey}.json`,
        Body: fileContent,
        ContentType: 'application/json',
        ACL: 'private'
    };
    s3.upload(params, function(err, data) {
        callback(err, data);
    });
}

module.exports = { uploadMetadataToS3 };