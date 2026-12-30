import 'reflect-metadata';
import dataSource from '../data-source';

async function main() {
  await dataSource.initialize();

  // Aiven enforces sql_require_primary_key=ON, but TypeORM creates
  // typeorm_metadata without a primary key. Pre-create it with an id PK
  // so TypeORM skips its own PK-less CREATE TABLE statement.
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS \`typeorm_metadata\` (
      \`id\` int NOT NULL AUTO_INCREMENT,
      \`type\` varchar(255) NOT NULL,
      \`database\` varchar(255) NULL,
      \`schema\` varchar(255) NULL,
      \`table\` varchar(255) NULL,
      \`name\` varchar(255) NULL,
      \`value\` text NULL,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB
  `);

  const applied = await dataSource.runMigrations({ transaction: 'none' });
  console.log(`[migrations] applied=${applied.length}`);
  await dataSource.destroy();
}

main().catch((err) => {
  console.error('[migrations] failed', err);
  process.exit(1);
});