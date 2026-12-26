export function isRecoverableModuleError(error: Error): boolean {
  const message = error?.message ?? "";
  return (
    message.includes("Failed to fetch dynamically imported module") ||
    message.includes("Importing a module script failed") ||
    message.includes("Error loading dynamically imported module") ||
    message.includes("does not provide an export named")
  );
}
