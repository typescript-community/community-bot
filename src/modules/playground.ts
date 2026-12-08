import {
	ApplicationCommandOptionType,
	ApplicationCommandType,
	EmbedBuilder,
} from 'discord.js';
import lz from 'lz-string';
import { TS_BLUE } from '../env.ts';
import { matchPlaygroundLink } from '../util/codeBlocks.ts';
import { Bot } from '../bot.ts';

const PLAYGROUND_BASE = 'https://www.typescriptlang.org/play/#code/';
const PLAYGROUND_BASE_V2 = 'https://www.typescriptlang.org/play/v2/#code/';

export async function playgroundModule(bot: Bot) {
	bot.registerCommand({
		type: ApplicationCommandType.ChatInput,
		name: 'playground',
		description: 'Shorten a TypeScript playground link',
		options: [
			{
				name: 'code',
				description: 'The typescript code for the playground link',
				type: ApplicationCommandOptionType.String,
				required: true,
			},
		],
		async listener(interaction) {
			const code = interaction.options.getString('code', true);

			let v1Link: string | undefined;
			let v2Link: string;

			const pgLink = matchPlaygroundLink(code);
			if (pgLink) {
				if (pgLink.isV2) {
					v2Link = PLAYGROUND_BASE_V2 + 'v2/' + pgLink.code;

					// Try to also make a V1 playground link if this is a simple single file playground
					// This won't include compiler options, but is probably better than nothing.
					const pgState = JSON.parse(
						lz.decompressFromEncodedURIComponent(pgLink.code),
					);
					if (pgState.version === 2) {
						const files = Object.keys(pgState.files);
						const sourceFile = files.find(
							file => !file.endsWith('tsconfig.json'),
						);
						if (sourceFile) {
							v1Link =
								PLAYGROUND_BASE +
								lz.compressToEncodedURIComponent(
									pgState.files[sourceFile],
								);
						}
					}
				} else {
					v1Link = PLAYGROUND_BASE + pgLink.code;
					v2Link = PLAYGROUND_BASE_V2 + pgLink.code;
				}
			} else {
				const compressed = lz.compressToEncodedURIComponent(code);
				v1Link = PLAYGROUND_BASE + compressed;
				v2Link = PLAYGROUND_BASE_V2 + compressed;
			}

			const lines: string[] = [];
			if (v1Link) {
				lines.push(`[V1 Playground](${v1Link})`);
			}
			lines.push(`[V2 Playground](${v2Link})`);

			const embed = new EmbedBuilder()
				.setAuthor({
					name: interaction.user.displayName,
					iconURL: interaction.user.avatarURL() ?? undefined,
				})
				.setDescription(lines.join('\n'))
				.setColor(TS_BLUE);
			await interaction.reply({ embeds: [embed] });
		},
	});

	// We used to be able to auto shorten playground links, but unfortunately this isn't supported
	// anymore since Discord blocks us listening to messageCreate due to the server size.
	// Take a look at git history here if you want to bring something similar back.
}
