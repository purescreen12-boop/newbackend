require('dotenv').config({ path: '.env' });
const mysql = require('mysql');

const db = mysql.createPool({
  connectionLimit: 5,
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'gospelscreen'
});

console.log('Checking and adding missing columns to movies table...');

const columnsToAdd = [
  { name: 'hls_url', type: 'LONGTEXT', exists: false },
  { name: 'hls_trailer_url', type: 'LONGTEXT', exists: false }
];

db.getConnection((err, connection) => {
  if (err) {
    console.error('❌ Connection failed:', err.message);
    process.exit(1);
  }

  // Check which columns exist
  connection.query(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'movies'",
    [process.env.DB_NAME || 'gospelscreen'],
    (err, columns) => {
      if (err) {
        console.error('❌ Column check failed:', err.message);
        connection.release();
        process.exit(1);
      }

      const existingColumnNames = columns.map(c => c.COLUMN_NAME);
      console.log('Existing columns:', existingColumnNames);

      const columnsNeeded = columnsToAdd.filter(col => !existingColumnNames.includes(col.name));
      
      if (columnsNeeded.length === 0) {
        console.log('✅ All required columns already exist!');
        connection.release();
        process.exit(0);
      }

      console.log('Columns to add:', columnsNeeded.map(c => c.name));

      // Add missing columns
      const alterStatements = columnsNeeded.map(col => 
        `ALTER TABLE movies ADD COLUMN ${col.name} ${col.type} NULL`
      );

      let completed = 0;
      columnsNeeded.forEach((col, index) => {
        connection.query(alterStatements[index], (alterErr) => {
          if (alterErr) {
            console.error(`❌ Failed to add column ${col.name}:`, alterErr.message);
            if (completed === columnsNeeded.length - 1) {
              connection.release();
              process.exit(1);
            }
            return;
          }

          completed++;
          console.log(`✅ Added column ${col.name}`);

          if (completed === columnsNeeded.length) {
            console.log('✅ All missing columns added successfully!');
            connection.release();
            process.exit(0);
          }
        });
      });
    }
  );
});
