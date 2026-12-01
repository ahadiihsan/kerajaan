export function loadEnvFiles(): void {
  const load = (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile;
  if (!load) return;
  for (const file of ['.env', '.env.local']) {
    try {
      load(file);
    } catch {
      // Missing env files are expected; real configuration can come from the shell.
    }
  }
}
