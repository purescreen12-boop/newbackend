const result = require("dotenv").config({ path: ".env" });

if (result.error) {
  console.error("Dotenv Error:", result.error);
} else {
  console.log("Dotenv parsed successfully:", result.parsed);
}
console.log(process.env);

console.log('AWS_ACCESS_KEY:', process.env.AWS_ACCESS_KEY_ID ? 'set' : 'not set');
console.log('S3_BUCKET_NAME:', process.env.S3_BUCKET_NAME);
console.log('AWS_REGION:', process.env.AWS_REGION);
console.log('CLOUDFRONT_DOMAIN:', process.env.CLOUDFRONT_DOMAIN);
console.log('CLOUDFRONT_KEY_ID:', process.env.CLOUDFRONT_KEY_ID ? 'set' : 'not set');

const express = require("express");
const AWS = require("aws-sdk");
const mysql = require("mysql");
const { randomUUID } = require('crypto');
const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");
const multer = require("multer");
const https = require("https");
const http = require("http");


// MySQL connection (adjust as needed)
const db = mysql.createPool({
  connectionLimit: 10,
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'gospelscreen'
});

const router = express.Router();

// Configure multer for temporary video storage
const videoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, 'uploads', 'temp');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.random().toString(36).substring(7);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const videoUpload = multer({
  storage: videoStorage,
  limits: { fileSize: 15 * 1024 * 1024 * 1024 }, // 15GB limit
  fileFilter: (req, file, cb) => {
    const videoTypes = ['video/mp4', 'video/x-matroska', 'video/quicktime', 'video/x-msvideo'];
    if (videoTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid video format. Supported: MP4, MKV, MOV, AVI'));
    }
  }
});

// Helper function to download file from URL
function downloadFile(url, destPath) {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http;
    const file = fs.createWriteStream(destPath);
    protocol.get(url, (response) => {
      response.pipe(file);
      file.on('finish', () => {
        file.close();
        resolve(destPath);
      });
    }).on('error', (err) => {
      fs.unlink(destPath, () => {}); // Delete on error
      reject(err);
    });
  });
}

// Helper function to convert video to HLS format
function convertToHLS(inputPath, outputDir, movieId) {
  return new Promise((resolve, reject) => {
    const outputPath = path.join(outputDir, 'playlist.m3u8');
    
    // Ensure output directory exists
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const command = `ffmpeg -i "${inputPath}" -c:v libx264 -preset medium -crf 23 -c:a aac -b:a 128k -hls_time 10 -hls_list_size 0 -hls_segment_filename "${path.join(outputDir, 'segment_%03d.ts')}" "${outputPath}"`;

    console.log(`Converting video ${movieId} to HLS format...`);
    exec(command, { maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        console.error(`HLS conversion error for ${movieId}:`, error);
        reject(new Error(`HLS conversion failed: ${error.message}`));
        return;
      }
      
      // Post-process the manifest to ensure relative paths
      try {
        let manifestContent = fs.readFileSync(outputPath, 'utf-8');
        
        // Replace absolute paths with relative paths
        manifestContent = manifestContent.replace(/[\\/][^\\/ ]+[\\/]*segment_/g, 'segment_');
        
        // Ensure proper formatting
        const lines = manifestContent.split('\n');
        const processedLines = lines.map(line => {
          if (line.includes('segment_') && !line.startsWith('#')) {
            // Make sure it's just the filename
            return path.basename(line.trim());
          }
          return line;
        });
        
        fs.writeFileSync(outputPath, processedLines.join('\n'));
      } catch (e) {
        console.warn('Warning processing manifest file:', e.message);
      }
      
      console.log(`HLS conversion completed for ${movieId}`);
      resolve(outputPath);
    });
  });
}

function slugifyFilename(filename) {
  const parts = filename.split('.');
  if (parts.length === 1) {
    // No extension
    return filename
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim();
  }
  const ext = parts.pop();
  const name = parts.join('.');
  const slugified = name
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
  return `${slugified}.${ext}`;
}

function getCloudFrontUrl(key) {
  if (!key) return '';
  const cloudfrontDomain = process.env.CLOUDFRONT_DOMAIN;
  const bucket = process.env.S3_BUCKET_NAME;
  const region = process.env.AWS_REGION;
  if (cloudfrontDomain) {
    return `https://${cloudfrontDomain}/${key}`;
  }
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
}

const s3 = new AWS.S3({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION,
  signatureVersion: 'v4',
});

// Helper function to upload entire folder to S3 (IMPROVED VERSION)
async function uploadFolderToS3(folderPath, s3Prefix = 'hls') {
  const bucket = process.env.S3_BUCKET_NAME; // Fixed: was AWS_BUCKET_NAME
  const region = process.env.AWS_REGION;
  const files = fs.readdirSync(folderPath);
  const uploadedFiles = [];
  const uploadPromises = [];

  console.log(`Starting upload of ${files.length} files from ${folderPath}`);

  for (const file of files) {
    const filePath = path.join(folderPath, file);

    // Skip if not a file
    if (!fs.statSync(filePath).isFile()) continue;

    const s3Key = `${s3Prefix}/${path.basename(folderPath)}/${file}`;
    const fileContent = fs.readFileSync(filePath);
    const contentType = file.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/MP2T';

    const uploadPromise = new Promise((resolve, reject) => {
      const params = {
        Bucket: bucket,
        Key: s3Key,
        Body: fileContent,
        ContentType: contentType,
        ACL: 'public-read', // Make files publicly accessible
        CacheControl: 'max-age=3600', // Cache for 1 hour
        Metadata: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        }
      };

      s3.upload(params, (err, data) => {
        if (err) {
          console.error(`Upload failed for ${file}:`, err);
          reject(err);
        } else {
          const fileUrl = getCloudFrontUrl(s3Key);
          uploadedFiles.push({
            file,
            key: s3Key,
            url: fileUrl,
          });
          resolve();
        }
      });
    });

    uploadPromises.push(uploadPromise);
  }

  await Promise.all(uploadPromises);
  return uploadedFiles;
}

// Setup CORS configuration for S3 bucket
router.post("/setup-s3-cors", (req, res) => {
  const corsParams = {
    Bucket: process.env.S3_BUCKET_NAME,
    CORSConfiguration: {
      CORSRules: [
        {
          AllowedOrigins: ['*'],
          AllowedMethods: ['GET', 'HEAD', 'PUT', 'POST', 'DELETE', 'OPTIONS'],
          AllowedHeaders: ['*'],
          ExposeHeaders: ['ETag', 'x-amz-version-id'],
          MaxAgeSeconds: 3000
        }
      ]
    }
  };

  s3.putBucketCors(corsParams, (err, data) => {
    if (err) {
      console.error('CORS setup error:', err);
      return res.status(500).json({ error: 'Failed to setup CORS' });
    }
    res.json({ message: 'S3 CORS configuration updated successfully' });
  });
});

// Get current S3 CORS configuration
router.get("/get-s3-cors", (req, res) => {
  s3.getBucketCors({ Bucket: process.env.S3_BUCKET_NAME }, (err, data) => {
    if (err) {
      console.error('Error getting CORS config:', err);
      return res.status(500).json({ error: 'Failed to get CORS configuration' });
    }
    res.json(data);
  });
});

router.post("/get-presigned-urls", (req, res) => {
  try {
    console.log('AWS_ACCESS_KEY_ID:', process.env.AWS_ACCESS_KEY_ID ? 'set' : 'not set');
    console.log('S3_BUCKET_NAME:', process.env.S3_BUCKET_NAME);
    console.log('AWS_REGION:', process.env.AWS_REGION);
    console.log('S3_BUCKET_NAME value:', `"${process.env.S3_BUCKET_NAME}"`);
    const { movieName, movieType, trailerName, trailerType, thumbnailName, thumbnailType } = req.body;

    const bucket = process.env.S3_BUCKET_NAME;
    const region = process.env.AWS_REGION;
    const movieId = randomUUID();
    const urls = {};

    // Generate presigned URL for movie
    if (movieName) {
      const movieKey = `movies/${movieId}-${slugifyFilename(movieName)}`;
      const movieCommand = s3.getSignedUrl('putObject', {
        Bucket: bucket,
        Key: movieKey,
        ContentType: movieType || 'application/octet-stream',
        Expires: 3600 // 1 hour
      });
      urls.movie = {
        uploadUrl: movieCommand,
        fileUrl: getCloudFrontUrl(movieKey),
        key: movieKey
      };
    }

    // Generate presigned URL for trailer
    if (trailerName) {
      const trailerKey = `trailers/${movieId}-${slugifyFilename(trailerName)}`;
      const trailerCommand = s3.getSignedUrl('putObject', {
        Bucket: bucket,
        Key: trailerKey,
        ContentType: trailerType || 'application/octet-stream',
        Expires: 3600 // 1 hour
      });
      urls.trailer = {
        uploadUrl: trailerCommand,
        fileUrl: getCloudFrontUrl(trailerKey),
        key: trailerKey
      };
    }

    // Generate presigned URL for thumbnail
    if (thumbnailName) {
      const thumbnailKey = `thumbnails/${movieId}-${slugifyFilename(thumbnailName)}`;
      const thumbnailCommand = s3.getSignedUrl('putObject', {
        Bucket: bucket,
        Key: thumbnailKey,
        ContentType: thumbnailType || 'application/octet-stream',
        Expires: 3600 // 1 hour
      });
      urls.thumbnail = {
        uploadUrl: thumbnailCommand,
        fileUrl: getCloudFrontUrl(thumbnailKey),
        key: thumbnailKey
      };
    }

    res.json({ ...urls, movieId });
  } catch (error) {
    console.error('Error generating presigned URLs:', error);
    res.status(500).json({ error: 'Failed to generate presigned URLs' });
  }
});

// Upload and convert video to HLS format (FIXED VERSION)
router.post("/upload-video", videoUpload.single("video"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No video file uploaded" });
    }

    const inputPath = req.file.path;
    const movieId = req.body.movieId || randomUUID();
    const outputFolder = path.join(__dirname, 'hls', movieId);

    // Ensure output directory exists
    if (!fs.existsSync(outputFolder)) {
      fs.mkdirSync(outputFolder, { recursive: true });
    }

    const outputPath = path.join(outputFolder, 'index.m3u8');

    // Single-line command (no newlines)
    const command = `ffmpeg -i "${inputPath}" -c:v libx264 -c:a aac -hls_time 10 -hls_list_size 0 -f hls "${outputPath}"`;

    console.log(`Converting video ${movieId} to HLS...`);

    // Wait for conversion to complete
    await new Promise((resolve, reject) => {
      exec(command, { maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
        if (error) {
          console.error(`FFmpeg error for ${movieId}:`, error);
          reject(new Error(`Conversion failed: ${error.message}`));
          return;
        }
        console.log(`HLS conversion completed for ${movieId}`);
        resolve();
      });
    });

    // Upload all HLS files to S3 using the improved function
    const uploadedFiles = await uploadFolderToS3(outputFolder, `hls/${movieId}`);

    // Cleanup local files
    fs.rmSync(outputFolder, { recursive: true, force: true });
    fs.unlinkSync(inputPath);

    const playlistUrl = uploadedFiles.find(f => f.file === 'index.m3u8')?.url || '';

    res.json({
      message: "Video converted and uploaded to HLS successfully",
      movieId,
      hlsUrl: playlistUrl,
      files: uploadedFiles
    });

  } catch (error) {
    console.error("HLS upload error:", error);
    
    // Cleanup on error
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    
    res.status(500).json({ error: error.message || "HLS conversion failed" });
  }
});

// Database health check endpoint
router.get("/db-health", (req, res) => {
  db.getConnection((connErr, connection) => {
    if (connErr) {
      console.error('Database connection pool error:', connErr);
      return res.status(500).json({ 
        status: 'error',
        message: 'Database connection failed',
        error: connErr.message
      });
    }

    connection.query('SELECT 1', (err) => {
      connection.release();
      
      if (err) {
        console.error('Database query error:', err);
        return res.status(500).json({ 
          status: 'error',
          message: 'Database query failed',
          error: err.message
        });
      }

      res.json({ 
        status: 'ok',
        message: 'Database connection is healthy',
        database: process.env.DB_NAME || 'gospelscreen',
        host: process.env.DB_HOST || 'localhost'
      });
    });
  });
});

router.post("/finalize-upload", (req, res) => {

  const { title, description, category, uploader, userId, video_url, trailer_url, thumbnail_url, movieId: requestedMovieId, hls_url, hls_trailer_url, hls_key } = req.body;
  
  // Validate required fields
  if (!title || !requestedMovieId) {
    return res.status(400).json({ 
      error: 'Missing required fields',
      details: `title: ${title ? 'ok' : 'missing'}, movieId: ${requestedMovieId ? 'ok' : 'missing'}`
    });
  }

  // Format date for MySQL
  const now = new Date();
  const created_at = now.toISOString().slice(0, 19).replace('T', ' '); // MySQL format: YYYY-MM-DD HH:MM:SS
  const views = 0;

  // Helper to build CloudFront URL from an S3 key
  function toCloudFrontUrl(key) {
    if (!key) return '';
    const cloudfrontDomain = process.env.CLOUDFRONT_DOMAIN;
    if (cloudfrontDomain) {
      return `https://${cloudfrontDomain}/${key}`;
    }
    const bucket = process.env.S3_BUCKET_NAME;
    const region = process.env.AWS_REGION;
    return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
  }

  // Extract S3 key from a URL or CloudFront URL
  function extractS3Key(url) {
    if (!url) return '';

    try {
      const parsed = new URL(url);
      const path = parsed.pathname.replace(/^\/+/, '');
      const match = path.match(/(movies\/.+|trailers\/.+|thumbnails\/.+|hls\/.+)$/);
      return match ? match[1] : path;
    } catch (err) {
      const match = url.match(/(movies\/.+|trailers\/.+|thumbnails\/.+|hls\/.+)$/);
      return match ? match[1] : url;
    }
  }

  const movieKey = extractS3Key(video_url);
  const trailerKey = extractS3Key(trailer_url);
  const thumbnailKey = extractS3Key(thumbnail_url);
  const hlsUrlKey = extractS3Key(hls_url);
  const hlsTrailerKey = extractS3Key(hls_trailer_url);

  const safeVideoUrl = movieKey ? toCloudFrontUrl(movieKey) : '';
  const safeTrailerUrl = trailerKey ? toCloudFrontUrl(trailerKey) : '';
  const safeThumbnailUrl = thumbnailKey ? toCloudFrontUrl(thumbnailKey) : '';
  const safeHlsUrl = hlsUrlKey ? toCloudFrontUrl(hlsUrlKey) : '';
  const safeHlsTrailerUrl = hlsTrailerKey ? toCloudFrontUrl(hlsTrailerKey) : '';

  console.log('Finalize upload requestedMovieId:', requestedMovieId);

  // Ensure movies table exists before insert
  const createTableSql = `
    CREATE TABLE IF NOT EXISTS movies (
      id VARCHAR(255) PRIMARY KEY,
      title VARCHAR(500) NOT NULL,
      description LONGTEXT,
      category VARCHAR(100),
      uploader VARCHAR(255),
      user_id VARCHAR(255),
      video_url LONGTEXT,
      video_key VARCHAR(500),
      trailer_url LONGTEXT,
      trailer_key VARCHAR(500),
      thumbnail_url LONGTEXT,
      thumbnail_key VARCHAR(500),
      hls_url LONGTEXT,
      hls_trailer_url LONGTEXT,
      views INT DEFAULT 0,
      created_at DATETIME,
      INDEX idx_user_id (user_id),
      INDEX idx_created_at (created_at)
    )
  `;

  db.query(createTableSql, (createErr) => {
    if (createErr) {
      console.warn('Warning creating movies table (may already exist):', createErr.message);
    }

    // Now perform the insert
    const sql = `INSERT INTO movies (id, title, description, category, uploader, user_id, video_url, video_key, trailer_url, trailer_key, thumbnail_url, thumbnail_key, hls_url, hls_trailer_url, views, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const values = [requestedMovieId, title, description, category, uploader, userId || null, safeVideoUrl, movieKey, safeTrailerUrl, trailerKey, safeThumbnailUrl, thumbnailKey, safeHlsUrl, safeHlsTrailerUrl, views, created_at];

    db.query(sql, values, (err, result) => {
      if (err) {
        console.error('DB Insert Error:', err);
        console.error('Failed SQL:', sql);
        console.error('Values:', {
          movieId: requestedMovieId,
          title: title,
          category: category,
          uploader: uploader,
          userId: userId,
          created_at: created_at
        });
        return res.status(500).json({ 
          error: 'DB insert failed',
          details: process.env.NODE_ENV === 'development' ? err.message : 'Unable to save movie'
        });
      }

      // Fetch the inserted movie record to return to the client
      db.query('SELECT * FROM movies WHERE id = ?', [requestedMovieId], (fetchErr, rows) => {
        if (fetchErr) {
          console.error('DB Fetch Error:', fetchErr);
          return res.status(500).json({ error: 'DB fetch failed after insert' });
        }
        if (!rows || rows.length === 0) {
          return res.status(404).json({ error: 'Inserted movie not found' });
        }
        const movie = rows[0];

        // Log both the requested ID and the stored ID so you can compare them in the backend logs
        console.log('Requested movieId:', requestedMovieId, 'Stored movie.id:', movie.id);

        // Log activity for the upload
        const activityMessage = `New movie uploaded: "${title}"`;
        
        // Ensure activity table exists
        const createActivityTableSql = `
          CREATE TABLE IF NOT EXISTS activity (
            id INT AUTO_INCREMENT PRIMARY KEY,
            type VARCHAR(50),
            message LONGTEXT,
            user_name VARCHAR(255),
            created_at DATETIME,
            INDEX idx_type (type),
            INDEX idx_created_at (created_at)
          )
        `;
        
        db.query(createActivityTableSql, (createActivityErr) => {
          if (createActivityErr) {
            console.warn('Warning creating activity table:', createActivityErr.message);
          }
          
          const activityQuery = `INSERT INTO activity (type, message, user_name, created_at) VALUES (?, ?, ?, ?)`;
          const activityValues = ['upload', activityMessage, uploader, created_at];
          
          db.query(activityQuery, activityValues, (activityErr) => {
            if (activityErr) {
              console.error('Failed to log activity:', activityErr);
              // Don't fail the upload if activity logging fails
            } else {
              console.log('Activity logged successfully');
            }

            res.json({
              message: 'Upload finalized and DB insert successful',
              requestedMovieId,
              storedMovieId: movie.id,
              movie: {
                id: movie.id.toString(),
                title: movie.title,
                description: movie.description,
                category: movie.category,
                uploader: movie.uploader,
                thumbnail: movie.thumbnail_url || '',
                fullMovieUrl: movie.video_url || '',
                trailerUrl: movie.trailer_url || '',
                hlsPlaybackUrl: movie.hls_url || '',
                hlsTrailerUrl: movie.hls_trailer_url || '',
                views: movie.views || 0,
                year: movie.created_at ? new Date(movie.created_at).getFullYear() : new Date().getFullYear(),
                duration: movie.duration || '',
                rating: movie.rating || 0,
                ratingCount: movie.rating_count || 0,
                cast: movie.cast ? movie.cast.split(',') : []
              }
            });
          });
        });
      });
    });
  });
});

router.post("/ensure-hls-schema", (req, res) => {
  const checkColumnsSql = `
    SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS 
    WHERE TABLE_SCHEMA = ? 
    AND TABLE_NAME = 'movies' 
    AND COLUMN_NAME IN ('hls_url', 'hls_key', 'hls_trailer_url')
  `;

  db.query(checkColumnsSql, [process.env.DB_NAME || 'gospelscreen'], (err, results) => {
    if (err) {
      console.error('Schema check error:', err);
      return res.status(500).json({ error: 'Schema check failed' });
    }

    const existingColumns = results.map(row => row.COLUMN_NAME);
    const columnsToAdd = [];

    if (!existingColumns.includes('hls_url')) {
      columnsToAdd.push('ALTER TABLE movies ADD COLUMN hls_url VARCHAR(2048) DEFAULT ""');
    }
    if (!existingColumns.includes('hls_key')) {
      columnsToAdd.push('ALTER TABLE movies ADD COLUMN hls_key VARCHAR(255) DEFAULT ""');
    }
    if (!existingColumns.includes('hls_trailer_url')) {
      columnsToAdd.push('ALTER TABLE movies ADD COLUMN hls_trailer_url VARCHAR(2048) DEFAULT ""');
    }

    if (columnsToAdd.length === 0) {
      return res.json({ message: 'HLS schema already up to date' });
    }

    // Execute all ALTER TABLE statements
    let completed = 0;
    columnsToAdd.forEach(sql => {
      db.query(sql, (err) => {
        if (err && !err.message.includes('already exists')) {
          console.error('Error adding column:', err);
        } else {
          completed++;
          if (completed === columnsToAdd.length) {
            res.json({ message: 'HLS schema updated successfully', columnsAdded: columnsToAdd.length });
          }
        }
      });
    });
  });
});

// Convert S3 video to HLS format
router.post("/convert-s3-to-hls", async (req, res) => {
  try {
    const { movieId, videoUrl } = req.body;

    if (!movieId || !videoUrl) {
      return res.status(400).json({ error: "movieId and videoUrl are required" });
    }

    console.log(`Starting HLS conversion for S3 video: ${videoUrl}`);

    // Download video from S3/URL
    const dlDir = path.join(__dirname, 'downloads', movieId);
    if (!fs.existsSync(dlDir)) {
      fs.mkdirSync(dlDir, { recursive: true });
    }

    const downloadedPath = path.join(dlDir, 'video.mp4');
    await downloadFile(videoUrl, downloadedPath);

    // Convert to HLS
    const hlsOutputDir = path.join(__dirname, 'hls', movieId);
    const hlsPlaylistPath = await convertToHLS(downloadedPath, hlsOutputDir, movieId);

    // Upload HLS files to S3
    const bucket = process.env.S3_BUCKET_NAME;
    const region = process.env.AWS_REGION;
    let playlistS3Key = '';

    const files = fs.readdirSync(hlsOutputDir);
    for (const file of files) {
      const filePath = path.join(hlsOutputDir, file);
      const s3Key = `hls/${movieId}/${file}`;
      const fileContent = fs.readFileSync(filePath);
      const contentType = file.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/MP2T';

      await new Promise((resolve, reject) => {
        s3.putObject({
          Bucket: bucket,
          Key: s3Key,
          Body: fileContent,
          ContentType: contentType,
          CacheControl: 'max-age=3600',
          ACL: 'public-read',
          Metadata: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          }
        }, (err, data) => {
          if (err) {
            console.error(`Error uploading ${file} to S3:`, err);
            reject(err);
          } else {
            if (file === 'playlist.m3u8') {
              playlistS3Key = s3Key;
            }
            resolve();
          }
        });
      });
    }

    // Update database with HLS URL
    const hlsUrl = `https://${bucket}.s3.${region}.amazonaws.com/${playlistS3Key}`;
    const updateSql = 'UPDATE movies SET hls_url = ?, hls_key = ? WHERE id = ?';
    db.query(updateSql, [hlsUrl, playlistS3Key, movieId], (err) => {
      if (err) {
        console.error('Error updating movie with HLS URL:', err);
        return res.status(500).json({ error: 'Failed to update database' });
      }

      // Cleanup
      fs.rmSync(hlsOutputDir, { recursive: true, force: true });
      fs.rmSync(dlDir, { recursive: true, force: true });

      res.json({
        message: "Video converted to HLS successfully",
        movieId,
        hlsUrl,
        hlsKey: playlistS3Key
      });
    });
  } catch (error) {
    console.error("S3 to HLS conversion error:", error);
    res.status(500).json({ error: error.message || "HLS conversion failed" });
  }
});
// Delete movie endpoint - deletes from S3 and database by movie id
router.delete("/delete-movie/:id", (req, res) => {
  const movieId = req.params.id;

  if (!movieId) {
    return res.status(400).json({ error: 'Movie ID is required' });
  }

  db.query(
    'SELECT video_key, trailer_key, thumbnail_key, hls_key FROM movies WHERE id = ?',
    [movieId],
    (err, results) => {
      if (err) {
        console.error('Error fetching movie:', err);
        return res.status(500).json({ error: 'Database error' });
      }

      if (!results || results.length === 0) {
        console.log('Movie not found with ID:', movieId);
        return res.status(404).json({ error: 'Movie not found' });
      }

      const { video_key, trailer_key, thumbnail_key, hls_key } = results[0];
      const objectsToDelete = [video_key, trailer_key, thumbnail_key].filter(Boolean).map((Key) => ({ Key }));
      const hlsPrefix = hls_key && hls_key.includes('/') ? hls_key.replace(/\/[^/]*$/, '/') : hls_key;

      const deleteMovieRow = () => {
        db.query('DELETE FROM movies WHERE id = ?', [movieId], (deleteErr, deleteResult) => {
          if (deleteErr) {
            console.error('Error deleting movie from database:', deleteErr);
            return res.status(500).json({ error: 'Failed to delete movie from database' });
          }

          if (deleteResult.affectedRows === 0) {
            return res.status(404).json({ error: 'Movie not found' });
          }

          db.query('DELETE FROM movie_comments WHERE movie_id = ?', [movieId], (commentErr) => {
            if (commentErr) {
              console.warn('Warning: Could not delete comments for movie:', commentErr.message);
            }
          });

          db.query('DELETE FROM ratings WHERE movie_id = ?', [movieId], (ratingErr) => {
            if (ratingErr) {
              console.warn('Warning: Could not delete ratings for movie:', ratingErr.message);
            }
          });

          db.query('DELETE FROM movie_views WHERE movie_id = ?', [movieId], (viewErr) => {
            if (viewErr) {
              console.warn('Warning: Could not delete views for movie:', viewErr.message);
            }
          });

          console.log('✅ Movie deleted successfully:', movieId);
          return res.json({ message: 'Movie deleted successfully', deletedMovieId: movieId });
        });
      };

      const performS3Delete = (objects) => {
        if (!process.env.S3_BUCKET_NAME || objects.length === 0) {
          return deleteMovieRow();
        }

        const params = {
          Bucket: process.env.S3_BUCKET_NAME,
          Delete: {
            Objects: objects
          }
        };

        const deleteFromS3 = () => {
          s3.deleteObjects(params, (deleteErr, data) => {
            if (deleteErr) {
              console.warn('S3 delete failed, continuing with DB delete:', deleteErr);
              return deleteMovieRow();
            }

            console.log('S3 objects deleted:', data?.Deleted || []);
            deleteMovieRow();
          });
        };

        if (hls_key) {
          s3.listObjects({ Bucket: process.env.S3_BUCKET_NAME, Prefix: hlsPrefix }, (listErr, data) => {
            if (!listErr && data && Array.isArray(data.Contents)) {
              data.Contents.forEach((obj) => {
                if (!params.Delete.Objects.find((existing) => existing.Key === obj.Key)) {
                  params.Delete.Objects.push({ Key: obj.Key });
                }
              });
            }
            deleteFromS3();
          });
        } else {
          deleteFromS3();
        }
      };

      performS3Delete(objectsToDelete);
    }
  );
});

module.exports = router;
