import {
	ApplicationCommandOptionType,
	ApplicationCommandType,
	ChatInputCommandInteraction,
	ComponentType,
	EmbedBuilder,
	Message,
	MessageFlags,
	ModalSubmitInteraction,
	PermissionFlagsBits,
	TextInputStyle,
	User,
} from 'discord.js';
import { Snippet } from '../entities/Snippet.ts';
import { BLOCKQUOTE_GREY } from '../env.ts';
import { Bot } from '../bot.ts';

// // https://stackoverflow.com/a/3809435
const LINK_REGEX =
	/https?:\/\/(www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)/;

export function snippetModule(bot: Bot) {
	bot.registerCommand({
		type: ApplicationCommandType.ChatInput,
		description: 'Snippet',
		name: 'snippet',
		options: [
			{
				type: ApplicationCommandOptionType.Subcommand,
				name: 'use',
				description: 'Use a snippet',
				options: [
					{
						type: ApplicationCommandOptionType.String,
						name: 'id',
						description: 'The id of the snippet to use',
						autocomplete: true,
						required: true,
					},
				],
			},
			{
				type: ApplicationCommandOptionType.Subcommand,
				name: 'delete',
				description: 'Delete a snippet you own',
				options: [
					{
						type: ApplicationCommandOptionType.String,
						name: 'id',
						description: 'The id of the snippet to delete',
						autocomplete: true,
						required: true,
					},
				],
			},
		],
		async autocomplete(interaction) {
			const focusedOption = interaction.options.getFocused(true);
			if (focusedOption.name === 'id') {
				const matches = await interpretSpecifier(
					interaction.user,
					`%${focusedOption.value}%`,
					25,
				);

				await interaction.respond(
					matches.map(snippet => ({
						name: `${snippet.id} (${snippet.uses} uses)`,
						value: snippet.id,
					})),
				);
			}
		},
		async listener(interaction) {
			switch (interaction.options.getSubcommand(true)) {
				case 'delete':
					return deleteSnippet(interaction);
				case 'use':
					return useSnippet(interaction);
			}
		},
	});

	bot.registerCommand({
		type: ApplicationCommandType.Message,
		name: 'Create Snippet',
		async listener(interaction) {
			await interaction.showModal({
				title: 'Set a name for the snippet',
				customId: `modal-${interaction.id}`,
				components: [
					{
						type: ComponentType.Label,
						label: "The snippet's id",
						// @ts-expect-error discord.js has wrong types for label
						component: {
							type: ComponentType.TextInput,
							customId: 'id',
							style: TextInputStyle.Short,
							minLength: 1,
						},
					},
				],
			});
			try {
				const modalInteraction = await interaction.awaitModalSubmit({
					filter: int => int.customId === `modal-${interaction.id}`,
					time: 60_000,
				});
				await create(
					interaction.targetMessage,
					modalInteraction,
					false,
				);
			} catch (err) {
				// Modal was aborted, ignore
			}
		},
	});

	bot.registerCommand({
		type: ApplicationCommandType.Message,
		name: 'Create Global Snippet',
		defaultMemberPermissions: PermissionFlagsBits.ManageMessages,
		async listener(interaction) {
			await interaction.showModal({
				title: 'Set a name for the snippet',
				customId: `modal-${interaction.id}`,
				components: [
					{
						type: ComponentType.Label,
						label: "The snippet's id",
						// @ts-expect-error discord.js has wrong types for label
						component: {
							type: ComponentType.TextInput,
							customId: 'id',
							style: TextInputStyle.Short,
							minLength: 1,
						},
					},
				],
			});
			try {
				const modalInteraction = await interaction.awaitModalSubmit({
					filter: int => int.customId === `modal-${interaction.id}`,
					time: 60_000,
				});
				await create(interaction.targetMessage, modalInteraction, true);
			} catch (err) {
				// Modal was aborted, ignore
			}
		},
	});

	async function useSnippet(
		interaction: ChatInputCommandInteraction<'cached'>,
	) {
		await interaction.deferReply();
		const command = interaction.options.getString('id', true);

		if (command.includes('*') && !command.includes(':')) return;

		const [match] = await interpretSpecifier(interaction.user, command, 1);

		if (!match) return;

		// We already know there's a snippet under this id from the search
		const snippet = (await Snippet.findOneBy({ id: match.id }))!;

		await addSnippetUses(match.id);

		if (snippet.content) {
			await interaction.editReply(snippet.content);
			return;
		}

		const owner = await bot.client.users.fetch(snippet.owner);
		const embed = new EmbedBuilder({
			...snippet,
			// image is in an incompatible format, so we have to set it later
			image: undefined,
		});
		if (match.id.includes(':'))
			embed.setAuthor({
				name: owner.tag,
				iconURL: owner.displayAvatarURL(),
			});
		if (snippet.image) embed.setImage(snippet.image);
		await interaction.editReply({ embeds: [embed] });
	}

	async function create(
		sourceMessage: Message<true>,
		interaction: ModalSubmitInteraction<'cached'>,
		global: boolean,
	) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		const name = interaction.fields.getTextInputValue('id');

		const id = global
			? `${sanitizeIdPart(name)}`
			: `${sanitizeIdPart(interaction.user.username)}:${sanitizeIdPart(
					name,
				)}`;
		const existingSnippet = await Snippet.findOneBy({ id });

		if (
			!bot.isMod(interaction.member) &&
			existingSnippet &&
			existingSnippet.owner !== interaction.user.id
		) {
			await interaction.editReply(
				":x: Cannot edit another user's snippet",
			);
			return;
		}

		const title = `\`${id}\`: `;
		const base = {
			id,
			uses: existingSnippet?.uses ?? 0,
			owner: interaction.user.id,
			title,
		};
		let data: Partial<Snippet> | undefined;

		const description = sourceMessage.content;
		const referencedEmbed = sourceMessage.embeds[0];

		if (LINK_REGEX.exec(description)?.[0] === description)
			data = {
				...base,
				content: description,
			};
		else if (description)
			data = {
				...base,
				description,
				color: parseInt(BLOCKQUOTE_GREY.slice(1), 16),
			};
		else if (referencedEmbed)
			data = {
				...base,
				title: title + (referencedEmbed.title || ''),
				description: referencedEmbed.description!,
				color: referencedEmbed.color!,
				image: referencedEmbed.image?.url,
				url: referencedEmbed.url!,
			};

		if (!data) {
			await interaction.editReply(
				':x: Cannot generate a snippet from that message',
			);
			return;
		}

		await existingSnippet?.remove();
		await Snippet.create(data).save();
		const verb = existingSnippet ? 'Edited' : 'Created';
		await interaction.editReply(
			`:white_check_mark: ${verb} snippet \`${id}\``,
		);
		console.log(`${verb} snippet ${id} for`, interaction.user);
	}

	async function deleteSnippet(
		interaction: ChatInputCommandInteraction<'cached'>,
	) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		const id = interaction.options.getString('id', true);
		const snippet = await Snippet.findOneBy({ id });
		if (!snippet) {
			await interaction.editReply(':x: No snippet found with that id');
			return;
		}
		if (
			!bot.isMod(interaction.member) &&
			snippet.owner !== interaction.user.id
		) {
			await interaction.editReply(
				":x: Cannot delete another user's snippet",
			);
			return;
		}
		await snippet.remove();
		console.log(`Deleted snippet ${id} for`, interaction.user);
		interaction.editReply(':white_check_mark: Deleted snippet');
	}
}

const sanitizeIdPart = (part: string) =>
	part.toLowerCase().replace(/[^\w-]/g, '');

const interpretSpecifier = async (
	sender: User,
	specifier: string,
	limit: number,
): Promise<SnippetInfo[]> => {
	specifier = specifier.replace(/\\/g, '');
	if (/[^\w:*%-]/.test(specifier)) return [];
	// `%` is SQL's /.*/g for LIKE
	specifier = specifier.replace(/\*/g, '%');
	const baseQuery = () =>
		Snippet.createQueryBuilder()
			.select(['id', 'owner', 'uses'])
			.where('id like :specifier')
			.orderBy('uses', 'DESC')
			.setParameters({ specifier: specifier, owner: sender.id })
			.limit(limit);
	if (specifier.startsWith(':')) {
		specifier = '%' + specifier;
		const matches = await baseQuery()
			.andWhere('owner = :owner')
			.getRawMany();
		if (matches.length) return matches;
	}
	return await baseQuery().getRawMany();
};

const addSnippetUses = async (id: string, amount = 1) => {
	await Snippet.createQueryBuilder()
		.update()
		.where('id = :id')
		.set({ uses: () => 'uses + :amount' })
		.setParameters({ id, amount })
		.execute();
};

type SnippetInfo = Pick<Snippet, 'id' | 'uses'>;
