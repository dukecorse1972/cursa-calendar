import { safeSetInnerHTML, escapeHtml, setupFocusTrap } from '../../utils/dom';
import { GeminiGradesService } from '../../services/geminiGradesService';
import {
  AISyllabusExtraction,
  GradesChatTurn,
  SubjectGradesConfig
} from '../../../shared/gradesTypes';
import {
  decomposeCompositeItems,
  mergeSyllabusPreservingData
} from '../../../shared/gradesCalculator';
import {
  saveSubjectGrades,
  getSubjectGradesHistory,
  pushSubjectGradesVersion
} from '../../services/gradesStorage';
import { GRADES_ICONS } from './gradesIcons';
import { injectGradesStyles } from './gradesStyles';
import { ThemeManager } from '../../theme/ThemeManager';

export class GradesChatModal {
  private static instance: GradesChatModal | null = null;
  private overlayEl: HTMLElement | null = null;
  private currentSubject: string = '';
  private currentCredits: number = 6;
  private existingConfig: SubjectGradesConfig | null = null;
  private preserveExistingData: boolean = true;
  private history: GradesChatTurn[] = [];
  private onFinished: ((config: SubjectGradesConfig) => void) | null = null;
  private focusTrapCleanup: (() => void) | null = null;
  private pendingExtraction: AISyllabusExtraction | null = null;
  private isThinking: boolean = false;
  private mediaRecorder: MediaRecorder | null = null;
  private isRecordingVoice: boolean = false;
  private activeVoiceTeardown: ((cancel: boolean) => void) | null = null;

  public static getInstance(): GradesChatModal {
    if (!GradesChatModal.instance) {
      GradesChatModal.instance = new GradesChatModal();
    }
    return GradesChatModal.instance;
  }

  private constructor() {}

  public open(
    subjectName: string,
    credits: number,
    onFinished: (config: SubjectGradesConfig) => void,
    existingConfig: SubjectGradesConfig | null = null
  ): void {
    injectGradesStyles();
    this.currentSubject = subjectName;
    this.currentCredits = credits || 6;
    this.existingConfig = existingConfig;
    this.preserveExistingData = true;
    this.history = [];
    this.onFinished = onFinished;
    this.pendingExtraction = null;
    this.isThinking = false;

    this.render();
  }

  public close(): void {
    if (this.activeVoiceTeardown) {
      const teardown = this.activeVoiceTeardown;
      this.activeVoiceTeardown = null;
      teardown(true);
    }
    if (this.focusTrapCleanup) {
      this.focusTrapCleanup();
      this.focusTrapCleanup = null;
    }
    if (this.overlayEl) {
      this.overlayEl.remove();
      this.overlayEl = null;
    }
  }

  private render(): void {
    if (this.overlayEl) {
      this.overlayEl.remove();
    }

    const overlay = document.createElement('div');
    overlay.id = 'cursa-grades-chat-modal-overlay';
    overlay.setAttribute('data-cg-theme', ThemeManager.getInstance().getTheme().toLowerCase());

    const geminiService = GeminiGradesService.getInstance();
    const hasKey = geminiService.hasApiKey();
    const hasExisting = Boolean(this.existingConfig && this.existingConfig.items.length > 0);

    safeSetInnerHTML(
      overlay,
      `
      <div id="cursa-grades-chat-card" class="cg-chat-card">
        <div class="cg-chat-header">
          <div style="display: flex; align-items: center; gap: 12px;">
            <div style="
              width: 36px;
              height: 36px;
              border-radius: 10px;
              background: linear-gradient(135deg, #2563eb 0%, #7c3aed 100%);
              display: flex;
              align-items: center;
              justify-content: center;
              color: #ffffff;
              flex-shrink: 0;
            ">${GRADES_ICONS.sparkles(18)}</div>
            <div>
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span style="font-weight: 600; font-size: 15px;">Asistente de Guía Docente</span>
                <span class="cg-pill cg-pill-accent">${escapeHtml(this.currentSubject)}</span>
              </div>
              <div style="font-size: 12px; color: var(--cg-muted); margin-top: 1px;">
                Gemini 2.5 Flash · Conversación multi-turno con cortes por ítem y bloque
              </div>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 6px;">
            <!-- 059: Subtle Version History Popover -->
            <div style="position: relative;">
              <button id="cursa-chat-history-btn" type="button" class="cg-btn cg-btn-sm" title="Historial de versiones guardadas">
                ${GRADES_ICONS.clock(13)}
                <span>${getSubjectGradesHistory(this.currentSubject).length}</span>
              </button>
              <div id="cursa-chat-history-popover" style="
                display: none;
                position: absolute;
                top: 34px;
                right: 0;
                width: 320px;
                z-index: 100;
                background: var(--cg-surface);
                border: 1px solid var(--cg-border);
                border-radius: 12px;
                box-shadow: 0 12px 32px rgba(0,0,0,0.35);
                padding: 8px;
                flex-direction: column;
                gap: 6px;
              ">
                <div style="font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--cg-muted); padding: 2px 6px;">
                  Versiones guardadas (${getSubjectGradesHistory(this.currentSubject).length}/5)
                </div>
                ${
                  getSubjectGradesHistory(this.currentSubject).length === 0
                    ? `<div style="font-size: 12px; color: var(--cg-muted); padding: 8px 6px;">Aún no hay versiones guardadas para esta asignatura.</div>`
                    : getSubjectGradesHistory(this.currentSubject)
                        .map((ver, idx) => {
                          const d = new Date(ver.savedAt);
                          const ts = `${d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} · ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
                          return `
                            <div style="padding: 8px 10px; border-radius: 9px; border: 1px solid var(--cg-border-subtle); background: var(--cg-bg); display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                              <div style="min-width: 0;">
                                <div style="font-size: 12px; font-weight: 600; color: var(--cg-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(ver.summary)}">${escapeHtml(ver.summary)}</div>
                                <div style="font-size: 10.5px; color: var(--cg-muted);">${escapeHtml(ts)} · ${escapeHtml(ver.source)}</div>
                              </div>
                              ${
                                idx === 0
                                  ? `<span class="cg-pill cg-pill-accent" style="font-size: 10px; padding: 2px 7px;">Actual</span>`
                                  : `<button type="button" class="cg-btn cg-btn-sm cursa-restore-version-btn" data-ver-idx="${idx}">Restaurar</button>`
                              }
                            </div>
                          `;
                        })
                        .join('')
                }
              </div>
            </div>
            <button id="cursa-chat-close-btn" type="button" class="cg-btn cg-btn-ghost" style="width: 32px; height: 32px; padding: 0; justify-content: center;" title="Cerrar">
              ${GRADES_ICONS.x(16)}
            </button>
          </div>
        </div>

        <div id="cursa-api-key-banner" style="
          ${hasKey ? 'display: none;' : 'display: flex;'}
          background: var(--cg-surface-2);
          border-bottom: 1px solid var(--cg-border);
          padding: 10px 18px;
          font-size: 12px;
          flex-direction: column;
          gap: 8px;
        ">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span><strong>Clave de Gemini API</strong> (gratuita en Google AI Studio):</span>
            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" style="color: var(--cg-accent); font-weight: 600; text-decoration: none;">Obtener gratis ↗</a>
          </div>
          <div style="font-size: 11px; color: var(--cg-muted); line-height: 1.4;">
            Al usar el chat o notas de voz con tu clave, el texto y el audio se envían directamente a la API de Google Gemini bajo los términos de tu cuenta de Google AI Studio. Si prefieres no enviar nada a la nube, usa <strong>Modo Local</strong>.
          </div>
          <div style="display: flex; gap: 8px;">
            <input id="cursa-api-key-input" type="password" placeholder="Pega tu clave (AIzaSy...)" style="
              flex: 1;
              height: 30px;
              padding: 0 10px;
              border-radius: 8px;
              border: 1px solid var(--cg-border);
              font-size: 12px;
              background: var(--cg-bg);
              color: var(--cg-text);
              outline: none;
            " />
            <button id="cursa-api-key-save-btn" type="button" class="cg-btn cg-btn-primary cg-btn-sm">Guardar</button>
            <button id="cursa-use-offline-btn" type="button" class="cg-btn cg-btn-sm">Modo Local</button>
          </div>
        </div>

        ${
          hasExisting
            ? `<div style="
                padding: 8px 18px;
                background: var(--cg-accent-soft);
                border-bottom: 1px solid var(--cg-accent-border);
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                font-size: 12px;
              ">
                <label style="display: inline-flex; align-items: center; gap: 8px; cursor: pointer; color: var(--cg-text); font-weight: 500;">
                  <input id="cursa-preserve-grades-chk" type="checkbox" checked style="accent-color: var(--cg-accent); cursor: pointer;" />
                  <span>Conservar mis notas ya puestas y eventos de calendario vinculados</span>
                </label>
                <span style="color: var(--cg-muted);">${this.existingConfig!.items.length} hitos actuales</span>
              </div>`
            : ''
        }

        <div id="cursa-chat-messages" class="cg-chat-messages">
          <div style="display: flex; gap: 10px; align-items: flex-start;">
            <div style="
              width: 28px;
              height: 28px;
              border-radius: 8px;
              background: linear-gradient(135deg, #2563eb, #7c3aed);
              color: #ffffff;
              display: flex;
              align-items: center;
              justify-content: center;
              flex-shrink: 0;
            ">${GRADES_ICONS.sparkles(14)}</div>
            <div class="cg-chat-bubble-bot">
              <div>
                ${
                  hasExisting
                    ? `Tengo en cuenta tu configuración actual de <strong>${escapeHtml(this.currentSubject)}</strong>. Dime qué quieres cambiar o pega la guía docente completa.`
                    : `Explícame con tus palabras o pega la guía docente de <strong>${escapeHtml(this.currentSubject)}</strong>.`
                }
              </div>
              <div style="margin-top: 6px; color: var(--cg-muted); font-size: 12.5px;">
                Puedo separar bloques y temas, calcular pesos globales, detectar notas mínimas <em>por bloque</em> o <em>por examen concreto</em>, y puedes pedirme correcciones en varios mensajes.
              </div>
              <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px;">
                <button type="button" class="cg-btn cg-btn-sm cursa-quick-starter-btn" data-text="50% Teoría y 50% Prácticas. Mínimo 4.0 en cada bloque para hacer media. Teoría: Test 30% y Examen de problemas 70% (mínimo 4.0 en problemas). Prácticas: 4 temas de 25% cada uno; Tema 1 ya aprobado con 7.33.">
                  50% Teoría + 50% Prácticas (con cortes)
                </button>
                <button type="button" class="cg-btn cg-btn-sm cursa-quick-starter-btn" data-text="Examen final 60% con nota mínima de 4.5, prácticas de laboratorio 25% y dos parciales que valen 15% en total.">
                  Final 60% (corte 4.5) + Lab 25% + Parciales 15%
                </button>
              </div>
            </div>
          </div>
        </div>

        <div id="cursa-voice-rec-bar" style="
          display: none;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 10px 16px;
          background: var(--cg-danger-soft);
          border-top: 1px solid var(--cg-danger-border);
          font-size: 12.5px;
        ">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="width: 10px; height: 10px; border-radius: 50%; background: var(--cg-danger); display: inline-block; box-shadow: 0 0 0 4px var(--cg-danger-soft);"></span>
            <strong style="color: var(--cg-danger);">Grabando</strong>
            <span id="cursa-voice-timer" class="cg-num" style="font-weight: 700; color: var(--cg-text); min-width: 42px;">00:00</span>
            <div id="cursa-voice-meter" style="display: inline-flex; align-items: flex-end; gap: 3px; height: 16px;">
              <span class="cursa-vm-bar" style="width: 3px; height: 4px; border-radius: 2px; background: var(--cg-danger); transition: height 80ms ease;"></span>
              <span class="cursa-vm-bar" style="width: 3px; height: 6px; border-radius: 2px; background: var(--cg-danger); transition: height 80ms ease;"></span>
              <span class="cursa-vm-bar" style="width: 3px; height: 5px; border-radius: 2px; background: var(--cg-danger); transition: height 80ms ease;"></span>
              <span class="cursa-vm-bar" style="width: 3px; height: 7px; border-radius: 2px; background: var(--cg-danger); transition: height 80ms ease;"></span>
              <span class="cursa-vm-bar" style="width: 3px; height: 4px; border-radius: 2px; background: var(--cg-danger); transition: height 80ms ease;"></span>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <button id="cursa-voice-cancel-btn" type="button" class="cg-btn cg-btn-sm">Cancelar</button>
            <button id="cursa-voice-send-btn" type="button" class="cg-btn cg-btn-primary cg-btn-sm">Enviar audio</button>
          </div>
        </div>

        <div id="cursa-chat-input-bar" class="cg-chat-input-bar">
          <button id="cursa-chat-voice-btn" type="button" class="cg-btn" style="height: 40px; padding: 0 11px; border-radius: 12px;" title="Grabar nota de voz (Gemini 2.5 Flash)">
            ${GRADES_ICONS.mic(15)}
          </button>
          <textarea id="cursa-chat-input" class="cg-chat-textarea" rows="1" placeholder="Pega la guía docente o pide un ajuste... (Enter envía, Shift+Enter salto de línea)"></textarea>
          <button id="cursa-chat-send-btn" type="button" class="cg-btn cg-btn-primary" style="width: 40px; height: 40px; padding: 0; justify-content: center; border-radius: 12px;" title="Enviar">
            ${GRADES_ICONS.send(15)}
          </button>
        </div>
      </div>
    `
    );

    document.body.appendChild(overlay);
    this.overlayEl = overlay;
    this.focusTrapCleanup = setupFocusTrap(overlay);

    this.attachEventListeners();
  }

  private attachEventListeners(): void {
    if (!this.overlayEl) return;

    this.overlayEl.querySelector('#cursa-chat-close-btn')?.addEventListener('click', () => this.close());

    // 059: Version History Popover toggle & restore
    const histBtn = this.overlayEl.querySelector('#cursa-chat-history-btn');
    const histPop = this.overlayEl.querySelector('#cursa-chat-history-popover') as HTMLElement | null;
    histBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (histPop) {
        histPop.style.display = histPop.style.display === 'flex' ? 'none' : 'flex';
      }
    });
    this.overlayEl.querySelectorAll<HTMLButtonElement>('.cursa-restore-version-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-ver-idx') || '-1', 10);
        const list = getSubjectGradesHistory(this.currentSubject);
        const target = list[idx];
        if (!target) return;
        const restored = JSON.parse(JSON.stringify(target.config)) as SubjectGradesConfig;
        saveSubjectGrades(restored);
        this.close();
        if (this.onFinished) {
          this.onFinished(restored);
        }
      });
    });

    // 224: Voice note recording -> Gemini multimodal audio extraction
    const voiceBtn = this.overlayEl.querySelector('#cursa-chat-voice-btn') as HTMLButtonElement | null;
    const voiceRecBar = this.overlayEl.querySelector('#cursa-voice-rec-bar') as HTMLElement | null;
    const chatInputBar = this.overlayEl.querySelector('#cursa-chat-input-bar') as HTMLElement | null;
    const voiceTimerEl = this.overlayEl.querySelector('#cursa-voice-timer') as HTMLElement | null;
    const voiceCancelBtn = this.overlayEl.querySelector('#cursa-voice-cancel-btn') as HTMLButtonElement | null;
    const voiceSendBtn = this.overlayEl.querySelector('#cursa-voice-send-btn') as HTMLButtonElement | null;

    let cancelVoiceRequested = false;

    const stopActiveRecorder = (cancel: boolean) => {
      cancelVoiceRequested = cancel;
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop();
      }
    };

    voiceCancelBtn?.addEventListener('click', () => stopActiveRecorder(true));
    voiceSendBtn?.addEventListener('click', () => stopActiveRecorder(false));

    voiceBtn?.addEventListener('click', async () => {
      if (this.isThinking) return;
      if (this.isRecordingVoice && this.mediaRecorder) {
        stopActiveRecorder(false);
        return;
      }
      const geminiSvc = GeminiGradesService.getInstance();
      const readyKey = await geminiSvc.initSecureKey();
      if (!readyKey) {
        const apiKeyBanner = this.overlayEl?.querySelector('#cursa-api-key-banner') as HTMLElement | null;
        if (apiKeyBanner) apiKeyBanner.style.display = 'flex';
        this.addBotMessage('Configura tu clave gratuita de Gemini API arriba para usar notas de voz.');
        return;
      }
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        this.addBotMessage('Tu entorno actual no soporta grabación de audio.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
        // If the modal was closed while waiting for microphone permission, release tracks immediately
        if (!this.overlayEl) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        const chunks: BlobPart[] = [];
        const preferredMime =
          typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported('audio/webm')
              ? 'audio/webm'
              : '';
        const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
        this.mediaRecorder = recorder;
        this.isRecordingVoice = true;
        cancelVoiceRequested = false;

        if (voiceRecBar) voiceRecBar.style.display = 'flex';
        if (chatInputBar) chatInputBar.style.display = 'none';

        const startedAt = Date.now();
        if (voiceTimerEl) voiceTimerEl.textContent = '00:00';
        const tickInterval = setInterval(() => {
          const secs = Math.floor((Date.now() - startedAt) / 1000);
          if (voiceTimerEl) {
            voiceTimerEl.textContent = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
          }
        }, 250);

        // Live audio level meter so user knows microphone is actively picking up voice
        let audioCtx: AudioContext | null = null;
        let meterRaf: number | null = null;
        try {
          const AudioCtxCtor = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioCtxCtor) {
            audioCtx = new AudioCtxCtor();
            const source = audioCtx.createMediaStreamSource(stream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);
            const freqData = new Uint8Array(analyser.frequencyBinCount);
            const bars = Array.from(this.overlayEl?.querySelectorAll<HTMLElement>('.cursa-vm-bar') || []);
            const updateMeter = () => {
              if (!this.isRecordingVoice) return;
              analyser.getByteFrequencyData(freqData);
              bars.forEach((bar, i) => {
                const val = freqData[i * 2 + 1] || 0;
                const h = Math.max(4, Math.min(16, Math.round((val / 255) * 16) + 3));
                bar.style.height = `${h}px`;
              });
              meterRaf = requestAnimationFrame(updateMeter);
            };
            updateMeter();
          }
        } catch (_) {}

        const maxTimer = setTimeout(() => {
          if (recorder.state === 'recording') recorder.stop();
        }, 60000);

        let resourcesReleased = false;
        const releaseRecordingResources = () => {
          if (resourcesReleased) return;
          resourcesReleased = true;
          clearTimeout(maxTimer);
          clearInterval(tickInterval);
          if (meterRaf !== null) {
            cancelAnimationFrame(meterRaf);
            meterRaf = null;
          }
          try {
            if (audioCtx && audioCtx.state !== 'closed') {
              audioCtx.close().catch(() => {});
            }
          } catch (_) {}
          this.isRecordingVoice = false;
          this.mediaRecorder = null;
          this.activeVoiceTeardown = null;
          stream.getTracks().forEach((tr) => tr.stop());
        };

        this.activeVoiceTeardown = (cancel: boolean) => {
          cancelVoiceRequested = cancel;
          try {
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
          } catch (_) {}
          releaseRecordingResources();
        };

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        recorder.onstop = async () => {
          releaseRecordingResources();
          if (voiceRecBar) voiceRecBar.style.display = 'none';
          if (chatInputBar) chatInputBar.style.display = 'flex';

          if (cancelVoiceRequested) {
            return;
          }

          const durationMs = Date.now() - startedAt;
          const cleanMime = (recorder.mimeType || preferredMime || 'audio/webm').split(';')[0].trim() || 'audio/webm';
          const blob = new Blob(chunks, { type: cleanMime });
          if (durationMs < 600 || blob.size < 400) {
            this.addBotMessage('La grabación fue demasiado corta. Pulsa el micrófono, habla durante al menos 1 segundo y pulsa <strong>Enviar audio</strong>.');
            return;
          }

          const durSec = Math.max(1, Math.round(durationMs / 1000));
          const container = this.overlayEl?.querySelector('#cursa-chat-messages');
          const voiceBubbleId = `cursa-voice-msg-${Date.now()}`;
          if (container) {
            const uDiv = document.createElement('div');
            uDiv.style.cssText = 'display: flex; justify-content: flex-end;';
            safeSetInnerHTML(
              uDiv,
              `<div id="${voiceBubbleId}" class="cg-chat-bubble-user"><div style="font-weight: 600;">🎤 Nota de voz (${durSec}s)</div><div class="cursa-voice-transcript" style="margin-top: 4px; font-size: 12px; opacity: 0.85; font-style: italic;">Transcribiendo…</div></div>`
            );
            container.appendChild(uDiv);
            container.scrollTop = container.scrollHeight;
          }
          this.isThinking = true;

          const loadingId = 'cursa-chat-voice-loading';
          if (container) {
            const loadingDiv = document.createElement('div');
            loadingDiv.id = loadingId;
            loadingDiv.style.cssText =
              'display: flex; gap: 10px; align-items: center; color: var(--cg-muted); font-size: 12.5px; padding-left: 38px;';
            safeSetInnerHTML(loadingDiv, `<div class="cg-spinner"></div><span>Escuchando y estructurando tu nota de voz con Gemini…</span>`);
            container.appendChild(loadingDiv);
            container.scrollTop = container.scrollHeight;
          }

          try {
            const rawArrayBuf = await blob.arrayBuffer();
            let sendBytes = new Uint8Array(rawArrayBuf);
            let sendMime = cleanMime;

            // Convert WebM/Opus -> clean 16kHz mono 16-bit PCM WAV for universal Gemini audio compatibility
            try {
              const AudioCtxCtor = window.AudioContext || (window as any).webkitAudioContext;
              if (AudioCtxCtor) {
                const decCtx = new AudioCtxCtor();
                try {
                  const decoded = await decCtx.decodeAudioData(rawArrayBuf.slice(0));
                  const targetRate = 16000;
                  const ratio = decoded.sampleRate / targetRate;
                  const src = decoded.getChannelData(0);
                  const outLen = Math.max(1, Math.floor(src.length / ratio));
                  const wavBuf = new ArrayBuffer(44 + outLen * 2);
                  const view = new DataView(wavBuf);
                  const writeStr = (off: number, s: string) => {
                    for (let k = 0; k < s.length; k++) view.setUint8(off + k, s.charCodeAt(k));
                  };
                  writeStr(0, 'RIFF');
                  view.setUint32(4, 36 + outLen * 2, true);
                  writeStr(8, 'WAVE');
                  writeStr(12, 'fmt ');
                  view.setUint32(16, 16, true);
                  view.setUint16(20, 1, true); // PCM
                  view.setUint16(22, 1, true); // mono
                  view.setUint32(24, targetRate, true);
                  view.setUint32(28, targetRate * 2, true);
                  view.setUint16(32, 2, true);
                  view.setUint16(34, 16, true);
                  writeStr(36, 'data');
                  view.setUint32(40, outLen * 2, true);
                  for (let j = 0; j < outLen; j++) {
                    const sample = Math.max(-1, Math.min(1, src[Math.floor(j * ratio)] || 0));
                    view.setInt16(44 + j * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
                  }
                  sendBytes = new Uint8Array(wavBuf);
                  sendMime = 'audio/wav';
                } finally {
                  if (decCtx.state !== 'closed') await decCtx.close().catch(() => {});
                }
              }
            } catch (_) {
              // Fallback to original cleanMime if WebAudio decoding is unavailable
            }

            let binary = '';
            const chunkSize = 8192;
            for (let i = 0; i < sendBytes.length; i += chunkSize) {
              binary += String.fromCharCode(...sendBytes.subarray(i, i + chunkSize));
            }
            const b64 = btoa(binary);
            const extraction = await geminiSvc.extractSyllabusFromAudio(
              this.currentSubject,
              b64,
              sendMime,
              this.existingConfig
            );
            document.getElementById(loadingId)?.remove();
            this.isThinking = false;
            const transcriptEl = this.overlayEl?.querySelector(`#${voiceBubbleId} .cursa-voice-transcript`) as HTMLElement | null;
            if (transcriptEl) {
              if (extraction.transcript) {
                transcriptEl.textContent = `«${extraction.transcript}»`;
                transcriptEl.style.opacity = '0.95';
              } else {
                transcriptEl.remove();
              }
            }
            if (extraction.transcript) {
              this.history.push({ role: 'user', text: extraction.transcript });
            }
            this.presentExtractionProposal(extraction);
          } catch (voiceErr: any) {
            document.getElementById(loadingId)?.remove();
            const transcriptEl = this.overlayEl?.querySelector(`#${voiceBubbleId} .cursa-voice-transcript`) as HTMLElement | null;
            if (transcriptEl) transcriptEl.remove();
            this.isThinking = false;
            this.addBotMessage(`No se pudo interpretar el audio: ${escapeHtml(voiceErr?.message || 'Error desconocido')}`);
          }
        };

        recorder.start(250);
      } catch (permErr: any) {
        this.addBotMessage(`No se pudo acceder al micrófono: ${escapeHtml(permErr?.message || 'Permiso denegado')}`);
      }
    });
    this.overlayEl.addEventListener('click', (e) => {
      if (e.target === this.overlayEl) this.close();
    });

    const preserveChk = this.overlayEl.querySelector('#cursa-preserve-grades-chk') as HTMLInputElement | null;
    preserveChk?.addEventListener('change', () => {
      this.preserveExistingData = preserveChk.checked;
    });

    const apiKeyInput = this.overlayEl.querySelector('#cursa-api-key-input') as HTMLInputElement | null;
    const apiKeySaveBtn = this.overlayEl.querySelector('#cursa-api-key-save-btn');
    const apiKeyBanner = this.overlayEl.querySelector('#cursa-api-key-banner') as HTMLElement | null;
    const useOfflineBtn = this.overlayEl.querySelector('#cursa-use-offline-btn');

    apiKeySaveBtn?.addEventListener('click', () => {
      const key = apiKeyInput?.value?.trim();
      if (key) {
        GeminiGradesService.getInstance().setApiKey(key);
        if (apiKeyBanner) apiKeyBanner.style.display = 'none';
        this.addBotMessage('Clave de Gemini guardada. Cuéntame cómo evalúan esta asignatura.');
      }
    });

    useOfflineBtn?.addEventListener('click', () => {
      if (apiKeyBanner) apiKeyBanner.style.display = 'none';
      this.addBotMessage('Modo local activado. Procesaré tu texto con el motor integrado.');
    });

    this.overlayEl.querySelectorAll<HTMLButtonElement>('.cursa-quick-starter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const text = btn.getAttribute('data-text');
        if (text && !this.isThinking) {
          this.addUserMessage(text);
          this.processUserMessage(text);
        }
      });
    });

    const chatInput = this.overlayEl.querySelector('#cursa-chat-input') as HTMLTextAreaElement | null;
    const chatSendBtn = this.overlayEl.querySelector('#cursa-chat-send-btn');

    const autoResize = () => {
      if (!chatInput) return;
      chatInput.style.height = 'auto';
      chatInput.style.height = `${Math.min(130, Math.max(40, chatInput.scrollHeight))}px`;
    };
    chatInput?.addEventListener('input', autoResize);

    const handleSend = async () => {
      const text = chatInput?.value?.trim();
      if (!text || this.isThinking) return;
      if (chatInput) {
        chatInput.value = '';
        chatInput.style.height = '40px';
      }
      this.addUserMessage(text);
      await this.processUserMessage(text);
    };

    chatSendBtn?.addEventListener('click', handleSend);
    chatInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    });

    setTimeout(() => chatInput?.focus(), 80);
  }

  private addUserMessage(text: string): void {
    const container = this.overlayEl?.querySelector('#cursa-chat-messages');
    if (!container) return;

    const div = document.createElement('div');
    div.style.cssText = 'display: flex; justify-content: flex-end;';
    safeSetInnerHTML(div, `<div class="cg-chat-bubble-user">${escapeHtml(text)}</div>`);
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  }

  private addBotMessage(html: string): HTMLElement | null {
    const container = this.overlayEl?.querySelector('#cursa-chat-messages');
    if (!container) return null;

    const div = document.createElement('div');
    div.style.cssText = 'display: flex; gap: 10px; align-items: flex-start;';
    safeSetInnerHTML(
      div,
      `
      <div style="
        width: 28px;
        height: 28px;
        border-radius: 8px;
        background: linear-gradient(135deg, #2563eb, #7c3aed);
        color: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      ">${GRADES_ICONS.sparkles(14)}</div>
      <div class="cg-chat-bubble-bot">${html}</div>
    `
    );
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
    return div;
  }

  private async processUserMessage(text: string): Promise<void> {
    this.isThinking = true;
    this.history.push({ role: 'user', text });

    const container = this.overlayEl?.querySelector('#cursa-chat-messages');
    const loadingId = 'cursa-chat-loading-indicator';

    if (container) {
      const loadingDiv = document.createElement('div');
      loadingDiv.id = loadingId;
      loadingDiv.style.cssText =
        'display: flex; gap: 10px; align-items: center; color: var(--cg-muted); font-size: 12.5px; padding-left: 38px;';
      safeSetInnerHTML(loadingDiv, `<div class="cg-spinner"></div><span>Analizando estructura y reglas de corte...</span>`);
      container.appendChild(loadingDiv);
      container.scrollTop = container.scrollHeight;
    }

    const geminiService = GeminiGradesService.getInstance();
    let extraction: AISyllabusExtraction;

    try {
      if (geminiService.hasApiKey()) {
        extraction = await geminiService.extractSyllabusMultiTurn(
          this.currentSubject,
          this.history,
          this.existingConfig
        );
      } else {
        await new Promise((r) => setTimeout(r, 350));
        extraction = geminiService.extractSyllabusOfflineFallback(this.currentSubject, text);
      }
    } catch (err: any) {
      document.getElementById(loadingId)?.remove();
      this.isThinking = false;
      this.history.pop();

      if (err.message === 'NO_API_KEY') {
        const apiKeyBanner = this.overlayEl?.querySelector('#cursa-api-key-banner') as HTMLElement | null;
        if (apiKeyBanner) apiKeyBanner.style.display = 'flex';
        this.addBotMessage('Introduce tu clave de Gemini arriba o pulsa <strong>Modo Local</strong> para continuar.');
      } else {
        this.addBotMessage(`${escapeHtml(err.message)}<br/><span style="color: var(--cg-muted);">Puedes reintentarlo o usar el Modo Local.</span>`);
      }
      return;
    }

    document.getElementById(loadingId)?.remove();
    this.isThinking = false;
    this.presentExtractionProposal(extraction);
  }

  private presentExtractionProposal(extraction: AISyllabusExtraction): void {
    this.pendingExtraction = extraction;
    this.history.push({ role: 'model', text: JSON.stringify(extraction) });

    // Compute effective total weight respecting block weightCap and excluding bonus items
    const groupedWeights = new Map<string, number>();
    for (const it of extraction.items) {
      if (it.isBonus) continue;
      const cat = it.category || 'General';
      groupedWeights.set(cat, (groupedWeights.get(cat) || 0) + it.weight);
    }
    let effectiveTotalWeight = 0;
    for (const [cat, sum] of groupedWeights.entries()) {
      const cap = extraction.blockRules?.[cat]?.weightCap;
      effectiveTotalWeight += typeof cap === 'number' && cap > 0 ? cap : sum;
    }
    const totalWeight = Math.round(effectiveTotalWeight * 10) / 10;
    const isSum100 = Math.abs(totalWeight - 100) < 0.05;

    const itemsHtml = extraction.items
      .map((it) => {
        const pathLabel = [it.category, it.subcategory].filter(Boolean).join(' · ');
        return `
          <div style="
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
            padding: 7px 0;
            border-bottom: 1px solid var(--cg-border-subtle);
            font-size: 12.5px;
          ">
            <div style="min-width: 0;">
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span class="cg-pill cg-pill-neutral" style="font-size: 10.5px; padding: 1px 6px;">${it.type}</span>
                <span style="font-weight: 500; color: var(--cg-text);">${escapeHtml(it.name)}</span>
                ${
                  it.isBonus
                    ? `<span class="cg-pill cg-pill-sim" style="font-size: 10.5px; padding: 1px 6px;">Bonus${typeof it.bonusConditionMinScore === 'number' ? ` (req. ≥ ${it.bonusConditionMinScore.toFixed(1)} en ${escapeHtml(it.bonusConditionScope || it.category || 'el bloque')})` : ''}</span>`
                    : ''
                }
                ${
                  typeof it.minGradeRequired === 'number'
                    ? `<span class="cg-pill cg-pill-warn" style="font-size: 10.5px; padding: 1px 6px;">Mín. ${it.minGradeRequired.toFixed(1)}</span>`
                    : ''
                }
                ${
                  it.grade !== null && it.grade !== undefined
                    ? `<span class="cg-pill cg-pill-success" style="font-size: 10.5px; padding: 1px 6px;">Nota: ${it.grade.toFixed(2)}</span>`
                    : ''
                }
              </div>
              ${pathLabel ? `<div style="font-size: 11px; color: var(--cg-muted); margin-top: 2px;">${escapeHtml(pathLabel)}${it.dateHint ? ` · ${escapeHtml(it.dateHint)}` : ''}</div>` : ''}
            </div>
            <span class="cg-pill cg-pill-accent cg-num">${it.weight}%</span>
          </div>
        `;
      })
      .join('');

    const blockCutoffsEntries = extraction.blockCutoffs ? Object.entries(extraction.blockCutoffs) : [];
    const cutoffsSummaryHtml = [
      ...blockCutoffsEntries.map(
        ([blk, val]) => `<span class="cg-pill cg-pill-warn">${GRADES_ICONS.shield(12)} ${escapeHtml(blk)}: mín. ${val.toFixed(1)}</span>`
      ),
      ...(extraction.minFinalGradeRequired
        ? [`<span class="cg-pill cg-pill-warn">${GRADES_ICONS.shield(12)} Examen final: mín. ${extraction.minFinalGradeRequired.toFixed(1)}</span>`]
        : [])
    ].join(' ');

    const confirmId = `cursa-confirm-apply-${Date.now()}`;
    const previewHtml = `
      <div>
        <p style="margin: 0 0 10px 0; font-size: 13px; line-height: 1.5;">
          ${escapeHtml(extraction.aiExplanation)}
        </p>
        <div style="
          background: var(--cg-surface);
          border: 1px solid var(--cg-border);
          border-radius: 12px;
          padding: 12px 14px;
          margin-bottom: 12px;
        ">
          <div style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--cg-muted); margin-bottom: 6px;">
            Propuesta estructurada (${extraction.items.length} hitos)
          </div>
          ${itemsHtml}
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 10px; font-size: 12.5px; font-weight: 600;">
            <span>Ponderación total</span>
            <span class="${isSum100 ? 'cg-pill cg-pill-success' : 'cg-pill cg-pill-warn'} cg-num">
              ${totalWeight}% ${isSum100 ? '· Cuadra al 100%' : '· Revisar suma'}
            </span>
          </div>
          ${
            cutoffsSummaryHtml
              ? `<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px;">${cutoffsSummaryHtml}</div>`
              : ''
          }
        </div>
        <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
          <button id="${confirmId}" type="button" class="cg-btn cg-btn-primary">
            ${GRADES_ICONS.check(14)}
            <span>Aplicar al Simulador</span>
          </button>
          <span style="font-size: 12px; color: var(--cg-muted);">O escríbeme abajo para afinar cualquier detalle.</span>
        </div>
      </div>
    `;

    // 053: Render contradiction/ambiguity clarification buttons if Gemini detected any
    const ambiguitiesHtml =
      extraction.ambiguities && extraction.ambiguities.length > 0
        ? `
          <div style="padding: 10px 12px; border-radius: 10px; background: var(--cg-warn-soft); border: 1px solid var(--cg-warn-border); display: flex; flex-direction: column; gap: 8px;">
            <div style="font-size: 12px; font-weight: 700; color: var(--cg-warn);">⚠️ Ambigüedades detectadas — aclara antes de aplicar si quieres:</div>
            ${extraction.ambiguities
              .map(
                (amb) => `
                  <div style="font-size: 12px; color: var(--cg-text);">
                    <div style="font-weight: 600; margin-bottom: 5px;">${escapeHtml(amb.question)}</div>
                    <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                      ${amb.options
                        .map(
                          (opt) =>
                            `<button type="button" class="cg-btn cg-btn-sm cursa-ambiguity-opt-btn" data-opt="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`
                        )
                        .join('')}
                    </div>
                  </div>
                `
              )
              .join('')}
          </div>
        `
        : '';

    const msgEl = this.addBotMessage(ambiguitiesHtml + previewHtml);
    msgEl?.querySelectorAll<HTMLButtonElement>('.cursa-ambiguity-opt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const opt = btn.getAttribute('data-opt');
        if (opt && !this.isThinking) {
          this.processUserMessage(`Aclaración: ${opt}`);
        }
      });
    });
    msgEl?.querySelector(`#${confirmId}`)?.addEventListener('click', () => {
      this.finishAndCreate();
    });
  }

  private finishAndCreate(): void {
    if (!this.pendingExtraction) return;

    const rawItems = this.pendingExtraction.items.map((it, idx) => ({
      id: `item_${Date.now()}_${idx}`,
      name: it.name,
      type: it.type,
      weight: it.weight,
      grade: it.grade !== undefined && it.grade !== null ? it.grade : null,
      minGradeRequired: it.minGradeRequired !== undefined && it.minGradeRequired !== null ? it.minGradeRequired : undefined,
      isBonus: it.isBonus ? true : undefined,
      bonusConditionMinScore:
        it.bonusConditionMinScore !== undefined && it.bonusConditionMinScore !== null
          ? it.bonusConditionMinScore
          : undefined,
      bonusConditionScope: it.bonusConditionScope || undefined,
      dateHint: it.dateHint || undefined,
      category: it.category || undefined,
      subcategory: it.subcategory || undefined
    }));

    const decomposed = decomposeCompositeItems(rawItems);
    const finalItems =
      this.preserveExistingData && this.existingConfig
        ? mergeSyllabusPreservingData(decomposed, this.existingConfig)
        : decomposed;

    const config: SubjectGradesConfig = {
      subjectName: this.currentSubject,
      credits: this.existingConfig?.credits || this.currentCredits,
      minFinalGradeRequired: this.pendingExtraction.minFinalGradeRequired || undefined,
      blockCutoffs: this.pendingExtraction.blockCutoffs || undefined,
      blockRules: this.pendingExtraction.blockRules || undefined,
      items: finalItems,
      updatedAt: Date.now()
    };

    saveSubjectGrades(config);
    pushSubjectGradesVersion(
      this.currentSubject,
      config,
      GeminiGradesService.getInstance().hasApiKey() ? 'Gemini IA' : 'Modo Local',
      this.pendingExtraction.aiExplanation?.slice(0, 96) || `${config.items.length} hitos`
    );
    this.close();

    if (this.onFinished) {
      this.onFinished(config);
    }
  }
}
