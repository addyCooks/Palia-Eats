// Returns the existing audio context if there is one (resuming it if suspended), otherwise
// creates one via `createContext` and stores it in `contextRef` for next time. This is the
// only way callers should get a context, so a beep never allocates a fresh one.
export interface ResumableAudioContext {
  state: string;
  resume(): Promise<void>;
}

export async function getOrResumeContext<T extends ResumableAudioContext>(
  contextRef: { current: T | null },
  createContext: () => T,
): Promise<T> {
  if (!contextRef.current) contextRef.current = createContext();
  const context = contextRef.current;
  if (context.state === "suspended") await context.resume();
  return context;
}
