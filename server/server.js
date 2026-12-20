require("dotenv").config({ quiet: true });
const mysql = require("mysql2/promise");
const app = require("./app");
const { sequelize } = require("./models");

const PORT = process.env.PORT || 5000;

// Creates the database if it does not exist yet. Sequelize can only connect to an existing
// database, so this uses a plain mysql2 connection without selecting a database.
async function createDatabaseIfMissing() {
  const { DB_HOST = "localhost", DB_PORT = 3306, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
  if (!DB_NAME || !/^\w+$/.test(DB_NAME)) {
    throw new Error("DB_NAME must be set and contain only letters, digits and '_'");
  }

  const conn = await mysql.createConnection({
    host: DB_HOST,
    port: Number(DB_PORT),
    user: DB_USER,
    password: DB_PASSWORD,
  });
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await conn.end();
  }
}

async function start() {
  try {
    await createDatabaseIfMissing();
    await sequelize.authenticate();
    await sequelize.sync(); // creates missing tables; existing tables and data are left as they are
    console.log("MySQL connected, database and tables ready");
  } catch (err) {
    console.error("Database setup failed:", err.message);
    console.error("Check the DB_* settings in .env.");
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

start();
