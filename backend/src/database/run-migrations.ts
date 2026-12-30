import 'reflect-metadata';
import dataSource from '../data-source';

async function main() {
  await dataSource.initialize();
  const applied = await dataSource.runMigrations({ transaction: 'none' });
  console.log(`[migrations] applied=${applied.length}`);
  await dataSource.destroy();
}

main().catch((err) => {
  console.error('[migrations] failed', err);
  process.exit(1);
});