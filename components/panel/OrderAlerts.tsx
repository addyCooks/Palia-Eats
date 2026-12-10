"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { getOrResumeContext } from "@/lib/utils/audio-context";

// Plays a short double beep on an existing AudioContext.
function playTone(context: AudioContext) {
  [0, 0.25].forEach((delay) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.value = 0.2;
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(context.currentTime + delay);
    oscillator.stop(context.currentTime + delay + 0.15);
  });
}

// Beeps using a context shared for the life of this component. A fresh AudioContext per
// beep would be created suspended outside a user gesture (silent on strict browsers) and
// never closed, eventually exhausting the browser's audio-context budget over a long shift.
async function beep(contextRef: { current: AudioContext | null }) {
  try {
    const context = await getOrResumeContext(contextRef, () => new AudioContext());
    playTone(context);
  } catch {
    // audio not available: ignore
  }
}

// Beeps when a new order arrives and shows the count in the browser tab title.
// (The list itself updates over the live connection, see LiveUpdates.)
export function OrderAlerts({ newOrderCount }: { newOrderCount: number }) {
  const [soundOn, setSoundOn] = useState(false);
  const previousCount = useRef(newOrderCount);
  const contextRef = useRef<AudioContext | null>(null);

  // Beep when the number of brand-new orders goes up.
  useEffect(() => {
    if (soundOn && newOrderCount > previousCount.current) void beep(contextRef);
    previousCount.current = newOrderCount;
  }, [newOrderCount, soundOn]);

  // Close the shared context when this screen is left, so it doesn't outlive the panel.
  useEffect(() => {
    return () => {
      void contextRef.current?.close();
      contextRef.current = null;
    };
  }, []);

  // Show the count in the browser tab title, e.g. "(2) New orders".
  useEffect(() => {
    document.title = newOrderCount > 0 ? `(${newOrderCount}) New orders · PaliaEats` : "Orders · PaliaEats";
  }, [newOrderCount]);

  return (
    <Button
      variant="secondary"
      size="sm"
      className="h-10 rounded-[10px] bg-surface"
      onClick={() => {
        if (!soundOn) void beep(contextRef); // user gesture: creates/resumes the shared context
        setSoundOn(!soundOn);
      }}
    >
      {soundOn ? "🔔 Sound alerts on" : "🔕 Turn on sound alerts"}
    </Button>
  );
}
