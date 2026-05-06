export function buildCodexTerminalCommand(command: string, prompt: string): string {
	const trimmedCommand = command.trim() || 'codex';
	return `${trimmedCommand} ${quoteForPowerShell(prompt)}`;
}

export function quoteForPowerShell(value: string): string {
	return `'${value.replace(/'/g, "''")}'`;
}
