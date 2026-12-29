// @vitest-environment jsdom
import { act } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InterviewData } from "../api";
import { InterviewRoom } from "./InterviewRoom";

const { apiMock } = vi.hoisted(() => ({
  apiMock: vi.fn<(path: string, init?: RequestInit) => Promise<unknown>>(),
}));

vi.mock("../api", () => ({
  API_URL: "http://127.0.0.1:8000",
  api: apiMock,
}));

const interviewId = "voice-test";
const initialQuestion = "How would you build a reliable queue worker?";
const nextQuestion = "What trade-off did you consider?";
const candidateAnswer = "I designed a worker with retries and reduced failures.";

const sockets: MockWebSocket[] = [];
const audioContexts: MockAudioContext[] = [];
let interview: InterviewData;
let resolveAnswer: ((value: unknown) => void) | undefined;
let setupOrder: string[];
let holdAudioPlayback = false;

class MockWebSocket {
  static readonly OPEN = 1;
  static readonly CONNECTING = 0;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = MockWebSocket.CONNECTING;
  sent: (string | Blob | ArrayBuffer)[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor() {
    sockets.push(this);
  }

  open() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event("open"));
  }

  send(data: string | Blob | ArrayBuffer) {
    this.sent.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    queueMicrotask(() => this.onclose?.(new CloseEvent("close")));
  }

  sendResult(transcript: string, fromFinalize = false) {
    this.onmessage?.({
      data: JSON.stringify({
        type: "Results",
        is_final: true,
        speech_final: true,
        from_finalize: fromFinalize,
        channel: { alternatives: [{ transcript }] },
      }),
    } as MessageEvent);
  }
}

class MockAudioSource extends EventTarget {
  buffer: AudioBuffer | null = null;
  constructor(private readonly holdPlayback: boolean) {
    super();
  }

  connect() {}

  start() {
    if (!this.holdPlayback) queueMicrotask(() => this.dispatchEvent(new Event("ended")));
  }

  stop() {
    this.dispatchEvent(new Event("ended"));
  }
}

class MockAudioContext {
  state: AudioContextState = "suspended";
  destination = {} as AudioDestinationNode;
  resume = vi.fn(async () => {
    setupOrder.push("audio-resume");
    this.state = "running";
  });
  decodeAudioData = vi.fn(async () => ({} as AudioBuffer));

  constructor() {
    audioContexts.push(this);
  }

  createBufferSource() {
    return new MockAudioSource(holdAudioPlayback) as unknown as AudioBufferSourceNode;
  }

  close = vi.fn(async () => {
    this.state = "closed";
  });
}

class MockMediaRecorder extends EventTarget {
  static isTypeSupported() {
    return true;
  }

  state: RecordingState = "inactive";

  constructor(_stream: MediaStream, _options?: MediaRecorderOptions) {
    super();
  }

  start() {
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";
    const dataEvent = new Event("dataavailable");
    Object.defineProperty(dataEvent, "data", { value: new Blob([]) });
    this.dispatchEvent(dataEvent);
    this.dispatchEvent(new Event("stop"));
  }
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("WebSocket", MockWebSocket);
  vi.stubGlobal("AudioContext", MockAudioContext);
  vi.stubGlobal("MediaRecorder", MockMediaRecorder);
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true,
    headers: new Headers({ "content-type": "audio/mpeg" }),
    arrayBuffer: async () => new ArrayBuffer(8),
  })));

  sockets.length = 0;
  audioContexts.length = 0;
  resolveAnswer = undefined;
  setupOrder = [];
  holdAudioPlayback = false;
  interview = {
    id: interviewId,
    role_title: "Backend Engineer",
    status: "in_progress",
    started_at: "2026-12-22T00:00:00Z",
    turns: [{ speaker: "interviewer", content: initialQuestion }],
  };
  apiMock.mockImplementation(async (path, init) => {
    if (path === `/api/interviews/${interviewId}`) return interview;
    if (path === "/api/voice/token") {
      setupOrder.push("token");
      return { access_token: "temporary-test-token" };
    }
    if (path === `/api/interviews/${interviewId}/answer`) {
      const body = JSON.parse(String(init?.body)) as { text: string };
      interview = {
        ...interview,
        turns: [
          ...interview.turns,
          { speaker: "candidate", content: body.text },
          { speaker: "interviewer", content: nextQuestion },
        ],
      };
      return new Promise((resolve) => {
        resolveAnswer = resolve;
      });
    }
    throw new Error(`Unexpected API request: ${path}`);
  });

  const stream = {
    getTracks: () => [{ stop: vi.fn() }],
  } as unknown as MediaStream;
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => {
        setupOrder.push("microphone");
        return stream;
      }),
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("InterviewRoom live voice", () => {
  it("keeps the live socket alive while a new question is being prepared", async () => {
    render(<InterviewRoom interviewId={interviewId} onComplete={vi.fn()} onExit={vi.fn()} />);
    await screen.findByText(initialQuestion);

    fireEvent.click(screen.getByRole("button", { name: /Start live voice/i }));
    await waitFor(() => expect(sockets).toHaveLength(1));
    expect(setupOrder).toEqual(["audio-resume", "microphone", "token"]);

    const socket = sockets[0];
    act(() => socket.open());
    await screen.findByText(/Listening/);

    fireEvent.click(screen.getByRole("button", { name: /Finish answer/i }));
    act(() => socket.sendResult(candidateAnswer));
    const transcript = await screen.findByDisplayValue(candidateAnswer);
    expect((transcript as HTMLTextAreaElement).disabled).toBe(false);
    expect(resolveAnswer).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: /Submit transcript/i }));
    await waitFor(() => expect(resolveAnswer).toBeTypeOf("function"));

    await act(async () => new Promise((resolve) => window.setTimeout(resolve, 4100)));
    expect(socket.sent).toContain(JSON.stringify({ type: "KeepAlive" }));

    await act(async () => {
      resolveAnswer?.({ question: nextQuestion });
      await Promise.resolve();
      await Promise.resolve();
    });
    await screen.findByText(candidateAnswer);
    await screen.findByText(nextQuestion);
    await screen.findByText(/Listening/);
    expect(audioContexts[0].resume).toHaveBeenCalled();
  });

  it("lets the candidate interrupt spoken questions", async () => {
    holdAudioPlayback = true;
    render(<InterviewRoom interviewId={interviewId} onComplete={vi.fn()} onExit={vi.fn()} />);
    await screen.findByText(initialQuestion);
    fireEvent.click(screen.getByRole("button", { name: /Start live voice/i }));
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0].open());
    fireEvent.click(await screen.findByRole("button", { name: /Interrupt question/i }));
    await screen.findByRole("button", { name: /Finish answer/i });
  });

  it("automatically closes a voice turn after detected speech endpointing", async () => {
    render(<InterviewRoom interviewId={interviewId} onComplete={vi.fn()} onExit={vi.fn()} />);
    await screen.findByText(initialQuestion);
    fireEvent.click(screen.getByRole("button", { name: /Start live voice/i }));
    await waitFor(() => expect(sockets).toHaveLength(1));
    const socket = sockets[0];
    act(() => socket.open());
    await screen.findByRole("button", { name: /Finish answer/i });

    vi.useFakeTimers();
    act(() => socket.sendResult(candidateAnswer));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(socket.sent).toContain(JSON.stringify({ type: "Finalize" }));
    act(() => socket.sendResult(candidateAnswer, true));

    expect(screen.getByDisplayValue(candidateAnswer)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Submit transcript/i })).toBeTruthy();
    expect(resolveAnswer).toBeUndefined();
  });
});
