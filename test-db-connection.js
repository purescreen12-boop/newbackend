require('dotenv').config({ path: '.env' });
const mysql = require('mysql');

const db = mysql.createPool({
  connectionLimit: 5,
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'gospelscreen'
});

console.log('Testing database connection...');
console.log('Host:', process.env.DB_HOST || 'localhost');
console.log('User:', process.env.DB_USER || 'root');
console.log('Database:', process.env.DB_NAME || 'gospelscreen');

db.getConnection((err, connection) => {
  if (err) {
    console.error('❌ Connection failed:', err.message);
    process.exit(1);
  }

  console.log('✅ Connection successful!');

  connection.query('SELECT 1', (queryErr) => {
    if (queryErr) {
      console.error('❌ Query failed:', queryErr.message);
      connection.release();
      process.exit(1);
    }

    console.log('✅ Query successful!');

    // Test creating movies table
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

    connection.query(createTableSql, (tableErr) => {
      if (tableErr) {
        console.error('❌ Table creation/check failed:', tableErr.message);
        connection.release();
        process.exit(1);
      }

      console.log('✅ Movies table is ready!');

      // List existing tables
      connection.query("SHOW TABLES", (listErr, tables) => {
        if (listErr) {
          console.error('❌ Table listing failed:', listErr.message);
          connection.release();
          process.exit(1);
        }

        console.log('✅ Available tables:');
        tables.forEach(table => {
          const tableName = Object.values(table)[0];
          console.log(`   - ${tableName}`);
        });

        connection.release();
        console.log('\n✅ Database is properly configured!');
        process.exit(0);
      });
    });
  });
});
