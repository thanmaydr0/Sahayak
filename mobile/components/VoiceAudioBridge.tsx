import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { PermissionsAndroid, Platform, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import type { VoiceAudioChunk } from '@/lib/voiceAgent';

export type BridgeListeningState = 'idle' | 'listening' | 'recording' | 'speaking';

export type VoiceAudioBridgeHandle = {
  startListening: (handsFree?: boolean) => Promise<void>;
  commitTurn: () => void;
  stopListening: () => void;
  playAudio: (chunks: VoiceAudioChunk[], fallbackSpeechText: string, autoResume?: boolean) => void;
  stopPlayback: () => void;
};

type VoiceAudioBridgeProps = {
  onStateChange: (state: BridgeListeningState) => void;
  onSpeechCaptured: (audioBase64: string, mimeType: string) => void;
  onPlaybackEnded: (autoResume: boolean) => void;
  onBridgeError: (message: string) => void;
};

const VOICE_BRIDGE_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<script>
(function () {
  var stream = null;
  var audioCtx = null;
  var analyser = null;
  var recorder = null;
  var chunks = [];
  var activeMime = '';
  var vadTimer = null;
  var idleTimeoutTimer = null;
  var activeAudio = null;
  var currentState = 'idle';
  var handsFreeMode = false;
  var heardSpeech = false;
  var speechStartedAt = 0;
  var lastSpeechAt = 0;
  var recordingStartedAt = 0;
  var noiseFloor = 0.012;
  var playbackGen = 0;
  var pendingAutoResume = false;

  function post(type, extra) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({ type: type }, extra || {})));
      }
    } catch (_) {}
  }

  function setState(next) {
    if (currentState !== next) {
      currentState = next;
      post('state', { state: next });
    }
  }

  function ensureAudioCtx() {
    if (!audioCtx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch (_) {}
    }
  }

  function pickMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    var candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < candidates.length; i += 1) {
      if (!MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(candidates[i])) {
        return candidates[i];
      }
    }
    return '';
  }

  function clearVadTimers() {
    if (vadTimer) { clearInterval(vadTimer); vadTimer = null; }
    if (idleTimeoutTimer) { clearTimeout(idleTimeoutTimer); idleTimeoutTimer = null; }
  }

  function releaseMicStream() {
    if (stream) {
      try {
        stream.getTracks().forEach(function (track) { track.stop(); });
      } catch (_) {}
      stream = null;
      analyser = null;
    }
  }

  function cancelActiveMedia() {
    playbackGen += 1;
    if (activeAudio) {
      try {
        activeAudio.onended = null;
        activeAudio.onerror = null;
        activeAudio.pause();
        activeAudio.src = '';
      } catch (_) {}
      activeAudio = null;
    }
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_) {}
  }

  function stopPlayback() {
    cancelActiveMedia();
    if (currentState === 'speaking') {
      setState('idle');
    }
  }

  function sendRecordedBlob(blob) {
    if (!blob || blob.size < 700) {
      if (handsFreeMode && currentState !== 'speaking') {
        startCaptureCycle();
      } else {
        setState('idle');
      }
      return;
    }
    var reader = new FileReader();
    reader.onloadend = function () {
      var dataUrl = typeof reader.result === 'string' ? reader.result : '';
      var comma = dataUrl.indexOf(',');
      var base64 = comma >= 0 ? dataUrl.slice(comma + 1) : '';
      if (!base64) {
        setState('idle');
        return;
      }
      post('audio', { base64: base64, mimeType: activeMime || blob.type || 'audio/webm' });
    };
    reader.readAsDataURL(blob);
  }

  function startCaptureCycle() {
    clearVadTimers();
    if (!stream) return;
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.onstop = null; recorder.stop(); } catch (_) {}
    }

    chunks = [];
    heardSpeech = false;
    speechStartedAt = 0;
    lastSpeechAt = 0;
    recordingStartedAt = Date.now();
    activeMime = pickMime();

    try {
      recorder = activeMime ? new MediaRecorder(stream, { mimeType: activeMime }) : new MediaRecorder(stream);
    } catch (_) {
      try {
        recorder = new MediaRecorder(stream);
      } catch (err) {
        post('error', { message: 'Audio recorder is not available on this device.' });
        setState('idle');
        return;
      }
    }

    recorder.ondataavailable = function (event) {
      if (event && event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    var shouldDiscardOnStop = false;
    recorder.onstop = function () {
      if (shouldDiscardOnStop) {
        chunks = [];
        return;
      }
      if (!heardSpeech) {
        chunks = [];
        if (handsFreeMode && Date.now() - recordingStartedAt < 42000) {
          startCaptureCycle();
        } else {
          releaseMicStream();
          setState('idle');
        }
        return;
      }
      var blob = new Blob(chunks, { type: activeMime || 'audio/webm' });
      chunks = [];
      setState('idle');
      sendRecordedBlob(blob);
    };

    try {
      recorder.start();
    } catch (_) {
      post('error', { message: 'Could not start microphone capture.' });
      setState('idle');
      return;
    }
    setState('listening');

    if (!analyser && audioCtx) {
      try {
        var source = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
      } catch (_) {}
    }

    var timeData = analyser ? new Uint8Array(analyser.fftSize) : null;
    var speechFrameCount = 0;

    vadTimer = setInterval(function () {
      if (!recorder || recorder.state !== 'recording') return;
      var now = Date.now();

      if (analyser && timeData) {
        analyser.getByteTimeDomainData(timeData);
        var sumSq = 0;
        for (var i = 0; i < timeData.length; i += 1) {
          var v = (timeData[i] - 128) / 128;
          sumSq += v * v;
        }
        var rms = Math.sqrt(sumSq / timeData.length);
        if (!heardSpeech) {
          noiseFloor = noiseFloor * 0.92 + Math.min(rms, 0.04) * 0.08;
        }
        var threshold = Math.max(0.02, noiseFloor * 2.3);
        if (rms >= threshold) {
          speechFrameCount += 1;
          if (!heardSpeech && speechFrameCount >= 2) {
            heardSpeech = true;
            speechStartedAt = now;
            setState('recording');
          }
          if (heardSpeech) lastSpeechAt = now;
        } else {
          speechFrameCount = 0;
        }
      } else if (now - recordingStartedAt > 300) {
        heardSpeech = true;
        speechStartedAt = recordingStartedAt;
        lastSpeechAt = now;
        setState('recording');
      }

      if (heardSpeech && lastSpeechAt > 0 && now - lastSpeechAt >= 950 && now - speechStartedAt >= 450) {
        clearVadTimers();
        if (recorder && recorder.state === 'recording') recorder.stop();
        return;
      }

      if (heardSpeech && now - speechStartedAt >= 14000) {
        clearVadTimers();
        if (recorder && recorder.state === 'recording') recorder.stop();
        return;
      }

      if (!heardSpeech && now - recordingStartedAt >= 9500) {
        clearVadTimers();
        shouldDiscardOnStop = !handsFreeMode;
        if (recorder && recorder.state === 'recording') {
          recorder.onstop = function () {
            chunks = [];
            if (handsFreeMode) {
              startCaptureCycle();
            } else {
              releaseMicStream();
              setState('idle');
            }
          };
          recorder.stop();
        }
      }
    }, 65);

    idleTimeoutTimer = setTimeout(function () {
      if (!heardSpeech) {
        handsFreeMode = false;
        window.__sahayakBridge.stopListening();
      }
    }, 45000);
  }

  function finishPlayback(gen) {
    if (gen !== playbackGen) return;
    activeAudio = null;
    setState('idle');
    post('playback_ended', { autoResume: pendingAutoResume });
  }

  function speakDeviceFallback(text, gen) {
    if (gen !== playbackGen) return;
    if (!text || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
      finishPlayback(gen);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      var utt = new SpeechSynthesisUtterance(text);
      utt.rate = 1.03;
      utt.onend = function () { finishPlayback(gen); };
      utt.onerror = function () { finishPlayback(gen); };
      window.speechSynthesis.speak(utt);
    } catch (_) {
      finishPlayback(gen);
    }
  }

  window.__sahayakBridge = {
    startListening: async function (handsFree) {
      handsFreeMode = Boolean(handsFree);
      stopPlayback();
      ensureAudioCtx();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        post('error', { message: 'Microphone recording is not supported in this WebView.' });
        return;
      }

      try {
        if (!stream || stream.getTracks().every(function (t) { return t.readyState === 'ended'; })) {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        }
        startCaptureCycle();
      } catch (err) {
        post('error', {
          message: 'Microphone permission was not granted. Enable mic access or type your question.',
        });
        setState('idle');
      }
    },

    commitTurn: function () {
      clearVadTimers();
      heardSpeech = true;
      if (recorder && recorder.state === 'recording') {
        recorder.stop();
      } else {
        setState('idle');
      }
    },

    stopListening: function () {
      handsFreeMode = false;
      clearVadTimers();
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.onstop = function () {
            chunks = [];
            releaseMicStream();
            setState('idle');
          };
          recorder.stop();
          return;
        } catch (_) {}
      }
      releaseMicStream();
      setState('idle');
    },

    playAudio: function (audioChunks, fallbackText, autoResume) {
      clearVadTimers();
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.onstop = function () { chunks = []; };
          recorder.stop();
        } catch (_) {}
      }
      cancelActiveMedia();
      playbackGen += 1;
      var gen = playbackGen;
      pendingAutoResume = Boolean(autoResume);
      ensureAudioCtx();
      setState('speaking');

      var list = Array.isArray(audioChunks) ? audioChunks : [];
      if (!list.length) {
        speakDeviceFallback(fallbackText, gen);
        return;
      }

      var idx = 0;
      function playNext() {
        if (gen !== playbackGen) return;
        if (idx >= list.length) {
          finishPlayback(gen);
          return;
        }
        var item = list[idx];
        idx += 1;
        if (!item || !item.base64) {
          playNext();
          return;
        }
        try {
          var audio = new Audio('data:' + (item.mime || 'audio/wav') + ';base64,' + item.base64);
          activeAudio = audio;
          audio.onended = function () { playNext(); };
          audio.onerror = function () { speakDeviceFallback(fallbackText, gen); };
          var playPromise = audio.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(function () { speakDeviceFallback(fallbackText, gen); });
          }
        } catch (_) {
          speakDeviceFallback(fallbackText, gen);
        }
      }

      playNext();
    },

    stopPlayback: stopPlayback,
  };

  post('ready');
})();
</script>
</body>
</html>`;

export async function requestMicPermissionIfNeeded(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    const permission = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
    if (await PermissionsAndroid.check(permission)) return true;
    const result = await PermissionsAndroid.request(permission);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export const VoiceAudioBridge = forwardRef<VoiceAudioBridgeHandle, VoiceAudioBridgeProps>(
  function VoiceAudioBridge({ onStateChange, onSpeechCaptured, onPlaybackEnded, onBridgeError }, ref) {
    const webViewRef = useRef<WebView<object>>(null);
    const pendingScriptRef = useRef<string | null>(null);
    const readyRef = useRef(false);

    const runScript = useCallback((code: string) => {
      if (!readyRef.current || !webViewRef.current) {
        pendingScriptRef.current = code;
        return;
      }
      webViewRef.current.injectJavaScript(`${code};true;`);
    }, []);

    useEffect(() => () => {
      if (readyRef.current && webViewRef.current) {
        try {
          webViewRef.current.injectJavaScript(
            'window.__sahayakBridge && (window.__sahayakBridge.stopListening(), window.__sahayakBridge.stopPlayback());true;',
          );
        } catch {
          // Ignore unmount race.
        }
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        startListening: async (handsFree = true) => {
          const granted = await requestMicPermissionIfNeeded();
          if (!granted) {
            onBridgeError('Microphone permission is required for voice help.');
            return;
          }
          runScript(`window.__sahayakBridge && window.__sahayakBridge.startListening(${Boolean(handsFree)})`);
        },
        commitTurn: () => {
          runScript('window.__sahayakBridge && window.__sahayakBridge.commitTurn()');
        },
        stopListening: () => {
          runScript('window.__sahayakBridge && window.__sahayakBridge.stopListening()');
        },
        playAudio: (chunks, fallbackSpeechText, autoResume = false) => {
          const payload = JSON.stringify({ chunks, fallbackSpeechText, autoResume });
          runScript(
            `window.__sahayakBridge && (function(p){window.__sahayakBridge.playAudio(p.chunks,p.fallbackSpeechText,p.autoResume);})(${payload})`,
          );
        },
        stopPlayback: () => {
          runScript('window.__sahayakBridge && window.__sahayakBridge.stopPlayback()');
        },
      }),
      [onBridgeError, runScript],
    );

    const handleMessage = useCallback(
      (event: WebViewMessageEvent) => {
        try {
          const data = JSON.parse(event.nativeEvent.data) as {
            type?: string;
            state?: BridgeListeningState;
            base64?: string;
            mimeType?: string;
            autoResume?: boolean;
            message?: string;
          };
          if (data.type === 'ready') {
            readyRef.current = true;
            if (pendingScriptRef.current && webViewRef.current) {
              const queued = pendingScriptRef.current;
              pendingScriptRef.current = null;
              webViewRef.current.injectJavaScript(`${queued};true;`);
            }
            return;
          }
          if (data.type === 'state' && data.state) {
            onStateChange(data.state);
            return;
          }
          if (data.type === 'audio' && data.base64) {
            onSpeechCaptured(data.base64, data.mimeType || 'audio/webm');
            return;
          }
          if (data.type === 'playback_ended') {
            onPlaybackEnded(Boolean(data.autoResume));
            return;
          }
          if (data.type === 'error' && data.message) {
            onBridgeError(data.message);
          }
        } catch {
          // Ignore malformed bridge events.
        }
      },
      [onBridgeError, onPlaybackEnded, onSpeechCaptured, onStateChange],
    );

    return (
      <View pointerEvents="none" style={styles.container}>
        <WebView
          ref={webViewRef}
          source={{ html: VOICE_BRIDGE_HTML, baseUrl: 'https://sahayak.local/' }}
          originWhitelist={['*']}
          javaScriptEnabled
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          mediaCapturePermissionGrantType="grant"
          onMessage={handleMessage}
          style={styles.webview}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    bottom: 0,
    height: 1,
    opacity: 0.01,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
    width: 1,
  },
  webview: {
    height: 1,
    width: 1,
  },
});
