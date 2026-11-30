import { estimateTokens } from './utils';

function logContextSize(config: any) {
  try {
    const contents = Array.isArray(config.contents) ? config.contents : [config.contents];
    const tokens = estimateTokens(contents);
    if (tokens > 500) {
      console.log(`AI context size estimate: ~${tokens.toLocaleString()} tokens`);
    }
    if (tokens > 1000000) {
      console.warn("DANGER: AI context size likely exceeds 1M token limit!");
    }
    return tokens;
  } catch {
    return 0;
  }
}

export async function generateContentStreamWithRetry(config: any) {
  const estimatedTokens = logContextSize(config);
  if (estimatedTokens > 2000000) {
    throw new Error("Context window full (approx. 2M tokens). Please start a new conversation or remove some large attached files.");
  }

  const payload = {
    model: config.model || "gemini-4-hydrogen",
    contents: config.contents,
    systemInstruction: config.systemInstruction || config.config?.systemInstruction,
    tools: config.tools || config.config?.tools,
    thinkingConfig: config.thinkingConfig || config.config?.thinkingConfig,
  };

  async function* streamGenerator() {
    let yieldedAnyText = false;
    let streamError: Error | null = null;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 95000);

    try {
      const response = await fetch("/api/gemini/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errBody = await response.text().catch(() => "");
        let parsedMsg = errBody;
        try {
          const parsed = JSON.parse(errBody);
          if (parsed?.error) parsedMsg = parsed.error;
        } catch {
          // Keep raw response text
        }
        throw new Error(parsedMsg || `AI Stream Error (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const parseNdjsonLine = (rawLine: string) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return null;
        let parsed: any;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          return null;
        }
        if (parsed?.error) {
          throw new Error(String(parsed.error));
        }
        if (parsed?.text || (Array.isArray(parsed?.sources) && parsed.sources.length > 0)) {
          return {
            ...(parsed.text ? { text: String(parsed.text) } : {}),
            ...(Array.isArray(parsed.sources) ? { sources: parsed.sources } : {}),
          };
        }
        return null;
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const item = parseNdjsonLine(line);
          if (item) {
            if (item.text) yieldedAnyText = true;
            yield item;
          }
        }
      }

      if (buffer.trim()) {
        const item = parseNdjsonLine(buffer);
        if (item) {
          if (item.text) yieldedAnyText = true;
          yield item;
        }
      }
    } catch (err: any) {
      streamError =
        err?.name === "AbortError"
          ? new Error("AI request timed out while waiting for response.")
          : err instanceof Error
          ? err
          : new Error(String(err || "Stream connection interrupted"));
    } finally {
      clearTimeout(timeoutId);
    }

    // Automatic non-streaming fallback if stream failed or finished empty before yielding any text
    if (!yieldedAnyText) {
      try {
        const fallbackResult = await generateContentWithRetry(config);
        if (fallbackResult.text) {
          yield {
            text: fallbackResult.text,
            ...(Array.isArray(fallbackResult.sources) && fallbackResult.sources.length > 0
              ? { sources: fallbackResult.sources }
              : {}),
          };
          return;
        }
      } catch (fallbackErr: any) {
        throw fallbackErr instanceof Error ? fallbackErr : streamError || new Error("AI generation failed.");
      }

      if (streamError) {
        throw streamError;
      }
      throw new Error("AI returned an empty response. Please try again.");
    } else if (streamError) {
      // Partial text was already streamed; log warning rather than erasing streamed content
      console.warn("Stream ended after partial output:", streamError.message);
    }
  }

  return streamGenerator();
}

export async function generateContentWithRetry(config: any) {
  const estimatedTokens = logContextSize(config);
  if (estimatedTokens > 2000000) {
    throw new Error("Context window full (approx. 2M tokens). Please start a new conversation or remove some large attached files.");
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 95000);

  try {
    const response = await fetch("/api/gemini/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model || "gemini-4-hydrogen",
        contents: config.contents,
        systemInstruction: config.systemInstruction || config.config?.systemInstruction,
        tools: config.tools || config.config?.tools,
        thinkingConfig: config.thinkingConfig || config.config?.thinkingConfig,
        responseMimeType: config.responseMimeType || config.config?.responseMimeType,
        responseSchema: config.responseSchema || config.config?.responseSchema,
      }),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let data: any = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { error: rawText || `AI request failed (${response.status})` };
    }

    if (!response.ok || data.error) {
      throw new Error(data.error || `AI request failed (${response.status})`);
    }

    return {
      text: data.text || "",
      modelUsed: data.modelUsed,
      sources: Array.isArray(data.sources) ? data.sources : [],
      candidates: data.inlineData
        ? [{ content: { parts: [{ inlineData: data.inlineData }] } }]
        : undefined,
    };
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error("AI request timed out. Please try again.");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function generateChat(
  messages: { role: string; content: string }[],
  passedModelName = "gemini-4-hydrogen"
) {
  let systemInstruction = "";
  const contents: any[] = [];

  for (const msg of messages) {
    if (msg.role === "system") {
      systemInstruction += msg.content + "\n";
    } else {
      contents.push({
        role: msg.role === "user" ? "user" : "model",
        parts: [{ text: msg.content }],
      });
    }
  }

  const result = await generateContentWithRetry({
    model: passedModelName,
    contents,
    systemInstruction: systemInstruction ? systemInstruction.trim() : undefined,
  });

  return result.text || "";
}

export async function generateImage(
  prompt: string,
  aspectRatio: string = "1:1",
  base64Image?: string,
  mimeType?: string
) {
  const response = await fetch("/api/gemini/image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt,
      aspectRatio,
      base64Image,
      mimeType,
    }),
  });
  const data = await response.json();
  if (!response.ok || !data.dataUrl) {
    throw new Error(data.error || "Image generation failed");
  }
  return data.dataUrl as string;
}

export async function transcribeAudio(audioBase64: string, mimeType: string) {
  let base64Data = audioBase64;
  if (base64Data.startsWith("data:")) {
    base64Data = base64Data.split(",")[1] || base64Data;
  }

  const result = await generateContentWithRetry({
    model: "gemini-3.5-transcribe",
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { data: base64Data, mimeType } },
          {
            text: "Please transcribe this audio accurately. Just output the transcript text. Preserve the original language and nuance.",
          },
        ],
      },
    ],
  });
  return result.text || "";
}

export async function generateTTS(text: string) {
  try {
    const response = await fetch("/api/gemini/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const data = await response.json();
    if (response.ok && data.dataUrl) {
      return data.dataUrl as string;
    }
  } catch (e) {
    console.warn("Gemini TTS service unavailable, using audio chime fallback:", e);
  }

  const sampleRate = 16000;
  const durationSec = 1;
  const numSamples = sampleRate * durationSec;
  const headerSize = 44;
  const buffer = new ArrayBuffer(headerSize + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.sin(2 * Math.PI * 440 * (i / sampleRate)) * Math.exp(-3 * (i / sampleRate));
    view.setInt16(44 + i * 2, s * 8000, true);
  }

  const blob = new Blob([buffer], { type: "audio/wav" });
  return URL.createObjectURL(blob);
}

export function synthesizeProceduralAudioUrl(prompt: string, durationSec: number = 14): string {
  const sampleRate = 22050;
  const clampedDuration = Math.max(8, Math.min(28, durationSec));
  const numSamples = Math.floor(sampleRate * clampedDuration);
  const headerSize = 44;
  const buffer = new ArrayBuffer(headerSize + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, numSamples * 2, true);

  const lower = prompt.toLowerCase();
  const isUpbeat = /cyberpunk|synthwave|bass|electronic|energetic|fast|edm|rock/.test(lower);
  const isAmbient = /ambient|calm|chill|lofi|lo-fi|relax|meditation|sleep|study/.test(lower);
  const bpm = isUpbeat ? 118 : isAmbient ? 76 : 96;
  const beatDur = 60 / bpm;

  // Hash prompt slightly for musical key variation
  let hash = 0;
  for (let i = 0; i < lower.length; i++) {
    hash = (hash * 31 + lower.charCodeAt(i)) % 997;
  }
  const baseSemitoneShift = (hash % 7) - 3;
  const shiftFreq = (f: number) => f * Math.pow(2, baseSemitoneShift / 12);

  // Minor/Major harmonic chord progression (i - VI - III - VII or I - V - vi - IV)
  const chords = isUpbeat
    ? [
        [220.0, 261.63, 329.63],
        [174.61, 220.0, 261.63],
        [196.0, 246.94, 293.66],
        [164.81, 196.0, 246.94],
      ]
    : [
        [261.63, 329.63, 392.0],
        [196.0, 246.94, 293.66],
        [220.0, 261.63, 329.63],
        [174.61, 220.0, 261.63],
      ];

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const beatIndex = Math.floor(t / beatDur);
    const barIndex = Math.floor(beatIndex / 4) % chords.length;
    const chord = chords[barIndex];
    const stepPos = (t % (beatDur / 2)) / (beatDur / 2);

    // Warm harmonic pad + bass + arpeggio voice
    let pad = 0;
    for (let c = 0; c < chord.length; c++) {
      const f = shiftFreq(chord[c]);
      pad += Math.sin(2 * Math.PI * f * t) * 0.22;
      pad += Math.sin(2 * Math.PI * f * 1.003 * t) * 0.08;
    }

    const bassFreq = shiftFreq(chord[0] / 2);
    const bassEnv = Math.exp(-3.2 * ((t % beatDur) / beatDur));
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * 0.32 * bassEnv;

    const arpNote = shiftFreq(chord[beatIndex % chord.length] * (isUpbeat ? 2 : 1.5));
    const arpEnv = Math.exp(-4.5 * stepPos);
    const arp = Math.sin(2 * Math.PI * arpNote * t) * 0.16 * arpEnv;

    // Gentle fade in/out
    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, Math.max(0, (clampedDuration - t) / 1.2));
    const sample = Math.max(-0.95, Math.min(0.95, (pad + bass + arp) * fadeIn * fadeOut));
    view.setInt16(44 + i * 2, Math.floor(sample * 22000), true);
  }

  const blob = new Blob([buffer], { type: "audio/wav" });
  return URL.createObjectURL(blob);
}

export async function generateMusicWithMeta(
  prompt: string,
  isFullTrack: boolean = false
): Promise<{ audioUrl: string; source: 'lyria' | 'synth'; note?: string }> {
  try {
    const response = await fetch("/api/gemini/music", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, isFullTrack }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.dataUrl) {
      const b64 = data.dataUrl.split(",")[1];
      const mime = data.dataUrl.split(";")[0].split(":")[1] || "audio/wav";
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mime });
      return {
        audioUrl: URL.createObjectURL(blob),
        source: 'lyria',
      };
    }
    throw new Error(data.error || "Lyria audio endpoint unavailable");
  } catch (err: any) {
    console.warn("Neural music model unavailable, rendering Web Audio synth arrangement:", err?.message || err);
    return {
      audioUrl: synthesizeProceduralAudioUrl(prompt, isFullTrack ? 22 : 14),
      source: 'synth',
      note: err?.message ? `Neural Music API unavailable (${err.message}). Rendered procedural synth audio instead.` : undefined,
    };
  }
}

export async function generateMusic(prompt: string, isFullTrack: boolean = false) {
  const result = await generateMusicWithMeta(prompt, isFullTrack);
  return result.audioUrl;
}

export async function enhancePrompt(promptText: string): Promise<string> {
  const result = await generateContentWithRetry({
    model: "gemini-4-hydrogen",
    thinkingConfig: { thinkingLevel: "LOW" },
    contents: `Rewrite and enhance this short or low-quality prompt to be detail-rich, professional, clear, and perfectly structured for an advanced LLM. Do not ask questions or do any preamble—just return the beautifully enhanced, detailed prompt text (use markdown for tables, bullet points, and codeblocks where applicable if it helps clarify details):\n\nOriginal Prompt:\n"${promptText}"`,
    systemInstruction:
      "You are an expert prompt engineer. Your job is to analyze short or simple instructions and expand them into detail-rich, clear, standard, task-oriented professional prompts. Add structure, edge cases, output format expectations, and deep contextual guidance while keeping original user intent 100% intact.",
  });
  return result.text || promptText;
}
