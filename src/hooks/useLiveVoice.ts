import { useCallback, useEffect, useRef, useState } from 'react';
import {
  appendTranscriptChunk,
  computeRmsLevel,
  downsampleBuffer,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
} from '../lib/audio';
import type { APDistrict, LanguagePreference, ServiceGuide, VoicePersona, VoiceStatus } from '../types';

interface UseLiveVoiceOptions {
  language: LanguagePreference;
  district?: APDistrict;
  voicePersona: VoicePersona;
  onUserTranscript: (text: string, finalized?: boolean) => void;
  onAssistantTranscript: (text: string, finalized?: boolean) => void;
  onServiceGuide: (guide: ServiceGuide) => void;
}

export function useLiveVoice({
  language,
  district,
  voicePersona,
  onUserTranscript,
  onAssistantTranscript,
  onServiceGuide,
}: UseLiveVoiceOptions) {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [hasMic, setHasMic] = useState(true);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [speakerLevel, setSpeakerLevel] = useState(0);
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveAssistantDraft, setLiveAssistantDraft] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const isMutedRef = useRef(false);
  const userDraftRef = useRef('');
  const assistantDraftRef = useRef('');
  const speakerFadeTimerRef = useRef<number | null>(null);
  const connectTimerRef = useRef<number | null>(null);
  const responseTimerRef = useRef<number | null>(null);
  const pendingTextTurnsRef = useRef<string[]>([]);

  const clearWatchdogs = useCallback(() => {
    if (connectTimerRef.current) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
    if (responseTimerRef.current) {
      window.clearTimeout(responseTimerRef.current);
      responseTimerRef.current = null;
    }
  }, []);

  const callbacksRef = useRef({ onUserTranscript, onAssistantTranscript, onServiceGuide });
  callbacksRef.current = { onUserTranscript, onAssistantTranscript, onServiceGuide };

  const stopPlayback = useCallback(() => {
    if (speakerFadeTimerRef.current) {
      window.clearTimeout(speakerFadeTimerRef.current);
      speakerFadeTimerRef.current = null;
    }
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore already stopped nodes
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = outputCtxRef.current?.currentTime ?? 0;
    setSpeakerLevel(0);
  }, []);

  const cleanupMediaAndSocket = useCallback(() => {
    stopPlayback();

    if (mediaSourceRef.current) {
      try {
        mediaSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      mediaSourceRef.current = null;
    }

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    pendingTextTurnsRef.current = [];

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (speakerFadeTimerRef.current) {
      window.clearTimeout(speakerFadeTimerRef.current);
      speakerFadeTimerRef.current = null;
    }

    clearWatchdogs();
    setMicLevel(0);
    setSpeakerLevel(0);
  }, [clearWatchdogs, stopPlayback]);

  const flushUserDraft = useCallback(() => {
    const text = userDraftRef.current.trim();
    if (text) {
      callbacksRef.current.onUserTranscript(text, true);
    }
    userDraftRef.current = '';
    setLiveUserDraft('');
  }, []);

  const flushAssistantDraft = useCallback(() => {
    const text = assistantDraftRef.current.trim();
    if (text) {
      callbacksRef.current.onAssistantTranscript(text, true);
    }
    assistantDraftRef.current = '';
    setLiveAssistantDraft('');
  }, []);

  const playPcmChunk = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => undefined);
    }

    const float32 = pcm16Base64ToFloat32(base64Audio);
    if (float32.length === 0) return;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setStatus('speaking');
    setSpeakerLevel(Math.max(0.28, computeRmsLevel(float32)));

    if (speakerFadeTimerRef.current) {
      window.clearTimeout(speakerFadeTimerRef.current);
    }

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        speakerFadeTimerRef.current = window.setTimeout(() => {
          setSpeakerLevel(0);
          setStatus((prev) => (prev === 'speaking' ? 'listening' : prev));
        }, 90);
      }
    };
  }, []);

  const endCall = useCallback(() => {
    flushUserDraft();
    flushAssistantDraft();
    cleanupMediaAndSocket();
    setStatus('idle');
    setIsMuted(false);
    setMicNotice(null);
    setHasMic(true);
    isMutedRef.current = false;
  }, [cleanupMediaAndSocket, flushAssistantDraft, flushUserDraft]);

  const startCall = useCallback(
    async (initialTextTurn?: string) => {
      setErrorMessage(null);
      setMicNotice(null);
      cleanupMediaAndSocket();
      setStatus('connecting');
      userDraftRef.current = '';
      assistantDraftRef.current = '';
      setLiveUserDraft('');
      setLiveAssistantDraft('');

      // Start output AudioContext and WebSocket handshake immediately in parallel with mic access
      let outputCtx: AudioContext;
      try {
        outputCtx = new AudioContext({ sampleRate: 24000 });
      } catch {
        outputCtx = new AudioContext();
      }
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        language,
        voice: voicePersona,
      });
      if (district) {
        params.set('districtName', district.name);
        params.set('districtTe', district.teluguName);
        params.set('discom', district.discom);
        params.set('discomUrl', district.discomUrl);
        params.set('discomHelpline', district.discomHelpline);
      }

      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live?${params.toString()}`);
      wsRef.current = ws;

      connectTimerRef.current = window.setTimeout(() => {
        if (wsRef.current === ws) {
          setErrorMessage('Live voice took too long to connect. Please retry or use Text mode for an instant answer.');
          setStatus('error');
          cleanupMediaAndSocket();
        }
      }, 15_000);

      let wsReady = false;
      let streamResolved = false;
      let resolvedStream: MediaStream | null = null;
      let resolvedInputCtx: AudioContext | null = null;

      const attachMicIfReady = () => {
        if (!wsReady || !streamResolved || !resolvedStream || !resolvedInputCtx) return;
        if (processorRef.current || ws.readyState !== WebSocket.OPEN) return;

        const source = resolvedInputCtx.createMediaStreamSource(resolvedStream);
        mediaSourceRef.current = source;
        // 2048 samples (~128ms @ 16kHz) cuts round-trip speech send latency in half
        const processor = resolvedInputCtx.createScriptProcessor(2048, 1, 1);
        processorRef.current = processor;
        const activeInputCtx = resolvedInputCtx;
        if (activeInputCtx.state === 'suspended') {
          activeInputCtx.resume().catch(() => undefined);
        }

        processor.onaudioprocess = (e) => {
          if (wsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return;
          const rawChannel = e.inputBuffer.getChannelData(0);
          if (isMutedRef.current) {
            setMicLevel(0);
            return;
          }
          const resampled = downsampleBuffer(rawChannel, activeInputCtx.sampleRate, 16000);
          setMicLevel(computeRmsLevel(resampled));
          const pcmBase64 = float32ToPcm16Base64(resampled);
          try {
            ws.send(JSON.stringify({ type: 'audio', audio: pcmBase64 }));
          } catch {
            // ignore closing socket race
          }
        };

        source.connect(processor);
        processor.connect(activeInputCtx.destination);
      };

      // Resolve microphone asynchronously while the server finishes Gemini Live handshake
      (async () => {
        let stream: MediaStream | null = null;
        let detectedNotice: string | null = null;

        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
          detectedNotice =
            'No microphone is available in this browser. Live audio replies remain active — type your question below.';
        } else {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                channelCount: 1,
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
            });
          } catch (firstErr) {
            const name = firstErr instanceof DOMException ? firstErr.name : '';
            if (name === 'OverconstrainedError' || name === 'NotFoundError' || name === 'DevicesNotFoundError') {
              try {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true });
              } catch (fallbackErr) {
                const fbName = fallbackErr instanceof DOMException ? fallbackErr.name : '';
                if (fbName === 'NotFoundError' || fbName === 'DevicesNotFoundError') {
                  detectedNotice =
                    'No microphone device was found. You can type your question below and still hear spoken replies in Telugu or English.';
                } else if (fbName === 'NotAllowedError' || fbName === 'PermissionDeniedError') {
                  detectedNotice =
                    'Microphone access was denied. You can allow mic permission in browser settings, or type below to hear spoken replies.';
                } else if (fbName === 'NotReadableError' || fbName === 'TrackStartError') {
                  detectedNotice =
                    'Your microphone appears to be in use by another app. You can type below to continue with spoken replies.';
                } else {
                  detectedNotice =
                    'Microphone is unavailable right now. You can type below and still hear spoken replies.';
                }
              }
            } else if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
              detectedNotice =
                'Microphone access was denied. You can allow mic permission in browser settings, or type below to hear spoken replies.';
            } else if (name === 'NotReadableError' || name === 'TrackStartError') {
              detectedNotice =
                'Your microphone appears to be in use by another app. You can type below to continue with spoken replies.';
            } else {
              detectedNotice =
                'Microphone is unavailable right now. You can type below and still hear spoken replies.';
            }
          }
        }

        // Ignore if user ended call before mic resolved
        if (wsRef.current !== ws) {
          stream?.getTracks().forEach((t) => t.stop());
          return;
        }

        streamResolved = true;
        if (stream) {
          resolvedStream = stream;
          mediaStreamRef.current = stream;
          let inputCtx: AudioContext;
          try {
            inputCtx = new AudioContext({ sampleRate: 16000 });
          } catch {
            inputCtx = new AudioContext();
          }
          resolvedInputCtx = inputCtx;
          inputCtxRef.current = inputCtx;
          setHasMic(true);
          setMicNotice(null);
          attachMicIfReady();
        } else {
          setHasMic(false);
          setMicNotice(detectedNotice);
        }
      })();

      ws.onopen = () => {
        // wait for server { type: 'ready' } before streaming audio
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        try {
          const msg = JSON.parse(event.data as string);

          if (msg.type === 'ready') {
            if (connectTimerRef.current) {
              window.clearTimeout(connectTimerRef.current);
              connectTimerRef.current = null;
            }
            wsReady = true;
            const queuedTurns = [...pendingTextTurnsRef.current];
            pendingTextTurnsRef.current = [];
            const firstTurns = [
              ...(initialTextTurn?.trim() ? [initialTextTurn.trim()] : []),
              ...queuedTurns,
            ];
            setStatus(firstTurns.length > 0 ? 'thinking' : 'listening');
            attachMicIfReady();

            if (firstTurns.length > 0) {
              for (const turnText of firstTurns) {
                try {
                  ws.send(JSON.stringify({ type: 'text_turn', text: turnText }));
                  callbacksRef.current.onUserTranscript(turnText, true);
                } catch {
                  // ignore closing socket race
                }
              }
              if (responseTimerRef.current) window.clearTimeout(responseTimerRef.current);
              responseTimerRef.current = window.setTimeout(() => {
                if (wsRef.current === ws) {
                  setErrorMessage('Voice response took too long. Please retry or switch to Text mode.');
                  setStatus('error');
                  cleanupMediaAndSocket();
                }
              }, 25_000);
            }
          } else if (msg.type === 'audio' && msg.audio) {
            if (responseTimerRef.current) {
              window.clearTimeout(responseTimerRef.current);
              responseTimerRef.current = null;
            }
            // Finalize any pending user transcript when model starts speaking
            if (userDraftRef.current.trim()) {
              flushUserDraft();
            }
            playPcmChunk(msg.audio);
          } else if (msg.type === 'input_transcript' && msg.text) {
            userDraftRef.current = appendTranscriptChunk(userDraftRef.current, msg.text);
            setLiveUserDraft(userDraftRef.current);
          } else if (msg.type === 'output_transcript' && msg.text) {
            if (responseTimerRef.current) {
              window.clearTimeout(responseTimerRef.current);
              responseTimerRef.current = null;
            }
            assistantDraftRef.current = appendTranscriptChunk(assistantDraftRef.current, msg.text);
            setLiveAssistantDraft(assistantDraftRef.current);
          } else if (msg.type === 'interrupted') {
            if (responseTimerRef.current) {
              window.clearTimeout(responseTimerRef.current);
              responseTimerRef.current = null;
            }
            stopPlayback();
            flushAssistantDraft();
            setStatus('listening');
          } else if (msg.type === 'turn_complete') {
            if (responseTimerRef.current) {
              window.clearTimeout(responseTimerRef.current);
              responseTimerRef.current = null;
            }
            flushUserDraft();
            flushAssistantDraft();
            if (activeSourcesRef.current.size === 0) {
              setStatus('listening');
            }
          } else if (msg.type === 'service_guide' && msg.guide) {
            if (responseTimerRef.current) {
              window.clearTimeout(responseTimerRef.current);
              responseTimerRef.current = null;
            }
            callbacksRef.current.onServiceGuide(msg.guide as ServiceGuide);
          } else if (msg.type === 'error') {
            setErrorMessage(msg.message || 'Voice session encountered an error.');
            setStatus('error');
            cleanupMediaAndSocket();
          } else if (msg.type === 'closed') {
            flushUserDraft();
            flushAssistantDraft();
            cleanupMediaAndSocket();
            setStatus('idle');
          }
        } catch (err) {
          console.error('WS message error:', err);
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setErrorMessage('Could not connect to the live voice service. Please retry or use Text Desk.');
        setStatus('error');
        cleanupMediaAndSocket();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          flushUserDraft();
          flushAssistantDraft();
          cleanupMediaAndSocket();
          setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
        }
      };
    },
    [
      cleanupMediaAndSocket,
      district,
      flushAssistantDraft,
      flushUserDraft,
      language,
      playPcmChunk,
      stopPlayback,
      voicePersona,
    ]
  );

  const toggleMute = useCallback(() => {
    const next = !isMutedRef.current;
    isMutedRef.current = next;
    setIsMuted(next);
    if (next) setMicLevel(0);
  }, []);

  const sendTextDuringCall = useCallback(
    (text: string) => {
      const ws = wsRef.current;
      const clean = text.trim();
      if (!ws || !clean) return;
      if (ws.readyState === WebSocket.CONNECTING) {
        pendingTextTurnsRef.current.push(clean);
        return;
      }
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'text_turn', text: clean }));
        } catch {
          return;
        }
        callbacksRef.current.onUserTranscript(clean, true);
        setStatus((prev) => (prev === 'speaking' ? prev : 'thinking'));
        if (responseTimerRef.current) window.clearTimeout(responseTimerRef.current);
        responseTimerRef.current = window.setTimeout(() => {
          if (wsRef.current === ws) {
            setErrorMessage('Voice response took too long. Please retry or switch to Text mode.');
            setStatus('error');
            cleanupMediaAndSocket();
          }
        }, 25_000);
      }
    },
    [cleanupMediaAndSocket]
  );

  // Push mid-session context updates when language or district changes while call is live
  useEffect(() => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      try {
        ws.send(
          JSON.stringify({
            type: 'context_update',
            language,
            district: district
              ? {
                  name: district.name,
                  teluguName: district.teluguName,
                  discom: district.discom,
                  discomUrl: district.discomUrl,
                  discomHelpline: district.discomHelpline,
                }
              : null,
          })
        );
      } catch {
        // ignore closing socket race
      }
    }
  }, [language, district]);

  // Ensure mic & socket are released cleanly on unmount
  useEffect(() => {
    return () => {
      cleanupMediaAndSocket();
    };
  }, [cleanupMediaAndSocket]);

  return {
    status,
    isActive: status === 'connecting' || status === 'listening' || status === 'thinking' || status === 'speaking' || status === 'reconnecting',
    isMuted,
    hasMic,
    micNotice,
    micLevel,
    speakerLevel,
    errorMessage,
    liveUserDraft,
    liveAssistantDraft,
    startCall,
    endCall,
    toggleMute,
    sendTextDuringCall,
    clearError: () => setErrorMessage(null),
    clearMicNotice: () => setMicNotice(null),
  };
}
