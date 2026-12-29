import { useEffect, useRef, useState, type FormEvent } from "react";
import { Activity, Check, LoaderCircle, Mic, MicOff, PhoneOff, Send, Sparkles } from "lucide-react";
import { API_URL, api, type InterviewData, type ScoreReport } from "../api";
import { FormattedText } from "./FormattedText";

interface Props {
  interviewId: string;
  onComplete: (report: ScoreReport) => void;
  onExit: () => void;
}

export function InterviewRoom({ interviewId, onComplete, onExit }: Props) {
  const [interview, setInterview] = useState<InterviewData | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [voiceSession, setVoiceSession] = useState(false);
  const [voiceReview, setVoiceReview] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceState, setVoiceState] = useState("Voice is off");
  const [liveText, setLiveText] = useState("");
  const [error, setError] = useState("");
  const [report, setReport] = useState<ScoreReport | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const keepAliveTimerRef = useRef<number | null>(null);
  const processingRef = useRef(false);
  const voiceSessionRef = useRef(false);
  const finalizingRef = useRef(false);
  const finalizedTranscriptRef = useRef("");
  const interimTranscriptRef = useRef("");
  const finalizedSegmentsRef = useRef(new Map<string, string>());
  const finalizeTimerRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const speechRequestRef = useRef<AbortController | null>(null);

  async function loadInterview() {
    const data = await api<InterviewData>(`/api/interviews/${interviewId}`);
    setInterview(data);
    if (data.score_report) setReport(data.score_report);
  }

  useEffect(() => {
    void loadInterview().catch((cause: Error) => setError(cause.message));
    return () => {
      stopVoice();
      void audioContextRef.current?.close();
      audioContextRef.current = null;
    };
  }, [interviewId]);

  function stopVoice() {
    voiceSessionRef.current = false;
    finalizingRef.current = false;
    speechRequestRef.current?.abort();
    speechRequestRef.current = null;
    setSpeaking(false);
    setVoiceReview(false);
    finalizedTranscriptRef.current = "";
    interimTranscriptRef.current = "";
    finalizedSegmentsRef.current.clear();
    if (finalizeTimerRef.current !== null) window.clearTimeout(finalizeTimerRef.current);
    finalizeTimerRef.current = null;
    if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current);
    silenceTimerRef.current = null;
    if (keepAliveTimerRef.current !== null) window.clearInterval(keepAliveTimerRef.current);
    keepAliveTimerRef.current = null;
    if (audioSourceRef.current) {
      audioSourceRef.current.stop();
      audioSourceRef.current = null;
    }
    recorderRef.current?.state !== "inactive" && recorderRef.current?.stop();
    recorderRef.current = null;
    socketRef.current?.close();
    socketRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setVoiceSession(false);
    setVoiceOn(false);
  }

  async function speak(text: string) {
    const controller = new AbortController();
    speechRequestRef.current?.abort();
    speechRequestRef.current = controller;
    try {
      const audioContext = audioContextRef.current;
      if (!audioContext) throw new Error("Voice audio output is not initialized.");
      const response = await fetch(`${API_URL}/api/voice/speech`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const body = response.headers.get("content-type")?.includes("application/json")
          ? await response.json() as { detail?: string }
          : null;
        throw new Error(body?.detail || `Interviewer audio request failed (${response.status}).`);
      }
      const audioBuffer = await audioContext.decodeAudioData(await response.arrayBuffer());
      if (!voiceSessionRef.current) return;
      if (audioContext.state !== "running") await audioContext.resume();
      const source = audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContext.destination);
      audioSourceRef.current = source;
      setSpeaking(true);
      setVoiceState("Interviewer speaking · interrupt any time");
      await new Promise<void>((resolve) => {
        source.addEventListener("ended", () => {
          if (audioSourceRef.current === source) audioSourceRef.current = null;
          resolve();
        }, { once: true });
        source.start();
      });
      setSpeaking(false);
    } catch (cause) {
      if (!voiceSessionRef.current) return;
      if (cause instanceof Error && cause.name === "AbortError") {
        setSpeaking(false);
        return;
      }
      setVoiceState("Question ready; audio playback failed.");
      setError(cause instanceof Error ? cause.message : "Could not play the interviewer audio.");
    } finally {
      if (speechRequestRef.current === controller) speechRequestRef.current = null;
    }
  }

  async function submitAnswer(value: string) {
    const cleaned = value.trim();
    if (!cleaned || busy || processingRef.current) return;
    processingRef.current = true;
    setBusy(true);
    setVoiceReview(false);
    setError("");
    setAnswer("");
    setLiveText("");
    try {
      const result = await api<{ question: string }>(`/api/interviews/${interviewId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleaned }),
      });
      await loadInterview();
      if (voiceSessionRef.current) {
        setVoiceState("Speaking the next question…");
        await speak(result.question);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not continue the interview.");
      await loadInterview().catch(() => undefined);
    } finally {
      processingRef.current = false;
      setBusy(false);
      if (voiceSessionRef.current) startRecording();
    }
  }

  async function retryQuestion() {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ question: string }>(`/api/interviews/${interviewId}/next`, { method: "POST" });
      await loadInterview();
      if (voiceSessionRef.current) {
        setVoiceState("Speaking the next question…");
        await speak(result.question);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not retry the follow-up question.");
    } finally {
      setBusy(false);
      if (voiceSessionRef.current) startRecording();
    }
  }

  function finishVoiceAnswer() {
    if (!finalizingRef.current) return;
    finalizingRef.current = false;
    if (finalizeTimerRef.current !== null) window.clearTimeout(finalizeTimerRef.current);
    finalizeTimerRef.current = null;
    if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current);
    silenceTimerRef.current = null;
    const transcript = [finalizedTranscriptRef.current, interimTranscriptRef.current]
      .filter(Boolean)
      .join(" ")
      .trim();
    finalizedTranscriptRef.current = "";
    interimTranscriptRef.current = "";
    finalizedSegmentsRef.current.clear();
    if (transcript) {
      setAnswer(transcript);
      setVoiceReview(true);
      setVoiceState("Review the transcript, correct it if needed, then submit.");
    } else {
      setVoiceState("No speech detected. Try again.");
      startRecording();
    }
  }

  function startRecording() {
    const stream = streamRef.current;
    const socket = socketRef.current;
    if (!voiceSessionRef.current || !stream || socket?.readyState !== WebSocket.OPEN) return;
    if (recorderRef.current && recorderRef.current.state !== "inactive") return;
    try {
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size && socket.readyState === WebSocket.OPEN) socket.send(event.data);
      });
      recorder.addEventListener("stop", () => {
        if (recorderRef.current === recorder) recorderRef.current = null;
        if (!finalizingRef.current) return;
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "Finalize" }));
          finalizeTimerRef.current = window.setTimeout(finishVoiceAnswer, 5000);
        } else {
          finishVoiceAnswer();
        }
      });
      recorder.start(250);
      setVoiceOn(true);
      setVoiceState("Listening · stop the microphone when you finish your answer");
    } catch (cause) {
      stopVoice();
      setError(cause instanceof Error ? cause.message : "Could not record microphone audio.");
    }
  }

  function stopListening() {
    if (!voiceSessionRef.current || !recorderRef.current || finalizingRef.current) return;
    finalizingRef.current = true;
    setVoiceOn(false);
    setVoiceState("Finishing your answer…");
    recorderRef.current.stop();
  }

  function interruptQuestion() {
    speechRequestRef.current?.abort();
    audioSourceRef.current?.stop();
    setSpeaking(false);
    setVoiceState("Question interrupted. Listening…");
  }

  function recordAgain() {
    setAnswer("");
    setLiveText("");
    setVoiceReview(false);
    finalizedTranscriptRef.current = "";
    interimTranscriptRef.current = "";
    finalizedSegmentsRef.current.clear();
    startRecording();
  }

  function scheduleSilenceFinish() {
    if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current);
    silenceTimerRef.current = window.setTimeout(() => {
      silenceTimerRef.current = null;
      if (
        voiceSessionRef.current &&
        recorderRef.current?.state === "recording" &&
        !finalizingRef.current
      ) {
        stopListening();
      }
    }, 1800);
  }

  async function startVoice() {
    if (voiceSessionRef.current) return;
    setError("");
    voiceSessionRef.current = true;
    setVoiceSession(true);
    setVoiceState("Preparing live voice…");
    try {
      const audioContext = audioContextRef.current ?? new AudioContext();
      audioContextRef.current = audioContext;
      await audioContext.resume();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      const { access_token } = await api<{ access_token: string }>("/api/voice/token", { method: "POST" });
      const url = new URL("wss://api.deepgram.com/v1/listen");
      url.searchParams.set("model", "nova-3");
      url.searchParams.set("language", "en-US");
      url.searchParams.set("smart_format", "true");
      url.searchParams.set("interim_results", "true");
      url.searchParams.set("endpointing", "500");
      url.searchParams.set("utterance_end_ms", "1000");
      const socket = new WebSocket(url.toString(), ["bearer", access_token]);
      socketRef.current = socket;
      setVoiceState("Connecting to live transcription…");
      socket.onopen = () => {
        if (socketRef.current !== socket) return;
        keepAliveTimerRef.current = window.setInterval(() => {
          if (
            socket.readyState === WebSocket.OPEN &&
            recorderRef.current?.state !== "recording"
          ) {
            socket.send(JSON.stringify({ type: "KeepAlive" }));
          }
        }, 4000);
        const openingQuestion = interview?.turns?.slice().reverse()
          .find((turn) => turn.speaker === "interviewer")?.content;
        void (async () => {
          if (openingQuestion) {
            setVoiceState("Speaking the current question…");
            await speak(openingQuestion);
          }
          startRecording();
        })();
      };
      socket.onmessage = (event) => {
        let payload: {
          type?: string;
          is_final?: boolean;
          speech_final?: boolean;
          from_finalize?: boolean;
          start?: number;
          duration?: number;
          channel?: { alternatives?: { transcript?: string }[] };
        };
        try {
          payload = JSON.parse(event.data as string);
        } catch {
          return;
        }
        const transcript = payload.channel?.alternatives?.[0]?.transcript?.trim();
        if (transcript) {
          if (payload.is_final) {
            if (typeof payload.start === "number" && typeof payload.duration === "number") {
              const segmentKey = `${payload.start}:${payload.duration}`;
              finalizedSegmentsRef.current.set(segmentKey, transcript);
              finalizedTranscriptRef.current = [...finalizedSegmentsRef.current.values()].join(" ");
            } else {
              const priorFinalText = [...finalizedSegmentsRef.current.values()].join(" ")
                || finalizedTranscriptRef.current;
              const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
              const duplicateFinalize = payload.from_finalize
                && normalize(priorFinalText).includes(normalize(transcript));
              if (!duplicateFinalize) {
                finalizedTranscriptRef.current = [finalizedTranscriptRef.current, transcript].filter(Boolean).join(" ");
              }
            }
            interimTranscriptRef.current = "";
          } else {
            interimTranscriptRef.current = transcript;
          }
          setLiveText([finalizedTranscriptRef.current, interimTranscriptRef.current].filter(Boolean).join(" "));
        }
        if (payload.speech_final || payload.type === "UtteranceEnd") {
          scheduleSilenceFinish();
        } else if (transcript && silenceTimerRef.current !== null) {
          window.clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = null;
        }
        if (finalizingRef.current && (payload.speech_final || payload.from_finalize)) finishVoiceAnswer();
      };
      socket.onerror = () => {
        stopVoice();
        setVoiceState("Live transcription connection failed.");
        setError("Live transcription disconnected. Check the Deepgram key and network.");
      };
      socket.onclose = () => {
        if (socketRef.current === socket) {
          stopVoice();
          setVoiceState("Voice connection closed. Restart live voice to continue.");
          setError("Live transcription disconnected. Check the Deepgram key and network.");
        }
      };
    } catch (cause) {
      stopVoice();
      setVoiceState("Voice is off");
      setError(cause instanceof Error ? cause.message : "Could not start live voice.");
    }
  }

  async function finish() {
    setBusy(true);
    setError("");
    stopVoice();
    try {
      const result = await api<{ report: ScoreReport }>(`/api/interviews/${interviewId}/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      setReport(result.report);
      onComplete(result.report);
      await loadInterview();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not finish the interview.");
    } finally {
      setBusy(false);
    }
  }

  const waitingForRetry = interview?.turns?.at(-1)?.speaker === "candidate";

  return (
    <section className="page-shell interview-page">
      <div className="page-heading">
        <div><p className="eyebrow">PRACTICE ROOM</p><h1>{interview?.role_title || "Preparing your interview"}</h1>
          <p>New questions explore the role; clarification is asked only when an answer is unclear.</p></div>
        <button className="button button-quiet btn btn-ghost" onClick={onExit}>Exit room</button>
      </div>
      {report ? (
        <div className="panel score-panel">
          <div className="score-orb">{Math.round(report.overall_score)}<small>/100</small></div>
          <div><p className="eyebrow">INTERVIEW COMPLETE</p><h2>Your practice score</h2><FormattedText content={report.summary} /></div>
          {report.score_basis && <p className="muted">{report.score_basis}</p>}
          <div className="score-details">{[
            ["Technical", report.technical_score], ["Problem solving", report.problem_solving_score],
            ["Communication", report.communication_score],
          ].map(([label, score]) => <div key={String(label)}><span>{label}</span><b>{score}/100</b></div>)}</div>
          <div className="feedback-columns"><div><h3>Strengths</h3>{report.strengths.map((item, index) => <FormattedText content={item} key={`strength-${index}`} />)}</div>
            <div><h3>Next to improve</h3>{report.improvements.map((item, index) => <FormattedText content={item} key={`improvement-${index}`} />)}</div></div>
          {!!report.feedback_evidence?.length && <div className="feedback-evidence">
            <h3>Evidence from your answers</h3>
            {report.feedback_evidence.map((item, index) => <blockquote key={`${item.dimension}-${index}`}>
              <b>{item.dimension.replace("_", " ")}</b>
              <p>“{item.quote}”</p>
              <span>{item.observation}</span>
            </blockquote>)}
          </div>}
        </div>
      ) : (
        <div className="interview-grid">
          <div className="panel card transcript-panel">
            <div className="transcript-head"><span className="live-dot" /> Adaptive conversation <span>{interview?.turns?.filter((turn) => turn.speaker === "candidate").length || 0} answers</span></div>
            <div className="transcript-list">
              {interview?.turns?.map((turn, index) => <article className={`chat-turn ${turn.speaker}`} key={`${index}-${turn.speaker}`}>
                <span className="turn-avatar">{turn.speaker === "interviewer" ? <Sparkles size={16} /> : "Y"}</span>
                <div><label>{turn.speaker === "interviewer" ? "INTERVIEWER" : "YOU"}</label><p>{turn.content}</p></div>
              </article>)}
              {busy && <div className="thinking"><LoaderCircle className="spin" size={16} /> Reviewing your answer and preparing the next question…</div>}
              {!interview && !error && <div className="empty-state"><LoaderCircle className="spin" /> Connecting to your interview…</div>}
              <div className="live-caption">{liveText && <><span>LIVE TRANSCRIPT</span><p>{liveText}</p></>}</div>
            </div>
            <form className="answer-box" onSubmit={(event: FormEvent) => { event.preventDefault(); void submitAnswer(answer); }}>
              <textarea className="textarea" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Or type your answer here…" rows={3} disabled={busy || (voiceSession && !voiceReview)} />
              <div><span>{voiceReview ? "Review and correct the speech transcript before submitting" : voiceSession ? "Speak naturally; the transcript is editable before it is sent" : "Unclear answers may get a clarification question"}</span>
                <button className="button button-primary btn btn-primary" disabled={busy || !answer.trim() || (voiceSession && !voiceReview)}><Send size={15} /> {voiceReview ? "Submit transcript" : "Send answer"}</button></div>
            </form>
          </div>
          <aside className="panel card voice-panel">
            <div className={`voice-orb ${voiceOn ? "voice-active" : ""}`}><div><Activity size={34} /></div></div>
            <p className="eyebrow">LIVE VOICE</p><h2>{voiceOn ? "I’m listening" : "Speak naturally"}</h2>
            <p className="muted">{voiceState}. Audio streams live to Deepgram for transcription; the permanent key stays on your backend.</p>
            {voiceSession ? voiceOn
              ? <button className="button button-outline btn btn-outline" onClick={stopListening}><MicOff size={16} /> Finish answer</button>
              : speaking
                ? <button className="button button-outline btn btn-outline" onClick={interruptQuestion}><Mic size={16} /> Interrupt question</button>
                : voiceReview
                  ? <button className="button button-outline btn btn-outline" onClick={recordAgain}><Mic size={16} /> Record again</button>
                  : <button className="button button-outline btn btn-outline" onClick={stopVoice}><MicOff size={16} /> Turn voice off</button>
              : <button className="button button-dark btn btn-primary" onClick={() => void startVoice()}><Mic size={16} /> Start live voice</button>}
            <div className="voice-hint"><Sparkles size={15} /><span>Pause to finish a turn automatically, or use the controls. Review the transcript before sending; interrupt spoken questions whenever you like.</span></div>
            <button className="button button-end btn btn-error btn-outline" disabled={busy || !(interview?.turns?.some((turn) => turn.speaker === "candidate"))} onClick={() => void finish()}>
              {busy ? <LoaderCircle className="spin" size={16} /> : <PhoneOff size={16} />} Finish & get feedback
            </button>
            {waitingForRetry && <button className="retry-link" disabled={busy} onClick={() => void retryQuestion()}><Check size={14} /> Retry the next question</button>}
          </aside>
        </div>
      )}
      {error && <div className="alert alert-error">{error}</div>}
    </section>
  );
}
