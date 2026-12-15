const path = require('path');
const fs = require('fs');
const { Sequelize } = require('sequelize');

// DB_DIALECT: sqlite | mysql | postgres (any case). If it is missing but DB_NAME/DB_HOST
// are set (e.g. Hostinger), MySQL is used automatically.
const raw = (process.env.DB_DIALECT || '').trim().toLowerCase().replace('mariadb', 'mysql');
const dialect = raw || (process.env.DB_NAME || process.env.DB_HOST ? 'mysql' : 'sqlite');
const env = k => (process.env[k] || '').trim().replace(/^["']|["']$/g, ''); // ignore stray quotes/spaces
console.log(`[db] using ${dialect}${dialect === 'sqlite' ? '' : ` → ${env('DB_USER')}@${env('DB_HOST') || 'localhost'}/${env('DB_NAME')}`}`);
if (dialect === 'sqlite' && process.env.NODE_ENV === 'production') console.warn('[db] WARNING: SQLite in production – set DB_DIALECT=mysql and DB_* variables.');
let sequelize;

if (dialect === 'sqlite') {
  try { require.resolve('sqlite3'); } catch (e) {
    console.error('[db] sqlite3 is not installed. For local testing run: npm run setup. On a live server set DB_DIALECT=mysql.');
  }
  const storage = path.resolve(process.env.DB_STORAGE || './data/ffl.sqlite');
  fs.mkdirSync(path.dirname(storage), { recursive: true });
  sequelize = new Sequelize({ dialect, storage, logging: false });
} else {
  sequelize = new Sequelize(env('DB_NAME'), env('DB_USER'), env('DB_PASS'), {
    host: env('DB_HOST') || 'localhost',
    port: Number(env('DB_PORT')) || (dialect === 'postgres' ? 5432 : 3306),
    dialect,
    logging: false,
    define: dialect === 'mysql' ? { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' } : undefined,
    dialectOptions: dialect === 'mysql' ? { charset: 'utf8mb4' } : undefined,
    pool: { max: 10, min: 0, idle: 10000 }
  });
}

sequelize.dialectName = dialect;
module.exports = sequelize;
