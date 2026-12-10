import type { DataHandler } from '@mnaoumov/obsidian-lib/data-handler';
import type { SettingsRecoveryStore } from '@mnaoumov/obsidian-lib/settings-recovery';

/**
 * Keeps every key the plugin's `data.json` already holds when the plugin saves its own few keys.
 *
 * The settings component writes back only the keys it knows, so its first save would drop the settings of the
 * plugin's earlier versions. `Vault Caretaker` offers to import this plugin's `data.json` when it first starts, so those
 * settings have to stay in the file until the user moves over.
 */
export class SettingsKeepingDataHandler implements DataHandler {
  public get recoveryStore(): null | SettingsRecoveryStore {
    return this.inner.recoveryStore ?? null;
  }

  private readonly inner: DataHandler;
  private storedRecord: Record<string, unknown> = {};

  public constructor(inner: DataHandler) {
    this.inner = inner;
  }

  public async loadData(): Promise<unknown> {
    const data = await this.inner.loadData();
    this.storedRecord = isRecord(data) ? { ...data } : {};
    return data;
  }

  public async saveData(data: unknown): Promise<void> {
    if (!isRecord(data)) {
      await this.inner.saveData(data);
      return;
    }

    const merged = { ...this.storedRecord, ...data };
    await this.inner.saveData(merged);
    this.storedRecord = merged;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
