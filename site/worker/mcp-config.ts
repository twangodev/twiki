export const mcpPath = '/mcp';
export const readScope = 'notes:read';
export const resourceMetadata = '/.well-known/oauth-protected-resource';

interface McpSettings {
	AUTH_MODE?: string;
	MCP_ENABLED?: string;
}

export function mcpEnabled({ AUTH_MODE = 'github', MCP_ENABLED = 'true' }: McpSettings) {
	return AUTH_MODE === 'github' && MCP_ENABLED === 'true';
}
