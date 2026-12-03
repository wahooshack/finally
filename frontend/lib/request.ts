/**
 * Run one user action with one request ID. A rejection (a rejected fetch or an unreadable body) is
 * sent once more with the same ID, so a request that committed before the failure is replayed by the
 * server, not repeated. A second rejection resolves to the network outcome.
 */
export async function withOneRetry<T>(request: (id: string) => Promise<T>): Promise<T | { kind: "network" }> {
  const id = crypto.randomUUID();
  try {
    return await request(id);
  } catch {
    try {
      return await request(id);
    } catch {
      return { kind: "network" };
    }
  }
}
