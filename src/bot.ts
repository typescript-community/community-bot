import {
	Client,
	User,
	GuildMember,
	ChatInputCommandInteraction,
	ApplicationCommandOptionData,
	Interaction,
	ApplicationCommandType,
	PermissionFlagsBits,
	MessageContextMenuCommandInteraction,
	AutocompleteInteraction,
	PermissionResolvable,
} from 'discord.js';
import { botAdmins, trustedRoleId } from './env.ts';

export type CommandRegistration<Type extends ApplicationCommandType> = {
	name: string;
	options?: Type extends ApplicationCommandType.ChatInput
		? ApplicationCommandOptionData[]
		: never;
	type: Type;
	defaultMemberPermissions?: PermissionResolvable;
	listener: (
		interaction: Type extends ApplicationCommandType.ChatInput
			? ChatInputCommandInteraction<'cached'>
			: Type extends ApplicationCommandType.Message
				? MessageContextMenuCommandInteraction<'cached'>
				: never,
	) => Promise<void>;
	autocomplete?: (
		interaction: AutocompleteInteraction<'cached'>,
	) => Promise<void>;
} & (Type extends ApplicationCommandType.ChatInput
	? { description: string }
	: {});

type InternalCommand<Type extends ApplicationCommandType> =
	CommandRegistration<Type> & {
		admin: boolean;
	};

type Command =
	| InternalCommand<ApplicationCommandType.ChatInput>
	| InternalCommand<ApplicationCommandType.Message>;

export class Bot {
	commands: Map<string, Command> = new Map<string, Command>();
	client: Client<true>;

	constructor(client: Client<true>) {
		this.client = client;
		client.on('interactionCreate', interaction => {
			if (
				!interaction.inCachedGuild() ||
				!(interaction.isCommand() || interaction.isAutocomplete())
			)
				return;
			const command = this.commands.get(interaction.commandName);
			if (
				!command ||
				(command.admin && !this.isAdmin(interaction.user))
			) {
				return;
			}
			if (
				interaction.isChatInputCommand() &&
				command.type === ApplicationCommandType.ChatInput
			) {
				command.listener(interaction).catch(err => {
					this.client.emit('error', err);
				});
			} else if (
				interaction.isMessageContextMenuCommand() &&
				command.type === ApplicationCommandType.Message
			) {
				command.listener(interaction).catch(err => {
					this.client.emit('error', err);
				});
			} else if (interaction.isAutocomplete()) {
				command.autocomplete?.(interaction);
			}
		});
	}

	registerCommand(
		registration:
			| CommandRegistration<ApplicationCommandType.ChatInput>
			| CommandRegistration<ApplicationCommandType.Message>,
	) {
		this.commands.set(registration.name, {
			...registration,
			admin: false,
		});
	}

	registerAdminCommand(
		registration:
			| CommandRegistration<ApplicationCommandType.ChatInput>
			| CommandRegistration<ApplicationCommandType.Message>,
	) {
		this.commands.set(registration.name, {
			...registration,
			admin: true,
		});
	}

	async deployCommands() {
		await this.client.application.commands.set(
			[...this.commands.values()].filter(cmd => !cmd.admin),
		);
		await this.client.guilds.cache.first()?.commands.set(
			[...this.commands.values()]
				.filter(cmd => cmd.admin)
				.map(cmd => ({
					...cmd,
					defaultMemberPermissions: PermissionFlagsBits.Administrator,
				})),
		);
	}

	isMod(member: GuildMember | null) {
		return member?.permissions.has('ManageMessages') ?? false;
	}

	isAdmin(user: User) {
		return botAdmins.includes(user.id);
	}

	isTrusted(interaction: Interaction) {
		if (
			!interaction.inCachedGuild() ||
			!interaction.channel?.isTextBased()
		) {
			return false;
		}

		if (
			!interaction.member.roles.cache.has(trustedRoleId) &&
			!interaction.member.permissions.has('ManageMessages')
		) {
			return false;
		}

		return true;
	}
}
