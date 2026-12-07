import { DataSource } from 'typeorm';
import { dbUrl } from './env.ts';
import { Rep } from './entities/Rep.ts';
import { HelpThread } from './entities/HelpThread.ts';
import { Snippet } from './entities/Snippet.ts';

let db: DataSource | undefined;
export async function getDB() {
	if (db) return db;

	// Require ssl in production
	const extraOpts =
		process.env.NODE_ENV === 'production'
			? {
					ssl: true,
					extra: {
						ssl: {
							rejectUnauthorized: false,
						},
					},
				}
			: {};

	db = new DataSource({
		type: 'postgres',
		url: dbUrl,
		synchronize: true,
		logging: false,
		entities: [Rep, HelpThread, Snippet],
		...extraOpts,
	});
	await db.initialize();
	console.log('Connected to DB');
	return db;
}
