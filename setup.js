// One-step setup: node setup.js  (or: npm run setup)
// 1) creates .env from .env.example if missing
// 2) makes sure the sqlite3 driver is built (new npm versions skip its install script)
// 3) creates tables + demo data
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = __dirname;
const run = cmd => execSync(cmd, { cwd: root, stdio: 'inherit', shell: true });

console.log('\n== French for Littles v1 – setup ==\n');

if (!fs.existsSync(path.join(root, '.env'))) {
  fs.copyFileSync(path.join(root, '.env.example'), path.join(root, '.env'));
  console.log('✔ .env created from .env.example');
} else console.log('✔ .env already exists');

require('dotenv').config({ path: path.join(root, '.env') });

if (!fs.existsSync(path.join(root, 'node_modules'))) {
  console.log('… installing packages (first time)');
  run('npm install');
}

if ((process.env.DB_DIALECT || 'sqlite') === 'sqlite') {
  let ok = false;
  try { require('sqlite3'); ok = true; } catch (e) { /* not built yet */ }
  if (!ok) {
    console.log('… installing sqlite3 driver (local testing only, not used on the live server)');
    try { run('npm install sqlite3 --no-save --foreground-scripts'); } catch (e) { /* try below */ }
    try { delete require.cache[require.resolve('sqlite3')]; require('sqlite3'); ok = true; } catch (e) { ok = false; }
  }
  if (!ok) {
    console.log('\n✖ sqlite3 could not be built on this PC.');
    console.log('  Easy fix: use MySQL (XAMPP / Hostinger). In .env set:');
    console.log('  DB_DIALECT=mysql  DB_HOST=localhost  DB_NAME=ffl  DB_USER=root  DB_PASS=');
    console.log('  create database "ffl" in phpMyAdmin, then run: npm run setup\n');
    process.exit(1);
  }
  console.log('✔ sqlite3 driver ready');
}

const reset = process.argv.includes('--reset');
run(`node src/seed.js${reset ? ' --reset' : ''}`);
console.log('\n✔ Setup finished. Start the site with:  npm start   → http://localhost:3000\n');
