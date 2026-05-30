require('dotenv').config({ path: '.env' });
const mysql = require('mysql');
const { randomUUID } = require('crypto');

const db = mysql.createPool({
  connectionLimit: 5,
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'gospelscreen'
});

const movieId = randomUUID();
const now = new Date();
const created_at = now.toISOString().slice(0, 19).replace('T', ' ');

const sql = `INSERT INTO movies (id, title, description, category, uploader, user_id, video_url, video_key, trailer_url, trailer_key, thumbnail_url, thumbnail_key, hls_url, hls_trailer_url, views, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

const values = [
  movieId,
  'Test Movie Title',
  'Test Description',
  'Gospel Drama',
  'Test Uploader',
  'test@example.com',
  'https://example.s3.region.amazonaws.com/movies/test.mp4',
  'movies/test.mp4',
  'https://example.s3.region.amazonaws.com/trailers/test.mp4',
  'trailers/test.mp4',
  'https://example.s3.region.amazonaws.com/thumbnails/test.jpg',
  'thumbnails/test.jpg',
  'https://example.s3.region.amazonaws.com/hls/test/playlist.m3u8',
  'https://example.s3.region.amazonaws.com/hls/test-trailer/playlist.m3u8',
  0,
  created_at
];

console.log('Testing database insert...');
console.log('MovieID:', movieId);
console.log('Created at:', created_at);

db.getConnection((err, connection) => {
  if (err) {
    console.error('❌ Connection failed:', err.message);
    process.exit(1);
  }

  console.log('✅ Connection successful');

  connection.query(sql, values, (insertErr, result) => {
    if (insertErr) {
      console.error('❌ Insert failed:', insertErr.message);
      console.error('SQL:', sql);
      console.error('Values:', values);
      connection.release();
      process.exit(1);
    }

    console.log('✅ Insert successful!');
    console.log('Affected rows:', result.affectedRows);
    console.log('Insert ID:', result.insertId);

    // Verify the record was inserted
    connection.query('SELECT * FROM movies WHERE id = ?', [movieId], (selectErr, rows) => {
      if (selectErr) {
        console.error('❌ Select failed:', selectErr.message);
        connection.release();
        process.exit(1);
      }

      if (rows && rows.length > 0) {
        console.log('✅ Record verified!');
        console.log('Record:', rows[0]);
      } else {
        console.error('❌ Record not found after insert');
      }

      connection.release();
      process.exit(0);
    });
  });
});
