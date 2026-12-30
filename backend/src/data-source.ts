import 'reflect-metadata';
import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';
import * as fs from 'fs';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const sslEnabled = (process.env.MYSQL_SSL ?? '').toLowerCase() === 'true';
const caPath = process.env.MYSQL_SSL_CA_PATH;
const ssl = sslEnabled
  ? caPath && fs.existsSync(caPath)
    ? { rejectUnauthorized: true, ca: fs.readFileSync(caPath) }
    : { rejectUnauthorized: false }
  : undefined;

export default new DataSource({
  type: 'mysql',
  host: process.env.MYSQL_HOST ?? '127.0.0.1',
  port: Number(process.env.MYSQL_PORT ?? 3306),
  username: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  timezone: 'Z',
  entities: [path.join(__dirname, '**/*.entity{.ts,.js}')],
  migrations: [path.join(__dirname, 'database/migrations/*{.ts,.js}')],
  extra: {
    allowPublicKeyRetrieval: true,
    connectionLimit: Number(process.env.MYSQL_CONNECTION_LIMIT ?? 10),
    ...(ssl ? { ssl } : {}),
  },
});