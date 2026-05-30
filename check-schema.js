const mysql = require('mysql');

const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'gospelscreen'
});

db.connect((err) => {
    if (err) {
        console.error('❌ Database connection failed:', err.message);
        return;
    }
    console.log('✅ Database connected\n');

    // Check subscriptions table structure
    const schemaSql = `
        SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY, COLUMN_DEFAULT
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'gospelscreen'
        AND TABLE_NAME = 'subscriptions'
        ORDER BY ORDINAL_POSITION
    `;

    db.query(schemaSql, (err, columns) => {
        if (err) {
            console.error('❌ Schema query error:', err.message);
            db.end();
            return;
        }

        console.log('📊 SUBSCRIPTIONS TABLE SCHEMA:\n');
        console.log('Column Name'.padEnd(25) + 'Type'.padEnd(25) + 'Nullable'.padEnd(12) + 'Key');
        console.log('-'.repeat(80));
        
        columns.forEach(col => {
            console.log(
                col.COLUMN_NAME.padEnd(25) + 
                col.COLUMN_TYPE.padEnd(25) + 
                (col.IS_NULLABLE === 'YES' ? 'YES' : 'NO').padEnd(12) + 
                (col.COLUMN_KEY || 'N/A')
            );
        });

        console.log('\n✅ If columns are named "start" and "end", update the INSERT query');
        console.log('✅ If columns are named "subscription_start" and "subscription_end", schema is correct\n');

        db.end();
    });
});
