import Store from "electron-store";

// ServerUrl-only schema: electron is a renderer-only client for a
// separately hosted server, so no DB/JWT fields belong here.
interface ConfigSchema {
	serverUrl: string;
	isConfigured: boolean;
}

export const configStore = new Store<ConfigSchema>({
	name: "hms-config",
	encryptionKey: "hms-secure-key-2024", // Change this to a more secure key
	defaults: {
		serverUrl: "",
		isConfigured: false
	}
});

export function isConfigComplete(): boolean {
	const config = configStore.store;
	return !!(config.serverUrl && config.isConfigured);
}

export function getConfig() {
	return configStore.store;
}

export function setConfig(config: Partial<ConfigSchema>) {
	Object.entries(config).forEach(([key, value]) => {
		configStore.set(key as keyof ConfigSchema, value);
	});
}