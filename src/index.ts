import { Client, GatewayIntentBits, Partials } from 'discord.js';
import { Bot } from './bot.ts';
import { getDB } from './db.ts';
import { token } from './env.ts';
import { hookLog } from './log.ts';

import { autoroleModule } from './modules/autorole.ts';
import { etcModule } from './modules/etc.ts';
import { handbookModule } from './modules/handbook.ts';
import { modModule } from './modules/mod.ts';
import { playgroundModule } from './modules/playground.ts';
import { repModule } from './modules/rep.ts';
// import { twoslashModule } from './modules/twoslash.ts';
import { snippetModule } from './modules/snippet.ts';
import { helpForumModule } from './modules/helpForum.ts';

const client = new Client({
	partials: [
		Partials.Reaction,
		Partials.Message,
		Partials.User,
		Partials.Channel,
	],
	allowedMentions: {
		parse: ['users', 'roles'],
	},
	intents: [
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.GuildMessageReactions,
		GatewayIntentBits.DirectMessages,
	],
}).setMaxListeners(Infinity);

getDB().then(() => client.login(token));

client.on('clientReady', async c => {
	const bot = new Bot(c);
	console.log(`Logged in as ${c.user.tag}`);
	await hookLog(c);

	for (const mod of [
		autoroleModule,
		etcModule,
		helpForumModule,
		playgroundModule,
		repModule,
		// twoslashModule,
		snippetModule,
		handbookModule,
		modModule,
	]) {
		await mod(bot);
	}
	await bot.deployCommands();
});

client.on('error', error => {
	console.error(error);
});

if (process.env.NODE_ENV === 'production') {
	process.on('unhandledRejection', e => {
		console.error('Unhandled rejection', e);
	});
}
