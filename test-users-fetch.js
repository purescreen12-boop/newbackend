const mysql = require('mysql');

const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'gospelscreen'
});

db.connect((err) => {
    if (err) throw err;

    console.log('\n=== Test Users Query ===');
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
            console.error('Query error:', err);
        } else {
            console.log('Users found:', results.length);
            console.table(results);
        }
        db.end();
    });
});
