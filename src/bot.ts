import {
	Client,
	User,
	GuildMember,
	ChatInputCommandInteraction,
	ApplicationCommandOptionData,
	Interaction,
	ApplicationCommandType,
	PermissionFlagsBits,
} from 'discord.js';
import { botAdmins, trustedRoleId } from './env.ts';

export interface CommandRegistration<Type extends ApplicationCommandType> {
	aliases: string[];
	description: string;
	options?: Type extends ApplicationCommandType.ChatInput
		? ApplicationCommandOptionData[]
		: never;
	type?: Type;
	listener: (interaction: ChatInputCommandInteraction) => Promise<void>;
}

interface InternalCommand<
	Type extends ApplicationCommandType,
> extends CommandRegistration<Type> {
	admin: boolean;
}

type Command =
	| InternalCommand<ApplicationCommandType.ChatInput>
	| InternalCommand<ApplicationCommandType.Message>;

export class Bot {
	commands: Command[] = [];
	client: Client<true>;

	constructor(client: Client<true>) {
		this.client = client;
		client.on('interactionCreate', interaction => {
			if (interaction.isChatInputCommand()) {
				const command = this.getByTrigger(interaction.commandName);

				if (
					!command ||
					(command.admin && !this.isAdmin(interaction.user))
				) {
					return;
				}
				command.listener(interaction).catch(err => {
					this.client.emit('error', err);
				});
			}
		});
	}

	registerCommand(
		registration:
			| CommandRegistration<ApplicationCommandType.ChatInput>
			| CommandRegistration<ApplicationCommandType.Message>,
	) {
		this.commands.push({
			...registration,
			admin: false,
		});
	}

	registerAdminCommand(
		registration: CommandRegistration<ApplicationCommandType.ChatInput>,
	) {
		this.commands.push({
			...registration,
			admin: true,
		});
	}

	async deployCommands() {
		await this.client.application.commands.set(
			this.commands
				.filter(cmd => !cmd.admin)
				.flatMap(cmd => cmd.aliases.map(name => ({ name, ...cmd }))),
		);
		await this.client.guilds.cache.first()?.commands.set(
			this.commands
				.filter(cmd => cmd.admin)
				.flatMap(cmd =>
					cmd.aliases.map(name => ({
						name,
						...cmd,
						defaultMemberPermissions:
							PermissionFlagsBits.Administrator,
					})),
				),
		);
	}

	getByTrigger(trigger: string): Command | undefined {
		return this.commands.find(cmd => cmd.aliases.includes(trigger));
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
