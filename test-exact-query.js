const mysql = require('mysql');

const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'gospelscreen'
});

db.connect((err) => {
    if (err) {
        console.error('Connection failed:', err);
        return;
    }
    
    console.log('Connected! Testing exact SQL...');
    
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
    `, (err, results) => {
        if (err) {
            console.error('SQL Error:', err.message);
            console.error('SQL:', err.sql);
        } else {
            console.log('Success! Rows returned:', results.length);
            if (results.length > 0) {
                console.log('First row:', results[0]);
            }
        }
        db.end();
    });
});
