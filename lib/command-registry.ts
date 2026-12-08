export async function commandRegistry(action: string, args: Record<string, unknown>) {
  const response = await fetch('/gh-command/registry', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...args }),
  });
  if (!response.ok) throw new Error('Staff registry request failed (' + response.status + ')');
  return response.json();
}
