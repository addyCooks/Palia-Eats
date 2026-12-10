// Tests for lib/utils/audio-context.ts — the panel's new-order beep must reuse one
// AudioContext instead of creating a fresh one on every order (BUG-006).
import assert from "node:assert/strict";
import { test } from "node:test";
import { getOrResumeContext, type ResumableAudioContext } from "../lib/utils/audio-context.ts";

function fakeContext(state: string): ResumableAudioContext & { resumeCalls: number } {
  return {
    state,
    resumeCalls: 0,
    async resume() {
      this.resumeCalls += 1;
      this.state = "running";
    },
  };
}

test("reuses the same context across repeated calls instead of creating a new one each time", async () => {
  const ref: { current: ReturnType<typeof fakeContext> | null } = { current: null };
  let createCount = 0;
  const createContext = () => {
    createCount += 1;
    return fakeContext("running");
  };

  const first = await getOrResumeContext(ref, createContext);
  const second = await getOrResumeContext(ref, createContext);
  const third = await getOrResumeContext(ref, createContext);

  assert.equal(createCount, 1, "a context must only be created once, then reused");
  assert.equal(first, second);
  assert.equal(second, third);
});

test("resumes an existing suspended context instead of leaving it silent", async () => {
  const suspended = fakeContext("suspended");
  const ref = { current: suspended };

  const context = await getOrResumeContext(ref, () => {
    throw new Error("must not create a new context when one already exists");
  });

  assert.equal(context, suspended);
  assert.equal(suspended.resumeCalls, 1);
  assert.equal(context.state, "running");
});
